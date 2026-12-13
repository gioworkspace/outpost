import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { useRoute, toPath, type Route } from './router';
import { DEMO } from './data/repo';
import { useSettings, prefersReducedMotion } from './data/settings';
import { Home } from './screens/Home';
import { Radar } from './screens/Radar';
import { News } from './screens/News';
import { Carte } from './screens/Carte';
import { Prep } from './screens/Prep';
import { ArticleDetail, AdviceDetail, EventDetail, GuideDetail } from './screens/Details';
import { MapStage } from './screens/MapStage';
import { SettingsSheet } from './screens/Sheets';

const scrollPos = new Map<string, number>();

function Screen({ route, onSettings }: { route: Route; onSettings: () => void }) {
  switch (route.name) {
    case 'home': return <Home onSettings={onSettings} />;
    case 'radar': return <Radar />;
    case 'news': return <News />;
    case 'carte': return <Carte />;
    case 'prep': return <Prep />;
    case 'event': return <EventDetail id={route.id} />;
    case 'article': return <ArticleDetail id={route.id} />;
    case 'advice': return <AdviceDetail id={route.id} />;
    case 'guide': return <GuideDetail id={route.id} />;
  }
}

export function App() {
  const { route, dir } = useRoute();
  const settings = useSettings();
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [leaving, setLeaving] = useState<{ route: Route; key: string } | null>(null);
  const prev = useRef<{ route: Route; key: string }>({ route, key: toPath(route) });
  const key = toPath(route);
  const [update, setUpdate] = useState<ServiceWorker | null>(null);

  useLayoutEffect(() => {
    if (prev.current.key === key) return;
    scrollPos.set(prev.current.key, window.scrollY);
    setLeaving(prev.current);
    prev.current = { route, key };
    window.scrollTo(0, dir === 'back' ? scrollPos.get(key) ?? 0 : 0);
    const t = setTimeout(() => setLeaving(null), prefersReducedMotion(settings) ? 100 : 160);
    return () => clearTimeout(t);
  }, [key]);

  useEffect(() => { document.documentElement.classList.toggle('reduced', prefersReducedMotion(settings)); }, [settings]);

  useEffect(() => {
    if (!('serviceWorker' in navigator) || DEMO && location.hostname === 'localhost') return;
    navigator.serviceWorker.register('/sw.js').then((reg) => {
      const check = () => { if (reg.waiting && navigator.serviceWorker.controller) setUpdate(reg.waiting); };
      check();
      reg.addEventListener('updatefound', () => reg.installing?.addEventListener('statechange', check));
    }).catch(() => {});
    let reloaded = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => { if (!reloaded) { reloaded = true; location.reload(); } });
  }, []);

  return (
    <div className="app">
      {DEMO ? <div className="demo-flag" role="status">DÉMO</div> : null}
      {leaving ? <div className="screen leave" aria-hidden="true" key={`l-${leaving.key}`} {...{ inert: '' }}><div className="footer-art" /><Screen route={leaving.route} onSettings={() => {}} /></div> : null}
      <main className={`screen is-active enter ${dir === 'back' ? 'back' : ''}`} key={key}>
        <div className="footer-art" aria-hidden="true" />
        <Screen route={route} onSettings={() => setSettingsOpen(true)} />
      </main>
      <MapStage route={route} />
      {settingsOpen ? <SettingsSheet onClose={() => setSettingsOpen(false)} /> : null}
      {update ? <div className="update-banner" role="status">Nouvelle version disponible <button className="btn" onClick={() => update.postMessage('SKIP_WAITING')}>Recharger</button></div> : null}
    </div>
  );
}
