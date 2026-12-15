'use strict';
// ============================================================
// WARHEAD - rendering
// Landscape: backglass on the left, table in the middle, dot-matrix
// display and status on the right. Portrait (phones, tablets upright):
// display on top, table below. The static playfield and the ramps are
// pre-painted (06-art.js); everything that moves is drawn here.
// ============================================================
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const view = { W: 0, H: 0, dpr: 1, s: 1, tx: 0, ty: 0, port: false, dmd: null, left: null, right: null, launch: null, pf: null, ramps: null, ballSpr: null };
const backglass = new Image();
backglass.src = 'assets/mainmenu-bg.png';
backglass.onload = () => { view.bg = null; };

function layout() {
  const W = window.innerWidth, Hh = window.innerHeight, dpr = Math.min(window.devicePixelRatio || 1, 2);
  view.W = W; view.H = Hh; view.dpr = dpr;
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(Hh * dpr);
  view.port = W / Hh < 0.95;
  if (view.port) {
    const dmdW = Math.min(W - 16, 560), dmdH = Math.round(dmdW / 4.2);
    view.dmd = { x: (W - dmdW) / 2, y: 8, w: dmdW, h: dmdH };
    const top = dmdH + 16;
    view.s = Math.min((Hh - top - 8) / TH, (W - 8) / TW);
    view.tx = (W - TW * view.s) / 2; view.ty = top;
    view.left = view.right = null;
  } else {
    view.s = (Hh - 16) / TH;
    view.tx = (W - TW * view.s) / 2; view.ty = 8;
    const side = view.tx;
    view.left = side > 140 ? { x: 10, y: 10, w: side - 20, h: Hh - 20 } : null;
    view.right = side > 140 ? { x: view.tx + TW * view.s + 10, y: 10, w: side - 20, h: Hh - 20 } : null;
    if (view.right) {
      const dmdW = Math.min(view.right.w, 520), dmdH = Math.round(dmdW / 4.2);
      view.dmd = { x: view.right.x + (view.right.w - dmdW) / 2, y: view.right.y + 10, w: dmdW, h: dmdH };
    } else {
      // narrow landscape: the display sits over the top of the table
      const dmdW = Math.min(TW * view.s * 0.7, 360), dmdH = Math.round(dmdW / 4.2);
      view.dmd = { x: (W - dmdW) / 2, y: 4, w: dmdW, h: dmdH, overlay: true };
    }
  }
  // touch launch button over the shooter lane
  const ls = view.s;
  view.launch = { x: view.tx + 524 * ls, y: view.ty + 940 * ls, r: Math.max(26, 34 * ls) };
  const k = view.s * dpr;
  view.pf = Art.paintPlayfield(k);
  view.ramps = Art.paintRamps(k);
  view.ballSpr = ballSprite(Math.round(BALL_R * 2 * k + 4));
  view.bg = null;
}

function ballSprite(px) {
  const c = mkCanvas(px, px), g = c.getContext('2d');
  const r = px / 2 - 2, x = px / 2, y = px / 2;
  const base = g.createRadialGradient(x - r * 0.35, y - r * 0.4, r * 0.05, x, y, r);
  base.addColorStop(0, '#ffffff'); base.addColorStop(0.18, '#e9ecef'); base.addColorStop(0.5, '#9aa1a8');
  base.addColorStop(0.82, '#3c4147'); base.addColorStop(1, '#1b1e21');
  g.fillStyle = base; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
  // warm reflection of the playfield below
  const env = g.createLinearGradient(0, y + r * 0.2, 0, y + r);
  env.addColorStop(0, 'rgba(255,140,60,0)'); env.addColorStop(1, 'rgba(255,140,60,0.45)');
  g.fillStyle = env; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
  g.fillStyle = 'rgba(255,255,255,0.95)'; g.beginPath(); g.arc(x - r * 0.38, y - r * 0.42, r * 0.16, 0, TAU); g.fill();
  return c;
}

const glowCache = new Map();
function glowSprite(color) {
  let c = glowCache.get(color);
  if (c) return c;
  c = mkCanvas(64, 64);
  const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, rgba(color, 0.9)); gr.addColorStop(0.3, rgba(color, 0.4)); gr.addColorStop(1, rgba(color, 0));
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  glowCache.set(color, c);
  return c;
}

// ---------- effects ----------
const FX = {
  parts: [], flashes: [],
  burst(x, y, color, n) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, TAU), v = rand(80, 520);
      this.parts.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rand(0.3, 0.7), max: 0.7, color });
    }
    if (this.parts.length > 400) this.parts.splice(0, this.parts.length - 400);
  },
  flash(color, k) { this.flashes.push({ color, a: k }); },
  update() {
    for (const p of this.parts) { p.x += p.vx * TICK; p.y += p.vy * TICK; p.vx *= 0.94; p.vy = p.vy * 0.94 + 300 * TICK; p.life -= TICK; }
    this.parts = this.parts.filter(p => p.life > 0);
    for (const f of this.flashes) f.a *= 0.86;
    this.flashes = this.flashes.filter(f => f.a > 0.02);
  }
};

// ---------- table pieces ----------
function blinkOn(st) { return st === 1 || (st === 2 && (game.t >> 4) % 2 === 0) || (st === 3 && (game.t >> 2) % 2 === 0); }

function drawLamps(g) {
  g.save();
  for (const l of INSERTS) {
    const st = lampState(l.id);
    if (!blinkOn(st)) continue;
    insertDraw(g, l, true);
    g.globalCompositeOperation = 'lighter';
    const r = (l.shape === 'arrow' ? l.h : l.shape === 'rect' ? l.w : l.w * 2.6) * 1.4;
    g.drawImage(glowSprite(l.color), l.x - r, l.y - r, r * 2, r * 2);
    g.globalCompositeOperation = 'source-over';
  }
  g.restore();
}

function drawFlipper(g, f) {
  const cx = Math.cos(f.ang), cy = Math.sin(f.ang);
  const tx = f.x + cx * f.len, ty = f.y + cy * f.len;
  const nx = -cy, ny = cx;
  const shape = (ox, oy, grow) => {
    g.beginPath();
    g.arc(f.x + ox, f.y + oy, f.r0 + grow, f.ang + Math.PI / 2, f.ang - Math.PI / 2);
    g.lineTo(tx + ox + nx * -(f.r1 + grow), ty + oy + ny * -(f.r1 + grow));
    g.arc(tx + ox, ty + oy, f.r1 + grow, f.ang - Math.PI / 2, f.ang + Math.PI / 2);
    g.closePath();
  };
  shape(3, 5, 0); g.fillStyle = 'rgba(0,0,0,0.45)'; g.fill();
  shape(0, 0, 0); g.fillStyle = f.dead ? '#7a2a20' : '#d8331f'; g.fill();          // rubber
  shape(0, 0, -2.2);
  const gr = g.createLinearGradient(f.x + nx * -10, f.y + ny * -10, f.x + nx * 10, f.y + ny * 10);
  gr.addColorStop(0, '#ffffff'); gr.addColorStop(0.6, '#e8e1d6'); gr.addColorStop(1, '#b8ab98');
  g.fillStyle = gr; g.fill();
  g.fillStyle = '#ff7a2e';
  g.beginPath(); g.moveTo(f.x + cx * 18 + nx * 2, f.y + cy * 18 + ny * 2); g.lineTo(tx - cx * 10 + nx * 1.2, ty - cy * 10 + ny * 1.2);
  g.lineTo(tx - cx * 10 - nx * 1.2, ty - cy * 10 - ny * 1.2); g.lineTo(f.x + cx * 18 - nx * 2, f.y + cy * 18 - ny * 2); g.closePath(); g.fill();
  g.fillStyle = '#8d939a'; g.beginPath(); g.arc(f.x, f.y, 4.2, 0, TAU); g.fill();
  g.fillStyle = '#e8ecef'; g.beginPath(); g.arc(f.x - 1, f.y - 1, 1.6, 0, TAU); g.fill();
}

function drawBumper(g, b) {
  g.fillStyle = 'rgba(0,0,0,0.45)'; g.beginPath(); g.arc(b.x + 3, b.y + 5, 27, 0, TAU); g.fill();
  g.fillStyle = '#26292c'; g.beginPath(); g.arc(b.x, b.y, 27, 0, TAU); g.fill();                     // skirt
  g.fillStyle = '#111'; g.beginPath(); g.arc(b.x, b.y, 24 - b.flash * 1.5, 0, TAU); g.fill();         // rubber ring
  const cap = g.createRadialGradient(b.x - 6, b.y - 7, 2, b.x, b.y, 19);
  const f = b.flash;
  cap.addColorStop(0, f > 0.2 ? '#f4fff8' : '#b8ffd8');
  cap.addColorStop(0.45, f > 0.2 ? '#7dffbf' : '#2fbf78');
  cap.addColorStop(1, '#0e4a30');
  g.fillStyle = cap; g.beginPath(); g.arc(b.x, b.y, 18, 0, TAU); g.fill();
  // reactor symbol on the cap
  g.save(); g.translate(b.x, b.y); g.rotate(game.t * 0.01 + b.id);
  g.fillStyle = 'rgba(6,30,18,0.75)';
  for (let i = 0; i < 3; i++) { g.rotate(TAU / 3); g.beginPath(); g.moveTo(0, 0); g.arc(0, 0, 12, -0.45, 0.45); g.closePath(); g.fill(); }
  g.beginPath(); g.arc(0, 0, 3, 0, TAU); g.fill();
  g.restore();
  g.fillStyle = 'rgba(255,255,255,0.55)'; g.beginPath(); g.arc(b.x - 7, b.y - 8, 3.5, 0, TAU); g.fill();
  const glow = 0.35 + f * 0.9;
  g.globalCompositeOperation = 'lighter';
  g.globalAlpha = Math.min(1, glow);
  g.drawImage(glowSprite('#4dffa6'), b.x - 46, b.y - 46, 92, 92);
  g.globalAlpha = 1;
  g.globalCompositeOperation = 'source-over';
}

function drawTargets(g) {
  for (const d of T.drops) {
    const w = d.bx - d.ax;
    if (d.down) {
      g.fillStyle = 'rgba(0,0,0,0.75)'; g.fillRect(d.ax - 1, d.ay - 2, w + 2, 4);
    } else {
      g.fillStyle = 'rgba(0,0,0,0.5)'; g.fillRect(d.ax + 2, d.ay - 1, w, 8);
      const gr = g.createLinearGradient(0, d.ay - 4, 0, d.ay + 4);
      gr.addColorStop(0, '#ffe08a'); gr.addColorStop(1, '#c8761c');
      g.fillStyle = gr; g.fillRect(d.ax, d.ay - 4, w, 8);
      g.fillStyle = '#1c1a16'; g.fillRect(d.ax + w / 2 - 1.5, d.ay - 4, 3, 8);
      if (d.anim > 0.05) { g.fillStyle = `rgba(255,255,255,${d.anim * 0.7})`; g.fillRect(d.ax, d.ay - 4, w, 8); }
    }
  }
  for (const c of T.cmd) {
    const lit = blinkOn(lampState('cmd' + c.id));
    g.fillStyle = 'rgba(0,0,0,0.5)'; g.fillRect(c.ax - 1, c.ay + 3, 9, c.by - c.ay);
    const gr = g.createLinearGradient(c.ax - 4, 0, c.ax + 4, 0);
    gr.addColorStop(0, lit ? '#ffb0a0' : '#c23a2a'); gr.addColorStop(1, lit ? '#ff5a40' : '#5a140e');
    g.fillStyle = gr; g.fillRect(c.ax - 4, c.ay, 8, c.by - c.ay);
    g.strokeStyle = '#2a0a06'; g.lineWidth = 1; g.strokeRect(c.ax - 4, c.ay, 8, c.by - c.ay);
    g.fillStyle = '#fff'; g.font = '900 7px Arial'; g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillText(String(c.id + 1), c.ax, (c.ay + c.by) / 2);
    if (c.flash > 0.05) { g.globalCompositeOperation = 'lighter'; g.globalAlpha = c.flash; g.drawImage(glowSprite('#ff5a40'), c.ax - 30, (c.ay + c.by) / 2 - 30, 60, 60); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; }
  }
}

function drawSlings(g) {
  for (const sl of T.slings) {
    const k = sl.kicker.kick;
    const [ax, ay] = sl.A, [cx, cy] = sl.C;
    const mx = (ax + cx) / 2, my = (ay + cy) / 2;
    const L = Math.hypot(cx - ax, cy - ay), nx = (cy - ay) / L * (sl === T.slings[0] ? 1 : -1), ny = -(cx - ax) / L * (sl === T.slings[0] ? 1 : -1);
    g.beginPath(); g.moveTo(ax, ay); g.quadraticCurveTo(mx + nx * k * 7, my + ny * k * 7, cx, cy);
    g.strokeStyle = '#111'; g.lineWidth = 8; g.lineCap = 'round'; g.stroke();
    g.strokeStyle = 'rgba(255,255,255,0.2)'; g.lineWidth = 1.2; g.stroke();
    if (k > 0.1) { g.globalCompositeOperation = 'lighter'; g.globalAlpha = k; g.drawImage(glowSprite('#ff7a2e'), mx - 40, my - 40, 80, 80); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; }
  }
}

function drawSpinnerGates(g) {
  const sp = T.spinner;
  const h = Math.abs(Math.cos(sp.ang)) * 7 + 1;
  g.fillStyle = 'rgba(0,0,0,0.45)'; g.fillRect(sp.x0 + 3, sp.y - h / 2 + 4, sp.x1 - sp.x0, h);
  const gr = g.createLinearGradient(0, sp.y - h / 2, 0, sp.y + h / 2);
  gr.addColorStop(0, '#f0f3f5'); gr.addColorStop(1, '#7c8288');
  g.fillStyle = gr; g.fillRect(sp.x0, sp.y - h / 2, sp.x1 - sp.x0, h);
  if (Math.cos(sp.ang) > 0) { g.fillStyle = '#ff7a2e'; g.fillRect(sp.x0 + 12, sp.y - h / 2, 16, h); }
  g.strokeStyle = '#3a3d40'; g.lineWidth = 1.5;
  g.beginPath(); g.moveTo(sp.x0, sp.y); g.lineTo(sp.x1, sp.y); g.stroke();
  for (const gt of [T.laneGate, T.orbitGate, T.topGate]) {
    g.strokeStyle = '#3a3d40'; g.lineWidth = 3; g.beginPath(); g.moveTo(gt.ax, gt.ay); g.lineTo(gt.bx, gt.by); g.stroke();
    g.strokeStyle = '#dfe4e8'; g.lineWidth = 1.2; g.stroke();
  }
}

function drawPlunger(g) {
  const p = T.plunger, x = (p.x0 + p.x1) / 2;
  const top = p.y + 3;
  g.fillStyle = 'rgba(0,0,0,0.4)'; g.fillRect(x - 5, top + 4, 12, TH - top);
  g.strokeStyle = '#8d939a'; g.lineWidth = 2;
  const coils = 9, len = 70 - p.pull * 30;
  g.beginPath();
  for (let i = 0; i <= coils * 8; i++) {
    const t = i / (coils * 8);
    const yy = top + 14 + t * len;
    const xx = x + Math.sin(t * coils * TAU) * 7;
    i ? g.lineTo(xx, yy) : g.moveTo(xx, yy);
  }
  g.stroke();
  const gr = g.createLinearGradient(x - 4, 0, x + 4, 0);
  gr.addColorStop(0, '#6c7177'); gr.addColorStop(0.5, '#f3f5f7'); gr.addColorStop(1, '#5a5e63');
  g.fillStyle = gr; g.fillRect(x - 3.5, top, 7, TH - top);
  g.fillStyle = '#d8331f'; g.fillRect(x - 9, top - 2, 18, 6);
}

function drawCannon(g) {
  const C = T.cannon, c = game.cannon;
  // laser sight while aiming
  if (c.state === 'aim') {
    g.save();
    g.globalCompositeOperation = 'lighter';
    const x0 = C.x + Math.cos(C.ang) * C.len, y0 = C.y + Math.sin(C.ang) * C.len;
    const gr = g.createLinearGradient(x0, y0, x0 + Math.cos(C.ang) * 600, y0 + Math.sin(C.ang) * 600);
    gr.addColorStop(0, 'rgba(255,60,40,0.85)'); gr.addColorStop(1, 'rgba(255,60,40,0)');
    g.strokeStyle = gr; g.lineWidth = 1.6; g.setLineDash([6, 5]); g.lineDashOffset = -game.t;
    g.beginPath(); g.moveTo(x0, y0); g.lineTo(x0 + Math.cos(C.ang) * 600, y0 + Math.sin(C.ang) * 600); g.stroke();
    g.restore();
  }
  // mount: a steel pedestal hanging over the left side
  g.fillStyle = 'rgba(0,0,0,0.45)'; g.beginPath(); g.arc(C.x + 6, C.y + 10, 25, 0, TAU); g.fill();
  const base = g.createRadialGradient(C.x - 6, C.y - 8, 2, C.x, C.y, 25);
  base.addColorStop(0, '#80878e'); base.addColorStop(1, '#25282b');
  g.fillStyle = base; g.beginPath(); g.arc(C.x, C.y, 24, 0, TAU); g.fill();
  g.strokeStyle = '#c8a23c'; g.lineWidth = 2; g.beginPath(); g.arc(C.x, C.y, 21, 0, TAU); g.stroke();
  for (let i = 0; i < 8; i++) { const a = i / 8 * TAU; g.fillStyle = '#16181a'; g.beginPath(); g.arc(C.x + Math.cos(a) * 21, C.y + Math.sin(a) * 21, 1.2, 0, TAU); g.fill(); }
  // the turret itself: the Ironclad long-barrel turret, team-painted
  const dirs = 16, step = TAU / dirs;
  const d = ((Math.round(C.ang / step) % dirs) + dirs) % dirs, rest = C.ang - Math.round(C.ang / step) * step;
  const spr = Art.cell('turret190', d, '#c8a23c');
  const size = 108 * 1.2;
  if (spr) {
    g.save(); g.translate(C.x, C.y); g.rotate(rest);
    g.drawImage(spr, -size / 2, -size / 2, size, size);
    g.restore();
  } else {
    g.save(); g.translate(C.x, C.y); g.rotate(C.ang);
    g.fillStyle = '#2c2a26'; g.fillRect(6, -3.5, C.len, 7);
    g.fillStyle = '#6a6d52'; g.beginPath(); g.arc(0, 0, 13, 0, TAU); g.fill();
    g.restore();
  }
  if (c.state === 'aim' || c.state === 'load') {
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = 0.5 + 0.5 * Math.sin(game.t * 0.3);
    g.drawImage(glowSprite('#ff3b30'), C.x - 30, C.y - 30, 60, 60);
    g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
  }
}

function drawBall(g, b, z = 0) {
  const k = 1 + z / 240;
  const x = b.x + z * 0.12, y = b.y - z * 0.18;
  const r = BALL_R * k;
  // shadow falls down and right; it drifts further away the higher the ball
  g.fillStyle = `rgba(0,0,0,${0.45 - z * 0.004})`;
  g.beginPath(); g.ellipse(b.x + 3 + z * 0.1, b.y + 5 + z * 0.1, BALL_R * 1.05, BALL_R * 0.9, 0, 0, TAU); g.fill();
  // speed smear
  const sp = Math.hypot(b.vx, b.vy);
  if (sp > 1400 && b.trail.length >= 6) {
    g.globalAlpha = Math.min(0.35, (sp - 1400) / 6000);
    for (let i = 0; i < b.trail.length - 2; i += 2) g.drawImage(view.ballSpr, b.trail[i] - r, b.trail[i + 1] - r, r * 2, r * 2);
    g.globalAlpha = 1;
  }
  g.drawImage(view.ballSpr, x - r - 1, y - r - 1, r * 2 + 2, r * 2 + 2);
}

function drawTable() {
  const g = ctx, s = view.s;
  const shx = phys.shakeX, shy = phys.shakeY;
  g.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
  g.save();
  g.translate(view.tx + shx, view.ty + shy);
  g.drawImage(view.pf, 0, 0, TW * s, TH * s);
  g.scale(s, s);
  drawLamps(g);
  drawTargets(g);
  drawSlings(g);
  drawSpinnerGates(g);
  for (const b of T.bumpers) drawBumper(g, b);
  drawPlunger(g);
  // AMMO hole lamp sits under the ball
  const am = INSERTS.find(l => l.id === 'ammo');
  if (blinkOn(lampState('ammo'))) {
    g.globalCompositeOperation = 'lighter';
    g.drawImage(glowSprite('#ff3b30'), am.x - 34, am.y - 34, 68, 68);
    g.globalCompositeOperation = 'source-over';
  }
  for (const b of balls) if (b.mode === 'play' || (b.mode === 'held' && b.hold !== 'cannon')) drawBall(g, b);
  for (const f of FL) drawFlipper(g, f);
  g.restore();
  g.drawImage(view.ramps, view.tx + shx, view.ty + shy, TW * s, TH * s);
  g.save();
  g.translate(view.tx + shx, view.ty + shy);
  g.scale(s, s);
  for (const b of balls) if (b.mode === 'rail') drawBall(g, b, b.z);
  drawCannon(g);
  for (const b of balls) if (b.mode === 'held' && b.hold === 'cannon' && game.cannon.state === 'load') drawBall(g, b, 18);
  // sparks and flashes
  g.globalCompositeOperation = 'lighter';
  for (const p of FX.parts) {
    const a = p.life / p.max;
    g.fillStyle = rgba(p.color, a);
    g.fillRect(p.x - 1.2, p.y - 1.2, 2.4, 2.4);
  }
  for (const f of FX.flashes) { g.fillStyle = rgba(f.color, f.a * 0.35); g.fillRect(0, 0, TW, TH); }
  g.globalCompositeOperation = 'source-over';
  if (game.tilted) { g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(0, 0, TW, TH); }
  g.restore();
}

// ---------- side panels ----------
function drawBackglass(r) {
  const g = ctx;
  if (!view.bg || view.bg.w !== r.w || view.bg.h !== r.h) {
    const c = mkCanvas(r.w * view.dpr, r.h * view.dpr), b = c.getContext('2d');
    b.scale(view.dpr, view.dpr);
    b.fillStyle = '#1a100b'; b.fillRect(0, 0, r.w, r.h);
    // XFire key art, cropped to the battle below its logo, fills the middle band
    const band = { y: r.h * 0.3, h: r.h * 0.5 };
    if (backglass.complete && backglass.naturalWidth) {
      const iw = backglass.naturalWidth, ih = backglass.naturalHeight;
      const sh0 = ih * 0.44, sw0 = Math.min(iw, sh0 * r.w / band.h);
      const shh = sw0 * band.h / r.w;
      b.drawImage(backglass, (iw - sw0) / 2, ih * 0.41, sw0, Math.min(shh, ih * 0.57), 0, band.y, r.w, band.h);
    }
    const sh = b.createLinearGradient(0, 0, 0, r.h);
    sh.addColorStop(0, 'rgba(18,12,10,1)'); sh.addColorStop(0.3, 'rgba(18,12,10,0.9)'); sh.addColorStop(0.38, 'rgba(18,12,10,0.05)');
    sh.addColorStop(0.72, 'rgba(18,12,10,0.1)'); sh.addColorStop(0.8, 'rgba(18,12,10,0.95)'); sh.addColorStop(1, 'rgba(18,12,10,1)');
    b.fillStyle = sh; b.fillRect(0, 0, r.w, r.h);
    // bulbs around the title, like the light boxes on a real backglass
    for (let i = 0; i < 18; i++) {
      const x = r.w * (0.08 + 0.84 * i / 17);
      for (const y of [r.h * 0.06, r.h * 0.27]) { b.fillStyle = 'rgba(255,179,92,0.5)'; b.beginPath(); b.arc(x, y, 2.4, 0, TAU); b.fill(); }
    }
    const fs = Math.min(r.w / 6.5, 64);
    b.font = `900 ${fs}px Arial Black, Arial, sans-serif`;
    b.textAlign = 'center'; b.textBaseline = 'middle';
    if ('letterSpacing' in b) b.letterSpacing = (fs * 0.12) + 'px';
    b.shadowColor = 'rgba(255,122,46,0.8)'; b.shadowBlur = 24;
    b.fillStyle = '#ff7a2e'; b.fillText('WARHEAD', r.w / 2, r.h * 0.14);
    b.shadowBlur = 0;
    b.font = `700 ${Math.max(10, fs * 0.22)}px Segoe UI, Arial, sans-serif`;
    if ('letterSpacing' in b) b.letterSpacing = (fs * 0.08) + 'px';
    b.fillStyle = '#f3e9dc'; b.fillText('WASTELAND PINBALL', r.w / 2, r.h * 0.14 + fs * 0.8);
    b.strokeStyle = 'rgba(255,122,46,0.5)'; b.lineWidth = 2; b.strokeRect(1, 1, r.w - 2, r.h - 2);
    view.bg = { w: r.w, h: r.h, c };
  }
  g.drawImage(view.bg.c, r.x, r.y, r.w, r.h);
  g.globalCompositeOperation = 'lighter';
  for (let i = 0; i < 18; i++) {
    const on = game.state === 'play' ? (game.t >> 3) % 18 === i || (game.t >> 3) % 18 === 17 - i : ((game.t >> 2) + i) % 6 === 0;
    if (!on) continue;
    const x = r.x + r.w * (0.08 + 0.84 * i / 17);
    for (const y of [r.y + r.h * 0.06, r.y + r.h * 0.27]) g.drawImage(glowSprite('#ffb35c'), x - 10, y - 10, 20, 20);
  }
  g.globalCompositeOperation = 'source-over';
  // the backglass lights chase during attract and flash on big moments
  const fl = FX.flashes.reduce((a, f) => a + f.a, 0);
  if (fl > 0.05) { g.fillStyle = `rgba(255,140,60,${Math.min(0.35, fl * 0.3)})`; g.fillRect(r.x, r.y, r.w, r.h); }
  // shot guide at the bottom
  g.fillStyle = 'rgba(243,233,220,0.75)';
  g.font = `600 ${Math.max(10, Math.min(13, r.w / 26))}px Segoe UI, Arial, sans-serif`;
  g.textAlign = 'left'; g.textBaseline = 'top';
  const lines = [
    'SUPPLY RUN / RIDGE RUN  ramps: arm the cannon, jackpots in multiball',
    'BUNKER  behind the barricade: locks and missions',
    'AMMO  loads the cannon, LAUNCH fires at the lit target',
    'ORBIT  lights missions and extra ball'
  ];
  const lh = Math.max(14, Math.min(19, r.w / 20));
  let y = r.y + r.h - lines.length * lh - 14;
  for (const ln of lines) { wrapText(g, ln, r.x + 14, y, r.w - 28, lh); y += lh; }
}
function wrapText(g, s, x, y, w) {
  if (g.measureText(s).width <= w) { g.fillText(s, x, y); return; }
  let t = s;
  while (t.length > 4 && g.measureText(t + '…').width > w) t = t.slice(0, -1);
  g.fillText(t + '…', x, y);
}

function drawRightPanel(r) {
  const g = ctx;
  g.fillStyle = 'rgba(18,12,10,0.6)'; g.fillRect(r.x, r.y, r.w, r.h);
  g.strokeStyle = 'rgba(255,122,46,0.3)'; g.lineWidth = 1; g.strokeRect(r.x + 0.5, r.y + 0.5, r.w - 1, r.h - 1);
  const d = view.dmd;
  let y = d.y + d.h + 22;
  const fs = Math.max(11, Math.min(15, r.w / 24));
  g.textAlign = 'left'; g.textBaseline = 'top';
  const row = (label, val, color = '#ffb35c') => {
    g.font = `600 ${fs * 0.8}px Segoe UI, Arial`; g.fillStyle = '#a8968a'; g.fillText(label, r.x + 16, y);
    g.font = `900 ${fs}px Arial Black, Arial`; g.fillStyle = color; g.textAlign = 'right'; g.fillText(val, r.x + r.w - 16, y - 2); g.textAlign = 'left';
    y += fs * 1.9;
  };
  const gm = game;
  if (gm.state === 'play' || gm.state === 'bonus') {
    row('SCORE', fmt(gm.score), '#ffd84a');
    row('BALL', gm.ball + ' / ' + BALLS_PER_GAME + (gm.extraBalls ? '  +' + gm.extraBalls : ''));
    row('BONUS', gm.bonusX + 'X');
    row('LOCKS', gm.mb ? 'MULTIBALL' : gm.locks + ' / 3' + (gm.lockLit ? '  LIT' : ''));
    row('ARTILLERY', gm.mb ? (gm.superLit ? 'SUPER LIT' : '-') : (gm.arm >= 3 ? 'ARMED' : gm.arm + ' / 3'));
    row('MISSIONS', gm.missionsWon.filter(Boolean).length + ' / 4' + (gm.mission ? '  ' + gm.mission.def.name : gm.missionLit ? '  LIT' : ''));
    if (gm.tiltWarn) row('TILT', 'WARNING ' + gm.tiltWarn, '#ff4b3e');
  } else {
    row('HIGH SCORE', fmt(gm.hiscores[0][1]), '#ffd84a');
    row('LAST GAME', fmt(gm.last));
  }
  y += 6;
  g.font = `600 ${fs * 0.78}px Segoe UI, Arial`; g.fillStyle = 'rgba(168,150,138,0.9)';
  const help = UI.touch ? ['LEFT / RIGHT half: flippers', 'LAUNCH: plunge, fire cannon', 'Two-finger swipe up: nudge']
    : ['SHIFT  Z  /  ←  →   flippers', 'SPACE  plunge / fire / nudge', '↑  W   nudge     P  pause     M  mute'];
  for (const h of help) { g.fillText(h, r.x + 16, y); y += fs * 1.35; }
}

function drawDMD() {
  const d = view.dmd, g = ctx;
  g.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
  const pad = Math.max(5, d.w * 0.018);
  g.fillStyle = '#2b2f33'; g.fillRect(d.x - pad, d.y - pad, d.w + pad * 2, d.h + pad * 2);
  g.strokeStyle = '#6b7178'; g.lineWidth = 1.5; g.strokeRect(d.x - pad + 0.75, d.y - pad + 0.75, d.w + pad * 2 - 1.5, d.h + pad * 2 - 1.5);
  // draw the dots at device resolution
  g.setTransform(1, 0, 0, 1, 0, 0);
  DMD.render(g, d.x * view.dpr, d.y * view.dpr, d.w * view.dpr, d.h * view.dpr);
  g.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
}

function drawLaunchButton() {
  if (!UI.touch || game.state !== 'play') return;
  const L = view.launch, g = ctx;
  const ready = plungerBall() || game.cannon.state === 'aim';
  g.save();
  g.globalAlpha = ready ? 0.9 : 0.4;
  g.fillStyle = UI.launchHeld ? '#ff8a3c' : 'rgba(217,80,26,0.85)';
  g.beginPath(); g.arc(L.x, L.y, L.r, 0, TAU); g.fill();
  g.strokeStyle = '#ffb07a'; g.lineWidth = 2; g.stroke();
  g.fillStyle = '#fff'; g.font = `900 ${L.r * 0.34}px Arial Black, Arial`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(game.cannon.state === 'aim' ? 'FIRE' : 'LAUNCH', L.x, L.y);
  g.restore();
}

function render() {
  const g = ctx;
  g.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
  const bg = g.createRadialGradient(view.W / 2, view.H * 0.3, 0, view.W / 2, view.H * 0.3, Math.max(view.W, view.H));
  bg.addColorStop(0, '#2a1a12'); bg.addColorStop(0.7, '#120c0a');
  g.fillStyle = bg; g.fillRect(0, 0, view.W, view.H);
  if (view.left) drawBackglass(view.left);
  if (view.right) drawRightPanel(view.right);
  drawTable();
  g.setTransform(view.dpr, 0, 0, view.dpr, 0, 0);
  drawDMD();
  drawLaunchButton();
}
