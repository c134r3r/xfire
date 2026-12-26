'use strict';
// ============================================================
// BAXDrive - the road through the wasteland
// A closed line with a height and a width for every metre. Everything asks Road.at (a place on
// the line) or Road.find (which place on the line is next to me?); Road.ground is the height of
// the world, road or sand. No picture in here.
// ============================================================
// A track: route (x, y, height, half width; a smooth line through the points) or corners (x, y, radius,
// height, half width; straights with round corners). The first point lies on the start straight, driven
// towards +y, which every track shares: the stands and the gate stand there. jumps: a ramp and what is
// missing behind it. pads: hot spots that push. crates: rows of them, metres after the line. walls: how
// far beside the road the wall stands (0: open country). dune: the land further out.
const TRACKS = [
  { id: 'dunes', name: 'The Dunes', line: 'Sand, bones, and a hole with a pipe in it.',
    route: [
  [0, -6, 0, 8.5], [0, 78, 0, 8.5], [14, 146, 1.5, 8], [62, 190, 5.5, 8], [122, 186, 9, 8], [162, 142, 10.5, 7.5], [160, 84, 10, 7.5],
  [128, 34, 6, 7.5], [138, -18, 3, 7.5], [190, -48, 2.5, 7.5], [236, -92, 5, 8], [226, -158, 7.5, 8], [174, -192, 6.5, 8], [124, -176, 4, 7.5], [80, -194, 2, 7.5], [32, -188, 0.5, 8], [3, -140, 0, 8.5], [0, -88, 0, 8.5]
],
    jumps: [{ s: 388, rise: 2.9, run: 20, dip: 3.4, gap: 21 }], pads: [{ s: 208, lat: 2.6 }, { s: 566, lat: -2.8 }, { s: 1000, lat: 2.4 }], crates: [96, 300, 470, 690, 860], fences: [{ a: 1066, b: 66 }], walls: 0,
    look: { shade: [0.60, 0.47, 0.74], lit: [1.05, 1.01, 0.94], haze: [1, 0.86, 0.62], fog: [130, 520, 0.8], dark: null, sun: [-0.62, 0.3, 0.86] },
    ads: [['#ffd23a', 'RAT ON A STICK', 'now with stick', '#ffffff'], ['#19b5b0', 'NO BRAKES?', 'no problem. Ask at the crater', '#fff4dc'], ['#ff6fae', "GERTIE'S DINER", 'eat here, regret elsewhere', '#ffe45c'], ['#8f63dc', 'SPEED LIMIT: YES', 'signed, nobody', '#ffffff']],
    dune: (x, y) => 1.6 + Math.sin(x * 0.043 + y * 0.021) * 2.6 + Math.sin(y * 0.051 - x * 0.017 + 2) * 2.4 + Math.sin(x * 0.11 + 1) * Math.sin(y * 0.09) * 1.1 + smooth(170, 420, Math.hypot(x - 110, y + 5)) * 16 },
  { id: 'coal', name: 'Coal Hole', line: 'An old mine. The canary has handed in its notice.',
    route: [[0, -6, 0, 8.5], [0, 78, 0, 8.5], [-14, 138, -1, 7.5], [-58, 170, -4, 7], [-106, 150, -7, 7], [-118, 100, -9, 7], [-84, 62, -11, 7.5], [-62, 14, -13, 7.5], [-92, -26, -14, 8], [-146, -12, -14, 9], [-196, 22, -13, 8], [-244, -4, -11.5, 7.5], [-250, -62, -10, 7], [-206, -96, -8, 7], [-150, -88, -6, 7], [-112, -126, -4, 7], [-84, -184, -2, 7.5], [-34, -190, -0.5, 8], [-3, -140, 0, 8.5], [0, -88, 0, 8.5]],
    jumps: [{ s: 508, rise: 2.3, run: 17, dip: 3.4, gap: 18 }], pads: [{ s: 206, lat: -2.4 }, { s: 478, lat: 0 }, { s: 854, lat: 2.2 }], crates: [100, 292, 562, 706, 890], fences: [{ a: 0, b: -0.01 }], walls: 2.4, dune: () => 0,
    look: { shade: [0.56, 0.45, 0.62], lit: [1.06, 1, 0.92], haze: [0.15, 0.10, 0.13], fog: [34, 170, 0.92], dark: [0.42, 0.33, 0.42], sun: [0.16, 0.12, 0.98] },
    ads: [['#ffd23a', 'CANARY WANTED', 'must sing, must breathe', '#ffffff'], ['#5fae4a', 'DARK? LICK A WALL', 'some of them glow', '#fffdf6'], ['#ff8a4d', 'COAL ICE CREAM', 'one flavour', '#fff4dc'], ['#8f63dc', 'EXIT: NO', 'try the other end', '#ffffff']] },
  { id: 'neon', rain: true, name: 'Neon Nowhere', line: 'Rain, neon, and adverts that know your name.',
    corners: [[0, 150, 34, 0, 8], [128, 150, 30, 1, 7.5], [128, 52, 30, 2.5, 7.5], [214, 52, 30, 6, 7.5], [214, -92, 32, 9, 7.5], [112, -122, 30, 4, 7.5], [112, -204, 32, 1.5, 7.5], [0, -204, 36, 0, 8.5]],
    jumps: [{ s: 474, rise: 2.4, run: 18, dip: 2.8, gap: 18 }], pads: [{ s: 206, lat: 0 }, { s: 452, lat: 0 }, { s: 880, lat: -2.4 }], crates: [88, 226, 388, 632, 786], fences: [{ a: 0, b: -0.01 }], walls: 1.5, dune: () => -0.4,
    look: { shade: [0.52, 0.42, 0.80], lit: [1.02, 0.97, 1.06], haze: [0.52, 0.22, 0.56], fog: [70, 360, 0.85], dark: [0.60, 0.50, 0.86], sun: [0.2, 0.14, 0.97] },
    ads: [['#1b0f38', 'SOUP 2.0', 'now with login', '#ff6fd8'], ['#0b2540', 'NO BRAKES?', 'there is an app for that', '#43f0ff'], ['#2f0f2c', 'SLEEP IS A BUG', 'patch it today', '#ffe45c'], ['#0f2a2c', 'WE SAW THAT', 'yours, the adverts', '#7dff8a']] },
  { id: 'tide', name: 'Low Tide', line: 'The sea has left. The ships did not get the note.',
    // once round upside down, then a big bend, and back across through the ring
    loop: { after: 6, R: 21, e: 10, D: 21 },
    route: [[0, -6, 0, 9], [0, 40, 0, 9], [0, 80, 0, 9], [17.6, 122.4, 0, 9], [60, 140, 0, 8.5], [95, 140, 0, 8.5], [130, 140, 0, 8.5], [110, 161, 0, 8.5], [148, 161, 0, 8.7], [186, 161, 0, 9.3], [219, 169.8, 0.5, 9.3], [243.2, 194, 1, 9.3], [252, 227, 1.4, 9.3], [243.2, 260, 1.6, 9.3], [219, 284.2, 1.6, 9.3], [186, 293, 1.4, 9.3], [153, 284.2, 1, 9.3], [128.8, 260, 0.5, 9.3], [120, 227, 0, 9.3], [120, 194, 0, 8.8], [120, 160, 0, 8.5], [120, 128, 0, 8.5], [121, 92, 0.4, 8.5], [134, 48, 1.6, 8.5], [164, 10, 3, 8.5], [166, -38, 3.4, 8.5], [130, -72, 2.4, 8.5], [98, -98, 1.4, 8.5], [86, -142, 0.8, 8.5], [68, -180, 0.4, 9], [32, -192, 0, 9], [-2, -166, 0, 9], [0, -88, 0, 9]],
    jumps: [{ s: 900, rise: 3, run: 20, dip: 3.2, gap: 23 }, { s: 1398, rise: 2, run: 16, dip: 2.2, gap: 14 }], pads: [{ s: 212, lat: 0 }, { s: 868, lat: 0 }, { s: 1372, lat: 2.6 }], crates: [92, 168, 440, 690, 1010, 1240], fences: [], walls: 0,
    look: { shade: [0.60, 0.62, 0.86], lit: [1.05, 1.02, 0.97], haze: [0.97, 0.93, 0.88], fog: [170, 620, 0.8], dark: null, sun: [-0.62, 0.3, 0.86] },
    ads: [['#19b5b0', 'FRESH FISH', 'was here', '#fff4dc'], ['#ffd23a', 'BEACH: 400 KM', 'in every direction', '#ffffff'], ['#ff6fae', 'LOOPING!', 'hold on to your lunch', '#ffe45c'], ['#ff7a4d', 'SHIP FOR SALE', 'one careful owner', '#ffffff']],
    dune: (x, y) => -0.2 + Math.sin(x * 0.03 + y * 0.017) * 0.9 + Math.sin(y * 0.041 - x * 0.013 + 1) * 0.7 + smooth(230, 460, Math.hypot(x - 150, y)) * 26 }
];
// what the chosen track brings along; everything reads these
let JUMPS = [], PADS = [], CRATES = [], FENCES = [];

const Road = {
  // the points of a track, close together: a smooth line or straights with round corners
  line(T) {
    if (T.route) { const P = T.route, n = P.length, raw = [], O = T.loop, k0 = O ? O.after : -9, cr = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t); for (let i = 0; i < n; i++) {
      // the loop: laid out flat as a straight piece here, wound up by world(). The line goes on elsewhere
      if (i === k0) { const E = P[i], X = P[i + 1]; for (let k = 0; k <= 60; k++) raw.push([E[0] + O.len * k / 60 * Math.cos(O.yaw), E[1] + O.len * k / 60 * Math.sin(O.yaw), E[2], E[3], 1]); void X; continue; }
      const p = (j) => P[(j + n) % n], past = (q, d) => [q[0] + Math.cos(O.yaw) * d, q[1] + Math.sin(O.yaw) * d, q[2], q[3]], A = i === k0 + 1 ? past(p(i), -30) : p(i - 1), D = i === k0 - 1 ? past(p(i + 1), 40) : p(i + 2); for (let k = 0; k < 60; k++) raw.push([0, 1, 2, 3].map((c) => cr(A[c], p(i)[c], p(i + 1)[c], D[c], k / 60))); } return raw; }
    const P = T.corners, n = P.length, A = P.map((b, i) => { const a = P[(i + n - 1) % n], c = P[(i + 1) % n], d = [b[0] - a[0], b[1] - a[1]], e = [c[0] - b[0], c[1] - b[1]], l = Math.hypot(...d), m = Math.hypot(...e), u = d.map((v) => v / l), v = e.map((q) => q / m), turn = Math.atan2(u[0] * v[1] - u[1] * v[0], u[0] * v[0] + u[1] * v[1]), t = b[2] * Math.tan(Math.abs(turn) / 2); return { from: [b[0] - u[0] * t, b[1] - u[1] * t], to: [b[0] + v[0] * t, b[1] + v[1] * t], u, turn, r: b[2], z: b[3], w: b[4] }; });
    const raw = [[0, -6, A[n - 1].z, A[n - 1].w]], go = (x, y, z, w) => raw.push([x, y, z, w]); let last = { to: [0, -6], z: A[n - 1].z, w: A[n - 1].w };
    for (const c of [...A, null]) { const end = c ? c.from : [0, -6], z = c ? c.z : A[n - 1].z, w = c ? c.w : A[n - 1].w, d = Math.hypot(end[0] - last.to[0], end[1] - last.to[1]), N = Math.max(1, Math.round(d)); for (let k = 1; k <= N; k++) { const t = k / N; if (!c && k === N) break; go(lerp(last.to[0], end[0], t), lerp(last.to[1], end[1], t), lerp(last.z, z, t), lerp(last.w, w, t)); } if (!c) break; const g = Math.sign(c.turn), a0 = Math.atan2(c.u[1], c.u[0]), cx = c.from[0] - Math.sin(a0) * c.r * g, cy = c.from[1] + Math.cos(a0) * c.r * g, M = Math.max(2, Math.round(Math.abs(c.turn) * c.r)); for (let k = 1; k <= M; k++) { const a = a0 + c.turn * k / M; go(cx + Math.sin(a) * c.r * g, cy - Math.cos(a) * c.r * g, c.z, c.w); } last = c; }
    return raw;
  },
  use(i) { this.i = i; const T = this.T = TRACKS[i], O = T.loop; this.loop = null; if (O) { const E = T.route[O.after], B = T.route[O.after - 1], X = T.route[O.after + 1]; O.yaw = Math.atan2(E[1] - B[1], E[0] - B[0]); O.len = TAU * O.R; O.E = E; O.X = X; } JUMPS = T.jumps; PADS = T.pads; CRATES = T.crates; FENCES = T.fences.length ? T.fences : [{ a: -40, b: 62 }]; this.build(); if (O) FENCES.push({ a: this.loop.a - 1, b: this.loop.b + 1 }); return this; },
  build() {
    const raw = this.line(this.T);
    // the same line again, one point per metre
    const D = [0]; for (let i = 1; i <= raw.length; i++) { const a = raw[i - 1], b = raw[i % raw.length]; D.push(D[i - 1] + (a[4] && !b[4] ? 0 : Math.hypot(b[0] - a[0], b[1] - a[1]))); }
    const N = this.N = this.L = Math.round(D[raw.length]), step = D[raw.length] / N; for (const k of ['x', 'y', 'z', 'w', 'yaw', 'curve', 'bank']) this[k] = new Float32Array(N); let la = -1, lb = -1;
    for (let i = 0, j = 0; i < N; i++) { const d = i * step; while (D[j + 1] < d || D[j + 1] === D[j]) j++; const t = (d - D[j]) / (D[j + 1] - D[j]), a = raw[j], b = raw[(j + 1) % raw.length]; if (a[4] && b[4]) { if (la < 0) la = i; lb = i + 1; } this.x[i] = lerp(a[0], b[0], t); this.y[i] = lerp(a[1], b[1], t); this.z[i] = lerp(a[2], b[2], t); this.w[i] = lerp(a[3], b[3], t); }
    // straights with corners bend at once: height and width follow in their own time
    if (this.T.corners) for (const k of ['z', 'w']) for (let n = 0; n < 2; n++) { const o = this[k].slice(); for (let i = 0; i < N; i++) { let q = 0; for (let j = -16; j <= 16; j++) q += o[(i + j + N) % N]; this[k][i] = q / 33; } }
    if (la >= 0) this.loop = { ...this.T.loop, a: la, b: lb }; const O = this.loop;
    for (let i = 0; i < N; i++) { const a = (i + N - 2) % N, b = (i + 2) % N; this.yaw[i] = O && i > O.a - 4 && i < O.b + 4 ? O.yaw : Math.atan2(this.y[b] - this.y[a], this.x[b] - this.x[a]); }
    for (let i = 0; i < N; i++) this.curve[i] = wrap(this.yaw[(i + 6) % N] - this.yaw[(i + N - 6) % N]) / 12;      // 1 / radius, left is positive
    for (let i = 0; i < N; i++) { let c = 0; for (let k = -14; k <= 14; k++) c += this.curve[(i + k + N) % N]; this.bank[i] = clamp(c / 29 * 6.5, -0.16, 0.16); }
    const flat = (v) => Array.from(v).filter((_, i) => !this.inLoop(i)); this.lo = [Math.min(...flat(this.x)), Math.min(...flat(this.y))]; this.hi = [Math.max(...flat(this.x)), Math.max(...flat(this.y))]; if (O) { O.cross = 0; for (let i = O.b + 60, d = 1e9; i < N; i++) { const k = Math.hypot(this.x[i] - O.E[0] + O.e, this.y[i] - O.E[1] - O.D / 2); if (k < d) { d = k; O.cross = i; } } }
    return this;
  },
  // ---------- the loop ----------
  // The rules know it as a straight piece of road far above the world (UP), so that everybody drives, steers and
  // slides there as anywhere else. For the eye it is wound up: world() moves a place, turn() a whole car.
  UP: 1000,
  inLoop(s) { return !!this.loop && s >= this.loop.a && s < this.loop.b; },
  // what the loop looks like u metres after its beginning: middle of the road, forward, left, up
  wound(u) {
    const O = this.loop, c = Math.cos(O.yaw), q = Math.sin(O.yaw), at = (v) => { const t = v / O.len, a = t * TAU, f = -2 * O.e * t + O.R * Math.sin(a), l = O.D * smooth(0.06, 0.94, t); return [O.E[0] + c * f - q * l, O.E[1] + q * f + c * l, O.E[2] + O.R * (1 - Math.cos(a))]; };
    const p = at(u), f = norm(sub(at(u + 0.3), at(u - 0.3))), l0 = [-q, c, 0], l = norm(add(l0, f, -dot(l0, f))); return { p, f, l, up: cross(f, l) };
  },
  along(p) { const O = this.loop; return (p[0] - O.E[0]) * Math.cos(O.yaw) + (p[1] - O.E[1]) * Math.sin(O.yaw); },
  // for something small at p: the matrix that carries it from the straight piece into the loop. null everywhere else
  turn(p) { const O = this.loop; if (!O || p[2] < this.UP / 2) return null; const u = clamp(this.along(p), 0, O.len), W = this.wound(u), c = Math.cos(O.yaw), q = Math.sin(O.yaw), F = frame4([c, -q, 0], [q, c, 0], [0, 0, 1], [0, 0, 0]), o = [O.E[0] + c * u, O.E[1] + q * u, O.E[2] + this.UP]; return mul4(frame4(W.f, W.l, W.up, W.p), mul4(F, frame4([1, 0, 0], [0, 1, 0], [0, 0, 1], [-o[0], -o[1], -o[2]]))); },
  world(p) { const m = p[2] > this.UP / 2 ? this.turn(p) : null; return m ? at4(m, p) : p; },
  // a place d metres ahead of a car, as seen from where the car is: past the end of the loop the straight piece goes on
  ahead(c, d, lat) { const s = this.mod(c.s + d), p = this.at(s, lat), O = this.loop; if (O && c.loop && s >= O.b && s < O.b + 90) { p.x += O.E[0] + O.len * Math.cos(O.yaw) - O.X[0]; p.y += O.E[1] + O.len * Math.sin(O.yaw) - O.X[1]; } return p; },
  mod(s) { return s - this.L * Math.floor(s / this.L); },
  // the shortest way from a to b along the ring, signed
  gap(a, b) { const d = this.mod(b - a); return d > this.L / 2 ? d - this.L : d; },
  at(s, lat = 0) { s = this.mod(s); const i = Math.floor(s) % this.N, j = (i + 1) % this.N, t = s - Math.floor(s), yaw = this.yaw[i] + wrap(this.yaw[j] - this.yaw[i]) * t, end = this.loop && i === this.loop.b - 1, x = (end ? this.x[i] + Math.cos(yaw) * t : lerp(this.x[i], this.x[j], t)) - Math.sin(yaw) * lat, y = (end ? this.y[i] + Math.sin(yaw) * t : lerp(this.y[i], this.y[j], t)) + Math.cos(yaw) * lat; return { s, x, y, yaw, w: lerp(this.w[i], this.w[j], t), curve: this.curve[i], z: this.height(s, lat) }; },
  // s and lat (left is positive) of a place in the world. near: where it was a moment ago
  find(x, y, near) {
    const N = this.N; let bi = 0, bd = 1e18; const test = (i) => { const dx = x - this.x[i], dy = y - this.y[i], d = dx * dx + dy * dy; if (d < bd) { bd = d; bi = i; } };
    if (near === undefined) for (let i = 0; i < N; i += 3) { if (!this.inLoop(i)) test(i); } else { const c = Math.round(near); for (let k = -66; k <= 66; k += 3) test(((c + k) % N + N) % N); }
    const c = bi; for (let k = -2; k <= 2; k++) { const i = (c + k + N) % N; if (near !== undefined || !this.inLoop(i)) test(i); }
    const a = this.yaw[bi], dx = x - this.x[bi], dy = y - this.y[bi], O = this.loop, in0 = O && bi === O.b ? 0 : -1.5, in1 = O && bi === O.a - 1 && near === undefined ? 0 : 1.5, along = clamp(dx * Math.cos(a) + dy * Math.sin(a), in0, in1); return { s: this.mod(bi + along), lat: -dx * Math.sin(a) + dy * Math.cos(a), w: this.w[bi], d: Math.sqrt(bd) };
  },
  // the height the ramps add
  extra(s) { let z = 0; for (const j of JUMPS) { const d = this.gap(j.s, s); if (d <= 0 && d > -j.run) z += j.rise * smooth(-j.run, 0, d) * 0.6 + j.rise * 0.4 * (1 + d / j.run); else if (d > 0 && d < j.gap) z -= j.dip * Math.sin(d / j.gap * Math.PI) ** 0.7; } return z; },
  height(s, lat = 0) { s = this.mod(s); const i = Math.floor(s) % this.N, j = (i + 1) % this.N, t = s - Math.floor(s); return lerp(this.z[i], this.z[j], t) + this.extra(s) + (this.inLoop(i) ? this.UP : 0) - lerp(this.bank[i], this.bank[j], t) * clamp(lat, -14, 14); },
  dune(x, y) { return this.T.dune(x, y); },
  // the height of the world. q: the answer of find for the same place
  ground(x, y, q) { const e = Math.abs(q.lat) - q.w, base = this.height(q.s, clamp(q.lat, -q.w - 1, q.w + 1)); if (e <= 1 || this.inLoop(q.s)) return base; if (this.T.id === 'coal') return base - this.extra(q.s) * smooth(1, 4, e) - 0.2 * smooth(1, 2, e); const flat = base - this.extra(q.s) * smooth(1, 4, e); return lerp(flat - 0.35 * smooth(1, 4, e), this.dune(x, y), smooth(3, 24, e)); }
};
Road.use(0);
