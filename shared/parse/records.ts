import type { Category, Confidence, EventLocation, EventStatus, Likelihood, Region, Severity } from '../types';

export interface ArticleRecord {
  id: string;
  sourceId: string;
  canonicalUrl: string;
  title: string;
  excerpt: string | null;
  language: 'fr' | 'en';
  publishedAt: string | null;
  updatedAt: string | null;
  fetchedAt: string;
  region: Region;
  regionBasis: 'place' | 'feed-section';
  category: Category;
  placeIds: string[];
  rights: string;
}

export interface AlertRecord {
  id: string; // stable event id
  sourceId: string;
  publisher: string;
  url: string;
  title: string;
  summary: string;
  category: Category;
  severity: Severity;
  likelihood: Likelihood;
  confidence: Confidence;
  status: EventStatus;
  startsAt: string | null;
  expiresAt: string | null;
  updatedAt: string;
  publishedAt: string | null;
  region: Region;
  regionLabel: string;
  scopes: string[];
  locations: EventLocation[];
  rationale: string;
  keywords: string; // folded text used for advice triggers
}

export interface ParseResult {
  articles: ArticleRecord[];
  alerts: AlertRecord[];
  quarantined: number;
  undated: number;
  itemsSeen: number;
}
