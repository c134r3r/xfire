'use strict';
// ============================================================
// DUSTLINE - audio: synthesized battle sounds, field radio blips,
// the collection's soundtrack for music (with the on/off switch)
// ============================================================
const Snd = {
  ac: null, master: null, sfx: null, noiseBuf: null, last: {}, muted: store.get('muted', false),
  init() {
    if (this.ac) { if (this.ac.state === 'suspended') this.ac.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const ac = this.ac = new AC();
    const comp = ac.createDynamicsCompressor();
    comp.threshold.value = -16; comp.ratio.value = 5;
    comp.connect(ac.destination);
    this.master = ac.createGain(); this.master.gain.value = this.muted ? 0 : 0.8; this.master.connect(comp);
    this.sfx = ac.createGain(); this.sfx.gain.value = 0.9; this.sfx.connect(this.master);
    Band.space(ac, this.sfx, this.master, 0.22, { size: 2.4, bright: 0.3 }); Band.ask([['blast'], ['gun'], ['rifle']]);   // a wide plain answers every shot
    const n = ac.sampleRate * 2, b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    this.noiseBuf = b;
  },
  setMuted(m) {
    this.muted = m; store.set('muted', m);
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.8, this.ac.currentTime, 0.03);
    Music.apply();
  },
  // voice limiting: the same sound at most every `gap` seconds
  ok(name, gap) {
    if (!this.ac) return false;
    const t = this.ac.currentTime;
    if (this.last[name] && t - this.last[name] < gap) return false;
    this.last[name] = t; return true;
  },
  pan(p) {
    const ac = this.ac;
    if (!ac.createStereoPanner) return this.sfx;
    const s = ac.createStereoPanner(); s.pan.value = clamp(p, -1, 1); s.connect(this.sfx); return s;
  },
  noise(out, t, dur, f0, f1, q, vol, type = 'bandpass') {
    const ac = this.ac, s = ac.createBufferSource(); s.buffer = this.noiseBuf;
    s.playbackRate.value = rand(0.8, 1.2);
    const f = ac.createBiquadFilter(); f.type = type; f.Q.value = q;
    f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ac.createGain(); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    s.connect(f); f.connect(g); g.connect(out); s.start(t, rand(0, 1)); s.stop(t + dur + 0.05);
  },
  tone(out, t, dur, f0, f1, vol, type = 'sine') {
    const ac = this.ac, o = ac.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t + dur);
    const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vol, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + dur + 0.05);
  },
  // ---- battle ----
  rifle(p = 0, v = 1) {
    if (!this.ok('rifle', 0.035)) return;
    Music.warm(0.02);
    if (Band.noise(this.ac, this.sfx, 'rifle', 0.34 * v, p)) return;
    const t = this.ac.currentTime, o = this.pan(p);
    this.noise(o, t, 0.05, 3800, 1500, 0.9, 0.5 * v);
    this.noise(o, t, 0.28, 900, 160, 0.8, 0.35 * v);
    this.tone(o, t, 0.12, 140, 50, 0.3 * v);
  },
  mg(p = 0) {
    if (!this.ok('mg', 0.06)) return;
    if (Band.noise(this.ac, this.sfx, 'rifle', 0.26, p, 1.25)) return;
    const t = this.ac.currentTime, o = this.pan(p);
    this.noise(o, t, 0.04, 3000, 1200, 1, 0.32);
    this.tone(o, t, 0.06, 180, 70, 0.18, 'square');
  },
  volley(p = 0) {
    const t = this.ac && this.ac.currentTime; if (!t) return;
    if (Band.noise(this.ac, this.sfx, 'rifle', 0.4, p, 0.9)) { for (let i = 0; i < 5; i++) Band.noise(this.ac, this.sfx, 'rifle', 0.3, p + rand(-0.3, 0.3), rand(0.85, 1.1), rand(0, 0.16)); return; }
    const o = this.pan(p);
    for (let i = 0; i < 6; i++) { const d = t + rand(0, 0.14); this.noise(o, d, 0.06, 3500, 1300, 0.9, 0.35); this.noise(o, d, 0.5, 700, 120, 0.7, 0.3); }
    this.tone(o, t, 0.4, 110, 40, 0.5);
  },
  cannon(p = 0) {
    if (!this.ok('cannon', 0.08)) return;
    Music.warm(0.1);
    if (Band.noise(this.ac, this.sfx, 'gun', 0.6, p)) return;
    const t = this.ac.currentTime, o = this.pan(p);
    this.tone(o, t, 0.5, 90, 30, 0.9);
    this.noise(o, t, 0.12, 2200, 500, 0.7, 0.7);
    this.noise(o, t, 1.4, 500, 60, 0.6, 0.45, 'lowpass');
  },
  whistle(p = 0, dur = 1) {
    if (!this.ok('whistle', 0.25)) return;
    const t = this.ac.currentTime, o = this.pan(p);
    this.tone(o, t, dur, 1900, 700, 0.05, 'sine');
  },
  boom(p = 0, size = 1) {
    if (!this.ok('boom', 0.05)) return;
    Music.warm(0.1);
    if (Band.noise(this.ac, this.sfx, 'blast', 0.66 * Math.min(1.25, size), p, 1.12 - 0.2 * size)) return;
    const t = this.ac.currentTime, o = this.pan(p);
    this.tone(o, t, 0.7 * size, 70, 24, 1.1 * Math.min(1.2, size));
    this.noise(o, t, 0.25, 2400, 300, 0.6, 0.8 * size);
    this.noise(o, t + 0.03, 1.8 * size, 600, 40, 0.5, 0.6 * size, 'lowpass');
    for (let i = 0; i < 4; i++) this.noise(o, t + rand(0.15, 0.6), 0.08, 4000, 2500, 3, 0.12);
  },
  engine(p = 0) {
    if (!this.ok('engine', 0.5)) return;
    const t = this.ac.currentTime, o = this.pan(p);
    this.tone(o, t, 0.45, 95, 140, 0.12, 'sawtooth');
  },
  cry(p = 0) {
    if (!this.ok('cry', 0.18)) return;
    const t = this.ac.currentTime, o = this.pan(p);
    this.tone(o, t, 0.35, rand(380, 520), rand(160, 220), 0.07, 'triangle');
  },
  crack(p = 0) {   // bridge breaking
    const t = this.ac && this.ac.currentTime; if (!t) return;
    const o = this.pan(p);
    this.noise(o, t, 1.6, 1200, 90, 0.5, 0.9, 'lowpass');
    for (let i = 0; i < 8; i++) this.noise(o, t + rand(0, 0.9), 0.12, 2600, 900, 4, 0.3);
  },
  // ---- interface / radio ----
  click() { if (!this.ok('click', 0.03)) return; const t = this.ac.currentTime; this.tone(this.sfx, t, 0.05, 1400, 900, 0.08, 'square'); },
  deny() { if (!this.ok('deny', 0.1)) return; const t = this.ac.currentTime; this.tone(this.sfx, t, 0.18, 160, 120, 0.15, 'square'); },
  radio() {
    if (!this.ok('radio', 0.2)) return;
    const t = this.ac.currentTime;
    this.noise(this.sfx, t, 0.12, 2500, 2500, 2, 0.12);
    for (let i = 0; i < 5; i++) this.tone(this.sfx, t + 0.1 + i * 0.07, 0.06, rand(500, 900), rand(400, 800), 0.05, 'square');
    this.noise(this.sfx, t + 0.48, 0.08, 2500, 2500, 2, 0.1);
  },
  coins() { if (!this.ok('coins', 0.1)) return; const t = this.ac.currentTime; [660, 880, 1320].forEach((f, i) => this.tone(this.sfx, t + i * 0.06, 0.18, f, f, 0.06, 'triangle')); },
  march() { const t = this.ac && this.ac.currentTime; if (!t) return; for (let i = 0; i < 4; i++) this.noise(this.sfx, t + i * 0.11, 0.06, 500, 300, 1, 0.12); },
  sting(win) {
    const t = this.ac && this.ac.currentTime; if (!t) return;
    const seq = win ? [220, 277, 330, 440] : [220, 207, 185, 147];
    seq.forEach((f, i) => { this.tone(this.sfx, t + i * 0.22, 0.9, f, f, 0.12, 'sawtooth'); this.tone(this.sfx, t + i * 0.22, 0.9, f / 2, f / 2, 0.12); });
  }
};

// ============================================================
// Music: three pieces for the shared band (shared/band.js), which plays them as a small
// orchestra far away. They change at the end of a bar.
//  menu   "Ashes"     - 58 bpm, D minor: strings, one cello, a harp, a gun beyond the horizon
//  map    "Pipelines" - 76 bpm, A minor: a lonely guitar over harp, brushes and bass
//  battle "Dust Line" - 96 bpm, E minor: bows that bite, war drums, horns; the choir and the
//                       big drums come when both lines are shooting (Music.heat)
// ============================================================
Band.songs = {
  menu: {
    bpm: 58, v: 0.8, form: 'AABA', echo: 3,
    sec: { A: 'Dm Dm Bb Bb Gm Gm A A', B: 'Bb C Dm Dm Bb C Dm A' },
    t: [
      { i: 'strings', as: 'chord', o: 57, p: 'x_______________', v: 0.3, r: 0.6, a: 0.9 },
      { i: 'brass', o: 38, p: '0_______________', v: 0.51, r: 0.5, a: 1.1, rel: 0.8 },
      { i: 'strings', v: 0.51, r: 0.5, pan: -0.15, a: 0.18, l: {
        A: 'd4:12 e4:4 | f4:16 | f4:12 g4:4 | d4:16 | bb3:8 d4:8 | g4:12 f4:4 | e4:16 | a3:16',
        B: 'f4:8 bb4:8 | g4:8 e4:8 | a4:12 f4:4 | d4:16 | d5:12 bb4:4 | c5:8 g4:8 | a4:16 | e4:8 c#4:8' } },
      { i: 'pluck', as: 'arp', o: 62, p: '0...2...4...2... 1...2...3.......', v: 0.8, r: 0.6, d: 0.35, pan: 0.35 },
      { i: 'bell', as: 'arp', o: 74, p: '........2.......', ev: 2, ph: 1, v: 0.67, r: 0.8, d: 0.4, pan: -0.4 },
      { i: 'choir', as: 'chord', o: 64, p: 'x_______________', v: 0.29, r: 0.7, a: 0.9, in: 'B' },
      { i: 'taiko', p: 'x.........-.....', ev: 4, ph: 3, v: 0.35, r: 0.8 },
      { i: 'sub', p: 'x...............', ev: 8, v: 0.18, r: 0.6 }
    ]
  },
  map: {
    bpm: 76, v: 0.8, form: 'AABA', echo: 3,
    sec: { A: 'Am Am F F C C G G', B: 'Dm Dm Am Am F G E E' },
    t: [
      { i: 'pluck', as: 'arp', o: 60, p: '0.2.3.2.4.2.3.2. 0.2.3.2.4.3.2.1.', v: 0.57, r: 0.4, d: 0.2, pan: 0.3 },
      { i: 'pad', as: 'chord', o: 57, p: 'x_______________', v: 0.35, r: 0.5 },
      { i: 'bass', o: 33, p: '0_____0_0_____7_', v: 0.4, r: 0.1 },
      { i: 'twang', v: 0.9, r: 0.55, d: 0.35, pan: -0.15, l: {
        A: 'e5:6 d5:2 c5:8 | a4:12 c5:4 | c5:6 b4:2 a4:8 | f4:16 | g4:6 a4:2 c5:8 | e5:12 d5:4 | d5:6 c5:2 b4:8 | g4:16',
        B: 'f5:6 e5:2 d5:8 | a4:8 d5:8 | e5:6 d5:2 c5:8 | a4:16 | c5:4 d5:4 f5:8 | d5:4 e5:4 g5:8 | g#5:16 | e5:8 b4:8' } },
      { i: 'strings', as: 'chord', o: 69, p: 'x_______________', v: 0.31, r: 0.6, a: 0.8, in: 'B' },
      { i: 'kick', p: 'x.........o.....', v: 0.53, r: 0.15 },
      { i: 'brush', p: '....x.......x... ....x.......x.-.', v: 0.72, r: 0.25, pan: -0.2 },
      { i: 'shaker', p: '-.o.-.o.-.o.-.oo', v: 0.8, pan: 0.4, r: 0.1 },
      { i: 'rim', p: '..........x..... ......x.........', v: 0.8, r: 0.5, d: 0.3, pan: 0.5 }
    ]
  },
  battle: {
    bpm: 96, v: 0.9, form: 'AABACB', echo: 3,
    sec: { A: 'Em Em C D Em Em C B', B: 'Am Am Em Em C D B B', C: 'Em F Em F C D B B' },
    t: [
      { i: 'spic', o: 40, p: '0.00.000.0000.35 0.00.000.0007.53', v: 0.55, r: 0.25, pan: 0.15 },
      { i: 'spic', o: 52, p: '0...7...0...3...', v: 0.69, r: 0.3, pan: -0.3 },
      { i: 'strings', as: 'chord', o: 59, p: 'x_______________', v: 0.32, r: 0.5 },
      { i: 'bass', o: 28, p: '0_______0_____0_', v: 0.38, r: 0.1 },
      { i: 'taiko', p: '0..7..0.0..7..e. 0..7..0.0.7.7.ee', f: '0.0.7.7.e.e.0000', v: 0.18, r: 0.35 },
      { i: 'snare', p: 'o--ox---o--ox-o- o--ox---o-oxx-xx', v: 0.34, r: 0.3, pan: 0.25 },
      { i: 'brass', v: 0.51, r: 0.45, pan: -0.1, l: {
        A: 'e4:8 b4:8 | g4:12 f#4:4 | e4:8 c5:8 | a4:12 f#4:4 | e4:8 b4:8 | d5:12 b4:4 | c5:8 g4:8 | f#4:8 d#4:8',
        B: 'a4:8 c5:8 | e5:12 d5:4 | b4:16 | g4:16 | c5:8 e5:8 | d5:8 f#5:8 | b4:16 | d#5:16',
        C: 'e4:16 | f4:8 a4:8 | e4:16 | c5:8 a4:8 | g4:8 c5:8 | a4:8 d5:8 | b4:8 f#4:8 | b4:16' } },
      { i: 'braam', o: 28, p: '0_______________', ev: 8, v: 0.41, r: 0.4, at: 0.5 },
      { i: 'kick', p: 'x.....x.x.......', v: 0.41, r: 0.1, at: 0.5 },
      { i: 'crash', p: 'x...............', ev: 4, v: 0.48, r: 0.3, at: 0.5 },
      { i: 'choir', as: 'chord', o: 64, p: 'x_______________', v: 0.29, r: 0.6, at: 0.5 },
      { i: 'chug', o: 28, p: '0.00.000.0000.35 0.00.000.0007.53', v: 0.35, r: 0.1, at: 0.5 }
    ]
  }
};
const Music = {
  bus: null, band: null, mode: 'menu', heat: 0, shot: 0, cool: 0,
  on: (() => { try { return localStorage.getItem('dustline_music') !== '0'; } catch { return true; } })(),
  start() {
    Snd.init();
    const ac = Snd.ac;
    if (!ac) return;
    if (!this.bus) { this.bus = ac.createGain(); this.bus.gain.value = 0; this.bus.connect(Snd.master); this.band = new Band(ac, this.bus, { songs: Band.songs, size: 3.2, bright: 0.32 }); }
    this.apply();
  },
  setMode(m) { this.mode = m; if (m !== 'battle') this.heat = 0; this.apply(); },
  // every shot warms it up; a quarter of a minute of silence and only the bows are left
  warm(v) {
    if (this.mode !== 'battle' || !this.band) return;
    const t = performance.now() / 1000, was = this.heat; this.heat = Math.min(1, this.heat * Math.exp((this.shot - t) / 14) + v); this.shot = t;
    if (was <= 0.5 && this.heat > 0.5) this.band.level(1, 1);
    clearTimeout(this.cool); this.cool = setTimeout(() => { this.heat = 0; this.band.level(0, 1.6); }, 15000);
  },
  apply() {
    this.label();
    if (!this.bus) return;
    const v = (!this.on || Snd.muted) ? 0 : this.mode === 'battle' ? 0.38 : 0.42;
    this.bus.gain.setTargetAtTime(v, Snd.ac.currentTime, 0.4);
    if (v) { this.band.level(this.heat > 0.5 ? 1 : 0, 1); this.band.play(this.mode); } else this.band.stop(0.4);
  },
  label() { const b = document.getElementById('musicToggleBtn'); if (b) b.textContent = this.on ? 'Music: on' : 'Music: off'; },
  toggle() { this.on = !this.on; try { localStorage.setItem('dustline_music', this.on ? '1' : '0'); } catch { /* blocked by the browser: play on without it */ } this.apply(); }
};
