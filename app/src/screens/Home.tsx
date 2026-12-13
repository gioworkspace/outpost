import { useState } from 'react';
import { navigate } from '../router';
import { useRepo } from '../data/repo';
import { useSettings } from '../data/settings';
import { Vigilance } from '../components/Vigilance';
import { Chevron } from '../components/icons';
import { StatusLine, useNow } from '../components/common';
import { REGION_FR, img } from '../labels';
import { relativeFr } from '../../../shared/time';
import type { Region } from '../../../shared/types';
import { VigilanceSheet } from './Sheets';

const TILES = [
  { id: 'radar', label: 'RADAR', x: 10, w: 110 },
  { id: 'news', label: 'NEWS', x: 125, w: 102 },
  { id: 'carte', label: 'CARTE', x: 232, w: 102 },
  { id: 'prep', label: 'PREP', x: 338, w: 98 },
] as const;

export function Home({ onSettings }: { onSettings: () => void }) {
  const { snapshot } = useRepo();
  const settings = useSettings();
  const now = useNow();
  const [vigOpen, setVigOpen] = useState(false);
  const [pressed, setPressed] = useState<string | null>(null);
  const vig = snapshot?.vigilanceByScope?.[settings.scope] ?? snapshot?.vigilance ?? null;
  const go = (id: (typeof TILES)[number]['id']) => { setPressed(id); setTimeout(() => { setPressed(null); navigate({ name: id }); }, 100); };
  return (
    <div className="content">
      <div className="top-ext" style={{ ['--bg' as string]: "url('/assets/kit/hero_scene_with_brand.png')" }} aria-hidden="true" />
      <div className="home-hero">
        <img src="/assets/kit/hero_scene_with_brand.png" alt="" fetchPriority="high" />
        <h1 className="sr-only">OUTPOST — Intel · Risks · Préparation</h1>
        <button className="hit" style={{ left: 'calc(8 * var(--s))', top: 'calc(6 * var(--s))', width: 52, height: 52 }} aria-label="Réglages" onClick={onSettings} />
      </div>
      <div className="map-slot" id="map-slot-home">
        <button className="map-slot-button" aria-label="Ouvrir la carte" onClick={() => navigate({ name: 'carte' })} />
      </div>
      <nav className="tiles" aria-label="Sections">
        {TILES.map((t) => (
          <button key={t.id} className={`tile ${pressed === t.id ? 'pressed' : ''}`} style={{ left: `calc(${t.x} * var(--s))`, width: `calc(${t.w} * var(--s))` }} aria-label={t.label} onClick={() => go(t.id)}>
            <img src={`/assets/kit/tile_${t.id}.png`} alt="" />
          </button>
        ))}
      </nav>
      <Vigilance v={vig} onOpen={() => setVigOpen(true)} />
      <section className="hnews" aria-label="Trois nouvelles principales">
        {(['canada', 'northAmerica', 'world'] as Region[]).map((r) => {
          const id = snapshot?.home.articleIdsByRegion[r];
          const a = id ? snapshot!.articles.find((x) => x.id === id) : null;
          return (
            <button key={r} className="hrow" onClick={() => a && navigate({ name: 'article', id: a.id })} disabled={!a} aria-label={a ? `${REGION_FR[r]} : ${a.title}, ${relativeFr(a.publishedAt, now)}` : `${REGION_FR[r]} : aucune nouvelle vérifiée aujourd’hui`}>
              <img className="thumb" src={img(a?.imageCategory ?? (r === 'canada' ? 'photo_parliament' : r === 'northAmerica' ? 'photo_port' : 'photo_cyclone'))} alt="" style={a ? undefined : { opacity: 0.35 }} />
              <span className="hrow-body">
                <span className="chip">{REGION_FR[r]}</span>
                {a ? <span className="headline" lang={a.language}>{a.title}</span> : <span className="empty-row">Aucune nouvelle vérifiée aujourd’hui.</span>}
              </span>
              <span className="hmeta">{a ? <span className="htime">{relativeFr(a.publishedAt, now)}</span> : null}{a ? <Chevron /> : null}</span>
            </button>
          );
        })}
      </section>
      <StatusLine />
      {vigOpen ? <VigilanceSheet v={vig} onClose={() => setVigOpen(false)} /> : null}
    </div>
  );
}
