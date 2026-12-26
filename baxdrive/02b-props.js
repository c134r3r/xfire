'use strict';
// ============================================================
// BAXDrive - what stands beside the road: where, how big, how hard. The shapes are in 07-world.js.
// k: kind, x y z, yaw, size. The same list gives the rules their obstacles (Race.solids:
// circle r, height h, soft: is knocked away).
// ============================================================
const RIBS = [556, 562.5, 569, 575.5, 582, 588.5, 595, 601.5];   // the dunes: somebody very big died here
const Props = {
  list: [], solids: [],
  put(k, s, lat, o = {}) {
    const p = Road.at(s, lat), q = Road.find(p.x, p.y, Road.mod(s)), z = Road.ground(p.x, p.y, q), e = { k, x: p.x, y: p.y, z, yaw: p.yaw, size: 1, s: q.s, lat: q.lat, ...o }; this.list.push(e);
    if (o.r) this.solids.push({ x: e.x, y: e.y, z: z - 1, r: o.r, h: (o.h || 4) + 1, soft: !!o.soft, s: q.s, lat: q.lat, off: 0, prop: e }); return e;
  },
  W: (s) => Road.w[Math.floor(Road.mod(s)) % Road.N],
  // the stands and what belongs to the start are the same everywhere
  build() { this.list = []; this.solids = []; this.lamps = []; this[Road.T.id](); this.put('gate', 0, 0); return this; },
  // a light: place, how far it reaches, colour
  lamp(s, lat, up, r, c) { const p = Road.at(s, lat); this.lamps.push({ x: p.x, y: p.y, z: p.z + up, r, c }); },
  // bends tighter than r metres: from, to, the side they turn to (1 left)
  bends(r) { const out = []; let on = 0, from = 0; for (let i = 0; i <= Road.N; i++) { const c = i < Road.N ? Road.curve[i] : 0, g = Math.abs(c) > 1 / r ? Math.sign(c) : 0; if (g === on) continue; if (on && i - from > 14) out.push([from, i, on]); on = g; from = i; } return out; },
  barrels(list) { for (const [s, l] of list) this.put('barrel', s, l, { r: 0.45, h: 1.3, soft: true }); },
  boards(list) { for (const [s, l, n] of list) { const q = Math.sign(l); this.put('board', s, l, { ad: n, yaw: Road.at(s).yaw - q * 0.35, r: 0.8, h: 7 }); } },
  // is this place clear of the road, by m metres?
  clear(x, y, m) { const q = Road.find(x, y); return q.d > q.w + m; },

  dunes() {
    const r = mulberry(1998), L = Road.L, W = this.W, inF = (s) => FENCES.some((f) => Road.gap(f.a, s) > -12 && Road.gap(f.a, s) < Road.mod(f.b - f.a) + 12), inR = (s) => s > 535 && s < 625;
    // rocks and cactuses: never on the road, thinner further out
    for (let i = 0; i < 520; i++) { const s = r() * L, side = r() < 0.5 ? 1 : -1, d = 4.5 + r() ** 1.7 * 62, w = W(s), p = Road.at(s, side * (w + d)), q = Road.find(p.x, p.y); if (Math.abs(q.lat) < q.w + 4 || q.d < q.w + 4 || (inF(s) && d < 26) || (inR(s) && d < 12)) continue; const near = d < 16, kind = r(); if (this.list.some((e) => Math.hypot(e.x - p.x, e.y - p.y) < (near ? 4.5 : 3))) continue;
      if (kind < 0.42) { const z = 0.8 + r() * 0.9; this.put('cactus', s, side * (w + d), { size: z, yaw: r() * TAU, r: 0.45 * z, h: 3 * z }); } else if (kind < 0.8) { const z = 0.6 + r() ** 2 * 3; this.put('rock', s, side * (w + d), { size: z, yaw: r() * TAU, r: z * 0.95, h: z * 1.3, seed: i }); } else if (kind < 0.9) this.put('bones', s, side * (w + d), { yaw: r() * TAU, size: 0.8 + r() * 0.8 }); else this.put('shrub', s, side * (w + d), { yaw: r() * TAU, size: 0.7 + r() * 0.8 }); }
    // tyres where people usually leave the road
    for (const [a, b, side] of [[214, 246, 1], [452, 474, -1], [514, 532, -1], [628, 652, 1], [774, 790, 1], [812, 830, -1], [912, 932, 1]]) for (let s = a; s <= b; s += 2.1) this.put('tyres', s, side * (W(s) + 2.2), { r: 0.75, h: 1.6, yaw: r() * TAU, tone: Math.round((s - a) / 2.1) % 3 });
    // which way it goes
    for (const [s, side] of [[208, 1], [446, -1], [508, -1], [620, 1], [768, 1], [806, -1], [906, 1]]) this.put('arrow', s + 22, side * (W(s + 22) + 5), { dir: side, yaw: Road.at(s + 6).yaw });
    // red barrels: they fly
    for (const [s, l] of [[132, 6.9], [134, 5.6], [136, 6.7], [300, -6], [302, -4.8], [470, 5.8], [548, -6], [546, -4.7], [690, 6.2], [692, 5], [694, 6.4], [846, -5.8], [848, -4.6], [976, 6.6], [978, 5.4]]) this.put('barrel', s, l, { r: 0.45, h: 1.3, soft: true });
    // the ribs, the skull they belong to, the tank that lost, the pipe under the jump
    for (const s of RIBS) for (const side of [1, -1]) this.put('rib', s, side * (W(s) + 1.7), { side, r: 0.6, h: 9 });
    this.put('skull', 542, 13.8, { r: 4.2, h: 6, size: 1 }); this.put('tank', 643, -(W(643) + 11), { r: 4.4, h: 5, yaw: Road.at(643).yaw + 0.7 }); this.put('pipe', 398, 0);
    for (const [s, l, n] of [[118, -14, 0], [196, 16, 1], [352, -15, 2], [716, 15, 3], [884, -14, 0], [946, 15.5, 2], [1024, 15, 1]]) { const q = Math.sign(l); this.put('board', s, l, { ad: n, yaw: Road.at(s).yaw - q * 0.35, r: 0.8, h: 7 }); }
  },

  // ---------- the mine ----------
  // how far the rock stands back from the road and how high the roof is
  cave(s) { const L = Road.L, room = (a, b, k) => { const m = Road.mod((a + b) / 2), h = Road.mod(b - a) / 2; return k * (1 - smooth(h - 12, h + 6, Math.abs(Road.gap(m, s)))); }, k = Math.max(room(L - 66, 84, 1), room(476, 646, 0.85), room(884, 960, 0.6)); return { half: lerp(3.3, 15.5, k), top: lerp(9.2, 20, k), k }; },
  coal() {
    const r = mulberry(1887), W = this.W, open = (s) => this.cave(s).k > 0.12;
    // timber every 13 metres, a lamp under every second one
    for (let s = 6, n = 0; s < Road.L - 6; s += 13, n++) { if (open(s)) continue; this.put('timber', s, 0, { lamp: n & 1, seed: n }); if (n & 1) this.lamp(s, 0, 6.4, 17, [1, 0.74, 0.38]); }
    // the big rooms have lamps on posts, and planks along the road
    for (let s = 0; s < Road.L; s += 21) if (open(s)) for (const g of [1, -1]) { const start = Road.gap(0, s) > -50 && Road.gap(0, s) < 70; if (!start) this.put('post', s, g * (W(s) + 3.2)); this.lamp(s, g * (W(s) + (start ? 1 : 2.4)), start ? 7 : 4.6, 19, [1, 0.8, 0.46]); }
    for (let s = 0; s < Road.L; s += 6) { const d = Road.gap(0, s); if (open(s) && (d < -48 || d > 66)) for (const g of [1, -1]) this.put('plank', s + 3, g * (W(s) + 2.5), { tone: Math.round(s / 6) }); }
    // crystals that should not glow, coal, wagons
    for (let i = 0; i < 46; i++) { const s = r() * Road.L, g = r() < 0.5 ? 1 : -1, c = this.cave(s); if (c.k > 0.12 && Math.abs(Road.gap(0, s)) < 80) continue; const lat = g * (W(s) + c.half - 0.2), z = 0.8 + r() * 1.1; this.put('gem', s, lat, { size: z, seed: i, tone: i % 3 }); if (z > 1.2) this.lamp(s, lat - g * 1.5, 1.6, 9, [[0.35, 1, 0.45], [0.3, 0.9, 1], [1, 0.45, 0.95]][i % 3]); }
    for (let i = 0; i < 60; i++) { const s = r() * Road.L, g = r() < 0.5 ? 1 : -1, c = this.cave(s); if (Math.abs(Road.gap(0, s)) < 84) continue; const far = c.k > 0.4; this.put('heap', s, g * (W(s) + (far ? 5 + r() * (c.half - 8) : c.half + 0.1)), { size: far ? 1 + r() * 1.6 : 0.8 + r() * 0.5, seed: i }); }
    for (const [s, l] of [[492, 9], [498, 9.4], [540, -9], [604, 8], [612, 8.4], [908, -7], [932, 7], [72, 11]]) this.put('wagon', s, Math.sign(l) * (W(s) + Math.abs(l) - 3), { yaw: Road.at(s).yaw + (l % 1) });
    this.put('wheel', 572, -(W(572) + 10)); this.put('cage', 34, 0); this.put('pool', 517, 0);
    for (const [a, , g] of this.bends(52)) this.put('arrow', a + 16, -g * (W(a) + 2.9), { dir: -g, yaw: Road.at(a + 4).yaw, glow: true });
    this.barrels([[150, 5.4], [152, 4.3], [346, -5], [348, -3.9], [620, 6], [622, 4.9], [624, 5.8], [742, -4.8], [806, 5], [808, 4], [1010, -5.4], [1012, -4.2]]);
    this.boards([[120, 10, 0], [560, 13, 1], [640, -12, 2], [900, 9.4, 3], [1100, -11, 1]]);
  },

  // ---------- the city ----------
  neon() {
    const r = mulberry(2077), W = this.W, C = [[0.25, 0.95, 1], [1, 0.32, 0.85], [1, 0.78, 0.3]], near = (s) => { const d = Road.gap(0, s); return d > -58 && d < 74; };
    for (let s = 0; s < Road.L; s += 5) if (!near(s) && !near(s + 5)) for (const g of [1, -1]) this.put('rail', s + 2.5, g * (W(s) + 1.75), { g });
    // houses shoulder to shoulder, as far as they do not stand in another street
    const taken = []; for (const g of [1, -1]) for (let s = 2, n = 0; s < Road.L - 6; n++) { const w = 13 + r() * 9, m = s + w / 2, back = near(m) ? 17 : 6.2, deep = 12 + r() * 6, L = Road.at(m, g * (W(m) + back + deep / 2)); s += w + 0.4; const c = Math.cos(L.yaw), q = Math.sin(L.yaw), corner = [[-1, -1], [1, -1], [1, 1], [-1, 1], [0, 0], [0, -1], [0, 1]].map(([a, b]) => [L.x + c * a * w / 2 - q * b * deep / 2, L.y + q * a * w / 2 + c * b * deep / 2]); if (!corner.every(([x, y]) => this.clear(x, y, 4.6)) || taken.some((t) => Math.hypot(t[0] - L.x, t[1] - L.y) < (t[2] + w) * 0.44)) continue; taken.push([L.x, L.y, w]); this.put('house', m, g * (W(m) + back + deep / 2), { w, deep, high: 15 + r() ** 1.6 * 46, seed: n * 2 + (g > 0 ? 1 : 0), g, tone: n % 5 }); }
    // the second row, higher, only to be seen above the first
    for (let i = 0; i < 90; i++) { const s = r() * Road.L, g = r() < 0.5 ? 1 : -1, w = 16 + r() * 12, L = Road.at(s, g * (W(s) + 38 + r() * 46)); if (!this.clear(L.x, L.y, w * 0.75 + 14) || taken.some((t) => Math.hypot(t[0] - L.x, t[1] - L.y) < (t[2] + w) * 0.55)) continue; taken.push([L.x, L.y, w]); this.put('house', s, L.lat || g * 60, { x: L.x, y: L.y, w, deep: w, high: 40 + r() * 60, seed: i + 200, g, tone: i % 5, plain: true }); }
    for (let s = 0, n = 0; s < Road.L; s += 23, n++) { const g = n & 1 ? 1 : -1, c = C[n % 3]; if (!near(s)) this.put('lantern', s, g * (W(s) + 2.6), { g, c }); this.lamp(s, g * (W(s) - 1.5), 6, 19, c); }
    for (const [a, , g] of this.bends(46)) for (const d of [2, 14]) this.put('arrow', a + d, -g * (W(a) + 3.4), { dir: -g, yaw: Road.at(a - 6 + d).yaw, glow: true });
    for (const [s, n] of [[206, 0], [430, 1], [640, 2], [900, 3]]) this.put('span', s, 0, { ad: n }); this.put('noodles', 332, -(W(332) + 7)); for (let i = 0; i < 9; i++) { const s = 130 + i * 97; this.put('drone', s, (r() - 0.5) * 12, { up: 11 + r() * 6, seed: i }); }
    this.barrels([[128, 6], [130, 5], [292, -5.6], [294, -4.6], [424, 5.6], [560, 5.4], [562, 4.4], [700, -5.6], [702, -4.4], [704, -5.4], [842, 6], [844, 5]]);
  },

  // ---------- the sea floor ----------
  tide() {
    const r = mulberry(1912), L = Road.L, W = this.W, O = Road.loop, mid = Road.world([O.E[0] + O.len / 2 * Math.cos(O.yaw), O.E[1] + O.len / 2 * Math.sin(O.yaw), O.E[2] + Road.UP]), start = (s) => { const d = Road.gap(0, s); return d > -60 && d < 78; }, hull = (s) => s > 1142 && s < 1222;
    for (let i = 0; i < 520; i++) { const s = r() * L, g = r() < 0.5 ? 1 : -1, d = 4.5 + r() ** 1.6 * 70; if (Road.inLoop(s)) continue; const w = W(s), p = Road.at(s, g * (w + d)), q = Road.find(p.x, p.y); if (Math.abs(q.lat) < q.w + 4 || q.d < q.w + 4 || Math.hypot(p.x - mid[0], p.y - mid[1]) < 46 || (start(s) && d < 27) || (hull(s) && d < 16)) continue; const near = d < 16, k = r(); if (this.list.some((e) => Math.hypot(e.x - p.x, e.y - p.y) < (near ? 5 : 3.4))) continue;
      if (k < 0.34) { const z = 0.8 + r() * 1.5; this.put('coral', s, g * (w + d), { size: z, yaw: r() * TAU, seed: i, tone: i % 4, r: 0.6 * z, h: 2 * z }); } else if (k < 0.6) { const z = 0.6 + r() ** 2 * 2.6; this.put('rock', s, g * (w + d), { size: z, yaw: r() * TAU, r: z * 0.95, h: z * 1.3, seed: i, sea: true }); } else if (k < 0.78) this.put('star', s, g * (w + d), { yaw: r() * TAU, size: 0.8 + r() * 0.9, tone: i % 3 }); else if (k < 0.92) { const z = 0.7 + r(); this.put('shell', s, g * (w + d), { yaw: r() * TAU, size: z, r: 0.8 * z, h: 1.4 * z }); } else this.put('bones', s, g * (w + d), { yaw: r() * TAU, size: 0.8 + r() }); }
    for (const [a, b, g] of this.bends(48)) { this.put('arrow', a + 14, -g * (W(a) + 5), { dir: -g, yaw: Road.at(a - 2).yaw }); for (let s = a + 22; s <= Math.min(b, a + 50); s += 2.1) this.put('tyres', s, -g * (W(s) + 2.2), { r: 0.75, h: 1.6, yaw: r() * TAU, tone: Math.round((s - a) / 2.1) % 3 }); }
    // round upside down; what holds it up stands clear of the road that comes back through the ring
    this.put('ring', O.a - 14, 0);
    // the road goes through what is left of a freighter
    for (let n = 0; n < 9; n++) for (const g of [1, -1]) { const s = 1152 + n * 7.25; this.put('frame', s, g * (W(s) + 2.6), { side: g, r: 0.7, h: 11, n }); }
    this.put('bow', 1262, W(1262) + 24, { r: 7, h: 12, yaw: Road.at(1262).yaw + 2.4 }); this.put('ship', 150, -(W(150) + 50), { yaw: 0.5, size: 1 }); this.put('ship', 610, W(610) + 50, { yaw: 2.2, size: 0.72 }); this.put('light', 736, -(W(736) + 32), { r: 4, h: 24 }); this.put('sub', 912, 0); this.put('squid', 1030, W(1030) + 15, { r: 5, h: 8, yaw: Road.at(1030).yaw - Math.PI / 2 });
    for (const [s, l] of [[128, 17], [424, -16], [720, 16], [960, -15], [1104, 15], [1322, -16]]) this.put('boat', s, l, { r: 2, h: 2, yaw: r() * TAU }); this.put('anchor', 540, 13.5, { r: 0.8, h: 4, yaw: 0.6 }); this.put('anchor', 1092, -14, { r: 0.8, h: 4, yaw: 2 });
    this.barrels([[124, 6.4], [126, 5.2], [418, -6], [420, -4.8], [704, 6.4], [706, 5.2], [708, 6.6], [956, -6], [958, -4.8], [1080, 6], [1082, 4.8], [1316, -6.6], [1318, -5.4]]);
    this.boards([[174, -14, 2], [174, 14, 2], [452, -16, 1], [620, -16, 0], [944, 15, 3], [1130, -15, 1], [1352, 15, 0]]);
  }
};
Props.build();
