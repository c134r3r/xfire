'use strict';
// ============================================================
// BAXHAND - constants and helpers
// World units are metres: x to the right, y away from the camera, z up. The barbed
// wire stands on y = 0. Player 0 is near (y < 0, faces +y), player 1 is far.
// clamp, lerp, rand come from shared/util.js.
// ============================================================
const TICK = 1 / 60, TAU = Math.PI * 2, DEG = Math.PI / 180;
const COURT = { W: 4.7, L: 11, BOX: 6.4, NET: 1.02, POST: 5.7 };   // half width, half length, service line, wire height, posts
const netTop = (x) => COURT.NET + 0.14 * (x / COURT.POST) ** 2;    // the wire sags in the middle

const smooth = (a, b, v) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const easeOut = (t) => 1 - (1 - clamp(t, 0, 1)) ** 3;
const damp = (a, b, k, dt) => lerp(a, b, 1 - Math.exp(-k * dt));   // a follows b, the same at any frame rate
const pick = (arr, r = Math.random) => arr[(r() * arr.length) | 0];
// like pick, but every line of a list comes once before any comes again, also not twice in a row over the turn.
// For words only: the rules keep to Game.rng
const bags = new Map();
function deal(list) {
  let b = bags.get(list); if (!b) bags.set(list, b = { left: [], last: undefined });
  if (!b.left.length) b.left = list.slice();
  let i = (Math.random() * b.left.length) | 0; if (b.left.length > 1 && b.left[i] === b.last) i = (i + 1) % b.left.length;
  return (b.last = b.left.splice(i, 1)[0]);
}

const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = (a) => Math.hypot(a[0], a[1], a[2]);
const norm = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
const mix3 = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];
const hex3 = (h) => { const n = parseInt(h.slice(1), 16); return [(n >> 16 & 255) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };

// column-major 4x4 matrices, as WebGL wants them
function mul4(a, b) {
  const o = new Float32Array(16);
  for (let c = 0; c < 4; c++) for (let r = 0; r < 4; r++) { let s = 0; for (let k = 0; k < 4; k++) s += a[k * 4 + r] * b[c * 4 + k]; o[c * 4 + r] = s; }
  return o;
}
const frame4 = (x, y, z, p) => new Float32Array([x[0], x[1], x[2], 0, y[0], y[1], y[2], 0, z[0], z[1], z[2], 0, p[0], p[1], p[2], 1]);
const IDENT = frame4([1, 0, 0], [0, 1, 0], [0, 0, 1], [0, 0, 0]);
const at4 = (m, p) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12], m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13], m[2] * p[0] + m[6] * p[1] + m[10] * p[2] + m[14]];
const dir4 = (m, p) => [m[0] * p[0] + m[4] * p[1] + m[8] * p[2], m[1] * p[0] + m[5] * p[1] + m[9] * p[2], m[2] * p[0] + m[6] * p[1] + m[10] * p[2]];
// yaw about z, then pitch about x (positive leans back), then roll about y; around the origin
function rot4(yaw, pitch = 0, roll = 0, p = [0, 0, 0], s = 1) {
  const cy = Math.cos(yaw), sy = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), cr = Math.cos(roll), sr = Math.sin(roll);
  const c = (x, y, z) => { const x1 = x * cr + z * sr, z1 = -x * sr + z * cr, y2 = y * cp - z1 * sp, z2 = y * sp + z1 * cp; return [(x1 * cy - y2 * sy) * s, (x1 * sy + y2 * cy) * s, z2 * s]; };
  return frame4(c(1, 0, 0), c(0, 1, 0), c(0, 0, 1), p);
}
function lookMat(eye, at) {
  const f = norm(sub(at, eye)), r = norm(cross(f, [0, 0, 1])), u = cross(r, f);
  return new Float32Array([r[0], u[0], -f[0], 0, r[1], u[1], -f[1], 0, r[2], u[2], -f[2], 0, -dot(r, eye), -dot(u, eye), dot(f, eye), 1]);
}
function perspMat(fovY, asp, n, f) {
  const t = 1 / Math.tan(fovY / 2);
  return new Float32Array([t / asp, 0, 0, 0, 0, t, 0, 0, 0, 0, (f + n) / (n - f), -1, 0, 0, 2 * f * n / (n - f), 0]);
}

// repeatable random numbers: the rules use only these, so a match can be replayed from its seed
function mulberry(a) {
  return function () { a |= 0; a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

const store = {
  get(k, d) { try { const v = localStorage.getItem('baxhand.' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('baxhand.' + k, JSON.stringify(v)); } catch { /* private mode */ } }
};
