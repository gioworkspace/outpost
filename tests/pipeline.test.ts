import { describe, expect, it } from 'vitest';
import { createSqliteD1 } from './d1-sqlite';
import { runPipeline, buildSnapshot } from '../worker/src/pipeline';
import { handleApi } from '../worker/src/api';
import { SOURCES } from '../shared/sources';
import type { Snapshot } from '../shared/types';
import { NOW, NEWS, ecccFreezingRain, ecccEmpty, nwsEmpty, usgs, gdacsEmpty, rss } from './fixtures/builders';

type Routes = Record<string, () => string | { status: number; body?: string; headers?: Record<string, string> }>;
function mockFetch(routes: Routes): typeof fetch {
  return (async (input: RequestInfo | URL) => {
    const url = String(input);
    const id = SOURCES.find((s) => s.url === url)?.id ?? '';
    const r = routes[id];
    if (!r) return new Response('unavailable', { status: 503 });
    const v = r();
    if (typeof v === 'string') return new Response(v, { status: 200, headers: { 'content-type': 'application/xml; charset=utf-8', etag: `"${id}-1"` } });
    return new Response(v.body ?? null, { status: v.status, headers: v.headers });
  }) as typeof fetch;
}

const base: Routes = {
  'eccc-qc': () => ecccFreezingRain(), 'eccc-ca': () => ecccEmpty(), 'nws-border': nwsEmpty, 'nws-extreme': nwsEmpty, 'usgs-sig': usgs, gdacs: gdacsEmpty,
  'rc-grands-titres': NEWS.rcGrands, 'cbc-canada': NEWS.cbcCanada, 'globalnews-canada': NEWS.globalCanada, ledevoir: NEWS.ledevoir, lapresse: NEWS.lapresse,
  'npr-news': NEWS.npr, 'bbc-world': NEWS.bbcWorld, 'f24-fr': NEWS.f24, aljazeera: NEWS.aljazeera,
};
const ALL = SOURCES.map((s) => s.id);

async function runAll(db: ReturnType<typeof createSqliteD1>, routes: Routes, now = NOW) {
  const report = await runPipeline(db, { now: () => now, fetchImpl: mockFetch(routes), sourceIds: ALL });
  const row = await db.prepare(`SELECT payload_json FROM snapshots WHERE version = (SELECT value FROM meta WHERE key='latest_snapshot')`).first<{ payload_json: string }>();
  return { report, snap: JSON.parse(row!.payload_json) as Snapshot };
}

describe('pipeline + engine (fixtures)', () => {
  it('official freezing-rain sample flows to News, Radar, Carte and Prep with one event id', async () => {
    const db = createSqliteD1();
    const { snap } = await runAll(db, base);
    const fz = snap.events.filter((e) => /pluie verglaçante/i.test(e.title));
    expect(fz).toHaveLength(1);
    const ev = fz[0];
    expect(ev.official).toBe(true);
    expect(ev.severity).toBe('high'); // orange warning → élevé
    expect(ev.scopes).toContain('QC');
    // Radar (events) + Carte/Home (hotspot, located) + Prep (advice) + News (linked articles)
    expect(snap.home.hotspotEventIds).toContain(ev.id);
    expect(ev.locations.length).toBeGreaterThan(0);
    expect(ev.locations.every((l) => l.precision !== 'exact')).toBe(true);
    expect(ev.advice.map((a) => a.id)).toContain(`verglas:${ev.id}`);
    const linked = snap.articles.filter((a) => a.eventId === ev.id);
    expect(linked.length).toBeGreaterThanOrEqual(2);
    expect(ev.articleIds).toEqual(expect.arrayContaining(linked.map((a) => a.id)));
    // Vigilance for Québec is driven by the official warning, with rationale
    expect(snap.vigilance.level).toBe('high');
    expect(snap.vigilance.eventIds).toContain(ev.id);
    expect(snap.vigilance.rationale).toMatch(/pluie verglaçante/i);
  });

  it('home picks: three distinct stories, one per region, today only; quarantine and unknown dates', async () => {
    const db = createSqliteD1();
    const { snap } = await runAll(db, base);
    const ids = Object.values(snap.home.articleIdsByRegion);
    expect(ids.every(Boolean)).toBe(true);
    const arts = ids.map((id) => snap.articles.find((a) => a.id === id)!);
    expect(new Set(arts.map((a) => a.clusterId)).size).toBe(3);
    expect(arts[0].region).toBe('canada');
    expect(arts[1].region).toBe('northAmerica');
    expect(arts[2].region).toBe('world');
    expect(snap.articles.find((a) => a.url.endsWith('/future'))).toBeUndefined();
    const undated = snap.articles.find((a) => a.url.endsWith('/undated'));
    expect(undated?.publishedAt ?? null).toBeNull();
    // tracking params stripped
    expect(snap.articles.some((a) => a.url.includes('utm_'))).toBe(false);
  });

  it('corroboration rules: retrospectives ignored, syndication not independent, world news does not raise Québec vigilance', async () => {
    const db = createSqliteD1();
    const { snap } = await runAll(db, { ...base, 'eccc-qc': ecccEmpty });
    // Without the official alert, Québec vigilance must not be driven by the Kyiv story
    const kyiv = snap.events.find((e) => /kyiv/i.test(e.title));
    expect(kyiv).toBeDefined(); // 3 independent owners (BBC, France 24, Al Jazeera)
    expect(kyiv!.official).toBe(false);
    expect(['moderate', 'significant']).toContain(kyiv!.severity);
    expect(kyiv!.likelihood).toBe('unknown');
    expect(snap.vigilance.eventIds).not.toContain(kyiv!.id);
    expect(snap.events.find((e) => /il y a 28 ans/i.test(e.title))).toBeUndefined();
    // Port strike: La Presse + NPR (2 independent) → event; supply advice
    const port = snap.events.find((e) => /port/i.test(e.title) && e.category === 'supply');
    expect(port).toBeDefined();
    expect(port!.advice.some((a) => a.id.startsWith('approvisionnement:'))).toBe(true);
  });

  it('no evidence => unknown vigilance, zero hotspots', async () => {
    const db = createSqliteD1();
    const { snap } = await runAll(db, { 'eccc-qc': ecccEmpty });
    expect(snap.vigilance.level).toBe('unknown');
    expect(snap.home.hotspotEventIds).toHaveLength(0);
    expect(Object.values(snap.home.articleIdsByRegion).every((x) => x === null)).toBe(true);
  });

  it('expiry and cancellation remove the active marker and recommendation', async () => {
    const db = createSqliteD1();
    const { snap } = await runAll(db, base);
    const id = snap.events.find((e) => /verglaçante/.test(e.title))!.id;
    // Cancelled: alert disappears from the official feed
    const later = new Date(NOW.getTime() + 3600_000);
    const { snap: s2 } = await runAll(db, { ...base, 'eccc-qc': ecccEmpty }, later);
    const ev2 = s2.events.find((e) => e.id === id)!;
    expect(ev2.status).toBe('resolved');
    expect(ev2.advice).toHaveLength(0);
    expect(s2.home.hotspotEventIds).not.toContain(id);
    // Expiry: same alert but clock past event_end
    const db2 = createSqliteD1();
    await runAll(db2, { ...base, 'eccc-qc': () => ecccFreezingRain({ expiresInH: 2 }) });
    const { snap: s3 } = await runAll(db2, { ...base, 'eccc-qc': () => ecccFreezingRain({ expiresInH: 2 }) }, new Date(NOW.getTime() + 3 * 3600_000));
    expect(s3.home.hotspotEventIds).not.toContain(id);
    expect(s3.events.find((e) => e.id === id)?.advice ?? []).toHaveLength(0);
  });

  it('stable event and article ids across refreshes; escalation recorded', async () => {
    const db = createSqliteD1();
    const { snap: a } = await runAll(db, { ...base, 'eccc-qc': () => ecccFreezingRain({ colour: 'yellow' }) });
    const { snap: b } = await runAll(db, { ...base, 'eccc-qc': () => ecccFreezingRain({ colour: 'orange' }) }, new Date(NOW.getTime() + 600_000));
    const ea = a.events.find((e) => /verglaçante/.test(e.title))!;
    const eb = b.events.find((e) => /verglaçante/.test(e.title))!;
    expect(ea.id).toBe(eb.id);
    expect(ea.severity).toBe('significant');
    expect(eb.severity).toBe('high');
    expect(eb.escalating).toBe(true);
    expect(a.articles.map((x) => x.id).sort()).toEqual(expect.arrayContaining(b.articles.filter((x) => a.articles.some((y) => y.url === x.url)).map((x) => x.id).sort()));
  });

  it('source failures do not erase the last good snapshot; health shows errors', async () => {
    const db = createSqliteD1();
    const { snap: good } = await runAll(db, base);
    const later = new Date(NOW.getTime() + 20 * 60_000);
    const r = await runPipeline(db, { now: () => later, fetchImpl: mockFetch({}), sourceIds: ALL });
    expect(r.sources.every((s) => s.status === 'error')).toBe(true);
    const row = await db.prepare(`SELECT payload_json FROM snapshots WHERE version = (SELECT value FROM meta WHERE key='latest_snapshot')`).first<{ payload_json: string }>();
    const snap = JSON.parse(row!.payload_json) as Snapshot;
    expect(snap.articles.length).toBe(good.articles.length);
    expect(snap.events.filter((e) => e.official).length).toBe(good.events.filter((e) => e.official).length);
    expect(snap.sourcesHealth.find((s) => s.id === 'bbc-world')!.lastError).toBe('http_503');
  });

  it('oversized and malicious responses are rejected safely', async () => {
    const db = createSqliteD1();
    const huge = 'x'.repeat(1_100_000);
    const evil = rss('Evil', [{ title: '<script>alert(1)</script>Titre <img src=x onerror=alert(1)>', link: 'javascript:alert(1)', hoursAgo: 1 }, { title: 'Ok <b>titre</b>', link: 'https://www.ledevoir.com/ok', hoursAgo: 1 }]);
    const r = await runPipeline(db, { now: () => NOW, fetchImpl: mockFetch({ 'bbc-world': () => huge, ledevoir: () => evil }), sourceIds: ['bbc-world', 'ledevoir'] });
    expect(r.sources.find((s) => s.id === 'bbc-world')!.error).toMatch(/too_large/);
    const titles = (await db.prepare('SELECT title, canonical_url FROM articles').all<{ title: string; canonical_url: string }>()).results;
    expect(titles).toEqual([{ title: 'Ok titre', canonical_url: 'https://www.ledevoir.com/ok' }]);
  });

  it('redirects to non-allowlisted hosts are refused', async () => {
    const db = createSqliteD1();
    const r = await runPipeline(db, { now: () => NOW, fetchImpl: mockFetch({ ledevoir: () => ({ status: 302, headers: { location: 'https://evil.example.com/feed' } }) }), sourceIds: ['ledevoir'] });
    expect(r.sources[0].error).toBe('host_not_allowed:evil.example.com');
  });

  it('overlapping runs are prevented by the lease', async () => {
    const db = createSqliteD1();
    const slow = mockFetch(base);
    const [a, b] = await Promise.all([
      runPipeline(db, { now: () => NOW, fetchImpl: slow, sourceIds: ['ledevoir'] }),
      runPipeline(db, { now: () => NOW, fetchImpl: slow, sourceIds: ['ledevoir'] }),
    ]);
    expect([a.skipped, b.skipped].filter(Boolean)).toEqual(['lease_held']);
  });

  it('scheduled invocations alternate ingest and build (CPU budget split)', async () => {
    const db = createSqliteD1();
    const a = await runPipeline(db, { now: () => NOW, fetchImpl: mockFetch(base), maxSources: 4 });
    expect(a.mode).toBe('build'); // no snapshot yet → first invocation builds (empty)
    const b = await runPipeline(db, { now: () => new Date(NOW.getTime() + 60_000), fetchImpl: mockFetch(base), maxSources: 4 });
    expect(b.mode).toBe('ingest');
    const c = await runPipeline(db, { now: () => new Date(NOW.getTime() + 3 * 60_000), fetchImpl: mockFetch(base), maxSources: 4 });
    expect(c.mode).toBe('build');
    expect(c.snapshotVersion).toBeTruthy();
  });

  it('scheduled rotation fetches at most N due sources per run', async () => {
    const db = createSqliteD1();
    const r = await runPipeline(db, { now: () => NOW, fetchImpl: mockFetch(base), maxSources: 3, forceIngest: true });
    expect(r.sources.length).toBe(3);
    const r2 = await runPipeline(db, { now: () => NOW, fetchImpl: mockFetch(base), maxSources: 3, forceIngest: true });
    expect(r2.sources.map((s) => s.id).some((id) => r.sources.map((s) => s.id).includes(id))).toBe(false);
  });

  it('API: snapshot with ETag/304, input validation, no write endpoints', async () => {
    const db = createSqliteD1();
    await runAll(db, base);
    const r1 = await handleApi(new Request('https://x.pages.dev/api/snapshot'), db, null);
    expect(r1.status).toBe(200);
    const etag = r1.headers.get('ETag')!;
    const body = (await r1.json()) as Snapshot;
    expect(body.schemaVersion).toBe(2);
    const r2 = await handleApi(new Request('https://x.pages.dev/api/snapshot', { headers: { 'If-None-Match': etag } }), db, null);
    expect(r2.status).toBe(304);
    expect((await handleApi(new Request('https://x.pages.dev/api/snapshot?q=1'), db, null)).status).toBe(400);
    expect((await handleApi(new Request('https://x.pages.dev/api/snapshot', { method: 'POST' }), db, null)).status).toBe(405);
    expect((await handleApi(new Request('https://x.pages.dev/api/run'), db, null)).status).toBe(404);
    const cors = await handleApi(new Request('https://w.workers.dev/api/health', { headers: { Origin: 'https://evil.com' } }), db, 'https://outpost.pages.dev');
    expect(cors.headers.get('Access-Control-Allow-Origin')).toBeNull();
  });

  it('measured engine cost on the bounded volume (450 articles)', async () => {
    const db = createSqliteD1();
    await runAll(db, base);
    // synthesize 600 distinct article rows across sources
    const srcs = SOURCES.filter((s) => s.type === 'news');
    const stmts = [];
    for (let i = 0; i < 450; i++) {
      const s = srcs[i % srcs.length];
      stmts.push(db.prepare(`INSERT INTO articles (id, source_id, canonical_url, title, excerpt, language, published_at, updated_at, fetched_at, region, region_basis, category, place_ids, rights) VALUES (?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, 'feed-section', 'other', '[]', 'test')`)
        .bind(`a_bulk${i}`, s.id, `https://${new URL(s.url).hostname}/bulk/${i}`, `Synthetic headline ${i} about topic ${i % 97} and subject ${i % 13} in region ${i % 7}`, 'excerpt '.repeat(20), s.language, new Date(NOW.getTime() - (i % 40) * 3600_000).toISOString(), NOW.toISOString(), s.region));
    }
    await db.batch(stmts);
    const t0 = performance.now();
    const r = await buildSnapshot(db, NOW);

    const ms = performance.now() - t0;
    console.log(`[measure] buildSnapshot with 450 articles: total ${ms.toFixed(1)} ms (engine ${r.engineMs} ms, payload ${r.payloadBytes} bytes, ${r.articles} articles in snapshot)`);
    expect(r.engineMs).toBeLessThan(60);
    // warm run (V8 JIT warmed, closer to steady state)
    const r2 = await buildSnapshot(db, NOW);
    console.log(`[measure] warm engine ${r2.engineMs} ms`);
  });
});
