'use strict';
// LONGSHOT's three songs as files to listen to, computed by the game's own code:
//   node tools/collection-tests/longshot-music.js [folder]      (needs ffmpeg)
// Once through each song, the layers joining and leaving as they would with mutants on
// the climb, made louder than in the game. Prints how loud each song is.
const fs = require('fs');
const path = require('path');
const { promisify } = require('util');
const { execFile } = require('child_process');
const { chromium } = require('playwright');
const { ROOT } = require('./lib');
const OUT = path.resolve(process.argv[2] || path.join(__dirname, 'out'));

function wav(ch, rate) {
  const n = ch[0].length, b = Buffer.alloc(44 + n * 8);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 8, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(3, 20); b.writeUInt16LE(2, 22);
  b.writeUInt32LE(rate, 24); b.writeUInt32LE(rate * 8, 28); b.writeUInt16LE(8, 32); b.writeUInt16LE(32, 34); b.write('data', 36); b.writeUInt32LE(n * 8, 40);
  for (let i = 0; i < n; i++) { b.writeFloatLE(ch[0][i], 44 + i * 8); b.writeFloatLE(ch[1][i], 48 + i * 8); }
  return b;
}
const run = promisify(execFile);
// loudness of a part of a file, start and length in seconds
const loudness = async (file, from = 0, secs = 1e4) => Number(/I:\s+(-?[\d.]+) LUFS\s+Threshold/.exec((await run('ffmpeg', ['-hide_banner', '-ss', from, '-t', secs, '-i', file, '-af', 'ebur128', '-f', 'null', '-'], { maxBuffer: 1e8 })).stderr)[1]);
const STAGES = [1, 1, 2, 3, 4, 5, 5, 1];      // layers in each eighth of the song

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const browser = await chromium.launch();
  const song = async (i) => {
    const page = await browser.newPage(); await page.addInitScript(() => { window.requestAnimationFrame = () => 0; });   // no picture: it would only slow this down
    await page.goto('file://' + ROOT + '/longshot.html?forge=0');
    const r = await page.evaluate(async ([i, stages]) => {
      const L = __longshot, S = L.SONGS[i], bars = S.chords.split(' ').length, b = await L.Music.record(i, (n) => stages[Math.floor(n * 8 / bars)], bars);
      const text = (a) => { const u = new Uint8Array(a.buffer, a.byteOffset, a.byteLength); let s = ''; for (let k = 0; k < u.length; k += 32768) s += String.fromCharCode(...u.subarray(k, k + 32768)); return btoa(s); };
      return { name: S.name, eighth: bars * 30 / S.bpm, rate: b.sampleRate, ch: [text(b.getChannelData(0)), text(b.getChannelData(1))] };
    }, [i, STAGES]);
    await page.close();
    const base = path.join(OUT, `longshot-${i + 1}-${r.name.toLowerCase().replace(/ /g, '-')}`), raw = base + '.wav', out = base + '.mp3';
    fs.writeFileSync(raw, wav(r.ch.map((c) => { const b = Buffer.from(c, 'base64'); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); }), r.rate));
    const [all, quiet, full] = await Promise.all([loudness(raw), loudness(raw, 0, 2 * r.eighth), loudness(raw, 5 * r.eighth, 2 * r.eighth)]);
    await run('ffmpeg', ['-loglevel', 'error', '-y', '-i', raw, '-af', `volume=${(-19 - all).toFixed(1)}dB,alimiter=limit=0.8:level=0`, '-b:a', '192k', '-metadata', 'title=' + r.name, out]);
    fs.rmSync(raw); console.log(`${r.name}: ${quiet} LUFS with one layer, ${full} with five, before the game turns it down -> ${out}`);
  };
  try { await Promise.all([0, 1, 2].map(song)); } finally { await browser.close(); }
})();
