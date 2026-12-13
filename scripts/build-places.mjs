// Builds shared/geo/places.json: a verified place dictionary from Natural Earth (public domain).
// Usage: node scripts/build-places.mjs /tmp/ne
import fs from 'node:fs';
const dir = process.argv[2] || '/tmp/ne';
const read = (f) => JSON.parse(fs.readFileSync(`${dir}/${f}`, 'utf8'));
const fold = (s) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[’'`´]/g, "'").trim();
const round = (n) => Math.round(n * 100) / 100;

// Names that are ambiguous (multiple places, or common words) are excluded on purpose.
const AMBIGUOUS = new Set(['london', 'paris', 'victoria', 'kingston', 'hamilton', 'windsor', 'richmond', 'cambridge', 'waterloo', 'georgia',
  'jordan', 'chad', 'guinea', 'turkey', 'nice', 'mobile', 'reading', 'bath', 'split', 'male', 'sale', 'laval', 'york', 'durham', 'surrey',
  'burlington', 'springfield', 'columbia', 'washington', 'aurora', 'orange', 'independence', 'concord', 'lincoln', 'jackson', 'madison',
  'franklin', 'peterborough', 'perth', 'sudbury', 'newcastle', 'santiago', 'san jose', 'cordoba', 'valencia', 'leon', 'florence', 'alexandria',
  'tripoli', 'hyderabad', 'barcelona', 'birmingham', 'manchester', 'portland', 'charleston', 'wilmington', 'kansas city', 'saint john', 'st. john\'s',
  'guelph', 'brandon', 'moncton', 'ottawa', 'mexico', 'niger', 'congo', 'dominica', 'georgie', 'turquie', 'man', 'bar', 'nord', 'est', 'ouest', 'sud',
  'centre', 'liberty', 'normal', 'hope', 'unity', 'rome', 'venice', 'athens', 'troy', 'sparta', 'delta', 'gary', 'tracy', 'chester', 'dover', 'essex', 'kent',
  'oxford', 'cork', 'march', 'may', 'mai', 'nancy', 'marion', 'charlotte', 'florence', 'regina', 'victoriaville', 'granby', 'sherbrooke']);
// "ottawa" excluded because it is very often used as a metonym for the federal government (not a location).
// "regina"/"sherbrooke" etc. kept out of the city list only when they collide; re-added below explicitly where safe.

const places = [];
const seen = new Map();
function add(p) {
  for (const n of p.names) {
    const k = fold(n);
    if (!k || k.length < 3 || AMBIGUOUS.has(k)) continue;
    if (seen.has(k) && seen.get(k) !== p.id) { seen.set(k, '__conflict__'); continue; }
    seen.set(k, p.id);
  }
  places.push(p);
}

// Provinces / states (centroid = label point of simplified polygon bbox average; labelled approximate)
const prov = read('ne_50m_admin_1_states_provinces.geojson');
for (const f of prov.features) {
  const pr = f.properties;
  if (pr.adm0_a3 !== 'CAN' && pr.adm0_a3 !== 'USA') continue;
  const lon = pr.longitude ?? pr.label_x ?? null, lat = pr.latitude ?? pr.label_y ?? null;
  const names = [pr.name, pr.name_fr, pr.name_en].filter(Boolean);
  if (pr.postal === 'QC') names.push('Quebec province', 'province de Québec');
  if (pr.postal === 'NY') { names.length = 0; names.push('New York State', 'État de New York', 'New York state'); }
  if (pr.postal === 'WA') { names.length = 0; names.push('Washington State', 'État de Washington'); }
  if (pr.postal === 'GA') { names.length = 0; names.push('Georgia (U.S. state)'); }
  add({ id: `adm1:${pr.adm0_a3}:${pr.postal}`, kind: 'admin1', label: pr.name_fr || pr.name, country: pr.adm0_a3, scope: pr.postal, lat: round(lat), lon: round(lon), names });
}

// Countries
const ctry = read('ne_50m_admin_0_countries.geojson');
for (const f of ctry.features) {
  const p = f.properties;
  const names = [p.NAME, p.NAME_LONG, p.NAME_EN, p.NAME_FR, p.NAME_ALT].filter(Boolean);
  if (p.ADM0_A3 === 'USA') names.push('United States', 'U.S.', 'USA', 'États-Unis', 'Etats-Unis', 'américain', 'américaine', 'American');
  if (p.ADM0_A3 === 'GBR') names.push('Royaume-Uni', 'Britain', 'UK');
  if (p.ADM0_A3 === 'CAN') names.push('canadien', 'canadienne', 'Canadian', 'Canadians');
  if (p.ADM0_A3 === 'UKR') names.push('ukrainien', 'ukrainienne', 'Ukrainian');
  if (p.ADM0_A3 === 'RUS') names.push('russe', 'Russian', 'Kremlin');
  if (p.ADM0_A3 === 'CHN') names.push('chinois', 'chinoise', 'Chinese', 'Beijing', 'Pékin');
  if (p.ADM0_A3 === 'ISR') names.push('israélien', 'israélienne', 'Israeli');
  if (p.ADM0_A3 === 'IRN') names.push('iranien', 'iranienne', 'Iranian', 'Téhéran', 'Tehran');
  if (p.ADM0_A3 === 'MEX') names.push('Mexique', 'Mexican', 'mexicain', 'mexicaine');
  if (p.ADM0_A3 === 'PSX') names.push('Gaza', 'Cisjordanie', 'West Bank', 'Palestinian', 'palestinien', 'palestinienne');
  if (p.ADM0_A3 === 'TUR') names.push('Türkiye', 'Turkish', 'Ankara');
  if (p.ADM0_A3 === 'GEO') names.push('Tbilisi');
  add({ id: `adm0:${p.ADM0_A3}`, kind: 'country', label: p.NAME_FR || p.NAME, country: p.ADM0_A3, scope: p.ADM0_A3 === 'CAN' ? 'CA' : p.ADM0_A3 === 'USA' ? 'US' : null, lat: round(p.LABEL_Y), lon: round(p.LABEL_X), names: [...new Set(names)] });
}

// Cities: Canada/US pop>=80k, plus world capitals and megacities
const POSTAL = Object.fromEntries(prov.features.filter((f) => ['CAN', 'USA'].includes(f.properties.adm0_a3)).flatMap((f) => [[f.properties.name, f.properties.postal], [f.properties.name_fr, f.properties.postal]]));
const pp = read('ne_10m_populated_places_simple.geojson');
for (const f of pp.features) {
  const p = f.properties;
  const na = p.adm0_a3 === 'CAN' || p.adm0_a3 === 'USA';
  const keep = (na && p.pop_max >= 80000) || p.adm0cap === 1 || p.megacity === 1 || (p.worldcity === 1 && p.pop_max > 1_000_000);
  if (!keep) continue;
  const names = [p.name, p.nameascii, p.namealt].filter(Boolean).flatMap((n) => String(n).split('|'));
  if (p.name === 'Montréal') names.push('Montreal');
  if (p.name === 'Québec') { names.length = 0; names.push('Québec City', 'Quebec City', 'ville de Québec', 'Vieux-Québec'); }
  if (p.name === 'Ottawa') { names.length = 0; names.push('Ottawa-Gatineau', 'Ottawa, Ont.', 'Ottawa, Ontario'); }
  if (p.name === 'Mexico City') names.push('Mexico City', 'Ciudad de México');
  add({ id: `city:${p.adm0_a3}:${fold(p.name)}`, kind: 'city', label: p.name, country: p.adm0_a3, scope: na ? (POSTAL[p.adm1name] ?? (p.adm0_a3 === 'CAN' ? 'CA' : 'US')) : null, lat: round(p.latitude), lon: round(p.longitude), names: [...new Set(names)] });
}
// Explicit safe Québec additions (unambiguous in a Québec context)
for (const [name, lat, lon] of [['Sherbrooke', 45.4, -71.89], ['Trois-Rivières', 46.35, -72.55], ['Saguenay', 48.43, -71.07], ['Gatineau', 45.48, -75.7], ['Longueuil', 45.53, -73.52], ['Rimouski', 48.45, -68.52], ['Lévis', 46.8, -71.18], ['Drummondville', 45.88, -72.48], ['Rouyn-Noranda', 48.24, -79.02], ['Sept-Îles', 50.22, -66.38], ['Gaspé', 48.83, -64.48], ['Abitibi', 48.5, -78.5], ['Côte-Nord', 50.2, -66.4], ['Bas-Saint-Laurent', 48.2, -68.5], ['Laurentides', 46.3, -74.6], ['Estrie', 45.4, -71.9], ['Outaouais', 46.0, -76.0], ['Montérégie', 45.4, -73.1], ['Lanaudière', 46.2, -73.7], ['Mauricie', 46.8, -72.9], ['Charlevoix', 47.6, -70.4], ['Gaspésie', 48.9, -65.5], ['Îles-de-la-Madeleine', 47.4, -61.8], ['Nunavik', 58.5, -72.0]]) {
  add({ id: `qc:${fold(name)}`, kind: name.includes('-') || /ie$|ais$|ides$|gie$|res$/.test(name) ? 'region' : 'city', label: name, country: 'CAN', scope: 'QC', lat, lon, names: [name] });
}
const index = {};
for (const [k, id] of seen) if (id !== '__conflict__') index[k] = id;
const byId = Object.fromEntries(places.map((p) => [p.id, { kind: p.kind, label: p.label, country: p.country, scope: p.scope, lat: p.lat, lon: p.lon }]));
fs.writeFileSync('shared/geo/places.json', JSON.stringify({ source: 'Natural Earth (public domain) — built by scripts/build-places.mjs', index, places: byId }));
console.log('places', places.length, 'names', Object.keys(index).length);
