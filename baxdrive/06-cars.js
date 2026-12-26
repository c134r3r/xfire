'use strict';
// ============================================================
// BAXDrive - the four cars
// One kit, four sets of measurements: a car is cross-sections along its length, a cabin on top
// and windows cut from it. A new car is a new entry in CARS. Numbers are metres, x forward.
//   top, mid, wide: height of the bonnet line, of the widest line and half the width along x
//   wheels: rear, front (x, radius r, radius R of the arch); cabin.x: front below, front above,
//   rear below, rear above; seat: x, height and size of whoever is in it
// ============================================================
const CARS = {
  '18': {
    tail: -2.36, nose: 2.35, wheels: [{ x: -1.14, r: 0.48, R: 0.53 }, { x: 1.6, r: 0.42, R: 0.465 }], wheelZ: 0.865, tyre: 0.29,
    top: [[-2.36, 1.17], [-1.7, 1.2], [-1, 1.21], [0, 1.18], [1, 1.17], [1.5, 1.1], [2, 0.93], [2.35, 0.78]], mid: [[-2.36, 0.86], [-1.1, 0.8], [0, 0.7], [1.6, 0.64], [2.35, 0.52]], wide: [[-2.36, 0.94], [-1.9, 0.965], [-1.14, 0.99], [-0.3, 0.945], [0.4, 0.94], [1.6, 0.99], [2.35, 1]], low: [0.46, 0.2, 0.27], round: 1.25,
    hood: [1, 2.13], bulge: [0.045, 0.2, 0.29], fender: [0.035, 0.72, 0], cabin: { x: [1.03, 0.36, -1.56, -0.92], z: [0.86, 0.655], base: 1.03, front: 0.13, rear: 0.15, roof: 1.5, crown: 0.07 },
    door: [[-0.3, 0.12], [0.6, 0.12], [0.24, 0.84], [-0.3, 0.84]], quarter: [[-0.92, 0.17, 0.12], [-0.45, 0.17], [-0.45, 0.82], [-0.74, 0.8, 0.3]], lamps: [[0.42, 0.665], [0.76, 0.64, 0.12], [0.78, 0.75, 0.1], [0.5, 0.745]], tails: [[0.36, 0.94], [0.84, 0.94], [0.84, 1.04], [0.36, 1.04]], grille: [[-0.5, 0.36], [0.5, 0.36], [0.56, 0.52], [-0.56, 0.52]],
    spoiler: 'lip', pipes: 'side', col: '#1d3df2', glass: '#ff2fa0', rim: '#a6e6dc', accent: '#ff2fa0', seat: [-0.3, 0.66, 1.05],
    paint({ poly, q, num }) { poly('#20141c', -0.78, 0.96, 0.62, 0.96, 1.1, 0.27, -0.42, 0.27, -0.6, 0.5); for (let r = 0; r < 4; r++) for (let i = 0; i < 3; i++) if ((r + i) % 2 === 0) q('#a6e6dc', 0.12 + i * 0.155, 0.12 + (i + 1) * 0.155, 0.76 - r * 0.15, 0.91 - r * 0.15); q('#ff2fa0', 0.66, 0.98, 0.8, 0.94); q('#8f63dc', 0.76, 0.92, 0.6, 0.8); poly('#ff2fa0', -0.45, 0.22, -0.36, 0.3, 0.55, 0.3, 0.62, 0.22); num('18', -0.2, 0.33, 0.66, '#fff4dc', '#20141c', '#ff2fa0'); }
  },
  '7': {
    tail: -2.4, nose: 2.66, wheels: [{ x: -1.2, r: 0.51, R: 0.555 }, { x: 1.8, r: 0.43, R: 0.458 }], wheelZ: 0.915, tyre: 0.33,
    top: [[-2.4, 1.13], [-1.8, 1.16], [-1.2, 1.17], [-0.4, 1.09], [0.7, 1.05], [1.3, 1.055], [1.8, 1.03], [2.25, 0.855], [2.66, 0.64]], mid: [[-2.4, 0.84], [-1.2, 0.8], [0, 0.62], [1.8, 0.58], [2.66, 0.45]], wide: [[-2.4, 0.98], [-1.9, 1.03], [-1.2, 1.06], [-0.4, 0.97], [0.4, 0.95], [1.1, 1], [1.8, 1.045], [2.66, 1.05]], low: [0.44, 0.17, 0.2], round: 1.5,
    hood: [0.72, 2.36], bulge: [0.06, 0.13, 0.34], fender: [0.055, 0.78, 0.04], cabin: { x: [0.8, 0.02, -1.98, -1.02], z: [0.88, 0.63], base: 0.95, front: 0.09, rear: 0.2, roof: 1.34, crown: 0.06 },
    door: [[-0.55, 0.14], [0.34, 0.14], [-0.1, 0.82], [-0.55, 0.82]], quarter: [[-1.42, 0.2, 0.04], [-0.7, 0.2], [-0.7, 0.8], [-0.92, 0.79, 0.1]], lamps: [[0.4, 0.6], [0.86, 0.56, 0.03], [0.87, 0.64, 0.06], [0.46, 0.655, 0.03]], tails: [[0.1, 0.95], [0.88, 0.95], [0.88, 1.01], [0.1, 1.01]], grille: [[-0.62, 0.27], [0.62, 0.27], [0.5, 0.43], [-0.5, 0.43]],
    spoiler: 'wing', pipes: 'back', stripes: '#2438d8', col: '#ffc21a', glass: '#2f6fe0', rim: '#ff4d2e', accent: '#ff4d2e', seat: [-0.62, -0.32, 1],
    paint({ poly, disc, num }) { poly('#2438d8', -2.3, 0.98, -1.75, 1, -0.5, 0.52, 1.32, 0.3, 1.32, 0.17, -0.62, 0.17, -0.62, 0.3, -1.4, 0.78); poly('#ff4d2e', -1.75, 1, -1.5, 1.01, -0.42, 0.62, 1.32, 0.39, 1.32, 0.3, -0.5, 0.52); disc('#20141c', 0.12, 0.6, 0.35); disc('#fff4dc', 0.12, 0.6, 0.3); num('7', 0.12, 0.4, 0.56, '#2438d8'); }
  },
  '99': {
    tail: -2.25, nose: 2.2, wheels: [{ x: -1.15, r: 0.6, R: 0.65 }, { x: 1.42, r: 0.54, R: 0.59 }], wheelZ: 1.0, tyre: 0.44,
    top: [[-2.25, 1.34], [-1.6, 1.42], [-1.1, 1.44], [0, 1.4], [0.8, 1.38], [1.4, 1.36], [1.85, 1.2], [2.2, 1.0]], mid: [[-2.25, 1], [-1.1, 1], [0, 0.88], [1.4, 0.9], [2.2, 0.72]], wide: [[-2.25, 1.06], [-1.15, 1.16], [0, 1.1], [1.4, 1.15], [2.2, 1.14]], low: [0.58, 0.32, 0.44], round: 1.35,
    hood: [0.72, 2.02], bulge: [0.1, 0.22, 0.42], fender: [0.06, 0.86, 0.05], cabin: { x: [0.86, 0.46, -1.5, -1.12], z: [1, 0.84], base: 1.25, front: 0.13, rear: 0.13, roof: 1.78, crown: 0.09 },
    door: [[-0.42, 0.14], [0.52, 0.14], [0.3, 0.84], [-0.42, 0.84]], quarter: [[-1.12, 0.17, 0.08], [-0.58, 0.17], [-0.58, 0.82], [-0.95, 0.8, 0.12]], lamps: [[0.48, 0.8], [0.84, 0.78, 0.12], [0.84, 0.98, 0.12], [0.48, 0.98, 0.12]], tails: [[0.6, 1.05], [0.94, 1.05], [0.94, 1.25], [0.6, 1.25]], grille: [[-0.4, 0.5], [0.4, 0.5], [0.42, 0.82], [-0.42, 0.82]],
    spoiler: 'none', pipes: 'stack', col: '#ff6fae', glass: '#18b7b0', rim: '#ffe45c', accent: '#ffe45c', seat: [-0.35, 0.36, 1],
    paint({ poly, disc, num }) { for (let i = 0; i < 14; i++) disc('#ffb3d3', -2 + i * 0.31, i & 1 ? 1.08 : 0.8, 0.085); poly('#18b7b0', -0.52, 0.34, 0.86, 0.34, 0.86, 0.5, -0.52, 0.5); num('99', 0.14, 0.5, 0.74, '#ffe45c', '#20141c', '#18b7b0'); }
  },
  '11': {
    tail: -2.3, nose: 2.25, wheels: [{ x: -1.2, r: 0.48, R: 0.53 }, { x: 1.52, r: 0.45, R: 0.495 }], wheelZ: 1.12, tyre: 0.34,
    top: [[-2.3, 1.1], [-1.6, 1.16], [-1, 1.17], [0, 1.12], [0.9, 1.1], [1.5, 1.05], [1.9, 0.92], [2.25, 0.74]], mid: [[-2.3, 0.8], [-1.1, 0.78], [0, 0.66], [1.5, 0.64], [2.25, 0.5]], wide: [[-2.3, 1.2], [-1.2, 1.26], [-0.2, 1.2], [1.5, 1.25], [2.25, 1.26]], low: [0.44, 0.2, 0.26], round: 1.3,
    hood: [0.92, 2.06], bulge: [0.05, 0.5, 0.62], fender: [0.05, 0.95, 0.03], cabin: { x: [1.0, 0.42, -1.5, -0.98], z: [1.12, 0.92], base: 0.98, front: 0.12, rear: 0.15, roof: 1.36, crown: 0.08 },
    door: [[-0.3, 0.13], [0.62, 0.13], [0.28, 0.84], [-0.3, 0.84]], quarter: [[-1.02, 0.17, 0.05], [-0.45, 0.17], [-0.45, 0.82], [-0.78, 0.8, 0.12]], lamps: [[0.7, 0.62], [1.02, 0.6, 0.1], [1.02, 0.74, 0.1], [0.72, 0.74, 0.1]], tails: [[0.5, 0.84], [1.1, 0.84], [1.1, 0.96], [0.5, 0.96]], grille: [[-0.6, 0.33], [0.6, 0.33], [0.6, 0.5], [-0.6, 0.5]],
    spoiler: 'fin', pipes: 'back', col: '#ff8a2e', glass: '#7b4bd0', rim: '#fff4dc', accent: '#7b4bd0', seat: [-0.32, 0.1, 1.04],
    paint({ poly, num }) { poly('#7b4bd0', -2.3, 0.96, 1, 0.96, 0.62, 0.62, -2.3, 0.62); poly('#fff4dc', -2.3, 0.62, 0.62, 0.62, 0.55, 0.55, -2.3, 0.55); num('1', -0.22, 0.32, 0.66, '#fff4dc', '#20141c', '#ff4d2e'); num('1', 0.32, 0.38, 0.66, '#ffe45c', '#20141c', '#7b4bd0'); }
  }
};

// a skin over rows of points, with soft normals. use(i, j): which cells; flip: the other side is outside
function skin(g, rows, col, { mat = MAT.flat, keep = false, uv = null, use = null, flip = false } = {}) {
  if (!keep) g.gid++; if (typeof col === 'string') col = hex3(col); const n = rows[0].length, N = rows.map((r) => r.map(() => [0, 0, 0])), id = rows.map((r) => r.map(() => -1));
  for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < n - 1; j++) for (const [a, b, c] of [[[i, j], [i, j + 1], [i + 1, j]], [[i, j + 1], [i + 1, j + 1], [i + 1, j]]]) { const A = rows[a[0]][a[1]], q = cross(sub(rows[b[0]][b[1]], A), sub(rows[c[0]][c[1]], A)); for (const v of [a, b, c]) for (let k = 0; k < 3; k++) N[v[0]][v[1]][k] += flip ? -q[k] : q[k]; }
  const V = (i, j) => (id[i][j] < 0 ? (id[i][j] = g.vert(rows[i][j], norm(N[i][j]), uv ? [...uv(rows[i][j]), 1] : col, mat)) : id[i][j]);
  for (let i = 0; i < rows.length - 1; i++) for (let j = 0; j < n - 1; j++) if (!use || use(i, j)) { g.tri(V(i, j), V(i, j + 1), V(i + 1, j)); g.tri(V(i, j + 1), V(i + 1, j + 1), V(i + 1, j)); }
}
const curveOf = (k) => (x) => { const n = k.length; if (x <= k[0][0]) return k[0][1]; if (x >= k[n - 1][0]) return k[n - 1][1]; let i = 0; while (x > k[i + 1][0]) i++; const s = (j) => (j <= 0 || j >= n - 1 ? 0 : (k[j + 1][1] - k[j - 1][1]) / (k[j + 1][0] - k[j - 1][0])), h = k[i + 1][0] - k[i][0], t = (x - k[i][0]) / h, u = t * t, w = u * t; return (2 * w - 3 * u + 1) * k[i][1] + (w - 2 * u + t) * h * s(i) + (3 * u - 2 * w) * k[i + 1][1] + (w - u) * h * s(i + 1); };
// corners become arcs: [a, b, radius?]
const roundOff = (P, r) => P.flatMap((p, i) => { const n = P.length, a = P[(i + n - 1) % n], b = P[(i + 1) % n], to = (q) => { const f = Math.min(0.45, (p[2] ?? r) / Math.hypot((q[0] - p[0]) * 2.2, q[1] - p[1])); return [lerp(p[0], q[0], f), lerp(p[1], q[1], f)]; }, s = to(a), e = to(b); return [0, 0.25, 0.5, 0.75, 1].map((u) => [lerp(lerp(s[0], p[0], u), lerp(p[0], e[0], u), u), lerp(lerp(s[1], p[1], u), lerp(p[1], e[1], u), u)]); });

// the body of a car. rect: [left side, right side, number] in the atlas
function carMesh(key, rect) {
  const C = CARS[key], g = new Geo(), [rw, fw] = C.wheels, P = (x, y, z) => [x, -z, y], NS = 9, NT = 12, EX = 3.7, mid = NS + NT - 1, NC = mid * 2 + 1, gl = MAT.gloss;
  const top = curveOf(C.top), wst = curveOf(C.mid), wd = curveOf(C.wide), n0 = fw.x + fw.R - 0.005, [h0, h1] = C.hood, low = (x) => (x < rw.x - 0.3 ? C.low[0] : x > fw.x + 0.2 ? C.low[2] : C.low[1]);
  const half = (x, yb, arch) => {
    const f = x > n0 ? (1 - clamp((x - n0) / (C.nose - n0), 0, 1) ** 2.7) ** (1 / 2.7) : 1, nw = x > C.round ? (1 - clamp((x - C.round) / (C.nose - C.round), 0, 1) ** 4) ** 0.25 : 1, ym = wst(x), yt = ym + (top(x) - ym) * f, W = wd(x) * nw; if (!arch) yb = ym - (ym - yb) * f; yb = Math.min(yb, lerp(ym, yt, 0.76));
    const yS = ym + 0.8 * (yt - ym), zy = (y) => (y >= ym ? W * Math.max(0, 1 - ((y - ym) / Math.max(1e-5, yt - ym)) ** EX) ** (1 / EX) : W - 0.07 * ((ym - y) / 0.5) ** 2), zS = zy(yS), o = [], [ba, b0, b1] = C.bulge, [fa, fz, ra] = C.fender;
    const put = (y, z) => { const side = clamp((z / Math.max(W, 1e-4) - 0.8) / 0.18, 0, 1); let zz = z; for (const w of C.wheels) zz += 0.05 * side * f * Math.exp(-(((Math.hypot(x - w.x, y - w.r) - w.R) / 0.085) ** 2)); o.push([zz, y + ba * f * (1 - smooth(b0, b1, z)) * (1 - smooth(h1 - 0.38, h1 + 0.07, x)) * smooth(h0 - 0.3, h0 - 0.05, x) + Math.exp(-(((z - fz) / 0.15) ** 2)) * (fa * Math.exp(-(((x - fw.x + 0.05) / 0.42) ** 2)) + ra * Math.exp(-(((x - rw.x) / 0.5) ** 2)))]); };
    for (let j = 0; j < NS; j++) { const y = lerp(yb, yS, j / (NS - 1)); put(y, zy(y)); } for (let k = 1; k <= NT; k++) { const z = zS * (1 - k / NT); put(W > 1e-4 ? ym + (yt - ym) * Math.max(0, 1 - (z / W) ** EX) ** (1 / EX) : ym, z); } return o; };
  const st = [], lin = (a, b, n) => { for (let i = 0; i <= n; i++) st.push({ x: lerp(a, b, i / n) }); }, arch = (w) => { for (let i = 0; i <= 16; i++) { const a = Math.PI * i / 16; st.push({ x: w.x - w.R * Math.cos(a), yb: w.r + w.R * Math.sin(a), arch: true }); } };
  for (const k of [0, 1]) st.push({ x: C.tail + 0.06, X: C.tail, k: 0.955, c: k }); for (const a of [1, 0.5, 0]) st.push({ x: C.tail + 0.06, X: C.tail + 0.06 * (1 - Math.sin(a * Math.PI / 2)), k: 1 - 0.045 * a });
  lin(C.tail + 0.09, rw.x - rw.R, 4); arch(rw); lin(rw.x + rw.R, h0, 10); lin(h0 + 0.02, fw.x - fw.R, 5); arch(fw); for (let i = 0; i <= 9; i++) st.push({ x: n0 + 0.005 + (C.nose - n0 - 0.005) * Math.sin(i / 9 * Math.PI / 2) });
  const rows = st.map((s) => { const h = half(s.x, s.arch ? s.yb : low(s.x), s.arch), k = s.k ?? 1, X = s.X ?? s.x, y0 = h[0][1], q = h.map(([z, y]) => [X, y0 + (0.82 + (y - 0.82) * k - y0) * (s.c ?? 1), z * k]); return [...q.map(([x, y, z]) => P(x, y, -z)), ...q.slice(0, -1).reverse().map((v) => P(...v))]; });
  const xm = (i) => (st[i].x + st[i + 1].x) / 2, isHood = (i, j) => xm(i) > h0 + 0.005 && xm(i) < h1 && Math.abs(j + 0.5 - mid) / NT < 0.74;
  skin(g, rows, C.col, { mat: gl, use: (i, j) => !isHood(i, j) });
  // the painted sides: exactly the skin, a hair further out, in the same group so that no ink runs round them
  const x0 = C.tail - 0.04, span = C.nose - C.tail + 0.09, yr = span / 4; for (const sd of [-1, 1]) { const S = rows.filter((_, i) => st[i].x > C.tail + 0.11 && st[i].x < fw.x + fw.R + 0.055 && !st[i].k).map((h) => { const a = []; for (let j = 0; j < NS + 1; j++) { const p = h[sd < 0 ? j : NC - 1 - j]; a.push([p[0], p[1] - sd * 0.012, p[2] + 0.003]); } return sd < 0 ? a : a.reverse(); }), [u, v, w, h] = rect[sd < 0 ? 0 : 1]; skin(g, S, null, { mat: MAT.sign, keep: true, uv: (p) => [u + w * clamp(sd > 0 ? (p[0] - x0) / span : 1 - (p[0] - x0) / span, 0, 1), v + h * clamp(1 - p[2] / yr, 0, 1)] }); }
  skin(g, rows, C.col, { mat: gl, use: isHood });
  // height of the skin at a place, for stripes; the first and last point of a flat outline, for lamps
  const flat = rows.filter((_, i) => !st[i].k), up = (x, z) => { let i = 0; while (i < flat.length - 2 && flat[i + 1][0][0] < x) i++; const at = (r) => { for (let j = mid; j < NC - 1; j++) if (-r[j + 1][1] >= z) { const a = r[j], b = r[j + 1]; return lerp(a[2], b[2], (z + a[1]) / Math.max(1e-6, a[1] - b[1])); } return r[NC - 1][2]; }, a = flat[i], b = flat[i + 1]; return lerp(at(a), at(b), clamp((x - a[0][0]) / Math.max(1e-6, b[0][0] - a[0][0]), 0, 1)); };
  const K = C.cabin, RN = 6.5, CN = 6, sideAt = (t) => [lerp(K.x[0], K.x[1], t), lerp(K.x[2], K.x[3], t), lerp(K.z[0], K.z[1], t)], mx = (K.x[1] + K.x[3]) / 2, ring = (f, q) => { const r = (1 + Math.abs(q) ** RN) ** (-1 / RN); return [[r, q * r], [-q * r, r], [-r, -q * r], [q * r, -r]][f]; };
  const cab = (f, q, t, k = 0, yy) => { const [a, b, W] = sideAt(Math.min(t, 1)), [nx, nz] = ring(f, q), w = Math.abs(nx) ** 6, base = K.base + (nx > 0 ? K.front : K.rear) * w; return [(a + b) / 2 + ((a - b) / 2 - k) * nx, yy ?? lerp(base, K.roof, Math.sin(t * Math.PI / 2) * 0.25 + t * 0.75), (W - k) * nz]; };
  const cr = [[0, 0], [0.25, 0], [0.5, 0], [0.75, 0], [1, 0], [1, 0.04, K.roof + 0.035], [1, 0.1, K.roof + 0.05], [1, 0.1, K.roof + 0.05 + K.crown * 0.56, 0.66], [1, 0.1, K.roof + 0.05 + K.crown * 0.9, 0.33], [1, 0.1, K.roof + 0.05 + K.crown, 0]];
  skin(g, cr.map(([t, k, yy, s]) => { const r = []; for (let f = 0; f < 4; f++) for (let c = 0; c <= CN; c++) { if (f && !c) continue; const p = cab(f, c / CN * 2 - 1, t, k, yy); if (s !== undefined) { p[0] = mx + (p[0] - mx) * s; p[2] *= s; } r.push(P(...p)); } return r; }), C.col, { mat: gl, flip: true });
  // windows: outlines on the cabin wall, filled towards the middle
  const wall = (L) => L.map(([x, t, r]) => { const [a, b] = sideAt(t); return [(x - (a + b) / 2) / ((a - b) / 2), t, r]; }), fl = (L) => L.map(([q, t]) => [-q, t]), door = roundOff(wall(C.door), 0.07), quart = roundOff(wall(C.quarter), 0.07);
  for (const [f, L] of [[0, roundOff([[-0.86, 0.1], [0.86, 0.1], [0.84, 0.93], [-0.84, 0.93]], 0.09)], [1, fl(door)], [1, fl(quart)], [2, roundOff([[-0.8, 0.14], [0.8, 0.14], [0.84, 0.92], [-0.84, 0.92]], 0.09)], [3, door], [3, quart]]) { const m = [0, 1].map((k) => L.reduce((a, p) => a + p[k], 0) / L.length), R = [0.02, 0.5, 1].map((s) => [...L, L[0]].map(([q, t]) => { const p = cab(f, lerp(m[0], q, s), lerp(m[1], t, s)), [nx, nz] = ring(f, lerp(m[0], q, s)); return P(p[0] + nx * 0.02 * (f % 2 ? 0 : 1), p[1] + 0.006, p[2] + nz * 0.02 * (f % 2 ? 1 : 0)); })); skin(g, R, C.glass, { mat: gl, flip: f === 1 }); }
  if (C.stripes) for (const s of [-1, 1]) { for (const [a, b] of [[h0 + 0.04, h1 - 0.02], [K.x[2] - 0.05, C.tail + 0.12]]) skin(g, Array.from({ length: 9 }, (_, i) => { const x = lerp(a, b, i / 8); return [0.08, 0.27].map((z) => P(x, up(x, z) + 0.018, s * z)); }), C.stripes, { mat: gl }); skin(g, [[-0.1, 0], [-0.45, 0.012], [-0.9, 0]].map(([d, e]) => [0.08, 0.26].map((z) => P(K.x[1] + d, K.roof + 0.05 + K.crown * 0.85 + e, s * z))), C.stripes, { mat: gl }); }
  // lamps, grille, bumper: flat pieces that stick out a little
  const plate = (L, X, col, o = {}) => { const m = [0, 1].map((k) => L.reduce((a, p) => a + p[k], 0) / L.length), d = Math.sign(X), pts = roundOff(L, 0.05); g.gid++; const c = g.vert(P(X, m[1], m[0]), [d, 0, 0], hex3(col), o.mat || 0), id = pts.map(([z, y]) => g.vert(P(X - d * 0.02 - d * (o.bend || 0) * z * z, y, z), [d, 0, 0], hex3(col), o.mat || 0)); id.forEach((a, i) => g.tri(c, a, id[(i + 1) % id.length])); };
  const mir2 = (L, s) => L.map(([z, y, r]) => [s * z, y, r]); for (const s of [-1, 1]) { plate(mir2(C.lamps, s), C.nose - 0.03, '#fff6c8', { mat: MAT.glow, bend: 0.32 }); plate(mir2(C.tails, s), C.tail - 0.02, '#ff2a3a', { mat: MAT.glow }); } plate(C.grille, C.nose - 0.02, '#20141c', { bend: 0.22 }); g.box([C.tail - 0.02, 0, C.low[0] + 0.02], [0.07, wd(C.tail) * 0.92, 0.09], '#c9d2d8', { mat: gl }); g.box([fw.x + fw.R + 0.18, 0, C.low[2] + 0.02], [0.2, wd(fw.x) * 0.72, 0.07], '#c9d2d8', { mat: gl }); g.box([(rw.x + fw.x) / 2, 0, C.low[1] + 0.05], [(fw.x - rw.x) / 2 + 0.3, wd(0) * 0.78, 0.09], '#3a3440');
  const plateY = (C.low[0] + wst(C.tail)) / 2 + 0.05; g.sign([C.tail - 0.05, 0, plateY], [0, -0.27, 0], [0, 0, 0.17], rect[2]);
  if (C.spoiler === 'lip') g.box([C.tail + 0.06, 0, top(C.tail) + 0.07], [0.05, 0.9, 0.1], C.col, { m: IDENT, mat: gl });
  if (C.spoiler === 'wing') { g.box([C.tail + 0.06, 0, 1.55], [0.2, 1.02, 0.03], C.col, { mat: gl }); for (const s of [-1, 1]) { g.box([C.tail + 0.06, s * 1.04, 1.55], [0.26, 0.03, 0.15], C.accent, { mat: gl }); g.box([C.tail + 0.16, s * 0.52, 1.33], [0.07, 0.025, 0.21], '#20141c'); } }
  if (C.spoiler === 'fin') for (const s of [-1, 1]) { g.gid++; const Z = s * 0.98, F = [[C.tail + 0.9, 1.1], [C.tail + 0.05, 1.62], [C.tail + 0.02, 1.62], [C.tail + 0.1, 1.05]]; for (const d of [-1, 1]) g.face(F.map(([x, y]) => P(x, y, Z + d * 0.035)), [0, -d, 0], hex3(C.accent), { mat: gl }); g.face([P(...[C.tail + 0.9, 1.1], Z - 0.035), P(C.tail + 0.05, 1.62, Z - 0.035), P(C.tail + 0.05, 1.62, Z + 0.035), P(C.tail + 0.9, 1.1, Z + 0.035)], norm([0.5, 0, 0.85]), hex3(C.accent), { mat: gl }); g.face([P(C.tail + 0.02, 1.62, Z - 0.035), P(C.tail + 0.1, 1.05, Z - 0.035), P(C.tail + 0.1, 1.05, Z + 0.035), P(C.tail + 0.02, 1.62, Z + 0.035)], [-1, 0, 0], hex3(C.accent), { mat: gl }); }
  // exhausts, and where the fire comes out: [place, direction]
  const T = C.tail, out = [], pipe = (L, r, d) => { g.tube(L.map((p) => P(...p)), r, '#d9b46a', { seg: 7, mat: gl }); const e = P(...L[L.length - 1]); g.lathe([[r * 1.35, -0.06], [r * 1.35, 0.02], [0, 0.02]], '#20141c', { m: frame4(...((z) => { const x = norm(cross(Math.abs(z[2]) > 0.9 ? [1, 0, 0] : [0, 0, 1], z)); return [x, cross(z, x), z]; })(norm(P(...d))), e), seg: 8 }); out.push([e, norm(P(...d))]); };
  if (C.pipes === 'side') for (const s of [-1, 1]) for (const i of [0, 1]) pipe([[0.5, 0.2, s * 0.8], [-0.1 - i * 0.16, 0.2, s * 0.95], [-0.4 - i * 0.16, 0.22, s * 1.1]], 0.06, [-0.55, 0.05, s * 0.8]);
  if (C.pipes === 'back') for (const s of [-1, 1]) pipe([[T + 0.4, 0.3, s * 0.3], [T, 0.33, s * 0.32], [T - 0.2, 0.35, s * 0.33]], 0.09, [-1, 0.06, 0]);
  if (C.pipes === 'stack') for (const s of [-1, 1]) pipe([[T + 0.55, 1.3, s * 0.86], [T + 0.45, 1.9, s * 0.9], [T + 0.36, 2.3, s * 0.92]], 0.09, [-0.35, 1, 0]);
  // a steering wheel as big as the ego behind it, out through the roof with the rest of the driver
  const [sx] = C.seat, wz = K.roof + 0.05 + K.crown + 0.1, m = mul4(frame4([1, 0, 0], [0, 1, 0], [0, 0, 1], [sx + 0.7, 0, wz]), rot4(-Math.PI / 2, -0.55)); g.lathe(Array.from({ length: 7 }, (_, i) => [0.36 + Math.cos(i / 6 * TAU) * 0.04, Math.sin(i / 6 * TAU) * 0.04]), '#fff4dc', { m, seg: 18 }); g.box([0, 0, 0], [0.34, 0.035, 0.02], '#c9d2d8', { m }); g.tube([[sx + 0.8, 0, wz - 0.5], [sx + 0.66, 0, wz]], 0.045, '#9aa3ad', { seg: 6 });
  const M = g.done(); M.out = out; M.roof = K.roof + 0.05 + K.crown; M.wheels = C.wheels.flatMap((w, i) => [1, -1].map((s) => ({ x: w.x, y: s * C.wheelZ, r: w.r, front: !!i, s }))); return M;
}
// a wheel round its own axle (y); seen side is +y
function wheelMesh(key, front) {
  const C = CARS[key], w = C.wheels[front ? 1 : 0], r = w.r, b = C.tyre / 2, g = new Geo(), m = rot4(0, -Math.PI / 2); g.lathe([[0.5 * r, -b], [0.9 * r, -b], [r, -b * 0.6], [r, b * 0.6], [0.9 * r, b], [0.68 * r, b]], '#3a3440', { m, seg: 18 }); g.lathe([[0.7 * r, b + 0.005], [0.64 * r, b - 0.05], [0, b - 0.05]], '#20141c', { m, seg: 18 }); g.lathe([[0.74 * r, b - 0.01], [0.74 * r, b + 0.015], [0.62 * r, b + 0.015], [0.62 * r, b - 0.03]], C.rim, { m, seg: 18, mat: MAT.gloss });
  for (let i = 0; i < 5; i++) g.box([0, b - 0.02, 0.34 * r], [0.075 * r, 0.03, 0.32 * r], C.rim, { m: rot4(0, 0, i / 5 * TAU), keep: i > 0 }); g.lathe([[0.2 * r, b - 0.03], [0.17 * r, b + 0.05], [0, b + 0.06]], C.accent, { m, seg: 10, mat: MAT.gloss });
  for (let i = 0; i < 9; i++) g.box([0, 0, r], [0.05, b * 0.92, 0.03], '#20141c', { m: rot4(0, 0, i / 9 * TAU), keep: i > 0 }); return g.done();
}
// the sides and the number plates of all cars into the atlas. u: pixels of the picture
function carPaint(x, key, box, side) {       // side: -1 left of the car, 1 right, 0 the plate
  const C = CARS[key], [X, Y, W, H] = box; x.save(); x.beginPath(); x.rect(X, Y, W, H); x.clip(); x.translate(X, Y); const L = (s, px, py, h, col, edge, sh, sp = 0.14) => { x.save(); x.translate(px, py); x.transform(1, 0, -sp, 1, 0, 0); x.font = `${h * 1.32}px Bangers, "Barlow Condensed", Impact, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'alphabetic'; x.lineJoin = 'round'; if (sh) { x.fillStyle = sh; x.strokeStyle = sh; x.lineWidth = h * 0.12; x.strokeText(s, h * 0.09, h * 0.08); x.fillText(s, h * 0.09, h * 0.08); } if (edge) { x.strokeStyle = edge; x.lineWidth = h * 0.16; x.strokeText(s, 0, 0); } x.fillStyle = col; x.fillText(s, 0, 0); x.restore(); };
  if (!side) { x.fillStyle = '#fff4dc'; x.fillRect(0, 0, W, H); x.lineWidth = 8; x.strokeStyle = INK; x.strokeRect(0, 0, W, H); L(key, W / 2, H * 0.82, H * 0.66, INK, null, null, 0.08); x.restore(); return; }
  const x0 = C.tail - 0.04, span = C.nose - C.tail + 0.09, k = W / span, PX = (a) => (side > 0 ? a - x0 : x0 + span - a) * k, PY = (b) => H - b * k; const poly = (col, ...p) => { x.fillStyle = col; x.beginPath(); for (let i = 0; i < p.length; i += 2) x.lineTo(PX(p[i]), PY(p[i + 1])); x.fill(); }, sl = (a, b) => a + (0.96 - b) * 0.62;
  C.paint({ poly, q: (col, a, b, c, d) => poly(col, sl(a, d), d, sl(b, d), d, sl(b, c), c, sl(a, c), c), disc: (col, a, b, r) => { x.fillStyle = col; x.beginPath(); x.arc(PX(a), PY(b), r * k, 0, 7); x.fill(); }, num: (s, a, b, h, col, edge, sh) => L(s, PX(a), PY(b), h * k, col, edge, sh) }); x.restore();
}
