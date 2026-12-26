'use strict';
// ============================================================
// BAXDrive - the road through the wasteland
// A closed line with a height and a width for every metre. Everything asks Road.at (a place on
// the line) or Road.find (which place on the line is next to me?); Road.ground is the height of
// the world, road or sand. No picture in here.
// ============================================================
// x, y, height, half width. The first point is the start line (s = 0), driven towards +y
const ROUTE = [
  [0, -6, 0, 8.5], [0, 78, 0, 8.5], [14, 146, 1.5, 8], [62, 190, 5.5, 8], [122, 186, 9, 8], [162, 142, 10.5, 7.5], [160, 84, 10, 7.5],
  [128, 34, 6, 7.5], [138, -18, 3, 7.5], [190, -48, 2.5, 7.5], [236, -92, 5, 8], [226, -158, 7.5, 8], [174, -192, 6.5, 8], [124, -176, 4, 7.5], [80, -194, 2, 7.5], [32, -188, 0.5, 8], [3, -140, 0, 8.5], [0, -88, 0, 8.5]
];
const JUMPS = [{ s: 388, rise: 2.9, run: 20, dip: 3.4, gap: 21 }];                 // a ramp, and what is missing behind it
const PADS = [{ s: 208, lat: 2.6 }, { s: 566, lat: -2.8 }, { s: 1000, lat: 2.4 }];   // hot spots in the road that push

const Road = {
  build() {
    const P = ROUTE, n = P.length, raw = [], cr = (a, b, c, d, t) => 0.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t);
    for (let i = 0; i < n; i++) for (let k = 0; k < 60; k++) raw.push([0, 1, 2, 3].map((c) => cr(P[(i + n - 1) % n][c], P[i][c], P[(i + 1) % n][c], P[(i + 2) % n][c], k / 60)));
    // the same line again, one point per metre
    const D = [0]; for (let i = 1; i <= raw.length; i++) { const a = raw[i - 1], b = raw[i % raw.length]; D.push(D[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
    const N = this.N = this.L = Math.round(D[raw.length]), step = D[raw.length] / N; for (const k of ['x', 'y', 'z', 'w', 'yaw', 'curve', 'bank']) this[k] = new Float32Array(N);
    for (let i = 0, j = 0; i < N; i++) { const d = i * step; while (D[j + 1] < d) j++; const t = (d - D[j]) / (D[j + 1] - D[j]), a = raw[j], b = raw[(j + 1) % raw.length]; this.x[i] = lerp(a[0], b[0], t); this.y[i] = lerp(a[1], b[1], t); this.z[i] = lerp(a[2], b[2], t); this.w[i] = lerp(a[3], b[3], t); }
    for (let i = 0; i < N; i++) { const a = (i + N - 2) % N, b = (i + 2) % N; this.yaw[i] = Math.atan2(this.y[b] - this.y[a], this.x[b] - this.x[a]); }
    for (let i = 0; i < N; i++) this.curve[i] = wrap(this.yaw[(i + 6) % N] - this.yaw[(i + N - 6) % N]) / 12;      // 1 / radius, left is positive
    for (let i = 0; i < N; i++) { let c = 0; for (let k = -14; k <= 14; k++) c += this.curve[(i + k + N) % N]; this.bank[i] = clamp(c / 29 * 6.5, -0.16, 0.16); }
    this.lo = [Math.min(...this.x), Math.min(...this.y)]; this.hi = [Math.max(...this.x), Math.max(...this.y)];
    return this;
  },
  mod(s) { return s - this.L * Math.floor(s / this.L); },
  // the shortest way from a to b along the ring, signed
  gap(a, b) { const d = this.mod(b - a); return d > this.L / 2 ? d - this.L : d; },
  at(s, lat = 0) { s = this.mod(s); const i = Math.floor(s) % this.N, j = (i + 1) % this.N, t = s - Math.floor(s), yaw = this.yaw[i] + wrap(this.yaw[j] - this.yaw[i]) * t, x = lerp(this.x[i], this.x[j], t) - Math.sin(yaw) * lat, y = lerp(this.y[i], this.y[j], t) + Math.cos(yaw) * lat; return { s, x, y, yaw, w: lerp(this.w[i], this.w[j], t), curve: this.curve[i], z: this.height(s, lat) }; },
  // s and lat (left is positive) of a place in the world. near: where it was a moment ago
  find(x, y, near) {
    const N = this.N; let bi = 0, bd = 1e18; const test = (i) => { const dx = x - this.x[i], dy = y - this.y[i], d = dx * dx + dy * dy; if (d < bd) { bd = d; bi = i; } };
    if (near === undefined) for (let i = 0; i < N; i += 3) test(i); else { const c = Math.round(near); for (let k = -66; k <= 66; k += 3) test(((c + k) % N + N) % N); }
    const c = bi; for (let k = -2; k <= 2; k++) test((c + k + N) % N);
    const a = this.yaw[bi], dx = x - this.x[bi], dy = y - this.y[bi], along = clamp(dx * Math.cos(a) + dy * Math.sin(a), -1.5, 1.5); return { s: this.mod(bi + along), lat: -dx * Math.sin(a) + dy * Math.cos(a), w: this.w[bi], d: Math.sqrt(bd) };
  },
  // the height the ramps add
  extra(s) { let z = 0; for (const j of JUMPS) { const d = this.gap(j.s, s); if (d <= 0 && d > -j.run) z += j.rise * smooth(-j.run, 0, d) * 0.6 + j.rise * 0.4 * (1 + d / j.run); else if (d > 0 && d < j.gap) z -= j.dip * Math.sin(d / j.gap * Math.PI) ** 0.7; } return z; },
  height(s, lat = 0) { s = this.mod(s); const i = Math.floor(s) % this.N, j = (i + 1) % this.N, t = s - Math.floor(s); return lerp(this.z[i], this.z[j], t) + this.extra(s) - lerp(this.bank[i], this.bank[j], t) * clamp(lat, -14, 14); },
  dune(x, y) { return 1.6 + Math.sin(x * 0.043 + y * 0.021) * 2.6 + Math.sin(y * 0.051 - x * 0.017 + 2) * 2.4 + Math.sin(x * 0.11 + 1) * Math.sin(y * 0.09) * 1.1 + smooth(170, 420, Math.hypot(x - 110, y + 5)) * 16; },
  // the height of the world. q: the answer of find for the same place
  ground(x, y, q) { const e = Math.abs(q.lat) - q.w, base = this.height(q.s, clamp(q.lat, -q.w - 1, q.w + 1)); if (e <= 1) return base; const flat = base - this.extra(q.s) * smooth(1, 4, e); return lerp(flat - 0.35 * smooth(1, 4, e), this.dune(x, y), smooth(3, 24, e)); }
};
Road.build();
