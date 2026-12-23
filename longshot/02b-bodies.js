'use strict';
// ============================================================
// LONGSHOT - shapes of everything that moves
// A body is a list of rounded lumps hung on 15 joints. The renderer melts the
// lumps of a kind into one closed skin (06a-mesh) and bends it with the joints;
// the bullet is tested against the same lumps. A rig is a list of hard parts
// (boxes, cylinders) in a few rigid groups: tank, motorbike, weapons, crate.
// Its parts are drawn and hit as they stand here. No drawing in this file.
// ============================================================
const PELVIS = 0, CHEST = 1, HEAD = 2, SHL = 3, ELL = 4, HAL = 5, SHR = 6, ELR = 7, HAR = 8, HIL = 9, KNL = 10, FTL = 11, HIR = 12, KNR = 13, FTR = 14, NJ = 15;
const LF = 20;             // floats per lump: 3 axes, centre, colour + glow, ground plane (z, dz/dx, dz/dy), seed
// materials: the shader in 06-gl knows them by number
const M = { flesh: 0, cloth: 1, metal: 2, glow: 3, bone: 4, wood: 5, rubber: 6, sac: 7, glass: 8, tread: 9 };

// ---------- frames: 12 numbers, the axes x (right), y (forward), z (up) and the origin ----------
function setFrame(F, k, o, up, side, s = 1, stretch = 1) {
  let zx = up[0], zy = up[1], zz = up[2]; let l = Math.hypot(zx, zy, zz) || 1; zx /= l; zy /= l; zz /= l;
  let xx = side[0], xy = side[1], xz = side[2]; const d = xx * zx + xy * zy + xz * zz; xx -= zx * d; xy -= zy * d; xz -= zz * d;
  l = Math.hypot(xx, xy, xz); if (l < 1e-4) { xx = zz; xy = zx; xz = -zx; const e = xx * zx + xy * zy + xz * zz; xx -= zx * e; xy -= zy * e; xz -= zz * e; l = Math.hypot(xx, xy, xz) || 1; } xx /= l; xy /= l; xz /= l;
  const i = k * 12, q = s * stretch;
  F[i] = xx * s; F[i + 1] = xy * s; F[i + 2] = xz * s; F[i + 3] = (zy * xz - zz * xy) * s; F[i + 4] = (zz * xx - zx * xz) * s; F[i + 5] = (zx * xy - zy * xx) * s; F[i + 6] = zx * q; F[i + 7] = zy * q; F[i + 8] = zz * q; F[i + 9] = o[0]; F[i + 10] = o[1]; F[i + 11] = o[2];
}
const frameAt = (F, k, x, y, z) => { k *= 12; return [F[k] * x + F[k + 3] * y + F[k + 6] * z + F[k + 9], F[k + 1] * x + F[k + 4] * y + F[k + 7] * z + F[k + 10], F[k + 2] * x + F[k + 5] * y + F[k + 8] * z + F[k + 11]]; };
const frameDir = (F, k, x, y, z) => { k *= 12; return [F[k] * x + F[k + 3] * y + F[k + 6] * z, F[k + 1] * x + F[k + 4] * y + F[k + 7] * z, F[k + 2] * x + F[k + 5] * y + F[k + 8] * z]; };
// back into a frame without scale
const intoFrame = (F, k, p, w = 1) => { k *= 12; const x = p[0] - F[k + 9] * w, y = p[1] - F[k + 10] * w, z = p[2] - F[k + 11] * w; return [F[k] * x + F[k + 1] * y + F[k + 2] * z, F[k + 3] * x + F[k + 4] * y + F[k + 5] * z, F[k + 6] * x + F[k + 7] * y + F[k + 8] * z]; };

// two bones from a to b with lengths p and q, the joint between them pushed towards `pole`. Moves b when it is out of reach.
function bend(a, b, p, q, pole) {
  let d = sub(b, a), l = len(d) || 1e-6; const most = (p + q) * 0.995; d = [d[0] / l, d[1] / l, d[2] / l];
  if (l > most) { l = most; b[0] = a[0] + d[0] * l; b[1] = a[1] + d[1] * l; b[2] = a[2] + d[2] * l; }
  const x = clamp((l * l + p * p - q * q) / (2 * l), -p, p), h = Math.sqrt(Math.max(0, p * p - x * x)), w = norm(add(pole, d, -dot(pole, d)));
  return [a[0] + d[0] * x + w[0] * h, a[1] + d[1] * x + w[1] * h, a[2] + d[2] * x + w[2] * h];
}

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

// the same for a plate or a pack, drawn as a rounded box
function slabT(arr, i, p, d) {
  const o = i * LF, x = p[0] - arr[o + 9], y = p[1] - arr[o + 10], z = p[2] - arr[o + 11]; let lo = 0, hi = 1;
  for (let k = 0; k < 9; k += 3) {
    const a = arr[o + k], b = arr[o + k + 1], c = arr[o + k + 2], q = 1 / (a * a + b * b + c * c), e = (a * x + b * y + c * z) * q, f = (a * d[0] + b * d[1] + c * d[2]) * q; if (Math.abs(f) < 1e-9) { if (Math.abs(e) > 1.03) return 2; continue; }
    const t0 = (-1.03 - e) / f, t1 = (1.03 - e) / f; lo = Math.max(lo, Math.min(t0, t1)); hi = Math.min(hi, Math.max(t0, t1)); if (lo > hi) return 2;
  }
  return lo;
}

// ============================================================
// Bodies
// ============================================================
// the frames of all bones from the joints. Bone k starts at joint k; hands and feet turn with the bone before them.
const LIMB = [[SHL, ELL, HAL], [SHR, ELR, HAR], [HIL, KNL, FTL], [HIR, KNR, FTR]];
function jointFrames(J, F, s, L) {
  const up = sub(J[CHEST], J[PELVIS]), arm = sub(J[SHR], J[SHL]), hip = sub(J[HIR], J[HIL]);
  setFrame(F, PELVIS, J[PELVIS], up, hip, s); setFrame(F, CHEST, J[CHEST], up, arm, s); setFrame(F, HEAD, J[HEAD], sub(J[HEAD], J[CHEST]), arm, s);
  for (let i = 0; i < 4; i++) {
    const [a, b, c] = LIMB[i], side = i < 2 ? arm : hip, u = sub(J[b], J[a]), v = sub(J[c], J[b]);
    setFrame(F, a, J[a], u, side, s, L ? clamp(len(u) / s / L[a], 0.5, 1.6) : 1); setFrame(F, b, J[b], v, side, s, L ? clamp(len(v) / s / L[b], 0.5, 1.6) : 1); setFrame(F, c, J[c], v, side, s);
  }
}
// J: the joints of the resting body the lumps are placed on, arms spread so that nothing melts together by accident
function sculpt(J, fn) {
  const B = new Float32Array(NJ * 12), L = new Float32Array(NJ), prims = []; jointFrames(J, B, 1);
  for (const [a, b, c] of LIMB) { L[a] = len(sub(J[b], J[a])); L[b] = len(sub(J[c], J[b])); }
  const put = (bone, zone, a, b, rx, ry, cap, col = [1, 1, 1], o = {}) => {
    const side = o.side || (Math.abs(b[0] - a[0]) > 0.7 * len(sub(b, a)) ? [0, 1, 0] : [1, 0, 0]);
    prims.push({ bone, zone, a, b, rx, ry, cap, side, col: o.m ? col : [col[0] * 0.3, col[1] * 0.3, col[2] * 0.3], mat: o.m || 0, k: o.k === undefined ? 0.035 : o.k, cut: !!o.cut, bag: !!o.bag, la: intoFrame(B, bone, a), lb: intoFrame(B, bone, b), ls: intoFrame(B, bone, side, 0) });
  };
  fn(put, J);
  return { J, B, L, prims, solid: prims.filter((p) => !p.cut && p.zone) };
}
const mirror = (f) => { f(-1); f(1); };

// the parts all mutants share, thick or thin by g, ga (arms), gl (legs)
function limbs(e, J, o) {
  for (const [S, E, H, sd] of [[SHL, ELL, HAL, -1], [SHR, ELR, HAR, 1]]) {
    const s = J[S], w = J[E], h = J[H], b = o.arms[sd < 0 ? 0 : 1], u = norm(sub(h, w)), f = b * (o.fore || 1), c = o.sleeve || [1, 1, 1], m = { m: o.sleeve ? M.cloth : 0 };
    e(S, 'limb', add(s, [-sd * 0.02, 0, 0.01]), mix3(s, w, 0.3), 0.078 * b, 0.07 * b, 0.035, c, m); e(S, 'limb', mix3(s, w, 0.25), mix3(s, w, 0.8), 0.054 * b, 0.058 * b, 0.04, c, m); e(S, 'limb', s, w, 0.040 * b, 0.040 * b, 0.03, c, m);
    e(E, 'limb', add(w, [0, -0.012, 0]), add(w, u, 0.03), 0.042 * b, 0.046 * b, 0.025, o.sleeve ? c : [0.8, 0.75, 0.75], m); e(E, 'limb', add(w, u, 0.03), mix3(w, h, 0.6), 0.055 * f, 0.047 * f, 0.03, [0.95, 0.9, 0.9]); e(E, 'limb', mix3(w, h, 0.4), h, 0.035 * f, 0.031 * f, 0.03, [0.85, 0.8, 0.8]);
    // palm, thumb and fingers that end in claws
    const p = add(h, u, 0.065 * f), fw = norm(cross(u, [0, 0, 1])), v = norm(cross(fw, u)), dark = [0.6, 0.52, 0.5];
    e(H, 'limb', add(h, u, 0.01), p, 0.046 * f, 0.03 * f, 0.025, dark, { side: v });
    for (let i = -1; i <= 1; i++) { const r = add(add(p, v, i * 0.031 * f), u, 0.02), t = add(add(add(r, u, 0.055 * f), v, i * 0.012), fw, sd * -0.012); e(H, 'limb', r, t, 0.0165 * f, 0.0165 * f, 0.014, dark, { k: 0.02 }); e(H, 'limb', t, add(add(t, u, 0.05 * f * (o.claw || 1)), fw, sd * -0.028), 0.0125 * f, 0.0125 * f, 0.014, [0.36, 0.3, 0.24], { m: M.bone, k: 0.01 }); }
    e(H, 'limb', add(add(h, u, 0.03), [0, 0.03, 0]), add(add(h, u, 0.075 * f), [0, 0.07 * f, 0]), 0.017 * f, 0.017 * f, 0.014, dark, { k: 0.02 });
  }
  for (const [H, K, F, sd] of [[HIL, KNL, FTL, -1], [HIR, KNR, FTR, 1]]) {
    const h = J[H], k = J[K], f = J[F], g = o.leg, c = o.trousers || [0.9, 0.85, 0.85], m = { m: o.trousers ? M.cloth : 0 };
    e(H, 'limb', add(h, [0, -0.045, 0.0]), add(h, [sd * 0.006, -0.025, -0.09]), 0.07 * g, 0.074 * g, 0.035, c, m); e(H, 'limb', h, mix3(h, k, 0.72), 0.083 * g, 0.09 * g, 0.05, c, m); e(H, 'limb', mix3(h, k, 0.4), k, 0.056 * g, 0.06 * g, 0.04, c, m);
    if (o.trousers) e(K, 'limb', add(k, [0, 0.005, 0.03]), mix3(k, f, 0.32), 0.066 * g, 0.066 * g, 0.03, [c[0] * 0.8, c[1] * 0.8, c[2] * 0.8], m);
    e(K, 'limb', add(k, [0, 0.018, 0.015]), add(k, [0, 0.018, -0.03]), 0.049 * g, 0.045 * g, 0.022, o.trousers ? c : [0.75, 0.68, 0.65], m); e(K, 'limb', add(mix3(k, f, 0.2), [0, -0.025, 0]), add(mix3(k, f, 0.52), [0, -0.022, 0]), 0.053 * g, 0.056 * g, 0.045, [0.85, 0.78, 0.78]); e(K, 'limb', k, f, 0.036 * g, 0.039 * g, 0.03, [0.8, 0.72, 0.72]);
    e(F, 'limb', add(f, [0, -0.045, -0.035]), add(f, [sd * 0.012, 0.11, -0.05]), 0.044 * g, 0.034, 0.03, [0.6, 0.52, 0.5]);
    for (const x of [-0.026, 0.026]) e(F, 'limb', add(f, [x + sd * 0.01, 0.12, -0.058]), add(f, [x * 1.4 + sd * 0.015, 0.185, -0.066]), 0.021, 0.017, 0.014, [0.42, 0.36, 0.3], { m: M.bone, k: 0.015 });
  }
}
function skull(e, J, o = {}) {
  const h = J[HEAD], s = o.s || 1, at = (x, y, z) => [h[0] + x * s, h[1] + y * s, h[2] + z * s], H = (a, b, rx, ry, cap, c, q) => e(HEAD, 'head', at(...a), at(...b), rx * s, ry * s, cap * s, c, q);
  H([0, -0.01, 0.055], [0, 0.055, 0.05], 0.088, 0.096, 0.062);                                     // cranium
  H([0, 0.05, 0], [0, 0.10, -0.015], 0.062, 0.06, 0.03, [0.92, 0.86, 0.84]);                        // face
  mirror((d) => { H([d * 0.05, 0.075, 0.005], [d * 0.062, 0.035, 0.0], 0.026, 0.02, 0.018); H([d * 0.012, 0.128, 0.052], [d * 0.055, 0.108, 0.058], 0.02, 0.017, 0.012, [0.7, 0.62, 0.6], { k: 0.018 }); });
  H([0, 0.035, -0.082], [0, 0.112, -0.098 - (o.gape || 0)], 0.052, 0.022, 0.018, [0.62, 0.52, 0.5], { k: 0.02 });       // the jaw hangs
  e(HEAD, 'head', at(0, 0.11, -0.052), at(0, 0.15, -0.056), 0.042 * s, 0.02 * s, 0.02, [0.25, 0.05, 0.04], { cut: true, k: 0.008 });
  for (let i = -2; i <= 2; i++) { H([i * 0.016, 0.134 - Math.abs(i) * 0.006, -0.03], [i * 0.016, 0.137 - Math.abs(i) * 0.006, -0.046], 0.0085, 0.0085, 0.008, [0.72, 0.62, 0.45], { m: M.bone, k: 0.002 }); }
  mirror((d) => { e(HEAD, 'head', at(d * 0.036, 0.125, 0.028), at(d * 0.037, 0.14, 0.028), 0.021 * s, 0.017 * s, 0.01, [0.1, 0.04, 0.03], { cut: true, k: 0.012 }); H([d * 0.036, 0.107, 0.028], [d * 0.036, 0.112, 0.028], 0.0165, 0.0155, 0.012, [1, 1, 1], { m: M.glow, k: 0.001 }); });
}
function torso(e, J, o) {
  const g = o.g, p = J[PELVIS], c = J[CHEST], cl = o.trousers, m = { m: M.cloth }, put = e; if (o.shirt) e = (b, z, a, q, rx, ry, cap, col, x) => put(b, z, a, q, rx * 1.05, ry * 1.05, cap, o.shirt, { ...x, m: M.cloth });
  e(PELVIS, 'body', add(p, [-0.05, -0.01, -0.01]), add(p, [0.05, -0.01, -0.01]), 0.1 * o.leg, 0.1, 0.07 * g, cl || [0.8, 0.72, 0.7], cl ? m : {});
  e(PELVIS, 'body', add(p, [0, 0.01, 0.05]), mix3(p, c, 0.55), 0.118 * (o.waist || g), 0.09 * (o.waist || g), 0.05, [0.82, 0.74, 0.72]);
  e(CHEST, 'body', mix3(p, c, 0.52), add(c, [0, 0, 0.05]), 0.168 * g, 0.132 * g, 0.075);
  mirror((d) => {
    e(CHEST, 'body', add(c, [d * 0.05 * g, 0.095 * g, 0.03]), add(c, [d * 0.12 * g, 0.075 * g, 0.05]), 0.045 * g, 0.062 * g, 0.035, [1.08, 1, 0.97]);
    e(CHEST, 'body', add(c, [d * 0.04, -0.01, 0.17]), mix3(add(c, [d * 0.1, -0.01, 0.13]), J[d < 0 ? SHL : SHR], 0.75), 0.052 * g, 0.048 * g, 0.03);
    e(CHEST, 'body', add(c, [d * 0.085 * g, -0.095 * g, -0.06]), add(c, [d * 0.11 * g, -0.09 * g, 0.09]), 0.062 * g, 0.042 * g, 0.035, [0.88, 0.8, 0.78]);
    if (o.ribs) for (let i = 0; i < 4; i++) { const z = -0.02 - i * 0.052, r = (0.166 - i * 0.012) * g; e(CHEST, 'body', add(c, [d * r * 0.35, 0.118 * g - i * 0.004, z - 0.012]), add(c, [d * r * 0.98, 0.02, z + 0.026]), 0.016, 0.0145, 0.02, [1.12, 1.02, 0.95], { k: 0.012 }); }
  });
  e(CHEST, 'body', add(c, [0, 0.03, 0.13]), mix3(c, J[HEAD], 0.86), 0.056 * (o.neck || 1), 0.058 * (o.neck || 1), 0.035, [0.85, 0.78, 0.75]);
}
// thorns along the spine
function thorns(e, J, n, l, r, back) { for (let i = 0; i < n; i++) { const t = i / (n - 1), a = add(mix3(add(J[PELVIS], [0, -0.09, 0.12]), add(J[CHEST], [0, back, 0.13]), t), [0, 0, 0]), k = 0.55 + 0.45 * Math.sin(t * Math.PI); e(CHEST, 'body', a, add(a, [0, -l * k, l * 0.45 * k]), r * k + 0.006, r * k + 0.006, 0.02, [0.5, 0.42, 0.33], { m: M.bone, k: 0.02 }); } }
const RAG = [0.105, 0.085, 0.068], IRON = [0.11, 0.1, 0.092];

const REST = {
  husk: [[0, 0, 0.93], [0, 0.1, 1.36], [0, 0.29, 1.6], [-0.2, 0.07, 1.47], [-0.41, 0.03, 1.27], [-0.6, 0.1, 1.09], [0.21, 0.07, 1.47], [0.46, 0.02, 1.23], [0.7, 0.1, 1.01], [-0.1, 0, 0.88], [-0.16, 0.05, 0.49], [-0.19, 0, 0.1], [0.1, 0, 0.88], [0.16, 0.05, 0.49], [0.19, 0, 0.1]],
  runner: [[0, 0, 0.9], [0, 0.16, 1.32], [0, 0.4, 1.47], [-0.19, 0.16, 1.41], [-0.43, 0.12, 1.2], [-0.72, 0.22, 0.95], [0.19, 0.16, 1.41], [0.43, 0.12, 1.2], [0.72, 0.22, 0.95], [-0.1, 0, 0.86], [-0.17, 0.1, 0.48], [-0.2, -0.02, 0.1], [0.1, 0, 0.86], [0.17, 0.1, 0.48], [0.2, -0.02, 0.1]],
  brute: [[0, 0, 0.88], [0, 0.1, 1.32], [0, 0.29, 1.53], [-0.31, 0.06, 1.46], [-0.55, 0.02, 1.22], [-0.78, 0.12, 0.98], [0.31, 0.06, 1.46], [0.55, 0.02, 1.22], [0.78, 0.12, 0.98], [-0.14, 0, 0.84], [-0.2, 0.05, 0.47], [-0.22, 0, 0.1], [0.14, 0, 0.84], [0.2, 0.05, 0.47], [0.22, 0, 0.1]],
  spitter: [[0, 0, 0.88], [0, 0.12, 1.28], [0, 0.35, 1.49], [-0.2, 0.09, 1.4], [-0.41, 0.05, 1.18], [-0.62, 0.13, 0.98], [0.2, 0.09, 1.4], [0.41, 0.05, 1.18], [0.62, 0.13, 0.98], [-0.12, 0, 0.83], [-0.19, 0.06, 0.47], [-0.21, 0, 0.1], [0.12, 0, 0.83], [0.19, 0.06, 0.47], [0.21, 0, 0.1]]
};
const BODY = {
  husk: sculpt(REST.husk, (e, J) => {
    const o = { g: 1, leg: 1, arms: [0.92, 1.28], ribs: true, waist: 0.86, trousers: RAG }; torso(e, J, o); limbs(e, J, o); skull(e, J); thorns(e, J, 5, 0.13, 0.021, -0.1);
    e(SHR, 'limb', add(J[SHR], [0.03, -0.03, 0.05]), add(J[SHR], [0.09, -0.08, 0.15]), 0.024, 0.024, 0.02, [0.5, 0.42, 0.33], { m: M.bone, k: 0.02 });
    e(CHEST, 'body', add(J[CHEST], [-0.12, -0.07, 0.12]), add(J[CHEST], [-0.05, -0.11, 0.1]), 0.075, 0.085, 0.05, [0.95, 0.75, 0.7]);                 // a growth on one shoulder
  }),
  runner: sculpt(REST.runner, (e, J) => {
    const o = { g: 0.86, leg: 0.88, arms: [0.95, 0.95], fore: 1.12, claw: 1.9, ribs: true, waist: 0.72, neck: 0.85 }; torso(e, J, o); limbs(e, J, o); skull(e, J, { s: 0.94, gape: 0.03 }); thorns(e, J, 7, 0.1, 0.017, -0.09);
    for (let i = 0; i < 3; i++) e(HEAD, 'head', add(J[HEAD], [0, -0.03 - i * 0.03, 0.125 - i * 0.035]), add(J[HEAD], [0, -0.12 - i * 0.03, 0.2 - i * 0.06]), 0.017, 0.017, 0.02, [0.5, 0.42, 0.33], { m: M.bone, k: 0.02 });
    e(PELVIS, 'body', add(J[PELVIS], [-0.09, 0, -0.03]), add(J[PELVIS], [0.09, 0, -0.03]), 0.105, 0.075, 0.03, RAG, { m: M.cloth });
  }),
  brute: sculpt(REST.brute, (e, J) => {
    const o = { g: 1.42, leg: 1.4, arms: [1.55, 1.65], waist: 1.35, neck: 1.7, trousers: [0.09, 0.075, 0.062] }, c = J[CHEST], iron = { m: M.metal, k: 0.006 }; torso(e, J, o); limbs(e, J, o); skull(e, J, { s: 1.05 });
    // scrap armour: only the head pays. The helmet ends over the eyes.
    const rust = [0.13, 0.085, 0.062], slab = { m: M.metal, k: 0.004, bag: true }; iron.k = 0.004;
    // x, z: middle; w, h: half width and height; y at the lower and the upper edge; r: how crooked it hangs
    const sheet = (bone, o, x, z, w, h, y0, y1, r, col) => { const cr = Math.cos(r), sr = Math.sin(r); e(bone, 'plate', add(o, [x + sr * h, y0, z - cr * h]), add(o, [x - sr * h, y1, z + cr * h]), w, 0.024, 0.01, col, { ...slab, side: [cr, 0, sr] }); for (const u of [-1, 1]) for (const v of [-1, 1]) e(bone, 'plate', add(o, [x + cr * u * w * 0.84 - sr * v * h * 0.78, (v < 0 ? y0 : y1) + 0.02, z + sr * u * w * 0.84 + cr * v * h * 0.78]), add(o, [x + cr * u * w * 0.84 - sr * v * h * 0.78, (v < 0 ? y0 : y1) + 0.03, z + sr * u * w * 0.84 + cr * v * h * 0.78]), 0.016, 0.016, 0.006, [0.2, 0.17, 0.14], iron); };
    sheet(CHEST, c, -0.085, -0.02, 0.165, 0.105, 0.205, 0.225, 0.09, IRON); sheet(CHEST, c, 0.125, -0.055, 0.125, 0.13, 0.19, 0.2, -0.12, rust); sheet(CHEST, c, 0.02, -0.245, 0.19, 0.075, 0.185, 0.2, -0.07, [0.1, 0.1, 0.085]); sheet(PELVIS, J[PELVIS], -0.01, -0.07, 0.115, 0.1, 0.15, 0.155, 0.1, IRON);
    mirror((d) => {
      const S = d < 0 ? SHL : SHR, E = d < 0 ? ELL : ELR, H = d < 0 ? HAL : HAR, N = d < 0 ? KNL : KNR, s = J[S], u = mix3(J[E], J[H], 0.22), v = mix3(J[E], J[H], 0.8), F = d < 0 ? FTL : FTR;
      e(S, 'plate', add(s, [-d * 0.07, 0, 0.115]), add(s, [d * 0.1, 0, 0.075]), 0.14, 0.022, 0.02, d < 0 ? rust : IRON, slab); e(S, 'plate', add(s, [d * 0.1, 0, 0.06]), add(s, [d * 0.19, 0, -0.06]), 0.125, 0.02, 0.02, IRON, slab); for (const y of [-0.07, 0.05]) e(S, 'plate', add(s, [d * 0.06, y, 0.1]), add(s, [d * 0.1, y, 0.21]), 0.019, 0.019, 0.02, rust, iron);
      e(E, 'plate', add(u, [0, -0.075, 0.03]), add(v, [0, -0.07, 0.03]), 0.075, 0.018, 0.0, rust, { ...slab, side: [1, 0, 1] }); e(N, 'plate', add(J[N], [0, 0.09, 0.08]), add(J[N], [0, 0.09, -0.06]), 0.075, 0.02, 0.01, IRON, slab); e(N, 'plate', add(mix3(J[N], J[F], 0.35), [0, 0.075, 0]), add(mix3(J[N], J[F], 0.85), [0, 0.06, 0]), 0.055, 0.016, 0.0, rust, slab);
    });
    e(HEAD, 'head', add(J[HEAD], [0, -0.03, 0.095]), add(J[HEAD], [0, 0.05, 0.095]), 0.112, 0.062, 0.055, [0.2, 0.12, 0.085], iron); e(HEAD, 'head', add(J[HEAD], [-0.07, 0.115, 0.078]), add(J[HEAD], [0.07, 0.115, 0.078]), 0.028, 0.014, 0.012, IRON, slab); e(HEAD, 'head', add(J[HEAD], [0, 0.03, 0.155]), add(J[HEAD], [0, -0.09, 0.15]), 0.012, 0.02, 0.01, IRON, slab);
    e(CHEST, 'body', add(c, [-0.2, 0.13, 0.13]), add(c, [0.18, 0.15, -0.24]), 0.03, 0.03, 0.02, [0.07, 0.05, 0.04], { m: M.cloth, k: 0.01 });
  }),
  spitter: sculpt(REST.spitter, (e, J) => {
    const o = { g: 1.1, leg: 1.12, arms: [0.95, 1.1], waist: 1.35, neck: 1.2 }, c = J[CHEST], p = J[PELVIS], h = J[HEAD]; torso(e, J, o); limbs(e, J, o); skull(e, J, { gape: 0.05 });
    e(PELVIS, 'body', add(p, [0, 0.09, 0.08]), add(p, [0, 0.12, 0.22]), 0.15, 0.12, 0.05, [1.15, 1.1, 0.85]);
    // the sac on its back bursts; a gullet leads from it to the mouth
    const s = { m: M.sac, k: 0.02 }; e(CHEST, 'sac', add(c, [0, -0.25, -0.1]), add(c, [0, -0.29, 0.12]), 0.225, 0.2, 0.09, [0.13, 0.22, 0.035], s); e(CHEST, 'sac', add(c, [-0.1, -0.24, 0.17]), add(c, [-0.07, -0.26, 0.2]), 0.11, 0.11, 0.08, [0.17, 0.25, 0.04], s); e(CHEST, 'sac', add(c, [0.12, -0.2, -0.17]), add(c, [0.12, -0.22, -0.15]), 0.1, 0.1, 0.07, [0.11, 0.2, 0.03], s);
    const hose = [add(c, [0.09, -0.2, 0.16]), add(c, [0.16, -0.04, 0.24]), add(c, [0.13, 0.12, 0.2]), add(h, [0.05, 0.05, -0.08])]; for (let i = 0; i < 3; i++) e(i === 2 ? HEAD : CHEST, 'body', hose[i], hose[i + 1], 0.034, 0.034, 0.03, [0.7, 0.85, 0.35], { k: 0.02 });
    for (const [x, y, z, r] of [[-0.12, 0.13, 0.03, 0.03], [0.1, 0.15, -0.08, 0.036], [-0.05, 0.16, -0.16, 0.03], [0.15, 0.06, 0.08, 0.028]]) e(CHEST, 'body', add(c, [x, y, z]), add(c, [x, y + 0.01, z]), r, r, r * 0.8, [0.2, 0.27, 0.05], { m: M.sac, k: 0.012 });
  }),
  biker: sculpt(REST.husk, (e, J) => {
    const lea = [0.062, 0.05, 0.045], o = { g: 1, leg: 1.02, arms: [1.06, 1.06], waist: 0.95, trousers: [0.075, 0.065, 0.06], sleeve: lea, shirt: lea }, c = J[CHEST], q = { m: M.cloth, k: 0.02 }; torso(e, J, o); limbs(e, J, o); skull(e, J);
    e(CHEST, 'body', mix3(J[PELVIS], c, 0.3), add(c, [0, -0.005, 0.08]), 0.192, 0.158, 0.06, lea, q); e(CHEST, 'body', add(c, [-0.09, 0.03, 0.17]), add(c, [0.09, 0.03, 0.17]), 0.075, 0.05, 0.05, [0.2, 0.055, 0.03], q);
    e(CHEST, 'body', add(c, [0.02, -0.1, 0.16]), add(c, [0.09, -0.42, 0.13]), 0.06, 0.024, 0.04, [0.2, 0.055, 0.03], q);                       // scarf in the wind
    e(HEAD, 'head', add(J[HEAD], [0, -0.03, 0.085]), add(J[HEAD], [0, 0.045, 0.09]), 0.102, 0.075, 0.055, [0.1, 0.09, 0.085], { m: M.metal, k: 0.006 }); for (let i = 0; i < 4; i++) e(HEAD, 'head', add(J[HEAD], [0, 0.05 - i * 0.045, 0.155 - i * 0.008]), add(J[HEAD], [0, 0.02 - i * 0.045, 0.23 - i * 0.012]), 0.013, 0.02, 0.015, [0.34, 0.07, 0.03], { m: M.cloth, k: 0.01 });
  }),
  // the sniper: hooded, with a pack and a cloak. Zones are not needed, nobody shoots back at him.
  sniper: sculpt([[0, 0, 0.93], [0, 0.05, 1.33], [0, 0.1, 1.58], [-0.19, 0.03, 1.43], [-0.4, 0.0, 1.25], [-0.6, 0.06, 1.08], [0.19, 0.03, 1.43], [0.4, 0.0, 1.25], [0.6, 0.06, 1.08], [-0.1, 0, 0.9], [-0.15, 0.04, 0.5], [-0.17, 0, 0.1], [0.1, 0, 0.9], [0.15, 0.04, 0.5], [0.17, 0, 0.1]], (e, J) => {
    const coat = [0.115, 0.1, 0.072], coat2 = [0.09, 0.078, 0.058], pants = [0.085, 0.074, 0.06], leather = [0.075, 0.05, 0.033], red = [0.3, 0.062, 0.03], q = { m: M.cloth }, l = { m: M.rubber, k: 0.012 }, c = J[CHEST], p = J[PELVIS], h = J[HEAD];
    e(PELVIS, 'x', add(p, [-0.05, 0, 0]), add(p, [0.05, 0, 0]), 0.115, 0.11, 0.09, pants, q); e(CHEST, 'x', add(p, [0, 0.005, 0.1]), add(c, [0, 0, 0.04]), 0.165, 0.128, 0.08, coat, q); mirror((d) => e(CHEST, 'x', add(c, [d * 0.05, 0, 0.12]), add(c, [d * 0.15, -0.01, 0.1]), 0.09, 0.062, 0.035, coat, q));
    e(PELVIS, 'x', add(p, [-0.09, 0.0, 0.1]), add(p, [0.09, 0.0, 0.1]), 0.135, 0.026, 0.07, leather, l); mirror((d) => { e(PELVIS, 'x', add(p, [d * 0.16, 0.05, 0.055]), add(p, [d * 0.165, -0.02, 0.055]), 0.035, 0.055, 0.02, leather, l); e(PELVIS, 'x', add(p, [d * 0.07, -0.13, 0.05]), add(p, [d * 0.1, -0.12, 0.05]), 0.03, 0.05, 0.03, leather, l); });
    // skirt of the coat, front open
    mirror((d) => { e(d < 0 ? HIL : HIR, 'x', add(p, [d * 0.1, -0.05, 0.04]), add(p, [d * 0.155, -0.09, -0.36]), 0.095, 0.052, 0.04, coat2, q); e(d < 0 ? HIL : HIR, 'x', add(p, [d * 0.15, 0.02, 0.03]), add(p, [d * 0.19, 0.01, -0.3]), 0.045, 0.085, 0.04, coat, q); });
    for (const [S, E, H, d] of [[SHL, ELL, HAL, -1], [SHR, ELR, HAR, 1]]) {
      const s = J[S], w = J[E], a = J[H], u = norm(sub(a, w)); e(S, 'x', add(s, [d * -0.02, 0, 0.005]), mix3(s, w, 0.4), 0.082, 0.078, 0.035, coat, q); e(S, 'x', mix3(s, w, 0.2), w, 0.062, 0.064, 0.035, coat, q); e(E, 'x', w, mix3(w, a, 0.72), 0.059, 0.056, 0.035, coat, q); e(E, 'x', mix3(w, a, 0.62), mix3(w, a, 0.82), 0.05, 0.048, 0.015, leather, l);
      e(H, 'x', add(a, u, -0.02), add(a, u, 0.06), 0.043, 0.032, 0.02, leather, l); for (let i = 0; i < 4; i++) { const r = add(add(a, u, 0.066), [0, -0.03 + i * 0.02, 0.006]), t = add(add(r, u, 0.036), [0, 0, -0.016]); e(H, 'x', r, t, 0.0125, 0.0125, 0.01, leather, { ...l, k: 0.004 }); e(H, 'x', t, add(add(t, u, 0.006), [0, 0, -0.034]), 0.0115, 0.0115, 0.009, [0.05, 0.034, 0.023], { ...l, k: 0.004 }); } e(H, 'x', add(add(a, u, 0.02), [0, 0.035, 0]), add(add(a, u, 0.07), [0, 0.05, 0]), 0.015, 0.015, 0.014, leather, l);
    }
    for (const [H, K, F, d] of [[HIL, KNL, FTL, -1], [HIR, KNR, FTR, 1]]) {
      const a = J[H], k = J[K], f = J[F]; e(H, 'x', a, mix3(a, k, 0.7), 0.092, 0.098, 0.05, pants, q); e(H, 'x', mix3(a, k, 0.5), k, 0.07, 0.075, 0.04, pants, q); e(K, 'x', k, mix3(k, f, 0.5), 0.066, 0.072, 0.04, pants, q); e(K, 'x', add(k, [0, 0.055, 0.045]), add(k, [0, 0.055, -0.05]), 0.055, 0.026, 0.02, leather, l);
      e(K, 'x', mix3(k, f, 0.42), add(f, [0, 0, 0.0]), 0.061, 0.065, 0.03, [0.06, 0.042, 0.03], l); e(K, 'x', mix3(k, f, 0.4), mix3(k, f, 0.45), 0.069, 0.072, 0.022, leather, l); e(F, 'x', add(f, [0, -0.04, -0.045]), add(f, [d * 0.012, 0.13, -0.052]), 0.052, 0.043, 0.035, [0.06, 0.042, 0.03], l); e(F, 'x', add(f, [0, -0.05, -0.085]), add(f, [d * 0.012, 0.145, -0.085]), 0.055, 0.014, 0.03, [0.025, 0.022, 0.02], l);
    }
    // scarf, hood with an open front, goggles pushed up, a hand's breadth of face
    e(CHEST, 'x', add(c, [-0.055, 0.02, 0.165]), add(c, [0.055, 0.02, 0.165]), 0.098, 0.048, 0.055, red, q); e(CHEST, 'x', add(c, [-0.05, 0.1, 0.15]), add(c, [0.05, 0.1, 0.14]), 0.045, 0.05, 0.04, red, q); e(CHEST, 'x', add(c, [-0.09, -0.12, 0.17]), add(c, [-0.13, -0.17, -0.06]), 0.05, 0.022, 0.03, red, q);
    e(HEAD, 'x', add(h, [0, 0, 0.06]), add(h, [0, 0.03, 0.04]), 0.112, 0.126, 0.095, coat2, q); e(HEAD, 'x', add(h, [0, -0.06, 0.03]), add(h, [0, -0.1, -0.04]), 0.075, 0.07, 0.05, coat2, q); e(HEAD, 'x', add(h, [0, 0.12, 0.1]), add(h, [0, 0.13, 0.02]), 0.083, 0.06, 0.05, [0, 0, 0], { cut: true, k: 0.02 }); e(HEAD, 'x', add(h, [0, 0.055, 0.06]), add(h, [0, 0.075, 0.0]), 0.074, 0.06, 0.045, [0.34, 0.22, 0.155]);
    mirror((d) => e(HEAD, 'x', add(h, [d * 0.035, 0.105, 0.115]), add(h, [d * 0.035, 0.125, 0.112]), 0.031, 0.026, 0.012, [0.1, 0.07, 0.04], { m: M.glass, k: 0.004 }));
    // the straps of the pack, torn strips over hood and shoulders that break the outline, a knife and a roll of bandage
    mirror((d) => { e(CHEST, 'x', add(c, [d * 0.115, 0.055, 0.185]), add(c, [d * 0.12, 0.125, -0.04]), 0.028, 0.014, 0.02, leather, { ...l, k: 0.004 }); e(CHEST, 'x', add(c, [d * 0.115, -0.09, 0.17]), add(c, [d * 0.115, 0.05, 0.2]), 0.028, 0.014, 0.02, leather, { ...l, k: 0.004 }); });
    const R = mulberry(23), rr = (x, y) => x + R() * (y - x), rag = [[0.135, 0.12, 0.08], [0.085, 0.085, 0.055], [0.15, 0.115, 0.07]], strip = (bone, a, b, w) => e(bone, 'x', a, b, w, 0.011, 0.012, rag[(R() * 3) | 0], { m: M.cloth, k: 0.008, side: [1, 0.2, 0] });
    for (let i = 0; i < 9; i++) { const g = (i / 8 - 0.5) * 2.5, r = 0.122, a = add(h, [Math.sin(g) * r, -Math.cos(g) * r + 0.01, rr(-0.01, 0.07)]); strip(HEAD, a, add(a, [Math.sin(g) * 0.035, -Math.cos(g) * 0.03, -rr(0.07, 0.14)]), rr(0.014, 0.024)); }
    mirror((d) => { const s = J[d < 0 ? SHL : SHR]; for (let i = 0; i < 6; i++) { const y = -0.075 + i * 0.03, a = add(s, [d * rr(-0.01, 0.05), y, 0.075 - Math.abs(y) * 0.4]); strip(d < 0 ? SHL : SHR, a, add(a, [d * rr(0.06, 0.09), y * 0.5, -rr(0.09, 0.16)]), rr(0.014, 0.023)); } });
    e(HIL, 'x', add(p, [-0.215, 0.03, -0.02]), add(p, [-0.225, 0.02, -0.2]), 0.018, 0.03, 0.012, leather, { ...l, k: 0.004 }); e(HIL, 'x', add(p, [-0.213, 0.032, 0.0]), add(p, [-0.21, 0.035, 0.07]), 0.013, 0.018, 0.01, [0.05, 0.05, 0.048], { m: M.metal, k: 0.003 });
    for (const z of [0.42, 0.62]) e(SHL, 'x', add(mix3(J[SHL], J[ELL], z), [0, 0.0, 0.0]), add(mix3(J[SHL], J[ELL], z + 0.1), [0, 0, 0]), 0.071, 0.073, 0.0, [0.21, 0.185, 0.14], { m: M.cloth, k: 0.003 });
    // pack, bedroll, canteen
    e(CHEST, 'x', add(c, [0, -0.2, -0.2]), add(c, [0, -0.2, 0.06]), 0.155, 0.1, 0.05, [0.13, 0.095, 0.058], { m: M.cloth, k: 0.012, bag: true }); e(CHEST, 'x', add(c, [0, -0.215, 0.05]), add(c, [0, -0.215, 0.09]), 0.162, 0.112, 0.022, [0.1, 0.072, 0.045], { m: M.cloth, k: 0.01, bag: true }); e(CHEST, 'x', add(c, [-0.17, -0.2, 0.16]), add(c, [0.17, -0.2, 0.16]), 0.068, 0.068, 0.02, [0.11, 0.11, 0.085], { m: M.cloth, k: 0.008, bag: true });
    for (const x of [-0.11, 0.11]) { e(CHEST, 'x', add(c, [x, -0.2, 0.16]), add(c, [x + 0.012, -0.2, 0.16]), 0.074, 0.074, 0.006, leather, { m: M.rubber, k: 0.002, bag: true }); e(CHEST, 'x', add(c, [x * 0.8, -0.312, -0.2]), add(c, [x * 0.8, -0.312, 0.05]), 0.013, 0.012, 0.01, leather, l); }
    e(CHEST, 'x', add(c, [0, -0.32, -0.17]), add(c, [0, -0.32, -0.07]), 0.095, 0.04, 0.02, [0.115, 0.083, 0.05], { m: M.cloth, k: 0.01, bag: true }); e(CHEST, 'x', add(c, [0.2, -0.17, -0.22]), add(c, [0.2, -0.17, -0.08]), 0.05, 0.05, 0.02, [0.1, 0.105, 0.09], { m: M.metal, k: 0.006, bag: true });
  })
};
// the lumps of one body in the pose of its bone frames, into arr from index 0
function bodyLumps(body, F, s, arr) {
  let n = 0; for (const p of body.solid) putLump(arr, n++, frameAt(F, p.bone, ...p.la), frameAt(F, p.bone, ...p.lb), p.rx * s, p.ry * s, p.cap * s, frameDir(F, p.bone, ...p.ls), p.col, 0, [0, 0, 0], 0);
  return n;
}

// ============================================================
// Rigs: hard parts in rigid groups
// ============================================================
// part: box {c, h} or cylinder {c, r, r2, l} along its own y; rot = turns around x, y, z in this order
function rig(names, fn) {
  const parts = [], id = (g) => names.indexOf(g);
  const place = (o) => { const [a, b, c] = o.rot || [0, 0, 0], ca = Math.cos(a), sa = Math.sin(a), cb = Math.cos(b), sb = Math.sin(b), cc = Math.cos(c), sc = Math.sin(c); return Float32Array.from([cb * cc, cb * sc, -sb, sa * sb * cc - ca * sc, sa * sb * sc + ca * cc, sa * cb, ca * sb * cc + sa * sc, ca * sb * sc - sa * cc, ca * cb, ...o.c]); };
  const box = (g, zone, c, h, col, o = {}) => parts.push({ g: id(g), zone, c, h, col, mat: o.m === undefined ? M.metal : o.m, bevel: o.bevel === undefined ? Math.min(0.03, Math.min(...h) * 0.35) : o.bevel, top: o.top, F: place({ c, rot: o.rot }) });
  const cyl = (g, zone, c, r, l, col, o = {}) => parts.push({ g: id(g), zone, c, r, r2: o.r2 === undefined ? r : o.r2, l, col, n: o.n || 14, tube: o.tube || 0, mat: o.m === undefined ? M.metal : o.m, bevel: o.bevel === undefined ? Math.min(0.02, r * 0.2, l * 0.4) : o.bevel, F: place({ c, rot: o.rot || (o.ax === 'x' ? [0, 0, -Math.PI / 2] : o.ax === 'z' ? [Math.PI / 2, 0, 0] : null) }) });
  fn(box, cyl); let R = 0; for (const p of parts) R = Math.max(R, len(p.c) + (p.h ? len(p.h) : Math.hypot(p.r, p.l)));
  return { names, n: names.length, parts, R };
}
// first part on the segment p + d*t: {t, zone, n}. F holds one frame per group, without scale.
function rigHit(R, F, p, d) {
  let best = 2, who = null, nn = null;
  for (let g = 0; g < R.n; g++) {
    const P = intoFrame(F, g, p), D = intoFrame(F, g, d, 0);
    for (const q of R.parts) {
      if (q.g !== g || !q.zone) continue; const a = intoFrame(q.F, 0, P), b = intoFrame(q.F, 0, D), h = q.h || [Math.max(q.r, q.r2), q.l, Math.max(q.r, q.r2)]; let lo = 0, hi = 1, n = null;
      for (let k = 0; k < 3 && lo <= hi; k++) {
        if (q.r && k !== 1) continue;                          // a cylinder has caps along y and a round side
        if (Math.abs(b[k]) < 1e-9) { if (Math.abs(a[k]) > h[k]) hi = -1; continue; }
        let t0 = (-h[k] - a[k]) / b[k], t1 = (h[k] - a[k]) / b[k], s = -1; if (t0 > t1) { const t = t0; t0 = t1; t1 = t; s = 1; } if (t0 > lo) { lo = t0; n = [0, 0, 0]; n[k] = s; } hi = Math.min(hi, t1);
      }
      if (q.r && lo <= hi) { const A = b[0] * b[0] + b[2] * b[2], B = a[0] * b[0] + a[2] * b[2], C = a[0] * a[0] + a[2] * a[2] - h[0] * h[0]; if (A < 1e-12) { if (C > 0) hi = -1; } else { const E = B * B - A * C; if (E < 0) hi = -1; else { const s = Math.sqrt(E), t0 = (-B - s) / A; if (t0 > lo) { lo = t0; n = norm([a[0] + b[0] * t0, 0, a[2] + b[2] * t0]); } hi = Math.min(hi, (-B + s) / A); } } }
      if (lo <= hi && lo < best) { best = lo; who = q; nn = n; }
    }
  }
  if (!who) return null; const n = nn ? frameDir(F, who.g, ...frameDir(who.F, 0, ...nn)) : norm([-d[0], -d[1], -d[2]]); return { t: best, zone: who.zone, n };
}

const STEEL = [0.07, 0.066, 0.064], WOOD = [0.2, 0.105, 0.05], OLIVE = [0.105, 0.105, 0.062], RUST = [0.2, 0.1, 0.06], TIRE = [0.035, 0.032, 0.03], BRASS = [0.42, 0.27, 0.09];
const RIGS = {
  // y runs along the barrel, the origin lies at the shoulder
  rifle: rig(['body', 'bolt', 'mag', 'pod', 'spent'], (box, cyl) => {
    const w = { m: M.wood }; box('body', '', [0, -0.09, -0.045], [0.019, 0.1, 0.052], WOOD, { ...w, bevel: 0.014, rot: [0.06, 0, 0] }); box('body', '', [0, -0.195, -0.052], [0.021, 0.012, 0.06], TIRE, { m: M.rubber, bevel: 0.006 }); box('body', '', [0, -0.07, 0.022], [0.014, 0.06, 0.014], [0.12, 0.09, 0.06], { m: M.cloth, bevel: 0.008 });
    box('body', '', [0, 0.08, -0.03], [0.016, 0.09, 0.03], WOOD, { ...w, rot: [-0.05, 0, 0] }); box('body', '', [0, 0.115, -0.085], [0.0145, 0.023, 0.052], WOOD, { ...w, rot: [-0.35, 0, 0] }); box('body', '', [0, 0.56, -0.018], [0.021, 0.26, 0.024], WOOD, { ...w, bevel: 0.012 });
    box('body', '', [0, 0.3, 0.008], [0.02, 0.17, 0.024], STEEL, { bevel: 0.009 }); box('body', '', [0, 0.205, -0.075], [0.004, 0.045, 0.003], STEEL); box('body', '', [0, 0.25, -0.055], [0.004, 0.003, 0.02], STEEL); box('body', '', [0, 0.2, -0.045], [0.003, 0.004, 0.014], STEEL);
    cyl('body', '', [0, 0.95, 0.014], 0.0135, 0.5, STEEL, { r2: 0.011 }); cyl('body', '', [0, 0.52, 0.014], 0.019, 0.07, STEEL, { r2: 0.0135 }); cyl('body', '', [0, 1.5, 0.014], 0.021, 0.075, STEEL); for (const y of [1.46, 1.5, 1.54]) box('body', '', [0, y, 0.014], [0.0235, 0.008, 0.008], [0.03, 0.028, 0.026]);
    // scope: tube, bells, turrets, rings, rail
    box('body', '', [0, 0.3, 0.037], [0.011, 0.15, 0.006], STEEL); cyl('body', '', [0, 0.27, 0.083], 0.0165, 0.17, STEEL); cyl('body', '', [0, 0.475, 0.083], 0.0165, 0.045, STEEL, { r2: 0.03, bevel: 0 }); cyl('body', '', [0, 0.55, 0.083], 0.031, 0.035, STEEL); cyl('body', '', [0, 0.582, 0.083], 0.026, 0.005, [0.1, 0.16, 0.2], { m: M.glass }); cyl('body', '', [0, 0.09, 0.083], 0.025, 0.035, STEEL); cyl('body', '', [0, 0.053, 0.083], 0.0205, 0.004, [0.1, 0.16, 0.2], { m: M.glass });
    cyl('body', '', [0, 0.29, 0.112], 0.013, 0.013, STEEL, { ax: 'z' }); cyl('body', '', [0.028, 0.29, 0.083], 0.013, 0.012, STEEL, { ax: 'x' }); for (const y of [0.18, 0.4]) box('body', '', [0, y, 0.062], [0.018, 0.011, 0.026], STEEL);
    // rail, brake, cheek rest wrapped in cloth, spare rounds on the stock, sling, screws, guard
    for (let i = 0; i < 11; i++) box('body', '', [0, 0.17 + i * 0.026, 0.044], [0.0125, 0.0065, 0.003], [0.05, 0.047, 0.045], { bevel: 0.001 }); for (const y of [1.475, 1.505, 1.535]) box('body', '', [0, y, 0.014], [0.0225, 0.006, 0.0105], [0.008, 0.007, 0.007], { bevel: 0 });
    box('body', '', [0, -0.07, 0.036], [0.0165, 0.062, 0.012], [0.15, 0.12, 0.08], { m: M.cloth, bevel: 0.007 }); for (const y of [-0.12, -0.075, -0.03]) box('body', '', [0, y, 0.005], [0.0215, 0.007, 0.046], [0.085, 0.07, 0.048], { m: M.cloth, bevel: 0.004 });
    for (let i = 0; i < 4; i++) { cyl('body', '', [0.0265, -0.13 + i * 0.021, -0.045], 0.0062, 0.024, BRASS, { ax: 'z', n: 8 }); cyl('body', '', [0.0265, -0.13 + i * 0.021, -0.013], 0.0045, 0.01, [0.3, 0.13, 0.07], { rot: [-Math.PI / 2, 0, 0], n: 8, r2: 0.001, bevel: 0 }); } box('body', '', [0.026, -0.099, -0.05], [0.0075, 0.043, 0.008], [0.06, 0.042, 0.028], { m: M.rubber, bevel: 0.003 });
    for (let i = 0; i < 9; i++) { const t = (i + 0.5) / 9, y = lerp(-0.12, 0.74, t), z = -0.07 - Math.sin(t * Math.PI) * 0.105 + t * 0.03, sl = (-Math.cos(t * Math.PI) * 0.105 * Math.PI + 0.03) / 0.86; box('body', '', [-0.006 - Math.sin(t * Math.PI) * 0.02, y, z], [0.0022, 0.051, 0.0125], [0.075, 0.066, 0.042], { m: M.cloth, bevel: 0, rot: [Math.atan(sl), 0, 0] }); }
    for (const y of [0.36, 0.5, 0.64, 0.76]) mirror((d) => cyl('body', '', [d * 0.0205, y, -0.02], 0.0045, 0.0022, STEEL, { ax: 'x', n: 8 })); box('body', '', [0.0205, 0.24, 0.012], [0.0015, 0.05, 0.009], [0.018, 0.017, 0.016], { bevel: 0 }); box('body', '', [0, 0.79, -0.016], [0.0225, 0.016, 0.027], STEEL, { bevel: 0.006 });
    mirror((d) => { cyl('pod', '', [d * 0.05, 0, -0.1], 0.0065, 0.1, STEEL, { rot: [Math.PI / 2, d * 0.42, 0] }); box('pod', '', [d * 0.09, 0, -0.195], [0.012, 0.016, 0.005], TIRE); }); box('body', '', [0, 0.82, -0.014], [0.018, 0.02, 0.013], STEEL);
    cyl('body', '', [0, 0.72, 0.012], 0.019, 0.045, [0.24, 0.05, 0.028], { m: M.cloth }); box('body', '', [-0.018, 0.7, -0.03], [0.004, 0.02, 0.04], [0.24, 0.05, 0.028], { m: M.cloth, rot: [0.2, 0.2, 0] });
    cyl('bolt', '', [0, 0.2, 0.016], 0.0095, 0.07, [0.2, 0.19, 0.18]); cyl('bolt', '', [0.032, 0.185, 0.006], 0.005, 0.026, [0.2, 0.19, 0.18], { rot: [0, 0.5, -Math.PI / 2] }); cyl('bolt', '', [0.058, 0.185, -0.008], 0.0105, 0.01, [0.2, 0.19, 0.18], { rot: [0, 0.5, -Math.PI / 2] });
    for (const g of ['mag', 'spent']) box(g, '', [0, 0.33, -0.05], [0.0125, 0.034, 0.045], STEEL, { rot: [0.08, 0, 0] });
  }),
  launcher: rig(['body', 'round'], (box, cyl) => {
    cyl('body', '', [0, 0.12, 0], 0.044, 0.52, OLIVE, { n: 18 }); cyl('body', '', [0, -0.47, 0], 0.075, 0.09, OLIVE, { r2: 0.046, bevel: 0, n: 18 }); cyl('body', '', [0, -0.565, 0], 0.079, 0.012, STEEL, { n: 18 }); cyl('body', '', [0, 0.12, 0], 0.052, 0.14, WOOD, { m: M.wood, n: 18 }); cyl('body', '', [0, 0.62, 0], 0.05, 0.02, STEEL, { n: 18 });
    box('body', '', [0, 0.2, -0.105], [0.015, 0.022, 0.06], WOOD, { m: M.wood, rot: [-0.25, 0, 0] }); box('body', '', [0, 0.4, -0.095], [0.015, 0.02, 0.055], WOOD, { m: M.wood }); box('body', '', [0, 0.26, -0.075], [0.005, 0.04, 0.004], STEEL);
    box('body', '', [-0.035, 0.24, 0.062], [0.012, 0.05, 0.022], STEEL); cyl('body', '', [-0.04, 0.26, 0.105], 0.026, 0.1, STEEL); cyl('body', '', [-0.04, 0.372, 0.105], 0.031, 0.02, STEEL); cyl('body', '', [-0.04, 0.394, 0.105], 0.026, 0.004, [0.1, 0.16, 0.2], { m: M.glass }); cyl('body', '', [-0.04, 0.155, 0.105], 0.03, 0.014, TIRE, { m: M.rubber });
    for (const y of [0.0, 0.24]) cyl('body', '', [0, y, 0], 0.0545, 0.008, STEEL, { n: 18 }); for (let i = 0; i < 5; i++) cyl('body', '', [0, -0.34 + i * 0.03, 0], 0.047 + (4 - i) * 0.0008, 0.0035, [0.075, 0.072, 0.045], { n: 18 }); for (let i = 0; i < 8; i++) { const t = (i + 0.5) / 8; box('body', '', [0.03, lerp(-0.3, 0.55, t), -0.05 - Math.sin(t * Math.PI) * 0.13], [0.0025, 0.058, 0.015], [0.09, 0.075, 0.05], { m: M.cloth, bevel: 0, rot: [Math.atan(-Math.cos(t * Math.PI) * 0.13 * Math.PI / 0.85), 0, 0] }); }
    box('body', '', [0, -0.1, 0.045], [0.02, 0.05, 0.004], [0.32, 0.2, 0.05]); cyl('body', '', [0, 0.52, 0], 0.0465, 0.015, [0.32, 0.2, 0.05], { n: 18 });
    cyl('round', '', [0, 0.72, 0], 0.03, 0.08, OLIVE, { r2: 0.062, bevel: 0, n: 16 }); cyl('round', '', [0, 0.83, 0], 0.062, 0.03, OLIVE, { n: 16 }); cyl('round', '', [0, 0.92, 0], 0.062, 0.06, [0.13, 0.12, 0.07], { r2: 0.014, bevel: 0, n: 16 }); cyl('round', '', [0, 0.99, 0], 0.012, 0.014, BRASS, { n: 10 });
  }),
  // the round in flight: nose along y
  rocket: rig(['body'], (box, cyl) => { cyl('body', '', [0, 0.1, 0], 0.055, 0.12, OLIVE, { r2: 0.075, bevel: 0 }); cyl('body', '', [0, 0.3, 0], 0.075, 0.09, [0.13, 0.12, 0.07], { r2: 0.012, bevel: 0 }); cyl('body', '', [0, -0.18, 0], 0.03, 0.2, STEEL); for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2; box('body', '', [Math.cos(a) * 0.07, -0.34, Math.sin(a) * 0.07], [0.06, 0.06, 0.004], STEEL, { rot: [0, -a, 0] }); } }),
  // tripod and gun; the origin of the gun is its pivot
  mg: rig(['stand', 'gun'], (box, cyl) => {
    for (const [x, y] of [[-0.42, -0.42], [0.42, -0.42], [0, 0.55]]) { const l = Math.hypot(x, y, 0.62) / 2, a = Math.atan2(x, y), t = Math.atan2(0.62, Math.hypot(x, y)); parts3(cyl, 'stand', [x / 2, y / 2, -0.39], 0.02, l, STEEL, a, t); box('stand', '', [x, y, -0.69], [0.05, 0.05, 0.014], STEEL); } cyl('stand', '', [0, 0, -0.08], 0.035, 0.07, STEEL, { ax: 'z' });
    box('gun', '', [0, 0.02, 0.05], [0.045, 0.25, 0.068], STEEL, { bevel: 0.01 }); box('gun', '', [0, 0.02, 0.124], [0.04, 0.2, 0.012], [0.085, 0.08, 0.075], { bevel: 0.006 }); box('gun', '', [0, -0.245, 0.05], [0.04, 0.014, 0.06], [0.085, 0.08, 0.075]);
    cyl('gun', '', [0, 0.58, 0.06], 0.036, 0.32, STEEL, { n: 16 }); for (let i = 0; i < 6; i++) for (const a of [0.5, 1.57, 2.64]) box('gun', '', [Math.cos(a) * 0.035, 0.33 + i * 0.1, 0.06 + Math.sin(a) * 0.035], [0.006, 0.03, 0.006], [0.018, 0.016, 0.015]); cyl('gun', '', [0, 1.05, 0.06], 0.0155, 0.22, STEEL); cyl('gun', '', [0, 1.29, 0.06], 0.026, 0.05, STEEL, { r2: 0.032 });
    mirror((d) => { cyl('gun', '', [d * 0.075, -0.3, 0.045], 0.0165, 0.055, [0.07, 0.045, 0.03], { m: M.wood, ax: 'z' }); box('gun', '', [d * 0.055, -0.27, 0.1], [0.03, 0.012, 0.01], STEEL); box('gun', '', [d * 0.055, -0.27, -0.012], [0.03, 0.012, 0.01], STEEL); }); box('gun', '', [0, -0.264, 0.06], [0.012, 0.008, 0.014], [0.16, 0.035, 0.02]); mirror((d) => { for (const z of [0.015, 0.09]) cyl('gun', '', [d * 0.026, -0.262, z], 0.006, 0.004, [0.12, 0.11, 0.1], { n: 8 }); box('gun', '', [d * 0.046, 0.05, 0.05], [0.003, 0.12, 0.012], [0.02, 0.018, 0.017]); });
    // hinge and latch of the cover, rivets, cocking handle, plate with the number, ribs on the grips, clamp of the barrel
    cyl('gun', '', [0, 0.215, 0.128], 0.009, 0.046, STEEL, { ax: 'x', n: 10 }); box('gun', '', [0, -0.17, 0.139], [0.016, 0.022, 0.005], STEEL, { bevel: 0.003 }); for (const x of [-0.026, 0, 0.026]) box('gun', '', [x, 0.07, 0.137], [0.0045, 0.1, 0.0025], [0.07, 0.066, 0.062], { bevel: 0.002 });
    mirror((d) => { for (const y of [-0.2, -0.1, 0.2, 0.25]) for (const z of [0.0, 0.1]) cyl('gun', '', [d * 0.0465, y, z], 0.0052, 0.0025, [0.12, 0.11, 0.1], { ax: 'x', n: 8 }); for (let i = -2; i <= 2; i++) cyl('gun', '', [d * 0.075, -0.3, 0.045 + i * 0.019], 0.0182, 0.004, [0.05, 0.033, 0.022], { m: M.wood, ax: 'z', n: 14 }); });
    cyl('gun', '', [0.07, -0.08, 0.02], 0.006, 0.03, STEEL, { ax: 'x', n: 8 }); cyl('gun', '', [0.108, -0.08, 0.02], 0.0125, 0.013, [0.03, 0.028, 0.026], { m: M.rubber, ax: 'x', n: 12 }); box('gun', '', [0, -0.2605, 0.0], [0.021, 0.0015, 0.0085], [0.32, 0.24, 0.1], { bevel: 0 }); cyl('gun', '', [0, 0.275, 0.06], 0.043, 0.02, [0.085, 0.08, 0.075], { n: 16 }); cyl('gun', '', [0, 0.885, 0.06], 0.04, 0.014, STEEL, { n: 16 });
    // sights: a ring at the back, a post at the front, both on the line of the eye
    mirror((d) => box('gun', '', [d * 0.02, -0.12, 0.165], [0.0035, 0.006, 0.03], STEEL)); box('gun', '', [0, -0.12, 0.14], [0.022, 0.008, 0.006], STEEL); box('gun', '', [0, 0.87, 0.135], [0.0028, 0.005, 0.045], STEEL); box('gun', '', [0, 0.87, 0.183], [0.0034, 0.004, 0.004], [1, 0.45, 0.12], { m: M.glow, bevel: 0 }); mirror((d) => box('gun', '', [d * 0.024, 0.87, 0.15], [0.0025, 0.005, 0.045], STEEL, { rot: [0, d * -0.12, 0] }));
    box('gun', '', [-0.15, 0.02, -0.06], [0.07, 0.13, 0.09], OLIVE, { bevel: 0.008 }); box('gun', '', [-0.15, 0.02, 0.034], [0.073, 0.133, 0.006], OLIVE); box('gun', '', [-0.224, 0.02, -0.05], [0.002, 0.06, 0.03], [0.34, 0.24, 0.08]);
  }),
  // one round of its belt with the link to the next; it moves by itself (BELT)
  cartridge: rig(['body'], (box, cyl) => { cyl('body', '', [0, 0.03, 0], 0.0082, 0.036, BRASS, { n: 10, bevel: 0.0015 }); cyl('body', '', [0, 0.082, 0], 0.0062, 0.018, [0.3, 0.13, 0.07], { n: 8, r2: 0.001, bevel: 0 }); box('body', '', [0.0095, 0.035, 0], [0.0045, 0.011, 0.0035], STEEL, { bevel: 0.001 }); cyl('body', '', [0, 0.035, 0], 0.0092, 0.011, STEEL, { n: 10, bevel: 0 }); }),
  // crates under the tripod and beside the sniper
  perch: rig(['body'], (box) => { const W = [0.13, 0.082, 0.046], b = (c, h, a = 0) => { box('body', '', c, h, W, { m: M.wood, rot: [0, 0, a], bevel: 0.012 }); for (const x of [-0.7, 0.7]) box('body', '', [c[0] + Math.cos(a) * h[0] * x, c[1] + Math.sin(a) * h[0] * x, c[2]], [0.035, h[1] + 0.012, h[2] + 0.012], [0.13, 0.08, 0.045], { m: M.wood, rot: [0, 0, a] }); }; b([-0.02, 0.02, 0.14], [0.6, 0.46, 0.14]); b([0.03, 0, 0.42], [0.55, 0.44, 0.14], 0.06); box('body', '', [0.78, -0.12, 0.1], [0.09, 0.17, 0.1], OLIVE, { rot: [0, 0, 0.4] }); box('body', '', [0.82, 0.1, 0.09], [0.08, 0.15, 0.09], OLIVE, { rot: [0, 0, -0.2] }); }),
  tank: rig(['hull', 'turret', 'gun'], (box, cyl) => {
    const A = [0.105, 0.092, 0.068], B = [0.125, 0.075, 0.05], D = [0.062, 0.055, 0.048], z = 'armor';
    box('hull', z, [0, 0, 0.92], [1.12, 2.7, 0.36], A, { bevel: 0.05 }); box('hull', z, [0, 2.62, 0.98], [1.1, 0.5, 0.07], A, { rot: [-0.62, 0, 0] }); box('hull', z, [0, 2.78, 0.66], [1.1, 0.36, 0.07], B, { rot: [0.75, 0, 0] }); box('hull', z, [0, -0.1, 1.33], [1.5, 2.35, 0.09], A, { bevel: 0.03 });
    mirror((d) => {
      box('hull', z, [d * 1.42, 0, 0.52], [0.27, 2.75, 0.44], TIRE, { m: M.tread, bevel: 0.2 }); box('hull', z, [d * 1.71, -0.2, 0.98], [0.035, 2.3, 0.3], B, { rot: [0, d * 0.06, 0] }); box('hull', z, [d * 1.74, 0.9, 0.95], [0.03, 0.55, 0.36], D, { rot: [0.03, d * 0.05, 0] });
      for (let i = 0; i < 5; i++) cyl('hull', z, [d * 1.69, -2 + i, 0.44], 0.34, 0.05, D, { ax: 'x', n: 18 }); for (const y of [-2.62, 2.62]) cyl('hull', z, [d * 1.42, y * 0.92, 0.56], 0.33, 0.25, D, { ax: 'x', n: 16 });
      box('hull', z, [d * 0.86, 2.95, 0.98], [0.08, 0.07, 0.08], [1, 0.62, 0.25], { m: M.glow }); cyl('hull', z, [d * 0.8, -2.85, 1.18], 0.09, 0.32, RUST, { rot: [0.5, 0, 0] });
      cyl('hull', 'fuel', [d * 0.75, -2.55, 1.66], 0.27, 0.42, [0.32, 0.07, 0.035], { ax: 'x', n: 16 });
      for (let i = 0; i < 3; i++) cyl('hull', z, [d * (0.35 + i * 0.36), 3.04, 0.72], 0.032, 0.2, D, { r2: 0.004, bevel: 0, n: 8, rot: [0.2, 0, 0] });
    });
    box('hull', 'vent', [0, 2.72, 1.2], [0.42, 0.05, 0.12], [1, 0.36, 0.08], { m: M.glow, bevel: 0 }); for (let i = -2; i <= 2; i++) box('hull', '', [i * 0.17, 2.79, 1.2], [0.025, 0.03, 0.15], D); box('hull', z, [0, 2.74, 1.36], [0.5, 0.1, 0.03], A); box('hull', z, [0, -2.3, 1.5], [0.8, 0.1, 0.08], D);
    box('turret', z, [0, -0.1, 0.32], [0.98, 1.12, 0.3], A, { bevel: 0.09 }); box('turret', z, [0, 0.86, 0.32], [0.62, 0.22, 0.24], B, { bevel: 0.05 }); mirror((d) => { box('turret', z, [d * 0.78, 0.55, 0.32], [0.06, 0.62, 0.28], D, { rot: [0, 0, d * 0.42] }); box('turret', z, [d * 1.06, -0.35, 0.34], [0.09, 0.45, 0.17], B); }); box('turret', z, [0, -1.38, 0.32], [0.7, 0.24, 0.2], D, { bevel: 0.02 });
    cyl('turret', z, [0.38, -0.25, 0.68], 0.29, 0.07, D, { ax: 'z', n: 18 }); cyl('turret', z, [0.38, -0.25, 0.76], 0.2, 0.04, B, { ax: 'z', n: 18 }); cyl('turret', '', [-0.7, -0.95, 1.25], 0.012, 0.75, D, { ax: 'z', n: 6 }); box('turret', '', [-0.7, -1.13, 1.82], [0.008, 0.18, 0.13], [0.3, 0.06, 0.03], { m: M.cloth });
    cyl('gun', z, [0, 0.15, 0], 0.17, 0.2, D); cyl('gun', z, [0, 1.5, 0], 0.095, 1.35, A, { r2: 0.08 }); cyl('gun', z, [0, 1.6, 0], 0.125, 0.2, D); cyl('gun', z, [0, 2.88, 0], 0.135, 0.17, D, { n: 12 }); cyl('gun', '', [0, 3.052, 0], 0.075, 0.004, [0.01, 0.01, 0.01], { m: M.rubber });
  }),
  bike: rig(['frame', 'fork', 'rear', 'front'], (box, cyl) => {
    const z = 'metal', R = [0.26, 0.06, 0.03];
    cyl('frame', z, [0, 0.02, 0.5], 0.05, 0.42, STEEL, { rot: [0.1, 0, 0] }); box('frame', z, [0, 0.05, 0.42], [0.13, 0.2, 0.16], [0.11, 0.1, 0.095], { bevel: 0.03 }); mirror((d) => { cyl('frame', z, [d * 0.14, 0.12, 0.52], 0.075, 0.1, [0.16, 0.15, 0.14], { rot: [0.6, d * 0.5, 0], n: 12 }); cyl('frame', z, [d * 0.19, -0.35, 0.36], 0.042, 0.48, RUST, { r2: 0.055, rot: [-0.08, 0, 0], n: 10 }); cyl('frame', z, [d * 0.1, -0.52, 0.42], 0.022, 0.34, STEEL, { rot: [0.25, 0, 0], n: 8 }); });
    box('frame', 'fuel', [0, 0.24, 0.78], [0.12, 0.25, 0.1], R, { bevel: 0.07 }); box('frame', z, [0, -0.28, 0.76], [0.13, 0.28, 0.045], TIRE, { m: M.rubber, bevel: 0.03 }); box('frame', z, [0, -0.72, 0.78], [0.09, 0.22, 0.02], R, { rot: [0.3, 0, 0] }); mirror((d) => { cyl('frame', z, [d * 0.24, -0.62, 0.66], 0.012, 0.3, RUST, { rot: [0.5, 0, d * -0.15], r2: 0.002, bevel: 0, n: 6 }); });
    mirror((d) => { cyl('fork', z, [d * 0.085, 0.13, -0.27], 0.022, 0.42, STEEL, { rot: [-1.24, 0, 0], n: 8 }); cyl('fork', z, [d * 0.22, -0.05, 0.22], 0.018, 0.17, STEEL, { ax: 'x', n: 8 }); cyl('fork', z, [d * 0.35, -0.07, 0.22], 0.024, 0.06, TIRE, { ax: 'x', m: M.rubber, n: 8 }); }); cyl('fork', z, [0, 0.16, 0.08], 0.1, 0.05, STEEL, { r2: 0.085 }); cyl('fork', z, [0, 0.215, 0.08], 0.078, 0.008, [1, 0.72, 0.36], { m: M.glow }); box('fork', z, [0, 0.27, -0.21], [0.07, 0.24, 0.012], R, { rot: [-0.25, 0, 0] });
    for (const g of ['rear', 'front']) { cyl(g, z, [0, 0, 0], 0.35, 0.075, TIRE, { ax: 'x', n: 22, m: M.rubber, bevel: 0.05 }); cyl(g, z, [0, 0, 0], 0.23, 0.079, [0.13, 0.12, 0.11], { ax: 'x', n: 18, bevel: 0.01 }); for (let i = 0; i < 5; i++) { const a = i * TAU / 5; box(g, '', [0, Math.cos(a) * 0.14, Math.sin(a) * 0.14], [0.082, 0.07, 0.016], [0.05, 0.045, 0.04], { rot: [a, 0, 0] }); } }
  }),
  crate: rig(['body'], (box, cyl) => {
    box('body', 'crate', [0, 0, 0], [0.62, 0.62, 0.56], [0.3, 0.19, 0.1], { m: M.wood, bevel: 0.02 });
    for (const x of [-1, 1]) for (const y of [-1, 1]) box('body', 'crate', [x * 0.6, y * 0.6, 0], [0.07, 0.07, 0.6], [0.12, 0.11, 0.1]); for (const s of [-1, 1]) for (const z of [-1, 1]) { box('body', 'crate', [0, s * 0.62, z * 0.52], [0.55, 0.045, 0.06], [0.12, 0.11, 0.1]); box('body', 'crate', [s * 0.62, 0, z * 0.52], [0.045, 0.55, 0.06], [0.12, 0.11, 0.1]); }
    for (const s of [-1, 1]) { box('body', 'crate', [0, s * 0.628, 0], [0.26, 0.012, 0.08], [0.1, 0.62, 0.56], { m: M.glow, bevel: 0 }); box('body', 'crate', [0, s * 0.628, 0], [0.08, 0.012, 0.26], [0.1, 0.62, 0.56], { m: M.glow, bevel: 0 }); } cyl('body', 'crate', [0, 0, 0.62], 0.07, 0.06, [0.1, 0.62, 0.56], { ax: 'z', m: M.glow });
  }),
  chute: rig(['body'], (box, cyl) => { const C = [0.42, 0.2, 0.09], D = [0.4, 0.34, 0.26]; let r = 0.2, z = 4.3; for (const [r2, h] of [[1.0, 0.16], [1.55, 0.26], [1.9, 0.36], [2.0, 0.34]]) { cyl('body', '', [0, 0, z - h / 2], r, h / 2, r < 1 || r === 1.55 ? C : D, { rot: [-Math.PI / 2, 0, 0], r2, m: M.cloth, bevel: 0, n: 16, tube: 1 }); r = r2; z -= h; } for (let i = 0; i < 8; i++) { const a = i * TAU / 8, l = Math.hypot(1.95, 2.55) / 2; parts3(cyl, 'body', [Math.sin(a) * 0.98, Math.cos(a) * 0.98, 1.9], 0.012, l, TIRE, a, Math.atan2(2.55, 1.95)); } }),
  barrel: rig(['body'], (box, cyl) => { const R = [0.34, 0.055, 0.025]; cyl('body', 'fuel', [0, 0, 0], 0.3, 0.44, R, { ax: 'x', n: 20 }); for (const x of [-0.42, -0.15, 0.15, 0.42]) cyl('body', 'fuel', [x, 0, 0], 0.315, 0.018, x * x > 0.1 ? STEEL : R, { ax: 'x', n: 20 }); cyl('body', '', [0, 0, 0], 0.303, 0.09, [0.5, 0.34, 0.06], { ax: 'x', n: 20 }); mirror((d) => cyl('body', '', [d * 0.443, 0.14, 0.05], 0.04, 0.008, STEEL, { ax: 'x', n: 10 })); })
};
// a rod with its middle at c, pointing to compass angle a and falling by angle t
function parts3(cyl, g, c, r, l, col, a, t) { cyl(g, '', c, r, l, col, { rot: [-t, 0, -a], n: 8 }); }

// The way of the machine gun's belt, across the gun (x, z): out of the box, over an arch, into the left
// side. at(s): place and direction s metres before the feed; both ends lie hidden inside box and gun.
const BELT = (() => {
  const P = [[-0.03, 0.07], [-0.09, 0.16], [-0.155, 0.16], [-0.15, -0.01]], N = 32, way = [], pitch = 0.0195;
  for (let i = 0, l = 0; i <= N; i++) { const t = i / N, u = 1 - t, w = [u * u * u, 3 * u * u * t, 3 * u * t * t, t * t * t], q = [0, 1].map((k) => w.reduce((a, v, j) => a + v * P[j][k], 0)); if (i) l += Math.hypot(q[0] - way[i - 1][0], q[1] - way[i - 1][1]); way.push([...q, l]); }
  const L = way[N][2];
  return { L, pitch, n: Math.ceil(L / pitch), at(s) { let i = 1; while (i < N && way[i][2] < s) i++; const a = way[i - 1], b = way[i], d = b[2] - a[2], t = (s - a[2]) / d; return [lerp(a[0], b[0], t), lerp(a[1], b[1], t), (a[0] - b[0]) / d, (a[1] - b[1]) / d]; } };
})();
