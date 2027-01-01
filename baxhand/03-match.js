'use strict';
// ============================================================
// BAXHAND - the rules. No picture, no DOM, no sound: those listen to the events.
//
// One button: hold it and the racket goes back (charge), let go and it swings. The more
// charge, the harder the ball - but whoever holds hardly moves. Letting go in the last
// PERFECT seconds before the ball arrives is a perfect hit; perfect and fully charged is a
// turbo ball. Who just keeps holding swings by himself, a touch late: never perfect.
// The stick aims while the ball is hit: sideways the corner, back a lob (or, uncharged, a drop shot).
//
// Every ball that dies is a point for somebody, so two balls are two points. Four points
// are a game, there is no advantage at 40-40.
// ============================================================
const PERFECT = 0.1, SOON = 0.43, DIVE = 1.25, WHIFF = 0.42, FULL = 0.95;
const BOOM_R = 3.4;
const CHILL = 1.1, MUCK = 5, ICE = 7, LAG = 9;     // seconds frozen, sticky, on ice; ticks the legs are late on ice
const other = (i) => 1 - i;

function makePlayer(id, who) {
  const side = id ? 1 : -1;
  return { id, who, st: MUTANTS[who], side, face: -side, p: [0, side * 11.4], v: [0, 0], z: 0, vz: 0, in: { x: 0, y: 0, hit: false, special: false }, was: { hit: false, special: false },
    brain: null, holding: false, charge: 0, cramp: 0, late: 0, swing: null, busy: 0, state: '', t: 0, dur: 0, safe: 0, rage: 0.2, armed: false, turn: 0, long: 0, soot: 0, muck: 0, lag: [], hand: 1, pull: null, aim: null, won: 0, lost: 0 };
}

const Game = {
  phase: 'menu', t: 0, players: [], balls: [], crates: [], craters: [], puddles: [], loogies: [], dumps: [], ice: [0, 0], chill: 0, pts: [0, 0], games: [0, 0], need: 2, server: 0, rally: 0, wait: 0, demo: true, stats: null,
  listeners: {}, rng: Math.random,
  on(name, fn) { (this.listeners[name] = this.listeners[name] || []).push(fn); },
  emit(name, ...a) { for (const fn of this.listeners[name] || []) fn(...a); for (const fn of this.listeners['*'] || []) fn(name, ...a); },
  r(a, b) { return a + this.rng() * (b - a); },

  // who: two mutant names; brains: a level (0..2) or null for a person; need: games to win
  start({ who, brains = [null, 1], need = 2, seed = (Math.random() * 1e9) | 0, demo = false }) {
    this.rng = mulberry(seed); this.seed = seed; this.demo = demo; this.need = need; this.t = 0;
    this.players = who.map((w, i) => { const P = makePlayer(i, w); if (brains[i] !== null && brains[i] !== undefined) P.brain = new Brain(LEVELS[brains[i]], P); return P; });
    this.pts = [0, 0]; this.games = [0, 0]; this.server = demo ? (this.rng() < 0.5 ? 0 : 1) : 0; this.points = 0; this.craters = []; this.balls = []; this.crates = []; this.clean(); this.winner = -1;
    this.stats = { hits: [0, 0], perfect: [0, 0], fastest: [0, 0], longest: 0, booms: 0, falls: [0, 0], points: [0, 0] };
    this.crateIn = this.r(7, 12); this.go('intro', demo ? 0.01 : 3.4);
  },
  go(phase, wait = 0) { this.phase = phase; this.wait = wait; this.emit('phase', phase); },
  clean() { if (this.chill > 0) this.emit('warm'); this.puddles = []; this.loogies = []; this.dumps = []; this.ice = [0, 0]; this.chill = 0; },
  live() { return this.balls.filter((b) => !b.dead); },

  // ---------- a point begins ----------
  ready() {
    this.balls = []; this.crates = []; this.clean(); this.rally = 0; this.over = false;
    const S = this.players[this.server], R = this.players[other(this.server)], court = this.pts[0] + this.pts[1] & 1 ? -1 : 1;     // right of the server first, then left
    S.p = [court * S.face * 1.5, S.side * (COURT.L + 0.5)]; R.p = [court * S.face * -2.6, R.side * (COURT.L + 0.6)];
    for (const P of this.players) Object.assign(P, { v: [0, 0], z: 0, vz: 0, holding: false, charge: 0, cramp: 0, swing: null, busy: 0, state: '', t: 0, safe: 0, soot: 0, muck: 0, lag: [], pull: null }, { was: { hit: P.in.hit, special: P.in.special } });
    const b = makeBall([S.p[0], S.p[1], 1.2]); b.by = S.id; b.held = true; b.served = true; this.balls.push(b); this.court = court; this.go('serve'); this.serveT = 0;
  },

  // ---------- one tick ----------
  tick() {
    if (this.phase === 'menu' || this.phase === 'over') return; this.t += TICK; this.wait -= TICK;
    if (this.phase === 'intro') { if (this.wait <= 0) this.ready(); return; }
    for (const P of this.players) { if (P.brain) P.brain.think(this); this.player(P); }
    this.weather();
    for (const b of this.balls) this.ball(b);
    this.balls = this.balls.filter((b) => !b.gone);
    if (this.phase === 'serve') { this.serveT += TICK; if (this.serveT > 7 && Math.floor(this.serveT / 6) !== Math.floor((this.serveT - TICK) / 6)) this.emit('heckle', 'idle'); }
    if (this.phase === 'point' && this.wait <= 0) { if (this.winner >= 0) { this.go('over'); this.emit('match', this.winner); } else this.ready(); }
  },

  // ---------- players ----------
  fall(P, state, dur) { if (P.state === 'air') return; P.state = state; P.t = 0; P.dur = dur; P.holding = false; P.charge = 0; P.swing = null; P.pull = null; if (!['stagger', 'ouch', 'jump', 'frozen', 'buried'].includes(state)) this.stats.falls[P.id]++; this.emit(state, P); },
  player(P) {
    const I = P.in, st = P.st, press = I.hit && !P.was.hit, let_ = !I.hit && P.was.hit, spec = I.special && !P.was.special; P.was.hit = I.hit; P.was.special = I.special;
    P.safe = Math.max(0, P.safe - TICK); P.busy = Math.max(0, P.busy - TICK); P.soot = Math.max(0, P.soot - TICK * 0.22); const slick = this.ice[P.id] > 0; if (P.muck > 0 && (P.muck -= TICK) <= 0) { P.muck = 0; this.emit('clean', P); }
    if (P.long > 0 && this.phase === 'rally') P.long = Math.max(0, P.long - TICK);
    if (P.state) {
      P.t += TICK;
      if (P.state === 'frozen') { P.v = [0, 0]; if (press) { P.dur -= 0.1; this.emit('crack', P); } if (P.t >= P.dur) this.emit('thaw', P); }
      if (P.state === 'air') { P.z += P.vz * TICK; P.vz -= 15 * TICK; if (P.z <= 0 && P.vz < 0) { P.z = 0; P.state = ''; this.fall(P, 'down', 0.75); } }
      else if (P.state === 'jump') { P.z = Math.max(0, 2.3 * Math.sin(Math.PI * Math.min(1, P.t / 0.55))); if (P.t >= 0.55 && !P.landed) { P.landed = true; this.quake(P); } }
      if (P.state !== 'air' && P.t >= P.dur) { P.state = ''; P.z = 0; P.safe = Math.max(P.safe, 0.7); }
      const f = P.state === 'slip' || P.state === 'stagger' ? 2.2 : P.state === 'air' ? 0.2 : slick ? 1.3 : 7; P.v = P.v.map((v) => v * Math.exp(-f * TICK)); this.walk(P); if (P.state) return;
    }
    if (spec && P.rage >= 1 && !P.armed) { P.armed = true; this.emit('arm', P); if (this.next(P) === 'arms') this.special(P, null); }
    const mine = this.phase === 'serve' && P.id === this.server;
    if (press && !P.swing && P.busy <= 0) { P.holding = true; P.charge = 0; P.cramp = 0; P.late = 0; this.emit('hold', P); }
    if (P.holding) {
      // at full power the arm holds for a moment, then it cramps and the power goes
      if (P.charge < 1) P.charge = Math.min(1, P.charge + TICK / st.charge * (P.muck > 0 ? 0.75 : 1)); else P.cramp += TICK;
      if (P.cramp > 1.3) { P.charge = Math.max(0.45, 1 - (P.cramp - 1.3) * 0.7); if (P.charge < 1 && P.cramp - TICK <= 1.3) this.emit('cramp', P); }
      if (mine) { if (let_ || P.cramp > 1.6) this.toss(P); }
      else if (let_) this.release(P, false);
      else { const c = this.coming(P); if (c && c.i === 0 && c.d <= this.reach(P) + DIVE) { if (++P.late > 3) this.release(P, true); } else P.late = 0; if (c) P.hand = this.handOf(P, c.p); }
    }
    let sp = st.speed * (P.brain ? P.brain.lv.legs : 1); if (P.muck > 0) sp *= 0.64; if (P.holding) sp *= 0.38; if (P.swing) sp *= 0.25; else if (P.busy > 0) sp *= 0.6;
    if (P.swing) { this.swinging(P); if (P.state) return; }
    let x = I.x, y = I.y; const l = Math.hypot(x, y); if (l > 1) { x /= l; y /= l; }
    if (mine || this.phase === 'serve') y = 0;
    // on ice the legs do what they were told a moment ago, and the rest of him keeps going
    if (slick) { P.lag.push([x, y]); [x, y] = P.lag.length > LAG ? P.lag.shift() : [0, 0]; } else P.lag.length = 0;
    const k = 1 - Math.exp(-(slick ? (Math.hypot(x, y) > 0.1 ? 2.3 : 0.9) : l > 0.1 ? 13 : 16) * TICK); P.v[0] += (x * sp - P.v[0]) * k; P.v[1] += (y * sp - P.v[1]) * k;
    if (P.pull && P.swing) { P.v = P.pull.slice(); }
    this.walk(P, mine);
    if (P.safe <= 0) for (const q of this.puddles) if (Math.hypot(P.p[0] - q.x, P.p[1] - q.y) < q.r && Math.hypot(P.v[0], P.v[1]) > 1.6 && q.by !== P.id) { const s = 1.15; P.v = P.v.map((v) => v * s); this.fall(P, 'slip', 0.52); break; }
  },
  walk(P, serving) {
    P.p[0] = clamp(P.p[0] + P.v[0] * TICK, -7.6, 7.6); let y = (P.p[1] + P.v[1] * TICK) * P.side;
    if (serving) P.p[0] = clamp(P.p[0], this.court * P.face > 0 ? 0.3 : -4.4, this.court * P.face > 0 ? 4.4 : -0.3);
    if (y < 0.75) { const hard = -P.v[1] * P.side > 2.4; y = 0.75; if (hard && !P.state) { P.v = [P.v[0] * 0.3, P.side * 4.5]; this.fall(P, 'ouch', 0.55); } }
    P.p[1] = Math.min(y, 16.2) * P.side;
  },
  reach(P) { return P.st.reach + (P.long > 0 ? 1.7 : 0); },
  handOf: (P, q) => ((q[0] - P.p[0]) * P.face >= -0.15 ? 1 : -1),

  // when and where a ball comes closest: { b, i ticks from now, d metres, p }
  look(P, b, span = 40) {
    if (b.dead || b.held || b.by === P.id) return null;
    const w = Flight.path(b, this.craters), ax = P.p[0], ay = P.p[1] + P.face * 0.4; let best = null;
    for (let i = 0; i <= span && b.wayAt + i < w.length; i++) { const q = w[b.wayAt + i]; if (q[1] * P.side < 0.12 || (b.served && q[3] < 1) || q[2] > P.st.high + 0.35) continue; const d = Math.hypot(q[0] - ax, q[1] - ay); if (!best || d < best.d - 1e-4) best = { b, i, d, p: q }; }
    return best;
  },
  coming(P) {
    let best = null; const R = this.reach(P) + DIVE;
    for (const b of this.balls) { const c = this.look(P, b); if (c && (!best || (c.d <= R) > (best.d <= R) || ((c.d <= R) === (best.d <= R) && c.i < best.i))) best = c; }
    return best;
  },

  // ---------- swing ----------
  // where the shot should go: with the legs, or (touch) with a drag of its own
  steer: (P) => P.aim || [P.in.x, P.in.y],
  release(P, auto) {
    const c = this.coming(P), R = this.reach(P); P.holding = false;
    if (!c || c.d > R + DIVE || c.i * TICK > SOON) { P.swing = { t: 0, hitAt: 0.08, whiff: true, charge: P.charge, dur: WHIFF }; P.charge = 0; this.emit('whiff', P, !!c); return; }
    const early = c.i * TICK, perfect = !auto && early <= PERFECT, dive = c.d > R, hitAt = Math.max(early, 0.07);
    P.swing = { t: 0, hitAt, b: c.b, perfect, auto, dive, charge: P.charge, q: auto ? 0.9 : perfect ? 1 : lerp(0.94, 0.62, (early - PERFECT) / (SOON - PERFECT)), ax: this.steer(P)[0], ay: this.steer(P)[1], dur: hitAt + (dive ? 0.12 : 0.26), spot: c.p, done: false };
    P.hand = this.handOf(P, c.p); P.charge = 0;
    const far = Math.max(0, c.d - (dive ? 1 : 1.05)), dx = c.p[0] - P.p[0], dy = c.p[1] - P.p[1] - P.face * 0.4, l = Math.hypot(dx, dy) || 1; P.pull = far > 0.05 ? [dx / l * far / hitAt, dy / l * far / hitAt] : null;
    if (P.pull) { const v = Math.hypot(P.pull[0], P.pull[1]); if (v > 12) P.pull = P.pull.map((q) => q * 12 / v); }
    if (dive) this.emit('dive', P);
  },
  swinging(P) {
    const s = P.swing; s.t += TICK; if (!P.aim && Math.hypot(P.in.x, P.in.y) > 0.3 && !s.done) { s.ax = P.in.x; s.ay = P.in.y; }
    if (s.serve) { const b = s.b; if (!s.done) { const k = clamp(s.t / s.hitAt, 0, 1); b.p = [P.p[0] + P.face * 0.35, P.p[1] + P.face * 0.45, 1.25 + 2.5 * k * (1.55 - k)]; } if (!s.done && s.t >= s.hitAt) { s.done = true; this.serve(P, s); } }
    else if (!s.whiff && !s.done && s.t >= s.hitAt) {
      s.done = true; P.pull = null; const b = s.b, d = Math.hypot(b.p[0] - P.p[0], b.p[1] - P.p[1]);
      if (b.dead || b.by === P.id || d > this.reach(P) + DIVE + 0.5 || b.p[2] > P.st.high + 0.6) { s.whiff = true; this.emit('whiff', P, true); } else this.strike(P, b, s);
    }
    if (P.swing === s && s.t >= s.dur) { P.swing = null; P.pull = null; P.busy = s.whiff ? 0.12 : 0.05; if (s.dive) this.fall(P, 'down', 0.55); }
  },
  toss(P) {
    const b = this.balls.find((q) => q.held); P.holding = false; if (!b) return;
    P.swing = { t: 0, hitAt: 0.42, serve: true, b, charge: P.charge, perfect: P.charge >= FULL && P.cramp < 0.22, ax: this.steer(P)[0], ay: this.steer(P)[1], dur: 0.72, done: false }; P.hand = 1; P.charge = 0; this.emit('toss', P);
  },
  serve(P, s) {
    const b = s.b, T = this.players[other(P.id)], pow = clamp(0.2 + s.charge * 0.8, 0, 1) * lerp(0.72, 1, P.st.power) * (s.perfect ? 1.12 : 1);
    b.held = false; b.by = P.id; b.p = [P.p[0] + P.face * 0.35, P.p[1] + P.face * 0.5, 2.55]; b.hop = lerp(1.15, 1.35, pow); b.roll = 0.74;
    const box = -this.court * P.face, out = clamp(s.ax * box, -1, 1), x = box * lerp(2.3, out > 0 ? 4.3 : 0.6, Math.abs(out)) + this.r(-0.25, 0.25), y = T.side * this.r(4.8, 5.9);     // the box across, wider or down the middle
    Flight.aim(b, clamp(x, -4.5, 4.5), y, lerp(14, 27, pow), 0.22); this.rally = 1; this.phase = 'rally'; this.after(P, b, { serve: true, pow, perfect: s.perfect, charge: s.charge });
  },

  // the ball leaves the racket
  strike(P, b, s) {
    const st = P.st, foe = this.players[other(P.id)], back = s.ay * P.face < -0.45, deep = s.ay * P.face > 0.45, hot = b.kind === 'turbo';
    const shaken = hot && s.charge < 0.5 && !s.perfect && !P.long;                               // a turbo ball meets a cold racket
    let pow = clamp((0.16 + 0.84 * s.charge) * lerp(0.45, 1, st.power) * s.q + (s.perfect ? 0.08 : 0), 0.08, 1); if (s.dive) pow *= 0.45; if (P.long > 0) pow = Math.max(pow, 0.9); if (shaken) pow = 0.08;      // long arms are long levers
    const smash = b.p[2] > 1.85 && s.charge > 0.2 && !back && !shaken && !s.dive, drop = back && s.charge < 0.3 && !shaken && !s.dive, lob = (back && !drop) || shaken || (s.dive && pow < 0.25);
    const wide = (1 - st.control) * (s.perfect ? 0.3 : 1) * (0.5 + s.charge) + (s.dive ? 0.5 : 0);
    let tx = Math.abs(s.ax) > 0.25 ? s.ax * (COURT.W - 0.5) : clamp(P.p[0] * 0.25, -1.2, 1.2); if (shaken || (s.dive && Math.abs(s.ax) <= 0.25)) tx *= 0.4;
    tx = clamp(tx + this.r(-wide, wide) * 0.9, -COURT.W + 0.25, COURT.W - 0.25); let ty = drop ? this.r(1.9, 2.7) : lob ? this.r(shaken ? 5.5 : 8.6, shaken ? 7 : 10) : deep ? this.r(9.4, 10.3) : this.r(7.4, 9.3);
    // things go wrong only for a reason: too early, on the stretch, too fancy
    const risk = s.perfect || shaken ? 0 : (s.q < 0.75 ? 0.1 : 0.012) + (s.dive ? 0.12 : 0) + (drop ? 0.05 : 0) + (s.charge > 0.9 ? 0.03 : 0); let fault = '';
    if (this.rng() < risk * (1.7 - st.control)) { fault = this.rng() < 0.55 ? 'net' : 'out'; if (fault === 'out') { if (this.rng() < 0.5) ty = COURT.L + this.r(0.6, 2.2); else tx = (tx < 0 ? -1 : 1) * (COURT.W + this.r(0.5, 1.6)); } }
    const v = drop ? 11 : lob ? 11.5 : lerp(13, 30, pow) * (smash ? 1.22 : 1); b.p[1] = Math.abs(b.p[1]) < 0.4 ? P.side * 0.4 : b.p[1];
    if (b.kind === 'turbo') b.kind = 'normal'; if (b.kind === 'drunk' && --b.sips <= 0) { b.kind = 'normal'; b.wob = 0; }
    const turbo = s.perfect && (s.charge >= FULL || P.long > 0) && !drop && !lob && b.kind === 'normal'; if (turbo) b.kind = 'turbo';
    b.by = P.id; b.served = false; b.hop = drop ? 0.55 : lob ? 2.1 : smash ? 1.75 : lerp(1.1, 1.25, pow); b.roll = drop ? 0.4 : lob ? 0.62 : 0.78;
    Flight.aim(b, tx, foe.side * ty, turbo ? Math.max(v, 22) * 1.24 : v, fault === 'net' ? -0.55 : lob ? 3.1 : drop ? 0.3 : lerp(0.42, 0.24, pow));
    this.rally++; this.after(P, b, { pow, perfect: s.perfect, smash, drop, lob, dive: s.dive, turbo, shaken, charge: s.charge, early: s.q < 0.75, fault });
    if (shaken) { P.v = [0, P.side * 6.5]; this.fall(P, 'stagger', 0.6); }
  },
  after(P, b, how) {
    const S = this.stats, kmh = Math.round(len(b.v) * 7.2); how.kmh = kmh; S.hits[P.id]++; if (how.perfect) S.perfect[P.id]++; S.fastest[P.id] = Math.max(S.fastest[P.id], kmh); S.longest = Math.max(S.longest, this.rally);
    if (!P.armed) this.feed(P, how.serve ? 0.02 : 0.045 + (how.perfect ? 0.055 : 0)); this.emit('hit', P, b, how);
    if (P.muck > 0) P.muck = Math.max(0.01, P.muck - 1);     // every swing throws some of it off
    if (P.armed && !how.serve && !how.fault) this.special(P, b);
    if (!how.serve && this.rally > 0 && this.rally % 14 === 0) this.emit('heckle', 'long');
  },
  feed(P, n) { const f = P.rage >= 1; P.rage = Math.min(1, P.rage + n); if (!f && P.rage >= 1) this.emit('rage', P); },

  // ---------- specials ----------
  next: (P) => P.st.specials[P.turn % 2],
  special(P, b) {
    const foe = this.players[other(P.id)]; let what = this.next(P); if (what === 'any') what = TRICKS[this.rng() * 3 | 0]; P.armed = false; P.rage = 0; P.turn++; this.emit('special', P, b, what);
    if (what === 'arms') P.long = 8;
    if (what === 'twice') this.split(b);
    if (what === 'freeze') { this.chill = 2.6; foe.v = [0, 0]; if (foe.state !== 'air') this.fall(foe, 'frozen', CHILL); }
    if (what === 'dump') this.dumps.push({ on: foe.id, t: 0, dur: 0.75 });
    if (what === 'ice') this.ice[foe.id] = ICE;
    if (what === 'flop') { this.fall(P, 'jump', 0.8); P.landed = false; }
    if (what === 'loogie') {
      // between the other one and the place where they will meet the ball
      const w = Flight.path(b, this.craters); let q = w[w.length - 1], best = 1e9; for (const p of w) { if (p[1] * foe.side < 1 || p[2] > 2) continue; const d = Math.hypot(p[0] - foe.p[0], p[1] - foe.p[1]) - (p[3] ? 1 : 0); if (d < best) { best = d; q = p; } }
      this.loogies.push({ from: [P.p[0], P.p[1], 1.6], to: [lerp(foe.p[0], q[0], 0.55), lerp(foe.p[1], q[1], 0.55), 0], t: 0, dur: 0.5, by: P.id });
    }
  },
  quake(P) { this.emit('quake', P); const F = this.players[other(P.id)]; if (F.state !== 'air') { F.v = [F.v[0] * 0.2, 0]; this.fall(F, 'down', 0.75); } },
  split(b) {
    const c = makeBall(b.p); Object.assign(c, { by: b.by, kind: 'normal', hop: b.hop, roll: b.roll, twin: true }); b.twin = true; const l = this.landing(b), x = l[0] > 0 ? l[0] - this.r(3.6, 5) : l[0] + this.r(3.6, 5);
    Flight.aim(c, clamp(x, -4.2, 4.2), Math.sign(l[1]) * clamp(Math.abs(l[1]) - 1.2, 3, 9.5), 11, 2.6); this.balls.push(c); this.emit('split', b, c);
  },
  landing(b) { Flight.path(b, this.craters); return b.land || [b.p[0], b.p[1]]; },

  // ---------- balls ----------
  ball(b) {
    if (b.held) { if (!this.players[b.by].swing) { const P = this.players[b.by]; b.p = [P.p[0] - P.face * 0.45, P.p[1] + P.face * 0.35, 1.05]; } return; }
    if (b.dead) { b.deadT += TICK; if (b.dead === 'roll') { Flight.step(b, []); if (!b.bonk && (Math.abs(b.p[0]) > 8.7 || Math.abs(b.p[1]) > 17.4)) { b.bonk = true; b.v = b.v.map((v) => v * -0.25); b.v[2] = 5; this.emit('crowdhit', b); } } if (b.deadT > 2.2) b.gone = true; return; }
    const y0 = b.p[1], ev = Flight.move(b, this.craters);
    if (b.kind === 'bomb') { b.fuse -= TICK; if (b.fuse <= 0) { this.boom(b, 'fuse'); return; } }
    if ((y0 < 0) !== (b.p[1] < 0) && ev !== 'net') this.cross(b);
    if (ev === 'net') { b.p[1] = Math.sign(y0) * 0.06; this.kill(b, 'net', other(b.by)); return; }
    if (ev === 'bounce') {
      this.emit('bounce', b);
      if (b.bounces > 1) { if (b.kind === 'bomb') this.boom(b, 'bounce'); else this.kill(b, 'roll', b.by); return; }
      const fair = Math.sign(b.p[1]) !== this.players[b.by].side && (b.wob ? Math.abs(b.p[0]) < COURT.W + 1.3 && Math.abs(b.p[1]) < COURT.L + 1.3 : Flight.inside(b.p[0], b.p[1]));
      if (!fair) { this.emit('out', b); if (b.kind === 'bomb') this.boom(b, 'out', other(b.by)); else this.kill(b, 'roll', other(b.by), 'out'); return; }
    }
    if (b.bounces === 1 && (Math.abs(b.p[0]) > 8.6 || Math.abs(b.p[1]) > 17.2)) { if (b.kind === 'bomb') this.boom(b, 'bounce', b.by); else this.kill(b, 'roll', b.by); }
  },
  kill(b, how, winner, why = how) { b.dead = how; b.deadT = 0; if (how === 'net') this.emit('net', b); this.point(winner, why === 'roll' ? (this.rally === 1 ? 'ace' : 'miss') : why, b); },
  // the loser is whoever's side it goes off on, unless the rules already named a winner
  boom(b, why, winner) {
    b.dead = 'boom'; b.gone = true; this.stats.booms++; const at = b.p.slice(), side = at[1] < 0 ? 0 : 1; this.emit('boom', at, b); this.craters.push({ x: at[0], y: at[1], r: 1.35 }); if (this.craters.length > 5) this.craters.shift(); for (const q of this.balls) q.way = null;
    for (const P of this.players) { const dx = P.p[0] - at[0], dy = P.p[1] - at[1], d = Math.hypot(dx, dy); if (d < BOOM_R && Math.sign(P.p[1]) === Math.sign(at[1])) { const f = 1 - d / BOOM_R * 0.55; P.v = [dx / (d || 1) * 5 * f, dy / (d || 1) * 4 * f]; P.vz = 9 * f + 2; P.z = 0.05; P.soot = 1; P.state = ''; this.fall(P, 'air', 9); } }
    this.point(winner === undefined ? other(side) : winner, 'boom', b);
  },

  // ---------- crates over the wire ----------
  weather() {
    if (this.phase === 'rally') { this.crateIn -= TICK; if (this.crateIn <= 0 && this.crates.length < 2) { this.crateIn = this.r(7, 12); this.crates.push({ id: ++ballId, x: this.r(-3.4, 3.4), z: 6.4, kind: this.draw(), t: 0 }); this.emit('crate', this.crates[this.crates.length - 1]); } }
    for (const c of this.crates) { c.t += TICK; c.z -= TICK * (c.z > 3 ? 1.5 : 0.24); if (c.z < 1.25) { c.gone = true; this.emit('cratelost', c); } }
    this.crates = this.crates.filter((c) => !c.gone);
    for (const l of this.loogies) { l.t += TICK; if (l.t >= l.dur) { l.gone = true; this.puddles.push({ x: l.to[0], y: l.to[1], r: 1, t: 0, by: l.by }); this.emit('splat', l); } } this.loogies = this.loogies.filter((l) => !l.gone);
    for (const d of this.dumps) { d.t += TICK; if (d.t >= d.dur) { const F = this.players[d.on]; d.gone = true; F.muck = MUCK; if (F.state !== 'air') { F.v = [0, 0]; this.fall(F, 'buried', 0.5); } this.emit('dumped', F); } } this.dumps = this.dumps.filter((d) => !d.gone);
    for (const i of [0, 1]) this.ice[i] = Math.max(0, this.ice[i] - TICK);
    if (this.chill > 0 && (this.chill -= TICK) <= 0) { this.chill = 0; this.emit('warm'); }
    for (const q of this.puddles) q.t += TICK; this.puddles = this.puddles.filter((q) => q.t < 7);
  },
  draw() { const e = Object.entries(KINDS).filter(([, k]) => k.weight); let n = this.rng() * e.reduce((s, [, k]) => s + k.weight, 0); for (const [name, k] of e) if ((n -= k.weight) < 0) return name; return 'turbo'; },
  cross(b) {
    for (const c of this.crates) if (Math.abs(c.x - b.p[0]) < 0.85 && Math.abs(c.z - b.p[2]) < 1) { c.gone = true; this.emit('open', c, b); this.change(b, c.kind); break; }
    this.crates = this.crates.filter((c) => !c.gone);
  },
  // the ball becomes something else in mid-air
  change(b, kind) {
    const l = this.landing(b).slice();
    if (kind === 'double') { this.split(b); return; }
    if (b.kind === 'bomb') return;                                                      // a lit fuse beats everything
    b.kind = kind; if (kind === 'bomb') b.fuse = KINDS.bomb.fuse; if (kind === 'drunk') { b.wob = 0.85; b.seed = this.r(0, TAU); b.sips = 3; b.age = 0.2; b.way = null; }
    if (kind === 'turbo') { const h = b.hop; Flight.aim(b, l[0], l[1], 31, 0.25); b.hop = h; }
  },

  // ---------- points ----------
  point(w, why, b) {
    if (this.over) return; this.pts[w]++; this.stats.points[w]++; this.players[w].won++; this.players[other(w)].lost++; this.feed(this.players[other(w)], 0.12);
    const game = this.pts[w] >= 4; if (game) { this.games[w]++; this.over = true; for (const q of this.balls) if (!q.dead) { q.dead = 'roll'; q.deadT = 0; } if (this.games[w] >= this.need && !this.demo) this.winner = w; }
    this.emit('point', w, why, b, { game, match: this.winner >= 0 }); if (!game && this.live().length) return;
    this.over = true; this.last = w;
    if (game) { this.pts = [0, 0]; this.server = other(this.server); this.craters = []; }
    this.go('point', this.demo ? 2 : this.winner >= 0 ? 4 : game ? 3.6 : 2.8);
  }
};
