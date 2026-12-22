'use strict';
// ============================================================
// LONGSHOT - the burnt city
// Everything solid is an oriented box or the ground grid. The renderer draws
// the same boxes the bullet is tested against: a hole you can see through is a
// hole you can shoot through.
// ============================================================
const City = {
  boxes: [],              // {c, h, ax, ay, az, q, col, seed, cx, cy, r}
  fires: [], smokes: [], roofs: [], nodes: [], spots: [], mounds: [], craters: [],
  xs: null, ys: null, H: null, barrels: []      // {p, r, boxes, gone}
};

(function () {
  const R = mulberry(41207), rr = (a, b) => a + R() * (b - a), chance = (p) => R() < p;

  // ---------- boxes ----------
  function box(x, y, z, hx, hy, hz, yaw, col, o = {}) {
    const a = yaw / 2, b = (o.tilt || 0) / 2, c = (o.roll || 0) / 2;
    // yaw around z, then tilt around the local x, then roll around the local y
    const cz = Math.cos(a), sz = Math.sin(a), cx = Math.cos(b), sx = Math.sin(b), cy = Math.cos(c), sy = Math.sin(c);
    const q1 = [cz * sx, sz * sx, sz * cx, cz * cx];
    const q = [q1[0] * cy - q1[2] * sy, q1[3] * sy + q1[1] * cy, q1[2] * cy + q1[0] * sy, q1[3] * cy - q1[1] * sy];
    const [i, j, k, w] = q;
    const e = {
      c: [x, y, z], h: [hx, hy, hz], q, col, mat: o.mat || (col[0] > col[1] * 1.35 ? 'brick' : 'concrete'), seed: R(), cx: o.cx === undefined ? x : o.cx, cy: o.cy === undefined ? y : o.cy, r: Math.hypot(hx, hy, hz),
      ax: [1 - 2 * (j * j + k * k), 2 * (i * j + k * w), 2 * (i * k - j * w)],
      ay: [2 * (i * j - k * w), 1 - 2 * (i * i + k * k), 2 * (j * k + i * w)],
      az: [2 * (i * k + j * w), 2 * (j * k - i * w), 1 - 2 * (i * i + j * j)]
    };
    City.boxes.push(e); return e;
  }
  City.box = box;

  // ---------- ground ----------
  const RIM = 1.1;
  function rawGround(x, y) {
    const rim = RIM + (vnoise(x * 0.23 + 5, 3) - 0.5) * smooth(2, 9, Math.abs(x)) * 5 - smooth(4, 60, Math.abs(x)) * 3;
    const t = clamp((y - rim) / 128, 0, 1);
    // falls steeply first and runs out: every point of the slope can be seen from the rim
    let h = RIDGE * (1 - t) * (1 - t);
    const slope = smooth(0, 0.06, t) * (1 - smooth(0.75, 1, t));
    h += slope * ((fbm2(x * 0.09, y * 0.09) - 0.5) * 7 + (vnoise(x * 0.4, y * 0.4) - 0.5) * 1.6);
    if (t <= 0) h += (vnoise(x * 0.7, y * 0.7) - 0.5) * 0.3 * smooth(1.2, 3, Math.hypot(x, y)) + smooth(6, 40, Math.abs(x)) * fbm2(x * 0.06, y * 0.06) * 6;
    h += (vnoise(x * 0.12, y * 0.12) - 0.5) * 0.5 * t;
    // hills around the city close the view
    h += smooth(300, 420, Math.abs(x)) * 46 * fbm2(x * 0.012 + 3, y * 0.012) * t + smooth(700, 950, y) * 70 * fbm2(x * 0.008, 9);
    for (const m of City.mounds) {
      const dx = x - m.x, dy = y - m.y, d = (dx * dx + dy * dy) / (m.r * m.r);
      if (d < 1) h += (1 - d) * (1 - d) * m.h * (0.65 + 0.7 * vnoise(x * 0.5, y * 0.5));
    }
    for (const c of City.craters) {
      const d = Math.hypot(x - c.x, y - c.y) / c.r;
      if (d < 1.5) h += d < 1 ? -c.r * 0.32 * (1 - d * d) : c.r * 0.1 * Math.sin((d - 1) * TAU);
    }
    return h;
  }
  function axis(list) { const out = [list[0][0]]; for (const [, to, step] of list) while (out[out.length - 1] < to - 1e-3) out.push(Math.min(to, out[out.length - 1] + step)); return Float32Array.from(out); }
  function bakeGround() {
    const X = axis([[-420, -260, 10], [0, -40, 3], [0, -12, 1.5], [0, 12, 0.6], [0, 40, 1.5], [0, 260, 3], [0, 420, 10]]);
    const Y = axis([[-26, -7, 1.6], [0, 9, 0.5], [0, 60, 1.5], [0, 700, 3], [0, 1000, 12]]);
    const H = new Float32Array(X.length * Y.length);
    for (let j = 0; j < Y.length; j++) for (let i = 0; i < X.length; i++) H[j * X.length + i] = rawGround(X[i], Y[j]);
    City.xs = X; City.ys = Y; City.H = H;
  }
  function seek(A, v) { let a = 0, b = A.length - 2; while (a < b) { const m = (a + b + 1) >> 1; if (A[m] <= v) a = m; else b = m - 1; } return a; }
  City.ground = function (x, y) {
    const X = City.xs, Y = City.ys, i = seek(X, x), j = seek(Y, y), n = X.length, H = City.H;
    const u = clamp((x - X[i]) / (X[i + 1] - X[i]), 0, 1), v = clamp((y - Y[j]) / (Y[j + 1] - Y[j]), 0, 1), k = j * n + i;
    return (H[k] * (1 - u) + H[k + 1] * u) * (1 - v) + (H[k + n] * (1 - u) + H[k + n + 1] * u) * v;
  };
  City.slope = (x, y) => [(City.ground(x + 1, y) - City.ground(x - 1, y)) / 2, (City.ground(x, y + 1) - City.ground(x, y - 1)) / 2];

  // ---------- buildings ----------
  const BAY = 4.2, STOREY = 3.6;
  const WALLS = [[0.27, 0.245, 0.225], [0.33, 0.305, 0.28], [0.25, 0.15, 0.11], [0.29, 0.195, 0.15], [0.21, 0.205, 0.21], [0.35, 0.30, 0.245]];
  function building(cx, cy, yaw, nx, ny, floors, dmg) {
    const wall = WALLS[(R() * WALLS.length) | 0], slab = [0.215, 0.20, 0.195], th = 0.2;
    const co = Math.cos(yaw), si = Math.sin(yaw), W = nx * BAY, D = ny * BAY;
    const at = (x, y) => [cx + x * co - y * si, cy + x * si + y * co];
    const put = (x, y, z, hx, hy, hz, turned, col, o) => { const p = at(x, y); return box(p[0], p[1], z, hx, hy, hz, yaw + (turned ? Math.PI / 2 : 0), col, { cx, cy, ...o }); };
    // the bite: one corner took the blast, the building gets lower towards it
    const bx = chance(0.5) ? 0 : nx, by = chance(0.72) ? 0 : ny, reach = Math.hypot(nx, ny) * rr(0.55, 1.05), s0 = rr(0, 99);
    const top = (u, v) => { const d = Math.hypot(u - bx, v - by) / reach; return floors * (1 - dmg * (1 - smooth(0, 1, d))) - vnoise(u * 0.9 + s0, v * 0.9) * 0.9 * dmg; };
    const shade = () => { const k = rr(0.86, 1.1); return [wall[0] * k, wall[1] * k, wall[2] * k]; };
    const side = [[0, 1, nx, -D / 2, false, 0], [0, 1, nx, D / 2, false, ny], [0, 1, ny, -W / 2, true, 0], [0, 1, ny, W / 2, true, nx]];
    for (let f = 0; f < floors; f++) {
      const z = f * STOREY;
      for (const [, , n, off, turned, edge] of side) for (let i = 0; i < n; i++) {
        const u = turned ? edge : i + 0.5, v = turned ? i + 0.5 : edge, t = top(u, v), a = (i - n / 2) * BAY;
        const w = (al, zz, hl, hz, o) => { const c = shade(); return turned ? put(off, al, zz, hl, th, hz, true, c, o) : put(al, off, zz, hl, th, hz, false, c, o); };
        if (t < f + 0.12) continue;
        const full = t > f + 0.85, hz = full ? STOREY / 2 : STOREY / 2 * clamp(t - f, 0.15, 0.85) * rr(0.8, 1.1);
        w(a + 0.45, z + hz, 0.45, hz);                                             // pier
        if (i === n - 1) w(a + BAY - 0.2, z + hz * rr(0.8, 1), 0.2, hz * rr(0.8, 1));
        const kind = hash2(i * 7 + edge * 13 + (turned ? 31 : 0), (s0 * 10 | 0) + (f === 0 ? 1 : 0));
        if (full && kind > 0.86) { w(a + 0.9 + (BAY - 0.9) / 2, z + STOREY / 2, (BAY - 0.9) / 2, STOREY / 2); continue; }   // closed bay
        if (!(f === 0 && kind < 0.3) && !chance(0.12)) { const h = full ? 0.5 : Math.min(0.5, hz * 0.7); w(a + 0.9 + (BAY - 0.9) / 2, z + h, (BAY - 0.9) / 2, h); }   // sill
        if (full && !chance(0.1)) w(a + 0.9 + (BAY - 0.9) / 2, z + STOREY - 0.35, (BAY - 0.9) / 2, 0.35);                       // lintel
        if (full && chance(0.16)) { const b = w(a + 0.9 + (BAY - 0.9) / 2, z + 1.9, 0.05, 0.95); b.col = [0.13, 0.1, 0.085]; }  // window bar
      }
      for (let iy = 0; iy < ny; iy++) for (let ix = 0; ix < nx; ix++) {
        const t = top(ix + 0.5, iy + 0.5), x = (ix + 0.5 - nx / 2) * BAY, y = (iy + 0.5 - ny / 2) * BAY, zt = z + STOREY - 0.14;
        if (t > f + 0.95) {
          put(x, y, zt, BAY / 2, BAY / 2, 0.14, false, slab);
          if (t < f + 1.55 || f === floors - 1) City.roofs.push({ p: [...at(x, y), zt + 0.14], cx, cy, edge: ix === 0 || iy === 0 || ix === nx - 1 });
          if ((ix + iy) % 2 === 0 && ix > 0 && iy > 0) put(x - BAY / 2, y - BAY / 2, z + STOREY / 2, 0.22, 0.22, STOREY / 2, false, slab);
        } else if (t > f + 0.45 && chance(0.55)) {                                 // a slab hanging into the gap
          const s = chance(0.5) ? 1 : -1; put(x, y, z + STOREY * rr(0.35, 0.6), BAY / 2 * rr(0.6, 1), BAY / 2 * rr(0.7, 1), 0.14, chance(0.5), slab, { tilt: s * rr(0.35, 0.8), roll: rr(-0.2, 0.2) });
        }
      }
    }
    const hole = at((bx / nx - 0.5) * W, (by / ny - 0.5) * D);
    City.mounds.push({ x: hole[0], y: hole[1], r: rr(8, 13), h: rr(1.6, 3.6) * (0.5 + dmg * 0.6) });
    return { hole, W, D };
  }
  function car(x, y, yaw) {
    const col = pickR([[0.17, 0.11, 0.085], [0.21, 0.145, 0.105], [0.12, 0.12, 0.125], [0.24, 0.12, 0.07]]), z = City.ground(x, y), r = rr(-0.06, 0.06);
    const co = Math.cos(yaw), si = Math.sin(yaw), P = (a, b) => [x + a * co - b * si, y + a * si + b * co];
    box(x, y, z + 0.62, 0.92, 2.2, 0.32, yaw, col, { roll: r, mat: 'tin' });
    let p = P(0, -0.25); box(p[0], p[1], z + 1.36, 0.76, 1.05, 0.06, yaw, col, { roll: r, mat: 'tin' });
    for (const [a, b] of [[-0.72, 0.75], [0.72, 0.75], [-0.72, -1.25], [0.72, -1.25]]) { p = P(a, b); box(p[0], p[1], z + 1.14, 0.05, 0.05, 0.24, yaw, col, { mat: 'tin' }); }
    for (const [a, b] of [[-0.85, 1.4], [0.85, 1.4], [-0.85, -1.4], [0.85, -1.4]]) if (chance(0.8)) { p = P(a, b); box(p[0], p[1], z + 0.3, 0.12, 0.3, 0.3, yaw, [0.06, 0.055, 0.05], { mat: 'tin' }); }
  }
  const pickR = (a) => a[(R() * a.length) | 0];

  City.build = function () {
    const lots = [];
    for (let j = 0; j < ROWS; j++) for (let i = 0; i < COLS; i++) {
      const x = (i - (COLS - 1) / 2) * LOT, y = CITY_Y + j * LOT, side = Math.abs(i - (COLS - 1) / 2) / 4, back = j / (ROWS - 1);
      const k = R();
      // low in front and in the middle, high at the back and the sides: the ridge looks over it
      let floors = Math.round(1.1 + back * 3.1 + side * 1.6 + rr(-0.7, 1.1));
      if (j >= ROWS - 2 && k > 0.6) floors += 4;
      floors = clamp(floors, 1, 9);
      if (k < 0.13) { City.craters.push({ x: x + rr(-6, 6), y: y + rr(-6, 6), r: rr(6, 11) }); lots.push({ x, y, open: true }); continue; }
      if (k < 0.24) { for (let n = 0; n < 4; n++) City.mounds.push({ x: x + rr(-11, 11), y: y + rr(-11, 11), r: rr(7, 12), h: rr(1.2, 3) }); lots.push({ x, y, open: true }); }
      const small = k < 0.24, nx = small ? 3 : 4 + (R() * 5 | 0), ny = small ? 2 : 3 + (R() * 4 | 0);
      const b = building(x + rr(-2, 2), y + rr(-2, 2), rr(-0.05, 0.05) + (chance(0.12) ? rr(-0.2, 0.2) : 0), nx, ny, small ? 1 : floors, small ? 1 : rr(0.45, 0.95));
      lots.push({ x, y, b });
    }
    for (let n = 0; n < 16; n++) City.craters.push({ x: rr(-230, 230), y: rr(165, 640), r: rr(2, 5) });
    bakeGround();
    // burnt-out cars at the kerbs, lamps, scattered blocks
    for (let n = 0; n < 95; n++) {
      const along = chance(0.5), i = Math.floor(rr(0, 10)) - 5, j = Math.floor(rr(0, 10)), s = (chance(0.5) ? 1 : -1) * rr(5.4, 7.4);
      if (along) car((i + 0.5) * LOT + s, CITY_Y - LOT / 2 + rr(0, LOT * 9), rr(-0.2, 0.2) + (chance(0.15) ? 1.2 : 0));
      else car(rr(-235, 235), CITY_Y - LOT / 2 + j * LOT + s, Math.PI / 2 + rr(-0.2, 0.2));
    }
    for (let i = -5; i < 5; i++) for (let y = CITY_Y - 10; y < 660; y += 31) {
      if (chance(0.45)) continue;
      const x = (i + 0.5) * LOT + 8.6, z = City.ground(x, y), t = rr(-0.12, 0.12) + (chance(0.2) ? 0.7 : 0), h = 3.6;
      box(x, y + Math.sin(-t) * h, z + Math.cos(t) * h, 0.07, 0.07, h, 0, [0.12, 0.1, 0.09], { tilt: t, mat: 'tin' });
      if (Math.abs(t) < 0.2) box(x - 0.8, y + Math.sin(-t) * h * 2, z + h * 2 - 0.05, 0.85, 0.06, 0.05, 0, [0.12, 0.1, 0.09], { mat: 'tin' });
    }
    for (const m of City.mounds) for (let n = 0; n < 9; n++) {
      const a = rr(0, TAU), d = m.r * Math.sqrt(R()), x = m.x + Math.cos(a) * d, y = m.y + Math.sin(a) * d, s = rr(0.2, 0.9);
      box(x, y, City.ground(x, y) + s * 0.2, s * rr(0.6, 1.6), s * rr(0.4, 1), s * rr(0.2, 0.5), rr(0, 3), pickR(WALLS), { tilt: rr(-0.7, 0.7), roll: rr(-0.5, 0.5) });
    }
    grid();
    // fires in the ruins; some of them carry a column of smoke
    const burning = lots.filter((l) => l.b);
    for (let n = 0; n < 15; n++) {
      const l = burning.splice((R() * burning.length) | 0, 1)[0], x = l.b.hole[0], y = l.b.hole[1];
      City.fires.push({ p: [x, y, City.ground(x, y) + 0.4], r: rr(1.4, 3.4) });
      if (n < 9) City.smokes.push({ p: [x, y, City.ground(x, y) + 3], r: rr(2.4, 5), h: rr(70, 170) });
    }
    network();
    barrels();
  };

  // ---------- red barrels ----------
  // They stand in streets the ridge can see, a third of the places hold two. Placed after
  // everything else and with numbers of their own, so the city stays what it was.
  function barrels() {
    const R2 = mulberry(5303), eye = City.eye, places = [], red = [0.62, 0.045, 0.02], band = [0.75, 0.5, 0.08];
    const stands = (x, y) => { const z = City.ground(x, y); return City.sees(eye, [x, y, z + 0.5]) && City.sees(eye, [x, y, z + 1.2]) && [[0.9, 0], [0, 0.9], [-0.9, 0], [0, -0.9]].every(([a, b]) => !City.cast([x, y, z + 0.8], [x + a, y + b, z + 0.8])) && !City.cast([x, y, z + 3], [x, y, z + 0.3]); };
    const put = (x, y) => {
      const z = City.ground(x, y), id = City.barrels.length, b = { p: [x, y, z + 0.65], boxes: [], gone: false };
      // two squares turned against each other read as round
      for (const [h, hz, col, yaw] of [[0.46, 0.65, red, 0], [0.46, 0.65, red, Math.PI / 4], [0.5, 0.07, band, 0], [0.5, 0.07, band, Math.PI / 4]]) { const e = box(x, y, z + (col === band ? 0.95 : 0.65), h, h, hz, yaw, col, { mat: 'tin' }); e.barrel = id; e.gone = false; bin(e); b.boxes.push(e); }
      City.barrels.push(b);
    };
    const pool = City.spots.filter((s) => s.d > 240 && s.d < 540 && Math.abs(s.p[0]) < s.p[1] * 0.6);
    while (pool.length && places.length < 22) {
      const s = pool.splice((R2() * pool.length) | 0, 1)[0];
      // beside the middle of the street: which way is "beside" depends on where the street runs
      const upright = Math.abs(((s.p[0] / LOT) % 1 + 1) % 1 - 0.5) < 0.01, off = (R2() < 0.5 ? -1 : 1) * (1 + R2() * 3.6);
      const x = s.p[0] + (upright ? off : 0), y = s.p[1] + (upright ? 0 : off);
      if (places.some((q) => Math.hypot(q[0] - x, q[1] - y) < 30) || !stands(x, y)) continue;
      places.push([x, y]); put(x, y);
      if (places.length % 3 === 0) { const nx = x + (upright ? 0 : 2.4), ny = y + (upright ? 2.4 : 0); if (stands(nx, ny)) put(nx, ny); }
    }
  }
  City.drop = (b, gone = true) => { b.gone = gone; for (const e of b.boxes) e.gone = gone; };
  City.restore = () => { for (const b of City.barrels) City.drop(b, false); };

  // ---------- ray casts ----------
  const CELL = 9, GX = 60, GY = 90, OX = -270, OY = -20; let cells = null;
  function grid() {
    cells = Array.from({ length: GX * GY }, () => []);
    for (const b of City.boxes) bin(b);
  }
  function bin(b) {
      const ex = Math.abs(b.ax[0]) * b.h[0] + Math.abs(b.ay[0]) * b.h[1] + Math.abs(b.az[0]) * b.h[2], ey = Math.abs(b.ax[1]) * b.h[0] + Math.abs(b.ay[1]) * b.h[1] + Math.abs(b.az[1]) * b.h[2];
      const x0 = clamp(Math.floor((b.c[0] - ex - OX) / CELL), 0, GX - 1), x1 = clamp(Math.floor((b.c[0] + ex - OX) / CELL), 0, GX - 1);
      const y0 = clamp(Math.floor((b.c[1] - ey - OY) / CELL), 0, GY - 1), y1 = clamp(Math.floor((b.c[1] + ey - OY) / CELL), 0, GY - 1);
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) cells[y * GX + x].push(b);
  }
  function boxT(b, p, d) {     // entry of the ray p + d*t into the box, or 2 when it misses within t <= 1
    const x = b.c[0] - p[0], y = b.c[1] - p[1], z = b.c[2] - p[2];
    let lo = 0, hi = 1; b.hit = null;
    for (let k = 0; k < 3; k++) {
      const a = k === 0 ? b.ax : k === 1 ? b.ay : b.az, e = a[0] * x + a[1] * y + a[2] * z, f = a[0] * d[0] + a[1] * d[1] + a[2] * d[2], h = b.h[k];
      if (Math.abs(f) < 1e-9) { if (Math.abs(e) > h) return 2; continue; }
      let t0 = (e - h) / f, t1 = (e + h) / f, s = -1; if (t0 > t1) { const t = t0; t0 = t1; t1 = t; s = 1; }
      if (t0 > lo) { lo = t0; b.hit = [a[0] * s, a[1] * s, a[2] * s]; }
      if (t1 < hi) hi = t1; if (lo > hi) return 2;
    }
    return lo;
  }
  // first solid thing between two points: {t, p, n, ground} or null
  City.cast = function (a, b) {
    const D = sub(b, a), n = Math.max(1, Math.ceil(Math.hypot(D[0], D[1]) / CELL)), d = [D[0] / n, D[1] / n, D[2] / n];
    let p = a.slice(), ga = p[2] - City.ground(p[0], p[1]);
    for (let i = 0; i < n; i++) {
      let best = 2, nn = null, soil = false, who, mat;
      const q = add(p, d);
      if (cells && Math.min(p[2], q[2]) < 40) {
        const x0 = Math.floor((Math.min(p[0], q[0]) - OX) / CELL), x1 = Math.floor((Math.max(p[0], q[0]) - OX) / CELL), y0 = Math.floor((Math.min(p[1], q[1]) - OY) / CELL), y1 = Math.floor((Math.max(p[1], q[1]) - OY) / CELL);
        for (let y = Math.max(0, y0); y <= y1 && y < GY; y++) for (let x = Math.max(0, x0); x <= x1 && x < GX; x++) for (const o of cells[y * GX + x]) { if (o.gone) continue; const t = boxT(o, p, d); if (t < best) { best = t; nn = o.hit; who = o.barrel; mat = o.mat; } }
      }
      // the ground in three steps per cell
      let g0 = ga;
      for (let k = 1; k <= 3; k++) {
        const t = k / 3, g1 = p[2] + d[2] * t - City.ground(p[0] + d[0] * t, p[1] + d[1] * t);
        if (g1 <= 0) { const h = t - (g0 > 0 ? -g1 / (g0 - g1) : 1) / 3; if (h < best) { best = Math.max(0, h); soil = true; } g0 = g1; break; }
        g0 = g1;
      }
      if (best <= 1) { const s = City.slope(p[0] + d[0] * best, p[1] + d[1] * best); return { t: (i + best) / n, p: add(p, d, best), n: soil || !nn ? norm([-s[0], -s[1], 1]) : nn, ground: soil, barrel: soil ? undefined : who, mat: soil || !mat ? 'earth' : mat }; }
      ga = g0; p = q;
    }
    return null;
  };
  City.sees = (eye, p) => !City.cast(eye, p);

  // ---------- streets: crossings, visible places ----------
  function network() {
    const eye = [0, 0, City.ground(0, 0) + EYE_H], N = COLS + 1;
    for (let j = 0; j <= ROWS; j++) for (let i = 0; i < N; i++) { const x = (i - N / 2 + 0.5) * LOT, y = CITY_Y - LOT / 2 + j * LOT; City.nodes.push({ i, j, x, y, id: j * N + i, next: [] }); }
    const seen = (x, y) => City.sees(eye, [x, y, City.ground(x, y) + 1.5]);
    for (const a of City.nodes) for (const [di, dj] of [[1, 0], [0, 1]]) {
      const i = a.i + di, j = a.j + dj; if (i >= N || j > ROWS) continue;
      const b = City.nodes[j * N + i]; let v = 0;
      for (const t of [0.15, 0.38, 0.62, 0.85]) { const x = lerp(a.x, b.x, t), y = lerp(a.y, b.y, t); if (seen(x, y)) { v += 0.25; City.spots.push({ p: [x, y], near: t < 0.5 ? a : b, d: Math.hypot(x, y) }); } }
      a.next.push({ to: b, vis: v }); b.next.push({ to: a, vis: v });
    }
    // a spitter never leaves its roof, so all of it has to be in view or the wave could not be finished
    City.roofs = City.roofs.filter((r) => r.p[2] > 3 && [0.35, 0.9, 1.4, 1.9].every((z) => [-0.4, 0.4].every((x) => City.sees(eye, [r.p[0] + x, r.p[1], r.p[2] + z]))) && City.sees([r.p[0], r.p[1], r.p[2] + 2.4], [r.p[0], r.p[1], r.p[2] + 0.2]));
    City.eye = eye;
  }
  // a way from a crossing to the foot of the ridge. Seen streets are cheaper, so the horde
  // spends most of its march in view; the random part keeps the ways apart.
  City.route = function (from) {
    const cost = new Map([[from, 0]]), prev = new Map(), open = [from], done = new Set(); let end = null;
    while (open.length) {
      let k = 0; for (let i = 1; i < open.length; i++) if (cost.get(open[i]) < cost.get(open[k])) k = i;
      const a = open.splice(k, 1)[0]; if (done.has(a)) continue; done.add(a);
      if (a.j === 0) { end = a; break; }
      for (const e of a.next) { if (e.to.j > a.j) continue; const c = cost.get(a) + 1 + (1 - e.vis) * 1.6 + Math.random() * 1.3; if (!cost.has(e.to) || c < cost.get(e.to)) { cost.set(e.to, c); prev.set(e.to, a); open.push(e.to); } }
    }
    const way = []; for (let n = end; n; n = prev.get(n)) way.unshift([n.x, n.y]);
    return way;
  };
})();
