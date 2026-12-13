// Bounded, allowlisted feed fetching: conditional GET, timeout, byte cap, manual redirect validation.
import { ALLOWED_HOSTS } from '../../shared/sources';

export interface FetchOutcome {
  status: number;
  notModified: boolean;
  text: string | null;
  etag: string | null;
  lastModified: string | null;
  bytes: number;
  finalUrl: string;
  error?: string;
}

const MAX_REDIRECTS = 3;
function hostAllowed(h: string): boolean {
  if (ALLOWED_HOSTS.has(h)) return true;
  // same registrable domain as an allowlisted host (e.g. www.x.com → x.com)
  for (const a of ALLOWED_HOSTS) {
    const parts = a.split('.');
    const n = parts.length >= 3 && parts[parts.length - 1].length === 2 && parts[parts.length - 2].length <= 3 ? 3 : 2;
    const base = parts.slice(-n).join('.');
    if (h === base || h.endsWith(`.${base}`)) return true;
  }
  return false;
}

export async function fetchCapped(
  url: string,
  opts: { etag?: string | null; lastModified?: string | null; maxBytes: number; timeoutMs: number; userAgent: string; fetchImpl?: typeof fetch },
): Promise<FetchOutcome> {
  const f = opts.fetchImpl ?? fetch;
  let current = url;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort('timeout'), opts.timeoutMs);
  try {
    for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
      const u = new URL(current);
      if (u.protocol !== 'https:' || !hostAllowed(u.hostname)) return fail(0, current, `host_not_allowed:${u.hostname}`);
      const headers: Record<string, string> = { 'User-Agent': opts.userAgent, Accept: 'application/rss+xml, application/atom+xml, application/geo+json, application/json, application/xml, text/xml;q=0.9, */*;q=0.5' };
      if (hop === 0 && opts.etag) headers['If-None-Match'] = opts.etag;
      if (hop === 0 && opts.lastModified) headers['If-Modified-Since'] = opts.lastModified;
      const res = await f(current, { headers, redirect: 'manual', signal: ctrl.signal });
      if (res.status >= 300 && res.status < 400 && res.status !== 304) {
        const loc = res.headers.get('location');
        if (!loc) return fail(res.status, current, 'redirect_without_location');
        current = new URL(loc, current).toString();
        continue;
      }
      if (res.status === 304) return { status: 304, notModified: true, text: null, etag: opts.etag ?? null, lastModified: opts.lastModified ?? null, bytes: 0, finalUrl: current };
      if (!res.ok) return fail(res.status, current, `http_${res.status}`);
      const len = Number(res.headers.get('content-length') ?? '0');
      if (len > opts.maxBytes) { await res.body?.cancel(); return fail(res.status, current, `too_large:${len}`); }
      const reader = res.body?.getReader();
      if (!reader) return fail(res.status, current, 'no_body');
      const chunks: Uint8Array[] = [];
      let total = 0;
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        total += value.byteLength;
        if (total > opts.maxBytes) { await reader.cancel(); return fail(res.status, current, `too_large:>${opts.maxBytes}`); }
        chunks.push(value);
      }
      const buf = new Uint8Array(total);
      let o = 0;
      for (const c of chunks) { buf.set(c, o); o += c.byteLength; }
      const ct = res.headers.get('content-type') ?? '';
      const charset = /charset=([\w-]+)/i.exec(ct)?.[1]?.toLowerCase();
      let text: string;
      try { text = new TextDecoder(charset && charset !== 'utf8' ? charset : 'utf-8').decode(buf); } catch { text = new TextDecoder('utf-8').decode(buf); }
      return { status: res.status, notModified: false, text, etag: res.headers.get('etag'), lastModified: res.headers.get('last-modified'), bytes: total, finalUrl: current };
    }
    return fail(0, current, 'too_many_redirects');
  } catch (e) {
    return fail(0, current, e instanceof Error ? (e.name === 'AbortError' ? 'timeout' : e.message.slice(0, 120)) : String(e).slice(0, 120));
  } finally {
    clearTimeout(timer);
  }
}

function fail(status: number, url: string, error: string): FetchOutcome {
  return { status, notModified: false, text: null, etag: null, lastModified: null, bytes: 0, finalUrl: url, error };
}
