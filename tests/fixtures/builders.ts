// TEST FIXTURES ONLY — synthetic feed payloads in the real formats, used to exercise the
// pipeline deterministically. Never bundled into the app or served as live data.
export const NOW = new Date('2026-12-13T15:00:00Z'); // 10:00 America/Toronto
const iso = (h: number) => new Date(NOW.getTime() + h * 3600_000).toISOString();
const rfc = (h: number) => new Date(NOW.getTime() + h * 3600_000).toUTCString();

export interface RssItem { title: string; link: string; hoursAgo?: number | null; desc?: string; pubRaw?: string }
export function rss(channel: string, items: RssItem[]): string {
  return `<?xml version="1.0" encoding="UTF-8"?><rss version="2.0"><channel><title>${channel}</title>${items.map((i) => `<item><title><![CDATA[${i.title}]]></title><link>${i.link}</link>${i.pubRaw !== undefined ? `<pubDate>${i.pubRaw}</pubDate>` : i.hoursAgo === null ? '' : `<pubDate>${rfc(-(i.hoursAgo ?? 1))}</pubDate>`}<description><![CDATA[${i.desc ?? ''}]]></description></item>`).join('')}</channel></rss>`;
}

export function ecccFreezingRain(opts: { expiresInH?: number; status?: string; colour?: string } = {}) {
  const sq = (lon: number, lat: number) => ({ type: 'Polygon', coordinates: [[[lon - 0.3, lat - 0.2], [lon + 0.3, lat - 0.2], [lon + 0.3, lat + 0.2], [lon - 0.3, lat + 0.2], [lon - 0.3, lat - 0.2]]] });
  const base = (id: string, area: string, lon: number, lat: number) => ({
    type: 'Feature', id, geometry: sq(lon, lat),
    properties: {
      id, province: 'QC', alert_type: 'warning', alert_code: 'FZRA', alert_name_fr: 'avertissement de pluie verglaçante', alert_name_en: 'freezing rain warning',
      alert_text_fr: 'Pluie verglaçante prévue. Accumulations de glace de 10 à 15 mm. Les surfaces seront glacées et dangereuses.',
      risk_colour_en: opts.colour ?? 'orange', confidence_en: 'high', status_en: opts.status ?? 'active', feature_name_fr: area,
      publication_datetime: iso(-2), validity_datetime: iso(-1), event_end_datetime: iso(opts.expiresInH ?? 18),
    },
  });
  return JSON.stringify({ type: 'FeatureCollection', features: [base('fzra-mtl', 'Montréal métropolitain - Laval', -73.6, 45.55), base('fzra-qc', 'Québec', -71.25, 46.85)] });
}
export const ecccEmpty = () => JSON.stringify({ type: 'FeatureCollection', features: [] });

export function nwsEmpty() { return JSON.stringify({ type: 'FeatureCollection', features: [] }); }
export function usgs() {
  return JSON.stringify({ type: 'FeatureCollection', features: [{ type: 'Feature', id: 'us7000test', geometry: { type: 'Point', coordinates: [142.37, 38.3, 20] }, properties: { mag: 6.4, place: 'near the east coast of Honshu, Japan', time: NOW.getTime() - 5 * 3600_000, updated: NOW.getTime() - 3600_000, url: 'https://earthquake.usgs.gov/earthquakes/eventpage/us7000test', alert: 'yellow', tsunami: 0 } }] });
}
export function gdacsEmpty() { return rss('GDACS', []); }

export const NEWS = {
  rcGrands: () => rss('Radio-Canada', [
    { title: 'Pluie verglaçante : Montréal et Québec se préparent à des pannes', link: 'https://ici.radio-canada.ca/nouvelle/1/pluie-verglacante-montreal?utm_source=rss', hoursAgo: 2, desc: 'Environnement Canada prévoit jusqu’à 15 mm de verglas sur Montréal et Québec.' },
    { title: 'Hockey : le Canadien l’emporte en prolongation', link: 'https://ici.radio-canada.ca/sports/2/canadien', hoursAgo: 3 },
  ]),
  cbcCanada: () => rss('CBC Canada', [
    // Same owner group as Radio-Canada => NOT independent corroboration
    { title: 'Freezing rain to hit Montreal and Quebec City, outages possible', link: 'https://www.cbc.ca/news/canada/montreal/freezing-rain-montreal-1', hoursAgo: 1.5, desc: 'Up to 15 mm of ice expected in Montreal.' },
    { title: 'Ottawa unveils housing plan for provinces', link: 'https://www.cbc.ca/news/politics/housing-1', hoursAgo: 4 },
  ]),
  globalCanada: () => rss('Global News Canada', [
    { title: 'Montreal braces for freezing rain as Hydro-Québec readies crews', link: 'https://globalnews.ca/news/1/montreal-freezing-rain/', hoursAgo: 1, desc: 'Hydro-Québec says crews are on standby in Montreal.' },
  ]),
  ledevoir: () => rss('Le Devoir', [
    { title: 'Verglas : Hydro-Québec mobilise ses équipes à Montréal', link: 'https://www.ledevoir.com/societe/1/verglas-hydro-quebec', hoursAgo: 0.5 },
    { title: 'Il y a 28 ans, la crise du verglas paralysait le Québec', link: 'https://www.ledevoir.com/societe/2/retrospective-verglas', hoursAgo: 5 },
  ]),
  lapresse: () => rss('La Presse', [
    { title: 'Grève au port de Montréal : les débardeurs déclenchent une grève', link: 'https://www.lapresse.ca/affaires/1/greve-port-montreal.php', hoursAgo: 3 },
  ]),
  npr: () => rss('NPR', [
    { title: 'Senate passes spending bill ahead of holiday recess in Washington', link: 'https://www.npr.org/2026/12/13/1/senate-spending', hoursAgo: 2 },
    { title: 'Dockworkers strike at Port of Montreal snarls cross-border shipping', link: 'https://www.npr.org/2026/12/13/2/montreal-port-strike', hoursAgo: 2.5 },
  ]),
  bbcWorld: () => rss('BBC World', [
    { title: 'Major earthquake strikes off Japan coast, no tsunami warning', link: 'https://www.bbc.com/news/world-asia-1', hoursAgo: 4 },
    { title: 'Missile strikes hit Kyiv as war in Ukraine escalates', link: 'https://www.bbc.com/news/world-europe-2', hoursAgo: 3, desc: 'Russia launched missiles on Kyiv overnight.' },
    { title: 'Future-dated item should be quarantined', link: 'https://www.bbc.com/news/future', hoursAgo: -5 },
    { title: 'Undated item has unknown date', link: 'https://www.bbc.com/news/undated', hoursAgo: null },
  ]),
  f24: () => rss('France 24', [
    { title: 'Ukraine : nouvelles frappes de missiles russes sur Kyiv', link: 'https://www.france24.com/fr/europe/1-ukraine-frappes', hoursAgo: 2.5 },
  ]),
  aljazeera: () => rss('Al Jazeera', [
    { title: 'Russian missile strikes on Kyiv kill civilians, Ukraine says', link: 'https://www.aljazeera.com/news/2026/12/13/kyiv-strikes', hoursAgo: 2 },
  ]),
};
