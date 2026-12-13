// Imperative map renderer: one persistent canvas + registered raster + DOM markers.
// Camera interpolation runs in requestAnimationFrame; no React re-render per frame.
import { geoArea, geoPath, geoProjection, geoNaturalEarth1Raw } from 'd3-geo';
import { NA, artXY, homeCamera, project, rasterMatrix, regionCamera, unproject, rawXY, type Camera } from './projection';
import { phaseFromId } from '../../../shared/util';

export interface Marker { id: string; lon: number; lat: number; precision: string; label: string }
export interface Rect { x: number; y: number; w: number; h: number }

type Layer = { land?: Path2D; lakes?: Path2D; borders?: Path2D; admin1?: Path2D };
const proj = geoProjection(geoNaturalEarth1Raw).scale(1).translate([0, 0]).precision(0.0005);
let geoPromise: Promise<Layer> | null = null;
function loadGeo(): Promise<Layer> {
  if (!geoPromise) {
    const path = geoPath(proj);
    const get = (n: string) => fetch(`/geo/${n}.json`).then((r) => r.json()).catch(() => null);
    geoPromise = Promise.all(['land', 'lakes', 'borders', 'admin1'].map(get)).then(([land, lakes, borders, admin1]) => {
      // d3 expects clockwise exterior rings; rewind any polygon whose spherical area exceeds a hemisphere
      type G = { type: string; coordinates: number[][][] | number[][][][] };
      const rewind = (g: { features?: { geometry: G }[]; geometries?: G[] } | null) => {
        const geoms = [...(g?.features ?? []).map((f) => f.geometry), ...(g?.geometries ?? [])];
        for (const geom of geoms) {
          if (!geom) continue;
          const polys = (geom.type === 'Polygon' ? [geom.coordinates] : geom.type === 'MultiPolygon' ? geom.coordinates : []) as number[][][][];
          for (const p of polys) if (geoArea({ type: 'Polygon', coordinates: p } as never) > 2 * Math.PI) for (const r of p) r.reverse();
        }
        return g;
      };
      rewind(land); rewind(lakes);
      const mk = (g: unknown) => (g ? new Path2D((path as unknown as (o: unknown) => string | null)(g) ?? '') : undefined);
      return { land: mk(land), lakes: mk(lakes), borders: mk(borders), admin1: mk(admin1) };
    });
  }
  return geoPromise;
}

const ease = (t: number) => (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2);
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const lerpCam = (a: Camera, b: Camera, t: number): Camera => {
  // interpolate scale geometrically for a natural zoom
  const k = a.k * Math.pow(b.k / a.k, t);
  // keep the interpolated world point under the interpolated screen centre consistent
  return { k, a: lerp(a.a, b.a, t), ox: lerp(a.ox, b.ox, t) * (1 - t) + lerp(a.ox, b.ox, t) * t, oy: lerp(a.oy, b.oy, t) };
};

export class MapEngine {
  root: HTMLDivElement;
  canvas: HTMLCanvasElement;
  raster: HTMLImageElement;
  markersEl: HTMLDivElement;
  frame: Rect = { x: 0, y: 0, w: 1, h: 1 };
  cam: Camera = { k: 1, a: 1, ox: 0, oy: 0 };
  vw = 0; // 0 = raster/home, 1 = vector/carte
  geo: Layer = {};
  markers: Marker[] = [];
  markerEls = new Map<string, HTMLButtonElement>();
  onMarker: (ids: string[]) => void = () => {};
  anim: number | null = null;
  dirty = true;
  raf: number | null = null;
  clusterPx = 0;
  destroyed = false;

  constructor(root: HTMLDivElement) {
    this.root = root;
    this.canvas = document.createElement('canvas');
    this.raster = document.createElement('img');
    this.raster.src = '/assets/kit/world_map_on_lake.png';
    this.raster.alt = '';
    this.raster.className = 'raster';
    this.raster.decoding = 'async';
    const water = document.createElement('div');
    water.className = 'water';
    this.markersEl = document.createElement('div');
    this.markersEl.className = 'markers';
    root.append(water, this.canvas, this.raster, this.markersEl);
    loadGeo().then((g) => { this.geo = g; this.invalidate(); });
  }

  destroy() { this.destroyed = true; if (this.raf) cancelAnimationFrame(this.raf); if (this.anim) cancelAnimationFrame(this.anim); }

  invalidate() {
    this.dirty = true;
    if (this.raf == null && !this.destroyed) this.raf = requestAnimationFrame(() => { this.raf = null; this.render(); });
  }

  setFrame(r: Rect) {
    const f = this.frame;
    if (f.x === r.x && f.y === r.y && f.w === r.w && f.h === r.h) return;
    this.frame = r;
    this.invalidate();
  }

  setMarkers(ms: Marker[], clusterPx: number) {
    this.markers = ms;
    this.clusterPx = clusterPx;
    this.invalidate();
  }

  homeCam(w: number) { return homeCamera(w); }
  regionCam(w: number, h: number, lon: number, lat: number, span: number) { return regionCamera(w, h, lon, lat, span); }

  /** Animate frame + camera + layer weight together (shared-element map transition). */
  animate(to: { frame: Rect; cam: Camera; vw: number }, ms: number, frameFn?: () => Rect): Promise<void> {
    if (this.anim) cancelAnimationFrame(this.anim);
    const from = { frame: { ...this.frame }, cam: { ...this.cam }, vw: this.vw };
    if (ms <= 0) { this.frame = to.frame; this.cam = to.cam; this.vw = to.vw; this.invalidate(); return Promise.resolve(); }
    const t0 = performance.now();
    return new Promise((res) => {
      const step = (now: number) => {
        const t = Math.min(1, (now - t0) / ms);
        const e = ease(t);
        const target = frameFn ? frameFn() : to.frame;
        this.frame = { x: lerp(from.frame.x, target.x, e), y: lerp(from.frame.y, target.y, e), w: lerp(from.frame.w, target.w, e), h: lerp(from.frame.h, target.h, e) };
        // camera: interpolate in a frame-relative way (scale geometric, offsets linear)
        this.cam = lerpCam(from.cam, to.cam, e);
        this.vw = lerp(from.vw, to.vw, e);
        this.render();
        if (t < 1) this.anim = requestAnimationFrame(step); else { this.anim = null; res(); }
      };
      this.anim = requestAnimationFrame(step);
    });
  }

  zoomBy(f: number, cx?: number, cy?: number, ms = 260) {
    const c = this.cam;
    const px = cx ?? this.frame.w / 2, py = cy ?? this.frame.h / 2;
    const k = this.clampK(c.k * f);
    const r = k / c.k;
    const to: Camera = { k, a: c.a, ox: px - (px - c.ox) * r, oy: py - (py - c.oy) * r };
    return this.animate({ frame: this.frame, cam: to, vw: this.vw }, ms);
  }
  clampK(k: number) { const w = this.frame.w; return Math.min(Math.max(k, w / 6.2), w / 0.06); }
  pan(dx: number, dy: number) { this.cam = { ...this.cam, ox: this.cam.ox + dx, oy: this.cam.oy + dy }; this.invalidate(); }
  pinch(f: number, cx: number, cy: number) {
    const c = this.cam; const k = this.clampK(c.k * f); const r = k / c.k;
    this.cam = { k, a: c.a, ox: cx - (cx - c.ox) * r, oy: cy - (cy - c.oy) * r };
    this.invalidate();
  }

  render() {
    const { w, h, x, y } = this.frame;
    const root = this.root;
    root.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    root.style.width = `${w}px`;
    root.style.height = `${h}px`;
    // Raster (registered artwork) follows the camera; fades out as the vector map fades in.
    this.raster.style.transform = rasterMatrix(this.cam);
    const rOp = Math.max(0, Math.min(1, 1 - (this.vw - 0.25) / 0.5));
    this.raster.style.opacity = String(rOp);
    this.raster.style.display = rOp <= 0.001 ? 'none' : '';
    const vOp = Math.max(0, Math.min(1, (this.vw - 0.2) / 0.5));
    this.canvas.style.opacity = String(vOp);
    if (vOp > 0.001) this.drawVector(w, h); else this.canvas.style.display = 'none';
    this.placeMarkers();
    this.dirty = false;
  }

  drawVector(w: number, h: number) {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cv = this.canvas;
    cv.style.display = '';
    const W = Math.round(w * dpr), H = Math.round(h * dpr);
    if (cv.width !== W || cv.height !== H) { cv.width = W; cv.height = H; }
    const ctx = cv.getContext('2d');
    if (!ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, H);
    const c = this.cam;
    ctx.setTransform(dpr * c.k, 0, 0, dpr * c.k * c.a, dpr * c.ox, dpr * c.oy);
    const px = 1 / c.k; // one CSS pixel in projection units
    const g = this.geo;
    if (g.land) {
      const grd = ctx.createLinearGradient(0, -1.4, 0, 1.4);
      grd.addColorStop(0, '#4f8a99'); grd.addColorStop(0.5, '#2f6574'); grd.addColorStop(1, '#1f4c58');
      ctx.fillStyle = grd;
      ctx.fill(g.land);
      ctx.strokeStyle = 'rgba(135, 220, 235, 0.16)'; ctx.lineWidth = 7 * px; ctx.stroke(g.land);
      ctx.strokeStyle = 'rgba(150, 230, 240, 0.35)'; ctx.lineWidth = 3 * px; ctx.stroke(g.land);
      ctx.strokeStyle = 'rgba(200, 245, 250, 0.9)'; ctx.lineWidth = 1 * px; ctx.stroke(g.land);
    }
    if (g.lakes) { ctx.fillStyle = '#071d27'; ctx.fill(g.lakes); ctx.strokeStyle = 'rgba(160, 230, 240, 0.5)'; ctx.lineWidth = 0.8 * px; ctx.stroke(g.lakes); }
    if (g.borders) { ctx.strokeStyle = 'rgba(225, 237, 241, 0.42)'; ctx.lineWidth = 0.9 * px; ctx.stroke(g.borders); }
    if (g.admin1 && c.k > w / 2.2) { ctx.strokeStyle = 'rgba(225, 237, 241, 0.2)'; ctx.lineWidth = 0.7 * px; ctx.stroke(g.admin1); }
  }

  placeMarkers() {
    const pts: { m: Marker; x: number; y: number }[] = [];
    const w = this.vw;
    const rasterCam = this.cam;
    for (const m of this.markers) {
      const [vx, vy] = project(this.cam, m.lon, m.lat);
      let x = vx, y = vy;
      if (w < 1) {
        // On the artwork, use the per-region registration so markers sit on the drawn landmass.
        const [ax, ay] = artXY(m.lon, m.lat);
        const [rx, ry] = applyRaster(rasterCam, ax, ay);
        const t = Math.max(0, Math.min(1, (w - 0.2) / 0.6));
        x = lerp(rx, vx, t); y = lerp(ry, vy, t);
      }
      if (x < -20 || y < -20 || x > this.frame.w + 20 || y > this.frame.h + 20) continue;
      pts.push({ m, x, y });
    }
    // screen-space clustering (Carte)
    const groups: { x: number; y: number; ms: Marker[] }[] = [];
    for (const p of pts) {
      const g = this.clusterPx > 0 ? groups.find((q) => Math.hypot(q.x - p.x, q.y - p.y) < this.clusterPx) : undefined;
      if (g) g.ms.push(p.m); else groups.push({ x: p.x, y: p.y, ms: [p.m] });
    }
    const seen = new Set<string>();
    for (const g of groups) {
      const key = g.ms.map((m) => m.id).sort().join('|');
      seen.add(key);
      let el = this.markerEls.get(key);
      if (!el) {
        el = document.createElement('button');
        el.className = `mk ${g.ms[0].precision}`;
        el.style.setProperty('--phase', `${(-phaseFromId(g.ms[0].id) * 3.8).toFixed(2)}s`);
        el.setAttribute('aria-label', g.ms.length > 1 ? `${g.ms.length} événements : ${g.ms.map((m) => m.label).join(', ')}` : g.ms[0].label);
        if (g.ms.length > 1) { const b = document.createElement('span'); b.className = 'mk-count'; b.textContent = String(g.ms.length); el.append(b); }
        const ids = g.ms.map((m) => m.id);
        el.addEventListener('click', (ev) => { ev.stopPropagation(); this.onMarker(ids); });
        el.style.opacity = '0';
        this.markersEl.append(el);
        this.markerEls.set(key, el);
        requestAnimationFrame(() => { if (el) el.style.opacity = '1'; });
      }
      el.style.transform = `translate3d(${g.x}px, ${g.y}px, 0)`;
    }
    for (const [k, el] of this.markerEls) if (!seen.has(k)) {
      this.markerEls.delete(k);
      el.style.opacity = '0';
      setTimeout(() => el.remove(), 400); // resolved markers fade out smoothly
    }
  }
}

function applyRaster(c: Camera, ax: number, ay: number): [number, number] {
  const sx = c.k / NA[0], sy = (c.k * c.a) / NA[1];
  return [c.ox + sx * (ax - NA[2]), c.oy + sy * (ay - NA[3])];
}

export { rawXY, unproject };
