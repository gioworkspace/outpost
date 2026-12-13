/* OUTPOST service worker — generated at build time (see vite.config.ts). */
const VERSION = '__VERSION__';
const SHELL = `outpost-shell-${VERSION}`;
const DATA = 'outpost-data-v1';
const PRECACHE = __PRECACHE__;
const SNAPSHOT_TIMEOUT_MS = 6000;

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(SHELL).then((c) => c.addAll(PRECACHE)));
});

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter((k) => k.startsWith('outpost-shell-') && k !== SHELL).map((k) => caches.delete(k)));
    await self.clients.claim();
  })());
});

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

function timeout(ms) { return new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms)); }

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;

  if (url.pathname === '/api/snapshot') {
    // Network-first with timeout; last good snapshot as offline fallback (labelled by the app).
    event.respondWith((async () => {
      const cache = await caches.open(DATA);
      try {
        const res = await Promise.race([fetch(req, { cache: 'no-store' }), timeout(SNAPSHOT_TIMEOUT_MS)]);
        if (res.ok) {
          const body = await res.clone().text();
          await cache.put('/api/snapshot', new Response(body, { headers: { 'Content-Type': 'application/json', 'X-Outpost-Cached-At': new Date().toISOString() } }));
          return res;
        }
        const cached = await cache.match('/api/snapshot');
        return cached ? withHeader(cached, 'X-Outpost-Offline', `http_${res.status}`) : res;
      } catch (e) {
        const cached = await cache.match('/api/snapshot');
        if (cached) return withHeader(cached, 'X-Outpost-Offline', 'network');
        return new Response(JSON.stringify({ error: 'offline_no_cache' }), { status: 503, headers: { 'Content-Type': 'application/json' } });
      }
    })());
    return;
  }
  if (url.pathname.startsWith('/api/')) return;

  if (req.mode === 'navigate') {
    event.respondWith((async () => {
      try { return await fetch(req); } catch { return (await caches.match('/index.html')) || Response.error(); }
    })());
    return;
  }
  event.respondWith((async () => {
    const hit = await caches.match(req);
    if (hit) return hit;
    const res = await fetch(req);
    if (res.ok && (url.pathname.startsWith('/assets/') || url.pathname.startsWith('/geo/') || url.pathname.startsWith('/fonts/'))) {
      const c = await caches.open(SHELL);
      c.put(req, res.clone());
    }
    return res;
  })());
});

async function withHeader(res, k, v) {
  const h = new Headers(res.headers);
  h.set(k, v);
  return new Response(await res.text(), { status: 200, headers: h });
}
