'use strict';
// ============================================================
// BACKHAND - from shapes to triangles, once while loading
// blob(): round shapes melted into one closed skin of one colour (distance grid, surface
// nets). Every blob is a group of its own; the picture draws an ink line wherever two
// groups meet, so clothes, eyes and teeth are separate blobs rather than painted on.
// box(), lathe(), tube(): wood, metal, wire. All share one vertex layout.
// ============================================================
const VF = 14;             // floats per vertex: position 3, normal 3, colour 3, material, group, bone, bone, weight of the second
// flat, glossy, eye (pupil and lids come from the shader), sign (colour = place in the atlas),
// glow (no shading), dots and stripes (cloth, from the rest position), wire (thin: no ink of its own)
const MAT = { flat: 0, gloss: 1, eye: 2, sign: 3, glow: 4, dots: 5, stripes: 6, wire: 7 };

// shapes: distance functions with the box they live in
const Shape = {
  // from a to b, r1 thick at a, r2 at b
  cap(bone, a, b, r1, r2 = r1) {
    const d = sub(b, a), l = dot(d, d) || 1e-6, r = Math.max(r1, r2);
    return { bone, lo: [0, 1, 2].map((k) => Math.min(a[k], b[k]) - r), hi: [0, 1, 2].map((k) => Math.max(a[k], b[k]) + r), f: (x, y, z) => { x -= a[0]; y -= a[1]; z -= a[2]; const t = clamp((x * d[0] + y * d[1] + z * d[2]) / l, 0, 1); return Math.hypot(x - d[0] * t, y - d[1] * t, z - d[2] * t) - r1 - (r2 - r1) * t; } };
  },
  // ellipsoid with radii r, turned by pitch (about x) and roll (about y)
  ell(bone, c, r, pitch = 0, roll = 0) {
    const m = rot4(0, pitch, roll), R = Math.max(r[0], r[1], r[2]), x = [m[0], m[1], m[2]], y = [m[4], m[5], m[6]], z = [m[8], m[9], m[10]];
    return { bone, lo: c.map((v) => v - R), hi: c.map((v) => v + R), f: (px, py, pz) => { px -= c[0]; py -= c[1]; pz -= c[2]; const a = (px * x[0] + py * x[1] + pz * x[2]) / r[0], b = (px * y[0] + py * y[1] + pz * y[2]) / r[1], d = (px * z[0] + py * z[1] + pz * z[2]) / r[2], k = Math.hypot(a, b, d); if (k < 1e-4) return -Math.min(r[0], r[1], r[2]); return k * (k - 1) / Math.hypot(a / r[0], b / r[1], d / r[2]); } };
  },
  // box with half sizes h and rounded edges
  box(bone, c, h, q = 0.04, pitch = 0, roll = 0, yaw = 0) {
    const m = rot4(yaw, pitch, roll), R = len(h), x = [m[0], m[1], m[2]], y = [m[4], m[5], m[6]], z = [m[8], m[9], m[10]];
    return { bone, lo: c.map((v) => v - R), hi: c.map((v) => v + R), f: (px, py, pz) => { px -= c[0]; py -= c[1]; pz -= c[2]; const a = Math.abs(px * x[0] + py * x[1] + pz * x[2]) - h[0] + q, b = Math.abs(px * y[0] + py * y[1] + pz * y[2]) - h[1] + q, d = Math.abs(px * z[0] + py * z[1] + pz * z[2]) - h[2] + q; return Math.hypot(Math.max(a, 0), Math.max(b, 0), Math.max(d, 0)) + Math.min(0, Math.max(a, b, d)) - q; } };
  }
};
// the same shape on both sides: bones by name, 'R' becomes 'L', x is mirrored
const both = (make) => [make(1, 'R'), make(-1, 'L')];

class Geo {
  constructor() { this.V = []; this.I = []; this.n = 0; this.gid = 0; }
  vert(p, n, c, mat, b0 = 0, b1 = 0, w = 0) { this.V.push(p[0], p[1], p[2], n[0], n[1], n[2], c[0], c[1], c[2], mat, this.gid, b0, b1, w); return this.n++; }
  tri(a, b, c) { this.I.push(a, b, c); }
  // shapes melted together; k: how softly; cut: shapes taken away
  blob(prims, col, { k = 0.06, cell = 0.05, mat = MAT.flat, cut = [], soft = 12 } = {}) {
    this.gid++; const c = typeof col === 'string' ? hex3(col) : col; prims = prims.flat(); const lo = [9, 9, 9], hi = [-9, -9, -9]; for (const p of prims) for (let a = 0; a < 3; a++) { lo[a] = Math.min(lo[a], p.lo[a]); hi[a] = Math.max(hi[a], p.hi[a]); }
    for (let a = 0; a < 3; a++) lo[a] -= cell * 2; const N = hi.map((v, a) => Math.ceil((v - lo[a]) / cell) + 3), [nx, ny, nz] = N, D = new Float32Array(nx * ny * nz).fill(1);
    const field = (x, y, z) => { let d = 1; for (const p of prims) { const e = p.f(x, y, z), h = Math.max(k - Math.abs(d - e), 0) / k; d = Math.min(d, e) - h * h * k / 4; } for (const p of cut) d = Math.max(d, -p.f(x, y, z)); return d; };
    for (let z = 0, i = 0; z < nz; z++) for (let y = 0; y < ny; y++) for (let x = 0; x < nx; x++, i++) D[i] = field(lo[0] + x * cell, lo[1] + y * cell, lo[2] + z * cell);
    const id = new Int32Array(nx * ny * nz).fill(-1), st = [1, nx, nx * ny], g = new Float32Array(8), h = cell * 0.5;
    for (let z = 0; z < nz - 1; z++) for (let y = 0; y < ny - 1; y++) for (let x = 0; x < nx - 1; x++) {
      const o = (z * ny + y) * nx + x; let m = 0; for (let a = 0; a < 8; a++) { g[a] = D[o + (a & 1) + (a >> 1 & 1) * nx + (a >> 2) * st[2]]; if (g[a] < 0) m |= 1 << a; } if (!m || m === 255) continue;
      let sx = 0, sy = 0, sz = 0, n = 0; for (let a = 0; a < 8; a++) for (let e = 0; e < 3; e++) { const b = a | 1 << e; if (b === a || (m >> a & 1) === (m >> b & 1)) continue; const t = g[a] / (g[a] - g[b]); sx += (a & 1) + (e === 0 ? t : 0); sy += (a >> 1 & 1) + (e === 1 ? t : 0); sz += (a >> 2) + (e === 2 ? t : 0); n++; }
      const p = [lo[0] + (x + sx / n) * cell, lo[1] + (y + sy / n) * cell, lo[2] + (z + sz / n) * cell], q = norm([field(p[0] + h, p[1], p[2]) - field(p[0] - h, p[1], p[2]), field(p[0], p[1] + h, p[2]) - field(p[0], p[1] - h, p[2]), field(p[0], p[1], p[2] + h) - field(p[0], p[1], p[2] - h)]);
      // the two bones whose shapes are nearest hold the spot
      const w = {}; for (const s of prims) { const e = Math.exp(-Math.max(0, s.f(p[0], p[1], p[2])) * soft); if (!(w[s.bone] > e)) w[s.bone] = e; } const r = Object.entries(w).sort((a, b) => b[1] - a[1]), b0 = +r[0][0], b1 = r[1] ? +r[1][0] : b0;
      id[o] = this.vert(p, q, c, mat, b0, b1, r[1] ? r[1][1] / (r[0][1] + r[1][1]) : 0);
    }
    for (let z = 1; z < nz - 1; z++) for (let y = 1; y < ny - 1; y++) for (let x = 1; x < nx - 1; x++) {
      const o = (z * ny + y) * nx + x, s = D[o] < 0; for (let e = 0; e < 3; e++) { if (s === D[o + st[e]] < 0) continue; const u = st[(e + 1) % 3], v = st[(e + 2) % 3], a = id[o - u - v], b = id[o - v], q = id[o], d = id[o - u]; if (a < 0 || b < 0 || q < 0 || d < 0) continue; if (s) this.I.push(a, b, q, a, q, d); else this.I.push(a, q, b, a, d, q); }
    }
    return this;
  }
  // flat-sided things; m: matrix, keep: stay in the group of the piece before
  face(pts, n, col, { mat = MAT.flat, bone = 0 } = {}, uv) { const v = pts.map((p, i) => this.vert(p, n, uv ? [uv[i][0], uv[i][1], 1] : col, mat, bone)); for (let i = 2; i < v.length; i++) this.tri(v[0], v[i - 1], v[i]); }
  box(c, h, col, { m = IDENT, mat = MAT.flat, bone = 0, keep = false } = {}) {
    if (!keep) this.gid++; if (typeof col === 'string') col = hex3(col);
    for (let k = 0; k < 3; k++) for (const s of [-1, 1]) { const u = (k + 1) % 3, w = (k + 2) % 3, P = (a, b) => { const p = c.slice(); p[k] += s * h[k]; p[u] += a * h[u]; p[w] += b * h[w]; return at4(m, p); }, n = [0, 0, 0]; n[k] = s; this.face(s > 0 ? [P(-1, -1), P(1, -1), P(1, 1), P(-1, 1)] : [P(-1, -1), P(-1, 1), P(1, 1), P(1, -1)], dir4(m, n), col, { mat, bone }); }
    return this;
  }
  // turned around z: ring = [[radius, z], ...]; wave: a frill of so many folds on the outer rings
  lathe(ring, col, { m = IDENT, seg = 14, mat = MAT.flat, bone = 0, keep = false, wave = 0, deep = 0 } = {}) {
    if (!keep) this.gid++; if (typeof col === 'string') col = hex3(col); const R = Math.max(...ring.map((r) => r[0]));
    for (let k = 0; k < ring.length - 1; k++) {
      const [r0, z0] = ring[k], [r1, z1] = ring[k + 1], l = Math.hypot(r1 - r0, z1 - z0) || 1, nr = (z1 - z0) / l, nz = -(r1 - r0) / l, row = [];
      for (let i = 0; i <= seg; i++) { const a = i / seg * TAU, c = Math.cos(a), s = Math.sin(a), f = (r) => (wave ? Math.sin(a * wave) * deep * (r / R) ** 2 : 0), n = norm(dir4(m, [c * nr, s * nr, nz])); row.push(this.vert(at4(m, [c * r0, s * r0, z0 + f(r0)]), n, col, mat, bone), this.vert(at4(m, [c * r1, s * r1, z1 + f(r1)]), n, col, mat, bone)); }
      for (let i = 0; i < seg; i++) { const a = row[i * 2], b = row[i * 2 + 1], c = row[i * 2 + 2], d = row[i * 2 + 3]; if (r0 > 1e-5) this.tri(a, c, d); if (r1 > 1e-5) this.tri(a, d, b); }
    }
    return this;
  }
  tube(pts, r, col, { seg = 5, mat = MAT.flat, bone = 0, keep = false } = {}) {
    if (!keep) this.gid++; if (typeof col === 'string') col = hex3(col); let prev = null;
    pts.forEach((p, i) => {
      const d = norm(sub(pts[Math.min(i + 1, pts.length - 1)], pts[Math.max(i - 1, 0)])), s = norm(cross(d, Math.abs(d[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1])), u = cross(s, d), ring = [];
      for (let k = 0; k < seg; k++) { const a = k / seg * TAU, n = add([s[0] * Math.cos(a), s[1] * Math.cos(a), s[2] * Math.cos(a)], u, Math.sin(a)); ring.push(this.vert(add(p, n, r), n, col, mat, bone)); }
      if (prev) for (let k = 0; k < seg; k++) { const q = (k + 1) % seg; this.tri(prev[k], ring[q], prev[q]); this.tri(prev[k], ring[k], ring[q]); } prev = ring;
    });
    return this;
  }
  ball(c, r, col, { seg = 12, rows = 8, mat = MAT.flat, bone = 0, keep = false, sq = [1, 1, 1] } = {}) {
    if (!keep) this.gid++; if (typeof col === 'string') col = hex3(col); const id = [];
    for (let j = 0; j <= rows; j++) for (let i = 0; i <= seg; i++) { const a = i / seg * TAU, b = j / rows * Math.PI, n = [Math.sin(b) * Math.cos(a), Math.sin(b) * Math.sin(a), -Math.cos(b)]; id.push(this.vert([c[0] + n[0] * r * sq[0], c[1] + n[1] * r * sq[1], c[2] + n[2] * r * sq[2]], norm([n[0] / sq[0], n[1] / sq[1], n[2] / sq[2]]), col, mat, bone)); }
    for (let j = 0; j < rows; j++) for (let i = 0; i < seg; i++) { const o = j * (seg + 1) + i, p = o + seg + 1; if (j) this.tri(id[o], id[o + 1], id[p + 1]); if (j < rows - 1) this.tri(id[o], id[p + 1], id[p]); }
    return this;
  }
  // a picture from the atlas: rect [u, v, w, h] on a quad with centre c, half axes a (right) and b (up)
  sign(c, a, b, rect, { bone = 0 } = {}) { this.gid++; const n = norm(cross(a, b)), [u, v, w, h] = rect; this.face([add(add(c, a, -1), b, -1), add(add(c, a), b, -1), add(add(c, a), b), add(add(c, a, -1), b)], n, null, { mat: MAT.sign, bone }, [[u, v + h], [u + w, v + h], [u + w, v], [u, v]]); return this; }
  done() { return { v: new Float32Array(this.V), i: new Uint32Array(this.I), n: this.I.length, groups: this.gid }; }
}
