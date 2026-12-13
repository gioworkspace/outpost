// Deterministic intelligence engine: articles + official alerts → events, vigilance,
// rankings, advice and one versioned snapshot shared by every screen.
import { clusterArticles, independentOwners, titleTokens } from './cluster';
import { isHighImpact } from './classify';
import { adviceFor } from './advice';
import { findPlaces, isCanadianScope, placeById, placeToLocation, SCOPES } from './geo';
import { isToday, localDayStart } from './time';
import { fold, stableId } from './util';
import type { AlertRecord, ArticleRecord } from './parse/records';
import {
  SCHEMA_VERSION, severityRank, type Article, type Category, type OutpostEvent, type Region, type Severity, type Snapshot, type SourceHealth, type Vigilance,
} from './types';

const H = 3600_000;

export interface EngineArticle extends ArticleRecord { publisher: string; ownerGroup: string; credibility: number; sourceType: 'news' | 'official' }
export interface PreviousAssessment { severity: Severity; changedAt: string; escalated: boolean }
export interface EngineInput {
  now: Date;
  articles: EngineArticle[];
  alerts: AlertRecord[];
  sources: SourceHealth[];
  previous: Record<string, PreviousAssessment>;
  lastSuccessfulSync: string | null;
  demo?: boolean;
}
export interface EngineOutput { snapshot: Snapshot; assessments: { eventId: string; severity: Severity; reason: string }[] }

const CRISIS: Category[] = ['weather', 'disaster', 'infrastructure', 'supply', 'fuel', 'geopolitics'];

function imageFor(cat: Category, text: string, region: Region): string {
  const t = fold(text);
  switch (cat) {
    case 'weather': return /verglac|verglas|freezing|ice/.test(t) ? 'photo_ice' : /neige|snow|blizzard|poudrerie|hiver|winter/.test(t) ? 'photo_snowplow' : /cyclone|ouragan|hurricane|typhoon|typhon/.test(t) ? 'photo_cyclone' : 'photo_storm';
    case 'disaster': return /cyclone|ouragan|hurricane/.test(t) ? 'photo_cyclone' : 'photo_storm';
    case 'infrastructure': return /cyber|hack|piratage|ransom|telecom|internet|donnees|data/.test(t) ? 'photo_network' : 'photo_powerlines';
    case 'supply': return /port|navire|ship|conteneur|container|debardeur|dock/.test(t) ? (/hiver|glace|ice|saint-laurent/.test(t) ? 'photo_winter_port' : 'photo_port') : 'photo_containers';
    case 'fuel': return 'photo_fuel';
    case 'geopolitics': return 'photo_geopolitics';
    case 'health': return 'photo_virus';
    default: return region === 'canada' ? 'photo_parliament' : region === 'northAmerica' ? 'photo_network' : 'photo_geopolitics';
  }
}

function eventActive(e: { status: string; expiresAt: string | null; reviewAt?: string | null }, now: Date) {
  if (e.status === 'resolved') return false;
  const end = e.expiresAt ?? e.reviewAt ?? null;
  return !end || Date.parse(end) > now.getTime();
}

const LEVEL_FR: Record<Severity, string> = { low: 'faible', moderate: 'modéré', significant: 'important', high: 'élevé', critical: 'critique', unknown: 'indéterminé' };

export function runEngine(inp: EngineInput): EngineOutput {
  const { now } = inp;
  const dayStart = localDayStart(now);
  const nowMs = now.getTime();

  // ——— 1. Cluster news (last 48 h, dated or freshly fetched) ———
  const recent = inp.articles.filter((a) => nowMs - Date.parse(a.publishedAt ?? a.fetchedAt) <= 48 * H);
  const clusters = clusterArticles(recent);
  const clusterOf = new Map<string, string>();
  for (const [cid, g] of clusters) for (const a of g) clusterOf.set(a.id, cid);

  // ——— 2. Official events ———
  const events = new Map<string, OutpostEvent & { _kw: string; _corr: number }>();
  for (const al of inp.alerts) {
    const active = eventActive(al, now);
    if (!active && nowMs - Date.parse(al.updatedAt) > 30 * 24 * H) continue;
    events.set(al.id, {
      id: al.id, title: al.title, summary: al.summary, category: al.category, status: active ? al.status : 'resolved', official: true,
      severity: al.severity, likelihood: al.likelihood, confidence: al.confidence, region: al.region, regionLabel: al.regionLabel, scopes: al.scopes,
      startsAt: al.startsAt, expiresAt: al.expiresAt, reviewAt: al.expiresAt ?? new Date(Date.parse(al.updatedAt) + 24 * H).toISOString(), updatedAt: al.updatedAt,
      horizonHours: null, rationale: al.rationale, escalating: false, locations: al.locations,
      sources: [{ url: al.url, publisher: al.publisher, publishedAt: al.publishedAt }], articleIds: [], advice: [], _kw: al.keywords, _corr: 1,
    });
  }

  // ——— 3. Corroborated news clusters → events (or attach to a matching official event) ———
  const clusterEvent = new Map<string, string>();
  const officialByCat = new Set<Category>();
  for (const e of events.values()) if (e.status !== 'resolved') { officialByCat.add(e.category); if (e.category === 'weather') officialByCat.add('disaster'); if (e.category === 'disaster') officialByCat.add('weather'); }
  for (const [cid, g] of clusters) {
    const owners = independentOwners(g);
    const catCounts = new Map<Category, number>();
    for (const a of g) if (a.category !== 'other') catCounts.set(a.category, (catCounts.get(a.category) ?? 0) + 1);
    const top = [...catCounts.entries()].sort((a, b) => b[1] - a[1])[0];
    if (!top || !CRISIS.includes(top[0])) continue;
    const category = top[0];
    if (owners < 2 && !officialByCat.has(category)) continue; // cannot become or attach to an event
    const text = g.map((a) => `${a.title} ${a.excerpt ?? ''}`).join(' ');
    const cls = { category, negated: false };
    const placeCounts = new Map<string, number>();
    for (const a of g) for (const p of a.placeIds) placeCounts.set(p, (placeCounts.get(p) ?? 0) + 1);
    const ranked = [...placeCounts.entries()].sort((a, b) => b[1] - a[1] || (a[0].startsWith('adm0') ? 1 : -1));
    const scopes = [...new Set(ranked.map(([p]) => placeById(p)?.scope).filter((s): s is string => !!s))];
    // attach to official event of same category family sharing a scope and a rare keyword
    const toks = new Set(g.flatMap((a) => titleTokens(a.title)));
    let attached: string | null = null;
    for (const ev of events.values()) {
      if (!ev.official || ev.status === 'resolved') continue;
      const famOk = ev.category === cls.category || (ev.category === 'weather' && cls.category === 'disaster') || (ev.category === 'disaster' && cls.category === 'weather');
      if (!famOk || !ev.scopes.some((s) => scopes.includes(s))) continue;
      if ([...toks].some((t) => t.length > 4 && ev._kw.includes(t))) { attached = ev.id; break; }
    }
    if (attached) {
      const ev = events.get(attached)!;
      for (const a of g) { ev.articleIds.push(a.id); ev.sources.push({ url: a.canonicalUrl, publisher: a.publisher, publishedAt: a.publishedAt, articleId: a.id }); }
      clusterEvent.set(cid, attached);
      continue;
    }
    if (owners < 2) continue; // single-owner stories stay News only (unverified)
    if (cls.category === 'geopolitics' && owners < 3) continue; // high-volume category: stricter corroboration
    const last = Math.max(...g.map((a) => Date.parse(a.publishedAt ?? a.fetchedAt)));
    const reviewAt = new Date(last + 24 * H).toISOString();
    if (Date.parse(reviewAt) <= nowMs) continue;
    const high = isHighImpact(text);
    const severity: Severity = high && owners >= 3 ? 'significant' : 'moderate';
    const lead = [...g].sort((a, b) => (b.language === 'fr' ? 1 : 0) - (a.language === 'fr' ? 1 : 0) || b.credibility - a.credibility)[0];
    const topPlace = ranked.find(([p]) => !p.startsWith('adm0:')) ?? ranked[0];
    const locations = topPlace ? [placeToLocation({ id: topPlace[0], place: placeById(topPlace[0])!, name: topPlace[0] }, `Lieu cité par ${placeCounts.get(topPlace[0])} article(s) (dictionnaire vérifié)`)] : [];
    const region: Region = g.filter((a) => a.region === 'canada').length * 2 >= g.length ? 'canada' : g.filter((a) => a.region === 'world').length * 2 > g.length ? 'world' : 'northAmerica';
    const id = stableId('ev', `news|${cid}`);
    events.set(id, {
      id, title: lead.title, summary: lead.excerpt ?? '', category: cls.category, status: 'observed', official: false,
      severity, likelihood: 'unknown', confidence: owners >= 3 ? 'high' : 'moderate', region, regionLabel: locations[0]?.label.replace(/ \(.*\)$/, '') ?? (region === 'canada' ? 'Canada' : region === 'world' ? 'Monde' : 'Amérique du Nord'),
      scopes, startsAt: g[0].publishedAt, expiresAt: null, reviewAt, updatedAt: new Date(last).toISOString(), horizonHours: null,
      rationale: `Rapporté par ${owners} sources indépendantes (${[...new Set(g.map((a) => a.publisher))].slice(0, 4).join(', ')}). Non officiel : gravité plafonnée à « ${LEVEL_FR[severity]} », probabilité non évaluée. Revue 24 h après le dernier article.`,
      escalating: false, locations,
      sources: g.map((a) => ({ url: a.canonicalUrl, publisher: a.publisher, publishedAt: a.publishedAt, articleId: a.id })),
      articleIds: g.map((a) => a.id), advice: [], _kw: fold(text).slice(0, 1500), _corr: owners,
    });
    clusterEvent.set(cid, id);
  }

  // ——— 4. Horizon, escalation, advice ———
  const assessments: EngineOutput['assessments'] = [];
  for (const ev of events.values()) {
    const start = ev.startsAt ? Date.parse(ev.startsAt) : nowMs;
    ev.horizonHours = ev.status === 'resolved' ? null : start > nowMs ? Math.ceil((start - nowMs) / H) : 0;
    const prev = inp.previous[ev.id];
    if (!prev || prev.severity !== ev.severity) {
      assessments.push({ eventId: ev.id, severity: ev.severity, reason: prev ? `Gravité ${LEVEL_FR[prev.severity]} → ${LEVEL_FR[ev.severity]}` : `Nouvel événement (${LEVEL_FR[ev.severity]})` });
    }
    ev.escalating = ev.status !== 'resolved' && !!prev && (severityRank(ev.severity) > severityRank(prev.severity)
      || (prev.severity === ev.severity && prev.escalated && nowMs - Date.parse(prev.changedAt) < 24 * H));
    ev.advice = eventActive(ev, now) ? adviceFor(ev, ev._kw, ev._corr) : [];
  }

  // ——— 5. Articles for the snapshot (today + previous 24 h, labelled) ———
  const showFrom = dayStart.getTime() - 24 * H;
  const arts: Article[] = recent
    .filter((a) => a.publishedAt ? Date.parse(a.publishedAt) >= showFrom : Date.parse(a.fetchedAt) >= dayStart.getTime())
    .map((a) => {
      const cid = clusterOf.get(a.id)!;
      const g = clusters.get(cid) ?? [a];
      return {
        id: a.id, sourceId: a.sourceId, publisher: a.publisher, ownerGroup: a.ownerGroup, url: a.canonicalUrl, title: a.title, excerpt: a.excerpt,
        language: a.language, publishedAt: a.publishedAt, updatedAt: a.updatedAt, fetchedAt: a.fetchedAt, region: a.region, regionBasis: a.regionBasis,
        category: a.category, sourceType: a.sourceType, clusterId: cid, clusterSize: independentOwners(g), eventId: clusterEvent.get(cid) ?? null,
        imageCategory: imageFor(a.category, `${a.title} ${a.excerpt ?? ''}`, a.region),
      };
    });

  // ——— 6. Home news ranking: one distinct story per region, today only ———
  const credOf = new Map(inp.articles.map((a) => [a.id, a.credibility]));
  const artsByCluster = new Map<string, Article[]>();
  for (const a of arts) { let l = artsByCluster.get(a.clusterId); if (!l) artsByCluster.set(a.clusterId, (l = [])); l.push(a); }
  const scoreMemo = new Map<string, number>();
  const scoreCluster = (cid: string, region: Region) => {
    const mk = `${cid}|${region}`;
    const hit = scoreMemo.get(mk);
    if (hit !== undefined) return hit;
    const g = artsByCluster.get(cid) ?? [];
    const owners = new Set(g.map((a) => a.ownerGroup)).size;
    const newest = Math.max(...g.map((a) => Date.parse(a.publishedAt ?? a.fetchedAt)));
    const ageH = (nowMs - newest) / H;
    const text = fold(g.map((a) => a.title).join(' '));
    const local = region === 'canada' ? (/quebec|montreal|hydro-quebec|laval|gatineau|sherbrooke|saguenay|levis|trois-rivieres/.test(text) ? 3 : 1) : 0;
    const crisis = CRISIS.includes(g[0].category) ? 2 : 0;
    const cred = Math.max(...g.map((a) => credOf.get(a.id) ?? 0.5));
    const ev = clusterEvent.get(cid) ? 1.5 : 0;
    const sc = owners * 3 + local + crisis + cred * 2 + ev + Math.max(0, 2 * (1 - ageH / 24));
    scoreMemo.set(mk, sc);
    return sc;
  };
  const usedClusters = new Set<string>();
  const homeIds: Record<Region, string | null> = { canada: null, northAmerica: null, world: null };
  for (const region of ['canada', 'northAmerica', 'world'] as Region[]) {
    const pool = arts.filter((a) => a.region === region && isToday(a.publishedAt, now) && !usedClusters.has(a.clusterId));
    const cids = [...new Set(pool.map((a) => a.clusterId))];
    cids.sort((x, y) => scoreCluster(y, region) - scoreCluster(x, region) || x.localeCompare(y));
    const best = cids[0];
    if (best) {
      usedClusters.add(best);
      const members = pool.filter((a) => a.clusterId === best).sort((a, b) => (b.language === 'fr' ? 1 : 0) - (a.language === 'fr' ? 1 : 0) || Date.parse(b.publishedAt!) - Date.parse(a.publishedAt!));
      homeIds[region] = members[0].id;
    }
  }

  // ——— 7. Vigilance per scope (max of in-scope evidence; no additive counts) ———
  const healthy = (s: SourceHealth, maxAgeH: number) => s.enabled && !!s.lastSuccess && nowMs - Date.parse(s.lastSuccess) <= maxAgeH * H;
  const vig: Record<string, Vigilance> = {};
  const evList = [...events.values()];
  for (const [scope, def] of Object.entries(SCOPES)) {
    const officialOk = inp.sources.some((s) => (scope === 'QC' ? s.id === 'eccc-qc' : s.id === 'eccc-ca') && healthy(s, 2));
    const newsOk = inp.sources.filter((s) => s.type === 'news' && s.region === 'canada' && healthy(s, 3)).length >= 2;
    const inScope = evList.filter((e) => eventActive(e, now) && (e.confidence === 'high' || e.confidence === 'moderate')
      && e.scopes.some((s) => def.members.includes(s) || (s === 'CA' && def.members.some(isCanadianScope))));
    let level: Severity = 'unknown';
    let why = '';
    const contrib: string[] = [];
    if (!officialOk || !newsOk) {
      why = `Couverture insuffisante : ${!officialOk ? 'alertes officielles ECCC non synchronisées depuis plus de 2 h' : ''}${!officialOk && !newsOk ? ' et ' : ''}${!newsOk ? 'moins de 2 sources canadiennes à jour' : ''}. Niveau indéterminé (inconnu ≠ faible).`;
    }
    let best = -1;
    for (const e of inScope) {
      let l: Severity;
      const imminent = !e.startsAt || Date.parse(e.startsAt) - nowMs <= 12 * H;
      if (e.official) {
        l = e.severity === 'critical' ? (imminent ? 'critical' : 'high') : e.severity;
        if (e.scopes.includes('CA') && !e.scopes.some((s) => def.members.includes(s))) l = severityRank(l) > 1 ? 'moderate' : l; // national, indirect
      } else {
        l = severityRank(e.severity) >= 2 ? 'significant' : 'moderate';
      }
      if (l === 'unknown') continue;
      const r = severityRank(l);
      if (r > best) { best = r; level = l; contrib.length = 0; }
      if (r === best) contrib.push(e.id);
    }
    if (best >= 0) {
      const top = evList.find((e) => e.id === contrib[0])!;
      why = `Niveau ${LEVEL_FR[level]} : ${top.title}${contrib.length > 1 ? ` (+${contrib.length - 1} autre(s) au même niveau)` : ''}. ${top.official ? 'Source officielle.' : 'Sources médiatiques indépendantes corroborées.'}${!officialOk || !newsOk ? ' Attention : couverture partielle.' : ''}`;
    } else if (officialOk && newsOk) {
      level = 'low';
      why = 'Couverture suffisante et aucun risque actif important détecté pour ce secteur. Les manchettes mondiales seules ne relèvent pas la vigilance locale.';
    }
    vig[scope] = { scope, scopeLabel: def.label, level, rationale: why, eventIds: contrib.slice(0, 6), assessedAt: now.toISOString() };
  }

  // ——— 8. Hotspots: up to 4 ranked active, located, corroborated events ———
  const relevance = (e: OutpostEvent) => (e.scopes.includes('QC') ? 3 : e.region === 'canada' ? 2 : e.region === 'northAmerica' ? 1 : 0);
  const hot = evList.filter((e) => eventActive(e, now) && severityRank(e.severity) >= 2 && (e.confidence === 'high' || e.confidence === 'moderate')
    && e.locations.some((l) => l.precision !== 'region') && (!e.startsAt || Date.parse(e.startsAt) - nowMs <= 24 * H))
    .sort((a, b) => severityRank(b.severity) - severityRank(a.severity) || relevance(b) - relevance(a) || (b.official ? 1 : 0) - (a.official ? 1 : 0) || a.id.localeCompare(b.id))
    .slice(0, 4).map((e) => e.id);

  const outEvents: OutpostEvent[] = evList
    .filter((e) => e.status !== 'resolved' || nowMs - Date.parse(e.updatedAt) < 24 * H)
    .map(({ _kw, _corr, ...e }) => { void _kw; void _corr; return e; })
    .sort((a, b) => severityRank(b.severity) - severityRank(a.severity) || relevance(b) - relevance(a) || a.id.localeCompare(b.id));

  const enabled = inp.sources.filter((s) => s.enabled);
  const stale = !inp.lastSuccessfulSync || nowMs - Date.parse(inp.lastSuccessfulSync) > 2 * H;
  const payloadKey = JSON.stringify([outEvents.map((e) => [e.id, e.severity, e.status, e.updatedAt]), arts.map((a) => a.id), homeIds, hot, Object.values(vig).map((v) => v.level)]);
  const snapshot: Snapshot = {
    schemaVersion: SCHEMA_VERSION,
    version: stableId('v', payloadKey),
    generatedAt: now.toISOString(),
    lastSuccessfulSync: inp.lastSuccessfulSync,
    stale,
    demo: !!inp.demo,
    coverage: {
      sourcesHealthy: enabled.filter((s) => healthy(s, 3)).length, sourcesEnabled: enabled.length,
      officialHealthy: enabled.filter((s) => s.type === 'official' && healthy(s, 3)).length,
      articlesToday: arts.filter((a) => isToday(a.publishedAt, now)).length, localDayStart: dayStart.toISOString(),
    },
    sourcesHealth: inp.sources,
    articles: capArticles(arts, homeIds, outEvents),
    events: outEvents,
    vigilanceByScope: vig,
    vigilance: vig.QC,
    home: { articleIdsByRegion: homeIds, hotspotEventIds: hot },
  };
  return { snapshot, assessments };
}

const PER_REGION = 70;
function capArticles(arts: Article[], home: Record<Region, string | null>, evs: OutpostEvent[]): Article[] {
  const keep = new Set<string>([...Object.values(home).filter((x): x is string => !!x), ...evs.flatMap((e) => e.articleIds)]);
  const sorted = [...arts].sort((a, b) => Date.parse(b.publishedAt ?? b.fetchedAt) - Date.parse(a.publishedAt ?? a.fetchedAt));
  const count: Record<string, number> = {};
  return sorted.filter((a) => {
    count[a.region] = (count[a.region] ?? 0) + 1;
    return count[a.region] <= PER_REGION || keep.has(a.id);
  });
}

export { findPlaces };
