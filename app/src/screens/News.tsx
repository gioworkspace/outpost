import { navigate } from '../router';
import { useRepo } from '../data/repo';
import { SecHeader, Seg, StatusLine, usePersisted, useNow } from '../components/common';
import { Chevron, Clock } from '../components/icons';
import { REGION_FR, img } from '../labels';
import { isToday, relativeFr } from '../../../shared/time';
import type { Article, Region } from '../../../shared/types';

function leads(arts: Article[], region: Region): Article[] {
  // one row per story cluster; the cluster belongs to the region of its lead article
  const byCluster = new Map<string, Article[]>();
  for (const a of arts) { const l = byCluster.get(a.clusterId) ?? []; l.push(a); byCluster.set(a.clusterId, l); }
  const out: Article[] = [];
  for (const g of byCluster.values()) {
    const lead = [...g].sort((a, b) => (b.language === 'fr' ? 1 : 0) - (a.language === 'fr' ? 1 : 0) || Date.parse(b.publishedAt ?? b.fetchedAt) - Date.parse(a.publishedAt ?? a.fetchedAt))[0];
    if (lead.region === region) out.push(lead);
  }
  return out.sort((a, b) => b.clusterSize - a.clusterSize || Date.parse(b.publishedAt ?? b.fetchedAt) - Date.parse(a.publishedAt ?? a.fetchedAt));
}

export function News() {
  const { snapshot } = useRepo();
  const now = useNow();
  const [r, setR] = usePersisted<Region>('news.r', 'canada');
  const all = leads(snapshot?.articles ?? [], r);
  const today = all.filter((a) => isToday(a.publishedAt, now));
  const earlier = all.filter((a) => !isToday(a.publishedAt, now)).slice(0, 25);
  const Row = (a: Article) => (
    <button key={a.id} className="row" onClick={() => navigate({ name: 'article', id: a.id })} style={{ gridTemplateColumns: 'calc(142 * var(--s)) 1fr auto' }}>
      <img className="thumb" src={img(a.imageCategory)} alt="" loading="lazy" style={{ aspectRatio: '213 / 136' }} />
      <span style={{ minWidth: 0, display: 'grid', gap: 5 }}>
        <span className="chip">{REGION_FR[a.region]}</span>
        <span className="headline" lang={a.language} style={{ fontSize: 15.5 }}>{a.title}</span>
        <span className="row-sub" style={{ display: 'flex', alignItems: 'center', gap: 6, marginTop: 0 }}><Clock className="ico" />{relativeFr(a.publishedAt, now)} · {a.publisher}{a.clusterSize > 1 ? ` · ${a.clusterSize} sources` : ''}</span>
      </span>
      <Chevron />
    </button>
  );
  return (
    <div className="content">
      <SecHeader page="news" title="NEWS — Actualités vérifiées, analyses, impacts" />
      <Seg label="Région" value={r} onChange={setR} options={[{ id: 'canada', label: 'Canada' }, { id: 'northAmerica', label: 'Amérique du Nord' }, { id: 'world', label: 'Monde' }]} />
      <div className="list fade" key={r}>
        {today.length ? today.map(Row) : <div className="empty">Aucune nouvelle vérifiée récente aujourd’hui pour cette région.</div>}
      </div>
      {earlier.length ? (<><div className="status-line" style={{ marginTop: 18 }}><span>PLUS TÔT (avant minuit, heure de l’Est) — non publié aujourd’hui</span></div><div className="list">{earlier.map(Row)}</div></>) : null}
      <StatusLine />
    </div>
  );
}
