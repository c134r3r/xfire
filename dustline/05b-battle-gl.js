'use strict';
// ============================================================
// DUSTLINE - field battles on the GPU (shared/forge.js)
// Units, rings and the horizon stay Canvas 2D, on a see-through layer. Forge
// draws the ground (one height field with the channel and the rocks' feet,
// under a low evening sun), lights, particles and the final picture; the HUD
// has its own canvas on top. Without a GPU BattleGL.on is false and
// 05-battle-view.js paints everything the way it did before.
//
// World of the ground: x as in the battle, y doubled (the field is seen at
// a slant, so a circle on the ground is an ellipse half as high), z up.
// ============================================================
const BattleGL = (() => {
  const SUN = [-0.62, -0.44, 0.5], SQ = 2;                       // ground units per battle unit in y
  let F = null, layer = null, lg = null, hudC = null, hudG = null, fade = 0, shown = false, hudAge = 9, q = 1, sizeKey = '', wind = 0;
  const on = () => !!F && !F.dead;
  const rgb = (h) => { const n = parseInt(h, 16); return [(n >> 16) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };
  const COLD = [0.5, 0.85, 1], TOX = [0.62, 1, 0.3], GOLD = [1, 0.78, 0.42];
  const tone = (fac) => fac === 'evolved' ? TOX : fac === 'series9' ? COLD : GOLD;

  function init(canvas) {
    if (typeof Forge === 'undefined') return;
    layer = mkCanvas(16, 16);
    F = Forge.create({ source: layer, anchor: canvas, layer: true, maxPixels: 2.7e6, name: 'dustline' });
    if (!F) return;
    lg = layer.getContext('2d');
    hudC = mkCanvas(16, 16); hudG = hudC.getContext('2d');
    hudC.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;display:none';
    F.canvas.style.display = 'none'; F.canvas.parentNode.insertBefore(hudC, F.canvas.nextSibling);
    F.onlevel = () => { sizeKey = ''; };
    F.onstop = () => { hudC.remove(); BattleView.back = null; if (Battle.active && Battle.info) { BattleView.miniC = null; BattleView.buildGround(Battle.info); } };
    F.fx.dustColor = [0.46, 0.31, 0.17];
  }
  function show(v) { if (!on() || v === shown) return; shown = v; F.canvas.style.display = hudC.style.display = v ? 'block' : 'none'; hudAge = 9; }

  // ---------- ground ----------
  let mask = null;
  function build(cfg) {
    F.reset(); fade = 0; wind = 0;
    const W = FW, H = FH * SQ, C = 5, mw = Math.round(W / C), mh = Math.round(H / C), data = new Float32Array(mw * mh * 4), seed = Math.random() * 97, n = makeNoise(mulberry((seed * 1e6) | 0));
    const pools = [], free = (x, y, r) => !Battle.rocks.some((o) => Math.hypot(o.x - x, (o.y - y) * SQ) < o.r + r * 1.6) && !(Battle.river && Math.abs(x - CH_X) < CH_W / 2 + r * 1.8);
    for (let k = 0, left = cfg.kind === 'field' ? 9 : 5; k < 80 && left > 0; k++) { const x = rand(280, FW - 280), y = rand(70, FH - 50), r = rand(20, 46); if (free(x, y, r)) { pools.push([x, y * SQ, r]); left--; } }
    for (let y = 0; y < mh; y++) for (let x = 0; x < mw; x++) {
      const i = (y * mw + x) * 4, wx = (x + 0.5) * C, wy = (y + 0.5) * C; let rock = -60, top = 0, oil = 0;
      for (const o of Battle.rocks) { const d = o.r * 0.74 - Math.hypot(wx - o.x, (wy - (o.y - 2) * SQ) * 0.8); if (d > rock) { rock = d; top = o.r * 0.62; } }
      for (const p of pools) { const dx = wx - p[0], dy = (wy - p[1]) * 0.72, d = Math.hypot(dx, dy); if (d < p[2] * 2) oil = Math.max(oil, clamp((p[2] * (0.72 + n(wx / 26, wy / 26, 3) * 0.62) - d) / 16 + 0.5, 0, 1)); }
      const cut = Battle.river ? (CH_W / 2 - 17 + (n(wy / 90 + (wx < CH_X ? 9 : 40), 3, 4) - 0.5) * 24 - Math.abs(wx - CH_X)) * 0.5 : -99;   // half the slope: a wall wide enough to catch light
      data[i] = rock; data[i + 1] = cut; data[i + 2] = oil; data[i + 3] = top;
    }
    mask = { data, mw, mh };
    const tex = 3.2e6;
    F.bakeGround({
      macro: 0.4, w: W, h: H, res: Math.min(1.1, Math.sqrt(tex / (W * H))), seed, mask: { w: mw, h: mh, data }, sun: SUN, dune: 17, slope: 13, warp: 7, depth: 40, crack: 4, plateau: 4, strata: 0.35, sandTop: 0.8, absorb: 13,
      detail: [1 / 150, 1 / 110, 1 / 92, 0.62], oil: 0.3, tar: true, sliced: true,
      colors: ['6c5140', '977858', '86674c', '4a372a', '86634a', '0b0907', '7a5438', '0a0808'].map(rgb)
    });
    // a few old shell holes
    for (let k = 0; k < 9; k++) { const x = rand(160, FW - 160), y = rand(60, FH - 40); if (free(x, y, 40)) F.decal(0, x, y * SQ, rand(20, 46), rand(0, TAU), 1, -rand(0.5, 1)); }
  }
  // the same field as a small picture, for the map in the corner
  function mini() {
    const c = mkCanvas(FW / 4, FH / 4), g = c.getContext('2d'); if (!mask) return c;
    const s = mkCanvas(mask.mw, mask.mh), sg = s.getContext('2d'), im = sg.createImageData(mask.mw, mask.mh), d = im.data;
    for (let i = 0; i < d.length; i += 4) { const m = mask.data, k = m[i] > 0 ? 0.34 : m[i + 1] > 0 || m[i + 2] > 0.5 ? 0.12 : 1 - 0.3 * clamp(1 + m[i + 1] / 14, 0, 1); d[i] = 158 * k; d[i + 1] = 124 * k; d[i + 2] = 92 * k; d[i + 3] = 255; }
    sg.putImageData(im, 0, 0); g.imageSmoothingQuality = 'high'; g.drawImage(s, 0, 0, c.width, c.height); Art.roughen(g, 0, 0, c.width, c.height, 0.5, 0.5);
    return c;
  }
  const overOil = (x, r) => Battle.river && Math.abs(x - CH_X) < CH_W / 2 + r;
  function decal(kind, x, y, r) {
    if (kind === 'crater' || overOil(x, r * 0.6)) return;          // explode() digs its own
    if (kind === 'scorch') F.decal(1, x, y * SQ, r * 1.5, rand(0, TAU), 1, 1);
    else if (kind === 'blood') { for (let i = 0; i < 2; i++) F.decal(3, x + rand(-8, 8), (y + rand(-3, 3)) * SQ, rand(8, 17), rand(0, TAU), 1, 0.8); F.fx.blood(x, y * SQ, 16, rand(0, TAU), 1.7); }
  }

  // ---------- effects ----------
  function explode(x, y, size) { F.fx.explosion(x, y * SQ, 5, 50 * size, { crater: !overOil(x, 30), dust: 1.25, smoke: 1.2 }); hudAge = 9; }
  // the battle describes small effects as records; each becomes GPU particles once
  function consume() {
    const keep = [];
    for (const f of Battle.fx) {
      if (f.k === 'mark' || f.k === 'target') { keep.push(f); continue; }
      if (f.k === 'smoke') { if (f.dark) F.fx.smoke(f.x, f.y * SQ + 20, 16, f.s * 1.25, 1, Math.random() < 0.3 ? 0.7 : 0.1); else F.emit(1, f.x, f.y * SQ + 60, 30, f.vx * 2.4, rand(-12, 12), 12, f.life * 0.8, f.s * 0.7, f.s * 2.3, 2.6, 0, 0.12, rand(-0.6, 0.6), [0.2, 0.165, 0.13], 0.5); }
      else if (f.k === 'puff') F.fx.dust(f.x, f.y * SQ, 2, rand(-8, 8), rand(-8, 8), 9, 0.42);
      else if (f.k === 'dirt') F.emit(6, f.x, f.y * SQ, 4, f.vx, rand(-60, 60), -f.vy, f.life, 2, 1.6, 0.6, 420, 0, 0, F.fx.debrisColor);
      else if (f.k === 'spark') F.emit(2, f.x, f.y * SQ, 6, f.vx, f.vy * 0.5, rand(60, 200), f.life, 1.1, 0.3, 0.6, 420, 4, 0, GOLD);
    }
    Battle.fx = keep;
    for (const l of Battle.lights) if (l.r >= 100 && l.r < 180) F.flash(l.x, (l.y + 30) * SQ, 34, l.r * 2, [1, 0.62, 0.3], 3.4, 0.16);
    Battle.lights = [];
  }
  function actors(dt, time) {
    for (const u of Battle.units) {
      if (!u.alive) continue;
      if (u.flash > 0) {
        if (!u.lit) {
          u.lit = true; const art = u.type === 'art', c = Math.cos(u.ang), s = Math.sin(u.ang) * SQ, m = art ? 40 : u.type === 'veh' ? 22 : 15;
          F.fx.muzzle(u.x + c * m, u.y * SQ + s * m * 0.5, art ? 34 : 17, Math.atan2(s, c), art ? 20 : u.type === 'veh' ? 8 : 6.5, u.fac === 'survivors' ? null : tone(u.fac), art ? 1.2 : 0.8);
          if (art) { F.fx.muzzleSmoke(u.x + c * 40, u.y * SQ, 32, Math.atan2(s, c), 15, 5); for (let i = 0; i < 8; i++) { const a = u.ang + rand(-2, 2); F.emit(4, u.x, u.y * SQ, 2, Math.cos(a) * rand(30, 90), Math.sin(a) * rand(30, 90), rand(1, 9), rand(0.6, 1.2), 7, rand(16, 30), 3, 0, 0, rand(-1, 1), F.fx.dustColor, 0.36); } F.shock(u.x + c * 40, u.y * SQ, 30, 60, 0.4, 0.25); }
        }
      } else u.lit = false;
      if (!u.moving && u.type !== 'veh') { u.tx0 = undefined; continue; }
      // tracks pressed into the sand, dust behind wheels
      if (u.tx0 === undefined) { u.tx0 = u.x; u.ty0 = u.y; continue; }
      const dx = u.x - u.tx0, dy = (u.y - u.ty0) * SQ, d = Math.hypot(dx, dy), gap = u.type === 'inf' ? 26 : 6; if (d < gap) continue;
      u.tx0 = u.x; u.ty0 = u.y; if (d > 60) continue; const a = Math.atan2(dy, dx), oil = overOil(u.x, 8);
      if (u.type === 'inf') { if (!oil && Math.random() < 0.4) F.fx.dust(u.x, u.y * SQ, 1, 0, 0, 5, 0.2); continue; }
      const wd = u.type === 'art' ? 17 : 4;
      if (!oil) for (const o of u.type === 'art' ? [-wd, wd] : [0]) F.decal(2, u.x - Math.sin(a) * o, u.y * SQ + Math.cos(a) * o, 5.4, a, u.type === 'art' ? 0.8 : 0.55, u.type === 'art' ? 0.8 : 0.6);
      if (!oil && (u.type === 'art' || Math.random() < 0.8)) F.emit(4, u.x - Math.cos(a) * 18, u.y * SQ - Math.sin(a) * 18, 3, -Math.cos(a) * 22 + rand(-9, 9), -Math.sin(a) * 22 + rand(-9, 9), rand(6, 22), rand(0.8, 1.7), 6, rand(17, 32), 1.5, 0, 0, rand(-1, 1), F.fx.dustColor, 0.34);
    }
    for (const w of Battle.wrecks) if (w.smoke > 0) {
      const k = Math.min(1, w.smoke / 3); F.light(w.x, w.y * SQ + 6, 26, 230, [1, 0.42, 0.13], (1.7 + 0.5 * Math.sin(time * 17 + w.x) + 0.3 * Math.sin(time * 41)) * k);
      if (Math.random() < dt * 22) F.fx.fire(w.x + rand(-10, 10), w.y * SQ, 10, 13 * (0.6 + k * 0.5)); if (Math.random() < dt * 5) F.emit(7, w.x, w.y * SQ, 14, rand(-14, 14), rand(-8, 8), rand(30, 70), rand(0.9, 1.8), 1.8, 0.4, 0.8, 0, 3, 0, [1, 0.42, 0.12]);
      F.heat(w.x, w.y * SQ, 44, 34, 0.5 * k);
    }
    for (const s of Battle.shells) {
      const z = Math.max(4, lerp(s.y0 + 30, s.y1, Math.min(1, s.t / s.dur)) - s.y), gy = (s.y + z) * SQ, c = tone(s.fac), p = s.trail[Math.max(0, s.trail.length - 4)] || [s.x, s.y];
      F.glow(s.x, gy, z, 15, c, 2.6); F.beam(p[0], gy, z + s.y - p[1], s.x, gy, z, 2.6, c, 2.4); F.light(s.x, gy, z, 170, c, 0.9, 0);
      if (Math.random() < dt * 60) F.emit(1, s.x, gy, z, rand(-4, 4), 0, rand(-4, 4), rand(0.5, 1.1), 3.5, rand(8, 13), 1.4, 0, 0.35, rand(-0.6, 0.6), [0.17, 0.15, 0.13], 0.42);
    }
    for (const t of Battle.tracers) {
      const k = t.t / t.life, a = Math.max(0, k - 0.5), b = Math.min(1, k + 0.5), y = (t.y0 + 16) * SQ;
      F.beam(lerp(t.x0, t.x1, a), y, 16 + (t.y0 - lerp(t.y0, t.y1, a)), lerp(t.x0, t.x1, b), y, 16 + (t.y0 - lerp(t.y0, t.y1, b)), 1.5, tone(t.c), 3.4 * (1 - k * 0.5));
    }
    // dust smoking over the field, lit by the sun
    wind -= dt; if (wind < 0) { wind = 0.32; const x = Battle.cam.x + rand(-0.2, 0.9) * BattleView.viewW; F.emit(4, x, rand(0, FH) * SQ, 8, rand(26, 60), 0, rand(0, 5), rand(4, 7), 60, rand(130, 210), 0.05, 0, 0, rand(-0.2, 0.2), F.fx.dustColor, 0.1); }
  }
  // the low sun throws every silhouette across the sand
  function shadowOf(c) {
    if (c.shade) return c.shade;
    const m = Sprites.mip(c, 2), s = mkCanvas(m.width, m.height), g = s.getContext('2d'); g.drawImage(m, 0, 0);
    const im = g.getImageData(0, 0, s.width, s.height), d = im.data; for (let i = 0; i < d.length; i += 4) { d[i] = 16; d[i + 1] = 8; d[i + 2] = 16; d[i + 3] = d[i + 3] > 196 ? 255 : 0; }
    g.putImageData(im, 0, 0); return c.shade = s;
  }
  const kx = -SUN[0] / SUN[2], ky = -SUN[1] / SUN[2] / SQ;
  function shadow(g, c, x, y, s) { if (!on() || !c) return; g.save(); g.globalAlpha = 0.42; g.transform(1, 0, -kx, -ky, x, y); g.drawImage(shadowOf(c), -c.ax * s, -c.ay * s, c.w * s, c.h * s); g.restore(); }

  // the burning sky in the oil: long streaks that sway, brightest at the far end
  let gloss = null;
  function sheen(g, time) {
    if (!gloss) {
      gloss = mkCanvas(64, 160); const c = gloss.getContext('2d'), rng = mulberry(23);
      for (let i = 0; i < 46; i++) { const x = 8 + rng() * 48, y = rng() * rng() * 130, l = 14 + rng() * 46, gr = c.createLinearGradient(0, y, 0, y + l), a = 0.34 * (1 - y / 170); gr.addColorStop(0, 'rgba(255,150,84,0)'); gr.addColorStop(0.4, `rgba(255,${120 + rng() * 60 | 0},80,${a})`); gr.addColorStop(1, 'rgba(255,110,70,0)'); c.fillStyle = gr; c.fillRect(x, y, 0.8 + rng() * 2.6, l); }
      c.globalCompositeOperation = 'destination-in'; const e = c.createLinearGradient(0, 0, 64, 0); e.addColorStop(0, 'rgba(0,0,0,0)'); e.addColorStop(0.24, '#000'); e.addColorStop(0.76, '#000'); e.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = e; c.fillRect(0, 0, 64, 160);
    }
    const a = g.globalAlpha; for (let i = 0; i < 2; i++) { g.globalAlpha = 0.5 + 0.3 * Math.sin(time * 0.9 + i * 2.6); g.drawImage(gloss, CH_X - 50 + Math.sin(time * 0.7 + i * 2) * 3, 6 + i * 26, 100, FH - 40 - i * 30); } g.globalAlpha = a;
  }

  // ---------- frame ----------
  function frame(V, w, h, time, dt, shx, shy) {
    const B = Battle, z = V.z, key = w + '|' + h + '|' + F.level;
    if (key !== sizeKey) {
      sizeKey = key; const dpr = DPR; if (TOUCH) { hudC.style.width = w / dpr + 'px'; hudC.style.height = h / dpr + 'px'; } q = Math.min(1, [2, 1.5, 1.25, 1][F.level] / dpr, Math.sqrt(3.4e6 / (w * h)));
      layer.width = Math.round(w * q); layer.height = Math.round(h * q); hudC.width = w; hudC.height = h; hudAge = 9; V.back = null; F.resize(V.viewW, V.viewH);
    }
    const baked = F.bakeStep(9), g = lg, sc = z * q, bx = B.cam.x * 0.6, ox = shx / z, oy = shy / z;
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, layer.width, layer.height);
    if (!V.back || Math.abs(V.backScale - sc) > 0.001) V.renderBackdrop(sc);
    const bh = Math.round(SKY * sc); g.imageSmoothingEnabled = false; g.drawImage(V.back, Math.round(bx * sc), 0, layer.width, bh, 0, Math.round(oy * sc), layer.width, bh); g.imageSmoothingEnabled = true;
    V.drawSkyFx(g, bx, sc, time);
    g.save(); g.translate(ox * sc, oy * sc); g.scale(sc, sc); g.translate(-B.cam.x, SKY);
    if (!haze || haze.z !== sc) { haze = mkCanvas(1, 150); haze.z = sc; const hg = haze.getContext('2d'), gr = hg.createLinearGradient(0, 0, 0, 150); gr.addColorStop(0, 'rgba(240,150,92,0.5)'); gr.addColorStop(0.35, 'rgba(232,142,84,0.2)'); gr.addColorStop(1, 'rgba(232,142,84,0)'); hg.fillStyle = gr; hg.fillRect(0, 0, 1, 150); }
    g.drawImage(haze, B.cam.x - 20, -1, V.viewW + 40, 150);
    for (let x = Math.floor(B.cam.x / 240) * 240; x < B.cam.x + V.viewW; x += 240) Art.draw(g, 'pipeline', x, 13);
    if (B.river) { sheen(g, time); V.drawBridge(g, time); }
    V.drawField(g, time);
    g.restore();

    F.setCamera(1, 0, 0, 1 / SQ, ox - B.cam.x, oy + SKY, 0, -1);
    consume(); if (dt > 0) actors(dt, time);
    // the sun and the flare stacks are brighter than a canvas can say
    const sk = V.sky, sx = B.cam.x + sk.W * 0.34 - bx; F.glow(sx, 0, 48, 52, [1, 0.62, 0.3], 1.2); F.glow(sx, 0, 48, 230, [1, 0.42, 0.18], 0.26);
    for (const it of sk.flares) if (it.top !== undefined) { const x = B.cam.x + it.x - bx, f = 0.8 + 0.2 * Math.sin(time * 13 + it.r * 20); if (x > B.cam.x - 60 && x < B.cam.x + V.viewW + 60) { F.glow(x, 0, SKY - it.top + 6, 34, [1, 0.5, 0.18], 1.5 * f); F.light(x, 40, 60, 300, [1, 0.5, 0.2], 0.5 * f, 0); } }
    const L = F.look;
    if (baked) fade = Math.min(1, fade + Math.min(dt || 0.016, 0.05) * 2.4);
    L.sun = [2.25, 1.38, 0.78]; L.gamb = [0.22, 0.27, 0.46]; L.amb = [1.34, 1.16, 1.04]; L.partAmb = [0.95, 0.72, 0.58]; L.sky = [1.7, 0.85, 0.5]; L.fog = [0.012, 0.008, 0.007];
    L.sunDir = null; L.cloud = 0.34; L.cloudScale = 0.00042; L.wind = [0.9, 0.12]; L.ringSquash = 0.5; L.unitH = 0; L.relief = 1.5; L.rim = 1.5; L.keep = 0.9; L.bloom = 0.66; L.threshold = 0.9;
    L.haze = [0.42, 0.2, 0.1, 0.05]; L.shaft = 0.05; L.shaftTint = [1, 0.6, 0.3]; L.streak = 0.34; L.streakTint = [1, 0.6, 0.34]; L.sharp = 0.15; L.shade = [0.9, 0.97, 1.16]; L.light = [1.06, 1, 0.92];
    L.vignette = 0.46; L.saturation = 1.08; L.contrast = 0.17; L.grain = 0.022; L.aberration = Math.min(0.35, B.shake * 0.02); L.sunScreen = [-0.9, -0.3]; L.exposure = 1.24 * fade * fade * (3 - 2 * fade);
    if (!F.render(dt)) return;
    if (dt > 0) F.tune(dt * 1000);
    // the HUD is text: 20 times a second is plenty unless a box is being dragged or a banner moves
    hudAge += dt || 0.02; if (hudAge > 0.048 || (B.drag && B.drag.moved) || B.banners.length) { hudAge = 0; hudG.setTransform(1, 0, 0, 1, 0, 0); hudG.clearRect(0, 0, w, h); V.hud(hudG, w, h, time); }
  }
  let haze = null;
  return { init, show, build, mini, decal, explode, shadow, frame, warm() { if (on()) F.warm(true); }, skip: () => on() && F.skip(), get on() { return on(); }, get forge() { return F; } };
})();
