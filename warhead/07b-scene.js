'use strict';
// ============================================================
// WARHEAD - 3D view of the table
// The physics stays in the table plane; this file only draws it. A
// camera looks at the table from the front and above, like a player
// standing at the machine (mild perspective). The painted playfield is
// warped into that view once per resize, every fixed part (walls,
// posts, slingshots, ramps, cabinet) is an extruded solid pre-rendered
// in far-to-near order, and every moving part is drawn per frame in the
// same order; after each moving part the fixed parts in front of it are
// drawn again, clipped to it, so balls vanish behind walls and under
// ramps correctly.
// ============================================================
const CAM = { el: 41 * Math.PI / 180, dist: 2600, tx: 282, ty: 560, F: 1, OX: 0, OY: 0, cx: 0, cy: 0, cz: 0, fy: 0, fz: 0, uy: 0, uz: 0 };
// elevation of the view in degrees: lower on wide screens (more depth),
// steeper on tall ones so the table fills a phone held upright
function camInit(deg) {
  CAM.el = deg * Math.PI / 180;
  const c = Math.cos(CAM.el), s = Math.sin(CAM.el);
  CAM.cx = CAM.tx; CAM.cy = CAM.ty + CAM.dist * c; CAM.cz = CAM.dist * s;
  CAM.fy = -c; CAM.fz = -s;            // forward: toward the table and down
  CAM.uy = CAM.fz; CAM.uz = -CAM.fy;   // screen up = forward x right
}
camInit(41);

// table point -> screen (CSS px); s = px per table unit there, d = distance (sort key)
function P(x, y, z = 0) {
  const dy = y - CAM.cy, dz = z - CAM.cz;
  const d = dy * CAM.fy + dz * CAM.fz;
  const k = CAM.F / d;
  return { x: CAM.OX + (x - CAM.cx) * k, y: CAM.OY - (dy * CAM.uy + dz * CAM.uz) * k, s: k, d };
}
// Painter's order: by the base of a part on the table (its row), not its
// centre - a tall wall behind a low rail must not count as nearer. At the
// same row, parts farther out to the side are behind (the camera is centred).
function depthAt(x, y) { return P(x, y, 0).d + Math.abs(x - CAM.cx) * 0.04; }
// fit the table (with its cabinet walls) into a screen rectangle
function camFit(rx, ry, rw, rh, top = false) {
  CAM.F = 1; CAM.OX = 0; CAM.OY = 0;
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const [x, y, z] of [[0, 0, 0], [TW, 0, 0], [0, TH, 0], [TW, TH, 0], [0, 0, 50], [TW, 0, 50], [0, TH, 24], [TW, TH, 24]]) {
    const p = P(x, y, z);
    x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x); y0 = Math.min(y0, p.y); y1 = Math.max(y1, p.y);
  }
  const F = Math.min(rw / (x1 - x0), rh / (y1 - y0));
  CAM.F = F;
  CAM.OX = rx + (rw - (x1 - x0) * F) / 2 - x0 * F;
  const oy = top ? 0 : (rh - (y1 - y0) * F) / 2;
  CAM.OY = ry + oy - y0 * F;
  return { x: rx + (rw - (x1 - x0) * F) / 2, y: ry + oy, w: (x1 - x0) * F, h: (y1 - y0) * F };
}
// local affine map of the plane z around (x, y): lets flat art (lamps, sprites, text) be drawn in table units
function planeAt(g, x, y, z = 0) {
  const p = P(x, y, z), u = P(x + 1, y, z), v = P(x, y + 1, z);
  g.transform(u.x - p.x, u.y - p.y, v.x - p.x, v.y - p.y, p.x, p.y);
}

// ---------- 2D helpers ----------
function hull(pts) {
  if (pts.length < 3) return pts;
  const p = pts.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  const cr = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const lo = [], up = [];
  for (const q of p) { while (lo.length >= 2 && cr(lo[lo.length - 2], lo[lo.length - 1], q) <= 0) lo.pop(); lo.push(q); }
  for (let i = p.length - 1; i >= 0; i--) { const q = p[i]; while (up.length >= 2 && cr(up[up.length - 2], up[up.length - 1], q) <= 0) up.pop(); up.push(q); }
  up.pop(); lo.pop();
  return lo.concat(up);
}
function pathPts(g, pts) { g.beginPath(); pts.forEach((q, i) => i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])); g.closePath(); }
const proj2 = (x, y, z) => { const p = P(x, y, z); return [p.x, p.y]; };
function circlePts(x, y, r, n = 14) { const o = []; for (let i = 0; i < n; i++) { const a = i / n * TAU; o.push([x + Math.cos(a) * r, y + Math.sin(a) * r]); } return o; }
function capsulePts(ax, ay, bx, by, r0, r1 = r0, n = 6) {
  const t = Math.atan2(by - ay, bx - ax), o = [];
  for (let i = 0; i <= n; i++) { const a = t + Math.PI / 2 + Math.PI * i / n; o.push([ax + Math.cos(a) * r0, ay + Math.sin(a) * r0]); }
  for (let i = 0; i <= n; i++) { const a = t - Math.PI / 2 + Math.PI * i / n; o.push([bx + Math.cos(a) * r1, by + Math.sin(a) * r1]); }
  return o;
}

// ---------- solids ----------
// A shape is a list of layers: { pts: [[sx,sy],...], fill, stroke, lw, alpha }.
// extrude(): side silhouette (hull of bottom and top outlines) + top face.
function extrude(outline, z0, z1, side, top, edge) {
  const all = [];
  for (const [x, y] of outline) { all.push(proj2(x, y, z0), proj2(x, y, z1)); }
  const layers = [{ pts: hull(all), fill: side }];
  const tp = outline.map(([x, y]) => proj2(x, y, z1));
  layers.push({ pts: tp, fill: top, stroke: edge, lw: 0.8 });
  return layers;
}
function drawLayers(g, layers) {
  for (const l of layers) {
    if (!l.pts.length) continue;
    pathPts(g, l.pts);
    if (l.alpha !== undefined) g.globalAlpha = l.alpha;
    if (l.fill) { g.fillStyle = l.fill; g.fill(); }
    if (l.stroke) { g.strokeStyle = l.stroke; g.lineWidth = l.lw || 1; g.stroke(); }
    if (l.alpha !== undefined) g.globalAlpha = 1;
  }
}
function layersBox(layers) {
  let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9;
  for (const l of layers) for (const [x, y] of l.pts) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  return [x0 - 1, y0 - 1, x1 + 1, y1 + 1];
}
const MATCOL = {
  metal: { side: '#555a60', top: '#c9ced3', edge: 'rgba(255,255,255,0.55)' },
  rubber: { side: '#151111', top: '#2c2727', edge: 'rgba(255,255,255,0.18)' },
  plastic: { side: 'rgba(255,128,48,0.42)', top: 'rgba(255,190,130,0.62)', edge: 'rgba(255,235,210,0.8)' },
  wood: { side: '#33231a', top: '#58402e', edge: null },
  chrome: { side: '#7d838a', top: '#e8ecef', edge: '#ffffff' }
};
// faces turned toward the light (from the upper left, behind the player) are brighter
function lit(hex, nx, ny) { return hex[0] === '#' ? shade(hex, clamp(-nx * 22 + ny * 14, -30, 30)) : hex; }

// ============================================================
// Static scene: built once per layout
// ============================================================
const SCENE = { pieces: [], grid: null, cell: 48, rect: null, floor: null, stat: null, outline: null };

function addPiece(list, layers, d, shadow) { list.push({ layers, d, bb: layersBox(layers), shadow }); }
// wall segment, chunked so that depth sorting stays local
function wallPieces(list, ax, ay, bx, by, r, z0, z1, matName, tall) {
  const m = MATCOL[matName];
  const len = Math.hypot(bx - ax, by - ay), n = Math.max(1, Math.ceil(len / 24));
  const nx = -(by - ay) / (len || 1), ny = (bx - ax) / (len || 1);
  const fx = ny < 0 ? -nx : nx, fy = Math.abs(ny);
  for (let i = 0; i < n; i++) {
    const t0 = i / n, t1 = (i + 1) / n;
    const x0 = ax + (bx - ax) * t0, y0 = ay + (by - ay) * t0, x1 = ax + (bx - ax) * t1, y1 = ay + (by - ay) * t1;
    const out = capsulePts(x0, y0, x1, y1, r, r, 5);
    // no outline around each chunk's top (its rounded ends would show as
    // scallops along the wall); a thin highlight runs along the top instead
    const layers = extrude(out, z0, z1, lit(m.side, fx, fy), lit(m.top, fx, fy));
    // the highlight reaches back over the joint, where the next chunk's rounded end covers it
    const hw = Math.max(0.5, r * 0.22), ux = (x1 - x0) / (len / n), uy = (y1 - y0) / (len / n);
    const hx0 = x0 - ux * r, hy0 = y0 - uy * r, hx1 = x1 + ux * r * 0.2, hy1 = y1 + uy * r * 0.2;
    if (m.edge) layers.push({ pts: [proj2(hx0 + nx * hw, hy0 + ny * hw, z1 + 0.05), proj2(hx1 + nx * hw, hy1 + ny * hw, z1 + 0.05), proj2(hx1 - nx * hw, hy1 - ny * hw, z1 + 0.05), proj2(hx0 - nx * hw, hy0 - ny * hw, z1 + 0.05)], fill: m.edge });
    const sh = (z1 - z0) * (tall ? 0.35 : 0.5);
    addPiece(list, layers, depthAt((x0 + x1) / 2, (y0 + y1) / 2), { pts: out.map(([x, y]) => [x + sh * 0.45, y + sh * 0.6]) });
  }
}
// rubber-ringed post: metal pole, rubber ring, nylon cap
function postPiece(list, x, y, r, h = 20) {
  const layers = [
    ...extrude(circlePts(x, y, Math.max(2, r * 0.38), 10), 0, h, '#7d838a', '#e8ecef'),
    ...extrude(circlePts(x, y, r, 14), 3, 11, '#141111', '#2b2626', 'rgba(255,255,255,0.2)'),
    ...extrude(circlePts(x, y, Math.max(2.6, r * 0.5), 10), h, h + 2.5, '#b8b0a2', '#f4efe6')
  ];
  addPiece(list, layers, depthAt(x, y), { pts: circlePts(x + 6, y + 9, r) });
}

function buildScene(rect) {
  const L = [];
  // ---- cabinet: wooden walls outside the chrome inner rail ----
  const wood = [];
  const arc = arcPts(282, 272, 278, Math.PI, TAU, 40);
  wood.push([4, 1040], [4, 272], ...arc, [560, 272], [560, 1040]);
  for (let i = 0; i < wood.length - 1; i++) wallPieces(L, wood[i][0], wood[i][1], wood[i + 1][0], wood[i + 1][1], 9, 0, 48, 'wood', true);
  // ---- every collider that is a wall ----
  for (const c of COLL) {
    if (!c.draw || c.kind === 'drop' || c.kind === 'cmd' || c.kind === 'bumper' || c.kind === 'plunger' || c.kind === 'sling') continue;
    if (c.t === 'c') { if (c.kind === 'post') postPiece(L, c.x, c.y, c.r); continue; }
    if (c.kind === 'gate') {
      // wire gate on two small posts
      const layers = [];
      const n = 6;
      for (let i = 0; i <= n; i++) {
        const t = i / n, x = c.ax + (c.bx - c.ax) * t, y = c.ay + (c.by - c.ay) * t;
        layers.push({ pts: [proj2(x - 0.6, y, 2), proj2(x + 0.6, y, 2), proj2(x + 0.6, y, 16), proj2(x - 0.6, y, 16)], fill: 'rgba(200,206,212,0.85)' });
      }
      layers.push({ pts: [proj2(c.ax, c.ay, 16), proj2(c.bx, c.by, 16), proj2(c.bx, c.by, 17.5), proj2(c.ax, c.ay, 17.5)], fill: '#e8ecef' });
      addPiece(L, layers, depthAt((c.ax + c.bx) / 2, (c.ay + c.by) / 2));
      continue;
    }
    const isShell = T.shell.includes(c);
    const mat = c.mat === 'plastic' ? 'plastic' : c.mat === 'rubber' ? 'rubber' : isShell ? 'chrome' : 'metal';
    const z0 = c.mat === 'rubber' ? 3 : 0, z1 = c.mat === 'rubber' ? 11 : isShell ? 20 : c.mat === 'plastic' ? 16 : 14;
    wallPieces(L, c.ax, c.ay, c.bx, c.by, c.r, z0, z1, mat);
  }
  // ---- slingshots: posts and a plastic cover; the kicking rubber moves (drawn live) ----
  for (const sl of T.slings) {
    for (const p of [sl.A, sl.B, sl.C]) postPiece(L, p[0], p[1], 6, 22);
    const tri = [sl.A, sl.B, sl.C];
    const cx = (sl.A[0] + sl.B[0] + sl.C[0]) / 3, cy = (sl.A[1] + sl.B[1] + sl.C[1]) / 3;
    const grow = tri.map(([x, y]) => [x + (x - cx) * 0.12, y + (y - cy) * 0.12]);
    const layers = extrude(grow, 22, 24, 'rgba(160,50,20,0.8)', 'rgba(255,130,50,0.72)', 'rgba(255,225,190,0.85)');
    addPiece(L, layers, depthAt(cx, cy) + 0.5, { pts: grow.map(([x, y]) => [x + 10, y + 13]) });
  }
  // ---- spinner posts ----
  for (const x of [T.spinner.x0 - 1, T.spinner.x1 + 1]) addPiece(L, extrude(circlePts(x, T.spinner.y, 1.6, 8), 0, 22, '#7d838a', '#e8ecef'), depthAt(x, T.spinner.y));
  // ---- ramps and wire rails ----
  for (const key of ['bunker', 'supply', 'ridge']) rampPieces(L, RAILS[key]);
  // ---- apron lip and the front rail of the cabinet ----
  const apronEdge = [[16, 960], [154, 960], [176, 1000], [344, 1000], [366, 960], [502, 960]];
  for (let i = 0; i < apronEdge.length - 1; i++) wallPieces(L, apronEdge[i][0], apronEdge[i][1], apronEdge[i + 1][0], apronEdge[i + 1][1], 1.5, 0, 6, 'chrome');
  wallPieces(L, 0, 1048, TW, 1048, 6, 0, 10, 'wood', true);

  L.sort((a, b) => b.d - a.d);
  SCENE.pieces = L;
  // spatial grid of the pieces' screen boxes for the redraw-in-front pass
  const cs = SCENE.cell, grid = new Map();
  L.forEach((p, i) => {
    p.i = i;
    for (let gx = Math.floor(p.bb[0] / cs); gx <= Math.floor(p.bb[2] / cs); gx++)
      for (let gy = Math.floor(p.bb[1] / cs); gy <= Math.floor(p.bb[3] / cs); gy++) {
        const k = gx * 4096 + gy;
        let a = grid.get(k);
        if (!a) grid.set(k, a = []);
        a.push(p);
      }
  });
  SCENE.grid = grid;
  SCENE.rect = rect;
  SCENE.outline = [[20, 1040], [20, 272], ...arcPts(282, 272, 262, Math.PI, TAU, 24), [544, 272], [544, 1040]].map(([x, y]) => proj2(x, y, 0));
  paintFloor(rect);
  paintStatic(rect);
}

// a ramp is a chain of short plastic troughs (or two wires) at the rail's height
function rampPieces(L, r) {
  const step = 12, w = r.wire ? 6 : 13;
  const pts = [];
  for (let s = 0; s <= r.len; s += step) pts.push(railAt(r, s));
  pts.push(railAt(r, r.len));
  for (let i = 0; i < pts.length - 1; i++) {
    const a = pts[i], b = pts[i + 1];
    const nx = -a.ty, ny = a.tx, mx = -b.ty, my = b.tx;
    const za = a.z + 1, zb = b.z + 1;
    const layers = [];
    if (r.wire) {
      for (const o of [-w, w]) {
        for (const dz of [2, 7]) layers.push({ pts: [proj2(a.x + nx * o, a.y + ny * o, za + dz), proj2(b.x + mx * o, b.y + my * o, zb + dz), proj2(b.x + mx * o, b.y + my * o, zb + dz + 1.3), proj2(a.x + nx * o, a.y + ny * o, za + dz + 1.3)], fill: '#dfe4e8' });
      }
    } else {
      const col = r.color;
      // floor of the trough
      layers.push({ pts: [proj2(a.x + nx * w, a.y + ny * w, za), proj2(b.x + mx * w, b.y + my * w, zb), proj2(b.x - mx * w, b.y - my * w, zb), proj2(a.x - nx * w, a.y - ny * w, za)], fill: rgba(col, 0.26) });
      // side walls
      for (const o of [-w, w]) {
        layers.push({ pts: [proj2(a.x + nx * o, a.y + ny * o, za), proj2(b.x + mx * o, b.y + my * o, zb), proj2(b.x + mx * o, b.y + my * o, zb + 9), proj2(a.x + nx * o, a.y + ny * o, za + 9)], fill: rgba(col, 0.2) });
        layers.push({ pts: [proj2(a.x + nx * o, a.y + ny * o, za + 9), proj2(b.x + mx * o, b.y + my * o, zb + 9), proj2(b.x + mx * o, b.y + my * o, zb + 10.4), proj2(a.x + nx * o, a.y + ny * o, za + 10.4)], fill: rgba(col, 0.95) });
      }
    }
    const lift = (a.z + b.z) / 2;
    addPiece(L, layers, depthAt((a.x + b.x) / 2, (a.y + b.y) / 2), lift > 3 ? { pts: [[a.x + nx * w + lift * 0.45, a.y + ny * w + lift * 0.6], [b.x + mx * w + lift * 0.45, b.y + my * w + lift * 0.6], [b.x - mx * w + lift * 0.45, b.y - my * w + lift * 0.6], [a.x - nx * w + lift * 0.45, a.y - ny * w + lift * 0.6]], a: r.wire ? 0.12 : 0.2 } : null);
    // support posts every so often
    if (i % 11 === 5 && a.z > 14) addPiece(L, extrude(circlePts(a.x, a.y, 1.8, 8), 0, a.z, '#6b7076', '#c9ced3'), depthAt(a.x, a.y) + 0.3);
  }
  if (!r.wire) {
    // name plate on the entrance flap
    const p0 = railAt(r, 6);
    L.push({ d: depthAt(p0.x, p0.y + 16), bb: layersBox([{ pts: [proj2(p0.x - 20, p0.y + 8, 1), proj2(p0.x + 20, p0.y + 20, 1)] }]), layers: null,
      text: { x: p0.x, y: p0.y + 16, z: 1, s: r.name } });
  }
}

function drawPiece(g, p) {
  if (p.layers) drawLayers(g, p.layers);
  if (p.text) {
    g.save(); planeAt(g, p.text.x, p.text.y, p.text.z);
    g.font = '900 6.5px Arial Black, Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillText(p.text.s, 0.6, 0.8);
    g.fillStyle = '#fff'; g.fillText(p.text.s, 0, 0);
    g.restore();
  }
}

// the painted playfield warped into the camera view, one table row at a time
function paintFloor(rect) {
  const dpr = view.dpr;
  const front = P(XC, TH, 0).s;
  const k = Math.min(3, front * dpr * 1.05);
  const src = Art.paintPlayfield(k);
  const c = mkCanvas(rect.w * dpr, rect.h * dpr), g = c.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, -rect.x * dpr, -rect.y * dpr);
  g.imageSmoothingQuality = 'high';
  const step = 1.2;
  for (let y = 0; y < TH; y += step) {
    const y2 = Math.min(TH, y + step);
    const a = P(0, y, 0), b = P(TW, y, 0), e = P(0, y2, 0);
    g.drawImage(src, 0, y * k, src.width, Math.max(1, (y2 - y) * k), a.x, a.y, b.x - a.x, e.y - a.y + 0.7);
  }
  SCENE.floor = c;
}
function paintStatic(rect) {
  const dpr = view.dpr;
  const c = mkCanvas(rect.w * dpr, rect.h * dpr), g = c.getContext('2d');
  g.setTransform(dpr, 0, 0, dpr, -rect.x * dpr, -rect.y * dpr);
  // soft shadows of the raised parts on the playfield
  for (const p of SCENE.pieces) {
    if (!p.shadow) continue;
    g.fillStyle = `rgba(0,0,0,${p.shadow.a || 0.22})`;
    pathPts(g, p.shadow.pts.map(([x, y]) => proj2(x, y, 0)));
    g.fill();
  }
  for (const p of SCENE.pieces) drawPiece(g, p);
  SCENE.stat = c;
}

// ============================================================
// Moving parts: each returns { d, layers | draw, sil (screen polygon) }
// ============================================================
function ballObj(b) {
  let z = b.mode === 'rail' ? b.z : (b.zv || 0);
  if (b.hold === 'bunker') z = -9;
  if (b.hold === 'saucer') z = -5;
  if (b.hold === 'cannon') {
    const c = game.cannon;
    if (c.state !== 'load') return null;
    const k = Math.min(1, c.t / 40);
    z = 30 * k + Math.sin(k * Math.PI) * 24;
  }
  const p = P(b.x, b.y, z + BALL_R);
  const r = BALL_R * p.s;
  const dkey = depthAt(b.x, b.y) - 0.5;   // just in front of its own ramp trough
  const hole = b.hold === 'bunker' ? T.bunker : b.hold === 'saucer' ? T.saucer : null;
  return {
    d: dkey, bb: [p.x - r, p.y - r, p.x + r, p.y + r],
    draw(g) {
      if (hole) { g.save(); pathPts(g, circlePts(hole.x, hole.y, 15, 16).map(([x, y]) => proj2(x, y, 0))); g.clip(); }
      g.drawImage(view.ballSpr, p.x - r - 1, p.y - r - 1, r * 2 + 2, r * 2 + 2);
      if (hole) g.restore();
    },
    sil(g) { g.beginPath(); g.arc(p.x, p.y, r, 0, TAU); }
  };
}
function ballShadow(g, b) {
  let z = b.mode === 'rail' ? b.z : (b.zv || 0);
  if (b.hold) return;
  const h = z + BALL_R;
  const pts = circlePts(b.x + h * 0.45, b.y + h * 0.6, BALL_R * (1 + z / 300), 14).map(([x, y]) => proj2(x, y, 0));
  g.fillStyle = `rgba(0,0,0,${0.42 - Math.min(0.25, z * 0.004)})`;
  pathPts(g, pts); g.fill();
}
function flipperObj(f) {
  const tx = f.x + Math.cos(f.ang) * f.len, ty = f.y + Math.sin(f.ang) * f.len;
  const out = capsulePts(f.x, f.y, tx, ty, f.r0, f.r1, 8);
  const layers = extrude(out, 1, 13, f.dead ? '#6a2418' : '#c22e1a', '#f1ebe1', 'rgba(120,100,80,0.6)');
  // orange stripe and pivot cap on the top face
  const cx = Math.cos(f.ang), cy = Math.sin(f.ang), nx = -cy, ny = cx;
  layers.push({ pts: [[f.x + cx * 18 + nx * 2, f.y + cy * 18 + ny * 2], [tx - cx * 10 + nx * 1.2, ty - cy * 10 + ny * 1.2], [tx - cx * 10 - nx * 1.2, ty - cy * 10 - ny * 1.2], [f.x + cx * 18 - nx * 2, f.y + cy * 18 - ny * 2]].map(([x, y]) => proj2(x, y, 13.1)), fill: '#ff7a2e' });
  layers.push({ pts: circlePts(f.x, f.y, 4, 10).map(([x, y]) => proj2(x, y, 13.2)), fill: '#9aa0a6' });
  return { d: depthAt(f.x + cx * f.len * 0.5, f.y + cy * f.len * 0.5), layers, bb: layersBox(layers), sil(g) { pathPts(g, layers[0].pts); }, shadow: out.map(([x, y]) => [x + 6, y + 8]) };
}
function bumperObj(b) {
  const f = b.flash;
  const layers = [
    ...extrude(circlePts(b.x, b.y, 27, 18), 0, 3, '#25282b', '#3a3e42'),
    ...extrude(circlePts(b.x, b.y, 24 - f * 1.5, 18), 3, 11, '#121010', '#2a2525', 'rgba(255,255,255,0.15)'),
    ...extrude(circlePts(b.x, b.y, 17, 16), 11, 22, f > 0.2 ? '#3fcf88' : '#1c6a45', f > 0.2 ? '#b8ffd8' : '#2fbf78')
  ];
  const cap = extrude(circlePts(b.x, b.y, 19.5, 18), 22, 26, f > 0.2 ? '#7dffbf' : '#24a066', f > 0.2 ? '#f4fff8' : '#56e49a', 'rgba(255,255,255,0.5)');
  const all = layers.concat(cap);
  return {
    d: depthAt(b.x, b.y), layers: all, bb: layersBox(all),
    draw(g) {
      drawLayers(g, all);
      // reactor symbol painted on the cap
      g.save(); planeAt(g, b.x, b.y, 26.1); g.rotate(game.t * 0.01 + b.id);
      g.fillStyle = 'rgba(6,30,18,0.7)';
      for (let i = 0; i < 3; i++) { g.rotate(TAU / 3); g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, 13, -0.45, 0.45); g.closePath(); g.fill(); }
      g.beginPath(); g.arc(0, 0, 3.2, 0, TAU); g.fill();
      g.restore();
      const t = P(b.x, b.y, 26), r = 50 * t.s;
      g.globalCompositeOperation = 'lighter'; g.globalAlpha = Math.min(1, 0.3 + f * 0.9);
      g.drawImage(glowSprite('#4dffa6'), t.x - r, t.y - r * 0.8, r * 2, r * 1.6);
      g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    },
    sil(g) { pathPts(g, hull(all.flatMap(l => l.pts))); },
    shadow: circlePts(b.x + 12, b.y + 16, 26, 16)
  };
}
function boxObj(x0, y0, x1, y1, z0, z1, side, top, edge, dz = 0) {
  const out = [[x0, y0], [x1, y0], [x1, y1], [x0, y1]];
  const layers = extrude(out, z0 + dz, z1 + dz, side, top, edge);
  return layers;
}
function dropObj(d) {
  const sink = d.down ? 1 : 0;
  if (d.down && d.anim < 0.05) return null;
  const h = 20 * (d.down ? d.anim : 1);
  if (h < 0.5) return null;
  const layers = boxObj(d.ax - 1, d.ay - 3, d.bx + 1, d.ay + 3, 0, h, '#d9861e', '#ffe08a', 'rgba(255,255,255,0.6)');
  layers.push({ pts: [proj2((d.ax + d.bx) / 2 - 1.5, d.ay + 3.1, 2), proj2((d.ax + d.bx) / 2 + 1.5, d.ay + 3.1, 2), proj2((d.ax + d.bx) / 2 + 1.5, d.ay + 3.1, h - 2), proj2((d.ax + d.bx) / 2 - 1.5, d.ay + 3.1, h - 2)], fill: '#1c1a16' });
  void sink;
  return { d: depthAt((d.ax + d.bx) / 2, d.ay), layers, bb: layersBox(layers), sil(g) { pathPts(g, layers[0].pts); }, shadow: [[d.ax + 4, d.ay + 2], [d.bx + 8, d.ay + 2], [d.bx + 8, d.ay + 12], [d.ax + 4, d.ay + 12]] };
}
function cmdObj(c) {
  const on = blinkOn(lampState('cmd' + c.id));
  const layers = boxObj(c.ax - 3, c.ay, c.ax + 3, c.by, 0, 24, on ? '#ff6a50' : '#a32a1c', on ? '#ffc0b0' : '#e04a36', 'rgba(255,255,255,0.5)');
  const p = P(c.ax, (c.ay + c.by) / 2, 12);
  return {
    d: depthAt(c.ax, (c.ay + c.by) / 2), layers, bb: layersBox(layers),
    draw(g) {
      drawLayers(g, layers);
      if (c.flash > 0.05 || on) {
        const r = 40 * p.s;
        g.globalCompositeOperation = 'lighter'; g.globalAlpha = Math.max(c.flash, on ? 0.5 : 0);
        g.drawImage(glowSprite('#ff5a40'), p.x - r, p.y - r, r * 2, r * 2);
        g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
      }
    },
    sil(g) { pathPts(g, layers[0].pts); },
    shadow: [[c.ax - 3 + 8, c.ay + 10], [c.ax + 3 + 8, c.ay + 10], [c.ax + 3 + 8, c.by + 14], [c.ax - 3 + 8, c.by + 14]]
  };
}
function slingBandObj(sl, idx) {
  const k = sl.kicker.kick;
  const [ax, ay] = sl.A, [cx, cy] = sl.C;
  const mx = (ax + cx) / 2, my = (ay + cy) / 2;
  const L = Math.hypot(cx - ax, cy - ay), sgn = idx === 0 ? 1 : -1;
  const nx = (cy - ay) / L * sgn, ny = -(cx - ax) / L * sgn;
  const bx = mx + nx * (k * 7 + 4.5), by = my + ny * (k * 7 + 4.5);
  const out = [[ax, ay], [bx, by], [cx, cy]];
  const layers = [];
  for (let i = 0; i < out.length - 1; i++) layers.push(...extrude(capsulePts(out[i][0], out[i][1], out[i + 1][0], out[i + 1][1], 3.5, 3.5, 4), 3, 11, '#141111', '#2b2626', 'rgba(255,255,255,0.2)'));
  const p = P(mx + nx * 6, my + ny * 6, 7);
  return {
    d: depthAt(mx, my), layers, bb: layersBox(layers),
    draw(g) {
      drawLayers(g, layers);
      if (k > 0.1) { const r = 46 * p.s; g.globalCompositeOperation = 'lighter'; g.globalAlpha = k; g.drawImage(glowSprite('#ff7a2e'), p.x - r, p.y - r, r * 2, r * 2); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; }
    },
    sil(g) { pathPts(g, hull(layers.flatMap(l => l.pts))); }
  };
}
function spinnerObj() {
  const sp = T.spinner, zc = 15, h = 7;
  const ca = Math.cos(sp.ang), sa = Math.sin(sp.ang);
  const q = (x, s) => proj2(x, sp.y + ca * h * s, zc + sa * h * s);
  const pts = [q(sp.x0 + 1, -1), q(sp.x1 - 1, -1), q(sp.x1 - 1, 1), q(sp.x0 + 1, 1)];
  const layers = [{ pts, fill: ca * sa > 0 ? '#e8ecef' : '#8d939a', stroke: '#3a3d40', lw: 0.8 }];
  if (ca > 0) layers.push({ pts: [q(sp.x0 + 13, -0.6), q(sp.x1 - 13, -0.6), q(sp.x1 - 13, 0.6), q(sp.x0 + 13, 0.6)], fill: '#ff7a2e' });
  const p0x = (sp.x0 + sp.x1) / 2;
  return { d: depthAt(p0x, sp.y), layers, bb: layersBox(layers), sil(g) { pathPts(g, pts); } };
}
function plungerObj() {
  const pl = T.plunger, x = 524, y0 = pl.y + 3, y1 = TH - 4;
  const ring = (y, r, z) => { const o = []; for (let i = 0; i < 10; i++) { const a = i / 10 * TAU; o.push(proj2(x + Math.cos(a) * r, y, z + Math.sin(a) * r)); } return o; };
  const rod = { pts: hull(ring(y0, 3.2, 7).concat(ring(y1, 3.2, 7))), fill: '#c9ced3' };
  const tip = { pts: hull(ring(y0 - 1, 9, 7).concat(ring(y0 + 6, 9, 7))), fill: '#d8331f' };
  const coil = [];
  const coils = 7, len = Math.max(8, y1 - y0 - 16);
  for (let i = 0; i <= coils * 10; i++) { const t = i / (coils * 10), a = t * coils * TAU; coil.push(proj2(x + Math.cos(a) * 7, y0 + 12 + t * len, 7 + Math.sin(a) * 7)); }
  const p = P(x, y0, 7);
  const layers = [rod, tip];
  return {
    d: depthAt(x, y0), layers, bb: layersBox(layers.concat([{ pts: coil }])),
    draw(g) {
      drawLayers(g, [rod]);
      g.strokeStyle = '#9aa0a6'; g.lineWidth = Math.max(1, 1.4 * p.s); g.beginPath(); coil.forEach((q, i) => i ? g.lineTo(q[0], q[1]) : g.moveTo(q[0], q[1])); g.stroke();
      drawLayers(g, [tip]);
    },
    sil(g) { pathPts(g, hull(rod.pts.concat(tip.pts, coil))); }
  };
}
// the cannon hangs over the left side on an arm from the cabinet wall
function cannonObj() {
  const C = T.cannon, c = game.cannon, zt = 28;
  const arm = boxObj(18, C.y - 5, C.x, C.y + 5, zt - 5, zt, '#2c2f33', '#5d6268', 'rgba(255,255,255,0.3)');
  const base = extrude(circlePts(C.x, C.y, 20, 18), zt - 4, zt, '#2a2d30', '#6a7076', '#c8a23c');
  const p = P(C.x, C.y, zt);
  const dirs = 16, step = TAU / dirs;
  const di = ((Math.round(C.ang / step) % dirs) + dirs) % dirs, rest = C.ang - Math.round(C.ang / step) * step;
  const spr = Art.cell('turret190', di, '#c8a23c');
  const layers = arm.concat(base);
  const bb = layersBox(layers);
  const r = 60 * p.s;
  return {
    d: depthAt(C.x, C.y + 22), layers, bb: [Math.min(bb[0], p.x - r), Math.min(bb[1], p.y - r), Math.max(bb[2], p.x + r), Math.max(bb[3], p.y + r)],
    draw(g) {
      drawLayers(g, layers);
      g.save(); planeAt(g, C.x, C.y, zt + 0.5);
      if (spr) { const size = 108 * 1.2; g.rotate(rest); g.drawImage(spr, -size / 2, -size / 2, size, size); }
      else { g.rotate(C.ang); g.fillStyle = '#2c2a26'; g.fillRect(6, -3.5, C.len, 7); g.fillStyle = '#6a6d52'; g.beginPath(); g.arc(0, 0, 13, 0, TAU); g.fill(); }
      g.restore();
      if (c.state === 'aim' || c.state === 'load') {
        const rr = 34 * p.s;
        g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.5 + 0.5 * Math.sin(game.t * 0.3);
        g.drawImage(glowSprite('#ff3b30'), p.x - rr, p.y - rr, rr * 2, rr * 2);
        g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
      }
    },
    sil(g) { g.beginPath(); g.rect(this.bb[0], this.bb[1], this.bb[2] - this.bb[0], this.bb[3] - this.bb[1]); },
    shadow: circlePts(C.x + 14, C.y + 18, 22, 14)
  };
}

// lit lamps on the playfield (unlit ones are part of the painted floor)
function drawLamps3D(g) {
  for (const l of INSERTS) {
    const st = lampState(l.id);
    if (!blinkOn(st)) continue;
    g.save(); planeAt(g, l.x, l.y, 0.2);
    insertDraw(g, { ...l, x: 0, y: 0 }, true);
    g.globalCompositeOperation = 'lighter';
    const r = (l.shape === 'arrow' ? l.h : l.shape === 'rect' ? l.w : l.w * 2.6) * 1.4;
    g.drawImage(glowSprite(l.color), -r, -r, r * 2, r * 2);
    g.restore();
  }
}
function drawLaser(g) {
  const C = T.cannon;
  if (game.cannon.state !== 'aim') return;
  g.save();
  g.globalCompositeOperation = 'lighter';
  g.strokeStyle = 'rgba(255,60,40,0.85)'; g.lineWidth = 1.6; g.setLineDash([6, 5]); g.lineDashOffset = -game.t;
  g.beginPath();
  for (let d = C.len; d < 640; d += 16) {
    const q = proj2(C.x + Math.cos(C.ang) * d, C.y + Math.sin(C.ang) * d, 0.5);
    d === C.len ? g.moveTo(q[0], q[1]) : g.lineTo(q[0], q[1]);
  }
  g.stroke();
  g.restore();
}

// redraw the fixed parts that are nearer than a moving part, only over that part
function redrawFront(g, obj) {
  const cs = SCENE.cell, seen = new Set(), list = [];
  for (let gx = Math.floor(obj.bb[0] / cs); gx <= Math.floor(obj.bb[2] / cs); gx++)
    for (let gy = Math.floor(obj.bb[1] / cs); gy <= Math.floor(obj.bb[3] / cs); gy++) {
      const a = SCENE.grid.get(gx * 4096 + gy);
      if (!a) continue;
      for (const p of a) {
        if (seen.has(p) || p.d >= obj.d) continue;
        seen.add(p);
        if (p.bb[0] > obj.bb[2] || p.bb[2] < obj.bb[0] || p.bb[1] > obj.bb[3] || p.bb[3] < obj.bb[1]) continue;
        list.push(p);
      }
    }
  if (!list.length) return;
  list.sort((a, b) => b.d - a.d);
  g.save();
  obj.sil(g); g.clip();
  for (const p of list) drawPiece(g, p);
  g.restore();
}

function drawTable() {
  const g = ctx, R = SCENE.rect;
  const shx = phys.shakeX, shy = phys.shakeY;
  g.setTransform(view.dpr, 0, 0, view.dpr, shx * view.dpr, shy * view.dpr);
  g.drawImage(SCENE.floor, R.x, R.y, R.w, R.h);
  drawLamps3D(g);
  drawLaser(g);
  // moving parts and their shadows
  const objs = [];
  for (const f of FL) objs.push(flipperObj(f));
  for (const b of T.bumpers) objs.push(bumperObj(b));
  for (const d of T.drops) { const o = dropObj(d); if (o) objs.push(o); }
  for (const c of T.cmd) objs.push(cmdObj(c));
  T.slings.forEach((sl, i) => objs.push(slingBandObj(sl, i)));
  objs.push(spinnerObj(), plungerObj(), cannonObj());
  for (const b of balls) { const o = ballObj(b); if (o) objs.push(o); }
  g.fillStyle = 'rgba(0,0,0,0.3)';
  for (const o of objs) if (o.shadow) { pathPts(g, o.shadow.map(([x, y]) => proj2(x, y, 0))); g.fill(); }
  for (const b of balls) if (b.mode === 'play' || b.mode === 'rail') ballShadow(g, b);
  // fixed parts, then moving parts far to near
  g.drawImage(SCENE.stat, R.x, R.y, R.w, R.h);
  objs.sort((a, b) => b.d - a.d);
  for (const o of objs) {
    if (o.draw) o.draw(g); else drawLayers(g, o.layers);
    redrawFront(g, o);
  }
  // sparks and flashes
  g.globalCompositeOperation = 'lighter';
  for (const p of FX.parts) {
    const q = P(p.x, p.y, p.z || 8);
    g.fillStyle = rgba(p.color, p.life / p.max);
    const s = 2.4 * q.s;
    g.fillRect(q.x - s / 2, q.y - s / 2, s, s);
  }
  for (const f of FX.flashes) { g.fillStyle = rgba(f.color, f.a * 0.35); pathPts(g, SCENE.outline); g.fill(); }
  g.globalCompositeOperation = 'source-over';
  if (game.tilted) { g.fillStyle = 'rgba(0,0,0,0.35)'; pathPts(g, SCENE.outline); g.fill(); }
}
