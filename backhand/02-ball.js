'use strict';
// ============================================================
// BACKHAND - the flight of the ball
// A shot is solved backwards: where it should land and how fast it should get there
// are given, and gravity is chosen so that the curve just clears the wire (hard shots
// get "topspin" that way and still land in). So the player decides where and how hard,
// never whether physics allows it. The way ahead is computed once per shot by the same
// step() that moves the ball: marker, racket and opponents all read it (path()).
// ============================================================
const R_BALL = 0.17;
let ballId = 0;

function makeBall(p) {
  return { id: ++ballId, p: p.slice(), v: [0, 0, 0], g: 12, hop: 1.2, roll: 0.72, kind: 'normal', by: 0, served: false, bounces: 0, age: 0, seed: 0, fuse: 0, wob: 0, dead: null, way: null, wayAt: 0, slow: false };
}

const Flight = {
  // sets speed and gravity for a shot from b.p to the spot (tx, ty) on the ground. over: height over the wire
  aim(b, tx, ty, speed, over = 0.3) {
    const [x, y, z] = b.p, d = Math.hypot(tx - x, ty - y), k = clamp(Math.abs(y) / (Math.abs(y) + Math.abs(ty) || 1), 0.02, 0.98), top = netTop(lerp(x, tx, k)) + over;
    let T = d / speed, g = 0;
    for (let i = 0; i < 40; i++, T *= 1.05) { const a = k * T; g = 2 * (top - z * (1 - k)) / (a * (T - a)); if (g <= 34) break; }
    g = Math.max(g, 5);
    b.v = [(tx - x) / T, (ty - y) / T, (R_BALL - z) / T + g * T / 2]; b.g = g; b.bounces = 0; b.age = 0; b.way = null; b.T = T;
  },
  // one step. spots: craters that throw a bounce off its line. Returns 'bounce', 'net' or ''
  step(b, spots) {
    const y0 = b.p[1], dt = TICK; let ev = '';
    // moonshine: swings from side to side, more and more, and comes down somewhere else
    const wx = b.wob ? Math.cos(b.age * 7.5 + b.seed) * b.wob * 7.5 * Math.min(1, b.age * 2) : 0;
    b.p[0] += (b.v[0] + wx) * dt; b.p[1] += b.v[1] * dt; b.p[2] += b.v[2] * dt - b.g * dt * dt / 2; b.v[2] -= b.g * dt; b.age += dt;
    if ((y0 < 0) !== (b.p[1] < 0) && Math.abs(b.p[0]) < COURT.POST && b.p[2] < netTop(b.p[0])) return 'net';
    if (b.p[2] <= R_BALL && b.v[2] < 0) {
      b.p[2] = R_BALL; b.bounces++; ev = 'bounce'; b.g = 13;
      b.v[2] = Math.sqrt(2 * b.g * b.hop * (b.bounces > 1 ? 0.35 : 1)); b.v[0] *= b.roll; b.v[1] *= b.roll;
      for (const c of spots) if (Math.hypot(b.p[0] - c.x, b.p[1] - c.y) < c.r) { const a = (Math.sin(c.x * 91 + c.y * 37 + b.id) * 0.5) * (c.r / 1.6), s = Math.sin(a), q = Math.cos(a), vx = b.v[0]; b.v[0] = vx * q - b.v[1] * s; b.v[1] = vx * s + b.v[1] * q; b.v[2] *= 0.8; break; }
    }
    return ev;
  },
  // the way ahead, one entry per tick: [x, y, z, bounces so far]. Ends at the second bounce or in the wire
  path(b, spots) {
    if (b.way && b.way.length > b.wayAt) return b.way;
    const c = { ...b, p: b.p.slice(), v: b.v.slice() }, w = [[...c.p, c.bounces]]; b.land = b.bounces ? b.land : null; b.nets = false;
    for (let i = 0; i < 300; i++) { const e = this.step(c, spots); if (e === 'net') { b.nets = true; break; } if (e === 'bounce' && c.bounces === 1) b.land = [c.p[0], c.p[1], i]; if (c.bounces > 1) break; w.push([...c.p, c.bounces]); }
    b.way = w; b.wayAt = 0; return w;
  },
  move(b, spots) { this.path(b, spots); const e = this.step(b, spots); b.wayAt++; return e; },
  inside: (x, y) => Math.abs(x) <= COURT.W + R_BALL && Math.abs(y) <= COURT.L + R_BALL
};
