// The music: every song of every game is rendered without a loudspeaker and measured. It must
// be readable (bars add up, known chords and notes), audible in every part and at every level of
// the action, never too loud, and about as loud as the songs of the other games.
// OUT=<folder> also writes the songs as wav files. usage: node tools/collection-tests/music.js [game] [song]
const fs = require('fs'), path = require('path');
const { ROOT } = require('./lib'), { chromium } = require('playwright');
const GAMES = ['xfire', 'ironclad', 'dustline', 'warhead', 'baxhand', 'baxdrive'];
const only = process.argv[2], song = process.argv[3], SEC = +process.env.SEC || 40, OUT = process.env.OUT;
let bad = 0; const ok = (what, good, info = '') => { console.log(`${good ? 'ok  ' : 'FAIL'} ${what} ${info}`); if (!good) bad++; };
(async () => {
  const b = await chromium.launch();
  await Promise.all([0, 1].map(async (w) => {
    for (const g of GAMES.filter((x, i) => (only ? x === only : i % 2 === w))) {
      if (only && w) return;
      const p = await b.newPage(); p.on('pageerror', (e) => ok(`${g}: page`, false, e.message)); await p.goto('file://' + path.join(ROOT, g + '.html')); await p.waitForFunction(() => window.Band && Band.songs, null, { timeout: 15000 });
      const names = (await p.evaluate(() => Object.keys(Band.songs))).filter((n) => !song || n === song);
      for (const n of names) {
        const r = await p.evaluate(async ({ n, SEC, wav }) => {
          const S = Band.read(Band.songs[n]), bar = 240 / S.bpm, out = { len: S.form.length, sec: [...S.form].reduce((a, f) => a + S.parts[f].len / 16 * bar, 0), notes: S.need.size, parts: [] };
          const levels = [...new Set([0, ...S.t.map((t) => t.at || 0)])].sort((a, c) => a - c), play = async (heat, form, sec) => {
            const c = new OfflineAudioContext(2, Math.ceil(sec * 44100), 44100), d = new Band(c, c.destination, { songs: { x: { ...S, form } }, ...(Band.opts || {}) }); d.deaf = true; d.heat = heat; await d.load('x'); d.seat('x'); d.at = 0.05; d.pos = 0; d.k = 0; d.out.gain.value = S.v || 1; d.tick(0.6); for (let s = 0.4; s < sec - 0.1; s += 0.4) c.suspend(s).then(() => { d.tick(0.6); c.resume(); }); return c.startRendering();   // fed bit by bit, as in the game
          };
          const t0 = performance.now(); await Band.ask([...S.need.values()]); out.build = Math.round(performance.now() - t0); out.mb = Band.weight();
          const meter = (buf) => { const a = buf.getChannelData(0), q = buf.getChannelData(1); let peak = 0, sum = 0, side = 0, nan = 0, quiet = 0; const W = 22050; for (let i = 0; i < a.length; i += W) { let s = 0; for (let k = i; k < Math.min(a.length, i + W); k++) { const x = a[k], y = q[k]; if (!(Math.abs(x) < 9)) nan++; peak = Math.max(peak, Math.abs(x), Math.abs(y)); s += x * x + y * y; side += (x - y) ** 2; } if (s / W / 2 < 1e-6) quiet++; sum += s; } return { peak: +peak.toFixed(2), db: +(10 * Math.log10(sum / a.length / 2 + 1e-12)).toFixed(1), wide: +(side / 2 / (sum + 1e-9)).toFixed(2), nan, quiet }; };
          for (const h of levels) out.parts.push({ h, ...meter(await play(h, S.form, Math.min(out.sec, h === levels[levels.length - 1] ? SEC : 14))) });
          if (wav) { const buf = await play(wav === 'x' ? 1 : +wav, S.form, Math.min(out.sec, SEC)), a = buf.getChannelData(0), q = buf.getChannelData(1), v = new Int16Array(a.length * 2); for (let i = 0; i < a.length; i++) { v[i * 2] = a[i] * 32000; v[i * 2 + 1] = q[i] * 32000; } const u = new Uint8Array(v.buffer); let s = ''; for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode(...u.subarray(i, i + 32768)); out.wav = btoa(s); }
          return out;
        }, { n, SEC, wav: OUT ? process.env.HEAT || 'x' : '' }).catch((e) => ({ err: e.message.split('\n')[0] }));
        if (r.err) { ok(`${g} ${n}`, false, r.err); continue; }
        const top = r.parts[r.parts.length - 1];
        ok(`${g} ${n}: ${Math.round(r.sec)} s, ${r.notes} samples (${r.mb} MB) built in ${r.build} ms`, r.mb < 30 && r.parts.every((x) => !x.nan && !x.quiet && x.peak <= 1 && x.peak > 0.04) && top.db > -23 && top.db < -11 && top.wide > 0.02, r.parts.map((x) => `${x.h}: ${x.db} dB peak ${x.peak} wide ${x.wide}${x.quiet ? ' quiet ' + x.quiet : ''}`).join(' | '));
        if (r.wav) { const d = Buffer.from(r.wav, 'base64'), h = Buffer.alloc(44); h.write('RIFF', 0); h.writeUInt32LE(36 + d.length, 4); h.write('WAVEfmt ', 8); h.writeUInt32LE(16, 16); h.writeUInt16LE(1, 20); h.writeUInt16LE(2, 22); h.writeUInt32LE(44100, 24); h.writeUInt32LE(176400, 28); h.writeUInt16LE(4, 32); h.writeUInt16LE(16, 34); h.write('data', 36); h.writeUInt32LE(d.length, 40); fs.mkdirSync(OUT, { recursive: true }); fs.writeFileSync(path.join(OUT, `${g}-${n}.wav`), Buffer.concat([h, d])); }
      }
      await p.close();
    }
  }));
  await b.close(); console.log(bad ? `${bad} FAILED` : 'ALL OK'); process.exit(bad ? 1 : 0);
})();
