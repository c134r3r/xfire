'use strict';
// ============================================================
// BAXDrive - what stands beside the road: where, how big, how hard. The shapes are in 07-world.js.
// k: kind, x y z, yaw, size. The same list gives the rules their obstacles (Race.solids:
// circle r, height h, soft: is knocked away).
// ============================================================
const FENCES = [{ a: 1066, b: 66 }];                 // the start straight, both sides: nobody drives into the stands
const RIBS = [556, 562.5, 569, 575.5, 582, 588.5, 595, 601.5];   // somebody very big died here
const Props = {
  list: [], solids: [],
  put(k, s, lat, o = {}) {
    const p = Road.at(s, lat), q = Road.find(p.x, p.y, Road.mod(s)), z = Road.ground(p.x, p.y, q), e = { k, x: p.x, y: p.y, z, yaw: p.yaw, size: 1, s: q.s, lat: q.lat, ...o }; this.list.push(e);
    if (o.r) this.solids.push({ x: e.x, y: e.y, z: z - 1, r: o.r, h: (o.h || 4) + 1, soft: !!o.soft, s: q.s, lat: q.lat, off: 0, prop: e }); return e;
  },
  build() {
    const r = mulberry(1998), L = Road.L, W = (s) => Road.w[Math.floor(Road.mod(s)) % Road.N], inF = (s) => FENCES.some((f) => Road.gap(f.a, s) > -12 && Road.gap(f.a, s) < Road.mod(f.b - f.a) + 12), inR = (s) => s > 535 && s < 625;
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
    this.put('gate', 0, 0); return this;
  }
};
Props.build();
