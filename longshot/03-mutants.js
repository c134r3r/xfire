'use strict';
// ============================================================
// LONGSHOT - the mutants
// A mutant is 15 joints; its body is a set of rounded lumps stretched between
// them. The renderer draws exactly these lumps and the bullet is tested against
// exactly these lumps. When it dies the joints become loose points on a string
// of bones, so every body falls the way it was hit.
// ============================================================
const PELVIS = 0, CHEST = 1, HEAD = 2, SHL = 3, ELL = 4, HAL = 5, SHR = 6, ELR = 7, HAR = 8, HIL = 9, KNL = 10, FTL = 11, HIR = 12, KNR = 13, FTR = 14, NJ = 15;
const PER = 30;            // lumps a mutant may use at most
const LF = 20;             // floats per lump: 3 axes, centre, colour + glow, ground plane (z, dz/dx, dz/dy), seed

// hp and damage per zone; `reach` is what it takes from you when it gets to the ridge
const KINDS = {
  husk:    { hp: 100, body: 100, limb: 45, speed: 4.4, size: 1.06, reach: 25, score: 100, skin: [0.27, 0.215, 0.18], glow: [1.0, 0.32, 0.08], girth: 1 },
  runner:  { hp: 60,  body: 100, limb: 60, speed: 8.6, size: 0.96, reach: 20, score: 160, skin: [0.33, 0.165, 0.125], glow: [1.0, 0.55, 0.10], girth: 0.78 },
  brute:   { hp: 330, body: 60,  limb: 40, speed: 3.2, size: 1.62, reach: 55, score: 350, skin: [0.23, 0.21, 0.195], glow: [1.0, 0.16, 0.06], girth: 1.35 },
  spitter: { hp: 90,  body: 100, limb: 45, speed: 0,   size: 1.16, reach: 0,  score: 250, skin: [0.23, 0.26, 0.13], glow: [0.62, 1.0, 0.16], girth: 1.12 }
};
const HEAD_DAMAGE = 400;
const SPIT_T = 3.8;        // flight time of a spat lump: the time you have to duck or to shoot it

const Horde = {
  list: [], lumps: new Float32Array(120 * PER * LF), zones: new Array(120 * PER), n: 0, spits: [],
  clear() { this.list.length = 0; this.spits.length = 0; this.n = 0; }
};

// writes one lump from a to b into arr at index i. The half axes are rx, ry across and
// the bone's half length plus a cap along it; `side` fixes the direction of rx.
function putLump(arr, i, a, b, rx, ry, cap, side, col, glow, plane, seed) {
  let ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2]; const l = Math.hypot(ux, uy, uz) || 1e-6; ux /= l; uy /= l; uz /= l;
  let sx = side[0], sy = side[1], sz = side[2]; const d = sx * ux + sy * uy + sz * uz; sx -= ux * d; sy -= uy * d; sz -= uz * d;
  let m = Math.hypot(sx, sy, sz); if (m < 1e-3) { sx = uy; sy = -ux; sz = 0.01; m = Math.hypot(sx, sy, sz) || 1; } sx /= m; sy /= m; sz /= m;
  const vx = uy * sz - uz * sy, vy = uz * sx - ux * sz, vz = ux * sy - uy * sx, h = l / 2 + cap, o = i * LF;
  arr[o] = sx * rx; arr[o + 1] = sy * rx; arr[o + 2] = sz * rx; arr[o + 3] = vx * ry; arr[o + 4] = vy * ry; arr[o + 5] = vz * ry; arr[o + 6] = ux * h; arr[o + 7] = uy * h; arr[o + 8] = uz * h;
  arr[o + 9] = (a[0] + b[0]) / 2; arr[o + 10] = (a[1] + b[1]) / 2; arr[o + 11] = (a[2] + b[2]) / 2;
  arr[o + 12] = col[0]; arr[o + 13] = col[1]; arr[o + 14] = col[2]; arr[o + 15] = glow; arr[o + 16] = plane[0]; arr[o + 17] = plane[1]; arr[o + 18] = plane[2]; arr[o + 19] = seed;
}
// entry of the segment p + d*t (t in 0..1) into lump i, or 2. The skin is drawn a little fuller than a true ellipsoid.
function lumpT(arr, i, p, d) {
  const o = i * LF, x = p[0] - arr[o + 9], y = p[1] - arr[o + 10], z = p[2] - arr[o + 11]; let A = 0, B = 0, C = -1.08;
  for (let k = 0; k < 9; k += 3) {
    const a = arr[o + k], b = arr[o + k + 1], c = arr[o + k + 2], q = 1 / (a * a + b * b + c * c), e = (a * x + b * y + c * z) * q, f = (a * d[0] + b * d[1] + c * d[2]) * q;
    A += f * f; B += e * f; C += e * e;
  }
  const D = B * B - A * C; if (D < 0) return 2;
  const s = Math.sqrt(D), t = (-B - s) / A; if (t >= 0 && t <= 1) return t; return t < 0 && (-B + s) / A > 0 ? 0 : 2;
}

class Mutant {
  constructor(kind, spot, wake) {
    const K = KINDS[kind];
    Object.assign(this, { kind, K, hp: K.hp, size: K.size * rand(0.95, 1.06), seed: Math.random(), state: 'idle', wake, t: rand(0, 9), phase: rand(0, TAU), speed: 0, lame: 1, charge: 0, cool: rand(1, 4), pause: 0, dead: 0, noHead: false, flinch: 0 });
    this.p = spot.p.length === 3 ? spot.p.slice() : [spot.p[0] + rand(-3, 3), spot.p[1] + rand(-3, 3), 0];
    this.roof = spot.p.length === 3 ? { x: spot.p[0], y: spot.p[1], z: spot.p[2] } : null;
    this.home = [this.p[0], this.p[1]]; this.goal = null; this.way = null; this.near = spot.near;
    this.yaw = rand(-Math.PI, Math.PI); this.J = Array.from({ length: NJ }, () => [0, 0, 0]); this.Q = null; this.first = 0; this.count = 0;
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
    const w = City.route(this.near).map(([x, y]) => [x + rand(-3.4, 3.4), y + rand(-3, 3)]), last = w[w.length - 1];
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
  pose() {
    const s = this.size, J = this.J, run = clamp(this.speed / 6, 0, 1), go = clamp(this.speed / 1.2, 0, 1), f = this.phase, idle = Math.sin(this.t * 1.3 + this.seed * 9);
    // runners go almost on all fours, the trunk stretched forward over long arms
    const low = this.kind === 'runner' ? 1 : 0, lean = 0.16 + run * 0.3 + (this.p[1] < 118 && !this.roof ? 0.22 : 0) + low * 0.42, g = this.K.girth, fl = this.flinch * 0.35;
    const co = Math.cos(this.yaw), si = Math.sin(this.yaw), P = this.p;
    const set = (k, x, y, z) => { const a = J[k]; x *= s; y *= s; a[0] = P[0] + x * co + y * si; a[1] = P[1] - x * si + y * co; a[2] = P[2] + z * s; };
    const bob = Math.abs(Math.cos(f)) * 0.07 * go, hz = 0.9 - run * 0.08 + bob - low * 0.2, c = this.charge, sway = Math.sin(f) * 0.05 * go;
    const cx = sway, cy = lean * 0.9 - fl, cz = hz + 0.5 - lean * 0.18 - low * 0.16 + idle * 0.012;
    set(PELVIS, sway * 0.5, 0, hz); set(CHEST, cx, cy, cz); set(HEAD, cx + 0.04, cy + 0.24 + lean * 0.2 - fl - c * 0.12, cz + 0.27 - lean * 0.15 + c * 0.05 - low * 0.05);
    const husk = this.kind === 'husk';                                          // one arm withered, the other overgrown
    for (const [k, sd, ph, big] of [[SHL, -1, 0, husk ? 0.68 : 0.85], [SHR, 1, Math.PI, husk ? 1.36 : 1.15]]) {
      const w = 0.31 * (0.8 + g * 0.2) * sd, sw = Math.sin(f + ph) * (0.22 + run * 0.35) * go;
      set(k, cx + w, cy - 0.02, cz + 0.1);
      if (k === SHR && c > 0) { set(ELR, cx + w * 1.5, cy - 0.15 * c, cz + 0.05 + c * 0.42); set(HAR, cx + w * 1.2, cy - 0.3 * c + 0.1, cz - 0.1 + c * 1.1); continue; }
      if (low) {                                                                // long forearms, the hands next to the ground
        const step = Math.sin(f + ph) * (0.2 + run * 0.3) * go, lift = Math.max(0, Math.cos(f + ph)) * 0.18 * go;
        set(k + 1, cx + w * 1.6, cy - 0.12 + step * 0.4, cz - 0.16 + lift * 0.4); set(k + 2, cx + w * 1.25, cy + 0.26 + step, 0.09 + lift); continue;
      }
      set(k + 1, cx + w * 1.35, cy + sw * 0.55 - 0.04, cz - 0.26 * big); set(k + 2, cx + w * 1.2, cy + sw * 1.2 + 0.16 + run * 0.12, cz - 0.56 * big + run * 0.14 + idle * 0.02);
    }
    for (const [k, sd, ph] of [[HIL, -1, Math.PI], [HIR, 1, 0]]) {
      const w = 0.13 * g * sd, st = 0.18 + run * 0.34, fy = Math.sin(f + ph) * st * go, fz = Math.max(0, Math.cos(f + ph)) * (0.13 + run * 0.2) * go;
      set(k, w + sway * 0.5, 0, hz - 0.06); set(k + 1, w * 1.15, fy * 0.5 + 0.13, (hz + fz) * 0.5 + 0.02); set(k + 2, w * 1.1, fy, fz + 0.07);
    }
  }
  // ---- after death the joints are points with bones between them ----
  drop(at, push) {
    this.Q = this.J.map((a) => add(a, this.vel, -TICK));
    for (let k = 0; k < NJ; k++) { const d = len(sub(this.J[k], at)), w = Math.exp(-d * d * 5 / this.size); this.Q[k] = add(this.Q[k], push, -TICK * (0.22 + w)); }
    this.bones = [[0, 1], [1, 2], [1, 3], [3, 4], [4, 5], [1, 6], [6, 7], [7, 8], [0, 9], [9, 10], [10, 11], [0, 12], [12, 13], [13, 14], [3, 6], [9, 12], [3, 9, 0.85], [6, 12, 0.85], [0, 3, 0.9], [0, 6, 0.9], [1, 9, 0.9], [1, 12, 0.9], [2, 3, 0.8], [2, 6, 0.8], [2, 0, 0.7], [9, 11, 0.45], [12, 14, 0.45]]
      .map(([a, b, min]) => ({ a, b, l: len(sub(this.J[a], this.J[b])), min }));
  }
  fall(dt) {
    const J = this.J, Q = this.Q;
    for (let k = 0; k < NJ; k++) {
      const a = J[k], q = Q[k], vx = (a[0] - q[0]) * 0.992, vy = (a[1] - q[1]) * 0.992, vz = (a[2] - q[2]) * 0.992;
      q[0] = a[0]; q[1] = a[1]; q[2] = a[2]; a[0] += vx; a[1] += vy; a[2] += vz - 11 * dt * dt;
    }
    for (let n = 0; n < 5; n++) {
      for (const b of this.bones) {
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
  // ---- the body, written into the shared instance buffer ----
  skinOut() {
    const J = this.J, s = this.size, g = this.K.girth, A = Horde.lumps, Z = Horde.zones, sl = this.roof ? [0, 0] : City.slope(this.p[0], this.p[1]);
    const zf = this.floor(this.p[0], this.p[1]), pl = [zf - sl[0] * this.p[0] - sl[1] * this.p[1], sl[0], sl[1]];
    const side = norm(sub(J[SHR], J[SHL])), up = norm(sub(J[CHEST], J[PELVIS])), fwd = cross(up, side), c = this.skin, dark = [c[0] * 0.62, c[1] * 0.58, c[2] * 0.58], gl = this.K.glow, sd = this.seed;
    const out = (zone, a, b, rx, ry, cap, col = c, glow = 0) => { if (Horde.n >= 120 * PER) return; Z[Horde.n] = zone; putLump(A, Horde.n++, a, b, rx * s, ry * s, cap * s, side, col, glow, pl, sd); };
    const off = (p, x, y, z) => [p[0] + (side[0] * x + fwd[0] * y + up[0] * z) * s, p[1] + (side[1] * x + fwd[1] * y + up[1] * z) * s, p[2] + (side[2] * x + fwd[2] * y + up[2] * z) * s];
    this.first = Horde.n;
    out('body', J[PELVIS], J[CHEST], 0.21 * g, 0.16 * g, 0.12, dark);
    out('body', off(J[CHEST], 0, -0.03, -0.08), off(J[CHEST], 0, 0.02, 0.1), 0.3 * g, 0.21 * g, 0.13);
    out('body', off(J[CHEST], 0.1, -0.16, 0.02), off(J[CHEST], 0.04, -0.12, 0.2), 0.17 * g, 0.14 * g, 0.08);            // the hump
    // joints closed: shoulders, hips and the neck
    for (const [sh, sx] of [[SHL, -1], [SHR, 1]]) out('body', off(J[CHEST], 0.13 * sx * g, -0.03, 0.09), J[sh], 0.105 * g, 0.1 * g, 0.05);
    for (const hip of [HIL, HIR]) out('body', J[PELVIS], J[hip], 0.135 * g, 0.125 * g, 0.06, dark);
    if (!this.noHead) {
      out('body', off(J[CHEST], 0, 0.02, 0.13), off(J[HEAD], 0, -0.04, -0.07), 0.085 * g, 0.08 * g, 0.04);
      out('head', J[HEAD], off(J[HEAD], 0, 0.05, 0.03), 0.125, 0.14, 0.13);
      out('head', off(J[HEAD], 0, 0.07, -0.1), off(J[HEAD], 0, 0.13, -0.11), 0.085, 0.06, 0.05, dark);                   // the jaw
      const e = this.dead ? 0 : 1 + this.charge * 2;
      if (e) for (const x of [-0.055, 0.055]) out('head', off(J[HEAD], x, 0.15, 0.035), off(J[HEAD], x, 0.165, 0.035), 0.026, 0.02, 0.016, gl, e);
    } else out('body', off(J[CHEST], 0, 0.1, 0.14), off(J[CHEST], 0, 0.14, 0.17), 0.07, 0.07, 0.04, [0.2, 0.02, 0.015]);
    const husk = this.kind === 'husk', thin = husk ? 0.68 : 0.85, thick = husk ? 1.5 : 1.3;
    for (const [a, b, h, big] of [[SHL, ELL, HAL, thin], [SHR, ELR, HAR, thick]]) {
      out('limb', J[a], J[b], 0.088 * big * g, 0.083 * big * g, 0.12); out('limb', J[b], J[h], 0.074 * big * g, 0.07 * big * g, 0.11); out('limb', J[h], off(J[h], 0, 0.03, -0.09), 0.075 * big, 0.055 * big, 0.06, dark);
    }
    for (const [a, b, h] of [[HIL, KNL, FTL], [HIR, KNR, FTR]]) {
      out('limb', J[a], J[b], 0.118 * g, 0.112 * g, 0.12, dark); out('limb', J[b], J[h], 0.082 * g, 0.078 * g, 0.09); out('limb', J[h], off(J[h], 0, 0.15, -0.02), 0.07, 0.05, 0.05, dark);
    }
    if (husk) {                                                                        // bone spikes along the back
      const bone = [0.52, 0.45, 0.33];
      for (const [t, l, x] of [[0.3, 0.22, -0.03], [0.65, 0.32, 0.02], [1, 0.27, -0.01]]) { const root = off(mix3(J[PELVIS], J[CHEST], t), x, -0.17, 0.02 + t * 0.06); out('body', root, off(root, x, -l, l * 0.55), 0.036, 0.036, 0.04, bone); }
    }
    if (this.kind === 'brute') {                                                       // scrap armour: only the head pays
      const iron = [0.16, 0.13, 0.115];
      out('plate', off(J[CHEST], 0, 0.27, -0.22), off(J[CHEST], 0, 0.27, 0.12), 0.38, 0.07, 0.08, iron); out('plate', off(J[SHL], -0.06, 0, 0.02), off(J[SHL], -0.06, 0, 0.12), 0.2, 0.2, 0.06, iron); out('plate', off(J[SHR], 0.06, 0, 0.02), off(J[SHR], 0.06, 0, 0.12), 0.22, 0.22, 0.06, iron);
      // the helmet's rim, above the eyes. It sits level on the head, not leaning with the trunk:
      // seen from the ridge it must not cover the middle of the face
      const rim = (x) => [J[HEAD][0] + (side[0] * x + Math.sin(this.yaw) * 0.085) * s, J[HEAD][1] + (side[1] * x + Math.cos(this.yaw) * 0.085) * s, J[HEAD][2] + 0.14 * s];
      if (!this.noHead) out('plate', rim(-0.1), rim(0.1), 0.032, 0.026, 0.02, iron);
    }
    if (this.kind === 'spitter' && !this.dead) {                                       // the sac on its back bursts
      const b = 1 + this.charge * 0.25 + Math.sin(this.t * 3) * 0.03;
      out('sac', off(J[CHEST], 0, -0.3, -0.05), off(J[CHEST], 0, -0.32, 0.16), 0.27 * b, 0.25 * b, 0.12 * b, [0.34, 0.5, 0.1], 0.25 + this.charge * 0.8);
      const bend = off(J[CHEST], 0.27, -0.04, 0.27), tube = [0.25, 0.33, 0.1];          // a hose from the sac to the mouth
      out('body', off(J[CHEST], 0.12, -0.3, 0.17), bend, 0.048, 0.048, 0.04, tube, 0.12 + this.charge * 0.6);
      if (!this.noHead) out('body', bend, off(J[HEAD], 0.03, 0.12, -0.11), 0.045, 0.045, 0.03, tube, 0.12 + this.charge * 0.6);
      if (this.charge > 0.05) out('limb', J[HAR], off(J[HAR], 0, 0, 0.05), 0.16 * this.charge, 0.16 * this.charge, 0.12 * this.charge, gl, 1.6);
    }
    this.count = Horde.n - this.first;
  }
}

Horde.skin = function () { this.n = 0; for (const m of this.list) m.skinOut(); };
// first mutant on the segment a-b: {t, m, zone, p} or null
Horde.hit = function (a, b) {
  const d = sub(b, a), L = dot(d, d); let best = 2, who = null, zone = '';
  for (const m of this.list) {
    if (m.dead) continue;
    const c = add(m.p, [0, 0, m.size * 0.9]), k = clamp(dot(sub(c, a), d) / L, 0, 1), q = add(a, d, k), r = m.size * 1.9; if ((q[0] - c[0]) ** 2 + (q[1] - c[1]) ** 2 + (q[2] - c[2]) ** 2 > r * r) continue;
    for (let i = m.first; i < m.first + m.count; i++) { const t = lumpT(this.lumps, i, a, d); if (t < best) { best = t; who = m; zone = this.zones[i]; } }
  }
  return who ? { t: best, m: who, zone, p: add(a, d, best) } : null;
};
