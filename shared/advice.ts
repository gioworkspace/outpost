// Reviewed, conditional preparedness templates. Selected only when triggering evidence matches.
// General preparedness information — not individualized medical or emergency instructions.
import { fold } from './util';
import type { Advice, OutpostEvent } from './types';

export interface AdviceTemplate {
  id: string;
  version: number;
  title: string; // Prep row heading
  icon: 'snow' | 'fuel' | 'virus' | 'bolt' | 'box' | 'water' | 'heat' | 'wind' | 'quake' | 'cold';
  image: string; // supplied illustrative artwork key
  match: (e: OutpostEvent, text: string, corroboration: number) => boolean;
  items: string[];
  rationale: string;
  safety: string;
  sources: { label: string; url: string }[];
}

const GP = { label: 'Préparez-vous (Sécurité publique Canada)', url: 'https://www.preparez-vous.gc.ca/' };
const QC = { label: 'Québec.ca — Sécurité civile', url: 'https://www.quebec.ca/securite-situations-urgence' };
const SAFE_HEAT = 'N’utilisez jamais de génératrice, de BBQ, de réchaud ou de chaufferette au propane/combustion à l’intérieur ou dans un garage : risque mortel de monoxyde de carbone. Ayez un avertisseur de CO fonctionnel.';
const EMERGENCY = 'En cas de danger immédiat, composez le 911 et suivez les consignes des autorités locales.';

const official = (e: OutpostEvent) => e.official && e.status !== 'resolved';

export const TEMPLATES: AdviceTemplate[] = [
  {
    id: 'verglas', version: 1, title: 'Verglas / tempête de glace', icon: 'snow', image: 'photo_ice',
    match: (e, t) => official(e) && e.category === 'weather' && /verglac|verglas|freezing rain|freezing drizzle|ice storm|tempete de glace/.test(t),
    items: ['Piles et batteries (AA/AAA, rechargeables)', 'Eau potable (minimum 3 jours)', 'Source de chaleur d’appoint (sécuritaire)', 'Charger téléphones et banques d’alimentation', 'Lampes de poche à portée de main'],
    rationale: 'Un avertissement officiel de pluie verglaçante est en vigueur : le verglas peut causer des pannes de courant prolongées et des déplacements dangereux.',
    safety: SAFE_HEAT, sources: [GP, QC],
  },
  {
    id: 'tempete-hivernale', version: 1, title: 'Tempête hivernale', icon: 'snow', image: 'photo_snowplow',
    match: (e, t) => official(e) && e.category === 'weather' && /tempete hivernale|winter storm|blizzard|neige abondante|heavy snow|poudrerie|snow squall|bourrasques de neige|chutes de neige|snowfall|neige/.test(t) && !/verglac|freezing rain/.test(t),
    items: ['Reporter les déplacements non essentiels', 'Trousse d’urgence dans le véhicule (pelle, couverture)', 'Piles, lampes et radio à piles', 'Eau et nourriture non périssable (72 h)'],
    rationale: 'Une alerte officielle de neige ou de tempête hivernale touche le secteur.',
    safety: 'Déneigez les sorties et les prises d’air (fournaise, sécheuse) pour éviter l’accumulation de monoxyde de carbone. ' + EMERGENCY, sources: [GP, QC],
  },
  {
    id: 'froid-extreme', version: 1, title: 'Froid extrême', icon: 'cold', image: 'photo_snowplow',
    match: (e, t) => official(e) && e.category === 'weather' && /froid extreme|extreme cold|refroidissement eolien|wind ?chill|arctic|froid intense/.test(t),
    items: ['Vêtements en couches, tuque et mitaines', 'Vérifier le chauffage et l’isolation des tuyaux', 'Prendre des nouvelles des personnes vulnérables'],
    rationale: 'Une alerte officielle de froid extrême est en vigueur.',
    safety: SAFE_HEAT, sources: [GP],
  },
  {
    id: 'vents-violents', version: 1, title: 'Vents violents', icon: 'wind', image: 'photo_storm',
    match: (e, t) => official(e) && e.category === 'weather' && /vents? violents?|high wind|wind warning|rafales|damaging wind/.test(t),
    items: ['Ranger ou attacher les objets extérieurs', 'Charger téléphones et banques d’alimentation', 'Lampes de poche à portée de main'],
    rationale: 'Une alerte officielle de vents forts peut entraîner des chutes d’arbres et des pannes.',
    safety: 'Restez loin des fils électriques tombés : considérez-les toujours sous tension. ' + EMERGENCY, sources: [GP],
  },
  {
    id: 'inondation', version: 1, title: 'Inondation', icon: 'water', image: 'photo_storm',
    match: (e, t) => official(e) && /inondation|flood|crue|onde de tempete|storm surge/.test(t),
    items: ['Monter les objets de valeur en hauteur', 'Préparer un sac d’évacuation', 'Connaître l’itinéraire d’évacuation local'],
    rationale: 'Une alerte officielle d’inondation ou de crue touche le secteur.',
    safety: 'Ne traversez jamais une zone inondée à pied ou en voiture. Suivez les ordres d’évacuation. ' + EMERGENCY, sources: [GP, QC],
  },
  {
    id: 'chaleur', version: 1, title: 'Chaleur extrême', icon: 'heat', image: 'photo_powerlines',
    match: (e, t) => official(e) && /chaleur|heat warning|extreme heat|canicule/.test(t),
    items: ['Boire de l’eau régulièrement', 'Repérer un lieu climatisé', 'Prendre des nouvelles des personnes vulnérables'],
    rationale: 'Une alerte officielle de chaleur est en vigueur.', safety: EMERGENCY, sources: [GP],
  },
  {
    id: 'panne-electrique', version: 1, title: 'Perturbation électrique', icon: 'bolt', image: 'photo_electricity',
    match: (e, t, c) => e.category === 'infrastructure' && /panne|outage|blackout|sans electricite|without power|hydro-quebec|reseau electrique|power grid/.test(t) && (e.official || c >= 2),
    items: ['Lampes de poche / lanternes LED', 'Banque d’alimentation (power bank)', 'Réserve d’eau et nourriture non périssable'],
    rationale: 'Des sources indépendantes ou officielles rapportent une perturbation du réseau électrique.',
    safety: SAFE_HEAT, sources: [GP, { label: 'Hydro-Québec — Info-pannes', url: 'https://pannes.hydroquebec.com/' }],
  },
  {
    id: 'carburant', version: 1, title: 'Hausse du prix de l’essence', icon: 'fuel', image: 'photo_fuel',
    match: (e, t, c) => e.category === 'fuel' && c >= 2 && /hausse|augment|grimpe|bondit|flambe|increase|rise|rising|jump|spike|surge|soar/.test(t),
    items: ['Faire le plein normalement, au besoin', 'Planifier des déplacements essentiels', 'Entreposer du carburant seulement en format légal et sécuritaire'],
    rationale: 'Au moins deux sources indépendantes rapportent une hausse des prix du carburant. Aucune prévision de prix n’est fabriquée.',
    safety: 'Pas d’accumulation excessive. Contenants homologués seulement, quantités permises par la réglementation, entreposés hors des lieux habités et loin de toute source d’ignition.', sources: [GP],
  },
  {
    id: 'sante-publique', version: 1, title: 'Santé publique / éclosion', icon: 'virus', image: 'photo_virus',
    match: (e) => e.category === 'health' && e.official && e.status !== 'resolved',
    items: ['Hygiène des mains et désinfectant', 'Masque adapté si recommandé par la santé publique', 'Suivre les avis officiels de santé publique'],
    rationale: 'Un bulletin officiel de santé publique signale une éclosion. Aucune probabilité pandémique n’est calculée.',
    safety: 'Information générale seulement. Pour un avis médical, contactez Info-Santé 811 (Québec) ou votre professionnel de la santé.', sources: [{ label: 'Agence de la santé publique du Canada', url: 'https://www.canada.ca/fr/sante-publique.html' }],
  },
  {
    id: 'approvisionnement', version: 1, title: 'Perturbation de la chaîne d’approvisionnement', icon: 'box', image: 'photo_containers',
    match: (e, t, c) => e.category === 'supply' && c >= 2 && /penurie|shortage|greve|strike|blocage|blockade|perturbation|disruption|rupture|retard|delay/.test(t),
    items: ['Réserve raisonnable de denrées non périssables', 'Produits essentiels (hygiène, entretien, santé)', 'Médicaments d’ordonnance renouvelés à temps'],
    rationale: 'Plusieurs sources indépendantes rapportent une perturbation d’approvisionnement.',
    safety: 'Pas d’achats de panique : achetez normalement et de façon raisonnable pour ne pas créer de pénurie.', sources: [GP],
  },
  {
    id: 'seisme', version: 1, title: 'Séisme', icon: 'quake', image: 'photo_cargo',
    match: (e, t) => e.official && e.category === 'disaster' && /seisme|earthquake/.test(t) && (e.region === 'canada' || e.region === 'northAmerica'),
    items: ['Se baisser, s’abriter, s’agripper', 'Vérifier les fuites de gaz après la secousse', 'Préparer une trousse d’urgence 72 h'],
    rationale: 'Séisme officiel enregistré en Amérique du Nord.', safety: 'Attention aux répliques. ' + EMERGENCY, sources: [GP],
  },
];

export function adviceFor(e: OutpostEvent, keywords: string, corroboration: number): Advice[] {
  const t = fold(`${e.title} ${keywords}`);
  const out: Advice[] = [];
  for (const tpl of TEMPLATES) {
    if (!tpl.match(e, t, corroboration)) continue;
    const id = `${tpl.id}:${e.id}`;
    out.push({
      id, version: tpl.version, title: tpl.title,
      items: tpl.items.map((text, i) => ({ id: `${tpl.id}-${i + 1}`, text })),
      rationale: tpl.rationale, safety: tpl.safety,
      urgency: e.severity === 'critical' || e.severity === 'high' ? 'immediate' : e.severity === 'significant' ? 'soon' : 'routine',
      expiresAt: e.expiresAt ?? e.reviewAt,
    });
    if (out.length >= 2) break;
  }
  return out;
}

export function templateById(id: string) { return TEMPLATES.find((t) => t.id === id); }

// Baseline "Stocks essentiels" (reusable 72-hour kit, after Public Safety Canada guidance)
export const BASELINE_KIT = {
  id: 'stocks-essentiels', version: 1,
  source: GP,
  groups: [
    { title: 'Eau et nourriture', items: ['Eau : 2 litres par personne par jour, pour au moins 3 jours', 'Nourriture non périssable pour 3 jours (conserves, barres, aliments secs)', 'Ouvre-boîte manuel'] },
    { title: 'Énergie et lumière', items: ['Lampe de poche ou lanterne LED', 'Piles de rechange', 'Radio à piles ou à manivelle', 'Banque d’alimentation chargée'] },
    { title: 'Santé et hygiène', items: ['Trousse de premiers soins', 'Médicaments d’ordonnance (quelques jours d’avance)', 'Articles d’hygiène et désinfectant'] },
    { title: 'Documents et divers', items: ['Copies des documents importants', 'Argent comptant en petites coupures', 'Clés de rechange (maison, voiture)', 'Plan d’urgence familial et contacts'] },
    { title: 'Hiver (Québec)', items: ['Couvertures chaudes et vêtements de rechange', 'Trousse d’hiver pour la voiture (pelle, grattoir, couverture)', 'Avertisseur de monoxyde de carbone fonctionnel'] },
  ],
};

export const GUIDES = [
  {
    id: 'panne', title: 'Panne de courant prolongée', icon: 'bolt' as const,
    steps: ['Débranchez les appareils sensibles; laissez une lumière allumée pour savoir quand le courant revient.', 'Gardez le réfrigérateur et le congélateur fermés (environ 4 h au frigo, 24–48 h au congélateur plein).', 'Utilisez des lampes à piles plutôt que des bougies.', 'Signalez la panne et suivez son évolution sur Info-pannes d’Hydro-Québec.', SAFE_HEAT],
    sources: [GP, { label: 'Hydro-Québec — Info-pannes', url: 'https://pannes.hydroquebec.com/' }],
  },
  {
    id: 'verglas', title: 'Verglas et tempête de glace', icon: 'snow' as const,
    steps: ['Avant : chargez les appareils, faites le plein d’eau potable et vérifiez votre trousse 72 h.', 'Pendant : évitez les déplacements et restez loin des arbres et des fils chargés de glace.', 'Considérez tout fil tombé comme sous tension et signalez-le.', SAFE_HEAT],
    sources: [GP, QC],
  },
  {
    id: 'trousse', title: 'Trousse d’urgence 72 h', icon: 'box' as const,
    steps: ['Prévoyez de quoi être autonome au moins 72 heures.', 'Rangez la trousse dans un sac facile à transporter, près de la sortie.', 'Vérifiez dates de péremption et piles deux fois par année (au changement d’heure).'],
    sources: [GP],
  },
  {
    id: 'froid', title: 'Froid extrême', icon: 'cold' as const,
    steps: ['Habillez-vous en couches et couvrez la peau exposée.', 'Limitez le temps passé dehors; surveillez les signes d’engelure et d’hypothermie.', 'Gardez une trousse d’hiver dans la voiture.', SAFE_HEAT],
    sources: [GP],
  },
  {
    id: 'evacuation', title: 'Évacuation', icon: 'water' as const,
    steps: ['Suivez les ordres des autorités locales sans délai.', 'Apportez votre trousse 72 h, vos médicaments et documents.', 'Fermez l’eau et l’électricité seulement si les autorités le demandent.', 'Informez vos proches de votre destination.'],
    sources: [GP, QC],
  },
];
