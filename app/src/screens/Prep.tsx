import { navigate } from '../router';
import { useRepo } from '../data/repo';
import { useSettings } from '../data/settings';
import { checkKey, setCheck, useChecks } from '../data/checks';
import { SecHeader, Seg, StatusLine, usePersisted } from '../components/common';
import { AdviceIcon, Chevron } from '../components/icons';
import { LIKELY_FR, SEV_FR, img } from '../labels';
import { BASELINE_KIT, GUIDES, templateById } from '../../../shared/advice';
import { SCOPES } from '../../../shared/scopes';
import { severityRank, type Advice, type OutpostEvent } from '../../../shared/types';

export function Check({ k, text, checks }: { k: string; text: string; checks: Record<string, boolean> }) {
  const id = `c-${k.replace(/[^\w-]/g, '_')}`;
  return (
    <li className={`check ${checks[k] ? 'done' : ''}`}>
      <input type="checkbox" id={id} checked={!!checks[k]} onChange={(e) => setCheck(k, e.target.checked)} />
      <label htmlFor={id}>{text}</label>
    </li>
  );
}

export function adviceRows(events: OutpostEvent[], scope: string) {
  const members = SCOPES[scope]?.members ?? ['QC'];
  const rel = (e: OutpostEvent) => (e.scopes.some((s) => members.includes(s)) ? 2 : e.region === 'canada' ? 1 : 0);
  return events.filter((e) => e.status !== 'resolved').flatMap((e) => e.advice.map((a) => ({ a, e })))
    .sort((x, y) => rel(y.e) - rel(x.e) || severityRank(y.e.severity) - severityRank(x.e.severity));
}

function AdviceCard({ a, e, checks }: { a: Advice; e: OutpostEvent; checks: Record<string, boolean> }) {
  const tpl = templateById(a.id.split(':')[0]);
  return (
    <article className="prep-card">
      <img className="thumb" src={img(tpl?.image ?? 'photo_containers')} alt="" loading="lazy" />
      <div style={{ minWidth: 0 }}>
        <div className="prep-head">
          <AdviceIcon icon={tpl?.icon ?? 'box'} />
          <div style={{ flex: 1, minWidth: 0 }}>
            <div className="prep-title">{a.title}</div>
            <div className="prep-sub">{e.regionLabel} – {e.official ? LIKELY_FR[e.likelihood] : LIKELY_FR.unknown}</div>
          </div>
          <span className={`badge lvl-${e.severity}`} style={{ fontSize: 11, padding: '3px 10px' }}>{SEV_FR[e.severity]}</span>
        </div>
        <ul className="checks">{a.items.slice(0, 3).map((it) => <Check key={it.id} k={checkKey(a.id, a.version, it.id)} text={it.text} checks={checks} />)}</ul>
      </div>
      <button className="prep-chev" aria-label={`Détails : ${a.title}`} onClick={() => navigate({ name: 'advice', id: a.id })}><Chevron /></button>
    </article>
  );
}

export function Prep() {
  const { snapshot } = useRepo();
  const { scope } = useSettings();
  const { checks } = useChecks();
  const [tab, setTab] = usePersisted<'todo' | 'kit' | 'guides'>('prep.tab', 'todo');
  const rows = adviceRows(snapshot?.events ?? [], scope);
  return (
    <div className="content">
      <SecHeader page="prep" title="PREP — Actions concrètes, stocks essentiels, selon les risques" />
      <Seg label="Section" value={tab} onChange={setTab} options={[{ id: 'todo', label: 'À faire' }, { id: 'kit', label: 'Stocks essentiels' }, { id: 'guides', label: 'Guides' }]} />
      <div className="fade" key={tab}>
        {tab === 'todo' ? (rows.length ? rows.map(({ a, e }) => <AdviceCard key={a.id} a={a} e={e} checks={checks} />) : <div className="list"><div className="empty">Aucune action liée à un risque actif. Consultez « Stocks essentiels » pour la préparation de base.</div></div>) : null}
        {tab === 'kit' ? BASELINE_KIT.groups.map((g, gi) => (
          <article key={g.title} className="prep-card" style={{ gridTemplateColumns: '1fr' }}>
            <div>
              <div className="prep-title">{g.title}</div>
              <ul className="checks">{g.items.map((t, ii) => <Check key={t} k={checkKey(BASELINE_KIT.id, BASELINE_KIT.version, `${gi}-${ii}`)} text={t} checks={checks} />)}</ul>
            </div>
          </article>
        )) : null}
        {tab === 'kit' ? <p className="attrib">D’après {BASELINE_KIT.source.label} — <a href={BASELINE_KIT.source.url} target="_blank" rel="noopener noreferrer">{BASELINE_KIT.source.url}</a></p> : null}
        {tab === 'guides' ? <div className="list">{GUIDES.map((g) => (
          <button key={g.id} className="row" style={{ gridTemplateColumns: '40px 1fr auto', minHeight: 64, paddingLeft: 14 }} onClick={() => navigate({ name: 'guide', id: g.id })}>
            <AdviceIcon icon={g.icon} /><span className="row-title" style={{ fontSize: 14 }}>{g.title}</span><Chevron />
          </button>
        ))}</div> : null}
      </div>
      <p className="attrib">Information générale de préparation, pas une consigne individualisée. En cas de danger immédiat, composez le 911.</p>
      <StatusLine />
    </div>
  );
}
