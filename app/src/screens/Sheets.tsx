import { Sheet } from '../components/common';
import { navigate } from '../router';
import { useRepo, DEMO } from '../data/repo';
import { setSettings, useSettings } from '../data/settings';
import { SEV_FR } from '../labels';
import { formatDateTimeFr } from '../../../shared/time';
import { SOURCES } from '../../../shared/sources';
import type { Vigilance } from '../../../shared/types';

export function VigilanceSheet({ v, onClose }: { v: Vigilance | null; onClose: () => void }) {
  const { snapshot } = useRepo();
  return (
    <Sheet label="Niveau de vigilance" onClose={onClose}>
      <h2>Vigilance — {v?.scopeLabel ?? 'inconnue'}</h2>
      <p><span className={`badge lvl-${v?.level ?? 'unknown'}`}>{SEV_FR[v?.level ?? 'unknown']}</span></p>
      <p>{v?.rationale ?? 'Aucune donnée disponible.'}</p>
      <p style={{ fontSize: 12 }}>Évalué le {formatDateTimeFr(v?.assessedAt ?? null)}. Règle transparente : maximum des preuves dans la région (alertes officielles prioritaires, médias corroborés plafonnés), sans addition d’articles. Heuristique, pas une prévision calibrée.</p>
      {(v?.eventIds ?? []).map((id) => { const e = snapshot?.events.find((x) => x.id === id); return e ? <p key={id}><button className="btn" onClick={() => { onClose(); navigate({ name: 'event', id }); }}>{e.title}</button></p> : null; })}
    </Sheet>
  );
}

export function SettingsSheet({ onClose }: { onClose: () => void }) {
  const s = useSettings();
  const { snapshot, state } = useRepo();
  const health = snapshot?.sourcesHealth ?? [];
  return (
    <Sheet label="Réglages" onClose={onClose}>
      <h2>Réglages</h2>
      <div className="settings-group"><h3>Région de vigilance</h3>
        <div className="radio">{([['QC', 'Québec'], ['ON', 'Ontario'], ['ATL', 'Atlantique'], ['CA', 'Canada']] as const).map(([id, l]) => <button key={id} aria-pressed={s.scope === id} onClick={() => setSettings({ scope: id })}>{l}</button>)}</div>
        <p style={{ fontSize: 12 }}>Choix manuel, conservé sur cet appareil seulement. Aucune position n’est envoyée au serveur.</p>
      </div>
      <div className="settings-group"><h3>Animations</h3>
        <div className="radio">{([['system', 'Selon le système'], ['reduce', 'Réduites']] as const).map(([id, l]) => <button key={id} aria-pressed={s.motion === id} onClick={() => setSettings({ motion: id })}>{l}</button>)}</div>
      </div>
      <div className="settings-group"><h3>Données</h3>
        <p style={{ fontSize: 13 }}>{DEMO ? 'MODE DÉMO : données fictives de test.' : `État : ${state}. Dernière synchro réussie : ${formatDateTimeFr(snapshot?.lastSuccessfulSync ?? null)}. Version ${snapshot?.version ?? '—'}.`}</p>
        {health.map((h) => {
          const src = SOURCES.find((x) => x.id === h.id);
          const color = !h.enabled ? '#55656b' : h.lastError && (!h.lastSuccess || (h.lastErrorAt ?? '') > h.lastSuccess) ? 'var(--critical)' : h.stale ? 'var(--caution)' : 'var(--aurora)';
          return <div key={h.id} className="src"><i style={{ background: color }} /><span>{h.name}{h.enabled ? '' : ' (désactivée)'}</span><small>{h.lastSuccess ? `OK ${formatDateTimeFr(h.lastSuccess)}` : 'jamais synchronisée'}{h.lastError ? ` · erreur : ${h.lastError}` : ''} · {src?.attribution}</small></div>;
        })}
      </div>
      <div className="settings-group"><h3>Confidentialité</h3>
        <p style={{ fontSize: 13 }}>Pas de compte, pas de suivi, pas de notifications. Les cases cochées et vos réglages restent sur cet appareil. Le recentrage de la carte utilise votre position seulement si vous le demandez, sans l’enregistrer.</p>
      </div>
      <div className="settings-group"><h3>Licences et attributions</h3>
        <p style={{ fontSize: 12 }}>Titres et liens appartiennent à leurs éditeurs; aucun article complet n’est copié. Les photos sont des illustrations fournies avec l’application et ne représentent pas les événements. Carte : Natural Earth (domaine public). Polices Manrope et Inter (SIL Open Font License). Données officielles : ECCC (Licence du gouvernement ouvert – Canada), NOAA/NWS et USGS (domaine public), GDACS, OMS, Centre canadien pour la cybersécurité.</p>
      </div>
      <div className="settings-group"><h3>Installer</h3><p style={{ fontSize: 13 }}>Safari › Partager › « Sur l’écran d’accueil ».</p></div>
    </Sheet>
  );
}
