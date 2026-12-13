// Runtime validation of the snapshot contract. Invalid entries are dropped, never "repaired" into fake data.
import { SCHEMA_VERSION, type Article, type OutpostEvent, type Snapshot } from '../../../shared/types';

const isStr = (v: unknown): v is string => typeof v === 'string';
const isIso = (v: unknown) => v === null || (isStr(v) && !Number.isNaN(Date.parse(v)));
const SEV = ['low', 'moderate', 'significant', 'high', 'critical', 'unknown'];
const REG = ['canada', 'northAmerica', 'world'];

function okUrl(u: unknown): boolean {
  if (!isStr(u)) return false;
  try { return new URL(u).protocol === 'https:'; } catch { return false; }
}

function validArticle(a: Article): boolean {
  return !!a && isStr(a.id) && isStr(a.title) && okUrl(a.url) && isStr(a.publisher) && REG.includes(a.region) && isIso(a.publishedAt) && isStr(a.clusterId);
}
function validEvent(e: OutpostEvent): boolean {
  return !!e && isStr(e.id) && isStr(e.title) && SEV.includes(e.severity) && Array.isArray(e.locations) && Array.isArray(e.sources) && Array.isArray(e.advice)
    && e.locations.every((l) => typeof l.lat === 'number' && typeof l.lon === 'number' && Math.abs(l.lat) <= 90 && Math.abs(l.lon) <= 180)
    && e.sources.every((s) => okUrl(s.url));
}

export function validateSnapshot(raw: unknown): Snapshot {
  const s = raw as Snapshot;
  if (!s || typeof s !== 'object') throw new Error('snapshot_not_object');
  if (s.schemaVersion !== SCHEMA_VERSION) throw new Error(`schema_mismatch_${String(s.schemaVersion)}`);
  if (!isStr(s.version) || !isIso(s.generatedAt)) throw new Error('snapshot_header_invalid');
  const articles = Array.isArray(s.articles) ? s.articles.filter(validArticle) : [];
  const events = Array.isArray(s.events) ? s.events.filter(validEvent) : [];
  const ids = new Set(articles.map((a) => a.id));
  const evIds = new Set(events.map((e) => e.id));
  const home = s.home ?? { articleIdsByRegion: { canada: null, northAmerica: null, world: null }, hotspotEventIds: [] };
  return {
    ...s,
    articles,
    events,
    sourcesHealth: Array.isArray(s.sourcesHealth) ? s.sourcesHealth : [],
    home: {
      articleIdsByRegion: {
        canada: ids.has(home.articleIdsByRegion?.canada ?? '') ? home.articleIdsByRegion.canada : null,
        northAmerica: ids.has(home.articleIdsByRegion?.northAmerica ?? '') ? home.articleIdsByRegion.northAmerica : null,
        world: ids.has(home.articleIdsByRegion?.world ?? '') ? home.articleIdsByRegion.world : null,
      },
      hotspotEventIds: (home.hotspotEventIds ?? []).filter((id) => evIds.has(id)).slice(0, 4),
    },
  };
}
