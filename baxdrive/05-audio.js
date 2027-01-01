'use strict';
// ============================================================
// BAXDrive - everything you hear, computed while loading, no files
// Each car has its own engine: eight bangs per turn of the loop, spaced and weighted
// differently, played faster or slower with the revs. Noises are short recipes (noise through
// a filter, a falling tone). The music is a surf tune in E for a band that owns one amplifier.
// ============================================================
const VOICE = {      // weight of the eight bangs, three tones and how long they ring, noise, jitter, base pitch
  spitney: { amp: [1, 0.58, 0.86, 0.68, 1, 0.55, 0.92, 0.7], f: [104, 226, 470], d: [0.011, 0.007, 0.005], n: 0.32, j: 0.012, p: 1.12 }, hank: { amp: [1, 0.93, 0.97, 0.9, 1, 0.95, 0.92, 0.96], f: [118, 262, 560], d: [0.009, 0.006, 0.004], n: 0.26, j: 0.004, p: 1.04 },
  gertie: { amp: [1, 0.3, 0.9, 0.25, 1, 0.4, 0.8, 0.2], f: [66, 148, 300], d: [0.02, 0.012, 0.007], n: 0.4, j: 0.02, p: 0.8 }, twins: { amp: [1, 1, 0.35, 0.35, 1, 1, 0.35, 0.35], f: [90, 190, 520], d: [0.013, 0.008, 0.004], n: 0.3, j: 0.01, p: 0.95 }
};
const Snd = {
  ac: null, muted: store.get('mute', false), motors: [],
  init() {
    if (this.ac) { if (this.ac.state === 'suspended' && !UI.paused) this.ac.resume(); return; } const C = window.AudioContext || window.webkitAudioContext; if (!C) return; const ac = this.ac = new C(), sr = ac.sampleRate;
    this.out = ac.createGain(); this.out.gain.value = this.muted ? 0 : 0.8; const c = ac.createDynamicsCompressor(); c.threshold.value = -16; c.ratio.value = 5; this.out.connect(c); c.connect(ac.destination); this.fxBus = this.gain(0.9, this.out); this.carBus = this.gain(0.5, this.out); this.musicBus = this.gain(0.5, this.out);
    this.noise = ac.createBuffer(1, sr * 2, sr); const d = this.noise.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; const cv = this.curve = new Float32Array(513); for (let i = 0; i < 513; i++) cv[i] = Math.tanh((i / 256 - 1) * 3) * 0.85;
    this.loops = {}; for (const w of FIELD) this.loops[w] = this.loop(VOICE[w]); this.stands = this.gain(0, this.out); const s = this.src(this.noise, true), f = this.filt('bandpass', 720, 0.6); s.connect(f); f.connect(this.stands); s.start(); this.squeal = this.gain(0, this.out); const q = this.src(this.noise, true), g = this.filt('bandpass', 1250, 13); q.connect(g); g.connect(this.squeal); q.start(); if (Race.phase !== 'menu') this.cars();
  },
  gain(v, to) { const g = this.ac.createGain(); g.gain.value = v; if (to) g.connect(to); return g; }, filt(t, f, q = 1, g = 0) { const b = this.ac.createBiquadFilter(); b.type = t; b.frequency.value = f; b.Q.value = q; b.gain.value = g; return b; }, src(b, loop) { const s = this.ac.createBufferSource(); s.buffer = b; s.loop = !!loop; return s; },
  loop(q) { const sr = this.ac.sampleRate, cyc = 0.08, n = 10, L = Math.round(sr * cyc * n), b = this.ac.createBuffer(1, L, sr), d = b.getChannelData(0), r = mulberry(3); for (let c = 0; c < n; c++) for (let k = 0; k < 8; k++) { const at = Math.round((c + k / 8 + (r() - 0.5) * 2 * q.j) * cyc * sr), g = q.amp[k] * (0.9 + r() * 0.2); for (let i = 0; i < sr * 0.045; i++) { const t = i / sr, e = Math.min(1, t / 0.0006); d[(at + i + L) % L] += g * e * (Math.sin(TAU * q.f[0] * t) * Math.exp(-t / q.d[0]) + 0.7 * Math.sin(TAU * q.f[1] * t + 0.6) * Math.exp(-t / q.d[1]) + 0.42 * Math.sin(TAU * q.f[2] * t) * Math.exp(-t / q.d[2]) + q.n * (r() * 2 - 1) * Math.exp(-t / 0.0035)); } } let m = 0; for (const v of d) m = Math.max(m, Math.abs(v)); for (let i = 0; i < L; i++) d[i] /= m; return b; },
  // one motor per car of this race
  cars() { if (!this.ac) return; for (const m of this.motors) { m.s.stop(); m.g.disconnect(); } this.motors = Race.cars.map((c) => { const s = this.src(this.loops[c.who], true), lp = this.filt('lowpass', 900, 0.8), sh = this.ac.createWaveShaper(), g = this.gain(0), p = this.ac.createStereoPanner ? this.ac.createStereoPanner() : null; sh.curve = this.curve; s.connect(lp); lp.connect(sh); const a = this.filt('lowshelf', 130, 0.7, -6), b = this.filt('peaking', 290, 0.9, 8); sh.connect(a); a.connect(b); b.connect(g); if (p) { g.connect(p); p.connect(this.carBus); } else g.connect(this.carBus); s.start(0, Math.random()); return { s, lp, g, p, c, rev: 0.4 }; }); },
  step(dt, cam) {
    if (!this.ac || this.ac.state !== 'running') return; const t = this.ac.currentTime, set = (p, v, k = 0.04) => p.setTargetAtTime(v, t, k), run = Race.phase !== 'menu' && !UI.paused; let sq = 0;
    for (const m of this.motors) { const c = m.c, sp = Race.speed(c), gear = Math.min(3, Math.floor(sp / 11)), f = clamp((sp - gear * 11) / (gear === 3 ? 26 : 11), 0, 1), grid = Race.phase === 'grid', want = grid ? (c.hold >= 0 ? 0.5 + clamp(c.hold, 0, 1.6) * 0.75 : 0.42) : c.choke > 0 ? 0.35 : 0.62 + f * 0.62 + gear * 0.1 + (c.push > 0 ? 0.28 : 0) + (c.air ? 0.2 : 0); m.rev = damp(m.rev, want, 9, dt); set(m.s.playbackRate, m.rev * VOICE[c.who].p, 0.02); const load = clamp((m.rev - 0.4) * 1.1, 0, 1); set(m.lp.frequency, 620 + load * 2600); const d = cam ? Math.hypot(c.p[0] - cam.eye[0], c.p[1] - cam.eye[1]) : 40, me = c.me && !Race.demo; set(m.g.gain, run ? (me ? 0.34 + load * 0.22 : (Race.demo ? 0.35 : 0.75) * clamp(9 / Math.max(9, d), 0, 1) * (d > 90 ? 0 : 0.7)) : 0, 0.06); if (m.p && cam) { const f2 = sub(cam.at, cam.eye), l = Math.hypot(f2[0], f2[1]) || 1; set(m.p.pan, me ? 0 : clamp(((c.p[0] - cam.eye[0]) * f2[1] - (c.p[1] - cam.eye[1]) * f2[0]) / l / Math.max(12, d), -0.8, 0.8)); } if (me && run && !c.air) sq = Math.max(sq, c.side ? 0.35 : clamp(Math.abs(c.slip) - 0.25, 0, 0.6), c.spin > 0 ? 0.6 : 0); }
    set(this.squeal.gain, sq * 1.1, 0.05); const d = cam ? Math.hypot(cam.eye[0], cam.eye[1] - 8) : 999; set(this.stands.gain, run ? (0.05 + View.joy * 0.3) * clamp(60 / Math.max(60, d) - 0.18, 0, 1) : 0, 0.2); Music.step();
  },
  // recipes: n noise [filter, from, to, q], t tone [wave, from, to], v loudness, l length
  shot({ n, t, v = 0.5, l = 0.2, at = 0, a = 0.003, to }) { if (!this.ac || this.ac.state === 'closed') return; const T = this.ac.currentTime + at, g = this.gain(0, to || this.fxBus); g.gain.setValueAtTime(0.0001, T); g.gain.exponentialRampToValueAtTime(v, T + a); g.gain.exponentialRampToValueAtTime(0.0006, T + l); if (n) { const s = this.src(this.noise), f = this.filt(n[0], n[1], n[3] || 1); f.frequency.setValueAtTime(n[1], T); f.frequency.exponentialRampToValueAtTime(n[2], T + l); s.connect(f); f.connect(g); s.start(T, Math.random()); s.stop(T + l + 0.05); } if (t) { const o = this.ac.createOscillator(); o.type = t[0]; o.frequency.setValueAtTime(t[1], T); o.frequency.exponentialRampToValueAtTime(t[2], T + l); o.connect(g); o.start(T); o.stop(T + l + 0.05); } },
  bang(v = 1) { this.shot({ n: ['lowpass', 2600, 160, 1.4], v: 0.9 * v, l: 0.24 }); this.shot({ t: ['triangle', 150, 38], v: 0.8 * v, l: 0.2 }); },
  ui() { this.shot({ t: ['square', 330, 520], v: 0.08, l: 0.07 }); },
  toggle() { this.muted = !this.muted; store.set('mute', this.muted); if (this.out) this.out.gain.setTargetAtTime(this.muted ? 0 : 0.8, this.ac.currentTime, 0.02); },
  // the nearer, the louder; the player's own things in full
  near(c) { if (!c) return 0.5; if (c.me) return 1; const m = Race.me(); if (!m) return 0.25; return clamp(1 - len(sub(Road.world(c.p), Road.world(m.p))) / 70, 0, 1) * 0.7; },
  handle(n, a, b, d) {
    if (!this.ac || UI.paused) return; const k = this.near(a && a.p ? a : null), S = (o) => k > 0.03 && this.shot({ ...o, v: (o.v || 0.5) * k }); if (n === 'start') this.cars();
    if (n === 'count' && a > 0) this.shot({ t: ['square', 392, 390], v: 0.16, l: 0.2 }); if (n === 'go') { this.shot({ t: ['square', 784, 780], v: 0.2, l: 0.5 }); View.joy = 1; }
    if (n === 'hop') S({ t: ['sine', 210, 430], v: 0.18, l: 0.12 }); if (n === 'ready' && a.me) this.shot({ t: ['triangle', 880, 1320], v: 0.24, l: 0.13 });
    if (n === 'fire') { if (b === 2) { if (k > 0.05) { this.bang(k); this.shot({ n: ['bandpass', 500, 3000, 0.8], v: 0.4 * k, l: 0.8 }); } } else S({ n: ['bandpass', 900, 300, 1], v: 0.35, l: 0.22 }); }
    if (n === 'misfire') { S({ n: ['lowpass', 900, 120, 2], v: 0.8, l: 0.3 }); for (let i = 1; i < 5; i++) S({ t: ['sawtooth', 95 - i * 9, 40], v: 0.3, l: 0.11, at: i * 0.15 }); }
    if (n === 'pad') S({ n: ['bandpass', 400, 2600, 0.9], v: 0.42, l: 0.6 }); if (n === 'land') { S({ t: ['sine', 120, 45], v: 0.55, l: 0.18 }); S({ n: ['lowpass', 900, 200], v: 0.3, l: 0.2 }); } if (n === 'bonk') { S({ t: ['triangle', 260, 90], v: 0.5, l: 0.16 }); S({ n: ['bandpass', 1800, 700, 3], v: 0.4, l: 0.09 }); } if (n === 'crash') { S({ t: ['triangle', 170, 60], v: 0.55, l: 0.22 }); S({ n: ['highpass', 1800, 900], v: 0.25, l: 0.2 }); }
    if (n === 'knock') { S({ t: ['square', 330, 190], v: 0.25, l: 0.16 }); S({ t: ['triangle', 620, 300], v: 0.25, l: 0.3 }); } if (n === 'crate') { S({ n: ['bandpass', 2600, 700, 1.2], v: 0.4, l: 0.13 }); S({ n: ['bandpass', 1500, 500, 2], v: 0.3, l: 0.1, at: 0.05 }); } if (n === 'item' && a.me) [659, 831, 988].forEach((f, i) => this.shot({ t: ['triangle', f, f], v: 0.18, l: 0.16, at: i * 0.06 }));
    if (n === 'use') { if (b === 'shine') { for (let i = 0; i < 4; i++) S({ t: ['sine', 300 + i * 60, 180], v: 0.3, l: 0.1, at: i * 0.09 }); S({ n: ['bandpass', 500, 3400, 0.8], v: 0.4, l: 1.2, at: 0.3 }); } if (b === 'slop') S({ n: ['lowpass', 700, 180, 5], v: 0.7, l: 0.32 }); if (b === 'ball') S({ t: ['triangle', 420, 900], v: 0.4, l: 0.12 }); if (b === 'bomb') S({ t: ['sine', 1300, 300], v: 0.25, l: 0.7 }); }
    if (n === 'whirl') { S({ n: ['lowpass', 900, 160, 6], v: 0.8, l: 0.35 }); S({ t: ['sine', 900, 200], v: 0.22, l: 0.9 }); } if (n === 'smack') { S({ t: ['square', 500, 120], v: 0.45, l: 0.16 }); } if (n === 'blow') S({ t: ['sine', 300, 1100], v: 0.2, l: 0.6 }); if (n === 'land_bomb' || n === 'pass') { const m = b && b.p ? b : a.on; if (m && m.me) this.shot({ t: ['square', 740, 740], v: 0.2, l: 0.09 }); }
    if (n === 'boom') { const m = Race.me(), g = m ? clamp(1.2 - Math.hypot(a[0] - m.p[0], a[1] - m.p[1]) / 90, 0.15, 1) : 0.4; this.shot({ n: ['lowpass', 1800, 60, 1], v: 1.2 * g, l: 1.3 }); this.shot({ t: ['sine', 110, 28], v: 1.1 * g, l: 0.8 }); } if (n === 'lap' && a.me) { View.joy = 1; [523, 659, 784].forEach((f, i) => this.shot({ t: ['square', f, f], v: 0.13, l: 0.16, at: i * 0.1 })); } if (n === 'finish' && a.me) { View.joy = 1.6; (a.place === 1 ? [523, 659, 784, 1047, 784, 1047] : a.place < 4 ? [523, 659, 784] : [392, 370, 349, 262]).forEach((f, i) => this.shot({ t: ['square', f, f], v: 0.17, l: 0.24, at: 0.1 + i * 0.13 })); } if (n === 'rescue') S({ t: ['sawtooth', 900, 500], v: 0.18, l: 0.4 });
    if (n === 'tick' && a.on.me) this.shot({ t: ['square', a.fuse < 2 ? 1180 : 880, a.fuse < 2 ? 1180 : 880], v: 0.13, l: 0.05 });
    if (n === 'loop') S(b ? { n: ['bandpass', 260, 1900, 0.9], v: 0.5, l: 2.6 } : { n: ['bandpass', 1900, 300, 0.9], v: 0.5, l: 0.9 });
    void d;
  }
};
// One song per track for the shared band (shared/band.js). The old tunes (sixteen signs a bar,
// semitones above the o of the player) are their first parts; each got a second one to sing along.
// On the last lap the band hurries.
Band.opts = { size: 1.6, bright: 0.6, drip: 0.4 };
const SURF = [
  { i: 'kick', p: 'x.......x.x.....', v: 0.39 },
  { i: 'snare', p: '....x.o.....x... ....x.o.....x..-', f: '....x.o.x.xxxxxx', v: 0.37, r: 0.18 },
  { i: 'hat', p: 'x-o-x-o-x-o-x-o-', v: 0.81, pan: 0.3 },
  { i: 'crash', p: 'x...............', ev: 8, v: 0.5, r: 0.2 }
];
Band.songs = {
  dunes: {
    bpm: 164, v: 1, form: 'AABAB', echo: 2, sec: { A: 'E5 E5 A5 E5 B5 E5', B: 'C C G G D D B B' },
    t: [...SURF,
      { i: 'bass', as: 'abs', o: 40, in: 'A', p: '0_..0.0.7_..5.3. 0_..0.0.7_..5.3. 5_..5.5.c_..a.8. 0_..0.0.7_..5.6. 7_..7.7.5_..5.5. 0_..0.0.7_..b.a.', v: 0.4 },
      { i: 'bass', o: 35, in: 'B', p: '0..0..7.0..0..7a', v: 0.46 },
      { i: 'twang', as: 'abs', o: 52, in: 'A', len: 1.6, p: 'c..cc..ca.8.7_.. c..cc..ce.f.e_.. h..hh..hf.e.c_.. c..cb.b.a.a.8.8. j.j.h.h.f.f.e.e. c_______________', v: 0.56, r: 0.45, d: 0.15, pan: -0.15 },
      { i: 'twang', in: 'B', v: 0.75, r: 0.45, d: 0.2, pan: -0.15, l: 'g4:3 c5:3 e5:2 g5:8 | e5:4 d5:4 c5:8 | b4:3 d5:3 g5:2 d5:8 | b4:4 a4:4 g4:8 | a4:3 d5:3 f#5:2 a5:8 | f#5:4 e5:4 d5:8 | b4:4 d#5:4 f#5:4 a5:4 | b5:16' },
      { i: 'twang', as: 'chord', o: 64, p: '..x_..x_..x_..x_', v: 0.35, pan: 0.45, r: 0.3, len: 0.7 },
      { i: 'organ', as: 'chord', o: 67, p: { A: 'x_x_..x_x_..x_..', B: 'x_______________' }, v: 0.42, pan: 0.2, r: 0.25, at: 0.8 },
      { i: 'open', p: '..x...x...x...x.', v: 0.64, pan: -0.3, at: 0.8 }]
  },
  coal: {
    bpm: 146, v: 1, form: 'AABAB', echo: 3, sec: { A: 'C#m C#m F#m C#m G#m D/C#m', B: 'A A E E F#m F#m G# G#' },
    t: [
      { i: 'kick', p: 'x..x..x.x..x....', v: 0.35 }, { i: 'snare', p: '....x.......x...', f: '....x..x..x.xxxx', v: 0.38, r: 0.25 }, { i: 'hat', p: 'x.o.x.o.x.o.x.o.', v: 0.85, pan: 0.3 },
      { i: 'anvil', p: '..x...x...x...x. ..x...x..x.x..x.', v: 0.38, pan: -0.5, r: 0.45, d: 0.2 }, { i: 'tom', p: '................ ..........e.7.0.', v: 0.18, r: 0.3 }, { i: 'crash', p: 'x...............', ev: 8, v: 0.52, r: 0.2 },
      { i: 'grind', as: 'abs', o: 37, in: 'A', p: '0.0_..3.0.0.1_.. 0.0_..3.5.3.1_.. 5.5_..8.5.5.3_.. 0.0_..3.0.0.1_.. 7.7_..8.7.5.3_.. 1_..1_..0_......', v: 0.74 },
      { i: 'grind', o: 33, in: 'B', p: '0.0.00.0.0.0.00.', v: 0.7 },
      { i: 'chug', as: 'abs', o: 37, in: 'A', p: '0.0_..3.0.0.1_.. 0.0_..3.5.3.1_.. 5.5_..8.5.5.3_.. 0.0_..3.0.0.1_.. 7.7_..8.7.5.3_.. 1_..1_..0_......', v: 0.42, r: 0.06 },
      { i: 'power', o: 33, in: 'B', p: '0_____0_____0___', v: 0.32, r: 0.1 },
      { i: 'twang', as: 'abs', o: 49, in: 'A', len: 1.6, p: 'c_..f.e.c_..d_.. c_..f.h.j_..h_.. k.j.h_..f.e.c_.. c_..f.e.c.d.c_.. j_..k.j.h.f.e_.. c_______c_..c_..', v: 0.62, r: 0.45, d: 0.25, pan: 0.15 },
      { i: 'lead', in: 'B', v: 0.85, r: 0.3, d: 0.35, l: 'c#5:6 b4:2 a4:8 | e5:12 c#5:4 | b4:6 g#4:2 e4:8 | g#4:16 | a4:4 c#5:4 f#5:8 | e5:4 c#5:4 a4:8 | c5:8 d#5:8 | g#5:16' },
      { i: 'brass', as: 'chord', o: 57, p: { A: 'x_........x_....', B: 'x_______________' }, v: 0.46, r: 0.4, at: 0.8 }]
  },
  neon: {
    bpm: 172, pump: 0.5, v: 1, form: 'AABAB', echo: 3, sec: { A: 'F#m F#m D E Bm C#', B: 'D E F#m F#m D E C# C#' },
    t: [
      { i: 'kick', p: 'x...x...x...x...', v: 0.37 }, { i: 'gated', p: '....x.......x...', f: '....x..x..x.x.xx', v: 0.3, r: 0.2 }, { i: 'open', p: '..x...x...x...x.', v: 0.62, pan: 0.2 }, { i: 'crash', p: 'x...............', ev: 8, v: 0.49, r: 0.2 },
      { i: 'synth', o: 30, p: { A: '0.0.0.0.0.0.0.0. 0.0.0.0.0.0.3.3. 0.0.0.0.0.0.0.0. 0.0.0.0.0.0.0.0. 0.0.0.0.0.0.0.0. 0.0.0.0.0.0.0.0.', B: '0.c.0.c.0.c.0.c.' }, v: 0.77, duck: 1 },
      { i: 'arp', as: 'abs', o: 54, in: 'A', p: 'c.f.j.o.j.f.c.f. c.f.j.o.r.o.j.f. 8.c.f.k.f.c.8.c. a.e.h.m.h.e.a.e. 5.8.c.h.c.8.5.8. 7.b.e.j.e.b.7.b.', v: 0.69, d: 0.4, r: 0.2, pan: -0.2 },
      { i: 'saws', as: 'chord', o: 62, p: { A: 'x_____x_____x___', B: 'x_______________' }, v: 0.48, r: 0.3, duck: 1 },
      { i: 'saws', in: 'B', v: 0.53, r: 0.3, d: 0.35, l: 'a5:6 f#5:2 d5:8 | b5:6 g#5:2 e5:8 | c#6:8 a5:4 f#5:4 | c#5:16 | f#5:4 a5:4 d6:8 | e6:4 d6:4 b5:8 | g#5:8 f5:8 | c#6:16' },
      { i: 'pad', as: 'chord', o: 57, p: 'x_______________', v: 0.35, r: 0.4, duck: 1 },
      { i: 'lead', as: 'abs', o: 66, in: 'A', p: 'c_______j_______ h_______f_______ c_______f_______ e_______h_______ c_______h_______ b_______e_______', v: 0.84, r: 0.3, d: 0.4, at: 0.8 }]
  },
  tide: {
    bpm: 156, v: 1, form: 'AABAB', echo: 2, sec: { A: 'F F Bb F C F', B: 'Bb C F Dm Bb C F F' },
    t: [
      { i: 'kick', p: 'x.....x.x.......', v: 0.39 }, { i: 'snare', p: '....x.......x...', f: '....x.o.x.xxx.xx', v: 0.37, r: 0.18 }, { i: 'shaker', p: 'x-o-x-o-x-o-x-o-', v: 0.78, pan: 0.35 }, { i: 'rim', p: 'x..x..x...x.x...', v: 0.8, pan: -0.4, r: 0.25 }, { i: 'crash', p: 'x...............', ev: 8, v: 0.48, r: 0.2 },
      { i: 'bass', as: 'abs', o: 41, in: 'A', p: '0___7___0___7___ 0___7___0.4.7.9. 5___c___5___c___ 0___7___0___7___ 7___e___7___5___ 0___7___0.0.0___', v: 0.33 },
      { i: 'bass', o: 34, in: 'B', p: '0___7___0___7.4.', v: 0.33 },
      { i: 'twang', as: 'chord', o: 67, p: '..x...x...x...x.', v: 0.39, pan: 0.45, r: 0.3, len: 1.4 },
      { i: 'bell', as: 'abs', o: 65, in: 'A', p: 'gggg....ee..cc.. gggg....jj..ll.. llll....jj..hh.. gggg....ee..cc.. jjjjhhhhggggeeee cc..gg..cc......', v: 0.52, r: 0.3, pan: -0.2 },
      { i: 'pluck', as: 'abs', o: 53, in: 'A', len: 1.3, p: 'gggg....ee..cc.. gggg....jj..ll.. llll....jj..hh.. gggg....ee..cc.. jjjjhhhhggggeeee cc..gg..cc......', v: 0.7, r: 0.3, pan: -0.1 },
      { i: 'organ', in: 'B', v: 0.7, r: 0.25, l: 'd5:4 f5:4 bb5:6 a5:2 | g5:4 e5:4 c5:8 | a5:6 g5:2 f5:8 | a4:4 d5:4 f5:8 | bb5:4 a5:4 g5:4 f5:4 | e5:4 g5:4 c6:8 | a5:4 c6:4 f5:8 | f5:16' },
      { i: 'organ', as: 'chord', o: 65, p: '..x...x...x...x.', v: 0.7, pan: 0.15, r: 0.2, at: 0.8 }]
  }
};
const Music = {
  on: store.get('music', true), band: null,
  toggle() { this.on = !this.on; store.set('music', this.on); },
  step() {
    if (!this.band) this.band = new Band(Snd.ac, Snd.musicBus, { songs: Band.songs, quiet: () => Snd.muted, ...Band.opts });
    const b = this.band, me = Race.me(); if (!this.on || Race.phase === 'menu' || UI.paused) { if (b.want) b.stop(0.06); return; }
    const last = me && Race.phase === 'race' && me.lap >= Race.laps - 1 && !me.fin; b.rate = last ? 1.07 : 1; if ((b.heat > 0.5) !== !!last || !b.want) b.level(last ? 1 : 0.5); b.play(Road.T.id);
  }
};
