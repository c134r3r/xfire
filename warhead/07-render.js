'use strict';
// ============================================================
// WARHEAD - rendering
// Landscape: backglass on the left, table in the middle, dot-matrix
// display and status on the right. Portrait (phones, tablets upright):
// display on top, table below. The table itself is drawn in 3D by
// 07b-scene.js; this file lays out the screen and draws the panels.
// ============================================================
const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const view = { W: 0, H: 0, dpr: 1, port: false, dmd: null, left: null, right: null, launch: null, table: null, ballSpr: null };
const backglass = new Image();
backglass.src = window.XFIRE_KEYART || 'assets/mainmenu-bg.png';
backglass.onload = () => { view.bg = null; if (view.W) layout(); };   // the playfield art uses it too

// Render resolution: the device's pixel density, at least 1.5x (ordinary
// screens get a little supersampling, which smooths edges and the warped
// playfield), at most 3x. If the frame rate can't be held, the quality
// steps down - bloom off first, then the resolution - and the step is
// remembered for the next visit (minus one, so it gets re-tested).
const QUAL = { level: Math.max(0, store.get('quality', 0) - 1), slow: 0, settle: 120, ema: 1 / 60, before: 0, locked: false, caps: [3, 3, 2, 1.5, 1] };
function renderScale(level = QUAL.level) {
  const dev = window.devicePixelRatio || 1;
  return Math.min(Math.max(dev, 1.5), QUAL.caps[level], 3);
}
function setQuality(level) {
  QUAL.level = level;
  store.set('quality', level);
  QUAL.slow = 0; QUAL.settle = 120;
  LIGHT.bloomOn = level === 0;
  if (renderScale() !== view.dpr) layout();
}
function qualityDown() {
  // the last step didn't make frames faster: the limit is elsewhere
  // (a phone in power-saving mode caps the frame rate at 30) - step back
  // up and stop trying, rather than blurring the picture for nothing
  if (QUAL.before && QUAL.ema > QUAL.before * 0.9) { QUAL.locked = true; setQuality(QUAL.level - 1); return; }
  if (QUAL.level >= QUAL.caps.length - 1) { QUAL.locked = true; return; }
  // skip steps that wouldn't change anything on this screen (a 1x monitor
  // renders at 1.5x on the first three), so every step is a real one
  let next = QUAL.level + 1;
  while (next > 1 && next < QUAL.caps.length - 1 && renderScale(next) === renderScale(QUAL.level)) next++;
  QUAL.before = QUAL.ema;
  setQuality(next);
}
// notches and home indicators (viewport-fit=cover)
function safeInsets() {
  let el = document.getElementById('safeProbe');
  if (!el) {
    el = document.createElement('div'); el.id = 'safeProbe';
    el.style.cssText = 'position:fixed;left:0;top:0;width:0;height:0;visibility:hidden;pointer-events:none;' +
      'padding:env(safe-area-inset-top) env(safe-area-inset-right) env(safe-area-inset-bottom) env(safe-area-inset-left)';
    document.body.appendChild(el);
  }
  const cs = getComputedStyle(el);
  return { t: parseFloat(cs.paddingTop) || 0, r: parseFloat(cs.paddingRight) || 0, b: parseFloat(cs.paddingBottom) || 0, l: parseFloat(cs.paddingLeft) || 0 };
}

// The menu looks at the running table from low and close; starting a game flies the
// camera up to the player's place. k: 0 = menu, 1 = playing.
function cameraFor(play, t = 0) {
  const W = view.W, H = view.H, s = view.safe;
  if (!play) {
    camInit(view.port ? 36 : 31 + 1.6 * Math.sin(t * 0.13));
    const w = view.port ? W * 1.16 : W * 0.68, x = view.port ? -W * 0.08 : W * 0.36 + Math.sin(t * 0.09) * W * 0.008;
    return camFit(x, view.port ? H * 0.01 : -H * 0.05 + Math.sin(t * 0.11) * H * 0.012, w, 1e5, true);
  }
  camInit(view.port ? clamp(41 + (H / W - 1) * 22, 41, 60) : 41);
  return view.port ? camFit(4 + s.l, view.fitTop, W - 8 - s.l - s.r, H - view.fitTop - 6 - s.b, true) : camFit(W * 0.2, 4 + s.t, W * 0.6, H - 10 - s.t - s.b);
}
function flyCamera(k, t) {
  const pose = () => [CAM.el, CAM.F, CAM.OX, CAM.OY];
  cameraFor(false, t); const a = pose(); if (k <= 0) return; cameraFor(true); const b = pose(); if (k >= 1) return;
  const e = k * k * (3 - 2 * k); camInit(lerp(a[0], b[0], e) * 180 / Math.PI); CAM.F = Math.exp(lerp(Math.log(a[1]), Math.log(b[1]), e)); CAM.OX = lerp(a[2], b[2], e); CAM.OY = lerp(a[3], b[3], e);
}
function layoutGL() {
  view.menu = !UI.menu.classList.contains('hidden');
  const W = view.W, t = view.table, full = view.menu || view.port || !view.left || view.fly;
  SCENE.rect = { x: t.x, y: t.y, w: t.w, h: t.h };
  const x0 = full ? 0 : view.left.x + view.left.w, x1 = full ? W : view.right.x;
  GLT.layout({ x: x0, y: 0, w: x1 - x0, h: view.H });
  cameraFor(true); GLT.paint(P(XC, TH, 0).s * Math.min(window.devicePixelRatio || 1, 2.5) * 1.05);
  Panels.reset();
}

function layout() {
  const W = window.innerWidth, Hh = window.innerHeight, dpr = GLT.on ? Math.min(window.devicePixelRatio || 1, 2.5) : renderScale();
  view.W = W; view.H = Hh; view.dpr = dpr;
  LIGHT.bloomOn = QUAL.level === 0;
  canvas.width = Math.round(W * dpr); canvas.height = Math.round(Hh * dpr);
  view.port = W / Hh < 0.95;
  view.left = view.right = view.pads = null;
  const sa = view.safe = safeInsets();
  camInit(view.port ? clamp(41 + (1 / (W / Hh) - 1) * 22, 41, 60) : 41);
  if (view.port) {
    const dmdW = Math.min(W - 16 - sa.l - sa.r, 560), dmdH = Math.round(dmdW / 4.2);
    view.dmd = { x: (W - dmdW) / 2, y: 8 + sa.t, w: dmdW, h: dmdH };
    const top = view.fitTop = view.dmd.y + dmdH + (GLT.on ? 14 : 8);
    view.table = camFit(4 + sa.l, top, W - 8 - sa.l - sa.r, Hh - top - 6 - sa.b, true);
    // a phone held upright has room under the table: flipper pads for the thumbs
    const t = view.table, band = Hh - sa.b - (t.y + t.h) - 10;
    if (UI.touch && band >= 64) {
      const y = t.y + t.h + 8, h = Math.min(band, 130), gap = 8, lw = Math.min(110, W * 0.26);
      view.pads = {
        left: { x: 8 + sa.l, y, w: (W - lw) / 2 - 8 - gap - sa.l, h },
        launch: { x: (W - lw) / 2, y, w: lw, h },
        right: { x: (W + lw) / 2 + gap, y, w: (W - lw) / 2 - 8 - gap - sa.r, h }
      };
    }
  } else {
    view.table = camFit(W * 0.2, 6 + sa.t, W * 0.6, Hh - 12 - sa.t - sa.b);
    const t = view.table, side = Math.min(t.x - sa.l, W - t.x - t.w - sa.r) - 20;
    if (side > 140 && GLT.on) {   // full height, edge to edge: the table stands between two plates
      view.left = { x: 0, y: 0, w: Math.min(t.x - 16, 400) + sa.l, h: Hh }; const rw = Math.min(W - t.x - t.w - 16, 440) + sa.r; view.right = { x: W - rw, y: 0, w: rw, h: Hh };
      const dmdW = Math.min(view.right.w * 0.88, 520); view.dmd = { x: view.right.x + (view.right.w - dmdW) / 2, y: 18 + sa.t, w: dmdW, h: Math.round(dmdW / 4.1) };
    } else if (side > 140) {
      view.left = { x: 10 + sa.l, y: 10, w: t.x - 20 - sa.l, h: Hh - 20 };
      view.right = { x: t.x + t.w + 10, y: 10, w: W - t.x - t.w - 20 - sa.r, h: Hh - 20 };
      const dmdW = Math.min(view.right.w, 520), dmdH = Math.round(dmdW / 4.2);
      view.dmd = { x: view.right.x + (view.right.w - dmdW) / 2, y: view.right.y + 10, w: dmdW, h: dmdH };
    } else if (Math.max(t.x - sa.l, W - t.x - t.w - sa.r) >= 110) {
      // phone on its side: the display goes in a strip beside the table
      // (the one the notch leaves wider), clear of the W-A-R lanes
      const fl = t.x - sa.l, fr = W - t.x - t.w - sa.r, onLeft = fl >= fr;
      const dmdW = Math.min((onLeft ? fl : fr) - 16, 360), dmdH = Math.round(dmdW / 4.2);
      view.dmd = { x: onLeft ? 8 + sa.l : W - sa.r - 8 - dmdW, y: 10 + sa.t, w: dmdW, h: dmdH, side: onLeft ? 'left' : 'right' };
    } else {
      // no room beside it: the display sits over the back of the table
      const dmdW = Math.min(t.w * 0.7, 360), dmdH = Math.round(dmdW / 4.2);
      view.dmd = { x: (W - dmdW) / 2, y: 4, w: dmdW, h: dmdH, overlay: true };
    }
  }
  // touch launch button over the plunger
  const lp = P(524, 950, 0);
  view.launch = { x: lp.x, y: lp.y, r: Math.max(26, 34 * lp.s) };
  // pause for touch screens: top right, over the empty corner beside the arch
  view.pauseBtn = { x: view.dmd.side === 'right' ? sa.l + 26 : W - sa.r - 26, y: view.port ? view.dmd.y + view.dmd.h + 26 : 26 + sa.t, r: 17 };
  if (GLT.on) { layoutGL(); return; }
  QUAL.settle = 90;
  const front = P(XC, TH, BALL_R).s * dpr;
  view.ballSpr = ballSprite(Math.round(BALL_R * 2 * front * 1.15 + 4));
  // tinting a turret view reads pixels back, which stalls a frame: do all 16 now
  for (let d = 0; d < 16; d++) { Art.cell('turret190', d, '#c8a23c'); Art.cell('turret135', d, SENTRY_COL); Art.cell('turret135', d, '#3a3330'); }
  const t = view.table;
  buildScene({ x: Math.floor(t.x - 6), y: Math.floor(t.y - 6), w: Math.ceil(t.w + 12), h: Math.ceil(t.h + 12) });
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
// parts: sparks (streaks, bounce off the playfield)
// fire: fireball blobs, smoke and embers of explosions
// booms: one per explosion - drives its light, shock ring and scorch mark
// pops: score numbers rising out of an explosion
const BIG_SCORE = 100000;
const FX = {
  parts: [], flashes: [], fire: [], booms: [], pops: [], tracers: [],
  burst(x, y, color, n, z = 12) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, TAU), v = rand(80, 520);
      this.parts.push({ x, y, z, vz: rand(60, 260), vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rand(0.3, 0.7), max: 0.7, color });
    }
    this.trim();
  },
  trim() {
    if (this.parts.length > 500) this.parts.splice(0, this.parts.length - 500);
    if (this.fire.length > 360) this.fire.splice(0, this.fire.length - 360);
  },
  flash(color, k) { this.flashes.push({ color, a: k }); },
  // a bullet's glowing trace, from muzzle to where it hit
  tracer(x0, y0, z0, x1, y1, z1) { this.tracers.push({ x0, y0, z0, x1, y1, z1, life: 0.09 }); },
  smoke(x, y, z, k = 1) {
    this.fire.push({ kind: 'smoke', x, y, z, vx: rand(-15, 15), vy: rand(-30, -10), vz: rand(30, 60), r: rand(6, 10) * k, life: rand(0.7, 1.1), max: 0, delay: 0 });
    this.fire[this.fire.length - 1].max = this.fire[this.fire.length - 1].life;
    this.trim();
  },
  // An explosion for a big award, sized by the points: 100,000 is a
  // grenade, a multi-million super jackpot a small mushroom cloud. Everything
  // bright is light (additive) and short; the smoke is thin; balls are kept
  // clear of all of it when it is drawn (07b-scene.js), so play stays readable.
  explode(x, y, pts) {
    const last = this.booms[this.booms.length - 1];
    if (last && last.t < 0.1 && Math.hypot(last.x - x, last.y - y) < 90) {
      // two awards from one shot (jackpot + combo): one bigger blast, one total
      last.pts += pts; last.pop.n = last.pts;
      const k = clamp(Math.log10(last.pts / BIG_SCORE) + 1, 1, 3.4);
      if (k > last.k + 0.2) { this.blast(last.x, last.y, k - last.k); last.k = k; last.pop.k = k; }
      return;
    }
    const k = clamp(Math.log10(pts / BIG_SCORE) + 1, 1, 3.4);
    const pop = { x, y, t: 0, n: pts, k };
    this.booms.push({ x, y, k, t: 0, pts, life: 1.4 + k * 0.5, pop });
    this.pops.push(pop);
    this.blast(x, y, k);
    Snd.play('blast', x, k);
    if (UI.touch && navigator.vibrate) try { navigator.vibrate(Math.round(25 + k * 25)); } catch (e) { /* not allowed */ }
    phys.shake = Math.min(1, Math.max(phys.shake, 0.3 + k * 0.18));
  },
  blast(x, y, k) {
    const kk = Math.sqrt(k);
    // fireball: hot blobs that rise and cool from white to deep red
    for (let i = 0, n = Math.round(10 + 9 * k); i < n; i++) {
      const a = rand(0, TAU), v = rand(30, 190) * kk;
      this.fire.push({ kind: 'fire', x: x + Math.cos(a) * 6, y: y + Math.sin(a) * 6, z: rand(4, 14), vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: rand(30, 150) * kk, r: rand(9, 17) * kk, life: rand(0.35, 0.75) * (0.8 + k * 0.15), max: 0 });
    }
    // smoke: dark, thin, after the flash, rising and spreading
    for (let i = 0, n = Math.round(4 + 3 * k); i < n; i++) {
      const a = rand(0, TAU), v = rand(10, 60) * kk;
      this.fire.push({ kind: 'smoke', x: x + Math.cos(a) * 10, y: y + Math.sin(a) * 10, z: rand(10, 24), vx: Math.cos(a) * v, vy: Math.sin(a) * v - 20, vz: rand(35, 75), r: rand(14, 24) * kk, life: rand(1.0, 1.6) * (0.8 + k * 0.2), max: 0, delay: rand(0.08, 0.25) });
    }
    // embers drift up long after
    for (let i = 0, n = Math.round(8 + 6 * k); i < n; i++) {
      const a = rand(0, TAU), v = rand(20, 120) * kk;
      this.fire.push({ kind: 'ember', x, y, z: rand(8, 30), vx: Math.cos(a) * v, vy: Math.sin(a) * v, vz: rand(40, 120), r: rand(1.4, 2.6), life: rand(0.9, 1.9), max: 0, seed: rand(0, 9) });
    }
    for (const f of this.fire) if (!f.max) f.max = f.life;
    // sparks bounce off the glass-flat playfield
    for (let i = 0, n = Math.round(16 + 14 * k); i < n; i++) {
      const a = rand(0, TAU), v = rand(220, 820) * kk;
      this.parts.push({ x, y, z: rand(6, 20), vz: rand(120, 520), vx: Math.cos(a) * v, vy: Math.sin(a) * v, life: rand(0.5, 1.1), max: 1.1, color: Math.random() < 0.6 ? '#ffd27a' : '#ff8a3c', bounce: true });
    }
    this.trim();
  },
  update() {
    for (const p of this.parts) {
      p.x += p.vx * TICK; p.y += p.vy * TICK; p.vx *= 0.94; p.vy = p.vy * 0.94 + 120 * TICK;
      p.z += p.vz * TICK; p.vz -= 900 * TICK;
      if (p.z < 0) { p.z = 0; if (p.bounce && p.vz < -80) { p.vz *= -0.42; p.vx *= 0.7; p.vy *= 0.7; } else p.vz = 0; }
      p.life -= TICK;
    }
    this.parts = this.parts.filter(p => p.life > 0);
    for (const f of this.fire) {
      if (f.delay > 0) { f.delay -= TICK; continue; }
      const drag = f.kind === 'fire' ? 0.92 : 0.96;
      f.x += f.vx * TICK; f.y += f.vy * TICK; f.z += f.vz * TICK;
      f.vx *= drag; f.vy *= drag; f.vz *= f.kind === 'ember' ? 0.99 : 0.95;
      f.life -= TICK;
    }
    this.fire = this.fire.filter(f => f.life > 0);
    for (const b of this.booms) b.t += TICK;
    this.booms = this.booms.filter(b => b.t < b.life);
    for (const p of this.pops) p.t += TICK;
    for (const t of this.tracers) t.life -= TICK;
    this.tracers = this.tracers.filter(t => t.life > 0);
    this.pops = this.pops.filter(p => p.t < 1.7);
    for (const f of this.flashes) f.a *= 0.86;
    this.flashes = this.flashes.filter(f => f.a > 0.02);
  },
  clear() { this.parts.length = this.fire.length = this.booms.length = this.pops.length = this.flashes.length = this.tracers.length = 0; }
};

// ---------- table pieces ----------
function blinkOn(st) { return st === 1 || (st === 2 && (game.t >> 4) % 2 === 0) || (st === 3 && (game.t >> 2) % 2 === 0); }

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
    'ORBIT  lights missions and extra ball',
    'W-A-R lanes start a special: SENTRY GUN, MINEFIELD, BARRAGE'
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
    row('SPECIAL', gm.special ? gm.special.def.name + '  ' + Math.ceil(gm.special.left / 60) : gm.specialPending ? 'READY' : 'W-A-R ' + gm.lanes.filter(Boolean).length + ' / 3',
      gm.special ? '#ff4b3e' : '#ffb35c');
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
  if (!UI.touch) return;
  const g = ctx;
  // pause
  const pb = view.pauseBtn;
  if (game.state === 'play') {
    g.save(); g.globalAlpha = 0.75;
    g.fillStyle = 'rgba(18,12,10,0.7)'; g.beginPath(); g.arc(pb.x, pb.y, pb.r, 0, TAU); g.fill();
    g.strokeStyle = 'rgba(255,122,46,0.6)'; g.lineWidth = 1.5; g.stroke();
    g.fillStyle = '#f3e9dc'; g.fillRect(pb.x - 5, pb.y - 6, 3.5, 12); g.fillRect(pb.x + 1.5, pb.y - 6, 3.5, 12);
    g.restore();
  }
  if (game.state !== 'play') return;
  const ready = plungerBall() || game.cannon.state === 'aim';
  const label = game.cannon.state === 'aim' ? 'FIRE' : 'LAUNCH';
  if (view.pads) {
    const P2 = view.pads;
    const pad = (r, on, text, hot) => {
      g.save();
      g.beginPath(); g.roundRect ? g.roundRect(r.x, r.y, r.w, r.h, 14) : g.rect(r.x, r.y, r.w, r.h);
      const gr = g.createLinearGradient(0, r.y, 0, r.y + r.h);
      gr.addColorStop(0, on ? 'rgba(255,138,60,0.5)' : hot ? 'rgba(217,80,26,0.42)' : 'rgba(255,122,46,0.12)');
      gr.addColorStop(1, on ? 'rgba(255,90,30,0.35)' : 'rgba(40,20,12,0.5)');
      g.fillStyle = gr; g.fill();
      g.strokeStyle = on ? '#ffb07a' : 'rgba(255,122,46,0.45)'; g.lineWidth = 1.5; g.stroke();
      g.fillStyle = on ? '#fff' : 'rgba(243,233,220,0.75)';
      g.font = `900 ${Math.min(16, r.w * 0.14)}px Arial Black, Arial`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillText(text, r.x + r.w / 2, r.y + r.h / 2);
      g.restore();
    };
    pad(P2.left, FL[0].held, '◀ FLIP', false);
    pad(P2.right, FL[1].held, 'FLIP ▶', false);
    pad(P2.launch, UI.launchHeld, label, ready);
    return;
  }
  const L = view.launch;
  g.save();
  g.globalAlpha = ready ? 0.9 : 0.4;
  g.fillStyle = UI.launchHeld ? '#ff8a3c' : 'rgba(217,80,26,0.85)';
  g.beginPath(); g.arc(L.x, L.y, L.r, 0, TAU); g.fill();
  g.strokeStyle = '#ffb07a'; g.lineWidth = 2; g.stroke();
  g.fillStyle = '#fff'; g.font = `900 ${L.r * 0.34}px Arial Black, Arial`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillText(label, L.x, L.y);
  g.restore();
}

function render(dt, alpha) {
  if (GLT.on) {
    view.clock = (view.clock || 0) + dt;
    if (view.menu || view.fly) {
      if (view.fly) { view.fly += dt / 1.1; if (view.fly >= 2) { view.fly = 0; canvas.style.opacity = ''; layout(); } }
      if (view.menu || view.fly) { flyCamera(view.menu ? 0 : view.fly - 1, view.clock); GLT.aim(); }
    }
    GLT.render(dt, alpha);
    if (GLT.on) { Panels.draw(); return; }
  }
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
