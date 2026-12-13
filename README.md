# OUTPOST — Intel · Risks · Préparation

Installable PWA (React/TypeScript/Vite) on Cloudflare Pages, with a Cloudflare Worker (cron) + D1 ingestion
pipeline using only free public feeds and deterministic rules. **Work in progress checkpoint.**

- `shared/` — data contract, feed parsers, classification, clustering, vigilance, advice, engine
- `worker/` — scheduled ingestion + read-only `/api/snapshot` (D1 binding `DB`)
- `functions/api/` — same-origin Pages Function serving the snapshot from D1
- `migrations/` — D1 schema
- `app/` — PWA (screens, map, service worker), `app/public/assets` supplied artwork
- `tests/` — unit + pipeline integration tests (`npm test`)

Status: backend pipeline and tests done (33 passing); PWA screens in progress. Deployment steps will follow.
