'use strict';
// ============================================================
// WARHEAD - ball physics
// 60 Hz game step, 12 substeps (720 Hz). Balls collide with capsule
// segments, circles, the two flippers (moving surfaces: the contact
// point's velocity is fed into the bounce) and each other. Ramps are
// 1-D rails with a height profile; holes capture slow balls.
// ============================================================
const FLIP_W_UP = 31;     // rad/s while the button is held
const FLIP_W_DN = 22;     // rad/s falling back
const RAIL_G = 24000;     // pull of gravity along a rail per unit of slope
const RAIL_DRAG = 0.55;   // rolling losses on a rail (1/s)
const RAIL_FRIC = 90;     // constant rolling friction on a rail
const PLUNGE_MIN = 1650, PLUNGE_MAX = 3700;   // even a quick tap gets the ball out of the lane

const balls = [];
let ballSeq = 0;
const phys = { nudgeX: 0, nudgeY: 0, shake: 0, shakeX: 0, shakeY: 0, frozen: false };

function newBall(x, y, vx = 0, vy = 0) {
  const b = { id: ++ballSeq, x, y, vx, vy, px: x, py: y, mode: 'play', rail: null, s: 0, v: 0, z: 0, inside: {}, still: 0, trail: [], hold: null, age: 0 };
  balls.push(b);
  return b;
}
function removeBall(b) {
  const i = balls.indexOf(b);
  if (i >= 0) balls.splice(i, 1);
}
const ballsInPlay = () => balls.filter(b => b.mode !== 'held').length;

// ---------- flippers ----------
function updateFlippers(h) {
  for (const f of FL) {
    const target = f.held && !f.dead ? f.up : f.rest;
    const sp = (f.held && !f.dead ? FLIP_W_UP : FLIP_W_DN) * h;
    const d = target - f.ang;
    const na = Math.abs(d) <= sp ? target : f.ang + Math.sign(d) * sp;
    f.w = (na - f.ang) / h;
    f.ang = na;
  }
}

// ---------- contact resolution ----------
// n points from the surface to the ball; (svx, svy) is the surface velocity
function resolve(b, c, nx, ny, pen, svx, svy, e) {
  b.x += nx * pen; b.y += ny * pen;
  const rvx = b.vx - svx, rvy = b.vy - svy;
  const vn = rvx * nx + rvy * ny;
  if (vn >= 0) return 0;
  if (vn > -55) e = 0;                       // resting contact: roll, don't chatter
  b.vx -= (1 + e) * vn * nx; b.vy -= (1 + e) * vn * ny;
  // Coulomb friction on the impact only, so rolling along a rail is free
  const tvx = rvx - vn * nx, tvy = rvy - vn * ny;
  const tv = Math.hypot(tvx, tvy);
  if (tv > 1e-3) {
    const dv = Math.min(tv, c.f * 6 * -vn);
    b.vx -= tvx / tv * dv; b.vy -= tvy / tv * dv;
  }
  return -vn;
}

function contactSeg(b, c) {
  let t = ((b.x - c.ax) * c.dx + (b.y - c.ay) * c.dy) / c.len2;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const px = c.ax + c.dx * t, py = c.ay + c.dy * t;
  let nx = b.x - px, ny = b.y - py;
  const d2 = nx * nx + ny * ny, rr = BALL_R + c.r;
  if (d2 >= rr * rr) return;
  if (c.oneWay && b.vx * c.oneWay[0] + b.vy * c.oneWay[1] > 0) return;
  const d = Math.sqrt(d2) || 1e-6;
  nx /= d; ny /= d;
  if (c.oneWay && nx * c.oneWay[0] + ny * c.oneWay[1] < 0) return;   // ball sits on the far side
  hit(b, c, nx, ny, rr - d);
}
function contactCirc(b, c) {
  let nx = b.x - c.x, ny = b.y - c.y;
  const d2 = nx * nx + ny * ny, rr = BALL_R + c.r;
  if (d2 >= rr * rr) return;
  const d = Math.sqrt(d2) || 1e-6;
  nx /= d; ny /= d;
  hit(b, c, nx, ny, rr - d);
}
function hit(b, c, nx, ny, pen) {
  const imp = resolve(b, c, nx, ny, pen, 0, 0, c.e);
  if (c.kind === 'bumper') {
    if (game.t - c.hitT > 4) {
      c.hitT = game.t;
      const vn = b.vx * nx + b.vy * ny;
      if (vn < 1250) { b.vx += nx * (1250 - vn); b.vy += ny * (1250 - vn); }
      Rules.event('bumper', c.id, b, imp);
    }
    return;
  }
  if (c.kind === 'sling') {
    if (imp > 110 && game.t - c.hitT > 8) {
      c.hitT = game.t;
      const vn = b.vx * nx + b.vy * ny;
      if (vn < 1050) { b.vx += nx * (1050 - vn); b.vy += ny * (1050 - vn); }
      c.kick = 1;
      Rules.event('sling', c.id, b, imp);
    } else if (imp > 40) Rules.event('rubber', 0, b, imp);
    return;
  }
  if (imp < 25) return;
  if (c.kind === 'drop') { if (imp > 140) Rules.event('drop', c.id, b, imp); else Rules.event('wall', 0, b, imp, c.mat); return; }
  if (c.kind === 'cmd') { if (game.t - c.hitT > 10) { c.hitT = game.t; Rules.event('cmd', c.id, b, imp); } return; }
  Rules.event('wall', 0, b, imp, c.mat);
}

function contactFlipper(b, f) {
  const cx = Math.cos(f.ang), cy = Math.sin(f.ang);
  let t = ((b.x - f.x) * cx + (b.y - f.y) * cy) / f.len;
  t = t < 0 ? 0 : t > 1 ? 1 : t;
  const px = f.x + cx * f.len * t, py = f.y + cy * f.len * t;
  const r = f.r0 + (f.r1 - f.r0) * t;
  let nx = b.x - px, ny = b.y - py;
  const d2 = nx * nx + ny * ny, rr = BALL_R + r;
  if (d2 >= rr * rr) return;
  const d = Math.sqrt(d2) || 1e-6;
  nx /= d; ny /= d;
  const qx = px + nx * r - f.x, qy = py + ny * r - f.y;     // contact point from the pivot
  const svx = -f.w * qy, svy = f.w * qx;
  const moving = Math.abs(f.w) > 1;
  const imp = resolve(b, { f: 0.06 }, nx, ny, rr - d, svx, svy, moving ? 0.52 : 0.28);
  if (imp > 120 && !moving) Rules.event('flipperHit', f.side, b, imp);
}

function collideBalls() {
  for (let i = 0; i < balls.length; i++) {
    const a = balls[i];
    if (a.mode !== 'play') continue;
    for (let j = i + 1; j < balls.length; j++) {
      const b = balls[j];
      if (b.mode !== 'play') continue;
      let nx = b.x - a.x, ny = b.y - a.y;
      const d2 = nx * nx + ny * ny, rr = BALL_R * 2;
      if (d2 >= rr * rr || d2 < 1e-6) continue;
      const d = Math.sqrt(d2);
      nx /= d; ny /= d;
      const pen = (rr - d) / 2;
      a.x -= nx * pen; a.y -= ny * pen; b.x += nx * pen; b.y += ny * pen;
      const vn = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
      if (vn < 0) {
        const j2 = -(1 + 0.9) * vn / 2;
        a.vx -= j2 * nx; a.vy -= j2 * ny; b.vx += j2 * nx; b.vy += j2 * ny;
        if (-vn > 200) Rules.event('clack', 0, a, -vn);
      }
    }
  }
}

// Balls on ramps meet each other too: a ball rolling back down a ramp it
// didn't make runs into the next one coming up, and the bunker rail and the
// ridge ramp end in the same return lane. Along a rail it's a 1-D bump.
const railEnd = (r) => r.pts[r.pts.length - 1];
function collideRailBalls() {
  for (let i = 0; i < balls.length; i++) {
    const a = balls[i];
    if (a.mode !== 'rail') continue;
    for (let j = i + 1; j < balls.length; j++) {
      const b = balls[j];
      if (b.mode !== 'rail') continue;
      const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, rr = BALL_R * 2;
      if (dx * dx + dy * dy + dz * dz >= rr * rr) continue;
      // position along a common direction: the same rail, or two rails
      // that merge into one tail (measured back from the shared end)
      let pa, pb;
      if (a.rail === b.rail) { pa = a.s; pb = b.s; }
      else {
        const ea = railEnd(a.rail), eb = railEnd(b.rail);
        if (Math.abs(ea[0] - eb[0]) > 0.5 || Math.abs(ea[1] - eb[1]) > 0.5) continue;
        pa = a.s - a.rail.len; pb = b.s - b.rail.len;
      }
      const lo = pa <= pb ? a : b, hi = lo === a ? b : a;
      const gap = rr - Math.abs(pb - pa);
      if (gap > 0) { lo.s = Math.max(0, lo.s - gap / 2); hi.s = Math.min(hi.rail.len, hi.s + gap / 2); }
      const vn = hi.v - lo.v;
      if (vn < 0) {
        const jimp = -(1 + 0.85) * vn / 2;
        lo.v -= jimp; hi.v += jimp;
        if (-vn > 200) Rules.event('clack', 0, a, -vn);
      }
    }
  }
}

// ---------- sensors ----------
function crossLine(s, b) {
  const ex = s.bx - s.ax, ey = s.by - s.ay;
  const s0 = ex * (b.py - s.ay) - ey * (b.px - s.ax);
  const s1 = ex * (b.y - s.ay) - ey * (b.x - s.ax);
  if ((s0 < 0) === (s1 < 0)) return false;
  const t = ((b.x - s.ax) * ex + (b.y - s.ay) * ey) / (ex * ex + ey * ey);
  if (t < -0.02 || t > 1.02) return false;
  if (s.dir && b.vx * s.dir[0] + b.vy * s.dir[1] <= 0) return false;
  return true;
}
function sensors(b) {
  for (const s of SENS) {
    if (s.t === 'line') {
      if (crossLine(s, b)) Rules.event(s.kind, s.id, b, Math.hypot(b.vx, b.vy));
    } else {
      const inside = (b.x - s.x) ** 2 + (b.y - s.y) ** 2 < s.r * s.r;
      const key = s.kind + s.id;
      if (inside && !b.inside[key]) Rules.event(s.kind, s.id, b, 0);
      b.inside[key] = inside;
    }
  }
}

// ---------- rails ----------
function enterRail(b, key, s0, v0) {
  const r = RAILS[key];
  b.mode = 'rail'; b.rail = r; b.s = s0; b.v = v0;
  const p = railAt(r, s0);
  b.x = p.x; b.y = p.y; b.z = p.z;
}
function railStep(b, h) {
  const r = b.rail;
  const p = railAt(r, b.s);
  const a = -RAIL_G * p.dz - RAIL_DRAG * b.v - Math.sign(b.v) * RAIL_FRIC;
  b.v = clamp(b.v + a * h, -2800, 2800);
  b.s += b.v * h;
  if (b.s >= r.len) {
    const q = railAt(r, r.len);
    b.mode = 'play'; b.rail = null; b.z = 0;
    b.x = q.x; b.y = q.y; b.vx = q.tx * b.v * 0.8; b.vy = q.ty * b.v * 0.8;
    b.px = b.x; b.py = b.y;
    Rules.event('railDone', 0, b, 0, r.key);
    return;
  }
  if (b.s <= 0) {
    const q = railAt(r, 0);
    b.mode = 'play'; b.rail = null; b.z = 0;
    b.x = q.x + q.tx * -2; b.y = q.y + q.ty * -2 + 4;
    b.vx = q.tx * b.v; b.vy = Math.max(60, q.ty * b.v);
    b.px = b.x; b.py = b.y;
    Rules.event('railFail', 0, b, 0, r.key);
    return;
  }
  const q = railAt(r, b.s);
  b.x = q.x; b.y = q.y; b.z = q.z;
  b.vx = q.tx * b.v; b.vy = q.ty * b.v;
}

// ---------- plunger ----------
// one-way (only stops balls moving down): on release the plunger snaps back to
// rest in one step and may end up above a ball that sat on it while pulled;
// the ball has to pass through it upward instead of bouncing off its underside
const plungerColl = seg(505, T.plunger.rest, 544, T.plunger.rest, { r: 3, kind: 'plunger', draw: false, oneWay: [0, -1] });
function plungerBall() {
  return balls.find(b => b.mode === 'play' && b.x > 503 && b.y > 900);
}
function firePlunger(power) {
  const b = plungerBall();
  T.plunger.fire = 1;
  if (!b) return false;
  b.vy = -(PLUNGE_MIN + (PLUNGE_MAX - PLUNGE_MIN) * Math.pow(clamp(power, 0, 1), 0.85));
  b.vx = 0;
  return true;
}

// ---------- the step ----------
function physicsStep() {
  if (phys.frozen) return;
  const pl = T.plunger;
  pl.y = pl.rest + pl.pull * 38;
  plungerColl.ay = plungerColl.by = pl.y;
  for (let k = 0; k < SUB; k++) {
    updateFlippers(H);
    for (const b of balls) {
      if (b.mode === 'rail') { railStep(b, H); continue; }
      if (b.mode !== 'play') continue;
      b.px = b.x; b.py = b.y;
      b.vy += GRAV * H;
      if (k === 0 && (phys.nudgeX || phys.nudgeY) && b.x < 503) { b.vx += phys.nudgeX; b.vy += phys.nudgeY; }
      const sp = Math.hypot(b.vx, b.vy);
      if (sp > VMAX) { b.vx *= VMAX / sp; b.vy *= VMAX / sp; }
      b.x += b.vx * H; b.y += b.vy * H;
      for (const c of COLL) {
        if (!c.on) continue;
        if (c.t === 's') contactSeg(b, c); else contactCirc(b, c);
      }
      for (const f of FL) contactFlipper(b, f);
      sensors(b);
      // ramp mouths
      for (const m of MOUTHS) {
        if (b.py > m.y && b.y <= m.y && b.x > m.x0 && b.x < m.x1 && b.vy < 0) {
          const r = RAILS[m.rail];
          enterRail(b, m.rail, 1, b.vx * r.seg[0].tx + b.vy * r.seg[0].ty);
          Rules.event('rampEnter', 0, b, b.v, m.rail);
          break;
        }
      }
      if (b.mode !== 'play') continue;
      // holes
      const sp2 = b.vx * b.vx + b.vy * b.vy;
      const hb = T.bunker, hs = T.saucer;
      if ((b.x - hb.x) ** 2 + (b.y - hb.y) ** 2 < hb.r * hb.r && sp2 < 2200 * 2200) { Rules.event('bunker', 0, b, 0); continue; }
      if ((b.x - hs.x) ** 2 + (b.y - hs.y) ** 2 < hs.r * hs.r && sp2 < 1500 * 1500) { Rules.event('saucer', 0, b, 0); continue; }
      if (b.y > TH + 14) { Rules.event('drain', 0, b, 0); continue; }
      if (b.lane && b.y < 320) { b.lane = false; Rules.event('plunged', 0, b, 0); }
    }
    collideBalls();
    collideRailBalls();
  }
  phys.nudgeX = phys.nudgeY = 0;
  // spinner keeps turning on its own momentum
  const sp = T.spinner;
  if (Math.abs(sp.w) > 0.05) {
    const before = Math.floor(sp.ang / Math.PI);
    sp.ang += sp.w * TICK;
    sp.w *= 0.975;
    const after = Math.floor(sp.ang / Math.PI);
    if (after !== before) Rules.event('spin', 0, null, 0);
  } else sp.w = 0;
  // stuck ball search: anything sitting still away from the flippers gets a shove
  for (const b of balls) {
    if (b.mode !== 'play') continue;
    b.age++;
    const slow = Math.hypot(b.vx, b.vy) < 25;
    b.still = slow && b.y < 860 && !(b.x > 503) ? b.still + 1 : 0;
    if (b.still > 240) { b.vx += Math.sign(XC - b.x) * rand(200, 420); b.vy -= rand(300, 500); b.still = 0; }
    if (b.zv) b.zv = b.zv > 0.4 ? b.zv * 0.8 : 0;
    b.trail.push(b.x, b.y);
    if (b.trail.length > 12) b.trail.splice(0, 2);
  }
  for (const s of T.slings) s.kicker.kick *= 0.82;
  for (const bm of T.bumpers) bm.flash *= 0.88;
}

function nudge(dx, dy) {
  phys.nudgeX += dx; phys.nudgeY += dy;
  phys.shake = Math.min(1, phys.shake + 0.5);
}
