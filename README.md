# OUTPOST — Intel · Risks · Préparation

PWA installable (React/TypeScript/Vite) sur Cloudflare Pages, avec un Worker planifié + D1 qui ingère
uniquement des flux publics gratuits et applique des règles déterministes (aucune IA, aucun service payant).

- **App en ligne : https://outpost-419.pages.dev** (Worker : outpost-worker.yellow-mode-8f70.workers.dev)
- **Déployer depuis l'iPhone : [DEPLOY.md](DEPLOY.md)**
- Limites, compromis visuels, quotas, licences : [docs/LIMITATIONS.md](docs/LIMITATIONS.md)
- Preuves de test : [docs/evidence](docs/evidence) (33 tests, typecheck), captures : [docs/screenshots](docs/screenshots)

## Structure
- `shared/` — contrat de données, parseurs RSS/Atom/officiels, classification FR/EN, regroupement, vigilance, conseils, moteur
- `worker/` — cron `*/3` (ingestion OU construction d'instantané), API lecture seule `/api/snapshot`, `/api/health`
- `functions/api/` — Pages Function même origine qui sert l'instantané depuis D1 (liaison `DB`)
- `migrations/` — schéma D1 (appliqué automatiquement par le Worker)
- `app/` — écrans Accueil, Radar, News, Carte, Prep, réglages, détails ; carte ; service worker hors ligne
- `tests/` — tests unitaires et d'intégration du pipeline (fixtures synthétiques étiquetées)

## Commandes
`npm ci` · `npm test` · `npm run typecheck` · `npm run build` · `npm run build:demo` (données de démo, badge DÉMO) · `npm run screenshots`
