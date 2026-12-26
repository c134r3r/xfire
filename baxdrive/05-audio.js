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
    this.out = ac.createGain(); this.out.gain.value = this.muted ? 0 : 0.8; const c = ac.createDynamicsCompressor(); c.threshold.value = -16; c.ratio.value = 5; this.out.connect(c); c.connect(ac.destination); this.fxBus = this.gain(0.9, this.out); this.carBus = this.gain(0.5, this.out); this.musicBus = this.gain(0.42, this.out);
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
// bars of sixteen steps: bass, a twanging lead, drums. Letters are semitones above low E
const Music = {
  on: store.get('music', true), at: 0, i: 0,
  // one tune per track: speed, key, the voices of bass and lead
  TUNES: {
    dunes: { bpm: 164, key: 0, low: 'sawtooth', high: 'square', BASS: ['0...0.0.7...5.3.', '0...0.0.7...5.3.', '5...5.5.c...a.8.', '0...0.0.7...5.6.', '7...7.7.5...5.5.', '0...0.0.7...b.a.'], LEAD: ['c..cc..ca.8.7...', 'c..cc..ce.f.e...', 'h..hh..hf.e.c...', 'c..cb.b.a.a.8.8.', 'j.j.h.h.f.f.e.e.', 'c...............'] },
    coal: { bpm: 146, key: -3, low: 'square', high: 'triangle', BASS: ['0.0...3.0.0.1...', '0.0...3.5.3.1...', '5.5...8.5.5.3...', '0.0...3.0.0.1...', '7.7...8.7.5.3...', '1...1...0.......'], LEAD: ['c...f.e.c...d...', 'c...f.h.j...h...', 'k.j.h...f.e.c...', 'c...f.e.c.d.c...', 'j...k.j.h.f.e...', 'c.......c...c...'] },
    neon: { bpm: 172, key: 2, low: 'sawtooth', high: 'sawtooth', BASS: ['0.0.0.0.0.0.0.0.', '0.0.0.0.0.0.3.3.', '8.8.8.8.8.8.8.8.', 'a.a.a.a.a.a.a.a.', '5.5.5.5.5.5.5.5.', '7.7.7.7.7.7.7.7.'], LEAD: ['c.f.j.o.j.f.c.f.', 'c.f.j.o.r.o.j.f.', '8.c.f.k.f.c.8.c.', 'a.e.h.m.h.e.a.e.', '5.8.c.h.c.8.5.8.', '7.b.e.j.e.b.7.b.'] },
    tide: { bpm: 156, key: 1, low: 'triangle', high: 'square', BASS: ['0...7...0...7...', '0...7...0.4.7.9.', '5...c...5...c...', '0...7...0...7...', '7...e...7...5...', '0...7...0.0.0...'], LEAD: ['gggg....ee..cc..', 'gggg....jj..ll..', 'llll....jj..hh..', 'gggg....ee..cc..', 'jjjjhhhhggggeeee', 'cc..gg..cc......'] }
  },
  get tune() { return this.TUNES[Road.T.id]; }, get SP() { return 15 / this.tune.bpm; },
  toggle() { this.on = !this.on; store.set('music', this.on); },
  step() { const ac = Snd.ac; if (!this.on || Race.phase === 'menu' || UI.paused) { this.at = 0; return; } if (!this.at || this.at < ac.currentTime - 0.3) { this.at = ac.currentTime + 0.08; this.i = 0; } while (this.at < ac.currentTime + 0.16) { this.play(this.i++, this.at); this.at += this.SP; } },
  play(i, t) {
    const at = t - Snd.ac.currentTime, bar = (i >> 4) % 12, k = i & 15, to = Snd.musicBus, M = this.tune, n = (s, c) => parseInt(s[c], 36) + M.key, b = n(M.BASS[bar % 6], k), l = bar >= 6 || bar === 5 ? n(M.LEAD[bar % 6], k) : NaN, hz = (s, base) => base * 2 ** (s / 12);
    if (!isNaN(b)) { Snd.shot({ t: [M.low, hz(b, 82.4), hz(b, 82.4)], v: 0.34, l: 0.17, at, to }); Snd.shot({ t: ['sine', hz(b, 82.4), hz(b, 82.4)], v: 0.6, l: 0.2, at, to }); } if (!isNaN(l)) for (const [d, v] of [[0, 0.3], [0.004, 0.18]]) Snd.shot({ t: [M.high, hz(l, 164.8) * (1 + d), hz(l, 164.8) * (1 + d)], v, l: 0.24, at, to });
    if (k % 8 === 0 || k === 10) Snd.shot({ t: ['sine', 130, 42], v: 1.1, l: 0.16, at, to }); if (k % 8 === 4 || (k === 6 && bar % 2)) Snd.shot({ n: ['bandpass', 1900, 1300, 0.7], v: 0.7, l: 0.13, at, to }); if (k % 2 === 0) Snd.shot({ n: ['highpass', 7000, 6500], v: k % 4 ? 0.12 : 0.22, l: 0.045, at, to });
  }
};
