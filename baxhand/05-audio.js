'use strict';
// ============================================================
// BAXHAND - sound
// Recordings (assets/comix/baxhand.sound.js, all CC0, several takes per sound) with a synthesized
// layer under them where a recording lacks punch: the sub bass of an explosion, the thump of a hit,
// the sparkle of a perfect one. Until the recordings are decoded only that layer is heard.
//   fx     what happens on the court: panned, duller and with more echo the further away
//   stands the crowd: murmur by the length of the rally, one reaction at a time, silent when frozen
//   dip    crowd and music together, pushed down for a moment by an explosion
//   room   the echo off the stands
// Whoever speaks does so in a language nobody knows (voice()). Music: a surf tune on plucked strings
// (Karplus-Strong, computed once per note).
// ============================================================
const THROAT = { gertie: ['grunt', 0.76, 95], hank: ['grunt', 1.04, 140], twins: ['effort', 1.02, 170], spitney: ['frog', 0.95, 260] };
const Snd = {
  ac: null, muted: store.get('muted', false), bank: {}, live: 0, loops: {}, tones: [null, null], mood: null, level: -1, wool: false, scrape: [0, 0],
  FIRST: ['pop', 'page', 'ball', 'smash', 'sign', 'pan', 'banjo', 'swat', 'crowd', 'bounce', 'step', 'whoosh', 'grunt', 'effort', 'frog'],
  init() {
    if (this.ac) { if (this.ac.state !== 'running') this.ac.resume(); return; }
    try { this.ac = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
    const ac = this.ac, bus = (to, v = 1) => { const g = ac.createGain(); g.gain.value = v; g.connect(to); return g; }, c = ac.createDynamicsCompressor(); c.threshold.value = -9; c.knee.value = 9; c.ratio.value = 12; c.attack.value = 0.002; c.release.value = 0.16; c.connect(ac.destination); this.lim = c;
    this.out = bus(c, this.muted ? 0 : 0.92); this.fx = bus(this.out); this.dip = bus(this.out); this.stands = bus(this.dip);
    const n = ac.sampleRate * 2; this.noise = ac.createBuffer(1, n, ac.sampleRate); const d = this.noise.getChannelData(0); for (let i = 0; i < n; i++) d[i] = Math.random() * 2 - 1;
    // three slaps from the stands (10 to 20 m away), then a short tail that gets duller
    const R = ac.sampleRate, len_ = Math.round(R * 0.9), ir = ac.createBuffer(2, len_, R), q = mulberry(5); for (let ch = 0; ch < 2; ch++) { const x = ir.getChannelData(ch); let lp = 0; for (let i = 0; i < len_; i++) { const t = i / R; lp += (q() * 2 - 1 - lp) * Math.max(0.12, 0.7 - t * 1.4); x[i] = t < 0.05 ? 0 : lp * 0.34 * Math.exp(-(t - 0.05) / 0.13); } for (const [t, v] of ch ? [[0.061, 0.5], [0.094, 0.3], [0.127, 0.26]] : [[0.054, 0.5], [0.083, 0.36], [0.139, 0.2]]) for (let k = 0; k < 90; k++) x[Math.round(t * R) + k] += v * (q() * 2 - 1) * Math.exp(-k / 22); }
    this.room = ac.createConvolver(); this.room.normalize = false; this.room.buffer = ir; this.room.connect(bus(this.out, 0.5)); Music.init();
    if (window.BAXHAND_SOUNDS) this.load(); else addEventListener('load', () => this.load(), { once: true });
  },
  // one after the other, the ones needed first, so that no frame has to wait for it
  async load() {
    const B = window.BAXHAND_SOUNDS; if (!B || this.names) return; this.names = Object.keys(B); this.failed = 0;
    for (const n of new Set([...this.FIRST, ...this.names])) { if (!B[n]) continue; const g = { takes: [], loop: B[n].loop, last: -1 }; for (const d of B[n].takes) try { const s = atob(d), u = new Uint8Array(s.length); for (let i = 0; i < u.length; i++) u[i] = s.charCodeAt(i); g.takes.push(await new Promise((ok, no) => { const p = this.ac.decodeAudioData(u.buffer, ok, no); if (p && p.catch) p.catch(no); })); } catch { this.failed++; } if (g.takes.length) this.bank[n] = g; }
    this.ready = true; window.BAXHAND_SOUNDS = null;
  },
  toggle() { this.muted = !this.muted; store.set('muted', this.muted); if (this.ac) this.out.gain.setTargetAtTime(this.muted ? 0 : 0.92, this.ac.currentTime, 0.01); return this.muted; },

  // ---------- tools ----------
  // where on the court: how loud, how dull, how much echo. The camera stands behind the near player
  at(p, vol = 1) { const k = clamp((p[1] + 12) / 25, 0, 1); return { vol: vol * (1 - 0.45 * k), pan: clamp(p[0] / 8 * (1 - 0.35 * k), -0.75, 0.75), lp: 19000 * 0.3 ** k, air: 0.1 + 0.26 * k }; },
  route(node, { pan = 0, lp = 0, air = 0, to = this.fx }) { const ac = this.ac; let e = node; if (lp && lp < 17000) { const f = ac.createBiquadFilter(); f.type = 'lowpass'; f.Q.value = 0.3; f.frequency.value = lp; e.connect(f); e = f; } if (pan && ac.createStereoPanner) { const s = ac.createStereoPanner(); s.pan.value = clamp(pan, -1, 1); e.connect(s); e = s; } e.connect(to); if (air) { const a = ac.createGain(); a.gain.value = air; e.connect(a).connect(this.room); } },
  // one take of a group, never the same one twice in a row, never at quite the same pitch
  play(name, { vol = 1, rate = 1, jit = 0.04, when = 0, take = -1, from = 0, dur = 0, attack = 0, ...place } = {}) {
    const g = this.bank[name]; if (!g || !this.ac || this.live > 44 || !(vol > 0.004)) return null; const ac = this.ac, n = g.takes.length, t = ac.currentTime + when; let i = take; if (i < 0) { i = Math.random() * n | 0; if (n > 1 && i === g.last) i = (i + 1) % n; } g.last = i;
    const s = ac.createBufferSource(), v = ac.createGain(), r = rate * rand(1 - jit, 1 + jit); s.buffer = g.takes[i % n]; s.playbackRate.value = r; if (attack) { v.gain.setValueAtTime(0, t); v.gain.linearRampToValueAtTime(vol, t + attack); } else v.gain.setValueAtTime(vol, t); s.connect(v); this.route(v, place); s.start(t, from); this.live++; s.onended = () => { this.live--; v.disconnect(); };
    if (dur) { v.gain.setTargetAtTime(0, t + dur * 0.7, dur * 0.12); s.stop(t + dur * 1.4); } return { s, v };
  },
  stop(h, tau = 0.04) { if (h) { const t = this.ac.currentTime; h.v.gain.cancelScheduledValues(t); h.v.gain.setTargetAtTime(0, t, tau); try { h.s.stop(t + tau * 6); } catch { /* it has ended already */ } } },
  // a sound that goes on as long as "on" is true; volume, pitch and place may change all the time
  loop(key, name, on, { vol = 1, rate = 1, pan = 0, to = this.fx, tau = 0.12 } = {}) {
    const ac = this.ac, t = ac.currentTime; let l = this.loops[key]; if (!on) { if (l) { this.stop(l, 0.08); delete this.loops[key]; } return; } const g = this.bank[name]; if (!g) return;
    if (!l) { l = this.loops[key] = { s: ac.createBufferSource(), v: ac.createGain(), p: ac.createStereoPanner ? ac.createStereoPanner() : ac.createGain(), was: '' }; const b = g.takes[0], [a, z] = g.loop || [0, b.duration]; Object.assign(l.s, { buffer: b, loop: true, loopStart: a, loopEnd: Math.min(z, b.duration) }); l.v.gain.value = 0; l.s.connect(l.v).connect(l.p).connect(to); l.s.start(t, rand(a, z)); }
    const now = [vol.toFixed(2), rate.toFixed(2), pan.toFixed(1)].join(); if (now === l.was) return; l.was = now; l.v.gain.setTargetAtTime(vol, t, tau); l.s.playbackRate.setTargetAtTime(rate, t, 0.05); if (l.p.pan) l.p.pan.setTargetAtTime(pan, t, 0.05);
  },
  env(node, vol, dur, when, place, attack) { const ac = this.ac, t = ac.currentTime + when, g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + attack); g.gain.exponentialRampToValueAtTime(0.0001, t + dur); node.connect(g); this.route(g, place); return t; },
  tone(f, to_, dur, vol, { type = 'sine', when = 0, attack = 0.004, ...place } = {}) { if (!this.ac) return; const o = this.ac.createOscillator(); o.type = type; const t = this.env(o, vol, dur, when, place, attack); o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(Math.max(20, to_), t + dur); o.start(t); o.stop(t + dur + 0.03); },
  hiss(f, to_, dur, vol, { type = 'lowpass', q = 0.7, when = 0, attack = 0.002, ...place } = {}) { if (!this.ac) return; const s = this.ac.createBufferSource(), b = this.ac.createBiquadFilter(); s.buffer = this.noise; b.type = type; b.Q.value = q; s.connect(b); const t = this.env(b, vol, dur, when, place, attack); b.frequency.setValueAtTime(f, t); b.frequency.exponentialRampToValueAtTime(Math.max(30, to_), t + dur); s.start(t, Math.random()); s.stop(t + dur + 0.03); },
  // crowd and music step back for a moment
  duck(to, hold, back) { const g = this.dip.gain, t = this.ac.currentTime; g.cancelScheduledValues(t); g.setTargetAtTime(to, t, 0.012); g.setTargetAtTime(1, t + hold, back); },
  // gibberish: a buzzing throat through three mouth shapes that glide from vowel to vowel, with a consonant here and there
  voice(text, { pitch = 150, vol = 0.16, pan = 0, when = 0, speed = 1, horn = false, to = this.fx, air = 0.14 } = {}) {
    if (!this.ac) return; const ac = this.ac, n = clamp(Math.round(text.length / 4.5), 2, 9), VOW = [[730, 1090, 2440], [530, 1840, 2480], [390, 1990, 2550], [570, 840, 2410], [440, 1020, 2240]], end = ac.createGain(), o = ac.createOscillator(), soft = ac.createBiquadFilter(), g = ac.createGain(), t0 = ac.currentTime + when, wob = ac.createOscillator(), wg = ac.createGain(); let t = t0, v = pick(VOW);
    o.type = 'sawtooth'; soft.type = 'lowpass'; soft.frequency.value = 2600; g.gain.setValueAtTime(0.0001, t); wob.frequency.value = rand(5, 6.5); wg.gain.value = pitch * 0.025; wob.connect(wg).connect(o.frequency); o.connect(soft).connect(g);
    const F = [1, 0.7, 0.3].map((k, i) => { const e = ac.createBiquadFilter(), h = ac.createGain(); e.type = 'bandpass'; e.Q.value = 6 + i * 2; e.frequency.setValueAtTime(v[i], t); h.gain.value = k * 3; g.connect(e).connect(h).connect(end); return e; });
    for (let i = 0; i < n; i++) { const d = rand(0.09, 0.17) / speed, f = pitch * rand(0.88, 1.18) * (i === n - 1 ? 1.15 : 1); v = pick(VOW); if (Math.random() < 0.45) { const k = pick([[4200, 0.05], [1700, 0.03], [2600, 0.04]]); this.hiss(k[0], k[0] * 0.8, k[1], vol * 0.5, { type: 'bandpass', q: 1.5, when: t - ac.currentTime, pan, to }); t += k[1] * 0.7; } F.forEach((e, j) => e.frequency.linearRampToValueAtTime(v[j], t + d * 0.35)); o.frequency.setValueAtTime(f, t); o.frequency.linearRampToValueAtTime(f * rand(0.8, 1.2), t + d); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(vol, t + 0.02); g.gain.setValueAtTime(vol, t + d * 0.6); g.gain.linearRampToValueAtTime(0.0001, t + d); t += d * rand(1, 1.3); }
    let last = end; if (horn) { last = ac.createBiquadFilter(); last.type = 'bandpass'; last.frequency.value = 1250; last.Q.value = 0.8; end.connect(last); } this.route(last, { pan: clamp(pan, -0.8, 0.8), air: horn ? 0.4 : air, to }); o.start(t0); wob.start(t0); o.stop(t + 0.05); wob.stop(t + 0.05);
  },

  // ---------- who and what ----------
  // the crowd does one thing at a time; a stronger reaction (rank) cuts a weaker one short
  react(name, vol = 1, rank = 1, when = 0) { const t = this.ac.currentTime, m = this.mood; if (Game.chill > 0 || (m && t < m.until && m.rank >= rank)) return; if (m) this.stop(m.h, 0.12); const h = this.play(name, { vol, when, attack: 0.03, to: this.stands, pan: rand(-0.25, 0.25), jit: 0.05 }); this.mood = h && { h, rank, until: t + when + 1.3 }; },
  say(P, o, vol = 0.5, rate = 1, when = 0) { const [name, r] = THROAT[P.who]; o = { ...o, vol: o.vol * vol, when }; if (P.who === 'twins') { this.play(name, { ...o, rate: r * rate * 0.92 }); this.play(name, { ...o, rate: r * rate * 1.22, when: when + 0.05, vol: o.vol * 0.8 }); } else this.play(name, { ...o, rate: r * rate }); },
  foot(P, r) { if (!this.ac || Game.demo || this.ac.state !== 'running') return; const o = this.at(P.p, 0.16 + 0.34 * r), big = P.who === 'gertie'; if (Game.ice[P.id] > 0) { this.play('crack', { ...o, vol: o.vol * 0.12, rate: 1.7, dur: 0.08 }); return; } this.play(P.muck > 0 && Math.random() < 0.5 ? 'squelch' : 'step', { ...o, vol: o.vol * (big ? 1.25 : 1), rate: big ? 0.8 : P.who === 'spitney' ? 1.2 : 1, jit: 0.09 }); if (big && r > 0.4) this.tone(74, 46, 0.1, 0.16 * o.vol / 0.5, o); },
  // ball on strings, then whatever this racket is made of
  racket(who, v, p, perfect) {
    const o = this.at(p), at = (vol, more) => ({ ...o, vol: o.vol * vol, ...more }); this.play('ball', at(0.35 + 0.35 * v, { rate: 0.94 + 0.12 * v })); this.tone(150 + 60 * v, 52, 0.11, (0.18 + 0.4 * v) * o.vol, o); if (v > 0.7) this.play('smash', at((v - 0.45) * 0.95, { rate: 0.95 }));
    if (who === 'gertie') this.play('sign', at(0.2 + 0.55 * v, { rate: perfect ? 0.9 : 1.05 - 0.1 * v, take: v > 0.8 ? 0 : -1, dur: v > 0.8 ? 1.3 : 0.5 }));
    else if (who === 'hank') { for (const [i, r] of (v > 0.7 ? [0.75, 1, 1.26, 1.5] : [1, 1.5]).entries()) this.play('banjo', at((v > 0.7 ? 0.3 : 0.38) * (0.5 + 0.5 * v), { take: 3, rate: r * (perfect ? 1.498 : 1), jit: 0, when: i * 0.02 })); if (perfect) this.play('bend', at(0.3, { rate: 1.06, jit: 0, when: 0.1 })); }
    else if (who === 'twins') this.play('pan', at(0.25 + 0.5 * v, { rate: perfect ? 0.84 : 1 }));
    else { this.play('swat', at(0.3 + 0.55 * v, { rate: 0.95 })); this.hiss(4600, 1500, 0.06, 0.16 * v * o.vol, { ...o, type: 'bandpass', q: 1 }); }
    if (perfect) { this.tone(988, 1976, 0.14, 0.1 * o.vol, { ...o, type: 'triangle', when: 0.02 }); this.tone(1319, 2637, 0.2, 0.08 * o.vol, { ...o, type: 'triangle', when: 0.07 }); }
  },
  // four notes on the banjo: up for the winner, down for the machine
  lick(up) { for (const [i, r] of (up ? [0.75, 1, 1.26, 1.5, 2] : [1.5, 1.26, 1, 0.75]).entries()) this.play('banjo', { take: 3, rate: r, jit: 0, vol: 0.5, when: 0.5 + i * (up ? 0.11 : 0.2), air: 0.2 }); if (!up) this.play('slidedown', { vol: 0.25, rate: 0.9, when: 1.2 }); },
  ui(name = 'pop') { this.play(name, name === 'pop' ? { vol: 0.28, rate: 1.1 } : { vol: 0.5 }); },
  handle(name, a, b, c, d) {
    if (!this.ac || this.ac.state !== 'running') return; const P = a && a.who ? a : null, o = this.at(a && a.p ? a.p : Array.isArray(a) ? a : [0, 0]), at = (vol, more) => ({ ...o, vol: o.vol * vol, ...more });
    switch (name) {
      case 'hit': {
        const v = c.drop ? 0.2 : 0.35 + 0.65 * c.pow; this.racket(P.who, v, P.p, c.perfect); if (c.pow > 0.55 && Math.random() < 0.75) this.say(P, o, 0.2 + 0.25 * c.pow, 1, 0.01);
        if (c.turbo) { this.play('fire', at(0.7, { rate: 1.3, dur: 0.55 })); this.tone(70, 38, 0.35, 0.4 * o.vol, o); this.duck(0.5, 0.15, 0.25); this.react('gasp', 0.5, 1, 0.12); } if (c.shaken) this.play('dizzy', at(0.4, { rate: 1.2 })); break;
      }
      case 'toss': this.play('whoosh', at(0.12, { rate: 1.5 })); break;
      case 'whiff': this.play('whoosh', at(0.6, { rate: 1.1 })); if (b && Math.random() < 0.4) this.react('laugh', 0.6, 1, 0.35); break;
      case 'bounce': { const v = clamp(Math.abs(a.v ? a.v[2] : 5) / 6, 0.35, 1); this.play('bounce', at(0.55 * v, { rate: 0.95 })); this.play('step', at(0.4 * v, { rate: 1.25 })); if (a.kind === 'drunk') this.play('boing', at(0.32, { rate: 1.35, dur: 0.6 })); if (a.kind === 'bomb') this.play('can', at(0.4, { rate: 0.6 })); break; }
      case 'net': this.play('fence', at(0.75)); this.play('fall', at(0.25, { rate: 1.4, take: 1 })); break;
      case 'boom': this.play('boom', { ...o, vol: 0.95, lp: 0, jit: 0.07 }); this.play('blast', at(0.7, { rate: 0.8 })); this.tone(95, 26, 1.1, 0.75); this.play('debris', at(0.55, { when: 0.45 })); this.duck(0.12, 0.45, 0.6); this.react('shock', 0.8, 2, 0.5); break;
      case 'dive': this.play('whoosh', at(0.45, { rate: 0.85 })); this.say(P, o, 0.35, 1.1); break;
      case 'down': this.play('fall', at(0.8)); this.tone(105, 42, 0.18, 0.3 * o.vol, o); this.say(P, o, 0.32, 0.85, 0.08); if (Math.random() < 0.4) this.react('laugh', 0.65, 1, 0.4); break;
      case 'slip': this.play('squelch', at(0.5)); this.play('slideup', at(0.45, { rate: 1.9, dur: 0.42 })); this.play('fall', at(0.85, { when: 0.46 })); this.say(P, o, 0.4, 1.25, 0.05); this.react('laugh', 0.85, 1, 0.65); break;
      case 'splat': { const l = this.at(a.to, 1); this.play('splat', { ...l, vol: l.vol * 0.8 }); break; }
      case 'ouch': this.play('zap', at(0.65)); this.play('fence', at(0.45, { rate: 1.15 })); this.say(P, o, 0.7, 1.4, 0.03); this.react('laugh', 0.75, 1, 0.5); break;
      case 'stagger': this.play('fire', at(0.4, { rate: 1.4, dur: 0.5 })); this.play('dizzy', at(0.8)); break;
      case 'jump': this.play('slideup', at(1, { rate: 1.3 })); this.say(P, o, 0.5, 0.9); break;
      case 'quake': this.play('boom', at(0.7, { rate: 0.62, lp: 900 })); this.play('fall', at(0.95, { rate: 0.7, take: 0 })); this.play('debris', at(0.45, { rate: 0.85, when: 0.1 })); this.tone(82, 23, 0.9, 0.8); this.duck(0.3, 0.3, 0.4); this.react('shock', 0.5, 1, 0.5); break;
      case 'crate': this.play('whoosh', { vol: 0.2, rate: 0.7 }); this.play('clink', { vol: 0.4, rate: 1.1, when: 0.15 }); break;
      case 'open': { const l = this.at([a.x || 0, 0]); this.play('crate', { ...l, vol: l.vol * 0.8 }); this.play('pop', { ...l, vol: l.vol * 0.5, when: 0.05 }); this.tone(660, 1320, 0.2, 0.07, { ...l, type: 'triangle', when: 0.06 }); this.tone(988, 1976, 0.22, 0.06, { ...l, type: 'triangle', when: 0.14 }); break; }
      case 'cratelost': this.play('fall', { vol: 0.4, rate: 1.1, air: 0.2 }); this.play('crack', { vol: 0.2, rate: 0.6 }); break;
      case 'rage': this.play('bell', at(0.6, { rate: 1.12, jit: 0, dur: 1.1 })); break;
      case 'arm': if (Game.next(P) === 'loogie') this.play('hock', at(1.3)); else { this.play('fire', at(0.3, { rate: 1.7, dur: 0.5 })); this.tone(165, 660, 0.35, 0.08 * o.vol, { ...o, type: 'sawtooth' }); } break;
      case 'special':
        if (c === 'freeze') { this.stop(this.mood && this.mood.h, 0.02); this.play('freeze', { vol: 0.85, air: 0.4 }); this.play('blizzard', { vol: 0.55, dur: 2.2, attack: 0.1 }); this.teeth = this.play('teeth', { ...this.at(Game.players[other(P.id)].p, 0.5), when: 0.35 }); }
        if (c === 'ice') { this.play('freeze', { vol: 0.45, rate: 1.25 }); for (let i = 0; i < 4; i++) this.play('crack', { vol: 0.4, rate: 0.8 + i * 0.1, when: 0.12 + i * 0.13, pan: rand(-0.4, 0.4), air: 0.3 }); this.play('skate', { vol: 0.6, when: 0.1, air: 0.3 }); }
        if (c === 'dump') { this.play('lid', at(0.6, { dur: 0.5, rate: 1.3 })); this.play('slidedown', { vol: 0.85, rate: 1.5, pan: 0.1 }); }
        if (c === 'loogie') { this.play('spit', at(0.9)); this.play('frog', at(0.5, { rate: 0.8, when: 0.05 })); } if (c === 'arms') { this.play('boing', at(0.55, { rate: 0.7 })); this.play('bend', at(0.4, { jit: 0 })); } break;
      case 'crack': this.play('crack', at(0.75, { jit: 0.12 })); break;
      case 'thaw': this.stop(this.teeth); this.play('shatter', at(0.8)); this.play('crack', at(0.5, { rate: 1.3, when: 0.06 })); break;
      case 'dumped': this.play('splat', at(0.85, { rate: 0.8 })); this.play('trash', at(0.7)); this.play('bin', at(0.5, { when: 0.05 })); for (let i = 0; i < 3; i++) this.play('can', at(0.35, { when: 0.12 + i * 0.16, rate: rand(0.9, 1.3) })); this.play('squelch', at(0.6, { when: 0.3 })); this.say(P, o, 0.5, 0.8, 0.45); this.react('laugh', 1, 2, 0.5); break;
      case 'clean': this.play('squelch', at(0.6, { rate: 1.2 })); this.play('whoosh', at(0.3, { rate: 1.4 })); break;
      case 'split': this.play('pop', at(0.7, { take: 0 })); this.play('pop', at(0.7, { take: 2, when: 0.09, rate: 1.3 })); this.play('boing', at(0.35, { rate: 1.6, when: 0.05, dur: 0.6 })); break;
      case 'cramp': this.say(P, o, 0.4, 0.72); this.tone(190, 120, 0.3, 0.05 * o.vol, { ...o, type: 'sawtooth', lp: 1200 }); break;
      case 'crowdhit': this.play('bonk', at(0.8, { air: 0.35 })); this.play('clink', at(0.6, { when: 0.12, air: 0.35 })); this.voice('OW', { pitch: 230, vol: 0.14, when: 0.08, to: this.stands }); break;
      case 'point': if (d && d.match) break; if (b === 'net' || b === 'out') this.react('boo', 0.95, 3); else this.react('cheer', clamp(0.7 + Game.rally * 0.03, 0.7, 1.2) * (b === 'boom' ? 1.15 : 1), 3, b === 'boom' ? 0.9 : 0.05); break;
      case 'match': { const w = Game.players[a]; this.play('bell', { vol: 0.5, air: 0.3 }); this.react('cheer', 1.2, 4, 0.1); this.play('cheer', { vol: 0.8, when: 1.4, to: this.stands }); this.lick(!(w && w.brain && Game.players.some((q) => !q.brain))); break; }
    }
  },
  // ---------- what goes on by itself ----------
  step(dt) {
    const ac = this.ac; if (!ac || ac.state !== 'running') return; const cold = Game.chill > 0, live = !Game.demo && Game.phase !== 'menu', t = ac.currentTime;
    // the murmur grows with the rally. Frozen people do not murmur, and a frozen band sounds like cotton wool
    const lv = cold ? 0 : live ? (Game.phase === 'rally' ? clamp(0.5 + Game.rally * 0.03, 0.5, 1) : 0.7) : 0.4; if (Math.abs(lv - this.level) > 0.02) { this.stands.gain.setTargetAtTime(cold ? 0 : 1, t, cold ? 0.02 : 0.2); this.level = lv; } this.loop('crowd', 'crowd', true, { vol: lv, to: this.stands, tau: 0.5 });
    if (cold !== this.wool) { this.wool = cold; Music.muffle(cold); }
    // somebody lights one, and a moment later it shows
    if (!cold && Math.random() < dt * 0.12) { const o = { pan: rand(-0.8, 0.8), lp: 5200, air: 0.3, to: this.stands }, l = Math.random() < 0.5; if (l) this.play('lighter', { ...o, lp: 9000, vol: 0.4 }); this.play('cough', { ...o, vol: rand(0.4, 0.8), when: l ? 1.1 : 0, rate: rand(0.85, 1.15) }); if (Math.random() < 0.3) this.play('clink', { ...o, pan: -o.pan, vol: 0.35, when: 0.6 }); }
    const bomb = live && Game.balls.find((q) => q.kind === 'bomb' && !q.dead); this.loop('fuse', 'fuse', !!bomb, bomb ? { vol: 0.75 * this.at(bomb.p).vol, rate: lerp(1.5, 0.95, clamp(bomb.fuse / 4, 0, 1)), pan: this.at(bomb.p).pan } : {}); if (bomb) { this.tick = (this.tick || 0) - dt; if (this.tick <= 0) { this.tick = clamp(bomb.fuse * 0.12, 0.06, 0.45); this.tone(1480, 1300, 0.035, 0.1, { type: 'square', ...this.at(bomb.p), lp: 5000 }); } }
    for (const P of Game.players) {
      const o = this.at(P.p); this.loop('flies' + P.id, 'flies', live && P.muck > 0, { vol: 0.5 * o.vol, rate: 1.05, pan: o.pan });
      // sliding on ice: another scrape as soon as the last one is nearly over
      const sp = Math.hypot(P.v[0], P.v[1]); this.scrape[P.id] -= dt; if (live && Game.ice[P.id] > 0 && sp > 1.8 && this.scrape[P.id] <= 0) { this.scrape[P.id] = 0.42; this.play('skate', { ...o, vol: o.vol * clamp(sp / 7, 0.2, 0.75), rate: 0.85 + sp * 0.03, attack: 0.05 }); }
      // a person hears the charge: the pitch climbs, and a ping says "now"
      let k = this.tones[P.id]; const on = live && !P.brain && P.holding; if (on && !k) { k = this.tones[P.id] = { s: ac.createOscillator(), v: ac.createGain(), full: false }; k.s.type = 'triangle'; k.v.gain.value = 0; k.s.connect(k.v); this.route(k.v, { pan: o.pan }); k.s.start(); } if (!on) { if (k) this.stop(k, 0.015); this.tones[P.id] = null; continue; }
      const f = P.charge >= FULL, hurt = P.cramp > 0.6; k.s.frequency.setTargetAtTime((130 + 330 * P.charge) * (hurt ? 0.94 + 0.05 * Math.sin(t * 40) : 1), t, 0.015); k.v.gain.setTargetAtTime(0.012 + 0.04 * P.charge, t, 0.03); if (f && !k.full) { k.full = true; this.tone(1319, 1319, 0.12, 0.09, { type: 'triangle', pan: o.pan }); }
    }
    Music.step();
  }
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
  init() { this.gain = Snd.ac.createGain(); this.gain.gain.value = this.on ? 0.3 : 0; this.lp = Snd.ac.createBiquadFilter(); this.lp.type = 'lowpass'; this.lp.Q.value = 0.4; this.lp.frequency.value = 18000; this.gain.connect(this.lp).connect(Snd.dip); },
  // as if heard through a block of ice
  muffle(on) { this.lp.frequency.setTargetAtTime(on ? 420 : 18000, Snd.ac.currentTime, on ? 0.03 : 0.25); },
  toggle() { this.on = !this.on; store.set('music', this.on); if (Snd.ac) this.gain.gain.value = this.on ? 0.3 : 0; },
  // one plucked string: a burst of noise going round in a loop that softens it
  string(m) { if (this.bank[m]) return this.bank[m]; const ac = Snd.ac, R = 22050, f = 440 * 2 ** ((m - 69) / 12), n = Math.round(R / f), len_ = Math.round(R * 1.1), b = ac.createBuffer(1, len_, R), d = b.getChannelData(0), r = new Float32Array(n), q = mulberry(m); for (let i = 0; i < n; i++) r[i] = (q() * 2 - 1) * (i < n * 0.5 ? 1 : 0.6); let last = 0; for (let i = 0; i < len_; i++) { const k = i % n, v = r[k]; r[k] = (v * 0.62 + last * 0.38) * 0.9965; last = v; d[i] = v * Math.min(1, (len_ - i) / 2000) * 0.7; } return (this.bank[m] = b); },
  play(m, t, vol, to = this.gain, dur = 1) { const ac = Snd.ac, s = ac.createBufferSource(), g = ac.createGain(); s.buffer = this.string(m); s.playbackRate.value = 1; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur); s.connect(g).connect(to); s.start(t); s.stop(t + dur + 0.02); },
  drum(kind, t) { const ac = Snd.ac, g = ac.createGain(); g.connect(this.gain); if (kind === 'x') { const o = ac.createOscillator(); o.frequency.setValueAtTime(140, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.12); g.gain.setValueAtTime(0.7, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.18); o.connect(g); o.start(t); o.stop(t + 0.2); return; } const s = ac.createBufferSource(), f = ac.createBiquadFilter(); s.buffer = Snd.noise; f.type = kind === 's' ? 'bandpass' : 'highpass'; f.frequency.value = kind === 's' ? 1700 : 7000; f.Q.value = 0.6; g.gain.setValueAtTime(kind === 's' ? 0.5 : 0.1, t); g.gain.exponentialRampToValueAtTime(0.001, t + (kind === 's' ? 0.16 : 0.045)); s.connect(f).connect(g); s.start(t, Math.random()); s.stop(t + 0.2); },
  // hot 0: bass and hats; 1: drums; 2: the guitar as well
  step() {
    if (!this.on) return; const ac = Snd.ac, st = 60 / TUNE.bpm / 4; if (this.next < ac.currentTime - 0.3) this.next = ac.currentTime + 0.05; const g = Game.phase === 'menu' || Game.demo ? 2 : Game.phase === 'rally' ? (Game.rally > 8 ? 2 : 1) : Game.phase === 'over' ? 2 : 1;
    while (this.next < ac.currentTime + 0.12) {
      const bar = (this.i >> 4) % 16, s = this.i % 16, t = this.next, root = TUNE.root[TUNE.bars[bar]], b = [0, -1, -1, 0, -1, -1, 7, -1, 0, -1, -1, 0, -1, -1, 7, 10][s]; if (b >= 0) this.play(root + b - (root > 42 ? 12 : 0), t, 0.85, this.gain, 0.32); if (s % 2 === 0) this.drum('h', t);
      if (g > 0) { const d = TUNE.drum[bar % 4 === 3 ? 1 : 0][s]; if (d !== '.') this.drum(d, t); } if (g > 1 || (bar & 4) === 0) { const n = TUNE.lead[bar][s]; if (n !== '.') { const m = 60 + parseInt(n, 36); this.play(m, t, g > 1 ? 0.55 : 0.28, this.gain, 0.5); if (g > 1) this.play(m, t + 0.09, 0.16, this.gain, 0.4); } }
      this.next += st; this.i++;
    }
  }
};
