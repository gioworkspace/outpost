// Scheduled ingestion pipeline. Bounded per run (few sources), idempotent upserts,
// lease against overlapping runs, last-good snapshot preserved on failure.
import MIGRATION from '../../migrations/0001_init.sql';
import { SOURCES, sourceById, type SourceDef } from '../../shared/sources';
import { parseSource } from '../../shared/parse';
import { runEngine, type EngineArticle, type PreviousAssessment } from '../../shared/engine';
import { severityRank, type Severity, type SourceHealth } from '../../shared/types';
import { stableId } from '../../shared/util';
import type { AlertRecord, ArticleRecord } from '../../shared/parse/records';
import { batchAll, splitSql, type DB } from './db';
import { fetchCapped } from './fetcher';

export const SCHEMA_KEY = 'schema_v1';
const H = 3600_000;
/** Bounded engine input (newest first) to stay within free-plan CPU. */
export const ENGINE_ARTICLE_LIMIT = 350;

export interface PipelineOptions {
  now?: () => Date;
  fetchImpl?: typeof fetch;
  maxSources?: number;
  sourceIds?: string[]; // force these sources (validation / tests)
  userAgent?: string;
  log?: (msg: string, data?: unknown) => void;
  timeoutMs?: number;
  forceIngest?: boolean;
  buildAfterIngest?: boolean;
  articleLimit?: number;
}

export interface RunReport {
  runId: string;
  skipped?: string;
  sources: { id: string; status: string; bytes: number; items: number; articlesNew: number; alerts: number; error?: string; ms: number; parseMs: number }[];
  snapshotVersion: string | null;
  snapshotChanged: boolean;
  engineMs: number;
  mode?: 'ingest' | 'build';
}

export async function ensureSchema(db: DB) {
  try {
    const r = await db.prepare('SELECT value FROM meta WHERE key = ?').bind(SCHEMA_KEY).first<{ value: string }>();
    if (r) return false;
  } catch { /* table missing */ }
  const stmts = splitSql(MIGRATION).map((s) => db.prepare(s));
  await batchAll(db, stmts, 40);
  await db.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)').bind(SCHEMA_KEY, new Date().toISOString()).run();
  return true;
}

function registryHash() { return stableId('r', JSON.stringify(SOURCES.map((s) => [s.id, s.url, s.parser, s.region, s.cadenceMin, s.enabled]))); }

export async function syncRegistry(db: DB, now: Date) {
  const h = registryHash();
  const cur = await db.prepare('SELECT value FROM meta WHERE key = ?').bind('registry_hash').first<{ value: string }>();
  if (cur?.value === h) return;
  const stmts = SOURCES.map((s) => db.prepare(
    `INSERT INTO sources (id, url, parser, region, cadence, next_due, enabled) VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(id) DO UPDATE SET url = excluded.url, parser = excluded.parser, region = excluded.region, cadence = excluded.cadence, enabled = excluded.enabled,
       etag = CASE WHEN sources.url = excluded.url THEN sources.etag ELSE NULL END,
       last_modified = CASE WHEN sources.url = excluded.url THEN sources.last_modified ELSE NULL END`,
  ).bind(s.id, s.url, s.parser, s.region, s.cadenceMin, now.toISOString(), s.enabled ? 1 : 0));
  const known = SOURCES.map((s) => `'${s.id.replace(/'/g, '')}'`).join(',');
  stmts.push(db.prepare(`UPDATE sources SET enabled = 0 WHERE id NOT IN (${known})`));
  stmts.push(db.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)').bind('registry_hash', h));
  await batchAll(db, stmts);
}

async function acquireLease(db: DB, runId: string, now: Date, ttlMs: number): Promise<boolean> {
  await db.prepare('INSERT OR IGNORE INTO meta (key, value) VALUES (?, ?)').bind('lease', JSON.stringify({ id: '', until: '1970-01-01T00:00:00.000Z' })).run();
  const r = await db.prepare(`UPDATE meta SET value = ? WHERE key = 'lease' AND json_extract(value, '$.until') < ?`)
    .bind(JSON.stringify({ id: runId, until: new Date(now.getTime() + ttlMs).toISOString() }), now.toISOString()).run();
  return r.meta.changes === 1;
}
async function releaseLease(db: DB, runId: string) {
  await db.prepare(`UPDATE meta SET value = ? WHERE key = 'lease' AND json_extract(value, '$.id') = ?`)
    .bind(JSON.stringify({ id: '', until: '1970-01-01T00:00:00.000Z' }), runId).run();
}

export async function runPipeline(db: DB, opts: PipelineOptions = {}): Promise<RunReport> {
  const clock = opts.now ?? (() => new Date());
  const now = clock();
  const log = opts.log ?? (() => {});
  const runId = stableId('run', `${now.toISOString()}|${Math.random()}`);
  const report: RunReport = { runId, sources: [], snapshotVersion: null, snapshotChanged: false, engineMs: 0 };
  await ensureSchema(db);
  if (!(await acquireLease(db, runId, now, 5 * 60_000))) { report.skipped = 'lease_held'; log('lease held, skipping'); return report; }
  try {
    await syncRegistry(db, now);
    // Free-plan CPU budget (10 ms/invocation): unless forced, an invocation either ingests OR rebuilds.
    if (!opts.sourceIds?.length) {
      const m = Object.fromEntries((await db.prepare(`SELECT key, value FROM meta WHERE key IN ('dirty', 'latest_snapshot_at', 'build_attempt_at')`).all<{ key: string; value: string }>()).results.map((r) => [r.key, r.value]));
      const lastBuild = m.latest_snapshot_at ? Date.parse(m.latest_snapshot_at) : 0;
      const attempt = m.build_attempt_at ? Date.parse(m.build_attempt_at) : 0;
      const failedRecently = attempt > lastBuild && now.getTime() - attempt < 15 * 60_000;
      const wantBuild = (m.dirty === '1' && now.getTime() - lastBuild > 60_000) || now.getTime() - lastBuild > 30 * 60_000;
      if (wantBuild && !failedRecently && !opts.forceIngest) {
        await db.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)').bind('build_attempt_at', now.toISOString()).run();
        const r = await buildSnapshot(db, clock(), false, opts.articleLimit);
        await db.prepare(`INSERT OR REPLACE INTO meta (key, value) VALUES ('dirty', '0')`).run();
        report.snapshotVersion = r.version; report.snapshotChanged = r.changed; report.engineMs = r.engineMs; report.mode = 'build';
        log(`build: snapshot ${r.version} changed=${r.changed} engine=${r.engineMs}ms events=${r.events} articles=${r.articles} bytes=${r.payloadBytes}`);
        await cleanup(db, now);
        return report;
      }
    }
    report.mode = 'ingest';
    let due: SourceDef[];
    if (opts.sourceIds?.length) {
      due = opts.sourceIds.map((id) => sourceById(id)).filter((s): s is SourceDef => !!s);
    } else {
      const rows = (await db.prepare('SELECT id FROM sources WHERE enabled = 1 AND next_due <= ? ORDER BY next_due LIMIT ?').bind(now.toISOString(), opts.maxSources ?? 3).all<{ id: string }>()).results;
      due = rows.map((r) => sourceById(r.id)).filter((s): s is SourceDef => !!s);
    }
    let changed = false;
    const results = await Promise.all(due.map(async (src) => {
      const row = await db.prepare('SELECT etag, last_modified, fail_count FROM sources WHERE id = ?').bind(src.id).first<{ etag: string | null; last_modified: string | null; fail_count: number }>();
      const t0 = Date.now();
      const out = await fetchCapped(src.url, { etag: row?.etag, lastModified: row?.last_modified, maxBytes: src.maxBytes ?? 1_000_000, timeoutMs: opts.timeoutMs ?? 12_000, userAgent: opts.userAgent ?? 'OUTPOST-PWA/1.0 (personal preparedness dashboard)', fetchImpl: opts.fetchImpl });
      return { src, row, out, ms: Date.now() - t0 };
    }));
    for (const { src, row, out, ms } of results) {
      const t = clock();
      const entry = { id: src.id, status: 'ok', bytes: out.bytes, items: 0, articlesNew: 0, alerts: 0, ms, parseMs: 0 } as RunReport['sources'][number];
      const stmts = [];
      if (out.error || (!out.notModified && out.text == null)) {
        const fails = (row?.fail_count ?? 0) + 1;
        const backoff = Math.min(src.cadenceMin * 2 ** Math.min(fails, 5), 6 * 60) * 60_000;
        entry.status = 'error'; entry.error = out.error;
        stmts.push(db.prepare('UPDATE sources SET last_error = ?, last_error_at = ?, fail_count = ?, next_due = ? WHERE id = ?').bind(out.error ?? 'unknown', t.toISOString(), fails, new Date(t.getTime() + backoff).toISOString(), src.id));
      } else if (out.notModified) {
        entry.status = 'not_modified';
        stmts.push(db.prepare('UPDATE sources SET last_success = ?, fail_count = 0, next_due = ? WHERE id = ?').bind(t.toISOString(), new Date(t.getTime() + src.cadenceMin * 60_000).toISOString(), src.id));
      } else {
        let parsed;
        const p0 = performance.now();
        try { parsed = parseSource(out.text!, src, t); } catch (e) {
          entry.status = 'error'; entry.error = `parse:${e instanceof Error ? e.message.slice(0, 80) : 'error'}`;
        }
        entry.parseMs = Math.round((performance.now() - p0) * 10) / 10;
        if (!parsed) {
          const fails = (row?.fail_count ?? 0) + 1;
          stmts.push(db.prepare('UPDATE sources SET last_error = ?, last_error_at = ?, fail_count = ?, next_due = ? WHERE id = ?').bind(entry.error!, t.toISOString(), fails, new Date(t.getTime() + src.cadenceMin * 60_000 * 2).toISOString(), src.id));
        } else {
          entry.items = parsed.itemsSeen;
          const fresh = parsed.articles.filter((a) => !a.publishedAt || t.getTime() - Date.parse(a.publishedAt) <= 72 * H);
          const newCount = await upsertArticles(db, fresh);
          entry.articlesNew = newCount;
          if (newCount) changed = true;
          if (src.type === 'official') {
            entry.alerts = parsed.alerts.length;
            if (await upsertAlerts(db, src, parsed.alerts, t)) changed = true;
          }
          stmts.push(db.prepare('UPDATE sources SET last_success = ?, last_error = NULL, fail_count = 0, etag = ?, last_modified = ?, next_due = ? WHERE id = ?')
            .bind(t.toISOString(), out.etag, out.lastModified, new Date(t.getTime() + src.cadenceMin * 60_000).toISOString(), src.id));
        }
      }
      stmts.push(db.prepare('INSERT INTO ingestion_runs (id, source_id, started_at, finished_at, status, counts) VALUES (?, ?, ?, ?, ?, ?)')
        .bind(stableId('ir', `${runId}|${src.id}`), src.id, now.toISOString(), clock().toISOString(), entry.status, JSON.stringify({ bytes: entry.bytes, items: entry.items, new: entry.articlesNew, alerts: entry.alerts, ms, parseMs: entry.parseMs, error: entry.error ?? null })));
      await batchAll(db, stmts);
      report.sources.push(entry);
      log(`source ${src.id}: ${entry.status} items=${entry.items} new=${entry.articlesNew} alerts=${entry.alerts} bytes=${entry.bytes} fetch=${ms}ms parse=${entry.parseMs}ms${entry.error ? ` error=${entry.error}` : ''}`);
    }
    if (changed) await db.prepare(`INSERT OR REPLACE INTO meta (key, value) VALUES ('dirty', '1')`).run();
    // Forced runs (tests, CI live validation) build immediately; scheduled runs build on the next invocation.
    if (opts.sourceIds?.length || opts.buildAfterIngest) {
      const r = await buildSnapshot(db, clock());
      report.snapshotVersion = r.version; report.snapshotChanged = r.changed; report.engineMs = r.engineMs;
      log(`snapshot ${r.version} changed=${r.changed} engine=${r.engineMs}ms events=${r.events} articles=${r.articles}`);
    }
    await cleanup(db, now);
  } finally {
    await releaseLease(db, runId);
  }
  return report;
}

async function upsertArticles(db: DB, arts: ArticleRecord[]): Promise<number> {
  if (!arts.length) return 0;
  // Which canonical URLs are new? (bounded IN list)
  const existing = new Set<string>();
  for (let i = 0; i < arts.length; i += 50) {
    const part = arts.slice(i, i + 50);
    const q = await db.prepare(`SELECT id FROM articles WHERE id IN (${part.map(() => '?').join(',')})`).bind(...part.map((a) => a.id)).all<{ id: string }>();
    for (const r of q.results) existing.add(r.id);
  }
  const fresh = arts.filter((a) => !existing.has(a.id));
  const stmts = fresh.map((a) => db.prepare(
    `INSERT INTO articles (id, source_id, canonical_url, title, excerpt, language, published_at, updated_at, fetched_at, region, region_basis, category, place_ids, rights)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(canonical_url) DO NOTHING`,
  ).bind(a.id, a.sourceId, a.canonicalUrl, a.title, a.excerpt, a.language, a.publishedAt, a.updatedAt, a.fetchedAt, a.region, a.regionBasis, a.category, JSON.stringify(a.placeIds), a.rights));
  // Updated headlines on known articles (publishers revise titles) — only when updatedAt is provided
  for (const a of arts) if (existing.has(a.id) && a.updatedAt) {
    stmts.push(db.prepare('UPDATE articles SET title = ?, excerpt = ?, updated_at = ? WHERE id = ? AND coalesce(updated_at, \'\') < ?').bind(a.title, a.excerpt, a.updatedAt, a.id, a.updatedAt));
  }
  await batchAll(db, stmts);
  return fresh.length;
}

/** Official sources return their full current state: absent alerts are resolved (ended/cancelled). */
async function upsertAlerts(db: DB, src: SourceDef, alerts: AlertRecord[], now: Date): Promise<boolean> {
  const cur = (await db.prepare(`SELECT id, status, record_json FROM events WHERE source_id = ? AND (status != 'resolved' OR updated_at >= ?)`).bind(src.id, new Date(now.getTime() - 24 * H).toISOString()).all<{ id: string; status: string; record_json: string }>()).results;
  const byId = new Map(cur.map((r) => [r.id, r]));
  const stmts = [];
  const seen = new Set<string>();
  for (const a of alerts) {
    seen.add(a.id);
    const json = JSON.stringify(a);
    const prev = byId.get(a.id);
    if (prev && prev.record_json === json) continue;
    stmts.push(db.prepare(
      `INSERT INTO events (id, source_id, title, category, status, severity, likelihood, confidence, region, starts_at, expires_at, review_at, updated_at, horizon_hours, rationale, official, record_json)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, 1, ?)
       ON CONFLICT(id) DO UPDATE SET title = excluded.title, status = excluded.status, severity = excluded.severity, likelihood = excluded.likelihood, confidence = excluded.confidence,
         starts_at = excluded.starts_at, expires_at = excluded.expires_at, review_at = excluded.review_at, updated_at = excluded.updated_at, rationale = excluded.rationale, record_json = excluded.record_json`,
    ).bind(a.id, src.id, a.title, a.category, a.status, a.severity, a.likelihood, a.confidence, a.region, a.startsAt, a.expiresAt, a.expiresAt, a.updatedAt, a.rationale, json));
    stmts.push(db.prepare('DELETE FROM locations WHERE event_id = ?').bind(a.id));
    a.locations.forEach((l, i) => stmts.push(db.prepare('INSERT INTO locations (id, event_id, lat, lon, precision, region, geometry_json, provenance) VALUES (?, ?, ?, ?, ?, ?, NULL, ?)')
      .bind(`${a.id}:${i}`, a.id, l.lat, l.lon, l.precision, l.label, l.provenance)));
  }
  for (const r of cur) {
    if (!seen.has(r.id) && r.status !== 'resolved') {
      const rec = JSON.parse(r.record_json) as AlertRecord;
      rec.status = 'resolved';
      rec.updatedAt = now.toISOString();
      rec.rationale = `${rec.rationale} Retirée du flux officiel le ${now.toISOString().slice(0, 16)}Z (terminée ou annulée).`;
      stmts.push(db.prepare('UPDATE events SET status = ?, updated_at = ?, rationale = ?, record_json = ? WHERE id = ?').bind('resolved', rec.updatedAt, rec.rationale, JSON.stringify(rec), r.id));
    }
  }
  await batchAll(db, stmts);
  return stmts.length > 0;
}

export async function loadSourceHealth(db: DB, now: Date): Promise<SourceHealth[]> {
  const rows = (await db.prepare('SELECT id, last_success, last_error, last_error_at, enabled FROM sources').all<{ id: string; last_success: string | null; last_error: string | null; last_error_at: string | null; enabled: number }>()).results;
  const byId = new Map(rows.map((r) => [r.id, r]));
  return SOURCES.map((s) => {
    const r = byId.get(s.id);
    return {
      id: s.id, name: s.name, region: s.region, type: s.type, enabled: s.enabled && (r?.enabled ?? 1) === 1,
      lastSuccess: r?.last_success ?? null, lastError: r?.last_error ?? null, lastErrorAt: r?.last_error_at ?? null,
      stale: !r?.last_success || now.getTime() - Date.parse(r.last_success) > Math.max(3 * H, s.cadenceMin * 4 * 60_000), attribution: s.attribution,
    };
  });
}

export async function buildSnapshot(db: DB, now: Date, demo = false, articleLimit = ENGINE_ARTICLE_LIMIT) {
  const since = new Date(now.getTime() - 40 * H).toISOString();
  const arts = (await db.prepare(`SELECT id, source_id, canonical_url, title, excerpt, language, published_at, updated_at, fetched_at, region, region_basis, category, place_ids, rights FROM articles WHERE coalesce(published_at, fetched_at) >= ? ORDER BY coalesce(published_at, fetched_at) DESC LIMIT ?`).bind(since, articleLimit).all<Record<string, string>>()).results;
  const engineArticles: EngineArticle[] = [];
  for (const r of arts) {
    const s = sourceById(r.source_id);
    if (!s) continue;
    engineArticles.push({
      id: r.id, sourceId: r.source_id, canonicalUrl: r.canonical_url, title: r.title, excerpt: r.excerpt ?? null, language: r.language as 'fr' | 'en',
      publishedAt: r.published_at ?? null, updatedAt: r.updated_at ?? null, fetchedAt: r.fetched_at, region: r.region as EngineArticle['region'],
      regionBasis: r.region_basis as EngineArticle['regionBasis'], category: r.category as EngineArticle['category'], placeIds: JSON.parse(r.place_ids || '[]'), rights: r.rights,
      publisher: s.publisher, ownerGroup: s.ownerGroup, credibility: s.credibility, sourceType: s.type,
    });
  }
  const evRows = (await db.prepare(`SELECT record_json FROM events WHERE official = 1 AND (status != 'resolved' OR updated_at >= ?)`).bind(new Date(now.getTime() - 24 * H).toISOString()).all<{ record_json: string }>()).results;
  const alerts = evRows.map((r) => JSON.parse(r.record_json) as AlertRecord);
  const asm = (await db.prepare('SELECT event_id, severity, created_at FROM assessments WHERE created_at >= ? ORDER BY created_at').bind(new Date(now.getTime() - 7 * 24 * H).toISOString()).all<{ event_id: string; severity: Severity; created_at: string }>()).results;
  const previous: Record<string, PreviousAssessment> = {};
  for (const a of asm) {
    const p = previous[a.event_id];
    previous[a.event_id] = { severity: a.severity, changedAt: a.created_at, escalated: !!p && severityRank(a.severity) > severityRank(p.severity) };
  }
  const sources = await loadSourceHealth(db, now);
  const lastSuccessfulSync = sources.reduce<string | null>((m, s) => (s.lastSuccess && (!m || s.lastSuccess > m) ? s.lastSuccess : m), null);
  const t0 = performance.now();
  const { snapshot, assessments } = runEngine({ now, articles: engineArticles, alerts, sources, previous, lastSuccessfulSync, demo });
  const payload = JSON.stringify(snapshot);
  const engineMs = Math.round((performance.now() - t0) * 10) / 10;
  const latest = await db.prepare(`SELECT value FROM meta WHERE key = 'latest_snapshot'`).first<{ value: string }>();
  const stmts = [];
  const changed = latest?.value !== snapshot.version;
  // Always publish (atomically, in one batch) so freshness/coverage fields stay current; version id only changes with content.
  stmts.push(db.prepare('INSERT OR REPLACE INTO snapshots (version, created_at, payload_json) VALUES (?, ?, ?)').bind(snapshot.version, now.toISOString(), payload));
  stmts.push(db.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)').bind('latest_snapshot', snapshot.version));
  stmts.push(db.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)').bind('latest_snapshot_at', now.toISOString()));
  for (const a of assessments) {
    stmts.push(db.prepare('INSERT OR IGNORE INTO assessments (id, event_id, version, severity, reason, created_at) VALUES (?, ?, ?, ?, ?, ?)').bind(stableId('as', `${a.eventId}|${snapshot.version}`), a.eventId, snapshot.version, a.severity, a.reason, now.toISOString()));
  }
  if (changed) {
    // Persist derived (news-corroborated) events, links, locations and advice for audit/joins
    for (const e of snapshot.events) {
      if (!e.official) {
        stmts.push(db.prepare(
          `INSERT INTO events (id, source_id, title, category, status, severity, likelihood, confidence, region, starts_at, expires_at, review_at, updated_at, horizon_hours, rationale, official, record_json)
           VALUES (?, NULL, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, ?)
           ON CONFLICT(id) DO UPDATE SET title = excluded.title, status = excluded.status, severity = excluded.severity, confidence = excluded.confidence, review_at = excluded.review_at, updated_at = excluded.updated_at, horizon_hours = excluded.horizon_hours, rationale = excluded.rationale, record_json = excluded.record_json`,
        ).bind(e.id, e.title, e.category, e.status, e.severity, e.likelihood, e.confidence, e.region, e.startsAt, e.expiresAt, e.reviewAt, e.updatedAt, e.horizonHours, e.rationale, JSON.stringify({ id: e.id, articleIds: e.articleIds })));
      }
      for (const aid of e.articleIds) stmts.push(db.prepare('INSERT OR IGNORE INTO event_articles (event_id, article_id) VALUES (?, ?)').bind(e.id, aid));
      stmts.push(db.prepare('DELETE FROM advice WHERE event_id = ?').bind(e.id));
      for (const ad of e.advice) stmts.push(db.prepare('INSERT OR REPLACE INTO advice (id, event_id, template_id, version, text, rationale, safety, expires_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
        .bind(ad.id, e.id, ad.id.split(':')[0], ad.version, ad.items.map((i) => i.text).join(' | '), ad.rationale, ad.safety, ad.expiresAt));
    }
  }
  await batchAll(db, stmts);
  return { version: snapshot.version, changed, engineMs, events: snapshot.events.length, articles: snapshot.articles.length, payloadBytes: payload.length, snapshot };
}

async function cleanup(db: DB, now: Date) {
  const day = now.toISOString().slice(0, 10);
  const last = await db.prepare(`SELECT value FROM meta WHERE key = 'last_cleanup'`).first<{ value: string }>();
  if (last?.value === day) return;
  const cut = new Date(now.getTime() - 30 * 24 * H).toISOString();
  await batchAll(db, [
    db.prepare('DELETE FROM event_articles WHERE article_id IN (SELECT id FROM articles WHERE fetched_at < ? LIMIT 1000)').bind(cut),
    db.prepare('DELETE FROM articles WHERE id IN (SELECT id FROM articles WHERE fetched_at < ? LIMIT 1000)').bind(cut),
    db.prepare(`DELETE FROM events WHERE id IN (SELECT id FROM events WHERE (status = 'resolved' OR official = 0) AND updated_at < ? LIMIT 500)`).bind(cut),
    db.prepare('DELETE FROM assessments WHERE id IN (SELECT id FROM assessments WHERE created_at < ? LIMIT 1000)').bind(cut),
    db.prepare('DELETE FROM ingestion_runs WHERE id IN (SELECT id FROM ingestion_runs WHERE started_at < ? LIMIT 2000)').bind(cut),
    db.prepare(`DELETE FROM snapshots WHERE version NOT IN (SELECT version FROM snapshots ORDER BY created_at DESC LIMIT 20)`),
    db.prepare('INSERT OR REPLACE INTO meta (key, value) VALUES (?, ?)').bind('last_cleanup', day),
  ]);
}
