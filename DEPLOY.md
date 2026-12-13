# Déployer OUTPOST depuis un iPhone (Cloudflare, gratuit)

Tout se fait dans Safari, sur dash.cloudflare.com et github.com. Aucun service payant n'est activé.
Ne collez jamais de mot de passe ou de jeton dans un chat.

## 1. Créer la base de données D1 (2 min)
1. Cloudflare → **Storage & Databases → D1 SQL Database → Create**.
2. Nom : `outpost`. Région : automatique. **Create**.
3. Copiez le **Database ID** affiché (une longue suite de lettres et chiffres).

## 2. Coller l'ID dans le dépôt (1 min)
1. Sur github.com, ouvrez `gioworkspace/outpost` → `worker/wrangler.toml` → icône crayon (Edit).
2. Remplacez `REPLACE_WITH_D1_DATABASE_ID` par l'ID copié. **Commit changes**.

Le schéma est créé automatiquement par le Worker au premier passage du cron : aucune migration à lancer.

## 3. Déployer le Worker d'ingestion (cron) (3 min)
1. Cloudflare → **Workers & Pages → Create → Workers → Import a repository**.
2. Connectez GitHub si demandé et choisissez `gioworkspace/outpost`.
3. **Root directory / Path** : `worker`. Deploy command : `npx wrangler deploy` (par défaut). Build command : vide.
4. **Deploy**. Le cron `*/3 * * * *` est lu depuis `wrangler.toml` (onglet **Settings → Trigger events** pour vérifier).
5. Attendez ~10 minutes (plusieurs passages : ingestion, puis construction de l'instantané).

## 4. Déployer l'application (Pages) (3 min)
1. **Workers & Pages → Create → Pages → Connect to Git** → `gioworkspace/outpost`.
2. Framework preset : *None*. Build command : `npm run build`. Build output directory : `dist`. Root : (vide).
3. **Save and Deploy**.
4. Une fois déployé : projet Pages → **Settings → Bindings → Add → D1 database** → nom de variable `DB`,
   base `outpost`. Enregistrez, puis **Deployments → … → Retry deployment** pour que la liaison s'applique.

## 5. Vérifier (1 min)
- `https://<votre-projet>.pages.dev/api/health` → JSON avec l'état des sources et la dernière synchro.
- `https://<votre-projet>.pages.dev/api/snapshot` → JSON. `no_snapshot_yet` (503) = le cron n'a pas encore fini : attendez.
  `database_not_bound` = l'étape 4.4 manque.
- Ouvrez l'URL : l'app affiche les vraies nouvelles du jour. Pas de badge « DÉMO » en production.

## 6. Installer sur l'iPhone
Safari → l'URL `.pages.dev` → bouton **Partager** → **Sur l'écran d'accueil** → **Ajouter**.
L'icône est celle que vous avez fournie.

## Journaux et dépannage
- Worker → **Logs** (Observability) : chaque passage écrit `ingest` ou `build`, les sources en erreur et le temps CPU.
- Si vous voyez *Exceeded CPU time limit* : Worker → **Settings → Variables** → `ENGINE_ARTICLE_LIMIT` = `250`
  (ou `MAX_SOURCES_PER_RUN` = `3`), puis redéployez.
- Une source qui échoue n'efface jamais l'instantané : le dernier bon reste servi, et l'app le signale.

## Retour arrière
- Pages → **Deployments** → choisissez un déploiement précédent → **Rollback**.
- Worker → **Deployments** → version précédente → **Rollback**.
- Données : D1 → `outpost` → **Time Travel** (restauration à un point dans le temps, inclus dans l'offre gratuite).

## Coût
Tout reste dans les limites gratuites (voir `docs/LIMITATIONS.md`, section quotas). Cloudflare bloque les
requêtes au-delà des quotas gratuits ; rien n'est facturé sans passage volontaire à un plan payant.

## Développement local (facultatif, ordinateur)
`npm ci` · `npm test` · `npm run typecheck` · `npm run build:demo && npx vite preview` (données de démo étiquetées).
