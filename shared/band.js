'use strict';
// ============================================================
// THE BAND - the collection's music, played by instruments that are computed
// No recordings and no downloads. Every instrument is rendered once, off the main
// thread (OfflineAudioContext), into a few notes, and then played like a sampler:
// strings that are really plucked (a burst of noise running round in a loop), an
// amplifier with a loudspeaker for the guitars, a drum kit, strings, brass, a choir.
// A song is a table: sections of chords, and for each player a pattern of sixteenths.
//   const band = new Band(audioContext, whereTo, { songs: {...} });
//   band.play('name');  band.level(0..1);  band.stop();
// Each player may have `at`: from which level on he joins. So the music follows the
// fight without ever losing the beat.
// ============================================================
(() => {
  const RATE = 32000, TAU = Math.PI * 2;
  const hz = (m) => 440 * 2 ** ((m - 69) / 12), cap = (v, a, b) => Math.min(b, Math.max(a, v));
  const rng = (s) => () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
  const every = (a, b, n) => { const o = []; for (let m = a; m <= b; m += n) o.push(m); return o; };

  // ---------- the workbench: small tools the instruments are made with ----------
  const Shop = (c, rnd) => {
    const S = {
      c, rnd,
      gain: (v) => { const g = c.createGain(); g.gain.value = v; return g; },
      // a line through points [time, value]; the first one counts from the start
      curve(p, pts, soft) { p.setValueAtTime(pts[0][1], pts[0][0]); for (let i = 1; i < pts.length; i++) soft ? p.exponentialRampToValueAtTime(Math.max(1e-4, pts[i][1]), pts[i][0]) : p.linearRampToValueAtTime(pts[i][1], pts[i][0]); return p; },
      env(pts) { const g = c.createGain(); S.curve(g.gain, [[0, Math.max(1e-4, pts[0][1])], ...pts.slice(1)], true); return g; },
      osc(type, f, det = 0) { const o = c.createOscillator(); o.type = type; if (typeof f === 'number') o.frequency.value = f; else S.curve(o.frequency, f, true); o.detune.value = det; o.start(det ? rnd() * 0.012 : 0); return o; },   // detuned voices begin out of step, like people
      filt(type, f, q = 0.7, g = 0) { const b = c.createBiquadFilter(); b.type = type; if (typeof f === 'number') b.frequency.value = f; else S.curve(b.frequency, f, true); b.Q.value = q; b.gain.value = g; return b; },
      play(data) { const b = c.createBuffer(1, data.length, c.sampleRate); b.getChannelData(0).set(data); const s = c.createBufferSource(); s.buffer = b; s.start(0); return s; },
      noise(sec) { const d = new Float32Array(Math.ceil(sec * c.sampleRate)); for (let i = 0; i < d.length; i++) d[i] = rnd() * 2 - 1; return S.play(d); },
      // a valve: loud becomes dense instead of louder. lean makes it uneven, which sounds like wood and tubes
      drive(k, lean = 0) { const w = c.createWaveShaper(), n = 2048, a = new Float32Array(n), z = Math.tanh(lean * k); for (let i = 0; i < n; i++) { const x = i / (n - 1) * 2 - 1; a[i] = (Math.tanh((x + lean) * k) - z) / (1 + Math.abs(z)); } w.curve = a; w.oversample = '4x'; return w; },
      pan(v) { const p = c.createStereoPanner(); p.pan.value = v; return p; },
      // one after the other
      chain(...n) { for (let i = 1; i < n.length; i++) n[i - 1].connect(n[i]); return n[n.length - 1]; },
      // a plucked string. damp: how fast it dies, dull: how fast it loses its brightness,
      // at: where along the string the pick hits
      string(f, sec, { damp = 0.998, dull = 0.35, at = 0.13, soft = 0 } = {}) {
        const R = c.sampleRate, N = Math.ceil(sec * R), y = new Float32Array(N), P = R / f, len = Math.ceil(P), ex = new Float32Array(len + 4); let lp = 0;
        for (let i = 0; i < len; i++) { lp += (1 - soft) * (rnd() * 2 - 1 - lp); ex[i] = lp; }
        const comb = Math.max(1, Math.round(P * at)), d = P - dull, di = Math.floor(d), q = d - di, h0 = -q * (q - 1) * (q - 2) / 6, h1 = (q + 1) * (q - 1) * (q - 2) / 2, h2 = -(q + 1) * q * (q - 2) / 2, h3 = (q + 1) * q * (q - 1) / 6; let dc = 0, px = 0, was = 0;
        for (let n = 0; n < N; n++) {
          let v = n < len ? ex[n] - (n >= comb ? ex[n - comb] : 0) : 0; const k = n - di;
          if (k >= 2) { const a = y[k + 1] * h0 + y[k] * h1 + y[k - 1] * h2 + y[k - 2] * h3; v += damp * (a * (1 - dull) + was * dull); was = a; }
          y[n] = v;
        }
        for (let n = 0; n < N; n++) { const x = y[n]; dc = x - px + 0.996 * dc; px = x; y[n] = dc; }
        return y;
      },
      // the loudspeaker of a guitar amplifier, heard from close up
      cabinet(from, bright = 1) { return S.chain(from, S.filt('highpass', 85, 0.8), S.filt('peaking', 130, 1, 3), S.filt('peaking', 480, 0.9, -5), S.filt('peaking', 1650, 0.9, 4 * bright), S.filt('peaking', 2900, 1.3, 5 * bright), S.filt('lowpass', 4700, 0.9), S.filt('lowpass', 5600, 0.6)); },
      // six squares that do not fit together: the sound of a cymbal
      metal(k = 1) { const g = S.gain(0.16); for (const f of [263, 400, 421, 474, 587, 845]) S.osc('square', f * k * 1.53).connect(g); return g; }
    };
    return S;
  };

  // ---------- the instruments ----------
  // at: the notes that are rendered (the others are bent from the nearest), sec: how long,
  // ch: channels, loop: [from, to] in seconds for notes that may last, a/r: attack and release
  // in the song, v: how loud, one: always plays out. make(S, f, out, side): side 0 left, 1 right
  const INS = {
    // --- drums ---
    kick: { one: true, sec: 0.5, v: 1, make(S, f, out) {
      const d = S.drive(1.9, 0.12); d.connect(S.filt('peaking', 62, 1.1, 4)).connect(out); S.chain(S.osc('sine', [[0, 190], [0.03, 92], [0.11, 51], [0.4, 43]]), S.env([[0, 1], [0.1, 0.75], [0.36, 0.001]]), d);
      S.chain(S.noise(0.05), S.filt('bandpass', 3600, 0.7), S.env([[0, 0.9], [0.012, 0.001]]), out); S.chain(S.osc('triangle', [[0, 1900], [0.012, 240]]), S.env([[0, 0.5], [0.016, 0.001]]), d); } },
    snare: { one: true, sec: 0.55, v: 0.8, ch: 2, make(S, f, out) {
      const d = S.drive(1.7, 0.05); d.connect(out); S.chain(S.osc('triangle', [[0, 290], [0.03, 196], [0.2, 176]]), S.env([[0, 0.95], [0.05, 0.4], [0.16, 0.001]]), d); S.chain(S.osc('sine', [[0, 420], [0.04, 331]]), S.env([[0, 0.45], [0.09, 0.001]]), d);
      S.chain(S.noise(0.5), S.filt('highpass', 1700, 0.6), S.filt('peaking', 4200, 0.8, 4), S.env([[0, 0.85], [0.03, 0.42], [0.13, 0.13], [0.34, 0.001]]), d); S.chain(S.noise(0.3), S.filt('bandpass', 900, 0.8), S.env([[0, 0.5], [0.1, 0.001]]), d); } },
    // the big snare of the eighties: a long room that is cut off
    gated: { one: true, sec: 0.6, v: 0.8, ch: 2, make(S, f, out) {
      const d = S.drive(2); d.connect(out); S.chain(S.osc('triangle', [[0, 250], [0.03, 180], [0.2, 168]]), S.env([[0, 1], [0.06, 0.5], [0.2, 0.001]]), d); S.chain(S.noise(0.5), S.filt('highpass', 1300, 0.6), S.env([[0, 0.9], [0.04, 0.4], [0.06, 0.34], [0.27, 0.26], [0.31, 0.001]]), d); S.chain(S.noise(0.5), S.filt('bandpass', 420, 0.7), S.env([[0, 0.4], [0.27, 0.16], [0.3, 0.001]]), d); } },
    hat: { one: true, sec: 0.12, v: 0.3, make(S, f, out) { const g = S.env([[0, 1], [0.02, 0.35], [0.075, 0.001]]); S.chain(S.metal(1.15), S.filt('bandpass', 9800, 0.8), S.filt('highpass', 7000), g, out); S.chain(S.noise(0.1), S.filt('highpass', 8200), S.gain(0.3), g); } },
    open: { one: true, sec: 0.55, v: 0.3, make(S, f, out) { const g = S.env([[0, 1], [0.06, 0.55], [0.42, 0.001]]); S.chain(S.metal(1.15), S.filt('bandpass', 9000, 0.7), S.filt('highpass', 6400), g, out); S.chain(S.noise(0.5), S.filt('highpass', 7600), S.gain(0.3), g); } },
    ride: { one: true, sec: 1.5, v: 0.26, make(S, f, out) { const g = S.env([[0, 1], [0.05, 0.4], [1.4, 0.001]]); S.chain(S.metal(1.02), S.filt('bandpass', 7200, 0.6), S.filt('highpass', 4200), g, out); for (const k of [1, 1.51, 2.17]) S.chain(S.osc('sine', 1180 * k), S.env([[0, 0.14 / k], [0.9 / k, 0.001]]), out); } },
    crash: { one: true, sec: 2.4, v: 0.42, ch: 2, make(S, f, out, side) { const g = S.env([[0, 1], [0.05, 0.6], [0.6, 0.18], [2.3, 0.001]]); S.chain(S.metal(0.9 + side * 0.04), S.filt('highpass', 3200), S.gain(0.7), g, out); S.chain(S.noise(2.3), S.filt('highpass', 3600), S.filt('peaking', 6500, 0.6, 5), S.gain(0.55), g); } },
    clap: { one: true, sec: 0.4, v: 0.5, ch: 2, make(S, f, out, side) { const o = side * 0.002, g = S.env([[0, 0.8], [0.009 + o, 0.05], [0.0095 + o, 0.9], [0.019, 0.05], [0.0195 + o, 1], [0.05, 0.3], [0.28, 0.001]]); S.chain(S.noise(0.35), S.filt('bandpass', 1500, 0.9), S.filt('highpass', 700), g, out); } },
    tom: { one: true, sec: 0.7, v: 0.75, at: [36, 43, 50], ch: 2, make(S, f, out) { const d = S.drive(1.5, 0.05); d.connect(out); S.chain(S.osc('sine', [[0, f * 2.1], [0.03, f * 1.25], [0.16, f], [0.6, f * 0.92]]), S.env([[0, 1], [0.12, 0.55], [0.55, 0.001]]), d); S.chain(S.osc('sine', f * 1.72), S.env([[0, 0.25], [0.2, 0.001]]), d); S.chain(S.noise(0.2), S.filt('lowpass', 2600), S.env([[0, 0.5], [0.05, 0.001]]), d); } },
    // a war drum as wide as a door
    taiko: { one: true, sec: 1.6, v: 0.95, at: [28, 35, 42], ch: 2, make(S, f, out) { const d = S.drive(1.6, 0.1); d.connect(out); S.chain(S.osc('sine', [[0, f * 2.4], [0.04, f * 1.35], [0.2, f * 1.05], [1.4, f]]), S.env([[0, 1], [0.1, 0.6], [1.45, 0.001]]), d); S.chain(S.osc('sine', [[0, f * 2.2], [0.3, f * 1.59]]), S.env([[0, 0.5], [0.42, 0.001]]), d); S.chain(S.osc('sine', f * 2.14), S.env([[0, 0.25], [0.3, 0.001]]), d); S.chain(S.noise(0.4), S.filt('lowpass', 1100), S.env([[0, 0.9], [0.05, 0.16], [0.3, 0.001]]), d); } },
    shaker: { one: true, sec: 0.14, v: 0.22, make(S, f, out) { S.chain(S.noise(0.13), S.filt('bandpass', 6800, 1.1), S.env([[0, 0.05], [0.028, 1], [0.1, 0.001]]), out); } },
    rim: { one: true, sec: 0.16, v: 0.35, make(S, f, out) { S.chain(S.osc('triangle', [[0, 1900], [0.02, 1650]]), S.env([[0, 1], [0.03, 0.001]]), out); S.chain(S.osc('sine', 820), S.env([[0, 0.7], [0.06, 0.001]]), out); S.chain(S.noise(0.05), S.filt('bandpass', 3200, 1), S.env([[0, 0.5], [0.02, 0.001]]), out); } },
    brush: { one: true, sec: 0.4, v: 0.3, ch: 2, make(S, f, out) { S.chain(S.noise(0.4), S.filt('bandpass', 3000, 0.5), S.filt('highpass', 900), S.env([[0, 0.1], [0.03, 1], [0.08, 0.35], [0.34, 0.001]]), out); } },
    // a hammer on a steel beam
    anvil: { one: true, sec: 1.3, v: 0.34, ch: 2, make(S, f, out, side) { [1, 1.506, 2.31, 2.76, 3.93, 5.42, 6.8].forEach((k, i) => S.chain(S.osc('sine', 512 * k * (1 + side * 0.003)), S.env([[0, 0.5 / (1 + i * 0.35)], [1.2 / (1 + i * 0.5), 0.001]]), out)); S.chain(S.noise(0.05), S.filt('highpass', 2500), S.env([[0, 0.7], [0.03, 0.001]]), out); } },
    // air drawn in before a new part begins
    rise: { one: true, sec: 2.6, v: 0.3, ch: 2, make(S, f, out) { S.chain(S.noise(2.6), S.filt('bandpass', [[0, 260], [2.3, 6200], [2.5, 7000]], 1.1), S.env([[0, 0.02], [2.32, 1], [2.42, 0.001]]), out); } },
    // a far impact, more felt than heard
    sub: { one: true, sec: 2.6, v: 0.9, ch: 2, make(S, f, out) { const d = S.drive(1.5); d.connect(out); S.chain(S.osc('sine', [[0, 88], [0.12, 44], [2.4, 29]]), S.env([[0, 1], [0.3, 0.6], [2.4, 0.001]]), d); S.chain(S.noise(2), S.filt('lowpass', [[0, 1400], [0.5, 160], [2, 70]]), S.env([[0, 0.8], [0.25, 0.3], [1.9, 0.001]]), d); } },

    // --- not for music: what the games shoot with. `at` counts variants here ---
    // fire: a crack, the ball of fire, a push in the stomach, then falling pieces and a long roll
    blast: { one: true, at: [0, 1, 2], sec: 3, v: 1, ch: 2, make(S, f, out) {
      const d = S.drive(2.2, 0.06), R = S.rnd; d.connect(S.filt('highpass', 24)).connect(out); S.chain(S.noise(0.1), S.filt('highpass', 1300), S.env([[0, 1], [0.014, 0.35], [0.07, 0.001]]), d); S.chain(S.osc('sine', [[0, 118], [0.07, 58], [0.9, 24]]), S.env([[0, 1], [0.16, 0.8], [1.1, 0.001]]), d);
      S.chain(S.noise(2), S.filt('lowpass', [[0, 5200], [0.12, 1700 + R() * 500], [0.7, 420], [1.9, 90]], 0.8), S.env([[0, 0.3], [0.03, 1], [0.22, 0.55], [0.8, 0.16], [1.9, 0.001]]), d); S.chain(S.noise(3), S.filt('lowpass', 150, 0.9), S.env([[0, 0.02], [0.3, 0.8], [1.2, 0.35], [2.9, 0.001]]), d);
      for (let i = 0; i < 16; i++) { const t = 0.14 + R() ** 1.5 * 1.5, g = S.env([[0, 0.001], [t, 0.001], [t + 0.004, 0.34 * (1 - t / 1.9)], [t + 0.03 + R() * 0.05, 0.001]]); S.chain(S.noise(t + 0.1), S.filt('bandpass', 900 + R() * 4200, 2.5), g, out); } } },
    // the gun of a tank
    gun: { one: true, at: [0, 1, 2], sec: 2.2, v: 1, ch: 2, make(S, f, out) {
      const d = S.drive(2.6, 0.08), R = S.rnd; d.connect(S.filt('highpass', 26)).connect(out); S.chain(S.noise(0.05), S.filt('bandpass', 2300, 0.5), S.env([[0, 1], [0.02, 0.001]]), d); S.chain(S.osc('sine', [[0, 185], [0.035, 82], [0.4, 36]]), S.env([[0, 1], [0.09, 0.7], [0.45, 0.001]]), d);
      S.chain(S.noise(0.6), S.filt('lowpass', [[0, 3400], [0.1, 900], [0.5, 180]], 0.9), S.env([[0, 1], [0.07, 0.45], [0.5, 0.001]]), d); S.chain(S.noise(2.2), S.filt('lowpass', [[0, 800], [0.5, 260], [2, 80]]), S.env([[0, 0.001], [0.06, 0.3], [0.5, 0.13], [2.1, 0.001]]), d); for (const k of [1, 1.58, 2.4]) S.chain(S.osc('sine', (290 + R() * 40) * k), S.env([[0, 0.1 / k], [0.3 / k, 0.001]]), out); } },
    rifle: { one: true, at: [0, 1, 2, 3], sec: 1, v: 1, ch: 2, make(S, f, out) {
      const d = S.drive(2.4, 0.1), R = S.rnd; d.connect(out); S.chain(S.noise(0.03), S.filt('highpass', 2600 + R() * 900), S.env([[0, 1], [0.007, 0.001]]), d); S.chain(S.noise(0.2), S.filt('bandpass', 850 + R() * 350, 0.6), S.env([[0, 1], [0.028, 0.35], [0.11, 0.001]]), d); S.chain(S.osc('sine', [[0, 210], [0.05, 62]]), S.env([[0, 0.7], [0.08, 0.001]]), d); S.chain(S.noise(1), S.filt('lowpass', [[0, 2400], [0.3, 600], [0.95, 160]]), S.env([[0, 0.001], [0.03, 0.16], [0.95, 0.001]]), d); } },

    // --- strings under a pick ---
    bass: { at: every(26, 46, 4), sec: 1.7, v: 0.8, r: 0.05, make(S, f, out) {
      const d = S.drive(2.3, 0.08); S.chain(d, S.filt('peaking', 800, 0.9, 3), S.filt('lowpass', 2900, 0.6), out); S.chain(S.play(S.string(f, 1.7, { damp: 0.9965, dull: 0.42, at: 0.11, soft: 0.35 })), S.filt('lowpass', 2600), S.gain(0.55), d); S.chain(S.osc('sine', f), S.env([[0, 0.5], [0.25, 0.34], [1.6, 0.001]]), d); } },
    // the palm lies on the strings: root, fifth and octave, played twice, once on each side
    chug: { at: every(28, 49, 3), sec: 0.42, v: 0.62, ch: 2, r: 0.025, make(S, f, out, side) {
      const d = S.drive(9 - side, 0.06), p = { damp: 0.965, dull: 0.5, at: 0.09 + side * 0.03, soft: 0.25 }; S.cabinet(S.chain(d, S.env([[0, 1], [0.13, 0.8], [0.4, 0.001]])), 0.8).connect(out);
      const i = S.chain(S.filt('highpass', 70), S.env([[0, 1], [0.1, 0.5], [0.4, 0.05]])); i.connect(d); for (const [k, v] of [[1, 0.75], [1.4983, 0.5], [2, 0.3]]) S.chain(S.play(S.string(f * k * (1 + (side - 0.5) * 0.002), 0.42, p)), S.gain(v), i); S.chain(S.osc('sine', [[0, f * 1.06], [0.05, f]]), S.env([[0, 0.45], [0.2, 0.001]]), out); } },
    // the same chord left to ring
    power: { at: every(28, 52, 4), sec: 2.9, v: 0.5, ch: 2, r: 0.09, make(S, f, out, side) {
      const d = S.drive(12 - side * 2, 0.05), p = { damp: 0.9992, dull: 0.3, at: 0.1 + side * 0.04 }; S.cabinet(S.chain(d, S.env([[0, 1], [0.4, 0.9], [2.1, 0.7], [2.85, 0.001]]))).connect(out); for (const [k, v] of [[1, 0.6], [1.4983, 0.5], [2, 0.42]]) S.chain(S.play(S.string(f * k * (1 + (side - 0.5) * 0.0025), 2.9, p)), S.gain(v), d); } },
    // a lead guitar that sings: a string that is kept alive by the amplifier
    lead: { at: every(56, 84, 4), sec: 2.3, loop: [1, 2.2], v: 0.4, a: 0.004, r: 0.09, make(S, f, out) {
      const d = S.drive(5, 0.15), v = S.osc('sine', 5.4), vg = S.gain(0); S.curve(vg.gain, [[0, 0], [0.28, 0], [0.7, f * 0.0085], [2.3, f * 0.0085]]); v.connect(vg); S.chain(d, S.filt('peaking', 900, 1.2, 3), S.filt('peaking', 2300, 1, 3), S.filt('lowpass', 4300, 0.8), S.filt('lowpass', 5600), S.filt('highpass', 160), out);
      const w = S.env([[0, 0.9], [0.12, 0.62], [2.3, 0.6]]); S.chain(w, S.filt('lowpass', Math.min(9000, f * 7)), d); for (const [t, k, g] of [['sawtooth', 1, 0.5], ['sawtooth', 1.003, 0.25], ['square', 0.9985, 0.16]]) { const o = S.osc(t, f * k); vg.connect(o.frequency); S.chain(o, S.gain(g), w); } S.chain(S.play(S.string(f, 0.6, { damp: 0.99, dull: 0.2 })), S.gain(0.5), d); } },
    // a clean guitar with the bright pickup, for the desert and the beach
    twang: { at: every(40, 88, 4), sec: 2, v: 0.62, r: 0.06, make(S, f, out) { S.chain(S.play(S.string(f, 2, { damp: 10 ** (-3 / (f * cap(3.4 - f * 0.0016, 1.5, 3.2))), dull: cap(0.2 - f * 1.5e-4, 0.03, 0.2), at: 0.07 })), S.drive(1.5, 0.1), S.filt('highpass', 110), S.filt('peaking', 2700, 0.9, 6), S.filt('peaking', 420, 0.8, -3), S.filt('lowpass', 6800), out); } },
    // nylon, or a harp: soft fingers
    pluck: { at: every(40, 88, 4), sec: 1.9, v: 0.6, r: 0.1, make(S, f, out) { S.chain(S.play(S.string(f, 1.9, { damp: 10 ** (-3 / (f * cap(2.8 - f * 0.0014, 1.2, 2.8))), dull: cap(0.48 - f * 4e-4, 0.1, 0.48), at: 0.22, soft: 0.45 })), S.filt('peaking', 240, 0.8, 3), S.filt('lowpass', 3600), out); } },

    // --- machines ---
    // a synthesizer bass, closing its filter on every note
    synth: { at: every(26, 50, 4), sec: 0.9, v: 0.6, r: 0.03, make(S, f, out) { const d = S.drive(1.8, 0.1), l = S.filt('lowpass', [[0, 2600], [0.06, 1100], [0.5, 240], [0.9, 180]], 5); S.chain(l, S.env([[0, 1], [0.3, 0.7], [0.88, 0.001]]), d, out); for (const [t, k, v] of [['sawtooth', 1, 0.34], ['sawtooth', 1.006, 0.3], ['square', 0.5, 0.2]]) S.chain(S.osc(t, f * k), S.gain(v), l); S.chain(S.osc('sine', f), S.env([[0, 0.5], [0.6, 0.001]]), out); } },
    // the same under a boot: dirty and short
    grind: { at: every(26, 50, 4), sec: 0.5, v: 0.5, ch: 2, r: 0.02, make(S, f, out, side) { const d = S.drive(7, 0.2), l = S.filt('lowpass', [[0, 4200], [0.05, 1500], [0.3, 420]], 7); S.chain(l, S.env([[0, 1], [0.16, 0.6], [0.45, 0.001]]), d, S.filt('lowpass', 5200), S.filt('highpass', 60), S.gain(0.7), out); S.chain(S.osc('sawtooth', f * (1 + side * 0.004)), S.gain(0.5), l); S.chain(S.osc('square', f * 1.498), S.gain(0.16), l); S.chain(S.osc('sine', f), S.env([[0, 0.5], [0.3, 0.001]]), out); } },
    arp: { at: every(48, 92, 4), sec: 0.55, v: 0.34, r: 0.05, make(S, f, out) { const l = S.filt('lowpass', [[0, 7200], [0.08, 2600], [0.5, 700]], 2.5); S.chain(l, S.env([[0, 1], [0.1, 0.5], [0.52, 0.001]]), out); S.chain(S.osc('sawtooth', f), S.gain(0.4), l); S.chain(S.osc('square', f * 1.004), S.gain(0.25), l); } },
    // many saws, each a little off: a wall
    saws: { at: every(44, 84, 5), sec: 2.4, loop: [0.8, 2.3], v: 0.42, ch: 2, a: 0.01, r: 0.14, make(S, f, out, side) { const i = S.filt('highpass', 150); S.chain(i, S.filt('lowpass', 6000, 0.6), out); for (const d of side ? [-17, -9, -3, 5, 12] : [-13, -6, 2, 8, 18]) S.chain(S.osc('sawtooth', f, d), S.gain(0.15), i); } },
    pad: { at: every(40, 80, 5), sec: 2.8, loop: [0.9, 2.7], v: 0.5, ch: 2, a: 0.5, r: 0.8, make(S, f, out, side) { const l = S.filt('lowpass', cap(f * 4.5, 500, 1900), 0.6); S.chain(l, out); for (const d of side ? [-11, -4, 3, 9] : [-8, -2, 5, 12]) S.chain(S.osc('sawtooth', f, d), S.gain(0.18), l); S.chain(S.osc('sine', f * 0.5), S.gain(0.14), out); } },
    bell: { at: every(60, 96, 6), sec: 2.6, v: 0.34, r: 0.5, make(S, f, out) { for (const [k, v, t] of [[1, 0.7, 2.5], [2.01, 0.3, 1.4], [2.76, 0.2, 0.9], [5.4, 0.1, 0.35]]) S.chain(S.osc('sine', f * k), S.env([[0, v], [t, 0.001]]), out); } },
    // a combo organ from a garage, with its nervous vibrato
    organ: { at: every(52, 84, 5), sec: 1.5, loop: [0.37, 1.295], v: 0.3, ch: 2, a: 0.006, r: 0.04, make(S, f, out, side) { const v = S.osc('sine', 6.486), g = S.gain(f * 0.006 * (side ? 1 : -1)); v.connect(g); const l = S.chain(S.filt('lowpass', 4200), S.filt('peaking', 1500, 0.8, 4)); l.connect(out); for (const [k, a, t] of [[1, 0.3, 'square'], [2, 0.16, 'triangle'], [4, 0.07, 'triangle']]) { const o = S.osc(t, f * k); g.connect(o.frequency); S.chain(o, S.gain(a), l); } } },

    // --- an orchestra from afar ---
    strings: { at: every(40, 88, 4), sec: 2.9, loop: [1, 2.8], v: 0.5, ch: 2, a: 0.28, r: 0.5, make(S, f, out) { const l = S.chain(S.filt('highpass', 130), S.filt('peaking', 1100, 0.8, 2), S.filt('lowpass', cap(f * 7, 1800, 4600), 0.5)); l.connect(out); for (let i = 0; i < 4; i++) { const o = S.osc('sawtooth', f, (S.rnd() - 0.5) * 16), v = S.osc('sine', 4.7 + S.rnd() * 1.3), g = S.gain(f * 0.0032); v.connect(g).connect(o.frequency); S.chain(o, S.gain(0.2), l); } } },
    // bows that only bite
    spic: { at: every(40, 84, 4), sec: 0.42, v: 0.55, ch: 2, r: 0.05, make(S, f, out) { const l = S.chain(S.filt('highpass', 120), S.filt('peaking', 1300, 0.8, 3), S.filt('lowpass', [[0, 5200], [0.1, 2600], [0.4, 900]], 0.6), S.env([[0, 0.05], [0.012, 1], [0.09, 0.5], [0.4, 0.001]])); l.connect(out); const i = S.gain(1); i.connect(l); for (let k = 0; k < 4; k++) S.chain(S.osc('sawtooth', f, (S.rnd() - 0.5) * 18), S.gain(0.24), i); S.chain(S.noise(0.1), S.filt('bandpass', 2600, 0.8), S.env([[0, 0.35], [0.05, 0.001]]), out); } },
    brass: { at: every(36, 76, 4), sec: 2.5, loop: [0.9, 2.4], v: 0.5, ch: 2, a: 0.02, r: 0.16, make(S, f, out, side) { const l = S.filt('lowpass', [[0, f * 1.4], [0.07, cap(f * 8, 1200, 4800)], [0.35, cap(f * 5, 900, 3200)], [2.5, cap(f * 5, 900, 3200)]], 0.9); S.chain(l, S.drive(1.7, 0.12), S.filt('peaking', 900, 0.8, 2), out); for (const d of side ? [-9, 1, 8] : [-6, 3, 11]) S.chain(S.osc('sawtooth', [[0, f * 0.985], [0.06, f]], d), S.gain(0.26), l); } },
    // one blow of all low horns at once
    braam: { at: [28, 33, 38], sec: 3.6, v: 0.72, ch: 2, r: 0.4, make(S, f, out, side) { const d = S.drive(4, 0.18), l = S.filt('lowpass', [[0, 240], [0.16, 3100], [1, 1300], [3.4, 260]], 1.2); S.chain(l, S.env([[0, 0.03], [0.07, 1], [0.9, 0.7], [3.5, 0.001]]), d, S.filt('lowpass', 3600), S.filt('highpass', 26), out); for (const [k, v] of [[1, 0.3], [1.006, 0.3], [2, 0.26], [0.5, 0.3], [2.994, 0.12]]) S.chain(S.osc('sawtooth', f * k, side * 7), S.gain(v), l); } },
    choir: { at: every(48, 80, 4), sec: 2.9, loop: [1, 2.8], v: 0.5, ch: 2, a: 0.3, r: 0.6, make(S, f, out) { const i = S.gain(1), m = S.gain(1); for (const [q, v, b] of [[640, 1, 5], [1080, 0.6, 7], [2650, 0.24, 9], [3400, 0.1, 9]]) S.chain(i, S.filt('bandpass', q, b), S.gain(v * 2.4), m); S.chain(i, S.filt('lowpass', f * 1.5), S.gain(0.3), m); m.connect(out); for (let k = 0; k < 5; k++) { const o = S.osc('sawtooth', f, (S.rnd() - 0.5) * 24), v = S.osc('sine', 4.6 + S.rnd() * 1.4), g = S.gain(f * 0.005); v.connect(g).connect(o.frequency); S.chain(o, S.gain(0.2), i); } S.chain(S.noise(2.9), S.filt('bandpass', 2400, 0.7), S.gain(0.02), out); } }
  };

  // ---------- rendering ----------
  const Offline = window.OfflineAudioContext || window.webkitOfflineAudioContext, bank = new Map();
  const offline = (ch, sec) => { const need = Math.ceil(sec * RATE); try { return new Offline(ch, need, RATE); } catch { return new Offline(ch, Math.ceil(sec * 44100), 44100); } };
  const render = (c) => new Promise((ok, no) => { c.oncomplete = (e) => ok(e.renderedBuffer); const p = c.startRendering(); if (p && p.then) p.then(ok, no); });
  async function one(name, midi) {
    const I = INS[name], ch = I.ch || 1, c = offline(ch, I.sec), m = c.createChannelMerger(ch); m.connect(c.destination); const seed = [...name].reduce((a, x) => a * 31 + x.charCodeAt(0) | 0, midi * 977);
    for (let side = 0; side < ch; side++) { const g = c.createGain(); g.connect(m, 0, side); I.make(Shop(c, rng(seed + side * 7919)), hz(midi), g, side); }
    const b = await render(c), R = b.sampleRate; let peak = 0, sum = 0;
    for (let k = 0; k < ch; k++) {
      const d = b.getChannelData(k), n = d.length;
      // the end of a loop melts into what lies before its beginning
      if (I.loop) { const e = Math.floor(I.loop[1] * R), s = Math.floor(I.loop[0] * R), x = Math.min(s, Math.floor(0.3 * R)); for (let i = 0; i < x; i++) { const q = i / x; d[e - x + i] = d[e - x + i] * Math.cos(q * TAU / 4) + d[s - x + i] * Math.sin(q * TAU / 4); } }
      for (let i = 0, f = Math.min(n, 300); i < f; i++) d[n - 1 - i] *= i / f;
      for (let i = 0; i < n; i++) { const v = Math.abs(d[i]); if (v > peak) peak = v; sum += v * v; }
    }
    // all of them equally loud: struck things by their peak, held notes by their strength
    const rms = Math.sqrt(sum / (b.length * ch)) || 1, k = I.loop ? Math.min(0.2 / rms, 0.95 / (peak || 1)) : 0.9 / (peak || 1);
    for (let q = 0; q < ch; q++) { const d = b.getChannelData(q); for (let i = 0; i < d.length; i++) d[i] *= k; }
    return b;
  }
  const notesOf = (name) => INS[name].at || [60];
  // only the notes a song needs
  const keyFor = (name, m) => { let best = notesOf(name)[0]; for (const a of notesOf(name)) if (Math.abs(a - m) < Math.abs(best - m)) best = a; return best; };
  function fetch(name, midi) { const id = name + midi; let e = bank.get(id); if (!e) { e = { b: null }; e.p = one(name, midi).then((b) => { e.b = b; }, () => { e.b = null; }); bank.set(id, e); } return e; }

  // the answer of a room: many echoes that get duller. drip > 0: the springs of an old amplifier
  function room(ac, sec = 2, { bright = 0.5, pre = 0.012, drip = 0 } = {}) {
    const R = ac.sampleRate, n = Math.ceil(sec * R), b = ac.createBuffer(2, n, R), rnd = rng(4242), p = Math.floor(pre * R);
    for (let k = 0; k < 2; k++) {
      const d = b.getChannelData(k); let l = 0, l2 = 0;
      for (let i = p; i < n; i++) { const t = (i - p) / (n - p), a = cap(bright * (1 - t * 0.85), 0.02, 1); l += a * (rnd() * 2 - 1 - l); l2 += 0.02 * (l - l2); d[i] = (l - l2) * Math.exp(-6.2 * t) * Math.min(1, (i - p) / 120) / Math.sqrt(a); }
      for (let e = 0; e < 7; e++) { const i = p + Math.floor((0.004 + rnd() * 0.06) * R); if (i < n) d[i] += (rnd() < 0.5 ? -1 : 1) * 1.1 / (1 + e * 0.4); }
      if (drip) for (let e = 0; e < 6; e++) { const s = Math.floor((0.032 + e * 0.062 + k * 0.006) * R), len = Math.floor(0.055 * R); for (let i = 0; i < len && s + i < n; i++) { const t = i / len; d[s + i] += drip * Math.sin(TAU * (5200 * t - 2350 * t * t) * 0.055) * (1 - t) * Math.sqrt(t) * 0.8 ** e; } }
    }
    const c = ac.createConvolver(); c.buffer = b; return c;
  }

  // ---------- reading a song ----------
  const LETTER = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };
  const KIND = { '': [0, 4, 7], m: [0, 3, 7], 5: [0, 7, 12], 7: [0, 4, 7, 10], m7: [0, 3, 7, 10], maj7: [0, 4, 7, 11], sus4: [0, 5, 7], sus2: [0, 2, 7], dim: [0, 3, 6], aug: [0, 4, 8], 6: [0, 4, 7, 9], m6: [0, 3, 7, 9], add9: [0, 4, 7, 14], m9: [0, 3, 7, 14] };
  function pitch(w) { const m = /^([a-g])(#|b)?(\d)$/.exec(w); if (!m) throw new Error('no note: ' + w); return LETTER[m[1]] + (m[2] === '#' ? 1 : m[2] ? -1 : 0) + 12 * (+m[3] + 1); }
  function chord(w) { const m = /^([A-G])(#|b)?(.*)$/.exec(w); if (!m || !KIND[m[3]]) throw new Error('no chord: ' + w); return { root: (LETTER[m[1].toLowerCase()] + (m[2] === '#' ? 1 : m[2] ? -1 : 0) + 12) % 12, iv: KIND[m[3]] }; }
  // the lowest note of that name from `low` upwards
  const up = (pc, low) => low + ((pc - low) % 12 + 12) % 12;
  const LOUD = { x: 1, o: 0.68, '-': 0.36 };
  // what a player can be told: i instrument, in sections, v loudness, pan, r reverb, d echo, duck makes room for
  // the bass drum, at/to levels, ev/ph only every n-th bar, len, a, rel; and what he plays:
  //   l melody 'e5:4 g5:2 .:2 |' (trem: picked in sixteenths), or p one sign per sixteenth ('.' rest, '_' hold,
  //   f the last bars instead): x o - hits; 0-9a-z semitones above the root of the chord (from o upwards);
  //   as 'chord' the whole chord around o; as 'arp' the n-th tone of the chord; as 'abs' semitones above o
  // one player in one section -> what happens on each of its sixteenths: [loudness, length, notes]
  function part(tr, sec, last) {
    const chords = sec.split(/\s+/).map((w) => w.split('/').map(chord)), N = chords.length * 16, out = new Array(N).fill(null), I = INS[tr.i], at = (s) => { const c = chords[s >> 4]; return c[Math.floor((s & 15) / 16 * c.length)]; };
    if (tr.l) {
      const src = typeof tr.l === 'string' ? tr.l : tr.l[last.name]; if (!src) return null; let s = 0, n = 2;
      for (const w of src.trim().split(/\s+/)) { if (w === '|') { if (s % 16) throw new Error(`${tr.i} ${last.name}: a bar ends at ${s % 16}`); continue; } const [k, d] = w.split(':'); if (d) n = +d; if (k !== '.') { const m = [pitch(k) + (tr.up || 0)]; if (tr.trem) for (let i = 0; i < n; i++) out[(s + i) % N] = [i % 2 ? 0.8 : 1, 1, m]; else out[s % N] = [1, n, m]; } s += n; }
      if (s % 16) throw new Error(`${tr.i} ${last.name}: ends at ${s % 16}`); return out;
    }
    const src = (typeof tr.p === 'string' ? tr.p : tr.p[last.name]); if (!src) return null; const p = src.replace(/[\s|]/g, ''), f = tr.f && tr.f.replace(/[\s|]/g, ''); if (p.length % 16 || (f && f.length % 16)) throw new Error(`${tr.i}: ${p.length} steps`);
    const get = (s) => (f && s >= N - f.length ? f[s - (N - f.length)] : p[s % p.length]);
    for (let s = 0; s < N; s++) {
      const ch = get(s); if (ch === '.' || ch === '_' || (tr.ev && (s >> 4) % tr.ev !== (tr.ph || 0))) continue; let n = 1; while (s + n < N && get(s + n) === '_') n++; const c = at(s), beat = s % 4 ? (s % 2 ? 0.84 : 0.92) : 1;
      if (tr.as === 'chord') { const mid = tr.o || 60; out[s] = [LOUD[ch] || 1, n, c.iv.map((q) => up((c.root + q) % 12, mid - 6))]; }
      else if (tr.as === 'arp') { const k = parseInt(ch, 36), q = c.iv.length, low = up(c.root, (tr.o || 60) - 5); out[s] = [beat, n, [low + c.iv[k % q] % 12 + 12 * Math.floor(k / q)]]; }
      else if (tr.as === 'abs') out[s] = [beat, n, [tr.o + parseInt(ch, 36)]];
      else if (I.one && !I.at) out[s] = [LOUD[ch] || 1, 1, [60]];
      else if (I.one) out[s] = [LOUD[ch] || (ch === '0' ? 1 : 0.85), 1, [I.at[0] + (LOUD[ch] ? 0 : parseInt(ch, 36))]];
      else out[s] = [beat, n, [up(c.root, tr.o || 28) + parseInt(ch, 36)]];
    }
    return out;
  }

  // one note of one instrument. false: it is still being built
  function hit(ac, to, name, m, t, { v = 1, len = 0.2, a, rel, rate = 1 } = {}) {
    const I = INS[name], key = keyFor(name, m), b = fetch(name, key).b; if (!b) return false; const s = ac.createBufferSource(), g = ac.createGain(), p = v * I.v, up = Math.min(a === undefined ? I.a || 0 : a, len), r = rel || I.r || 0.05;
    s.buffer = b; s.playbackRate.value = rate * 2 ** ((m - key) / 12) * (I.one ? 1 + (Math.random() - 0.5) * 0.02 : 1); if (I.loop) { s.loop = true; s.loopStart = I.loop[0]; s.loopEnd = I.loop[1]; }
    if (up) { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(p, t + up); } else g.gain.setValueAtTime(p, t);
    if (!I.one) { const e = Math.max(t + len, t + up + 0.002); g.gain.setValueAtTime(p, e - 0.001); g.gain.setTargetAtTime(0, e, r / 3); s.start(t); s.stop(e + r * 2.2 + 0.02); } else s.start(t);
    s.connect(g); g.connect(to); return true;
  }

  // ---------- the band itself ----------
  class Band {
    constructor(ac, to, { songs, size = 2.1, bright = 0.45, drip = 0, vol = 1, quiet = () => false } = {}) {
      this.ac = ac; this.songs = songs; this.song = null; this.name = ''; this.heat = 0; this.timer = null; this.tracks = []; this.vol = vol; this.rate = 1; this.quiet = quiet;
      const g = (v, ...o) => { const n = ac.createGain(); n.gain.value = v; for (const x of o) n.connect(x); return n; }, f = (type, q, ga = 0) => { const b = ac.createBiquadFilter(); b.type = type; b.frequency.value = q; b.gain.value = ga; return b; };
      this.out = g(0, to);
      // the desk: glue, a little air on top, and a ceiling that bends instead of cracking
      const lid = ac.createWaveShaper(), a = new Float32Array(2049); for (let i = 0; i < a.length; i++) { const x = i / 1024 - 1; a[i] = Math.sign(x) * (Math.abs(x) < 0.6 ? Math.abs(x) : 0.6 + 0.36 * Math.tanh((Math.abs(x) - 0.6) / 0.36)); } lid.curve = a; lid.connect(this.out);
      const comp = ac.createDynamicsCompressor(); comp.threshold.value = -15; comp.knee.value = 9; comp.ratio.value = 2.6; comp.attack.value = 0.012; comp.release.value = 0.16;
      const air = f('highshelf', 7000, 2), cut = f('highpass', 28); comp.connect(air); air.connect(lid); cut.connect(comp); this.sum = g(0.8, cut);
      // what makes room for the bass drum goes through here
      this.duck = g(1, this.sum); this.rev = g(1); const wet = g(0.9, this.sum), rv = room(ac, size, { bright, drip }), rc = f('highpass', 210); this.rev.connect(rc); rc.connect(rv); rv.connect(wet);
      // an echo that swaps sides
      this.dly = g(1); const L = ac.createDelay(2), Rr = ac.createDelay(2), dl = f('lowpass', 3200), dh = f('highpass', 300), fb = g(0.42), pl = ac.createStereoPanner(), pr = ac.createStereoPanner(); pl.pan.value = -0.75; pr.pan.value = 0.75; this.dly.connect(dh); dh.connect(dl); dl.connect(L); L.connect(pl); L.connect(Rr); Rr.connect(pr); Rr.connect(fb); fb.connect(dl); pl.connect(this.sum); pr.connect(this.sum); pr.connect(g(0.25, this.rev)); this.echo = [L, Rr];
    }
    static get instruments() { return INS; }
    static hit(...a) { return hit(...a); }
    // a noise with variants, somewhere between left and right
    static noise(ac, to, name, v, pan = 0, rate = 1, when = 0) { const p = ac.createStereoPanner(), n = notesOf(name); p.pan.value = cap(pan, -1, 1); p.connect(to); return hit(ac, p, name, n[Math.random() * n.length | 0], ac.currentTime + when, { v, rate: rate * (0.94 + Math.random() * 0.12) }); }
    // megabytes of all notes built so far
    static weight() { let n = 0; for (const e of bank.values()) if (e.b) n += e.b.length * e.b.numberOfChannels * 4; return Math.round(n / 1e5) / 10; }
    // has these notes built: [['chug', 45], ...]
    static ask(list) { return Promise.all(list.flatMap(([i, m]) => (m === undefined ? notesOf(i) : [m]).map((k) => fetch(i, keyFor(i, k)).p))); }
    // a small room for the noises of a game: they stand in the same place as the music
    static space(ac, from, to, amount = 0.16, opt = {}) { const g = ac.createGain(), h = ac.createBiquadFilter(), r = room(ac, opt.size || 1.5, opt); g.gain.value = amount; h.type = 'highpass'; h.frequency.value = opt.low || 220; from.connect(g); g.connect(h); h.connect(r); r.connect(to); return g; }
    // read the table; the parts are kept with the song
    static read(song) {
      if (song.parts) return song; song.parts = {}; song.need = new Map();
      for (const [name, sec] of Object.entries(song.sec)) { song.parts[name] = song.t.map((tr) => (!tr.in || tr.in.includes(name) ? part(tr, sec, { name }) : null)); song.parts[name].len = sec.split(/\s+/).length * 16; }
      for (const list of Object.values(song.parts)) list.forEach((p, k) => { if (p) for (const e of p) if (e) for (const m of e[2]) { const i = song.t[k].i, n = keyFor(i, m); song.need.set(i + n, [i, n]); } });
      return song;
    }
    async load(name) { const s = Band.read(this.songs[name]); for (const [i, n] of s.need.values()) await fetch(i, n).p; }
    // starts a song, or changes to it at the next bar
    async play(name, { now = false } = {}) {
      if (this.want === name && (this.timer || this.hold)) return; this.want = name; this.hold = !this.timer; await this.load(name); if (this.want !== name) return; this.hold = false; const ac = this.ac;
      if (!this.timer || now || !this.song) { this.seat(name); this.at = ac.currentTime + 0.12; this.pos = 0; this.k = 0; } else this.next = name;
      this.out.gain.cancelScheduledValues(ac.currentTime); this.out.gain.setTargetAtTime(this.vol * (this.song.v || 1), ac.currentTime, 0.05); if (!this.timer && !this.deaf) this.timer = setInterval(() => this.tick(), 60);
    }
    stop(tau = 0.15) { this.want = null; this.hold = false; this.next = null; if (this.timer) clearInterval(this.timer); this.timer = null; this.out.gain.cancelScheduledValues(this.ac.currentTime); this.out.gain.setTargetAtTime(0, this.ac.currentTime, tau); }
    get playing() { return !!this.timer; }
    // how hot it is, 0 to 1: players join and leave
    level(v, tau = 0.35) { this.heat = v; const t = this.ac.currentTime; for (const r of this.tracks) { const on = v >= (r.tr.at || 0) && v < (r.tr.to || 9); if (on !== r.on) { r.on = on; r.gain.gain.setTargetAtTime(on ? 1 : 0, t, on ? tau * 0.4 : tau); } } }
    // everybody takes a seat: one channel of the desk for each
    seat(name) {
      const ac = this.ac, S = Band.read(this.songs[name]), old = this.tracks, t = ac.currentTime; for (const r of old) r.gain.gain.setTargetAtTime(0, t + 0.05, 0.25); if (old.length && !this.deaf) setTimeout(() => { for (const r of old) r.pan.disconnect(); }, 3000);
      this.song = S; this.name = name; this.next = null; const st = 15 / S.bpm; this.echo[0].delayTime.setTargetAtTime(Math.min(1.9, st * (S.echo || 3)), t, 0.01); this.echo[1].delayTime.setTargetAtTime(Math.min(1.9, st * (S.echo || 3)), t, 0.01);
      this.tracks = S.t.map((tr) => { const gain = ac.createGain(), pan = ac.createStereoPanner(), on = this.heat >= (tr.at || 0) && this.heat < (tr.to || 9), put = (v, to) => { if (!v) return; const g = ac.createGain(); g.gain.value = v; pan.connect(g); g.connect(to); }; gain.gain.value = on ? 1 : 0; pan.pan.value = tr.pan || 0; gain.connect(pan); pan.connect(tr.duck ? this.duck : this.sum); put(tr.r, this.rev); put(tr.d, this.dly); return { tr, gain, pan, on, I: INS[tr.i] }; });
    }
    tick(ahead = 0.3) {
      const ac = this.ac, S = this.song; if (!S || (ac.state === 'suspended' && !this.deaf)) return; const st = 15 / S.bpm / this.rate;
      // asleep for a while: go on where the song would be, without playing what was missed
      if (this.at < ac.currentTime - 0.05 && !this.deaf) { const n = Math.ceil((ac.currentTime + 0.05 - this.at) / st); this.at += n * st; for (let i = 0; i < n; i++) this.walk(); }
      while (this.at < ac.currentTime + ahead) { if (this.next && this.k % 16 === 0) { this.seat(this.next); this.pos = 0; this.k = 0; } this.beat(this.at + (this.k % 2 ? st * (this.song.sw || 0) : 0), 15 / this.song.bpm / this.rate); this.at += 15 / this.song.bpm / this.rate; this.walk(); }
    }
    walk() { if (++this.k >= this.song.parts[this.song.form[this.pos]].len) { this.k = 0; if (++this.pos >= this.song.form.length) this.pos = this.song.from || 0; } }
    beat(t, st) {
      if (this.quiet()) return;   // nobody hears it: the song goes on in the head only
      const S = this.song, P = S.parts[S.form[this.pos]];
      for (let i = 0; i < this.tracks.length; i++) { const r = this.tracks[i], e = P[i] && P[i][this.k]; if (e && r.on) this.note(r, e, t, st); }
      if (S.pump) { const i = S.kickAt === undefined ? S.kickAt = S.t.findIndex((x) => x.i === 'kick') : S.kickAt, e = i >= 0 && this.tracks[i].on && P[i] && P[i][this.k]; if (e) { this.duck.gain.setTargetAtTime(1 - S.pump, t, 0.006); this.duck.gain.setTargetAtTime(1, t + 0.05, 0.09); } }
    }
    note(r, [v, n, notes], t, st) {
      const tr = r.tr, human = tr.i === 'kick' ? 0 : Math.random() * 0.006;
      for (const m of notes) hit(this.ac, r.gain, tr.i, m, Math.max(0, t + human), { v: v * (tr.v || 0.5) * (0.94 + Math.random() * 0.06) / (notes.length > 1 ? 1.7 : 1), len: n * st * (tr.len || 1), a: tr.a, rel: tr.rel });
    }
  }
  window.Band = Band;
})();
