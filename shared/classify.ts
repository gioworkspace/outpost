// Deterministic bilingual classification with negation/context checks. No AI.
import { fold } from './util';
import type { Category } from './types';

interface Rule { cat: Category; any: RegExp; weight: number; g?: RegExp }
// Patterns operate on folded (accent-free, lowercase) text.
const RULES: Rule[] = [
  { cat: 'weather', weight: 3, any: /\b(pluie verglacante|verglas|freezing rain|ice storm|tempete (hivernale|de neige|de verglas)|winter storm|blizzard|poudrerie|snow ?storm|bourrasques?|neige abondante|heavy snow|squall|froid extreme|extreme cold|wind ?chill|refroidissement eolien|vents? violents?|high winds?|ouragan|hurricane|tornade|tornado|orage violent|severe thunderstorm|canicule|chaleur extreme|heat warning|extreme heat|inondations?|flood(s|ing)?|crue|tempete tropicale|tropical storm|typhoon|typhon|cyclone|avertissement meteo|weather warning)\b/ },
  { cat: 'disaster', weight: 3, any: /\b(seisme|tremblement de terre|earthquake|tsunami|eruption|volcan|volcano|feux? de foret|wildfires?|forest fires?|glissement de terrain|landslide|avalanche|evacuation|evacuat(ed|ion|e)|sinistres?)\b/ },
  { cat: 'infrastructure', weight: 3, any: /\b(pannes? (de courant|d'electricite|electrique)|power outages?|blackout|without power|sans electricite|hydro-quebec|reseau electrique|power grid|cyberattaque|cyber ?attack|ransomware|rancongiciel|piratage|hack(ed|ers?)?|data breach|fuite de donnees|telecom|internet outage|panne (de reseau|informatique|majeure)|outage|greve (du|des) (transport|rail)|rail strike|derailment|deraillement|pont ferme|bridge collapse|aeroport ferme|flights? cancel+ed|vols? annules)\b/ },
  { cat: 'supply', weight: 3, any: /\b(penurie|shortages?|chaine d'approvisionnement|supply chain|rupture de stock|out of stock|port (de|of) |greve (au|du|des) port|port strike|dockworkers|debardeurs|camionneurs|truckers|tarifs? douaniers?|tariffs?|droits de douane|rappel (de produits?|alimentaire)|food recall|recall)\b/ },
  { cat: 'fuel', weight: 3, any: /\b(prix de l'essence|essence|gas prices?|gasoline|carburant|diesel|fuel prices?|petrole|oil prices?|crude|baril|barrel|opep|opec|mazout|heating oil|propane)\b/ },
  { cat: 'health', weight: 3, any: /\b(epidemie|pandemie|pandemic|epidemic|outbreak|eclosion|flambee|virus|grippe aviaire|bird flu|h5n1|influenza|grippe|rougeole|measles|covid|sante publique|public health|vaccin|vaccine|cholera|ebola|mpox|variole|maladie|disease)\b/ },
  { cat: 'geopolitics', weight: 2, any: /\b(guerre|war|frappes?|strikes? on|missiles?|drones?|bombardement|airstrikes?|offensive|invasion|cessez-le-feu|ceasefire|sanctions?|otan|nato|conflit|conflict|militaire|military|armee|army|troupes|troops|nucleaire|nuclear|coup d'etat|attentat|terror(ist|isme)?|hostages?|otages?|diplomat(ie|ic|es?)|sommet|summit)\b/ },
];

// Context that means "not a current real threat"
const NEGATIONS = /\b(exercice|simulation|drill|rehearsal|retrospective|il y a (\d+|dix|vingt|cent) ans|years? ago|anniversary|anniversaire|commemor|souvenir|hypothetique|hypothetical|what if|et si|annule(e|s)? l'avertissement|warning (ended|cancelled|canceled|lifted)|fin de l'avertissement|leve(e)? (l'alerte|l'avertissement)|film|serie tele|tv series|movie|jeu video|video game|book review|critique de livre|recette|recipe|sport|nhl|lnh|hockey|nfl|nba|mlb|soccer|football|match|playoffs?|series? (finale|eliminatoire)|olymp|en images|in pictures|photos? of the (week|day)|week in pictures|semaine en images|revue de (la semaine|l'annee)|year in review)\b/;

export interface Classification { category: Category; score: number; negated: boolean; matched: string[] }

export function classify(title: string, excerpt = '', hints: string[] = []): Classification {
  const t = fold(`${title} ${title} ${excerpt} ${hints.join(' ')}`); // title weighted double
  let best: Category = 'other', bestScore = 0;
  const matched: string[] = [];
  for (const r of RULES) {
    r.g ??= new RegExp(r.any.source, 'g');
    const m = t.match(r.g);
    if (m) {
      const s = m.length * r.weight;
      matched.push(`${r.cat}:${[...new Set(m)].slice(0, 3).join('|')}`);
      if (s > bestScore) { best = r.cat; bestScore = s; }
    }
  }
  const negated = NEGATIONS.test(fold(`${title} ${excerpt}`));
  return { category: negated && bestScore < 6 ? 'other' : best, score: bestScore, negated, matched };
}

/** High-impact wording used to grade corroborated non-official stories. */
export const HIGH_IMPACT = /\b(etat d'urgence|state of emergency|mesures d'urgence|emergency declared|morts?|deaths?|killed|tues?|victimes|casualties|evacuation|evacuat|des milliers|thousands|centaines de milliers|hundreds of thousands|majeure?|major|massive|record|sans precedent|unprecedented|paralyse|paralysed|shut ?down|fermeture)\b/;
export const RESOLUTION = /\b(retabli|restored|leve|lifted|fin de|ended|termine|over|annule|cancel+ed|reouvert|reopened)\b/;

export function isHighImpact(text: string) { return HIGH_IMPACT.test(fold(text)); }
