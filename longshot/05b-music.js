'use strict';
// ============================================================
// LONGSHOT - music: three instrumentals in the manner of PC games of the 1990s
// Two-operator FM as on an AdLib card and pulse waves, every note computed at
// 22 kHz the first time it is due and then played like a tracker's sample. Quiet on
// purpose: it lies under the wind, a shot pushes it down (compressor in Snd.init).
// Five layers: one more joins for every two mutants on the climb.
// ============================================================
const CHIP = 22050;     // sample rate of the notes
const UNDER = 0.55;     // how loud the music is in the game: well under every sound that tells you something
// fm: r pitch ratio of the modulator, i its depth, fb its feedback, md its fade, half: the card's half sine.
// pulse: w width, wob how far the width wanders. chip: one voice hopping through the chord, 50 steps a second.
// All: a attack, d fade (time constant), s what remains of it, rel release, vib vibrato
const PATCH = {
  bass: { r: 1, i: 1.5, fb: 0.5, md: 0.16, a: 0.004, d: 0.5, s: 0.35, rel: 0.05 },
  grit: { r: 0.5, i: 1.9, fb: 0.3, md: 0.09, a: 0.003, d: 0.22, s: 0.25, rel: 0.04 },
  sub: { r: 1, i: 0.7, fb: 0.2, md: 0.9, a: 0.03, d: 1.6, s: 0.5, rel: 0.3 },
  pad: { r: 1.003, i: 0.9, fb: 0.35, md: 9, a: 0.7, d: 9, s: 0.8, rel: 0.9, vib: 0.0015 },
  glass: { r: 2.002, i: 0.55, fb: 0, md: 6, a: 1.1, d: 9, s: 0.8, rel: 1.3, vib: 0.002 },
  pluck: { r: 3, i: 1.1, fb: 0.1, md: 0.07, a: 0.002, d: 0.16, s: 0, rel: 0.05, half: true },
  bell: { r: 3.5, i: 0.9, fb: 0, md: 0.5, a: 0.002, d: 0.9, s: 0, rel: 0.6 },
  reed: { r: 2, i: 0.8, fb: 0.4, md: 0.5, a: 0.03, d: 1.2, s: 0.55, rel: 0.18, vib: 0.004 },
  lead: { pulse: true, w: 0.3, wob: 0.12, a: 0.015, d: 0.7, s: 0.45, rel: 0.12, vib: 0.004 },
  blip: { pulse: true, w: 0.25, wob: 0, a: 0.002, d: 0.09, s: 0, rel: 0.03 },
  chip: { pulse: true, w: 0.5, wob: 0, a: 0.05, d: 0.6, s: 0.3, rel: 0.15 },
  kick: { drum: true, f0: 130, f1: 44, drop: 0.035, noise: 0.05, d: 0.11 },
  snare: { drum: true, f0: 210, f1: 150, drop: 0.03, noise: 0.75, d: 0.075 },
  hat: { drum: true, f0: 0, f1: 0, drop: 1, noise: 1, high: true, d: 0.022 }
};
const PITCH = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
// 'F#5' -> 78
const midi = (n) => PITCH[n[0]] + (n[1] === '#' ? 1 : n[1] === 'b' ? -1 : 0) + 12 * (Number(n.slice(-1)) + 1);
// The songs. chords: one per bar, all in keys that share C, E and G with the signals of the game.
// Each voice has a layer l (1 to 5), a volume v, pan, echo send, and one of
//   pats + seq: a bar of sixteenths per letter; in seq one letter per bar, '.' is a silent bar.
//     A digit is a step on the ladder of chord tones from lo upwards (bass: 0 root, 5 fifth, 8 octave), 'x' a hit, 'X' a loud one
//   tune: a phrase per four bars, 'note:sixteenths', '-' is a rest
//   hold: the chord itself, for so many bars
const SONGS = [
  { name: 'Ash Static', bpm: 84, chords: 'Am Am F F Dm Dm Em Em Am Am F F Dm F G G F G Am Am F G C Em Dm Am F Em Dm Am Em Em', voices: [
    { patch: 'pad', l: 1, v: 0.0125, lo: 55, hold: 1, echo: 0.1 },
    { patch: 'bass', l: 1, v: 0.055, lo: 33, pats: { a: '0.....0...0.....', b: '0.....0...5.8...', c: '0..0..0...0.8.5.' }, seq: 'aaabaaabaaabaaabcccbcccbaaabaaab' },
    { patch: 'pluck', l: 1, v: 0.055, lo: 64, pan: -0.35, echo: 0.4, pats: { a: '0.1.2.3.2.1.2.1.', b: '0.2.1.3.2.4.3.1.', c: '0..2..1..3..2.1.' }, seq: 'aaaaaaabaaabaaabbbbbbbbbcccccccc' },
    { patch: 'reed', l: 1, v: 0.034, pan: 0.2, echo: 0.45, tune: ['', '', 'E5:6 D5:2 C5:8 -:4 B4:4 C5:4 D5:4 C5:6 B4:2 A4:8 -:16', 'F5:6 E5:2 D5:8 -:4 C5:4 A4:4 C5:4 B4:12 D5:4 D5:16',
      'A4:4 C5:4 E5:8 D5:6 B4:2 G4:8 A4:16 -:16', 'A4:4 C5:4 F5:8 E5:2 D5:6 B4:8 C5:12 B4:4 G4:16', '', '-:4 D5:4 F5:4 E5:4 C5:12 A4:4 B4:16 -:16'] },
    { patch: 'hat', l: 2, v: 0.09, pan: 0.3, pats: { a: '..x...x...x...x.', b: '..x...x...x.x.xx' }, seq: 'aaabaaabaaabaaabaaabaaabaaabaaab' },
    { patch: 'kick', l: 3, v: 0.08, pats: { a: 'X.....x.X.......', b: 'X.....x.X.x.....' }, seq: 'aaabaaabaaabaaabaaabaaabaaabaaab' },
    { patch: 'snare', l: 4, v: 0.09, echo: 0.15, pats: { a: '....X.......X...', b: '....X.......X..x' }, seq: 'aaabaaabaaabaaabaaabaaabaaabaaab' },
    { patch: 'chip', l: 5, v: 0.02, pan: 0.4, echo: 0.3, lo: 67, pats: { a: '0.......0.......', b: '0.....0.....0...' }, seq: 'abababababababababababababababab' }] },
  { name: 'Night Circuit', bpm: 102, chords: 'Dm Dm C C G G Dm Dm Dm Dm F F G G C Am Bb Bb C C Dm Dm C C Bb C Dm Dm G G Am Am', voices: [
    { patch: 'grit', l: 1, v: 0.048, lo: 36, pats: { a: '0.00..0.0.00..8.', b: '0.00..0.0.0.8.5.', c: '0..0..0.0..0..8.' }, seq: 'aaabaaabaaabaaabcccbcccbcccbaaab' },
    { patch: 'pad', l: 1, v: 0.011, lo: 57, hold: 1, echo: 0.1 },
    { patch: 'blip', l: 1, v: 0.045, lo: 69, pan: 0.4, echo: 0.5, pats: { a: '0..1..2..1..2...', b: '0..2..1..3..2.1.' }, seq: 'aaaaaaaabbbbbbbbaaaaaaaabbbbbbbb' },
    { patch: 'lead', l: 1, v: 0.022, pan: -0.2, echo: 0.45, tune: ['', '', 'D5:3 F5:3 A5:4 G5:6 -:2 F5:2 E5:4 D5:8 C5:3 F5:3 A5:4 G5:6 F5:12 -:4', 'D5:3 G5:3 B5:4 A5:6 G5:8 D5:8 E5:3 G5:3 E5:4 C5:6 D5:4 C5:4 A4:8',
      'F5:8 D5:8 -:4 D5:4 F5:4 D5:4 E5:8 C5:8 -:4 E5:4 G5:4 E5:4', '', 'D5:6 F5:2 D5:8 E5:6 G5:2 E5:8 F5:16 -:16', ''] },
    { patch: 'hat', l: 2, v: 0.08, pan: -0.3, pats: { a: '..X...X...X...X.', b: '..X.x.X...X.x.Xx' }, seq: 'abababababababababababababababab' },
    { patch: 'kick', l: 3, v: 0.065, pats: { a: 'X...X...X...X...', b: 'X...X...X...X.x.' }, seq: 'aaabaaabaaabaaabaaabaaabaaabaaab' },
    { patch: 'snare', l: 4, v: 0.085, echo: 0.15, pats: { a: '....X.......X...', b: '....X..x....X.xx' }, seq: 'aaaaaaabaaaaaaabaaaaaaabaaaaaaab' },
    { patch: 'chip', l: 5, v: 0.018, pan: 0.35, echo: 0.3, lo: 65, pats: { a: '0...0.....0.....' }, seq: 'aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa' }] },
  { name: 'Dead Channel', bpm: 66, chords: 'Em Em C C Em Em F Em Am Am Em Em C D Em Em F F Em Em Am C F Em', voices: [
    { patch: 'glass', l: 1, v: 0.013, lo: 55, hold: 1, echo: 0.2 },
    { patch: 'sub', l: 1, v: 0.042, lo: 33, pats: { a: '0...............', b: '0.........5.....' }, seq: 'abababababababababababab' },
    { patch: 'bell', l: 1, v: 0.04, pan: 0.25, echo: 0.6, tune: ['B5:12 G5:4 E5:16 -:8 G5:8 E5:16', 'B5:8 C6:8 B5:16 A5:8 F5:8 E5:16', 'C6:12 B5:4 A5:16 G5:8 D5:8 E5:16',
      'G5:12 E5:4 F#5:12 D5:4 E5:16 -:16', 'A5:12 F5:4 C5:16 B4:16 -:16', 'E5:8 A5:8 G5:16 F5:8 C5:8 B4:16'] },
    { patch: 'blip', l: 1, v: 0.045, lo: 64, pan: -0.45, echo: 0.6, pats: { a: '0.1.2.....1.....', b: '....0.2.1.......' }, seq: '....aaaaababbbbbaaaaabab' },
    { patch: 'hat', l: 2, v: 0.08, pan: -0.3, pats: { a: '....x.......x.x.' }, seq: 'aaaaaaaaaaaaaaaaaaaaaaaa' },
    { patch: 'kick', l: 3, v: 0.08, pats: { a: 'X..x............', b: 'X..x......x.....' }, seq: 'abababababababababababab' },
    { patch: 'snare', l: 4, v: 0.1, echo: 0.35, pats: { a: '........X.......' }, seq: 'aaaaaaaaaaaaaaaaaaaaaaaa' },
    { patch: 'chip', l: 5, v: 0.018, pan: 0.4, echo: 0.4, lo: 64, pats: { a: '0.......0.......' }, seq: 'aaaaaaaaaaaaaaaaaaaaaaaa' }] }
];
// a song as a list of notes in the order of time: { t sixteenth, n note or chord, d sixteenths, k loudness, c voice }
function score(song) {
  const out = [], bars = song.chords.split(' '), tones = bars.map((c) => { const r = midi(c.replace('m', '') + '0'); return [0, c.endsWith('m') ? 3 : 4, 7].map((x) => (r + x) % 12); });
  // chord tones from lo upwards; every chord starts on its nearest tone, so the voices move by small steps
  const ladder = (bar, lo, n) => { const l = []; for (let k = lo; l.length < n; k++) if (tones[bar].includes(k % 12)) l.push(k); return l; };
  song.voices.forEach((v, c) => {
    if (v.hold) { bars.forEach((_, b) => { for (const n of ladder(b, v.lo, 3)) out.push({ t: b * 16, n, d: v.hold * 16, k: 1, c }); }); return; }
    if (v.tune) { v.tune.forEach((phrase, i) => { let t = i * 64; for (const w of phrase ? phrase.split(' ') : []) { const [n, d] = w.split(':'); if (n !== '-') out.push({ t, n: midi(n), d: Number(d), k: 1, c }); t += Number(d); } }); return; }
    [...v.seq].forEach((name, b) => {
      const pat = v.pats[name]; if (!pat) return;
      for (let i = 0; i < 16; i++) {
        const h = pat[i]; if (h === '.') continue;
        let d = 1; while (i + d < 16 && pat[i + d] === '.') d++;
        const root = v.lo + (tones[b][0] - v.lo % 12 + 12) % 12, bass = ['bass', 'grit', 'sub'].includes(v.patch);
        const n = PATCH[v.patch].drum ? 0 : v.patch === 'chip' ? ladder(b, v.lo, 3) : bass ? root + { 0: 0, 5: 7, 8: 12 }[h] : ladder(b, v.lo, 8)[h];
        out.push({ t: b * 16 + i, n, d: Math.min(d, bass ? 4 + (v.patch === 'sub') * 12 : 16), k: h === 'x' ? 0.55 : i % 4 ? 0.8 : 1, c });
      }
    });
  });
  return out.sort((a, b) => a.t - b.t);
}
// sine from a table, x in turns: a long note has to be ready within a picture
const SINE = Float32Array.from({ length: 4096 }, (_, i) => Math.sin(TAU * i / 4096)), sine = (x) => SINE[(x * 4096 + 40960.5) & 4095];
// one note as samples between -1 and 1
function voiceNote(p, n, dur) {
  const hzOf = (m) => 440 * 2 ** ((m - 69) / 12), dt = 1 / CHIP;
  if (p.drum) {
    const o = new Float32Array(Math.ceil(p.d * 7 * CHIP)); let ph = 0, last = 0;
    for (let i = 0; i < o.length; i++) { const t = i * dt, e = Math.exp(-t / p.d) * Math.min(1, t * 1500), w = Math.random() * 2 - 1; ph += (p.f1 + (p.f0 - p.f1) * Math.exp(-t / p.drop)) * dt; o[i] = e * ((p.high ? (w - last) * 0.5 : w) * p.noise + Math.sin(TAU * ph) * (1 - p.noise)); last = w; }
    return o;
  }
  const list = Array.isArray(n) ? n.map(hzOf) : [hzOf(n)], o = new Float32Array(Math.ceil((dur + p.rel * 5) * CHIP));
  let ph = 0, mod = 0, m1 = 0, m2 = 0, e = 0, me = 1; const fall = Math.exp(-dt / p.d), mf = Math.exp(-dt / (p.md || 1)), off = Math.exp(-dt / p.rel), up = Math.ceil(p.a * CHIP), end = Math.floor(dur * CHIP);
  let step = 0;
  for (let i = 0; i < o.length; i++) {
    const t = i * dt; e = i >= end ? e * off : i < up ? i / up : p.s + (e - p.s) * fall; me *= mf;
    if (!(i & 31)) step = list[((t * 50) | 0) % list.length] * (p.vib ? 1 + p.vib * Math.sin(TAU * 5.2 * t) * Math.min(1, t * 2) : 1) * dt;
    ph += step; ph -= ph | 0;
    if (p.pulse) {
      // the two edges of the wave are rounded off (polyBLEP), or it would whistle at this sample rate
      const w = p.w + p.wob * Math.sin(TAU * 0.6 * t), edge = (x) => { x -= Math.floor(x); if (x < step) { x /= step; return x + x - x * x - 1; } if (x > 1 - step) { x = (x - 1) / step; return x * x + x + x + 1; } return 0; };
      o[i] = e * ((ph < w ? 1 : -1) + edge(ph) - edge(ph - w) + 1 - 2 * w);
    } else {
      mod += step * p.r; mod -= mod | 0; const m = sine(mod + p.fb / TAU * (m1 + m2)); m2 = m1; m1 = m;
      const s = sine(ph + p.i / TAU * (p.s + (1 - p.s) * me) * m); o[i] = e * (p.half ? Math.max(0, s) * 1.6 - 0.5 : s);
    }
  }
  for (let i = 0, k = Math.min(200, o.length); i < k; i++) o[o.length - 1 - i] *= i / k;   // no click at the end
  return o;
}
const Music = {
  // choice: 0 the songs take turns, one per wave; 1 to 3 always the same one
  on: store.get('music', true), choice: clamp(store.get('song', 0) | 0, 0, SONGS.length), g: null, cur: null, level: 0, notes: new Map(),
  init() {
    const ac = Snd.ac;
    this.g = ac.createGain(); this.g.gain.value = this.on ? UNDER : 0; this.f = ac.createBiquadFilter(); this.f.type = 'lowpass'; this.f.frequency.value = 3800; this.f.Q.value = 0.4; this.f.connect(this.g).connect(Snd.out);
  },
  song() { return this.choice ? this.choice - 1 : Math.max(0, Game.wave - 1) % SONGS.length; },
  // the desk of one song: a gain per layer, a strip per voice, one echo of three sixteenths
  desk(ac, to, i, at) {
    const song = SONGS[i], sec = 15 / song.bpm, out = ac.createGain(), echo = ac.createDelay(2), back = ac.createGain(), dull = ac.createBiquadFilter(); out.connect(to);
    echo.delayTime.value = sec * 3; back.gain.value = 0.42; dull.type = 'lowpass'; dull.frequency.value = 1500; echo.connect(dull).connect(back).connect(echo); dull.connect(out);
    const layers = [0, 1, 2, 3, 4].map(() => { const g = ac.createGain(); g.gain.value = 0; return g; }), sends = layers.map(() => { const g = ac.createGain(); g.gain.value = 0; g.connect(echo); return g; }); for (const g of layers) g.connect(out);
    const strips = song.voices.map((v) => { const g = ac.createGain(), s = ac.createGain(); g.gain.value = v.v; s.gain.value = v.echo || 0; let end = g; if (v.pan && ac.createStereoPanner) { end = ac.createStereoPanner(); end.pan.value = v.pan; g.connect(end); } end.connect(layers[v.l - 1]); g.connect(s).connect(sends[v.l - 1]); return g; });
    const list = score(song); return { i, song, sec, out, echo, layers, sends, strips, list, long: song.chords.split(' ').length * 16 * sec, at, next: 0, ahead: 0 };
  },
  mix(d, level, t, slow) { for (const set of [d.layers, d.sends]) set.forEach((g, i) => g.gain.setTargetAtTime(i < level ? 1 : 0, t, slow)); },
  sample(ac, d, e) {
    const v = d.song.voices[e.c], key = v.patch + e.n + '/' + e.d + '/' + d.i; let b = this.notes.get(key);
    if (!b) { const s = voiceNote(PATCH[v.patch], e.n, e.d * d.sec * 0.96); b = ac.createBuffer(1, s.length, CHIP); b.getChannelData(0).set(s); this.notes.set(key, b); }
    return b;
  },
  // everything that starts before the time `till`
  play(ac, d, till) {
    for (;;) {
      const e = d.list[d.next], t = d.at + e.t * d.sec; if (t > till) return;
      if (t >= ac.currentTime - 0.03) { const s = ac.createBufferSource(), g = ac.createGain(); s.buffer = this.sample(ac, d, e); g.gain.value = e.k; s.connect(g).connect(d.strips[e.c]); s.start(Math.max(t, ac.currentTime)); }
      if (++d.next === d.list.length) { d.next = 0; d.at += d.long; }
    }
  },
  stop() { const d = this.cur; if (!d) return; this.cur = null; d.out.gain.setTargetAtTime(0, Snd.ac.currentTime, 0.5); setTimeout(() => { d.out.disconnect(); d.echo.disconnect(); }, 5000); },
  // how many layers: one while you wait, one more for every two climbers
  step(climbers) {
    this.level = Game.state === 'play' ? 1 + Math.min(4, Math.ceil(climbers / 2)) : 0;
    if (!this.g) return; if (!this.on || !this.level) { this.stop(); return; }
    const ac = Snd.ac, t = ac.currentTime, i = this.song();
    if (this.cur && this.cur.i !== i) this.stop();
    if (!this.cur) { this.notes.clear(); this.cur = this.desk(ac, this.f, i, t + 1.5); }   // the old song fades meanwhile, and the first chords get computed
    const d = this.cur; if (d.at + d.long < t) { d.at = t + 0.1; d.next = 0; }   // the picture stood still for longer than a whole song
    this.mix(d, this.level, t, 0.8); this.f.frequency.setTargetAtTime(3800 + 150 * Math.min(10, climbers), t, 1.5); this.play(ac, d, t + 0.6);
    // compute the coming notes one by one, so that no picture has to wait for a whole chord
    for (let k = 0; k < 40 && d.ahead < d.list.length; k++) { const n = this.notes.size; this.sample(ac, d, d.list[d.ahead++]); if (this.notes.size > n) break; }
  },
  toggle() { this.on = !this.on; store.set('music', this.on); if (this.g) this.g.gain.value = this.on ? UNDER : 0; return this.on; },
  pick() { this.choice = (this.choice + 1) % (SONGS.length + 1); store.set('song', this.choice); },
  title() { return this.choice ? SONGS[this.choice - 1].name : 'taking turns'; },
  // a song without the game, as an AudioBuffer: levels(bar) says how many layers are in (tools/collection-tests/longshot-music.js)
  async record(i, levels, bars, tail = 4) {
    const song = SONGS[i], bar = 240 / song.bpm, secs = bars * bar, ac = new OfflineAudioContext(2, Math.ceil((secs + tail) * 44100), 44100), f = ac.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 0.4; f.frequency.value = 3800; f.connect(ac.destination);
    const d = this.desk(ac, f, i, 0.05); for (let b = 0; b < bars; b++) { this.mix(d, levels(b), b * bar, b ? 0.8 : 0.001); f.frequency.setTargetAtTime(3800 + 300 * (levels(b) - 1), b * bar, 1.5); }
    this.play(ac, d, secs + 0.02); this.notes.clear(); return ac.startRendering();
  }
};
