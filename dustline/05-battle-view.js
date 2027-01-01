'use strict';
// ============================================================
// DUSTLINE - battle renderer: backdrop, ground, units, shells,
// dynamic light, bloom, grade, HUD
// ============================================================
const BattleView = {
  ground: null, back: null, z: 1, alpha: 1, viewW: 1600, viewH: 900, scene: null, bloom: null, grain: null, props: [],

  prepare(cfg) {
    this.camT = null; this.cardRects = {}; this.mapRect = null; this.miniC = null;   // card hit areas belong to one battle
    if (BattleGL.on) BattleGL.build(cfg); else this.buildGround(cfg);
    this.buildBackdrop(cfg);
    if (!this.grain && !BattleGL.on) {
      const c = this.grain = mkCanvas(256, 256), g = c.getContext('2d'), img = g.createImageData(256, 256);
      for (let i = 0; i < img.data.length; i += 4) { const v = Math.random() * 255; img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 22; }
      g.putImageData(img, 0, 0);
    }
  },

  buildGround(cfg) {
    const c = this.ground = mkCanvas(FW * 2, FH * 2), g = c.getContext('2d');
    g.scale(2, 2);   // ground kept at twice world resolution
    const seed = (Math.random() * 1e9) | 0, fbm = makeNoise(mulberry(seed));
    // broad forms: soft dunes and scoured flats, lit from the upper left
    const HW = FW / 4, HH = FH / 4, hgt = new Float32Array((HW + 1) * (HH + 1)), h = mkCanvas(HW, HH), hg = h.getContext('2d'), img = hg.createImageData(HW, HH), d = img.data;
    for (let y = 0; y <= HH; y++) for (let x = 0; x <= HW; x++) {
      const wx = x * 4, wy = y * 4, warp = fbm(wx / 210, wy / 120, 3) * 9;
      hgt[y * (HW + 1) + x] = fbm(wx / 230, wy / 120, 4) * 34 + Math.sin(wx / 31 + wy / 15 + warp * 2.1) * 0.75 * fbm(wx / 160 + 70, wy / 90, 2);
    }
    const scorched = cfg.kind === 'field' ? 0.1 : 0;
    for (let y = 0; y < HH; y++) for (let x = 0; x < HW; x++) {
      const i = y * (HW + 1) + x, wx = x * 4, wy = y * 4, t = hgt[i] / 34;
      const sh = ((hgt[i + 1] - hgt[i]) * 0.7 + (hgt[i + HW + 1] - hgt[i])) * 15;
      const crust = clamp((fbm(wx / 95 + 300, wy / 60, 4) - 0.56) * 5, 0, 1), soot = clamp((0.4 + scorched - fbm(wx / 260 + 90, wy / 130 + 40, 3)) * 3, 0, 1);
      let R = 132 + t * 50 + sh, G = 104 + t * 41 + sh * 0.84, B = 79 + t * 31 + sh * 0.66;
      R = lerp(R, 178, crust * 0.34); G = lerp(G, 152, crust * 0.34); B = lerp(B, 124, crust * 0.34);
      R = lerp(R, 62, soot * 0.36); G = lerp(G, 47, soot * 0.36); B = lerp(B, 38, soot * 0.36);
      const o = (y * HW + x) * 4; d[o] = R; d[o + 1] = G; d[o + 2] = B; d[o + 3] = 255;
    }
    hg.putImageData(img, 0, 0);
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(h, 0, 0, FW, FH);
    // vehicle tracks: two ruts with a pressed-up edge
    for (let k = 0; k < 4; k++) {
      let x = rand(-100, FW), y = rand(60, FH - 40), a = rand(-0.35, 0.35) + (Math.random() < 0.5 ? Math.PI : 0);
      const L = [[], []];
      for (let q = 0; q < 46; q++) { a += rand(-0.09, 0.09); x += Math.cos(a) * 24; y += Math.sin(a) * 13; const nx = -Math.sin(a) * 6, ny = Math.cos(a) * 9; L[0].push([x + nx, y + ny * 0.7]); L[1].push([x - nx, y - ny * 0.7]); }
      for (const pts of L) for (const [col, w, o, dash] of [['rgba(232,202,160,0.16)', 4.6, 1, null], ['rgba(46,30,20,0.2)', 3.8, 0, null], ['rgba(36,22,14,0.22)', 3.4, 0, [1.6, 2.6]]]) {
        g.strokeStyle = col; g.lineWidth = w; g.lineJoin = 'round'; g.setLineDash(dash || []);
        g.beginPath(); pts.forEach((q, i) => i ? g.lineTo(q[0], q[1] + o) : g.moveTo(q[0], q[1] + o)); g.stroke();
      }
    }
    g.setLineDash([]);
    // two scales of grit: gravel close up, coarse unevenness further out
    Art.roughen(g, 0, 0, FW, FH, 0.5, 0.75);
    Art.roughen(g, 0, 0, FW, FH, 1.7, 0.3, 'soft-light');
    // oil pools keep clear of rocks and the channel
    const free = (x, y, r) => !Battle.rocks.some((q) => Math.hypot(q.x - x, q.y - y) < q.r + r * 1.7) && !(Battle.river && Math.abs(x - CH_X) < CH_W / 2 + r * 1.9);
    for (let k = 0, left = cfg.kind === 'field' ? 8 : 3; k < 60 && left > 0; k++) {
      const x = rand(300, FW - 300), y = rand(80, FH - 60), r = rand(14, 34);
      if (!free(x, y, r)) continue;
      Art.stamp(g, Art.pool(r, Math.random()), x, y); left--;
    }
    for (let k = 0; k < 7; k++) { const x = rand(200, FW - 200), y = rand(70, FH - 40), q = rand(0.35, 0.8); if (free(x, y, 30)) Art.stamp(g, Art.crater(k % 3), x, y, q); }
    if (Battle.river) this.channel(g, seed);
    this.rubble(g);
    this.props = [];
  },
  // loose stones, scattered without covering anything important
  rubble(g) {
    for (let k = 0; k < 46; k++) {
      const x = rand(0, FW), y = rand(50, FH - 6);
      if (Battle.river && Math.abs(x - CH_X) < CH_W / 2 + 40) continue;
      Art.draw(g, 'rock' + randi(0, 5), x, y, rand(0.07, 0.2), Math.random() < 0.5);
    }
  },
  // the oil channel: crumbling banks, a cut wall on each side, black oil below
  channel(g, seed) {
    const n = makeNoise(mulberry(seed + 77)), W = CH_W + 90, sm = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
    const c = Art.paint(W, FH, 2, (x, y) => {
      const side = x < W / 2 ? -1 : 1, wob = (n(side * 9 + 20, y / 34, 4) - 0.5) * 17 + (n(side * 5 + 40, y / 7, 3) - 0.5) * 5;
      const e = CH_W / 2 + 1 + wob - Math.abs(x - W / 2);          // > 0 inside the cut, in units from the lip
      if (e < -34) return null;
      const g1 = n(x / 9, y / 9, 3), g2 = n(x / 2.2, y / 2.2, 2);
      if (e < 0) {                                                    // trodden, oil-soaked shoulder
        const a = sm(-34, -2, e), lip = sm(-6, -1, e) * (side < 0 ? 34 : 10);
        return [70 + lip + g2 * 26, 50 + lip * 0.8 + g2 * 19, 36 + lip * 0.6 + g2 * 14, a * (0.45 + g1 * 0.45)];
      }
      const wallW = 17 + (n(side + 60, y / 20, 3) - 0.5) * 9;
      if (e < wallW) {                                                // the wall: strata and flutes; the right one catches the sun
        const t = e / wallW, fl = n(side * 3 + e / 14, y / 3.4, 3), st = Math.sin(e * 1.5 + g1 * 5) * 0.5 + 0.5;
        const v = (side > 0 ? 0.92 - t * 0.55 : 0.36 - t * 0.2) * (0.62 + fl * 0.62) * (0.84 + st * 0.2);
        return [182 * v, 124 * v, 82 * v, 1];
      }
      // oil: sky mirrored toward the far end, wind streaks, a shadow under the sunless left bank
      const far = sm(0.62, 0, y / FH), rip = n(x / 26, y / 5 + 30, 4), streak = sm(0.6, 0.72, n(x / 15 + 80, y / 70, 4));
      const shade = side < 0 ? sm(0, 34, e - wallW) : 1, edge = 1 - sm(0, 5, e - wallW);
      const v = (0.05 + far * 0.4 * (0.4 + rip) + streak * 0.13) * (0.3 + shade * 0.7);
      return [15 + v * 205 + edge * 13, 11 + v * 118 + edge * 8, 14 + v * 94 + edge * 5, 1];
    });
    Art.stamp(g, c, CH_X, FH / 2);
  },
  // ---------- horizon ----------
  // Built once per battle and zoom level at screen resolution, so every
  // line lands on the pixel grid. Layout (world units, SKY tall):
  // sky + sun, three mesa ridges, a refinery skyline, a near berm.
  buildBackdrop(cfg) {
    const rng = mulberry((Math.random() * 1e9) | 0);
    const W = FW * 0.6 + 2400;
    const sk = { W, rng, items: [], flares: [], beacons: [], smoke: [] };
    // skyline: clustered plants with gaps, no two alike
    let x = 60;
    while (x < W - 200) {
      const kind = ['column', 'column', 'tank', 'cooler', 'rack', 'crane', 'flare', 'pylon', 'sphere'][(rng() * 9) | 0];
      const it = { kind, x, h: 0, s: 0.8 + rng() * 0.5, r: rng() };
      sk.items.push(it);
      if (kind === 'flare') sk.flares.push(it);
      if (kind === 'column' || kind === 'crane' || kind === 'pylon') sk.beacons.push(it);
      if (kind === 'cooler' && rng() < 0.7) sk.smoke.push(it);
      x += 34 + rng() * 70 + (rng() < 0.18 ? 260 + rng() * 300 : 0);
    }
    this.sky = sk; this.back = null; this.backScale = 0;
  },
  renderBackdrop(sc) {
    const sk = this.sky, W = sk.W, H = SKY;
    const c = this.back = mkCanvas(W * sc, H * sc), g = c.getContext('2d');
    this.backScale = sc;
    g.scale(sc, sc);
    const base = H - 22;   // where the skyline stands
    // sky
    const sky = g.createLinearGradient(0, 0, 0, H);
    sky.addColorStop(0, '#16121c'); sky.addColorStop(0.35, '#3c2226'); sky.addColorStop(0.62, '#8a4128'); sky.addColorStop(0.82, '#d9743a'); sky.addColorStop(1, '#f0a868');
    g.fillStyle = sky; g.fillRect(0, 0, W, H);
    // banks of cloud, lit from below where the sun is, and thin high streaks
    g.imageSmoothingQuality = 'high'; g.drawImage(this.cloudBank(W, H, W * 0.34), 0, 0, W, H);
    const rng = mulberry(91);
    for (let i = 0; i < 26; i++) {
      const y = 16 + rng() * H * 0.45, x = rng() * W, len = 160 + rng() * 420;
      const gr = g.createLinearGradient(x, 0, x + len, 0);
      const a = 0.05 + rng() * 0.08;
      gr.addColorStop(0, 'rgba(255,170,120,0)'); gr.addColorStop(0.5, `rgba(255,170,120,${a})`); gr.addColorStop(1, 'rgba(255,170,120,0)');
      g.fillStyle = gr; g.fillRect(x, y, len, 0.6 + rng() * 1.6);
    }
    // sun with halo
    const sx = W * 0.34, sy = base - 26;
    let gr = g.createRadialGradient(sx, sy, 0, sx, sy, 260);
    gr.addColorStop(0, 'rgba(255,214,150,0.55)'); gr.addColorStop(0.25, 'rgba(255,150,80,0.22)'); gr.addColorStop(1, 'rgba(255,120,60,0)');
    g.fillStyle = gr; g.fillRect(sx - 260, sy - 260, 520, 520);
    g.fillStyle = '#ffe6bc'; g.beginPath(); g.arc(sx, sy, 15, 0, TAU); g.fill();
    // mesas: smooth ridges, each nearer layer darker and sharper
    const ridge = (y0, amp, freq, col, seed, flat) => {
      g.fillStyle = col; g.beginPath(); g.moveTo(0, H);
      for (let x = 0; x <= W; x += 6) {
        const n = Math.sin(x * freq + seed) * 0.5 + Math.sin(x * freq * 2.7 + seed * 3) * 0.25 + Math.sin(x * freq * 6.1 + seed) * 0.08;
        let y = y0 - Math.max(0, n) * amp;
        // table mountains: clip the tops flat
        if (flat) y = Math.max(y, y0 - amp * 0.42);
        g.lineTo(x, y);
      }
      g.lineTo(W, H); g.closePath(); g.fill();
    };
    ridge(base - 18, 90, 0.0021, 'rgba(150,72,52,0.5)', 1.2, true);
    ridge(base - 6, 60, 0.0034, 'rgba(96,44,36,0.75)', 4.4, true);
    ridge(base + 4, 30, 0.006, '#4a2420', 7.7, false);
    // haze band over the horizon
    gr = g.createLinearGradient(0, base - 60, 0, base + 10);
    gr.addColorStop(0, 'rgba(240,140,80,0)'); gr.addColorStop(1, 'rgba(240,140,80,0.28)');
    g.fillStyle = gr; g.fillRect(0, base - 60, W, 70);
    // refinery skyline, one silhouette colour with a rim of sunlight
    const ink = '#1c1012', rim = 'rgba(255,150,80,0.55)', lw = 1 / sc;
    g.lineWidth = Math.max(lw, 0.8);
    for (const it of sk.items) this.structure(g, it, base, ink, rim, sx);
    // near berm with a lit edge
    g.fillStyle = '#2a1814'; g.beginPath(); g.moveTo(0, H);
    for (let x = 0; x <= W; x += 8) g.lineTo(x, base + 6 + Math.sin(x * 0.01) * 3 + Math.sin(x * 0.043) * 1.5);
    g.lineTo(W, H); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(255,170,100,0.35)'; g.lineWidth = 1; g.stroke();
  },
  // evening clouds, computed once: thick below, torn above, their bellies burning near the sun
  cloudBank(W, H, sx) {
    if (this.bank) return this.bank;
    const st = 2.2, w = Math.ceil(W / st), h = Math.ceil(H / st), c = mkCanvas(w, h), g = c.getContext('2d'), im = g.createImageData(w, h), d = im.data, n = makeNoise(mulberry(417));
    const at = (x, y) => n(x / 74 + 9, y / 15 + 3, 5) * 0.72 + n(x / 21, y / 7 + 40, 3) * 0.28;
    for (let y = 0; y < h; y++) {
      const v = y / h, cut = lerp(0.5, 0.62, v);
      for (let x = 0; x < w; x++) {
        const a = at(x, y), den = clamp((a - cut) * 6.5, 0, 1); if (den <= 0) continue;
        const under = clamp((a - at(x, y + 2.4)) * 11 + 0.34, 0, 1), near = Math.exp(-Math.abs(x * st - sx) / 620), i = (y * w + x) * 4, k = under * (0.35 + 0.65 * near) * (0.5 + v * 0.7);
        d[i] = lerp(52, 255, k); d[i + 1] = lerp(32, 138, k * k * 0.9 + k * 0.1); d[i + 2] = lerp(46, 74, k); d[i + 3] = den * 255 * (1 - clamp((v - 0.62) * 4, 0, 1)) * (0.72 + 0.28 * near);
      }
    }
    g.putImageData(im, 0, 0); return this.bank = c;
  },
  // one skyline structure, drawn from exact parts
  structure(g, it, base, ink, rim, sunX) {
    const x = it.x, s = it.s, lit = (px) => px < sunX ? 1 : -1;
    g.fillStyle = ink; g.strokeStyle = ink;
    const rect = (x0, y0, w, h) => g.fillRect(x0, y0, w, h);
    const line = (x0, y0, x1, y1) => { g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); };
    const rimL = (x0, y0, y1) => { g.save(); g.strokeStyle = rim; g.lineWidth = 0.8; line(x0, y0, x0, y1); g.restore(); };
    switch (it.kind) {
      case 'column': {   // distillation column: shaft, rings, platforms, ladder
        const h = 64 * s, w = 7 * s;
        rect(x - w / 2, base - h, w, h);
        g.beginPath(); g.arc(x, base - h, w / 2, Math.PI, 0); g.fill();
        for (let k = 1; k < 5; k++) { const y = base - h + k * h / 5; rect(x - w / 2 - 1.5, y, w + 3, 1.2); }
        for (let k = 1; k < 3; k++) { const y = base - h + k * h / 3; rect(x - w / 2 - 6, y, w + 12, 1); line(x - w / 2 - 6, y, x - w / 2 - 6, y - 4); line(x + w / 2 + 6, y, x + w / 2 + 6, y - 4); }
        line(x + w / 2 + 2, base, x + w / 2 + 2, base - h * 0.9);
        rimL(x - lit(x) * w / 2, base - h, base);
        it.top = base - h - w / 2; break;
      }
      case 'tank': {     // storage tank: low drum with a shallow cone roof, stair band
        const w = 30 * s, h = 16 * s;
        rect(x - w / 2, base - h, w, h);
        g.beginPath(); g.moveTo(x - w / 2, base - h); g.lineTo(x, base - h - 4 * s); g.lineTo(x + w / 2, base - h); g.fill();
        g.save(); g.strokeStyle = rim; g.lineWidth = 0.6; line(x - w / 2, base - h, x, base - h - 4 * s); g.restore();
        line(x - w / 2, base - 2, x + w / 2 - 4, base - h + 1); break;
      }
      case 'sphere': {   // gas sphere on legs
        const r = 11 * s, cy = base - 12 * s - r;
        for (let k = -2; k <= 2; k++) rect(x + k * r * 0.4 - 0.7, cy, 1.4, base - cy);
        g.beginPath(); g.arc(x, cy, r, 0, TAU); g.fill();
        g.save(); g.strokeStyle = rim; g.lineWidth = 0.8; g.beginPath(); g.arc(x, cy, r, Math.PI * 0.9, Math.PI * 1.4); g.stroke(); g.restore();
        rect(x - r - 1, cy - 0.6, r * 2 + 2, 1.2); break;
      }
      case 'cooler': {   // hyperbolic cooling tower
        const h = 46 * s, wb = 32 * s, wm = 20 * s, wt = 23 * s;
        g.beginPath(); g.moveTo(x - wb / 2, base);
        g.bezierCurveTo(x - wm / 2, base - h * 0.55, x - wm / 2, base - h * 0.75, x - wt / 2, base - h);
        g.lineTo(x + wt / 2, base - h);
        g.bezierCurveTo(x + wm / 2, base - h * 0.75, x + wm / 2, base - h * 0.55, x + wb / 2, base);
        g.closePath(); g.fill();
        g.save(); g.strokeStyle = rim; g.lineWidth = 0.8; g.beginPath(); const sd = lit(x);
        g.moveTo(x - sd * wb / 2, base); g.bezierCurveTo(x - sd * wm / 2, base - h * 0.55, x - sd * wm / 2, base - h * 0.75, x - sd * wt / 2, base - h); g.stroke(); g.restore();
        it.top = base - h; break;
      }
      case 'rack': {     // pipe rack: bents, pipes, a pipe bridge rising
        const len = 70 * s, h = 12 * s;
        for (let k = 0; k <= 5; k++) { const px = x + k * len / 5; rect(px - 0.6, base - h, 1.2, h); }
        rect(x, base - h, len, 1.3); rect(x, base - h - 3, len, 1); rect(x, base - h + 4, len, 0.9);
        g.lineWidth = 1.4; line(x + len, base - h - 2, x + len + 14 * s, base - h - 18 * s); line(x + len + 14 * s, base - h - 18 * s, x + len + 40 * s, base - h - 18 * s); g.lineWidth = 0.8; break;
      }
      case 'crane': {    // lattice crane, boom at an angle, hook line
        const h = 70 * s, bw = 4;
        line(x - bw, base, x - 1, base - h); line(x + bw, base, x + 1, base - h);
        for (let y = base; y > base - h + 4; y -= 6) line(x - bw * (y - (base - h)) / h, y, x + bw * (y - 6 - (base - h)) / h, y - 6);
        const ang = -0.35 - it.r * 0.3, L = 60 * s, ex = x + Math.cos(ang) * L, ey = base - h + Math.sin(ang) * L;
        g.lineWidth = 1.2; line(x, base - h, ex, ey); line(x, base - h, x - 14 * s, base - h + 4); g.lineWidth = 0.6;
        line(x, base - h - 10, ex, ey); line(x, base - h - 10, x - 14 * s, base - h + 4); line(x, base - h, x, base - h - 10);
        line(ex, ey, ex, ey + 22 * s);
        g.lineWidth = 0.8; it.top = base - h - 10; break;
      }
      case 'flare': {    // flare stack with guy wires
        const h = 84 * s;
        rect(x - 1.4, base - h, 2.8, h);
        g.lineWidth = 0.5; line(x, base - h * 0.7, x - 26 * s, base); line(x, base - h * 0.7, x + 26 * s, base); g.lineWidth = 0.8;
        it.top = base - h; break;
      }
      case 'pylon': {    // power pylon with crossarms and sagging wires
        const h = 52 * s;
        line(x - 7 * s, base, x - 1.5, base - h); line(x + 7 * s, base, x + 1.5, base - h);
        for (let k = 1; k < 5; k++) { const y = base - k * h / 5; line(x - 7 * s * (1 - k / 5) - 1.5 * k / 5, y, x + 7 * s * (1 - (k - 0.5) / 5), y + h / 10); }
        rect(x - 11 * s, base - h * 0.78, 22 * s, 1.2); rect(x - 8 * s, base - h * 0.92, 16 * s, 1.1);
        g.lineWidth = 0.5;
        g.beginPath(); g.moveTo(x + 11 * s, base - h * 0.78); g.quadraticCurveTo(x + 90, base - h * 0.5, x + 180, base - h * 0.7); g.stroke();
        g.lineWidth = 0.8; it.top = base - h; break;
      }
    }
  },
  // animated parts of the horizon: flare flames, beacons, cooling-tower steam
  drawSkyFx(g, bx, sc, time) {
    const sk = this.sky;
    const X = (x) => (x - bx) * sc, Y = (y) => y * sc;
    for (const it of sk.smoke) {
      for (let i = 0; i < 6; i++) {
        const k = (time * 0.04 + i / 6 + it.r) % 1;
        const r = (6 + k * 26) * sc;
        const gr = g.createRadialGradient(X(it.x + k * 40), Y(it.top - k * 70), 0, X(it.x + k * 40), Y(it.top - k * 70), r);
        gr.addColorStop(0, `rgba(210,170,150,${0.16 * (1 - k)})`); gr.addColorStop(1, 'rgba(210,170,150,0)');
        g.fillStyle = gr; g.fillRect(X(it.x + k * 40) - r, Y(it.top - k * 70) - r, r * 2, r * 2);
      }
    }
    for (const it of sk.flares) {
      const fl = 0.75 + 0.25 * Math.sin(time * 13 + it.r * 20) * Math.sin(time * 7.3 + it.r * 5);
      const x = X(it.x), y = Y(it.top), h = 14 * sc * fl * it.s;
      let gr = g.createRadialGradient(x, y - h * 0.4, 0, x, y - h * 0.4, h * 2.4);
      gr.addColorStop(0, 'rgba(255,170,80,0.5)'); gr.addColorStop(1, 'rgba(255,120,40,0)');
      g.fillStyle = gr; g.fillRect(x - h * 2.4, y - h * 2.8, h * 4.8, h * 4.8);
      g.fillStyle = '#ffcf7a';
      g.beginPath(); g.moveTo(x - 2 * sc, y); g.quadraticCurveTo(x - 3 * sc, y - h * 0.6, x + Math.sin(time * 9) * 1.5 * sc, y - h); g.quadraticCurveTo(x + 3 * sc, y - h * 0.5, x + 2 * sc, y); g.fill();
    }
    const blink = (Math.floor(time * 1.1) % 2) === 0;
    for (const it of sk.beacons) {
      if (it.top === undefined) continue;
      const on = blink !== (it.r > 0.5);
      if (!on) continue;
      const x = X(it.x), y = Y(it.top) - 1;
      const gr = g.createRadialGradient(x, y, 0, x, y, 7 * sc);
      gr.addColorStop(0, 'rgba(255,60,40,0.9)'); gr.addColorStop(1, 'rgba(255,60,40,0)');
      g.fillStyle = gr; g.fillRect(x - 7 * sc, y - 7 * sc, 14 * sc, 14 * sc);
    }
  },
  decal(kind, x, y, r = 30) {
    if (BattleGL.on) { BattleGL.decal(kind, x, y, r); return; }
    const g = this.ground.getContext('2d');
    if (Battle.river && Math.abs(x - CH_X) < CH_W / 2 + r * 0.9) return;   // oil and bridge keep no marks
    if (kind === 'crater') Art.stamp(g, Art.crater(randi(0, 3)), x, y, r / 40);
    else if (kind === 'scorch') { Art.stamp(g, Art.scorch(randi(0, 2)), x, y, r / 40);
    } else if (kind === 'blood') {
      g.fillStyle = 'rgba(70,14,10,0.55)';
      for (let i = 0; i < 4; i++) { g.beginPath(); g.ellipse(x + rand(-8, 8), y + rand(-3, 3), rand(4, 9), rand(2, 4), 0, 0, TAU); g.fill(); }
    }
  },

  // ---------- frame ----------
  draw(ctx, w, h, time) {
    const B = Battle;
    this.z = h / (FH + SKY);
    this.viewW = w / this.z; this.viewH = h / this.z;
    // camera: free, scrolled with A/D, arrows or the screen edge;
    // pressing a squad's number twice glides to it
    const k = B.keys, maxX = Math.max(0, FW - this.viewW);
    let v = ((k.d || k.arrowright) ? 1 : 0) - ((k.a || k.arrowleft) ? 1 : 0);
    if (B.mouse.in && !B.drag) { const ew = 24 * (typeof DPR !== 'undefined' ? DPR : 1); if (B.mouse.x < ew) v = -1; else if (B.mouse.x > w - ew) v = 1; }
    if (v) B.cam.target = null;
    // real time, not per frame: the same speed at 30, 60 or 144 Hz
    const cdt = this.camT === undefined || this.camT === null ? 1 / 60 : clamp(time - this.camT, 0, 0.1);
    this.camT = time;
    B.cam.x += v * this.viewW * 0.9 * cdt;
    if (B.cam.target !== null && B.cam.target !== undefined) { B.cam.x = lerp(B.cam.x, B.cam.target, 1 - Math.pow(1 - 0.12, cdt * 60)); if (Math.abs(B.cam.x - B.cam.target) < 2) B.cam.target = null; }
    B.cam.x = clamp(B.cam.x, 0, maxX);
    const shx = (Math.random() - 0.5) * B.shake, shy = (Math.random() - 0.5) * B.shake;

    if (BattleGL.on) { BattleGL.frame(this, w, h, time, clamp(time - (this.lastT || time), 0, 0.1), shx, shy); this.lastT = time; if (BattleGL.on) return; }
    if (!this.ground || !this.grain) this.prepare(B.info);
    if (!this.scene || this.scene.width !== w || this.scene.height !== h) {
      this.scene = mkCanvas(w, h); this.bloom = [4, 8, 16].map((n) => mkCanvas(w / n, h / n)); this.light = mkCanvas(Math.ceil(w / 2), Math.ceil(h / 2));
    }
    const g = this.scene.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0);
    // backdrop with parallax
    const bx = B.cam.x * 0.6;
    if (!this.back || Math.abs(this.backScale - this.z) > 0.001) this.renderBackdrop(this.z);
    g.imageSmoothingEnabled = false;
    g.drawImage(this.back, Math.round(bx * this.z), 0, Math.round(w), Math.round(SKY * this.z), 0, 0, Math.round(w), Math.round(SKY * this.z));
    g.imageSmoothingEnabled = true;
    this.drawSkyFx(g, bx, this.z, time);
    // world
    g.save();
    g.translate(shx, shy);
    g.scale(this.z, this.z);
    g.translate(-B.cam.x, SKY);
    // horizon haze line
    g.drawImage(this.ground, B.cam.x * 2, 0, this.viewW * 2, FH * 2, B.cam.x, 0, this.viewW, FH);
    const hz = g.createLinearGradient(0, 0, 0, 140);
    hz.addColorStop(0, 'rgba(232,142,84,0.4)'); hz.addColorStop(1, 'rgba(232,142,84,0)');
    g.fillStyle = hz; g.fillRect(B.cam.x, 0, this.viewW, 140);
    // the pipeline the war is about runs along the far edge of the field
    for (let x = Math.floor(B.cam.x / 240) * 240; x < B.cam.x + this.viewW; x += 240) Art.draw(g, 'pipeline', x, 13);

    // the bridge
    if (B.river) this.drawBridge(g, time);

    this.drawField(g, time);

    // shells with smoke trails
    for (const s of B.shells) {
      g.strokeStyle = 'rgba(200,190,180,0.25)'; g.lineWidth = 4; g.beginPath();
      s.trail.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.stroke();
      g.fillStyle = '#ffe0a0'; g.beginPath(); g.arc(s.x, s.y, 4, 0, TAU); g.fill();
      // shadow and landing marker
      const k = s.t / s.dur;
      g.fillStyle = 'rgba(0,0,0,0.3)'; g.beginPath(); g.ellipse(lerp(s.x0, s.x1, k), lerp(s.y0, s.y1, k) + 30, 5, 2, 0, 0, TAU); g.fill();
      if (s.side === 'R' || k > 0.5) {
        g.strokeStyle = `rgba(255,80,50,${0.25 + 0.5 * k})`; g.lineWidth = 2;
        g.beginPath(); g.ellipse(s.x1, s.y1, UNIT.art.splash * (1.2 - k * 0.4), UNIT.art.splash * 0.45 * (1.2 - k * 0.4), 0, 0, TAU); g.stroke();
      }
    }
    // tracers
    g.lineCap = 'round';
    for (const t of B.tracers) {
      const k = t.t / t.life;
      g.strokeStyle = t.c === 'evolved' ? `rgba(190,255,120,${1 - k})` : t.c === 'series9' ? `rgba(120,210,255,${1 - k})` : `rgba(255,220,140,${1 - k})`;
      g.lineWidth = 2;
      g.beginPath(); g.moveTo(lerp(t.x0, t.x1, Math.max(0, k - 0.5)), lerp(t.y0, t.y1, Math.max(0, k - 0.5))); g.lineTo(lerp(t.x0, t.x1, Math.min(1, k + 0.5)), lerp(t.y0, t.y1, Math.min(1, k + 0.5))); g.stroke();
    }
    // particles
    for (const f of B.fx) {
      const k = f.t / f.life;
      if (f.k === 'smoke') {
        // rises out of the fireball, so it fades in first
        const s = f.s * (0.9 + k * 1.9) * 2, id = f.id === undefined ? (f.id = randi(0, 5)) : f.id;
        g.globalAlpha = (f.dark ? 0.75 : 0.6) * Math.min(1, k * 5) * (1 - k); g.save(); g.translate(f.x, f.y); g.rotate((id - 2.5) * 0.25 * (1 + k)); g.drawImage(Art.puff(f.dark ? 'dark' : 'dust', id % 3), -s / 2, -s / 2, s, s); g.restore(); g.globalAlpha = 1;
      } else if (f.k === 'spark') {
        g.fillStyle = `rgba(255,${200 - k * 120},80,${1 - k})`; g.fillRect(f.x - 1.5, f.y - 1.5, 3, 3);
      } else if (f.k === 'dirt') {
        g.fillStyle = `rgba(80,56,34,${1 - k})`; g.fillRect(f.x - 2, f.y - 2, 4, 4);
      } else if (f.k === 'puff') {
        const s = 9 + k * 22; g.globalAlpha = 0.6 * (1 - k); g.drawImage(Art.puff('dust', 1), f.x - s / 2, f.y - s / 2, s, s); g.globalAlpha = 1;
      } else if (f.k === 'blast') {
        const r = 30 + k * 70 * f.s;
        const gr = g.createRadialGradient(f.x, f.y - 10, 0, f.x, f.y - 10, r);
        gr.addColorStop(0, `rgba(255,250,220,${1 - k})`); gr.addColorStop(0.35, `rgba(255,160,60,${0.9 * (1 - k)})`); gr.addColorStop(1, 'rgba(120,40,10,0)');
        g.save(); g.globalCompositeOperation = 'lighter'; g.fillStyle = gr; g.beginPath(); g.arc(f.x, f.y - 10, r, 0, TAU); g.fill();
        const q = r * 1.15; g.globalAlpha = Math.pow(1 - k, 1.5); g.translate(f.x, f.y - 12 - k * 10); g.rotate(f.x); g.drawImage(Art.puff('fire', 2), -q / 2, -q / 2, q, q); g.restore();
      }
    }
    g.restore();

    // ---- grade + lights: dusk ambient over the field, then additive light ----
    const lc = this.light, lg = lc.getContext('2d');
    lg.globalCompositeOperation = 'copy';
    lg.fillStyle = 'rgba(0,0,0,0)'; lg.fillRect(0, 0, lc.width, lc.height);
    lg.globalCompositeOperation = 'lighter';
    const lz = this.z / 2;
    const toS = (x, y) => [((x - B.cam.x) * this.z + shx) / 2, ((y + SKY) * this.z + shy) / 2];
    for (const l of B.lights) {
      const [x, y] = toS(l.x, l.y), r = l.r * lz;
      const gr = lg.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, rgba(l.c, l.a)); gr.addColorStop(1, rgba(l.c, 0));
      lg.fillStyle = gr; lg.fillRect(x - r, y - r, r * 2, r * 2);
    }
    for (const s of B.shells) { const [x, y] = toS(s.x, s.y); const gr = lg.createRadialGradient(x, y, 0, x, y, 20); gr.addColorStop(0, 'rgba(255,200,120,0.8)'); gr.addColorStop(1, 'rgba(255,200,120,0)'); lg.fillStyle = gr; lg.fillRect(x - 20, y - 20, 40, 40); }
    g.save();
    const top = SKY * this.z;
    g.globalCompositeOperation = 'multiply';
    const amb = g.createLinearGradient(0, top, 0, h);
    amb.addColorStop(0, '#f6d2b0'); amb.addColorStop(0.4, '#dcc8ba'); amb.addColorStop(1, '#a39ca8');
    g.fillStyle = amb; g.fillRect(0, top, w, h - top);
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = 0.75; g.imageSmoothingEnabled = true;
    g.drawImage(lc, 0, 0, w, h);
    g.restore();

    ctx.drawImage(this.scene, 0, 0);
    // bloom: bright parts, blurred, added back. Without ctx.filter (Safari has
    // none): burn and dodge do brightness(0.9) contrast(2.2), smaller copies blur
    const [bc, half, small] = this.bloom, bg = bc.getContext('2d'), hg = half.getContext('2d'), sg = small.getContext('2d');
    bg.globalCompositeOperation = 'copy';
    bg.drawImage(this.scene, 0, 0, bc.width, bc.height);
    bg.fillStyle = '#b2b2b2'; bg.globalCompositeOperation = 'color-burn'; bg.fillRect(0, 0, bc.width, bc.height);
    bg.fillStyle = '#464646'; bg.globalCompositeOperation = 'color-dodge'; bg.fillRect(0, 0, bc.width, bc.height);
    hg.globalCompositeOperation = sg.globalCompositeOperation = 'copy';
    hg.drawImage(bc, 0, 0, half.width, half.height);
    sg.drawImage(half, 0, 0, small.width, small.height);
    hg.drawImage(small, 0, 0, half.width, half.height);
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.32; ctx.imageSmoothingEnabled = true;
    ctx.drawImage(half, 0, 0, w, h); ctx.restore();
    // vignette and grain
    const vg = ctx.createRadialGradient(w / 2, h * 0.55, Math.min(w, h) * 0.4, w / 2, h * 0.55, Math.max(w, h) * 0.78);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.55)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, w, h);
    ctx.save(); ctx.globalAlpha = 0.6; ctx.fillStyle = ctx.createPattern(this.grain, 'repeat');
    ctx.translate((Math.random() * 256) | 0, (Math.random() * 256) | 0); ctx.fillRect(-256, -256, w + 256, h + 256); ctx.restore();

    this.hud(ctx, w, h, time);
  },
  // rings, order marks and everything that stands on the field, back to front
  drawField(g, time) {
    const B = Battle;
    // selection rings and the order marker
    const selT = B.liveSel();
    for (const t of selT) {
      const grp = B.groups.L[t];
      for (const u of grp.units) {
        if (!u.alive) continue;
        const r = UNIT[u.type].radius + 5;
        g.beginPath(); g.ellipse(u.x, u.y, r, r * 0.46, 0, 0, TAU);
        g.fillStyle = rgba(FACTIONS[u.fac].ui, 0.13); g.fill();
        g.strokeStyle = 'rgba(20,10,4,0.45)'; g.lineWidth = 2.6; g.stroke();
        g.strokeStyle = rgba(FACTIONS[u.fac].ui, 0.95); g.lineWidth = 1.3; g.stroke();
      }
      // where the squad is heading / what it is attacking
      const c = B.centroid(grp);
      if (c) {
        const tx = grp.focus && grp.focus.alive ? grp.focus.x : grp.tx, ty = grp.focus && grp.focus.alive ? grp.focus.y : grp.ty;
        if (dist(c[0], c[1], tx, ty) > 40) {
          g.strokeStyle = grp.focus ? 'rgba(255,90,60,0.55)' : 'rgba(255,230,180,0.4)'; g.lineWidth = 1.5; g.setLineDash([6, 8]); g.lineDashOffset = -time * 40;
          g.beginPath(); g.moveTo(c[0], c[1]); g.lineTo(tx, ty); g.stroke(); g.setLineDash([]);
          if (!grp.focus) { g.strokeStyle = 'rgba(255,230,180,0.6)'; g.beginPath(); g.ellipse(tx, ty, 12, 5.5, 0, 0, TAU); g.stroke(); }
        }
      }
    }
    // attack targets: a red bracket that pulses
    for (const t of TYPES) {
      const f = B.groups.L[t].focus;
      if (!f || !f.alive) continue;
      const r = UNIT[f.type].radius + 10 + Math.sin(time * 8) * 2;
      g.strokeStyle = 'rgba(255,70,50,0.95)'; g.lineWidth = 2;
      g.beginPath(); g.ellipse(f.x, f.y, r, r * 0.45, 0, 0, TAU); g.stroke();
    }
    // the enemy under the cursor when an order would hit it
    if (B.hoverEnemy && selT.length) {
      const f = B.hoverEnemy, r = UNIT[f.type].radius + 8;
      g.strokeStyle = 'rgba(255,90,60,0.7)'; g.lineWidth = 1.5; g.setLineDash([4, 4]);
      g.beginPath(); g.ellipse(f.x, f.y, r, r * 0.45, 0, 0, TAU); g.stroke(); g.setLineDash([]);
    }
    for (const f of B.fx) if (f.k === 'mark' || f.k === 'target') {
      const k = f.t / f.life;
      g.strokeStyle = f.k === 'target' ? `rgba(255,80,60,${1 - k})` : `rgba(255,220,140,${1 - k})`; g.lineWidth = 2;
      g.beginPath(); g.ellipse(f.x, f.y, 10 + k * 26, (10 + k * 26) * 0.45, 0, 0, TAU); g.stroke();
    }

    // sorted draw list: units, wrecks, corpses
    const list = [];
    for (const wk of B.wrecks) list.push({ y: wk.y - 1, wk });
    for (const r of B.rocks) list.push({ y: r.y + r.r * 0.3, r });
    for (const u of B.units) if (u.alive || (u.type === 'inf' && u.dead < 6)) list.push({ y: u.y, u });
    list.sort((a, b) => a.y - b.y);
    for (const it of list) {
      if (it.r) { Art.draw(g, 'rock' + (it.r.seed | 0) % 6, it.r.x, it.r.y, it.r.r / 34, it.r.seed % 2 > 1); continue; }
      if (it.wk) {
        const c = Sprites.wreck(it.wk.type === 'veh' ? 'bike' : 'artillery', it.wk.fac, it.wk.dir);
        if (c) { const s = this.unitScale(it.wk.type, it.wk.y); BattleGL.shadow(g, c, it.wk.x, it.wk.y, s); g.drawImage(c, it.wk.x - c.ax * s, it.wk.y - c.ay * s, c.w * s, c.h * s); }
        continue;
      }
      this.drawUnit(g, it.u, time);
    }
    // artillery aim
    if (selT.length === 1 && selT[0] === 'art' && B.mouse.in && !B.over && !B.hoverEnemy) this.drawAim(g);
  },
  unitScale(type, y) { return (type === 'inf' ? 1.64 : type === 'veh' ? 1.54 : 1.36) * (0.9 + 0.2 * y / FH); },
  drawUnit(g, u, time) {
    // between two steps of the simulation, so it runs smoothly on fast displays
    const x = u.px === undefined ? u.x : lerp(u.px, u.x, this.alpha), y = u.py === undefined ? u.y : lerp(u.py, u.y, this.alpha);
    const s = this.unitScale(u.type, u.y), role = UNIT[u.type].sprite;
    const dir = Sprites.dirFromAngle(u.ang);
    let fr = 0;
    if (u.type === 'inf') fr = u.alive ? (u.moving ? 1 + (Math.floor(u.walk) % 4) : 0) : 0;
    else if (u.type === 'veh') fr = Math.floor(u.walk) % Sprites.frames('unit', role, u.fac);
    if (!u.alive) {
      // fallen infantry fade into the dust
      g.globalAlpha = clamp(1 - u.dead / 6, 0, 1) * 0.8;
      const c = Sprites.wreck(role, u.fac, (dir + 4) % 16);
      if (c) { g.save(); g.translate(u.x, u.y); g.scale(1, 0.45); g.drawImage(c, -c.ax * s, (c.top - c.ay) * 0.5 * s, c.w * s, c.h * s); g.restore(); }
      g.globalAlpha = 1;
      return;
    }
    // a disc of its colour lifts a figure off the rough ground
    if (BattleGL.on) { const r = UNIT[u.type].radius + 5; g.fillStyle = rgba(FACTIONS[u.fac].ui, u.side === 'R' ? 0.2 : 0.13); g.beginPath(); g.ellipse(x, y + 1, r, r * 0.46, 0, 0, TAU); g.fill(); }
    BattleGL.shadow(g, Sprites.cell('unit', role, u.fac, dir, fr), x, y, s);
    if (!Sprites.draw(g, 'unit', role, u.fac, dir, fr, x, y, s)) {
      g.fillStyle = FACTIONS[u.fac].ui; g.beginPath(); g.arc(u.x, u.y - 10, UNIT[u.type].radius, 0, TAU); g.fill();
    }
    if (u.hit > 0) { g.globalCompositeOperation = 'lighter'; Sprites.draw(g, 'unit', role, u.fac, dir, fr, x, y, s); g.globalCompositeOperation = 'source-over'; }
    if (u.flash > 0 && !BattleGL.on) {
      const mx = u.x + Math.cos(u.ang) * (u.type === 'art' ? 40 : 16), my = u.y - (u.type === 'art' ? 34 : 18);
      g.fillStyle = 'rgba(255,230,160,0.95)'; g.beginPath(); g.arc(mx, my, u.type === 'art' ? 9 : 4, 0, TAU); g.fill();
    }
    // health pip when hurt
    if (u.hp < u.max) {
      const wbar = u.type === 'inf' ? 18 : 34, k = u.hp / u.max;
      const by = y - (u.type === 'inf' ? 48 : u.type === 'veh' ? 42 : 52) * (0.9 + 0.2 * u.y / FH);
      g.fillStyle = 'rgba(10,6,4,0.78)'; g.fillRect(x - wbar / 2 - 1, by - 1, wbar + 2, 4.4);
      g.fillStyle = k > 0.5 ? FACTIONS[u.fac].ui : k > 0.25 ? '#ffc040' : '#ff4a30'; g.fillRect(x - wbar / 2, by, wbar * k, 2.4);
    }
  },
  drawBridge(g, time) {
    const B = Battle, k = B.bridge.hp / B.bridge.max;
    if (!B.bridge.dead) {   // its shadow on the oil
      g.fillStyle = 'rgba(0,0,0,0.42)'; g.fillRect(CH_X - CH_W / 2 + 14, BR_Y1 - 6, CH_W - 28, 22);
    }
    Art.draw(g, B.bridge.dead ? 'bridge2' : k < 0.6 ? 'bridge1' : 'bridge0', CH_X, FH / 2);
  },
  drawAim(g) {
    const B = Battle, mx = B.mouse.wx, my = B.mouse.wy;
    const guns = B.alive('L', 'art');
    if (!guns.length) return;
    const c = guns[0], d = dist(c.x, c.y, mx, my), ok = d >= UNIT.art.minRange && d <= UNIT.art.range;
    const sc = 26 + d * 0.035;
    g.strokeStyle = ok ? 'rgba(255,200,90,0.9)' : 'rgba(255,60,40,0.8)'; g.lineWidth = 2;
    g.setLineDash([6, 6]);
    g.beginPath(); g.ellipse(mx, my, sc + UNIT.art.splash * 0.6, (sc + UNIT.art.splash * 0.6) * 0.5, 0, 0, TAU); g.stroke();
    g.setLineDash([]);
    g.beginPath(); g.moveTo(mx - 12, my); g.lineTo(mx + 12, my); g.moveTo(mx, my - 8); g.lineTo(mx, my + 8); g.stroke();
    // arc preview from the first gun
    g.strokeStyle = ok ? 'rgba(255,220,150,0.35)' : 'rgba(255,80,60,0.25)'; g.setLineDash([3, 8]);
    g.beginPath();
    const h = 120 + d * 0.32;
    for (let i = 0; i <= 24; i++) { const k = i / 24; const x = lerp(c.x, mx, k), y = lerp(c.y - 30, my, k) - Math.sin(k * Math.PI) * h; i ? g.lineTo(x, y) : g.moveTo(x, y); }
    g.stroke(); g.setLineDash([]);
  },

  // ---------- HUD ----------
  // Drawn in CSS pixels on a DPR-scaled context: hairlines stay one
  // physical pixel, text is set on the pixel grid.
  cardRects: {}, mapRect: null,
  mini() {   // the painted ground, shrunk once per battle
    if (this.miniC) return this.miniC;
    if (BattleGL.on) return this.miniC = BattleGL.mini();
    const c = this.miniC = mkCanvas(FW / 4, FH / 4), g = c.getContext('2d');
    g.imageSmoothingQuality = 'high'; g.drawImage(this.ground, 0, 0, c.width, c.height);
    for (const r of Battle.rocks) { g.fillStyle = 'rgba(40,26,18,0.9)'; g.beginPath(); g.ellipse(r.x / 4, r.y / 4, r.r / 4, r.r / 5, 0, 0, TAU); g.fill(); }
    return c;
  },
  hud(ctx, W, H, time) {
    const B = Battle, info = B.info, D = (typeof DPR !== 'undefined' ? DPR : 1);
    const w = W / D, h = H / D;
    const fL = FACTIONS[info.left.fac], fR = FACTIONS[info.right.fac];
    ctx.save();
    ctx.setTransform(D, 0, 0, D, 0, 0);
    ctx.textBaseline = 'alphabetic';
    const INK = '#f4ebe0', DIM = 'rgba(244,235,224,0.62)', PLATE = 'rgba(19,15,13,0.86)';
    const track = (v) => { if (ctx.letterSpacing !== undefined) ctx.letterSpacing = v + 'px'; };
    // a steel plate with one cut corner, the shape every panel in the game uses
    const plate = (x, y, w2, h2, on, cutc = 10) => {
      ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + w2, y); ctx.lineTo(x + w2, y + h2 - cutc); ctx.lineTo(x + w2 - cutc, y + h2); ctx.lineTo(x, y + h2); ctx.closePath();
      ctx.fillStyle = PLATE; ctx.fill();
      if (on) { const gr = ctx.createLinearGradient(x, y, x, y + h2); gr.addColorStop(0, rgba(on, 0.05)); gr.addColorStop(1, rgba(on, 0.24)); ctx.fillStyle = gr; ctx.fill(); }
      ctx.strokeStyle = on ? on : 'rgba(255,240,220,0.13)'; ctx.lineWidth = on ? 1.5 : 1; ctx.stroke();
    };
    const label = (txt, x, y, size, col, align = 'left', weight = 600, sp = 0.3) => { ctx.font = `${weight} ${size}px ${FONT_HD}`; ctx.fillStyle = col; ctx.textAlign = align; track(sp); ctx.fillText(txt, x, y); track(0); };

    // ---- top: balance of forces ----
    const pl = B.power('L'), pr = B.power('R'), tot = Math.max(1, pl + pr);
    const tall = TOUCH && w < 560, bw = tall ? w - 72 : Math.min(560, w * (TOUCH ? 0.5 : 0.44)), bx = tall ? 60 : TOUCH ? 12 : Math.round((w - bw) / 2), by = TOUCH ? 10 : 14, mid = bx + bw / 2;
    plate(bx, by, bw, 56, null, 0);
    label(info.region.toUpperCase(), mid, by + 18, 13, DIM, 'center', 600, 0.8);
    const left = Math.max(0, BATTLE_TIME - B.t);
    label(`${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}`, mid, by + 41, 24, left < 30 ? '#ff6a4a' : INK, 'center', 600, 0);
    label(fL.name, bx + 14, by + 20, 14, fL.ui, 'left', 700, 0.6); label(fR.name, bx + bw - 14, by + 20, 14, fR.ui, 'right', 700, 0.6);
    label(`${B.alive('L').length} standing`, bx + 14, by + 37, 14, DIM, 'left', 500, 0); label(`${B.alive('R').length} standing`, bx + bw - 14, by + 37, 14, DIM, 'right', 500, 0);
    // the bar: both forces push against one marker
    const sx = bx + 1, sw = bw - 2, sy = by + 49, split = sw * pl / tot;
    ctx.fillStyle = fL.team; ctx.fillRect(sx, sy, split, 6); ctx.fillStyle = fR.team; ctx.fillRect(sx + split, sy, sw - split, 6);
    ctx.fillStyle = 'rgba(255,255,255,0.18)'; ctx.fillRect(sx, sy, sw, 1);
    ctx.fillStyle = '#fff4e2'; ctx.fillRect(Math.round(sx + split) - 1, sy - 3, 3, 12);

    // ---- bottom right: the whole field, click to look there ----
    // (on a phone in the sky, where no finger has to go)
    const mw = TOUCH ? (tall ? 128 : 150) : Math.min(264, w * 0.21), mh = Math.round(mw * FH / FW), mx0 = Math.round(w - (TOUCH ? 12 : 20) - 7 - mw), my0 = TOUCH ? (tall ? 84 : 17) : Math.round(h - 20 - 7 - mh);
    plate(mx0 - 7, my0 - 7, mw + 14, mh + 14);
    this.mapRect = [mx0, my0, mw, mh];
    ctx.save(); ctx.beginPath(); ctx.rect(mx0, my0, mw, mh); ctx.clip();
    ctx.globalAlpha = 0.5; ctx.imageSmoothingEnabled = true; ctx.drawImage(this.mini(), mx0, my0, mw, mh); ctx.globalAlpha = 1;
    if (B.river && !B.bridge.dead) { ctx.fillStyle = '#a08d7c'; ctx.fillRect(mx0 + (CH_X - CH_W / 2) / FW * mw, my0 + BR_Y0 / FH * mh, CH_W / FW * mw, (BR_Y1 - BR_Y0) / FH * mh); }
    for (const u of B.units) if (u.alive) {
      const s2 = u.type === 'inf' ? 2.4 : 3.8, ux = mx0 + u.x / FW * mw, uy = my0 + u.y / FH * mh;
      ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(ux - s2 / 2 - 0.7, uy - s2 / 2 - 0.7, s2 + 1.4, s2 + 1.4);
      ctx.fillStyle = FACTIONS[u.fac].ui; ctx.fillRect(ux - s2 / 2, uy - s2 / 2, s2, s2);
    }
    ctx.restore();
    ctx.strokeStyle = 'rgba(255,246,232,0.85)'; ctx.lineWidth = 1.2;
    ctx.strokeRect(mx0 + B.cam.x / FW * mw, my0, Math.min(mw, this.viewW / FW * mw), mh);

    // ---- bottom left: squad cards ----
    const names = fL.units, cardH = 88, cardW = Math.min(206, (w - 60) / 4.6);
    let x = 20;
    const y = h - cardH - 20;
    if (!TOUCH) TYPES.forEach((t, i) => {
      const us = B.groups.L[t].units;
      if (!us.length) return;
      const alive = us.filter((u) => u.alive), on = B.selected.has(t) && alive.length > 0, live = alive.length > 0;
      this.cardRects[t] = [x, y, cardW, cardH];
      plate(x, y, cardW, cardH, on ? fL.ui : null);
      // portrait, standing on the card's lower edge
      ctx.save(); if (!live) ctx.globalAlpha = 0.3;
      const pw = t === 'inf' ? 46 : 84; Sprites.portrait(ctx, t, info.left.fac, x + cardW - pw - 10, y + 24, pw, 46, t === 'inf' ? 0 : 15, live ? null : 'grey'); ctx.restore();
      // number key
      ctx.fillStyle = on ? fL.ui : 'rgba(255,240,220,0.14)'; ctx.fillRect(x + 11, y + 11, 18, 18);
      label(String(i + 1), x + 20, y + 25, 15, on ? '#1a0e06' : INK, 'center', 700, 0);
      label(names[t], x + 37, y + 25, 17, live ? INK : 'rgba(244,235,224,0.4)', 'left', 600, 0.1);
      label(String(alive.length), x + 11, y + 58, 32, live ? INK : 'rgba(244,235,224,0.4)', 'left', 600, 0);
      ctx.font = `600 32px ${FONT_HD}`; const nw = ctx.measureText(String(alive.length)).width;
      label(`of ${us.length}`, x + 16 + nw, y + 58, 15, DIM, 'left', 500, 0);
      // what the squad can do right now
      const ready = alive.filter((u) => u.cd <= 0).length;
      const note = !live ? 'Lost' : t === 'inf' ? (B.volleyCd > 0 ? `Volley in ${Math.ceil(B.volleyCd)} s` : 'Volley ready') : t === 'art' ? (ready ? `${ready} loaded` : 'Reloading') : 'Ram and strafe';
      const hot = live && ((t === 'inf' && B.volleyCd <= 0) || (t === 'art' && ready));
      label(note, x + 11, y + 73, 14, hot ? '#ffcf6a' : DIM, 'left', 500, 0.1);
      // one tick per soldier
      const n = us.length, tw2 = Math.min(12, (cardW - 32 - (n - 1) * 2) / n);
      us.forEach((u, k) => {
        const px = x + 11 + k * (tw2 + 2), py = y + cardH - 8;
        ctx.fillStyle = 'rgba(255,240,220,0.13)'; ctx.fillRect(px, py, tw2, 3);
        if (u.alive) { const f = u.hp / u.max; ctx.fillStyle = f > 0.5 ? fL.ui : f > 0.25 ? '#ffc040' : '#ff4a30'; ctx.fillRect(px, py, tw2 * f, 3); }
      });
      if (t === 'inf' && B.volleyCd > 0) { ctx.fillStyle = fL.ui; ctx.fillRect(x, y, cardW * (1 - B.volleyCd / 7), 2); }
      x += cardW + 8;
    });

    // ---- context keys, left of the minimap or stacked above it ----
    const onlyArt = B.liveSel().length === 1 && B.liveSel()[0] === 'art';
    const rows = [['LMB', 'Select, drag a box'], onlyArt ? ['RMB', 'Shell the spot'] : ['RMB', 'Move or attack'], onlyArt ? ['SHIFT+RMB', 'Move the guns'] : ['SPACE', 'Volley'],
      ['Q', 'Select all'], ['A D', 'Scroll'], ['R', 'Retreat']];
    const wide = mx0 - 26 - x > 295, rowsPer = wide ? 3 : 6, colStep = 112;   // two columns fit from 1280 px on
    if (!TOUCH) rows.forEach(([k2, txt], i) => {
      const col = Math.floor(i / rowsPer), row = i % rowsPer;
      const rx = wide ? mx0 - 26 - (1 - col) * colStep : w - 20, yy = wide ? h - 24 - (rowsPer - 1 - row) * 25 : my0 - 20 - (rowsPer - 1 - row) * 24;
      label(txt, rx, yy, 15, 'rgba(244,235,224,0.8)', 'right', 500, 0.1);
      ctx.font = `500 15px ${FONT_HD}`; const lw2 = ctx.measureText(txt).width + txt.length * 0.1;
      ctx.font = `600 13px ${FONT_HD}`; const kw = ctx.measureText(k2).width + 12, kx = Math.round(rx - lw2 - 8 - kw);
      ctx.fillStyle = 'rgba(19,15,13,0.8)'; ctx.fillRect(kx, yy - 14, kw, 19); ctx.fillStyle = 'rgba(255,240,220,0.3)'; ctx.fillRect(kx, yy + 4, kw, 1.5);
      label(k2, kx + kw / 2, yy, 13, INK, 'center', 600, 0);
    });

    // ---- selection box ----
    if (B.drag && B.drag.moved) {
      const x0 = Math.min(B.drag.sx, B.mouse.x) / D, y0 = Math.min(B.drag.sy, B.mouse.y) / D;
      const bw2 = Math.abs(B.mouse.x - B.drag.sx) / D, bh2 = Math.abs(B.mouse.y - B.drag.sy) / D;
      ctx.fillStyle = rgba(fL.ui, 0.08); ctx.fillRect(x0, y0, bw2, bh2);
      ctx.strokeStyle = rgba(fL.ui, 0.9); ctx.lineWidth = 1; ctx.strokeRect(Math.round(x0) + 0.5, Math.round(y0) + 0.5, Math.round(bw2), Math.round(bh2));
    }
    // ---- coach: first battles walk through the controls ----
    const c = B.coach;
    if (c && !c.done && !B.over) {
      const tips = TOUCH ? [
        ['Select', 'Tap a squad button, or All.'],
        ['Give orders', 'Tap an enemy to attack, the ground to move.'],
        ['Artillery', 'Pick the guns alone, then tap a spot to shell it.'],
        ['Good to know', 'Volley is strongest up close. Drag to look around.']
      ] : [
        ['Select', 'Drag a box around your troops, click a squad card, or press 1, 2 or 3.'],
        ['Give orders', 'Right-click the ground to move there. Right-click an enemy to attack it.'],
        ['Artillery', 'Press 3, then right-click a spot in range to shell it. Shift + right-click moves the guns.'],
        ['Good to know', 'SPACE fires an infantry volley. A and D scroll, a click on the small map jumps there.']
      ];
      const [head, body] = tips[c.step];
      ctx.font = `500 15px ${FONT_UI}`;
      const cw2 = Math.min(w - 40, ctx.measureText(body).width + 40), ch2 = 64, cx2 = Math.round((w - cw2) / 2), cy2 = by + (tall ? 124 : 78);
      ctx.globalAlpha = Math.min(1, c.t * 3);
      plate(cx2, cy2, cw2, ch2); ctx.fillStyle = fL.ui; ctx.fillRect(cx2, cy2, 3, ch2);
      label(`${head}  ${c.step + 1} of 4`, cx2 + 20, cy2 + 25, 15, fL.ui, 'left', 700, 0.4);
      ctx.font = `500 15px ${FONT_UI}`; ctx.fillStyle = INK; ctx.fillText(body, cx2 + 20, cy2 + 47);
      ctx.globalAlpha = 1;
    }
    // ---- banners: a thin rule with the message, no shouting ----
    for (const b of B.banners) {
      const k = b.t / b.dur, a = k < 0.12 ? k / 0.12 : k > 0.8 ? (1 - k) / 0.2 : 1;
      const yy = Math.round(h * 0.36), hh = b.title ? 98 : 40, top = yy - (b.title ? 62 : 26);
      ctx.globalAlpha = a;
      const half = Math.min(520, w * 0.42) * (1 - Math.pow(1 - Math.min(1, k / 0.12), 3));
      const gr = ctx.createLinearGradient(w / 2 - half, 0, w / 2 + half, 0);
      for (const [q, al] of [[0, 0], [0.28, 0.82], [0.72, 0.82], [1, 0]]) gr.addColorStop(q, `rgba(16,11,9,${al})`);
      ctx.fillStyle = gr; ctx.fillRect(w / 2 - half, top, half * 2, hh);
      if (b.title) label(b.title, w / 2, yy + 2, 58, '#f8efe3', 'center', 700, 1);
      label(b.sub.toUpperCase(), w / 2, yy + (b.title ? 25 : 1), b.title ? 18 : 20, b.title ? fL.ui : INK, 'center', 600, 1);
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }
};
