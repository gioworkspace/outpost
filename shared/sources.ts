// Source registry. `enabled` reflects the latest validation run (docs/evidence/feed-validation.json).
// Candidate endpoints are verified by scripts/validate-feeds.ts before being enabled.
import type { Region, SourceType } from './types';

export type ParserKind = 'rss' | 'eccc-ogc' | 'nws' | 'usgs' | 'gdacs' | 'cccs-rss' | 'who-don';

export interface SourceDef {
  id: string;
  name: string;
  publisher: string;
  ownerGroup: string; // syndication/ownership group: same group ≠ independent corroboration
  url: string;
  parser: ParserKind;
  region: Region; // topical section of the feed (not publisher HQ); used only for News tab fallback
  type: SourceType;
  language: 'fr' | 'en';
  cadenceMin: number;
  enabled: boolean;
  credibility: number; // 0..1, used in ranking only
  rights: string;
  attribution: string;
  notes?: string;
  maxBytes?: number;
}

const HEADLINES = 'Titre, lien et court extrait fournis par l’éditeur dans son fil RSS; article complet non copié; images non reprises.';
const OPEN_GOV = 'Données publiques du gouvernement (licence du gouvernement ouvert / domaine public selon la source).';

export const SOURCES: SourceDef[] = [
  // ——— Official alerts ———
  {
    id: 'eccc-qc', name: 'ECCC — alertes météo (Québec)', publisher: 'Environnement et Changement climatique Canada', ownerGroup: 'gc-eccc',
    url: 'https://api.weather.gc.ca/collections/weather-alerts/items?f=json&lang=fr&province=QC&limit=500',
    parser: 'eccc-ogc', region: 'canada', type: 'official', language: 'fr', cadenceMin: 15, enabled: true, credibility: 1,
    rights: OPEN_GOV + ' Licence du gouvernement ouvert – Canada.', attribution: 'Données : Environnement et Changement climatique Canada (MSC GeoMet).', maxBytes: 2_000_000,
  },
  {
    id: 'eccc-ca', name: 'ECCC — avertissements météo (Canada)', publisher: 'Environnement et Changement climatique Canada', ownerGroup: 'gc-eccc',
    url: 'https://api.weather.gc.ca/collections/weather-alerts/items?f=json&lang=fr&alert_type=warning&limit=500',
    parser: 'eccc-ogc', region: 'canada', type: 'official', language: 'fr', cadenceMin: 30, enabled: true, credibility: 1,
    rights: OPEN_GOV + ' Licence du gouvernement ouvert – Canada.', attribution: 'Données : Environnement et Changement climatique Canada (MSC GeoMet).', maxBytes: 2_500_000,
  },
  {
    id: 'nws-border', name: 'NWS — alertes graves (États frontaliers)', publisher: 'US National Weather Service', ownerGroup: 'us-nws',
    url: 'https://api.weather.gov/alerts/active?status=actual&severity=Severe,Extreme&area=ME,NH,VT,NY,PA,OH,MI,WI,MN,ND,MT,ID,WA,AK,MA,CT,RI,NJ',
    parser: 'nws', region: 'northAmerica', type: 'official', language: 'en', cadenceMin: 15, enabled: true, credibility: 1,
    rights: 'Domaine public (gouvernement des États-Unis).', attribution: 'Données : NOAA / National Weather Service.', maxBytes: 2_000_000,
  },
  {
    id: 'nws-extreme', name: 'NWS — alertes extrêmes (États-Unis)', publisher: 'US National Weather Service', ownerGroup: 'us-nws',
    url: 'https://api.weather.gov/alerts/active?status=actual&severity=Extreme',
    parser: 'nws', region: 'northAmerica', type: 'official', language: 'en', cadenceMin: 30, enabled: true, credibility: 1,
    rights: 'Domaine public (gouvernement des États-Unis).', attribution: 'Données : NOAA / National Weather Service.', maxBytes: 2_000_000,
  },
  {
    id: 'usgs-sig', name: 'USGS — séismes significatifs (7 j)', publisher: 'U.S. Geological Survey', ownerGroup: 'us-usgs',
    url: 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/significant_week.geojson',
    parser: 'usgs', region: 'world', type: 'official', language: 'en', cadenceMin: 15, enabled: true, credibility: 1,
    rights: 'Domaine public (USGS).', attribution: 'Données : U.S. Geological Survey.',
  },
  {
    id: 'gdacs', name: 'GDACS — catastrophes mondiales', publisher: 'GDACS (ONU / Commission européenne)', ownerGroup: 'gdacs',
    url: 'https://www.gdacs.org/xml/rss.xml', parser: 'gdacs', region: 'world', type: 'official', language: 'en', cadenceMin: 30, enabled: true, credibility: 0.95,
    rights: 'Réutilisation libre avec attribution (conditions GDACS).', attribution: 'Source : GDACS, Global Disaster Alert and Coordination System.', maxBytes: 1_500_000,
  },
  {
    id: 'cccs', name: 'Centre canadien pour la cybersécurité — alertes', publisher: 'Centre canadien pour la cybersécurité', ownerGroup: 'gc-cse',
    url: 'https://www.cyber.gc.ca/api/cccs/rss/v1/get?feed=alerts_advisories&lang=fr', parser: 'cccs-rss', region: 'canada', type: 'official', language: 'fr', cadenceMin: 60, enabled: true, credibility: 1,
    rights: OPEN_GOV, attribution: 'Source : Centre canadien pour la cybersécurité.',
  },
  {
    id: 'who-don', name: 'OMS — bulletins d’épidémies', publisher: 'Organisation mondiale de la Santé', ownerGroup: 'who',
    url: 'https://www.who.int/feeds/entity/csr/don/en/rss.xml', parser: 'who-don', region: 'world', type: 'official', language: 'en', cadenceMin: 60, enabled: false, credibility: 1, // disabled: HTTP 404 in live validation 2026-12-13
    rights: 'Titres et liens; contenu © OMS (CC BY-NC-SA 3.0 IGO).', attribution: 'Source : Organisation mondiale de la Santé.',
  },
  // ——— News (Québec / Canada) ———
  { id: 'rc-grands-titres', name: 'Radio-Canada — Grands titres', publisher: 'Radio-Canada', ownerGroup: 'cbc-radio-canada', url: 'https://ici.radio-canada.ca/rss/4159', parser: 'rss', region: 'canada', type: 'news', language: 'fr', cadenceMin: 30, enabled: true, credibility: 0.9, rights: HEADLINES, attribution: '© Radio-Canada' },
  { id: 'rc-national', name: 'Radio-Canada — fil 4175', publisher: 'Radio-Canada', ownerGroup: 'cbc-radio-canada', url: 'https://ici.radio-canada.ca/rss/4175', parser: 'rss', region: 'canada', type: 'news', language: 'fr', cadenceMin: 30, enabled: true, credibility: 0.9, rights: HEADLINES, attribution: '© Radio-Canada' },
  { id: 'ledevoir', name: 'Le Devoir — Manchettes', publisher: 'Le Devoir', ownerGroup: 'le-devoir', url: 'https://www.ledevoir.com/rss/manchettes.xml', parser: 'rss', region: 'canada', type: 'news', language: 'fr', cadenceMin: 30, enabled: true, credibility: 0.85, rights: HEADLINES, attribution: '© Le Devoir' },
  { id: 'lapresse', name: 'La Presse — Actualités', publisher: 'La Presse', ownerGroup: 'la-presse', url: 'https://www.lapresse.ca/actualites/rss', parser: 'rss', region: 'canada', type: 'news', language: 'fr', cadenceMin: 30, enabled: true, credibility: 0.85, rights: HEADLINES, attribution: '© La Presse' },
  { id: 'cbc-canada', name: 'CBC News — Canada', publisher: 'CBC News', ownerGroup: 'cbc-radio-canada', url: 'https://www.cbc.ca/webfeed/rss/rss-canada', parser: 'rss', region: 'canada', type: 'news', language: 'en', cadenceMin: 30, enabled: true, credibility: 0.9, rights: HEADLINES, attribution: '© CBC News' },
  { id: 'cbc-montreal', name: 'CBC News — Montréal', publisher: 'CBC News', ownerGroup: 'cbc-radio-canada', url: 'https://www.cbc.ca/webfeed/rss/rss-canada-montreal', parser: 'rss', region: 'canada', type: 'news', language: 'en', cadenceMin: 60, enabled: true, credibility: 0.9, rights: HEADLINES, attribution: '© CBC News' },
  { id: 'globalnews-canada', name: 'Global News — Canada', publisher: 'Global News', ownerGroup: 'corus', url: 'https://globalnews.ca/canada/feed/', parser: 'rss', region: 'canada', type: 'news', language: 'en', cadenceMin: 30, enabled: true, credibility: 0.8, rights: HEADLINES, attribution: '© Global News' },
  { id: 'ctv-top', name: 'CTV News — Top stories', publisher: 'CTV News', ownerGroup: 'bell-media', url: 'https://www.ctvnews.ca/rss/ctvnews-ca-top-stories-public-rss-1.822009', parser: 'rss', region: 'canada', type: 'news', language: 'en', cadenceMin: 30, enabled: false, credibility: 0.85, rights: HEADLINES, attribution: '© CTV News' }, // disabled: HTTP 404 in live validation 2026-12-13
  // ——— News (North America) ———
  { id: 'bbc-us-canada', name: 'BBC News — US & Canada', publisher: 'BBC News', ownerGroup: 'bbc', url: 'https://feeds.bbci.co.uk/news/world/us_and_canada/rss.xml', parser: 'rss', region: 'northAmerica', type: 'news', language: 'en', cadenceMin: 30, enabled: true, credibility: 0.9, rights: HEADLINES, attribution: '© BBC' },
  { id: 'npr-news', name: 'NPR — News', publisher: 'NPR', ownerGroup: 'npr', url: 'https://feeds.npr.org/1001/rss.xml', parser: 'rss', region: 'northAmerica', type: 'news', language: 'en', cadenceMin: 30, enabled: true, credibility: 0.85, rights: HEADLINES, attribution: '© NPR' },
  { id: 'f24-ameriques', name: 'France 24 — Amériques', publisher: 'France 24', ownerGroup: 'france-medias-monde', url: 'https://www.france24.com/fr/am%C3%A9riques/rss', parser: 'rss', region: 'northAmerica', type: 'news', language: 'fr', cadenceMin: 60, enabled: false, credibility: 0.85, rights: HEADLINES, attribution: '© France 24' }, // disabled: redirect loop in live validation 2026-12-13
  // ——— News (World) ———
  { id: 'bbc-world', name: 'BBC News — World', publisher: 'BBC News', ownerGroup: 'bbc', url: 'https://feeds.bbci.co.uk/news/world/rss.xml', parser: 'rss', region: 'world', type: 'news', language: 'en', cadenceMin: 30, enabled: true, credibility: 0.9, rights: HEADLINES, attribution: '© BBC' },
  { id: 'f24-fr', name: 'France 24 — À la une', publisher: 'France 24', ownerGroup: 'france-medias-monde', url: 'https://www.france24.com/fr/rss', parser: 'rss', region: 'world', type: 'news', language: 'fr', cadenceMin: 30, enabled: true, credibility: 0.85, rights: HEADLINES, attribution: '© France 24' },
  { id: 'aljazeera', name: 'Al Jazeera — All', publisher: 'Al Jazeera', ownerGroup: 'al-jazeera', url: 'https://www.aljazeera.com/xml/rss/all.xml', parser: 'rss', region: 'world', type: 'news', language: 'en', cadenceMin: 30, enabled: true, credibility: 0.8, rights: HEADLINES, attribution: '© Al Jazeera' },
  { id: 'cbc-world', name: 'CBC News — World', publisher: 'CBC News', ownerGroup: 'cbc-radio-canada', url: 'https://www.cbc.ca/webfeed/rss/rss-world', parser: 'rss', region: 'world', type: 'news', language: 'en', cadenceMin: 60, enabled: true, credibility: 0.9, rights: HEADLINES, attribution: '© CBC News' },
];

export const ALLOWED_HOSTS = new Set(SOURCES.map((s) => new URL(s.url).hostname));

export function sourceById(id: string): SourceDef | undefined {
  return SOURCES.find((s) => s.id === id);
}
