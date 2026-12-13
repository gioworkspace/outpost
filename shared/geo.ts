// Geographic helpers: place lookup, scope (province/state) tests, centroids.
import placesData from './geo/places.json';
import admin1 from './geo/admin1-polygons.json';
import { fold } from './util';
import type { EventLocation, Precision } from './types';

interface Place { kind: 'admin1' | 'country' | 'city' | 'region'; label: string; country: string; scope: string | null; lat: number; lon: number }
const INDEX = (placesData as { index: Record<string, string> }).index;
const PLACES = (placesData as { places: Record<string, Place> }).places;

export interface PlaceMatch { id: string; place: Place; name: string }

const MAX_NGRAM = 4;
/** Finds dictionary places mentioned in text. Ambiguous names are excluded at build time. */
export function findPlaces(text: string): PlaceMatch[] {
  const toks = fold(text).replace(/[^a-z0-9'\-. ]+/g, ' ').split(/\s+/).filter(Boolean)
    .map((t) => t.replace(/^[.'-]+|[.'-]+$/g, '').replace(/^(l|d|qu|j|s|n)'/, ''));
  const out: PlaceMatch[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < toks.length; i++) {
    for (let n = Math.min(MAX_NGRAM, toks.length - i); n >= 1; n--) {
      const k = toks.slice(i, i + n).join(' ');
      const id = INDEX[k] ?? INDEX[k.replace(/ /g, '-')];
      if (id && !seen.has(id)) { seen.add(id); out.push({ id, place: PLACES[id], name: k }); i += n - 1; break; }
      if (id) { i += n - 1; break; }
    }
  }
  return out;
}

export function placeById(id: string): Place | undefined { return PLACES[id]; }

export function placeToLocation(m: PlaceMatch, provenance: string): EventLocation {
  const p = m.place;
  const precision: Precision = p.kind === 'country' ? 'region' : 'approximate';
  const suffix = p.kind === 'city' ? '' : p.kind === 'country' ? ' (pays)' : ' (région, approx.)';
  return { lat: p.lat, lon: p.lon, precision, label: `${p.label}${suffix}`, provenance };
}

type Ring = number[][];
interface Feat { properties: { postal: string; adm0_a3: string; name: string; name_fr?: string }; geometry: { type: string; coordinates: Ring[] | Ring[][] } }
const FEATS = (admin1 as unknown as { features: Feat[] }).features;

function inRing(lon: number, lat: number, ring: Ring): boolean {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [xi, yi] = ring[i], [xj, yj] = ring[j];
    if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-12) + xi) inside = !inside;
  }
  return inside;
}
function inPoly(lon: number, lat: number, poly: Ring[]): boolean {
  if (!inRing(lon, lat, poly[0])) return false;
  for (let k = 1; k < poly.length; k++) if (inRing(lon, lat, poly[k])) return false;
  return true;
}

/** Province/state code containing a point, or null (Canada + USA only). */
export function admin1At(lon: number, lat: number): string | null {
  for (const f of FEATS) {
    const g = f.geometry;
    const polys = (g.type === 'Polygon' ? [g.coordinates] : g.coordinates) as Ring[][];
    for (const p of polys) if (inPoly(lon, lat, p)) return f.properties.postal;
  }
  // Islands/estuaries dropped by simplification (e.g. Montréal island): nearest boundary vertex within ~0.35°
  let best: string | null = null, bestD = 0.35 * 0.35;
  for (const f of FEATS) {
    const g = f.geometry;
    const polys = (g.type === 'Polygon' ? [g.coordinates] : g.coordinates) as Ring[][];
    for (const p of polys) for (const [x, y] of p[0]) {
      const d = (x - lon) ** 2 + (y - lat) ** 2;
      if (d < bestD) { bestD = d; best = f.properties.postal; }
    }
  }
  return best;
}

export const CA_PROVINCES = ['QC', 'ON', 'NB', 'NS', 'PE', 'NL', 'MB', 'SK', 'AB', 'BC', 'YT', 'NT', 'NU'];
export function isCanadianScope(s: string) { return CA_PROVINCES.includes(s) || s === 'CA'; }

export const SCOPES: Record<string, { label: string; members: string[] }> = {
  QC: { label: 'Québec', members: ['QC'] },
  ON: { label: 'Ontario', members: ['ON'] },
  ATL: { label: 'Provinces atlantiques', members: ['NB', 'NS', 'PE', 'NL'] },
  CA: { label: 'Canada', members: CA_PROVINCES },
};

/** Approximate centroid of a GeoJSON Polygon/MultiPolygon (vertex average of outer rings, bounded work). */
export function roughCentroid(geom: unknown): [number, number] | null {
  const g = geom as { type?: string; coordinates?: unknown } | null;
  if (!g || !g.coordinates) return null;
  let sx = 0, sy = 0, n = 0;
  const rings: Ring[] = g.type === 'Polygon' ? [(g.coordinates as Ring[])[0]] : g.type === 'MultiPolygon' ? (g.coordinates as Ring[][]).map((p) => p[0]) : g.type === 'Point' ? [[g.coordinates as number[]]] : [];
  for (const r of rings) {
    const step = Math.max(1, Math.floor(r.length / 200));
    for (let i = 0; i < r.length; i += step) { sx += r[i][0]; sy += r[i][1]; n++; }
  }
  if (!n) return null;
  const lon = sx / n, lat = sy / n;
  if (!Number.isFinite(lon) || !Number.isFinite(lat) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return null;
  return [Math.round(lon * 1000) / 1000, Math.round(lat * 1000) / 1000];
}

export const ADMIN1_CENTROID: Record<string, [number, number, string]> = Object.fromEntries(
  Object.entries(PLACES).filter(([, p]) => p.kind === 'admin1' && p.scope).map(([, p]) => [p.scope as string, [p.lon, p.lat, p.label]]),
);
