'use strict';
// Shared frame for the collection checks: every check runs once without WebGL and
// once with it (software renderer), collects ok / FAIL lines, fails on any page
// error, always closes the browser and ends with exit code 1 if anything failed.
//   MODE=canvas|webgl runs one of the two ways only
const path = require('path');
const fs = require('fs');
const http = require('http');
const { chromium } = require('playwright');
const ROOT = process.env.ROOT || path.resolve(__dirname, '../..');
const OUT = path.join(__dirname, 'out');

const GL_ARGS = ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'];
const MODES = [
  { name: 'canvas', gl: false, query: '?forge=0' },
  { name: 'webgl', gl: true, query: '?forge=1&flevel=0&fpx=0.3' },
].filter((m) => !process.env.MODE || m.name === process.env.MODE);

// waits for n animation frames: the state after it has been drawn
const frames = (page, n = 2) => page.evaluate((n) => new Promise((res) => { const f = () => (n-- > 0 ? requestAnimationFrame(f) : res()); f(); }), n);

// waits for a condition in the page, evaluated by bare name (top-level const / let included)
const until = (page, fn, arg, timeout = 90000) => page.waitForFunction(fn, arg, { timeout, polling: 100 });

// a small static server, for what file:// does not allow
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg' };
function serve() {
  const server = http.createServer((req, res) => {
    const file = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
    if (!file.startsWith(ROOT + path.sep)) { res.writeHead(403).end(); return; }
    fs.readFile(file, (err, data) => {
      if (err) { res.writeHead(404).end(); return; }
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
      res.end(data);
    });
  });
  return new Promise((done) => server.listen(0, '127.0.0.1', () => done({ url: `http://127.0.0.1:${server.address().port}/`, close: () => server.close() })));
}

async function suite(fn) {
  fs.mkdirSync(OUT, { recursive: true });
  let bad = 0;
  for (const mode of MODES) {
    const ok = (name, cond, info) => { console.log(cond ? 'ok  ' : 'FAIL', `[${mode.name}]`, name, info === undefined ? '' : JSON.stringify(info)); if (!cond) bad++; };
    const browser = await chromium.launch({ args: mode.gl ? GL_ARGS : [] });
    // a fresh page with an empty save of its own
    const open = async (file, { viewport = { width: 1280, height: 720 }, url, ...context } = {}) => {
      const ctx = await browser.newContext({ viewport, ...context });
      const page = await ctx.newPage();
      page.on('pageerror', (e) => ok('page error', false, (e.stack || e.message).split('\n').slice(0, 3).join(' | ')));
      page.on('console', (m) => { if (/Forge (stopped|shader)/.test(m.text())) ok('renderer', false, m.text().slice(0, 300)); });
      if (file) await page.goto(url ? url + file + mode.query : 'file://' + ROOT + '/' + file + mode.query);
      return page;
    };
    try { await fn({ ok, open, mode }); }
    catch (e) { ok('no exception', false, e.message.split('\n')[0]); }
    finally { await browser.close(); }
  }
  console.log(bad ? 'FAILED ' + bad : 'ALL OK');
  process.exitCode = bad ? 1 : 0;
}
module.exports = { suite, serve, frames, until, ROOT, OUT, GL_ARGS };
