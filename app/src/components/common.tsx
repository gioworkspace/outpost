import { useEffect, useRef, useState, type ReactNode } from 'react';
import { back } from '../router';
import { isStale, useRepo, DEMO } from '../data/repo';
import { formatDateTimeFr } from '../../../shared/time';

export function SecHeader({ page, title }: { page: 'radar' | 'news' | 'prep' | 'carte'; title: string }) {
  const h1 = useRef<HTMLHeadingElement>(null);
  useEffect(() => { h1.current?.focus({ preventScroll: true }); }, []);
  return (
    <header className="sec-header">
      <img src={`/assets/derived/header_${page}_full.png`} alt="" decoding="async" />
      <h1 className="sr-only" tabIndex={-1} ref={h1}>{title}</h1>
      <button className="hit back-hit" aria-label="Retour" onClick={() => back()} />
    </header>
  );
}

export function CompactHeader({ title }: { title: string }) {
  const h1 = useRef<HTMLHeadingElement>(null);
  useEffect(() => { h1.current?.focus({ preventScroll: true }); }, []);
  return (
    <header className="sec-header">
      <img src="/assets/kit/header_radar.png" alt="" decoding="async" />
      <h1 className="sr-only" tabIndex={-1} ref={h1}>{title}</h1>
      <button className="hit back-hit" aria-label="Retour" onClick={() => back()} />
    </header>
  );
}

export function Seg<T extends string>({ options, value, onChange, label }: { options: { id: T; label: string }[]; value: T; onChange: (v: T) => void; label: string }) {
  const i = Math.max(0, options.findIndex((o) => o.id === value));
  const w = 100 / options.length;
  return (
    <div className="seg" role="tablist" aria-label={label}>
      <span className="seg-hl" style={{ left: `calc(${i * w}% + 3px)`, width: `calc(${w}% - 6px)` }} aria-hidden="true" />
      {options.map((o) => (
        <button key={o.id} role="tab" aria-selected={o.id === value} onClick={() => onChange(o.id)}>{o.label}</button>
      ))}
    </div>
  );
}

/** Mandatory freshness / offline / demo labelling. */
export function StatusLine() {
  const { snapshot, state, error, cachedAt } = useRepo();
  if (DEMO) return <div className="status-line warn"><span>DÉMO — données fictives de test, pas des nouvelles réelles</span></div>;
  if (state === 'loading' && !snapshot) return <div className="status-line"><span>Chargement des données…</span></div>;
  if (!snapshot) return <div className="status-line warn" role="status"><span>Données indisponibles ({error ?? 'erreur'}). Réessai automatique.</span></div>;
  const stale = isStale(snapshot);
  const off = state === 'offline';
  return (
    <div className={`status-line ${stale || off ? 'warn' : ''}`} role="status">
      <span>{off ? `Hors ligne — dernières données (${formatDateTimeFr(cachedAt ?? snapshot.generatedAt)})` : stale ? 'Données périmées — synchronisation en retard' : `Synchro : ${formatDateTimeFr(snapshot.lastSuccessfulSync)}`}</span>
      <span>{snapshot.coverage.sourcesHealthy}/{snapshot.coverage.sourcesEnabled} sources</span>
    </div>
  );
}

export function Sheet({ onClose, children, label }: { onClose: () => void; children: ReactNode; label: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    ref.current?.focus();
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="sheet-back" onClick={onClose}>
      <div className="sheet" role="dialog" aria-modal="true" aria-label={label} tabIndex={-1} ref={ref} onClick={(e) => e.stopPropagation()}>
        {children}
        <p style={{ marginTop: 16 }}><button className="btn" onClick={onClose}>Fermer</button></p>
      </div>
    </div>
  );
}

export function useNow(intervalMs = 60_000) {
  const { snapshot } = useRepo();
  const [real, setNow] = useState(() => new Date());
  // DEMO fixtures carry their own clock so relative times stay coherent
  const now = DEMO && snapshot ? new Date(snapshot.generatedAt) : real;
  useEffect(() => { const t = setInterval(() => setNow(new Date()), intervalMs); return () => clearInterval(t); }, [intervalMs]);
  return now;
}

/** Per-screen UI state that survives navigation (filters, tabs). */
const uiState = new Map<string, unknown>();
export function usePersisted<T>(key: string, init: T): [T, (v: T) => void] {
  const [v, setV] = useState<T>(() => (uiState.has(key) ? (uiState.get(key) as T) : init));
  return [v, (x: T) => { uiState.set(key, x); setV(x); }];
}
