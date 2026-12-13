// Captures screenshots at iPhone 16 Pro Max logical viewport (440×956) with simulated safe areas,
// and side-by-side comparisons against the approved references. Usage:
//   npm run build:demo && npx vite preview --port 4173 &  node scripts/screenshots.mjs [baseUrl] [outDir]
import { chromium } from 'playwright-core';
import fs from 'node:fs';
const base = process.argv[2] || 'http://localhost:4173';
const out = process.argv[3] || 'docs/screenshots';
fs.mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ executablePath: process.env.CHROME || '/usr/bin/google-chrome', args: ['--no-sandbox'] });
const SAFE = ':root{--safe-top:62px !important;--safe-bottom:34px !important}';
async function shot(name, path, { width = 440, height = 956, reduced = false, action } = {}) {
  const ctx = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 2, reducedMotion: reduced ? 'reduce' : 'no-preference', serviceWorkers: 'block' });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.goto(base + path, { waitUntil: 'networkidle' });
  await page.addStyleTag({ content: SAFE });
  await page.waitForTimeout(900);
  if (action) await action(page);
  await page.screenshot({ path: `${out}/${name}.png` });
  await ctx.close();
  return errors;
}
const results = {};
results.home = await shot('home', '/');
results.radar = await shot('radar', '/radar');
results.news = await shot('news', '/news');
results.carte = await shot('carte', '/carte');
results.prep = await shot('prep', '/prep');
results.home320 = await shot('home-320', '/', { width: 320, height: 700 });
results.home390 = await shot('home-390', '/', { width: 390, height: 844 });
results.prepKit = await shot('prep-stocks', '/prep', { action: async (p) => { await p.getByRole('tab', { name: 'Stocks essentiels' }).click(); await p.waitForTimeout(400); } });
results.radar7 = await shot('radar-7j', '/radar', { action: async (p) => { await p.getByRole('tab', { name: '7 j' }).click(); await p.waitForTimeout(400); } });
results.homeToCarte = await shot('home-to-carte-mid', '/', { action: async (p) => { await p.getByLabel('CARTE', { exact: true }).click(); await p.waitForTimeout(480); } });
results.settings = await shot('settings', '/', { action: async (p) => { await p.getByLabel('Réglages').click(); await p.waitForTimeout(400); } });
const snap = JSON.parse(fs.readFileSync('app/demo/snapshot.json', 'utf8'));
const ev = snap.events.find((e) => /verglaçante/.test(e.title));
if (ev) results.event = await shot('event-freezing-rain', `/event/${ev.id}`, { height: 1500 });
const art = snap.articles[0];
if (art) results.article = await shot('article', `/article/${art.id}`);
fs.writeFileSync(`${out}/console-errors.json`, JSON.stringify(results, null, 2));
await browser.close();
console.log(JSON.stringify(results));
