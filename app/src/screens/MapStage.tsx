// Persistent map surface shared by Home and Carte (one canvas, one camera, one projection).
import { useEffect, useRef, useState } from 'react';
import { MapEngine, type Marker, type Rect } from '../map/engine';
import { useRepo } from '../data/repo';
import { useSettings, prefersReducedMotion } from '../data/settings';
import { navigate, type Route } from '../router';
import { carteFilterState } from './Carte';
import type { OutpostEvent } from '../../../shared/types';
import { Sheet } from '../components/common';
import { SEV_FR } from '../labels';

let engine: MapEngine | null = null;
let savedHomeCam: ReturnType<MapEngine['homeCam']> | null = null;
let carteCam: ReturnType<MapEngine['homeCam']> | null = null;
let events: OutpostEvent[] = [];
let hotspots: string[] = [];
let generatedAt = 0;
let modeNow: 'home' | 'carte' | 'hidden' = 'hidden';

const SCOPE_VIEW: Record<string, [number, number, number]> = { QC: [-71.5, 49, 34], ON: [-84, 47, 34], ATL: [-62, 47, 22], CA: [-96, 55, 80] };

function rectOf(id: string): Rect | null {
  const el = document.getElementById(id);
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return { x: r.left, y: r.top, w: r.width, h: r.height };
}

function markersFor(mode: 'home' | 'carte'): Marker[] {
  const now = __DEMO__ && generatedAt ? generatedAt : Date.now();
  const active = events.filter((e) => e.status !== 'resolved' && (!e.expiresAt || Date.parse(e.expiresAt) > now) && e.locations.length);
  const f = carteFilterState.value;
  const list = mode === 'home' ? active.filter((e) => hotspots.includes(e.id)) : active.filter((e) => f === 'all' || e.category === f || (f === 'weather' && e.category === 'disaster'));
  return list.map((e) => {
    const l = e.locations[0];
    return { id: e.id, lon: l.lon, lat: l.lat, precision: l.precision, label: `${e.title} — ${SEV_FR[e.severity]}${l.precision !== 'exact' ? ' (position approximative)' : ''}` };
  });
}

export const mapApi = {
  zoom(f: number) { engine?.zoomBy(f, undefined, undefined, prefersReducedMotion() ? 0 : 260); },
  recenter(lonlat: [number, number] | null) {
    if (!engine) return;
    const scope = (JSON.parse(localStorage.getItem('outpost.settings.v1') ?? '{}').scope as string) || 'QC';
    const [lon, lat, span] = lonlat ? [lonlat[0], lonlat[1], 14] : SCOPE_VIEW[scope] ?? SCOPE_VIEW.QC;
    const cam = engine.regionCam(engine.frame.w, engine.frame.h, lon, lat, span);
    engine.animate({ frame: engine.frame, cam, vw: 1 }, prefersReducedMotion() ? 0 : 600);
  },
  refreshMarkers() { engine?.setMarkers(markersFor(modeNow === 'carte' ? 'carte' : 'home'), modeNow === 'carte' ? 26 : 0); },
};

export function MapStage({ route }: { route: Route }) {
  const ref = useRef<HTMLDivElement>(null);
  const { snapshot } = useRepo();
  const settings = useSettings();
  const [picker, setPicker] = useState<string[] | null>(null);
  const mode: 'home' | 'carte' | 'hidden' = route.name === 'home' ? 'home' : route.name === 'carte' ? 'carte' : 'hidden';

  useEffect(() => {
    if (!ref.current) return;
    engine = new MapEngine(ref.current);
    engine.onMarker = (ids) => (ids.length === 1 ? navigate({ name: 'event', id: ids[0] }) : setPicker(ids));
    const vis = () => ref.current?.classList.toggle('paused', document.hidden);
    document.addEventListener('visibilitychange', vis);
    return () => { document.removeEventListener('visibilitychange', vis); engine?.destroy(); engine = null; };
  }, []);

  useEffect(() => {
    events = snapshot?.events ?? [];
    generatedAt = Date.parse(snapshot?.generatedAt ?? "") || 0;
    hotspots = snapshot?.home.hotspotEventIds ?? [];
    mapApi.refreshMarkers();
  }, [snapshot]);

  useEffect(() => { ref.current?.classList.toggle('reduced', prefersReducedMotion(settings)); }, [settings]);

  // Mode transitions (Home ⇄ Carte animate the same surface; other screens hide it)
  useEffect(() => {
    const e = engine;
    const root = ref.current;
    if (!e || !root) return;
    const prev = modeNow;
    modeNow = mode;
    const reduced = prefersReducedMotion(settings);
    let stop = false;
    const follow = () => {
      // keep the stage glued to its slot while the page scrolls / resizes
      if (stop) return;
      const id = modeNow === 'home' ? 'map-slot-home' : modeNow === 'carte' ? 'map-slot-carte' : null;
      const r = id ? rectOf(id) : null;
      if (r && !e.anim) {
        const resized = Math.abs(r.w - e.frame.w) > 0.5;
        e.setFrame(r);
        if (resized && modeNow === 'home') e.cam = e.homeCam(r.w);
      }
      raf = requestAnimationFrame(follow);
    };
    let raf = 0;
    root.style.transition = 'opacity 150ms ease';
    if (mode === 'hidden') {
      root.style.opacity = '0';
      root.classList.remove('interactive');
      const t = setTimeout(() => { if (modeNow === 'hidden') root.style.visibility = 'hidden'; }, 160);
      return () => { stop = true; clearTimeout(t); };
    }
    root.style.visibility = 'visible';
    mapApi.refreshMarkers();
    // wait one frame so the destination screen has laid out its slot
    const start = requestAnimationFrame(() => {
      const slot = rectOf(mode === 'home' ? 'map-slot-home' : 'map-slot-carte');
      if (!slot) return;
      if (mode === 'home') {
        const cam = savedHomeCam && Math.abs(savedHomeCam.k - e.homeCam(slot.w).k) < 1e-6 ? savedHomeCam : e.homeCam(slot.w);
        if (prev === 'carte' && !reduced) {
          root.style.opacity = '1';
          e.animate({ frame: slot, cam, vw: 0 }, 780, () => rectOf('map-slot-home') ?? slot).then(() => { raf = requestAnimationFrame(follow); });
        } else {
          e.frame = slot; e.cam = cam; e.vw = 0; e.render();
          root.style.opacity = '1';
          raf = requestAnimationFrame(follow);
        }
        root.classList.remove('interactive');
      } else {
        if (prev === 'home') savedHomeCam = { ...e.cam };
        const [lon, lat, span] = SCOPE_VIEW.CA; // default Canada / North America view
        const target = carteCam && Math.abs(e.frame.w - slot.w) < 1 ? carteCam : e.regionCam(slot.w, slot.h, lon - 4, lat - 9, span);
        if (prev === 'home' && !reduced) {
          root.style.opacity = '1';
          e.animate({ frame: slot, cam: target, vw: 1 }, 780, () => rectOf('map-slot-carte') ?? slot).then(() => { raf = requestAnimationFrame(follow); });
        } else {
          if (prev === 'hidden' && !reduced) { root.style.opacity = '0'; requestAnimationFrame(() => { root.style.opacity = '1'; }); } else root.style.opacity = '1';
          if (prev !== 'home') { if (!e.frame.w || e.vw < 1 || Math.abs(e.frame.w - slot.w) > 1) { e.frame = slot; e.cam = target; } e.vw = 1; e.render(); }
          raf = requestAnimationFrame(follow);
        }
        root.classList.add('interactive');
      }
    });
    return () => { stop = true; cancelAnimationFrame(start); cancelAnimationFrame(raf); if (modeNow === 'carte' || mode === 'carte') carteCam = e.vw === 1 ? { ...e.cam } : carteCam; };
  }, [mode, settings]);

  // Gestures (Carte only): drag, pinch, wheel, double-tap
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const pts = new Map<number, { x: number; y: number }>();
    let lastTap = 0;
    const down = (ev: PointerEvent) => {
      if (modeNow !== 'carte' || (ev.target as HTMLElement).closest('.mk')) return;
      el.setPointerCapture(ev.pointerId);
      pts.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
      const t = performance.now();
      if (pts.size === 1 && t - lastTap < 300 && engine) { const r = el.getBoundingClientRect(); engine.zoomBy(2, ev.clientX - r.left, ev.clientY - r.top); }
      lastTap = t;
    };
    const move = (ev: PointerEvent) => {
      if (!pts.has(ev.pointerId) || !engine) return;
      const prev = pts.get(ev.pointerId)!;
      const r = el.getBoundingClientRect();
      if (pts.size === 1) engine.pan(ev.clientX - prev.x, ev.clientY - prev.y);
      else if (pts.size === 2) {
        const [a, b] = [...pts.entries()].map(([id, p]) => (id === ev.pointerId ? { x: ev.clientX, y: ev.clientY } : p));
        const [pa, pb] = [...pts.values()];
        const d0 = Math.hypot(pa.x - pb.x, pa.y - pb.y), d1 = Math.hypot(a.x - b.x, a.y - b.y);
        const c0 = { x: (pa.x + pb.x) / 2, y: (pa.y + pb.y) / 2 }, c1 = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
        engine.pan(c1.x - c0.x, c1.y - c0.y);
        if (d0 > 0) engine.pinch(d1 / d0, c1.x - r.left, c1.y - r.top);
      }
      pts.set(ev.pointerId, { x: ev.clientX, y: ev.clientY });
    };
    const up = (ev: PointerEvent) => { pts.delete(ev.pointerId); if (modeNow === 'carte' && engine) carteCam = { ...engine.cam }; };
    const wheel = (ev: WheelEvent) => { if (modeNow !== 'carte' || !engine) return; ev.preventDefault(); const r = el.getBoundingClientRect(); engine.pinch(Math.exp(-ev.deltaY * 0.002), ev.clientX - r.left, ev.clientY - r.top); };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', up);
    el.addEventListener('wheel', wheel, { passive: false });
    return () => { el.removeEventListener('pointerdown', down); el.removeEventListener('pointermove', move); el.removeEventListener('pointerup', up); el.removeEventListener('pointercancel', up); el.removeEventListener('wheel', wheel); };
  }, []);

  const pick = picker ? (snapshot?.events ?? []).filter((e) => picker.includes(e.id)) : [];
  return (
    <>
      <div className="map-stage" ref={ref} aria-label={mode === 'carte' ? 'Carte interactive des événements' : 'Carte du monde avec points chauds actifs'} role="region" style={{ opacity: 0, visibility: 'hidden' }} />
      {picker ? (
        <Sheet label="Événements regroupés" onClose={() => setPicker(null)}>
          <h2>{pick.length} événements</h2>
          {pick.map((e) => <p key={e.id}><button className="btn" onClick={() => { setPicker(null); navigate({ name: 'event', id: e.id }); }}>{e.title} — {SEV_FR[e.severity]}</button></p>)}
        </Sheet>
      ) : null}
    </>
  );
}

