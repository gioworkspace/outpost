import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

// Lets shared/worker code `import x from './file.sql'` (Wrangler does the same with a Text rule).
const sqlText = (): Plugin => ({
  name: 'sql-text',
  load(id) { if (id.endsWith('.sql')) return `export default ${JSON.stringify(fs.readFileSync(id, 'utf8'))};`; },
});

// Writes dist/sw.js with a versioned precache list of the built shell, assets, fonts and map data.
const serviceWorker = (): Plugin => ({
  name: 'outpost-sw',
  apply: 'build',
  closeBundle() {
    const dist = path.resolve('dist');
    const files: string[] = [];
    const walk = (d: string) => { for (const f of fs.readdirSync(d)) { const p = path.join(d, f); if (fs.statSync(p).isDirectory()) walk(p); else files.push('/' + path.relative(dist, p).split(path.sep).join('/')); } };
    walk(dist);
    const pre = files.filter((f) => !/(^\/sw\.js$|\.map$|_headers$|_redirects$|LICENSE|\/demo\/|icon-1024)/.test(f));
    const hash = crypto.createHash('sha256');
    for (const f of pre.sort()) hash.update(f + fs.statSync(path.join(dist, f)).size);
    const tpl = fs.readFileSync(path.resolve('app/sw-template.js'), 'utf8');
    fs.writeFileSync(path.join(dist, 'sw.js'), tpl.replace('__VERSION__', hash.digest('hex').slice(0, 12)).replace('__PRECACHE__', JSON.stringify(['/', '/index.html', ...pre.filter((f) => f !== '/index.html')])));
  },
});

export default defineConfig({
  root: 'app',
  publicDir: 'public',
  plugins: [react(), sqlText(), serviceWorker()],
  define: { __DEMO__: JSON.stringify(process.env.VITE_DEMO === '1') },
  build: { outDir: '../dist', emptyOutDir: true, target: 'es2022', sourcemap: false, assetsInlineLimit: 0 },
  test: {
    root: '.',
    include: process.env.LIVE === '1' ? ['tests/live/**/*.test.ts'] : ['tests/**/*.test.ts'],
    exclude: process.env.LIVE === '1' ? [] : ['tests/live/**', 'node_modules/**'],
    testTimeout: 600_000,
  },
});
