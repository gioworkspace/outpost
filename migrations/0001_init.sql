-- OUTPOST D1 schema v1. All timestamps are UTC ISO-8601 strings.

CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);

CREATE TABLE IF NOT EXISTS sources (
  id TEXT PRIMARY KEY,
  url TEXT NOT NULL,
  parser TEXT NOT NULL,
  region TEXT NOT NULL,
  cadence INTEGER NOT NULL,
  next_due TEXT NOT NULL,
  etag TEXT,
  last_modified TEXT,
  last_success TEXT,
  last_error TEXT,
  last_error_at TEXT,
  fail_count INTEGER NOT NULL DEFAULT 0,
  enabled INTEGER NOT NULL DEFAULT 1
);
CREATE INDEX IF NOT EXISTS idx_sources_due ON sources (enabled, next_due);

CREATE TABLE IF NOT EXISTS articles (
  id TEXT PRIMARY KEY,
  source_id TEXT NOT NULL REFERENCES sources(id),
  canonical_url TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  excerpt TEXT,
  language TEXT NOT NULL,
  published_at TEXT,
  updated_at TEXT,
  fetched_at TEXT NOT NULL,
  region TEXT NOT NULL,
  region_basis TEXT NOT NULL,
  category TEXT NOT NULL,
  place_ids TEXT NOT NULL DEFAULT '[]',
  rights TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_articles_pub ON articles (published_at);
CREATE INDEX IF NOT EXISTS idx_articles_fetched ON articles (fetched_at);

CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY,
  source_id TEXT,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  status TEXT NOT NULL,
  severity TEXT NOT NULL,
  likelihood TEXT NOT NULL,
  confidence TEXT NOT NULL,
  region TEXT NOT NULL,
  starts_at TEXT,
  expires_at TEXT,
  review_at TEXT,
  updated_at TEXT NOT NULL,
  horizon_hours INTEGER,
  rationale TEXT NOT NULL,
  official INTEGER NOT NULL DEFAULT 1,
  record_json TEXT NOT NULL -- full AlertRecord (official alerts) for deterministic rebuilds
);
CREATE INDEX IF NOT EXISTS idx_events_status ON events (status, expires_at);
CREATE INDEX IF NOT EXISTS idx_events_updated ON events (updated_at);

CREATE TABLE IF NOT EXISTS event_articles (
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  article_id TEXT NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  PRIMARY KEY (event_id, article_id)
);
CREATE INDEX IF NOT EXISTS idx_event_articles_article ON event_articles (article_id);

CREATE TABLE IF NOT EXISTS locations (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  lat REAL NOT NULL,
  lon REAL NOT NULL,
  precision TEXT NOT NULL,
  region TEXT,
  geometry_json TEXT,
  provenance TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_locations_event ON locations (event_id);

CREATE TABLE IF NOT EXISTS advice (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL REFERENCES events(id) ON DELETE CASCADE,
  template_id TEXT NOT NULL,
  version INTEGER NOT NULL,
  text TEXT NOT NULL,
  rationale TEXT NOT NULL,
  safety TEXT NOT NULL,
  expires_at TEXT
);
CREATE INDEX IF NOT EXISTS idx_advice_event ON advice (event_id);

CREATE TABLE IF NOT EXISTS assessments (
  id TEXT PRIMARY KEY,
  event_id TEXT NOT NULL,
  version TEXT NOT NULL,
  severity TEXT NOT NULL,
  reason TEXT NOT NULL,
  created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_assessments_event ON assessments (event_id, created_at);
CREATE INDEX IF NOT EXISTS idx_assessments_created ON assessments (created_at);

CREATE TABLE IF NOT EXISTS snapshots (
  version TEXT PRIMARY KEY,
  created_at TEXT NOT NULL,
  payload_json TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_snapshots_created ON snapshots (created_at);

CREATE TABLE IF NOT EXISTS ingestion_runs (
  id TEXT PRIMARY KEY,
  source_id TEXT,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  status TEXT NOT NULL,
  counts TEXT NOT NULL DEFAULT '{}'
);
CREATE INDEX IF NOT EXISTS idx_runs_started ON ingestion_runs (started_at);
