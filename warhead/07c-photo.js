'use strict';
// ============================================================
// WARHEAD - photographic tricks for the canvas renderer
// The eye judges "real" mostly by reflections and light, so:
// - each ball is a mirror: every pixel of it is traced as a ray off a
//   sphere into the scene - the lit playfield around it (with the inserts
//   that are on), reactors, flippers and other balls nearby, the backbox
//   with the backglass and the display, a softbox overhead, the room;
// - the playfield is clear-coated: walls, posts and balls show faint,
//   blurred mirror images in it;
// - balls throw several soft shadows, one per lamp nearby;
// - a glass sheet over the table catches the room light; fine grain.
// Static parts are baked once per layout; per frame only the balls are
// traced (a few thousand rays each, skipped while a ball sits still).
// ============================================================
const PHOTO = { ok: false, env: null, ew: 0, eh: 0, ek: 1, bg: null, bgw: 0, bgh: 0, cache: new WeakMap(), glass: null, grain: null };

// a small copy of the lit, prerendered table that the reflections sample
// (reading pixels fails on pages opened from file:// - the balls then keep
// the painted look)
function buildEnv(rect) {
  PHOTO.ok = false;
  const k = Math.min(0.6, 420 / Math.max(rect.w, rect.h));
  const w = Math.ceil(rect.w * k), h = Math.ceil(rect.h * k);
  const c = mkCanvas(w, h), g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#20160f'; g.fillRect(0, 0, w, h);
  g.drawImage(SCENE.floor, 0, 0, w, h);
  g.drawImage(SCENE.stat, 0, 0, w, h);
  try { PHOTO.env = g.getImageData(0, 0, w, h).data; PHOTO.ok = true; } catch (e) { PHOTO.env = null; }
  PHOTO.ew = w; PHOTO.eh = h; PHOTO.ek = k;
  PHOTO.bg = null;
  if (backglass.complete && backglass.naturalWidth) {
    const bw = 96, bh = 64, b = mkCanvas(bw, bh), bgc = b.getContext('2d', { willReadFrequently: true });
    bgc.drawImage(backglass, 0, 0, bw, bh);
    try { PHOTO.bg = bgc.getImageData(0, 0, bw, bh).data; PHOTO.bgw = bw; PHOTO.bgh = bh; } catch (e) { PHOTO.bg = null; }
  }
  PHOTO.cache = new WeakMap();
  buildGlass(rect);
}

// what a ray leaving the table upward sees: the backbox (backglass, display,
// cabinet head), a big soft light overhead, the dark room, the player
const RC = [0, 0, 0];
const smooth = (t) => t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t);
function roomColor(rx, ry, rz, sx, sy, sz) {
  // a dim arcade: grey walls brighter toward the ceiling lights
  let r = 74 + rz * 46, g = 68 + rz * 42, b = 66 + rz * 40;
  if (ry > 0.25 && rz < 0.55) { r *= 0.55; g *= 0.55; b *= 0.55; }   // the player, in front of the machine
  if (ry < -0.02) {
    const t = (-60 - sy) / ry, hx = sx + rx * t, hz = sz + rz * t;
    if (hx > -10 && hx < TW + 10 && hz > 0 && hz < 940) {
      if (hz < 280) { r = 62; g = 44; b = 34; }                       // cabinet head
      else if (hz < 360) {                                            // the display, glowing amber
        const line = ((hz | 0) & 3) < 2 ? 1 : 0.55;
        r = 210 * line; g = 92 * line; b = 26 * line;
      } else if (hz < 900 && PHOTO.bg) {                              // the backglass, lit from behind
        const u = clamp((hx + 10) / (TW + 20), 0, 0.999), v = clamp(1 - (hz - 360) / 540, 0, 0.999);
        const o = (((v * PHOTO.bgh) | 0) * PHOTO.bgw + ((u * PHOTO.bgw) | 0)) * 4;
        r = PHOTO.bg[o] * 1.7 + 30; g = PHOTO.bg[o + 1] * 1.6 + 24; b = PHOTO.bg[o + 2] * 1.5 + 22;
      } else if (hz < 900) { r = 150; g = 80; b = 40; }
      else { r = 40; g = 34; b = 32; }
      RC[0] = r; RC[1] = g; RC[2] = b;
      return;
    }
  }
  // softbox over the machine
  if (rz > 0.3) {
    const t = (900 - sz) / rz, hx = sx + rx * t, hy = sy + ry * t;
    const f = smooth((hx + 800) / 420) * smooth((TW + 800 - hx) / 420) * smooth((hy + 300) / 400) * smooth((2900 - hy) / 500);
    if (f > 0) { r += (236 - r) * f; g += (230 - g) * f; b += (222 - b) * f; }
    // two ceiling tubes cross it, brighter still
    for (const ty of [700, 1500]) {
      const d = Math.abs(hy - ty);
      if (d < 90 && hx > -500 && hx < TW + 500) { const k = (1 - d / 90) * 0.9; r += (255 - r) * k; g += (252 - g) * k; b += (246 - b) * k; }
    }
  }
  RC[0] = r; RC[1] = g; RC[2] = b;
}

// key light for the sharp highlight: up, to the left, toward the player
const KEY = (() => { const x = -0.38, y = 0.5, z = 0.78, l = Math.hypot(x, y, z); return [x / l, y / l, z / l]; })();

// trace one ball into its own small canvas; returns that canvas (or null)
function traceBall(b, z, rpxCss) {
  if (!PHOTO.ok) return null;
  const dpr = view.dpr;
  const fast = Math.hypot(b.vx || 0, b.vy || 0) > 1700;
  let N = Math.max(14, Math.min(fast ? 40 : 76, Math.ceil(rpxCss * 2 * dpr) + 2));
  let e = PHOTO.cache.get(b);
  if (!e || e.N !== N) {
    const c = mkCanvas(N, N), cg = c.getContext('2d');
    e = { N, c, cg, img: cg.createImageData(N, N), x: 1e9, y: 0, z: 0, sig: '' };
    PHOTO.cache.set(b, e);
  }
  const BR = BALL_R, bx = b.x, by = b.y, bz = z + BR;
  // lit inserts, bumpers, flippers, balls and explosions near this ball
  const lamps = [], sph = [], booms = [];
  let sig = '';
  for (const l of INSERTS) {
    if (Math.abs(l.x - bx) > 170 || Math.abs(l.y - by) > 170) continue;
    if (!blinkOn(lampState(l.id))) continue;
    const rad = (l.shape === 'arrow' ? l.h : l.shape === 'rect' ? Math.max(l.w, l.h) : l.w * 2.4) * 1.15;
    lamps.push([l.x, l.y, rad * rad, rgbOf(l.color)]);
    sig += l.id;
  }
  for (const q of T.bumpers) {
    if (Math.abs(q.x - bx) > 160 || Math.abs(q.y - by) > 160) continue;
    const on = q.flash > 0.2;
    sph.push([q.x, q.y, 20, 21, on ? 200 : 50, on ? 255 : 190, on ? 220 : 120]);
    sig += on ? 'B' : 'b';
  }
  for (const f of FL) {
    if (Math.abs(f.x - bx) > 150 || Math.abs(f.y - by) > 150) continue;
    for (const t of [0.12, 0.42, 0.72, 0.95]) {
      const rr = f.r0 + (f.r1 - f.r0) * t;
      sph.push([f.x + Math.cos(f.ang) * f.len * t, f.y + Math.sin(f.ang) * f.len * t, 7, rr, 200, 64, 40]);
    }
    sig += (f.ang * 100 | 0);
  }
  for (const o of balls) {
    if (o === b || (o.mode !== 'play' && o.mode !== 'rail')) continue;
    if (Math.abs(o.x - bx) > 120 || Math.abs(o.y - by) > 120) continue;
    sph.push([o.x, o.y, (o.mode === 'rail' ? o.z : 0) + BR, BR, 150, 152, 156]);
    sig += 'o' + (o.x | 0) + (o.y | 0);
  }
  for (const bm of FX.booms) {
    const k = boomLight(bm) * (bm.k || 1);
    if (k < 0.04) continue;
    let lx = bm.x - bx, ly = bm.y - by, lz = 30 - bz;
    const d = Math.hypot(lx, ly, lz);
    if (d > 420) continue;
    booms.push([lx / d, ly / d, lz / d, Math.min(0.9, k * 0.45 * Math.min(1, 140 / d))]);
    sig += 'x';
  }
  // still ball, nothing changed around it: keep the last image
  if (!booms.length && Math.abs(e.x - bx) < 0.6 && Math.abs(e.y - by) < 0.6 && Math.abs(e.z - z) < 0.6 && e.sig === sig && e.dpr === dpr) return e.c;
  e.x = bx; e.y = by; e.z = z; e.sig = sig; e.dpr = dpr;

  let Dx = bx - CAM.cx, Dy = by - CAM.cy, Dz = bz - CAM.cz;
  const dl = Math.hypot(Dx, Dy, Dz); Dx /= dl; Dy /= dl; Dz /= dl;
  let Rx = -Dy, Ry = Dx;
  const rl = Math.hypot(Rx, Ry); Rx /= rl; Ry /= rl;
  const Ux = -Dz * Ry, Uy = Dz * Rx, Uz = Dx * Ry - Dy * Rx;
  // half vector of the key light for the sharp highlight
  let Hx = KEY[0] - Dx, Hy = KEY[1] - Dy, Hz = KEY[2] - Dz;
  const hl = Math.hypot(Hx, Hy, Hz); Hx /= hl; Hy /= hl; Hz /= hl;
  const env = PHOTO.env, ew = PHOTO.ew, eh = PHOTO.eh, ek = PHOTO.ek, RX = SCENE.rect.x, RY = SCENE.rect.y;
  const cx = CAM.cx, cy = CAM.cy, cz = CAM.cz, fy = CAM.fy, fz = CAM.fz, uy = CAM.uy, uz = CAM.uz, F = CAM.F, OX = CAM.OX, OY = CAM.OY;
  const shx = bx + bz * 0.4, shy = by + bz * 0.55;   // own shadow, as ballShadow draws it
  const data = e.img.data, rpx = N / 2 - 1, c0 = N / 2;
  let i = 0;
  for (let j = 0; j < N; j++) {
    const v = (j + 0.5 - c0) / rpx;
    for (let k = 0; k < N; k++, i += 4) {
      const u = (k + 0.5 - c0) / rpx, q = u * u + v * v;
      if (q > 1 + 2.5 / rpx) { data[i + 3] = 0; continue; }
      const w = Math.sqrt(Math.max(0.0004, 1 - q));
      const nx = u * Rx - v * Ux - w * Dx, ny = u * Ry - v * Uy - w * Dy, nz = -v * Uz - w * Dz;
      const rx = Dx + 2 * w * nx, ry = Dy + 2 * w * ny, rz = Dz + 2 * w * nz;
      const sx = bx + nx * BR, sy = by + ny * BR, sz = bz + nz * BR;
      let cr = 0, cg = 0, cb = 0, best = 1e9;
      // solids nearby
      for (let s = 0; s < sph.length; s++) {
        const S = sph[s], ox = sx - S[0], oy = sy - S[1], oz = sz - S[2];
        const bb = ox * rx + oy * ry + oz * rz, cc = ox * ox + oy * oy + oz * oz - S[3] * S[3], disc = bb * bb - cc;
        if (disc <= 0) continue;
        const t = -bb - Math.sqrt(disc);
        if (t <= 0 || t >= best) continue;
        best = t;
        const hz = (sz + rz * t - S[2]) / S[3];
        const sh = 0.45 + 0.55 * Math.max(0, hz);
        cr = S[4] * sh; cg = S[5] * sh; cb = S[6] * sh;
      }
      if (best === 1e9) {
        if (rz < -0.003) {
          const t = -sz / rz, hx = sx + rx * t, hy = sy + ry * t;
          if (hx < 0 || hx > TW || hy < 0 || hy > TH) { cr = 84; cg = 58; cb = 42; }
          else {
            const dy = hy - cy, dz = -cz, kk = F / (dy * fy + dz * fz);
            let ex = ((OX + (hx - cx) * kk - RX) * ek) | 0, ey = ((OY - (dy * uy + dz * uz) * kk - RY) * ek) | 0;
            if (ex < 0) ex = 0; else if (ex >= ew) ex = ew - 1;
            if (ey < 0) ey = 0; else if (ey >= eh) ey = eh - 1;
            const o = (ey * ew + ex) * 4;
            cr = env[o] * 1.75 + 8; cg = env[o + 1] * 1.7 + 6; cb = env[o + 2] * 1.7 + 6;
            for (let m = 0; m < lamps.length; m++) {
              const Lm = lamps[m], ddx = hx - Lm[0], ddy = hy - Lm[1], d2 = ddx * ddx + ddy * ddy;
              if (d2 < Lm[2]) { const f = 1 - d2 / Lm[2], a = f * f * 1.3; cr += Lm[3][0] * a; cg += Lm[3][1] * a; cb += Lm[3][2] * a; }
            }
            const qx = hx - shx, qy = hy - shy, d2 = qx * qx + qy * qy;
            if (d2 < 420) { const f = 0.3 + 0.7 * d2 / 420; cr *= f; cg *= f; cb *= f; }
          }
        } else { roomColor(rx, ry, rz, sx, sy, sz); cr = RC[0]; cg = RC[1]; cb = RC[2]; }
      }
      // polished steel: strong reflection, stronger still at grazing angles
      const g1 = 1 - w, fr = 0.74 + 0.26 * g1 * g1 * g1 * g1 * g1;
      let R = cr * fr, G = cg * fr, B = cb * fr * 1.04;
      for (let m = 0; m < booms.length; m++) {
        const Bm = booms[m], l = nx * Bm[0] + ny * Bm[1] + nz * Bm[2];
        if (l > 0) { const a = l * Bm[3] * 255; R += a; G += a * 0.62; B += a * 0.3; }
      }
      const nh = nx * Hx + ny * Hy + nz * Hz;
      if (nh > 0.97) { const s2 = nh * nh, s4 = s2 * s2, s8 = s4 * s4, s16 = s8 * s8, s64 = s16 * s16 * s16 * s16; const sp = s64 * s64 * 330; R += sp; G += sp; B += sp; }
      data[i] = R; data[i + 1] = G; data[i + 2] = B;
      data[i + 3] = (1 - Math.sqrt(q)) * rpx * 255 + 128;
    }
  }
  e.cg.putImageData(e.img, 0, 0);
  return e.c;
}

// a ball: traced image, or the painted sprite where pixels can't be read
function drawBallPhoto(g, b, p, r, z) {
  const img = traceBall(b, z, r);
  const spd = Math.hypot(b.vx || 0, b.vy || 0);
  const src = img || view.ballSpr;
  const pad = img ? 1 : 0;
  // a little motion blur when it really flies, like a camera shutter
  if (spd > 1500 && b.mode === 'play') {
    const k = Math.min(1, (spd - 1500) / 2500);
    for (const [f, a] of [[0.012, 0.32], [0.024, 0.16]]) {
      const q = P(b.x - b.vx * f, b.y - b.vy * f, z + BALL_R);
      g.globalAlpha = a * k;
      g.drawImage(src, q.x - r - pad, q.y - r - pad, (r + pad) * 2, (r + pad) * 2);
    }
    g.globalAlpha = 1;
  }
  g.drawImage(src, p.x - r - pad, p.y - r - pad, (r + pad) * 2, (r + pad) * 2);
}

// the ball's mirror image in the clear-coated playfield
function drawBallReflections(g) {
  for (const b of balls) {
    if (b.mode !== 'play' || b.hold) continue;
    const z = Math.max(b.zv || 0, b.hz || 0);
    const e = PHOTO.cache.get(b);
    const src = e ? e.c : view.ballSpr;
    const p = P(b.x, b.y, -(z + BALL_R)), r = BALL_R * p.s;
    g.save();
    g.globalAlpha = Math.max(0, 0.2 - z * 0.004);
    g.translate(p.x, p.y); g.scale(1, -0.92);
    g.drawImage(src, -r - 1, -r - 1, r * 2 + 2, r * 2 + 2);
    g.restore();
  }
}

// flippers and reactors are drawn live, so their mirror images are too
function drawLiveReflections(g) {
  g.save();
  pathPts(g, SCENE.outline); g.clip();
  ZS = -1;
  g.globalAlpha = 0.13;
  for (const f of FL) drawLayers(g, flipperObj(f).layers);
  g.globalAlpha = 0.16;
  for (const b of T.bumpers) drawLayers(g, bumperObj(b).layers);
  ZS = 1;
  // the lit caps glow in the clear coat under them
  g.globalCompositeOperation = 'lighter';
  for (const b of T.bumpers) {
    const t = P(b.x, b.y + 6, -26), r = 34 * t.s;
    g.globalAlpha = 0.16 + b.flash * 0.3;
    g.drawImage(glowSprite('#4dffa6'), t.x - r, t.y - r * 0.7, r * 2, r * 1.4);
  }
  g.restore();
}

// soft shadows away from the lamps nearby, under the overhead one
function ballLampShadows(g, b, h) {
  const list = [];
  for (const L of GI) {
    const dx = b.x - L[0], dy = b.y - L[1], d = Math.hypot(dx, dy);
    if (d > L[2] * 1.1 || d < 1) continue;
    list.push([dx / d, dy / d, d, L[3] * (1 - d / (L[2] * 1.1))]);
  }
  list.sort((a, c) => c[3] - a[3]);
  for (const [ux, uy, d, a] of list.slice(0, 3)) {
    // a lamp low under the plastics: the shadow stretches away from it
    const len = Math.min(44, h * d / 34), al = Math.min(0.2, a * 0.26);
    if (al < 0.02) continue;
    for (const [grow, k] of [[1.35, 0.45], [0.9, 1]]) {
      const A = BALL_R * 0.85 * grow + len / 2, Bq = BALL_R * 0.85 * grow, cx = b.x + ux * len / 2, cy = b.y + uy * len / 2;
      const pts = [];
      for (let i = 0; i < 16; i++) {
        const t = i / 16 * TAU, ca = Math.cos(t) * A, sa = Math.sin(t) * Bq;
        pts.push(proj2(cx + ux * ca - uy * sa, cy + uy * ca + ux * sa, 0));
      }
      g.fillStyle = `rgba(0,0,0,${al * k})`;
      pathPts(g, pts); g.fill();
    }
  }
}

// ---------- glass and grain ----------
function buildGlass(rect) {
  const k = Math.min(0.5, 480 / Math.max(rect.w, rect.h));
  const w = Math.ceil(rect.w * k), h = Math.ceil(rect.h * k);
  const c = mkCanvas(w, h), g = c.getContext('2d');
  g.scale(k, k); g.translate(-rect.x, -rect.y);
  g.save();
  pathPts(g, SCENE.outline); g.clip();
  const top = P(XC, 0, 0), bot = P(XC, TH, 0), lft = P(0, TH / 2, 0), rgt = P(TW, TH / 2, 0);
  // the room's softbox mirrored in the glass: a wide diagonal sheen
  const gr = g.createLinearGradient(lft.x, top.y, rgt.x, bot.y);
  gr.addColorStop(0, 'rgba(255,240,220,0)'); gr.addColorStop(0.28, 'rgba(255,240,220,0.0)');
  gr.addColorStop(0.36, 'rgba(255,240,220,0.06)'); gr.addColorStop(0.44, 'rgba(255,240,220,0.015)');
  gr.addColorStop(0.62, 'rgba(255,240,220,0)'); gr.addColorStop(0.7, 'rgba(255,240,220,0.035)'); gr.addColorStop(0.74, 'rgba(255,240,220,0)');
  g.fillStyle = gr; g.fillRect(rect.x, rect.y, rect.w, rect.h);
  // the backbox lights mirrored near the head of the table
  const hb = g.createRadialGradient(top.x, top.y - (bot.y - top.y) * 0.05, 0, top.x, top.y, (rgt.x - lft.x) * 0.55);
  hb.addColorStop(0, 'rgba(255,170,110,0.09)'); hb.addColorStop(1, 'rgba(255,170,110,0)');
  g.fillStyle = hb; g.fillRect(rect.x, rect.y, rect.w, rect.h);
  g.restore();
  PHOTO.glass = c;
  // grain: black and white specks, balanced so nothing turns grey
  const n = 128, gc = mkCanvas(n, n), gg = gc.getContext('2d'), id = gg.createImageData(n, n);
  for (let i = 0; i < n * n; i++) {
    const v = Math.random() < 0.5 ? 0 : 255;
    id.data[i * 4] = id.data[i * 4 + 1] = id.data[i * 4 + 2] = v;
    id.data[i * 4 + 3] = Math.random() * 22;
  }
  gg.putImageData(id, 0, 0);
  PHOTO.grain = gc;
}
function drawGlass(g, R) {
  if (PHOTO.glass) {
    g.globalCompositeOperation = 'lighter';
    g.drawImage(PHOTO.glass, R.x, R.y, R.w, R.h);
    g.globalCompositeOperation = 'source-over';
  }
  // grain only at the top quality level
  if (PHOTO.grain && QUAL.level === 0) {
    const pat = g.createPattern(PHOTO.grain, 'repeat');
    g.save();
    pathPts(g, SCENE.outline); g.clip();
    g.translate((Math.random() * 128) | 0, (Math.random() * 128) | 0);
    g.scale(1 / view.dpr, 1 / view.dpr);
    g.fillStyle = pat; g.globalAlpha = 0.6;
    g.fillRect(-256 * view.dpr, -256 * view.dpr, (R.x + R.w + 512) * view.dpr, (R.y + R.h + 512) * view.dpr);
    g.restore();
  }
}
