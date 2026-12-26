'use strict';
// What a player pays before the first picture: bytes over the wire, time until the game can be
// started, main-thread work, memory. Served like GitHub Pages does (text gzipped, the rest as it is).
//   node tools/collection-tests/load-cost.js                    all games, one after the other
//   node tools/collection-tests/load-cost.js dustline           one game
//   MBIT=20 ...  line speed for the time column (default 20, latency 40 ms); PLAY=0 menu only
//   ROOT=/path/to/another/checkout ...  measures an older version for comparison
//
// wire    MB until ready / until 6 s into the game     ready   seconds until Play works
// busy    seconds the main thread worked until then     memory  resident MB of the page's processes:
//         in the menu / peak on the way there / in play  canvas  MB of all canvases still alive in play
const path = require('path'), fs = require('fs'), http = require('http'), zlib = require('zlib');
const { chromium } = require('playwright');
const ROOT = path.resolve(process.env.ROOT || path.resolve(__dirname, '../..'));
const PLAY = require('./play'), { family, field } = require('./proc');
const MBIT = +(process.env.MBIT || 20), IN_GAME = process.env.PLAY !== '0';
// when the start button works and nothing it needs is still on its way
const READY = {
  'index.html': () => document.readyState === 'complete',
  'xfire.html': () => window.__xfireBooted && getComputedStyle(document.getElementById('goButton')).display !== 'none',
  'ironclad.html': () => typeof PACK !== 'undefined' && PACK.ready,
  'underworks.html': () => document.readyState === 'complete' && typeof startGame === 'function',
  'warhead.html': () => typeof Art !== 'undefined' && Art.ready && document.readyState === 'complete',
  'dustline.html': () => !document.getElementById('newBtn').disabled,
  'longshot.html': () => document.readyState === 'complete' && !!window.__longshot,
  'baxhand.html': () => window.__baxhand && document.readyState === 'complete',
  'baxdrive.html': () => window.__baxdrive && document.body.classList.contains('ready') && document.readyState === 'complete',
};
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.avif': 'image/avif', '.woff2': 'font/woff2', '.mp3': 'audio/mpeg', '.webm': 'audio/webm', '.m4a': 'audio/mp4' };

let sent = 0, byFile = {};   // a whole file counts once, however often the page is loaded again
const zipped = new Map();
function serve() {
  const server = http.createServer((req, res) => {
    const name = decodeURIComponent(new URL(req.url, 'http://x').pathname), file = path.join(ROOT, name), ext = path.extname(file);
    if (!file.startsWith(ROOT + path.sep) || !fs.existsSync(file)) { res.writeHead(404).end(); return; }
    let body = fs.readFileSync(file); const head = { 'Content-Type': TYPES[ext] || 'application/octet-stream', 'Accept-Ranges': 'bytes' };
    let code = 200;
    if (/js|css|html|json/.test(ext)) { if (!zipped.has(file)) zipped.set(file, zlib.gzipSync(body, { level: 6 })); body = zipped.get(file); head['Content-Encoding'] = 'gzip'; }
    else { const m = /bytes=(\d+)-(\d*)/.exec(req.headers.range || ''); if (m) { const a = +m[1], b = m[2] ? +m[2] : body.length - 1; head['Content-Range'] = `bytes ${a}-${b}/${body.length}`; body = body.subarray(a, b + 1); code = 206; } }
    head['Content-Length'] = body.length; res.writeHead(code, head);
    const before = res.socket.bytesWritten; res.end(body);
    res.on('close', () => { const n = Math.max(0, res.socket ? Math.min(body.length, res.socket.bytesWritten - before) : body.length); if (code === 200 && byFile[name]) return; sent += n; byFile[name] = (byFile[name] || 0) + n; });
  });
  return new Promise((done) => server.listen(0, '127.0.0.1', () => done({ url: `http://127.0.0.1:${server.address().port}/`, close: () => server.close() })));
}

// resident memory of the page's processes
const rss = (pids, k) => pids.reduce((s, p) => s + field(p, k), 0);

(async () => {
  const web = await serve(), games = process.argv[2] ? [process.argv[2].replace(/(\.html)?$/, '.html')] : Object.keys(READY).filter((g) => g !== 'index.html' && g !== 'longshot.html' && g !== 'baxhand.html' && g !== 'baxdrive.html');
  if (!READY[games[0]]) throw new Error('no such game: ' + games[0]);
  for (const g of games) {
    sent = 0; byFile = {};
    const gl = /longshot|baxhand|baxdrive/.test(g), q = gl ? '?forge=1&flevel=0&fpx=0.3' : '?forge=0';
    const server = await chromium.launchServer({ args: gl ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] : [] });
    const b = await chromium.connect(server.wsEndpoint()), p = await (await b.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
    p.on('pageerror', (e) => console.log('PAGEERR', g, e.message.split('\n')[0]));
    await p.addInitScript(() => {
      const all = window.__canvases = []; const mk = document.createElement.bind(document);
      document.createElement = (n, o) => { const e = mk(n, o); if (String(n).toLowerCase() === 'canvas') all.push(new WeakRef(e)); return e; };
    });
    const cdp = await p.context().newCDPSession(p); await cdp.send('Network.enable'); await cdp.send('Performance.enable');
    await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 40, downloadThroughput: MBIT * 125000, uploadThroughput: 1e6 });
    const work = async () => (await cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'TaskDuration').value;
    const t0 = Date.now(); await p.goto(web.url + g + q, { waitUntil: 'commit' });
    await p.waitForFunction(READY[g], null, { timeout: 120000, polling: 50 });
    const ready = (Date.now() - t0) / 1000, busy = await work(); await p.waitForTimeout(1500);
    const wire = sent, pid = server.process().pid; let pids = family(pid); const menu = rss(pids, 'VmRSS'), peak = rss(pids, 'VmHWM');
    let play = 0, canvas = 0;
    if (IN_GAME && PLAY[g]) {
      await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
      await PLAY[g](p); await p.waitForTimeout(6000); pids = family(pid); play = rss(pids, 'VmRSS');
      await cdp.send('HeapProfiler.collectGarbage');
      canvas = await p.evaluate(() => window.__canvases.map((r) => r.deref()).filter(Boolean).reduce((s, c) => s + c.width * c.height * 4, 0) / 1e6);
    }
    const mb = (n) => (n / 1e6).toFixed(2);
    console.log(g.padEnd(17), `wire ${mb(wire)} / ${mb(sent)} MB`.padEnd(26), `ready ${ready.toFixed(1)} s`.padEnd(13), `busy ${busy.toFixed(1)} s`.padEnd(12), `memory ${menu.toFixed(0)} / ${peak.toFixed(0)} / ${play.toFixed(0)} MB`.padEnd(30), `canvas ${canvas.toFixed(0)} MB`);
    if (process.env.FILES) for (const [f, n] of Object.entries(byFile).sort((a, b) => b[1] - a[1]).slice(0, 12)) console.log('   ', mb(n).padStart(7), f);
    await b.close(); await server.close();
  }
  web.close();
})().catch((e) => { console.log('ERR', e.message.split('\n')[0]); process.exit(1); });
