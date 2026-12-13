# Limites connues, compromis visuels et bloqueurs

## Bloqueurs
1. **Flux en direct non validés depuis l'environnement de développement.** Le bac à sable bloque les sites de
   nouvelles ; les 23 sources (`shared/sources.ts`) sont des URL publiques documentées, mais aucune n'a été
   récupérée en vrai ici. Les parseurs sont testés sur des échantillons au format réel (fixtures étiquetées).
   Une validation via GitHub Actions attend votre accord. Sinon : après déploiement, `/api/health` montre
   l'état de chaque source ; une source en échec répété est simplement ignorée.
2. **Aucun test sur un vrai iPhone.** Les captures viennent de Chrome sans tête à 440×956 (DPR 2), zone
   sûre simulée à 62 px. À vérifier à l'installation : encoche, barre d'accueil, mise à jour du service worker.

## Compromis visuels (pas d'improvisation silencieuse)
- **Résolution des images** : les PNG fournis font ~1,5× la largeur de l'écran, pas 3×. Légèrement doux sur
  iPhone 16 Pro Max. Aucune image régénérée.
- **Bande de la barre d'état** : l'art ne couvre pas la zone sûre du haut ; on y montre une extension sombre
  (reflet flouté du haut du ciel de l'image héros).
- **En-têtes secondaires** : recadrés depuis les références `*_original.png` fournies
  (`scripts/build-derived-assets.py`). Coquille corrigée sur CARTE : « géographiques » → « géographique »
  (le « s » est masqué par le fond, aucun texte redessiné).
- **Carte du monde (Accueil)** : l'illustration fournie n'est pas une vraie projection. Recalage par région
  sur Natural Earth I (`shared/geo/world-art-registration.json`, score de contours global 0,754). Écarts
  résiduels : Amérique du Sud ouest (Lima tombe en mer), Nouvelle-Zélande, Alaska, Europe (score 0,50).
  Les marqueurs y restent approximatifs ; la page CARTE utilise une carte vectorielle exacte.
- **CARTE** : pas d'ombrage de relief (la source raster Natural Earth est inaccessible ici).
- **Jauge de vigilance** : la spécification définit 5 niveaux ; « ÉLEVÉ » est le 4e segment, alors que la
  maquette le place sur le 5e.
- **Images d'articles** : aucune image d'éditeur n'est reprise (droits). Chaque carte utilise l'illustration
  de catégorie fournie, marquée « Illustration ».
- **Icône** : votre image a été recadrée (marge noire retirée, 80→1175 px), coins remplis en sarcelle foncée
  (4,30,40) car iOS arrondit lui-même ; le rayon de votre art (24,6 %) est un peu plus grand que celui d'iOS
  (~22,4 %), d'où de très fins coins sombres possibles.
- **Gravité** : le schéma du kit utilisait « limited » ; l'énumération affichée est
  faible/modéré/important/élevé/critique/indéterminé (extension documentée dans `shared/types.ts`).

## Règles éditoriales (pas d'IA, rien d'inventé)
- Classement par nombre de sources indépendantes (groupes de propriétaires : un article syndiqué ne compte pas deux fois).
- Événement issu des nouvelles : ≥ 2 propriétaires indépendants (≥ 3 pour la géopolitique), gravité plafonnée
  à « important », probabilité « indéterminée ». Les alertes officielles (ECCC, NWS, USGS, GDACS) priment.
- Vigilance « indéterminée » si la couverture est insuffisante (ECCC > 2 h ou < 2 sources canadiennes en 3 h).

## Quotas gratuits Cloudflare (estimation)
| Ressource | Limite gratuite | Usage estimé / jour |
|---|---|---|
| Requêtes Workers (cron) | 100 000 | 480 |
| CPU par invocation | 10 ms | construction mesurée 6–9 ms (450 articles, Node) |
| Lignes D1 lues | 5 M | ~300 000 (instantané) + API mémorisée 60 s |
| Lignes D1 écrites | 100 000 | ~10 000–20 000 |
| Stockage D1 | 5 Go | < 50 Mo (rétention 30 j, 20 instantanés) |
| Pages | illimité (statique), Functions 100 000 req | usage personnel |

Risque : le temps CPU réel de Cloudflare peut dépasser la mesure Node. Réglage : `ENGINE_ARTICLE_LIMIT` (350 → 250).

## Licences et attributions
- Fond de carte : Natural Earth (domaine public), via `nvkelso/natural-earth-vector`.
- Polices : Manrope et Inter (SIL Open Font License, fichiers dans `app/public/fonts`).
- Bibliothèques : React, d3-geo (licences MIT/ISC, voir `package.json`).
- Titres et extraits : liens vers l'éditeur d'origine, extrait ≤ 280 caractères, nom de la source affiché.
- Illustrations et logo : fournis par vous (kit OUTPOST_FINAL et icône).
