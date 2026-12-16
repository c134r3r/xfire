'use strict';
// ============================================================
// WARHEAD - table layout
// Everything a ball can touch on the playfield level is a collider
// (capsule segment or circle). Ramps and wire rails are separate 1-D
// tracks (RAILS) with a height profile; switches are line or circle
// sensors; holes capture slow balls.
//
//            ____________ top arc ____________
//   orbit   /  [W][A][R]   (pops)              \  gate
//   lane   |  SUPPLY      BUNKER     RIDGE      |  shooter
//   spin-  |  ramp ^      [drops]    ramp ^  CMD|  lane
//   ner    |  AMMO o                         CMD|
//  (cannon)|  sling \  /flipper  flipper\ / sling|
// ============================================================
const COLL = [];
const SENS = [];

const MAT = {
  metal:  { e: 0.42, f: 0.012 },
  rubber: { e: 0.72, f: 0.035 },
  post:   { e: 0.62, f: 0.03 },
  plastic:{ e: 0.38, f: 0.02 },
  target: { e: 0.32, f: 0.03 },
  gate:   { e: 0.25, f: 0.01 }
};

function seg(ax, ay, bx, by, o = {}) {
  const m = MAT[o.mat || 'metal'];
  const c = {
    t: 's', ax, ay, bx, by, dx: bx - ax, dy: by - ay, r: o.r !== undefined ? o.r : 4,
    e: o.e !== undefined ? o.e : m.e, f: m.f, mat: o.mat || 'metal', kind: o.kind || 'wall',
    id: o.id || 0, on: true, oneWay: o.oneWay || null, hitT: 0, draw: o.draw !== false
  };
  c.len2 = c.dx * c.dx + c.dy * c.dy || 1e-6;
  COLL.push(c);
  return c;
}
function circ(x, y, r, o = {}) {
  const m = MAT[o.mat || 'post'];
  const c = {
    t: 'c', x, y, r, e: o.e !== undefined ? o.e : m.e, f: m.f, mat: o.mat || 'post',
    kind: o.kind || 'post', id: o.id || 0, on: true, hitT: 0, draw: o.draw !== false
  };
  COLL.push(c);
  return c;
}
function poly(pts, o = {}) {
  const out = [];
  for (let i = 0; i < pts.length - 1; i++) out.push(seg(pts[i][0], pts[i][1], pts[i + 1][0], pts[i + 1][1], o));
  return out;
}
function lineSensor(kind, ax, ay, bx, by, o = {}) {
  const s = { t: 'line', kind, ax, ay, bx, by, dir: o.dir || null, id: o.id || 0 };
  SENS.push(s);
  return s;
}
function spotSensor(kind, x, y, r, o = {}) {
  const s = { t: 'spot', kind, x, y, r, id: o.id || 0 };
  SENS.push(s);
  return s;
}

const T = {};   // named parts, used by rules and art

// ---------- outer shell ----------
T.arc = { cx: 282, cy: 272, R: 262 };
T.shell = [
  ...poly(arcPts(282, 272, 266, Math.PI, TAU, 64), { r: 4 }),
  seg(16, 272, 16, 1080, { r: 4 }),
  seg(548, 272, 548, 1080, { r: 4 })
];
// shooter lane: wall, one-way gate at the top (only stops balls coming back down)
T.laneWall = seg(502, 1080, 502, 332, { r: 3 });
T.laneGate = seg(546, 290, 507, 312, { r: 2, mat: 'gate', kind: 'gate', oneWay: [0, -1] });
T.plunger = { x0: 505, x1: 544, rest: 992, pull: 0, y: 992 };

// ---------- left orbit ----------
T.orbitGuide = poly([[80, 548], [64, 506], [64, 272], ...arcPts(282, 272, 218, Math.PI, Math.PI * 215 / 180, 10).slice(1)], { r: 4 });
circ(80, 548, 5, { mat: 'rubber' });
circ(103.4, 147, 4.5, { mat: 'metal' });
// one-way gate at the top of the orbit: balls go up and around, never back down
T.orbitGate = seg(103.4, 147, 67.4, 121.7, { r: 2, mat: 'gate', kind: 'gate', oneWay: [0.574, -0.819] });
T.spinner = { x0: 20, x1: 60, y: 446, ang: 0, w: 0 };
lineSensor('spinner', 20, 446, 60, 446);
lineSensor('orbitIn', 20, 500, 60, 500, { dir: [0, -1] });
lineSensor('orbitTop', 103.4, 147, 67.4, 121.7, { dir: [0.574, -0.819] });

// ---------- top lanes (W-A-R) ----------
T.laneGuides = [244, 284, 324, 364];
for (const x of T.laneGuides) seg(x, 100, x, 160, { r: 4 });
T.lanes = [264, 304, 344].map((x, i) => spotSensor('lane', x, 138, 10, { id: i }));
// plunge stop: one-way gate across the top arc. A plunged ball riding the
// arc to the left bounces off it into the lanes; an orbit shot coming the
// other way (clockwise) passes straight through.
T.topGate = seg(...arcPts(282, 272, 262, Math.PI * 255 / 180, Math.PI * 255 / 180, 1)[0], ...arcPts(282, 272, 220, Math.PI * 255 / 180, Math.PI * 255 / 180, 1)[0],
  { r: 2, mat: 'gate', kind: 'gate', oneWay: [0.966, -0.259] });

// ---------- pop bumpers ("reactor cores") ----------
T.bumpers = [[284, 224], [362, 216], [324, 290]].map(([x, y], i) => {
  const b = circ(x, y, 24, { mat: 'rubber', kind: 'bumper', id: i, e: 0.55 });
  b.flash = 0;
  return b;
});

// ---------- bunker: lane with a drop-target barricade in front ----------
T.bunker = { x: 260, y: 368, r: 13 };
poly([[232, 442], [232, 362], ...arcPts(260, 362, 28, Math.PI, TAU, 10).slice(1), [288, 442]], { r: 4 });
circ(232, 442, 5, { mat: 'rubber' });
circ(288, 442, 5, { mat: 'rubber' });
T.drops = [[236, 252], [252, 268], [268, 284]].map(([a, b], i) => {
  const d = seg(a + 2, 432, b - 2, 432, { r: 3, mat: 'target', kind: 'drop', id: i });
  d.down = false; d.anim = 0;
  return d;
});

// ---------- ramp entrances: the ramp body blocks the playfield behind the mouth ----------
function rampBox(x0, x1) {
  // x0..x1 is the mouth; walls flare out below it and close the box behind it
  // pitched back: a ball landing on top of a ramp rolls off instead of parking there
  // straight legs where balls glance off them; rounded over the top, above
  // the mouth (smoothRail is the curve the rails use)
  const top = smoothRail([[x0 - 4, 505, 0], [x0, 440, 0], [(x0 + x1) / 2, 418, 0], [x1, 440, 0], [x1 + 4, 505, 0]], 12);
  poly([[x0 - 8, 562], ...top.map(([x, y]) => [x, y]), [x1 + 8, 562]], { r: 4, mat: 'plastic' });
  circ(x0 - 8, 562, 5, { mat: 'rubber' });
  circ(x1 + 8, 562, 5, { mat: 'rubber' });
}
rampBox(124, 178);
rampBox(344, 398);

// ---------- command targets (cannon targets) on the right ----------
T.cmd = [362, 422, 482].map((y, i) => {
  const c = seg(484, y - 16, 484, y + 16, { r: 3, mat: 'target', kind: 'cmd', id: i });
  c.flash = 0;
  return c;
});
// rubber posts between the targets, so no ball can wedge itself into a gap
for (const y of [392, 452]) circ(485, y, 7, { mat: 'rubber' });

// ---------- AMMO hole and the cannon toy above the left side ----------
T.saucer = { x: 122, y: 600, r: 12 };
T.cannon = { x: 70, y: 650, len: 38, ang: -1.0, a0: -1.38, a1: -0.26 };

// ---------- lower playfield, built for the left side and mirrored ----------
function lowerSide(m) {
  const X = (x) => m ? mirrorX(x) : x;
  // the guide's last stretch ends inside the flipper base so its surface runs
  // tangentially onto the flipper: no notch for the ball to park in
  const g = poly([[X(60), 742], [X(60), 846], [X(162.2), 916.4]], { r: 4 });
  circ(X(60), 742, 6, { mat: 'rubber' });
  // slingshot: two passive rubber sides and the kicking face
  const A = [X(104), 762], B = [X(104), 834], C = [X(146), 866];
  seg(A[0], A[1], B[0], B[1], { r: 5, mat: 'rubber' });
  seg(B[0], B[1], C[0], C[1], { r: 5, mat: 'rubber' });
  const k = seg(A[0], A[1], C[0], C[1], { r: 5, mat: 'rubber', kind: 'sling', id: m ? 1 : 0 });
  k.kick = 0;
  for (const p of [A, B, C]) circ(p[0], p[1], 6, { mat: 'rubber', draw: false });
  return { guide: g, A, B, C, kicker: k };
}
T.slings = [lowerSide(false), lowerSide(true)];
lineSensor('outlane', 20, 800, 56, 800, { id: 0, dir: [0, 1] });
lineSensor('inlane', 64, 800, 100, 800, { id: 0, dir: [0, 1] });
lineSensor('inlane', 420, 800, 456, 800, { id: 1, dir: [0, 1] });
lineSensor('outlane', 464, 800, 499, 800, { id: 1, dir: [0, 1] });
lineSensor('kickback', 20, 888, 56, 888, { dir: [0, 1] });

// ---------- flippers ----------
const FLIP_LEN = 82;
const FL = [
  { side: 0, x: 158, y: 922, rest: 0.52, up: -0.44 },
  { side: 1, x: 362, y: 922, rest: Math.PI - 0.52, up: Math.PI + 0.44 }
].map(f => ({ ...f, ang: f.rest, w: 0, len: FLIP_LEN, r0: 11, r1: 6.5, held: false, dead: false }));

// ---------- rails: ramps and wire habitrails, [x, y, z] ----------
// A ball on a rail moves along it under gravity (z is height above the
// playfield); if it runs out of speed it rolls back the way it came.
const RIDGE_TAIL = [[70, 232, 50], [40, 300, 44], [30, 400, 36], [27, 520, 28], [27, 640, 19], [36, 712, 11], [58, 738, 5], [78, 768, 0]];
const RAILS = {
  supply: {
    name: 'SUPPLY RUN', color: '#ff7a2e', wire: false,
    pts: [[151, 505, 0], [152, 452, 7], [156, 380, 17], [166, 300, 29], [186, 228, 39], [225, 160, 46], [262, 100, 50],
          [320, 76, 52], [380, 84, 50], [418, 118, 40], [432, 158, 26], [428, 196, 12], [424, 214, 6]]
  },
  ridge: {
    name: 'RIDGE RUN', color: '#5fd4e6', wire: false,
    pts: [[371, 505, 0], [370, 452, 7], [364, 380, 17], [348, 300, 29], [320, 236, 40], [282, 182, 49], [232, 148, 55],
          [170, 146, 57], [112, 178, 54], ...RIDGE_TAIL]
  },
  bunker: {
    name: 'BUNKER', color: '#c8a23c', wire: true,
    pts: [[260, 368, 22], [252, 336, 38], [222, 284, 48], [170, 232, 53], [118, 200, 54], ...RIDGE_TAIL]
  }
};
// the rails are laid out as a few control points; the ball runs on (and
// the view draws) a smooth curve through them: centripetal Catmull-Rom,
// cut into short straight pieces, height smoothed the same way
function smoothRail(pts, step = 6) {
  const n = pts.length, out = [pts[0].slice()];
  const at = (i) => i < 0 ? pts[0].map((v, k) => 2 * v - pts[1][k]) : i >= n ? pts[n - 1].map((v, k) => 2 * v - pts[n - 2][k]) : pts[i];
  for (let i = 0; i < n - 1; i++) {
    const P = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    const t = [0]; for (let j = 1; j < 4; j++) t.push(t[j - 1] + Math.max(1e-3, Math.sqrt(Math.hypot(P[j][0] - P[j - 1][0], P[j][1] - P[j - 1][1]))));
    const m = Math.max(1, Math.ceil(Math.hypot(P[2][0] - P[1][0], P[2][1] - P[1][1]) / step));
    for (let q = 1; q <= m; q++) {
      const u = t[1] + (t[2] - t[1]) * q / m, v = [];
      for (let k = 0; k < 3; k++) {
        const L = (a, b, ta, tb) => (tb - u) / (tb - ta) * a + (u - ta) / (tb - ta) * b;
        const A1 = L(P[0][k], P[1][k], t[0], t[1]), A2 = L(P[1][k], P[2][k], t[1], t[2]), A3 = L(P[2][k], P[3][k], t[2], t[3]);
        const B1 = L(A1, A2, t[0], t[2]), B2 = L(A2, A3, t[1], t[3]);
        v.push(L(B1, B2, t[1], t[2]));
      }
      v[2] = Math.max(0, v[2]);
      out.push(v);
    }
  }
  return out;
}
for (const k in RAILS) {
  const r = RAILS[k];
  r.key = k;
  r.pts = smoothRail(r.pts);
  r.seg = [];
  let s = 0;
  for (let i = 0; i < r.pts.length - 1; i++) {
    const [ax, ay, az] = r.pts[i], [bx, by, bz] = r.pts[i + 1];
    const len = Math.hypot(bx - ax, by - ay);
    r.seg.push({ s0: s, len, ax, ay, az, tx: (bx - ax) / len, ty: (by - ay) / len, dz: (bz - az) / len });
    s += len;
  }
  r.len = s;
}
// ramp mouths: crossing upward between x0 and x1 puts the ball on the rail
const MOUTHS = [
  { rail: 'supply', x0: 126, x1: 176, y: 505 },
  { rail: 'ridge', x0: 346, x1: 396, y: 505 }
];
function railAt(r, s) {
  s = clamp(s, 0, r.len);
  let lo = 0, hi = r.seg.length - 1;
  while (lo < hi) { const m = (lo + hi) >> 1; if (s <= r.seg[m].s0 + r.seg[m].len) hi = m; else lo = m + 1; }
  const g = r.seg[lo];
  const u = s - g.s0;
  return { x: g.ax + g.tx * u, y: g.ay + g.ty * u, z: g.az + g.dz * u, tx: g.tx, ty: g.ty, dz: g.dz };
}

// ---------- inserts (lamps printed into the playfield) ----------
// shape: 'arrow' (pointing along ang), 'round', 'rect'; a lamp is lit by rules (LAMPS[id] = 0/1/2 blink)
const INSERTS = [];
function insert(id, shape, x, y, o = {}) {
  const l = { id, shape, x, y, w: o.w || 16, h: o.h || 22, ang: o.ang || 0, color: o.color || '#ff7a2e', label: o.label || '', small: o.small || false };
  INSERTS.push(l);
  return l;
}
insert('rampL', 'arrow', 151, 588, { color: '#ff7a2e', w: 22, h: 34, ang: -Math.PI / 2 - 0.02, label: 'SUPPLY' });
insert('rampR', 'arrow', 371, 588, { color: '#5fd4e6', w: 22, h: 34, ang: -Math.PI / 2 + 0.02, label: 'RIDGE' });
insert('bunker', 'arrow', 260, 474, { color: '#ffcf3a', w: 24, h: 34, ang: -Math.PI / 2, label: 'BUNKER' });
insert('orbit', 'arrow', 40, 568, { color: '#57e07a', w: 20, h: 30, ang: -Math.PI / 2, label: 'ORBIT' });
insert('jackL', 'round', 151, 634, { color: '#ff3b30', w: 9, label: 'JACKPOT', small: true });
insert('jackR', 'round', 371, 634, { color: '#ff3b30', w: 9, label: 'JACKPOT', small: true });
insert('extra', 'round', 40, 478, { color: '#ffd84a', w: 8, label: 'EXTRA', small: true });
for (let i = 0; i < 3; i++) insert('lock' + i, 'round', 236 + i * 24, 532 - (i === 1 ? 6 : 0), { color: '#ffcf3a', w: 8, label: i === 1 ? 'LOCKS' : '', small: true });
for (let i = 0; i < 3; i++) insert('arm' + i, 'round', 150 + i * 20, 660 + i * 4, { color: '#ff7a2e', w: 7, label: i === 1 ? 'ARTILLERY' : '', small: true });
insert('ammo', 'round', 122, 600, { color: '#ff3b30', w: 18, label: '' });
['CONVOY', 'MELTDOWN', 'BREACH', 'BLACKOUT'].forEach((n, i) => insert('mis' + i, 'rect', 206 + i * 36, 640, { color: '#3fa9ff', w: 30, h: 13, label: n, small: true }));
for (let i = 0; i < 5; i++) insert('bx' + i, 'round', 212 + i * 24, 722, { color: '#ffb35c', w: 9, label: (i + 2) + 'X', small: true });
insert('kickback', 'round', 38, 850, { color: '#57e07a', w: 9, label: 'KICK', small: true });
insert('again', 'round', 260, 860, { color: '#ff3b30', w: 12, label: 'SHOOT AGAIN', small: true });
for (let i = 0; i < 3; i++) insert('lane' + i, 'round', 264 + i * 40, 120, { color: '#ffd84a', w: 8, label: 'WAR'[i] });
insert('inL', 'round', 82, 784, { color: '#ffb35c', w: 6 });
insert('inR', 'round', 438, 784, { color: '#ffb35c', w: 6 });
insert('outL', 'round', 38, 784, { color: '#ff3b30', w: 6 });
insert('outR', 'round', 481, 784, { color: '#ff3b30', w: 6 });
for (let i = 0; i < 3; i++) insert('cmd' + i, 'rect', 466, [362, 422, 482][i], { color: '#ff3b30', w: 10, h: 20 });
