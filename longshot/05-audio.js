'use strict';
// ============================================================
// LONGSHOT - sound, all synthesized with Web Audio
// The shot is close and dry, its echo comes back from the ruins. The sound of
// the hit arrives late, as it does over 400 metres (shortened: see ECHO).
// ============================================================
const ECHO = 0.45;     // share of the true travel time of sound that the player waits for
const Snd = {
  ac: null, muted: store.get('muted', false), last: {},
  init() {
    if (this.ac) { if (this.ac.state === 'suspended') this.ac.resume(); return; }
    try { this.ac = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
    const ac = this.ac, c = ac.createDynamicsCompressor(); c.threshold.value = -12; c.ratio.value = 5; c.attack.value = 0.002; c.release.value = 0.22;
    this.out = ac.createGain(); this.out.gain.value = this.muted ? 0 : 0.85; c.connect(ac.destination);
    // everything but the heartbeat goes through a low-pass that closes while the breath is held
    this.muffle = ac.createBiquadFilter(); this.muffle.type = 'lowpass'; this.muffle.frequency.value = 20000; this.muffle.Q.value = 0.5; this.out.connect(this.muffle).connect(c);
    this.beat = ac.createGain(); this.beat.gain.value = this.out.gain.value; this.beat.connect(c);
    const n = ac.sampleRate * 2; this.noise = ac.createBuffer(1, n, ac.sampleRate); const d = this.noise.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    // wind over the ridge, a low fire far below
    this.windG = this.loop('bandpass', 420, 0.7, 0.05); this.loop('lowpass', 95, 0.6, 0.16);
    Music.init();
  },
  loop(type, f, q, vol) {
    const ac = this.ac, s = ac.createBufferSource(), b = ac.createBiquadFilter(), g = ac.createGain(), l = ac.createOscillator(), lg = ac.createGain();
    s.buffer = this.noise; s.loop = true; b.type = type; b.frequency.value = f; b.Q.value = q; g.gain.value = vol; l.frequency.value = 0.13; lg.gain.value = vol * 0.5; l.connect(lg).connect(g.gain); l.start();
    s.connect(b).connect(g).connect(this.out); s.start(); return g;
  },
  toggle() { this.muted = !this.muted; store.set('muted', this.muted); if (this.ac) this.out.gain.value = this.beat.gain.value = this.muted ? 0 : 0.85; return this.muted; },
  env(node, vol, dur, when, pan, attack, to = this.out) {
    const ac = this.ac, t = ac.currentTime + when, g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    if (pan && ac.createStereoPanner) { const p = ac.createStereoPanner(); p.pan.value = clamp(pan, -0.9, 0.9); node.connect(g).connect(p).connect(to); } else node.connect(g).connect(to);
    return t;
  },
  tone(f, to, dur, vol, { type = 'sine', when = 0, pan = 0, attack = 0.004, to: dest } = {}) {
    if (!this.ac) return; const o = this.ac.createOscillator(); o.type = type; const t = this.env(o, vol, dur, when, pan, attack, dest);
    o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur); o.start(t); o.stop(t + dur + 0.03);
  },
  hiss(f, to, dur, vol, { type = 'lowpass', q = 0.7, when = 0, pan = 0, attack = 0.002 } = {}) {
    if (!this.ac) return; const s = this.ac.createBufferSource(), b = this.ac.createBiquadFilter(); s.buffer = this.noise; b.type = type; b.Q.value = q; s.connect(b); const t = this.env(b, vol, dur, when, pan, attack);
    b.frequency.setValueAtTime(f, t); b.frequency.exponentialRampToValueAtTime(Math.max(30, to), t + dur); s.start(t, Math.random()); s.stop(t + dur + 0.03);
  },
  click(f, when, vol = 0.12) { this.hiss(f, f * 0.6, 0.045, vol, { type: 'bandpass', q: 4, when }); this.tone(f * 0.5, f * 0.3, 0.03, vol * 0.4, { type: 'square', when }); },
  pan(p) { return clamp(turn(Math.atan2(p[0], p[1]) - Game.yaw) * 1.4, -0.9, 0.9); },
  // each kind has its own voice: the call when it sets off, and the one it dies with
  voice(m, dies, when, pan, v) {
    const o = { when, pan };
    // machines: the engine starts and dies; whoever rides the bike shouts like a husk
    if (m.vehicle) { const lo = m.kind === 'tank' ? 34 : 70; this.tone(dies ? lo * 2 : lo, dies ? lo * 0.6 : lo * 2.2, dies ? 0.8 : 1.3, 0.3 * v, { ...o, type: 'sawtooth', attack: dies ? 0.01 : 0.3 }); this.hiss(lo * 9, lo * (dies ? 3 : 14), dies ? 0.7 : 1.3, 0.25 * v, { ...o, type: 'bandpass', q: 2, attack: 0.1 }); if (m.kind === 'tank') return; }
    if (m.kind === 'runner') { this.tone(dies ? 900 : 380, dies ? 220 : 980, dies ? 0.35 : 0.22, 0.16 * v, { ...o, type: 'square' }); if (!dies) this.tone(520, 1100, 0.2, 0.12 * v, { when: when + 0.24, pan, type: 'square' }); }
    else if (m.kind === 'brute') { this.tone(dies ? 82 : 58, dies ? 26 : 74, 1.2, 0.4 * v, { ...o, type: 'sawtooth', attack: dies ? 0.02 : 0.25 }); this.hiss(320, 90, 1.1, 0.35 * v, { ...o, attack: 0.15 }); }
    else if (m.kind === 'spitter') { for (let i = 0; i < (dies ? 5 : 3); i++) this.hiss(dies ? 1400 - i * 200 : 500 + i * 260, 180, 0.14, 0.3 * v, { type: 'bandpass', q: 6, when: when + i * 0.11, pan }); if (dies) this.tone(320, 70, 0.5, 0.12 * v, o); }
    else { this.tone(dies ? 170 : 92, dies ? 48 : 128, dies ? 0.45 : 0.7, 0.22 * v, { ...o, type: 'sawtooth', attack: dies ? 0.01 : 0.18 }); this.hiss(700, 300, 0.4, 0.14 * v, { ...o, type: 'bandpass', q: 3 }); }
  },
  handle(name, a, b) {
    if (!this.ac) return;
    const late = (p) => len(sub(p, City.eye)) / 343 * ECHO, vol = (p) => clamp(1.25 - len(sub(p, City.eye)) / 750, 0.25, 1);
    switch (name) {
      case 'shot': if (a === MACHINE) { this.hiss(5200, 500, 0.09, 0.62); this.tone(170, 60, 0.1, 0.6); if (Game.ammo % 4 === 0) this.hiss(800, 140, 0.5, 0.12, { when: 0.3, pan: rand(-0.6, 0.6), attack: 0.05 }); break; }
        if (a === ROCKET) { this.hiss(3000, 160, 0.5, 1); this.tone(120, 30, 0.4, 0.9); this.hiss(900, 350, 1.8, 0.35, { type: 'bandpass', when: 0.08, attack: 0.05 }); break; }
        this.hiss(7000, 300, 0.24, 1.1); this.hiss(1300, 90, 0.5, 0.9); this.tone(150, 34, 0.32, 1); for (const [w, v, p] of [[0.36, 0.2, -0.6], [0.72, 0.13, 0.7], [1.2, 0.08, -0.2], [1.8, 0.045, 0.4]]) this.hiss(700, 110, 0.9, v, { when: w, pan: p, attack: 0.07 }); if (Gear.semi <= 0) { this.click(1800, 0.42); this.click(1250, 0.62); this.click(2100, 0.95, 0.16); } break;
      case 'empty': this.click(2400, 0); break;
      case 'swap': this.click(900, 0.02); this.hiss(700, 1500, 0.22, 0.09, { type: 'bandpass', when: 0.1 }); this.click(1600, 0.42); break;
      case 'hot': this.hiss(6000, 3000, 1.6, 0.16, { type: 'highpass', attack: 0.05 }); break;
      case 'boom': { const v = clamp(1.4 - len(sub(a, City.eye)) / 700, 0.35, 1.2), w = late(a), p = this.pan(a); this.hiss(2600, 60, 1.1, v, { when: w, pan: p }); this.tone(82, 22, 0.9, v, { when: w, pan: p }); this.hiss(420, 60, 2.2, 0.35 * v, { when: w + 0.15, pan: p, attack: 0.1 }); break; }
      case 'cannon': { const w = late(a.p); this.hiss(1800, 70, 0.7, 0.8, { when: w, pan: this.pan(a.p) }); this.tone(95, 28, 0.6, 0.8, { when: w, pan: this.pan(a.p) }); this.tone(1500, 420, SPIT_T, 0.09, { attack: 1.6, pan: this.pan(a.p) }); break; }
      case 'shell': this.hiss(3000, 70, 1, 1.1); this.tone(90, 24, 0.7, 1); break;
      case 'drop': this.tone(392, 392, 0.3, 0.08, { type: 'triangle' }); this.tone(523, 523, 0.3, 0.08, { type: 'triangle', when: 0.16 }); this.tone(659, 659, 0.7, 0.08, { type: 'triangle', when: 0.32 }); break;
      case 'crate': this.hiss(1500, 300, 0.25, 0.35); this.tone(523, 523, 0.25, 0.1, { type: 'triangle', when: 0.1 }); this.tone(784, 784, 0.6, 0.1, { type: 'triangle', when: 0.24 }); break;
      case 'roll': this.hiss(500, 160, 2.2, 0.3, { type: 'bandpass', q: 2 }); for (let i = 0; i < 6; i++) this.tone(180, 90, 0.12, 0.2, { type: 'triangle', when: 0.12 + i * 0.27 + rand(0, 0.08) }); break;
      case 'reload': if (a === ROCKET) { this.click(700, 0.3, 0.16); this.hiss(500, 900, 0.5, 0.1, { type: 'bandpass', when: 2.4 }); this.click(600, 4.3, 0.24); this.click(1500, 4.9, 0.18); break; }
        if (a === MACHINE) { this.click(800, 0.3, 0.2); this.click(1200, 1.3, 0.14); for (let i = 0; i < 5; i++) this.click(2600, 2.2 + i * 0.09, 0.07); this.click(700, 3.3, 0.22); this.click(1300, 3.9, 0.22); break; }
        this.click(1100, 0.15); this.click(800, 0.55, 0.16); this.click(1000, 1.5, 0.2); this.click(1900, 2.15, 0.16); this.click(1500, 2.4, 0.16); break;
      case 'raise': this.hiss(900, 2200, 0.13, 0.07, { type: 'bandpass' }); break;
      case 'lower': this.hiss(1800, 700, 0.13, 0.06, { type: 'bandpass' }); break;
      case 'zoom': this.click(3000, 0, 0.05); break;
      case 'duck': this.hiss(500, 220, 0.2, 0.14); break;
      case 'winded': this.hiss(700, 1300, 0.45, 0.16, { type: 'bandpass', attack: 0.15 }); this.hiss(1100, 500, 0.5, 0.13, { type: 'bandpass', when: 0.55, attack: 0.15 }); break;
      case 'hit': { const w = late(a.p), p = this.pan(a.p), v = vol(a.p); if (/plate|armor|metal|vent|fuel/.test(a.zone)) { this.tone(1900, 1500, 0.35, 0.18 * v, { type: 'triangle', when: w, pan: p }); this.tone(2870, 2500, 0.22, 0.1 * v, { when: w, pan: p }); } else { this.hiss(900, 140, 0.16, 0.5 * v, { when: w, pan: p }); this.tone(110, 48, 0.14, 0.45 * v, { when: w, pan: p }); } break; }
      case 'wake': if (this.ac.currentTime > (this.last.wake || 0)) { this.last.wake = this.ac.currentTime + 0.35; this.voice(a, false, late(a.p), this.pan(a.p), vol(a.p) * 0.7); } break;
      case 'kill': this.voice(a, true, late(a.p) + 0.06, this.pan(a.p), vol(a.p)); if (b.zone === 'head') { this.tone(1320, 1310, 0.35, 0.09, { when: 0.05 }); this.tone(1980, 1970, 0.3, 0.05, { when: 0.05 }); } break;
      case 'impact': if (b === MACHINE && Math.random() < 0.5) break; this.hiss(2600, 400, 0.16, 0.2 * vol(a.p), { when: late(a.p), pan: this.pan(a.p) }); break;
      case 'blast': this.hiss(1100, 60, 0.9, 0.7 * vol(a), { when: late(a), pan: this.pan(a) }); this.tone(90, 28, 0.6, 0.6 * vol(a), { when: late(a), pan: this.pan(a) }); break;
      case 'shotdown': this.hiss(1800, 200, 0.4, 0.4); break;
      case 'spit': this.tone(1150, 300, SPIT_T, 0.1, { pan: this.pan(a.p), attack: 1.4 }); this.hiss(400, 90, 0.4, 0.3, { when: 0.1, pan: this.pan(a.p) }); break;
      case 'splash': this.hiss(1500, 90, 0.7, 0.8); this.tone(100, 30, 0.4, 0.7); this.hiss(5000, 2500, 1.5, 0.08, { type: 'highpass', when: 0.1 }); break;
      case 'hurt': this.tone(190, 70, 0.3, 0.4, { type: 'sawtooth' }); this.hiss(500, 120, 0.3, 0.5); break;
      case 'wave': this.tone(98, 92, 1.8, 0.2, { type: 'sawtooth', attack: 0.5 }); this.tone(147, 139, 1.8, 0.13, { type: 'sawtooth', attack: 0.7 }); break;
      case 'clear': this.tone(262, 262, 0.5, 0.09, { type: 'triangle' }); this.tone(392, 392, 0.8, 0.09, { type: 'triangle', when: 0.18 }); break;
      case 'over': this.tone(110, 40, 2.4, 0.4, { type: 'sawtooth', attack: 0.05 }); break;
    }
  },
  // sounds that follow the state: heart, growls of whatever climbs the ridge, wind
  step(t) {
    if (!this.ac || t - (this.last.step || 0) < 0.1) return; this.last.step = t;
    if (this.windG) this.windG.gain.setTargetAtTime(0.035 + Math.abs(Game.wind) * 0.008, this.ac.currentTime, 0.4);
    const held = Game.aimed() && Game.holding && Game.winded <= 0;
    if (held !== this.muffled) { this.muffled = held; this.muffle.frequency.setTargetAtTime(held ? 420 : 20000, this.ac.currentTime, 0.07); }
    if (held && t > (this.last.heart || 0)) { this.last.heart = t + 0.95; this.tone(62, 40, 0.13, 0.4, { to: this.beat }); this.tone(56, 36, 0.13, 0.28, { when: 0.2, to: this.beat }); }
    // on the climb: boots on rock and what they kick loose, from the side they come up
    const up = Horde.list.filter((m) => !m.dead && m.state === 'march' && !m.vehicle && m.p[1] < 135);
    Music.step(up.length);
    if (up.length && t > (this.last.foot || 0)) {
      this.last.foot = t + rand(0.5, 0.9) / Math.min(4, up.length);
      const m = pick(up), heavy = m.kind === 'brute', near = clamp(1.15 - m.p[1] / 135, 0.15, 1), pan = this.pan(m.p);
      this.hiss(heavy ? 420 : 900, 120, heavy ? 0.16 : 0.09, near * (heavy ? 0.45 : 0.22), { pan });
      if (Math.random() < 0.25) for (let i = 0, w = 0.08; i < 4; i++, w += rand(0.04, 0.12)) this.hiss(rand(1400, 3200), 500, 0.05, near * 0.12, { type: 'bandpass', q: 2, when: w, pan });
    }
    if (t > (this.last.growl || 0)) {
      const c = Horde.list.filter((m) => !m.dead && m.state === 'march' && m.p[1] < (m.vehicle ? 300 : 135)); this.last.growl = t + rand(0.7, 1.8); if (!c.length) return;
      const m = pick(c); if (m.vehicle) { const lo = m.kind === 'tank' ? 38 : 88, q = clamp(1.2 - m.p[1] / 160, 0.2, 1) * 0.3; this.tone(lo, lo * 1.15, 1.5, q, { type: 'sawtooth', pan: this.pan(m.p), attack: 0.3 }); this.hiss(lo * 6, lo * 5, 1.5, q * 0.8, { type: 'bandpass', q: 2, pan: this.pan(m.p), attack: 0.3 }); return; }
      const f = m.kind === 'brute' ? 55 : m.kind === 'runner' ? 130 : 85, v = clamp(1.2 - m.p[1] / 135, 0.15, 1) * 0.3;
      this.tone(f * rand(0.9, 1.2), f * 0.6, rand(0.4, 0.8), v, { type: 'sawtooth', pan: this.pan(m.p), attack: 0.09 }); this.hiss(f * 7, f * 4, 0.5, v * 0.7, { type: 'bandpass', q: 3, pan: this.pan(m.p), attack: 0.1 });
    }
  }
};
// Music: a quiet pad under the wind. The more of them are on the climb, the more voices join
const Music = {
  on: store.get('music', true), g: null, voices: [], level: 0,
  init() {
    const ac = Snd.ac;
    this.g = ac.createGain(); this.g.gain.value = this.on ? 1 : 0; this.f = ac.createBiquadFilter(); this.f.type = 'lowpass'; this.f.frequency.value = 420; this.f.connect(this.g).connect(Snd.out);
    // D, A, F, the D above and the E flat that rubs against it; each voice two oscillators apart
    this.voices = [[73.4, 0.04], [110, 0.028], [174.6, 0.022], [293.7, 0.016], [311.1, 0.014]].map(([hz, vol], i) => {
      const g = ac.createGain(); g.gain.value = 0; g.connect(this.f);
      for (const side of [-1, 1]) { const o = ac.createOscillator(); o.type = i < 3 ? 'sawtooth' : 'triangle'; o.frequency.value = hz; o.detune.value = side * (4 + i * 2); o.connect(g); o.start(); }
      return { g, vol };
    });
  },
  // how many voices: one while you wait, one more for every two climbers
  step(climbers) {
    this.level = Game.state === 'play' ? 1 + Math.min(4, Math.ceil(climbers / 2)) : 0;
    if (!this.g) return; const t = Snd.ac.currentTime;
    this.voices.forEach((v, i) => v.g.gain.setTargetAtTime(i < this.level ? v.vol : 0, t, 1.2)); this.f.frequency.setTargetAtTime(420 + 110 * Math.min(10, climbers), t, 1.5);
  },
  toggle() { this.on = !this.on; store.set('music', this.on); if (this.g) this.g.gain.value = this.on ? 1 : 0; return this.on; }
};
Game.listeners.push((n, a, b) => Snd.handle(n, a, b));
