'use strict';
// ============================================================
// BACKHAND - sound, all synthesized with Web Audio
// Every racket has its own sound, the crowd murmurs, coughs, cheers and boos, and whoever
// speaks does so in a language nobody knows (voice()). Music: a surf tune on plucked strings
// (Karplus-Strong, computed once per note).
// ============================================================
const Snd = {
  ac: null, muted: store.get('muted', false),
  init() {
    if (this.ac) { if (this.ac.state === 'suspended') this.ac.resume(); return; }
    try { this.ac = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
    const ac = this.ac, c = ac.createDynamicsCompressor(); c.threshold.value = -14; c.ratio.value = 5; c.attack.value = 0.003; c.release.value = 0.2; this.out = ac.createGain(); this.out.gain.value = this.muted ? 0 : 0.8; this.out.connect(c).connect(ac.destination);
    const n = ac.sampleRate * 2; this.noise = ac.createBuffer(1, n, ac.sampleRate); const d = this.noise.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    // the murmur: three bands of noise that swell on their own
    this.murmur = ac.createGain(); this.murmur.gain.value = 0.5; this.murmur.connect(this.out);
    for (const [f, q, v, r] of [[320, 1.6, 0.11, 0.31], [760, 2.4, 0.06, 0.47], [1500, 3, 0.022, 0.71]]) { const s = ac.createBufferSource(), b = ac.createBiquadFilter(), g = ac.createGain(), l = ac.createOscillator(), lg = ac.createGain(); s.buffer = this.noise; s.loop = true; b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q; g.gain.value = v; l.frequency.value = r; lg.gain.value = v * 0.55; l.connect(lg).connect(g.gain); l.start(); s.connect(b).connect(g).connect(this.murmur); s.start(0, r); }
    Music.init();
  },
  toggle() { this.muted = !this.muted; store.set('muted', this.muted); if (this.ac) this.out.gain.value = this.muted ? 0 : 0.8; return this.muted; },
  env(node, vol, dur, when, pan, attack) { const ac = this.ac, t = ac.currentTime + when, g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); if (pan && ac.createStereoPanner) { const p = ac.createStereoPanner(); p.pan.value = clamp(pan, -0.9, 0.9); node.connect(g).connect(p).connect(this.out); } else node.connect(g).connect(this.out); return t; },
  tone(f, to, dur, vol, { type = 'sine', when = 0, pan = 0, attack = 0.004 } = {}) { if (!this.ac) return; const o = this.ac.createOscillator(); o.type = type; const t = this.env(o, vol, dur, when, pan, attack); o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur); o.start(t); o.stop(t + dur + 0.03); },
  hiss(f, to, dur, vol, { type = 'lowpass', q = 0.7, when = 0, pan = 0, attack = 0.002 } = {}) { if (!this.ac) return; const s = this.ac.createBufferSource(), b = this.ac.createBiquadFilter(); s.buffer = this.noise; b.type = type; b.Q.value = q; s.connect(b); const t = this.env(b, vol, dur, when, pan, attack); b.frequency.setValueAtTime(f, t); b.frequency.exponentialRampToValueAtTime(Math.max(30, to), t + dur); s.start(t, Math.random()); s.stop(t + dur + 0.03); },
  // gibberish: a buzzing throat through two mouth shapes per syllable
  voice(text, { pitch = 150, vol = 0.16, pan = 0, when = 0, speed = 1 } = {}) {
    if (!this.ac) return; const ac = this.ac, n = clamp(Math.round(text.length / 4.5), 2, 9), VOW = [[730, 1090], [530, 1840], [390, 1990], [570, 840], [440, 1020]], p = ac.createStereoPanner ? ac.createStereoPanner() : ac.createGain(); if (p.pan) p.pan.value = clamp(pan, -0.8, 0.8); p.connect(this.out); let t = ac.currentTime + when;
    for (let i = 0; i < n; i++) { const d = rand(0.09, 0.17) / speed, [a, b] = pick(VOW), o = ac.createOscillator(), g = ac.createGain(), f = pitch * rand(0.88, 1.18) * (i === n - 1 ? 1.15 : 1); o.type = 'sawtooth'; o.frequency.setValueAtTime(f, t); o.frequency.linearRampToValueAtTime(f * rand(0.8, 1.2), t + d); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.02); g.gain.linearRampToValueAtTime(0.0001, t + d); for (const [q, k] of [[a, 1], [b, 0.6]]) { const e = ac.createBiquadFilter(), h = ac.createGain(); e.type = 'bandpass'; e.frequency.value = q; e.Q.value = 7; h.gain.value = k * 3; o.connect(e).connect(h).connect(g); } g.connect(p); o.start(t); o.stop(t + d + 0.02); t += d * rand(0.95, 1.35); }
  },
  cheer(v = 1) { this.hiss(900, 1500, 1.6, 0.3 * v, { type: 'bandpass', q: 0.8, attack: 0.18 }); this.hiss(2200, 1700, 1.3, 0.12 * v, { type: 'bandpass', q: 1.2, attack: 0.1 }); for (let i = 0; i < 4; i++) this.tone(rand(500, 760), rand(700, 1050), rand(0.25, 0.5), 0.022 * v, { type: 'sawtooth', when: rand(0, 0.5), pan: rand(-0.7, 0.7), attack: 0.05 }); if (Math.random() < 0.6 * v) this.tone(1900, 2900, 0.4, 0.04, { when: 0.35, pan: rand(-0.6, 0.6), attack: 0.03 }); },
  boo(v = 1) { for (let i = 0; i < 5; i++) this.tone(rand(120, 190), rand(85, 120), rand(0.8, 1.3), 0.045 * v, { type: 'sawtooth', when: rand(0, 0.25), pan: rand(-0.7, 0.7), attack: 0.15 }); this.hiss(500, 260, 1.2, 0.16 * v, { type: 'bandpass', q: 1, attack: 0.2 }); },
  cough() { const pan = rand(-0.8, 0.8), f = rand(500, 900); for (let i = 0; i < 3; i++) { this.hiss(f, f * 0.5, 0.12, 0.16, { type: 'bandpass', q: 1.6, when: i * 0.2, pan }); this.tone(170, 95, 0.1, 0.05, { type: 'sawtooth', when: i * 0.2, pan }); } },
  pluck(m, vol, when = 0) { if (this.ac) Music.play(m, this.ac.currentTime + when, vol, this.out, 0.9); },
  racket(who, v, pan, perfect) {
    const o = { pan }; this.hiss(3200, 500, 0.07, 0.4 * v, o); this.tone(210 + 120 * v, 70, 0.12, 0.55 * v, o);
    if (who === 'gertie') { for (const [f, k] of [[390, 1], [1034, 0.6], [1710, 0.4], [2480, 0.25]]) this.tone(f, f * 0.985, 0.5 * k + 0.15, 0.13 * k * v, { ...o, type: 'triangle' }); }
    else if (who === 'hank') { for (const [i, m] of (v > 0.7 ? [55, 59, 62, 67] : [62, 67]).entries()) this.pluck(m + (perfect ? 5 : 0), 0.5 * v, i * 0.022); }
    else if (who === 'twins') { this.tone(620, 560, 0.55, 0.22 * v, { ...o, type: 'sine' }); this.tone(1530, 1480, 0.3, 0.1 * v, { ...o, type: 'triangle' }); }
    else { this.hiss(5200, 1400, 0.09, 0.5 * v, { ...o, type: 'bandpass', q: 1 }); this.tone(900, 300, 0.05, 0.14 * v, { ...o, type: 'square' }); }
    if (perfect) { this.tone(880, 1760, 0.14, 0.12, { type: 'triangle', when: 0.02 }); this.tone(1320, 2640, 0.18, 0.08, { type: 'triangle', when: 0.07 }); }
  },
  pan: (p) => clamp(p[0] / 9, -0.7, 0.7),
  handle(name, a, b, c, d) {
    if (!this.ac) return; const far = a && a.id === 1 ? 0.75 : 1;
    switch (name) {
      case 'hit': { const v = (0.4 + 0.6 * c.pow) * far; this.racket(a.who, c.drop ? 0.3 : v, this.pan(a.p), c.perfect); if (c.turbo) { this.hiss(700, 5200, 0.55, 0.4, { type: 'bandpass', q: 1.4, attack: 0.03 }); this.tone(160, 640, 0.4, 0.16, { type: 'sawtooth' }); } if (c.shaken) this.tone(700, 240, 0.4, 0.14, { type: 'triangle' }); if (c.pow > 0.6) this.voice('HA', { pitch: a.who === 'gertie' ? 95 : a.who === 'spitney' ? 260 : 140, vol: 0.12 * far, pan: this.pan(a.p) }); break; }
      case 'whiff': this.hiss(500, 2400, 0.22, 0.24, { type: 'bandpass', q: 1.5, pan: this.pan(a.p), attack: 0.06 }); break;
      case 'bounce': this.tone(150, 80, 0.09, 0.3, { pan: this.pan(a.p) }); this.hiss(1300, 300, 0.1, 0.2, { pan: this.pan(a.p) }); if (a.kind === 'drunk') this.tone(420, 260, 0.2, 0.09, { type: 'triangle' }); break;
      case 'net': for (let i = 0; i < 5; i++) this.tone(480 - i * 40, 420 - i * 40, 0.3, 0.12 / (i + 1), { type: 'sawtooth', when: i * 0.07 }); this.hiss(4200, 900, 0.9, 0.2, { type: 'bandpass', q: 3, when: 0.12 }); break;
      case 'boom': this.hiss(2600, 60, 1.3, 0.85); this.tone(120, 24, 0.9, 0.8); this.hiss(500, 90, 2, 0.4, { when: 0.1, attack: 0.1 }); break;
      case 'dive': this.tone(300, 620, 0.2, 0.08, { type: 'triangle' }); break;
      case 'down': this.tone(130, 45, 0.2, 0.6); this.hiss(700, 180, 0.28, 0.4); break;
      case 'slip': this.tone(520, 1500, 0.2, 0.13, { type: 'triangle' }); this.tone(1500, 260, 0.36, 0.13, { type: 'triangle', when: 0.2 }); this.hiss(900, 200, 0.2, 0.5, { when: 0.46 }); break;
      case 'splat': this.hiss(1100, 180, 0.25, 0.6); this.tone(260, 70, 0.18, 0.3); break;
      case 'ouch': this.voice('OUCH OUCH', { pitch: 300, vol: 0.26, speed: 1.3 }); for (let i = 0; i < 3; i++) this.tone(900 + i * 220, 700, 0.12, 0.06, { type: 'sawtooth', when: i * 0.05 }); break;
      case 'stagger': this.tone(240, 900, 0.3, 0.12, { type: 'triangle' }); this.hiss(500, 1600, 0.45, 0.3, { type: 'bandpass' }); break;
      case 'jump': this.tone(180, 720, 0.4, 0.14, { type: 'triangle' }); break;
      case 'quake': this.tone(90, 22, 0.8, 1); this.hiss(400, 60, 0.9, 0.8); break;
      case 'crate': this.tone(1200, 480, 0.6, 0.05, { type: 'triangle' }); break;
      case 'open': this.hiss(2400, 400, 0.22, 0.6); this.tone(500, 1400, 0.22, 0.14, { type: 'square' }); this.tone(760, 1900, 0.24, 0.1, { type: 'square', when: 0.08 }); break;
      case 'cratelost': this.hiss(1800, 400, 0.2, 0.3); this.tone(420, 160, 0.3, 0.08, { type: 'triangle' }); break;
      case 'rage': for (let i = 0; i < 3; i++) this.tone(440 * 1.26 ** i, 445 * 1.26 ** i, 0.16, 0.08, { type: 'square', when: i * 0.07 }); break;
      case 'arm': this.tone(220, 880, 0.35, 0.12, { type: 'sawtooth' }); break;
      case 'special': this.tone(330, 1320, 0.3, 0.12, { type: 'square' }); break;
      case 'split': this.tone(600, 1200, 0.1, 0.14, { type: 'square' }); this.tone(600, 1500, 0.1, 0.14, { type: 'square', when: 0.1 }); break;
      case 'cramp': this.tone(300, 140, 0.35, 0.08, { type: 'sawtooth' }); break;
      case 'crowdhit': this.tone(700, 180, 0.12, 0.4); this.voice('OW', { pitch: 260, vol: 0.2, when: 0.06 }); break;
      case 'point': if (d && d.match) break; if (b === 'net' || b === 'out') this.boo(0.8); else this.cheer(b === 'boom' ? 1.2 : 0.8); break;
      case 'match': this.cheer(1.6); this.cheer(1.2); break;
    }
  },
  // what goes on by itself: coughing, a burning fuse
  step(dt) { if (!this.ac || this.ac.state !== 'running') return; if (Math.random() < dt * 0.13) this.cough(); const b = Game.balls.find((q) => q.kind === 'bomb' && !q.dead); if (b) { this.fuse = (this.fuse || 0) - dt; if (this.fuse <= 0) { this.fuse = clamp(b.fuse * 0.12, 0.06, 0.45); this.tone(1500, 1300, 0.04, 0.16, { type: 'square' }); this.hiss(6000, 3000, 0.05, 0.1); } } Music.step(); }
};

// a surf band that only knows the desert: twang, bass, drums. One bar is 16 steps
const TUNE = {
  bpm: 152, bars: ['Em', 'Em', 'G', 'D', 'Em', 'Em', 'C', 'B', 'Am', 'Am', 'Em', 'Em', 'C', 'D', 'Em', 'B'],
  root: { Em: 40, G: 43, D: 38, C: 36, B: 35, Am: 45 },
  lead: ['4.4.7.4.9.7.4.2.', '4.4.7.4.b...9...', '7.7.b.7.c.b.7.4.', '6.6.9.6.b...9...', '4.4.7.4.9.7.4.2.', '4.4.7.4.b...e...', 'c.c.g.c.e.c.9.7.', 'b...b.b.9.8.6.3.', '9...c...9.7.4...', '9.c.e.c.9.......', '4...7...4.2.0...', '4.7.9.b.7.......', 'c.c.b.9.7...4...', '6.6.9.6.b.9.6.2.', '4.4.7.4.b.b.e...', 'b.b.b.b.b.a.9.8.'],
  drum: ['x..xs..x.x.xs...', 'x..xs..x.x.xs.ss']
};
const Music = {
  on: store.get('music', true), next: 0, i: 0, bank: {}, hot: 0,
  init() { this.gain = Snd.ac.createGain(); this.gain.gain.value = this.on ? 0.34 : 0; this.gain.connect(Snd.out); },
  toggle() { this.on = !this.on; store.set('music', this.on); if (Snd.ac) this.gain.gain.value = this.on ? 0.34 : 0; },
  // one plucked string: a burst of noise going round in a loop that softens it
  string(m) { if (this.bank[m]) return this.bank[m]; const ac = Snd.ac, R = 22050, f = 440 * 2 ** ((m - 69) / 12), n = Math.round(R / f), len_ = Math.round(R * 1.1), b = ac.createBuffer(1, len_, R), d = b.getChannelData(0), r = new Float32Array(n), q = mulberry(m); for (let i = 0; i < n; i++) r[i] = (q() * 2 - 1) * (i < n * 0.5 ? 1 : 0.6); let last = 0; for (let i = 0; i < len_; i++) { const k = i % n, v = r[k]; r[k] = (v * 0.62 + last * 0.38) * 0.9965; last = v; d[i] = v * Math.min(1, (len_ - i) / 2000) * 0.7; } return (this.bank[m] = b); },
  play(m, t, vol, to = this.gain, dur = 1) { const ac = Snd.ac, s = ac.createBufferSource(), g = ac.createGain(); s.buffer = this.string(m); s.playbackRate.value = 1; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur); s.connect(g).connect(to); s.start(t); s.stop(t + dur + 0.02); },
  drum(kind, t) { const ac = Snd.ac, g = ac.createGain(); g.connect(this.gain); if (kind === 'x') { const o = ac.createOscillator(); o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12); g.gain.setValueAtTime(0.7, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.18); o.connect(g); o.start(t); o.stop(t + 0.2); return; } const s = ac.createBufferSource(), f = ac.createBiquadFilter(); s.buffer = Snd.noise; f.type = kind === 's' ? 'bandpass' : 'highpass'; f.frequency.value = kind === 's' ? 1700 : 7000; f.Q.value = 0.6; g.gain.setValueAtTime(kind === 's' ? 0.5 : 0.1, t); g.gain.exponentialRampToValueAtTime(0.001, t + (kind === 's' ? 0.16 : 0.045)); s.connect(f).connect(g); s.start(t, Math.random()); s.stop(t + 0.2); },
  // hot 0: bass and hats; 1: drums; 2: the guitar as well
  step() {
    if (!this.on) return; const ac = Snd.ac, st = 60 / TUNE.bpm / 4; if (this.next < ac.currentTime - 0.3) this.next = ac.currentTime + 0.05; const g = Game.phase === 'menu' || Game.demo ? 2 : Game.phase === 'rally' ? (Game.rally > 8 ? 2 : 1) : Game.phase === 'over' ? 2 : 1;
    while (this.next < ac.currentTime + 0.12) {
      const bar = (this.i >> 4) % 16, s = this.i % 16, t = this.next, root = TUNE.root[TUNE.bars[bar]], b = [0, -1, -1, 0, -1, -1, 7, -1, 0, -1, -1, 0, -1, -1, 7, 10][s]; if (b >= 0) this.play(root + b - (root > 42 ? 12 : 0), t, 0.85, this.gain, 0.32); if (s % 2 === 0) this.drum('h', t);
      if (g > 0) { const d = TUNE.drum[bar % 4 === 3 ? 1 : 0][s]; if (d !== '.') this.drum(d, t); } if (g > 1 || (bar & 4) === 0) { const n = TUNE.lead[bar][s]; if (n !== '.') { const m = 60 + parseInt(n, 16); this.play(m, t, g > 1 ? 0.55 : 0.28, this.gain, 0.5); if (g > 1) this.play(m, t + 0.09, 0.16, this.gain, 0.4); } }
      this.next += st; this.i++;
    }
  }
};
