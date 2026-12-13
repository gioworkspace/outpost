import { navigate } from '../router';
import { useRepo } from '../data/repo';
import { useSettings } from '../data/settings';
import { checkKey, useChecks } from '../data/checks';
import { CompactHeader, StatusLine, useNow } from '../components/common';
import { CAT_FR, CONF_FR, LIKELY_FR, PREC_FR, REGION_FR, SEV_FR, STATUS_FR, img } from '../labels';
import { formatDateTimeFr, relativeFr } from '../../../shared/time';
import { GUIDES, templateById } from '../../../shared/advice';
import { SCOPES } from '../../../shared/scopes';
import { Check } from './Prep';
import { eventImage } from './Radar';

const ext = { target: '_blank', rel: 'noopener noreferrer' } as const;
const NotFound = ({ what }: { what: string }) => <div className="detail"><h1>{what} introuvable</h1><p>Cet élément n’est plus dans les données actuelles (expiré ou retiré).</p></div>;

export function EventDetail({ id }: { id: string }) {
  const { snapshot } = useRepo();
  const { scope } = useSettings();
  const e = snapshot?.events.find((x) => x.id === id);
  const arts = snapshot?.articles.filter((a) => e?.articleIds.includes(a.id)) ?? [];
  const members = SCOPES[scope]?.members ?? ['QC'];
  const local = e?.scopes.some((s) => members.includes(s) || s === 'CA');
  return (
    <div className="content">
      <CompactHeader title={e ? e.title : 'Événement'} />
      {!e ? <NotFound what="Événement" /> : (
        <div className="detail">
          <figure className="illus" style={{ margin: 0 }}><img className="thumb" src={img(eventImage(e))} alt="" style={{ width: '100%', aspectRatio: '16 / 7' }} /><figcaption>Illustration — ne représente pas l’événement</figcaption></figure>
          <p style={{ marginTop: 12 }}><span className={`badge lvl-${e.severity}`}>{SEV_FR[e.severity]}</span> <span className="chip" style={{ marginLeft: 8 }}>{CAT_FR[e.category]}</span>{e.escalating ? <span className="chip" style={{ marginLeft: 8, borderColor: 'var(--elevated)' }}>En escalade</span> : null}</p>
          <h1>{e.title}</h1>
          <h2>Ce qui est connu</h2><p>{e.summary || 'Aucun résumé fourni par la source.'}</p>
          <h2>Ce qui pourrait arriver</h2>
          <p>{e.official ? (e.status === 'forecast' ? `Prévision officielle : début prévu ${formatDateTimeFr(e.startsAt)}, fin prévue ${formatDateTimeFr(e.expiresAt)}.` : `Selon la source officielle, l’alerte est en vigueur jusqu’à ${formatDateTimeFr(e.expiresAt)}.`) : 'Aucune projection : situation rapportée par les médias, sans prévision officielle. Aucune probabilité n’est calculée.'}</p>
          <h2>Évaluation</h2>
          <dl className="kv"><dt>Statut</dt><dd>{STATUS_FR[e.status]}</dd><dt>Gravité</dt><dd>{SEV_FR[e.severity]}</dd><dt>Probabilité</dt><dd>{e.official ? LIKELY_FR[e.likelihood] : LIKELY_FR.unknown}</dd><dt>Confiance</dt><dd>{CONF_FR[e.confidence]}</dd><dt>Source</dt><dd>{e.official ? 'Officielle' : 'Médias indépendants corroborés'}</dd><dt>Mise à jour</dt><dd>{formatDateTimeFr(e.updatedAt)}</dd><dt>Révision</dt><dd>{formatDateTimeFr(e.reviewAt)}</dd></dl>
          <h2>Justification</h2><p>{e.rationale}</p>
          <h2>Géographie</h2>
          {e.locations.length ? <ul>{e.locations.map((l, i) => <li key={i}>{l.label} — {PREC_FR[l.precision]} ({l.lat.toFixed(2)}, {l.lon.toFixed(2)}). {l.provenance}.</li>)}</ul> : <p>Non localisé (portée nationale ou lieu ambigu) : non affiché sur la carte.</p>}
          <h2>Impact local potentiel</h2><p>{local ? `Touche votre région de vigilance (${SCOPES[scope]?.label}).` : `Hors de votre région de vigilance (${SCOPES[scope]?.label}) : impact local indirect ou nul selon les données actuelles.`}</p>
          <h2>Incertitude</h2><p>{e.official ? 'Les alertes officielles peuvent être modifiées, prolongées ou levées; OUTPOST suit la source.' : 'Information médiatique : peut évoluer ou être corrigée. Gravité plafonnée tant qu’aucune source officielle ne confirme.'}</p>
          {e.advice.length ? <><h2>Préparation liée</h2>{e.advice.map((a) => <p key={a.id}><button className="btn" onClick={() => navigate({ name: 'advice', id: a.id })}>{a.title}</button></p>)}</> : null}
          <h2>Sources ({e.sources.length})</h2>
          <ul>{e.sources.slice(0, 12).map((s, i) => <li key={i}><a href={s.url} {...ext}>{s.publisher}</a>{s.publishedAt ? ` — ${formatDateTimeFr(s.publishedAt)}` : ''}</li>)}</ul>
          {arts.length ? <><h2>Articles liés</h2>{arts.slice(0, 8).map((a) => <p key={a.id}><button className="btn" style={{ textAlign: 'left' }} onClick={() => navigate({ name: 'article', id: a.id })}>{a.title}</button></p>)}</> : null}
        </div>
      )}
      <StatusLine />
    </div>
  );
}

export function ArticleDetail({ id }: { id: string }) {
  const { snapshot } = useRepo();
  const now = useNow();
  const a = snapshot?.articles.find((x) => x.id === id);
  const others = a ? snapshot!.articles.filter((x) => x.clusterId === a.clusterId && x.id !== a.id) : [];
  const ev = a?.eventId ? snapshot?.events.find((e) => e.id === a.eventId) : null;
  return (
    <div className="content">
      <CompactHeader title={a ? a.title : 'Article'} />
      {!a ? <NotFound what="Article" /> : (
        <div className="detail">
          <figure className="illus" style={{ margin: 0 }}><img className="thumb" src={img(a.imageCategory)} alt="" style={{ width: '100%', aspectRatio: '16 / 7' }} /><figcaption>Illustration — ne représente pas l’article</figcaption></figure>
          <p style={{ marginTop: 12 }}><span className="chip">{REGION_FR[a.region]}</span></p>
          <h1 lang={a.language}>{a.title}</h1>
          <dl className="kv"><dt>Éditeur</dt><dd>{a.publisher}</dd><dt>Publié</dt><dd>{a.publishedAt ? `${formatDateTimeFr(a.publishedAt)} (${relativeFr(a.publishedAt, now)})` : 'Date inconnue'}</dd>{a.updatedAt ? <><dt>Mis à jour</dt><dd>{formatDateTimeFr(a.updatedAt)}</dd></> : null}<dt>Langue</dt><dd>{a.language === 'fr' ? 'Français' : 'Anglais (original, non traduit)'}</dd></dl>
          {a.excerpt ? <><h2>Extrait fourni par {a.publisher}</h2><p lang={a.language}>« {a.excerpt} »</p></> : null}
          <p><a className="btn" href={a.url} {...ext}>Lire l’article original ↗</a></p>
          {ev ? <><h2>Événement lié</h2><p><button className="btn" onClick={() => navigate({ name: 'event', id: ev.id })}>{ev.title} — {SEV_FR[ev.severity]}</button></p></> : null}
          {others.length ? <><h2>Même sujet ({a.clusterSize} source{a.clusterSize > 1 ? 's' : ''} indépendante{a.clusterSize > 1 ? 's' : ''})</h2><ul>{others.slice(0, 8).map((o) => <li key={o.id}><a href={o.url} {...ext}>{o.publisher}</a> — {o.title}</li>)}</ul></> : null}
        </div>
      )}
      <StatusLine />
    </div>
  );
}

export function AdviceDetail({ id }: { id: string }) {
  const { snapshot } = useRepo();
  const { checks } = useChecks();
  const e = snapshot?.events.find((x) => x.advice.some((a) => a.id === id));
  const a = e?.advice.find((x) => x.id === id);
  const tpl = templateById(id.split(':')[0]);
  return (
    <div className="content">
      <CompactHeader title={a ? a.title : 'Préparation'} />
      {!a || !e ? <NotFound what="Recommandation" /> : (
        <div className="detail">
          <h1>{a.title}</h1>
          <p><button className="btn" onClick={() => navigate({ name: 'event', id: e.id })}>Risque lié : {e.title}</button></p>
          <h2>Pourquoi</h2><p>{a.rationale}</p>
          <dl className="kv"><dt>Urgence</dt><dd>{a.urgency === 'immediate' ? 'Immédiate' : a.urgency === 'soon' ? 'Bientôt' : 'Routine'}</dd><dt>Valide jusqu’à</dt><dd>{formatDateTimeFr(a.expiresAt)}</dd><dt>Version</dt><dd>{a.version}</dd></dl>
          <h2>À faire</h2>
          <ul className="checks">{a.items.map((it) => <Check key={it.id} k={checkKey(a.id, a.version, it.id)} text={it.text} checks={checks} />)}</ul>
          <p style={{ fontSize: 12.5 }}>Quantités : adaptez au nombre de personnes et d’animaux du foyer (repère officiel : 2 L d’eau par personne par jour, au moins 72 h).</p>
          <h2>Sécurité</h2><p>{a.safety}</p>
          <h2>Sources</h2><ul>{tpl?.sources.map((s) => <li key={s.url}><a href={s.url} target="_blank" rel="noopener noreferrer">{s.label}</a></li>)}{e.sources.slice(0, 3).map((s, i) => <li key={i}><a href={s.url} target="_blank" rel="noopener noreferrer">{s.publisher}</a></li>)}</ul>
          <p style={{ fontSize: 12 }}>Information générale de préparation, pas un avis médical ou une consigne d’urgence individualisée. Danger immédiat : 911.</p>
        </div>
      )}
      <StatusLine />
    </div>
  );
}

export function GuideDetail({ id }: { id: string }) {
  const g = GUIDES.find((x) => x.id === id);
  return (
    <div className="content">
      <CompactHeader title={g ? g.title : 'Guide'} />
      {!g ? <NotFound what="Guide" /> : (
        <div className="detail">
          <h1>{g.title}</h1>
          <ol style={{ paddingLeft: 20 }}>{g.steps.map((s, i) => <li key={i} style={{ marginBottom: 8, color: 'var(--text-2)', fontSize: 14, lineHeight: 1.45 }}>{s}</li>)}</ol>
          <h2>Sources officielles</h2><ul>{g.sources.map((s) => <li key={s.url}><a href={s.url} target="_blank" rel="noopener noreferrer">{s.label}</a></li>)}</ul>
        </div>
      )}
    </div>
  );
}
