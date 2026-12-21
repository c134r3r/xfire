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
    const t = this.ac.currentTime, o = this.pan(p);
    this.noise(o, t, 0.05, 3800, 1500, 0.9, 0.5 * v);
    this.noise(o, t, 0.28, 900, 160, 0.8, 0.35 * v);
    this.tone(o, t, 0.12, 140, 50, 0.3 * v);
  },
  mg(p = 0) {
    if (!this.ok('mg', 0.06)) return;
    const t = this.ac.currentTime, o = this.pan(p);
    this.noise(o, t, 0.04, 3000, 1200, 1, 0.32);
    this.tone(o, t, 0.06, 180, 70, 0.18, 'square');
  },
  volley(p = 0) {
    const t = this.ac && this.ac.currentTime; if (!t) return;
    const o = this.pan(p);
    for (let i = 0; i < 6; i++) { const d = t + rand(0, 0.14); this.noise(o, d, 0.06, 3500, 1300, 0.9, 0.35); this.noise(o, d, 0.5, 700, 120, 0.7, 0.3); }
    this.tone(o, t, 0.4, 110, 40, 0.5);
  },
  cannon(p = 0) {
    if (!this.ok('cannon', 0.08)) return;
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
// Music: three slow, quiet pieces synthesized live, one per mood.
//  menu   "Ashes"     - 54 bpm, D minor: drone, slow pad, sparse bell plucks, wind
//  map    "Pipelines" - 70 bpm, A minor: soft pulse bass, pad chords, brushed beat
//  battle "Dust Line" - 84 bpm, E minor: war drums, distant artillery, low ostinato
// ============================================================
const SONGS = {
  menu: { bpm: 54, chords: [[38, 45, 50, 53], [34, 41, 46, 50], [36, 43, 48, 52], [33, 40, 45, 49]], bell: [62, 65, 69, 67, 65, 62, 60, 57], cutoff: 700 },
  map: { bpm: 70, chords: [[45, 52, 57, 60], [41, 48, 53, 57], [36, 43, 48, 52], [43, 50, 55, 59]], bell: [69, 72, 76, 74, 72, 69, 67, 64], cutoff: 1100 },
  battle: { bpm: 84, chords: [[40, 47, 52, 55], [40, 47, 52, 55], [36, 43, 48, 52], [38, 45, 50, 54]], bell: [64, 67, 71, 67, 66, 64, 62, 59], cutoff: 900 }
};
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
const Music = {
  bus: null, mode: 'menu', step: 0, next: 0, timer: null, rev: null,
  on: (() => { try { return localStorage.getItem('dustline_music') !== '0'; } catch { return true; } })(),
  start() {
    Snd.init();
    const ac = Snd.ac;
    if (!ac) return;
    if (!this.bus) {
      this.bus = ac.createGain(); this.bus.gain.value = 0;
      // a long dark reverb makes everything sit far back
      const len = ac.sampleRate * 3.2, ir = ac.createBuffer(2, len, ac.sampleRate);
      for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6); }
      this.rev = ac.createConvolver(); this.rev.buffer = ir;
      const wet = ac.createGain(); wet.gain.value = 0.55;
      this.dry = ac.createGain(); this.dry.gain.value = 0.7;
      this.lp = ac.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.frequency.value = 2400;
      this.dry.connect(this.lp); this.rev.connect(wet); wet.connect(this.lp); this.lp.connect(this.bus); this.bus.connect(Snd.master);
      this.next = ac.currentTime + 0.1;
      this.timer = setInterval(() => this.tick(), 60);
    }
    this.apply();
  },
  setMode(m) { if (this.mode !== m) { this.mode = m; this.step = 0; } this.apply(); },
  apply() {
    this.label();
    if (!this.bus) return;
    const v = (!this.on || Snd.muted) ? 0 : this.mode === 'battle' ? 0.5 : 0.42;
    this.bus.gain.setTargetAtTime(v, Snd.ac.currentTime, 0.6);
  },
  label() { const b = document.getElementById('musicToggleBtn'); if (b) b.textContent = this.on ? 'Music: on' : 'Music: off'; },
  toggle() { this.on = !this.on; try { localStorage.setItem('dustline_music', this.on ? '1' : '0'); } catch { /* blocked by the browser: play on without it */ } this.apply(); },
  send(node, wet = 1) { node.connect(this.dry); if (wet) node.connect(this.rev); },
  env(t, a, h, r, v) { const g = Snd.ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(v, t + a); g.gain.setValueAtTime(v, t + a + h); g.gain.exponentialRampToValueAtTime(0.0001, t + a + h + r); return g; },
  osc(type, f, t, dur, out, detune = 0) { const o = Snd.ac.createOscillator(); o.type = type; o.frequency.value = f; o.detune.value = detune; o.connect(out); o.start(t); o.stop(t + dur + 0.1); return o; },
  pad(notes, t, dur, cutoff, vol) {
    const f = Snd.ac.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 0.7;
    f.frequency.setValueAtTime(cutoff * 0.5, t); f.frequency.linearRampToValueAtTime(cutoff, t + dur * 0.5); f.frequency.linearRampToValueAtTime(cutoff * 0.6, t + dur);
    const g = this.env(t, dur * 0.35, dur * 0.3, dur * 0.5, vol);
    f.connect(g); this.send(g);
    for (const n of notes) { this.osc('sawtooth', mtof(n), t, dur * 1.2, f, -7); this.osc('sawtooth', mtof(n), t, dur * 1.2, f, 7); }
  },
  bass(n, t, dur, vol) {
    const f = Snd.ac.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 260;
    const g = this.env(t, 0.02, dur * 0.3, dur * 0.7, vol); f.connect(g); this.send(g, 0);
    this.osc('triangle', mtof(n), t, dur, f); this.osc('sine', mtof(n - 12), t, dur, f);
  },
  bell(n, t, vol) {
    const g = this.env(t, 0.005, 0.02, 2.4, vol); this.send(g);
    this.osc('sine', mtof(n), t, 2.6, g); this.osc('sine', mtof(n) * 2.76, t, 1.2, this.env(t, 0.005, 0, 0.8, vol * 0.25)).connect(g);
  },
  drum(t, f0, vol, dur = 0.6) {
    const o = Snd.ac.createOscillator(); o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f0 * 0.45, t + dur);
    const g = this.env(t, 0.004, 0.02, dur, vol); o.connect(g); this.send(g, 0.6); o.start(t); o.stop(t + dur + 0.1);
  },
  noise(t, dur, freq, vol, q = 0.8) {
    const s = Snd.ac.createBufferSource(); s.buffer = Snd.noiseBuf;
    const f = Snd.ac.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = q;
    const g = this.env(t, dur * 0.3, 0, dur * 0.7, vol); s.connect(f); f.connect(g); this.send(g); s.start(t, Math.random()); s.stop(t + dur + 0.1);
  },
  // schedule 16th steps a little ahead of time
  tick() {
    const ac = Snd.ac;
    if (!ac || !this.on || Snd.muted) { if (ac) this.next = ac.currentTime + 0.1; return; }
    const dur = 60 / SONGS[this.mode].bpm / 4;
    // a throttled background tab wakes up late: skip the steps it missed instead of
    // firing hundreds of past-due notes at once (and keep the bar position)
    if (this.next < ac.currentTime - 0.05) { const skip = Math.ceil((ac.currentTime - this.next) / dur); this.step += skip; this.next += skip * dur; }
    while (this.next < ac.currentTime + 0.6) { this.play(this.step, this.next); this.next += dur; this.step++; }
  },
  play(st, t) {
    const S = SONGS[this.mode], beat = 60 / S.bpm, bar = beat * 4;
    const s16 = st % 16, barN = Math.floor(st / 16), ch = S.chords[Math.floor(barN / 2) % 4];
    if (this.mode === 'menu') {
      if (s16 === 0 && barN % 2 === 0) { this.pad(ch, t, bar * 2, S.cutoff, 0.035); this.bass(ch[0] - 12, t, bar * 2, 0.12); }
      if (s16 === 0) this.noise(t, bar, 400, 0.05, 0.4);                 // wind
      if ((s16 === 0 || s16 === 10) && Math.random() < 0.6) this.bell(S.bell[(barN * 2 + (s16 ? 1 : 0)) % 8], t, 0.05);
      if (s16 === 8 && barN % 4 === 3) this.drum(t, 55, 0.25, 1.6);       // far-off gun
    } else if (this.mode === 'map') {
      if (s16 === 0 && barN % 2 === 0) this.pad(ch, t, bar * 2, S.cutoff, 0.028);
      if (s16 % 4 === 0 || s16 === 14) this.bass(ch[0] - 12, t, beat * 0.9, s16 % 8 === 0 ? 0.14 : 0.09);
      if (s16 === 0 || s16 === 8) this.drum(t, 70, 0.22, 0.5);
      if (s16 === 4 || s16 === 12) this.noise(t, 0.25, 2600, 0.04, 1.2);  // brush
      if (s16 % 2 === 0) this.noise(t, 0.06, 7000, 0.012, 2);
      if (s16 === 6 && Math.random() < 0.5) this.bell(S.bell[(barN + st) % 8], t, 0.035);
    } else {
      if (s16 === 0 && barN % 2 === 0) this.pad(ch, t, bar * 2, S.cutoff, 0.03);
      // low string ostinato
      if (s16 % 2 === 0) this.bass(ch[0] - 12 + ([0, 0, 7, 0, 3, 0, 7, 10][(s16 / 2) | 0]), t, beat * 0.45, 0.08);
      // war drums
      if ([0, 3, 6, 8, 11, 14].includes(s16)) this.drum(t, s16 === 0 || s16 === 8 ? 62 : 95, s16 === 0 || s16 === 8 ? 0.32 : 0.14, 0.45);
      if (s16 === 12) this.noise(t, 0.3, 1800, 0.05, 1);
      if (s16 === 0 && barN % 4 === 2) { this.drum(t, 40, 0.3, 2.2); this.noise(t, 2, 220, 0.08, 0.5); }   // distant artillery
    }
  }
};
