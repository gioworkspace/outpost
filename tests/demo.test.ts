// Builds app/demo/snapshot.json (DEMO build only) by running the REAL engine on the labelled test fixtures.
import { it } from 'vitest';
import fs from 'node:fs';
import { createSqliteD1 } from './d1-sqlite';
import { runPipeline } from '../worker/src/pipeline';
import { SOURCES } from '../shared/sources';
import { NOW, NEWS, ecccFreezingRain, ecccEmpty, nwsEmpty, usgs, gdacsEmpty } from './fixtures/builders';

it.runIf(process.env.WRITE_DEMO === '1')('writes the demo snapshot', async () => {
  const routes: Record<string, () => string> = { 'eccc-qc': () => ecccFreezingRain(), 'eccc-ca': ecccEmpty, 'nws-border': nwsEmpty, 'nws-extreme': nwsEmpty, 'usgs-sig': usgs, gdacs: gdacsEmpty,
    'rc-grands-titres': NEWS.rcGrands, 'cbc-canada': NEWS.cbcCanada, 'globalnews-canada': NEWS.globalCanada, ledevoir: NEWS.ledevoir, lapresse: NEWS.lapresse, 'npr-news': NEWS.npr, 'bbc-world': NEWS.bbcWorld, 'f24-fr': NEWS.f24, aljazeera: NEWS.aljazeera };
  const fetchImpl = (async (u: RequestInfo | URL) => { const id = SOURCES.find((s) => s.url === String(u))?.id ?? ''; return routes[id] ? new Response(routes[id](), { status: 200 }) : new Response('x', { status: 503 }); }) as typeof fetch;
  const db = createSqliteD1();
  await runPipeline(db, { now: () => NOW, fetchImpl, sourceIds: SOURCES.map((s) => s.id) });
  const row = await db.prepare(`SELECT payload_json FROM snapshots WHERE version = (SELECT value FROM meta WHERE key='latest_snapshot')`).first<{ payload_json: string }>();
  const snap = JSON.parse(row!.payload_json);
  snap.demo = true;
  fs.writeFileSync('app/demo/snapshot.json', JSON.stringify(snap));
});
