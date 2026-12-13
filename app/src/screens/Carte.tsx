import { useState } from 'react';
import { useRepo } from '../data/repo';
import { useSettings } from '../data/settings';
import { SecHeader, StatusLine, usePersisted } from '../components/common';
import { Vigilance } from '../components/Vigilance';
import { Antenna, CloudBolt, Globe, Layers, Locate, Minus, Plus } from '../components/icons';
import { VigilanceSheet } from './Sheets';
import { mapApi } from './MapStage';

export type CarteFilter = 'all' | 'weather' | 'infrastructure' | 'geopolitics';
export const carteFilterState = { value: 'all' as CarteFilter };

export function Carte() {
  const { snapshot } = useRepo();
  const settings = useSettings();
  const [f, setF] = usePersisted<CarteFilter>('carte.f', 'all');
  const [vigOpen, setVigOpen] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const vig = snapshot?.vigilanceByScope?.[settings.scope] ?? snapshot?.vigilance ?? null;
  const setFilter = (x: CarteFilter) => { setF(x); carteFilterState.value = x; mapApi.refreshMarkers(); };
  carteFilterState.value = f;
  const recenter = () => {
    setMsg(null);
    if (!('geolocation' in navigator)) { mapApi.recenter(null); return; }
    navigator.geolocation.getCurrentPosition(
      (p) => mapApi.recenter([p.coords.longitude, p.coords.latitude]),
      () => { setMsg('Position non disponible : recentrage sur la région choisie.'); mapApi.recenter(null); },
      { enableHighAccuracy: false, timeout: 8000, maximumAge: 600000 },
    );
  };
  const CH: { id: CarteFilter; label: string; icon: JSX.Element }[] = [
    { id: 'all', label: 'Toutes', icon: <Layers /> }, { id: 'weather', label: 'Météo', icon: <CloudBolt /> },
    { id: 'infrastructure', label: 'Infrastructure', icon: <Antenna /> }, { id: 'geopolitics', label: 'Géopolitique', icon: <Globe /> },
  ];
  return (
    <div className="content">
      <SecHeader page="carte" title="CARTE — Vue géographique, alertes, zones d’intérêt" />
      <p className="sr-only">Vue géographique · Alertes · Zones d’intérêt</p>
      <div className="carte-map" id="map-slot-carte">
        <div className="zoom" role="group" aria-label="Contrôles de la carte">
          <button aria-label="Zoom avant" onClick={() => mapApi.zoom(1.6)}><Plus /></button>
          <button aria-label="Zoom arrière" onClick={() => mapApi.zoom(1 / 1.6)}><Minus /></button>
          <button aria-label="Recentrer" onClick={recenter}><Locate /></button>
        </div>
      </div>
      {msg ? <p className="scope-note" role="status">{msg}</p> : null}
      <div style={{ marginTop: 12 }}><Vigilance v={vig} onOpen={() => setVigOpen(true)} /></div>
      <p className="scope-note">Portée de la vigilance : {vig?.scopeLabel ?? '—'} (modifiable dans Réglages)</p>
      <div className="chips" role="group" aria-label="Filtrer par catégorie">
        {CH.map((c) => <button key={c.id} className="fchip" aria-pressed={f === c.id} onClick={() => setFilter(c.id)}>{c.icon}{c.label}</button>)}
      </div>
      <p className="attrib">Fond de carte : Made with Natural Earth (domaine public). Projection Natural Earth I. Les points approximatifs sont indiqués comme tels; une alerte régionale n’est jamais montrée comme un point exact.</p>
      <StatusLine />
      {vigOpen ? <VigilanceSheet v={vig} onClose={() => setVigOpen(false)} /> : null}
    </div>
  );
}
