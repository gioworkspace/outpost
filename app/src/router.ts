// Minimal history-API router (back/forward supported; no full page reloads).
import { useSyncExternalStore } from 'react';

export type Route =
  | { name: 'home' } | { name: 'radar' } | { name: 'news' } | { name: 'carte' } | { name: 'prep' }
  | { name: 'event'; id: string } | { name: 'article'; id: string } | { name: 'advice'; id: string } | { name: 'guide'; id: string };

export function parse(path: string): Route {
  const p = path.replace(/\/+$/, '') || '/';
  const m = p.match(/^\/(event|article|advice|guide)\/([\w:.\-]+)$/);
  if (m) return { name: m[1] as 'event', id: decodeURIComponent(m[2]) };
  const n = p.slice(1);
  if (n === 'radar' || n === 'news' || n === 'carte' || n === 'prep') return { name: n };
  return { name: 'home' };
}
export function toPath(r: Route): string {
  return r.name === 'home' ? '/' : 'id' in r ? `/${r.name}/${encodeURIComponent(r.id)}` : `/${r.name}`;
}

let current = { route: parse(location.pathname), dir: 'forward' as 'forward' | 'back', depth: (history.state?.depth as number) ?? 0 };
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

window.addEventListener('popstate', (e) => {
  const depth = (e.state?.depth as number) ?? 0;
  current = { route: parse(location.pathname), dir: depth < current.depth ? 'back' : 'forward', depth };
  emit();
});
if (!history.state) history.replaceState({ depth: 0 }, '');

export function navigate(r: Route) {
  const path = toPath(r);
  if (path === location.pathname) return;
  const depth = current.depth + 1;
  history.pushState({ depth }, '', path);
  current = { route: r, dir: 'forward', depth };
  emit();
}
export function back(fallback: Route = { name: 'home' }) {
  if (current.depth > 0) history.back();
  else { history.replaceState({ depth: 0 }, '', toPath(fallback)); current = { route: fallback, dir: 'back', depth: 0 }; emit(); }
}
export function useRoute() {
  return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => current);
}
