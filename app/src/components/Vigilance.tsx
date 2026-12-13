import { SEV_FR, SEV_LEVEL } from '../labels';
import type { Vigilance as V } from '../../../shared/types';

export function Vigilance({ v, onOpen }: { v: V | null; onOpen: () => void }) {
  const level = v?.level ?? 'unknown';
  const n = SEV_LEVEL[level];
  return (
    <button className={`vig ${n === 0 ? 'unknown' : ''}`} onClick={onOpen} aria-label={`Niveau de vigilance ${v?.scopeLabel ?? ''} : ${SEV_FR[level]}. Toucher pour la justification.`}>
      <span className="vig-label" aria-hidden="true">Niveau de<br />vigilance</span>
      <span className="vig-div" aria-hidden="true" />
      <span className="vig-bar" aria-hidden="true">
        {[1, 2, 3, 4, 5].map((i) => <span key={i} className="vig-seg" />)}
        {n > 0 ? <span className="vig-ind" style={{ left: `${((n - 0.5) / 5) * 100}%`, ['--ind' as string]: `var(--seg${n})` }} /> : null}
      </span>
      <span className={`badge lvl-${level}`} aria-hidden="true">{SEV_FR[level]}</span>
    </button>
  );
}
