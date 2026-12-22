'use strict';
// ============================================================
// WARHEAD - the table as real geometry (for 07e-gl.js)
// Everything is built from the same numbers the physics uses (01-table.js),
// so what you see is what the ball hits. Fixed parts end up in one mesh,
// moving parts in one mesh each, built around their own origin.
// Vertex: position, normal, colour, material (id, roughness, metal, weight),
// and a pair of free coordinates (along / across a ramp).
// ============================================================
const MID = { solid: 0, print: 1, cabinet: 2, glow: 3, ramp: 4, cap: 5, target: 6, brushed: 7 };

class Mesh {
  constructor() { this.v = []; this.i = []; this.n = 0; }
  vert(x, y, z, nx, ny, nz, c, m, a = 0, b = 0) { this.v.push(x, y, z, nx, ny, nz, c[0], c[1], c[2], m[0], m[1], m[2], m[3] || 0, a, b); return this.n++; }
  quad(a, b, c, d) { this.i.push(a, b, c, a, c, d); }

  // A wall: `half` is one half of its cross-section, from the foot up to the middle of
  // the top ([out, height, normal out, normal up]); it is swept along the path on both
  // sides and turned around at the ends.
  sweep(path, half, c, m, caps = true) {
    const n = path.length - 1, seg = [];
    for (let i = 0; i < n; i++) { const a = path[i], b = path[i + 1], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; seg.push([(b[0] - a[0]) / l, (b[1] - a[1]) / l]); }
    // side vector and normal of segment i at joint j
    const at = (i, j) => {
      const s = seg[i], o = seg[j === i ? i - 1 : i + 1], nx = -s[1], ny = s[0];
      if (!o) return [nx, ny, nx, ny];
      let mx = nx - o[1], my = ny + o[0]; const l = Math.hypot(mx, my) || 1; mx /= l; my /= l;
      const cs = Math.max(0.5, mx * nx + my * ny), smooth = cs > 0.93;
      return [mx / cs, my / cs, smooth ? mx : nx, smooth ? my : ny];
    };
    for (let i = 0; i < n; i++) {
      const a = path[i], b = path[i + 1], A = at(i, i), B = at(i, i + 1), za = a[2] || 0, zb = b[2] || 0;
      for (const sd of [1, -1]) {
        let p0 = -1, p1 = -1;
        for (const [o, h, no, nh] of half) {
          const q0 = this.vert(a[0] + A[0] * o * sd, a[1] + A[1] * o * sd, za + h, A[2] * no * sd, A[3] * no * sd, nh, c, m);
          const q1 = this.vert(b[0] + B[0] * o * sd, b[1] + B[1] * o * sd, zb + h, B[2] * no * sd, B[3] * no * sd, nh, c, m);
          if (p0 >= 0) this.quad(p0, p1, q1, q0);
          p0 = q0; p1 = q1;
        }
      }
    }
    if (!caps) return;
    for (const [p, d] of [[path[0], [-seg[0][0], -seg[0][1]]], [path[n], seg[n - 1]]]) {
      const base = Math.atan2(d[1], d[0]), K = 5; let prev = null;
      for (let k = 0; k <= K; k++) {
        const a = base - Math.PI / 2 + Math.PI * k / K, cx = Math.cos(a), cy = Math.sin(a);
        const row = half.map(([o, h, no, nh]) => this.vert(p[0] + cx * o, p[1] + cy * o, (p[2] || 0) + h, cx * no, cy * no, nh, c, m));
        if (prev) for (let j = 0; j < row.length - 1; j++) this.quad(prev[j], row[j], row[j + 1], prev[j + 1]);
        prev = row;
      }
    }
  }
  // turned part: profile of [radius, z], outside on the right when going up
  lathe(x, y, prof, seg, c, m) {
    const N = [], n = prof.length;
    for (let i = 0; i < n - 1; i++) { const dr = prof[i + 1][0] - prof[i][0], dz = prof[i + 1][1] - prof[i][1], l = Math.hypot(dr, dz) || 1; N.push([dz / l, -dr / l]); }
    for (let i = 0; i < n - 1; i++) {
      const mix = (j) => { const o = N[j]; if (!o || o[0] * N[i][0] + o[1] * N[i][1] < 0.6) return N[i]; const a = o[0] + N[i][0], b = o[1] + N[i][1], l = Math.hypot(a, b); return [a / l, b / l]; };
      const n0 = mix(i - 1), n1 = mix(i + 1), [r0, z0] = prof[i], [r1, z1] = prof[i + 1]; let p0 = 0, p1 = 0;
      for (let k = 0; k <= seg; k++) {
        const a = k / seg * TAU, ca = Math.cos(a), sa = Math.sin(a);
        const q0 = this.vert(x + ca * r0, y + sa * r0, z0, ca * n0[0], sa * n0[0], n0[1], c, m), q1 = this.vert(x + ca * r1, y + sa * r1, z1, ca * n1[0], sa * n1[0], n1[1], c, m);
        if (k) this.quad(p0, q0, q1, p1);
        p0 = q0; p1 = q1;
      }
    }
  }
  // round wire or rod through 3D points
  tube(pts, r, seg, c, m, ref = [0, 0, 1]) {
    const n = pts.length; let prev = null;
    for (let i = 0; i < n; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[Math.min(n - 1, i + 1)];
      let tx = b[0] - a[0], ty = b[1] - a[1], tz = b[2] - a[2]; const l = Math.hypot(tx, ty, tz) || 1; tx /= l; ty /= l; tz /= l;
      let ux = ty * ref[2] - tz * ref[1], uy = tz * ref[0] - tx * ref[2], uz = tx * ref[1] - ty * ref[0]; const u = Math.hypot(ux, uy, uz) || 1; ux /= u; uy /= u; uz /= u;
      const vx = ty * uz - tz * uy, vy = tz * ux - tx * uz, vz = tx * uy - ty * ux, row = [];
      for (let k = 0; k <= seg; k++) {
        const g = k / seg * TAU, ca = Math.cos(g), sa = Math.sin(g), nx = ux * ca + vx * sa, ny = uy * ca + vy * sa, nz = uz * ca + vz * sa;
        row.push(this.vert(pts[i][0] + nx * r, pts[i][1] + ny * r, pts[i][2] + nz * r, nx, ny, nz, c, m));
      }
      if (prev) for (let k = 0; k < seg; k++) this.quad(prev[k], prev[k + 1], row[k + 1], row[k]);
      prev = row;
    }
  }
  // plate with a bevelled top edge; the outline is convex
  plate(out, z0, z1, bev, c, m, o = {}) {
    let cx = 0, cy = 0; for (const p of out) { cx += p[0]; cy += p[1]; } cx /= out.length; cy /= out.length;
    let area = 0; const n = out.length; for (let i = 0; i < n; i++) { const a = out[i], b = out[(i + 1) % n]; area += a[0] * b[1] - b[0] * a[1]; }
    const sg = area > 0 ? 1 : -1;
    const nor = out.map((a, i) => { const b = out[(i + 1) % n], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [(b[1] - a[1]) / l * sg, -(b[0] - a[0]) / l * sg]; });
    const joint = out.map((_, i) => { const a = nor[(i + n - 1) % n], b = nor[i]; let x = a[0] + b[0], y = a[1] + b[1]; const l = Math.hypot(x, y) || 1; x /= l; y /= l; return [x, y, Math.max(0.5, x * b[0] + y * b[1])]; });
    const ins = out.map((p, i) => [p[0] - joint[i][0] / joint[i][2] * bev, p[1] - joint[i][1] / joint[i][2] * bev]);
    const tm = o.top || m, tc = o.topColor || c;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n, a = out[i], b = out[j], N = nor[i], sm = (k) => o.smooth && joint[k][2] > 0.75 ? joint[k] : N;
      const na = sm(i), nb = sm(j), q = 0.7071;
      this.quad(this.vert(a[0], a[1], z0, na[0], na[1], 0, c, m), this.vert(b[0], b[1], z0, nb[0], nb[1], 0, c, m), this.vert(b[0], b[1], z1 - bev, nb[0], nb[1], 0, c, m), this.vert(a[0], a[1], z1 - bev, na[0], na[1], 0, c, m));
      if (bev > 0) this.quad(this.vert(a[0], a[1], z1 - bev, na[0] * q, na[1] * q, q, c, m), this.vert(b[0], b[1], z1 - bev, nb[0] * q, nb[1] * q, q, c, m), this.vert(ins[j][0], ins[j][1], z1, nb[0] * q, nb[1] * q, q, c, m), this.vert(ins[i][0], ins[i][1], z1, na[0] * q, na[1] * q, q, c, m));
      const mid = this.vert(cx, cy, z1, 0, 0, 1, tc, tm), t0 = this.vert(ins[i][0], ins[i][1], z1, 0, 0, 1, tc, tm), t1 = this.vert(ins[j][0], ins[j][1], z1, 0, 0, 1, tc, tm);
      this.i.push(mid, t0, t1);
    }
  }
  box(x0, y0, z0, x1, y1, z1, bev, c, m, o) { this.plate([[x0, y0], [x1, y0], [x1, y1], [x0, y1]], z0, z1, bev, c, m, o); }
}

// ---- materials: [id, roughness, metal, weight] ----
const MM = {
  chrome: [[226, 230, 235], [MID.solid, 0.1, 1]], steel: [[178, 182, 188], [MID.brushed, 0.3, 1]], gun: [[74, 78, 84], [MID.solid, 0.36, 0.95]],
  frame: [[17, 16, 18], [MID.solid, 0.2, 0]], black: [[26, 26, 28], [MID.solid, 0.42, 0.2]], rubber: [[24, 21, 21], [MID.solid, 0.62, 0]], red: [[176, 30, 18], [MID.solid, 0.46, 0]],
  nylon: [[232, 222, 202], [MID.solid, 0.34, 0]], ivory: [[238, 230, 214], [MID.solid, 0.2, 0]], orange: [[236, 96, 26], [MID.solid, 0.28, 0]],
  print: [[255, 255, 255], [MID.print, 0.3, 0]], cabinet: [[70, 40, 24], [MID.cabinet, 0.4, 0]]
};
// half cross-section of a wall with a rounded top edge
const wallProf = (r, z0, z1, b = Math.min(r, (z1 - z0) / 2) * 0.55) => [[r, z0, 1, 0], [r, z1 - b, 1, 0], [r - b * 0.29, z1 - b * 0.29, 0.707, 0.707], [r - b, z1, 0, 1], [0, z1, 0, 1]];
// rubber ring around a wall face
const bandProf = (r, z0, z1) => { const h = (z1 - z0) / 2, o = []; for (let i = 0; i <= 6; i++) { const a = -Math.PI / 2 + Math.PI * i / 6; o.push([r - h * 0.8 + Math.cos(a) * h * 0.8, z0 + h + Math.sin(a) * h, Math.cos(a), Math.sin(a)]); } o.push([0, z1, 0, 1]); return o; };

// ---- lamps under the plastics: x, y, z, reach, strength, colour, size of the bulb (0: no bulb to see) ----
const WARM = [1, 0.5, 0.17], AMBER = [1, 0.4, 0.09], COOL = [0.42, 0.68, 1];
const BULBS = [
  [112, 804, 13, 190, 2.0, WARM, 1], [408, 804, 13, 190, 2.0, WARM, 1], [118, 838, 13, 150, 1.5, WARM, 1], [402, 838, 13, 150, 1.5, WARM, 1],
  [264, 92, 15, 120, 1.7, WARM, 1], [304, 92, 15, 120, 1.7, WARM, 1], [344, 92, 15, 120, 1.7, WARM, 1],
  [80, 330, 16, 150, 1.2, AMBER, 1], [84, 480, 16, 120, 0.9, AMBER, 1], [492, 392, 16, 130, 1.1, [1, 0.16, 0.06], 1], [492, 452, 16, 130, 1.1, [1, 0.16, 0.06], 1],
  [486, 560, 15, 170, 1.0, AMBER, 1], [488, 700, 15, 170, 1.0, AMBER, 1], [32, 700, 15, 120, 0.7, AMBER, 1],
  [151, 470, 12, 120, 1.0, [1, 0.42, 0.1], 0], [371, 470, 12, 120, 1.0, [0.16, 0.7, 1], 0], [260, 396, 12, 110, 1.1, [1, 0.62, 0.16], 0],
  [190, 330, 20, 150, 0.8, AMBER, 0], [430, 300, 24, 160, 0.8, [0.3, 0.75, 1], 0], [324, 250, 60, 170, 0.35, [0.3, 1, 0.55], 0],
  [260, 880, 150, 330, 1.35, [1, 0.78, 0.5], 0], [260, 600, 190, 380, 0.75, [1, 0.8, 0.58], 0], [524, 760, 60, 220, 0.5, WARM, 0], [282, 40, 120, 420, 0.9, [1, 0.5, 0.2], 0]
];

// ============================================================
// fixed parts
// ============================================================
function fixedMesh() {
  const M = new Mesh(), add = (fn, mat, ...a) => M[fn](...a, mat[0], mat[1]);
  // ---- walls: neighbouring collider segments are joined into one path ----
  const walls = COLL.filter(c => c.draw && c.t === 's' && !['drop', 'cmd', 'plunger', 'sling', 'gate'].includes(c.kind));
  for (let i = 0; i < walls.length;) {
    const w = walls[i], path = [[w.ax, w.ay], [w.bx, w.by]]; let j = i + 1;
    while (j < walls.length && walls[j].mat === w.mat && walls[j].r === w.r && Math.hypot(walls[j].ax - path[path.length - 1][0], walls[j].ay - path[path.length - 1][1]) < 0.01) { path.push([walls[j].bx, walls[j].by]); j++; }
    const shell = T.shell.includes(w);
    if (w.mat === 'rubber') M.sweep(path, bandProf(w.r, 4, 11), ...MM.rubber);
    else if (w.mat === 'plastic') {   // ramp entrances: clear plastic in the ramp's colour with a steel foot
      const col = w.ax < XC ? [255, 104, 30] : [46, 176, 226];
      M.sweep(path, wallProf(w.r, 0, 3.4, 0.6), ...MM.gun); M.sweep(path, wallProf(w.r - 0.9, 3.4, 17, 1.2), col, [MID.glow, 0.16, 0]);
    } else M.sweep(path, wallProf(w.r, 0, shell ? 21 : 15), ...(shell ? MM.chrome : MM.steel));
    i = j;
  }
  // ---- posts ----
  const post = (x, y, r, h) => {
    M.lathe(x, y, [[r + 1.6, 0], [r + 1.6, 1.4], [r * 0.45, 2]], 14, ...MM.black);
    M.lathe(x, y, [[Math.max(2, r * 0.42), 0], [Math.max(2, r * 0.42), h]], 10, ...MM.chrome);
    const a = []; for (let i = 0; i <= 6; i++) { const t = -Math.PI / 2 + Math.PI * i / 6; a.push([r - 2 + Math.cos(t) * 2, 7 + Math.sin(t) * 3.4]); }
    M.lathe(x, y, a, 16, ...MM.rubber);
    M.lathe(x, y, [[r * 0.62, h], [r * 0.62, h + 2.2], [r * 0.3, h + 3.4], [0, h + 3.6]], 12, ...MM.nylon);
  };
  for (const c of COLL) if (c.draw && c.t === 'c' && c.kind === 'post') post(c.x, c.y, c.r, 19);
  // ---- one-way gates: a wire flap between two posts ----
  for (const c of COLL) {
    if (c.kind !== 'gate' || !c.draw) continue;
    for (const [x, y] of [[c.ax, c.ay], [c.bx, c.by]]) M.lathe(x, y, [[1.5, 0], [1.5, 21], [0, 22]], 8, ...MM.chrome);
    M.tube([[c.ax, c.ay, 19], [c.bx, c.by, 19]], 0.7, 6, ...MM.chrome);
    for (let i = 1; i < 6; i++) { const t = i / 6, x = lerp(c.ax, c.bx, t), y = lerp(c.ay, c.by, t); M.tube([[x, y, 19], [x, y, 4]], 0.45, 5, ...MM.chrome, [1, 0, 0]); }
  }
  // ---- slingshots: posts and a printed plastic on top, lit from below ----
  for (const sl of T.slings) {
    const tri = [sl.A, sl.B, sl.C]; for (const p of tri) post(p[0], p[1], 6, 22);
    const cx = (tri[0][0] + tri[1][0] + tri[2][0]) / 3, cy = (tri[0][1] + tri[1][1] + tri[2][1]) / 3, out = [];
    // rounded corners
    tri.forEach((p, i) => { const g = [p[0] + (p[0] - cx) * 0.1, p[1] + (p[1] - cy) * 0.1], a = tri[(i + 2) % 3], b = tri[(i + 1) % 3]; for (const t of [0, 0.5, 1]) { const u = [lerp(a[0], b[0], t) - g[0], lerp(a[1], b[1], t) - g[1]], l = Math.hypot(u[0], u[1]), k = t === 0.5 ? 2.2 : 7; out.push([g[0] + u[0] / l * k, g[1] + u[1] / l * k]); } });
    M.plate(out, 23, 25, 0.5, [255, 92, 22], [MID.glow, 0.14, 0, 1]);
  }
  for (const x of [T.spinner.x0 - 1, T.spinner.x1 + 1]) M.lathe(x, T.spinner.y, [[1.6, 0], [1.6, 23], [0, 24]], 8, ...MM.chrome);
  M.tube([[T.spinner.x0 - 1, T.spinner.y, 15], [T.spinner.x1 + 1, T.spinner.y, 15]], 0.6, 6, ...MM.chrome);
  // ---- ramps: supports, the steel flap at the mouth; the plastic itself is drawn last (rampMesh) ----
  for (const key in RAILS) {
    const r = RAILS[key];
    if (!r.wire) for (const o of [0]) { const a = railAt(r, 0), b = railAt(r, 20); M.plate([[a.x - 13, a.y + 7 + o], [a.x + 13, a.y + 7], [b.x + 13, b.y], [b.x - 13, b.y]], 0, 0.7, 0.2, ...MM.steel); }
    for (let s = 60; s < r.len - 20; s += r.wire ? 90 : 132) {
      const a = railAt(r, s); if (a.z < 14) continue;
      const nx = -a.ty, ny = a.tx, w = r.wire ? 7 : 15;
      for (const o of [-w, w]) { const x = a.x + nx * o, y = a.y + ny * o; M.lathe(x, y, [[1.5, 0], [1.5, a.z + 4], [2.4, a.z + 4.4], [2.4, a.z + 6], [0, a.z + 6.4]], 8, ...MM.chrome); }
    }
    if (!r.wire) continue;
    // habitrail: two wires below, two above, tied by hoops
    const line = (o, h) => { const p = []; for (let s = 0; s <= r.len + 0.1; s += 9) { const a = railAt(r, Math.min(s, r.len)); p.push([a.x - a.ty * o, a.y + a.tx * o, a.z + h]); } return p; };
    for (const [o, h] of [[-4.6, 0.4], [4.6, 0.4], [-11.4, 8], [11.4, 8]]) M.tube(line(o, h), 0.85, 6, ...MM.chrome);
    for (let s = 14; s < r.len; s += 34) { const a = railAt(r, s), p = []; for (let i = 0; i <= 10; i++) { const g = Math.PI * i / 10, o = Math.cos(g) * 12, h = 8 - Math.sin(g) * 9; p.push([a.x - a.ty * o, a.y + a.tx * o, a.z + h]); } M.tube(p, 0.7, 5, ...MM.chrome, [a.tx, a.ty, 0]); }
  }
  // ---- holes: steel cups under the playfield ----
  for (const h of [T.bunker, T.saucer]) M.lathe(h.x, h.y, [[15.6, 0.5], [14, 0.6], [13.4, -3], [12.6, -24], [0, -26]].reverse().map(([a, b]) => [a, b]), 24, ...MM.gun);
  // ---- apron with the rule cards, chrome lip ----
  const L = 4;
  for (const o of [[[16, 960], [154, 960], [176, 1000], [176, 1052], [16, 1052]], [[176, 1000], [344, 1000], [344, 1052], [176, 1052]], [[344, 1000], [366, 960], [502, 960], [502, 1052], [344, 1052]]]) M.plate(o, 0, 13, 0, ...MM.black, { top: MM.print[1], topColor: MM.print[0] });
  M.sweep([[16, 960], [154, 960], [176, 1000], [344, 1000], [366, 960], [502, 960]], wallProf(1.7, 0, 15, 0.8), ...MM.chrome);
  // ---- cabinet: painted wood, steel side rails, lockdown bar in front ----
  const arc = arcPts(282, 272, 281, Math.PI, TAU, 48), wood = [[1, 1062], [1, 272], ...arc.slice(1, -1), [563, 272], [563, 1062]];
  M.sweep(wood, [[9, -40, 1, 0], [9, 44, 1, 0], [0, 44, 0, 1]], ...MM.cabinet, false);
  M.sweep(wood, wallProf(10.5, 44, 50, 2), ...MM.frame, false);
  M.plate([[-10, 1053], [574, 1053], [574, 1086], [-10, 1086]], 10, 34, 5, ...MM.frame); M.plate([[-10, 1057], [574, 1057], [574, 1060], [-10, 1060]], 33, 34.8, 0.6, ...MM.chrome);
  // cannon arm
  const C = T.cannon; M.box(18, C.y - 6, 20, C.x, C.y + 6, 27, 1, ...MM.gun); M.lathe(C.x, C.y, [[19, 21], [21, 23], [21, 28], [19, 29.5], [0, 29.5]], 26, ...MM.steel);
  // bulbs
  for (const [x, y, z, , , c, vis] of BULBS) if (vis) { M.lathe(x, y, [[3, 0], [3, 5]], 10, ...MM.gun); const a = []; for (let i = 0; i <= 5; i++) { const t = -0.9 + (Math.PI / 2 + 0.9) * i / 5; a.push([Math.cos(t) * 3.2, 9.4 + Math.sin(t) * 4.2]); } a[5][0] = 0; M.lathe(x, y, a, 10, [255 * Math.min(1, c[0]), 60 + 190 * c[1], 40 + 190 * c[2]], [MID.glow, 0.1, 0, 0.5]); }
  void L; void add;
  return M;
}
// see-through ramps: floor and two walls, `a` runs along the ramp, `b` across it (|b| > 1: up the wall)
function rampMesh(r) {
  const M = new Mesh(), col = rgbOf(r.color), m = [MID.ramp, 0.08, 0, 0], W = 13, H = 12;
  const rows = [[-W - 0.6, H, -2, 1, 0], [-W, 1, -1.05, 1, 0], [-W, 0, -1, 0, 1], [0, 0, 0, 0, 1], [W, 0, 1, 0, 1], [W, 1, 1.05, -1, 0], [W + 0.6, H, 2, -1, 0]];
  const strips = [[0, 1], [2, 3], [3, 4], [5, 6]]; let prev = null;
  for (let s = 0; s <= r.len + 0.1; s += 7) {
    const a = railAt(r, Math.min(s, r.len)), nx = -a.ty, ny = a.tx;
    const row = rows.map(([o, h, b, no, nu]) => M.vert(a.x + nx * o, a.y + ny * o, a.z + 0.4 + h, nx * no, ny * no, nu, col, m, s, b));
    if (prev) for (const [i, j] of strips) M.quad(prev[i], prev[j], row[j], row[i]);
    prev = row;
  }
  return M;
}

// ============================================================
// moving parts, each around its own origin
// ============================================================
function movingMeshes() {
  const out = {}, mk = (n, f) => { const M = new Mesh(); f(M); out[n] = M; };
  mk('ball', (M) => { const p = []; for (let i = 0; i <= 20; i++) { const a = -Math.PI / 2 + Math.PI * i / 20; p.push([Math.max(0, Math.cos(a)) * BALL_R, Math.sin(a) * BALL_R]); } M.lathe(0, 0, p, 32, [255, 255, 255], [MID.solid, 0, 1]); });
  mk('flipper', (M) => {
    const f = FL[0], o = (g) => capsulePts(0, 0, f.len, 0, f.r0 + g, f.r1 + g, 10);
    M.plate(o(-1.4), 1, 14.5, 1.2, ...MM.ivory, { smooth: true });
    M.plate(o(0), 3.4, 11.4, 1.5, ...MM.red, { smooth: true });
    M.plate([[17, -2.6], [f.len - 8, -1.5], [f.len - 5, 0], [f.len - 8, 1.5], [17, 2.6], [14, 0]], 14.4, 14.9, 0.2, ...MM.orange);
    M.lathe(0, 0, [[5.4, 14.4], [5.4, 16], [4.4, 17.2], [2, 17.4], [1.8, 16.6], [0, 16.6]], 16, ...MM.chrome);
  });
  mk('bumper', (M) => {
    M.lathe(0, 0, [[28, 0], [28, 1.6], [26, 3]], 32, ...MM.gun);
    M.lathe(0, 0, [[26, 3], [23, 8], [16, 9.5]], 32, ...MM.black);
    M.lathe(0, 0, [[15, 9], [15, 25]], 28, [36, 230, 130], [MID.glow, 0.2, 0, 0.35]);
    // the ring that kicks the ball: pulled down when it fires
    M.lathe(0, 0, [[20.5, 18], [23, 18.6], [23.4, 20], [23, 21.2], [20.5, 21.6]], 32, MM.chrome[0], [MID.solid, 0.1, 1, 1]);
    for (const a of [0.6, 0.6 + Math.PI]) M.tube([[Math.cos(a) * 18.5, Math.sin(a) * 18.5, 4], [Math.cos(a) * 18.5, Math.sin(a) * 18.5, 20]], 0.9, 6, MM.chrome[0], [MID.solid, 0.1, 1, 1], [1, 0, 0]);
    M.lathe(0, 0, [[21.5, 25], [22.6, 26], [22.4, 28], [20, 30], [12, 32], [0, 32.8]], 36, [40, 235, 130], [MID.cap, 0.12, 0]);
  });
  mk('drop', (M) => { M.box(-7, -2.6, -22, 7, 2.6, 21, 1, [250, 178, 44], [MID.target, 0.3, 0]); });
  mk('cmd', (M) => { M.box(-3, -15.5, 0, 3, 15.5, 25, 1.2, [226, 44, 26], [MID.target, 0.28, 0, 0.5]); M.box(3, -5, 2, 9, 5, 14, 0.6, ...MM.gun); });
  mk('spinner', (M) => { const h = 7.4, w = (T.spinner.x1 - T.spinner.x0) / 2 - 2; M.box(-w, -h, -0.6, w, h, 0.6, 0.3, ...MM.steel); M.box(-w * 0.55, -h * 0.55, -0.9, w * 0.55, h * 0.55, 0.9, 0.2, ...MM.orange); });
  mk('sling', (M) => { const p = [], n = 14; for (let i = 0; i <= n; i++) p.push([i / n, 0]); const v0 = M.v.length; M.sweep(p, bandProf(3.4, 4, 11), MM.red[0], [MID.solid, 0.5, 0, 0], false); for (let i = v0; i < M.v.length; i += 15) M.v[i + 12] = Math.sin(Math.PI * clamp(M.v[i], 0, 1)); });
  mk('knob', (M) => { M.lathe(0, 0, [[3, -9], [9, -8], [9.4, -5], [9, 0], [7, 1.4], [0, 1.6]], 20, ...MM.red); M.lathe(0, 0, [[3, -60], [3, -8]], 10, ...MM.chrome); });
  mk('coil', (M) => { const p = [], n = 130; for (let i = 0; i <= n; i++) { const t = i / n, a = t * 8 * TAU; p.push([Math.cos(a) * 6.6, t, Math.sin(a) * 6.6]); } const v = []; for (const q of p) v.push([q[0], q[1] * 60, q[2]]); M.tube(v, 0.95, 6, ...MM.chrome, [0, 1, 0]); for (let i = 1; i < M.v.length; i += 15) M.v[i] /= 60; });
  // both guns are the same turret in different paint; the barrel points along +x
  const turret = (paint) => (M) => {
    const P1 = [paint, [MID.solid, 0.42, 0.25]], hex = (a, b, k) => [[a, -k], [a, k], [a * 0.55, b], [-a * 0.8, b], [-a, b * 0.6], [-a, -b * 0.6], [-a * 0.8, -b], [a * 0.55, -b]];
    M.plate(hex(15, 13, 6), 0, 8, 1.6, ...P1); M.plate(hex(10.5, 9.5, 4.5), 8, 13, 1.8, ...P1);
    M.box(13, -4.4, 1.6, 20, 4.4, 8.4, 1.4, ...MM.gun);
    M.tube([[18, 0, 5], [34, 0, 5]], 2.5, 12, ...MM.gun); M.tube([[34, 0, 5], [47, 0, 5]], 1.9, 12, ...MM.gun); M.tube([[46.8, 0, 5], [53, 0, 5]], 3.1, 12, ...MM.gun); M.tube([[52.6, 0, 5], [53.2, 0, 5]], 1.4, 8, ...MM.black);
    M.lathe(-3, 3.4, [[4, 13], [4, 14.4], [3, 15.2], [0, 15.4]], 14, ...MM.gun); M.lathe(-3, -4.4, [[2, 13], [2, 15.6], [0, 16]], 10, ...MM.gun);
    M.box(-19, -8, 1.5, -13, 8, 7, 1, ...MM.gun); M.tube([[-9, 7, 12], [-9, 7, 27]], 0.35, 5, ...MM.chrome, [1, 0, 0]);
    for (const y of [-11.5, 8.5]) M.box(-6, y, 2, 6, y + 3, 6, 0.6, ...MM.gun);
  };
  mk('cannon', turret([204, 152, 44])); mk('sentry', turret([190, 38, 26])); mk('wreck', turret([44, 38, 36]));
  mk('sentryArm', (M) => { M.lathe(0, 0, [[17, -7], [20, -5.5], [20, -1.5], [18, 0], [0, 0]], 26, ...MM.steel); M.box(0, -5, -7, 38, 5, -1.6, 1, ...MM.gun); });
  mk('mine', (M) => { M.lathe(0, 0, [[12, 0], [12, 1.6], [9.5, 4], [4, 5], [4, 6.4], [0, 7.4]], 20, ...MM.gun); for (let i = 0; i < 5; i++) { const a = i / 5 * TAU + 0.4; M.lathe(Math.cos(a) * 8, Math.sin(a) * 8, [[1.4, 3.6], [1.2, 6.4], [0, 6.8]], 7, ...MM.steel); } M.lathe(0, 0, [[3.4, 6], [3.2, 8], [0, 9]], 12, [255, 40, 24], [MID.target, 0.2, 0, 1]); });
  return out;
}
