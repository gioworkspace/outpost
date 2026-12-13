// One geographic projection (Natural Earth I) for Home and Carte. The supplied world-map raster is
// registered to it with per-region affine fits (scripts in docs/MAP_REGISTRATION.md); markers are
// always placed from event latitude/longitude, never at arbitrary positions.
import { geoNaturalEarth1Raw } from 'd3-geo';
import reg from '../../../shared/geo/world-art-registration.json';

const D = Math.PI / 180;
export function rawXY(lon: number, lat: number): [number, number] {
  const [x, y] = geoNaturalEarth1Raw(lon * D, lat * D);
  return [x, y];
}

type T = [number, number, number, number]; // sx, sy, tx, ty : artX = tx + sx*X ; artY = ty - sy*Y
const G = (reg as unknown as { groups: Record<string, T> }).groups;
export const ART_W = 659, ART_H = 258;
export const NA: T = G.na;

function group(lon: number, lat: number): string {
  if (lat > 59 && lon > -75 && lon < -10) return 'greenland';
  if (lon < -25) return lat > 8 || (lat > 0 && lon < -77) ? 'na' : 'sa';
  if (lon > -11 && lon < 2.5 && lat > 49 && lat < 61) return 'uk';
  if (lon > 165 || (lon > 160 && lat < -30)) return 'nz';
  if (lon >= 110 && lon <= 160 && lat < -9) return 'au';
  if (lon > 125 && lon < 150 && lat > 24 && lat < 46) return 'jp';
  if (lon > 94 && lon < 160 && lat > -11 && lat < 20) return 'sea';
  if (lat < 36 && lon < 52 && !(lon > 32 && lat > 29)) return 'af';
  return 'eu';
}

/** Position on the supplied world-map artwork (art pixels, 659×258) for a real coordinate. */
export function artXY(lon: number, lat: number): [number, number] {
  const t = G[group(lon, lat)] ?? G.na;
  const [x, y] = rawXY(lon, lat);
  return [t[2] + t[0] * x, t[3] - t[1] * y];
}

export interface Camera { k: number; a: number; ox: number; oy: number }
export function project(c: Camera, lon: number, lat: number): [number, number] {
  const [x, y] = rawXY(lon, lat);
  return [c.ox + c.k * x, c.oy - c.k * c.a * y];
}
export function unproject(c: Camera, sx: number, sy: number): [number, number] {
  return [(sx - c.ox) / c.k, (c.oy - sy) / (c.k * c.a)];
}
/** Camera that reproduces the artwork's North-America registration in a frame of width w. */
export function homeCamera(w: number): Camera {
  const f = w / ART_W;
  return { k: NA[0] * f, a: NA[1] / NA[0], ox: NA[2] * f, oy: NA[3] * f };
}
/** CSS matrix placing the raster so that it moves with camera c (NA registration). */
export function rasterMatrix(c: Camera): string {
  const sx = c.k / NA[0], sy = (c.k * c.a) / NA[1];
  return `matrix(${sx}, 0, 0, ${sy}, ${c.ox - sx * NA[2]}, ${c.oy - sy * NA[3]})`;
}
export function regionCamera(w: number, h: number, lon: number, lat: number, spanDeg: number): Camera {
  const [x0] = rawXY(lon - spanDeg / 2, lat);
  const [x1] = rawXY(lon + spanDeg / 2, lat);
  const k = w / Math.max(0.01, x1 - x0);
  const [x, y] = rawXY(lon, lat);
  return { k, a: 1, ox: w / 2 - k * x, oy: h / 2 + k * y };
}
