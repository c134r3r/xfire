#!/usr/bin/env node
// DUSTLINE props (minigame set pieces, rocks, bridge, pipeline):
//   node tools/asset-baker/bake-props.mjs [--only tanker] [--out dir] [--samples 8] [--jobs 2]
//   python3 tools/asset-baker/pack-props.py
// Writes PNG masters + props.json; pack-props.py turns them into the bundle.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
let chromium;
try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require('/opt/node22/lib/node_modules/playwright')); }
const args = process.argv.slice(2), opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const OUT = path.resolve(opt('--out', path.join(ROOT, 'assets/sprites-hq/props')));
const T = { '.js': 'text/javascript', '.html': 'text/html', '.woff2': 'font/woff2' };
const server = http.createServer((q, s) => {
    const p = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]));
    if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { s.writeHead(404); s.end(); return; }
    s.writeHead(200, { 'Content-Type': T[path.extname(p)] || 'application/octet-stream' }); fs.createReadStream(p).pipe(s);
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
fs.mkdirSync(OUT, { recursive: true });
const browser = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
const open = async () => {
    const page = await browser.newPage();
    page.on('pageerror', (e) => console.error('page error:', e.message));
    page.on('console', (m) => { if (m.type() === 'error') console.error('console:', m.text().slice(0, 600)); });
    await page.goto(`http://127.0.0.1:${server.address().port}/tools/asset-baker/props.html`);
    await page.waitForFunction(() => window.bakerReady === true, null, { timeout: 30000 });
    return page;
};
const first = await open(), only = opt('--only', ''), names = (await first.evaluate(() => window.propNames)).filter((n) => !only || only.split(',').some((o) => n.startsWith(o)));
const q = {}; if (opt('--samples')) q.samples = +opt('--samples'); if (opt('--S')) q.S = +opt('--S');
const metaPath = path.join(OUT, 'props.json');
const work = async (page) => {
    for (let n; (n = names.shift());) {
        const t0 = Date.now(), r = await page.evaluate(([a, b]) => window.bakeProp(a, b), [n, q]);
        fs.writeFileSync(path.join(OUT, n + '.png'), Buffer.from(r.png.split(',')[1], 'base64'));
        const meta = fs.existsSync(metaPath) ? JSON.parse(fs.readFileSync(metaPath, 'utf8')) : {}; meta[n] = r.meta; fs.writeFileSync(metaPath, JSON.stringify(meta, null, 1));
        console.log(n, ((Date.now() - t0) / 1000).toFixed(1) + 's');
    }
};
await Promise.all([work(first), ...Array.from({ length: +opt('--jobs', 2) - 1 }, async () => work(await open()))]);
await browser.close(); server.close();
