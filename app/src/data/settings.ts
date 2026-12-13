// Local-only preferences (no server-side personal data).
import { useSyncExternalStore } from 'react';

export interface Settings { scope: 'QC' | 'ON' | 'ATL' | 'CA'; motion: 'system' | 'reduce' }
const KEY = 'outpost.settings.v1';
const DEFAULTS: Settings = { scope: 'QC', motion: 'system' };
let state: Settings = load();
const subs = new Set<() => void>();
function load(): Settings {
  try { return { ...DEFAULTS, ...(JSON.parse(localStorage.getItem(KEY) ?? '{}') as Partial<Settings>) }; } catch { return DEFAULTS; }
}
export function setSettings(p: Partial<Settings>) {
  state = { ...state, ...p };
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* private mode */ }
  subs.forEach((f) => f());
}
export function useSettings(): Settings {
  return useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => state);
}
export function prefersReducedMotion(s: Settings = state): boolean {
  return s.motion === 'reduce' || (typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)').matches);
}
