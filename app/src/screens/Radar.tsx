import { useMemo, useState } from 'react';
import { navigate } from '../router';
import { useRepo } from '../data/repo';
import { SecHeader, Seg, StatusLine, usePersisted, Sheet } from '../components/common';
import { Alert, CategoryIcon, Calendar, Info, Pulse, Trend } from '../components/icons';
import { CAT_FR, SEV_FR, SEV_LEVEL } from '../labels';
import type { Category, OutpostEvent } from '../../../shared/types';

type H = 'now' | '24' | '7' | '30';
const LIMIT: Record<H, number> = { now: 0, '24': 24, '7': 168, '30': 720 };
export const EVENT_IMG: Record<Category, string> = { weather: 'photo_storm', disaster: 'photo_cyclone', infrastructure: 'photo_network', supply: 'photo_cargo', fuel: 'photo_fuel', geopolitics: 'photo_geopolitics', health: 'photo_virus', other: 'photo_network' };

export function eventImage(e: OutpostEvent) {
  const t = e.title.toLowerCase();
  if (e.category === 'weather' && /verglas|freezing|ice/.test(t)) return 'photo_ice';
  if (e.category === 'weather' && /neige|snow|blizzard|hivern|winter/.test(t)) return 'photo_snowplow';
  if (e.category === 'infrastructure' && /panne|outage|électri|electri|hydro/.test(t)) return 'photo_electricity';
  return EVENT_IMG[e.category];
}

export function SevBar({ s }: { s: OutpostEvent['severity'] }) {
  const n = SEV_LEVEL[s];
  return <span className="sevbar" aria-hidden="true">{[1, 2, 3, 4, 5].map((i) => <i key={i} style={i <= n ? { background: `var(--seg${Math.min(5, Math.max(3, i))})` } : undefined} />)}</span>;
}

export function Radar() {
  const { snapshot } = useRepo();
  const [h, setH] = usePersisted<H>('radar.h', 'now');
  const [info, setInfo] = useState(false);
  const now = __DEMO__ ? Date.parse(snapshot?.generatedAt ?? "") || Date.now() : Date.now();
  const active = useMemo(() => (snapshot?.events ?? []).filter((e) => e.status !== 'resolved' && (!e.expiresAt || Date.parse(e.expiresAt) > now)), [snapshot, now]);
  const list = active.filter((e) => (e.horizonHours ?? 0) <= LIMIT[h]);
  const escal = list.filter((e) => e.escalating).length;
  const crit = list.filter((e) => e.official && (e.severity === 'high' || e.severity === 'critical') && e.expiresAt);
  const critH = crit.length ? Math.max(...crit.map((e) => Date.parse(e.expiresAt!) - now)) / 3600_000 : null;
  const critLabel = critH == null ? '—' : critH >= 48 ? `${Math.round(critH / 24)} J` : `${Math.max(1, Math.round(critH))} H`;
  return (
    <div className="content">
      <SecHeader page="radar" title="RADAR — Menaces émergentes, indicateurs, impacts potentiels" />
      <Seg label="Horizon" value={h} onChange={setH} options={[{ id: 'now', label: 'En cours' }, { id: '24', label: '24 h' }, { id: '7', label: '7 j' }, { id: '30', label: '30 j' }]} />
      <div className="list fade" key={h}>
        {list.length === 0 ? <div className="empty">Aucune menace active appuyée par des preuves pour cet horizon. Aucune menace n’est préférable à une fausse menace.</div> : list.map((e) => (
          <button key={e.id} className="row" onClick={() => navigate({ name: 'event', id: e.id })}>
            <img className="thumb" src={`/assets/kit/${eventImage(e)}.png`} alt="" loading="lazy" />
            <span style={{ minWidth: 0 }}>
              <span className="row-title"><CategoryIcon category={e.category} />{CAT_FR[e.category]}</span>
              <span className="row-sub" style={{ display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden' }}>{e.title}</span>
            </span>
            <span className="row-right">
              <span className={`badge lvl-${e.severity}`}>{SEV_FR[e.severity]}</span>
              <SevBar s={e.severity} />
            </span>
            <span className="sr-only">{e.official ? 'Source officielle' : 'Sources médiatiques corroborées'}</span>
          </button>
        ))}
      </div>
      <section className="summary" aria-label="Synthèse radar">
        <div className="summary-h"><Pulse />Synthèse radar<button aria-label="Explication de la synthèse" onClick={() => setInfo(true)}><Info /></button></div>
        <div className="summary-grid">
          <div><Alert /><div className="summary-fig">{list.length}</div><div className="summary-cap">Alertes actives</div></div><i />
          <div><Trend /><div className="summary-fig">{escal}</div><div className="summary-cap">En escalade</div></div><i />
          <div><Calendar /><div className="summary-fig">{critLabel}</div><div className="summary-cap">{critH == null ? 'Période critique : indéterminée' : 'Période critique'}</div></div>
        </div>
      </section>
      <StatusLine />
      {info ? <Sheet label="Synthèse radar" onClose={() => setInfo(false)}><h2>Synthèse radar</h2><p>Alertes actives : événements officiels ou corroborés par au moins deux sources indépendantes, dans l’horizon choisi. En escalade : gravité relevée au cours des dernières 24 h. Période critique : jusqu’à la fin prévue de l’alerte officielle de niveau élevé ou critique la plus longue; « indéterminée » s’il n’y en a pas. Aucune probabilité n’est inventée.</p></Sheet> : null}
    </div>
  );
}
