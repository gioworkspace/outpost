// Official structured sources → AlertRecord. Official severity/effective/expiry dates
// override keyword heuristics. Cancelled/ended alerts are emitted as resolved.
import { parseFeedXml } from './xml';
import { canonicalUrl, fold, stableId, toPlainText } from '../util';
import { parseFeedDate } from '../time';
import { ADMIN1_CENTROID, admin1At, findPlaces, placeToLocation, roughCentroid } from '../geo';
import type { SourceDef } from '../sources';
import type { AlertRecord, ParseResult } from './records';
import type { Category, Confidence, EventLocation, EventStatus, Likelihood, Region, Severity } from '../types';

const H = 3600_000;
const empty = (): ParseResult => ({ articles: [], alerts: [], quarantined: 0, undated: 0, itemsSeen: 0 });
const isoOrNull = (v: unknown, now: Date) => parseFeedDate(typeof v === 'string' ? v : typeof v === 'number' ? v : '', now).iso;
/** Expiry/onset may legitimately be in the future: parse without the future quarantine. */
const futureIso = (v: unknown): string | null => {
  if (typeof v !== 'string' && typeof v !== 'number') return null;
  const t = typeof v === 'number' ? v : Date.parse(v);
  return Number.isFinite(t) && t > Date.UTC(2000, 0, 1) && t < Date.now() + 400 * 24 * H ? new Date(t).toISOString() : null;
};

function safeJson(text: string): unknown {
  return JSON.parse(text);
}

function weatherCategory(name: string): Category {
  const f = fold(name);
  if (/seisme|earthquake|tsunami|volcan|feu|fire|smoke|fumee|avalanche/.test(f)) return 'disaster';
  return 'weather';
}

const PROV_FR: Record<string, string> = { QC: 'Québec', ON: 'Ontario', NB: 'Nouveau-Brunswick', NS: 'Nouvelle-Écosse', PE: 'Île-du-Prince-Édouard', NL: 'Terre-Neuve-et-Labrador', MB: 'Manitoba', SK: 'Saskatchewan', AB: 'Alberta', BC: 'Colombie-Britannique', YT: 'Yukon', NT: 'Territoires du Nord-Ouest', NU: 'Nunavut' };

// ——— ECCC MSC GeoMet OGC API "weather-alerts" ———
export function parseEccc(text: string, src: SourceDef, now: Date): ParseResult {
  const res = empty();
  const data = safeJson(text) as { features?: { id?: string; geometry?: unknown; properties?: Record<string, unknown> }[] };
  const feats = Array.isArray(data.features) ? data.features.slice(0, 800) : [];
  res.itemsSeen = feats.length;
  const groups = new Map<string, AlertRecord & { _areas: Set<string> }>();
  for (const f of feats) {
    const p = f.properties ?? {};
    const prov = String(p.province ?? '').toUpperCase().slice(0, 2);
    const type = fold(String(p.alert_type ?? '')); // warning | watch | advisory | statement
    const nameFr = toPlainText(p.alert_name_fr ?? p.alert_short_name_fr ?? p.alert_name_en ?? '', 120);
    if (!nameFr || !prov) continue;
    const status = fold(String(p.status_en ?? p.display_status ?? ''));
    const cancelled = /ended|cancel|terminat|expired|inactive/.test(status);
    const colour = fold(String(p.risk_colour_en ?? ''));
    let severity: Severity;
    if (type === 'warning') severity = colour === 'red' ? 'critical' : colour === 'orange' ? 'high' : colour === 'yellow' ? 'significant' : 'high';
    else if (type === 'watch' || type === 'advisory') severity = 'moderate';
    else if (type === 'statement') severity = 'low';
    else severity = 'unknown';
    const likelihood: Likelihood = type === 'warning' || type === 'advisory' ? 'high' : type === 'watch' ? 'moderate' : 'unknown';
    const confRaw = fold(String(p.confidence_en ?? ''));
    const confidence: Confidence = /high|elev/.test(confRaw) ? 'high' : /moder/.test(confRaw) ? 'moderate' : /low|faible/.test(confRaw) ? 'low' : 'high';
    const startsAt = futureIso(p.validity_datetime) ?? isoOrNull(p.publication_datetime, now);
    const expiresAt = futureIso(p.event_end_datetime) ?? futureIso(p.expiration_datetime);
    const key = `eccc|${prov}|${String(p.alert_code ?? nameFr)}|${type}`;
    const id = stableId('ev', key);
    let g = groups.get(id);
    if (!g) {
      const statusE: EventStatus = cancelled ? 'resolved' : startsAt && Date.parse(startsAt) > now.getTime() ? 'forecast' : type === 'watch' ? 'forecast' : 'observed';
      g = {
        id, sourceId: src.id, publisher: src.publisher,
        url: `https://meteo.gc.ca/warnings/index_f.html?prov=${prov.toLowerCase()}`,
        title: `${nameFr.charAt(0).toUpperCase()}${nameFr.slice(1)} — ${PROV_FR[prov] ?? prov}`,
        summary: toPlainText(p.alert_text_fr ?? p.impact_fr ?? '', 420),
        category: weatherCategory(nameFr), severity, likelihood, confidence, status: statusE,
        startsAt, expiresAt, updatedAt: isoOrNull(p.publication_datetime, now) ?? now.toISOString(), publishedAt: isoOrNull(p.publication_datetime, now),
        region: 'canada', regionLabel: PROV_FR[prov] ?? prov, scopes: [prov], locations: [],
        rationale: `Alerte officielle ECCC (${type || 'type inconnu'}${colour ? `, niveau ${colour}` : ''}).`,
        keywords: fold(`${nameFr} ${p.alert_name_en ?? ''} ${p.alert_text_fr ?? ''}`).slice(0, 600), _areas: new Set(),
      };
      groups.set(id, g);
    } else if (!cancelled && g.status === 'resolved') {
      g.status = 'observed';
    }
    if (expiresAt && (!g.expiresAt || expiresAt > g.expiresAt)) g.expiresAt = expiresAt;
    const area = toPlainText(p.feature_name_fr ?? p.feature_name_en ?? '', 100);
    if (area && !g._areas.has(area) && g.locations.length < 8) {
      g._areas.add(area);
      const c = roughCentroid(f.geometry);
      if (c) g.locations.push({ lon: c[0], lat: c[1], precision: 'approximate', label: area, provenance: 'Centroïde du polygone officiel ECCC' });
    }
  }
  for (const g of groups.values()) {
    if (!g.locations.length && ADMIN1_CENTROID[g.scopes[0]]) {
      const [lon, lat, label] = ADMIN1_CENTROID[g.scopes[0]];
      g.locations.push({ lon, lat, precision: 'approximate', label: `${label} (région, approx.)`, provenance: 'Province indiquée par ECCC (centroïde approximatif)' });
    }
    if (g._areas.size > 1) g.summary = `${g._areas.size} secteurs : ${[...g._areas].slice(0, 6).join(', ')}${g._areas.size > 6 ? '…' : ''}. ${g.summary}`.slice(0, 600);
    const { _areas, ...rec } = g;
    void _areas;
    res.alerts.push(rec);
  }
  return res;
}

// ——— US NWS alerts (GeoJSON/CAP) ———
export function parseNws(text: string, src: SourceDef, now: Date): ParseResult {
  const res = empty();
  const data = safeJson(text) as { features?: { geometry?: unknown; properties?: Record<string, unknown> }[] };
  const feats = Array.isArray(data.features) ? data.features.slice(0, 500) : [];
  res.itemsSeen = feats.length;
  const groups = new Map<string, AlertRecord>();
  for (const f of feats) {
    const p = f.properties ?? {};
    const event = toPlainText(p.event, 100);
    if (!event) continue;
    const ugc = ((p.geocode as { UGC?: string[] } | undefined)?.UGC ?? [])[0] ?? '';
    let state = ugc.slice(0, 2).toUpperCase();
    const c = roughCentroid(f.geometry);
    if (c) state = admin1At(c[0], c[1]) ?? state;
    if (!state) continue;
    const sev = String(p.severity ?? 'Unknown');
    const urg = String(p.urgency ?? '');
    const cert = String(p.certainty ?? '');
    const severity: Severity = sev === 'Extreme' ? (urg === 'Immediate' && /Observed|Likely/.test(cert) ? 'critical' : 'high') : sev === 'Severe' ? 'high' : sev === 'Moderate' ? 'significant' : sev === 'Minor' ? 'moderate' : 'unknown';
    const likelihood: Likelihood = /Observed|Likely/.test(cert) ? 'high' : cert === 'Possible' ? 'moderate' : cert === 'Unlikely' ? 'low' : 'unknown';
    const cancelled = p.messageType === 'Cancel' || p.status !== 'Actual';
    const onset = futureIso(p.onset) ?? futureIso(p.effective);
    const ends = futureIso(p.ends) ?? futureIso(p.expires);
    const id = stableId('ev', `nws|${event}|${state}`);
    const loc: EventLocation | null = c
      ? { lon: c[0], lat: c[1], precision: 'approximate', label: toPlainText(p.areaDesc, 80) || state, provenance: 'Centroïde du polygone officiel NWS' }
      : ADMIN1_CENTROID[state] ? { lon: ADMIN1_CENTROID[state][0], lat: ADMIN1_CENTROID[state][1], precision: 'approximate', label: `${ADMIN1_CENTROID[state][2]} (région, approx.)`, provenance: 'Zones NWS (UGC) → centroïde de l’État' } : null;
    const g = groups.get(id);
    if (g) {
      if (!cancelled) { if (g.status === 'resolved') g.status = 'observed'; if (ends && (!g.expiresAt || ends > g.expiresAt)) g.expiresAt = ends; }
      if (loc && g.locations.length < 6) g.locations.push(loc);
      continue;
    }
    groups.set(id, {
      id, sourceId: src.id, publisher: src.publisher,
      url: c ? `https://forecast.weather.gov/MapClick.php?lat=${c[1]}&lon=${c[0]}` : 'https://www.weather.gov/alerts',
      title: `${event} — ${ADMIN1_CENTROID[state]?.[2] ?? state}`,
      summary: toPlainText(p.headline ?? p.description, 420),
      category: weatherCategory(event), severity, likelihood, confidence: 'high',
      status: cancelled ? 'resolved' : onset && Date.parse(onset) > now.getTime() ? 'forecast' : 'observed',
      startsAt: onset, expiresAt: ends, updatedAt: isoOrNull(p.sent, now) ?? now.toISOString(), publishedAt: isoOrNull(p.sent, now),
      region: 'northAmerica', regionLabel: ADMIN1_CENTROID[state]?.[2] ?? state, scopes: [state], locations: loc ? [loc] : [],
      rationale: `Alerte officielle NWS : gravité ${sev}, urgence ${urg || '?'}, certitude ${cert || '?'}.`,
      keywords: fold(`${event} ${p.headline ?? ''}`).slice(0, 400),
    });
  }
  res.alerts = [...groups.values()];
  return res;
}

// ——— USGS significant earthquakes (GeoJSON) ———
export function parseUsgs(text: string, src: SourceDef, now: Date): ParseResult {
  const res = empty();
  const data = safeJson(text) as { features?: { id?: string; geometry?: { coordinates?: number[] }; properties?: Record<string, unknown> }[] };
  const feats = Array.isArray(data.features) ? data.features.slice(0, 100) : [];
  res.itemsSeen = feats.length;
  for (const f of feats) {
    const p = f.properties ?? {};
    const [lon, lat] = f.geometry?.coordinates ?? [];
    if (typeof lon !== 'number' || typeof lat !== 'number' || Math.abs(lat) > 90 || Math.abs(lon) > 180) continue;
    const mag = Number(p.mag);
    const alert = String(p.alert ?? '');
    const severity: Severity = alert === 'red' || alert === 'orange' ? 'high' : alert === 'yellow' || mag >= 7 ? 'significant' : 'moderate';
    const t = isoOrNull(Number(p.time), now);
    if (!t) continue;
    const url = canonicalUrl(p.url);
    const scope = admin1At(lon, lat);
    const place = toPlainText(p.place, 120);
    const region: Region = scope ? (['QC', 'ON', 'NB', 'NS', 'PE', 'NL', 'MB', 'SK', 'AB', 'BC', 'YT', 'NT', 'NU'].includes(scope) ? 'canada' : 'northAmerica') : 'world';
    res.alerts.push({
      id: stableId('ev', `usgs|${f.id ?? `${lat},${lon},${t}`}`), sourceId: src.id, publisher: src.publisher, url: url ?? 'https://earthquake.usgs.gov/',
      title: `Séisme M${Number.isFinite(mag) ? mag.toFixed(1) : '?'} — ${place}`,
      summary: `Magnitude ${Number.isFinite(mag) ? mag.toFixed(1) : 'inconnue'}${alert ? `, alerte PAGER ${alert}` : ''}${p.tsunami ? ', bulletin tsunami émis' : ''}. Lieu : ${place}.`,
      category: 'disaster', severity, likelihood: 'high', confidence: 'high', status: 'observed',
      startsAt: t, expiresAt: new Date(Date.parse(t) + (alert === 'red' || alert === 'orange' ? 7 * 24 : 72) * H).toISOString(),
      updatedAt: isoOrNull(Number(p.updated), now) ?? t, publishedAt: t,
      region, regionLabel: place, scopes: scope ? [scope] : [],
      locations: [{ lon, lat, precision: 'exact', label: place, provenance: 'Épicentre USGS' }],
      rationale: `Séisme observé par l’USGS (M${mag}${alert ? `, PAGER ${alert}` : ''}). Revue après ${alert === 'red' || alert === 'orange' ? '7 jours' : '72 h'}.`,
      keywords: fold(`earthquake seisme ${place}`),
    });
  }
  return res;
}

// ——— GDACS RSS ———
const GDACS_TYPE: Record<string, [Category, string]> = { EQ: ['disaster', 'Séisme'], TC: ['weather', 'Cyclone tropical'], FL: ['disaster', 'Inondation'], VO: ['disaster', 'Éruption volcanique'], DR: ['disaster', 'Sécheresse'], WF: ['disaster', 'Feux de forêt'], TS: ['disaster', 'Tsunami'] };
export function parseGdacs(text: string, src: SourceDef, now: Date): ParseResult {
  const res = empty();
  const { items } = parseFeedXml(text);
  res.itemsSeen = items.length;
  for (const it of items) {
    const level = fold(it.ext['gdacs:alertlevel'] ?? '');
    if (level !== 'orange' && level !== 'red') continue;
    if (fold(it.ext['gdacs:iscurrent'] ?? 'true') === 'false') continue;
    const type = (it.ext['gdacs:eventtype'] ?? '').toUpperCase();
    const [cat, typeFr] = GDACS_TYPE[type] ?? ['disaster', 'Catastrophe'];
    const pt = (it.ext['georss:point'] ?? '').trim().split(/\s+/).map(Number);
    const lat = pt[0], lon = pt[1];
    const hasPt = Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180;
    const pub = parseFeedDate(toPlainText(it.published, 80), now);
    if (pub.quarantined) { res.quarantined++; continue; }
    const country = toPlainText(it.ext['gdacs:country'] ?? '', 80);
    const url = canonicalUrl(toPlainText(it.link, 1000)) ?? 'https://www.gdacs.org/';
    const evId = it.ext['gdacs:eventid'] ?? it.guid ?? url;
    const scope = hasPt ? admin1At(lon, lat) : null;
    const updated = pub.iso ?? now.toISOString();
    res.alerts.push({
      id: stableId('ev', `gdacs|${type}|${evId}`), sourceId: src.id, publisher: src.publisher, url,
      title: `${typeFr} — ${country || toPlainText(it.title, 80)}`,
      summary: toPlainText(it.description, 420),
      category: cat, severity: level === 'red' ? 'high' : 'significant', likelihood: 'high', confidence: 'high', status: 'observed',
      startsAt: futureIso(it.ext['gdacs:fromdate']) ?? pub.iso, expiresAt: new Date(Date.parse(updated) + 48 * H).toISOString(),
      updatedAt: updated, publishedAt: pub.iso,
      region: scope ? (['QC', 'ON', 'NB', 'NS', 'PE', 'NL', 'MB', 'SK', 'AB', 'BC', 'YT', 'NT', 'NU'].includes(scope) ? 'canada' : 'northAmerica') : 'world',
      regionLabel: country || 'Monde', scopes: scope ? [scope] : [],
      locations: hasPt ? [{ lat, lon, precision: type === 'EQ' ? 'exact' : 'approximate', label: country || typeFr, provenance: 'Coordonnées GDACS' }] : [],
      rationale: `Alerte GDACS niveau ${level === 'red' ? 'rouge' : 'orange'} (${typeFr}). Revue 48 h après la dernière mise à jour.`,
      keywords: fold(`${typeFr} ${it.title}`),
    });
  }
  return res;
}

// ——— Canadian Centre for Cyber Security (RSS): only "Alerte" items become events ———
export function parseCccs(text: string, src: SourceDef, now: Date): ParseResult {
  const res = empty();
  const { items } = parseFeedXml(text);
  res.itemsSeen = items.length;
  for (const it of items) {
    const title = toPlainText(it.title, 240);
    const url = canonicalUrl(toPlainText(it.link, 1000));
    if (!title || !url) continue;
    if (!/^\s*AL\d|alerte|alert\b/i.test(title) || /avis de s[ée]curit[ée]|advisory/i.test(title)) continue;
    const pub = parseFeedDate(toPlainText(it.published, 80), now);
    if (pub.quarantined || !pub.iso) { if (pub.quarantined) res.quarantined++; else res.undated++; continue; }
    if (now.getTime() - Date.parse(pub.iso) > 14 * 24 * H) continue;
    res.alerts.push({
      id: stableId('ev', `cccs|${url}`), sourceId: src.id, publisher: src.publisher, url, title,
      summary: toPlainText(it.description, 420), category: 'infrastructure', severity: 'significant', likelihood: 'unknown', confidence: 'high',
      status: 'observed', startsAt: pub.iso, expiresAt: new Date(Date.parse(pub.iso) + 7 * 24 * H).toISOString(), updatedAt: pub.iso, publishedAt: pub.iso,
      region: 'canada', regionLabel: 'Canada', scopes: ['CA'], locations: [],
      rationale: 'Alerte de cybersécurité officielle (portée nationale, non localisée). Revue après 7 jours.', keywords: fold(`cyber ${title}`),
    });
  }
  return res;
}

// ——— WHO Disease Outbreak News (RSS) ———
export function parseWhoDon(text: string, src: SourceDef, now: Date): ParseResult {
  const res = empty();
  const { items } = parseFeedXml(text);
  res.itemsSeen = items.length;
  for (const it of items) {
    const title = toPlainText(it.title, 240);
    const url = canonicalUrl(toPlainText(it.link, 1000));
    if (!title || !url) continue;
    const pub = parseFeedDate(toPlainText(it.published, 80), now);
    if (pub.quarantined) { res.quarantined++; continue; }
    if (!pub.iso) { res.undated++; continue; }
    if (now.getTime() - Date.parse(pub.iso) > 21 * 24 * H) continue;
    const places = findPlaces(title);
    const loc = places.length === 1 ? placeToLocation(places[0], 'Pays nommé dans le bulletin OMS') : null;
    const isCa = places.some((p) => p.place.country === 'CAN');
    const isNa = places.some((p) => ['USA', 'MEX'].includes(p.place.country));
    res.alerts.push({
      id: stableId('ev', `who|${url}`), sourceId: src.id, publisher: src.publisher, url, title: `Bulletin OMS : ${title}`,
      summary: toPlainText(it.description, 420), category: 'health', severity: 'moderate', likelihood: 'unknown', confidence: 'high', status: 'observed',
      startsAt: pub.iso, expiresAt: new Date(Date.parse(pub.iso) + 14 * 24 * H).toISOString(), updatedAt: pub.iso, publishedAt: pub.iso,
      region: isCa ? 'canada' : isNa ? 'northAmerica' : 'world', regionLabel: places[0]?.place.label ?? 'Monde', scopes: isCa ? ['CA'] : [],
      locations: loc ? [loc] : [],
      rationale: 'Bulletin officiel de l’OMS sur une flambée. Aucun calcul de probabilité pandémique. Revue après 14 jours.', keywords: fold(title),
    });
  }
  return res;
}
