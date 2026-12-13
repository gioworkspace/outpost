// Story clustering: deterministic token/entity overlap with blocking. Syndicated copies
// (same owner group) never count as independent corroboration.
import { fold, stableId } from './util';

const STOP = new Set(('le la les un une des du de d l et ou en au aux a à sur pour par avec sans dans ce cet cette ces son sa ses leur leurs plus moins est sont été etre être a ont qui que quoi dont où ne pas se s il elle ils elles on nous vous je tu y apres après avant contre entre selon vers lors comme tout tous toute toutes '
  + 'the a an and or of to in on for by with from at as is are was were be been has have had it its this that these those after before over under about into than more most new says said say will would could may might can not no his her their they he she we you who what when where why how up out amid also live update updates video watch photos').split(' '));

// Bilingual normalization so French and English reports of the same story can cluster.
const SYN: Record<string, string> = {
  greve: 'strike', grevistes: 'strike', frappe: 'strike', frappes: 'strike', debardeur: 'dockworker', debardeurs: 'dockworker', dockworkers: 'dockworker', longshoremen: 'dockworker',
  verglas: 'ice', glace: 'ice', verglacante: 'freezing', pluie: 'rain', tempete: 'storm', neige: 'snow', panne: 'outage', pannes: 'outage', blackout: 'outage',
  guerre: 'war', essence: 'gas', gasoline: 'gas', prix: 'price', prices: 'price', hausse: 'rise', rises: 'rise', penurie: 'shortage', seisme: 'earthquake', quake: 'earthquake',
  inondation: 'flood', inondations: 'flood', flooding: 'flood', incendie: 'fire', feux: 'fire', wildfire: 'fire', electricite: 'power', courant: 'power', missiles: 'missile',
  tues: 'killed', morts: 'killed', dead: 'killed', deaths: 'killed', ouragan: 'hurricane', tornade: 'tornado', ukraine: 'ukraine', ukrainien: 'ukraine', ukrainian: 'ukraine',
  russe: 'russia', russian: 'russia', russie: 'russia', etats: 'us', americain: 'us', american: 'us', canadien: 'canada', canadian: 'canada', quebecois: 'quebec',
};

export function titleTokens(title: string): string[] {
  const t = fold(title).replace(/[^a-z0-9 \-]+/g, ' ').split(/[\s\-]+/);
  const out = new Set<string>();
  for (let w of t) {
    if (w.length < 2 || STOP.has(w) || /^\d+$/.test(w)) continue;
    w = SYN[w] ?? w;
    if (w.length > 4 && w.endsWith('s')) w = w.slice(0, -1);
    out.add(SYN[w] ?? w);
  }
  return [...out];
}

export interface Clusterable { id: string; title: string; publishedAt: string | null; fetchedAt: string; category: string; placeIds: string[]; ownerGroup: string }

const WINDOW_MS = 36 * 3600_000;

export function clusterArticles<T extends Clusterable>(items: T[]): Map<string, T[]> {
  const n = items.length;
  const toks = items.map((a) => titleTokens(a.title));
  const time = items.map((a) => Date.parse(a.publishedAt ?? a.fetchedAt));
  const df = new Map<string, number>();
  for (const ts of toks) for (const t of ts) df.set(t, (df.get(t) ?? 0) + 1);
  const rareLimit = Math.max(6, Math.round(n * 0.04));
  const inv = new Map<string, number[]>();
  toks.forEach((ts, i) => { for (const t of ts) if ((df.get(t) ?? 0) <= rareLimit) { let l = inv.get(t); if (!l) inv.set(t, (l = [])); l.push(i); } });
  const parent = items.map((_, i) => i);
  const find = (i: number): number => (parent[i] === i ? i : (parent[i] = find(parent[i])));
  for (let i = 0; i < n; i++) {
    const counts = new Map<number, number>();
    for (const t of toks[i]) for (const j of inv.get(t) ?? []) if (j > i) counts.set(j, (counts.get(j) ?? 0) + 1);
    for (const [j, shared] of counts) {
      if (shared < 2) continue;
      if (Math.abs(time[i] - time[j]) > WINDOW_MS) continue;
      const union = toks[i].length + toks[j].length - shared;
      const jac = shared / Math.max(1, union);
      const samePlace = items[i].placeIds.some((p) => !p.startsWith('adm0:') && items[j].placeIds.includes(p));
      const catOk = items[i].category === items[j].category || items[i].category === 'other' || items[j].category === 'other';
      const crisis = items[i].category === 'weather' || items[i].category === 'disaster';
      // Weather/disaster stories need a shared sub-national place to merge (avoid merging unrelated storms)
      const ok = catOk && (crisis ? samePlace && (jac >= 0.25 || shared >= 3) : jac >= 0.34 || (shared >= 3 && jac >= 0.25) || (samePlace && jac >= 0.25));
      if (ok) parent[find(j)] = find(i);
    }
  }
  const groups = new Map<number, T[]>();
  items.forEach((a, i) => { const r = find(i); let g = groups.get(r); if (!g) groups.set(r, (g = [])); g.push(a); });
  const out = new Map<string, T[]>();
  for (const g of groups.values()) {
    g.sort((a, b) => Date.parse(a.publishedAt ?? a.fetchedAt) - Date.parse(b.publishedAt ?? b.fetchedAt) || a.id.localeCompare(b.id));
    out.set(stableId('c', g[0].id), g);
  }
  return out;
}

export function independentOwners(g: { ownerGroup: string }[]): number {
  return new Set(g.map((a) => a.ownerGroup)).size;
}
