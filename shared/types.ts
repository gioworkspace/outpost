// Shared data contract for OUTPOST (Worker, Pages Function and PWA).
// Baseline: kit implementation/event.schema.json, extended for provenance, timestamps,
// source status, geometry and explicit unknown states (see docs/DATA_CONTRACT.md).

export const SCHEMA_VERSION = 2;

export type Region = 'canada' | 'northAmerica' | 'world';
export type Category =
  | 'weather' | 'infrastructure' | 'supply' | 'fuel' | 'geopolitics' | 'health' | 'disaster' | 'other';
/** faible, modéré, important, élevé, critique, indéterminé */
export type Severity = 'low' | 'moderate' | 'significant' | 'high' | 'critical' | 'unknown';
export type Likelihood = 'low' | 'moderate' | 'high' | 'unknown';
export type Confidence = 'low' | 'moderate' | 'high' | 'unknown';
export type EventStatus = 'observed' | 'forecast' | 'inference' | 'unverified' | 'resolved';
export type Precision = 'exact' | 'approximate' | 'region';
export type SourceType = 'official' | 'news';

export const SEVERITY_ORDER: Severity[] = ['low', 'moderate', 'significant', 'high', 'critical'];
export function severityRank(s: Severity): number {
  return s === 'unknown' ? -1 : SEVERITY_ORDER.indexOf(s);
}

export interface SourceHealth {
  id: string;
  name: string;
  region: Region;
  type: SourceType;
  enabled: boolean;
  lastSuccess: string | null;
  lastError: string | null;
  lastErrorAt: string | null;
  stale: boolean;
  attribution: string;
}

export interface Article {
  id: string; // stable hash of canonical URL
  sourceId: string;
  publisher: string;
  ownerGroup: string;
  url: string;
  title: string;
  excerpt: string | null;
  language: 'fr' | 'en';
  publishedAt: string | null; // null => unknown (never relabelled as today)
  updatedAt: string | null;
  fetchedAt: string;
  region: Region;
  regionBasis: 'place' | 'feed-section';
  category: Category;
  sourceType: SourceType;
  clusterId: string;
  clusterSize: number; // independent owner groups covering the same story
  eventId: string | null;
  imageCategory: string; // key of supplied illustrative artwork
}

export interface EventLocation {
  lat: number;
  lon: number;
  precision: Precision;
  label: string;
  provenance: string; // e.g. "CAP polygon centroid (ECCC)", "dictionnaire: Québec (province)"
  geometry?: unknown; // optional simplified GeoJSON geometry
}

export interface EventSource {
  url: string;
  publisher: string;
  publishedAt: string | null;
  articleId?: string;
}

export interface Advice {
  id: string; // template id
  version: number;
  title: string;
  items: { id: string; text: string }[];
  rationale: string;
  safety: string;
  urgency: 'immediate' | 'soon' | 'routine';
  expiresAt: string | null;
}

export interface OutpostEvent {
  id: string;
  title: string;
  summary: string;
  category: Category;
  status: EventStatus;
  official: boolean;
  severity: Severity;
  likelihood: Likelihood;
  confidence: Confidence;
  region: Region;
  regionLabel: string;
  scopes: string[]; // province/state codes the event touches, e.g. ["QC"]
  startsAt: string | null;
  expiresAt: string | null;
  reviewAt: string | null;
  updatedAt: string;
  horizonHours: number | null;
  rationale: string;
  escalating: boolean;
  locations: EventLocation[];
  sources: EventSource[];
  articleIds: string[];
  advice: Advice[];
}

export interface Vigilance {
  scope: string; // e.g. "QC"
  scopeLabel: string;
  level: Severity; // 'unknown' when coverage insufficient
  rationale: string;
  eventIds: string[];
  assessedAt: string;
}

export interface Snapshot {
  schemaVersion: number;
  version: string;
  generatedAt: string;
  lastSuccessfulSync: string | null;
  stale: boolean;
  demo: boolean;
  coverage: { sourcesHealthy: number; sourcesEnabled: number; officialHealthy: number; articlesToday: number; localDayStart: string };
  sourcesHealth: SourceHealth[];
  articles: Article[];
  events: OutpostEvent[];
  vigilanceByScope: Record<string, Vigilance>;
  vigilance: Vigilance; // default scope (QC)
  home: { articleIdsByRegion: Record<Region, string | null>; hotspotEventIds: string[] };
}
