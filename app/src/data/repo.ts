// Single snapshot repository: every screen derives from the same validated snapshot.
import { useSyncExternalStore } from 'react';
import type { Snapshot } from '../../../shared/types';
import { validateSnapshot } from './validate';

declare const __DEMO__: boolean;
export const DEMO: boolean = typeof __DEMO__ !== 'undefined' && __DEMO__;

export type LoadState = 'idle' | 'loading' | 'ready' | 'offline' | 'error';
export interface RepoState {
  snapshot: Snapshot | null;
  state: LoadState;
  offlineReason: string | null;
  error: string | null;
  fetchedAt: string | null;
  cachedAt: string | null;
}

const LS_KEY = 'outpost.snapshot.lastgood';
let st: RepoState = { snapshot: null, state: 'idle', offlineReason: null, error: null, fetchedAt: null, cachedAt: null };
const subs = new Set<() => void>();
function set(p: Partial<RepoState>) { st = { ...st, ...p }; subs.forEach((f) => f()); }
let inflight: Promise<void> | null = null;
let etag: string | null = null;

function restoreLastGood() {
  if (DEMO) return;
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (!raw) return;
    const { at, snap } = JSON.parse(raw) as { at: string; snap: unknown };
    const v = validateSnapshot(snap);
    if (!v.demo) set({ snapshot: v, cachedAt: at, state: 'offline', offlineReason: 'cache' });
  } catch { /* ignore */ }
}
restoreLastGood();

export function refresh(): Promise<void> {
  if (inflight) return inflight;
  inflight = (async () => {
    if (!st.snapshot) set({ state: 'loading' });
    try {
      if (DEMO) {
        const mod = await import('../../demo/snapshot.json');
        const v = validateSnapshot({ ...(mod.default as object), demo: true });
        set({ snapshot: v, state: 'ready', fetchedAt: new Date().toISOString(), error: null, offlineReason: null });
        return;
      }
      const ctrl = new AbortController();
      const t = setTimeout(() => ctrl.abort(), 10_000);
      const res = await fetch('/api/snapshot', { headers: etag ? { 'If-None-Match': etag } : {}, signal: ctrl.signal });
      clearTimeout(t);
      if (res.status === 304 && st.snapshot) { set({ state: 'ready', fetchedAt: new Date().toISOString(), offlineReason: null }); return; }
      if (!res.ok) throw new Error(res.status === 503 ? 'service_indisponible' : `http_${res.status}`);
      const offline = res.headers.get('X-Outpost-Offline');
      const v = validateSnapshot(await res.json());
      if (v.demo) throw new Error('demo_snapshot_refused'); // never present demo data as live
      etag = res.headers.get('ETag');
      if (!offline) { try { localStorage.setItem(LS_KEY, JSON.stringify({ at: new Date().toISOString(), snap: v })); } catch { /* quota */ } }
      set({ snapshot: v, state: offline ? 'offline' : 'ready', offlineReason: offline, cachedAt: offline ? res.headers.get('X-Outpost-Cached-At') : null, fetchedAt: new Date().toISOString(), error: null });
    } catch (e) {
      const msg = e instanceof Error ? (e.name === 'AbortError' ? 'délai dépassé' : e.message) : String(e);
      set({ state: st.snapshot ? 'offline' : 'error', error: msg, offlineReason: st.snapshot ? 'network' : null });
    } finally {
      inflight = null;
    }
  })();
  return inflight;
}

export function useRepo(): RepoState {
  return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => st);
}

/** Foreground + periodic (visible only) refresh. No background polling, no notifications. */
export function startAutoRefresh() {
  refresh();
  let timer: ReturnType<typeof setInterval> | null = null;
  const arm = () => { if (timer) clearInterval(timer); timer = document.hidden ? null : setInterval(refresh, 5 * 60_000); };
  document.addEventListener('visibilitychange', () => { if (!document.hidden) refresh(); arm(); });
  window.addEventListener('online', () => refresh());
  arm();
}

export function isStale(s: Snapshot | null, now = Date.now()): boolean {
  if (!s) return true;
  return s.stale || !s.lastSuccessfulSync || now - Date.parse(s.lastSuccessfulSync) > 2 * 3600_000;
}
