// Read-only public API: GET /api/snapshot, GET /api/health. Shared by the Worker and the Pages Function.
import type { DB } from './db';

let memo: { version: string; body: string; at: number } | null = null;
const buckets = new Map<string, { tokens: number; at: number }>();

function rateLimited(ip: string, now: number): boolean {
  // Best-effort per-isolate token bucket (free-tier friendly; no paid rate limiting product)
  const b = buckets.get(ip) ?? { tokens: 30, at: now };
  b.tokens = Math.min(30, b.tokens + ((now - b.at) / 1000) * 0.5);
  b.at = now;
  if (buckets.size > 5000) buckets.clear();
  buckets.set(ip, b);
  if (b.tokens < 1) return true;
  b.tokens -= 1;
  return false;
}

const SECURITY_HEADERS: Record<string, string> = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'",
};

export async function handleApi(req: Request, db: DB | undefined, corsOrigin: string | null): Promise<Response> {
  const url = new URL(req.url);
  const origin = req.headers.get('Origin');
  const cors: Record<string, string> = {};
  if (corsOrigin && origin && origin === corsOrigin) { cors['Access-Control-Allow-Origin'] = origin; cors['Vary'] = 'Origin'; }
  const json = (status: number, body: unknown, extra: Record<string, string> = {}) =>
    new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', ...SECURITY_HEADERS, ...cors, ...extra } });

  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: { ...cors, 'Access-Control-Allow-Methods': 'GET', 'Access-Control-Max-Age': '86400' } });
  if (req.method !== 'GET' && req.method !== 'HEAD') return json(405, { error: 'method_not_allowed' });
  if ([...url.searchParams.keys()].some((k) => k !== 'v')) return json(400, { error: 'unsupported_query' });
  const ip = req.headers.get('CF-Connecting-IP') ?? 'local';
  if (rateLimited(ip, Date.now())) return json(429, { error: 'rate_limited' }, { 'Retry-After': '30' });
  if (!db) return json(503, { error: 'database_not_bound', hint: 'Bind the D1 database as DB.' });

  try {
    if (url.pathname === '/api/health') {
      const latest = await db.prepare(`SELECT key, value FROM meta WHERE key IN ('latest_snapshot', 'latest_snapshot_at')`).all<{ key: string; value: string }>();
      const src = await db.prepare('SELECT id, last_success, last_error, last_error_at, enabled FROM sources ORDER BY id').all();
      const m = Object.fromEntries(latest.results.map((r) => [r.key, r.value]));
      return json(200, { ok: true, latestSnapshot: m.latest_snapshot ?? null, latestSnapshotAt: m.latest_snapshot_at ?? null, sources: src.results });
    }
    if (url.pathname === '/api/snapshot') {
      const now = Date.now();
      let version: string | undefined;
      if (memo && now - memo.at < 60_000) version = memo.version;
      else {
        const r = await db.prepare(`SELECT value FROM meta WHERE key = 'latest_snapshot'`).first<{ value: string }>();
        version = r?.value;
      }
      if (!version) return json(503, { error: 'no_snapshot_yet', hint: 'The scheduled Worker has not completed a sync yet.' });
      const etag = `"${version}"`;
      if (req.headers.get('If-None-Match') === etag && memo?.version === version) {
        return new Response(null, { status: 304, headers: { ETag: etag, 'Cache-Control': 'public, max-age=60', ...cors } });
      }
      if (!memo || memo.version !== version || now - memo.at >= 60_000) {
        const row = await db.prepare('SELECT payload_json FROM snapshots WHERE version = ?').bind(version).first<{ payload_json: string }>();
        if (!row) return json(503, { error: 'snapshot_missing' });
        memo = { version, body: row.payload_json, at: now };
      }
      // A rebuilt snapshot with identical content keeps its version id, so ETag also covers generatedAt staleness via max-age.
      return new Response(req.method === 'HEAD' ? null : memo.body, {
        status: 200,
        headers: { 'Content-Type': 'application/json; charset=utf-8', ETag: etag, 'Cache-Control': 'public, max-age=60, stale-while-revalidate=240', ...SECURITY_HEADERS, ...cors },
      });
    }
    return json(404, { error: 'not_found' });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (/no such table/i.test(msg)) return json(503, { error: 'no_snapshot_yet', hint: 'The scheduled Worker has not completed its first run yet. Wait a few minutes.' });
    return json(500, { error: 'internal', detail: msg.slice(0, 100) });
  }
}
