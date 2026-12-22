'use strict';
// ============================================================
// LONGSHOT - the mutants
// A mutant is 15 joints; its body (02b-bodies) hangs on them, for the picture
// and for the bullet alike. When it dies the joints become loose points on a
// string of bones, so every body falls the way it was hit.
// ============================================================
// hp and damage per zone; `reach` is what it takes from you when it gets to the ridge
const KINDS = {
  husk:    { hp: 100, body: 100, limb: 45, speed: 4.4, size: 1.06, reach: 25, score: 100, skin: [0.20, 0.158, 0.128], glow: [1.0, 0.32, 0.08], lean: 0.24, crouch: 0.03 },
  runner:  { hp: 60,  body: 100, limb: 60, speed: 8.6, size: 1.0,  reach: 20, score: 160, skin: [0.23, 0.112, 0.086], glow: [1.0, 0.55, 0.10], lean: 0.4, crouch: 0.12 },
  brute:   { hp: 330, body: 60,  limb: 40, speed: 3.2, size: 1.62, reach: 55, score: 350, skin: [0.165, 0.145, 0.13], glow: [1.0, 0.16, 0.06], lean: 0.2, crouch: 0.05 },
  spitter: { hp: 90,  body: 100, limb: 45, speed: 0,   size: 1.16, reach: 0,  score: 250, skin: [0.155, 0.168, 0.088], glow: [0.62, 1.0, 0.16], lean: 0.3, crouch: 0.07 }
};
const HEAD_DAMAGE = 400;
const SPIT_T = 3.8;        // flight time of a spat lump: the time you have to duck or to shoot it

const Horde = { list: [], spits: [], clear() { this.list.length = 0; this.spits.length = 0; } };
const LUMPS = new Float32Array(120 * LF);      // one body at a time, while a bullet is tested against it

class Mutant {
  constructor(kind, spot, wake) {
    const K = KINDS[kind];
    Object.assign(this, { kind, K, hp: K.hp, size: K.size * rand(0.95, 1.06), seed: Math.random(), state: 'idle', wake, t: rand(0, 9), phase: rand(0, TAU), speed: 0, lame: 1, charge: 0, cool: rand(1, 4), pause: 0, dead: 0, noHead: false, flinch: 0 });
    this.p = spot.p.length === 3 ? spot.p.slice() : [spot.p[0] + rand(-3, 3), spot.p[1] + rand(-3, 3), 0];
    this.roof = spot.p.length === 3 ? { x: spot.p[0], y: spot.p[1], z: spot.p[2] } : null;
    this.home = [this.p[0], this.p[1]]; this.goal = null; this.way = null; this.near = spot.near;
    this.yaw = rand(-Math.PI, Math.PI); this.J = Array.from({ length: NJ }, () => [0, 0, 0]); this.Q = null; this.F = new Float32Array(NJ * 12); this.fresh = false; this.sl = [0, 0]; this.slT = 0; this.body = BODY[kind] || null; this.rig = null; this.vehicle = false;
    this.skin = K.skin.map((c) => c * rand(0.85, 1.18)); this.vel = [0, 0, 0];
    this.p[2] = this.floor(this.p[0], this.p[1]); this.pose();
  }
  floor(x, y) { const r = this.roof; return r && Math.abs(x - r.x) < 2.3 && Math.abs(y - r.y) < 2.3 ? r.z : City.ground(x, y); }
  // it knows about you now: spitters start to spit, everything else sets off
  rouse(delay = 0) { if (this.state === 'idle') this.wake = Math.min(this.wake, this.t + delay); }
  setOff() {
    Game.on('wake', this);
    if (this.kind === 'spitter') { this.state = 'spit'; this.cool = rand(2, 6); return; }
    this.state = 'march';
    const j = this.vehicle ? 0.4 : 1, w = City.route(this.near).map(([x, y]) => [x + rand(-3.4, 3.4) * j, y + rand(-3, 3) * j]), last = w[w.length - 1];
    w.push([last[0] * 0.55 + rand(-8, 8), 112], [last[0] * 0.2 + rand(-5, 5), 52], [rand(-2.5, 2.5), 2.2]);
    this.way = w;
  }
  step(dt) {
    this.t += dt; this.flinch = Math.max(0, this.flinch - dt * 2.5);
    if (this.dead) { this.dead += dt; if (this.dead < 5) this.fall(dt); return; }
    let to = null, want = 0;
    if (this.state === 'idle') {
      if (this.t > this.wake) this.setOff();
      else {
        this.cool -= dt;
        if (this.cool < 0) { this.cool = rand(2.5, 7); this.goal = this.roof || Math.random() < 0.35 ? null : [this.home[0] + rand(-5, 5), this.home[1] + rand(-5, 5)]; this.look = rand(-Math.PI, Math.PI); }
        if (this.goal) { to = this.goal; want = 0.9; if (Math.hypot(to[0] - this.p[0], to[1] - this.p[1]) < 0.4) this.goal = to = null; }
        if (!to) this.yaw += clamp(turn((this.look || 0) - this.yaw), -1, 1) * dt * 1.2;
      }
    }
    if (this.state === 'march') {
      to = this.way[0]; const climb = this.p[1] < 118;
      // the faster, the wider the turn: a small goal would be circled for ever
      if (Math.hypot(to[0] - this.p[0], to[1] - this.p[1]) < 1 + this.speed * 0.35) {
        this.way.shift();
        // a stop at a crossing now and then: a gift for whoever waits for it
        if (this.kind !== 'runner' && !climb && Math.random() < 0.3) this.pause = rand(0.8, 1.8);
        if (!this.way.length) { this.state = 'here'; Game.breach(this); return; }
        to = this.way[0];
      }
      this.pause -= dt;
      want = this.pause > 0 || this.flinch > 0.4 ? 0 : this.K.speed * this.lame * (climb ? 0.72 : 1);
    }
    if (this.state === 'spit') {
      this.yaw += clamp(turn(Math.atan2(-this.p[0], -this.p[1]) - this.yaw), -1, 1) * dt * 3; this.cool -= dt;
      if (this.cool < 0) { this.charge += dt / 1.8; if (this.charge >= 1) { this.charge = 0; this.cool = rand(5, 8.5); this.spit(); } }
    }
    this.speed += (want - this.speed) * Math.min(1, dt * 5);
    this.vel = [0, 0, 0];
    if (to) {
      const dx = to[0] - this.p[0], dy = to[1] - this.p[1];
      this.yaw += clamp(turn(Math.atan2(dx, dy) - this.yaw), -1, 1) * dt * 5;
      const w = this.kind === 'runner' && this.state === 'march' ? Math.sin(this.t * 1.7 + this.seed * 9) * 0.35 : 0;      // runners weave
      this.vel = [Math.sin(this.yaw + w) * this.speed, Math.cos(this.yaw + w) * this.speed, 0];
      this.p[0] += this.vel[0] * dt; this.p[1] += this.vel[1] * dt;
    }
    const z = this.floor(this.p[0], this.p[1]); this.p[2] += (z - this.p[2]) * Math.min(1, dt * 12);
    this.phase += this.speed * dt * 2.3 / this.size;
    this.pose();
  }
  spit() {
    const o = this.J[HAR].slice(), to = add(City.eye, [rand(-1, 1), 0.6, -0.4]), d = sub(to, o);
    Horde.spits.push({ o, v: [d[0] / SPIT_T, d[1] / SPIT_T, d[2] / SPIT_T + Bal.G * SPIT_T / 2], t: 0, p: o, by: this });
    Game.on('spit', this);
  }
  // the ground under the feet, as a slope; looked up a few times a second
  lie() { if (this.roof) return this.sl; if (this.t > this.slT) { this.slT = this.t + 0.1; this.sl = City.slope(this.p[0], this.p[1]); } return this.sl; }
  // the way it carries itself: numbers in body heights, blended from standing (go 0) to its own gait (go 1)
  pose() {
    this.fresh = false; const s = this.size, J = this.J, B = this.body.J, L = this.body.L, K = this.K, kind = this.kind, go = clamp(this.speed / 1.2, 0, 1), run = clamp(this.speed / 6, 0, 1), f = this.phase, idle = Math.sin(this.t * 1.3 + this.seed * 9), c = this.charge, wild = kind === 'runner' ? run : 0;
    const co = Math.cos(this.yaw), si = Math.sin(this.yaw), P = this.p, sl = this.lie(), sx = sl[0] * co - sl[1] * si, sy = sl[0] * si + sl[1] * co, soil = (x, y) => clamp(sx * x + sy * y, -0.6, 0.6);      // local slope to the right and ahead
    const put = (k, a) => { const o = J[k], x = a[0] * s, y = a[1] * s; o[0] = P[0] + x * co + y * si; o[1] = P[1] - x * si + y * co; o[2] = P[2] + a[2] * s; };
    const lean = K.lean + run * 0.16 + wild * 0.5 + clamp(sy, -0.2, 0.9) * 0.4 - this.flinch * 0.3 - c * 0.35 + idle * 0.02 * (1 - go), leg = L[HIL] + L[KNL], bob = Math.abs(Math.cos(f)) * (0.05 + run * 0.03) * go;
    const pel = [Math.sin(f) * 0.035 * go + idle * 0.02 * (1 - go), 0, 0.1 + leg * (0.985 - K.crouch - run * 0.06 - wild * 0.12) - 0.04 + bob], roll = Math.sin(f) * 0.05 * go, tw = Math.sin(f) * (0.16 + run * 0.18) * go + (1 - go) * Math.sin(this.t * 0.6 + this.seed * 20) * 0.1;
    const up = norm([roll, Math.sin(lean), Math.cos(lean)]), side = norm(add([Math.cos(tw), -Math.sin(tw), 0], up, -Math.cos(tw) * up[0] + Math.sin(tw) * up[1])), fwd = cross(up, side), rel = (o, x, y, z) => [o[0] + side[0] * x + fwd[0] * y + up[0] * z, o[1] + side[1] * x + fwd[1] * y + up[1] * z, o[2] + side[2] * x + fwd[2] * y + up[2] * z];
    // offsets as the body was built: its trunk leans a little already at rest
    const tl = Math.hypot(B[CHEST][1], B[CHEST][2] - B[PELVIS][2]), a0 = Math.atan2(B[CHEST][1], B[CHEST][2] - B[PELVIS][2]), c0 = Math.cos(a0), s0 = Math.sin(a0), from = (k) => { const x = B[k][0], y = B[k][1] - B[CHEST][1], z = B[k][2] - B[CHEST][2]; return [x, y * c0 - z * s0, y * s0 + z * c0]; };
    const chest = rel(pel, 0, 0, tl), n = from(HEAD), hd = rel(chest, n[0], n[1], n[2]), look = clamp(lean - 0.2, 0, 1); hd[1] -= look * 0.03; hd[2] += look * 0.09; hd[0] += Math.sin(this.t * 0.9 + this.seed * 30) * 0.015;
    put(PELVIS, pel); put(CHEST, chest); put(HEAD, hd);
    for (const [S, sd, ph] of [[SHL, -1, 0], [SHR, 1, Math.PI]]) {
      const q = from(S), a = rel(chest, q[0], q[1], q[2]), l = L[S] + L[S + 1], w = Math.sin(f + ph), lift = Math.max(0, Math.cos(f + ph)); let h = [a[0] + sd * 0.09, a[1] + 0.1 + idle * 0.01, a[2] - l * 0.93], pole = [sd * 0.5, -1, 0];
      if (kind === 'husk' || kind === 'biker') { const reach = (this.seed * 7 % 1 < 0.5) === (sd < 0) ? 1 : 0.35, g = [a[0] - sd * 0.02 + Math.sin(this.t * 2 + ph) * 0.03, a[1] + l * (0.45 + 0.42 * reach) + w * 0.12, a[2] - l * (0.72 - 0.55 * reach) + w * 0.06]; h = mix3(h, g, go); }
      else if (kind === 'runner') { const y = a[1] + 0.12 + w * 0.42, x = a[0] + sd * 0.06; h = mix3(h, [x, y, soil(x, y) + 0.12 + lift * 0.2], go * 0.4 + wild * 0.6); pole = [sd * 0.9, -0.6, 0.2]; }
      else if (kind === 'brute') { h = mix3([a[0] + sd * 0.16, a[1] + 0.1, a[2] - l * 0.9], [a[0] + sd * 0.14, a[1] + 0.08 + w * 0.34, a[2] - l * 0.84 + Math.abs(w) * 0.07], go); pole = [sd, -0.7, 0]; }
      else h = [a[0] + sd * 0.1, a[1] + 0.26 + idle * 0.02, a[2] - l * 0.72];
      if (S === SHR && c > 0) { h = mix3(h, [a[0] + 0.08, a[1] - 0.12, a[2] + l * 0.86], smooth(0, 0.7, c)); pole = [1, 0.2, 0]; }
      const e = bend(a, h, L[S], L[S + 1], pole); put(S, a); put(S + 1, e); put(S + 2, h);
    }
    for (const [H, sd, ph] of [[HIL, -1, Math.PI], [HIR, 1, 0]]) {
      const x = B[H][0], a = [pel[0] + x, pel[1], pel[2] + B[H][2] - B[PELVIS][2]], y = Math.sin(f + ph) * (0.2 + run * 0.3) * go + (1 - go) * sd * 0.05, z = Math.max(0, Math.cos(f + ph)) * (0.12 + run * 0.24) * go, h = [x * 1.45 + pel[0] * 0.4, y - 0.02, soil(x, y) + 0.1 + z];
      const k = bend(a, h, L[H], L[H + 1], [sd * 0.25, 1, 0]); put(H, a); put(H + 1, k); put(H + 2, h);
    }
  }
  // the bone frames of this step
  bones() { if (!this.fresh) { jointFrames(this.J, this.F, this.size, this.body.L); this.fresh = true; } return this.F; }
  // {t, zone, bone} of the segment p + d*t, or null
  struck(p, d) {
    const n = bodyLumps(this.body, this.bones(), this.size, LUMPS); let best = 2, zone = '', bone = 0;
    for (let i = 0; i < n; i++) { const z = this.body.solid[i].zone; if (z === 'sac' && this.dead) continue; const t = (this.body.solid[i].bag ? slabT : lumpT)(LUMPS, i, p, d); if (t < best) { best = t; zone = z; bone = this.body.solid[i].bone; } }
    return best <= 1 ? { t: best, zone, bone } : null;
  }
  middle() { return add(this.p, [0, 0, 1], this.size * 0.9); }
  get wide() { return this.size * 1.9; }
  // ---- after death the joints are points with bones between them ----
  drop(at, push) {
    this.Q = this.J.map((a) => add(a, this.vel, -TICK)); this.charge = 0;
    for (let k = 0; k < NJ; k++) { const d = len(sub(this.J[k], at)), w = Math.exp(-d * d * 5 / this.size); this.Q[k] = add(this.Q[k], push, -TICK * (0.22 + w)); }
    this.links = [[0, 1], [1, 2], [1, 3], [3, 4], [4, 5], [1, 6], [6, 7], [7, 8], [0, 9], [9, 10], [10, 11], [0, 12], [12, 13], [13, 14], [3, 6], [9, 12], [3, 9, 0.85], [6, 12, 0.85], [0, 3, 0.9], [0, 6, 0.9], [1, 9, 0.9], [1, 12, 0.9], [2, 3, 0.8], [2, 6, 0.8], [2, 0, 0.7], [9, 11, 0.45], [12, 14, 0.45]]
      .map(([a, b, min]) => ({ a, b, l: len(sub(this.J[a], this.J[b])), min }));
  }
  fall(dt) {
    const J = this.J, Q = this.Q; this.fresh = false;
    for (let k = 0; k < NJ; k++) {
      const a = J[k], q = Q[k], vx = (a[0] - q[0]) * 0.992, vy = (a[1] - q[1]) * 0.992, vz = (a[2] - q[2]) * 0.992;
      q[0] = a[0]; q[1] = a[1]; q[2] = a[2]; a[0] += vx; a[1] += vy; a[2] += vz - 11 * dt * dt;
    }
    for (let n = 0; n < 5; n++) {
      for (const b of this.links) {
        const p = J[b.a], q = J[b.b], dx = q[0] - p[0], dy = q[1] - p[1], dz = q[2] - p[2], d = Math.hypot(dx, dy, dz) || 1e-6;
        if (b.min && d > b.l * b.min) continue;
        const k = (d - (b.min ? b.l * b.min : b.l)) / d / 2; p[0] += dx * k; p[1] += dy * k; p[2] += dz * k; q[0] -= dx * k; q[1] -= dy * k; q[2] -= dz * k;
      }
      for (let k = 0; k < NJ; k++) {
        const a = J[k], q = Q[k], z = this.floor(a[0], a[1]) + (k <= HEAD ? 0.17 : 0.09) * this.size;
        if (a[2] < z) { a[2] = z; q[0] += (a[0] - q[0]) * 0.3; q[1] += (a[1] - q[1]) * 0.3; q[2] = a[2]; }
      }
    }
    this.p[0] = J[0][0]; this.p[1] = J[0][1]; this.p[2] = this.floor(this.p[0], this.p[1]);
  }
}

// first mutant on the segment a-b: {t, m, zone, p, n} or null
Horde.hit = function (a, b) {
  const d = sub(b, a), L = dot(d, d); let best = null;
  for (const m of this.list) {
    if (m.dead) continue;
    const c = m.middle(), k = clamp(dot(sub(c, a), d) / L, 0, 1), q = add(a, d, k), r = m.wide; if ((q[0] - c[0]) ** 2 + (q[1] - c[1]) ** 2 + (q[2] - c[2]) ** 2 > r * r) continue;
    const h = m.struck(a, d); if (h && (!best || h.t < best.t)) best = { t: h.t, m, zone: h.zone, n: h.n, bone: h.bone };
  }
  if (best) best.p = add(a, d, best.t); return best;
};
