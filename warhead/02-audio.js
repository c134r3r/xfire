'use strict';
// ============================================================
// WARHEAD - audio: synthesized machine sounds, ball roll, music
// Everything is made with Web Audio at run time: solenoid clacks are a
// noise burst plus a low thump, bumpers add a short metal ring, the
// rolling ball is filtered noise that follows ball speed.
// ============================================================
const Snd = {
  ac: null, master: null, sfx: null, music: null, noise: null, muted: false, last: {},
  roll: null, rollGain: null, rollFilter: null,
  init() {
    if (this.ac) { if (this.ac.state === 'suspended') this.ac.resume(); return this.ac; }
    try { this.ac = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return null; }
    const ac = this.ac;
    const comp = ac.createDynamicsCompressor();
    comp.threshold.value = -14; comp.knee.value = 10; comp.ratio.value = 4; comp.attack.value = 0.003; comp.release.value = 0.2;
    this.master = ac.createGain();
    this.master.gain.value = this.muted ? 0 : 0.9;
    this.master.connect(comp).connect(ac.destination);
    this.sfx = ac.createGain(); this.sfx.gain.value = 0.9; this.sfx.connect(this.master);
    this.music = ac.createGain(); this.music.gain.value = MusicToggle.on ? 0.34 : 0; this.music.connect(this.master);
    const len = ac.sampleRate * 2;
    this.noise = ac.createBuffer(1, len, ac.sampleRate);
    const d = this.noise.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    // rolling ball: looped noise through a band filter, gain follows speed
    this.roll = ac.createBufferSource();
    this.roll.buffer = this.noise; this.roll.loop = true;
    this.rollFilter = ac.createBiquadFilter();
    this.rollFilter.type = 'bandpass'; this.rollFilter.frequency.value = 300; this.rollFilter.Q.value = 0.8;
    this.rollGain = ac.createGain(); this.rollGain.gain.value = 0;
    this.roll.connect(this.rollFilter).connect(this.rollGain).connect(this.sfx);
    this.roll.start();
    Music.init();
    return ac;
  },
  toggleMute() {
    this.muted = !this.muted;
    store.set('muted', this.muted);
    if (this.master) this.master.gain.value = this.muted ? 0 : 0.9;
  },
  gate(name, gap) {
    if (!this.ac || this.muted) return false;
    const t = this.ac.currentTime;
    if (this.last[name] && t - this.last[name] < gap) return false;
    this.last[name] = t;
    return true;
  },
  out(vol, pan) {
    const ac = this.ac, g = ac.createGain();
    g.gain.value = vol;
    if (pan && ac.createStereoPanner) { const p = ac.createStereoPanner(); p.pan.value = clamp(pan, -0.9, 0.9); g.connect(p).connect(this.sfx); }
    else g.connect(this.sfx);
    return g;
  },
  tone(freq, dur, { type = 'sine', vol = 0.1, to = 0, when = 0, pan = 0, attack = 0.003 } = {}) {
    const ac = this.ac, t = ac.currentTime + when;
    const o = ac.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (to) o.frequency.exponentialRampToValueAtTime(Math.max(20, to), t + dur);
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(1, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(g).connect(this.out(vol, pan));
    o.start(t); o.stop(t + dur + 0.02);
  },
  hiss(dur, { vol = 0.1, type = 'lowpass', f = 1200, to = 0, q = 0.7, when = 0, pan = 0, attack = 0.002 } = {}) {
    const ac = this.ac, t = ac.currentTime + when;
    const s = ac.createBufferSource();
    s.buffer = this.noise;
    const flt = ac.createBiquadFilter();
    flt.type = type; flt.Q.value = q;
    flt.frequency.setValueAtTime(f, t);
    if (to) flt.frequency.exponentialRampToValueAtTime(Math.max(30, to), t + dur);
    const g = ac.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(1, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(flt).connect(g).connect(this.out(vol, pan));
    s.start(t, Math.random() * 1.5, dur + 0.05);
  },
  // x in table units -> stereo position
  play(name, x, k = 1, arg) {
    if (!this.ac || this.muted) return;
    const fn = SFX[name];
    if (fn) fn(k, x === undefined ? 0 : (x - TW / 2) / (TW / 2) * 0.7, arg);
  },
  setRoll(speed) {
    if (!this.rollGain) return;
    const t = this.ac.currentTime;
    this.rollGain.gain.setTargetAtTime(this.muted ? 0 : clamp(speed / 3200, 0, 1) * 0.16, t, 0.05);
    this.rollFilter.frequency.setTargetAtTime(180 + speed * 0.22, t, 0.05);
  }
};

// solenoid: sharp click + body thump
function solenoid(v, pan, f = 160) {
  Snd.hiss(0.035, { vol: 0.22 * v, type: 'highpass', f: 2600, pan });
  Snd.tone(f, 0.09, { vol: 0.3 * v, to: f * 0.45, pan });
}

const SFX = {
  flip(v, pan) { if (!Snd.gate('flip' + Math.sign(pan), 0.05)) return; solenoid(v, pan, 130); Snd.hiss(0.06, { vol: 0.08 * v, type: 'bandpass', f: 900, q: 2, pan }); },
  flipDown(v, pan) { if (!Snd.gate('fdn' + Math.sign(pan), 0.06)) return; Snd.tone(90, 0.05, { vol: 0.08 * v, to: 60, pan }); },
  bumper(v, pan, id) {
    if (!Snd.gate('bump' + id, 0.03)) return;
    solenoid(v, pan, 110);
    Snd.tone([523, 587, 659][id || 0] * 2, 0.22, { type: 'triangle', vol: 0.06 * v, pan });
    Snd.tone(70, 0.16, { vol: 0.25 * v, to: 40, pan });
  },
  sling(v, pan) { if (!Snd.gate('sling', 0.04)) return; solenoid(v, pan, 150); Snd.hiss(0.08, { vol: 0.1 * v, type: 'bandpass', f: 1500, q: 1.5, pan }); },
  rubber(v, pan) { if (!Snd.gate('rub', 0.04)) return; Snd.tone(220, 0.05, { vol: 0.05 * v, to: 140, pan }); },
  wall(v, pan, mat) {
    if (!Snd.gate('wall', 0.025)) return;
    if (mat === 'plastic') Snd.hiss(0.04, { vol: 0.07 * v, type: 'bandpass', f: 2200, q: 2, pan });
    else { Snd.tone(1900 + Math.random() * 400, 0.05, { type: 'triangle', vol: 0.035 * v, pan }); Snd.hiss(0.03, { vol: 0.06 * v, type: 'highpass', f: 3000, pan }); }
  },
  clack(v, pan) { if (!Snd.gate('clack', 0.05)) return; Snd.tone(2600, 0.04, { type: 'triangle', vol: 0.07 * v, pan }); },
  drop(v, pan) { if (!Snd.gate('drop', 0.04)) return; solenoid(v, pan, 95); Snd.hiss(0.1, { vol: 0.12 * v, type: 'lowpass', f: 700, pan }); },
  dropReset() { solenoid(1, 0, 120); Snd.tone(140, 0.12, { vol: 0.12, to: 90 }); },
  target(v, pan) { if (!Snd.gate('tgt', 0.05)) return; Snd.hiss(0.04, { vol: 0.16 * v, type: 'bandpass', f: 1200, q: 2, pan }); Snd.tone(480, 0.05, { type: 'square', vol: 0.03 * v, pan }); },
  spin(v, pan) { if (!Snd.gate('spin', 0.02)) return; Snd.tone(1700, 0.025, { type: 'square', vol: 0.025, pan }); },
  lane(v, pan) { if (!Snd.gate('lane', 0.06)) return; Snd.tone(880, 0.08, { type: 'square', vol: 0.04, pan }); Snd.tone(1320, 0.08, { type: 'square', vol: 0.03, when: 0.06, pan }); },
  rampIn(v, pan) { if (!Snd.gate('rampIn', 0.2)) return; Snd.hiss(0.5, { vol: 0.12 * v, type: 'bandpass', f: 500, to: 1600, q: 1.2, pan }); },
  rampMade(v) {
    if (!Snd.gate('rampMade', 0.15)) return;
    [659, 784, 988].forEach((f, i) => Snd.tone(f, 0.14, { type: 'square', vol: 0.045, when: i * 0.07 }));
  },
  rampFail() { Snd.tone(330, 0.25, { type: 'sawtooth', vol: 0.035, to: 160 }); },
  saucerIn(v, pan) { Snd.tone(120, 0.18, { vol: 0.3, to: 60, pan }); Snd.hiss(0.08, { vol: 0.1, type: 'lowpass', f: 500, pan }); },
  kick(v, pan) { solenoid(1, pan, 140); },
  plungerPull() { if (!Snd.gate('pull', 0.09)) return; Snd.tone(300 + Math.random() * 80, 0.03, { type: 'square', vol: 0.02, pan: 0.8 }); },
  plunge(v) { Snd.hiss(0.18, { vol: 0.16 * v, type: 'bandpass', f: 700, to: 2600, q: 1, pan: 0.8 }); Snd.tone(110, 0.1, { vol: 0.2, to: 60, pan: 0.8 }); },
  drain() { Snd.tone(160, 0.6, { type: 'sawtooth', vol: 0.08, to: 50 }); Snd.tone(80, 0.5, { vol: 0.25, to: 35 }); },
  ballSave() { [784, 988, 1175].forEach((f, i) => Snd.tone(f, 0.12, { type: 'triangle', vol: 0.08, when: i * 0.08 })); },
  lock() { [392, 523, 659, 784].forEach((f, i) => Snd.tone(f, 0.18, { type: 'square', vol: 0.05, when: i * 0.09 })); Snd.tone(55, 0.6, { vol: 0.3, to: 40 }); },
  jackpot() {
    [523, 659, 784, 1047, 784, 1047, 1319].forEach((f, i) => Snd.tone(f, 0.2, { type: 'square', vol: 0.06, when: i * 0.08 }));
    Snd.tone(65, 1.2, { vol: 0.3, to: 40 });
  },
  superJackpot() {
    for (let i = 0; i < 12; i++) Snd.tone([523, 659, 784, 1047][i % 4] * (i > 7 ? 2 : 1), 0.18, { type: 'sawtooth', vol: 0.045, when: i * 0.07 });
    SFX.boom(1.2);
  },
  multiball() {
    for (let i = 0; i < 6; i++) Snd.tone(440, 0.32, { type: 'sawtooth', vol: 0.05, to: 880, when: i * 0.34 });
    Snd.tone(55, 2, { vol: 0.25, to: 50 });
  },
  servo(v) { if (!Snd.gate('servo', 0.25)) return; Snd.tone(180, 0.22, { type: 'sawtooth', vol: 0.025, to: 240, pan: -0.6 }); },
  cannonLoad() { solenoid(1, -0.6, 100); Snd.tone(200, 0.5, { type: 'sawtooth', vol: 0.04, to: 600, pan: -0.6 }); },
  boom(v = 1) {
    Snd.tone(90, 0.7, { vol: 0.5 * v, to: 30 });
    Snd.hiss(0.9, { vol: 0.35 * v, type: 'lowpass', f: 1800, to: 120 });
    Snd.hiss(0.08, { vol: 0.25 * v, type: 'highpass', f: 2500 });
  },
  directHit() { SFX.boom(0.8); [880, 1175, 1568].forEach((f, i) => Snd.tone(f, 0.16, { type: 'square', vol: 0.05, when: 0.1 + i * 0.07 })); },
  tiltWarn() { Snd.tone(110, 0.35, { type: 'square', vol: 0.08 }); Snd.tone(116, 0.35, { type: 'square', vol: 0.08 }); },
  tilt() { for (let i = 0; i < 3; i++) Snd.tone(98, 0.3, { type: 'square', vol: 0.09, when: i * 0.36 }); },
  knocker() { Snd.tone(60, 0.25, { vol: 0.6, to: 35 }); Snd.hiss(0.05, { vol: 0.4, type: 'lowpass', f: 900 }); },
  skill() { [1047, 1319, 1568, 2093].forEach((f, i) => Snd.tone(f, 0.12, { type: 'triangle', vol: 0.07, when: i * 0.06 })); },
  laneDone() { [659, 880, 1319].forEach((f, i) => Snd.tone(f, 0.14, { type: 'square', vol: 0.05, when: i * 0.06 })); },
  missionStart() { [330, 330, 392, 440].forEach((f, i) => Snd.tone(f, 0.18, { type: 'sawtooth', vol: 0.05, when: i * 0.14 })); },
  missionDone() { [523, 659, 784, 1047, 1319].forEach((f, i) => Snd.tone(f, 0.22, { type: 'square', vol: 0.06, when: i * 0.1 })); SFX.boom(0.6); },
  tick() { Snd.tone(1200, 0.03, { type: 'square', vol: 0.03 }); },
  nudge() { Snd.tone(70, 0.12, { vol: 0.3, to: 45 }); Snd.hiss(0.05, { vol: 0.08, type: 'lowpass', f: 400 }); },
  gate() { if (!Snd.gate('gt', 0.1)) return; Snd.tone(1400, 0.03, { type: 'triangle', vol: 0.03, pan: 0.6 }); },
  start() { [330, 392, 494, 659].forEach((f, i) => Snd.tone(f, 0.16, { type: 'square', vol: 0.05, when: i * 0.1 })); },
  // explosions and specials
  blast(k = 1, pan) {
    if (!Snd.gate('blast', 0.06)) return;
    Snd.tone(70 - k * 6, 0.5 + k * 0.25, { vol: 0.35 + k * 0.1, to: 28, pan });
    Snd.hiss(0.6 + k * 0.3, { vol: 0.22 + k * 0.06, type: 'lowpass', f: 1600, to: 90, pan });
    Snd.hiss(0.05, { vol: 0.2, type: 'highpass', f: 3000, pan });
  },
  alarm() { for (let i = 0; i < 4; i++) { Snd.tone(660, 0.12, { type: 'square', vol: 0.05, when: i * 0.24 }); Snd.tone(880, 0.12, { type: 'square', vol: 0.05, when: i * 0.24 + 0.12 }); } },
  lock(v, pan) { Snd.tone(1900, 0.04, { type: 'square', vol: 0.025, pan }); },
  mg(v, pan) {
    Snd.hiss(0.05, { vol: 0.28, type: 'bandpass', f: 1300, q: 0.7, pan });
    Snd.tone(150, 0.06, { vol: 0.28, to: 55, pan });
  },
  ricochet(v, pan) { if (!Snd.gate('rico', 0.03)) return; Snd.tone(2600 + Math.random() * 900, 0.14, { type: 'triangle', vol: 0.05, to: 1200, pan }); },
  mineArm(v, pan) { Snd.tone(1250, 0.05, { type: 'square', vol: 0.03, pan }); Snd.tone(940, 0.05, { type: 'square', vol: 0.03, when: 0.07, pan }); },
  whistle(v, pan) { Snd.tone(2100, 1.15, { vol: 0.045, to: 420, pan, attack: 0.25 }); }
};

// ============================================================
// Music: a small step sequencer with layers that follow the game
// (attract: pad and slow arp; play: drums and bass; mode / multiball
// add a lead). Scheduled ahead on the audio clock.
// ============================================================
const Music = {
  bpm: 134, step: 0, next: 0, timer: null, mood: 'attract', bus: null,
  init() {
    const ac = Snd.ac;
    this.bus = ac.createBiquadFilter();
    this.bus.type = 'lowpass'; this.bus.frequency.value = 9000;
    this.bus.connect(Snd.music);
    this.next = ac.currentTime + 0.1;
    this.timer = setInterval(() => this.schedule(), 30);
  },
  setMood(m) { this.mood = m; },
  note(n) { return 440 * Math.pow(2, (n - 69) / 12); },
  voice(freq, t, dur, type, vol, cutoff) {
    const ac = Snd.ac;
    const o = ac.createOscillator(), g = ac.createGain(), f = ac.createBiquadFilter();
    o.type = type; o.frequency.value = freq;
    f.type = 'lowpass'; f.frequency.setValueAtTime(cutoff, t); f.frequency.exponentialRampToValueAtTime(Math.max(120, cutoff * 0.25), t + dur);
    g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.006); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    o.connect(f).connect(g).connect(this.bus);
    o.start(t); o.stop(t + dur + 0.02);
  },
  drum(kind, t, vol) {
    const ac = Snd.ac;
    if (kind === 'k') {
      const o = ac.createOscillator(), g = ac.createGain();
      o.frequency.setValueAtTime(130, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.14);
      g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
      o.connect(g).connect(this.bus); o.start(t); o.stop(t + 0.32);
      return;
    }
    const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = Snd.noise;
    f.type = kind === 's' ? 'bandpass' : 'highpass';
    f.frequency.value = kind === 's' ? 1800 : 7000;
    const dur = kind === 's' ? 0.16 : 0.04;
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    s.connect(f).connect(g).connect(this.bus); s.start(t, Math.random(), dur + 0.02);
    if (kind === 's') this.voice(190, t, 0.08, 'triangle', vol * 0.6, 2000);
  },
  schedule() {
    const ac = Snd.ac;
    if (!ac || Snd.muted) { if (ac) this.next = ac.currentTime + 0.05; return; }
    const sp = 60 / this.bpm / 4;
    while (this.next < ac.currentTime + 0.15) {
      this.play(this.step, this.next, sp);
      this.next += sp;
      this.step = (this.step + 1) % 256;
    }
  },
  play(st, t, sp) {
    const m = this.mood;
    if (m === 'off') return;
    const bar = (st >> 4) & 3, s = st & 15;
    const roots = [40, 36, 38, 35];             // E, C, D, B (bass octave)
    const root = roots[bar];
    const chord = [[0, 3, 7], [0, 4, 7], [0, 4, 7], [0, 3, 7]][bar];
    if (m === 'attract') {
      if (s === 0) for (const iv of chord) this.voice(this.note(root + 24 + iv), t, sp * 15, 'triangle', 0.05, 1400);
      if (s % 4 === 2) this.voice(this.note(root + 36 + chord[(s >> 2) % 3]), t, sp * 3, 'square', 0.03, 2400);
      return;
    }
    const busy = m === 'mode' || m === 'multiball';
    // drums
    if (s % 4 === 0) this.drum('k', t, 0.55);
    if (m === 'multiball' && s % 4 === 2 && s > 8) this.drum('k', t, 0.35);
    if (s === 4 || s === 12) this.drum('s', t, 0.32);
    if (s % 2 === 1 || busy) this.drum('h', t, s % 2 ? 0.12 : 0.06);
    // bass: driving eighths with octave jumps
    const bassPat = [0, null, 0, 12, null, 0, 7, null, 10, null, 0, null, 12, null, 7, 5];
    const iv = bassPat[s];
    if (iv !== null) this.voice(this.note(root + iv), t, sp * 1.6, 'sawtooth', 0.12, 900 + (busy ? 900 : 0));
    // lead arps for modes and multiball
    if (busy && s % 2 === 0) {
      const arp = [0, 1, 2, 1, 0, 2, 1, 2][(s >> 1) & 7];
      this.voice(this.note(root + 36 + chord[arp] + (m === 'multiball' && bar === 3 ? 12 : 0)), t, sp * 1.8, 'square', 0.035, 3200);
    }
    if (m === 'multiball' && s === 0) for (const c of chord) this.voice(this.note(root + 24 + c), t, sp * 14, 'sawtooth', 0.025, 2000);
  }
};
