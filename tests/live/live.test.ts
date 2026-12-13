// Live feed validation (network). Run with `npm run test:live` — intended for GitHub Actions only.
// Fetches every registered source through the production fetcher + parser, then runs the full pipeline
// once on a throwaway SQLite D1 and writes evidence to docs/evidence/. Never fabricates data.
import { describe, expect, it } from 'vitest';
import { mkdirSync, writeFileSync, appendFileSync } from 'node:fs';
import { SOURCES } from '../../shared/sources';
import { fetchCapped } from '../../worker/src/fetcher';
import { parseSource } from '../../shared/parse/index';
import { isToday } from '../../shared/time';
import { createSqliteD1 } from '../d1-sqlite';
import { runPipeline, buildSnapshot } from '../../worker/src/pipeline';

const OUT = 'docs/evidence';
const UA = 'OUTPOST-PWA/1.0 (personal preparedness dashboard; feed validation)';
const log = (s: string) => { console.log(s); appendFileSync(`${OUT}/live-run.log`, s + '\n'); };

describe('live feeds', () => {
  it('fetches and parses every source', async () => {
    mkdirSync(OUT, { recursive: true });
    writeFileSync(`${OUT}/live-run.log`, '');
    const now = new Date();
    const results = [];
    for (const src of SOURCES) {
      const t0 = Date.now();
      const r = await fetchCapped(src.url, { maxBytes: src.maxBytes ?? 1_500_000, timeoutMs: 20_000, userAgent: UA });
      let items = 0, articles = 0, alerts = 0, today = 0, newest: string | null = null, parseError: string | undefined;
      if (r.text) {
        try {
          const p = parseSource(r.text, src, now);
          items = p.itemsSeen; articles = p.articles.length; alerts = p.alerts.length;
          for (const a of p.articles) {
            if (a.publishedAt && isToday(a.publishedAt, now)) today++;
            if (a.publishedAt && (!newest || a.publishedAt > newest)) newest = a.publishedAt;
          }
        } catch (e) { parseError = String(e); }
      }
      const isOfficial = src.type === 'official';
      const ok = r.status === 200 && !parseError && (isOfficial ? true : articles > 0);
      const row = { id: src.id, name: src.name, url: src.url, enabledInRegistry: src.enabled, ok, status: r.status, error: r.error ?? parseError, bytes: r.bytes, items, articles, alerts, today, newest, ms: Date.now() - t0 };
      results.push(row);
      log(`${ok ? 'OK  ' : 'FAIL'} ${src.id.padEnd(28)} http=${r.status} items=${items} articles=${articles} alerts=${alerts} today=${today} newest=${newest ?? '-'} ${row.error ?? ''}`);
    }
    writeFileSync(`${OUT}/feed-validation.json`, JSON.stringify({ checkedAt: now.toISOString(), results }, null, 2));
    expect(results.length).toBe(SOURCES.length);
  }, 600_000);

  it('runs the full pipeline once on live data', async () => {
    const db = createSqliteD1();
    const ids = SOURCES.filter((s) => s.enabled).map((s) => s.id);
    const rep = await runPipeline(db, { sourceIds: ids, forceIngest: true, buildAfterIngest: false, userAgent: UA, timeoutMs: 20_000, maxSources: ids.length });
    log(`pipeline ingest: ${rep.sources.filter((s) => s.status === 'ok').length}/${rep.sources.length} sources ok, ${rep.sources.reduce((n, s) => n + s.articlesNew, 0)} new articles`);
    const t0 = performance.now();
    const snap = await buildSnapshot(db, new Date());
    const ms = performance.now() - t0;
    const s = (snap as { snapshot?: unknown }).snapshot ?? snap;
    const sn = s as import('../../shared/types').Snapshot;
    const summary = {
      generatedAt: sn.generatedAt, buildMs: Math.round(ms), coverage: sn.coverage,
      vigilanceByScope: Object.fromEntries(Object.entries(sn.vigilanceByScope ?? {}).map(([k, v]) => [k, (v as { level?: string }).level])),
      articles: sn.articles?.length ?? 0,
      events: (sn.events ?? []).map((e) => ({ title: e.title, category: e.category, severity: e.severity, status: e.status })),
      homePicks: Object.fromEntries(Object.entries(sn.home?.articleIdsByRegion ?? {}).map(([r, id]) => [r, sn.articles.find((a) => a.id === id)?.title ?? null])),
    };
    writeFileSync(`${OUT}/live-snapshot.json`, JSON.stringify(summary, null, 2));
    log(`snapshot: ${summary.articles} articles, ${summary.events.length} events, build ${summary.buildMs} ms, vigilance ${JSON.stringify(summary.vigilanceByScope)}`);
    expect(sn.generatedAt).toBeTruthy();
  }, 600_000);
});
