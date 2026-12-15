'use strict';
// ============================================================
// WARHEAD - core constants and helpers
// Table units: x to the right, y down the table toward the player.
// The table is 564 x 1040 units; a unit is about a millimetre on a
// real machine, the ball is 22 units across.
// ============================================================
const TW = 564, TH = 1040;
const BALL_R = 11;
const XC = 260;              // mirror axis of the lower playfield
const TICK = 1 / 60;         // fixed game step
const SUB = 12;              // physics substeps per step
const H = TICK / SUB;
const GRAV = 1550;           // gravity along the playfield slope
const VMAX = 4600;           // speed cap on the playfield
const TAU = Math.PI * 2;

const clamp = (v, a, b) => v < a ? a : v > b ? b : v;
const lerp = (a, b, t) => a + (b - a) * t;
const rand = (a, b) => a + Math.random() * (b - a);
const randi = (a, b) => Math.floor(rand(a, b + 1));
const pick = (arr) => arr[(Math.random() * arr.length) | 0];
const fmt = (n) => Math.floor(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',');

function mkCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.ceil(w)); c.height = Math.max(1, Math.ceil(h));
  return c;
}
function rgba(hex, a) {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
}
function shade(hex, pct) {
  const n = parseInt(hex.slice(1), 16), f = pct / 100;
  const ch = (c) => Math.round(clamp(f >= 0 ? c + (255 - c) * f : c * (1 + f), 0, 255));
  return `rgb(${ch(n >> 16)},${ch((n >> 8) & 255)},${ch(n & 255)})`;
}
// points on a circular arc, angles in radians (y down: 3pi/2 is "up")
function arcPts(cx, cy, r, a0, a1, n) {
  const out = [];
  for (let i = 0; i <= n; i++) {
    const a = a0 + (a1 - a0) * i / n;
    out.push([cx + Math.cos(a) * r, cy + Math.sin(a) * r]);
  }
  return out;
}
const mirrorX = (x) => 2 * XC - x;
const store = {
  get(k, d) { try { const v = localStorage.getItem('warhead.' + k); return v === null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem('warhead.' + k, JSON.stringify(v)); } catch (e) { /* private mode */ } }
};
