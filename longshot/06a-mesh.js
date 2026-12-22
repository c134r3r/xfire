'use strict';
// ============================================================
// LONGSHOT - from shapes to triangles, once while loading
// Bodies: the lumps are added up in a grid of distances, melted where they meet
// (smooth minimum), and one closed skin is laid through the zero level (surface
// nets). Rigs: boxes with chamfered edges and turned cylinders. Both end up in
// the same vertex layout, so one shader draws everything that moves.
// ============================================================
const VF = 14;             // floats per vertex: position 3, normal 3, colour 3 + material (+ 0.25 on a chamfer), bone, bone, weight of the second, open sky (1 = free)
const Mesh = {
  // distance to a lump, close enough near its surface
  lump(p) {
    const u = norm(sub(p.b, p.a)), l = len(sub(p.b, p.a)); let s = add(p.side, u, -dot(p.side, u)); if (len(s) < 1e-3) s = [u[1], -u[0], 0.01]; s = norm(s); const v = cross(u, s), c = mix3(p.a, p.b, 0.5), G = 1.035, rx = p.rx * G, ry = p.ry * G, rz = (l / 2 + p.cap) * G, m = Math.min(rx, ry, rz);
    if (p.bag) { const q = m * 0.45; return (x, y, z) => { x -= c[0]; y -= c[1]; z -= c[2]; const a = Math.abs(x * s[0] + y * s[1] + z * s[2]) - rx + q, b = Math.abs(x * v[0] + y * v[1] + z * v[2]) - ry + q, d = Math.abs(x * u[0] + y * u[1] + z * u[2]) - rz + q; return Math.hypot(Math.max(a, 0), Math.max(b, 0), Math.max(d, 0)) + Math.min(0, Math.max(a, b, d)) - q; }; }
    return (x, y, z) => { x -= c[0]; y -= c[1]; z -= c[2]; const a = (x * s[0] + y * s[1] + z * s[2]) / rx, b = (x * v[0] + y * v[1] + z * v[2]) / ry, d = (x * u[0] + y * u[1] + z * u[2]) / rz, k = Math.sqrt(a * a + b * b + d * d); if (k < 1e-4) return -m; const e = a / rx, f = b / ry, g = d / rz; return k * (k - 1) / Math.sqrt(e * e + f * f + g * g); };
  },
  // a generator: it hands back control between slices, so fine skins can be made behind the menu
  skin(prims, cell) { const g = this.weave(prims, cell); for (;;) { const r = g.next(); if (r.done) return r.value; } },
  * weave(prims, cell) {
    const P = prims.map((p) => { const r = Math.max(p.rx, p.ry, len(sub(p.b, p.a)) / 2 + p.cap) * 1.04, c = mix3(p.a, p.b, 0.5); return { p, f: this.lump(p), c, r }; }); let lo = [9, 9, 9], hi = [-9, -9, -9];
    for (const q of P) if (!q.p.cut) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], q.c[k] - q.r); hi[k] = Math.max(hi[k], q.c[k] + q.r); } lo = lo.map((v) => v - cell * 2.5); const N = hi.map((v, k) => Math.ceil((v - lo[k]) / cell) + 4), [nx, ny, nz] = N, D = new Float32Array(nx * ny * nz).fill(0.3);
    // each lump touches only its own corner of the grid
    for (const cut of [false, true]) for (const q of P) {
      if (q.p.cut !== cut) continue; yield; const w = q.r + q.p.k + 0.06, a = q.c.map((v, k) => Math.max(0, Math.floor((v - w - lo[k]) / cell))), b = q.c.map((v, k) => Math.min(N[k] - 1, Math.ceil((v + w - lo[k]) / cell))), K = Math.max(q.p.k, 1e-4);
      for (let z = a[2]; z <= b[2]; z++) for (let y = a[1]; y <= b[1]; y++) { let i = (z * ny + y) * nx + a[0]; for (let x = a[0]; x <= b[0]; x++, i++) { let d = q.f(lo[0] + x * cell, lo[1] + y * cell, lo[2] + z * cell), e = D[i]; if (cut) { d = -d; const h = Math.max(K - Math.abs(d - e), 0) / K; D[i] = Math.max(d, e) + h * h * K / 4; } else { const h = Math.max(K - Math.abs(d - e), 0) / K; D[i] = Math.min(d, e) - h * h * K / 4; } } }
    }
    const at = (x, y, z) => { x = clamp((x - lo[0]) / cell, 0, nx - 1.001); y = clamp((y - lo[1]) / cell, 0, ny - 1.001); z = clamp((z - lo[2]) / cell, 0, nz - 1.001); const i = x | 0, j = y | 0, k = z | 0, u = x - i, v = y - j, w = z - k, o = (k * ny + j) * nx + i, A = nx, B = nx * ny; return ((D[o] * (1 - u) + D[o + 1] * u) * (1 - v) + (D[o + A] * (1 - u) + D[o + A + 1] * u) * v) * (1 - w) + ((D[o + B] * (1 - u) + D[o + B + 1] * u) * (1 - v) + (D[o + A + B] * (1 - u) + D[o + A + B + 1] * u) * v) * w; };
    const id = new Int32Array(nx * ny * nz).fill(-1), V = [], I = [], st = [1, nx, nx * ny], g = new Float32Array(8); let n = 0;
    for (let z = 0; z < nz - 1; z++) for (let y = 0; y < ny - 1; y++) { if (y % 12 === 0) yield; for (let x = 0; x < nx - 1; x++) {
      const o = (z * ny + y) * nx + x; let m = 0; for (let k = 0; k < 8; k++) { g[k] = D[o + (k & 1) + (k >> 1 & 1) * nx + (k >> 2) * st[2]]; if (g[k] < 0) m |= 1 << k; } if (!m || m === 255) continue;
      let sx = 0, sy = 0, sz = 0, c = 0; for (let a = 0; a < 8; a++) for (let e = 0; e < 3; e++) { const b = a | 1 << e; if (b === a || (m >> a & 1) === (m >> b & 1)) continue; const t = g[a] / (g[a] - g[b]); sx += (a & 1) + (e === 0 ? t : 0); sy += (a >> 1 & 1) + (e === 1 ? t : 0); sz += (a >> 2) + (e === 2 ? t : 0); c++; }
      id[o] = n++; const p = [lo[0] + (x + sx / c) * cell, lo[1] + (y + sy / c) * cell, lo[2] + (z + sz / c) * cell], h = cell * 0.75, nn = norm([at(p[0] + h, p[1], p[2]) - at(p[0] - h, p[1], p[2]), at(p[0], p[1] + h, p[2]) - at(p[0], p[1] - h, p[2]), at(p[0], p[1], p[2] + h) - at(p[0], p[1], p[2] - h)]);
      let ao = 1; for (const [r, w] of [[0.03, 0.5], [0.08, 0.35], [0.16, 0.25]]) ao -= w * clamp(1 - at(p[0] + nn[0] * r, p[1] + nn[1] * r, p[2] + nn[2] * r) / r, 0, 1); V.push(...p, ...nn, ...this.trait(P, p), clamp(ao, 0.12, 1));
    } }
    yield;
    for (let z = 1; z < nz - 1; z++) for (let y = 1; y < ny - 1; y++) for (let x = 1; x < nx - 1; x++) {
      const o = (z * ny + y) * nx + x, s = D[o] < 0; for (let e = 0; e < 3; e++) { if (s === D[o + st[e]] < 0) continue; const u = st[(e + 1) % 3], v = st[(e + 2) % 3], a = id[o - u - v], b = id[o - v], c = id[o], d = id[o - u]; if (a < 0 || b < 0 || c < 0 || d < 0) continue; if (s) I.push(a, b, c, a, c, d); else I.push(a, c, b, a, d, c); }
    }
    return { v: new Float32Array(V), i: new Uint32Array(I), n };
  },
  // colour and material of the nearest lump, the two bones that hold the spot
  trait(P, p) {
    const w = new Float32Array(NJ), near = [], wob = (vnoise(p[0] * 23 + p[2] * 9, p[1] * 23 + p[2] * 31) - 0.5) * 0.012; let best = 1e9, q = P[0].p, r = 0, g = 0, b = 0, t = 0;
    for (const o of P) {
      const x = p[0] - o.c[0], y = p[1] - o.c[1], z = p[2] - o.c[2], R = o.r + 0.09; if (x * x + y * y + z * z > R * R) continue; let d = o.f(p[0], p[1], p[2]);
      if (o.p.cut) d = Math.abs(d) - 0.004; else { const e = Math.exp(-Math.max(0, d) * 55); if (e > w[o.p.bone]) w[o.p.bone] = e; if (o.p.mat === M.cloth) d += wob; } near.push(o.p, d); if (d < best) { best = d; q = o.p; }
    }
    // neighbours of the same stuff run into each other
    for (let i = 0; i < near.length; i += 2) { const o = near[i]; if (o.mat !== q.mat || o.cut !== q.cut) continue; const e = Math.exp(-Math.max(0, near[i + 1] - best) * (o.k < 0.01 ? 900 : 160)); r += o.col[0] * e; g += o.col[1] * e; b += o.col[2] * e; t += e; }
    let i = 0, j = 0; for (let k = 1; k < NJ; k++) if (w[k] > w[i]) i = k; for (let k = 0; k < NJ; k++) if (k !== i && (j === i || w[k] > w[j])) j = k; if (i === 0 && j === 0) j = 1; const s = w[i] + w[j] || 1; t = t || 1; return [r / t, g / t, b / t, q.mat, i, j, w[j] / s];
  },
  rig(R) {
    const V = [], I = [], put = (q, T) => {            // T: triangles as points with normals, in the part's own space
      const F = q.F; for (const [p, n] of T) { const a = frameAt(F, 0, ...p), m = frameDir(F, 0, ...n), worn = q.bevel > 0 && (q.h ? Math.max(Math.abs(n[0]), Math.abs(n[1]), Math.abs(n[2])) < 0.9 : Math.abs(n[1]) > 0.3 && Math.abs(n[1]) < 0.95) ? 0.25 : 0; I.push(V.length / VF); V.push(...a, ...m, ...q.col, q.mat + worn, q.g, q.g, 0, this.sky(R, q, a, m)); }
    };
    for (const q of R.parts) put(q, q.h ? this.box(q.h, q.bevel) : this.turned(q)); return this.weld({ v: new Float32Array(V), i: new Uint32Array(I), n: V.length / VF });
  },
  // how much of the sky the neighbours leave free
  sky(R, q, p, n) {
    let ao = 1; for (const [r, w] of [[0.05, 0.3], [0.16, 0.3], [0.45, 0.25]]) { const s = add(p, n, r); let d = r; for (const o of R.parts) { if (o === q || o.tube) continue; const l = intoFrame(o.F, 0, s), h = o.h; d = Math.min(d, h ? Math.hypot(Math.max(0, Math.abs(l[0]) - h[0]), Math.max(0, Math.abs(l[1]) - h[1]), Math.max(0, Math.abs(l[2]) - h[2])) : Math.hypot(Math.max(0, Math.hypot(l[0], l[2]) - Math.max(o.r, o.r2)), Math.max(0, Math.abs(l[1]) - o.l))); } ao -= w * (1 - d / r); } return clamp(ao, 0.15, 1);
  },
  box(h, b) {
    const T = [], quad = (a, c, d, e, n) => { const f = dot(cross(sub(c, a), sub(d, a)), n) > 0 ? [a, c, d, a, d, e] : [a, d, c, a, e, d]; for (const p of f) T.push([p, n]); }, i = h.map((v) => v - b);
    for (let k = 0; k < 3; k++) { const u = (k + 1) % 3, w = (k + 2) % 3; for (const s of [-1, 1]) {
      const pt = (x, y) => { const p = [0, 0, 0]; p[k] = s * h[k]; p[u] = x * i[u]; p[w] = y * i[w]; return p; }, n = [0, 0, 0]; n[k] = s; quad(pt(-1, -1), pt(1, -1), pt(1, 1), pt(-1, 1), n); if (b <= 0) continue;
      for (const t of [-1, 1]) { const m = [0, 0, 0]; m[k] = s; m[u] = t; const P = (z, side) => { const p = [0, 0, 0]; p[k] = s * (side ? i[k] : h[k]); p[u] = t * (side ? h[u] : i[u]); p[w] = z * i[w]; return p; }; quad(P(-1, 0), P(1, 0), P(1, 1), P(-1, 1), norm(m)); }
    } }
    if (b > 0) for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) { const n = norm([x, y, z]), a = [x * h[0], y * i[1], z * i[2]], c = [x * i[0], y * h[1], z * i[2]], d = [x * i[0], y * i[1], z * h[2]]; for (const p of dot(cross(sub(c, a), sub(d, a)), n) > 0 ? [a, c, d] : [a, d, c]) T.push([p, n]); }
    return T;
  },
  turned(q) {
    const T = [], n = q.n, b = q.bevel, l = q.l, ring = q.tube ? [[q.r, -l], [q.r2, l]] : [[0, -l], [Math.max(0, q.r - b), -l], [q.r, -l + b], [q.r2, l - b], [Math.max(0, q.r2 - b), l], [0, l]];
    for (let k = 0; k < ring.length - 1; k++) {
      const [r0, y0] = ring[k], [r1, y1] = ring[k + 1]; if (Math.abs(r0 - r1) + Math.abs(y0 - y1) < 1e-6) continue; const m = norm([y1 - y0, r0 - r1, 0]);
      for (let i = 0; i < n; i++) { const a = i / n * TAU, c = (i + 1) / n * TAU, P = (r, y, t) => [[Math.cos(t) * r, y, Math.sin(t) * r], [Math.cos(t) * m[0], m[1], Math.sin(t) * m[0]]], A = P(r0, y0, a), B = P(r1, y1, a), C = P(r1, y1, c), E = P(r0, y0, c); if (r1 > 1e-6) T.push(A, B, C); if (r0 > 1e-6) T.push(A, C, E); }
    }
    return T;
  },
  weld(m) { const map = new Map(), V = [], I = new Uint32Array(m.i.length); let n = 0; for (let i = 0; i < m.i.length; i++) { const o = m.i[i] * VF; let k = ''; for (let j = 0; j < VF; j++) k += Math.round(m.v[o + j] * 5000) + ','; let v = map.get(k); if (v === undefined) { v = n++; map.set(k, v); for (let j = 0; j < VF; j++) V.push(m.v[o + j]); } I[i] = v; } return { v: new Float32Array(V), i: I, n }; }
};
