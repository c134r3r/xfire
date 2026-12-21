'use strict';
// ============================================================
// DUSTLINE - battle renderer: backdrop, ground, units, shells,
// dynamic light, bloom, grade, HUD
// ============================================================
const BattleView = {
  ground: null, back: null, z: 1, viewW: 1600, viewH: 900, scene: null, bloom: null, grain: null, props: [],

  prepare(cfg) {
    this.camT = null; this.cardRects = {};   // card hit areas belong to one battle
    this.buildGround(cfg);
    this.buildBackdrop(cfg);
    if (!this.grain) {
      const c = this.grain = mkCanvas(256, 256), g = c.getContext('2d'), img = g.createImageData(256, 256);
      for (let i = 0; i < img.data.length; i += 4) { const v = Math.random() * 255; img.data[i] = img.data[i + 1] = img.data[i + 2] = v; img.data[i + 3] = 22; }
      g.putImageData(img, 0, 0);
    }
  },

  buildGround(cfg) {
    const c = this.ground = mkCanvas(FW * 2, FH * 2), g = c.getContext('2d');
    g.scale(2, 2);   // ground kept at twice world resolution
    const fbm = makeNoise(mulberry((Math.random() * 1e9) | 0));
    const HW = FW / 2, HH = FH / 2, h = mkCanvas(HW, HH), hg = h.getContext('2d'), img = hg.createImageData(HW, HH), d = img.data;
    const scorched = cfg.kind === 'field' ? 0.15 : 0;
    for (let y = 0; y < HH; y++) for (let x = 0; x < HW; x++) {
      const n = fbm(x / 120, y / 120, 4), m = fbm(x / 14 + 50, y / 14, 3), r = Math.abs(fbm(x / 80 + 20, y / 80 + 70, 3) - 0.5);
      const t = n * 0.65 + m * 0.35;
      let R = 126 + t * 66, G = 102 + t * 52, B = 78 + t * 38;
      if (r < 0.02) { R -= 30; G -= 26; B -= 18; }
      const s = fbm(x / 60 + 300, y / 60, 3);
      if (s < 0.28 + scorched) { const k = (0.28 + scorched - s) * 2; R -= 40 * k; G -= 36 * k; B -= 30 * k; }
      // nearer rows a little darker and warmer
      const dep = y / HH; R += -10 + dep * 8; G += -8 + dep * 2; B += -4 - dep * 6;
      const i = (y * HW + x) * 4; d[i] = R; d[i + 1] = G; d[i + 2] = B; d[i + 3] = 255;
    }
    hg.putImageData(img, 0, 0);
    g.imageSmoothingEnabled = true; g.drawImage(h, 0, 0, FW, FH);
    // fine grit
    for (let i = 0; i < 9000; i++) {
      const x = rand(0, FW), y = rand(0, FH), s = rand(1, 3);
      g.fillStyle = Math.random() < 0.5 ? 'rgba(60,40,24,0.35)' : 'rgba(235,205,160,0.25)';
      g.fillRect(x, y, s, s * 0.6);
    }
    // old tracks
    g.strokeStyle = 'rgba(50,32,20,0.18)'; g.lineWidth = 5;
    for (let k = 0; k < 6; k++) {
      let x = rand(0, FW), y = rand(0, FH), a = rand(0, TAU);
      g.beginPath(); g.moveTo(x, y);
      for (let s = 0; s < 40; s++) { a += rand(-0.15, 0.15); x += Math.cos(a) * 40; y += Math.sin(a) * 20; g.lineTo(x, y); }
      g.stroke();
    }
    // oil pools
    for (let k = 0; k < (cfg.kind === 'field' ? 8 : 3); k++) {
      const x = rand(300, FW - 300), y = rand(60, FH - 60), r = rand(12, 30);
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, 'rgba(6,5,6,0.9)'); gr.addColorStop(0.75, 'rgba(16,12,12,0.7)'); gr.addColorStop(1, 'rgba(16,12,12,0)');
      g.fillStyle = gr; g.beginPath(); g.ellipse(x, y, r * 1.6, r, 0, 0, TAU); g.fill();
      g.fillStyle = 'rgba(160,150,190,0.12)'; g.beginPath(); g.ellipse(x - r * 0.3, y - r * 0.3, r * 0.5, r * 0.18, -0.2, 0, TAU); g.fill();
    }
    // the oil channel
    if (Battle.river) {
      const x0 = CH_X - CH_W / 2, x1 = CH_X + CH_W / 2;
      g.fillStyle = 'rgba(40,26,16,0.6)'; g.fillRect(x0 - 26, 0, CH_W + 52, FH);
      const gr = g.createLinearGradient(x0, 0, x1, 0);
      gr.addColorStop(0, '#0a0707'); gr.addColorStop(0.5, '#17121a'); gr.addColorStop(1, '#0a0707');
      g.fillStyle = gr; g.fillRect(x0, 0, CH_W, FH);
      g.fillStyle = 'rgba(90,70,40,0.7)'; g.fillRect(x0 - 6, 0, 8, FH); g.fillRect(x1 - 2, 0, 8, FH);
    }
    // rocks, baked into the ground with their shadows
    for (const r of Battle.rocks) this.rock(g, r);
    this.props = [];
  },
  rock(g, r) {
    g.fillStyle = 'rgba(20,12,8,0.4)'; g.beginPath(); g.ellipse(r.x + 10, r.y + r.r * 0.35, r.r * 1.15, r.r * 0.5, 0, 0, TAU); g.fill();
    const pts = [], n = 9;
    for (let i = 0; i < n; i++) { const a = i / n * TAU, rr = r.r * (0.75 + 0.25 * Math.sin(r.seed + i * 2.1)); pts.push([r.x + Math.cos(a) * rr, r.y + Math.sin(a) * rr * 0.62 - r.r * 0.3]); }
    const gr = g.createLinearGradient(r.x - r.r, r.y - r.r, r.x + r.r, r.y + r.r);
    gr.addColorStop(0, '#b89470'); gr.addColorStop(0.5, '#7a5a40'); gr.addColorStop(1, '#3a2618');
    g.fillStyle = gr; g.beginPath(); pts.forEach((p, i) => i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])); g.closePath(); g.fill();
    g.strokeStyle = 'rgba(30,18,10,0.6)'; g.lineWidth = 2; g.stroke();
    g.strokeStyle = 'rgba(255,230,190,0.25)'; g.beginPath(); g.moveTo(pts[5][0], pts[5][1]); g.lineTo(pts[6][0], pts[6][1]); g.lineTo(pts[7][0], pts[7][1]); g.stroke();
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
    // thin high cloud streaks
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
    const g = this.ground.getContext('2d');
    if (kind === 'crater') {
      const gr = g.createRadialGradient(x, y, 0, x, y, r * 1.6);
      gr.addColorStop(0, 'rgba(20,12,8,0.85)'); gr.addColorStop(0.45, 'rgba(40,24,14,0.55)'); gr.addColorStop(1, 'rgba(40,24,14,0)');
      g.fillStyle = gr; g.beginPath(); g.ellipse(x, y, r * 1.6, r, 0, 0, TAU); g.fill();
      g.strokeStyle = 'rgba(220,180,130,0.25)'; g.lineWidth = 3; g.beginPath(); g.ellipse(x, y + 3, r * 0.9, r * 0.5, 0, 0.2, Math.PI - 0.2); g.stroke();
    } else if (kind === 'scorch') {
      const gr = g.createRadialGradient(x, y, 0, x, y, r * 1.5);
      gr.addColorStop(0, 'rgba(10,8,6,0.7)'); gr.addColorStop(1, 'rgba(10,8,6,0)');
      g.fillStyle = gr; g.beginPath(); g.ellipse(x, y, r * 1.5, r * 0.8, 0, 0, TAU); g.fill();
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

    if (!this.scene || this.scene.width !== w || this.scene.height !== h) {
      this.scene = mkCanvas(w, h); this.bloom = mkCanvas(Math.ceil(w / 4), Math.ceil(h / 4)); this.light = mkCanvas(Math.ceil(w / 2), Math.ceil(h / 2));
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
    hz.addColorStop(0, 'rgba(230,150,90,0.55)'); hz.addColorStop(1, 'rgba(230,150,90,0)');
    g.fillStyle = hz; g.fillRect(B.cam.x, 0, this.viewW, 140);

    // the bridge
    if (B.river) this.drawBridge(g, time);

    // selection rings and the order marker
    const selT = B.liveSel();
    for (const t of selT) {
      const grp = B.groups.L[t];
      for (const u of grp.units) {
        if (!u.alive) continue;
        g.strokeStyle = rgba(FACTIONS[u.fac].ui, 0.85); g.lineWidth = 2;
        const r = UNIT[u.type].radius + 6;
        g.beginPath(); g.ellipse(u.x, u.y, r, r * 0.45, 0, 0, TAU); g.stroke();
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
    for (const u of B.units) if (u.alive || (u.type === 'inf' && u.dead < 6)) list.push({ y: u.y, u });
    list.sort((a, b) => a.y - b.y);
    for (const it of list) {
      if (it.wk) {
        const c = Sprites.wreck(it.wk.type === 'veh' ? 'bike' : 'artillery', it.wk.fac, it.wk.dir);
        if (c) { const s = this.unitScale(it.wk.type, it.wk.y); g.drawImage(c, it.wk.x - c.ax * s, it.wk.y - c.ay * s, c.w * s, c.h * s); }
        continue;
      }
      this.drawUnit(g, it.u, time);
    }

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
        const s = f.s * (0.6 + k * 1.6);
        g.fillStyle = f.dark ? `rgba(30,24,22,${0.45 * (1 - k)})` : `rgba(120,104,92,${0.38 * (1 - k)})`;
        g.beginPath(); g.arc(f.x, f.y, s, 0, TAU); g.fill();
      } else if (f.k === 'spark') {
        g.fillStyle = `rgba(255,${200 - k * 120},80,${1 - k})`; g.fillRect(f.x - 1.5, f.y - 1.5, 3, 3);
      } else if (f.k === 'dirt') {
        g.fillStyle = `rgba(80,56,34,${1 - k})`; g.fillRect(f.x - 2, f.y - 2, 4, 4);
      } else if (f.k === 'puff') {
        g.fillStyle = `rgba(190,160,120,${0.5 * (1 - k)})`; g.beginPath(); g.arc(f.x, f.y, 3 + k * 8, 0, TAU); g.fill();
      } else if (f.k === 'blast') {
        const r = 30 + k * 70 * f.s;
        const gr = g.createRadialGradient(f.x, f.y - 10, 0, f.x, f.y - 10, r);
        gr.addColorStop(0, `rgba(255,250,220,${1 - k})`); gr.addColorStop(0.35, `rgba(255,160,60,${0.9 * (1 - k)})`); gr.addColorStop(1, 'rgba(120,40,10,0)');
        g.fillStyle = gr; g.beginPath(); g.arc(f.x, f.y - 10, r, 0, TAU); g.fill();
      }
    }
    // artillery aim
    if (selT.length === 1 && selT[0] === 'art' && B.mouse.in && !B.over && !B.hoverEnemy) this.drawAim(g);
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
    amb.addColorStop(0, '#f0d0b0'); amb.addColorStop(0.4, '#d8c4b4'); amb.addColorStop(1, '#a8a0a4');
    g.fillStyle = amb; g.fillRect(0, top, w, h - top);
    g.globalCompositeOperation = 'lighter';
    g.globalAlpha = 0.75; g.imageSmoothingEnabled = true;
    g.drawImage(lc, 0, 0, w, h);
    g.restore();

    ctx.drawImage(this.scene, 0, 0);
    // bloom: bright parts, blurred, added back
    const bc = this.bloom, bg = bc.getContext('2d');
    bg.globalCompositeOperation = 'copy';
    bg.filter = 'brightness(0.9) contrast(2.2) blur(3px)';
    bg.drawImage(this.scene, 0, 0, bc.width, bc.height);
    bg.filter = 'none';
    ctx.save(); ctx.globalCompositeOperation = 'lighter'; ctx.globalAlpha = 0.32; ctx.imageSmoothingEnabled = true;
    ctx.drawImage(bc, 0, 0, w, h); ctx.restore();
    // vignette and grain
    const vg = ctx.createRadialGradient(w / 2, h * 0.55, Math.min(w, h) * 0.4, w / 2, h * 0.55, Math.max(w, h) * 0.78);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.55)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, w, h);
    ctx.save(); ctx.globalAlpha = 0.6; ctx.fillStyle = ctx.createPattern(this.grain, 'repeat');
    ctx.translate((Math.random() * 256) | 0, (Math.random() * 256) | 0); ctx.fillRect(-256, -256, w + 256, h + 256); ctx.restore();

    this.hud(ctx, w, h, time);
  },
  unitScale(type, y) { return (type === 'inf' ? 1.4 : type === 'veh' ? 1.35 : 1.2) * (0.9 + 0.2 * y / FH); },
  drawUnit(g, u, time) {
    const s = this.unitScale(u.type, u.y), role = UNIT[u.type].sprite;
    const dir = Sprites.dirFromAngle(u.ang);
    let fr = 0;
    if (u.type === 'inf') fr = u.alive ? (u.moving ? 1 + (Math.floor(u.walk) % 4) : 0) : 0;
    else if (u.type === 'veh') fr = Math.floor(u.walk) % Sprites.frames('unit', role, u.fac);
    if (!u.alive) {
      // fallen infantry fade into the dust
      g.globalAlpha = clamp(1 - u.dead / 6, 0, 1) * 0.8;
      g.filter = 'brightness(0.4) saturate(0.3)';
      const c = Sprites.cell('unit', role, u.fac, (dir + 4) % 16, 0);
      if (c) { g.save(); g.translate(u.x, u.y); g.scale(1, 0.45); g.drawImage(c, -c.ax * s, -c.ay * s * 0.5, c.w * s, c.h * s); g.restore(); }
      g.filter = 'none'; g.globalAlpha = 1;
      return;
    }
    if (u.hit > 0) g.filter = 'brightness(2.2)';
    if (!Sprites.draw(g, 'unit', role, u.fac, dir, fr, u.x, u.y, s)) {
      g.fillStyle = FACTIONS[u.fac].ui; g.beginPath(); g.arc(u.x, u.y - 10, UNIT[u.type].radius, 0, TAU); g.fill();
    }
    g.filter = 'none';
    if (u.flash > 0) {
      const mx = u.x + Math.cos(u.ang) * (u.type === 'art' ? 40 : 16), my = u.y - (u.type === 'art' ? 34 : 18);
      g.fillStyle = 'rgba(255,230,160,0.95)'; g.beginPath(); g.arc(mx, my, u.type === 'art' ? 9 : 4, 0, TAU); g.fill();
    }
    // health pip when hurt
    if (u.hp < u.max) {
      const wbar = u.type === 'inf' ? 18 : 34, k = u.hp / u.max;
      g.fillStyle = 'rgba(0,0,0,0.6)'; g.fillRect(u.x - wbar / 2, u.y - (u.type === 'inf' ? 46 : 60), wbar, 3);
      g.fillStyle = k > 0.5 ? '#9be05a' : k > 0.25 ? '#ffc040' : '#ff4a30'; g.fillRect(u.x - wbar / 2, u.y - (u.type === 'inf' ? 46 : 60), wbar * k, 3);
    }
  },
  drawBridge(g, time) {
    const B = Battle, x0 = CH_X - CH_W / 2 - 14, x1 = CH_X + CH_W / 2 + 14;
    if (B.bridge.dead) {
      g.fillStyle = '#2a1c12';
      g.fillRect(x0, BR_Y0 + 10, 30, BR_Y1 - BR_Y0 - 20); g.fillRect(x1 - 30, BR_Y0 + 10, 30, BR_Y1 - BR_Y0 - 20);
      return;
    }
    g.fillStyle = 'rgba(0,0,0,0.4)'; g.fillRect(x0, BR_Y1 - 4, x1 - x0, 16);
    const gr = g.createLinearGradient(0, BR_Y0, 0, BR_Y1);
    gr.addColorStop(0, '#7a6656'); gr.addColorStop(1, '#4e3e32');
    g.fillStyle = gr; g.fillRect(x0, BR_Y0, x1 - x0, BR_Y1 - BR_Y0);
    g.strokeStyle = 'rgba(30,20,14,0.6)'; g.lineWidth = 2;
    for (let x = x0 + 12; x < x1; x += 16) { g.beginPath(); g.moveTo(x, BR_Y0); g.lineTo(x, BR_Y1); g.stroke(); }
    g.fillStyle = '#3a2c22'; g.fillRect(x0, BR_Y0 - 8, x1 - x0, 8); g.fillRect(x0, BR_Y1 - 2, x1 - x0, 6);
    const k = B.bridge.hp / B.bridge.max;
    if (k < 0.6) { g.fillStyle = 'rgba(10,6,4,0.6)'; g.beginPath(); g.ellipse(CH_X + 10, FH / 2, 30 * (1 - k) + 10, 14, 0, 0, TAU); g.fill(); }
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
  cardRects: {},
  hud(ctx, W, H, time) {
    const B = Battle, info = B.info, D = (typeof DPR !== 'undefined' ? DPR : 1);
    const w = W / D, h = H / D;
    const FONT = '"Inter", "SF Pro Text", "Segoe UI Variable", "Segoe UI", system-ui, sans-serif';
    const MONO = '"JetBrains Mono", "SF Mono", "Cascadia Mono", Consolas, monospace';
    const fL = FACTIONS[info.left.fac], fR = FACTIONS[info.right.fac];
    ctx.save();
    ctx.setTransform(D, 0, 0, D, 0, 0);
    ctx.textBaseline = 'alphabetic';
    const hair = 1 / D;
    const glass = (x, y, w2, h2) => {
      ctx.fillStyle = 'rgba(14,11,10,0.72)'; ctx.fillRect(x, y, w2, h2);
      ctx.strokeStyle = 'rgba(255,255,255,0.09)'; ctx.lineWidth = hair; ctx.strokeRect(x + hair / 2, y + hair / 2, w2 - hair, h2 - hair);
    };
    const ticks = (x, y, w2, h2, col) => {   // corner ticks, the only ornament
      ctx.strokeStyle = col; ctx.lineWidth = 1;
      const k = 6;
      ctx.beginPath();
      ctx.moveTo(x, y + k); ctx.lineTo(x, y); ctx.lineTo(x + k, y);
      ctx.moveTo(x + w2 - k, y); ctx.lineTo(x + w2, y); ctx.lineTo(x + w2, y + k);
      ctx.moveTo(x, y + h2 - k); ctx.lineTo(x, y + h2); ctx.lineTo(x + k, y + h2);
      ctx.moveTo(x + w2 - k, y + h2); ctx.lineTo(x + w2, y + h2); ctx.lineTo(x + w2, y + h2 - k);
      ctx.stroke();
    };

    // ---- top: balance of forces ----
    const pl = B.power('L'), pr = B.power('R'), tot = Math.max(1, pl + pr);
    const bw = Math.min(520, w * 0.42), bx = Math.round((w - bw) / 2), by = 16;
    glass(bx, by, bw, 58);
    ctx.font = `600 10px ${FONT}`; ctx.fillStyle = 'rgba(240,228,214,0.55)';
    ctx.textAlign = 'center'; ctx.fillText(info.region.toUpperCase(), w / 2, by + 17);
    const left = Math.max(0, BATTLE_TIME - B.t);
    ctx.font = `500 15px ${MONO}`; ctx.fillStyle = left < 30 ? '#ff6a4a' : '#f3e9dc';
    ctx.fillText(`${Math.floor(left / 60)}:${String(Math.floor(left % 60)).padStart(2, '0')}`, w / 2, by + 36);
    ctx.font = `700 11px ${FONT}`;
    ctx.textAlign = 'left'; ctx.fillStyle = fL.ui; ctx.fillText(fL.name, bx + 14, by + 22);
    ctx.textAlign = 'right'; ctx.fillStyle = fR.ui; ctx.fillText(fR.name, bx + bw - 14, by + 22);
    ctx.font = `500 11px ${MONO}`; ctx.fillStyle = 'rgba(240,228,214,0.6)';
    ctx.textAlign = 'left'; ctx.fillText(String(B.alive('L').length).padStart(2, '0'), bx + 14, by + 37);
    ctx.textAlign = 'right'; ctx.fillText(String(B.alive('R').length).padStart(2, '0'), bx + bw - 14, by + 37);
    // segmented tug-of-war bar
    const sx = bx + 14, sw = bw - 28, sy = by + 46, segs = 40, gap = 2, segW = (sw - gap * (segs - 1)) / segs;
    const split = Math.round(segs * pl / tot);
    for (let i = 0; i < segs; i++) {
      ctx.fillStyle = i < split ? fL.ui : fR.ui;
      ctx.globalAlpha = (i === split - 1 || i === split) ? 1 : 0.7;
      ctx.fillRect(Math.round(sx + i * (segW + gap)), sy, Math.max(1, Math.round(segW)), 4);
    }
    ctx.globalAlpha = 1;

    // ---- minimap: the whole field as a line drawing ----
    const mw = Math.min(300, w * 0.24), mh = Math.round(mw * FH / FW), mx0 = Math.round((w - mw) / 2), my0 = by + 66;
    glass(mx0 - 6, my0 - 6, mw + 12, mh + 12);
    if (B.river) {
      ctx.fillStyle = 'rgba(0,0,0,0.6)'; ctx.fillRect(mx0 + (CH_X - CH_W / 2) / FW * mw, my0, CH_W / FW * mw, mh);
      if (!B.bridge.dead) { ctx.fillStyle = 'rgba(200,180,160,0.6)'; ctx.fillRect(mx0 + (CH_X - CH_W / 2) / FW * mw, my0 + BR_Y0 / FH * mh, CH_W / FW * mw, (BR_Y1 - BR_Y0) / FH * mh); }
    }
    for (const r of B.rocks) { ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.beginPath(); ctx.arc(mx0 + r.x / FW * mw, my0 + r.y / FH * mh, Math.max(1.2, r.r / FW * mw), 0, TAU); ctx.fill(); }
    for (const u of B.units) if (u.alive) {
      ctx.fillStyle = FACTIONS[u.fac].ui;
      const s2 = u.type === 'inf' ? 1.6 : 2.6;
      ctx.fillRect(mx0 + u.x / FW * mw - s2 / 2, my0 + u.y / FH * mh - s2 / 2, s2, s2);
    }
    ctx.strokeStyle = 'rgba(255,255,255,0.7)'; ctx.lineWidth = 1;
    ctx.strokeRect(Math.round(mx0 + B.cam.x / FW * mw) + 0.5, my0 + 0.5, Math.round(this.viewW / FW * mw) - 1, mh - 1);

    // ---- bottom left: squad cards ----
    const names = fL.units;
    let x = 20;
    const cardH = 84, cardW = 196, y = h - cardH - 20;
    TYPES.forEach((t, i) => {
      const us = B.groups.L[t].units;
      if (!us.length) return;
      const alive = us.filter((u) => u.alive), on = B.selected.has(t) && alive.length > 0;
      this.cardRects[t] = [x, y, cardW, cardH];
      glass(x, y, cardW, cardH);
      if (on) { ctx.fillStyle = rgba(fL.ui, 0.1); ctx.fillRect(x, y, cardW, cardH); ticks(x - 3, y - 3, cardW + 6, cardH + 6, fL.ui); }
      // keycap
      ctx.strokeStyle = on ? fL.ui : 'rgba(255,255,255,0.28)'; ctx.lineWidth = 1;
      ctx.strokeRect(x + 12.5, y + 12.5, 18, 18);
      ctx.font = `600 11px ${MONO}`; ctx.textAlign = 'center'; ctx.fillStyle = on ? fL.ui : 'rgba(240,228,214,0.7)';
      ctx.fillText(String(i + 1), x + 21.5, y + 25.5);
      ctx.textAlign = 'left'; ctx.font = `600 12px ${FONT}`; ctx.fillStyle = alive.length ? '#f3e9dc' : 'rgba(240,228,214,0.35)';
      ctx.fillText(names[t], x + 40, y + 26);
      // portrait sprite
      const c = Sprites.cell('unit', UNIT[t].sprite, info.left.fac, 14, 0);
      if (c) { const sc2 = t === 'inf' ? 0.62 : 0.5; ctx.drawImage(c, x + cardW - 14 - c.w * sc2 * 0.8, y + 30, c.w * sc2, c.h * sc2); }
      ctx.font = `500 24px ${MONO}`; ctx.fillStyle = alive.length ? '#f3e9dc' : 'rgba(240,228,214,0.35)';
      ctx.fillText(String(alive.length), x + 12, y + 62);
      const nw = ctx.measureText(String(alive.length)).width;
      ctx.font = `500 12px ${MONO}`; ctx.fillStyle = 'rgba(240,228,214,0.45)'; ctx.fillText(`/${us.length}`, x + 14 + nw, y + 62);
      // status line
      ctx.font = `500 10px ${FONT}`; ctx.fillStyle = 'rgba(240,228,214,0.6)';
      let note = '';
      if (t === 'inf') note = B.volleyCd > 0 ? `VOLLEY  ${B.volleyCd.toFixed(1)}s` : 'VOLLEY READY';
      if (t === 'art') { const ready = alive.filter((u) => u.cd <= 0).length; note = `${ready} LOADED`; }
      if (t === 'veh') note = 'RAM & STRAFE';
      ctx.fillText(note, x + 12, y + 75);
      // per-soldier health ticks
      const n = us.length, tw2 = Math.min(8, (cardW - 24 - (n - 1) * 2) / n);
      us.forEach((u, k) => {
        const px = x + 12 + k * (tw2 + 2), py = y + cardH - 4;
        ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fillRect(px, py, tw2, 2);
        if (u.alive) { const f = u.hp / u.max; ctx.fillStyle = f > 0.5 ? fL.ui : f > 0.25 ? '#ffc040' : '#ff4a30'; ctx.fillRect(px, py, tw2 * f, 2); }
      });
      // artillery reload ring / volley timer bar
      if (t === 'inf' && B.volleyCd > 0) { ctx.fillStyle = rgba(fL.ui, 0.6); ctx.fillRect(x, y, cardW * (1 - B.volleyCd / 7), 2); }
      x += cardW + 10;
    });

    // ---- bottom right: context keys ----
    const onlyArt = B.liveSel().length === 1 && B.liveSel()[0] === 'art';
    const rows = [['LMB', 'Select · drag a box'], ['1 2 3', 'Squad · Q all'],
      onlyArt ? ['RMB', 'Shell the spot'] : ['RMB', 'Move · on enemy: attack'],
      onlyArt ? ['⇧ RMB', 'Move the guns'] : ['SPACE', 'Infantry volley'],
      ['A D', 'Scroll'], ['R · P', 'Retreat · pause']];
    ctx.font = `500 11px ${FONT}`;
    rows.forEach(([k2, label], i) => {
      const yy = h - 20 - (rows.length - 1 - i) * 20;
      ctx.textAlign = 'right'; ctx.fillStyle = 'rgba(240,228,214,0.62)'; ctx.fillText(label, w - 20, yy);
      const lw2 = ctx.measureText(label).width;
      ctx.font = `600 10px ${MONO}`;
      const kw = ctx.measureText(k2).width + 10, kx = Math.round(w - 28 - lw2 - kw) + 0.5;
      ctx.strokeStyle = 'rgba(255,255,255,0.3)'; ctx.lineWidth = 1; ctx.strokeRect(kx, yy - 11.5, kw, 15);
      ctx.textAlign = 'center'; ctx.fillStyle = '#f3e9dc'; ctx.fillText(k2, kx + kw / 2, yy);
      ctx.font = `500 11px ${FONT}`;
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
      const tips = [
        ['SELECT', 'Drag a box around your troops - or click a squad card, or press 1 · 2 · 3.'],
        ['ORDER', 'Right-click the ground to move there. Right-click an enemy to attack it.'],
        ['ARTILLERY', 'Press 3, then right-click a spot in range to shell it. Shift + right-click moves the guns.'],
        ['MORE', 'SPACE fires an infantry volley. A / D or the screen edge scroll the view.']
      ];
      const [head, body] = tips[c.step];
      ctx.font = `500 13px ${FONT}`;
      const cw2 = Math.min(560, Math.max(380, ctx.measureText(body).width + 48)), ch2 = 62, cx2 = Math.round((w - cw2) / 2), cy2 = my0 + mh + 22;
      const a2 = Math.min(1, c.t * 3);
      ctx.globalAlpha = a2;
      glass(cx2, cy2, cw2, ch2); ticks(cx2 - 3, cy2 - 3, cw2 + 6, ch2 + 6, fL.ui);
      ctx.textAlign = 'left';
      ctx.font = `600 10px ${FONT}`; ctx.fillStyle = fL.ui;
      if (ctx.letterSpacing !== undefined) ctx.letterSpacing = '2px';
      ctx.fillText(`${head}  ·  ${c.step + 1}/4`, cx2 + 18, cy2 + 24);
      if (ctx.letterSpacing !== undefined) ctx.letterSpacing = '0px';
      ctx.font = `500 13px ${FONT}`; ctx.fillStyle = '#f3e9dc';
      ctx.fillText(body, cx2 + 18, cy2 + 45);
      ctx.globalAlpha = 1;
    }
    // ---- banners: a thin rule with the message, no shouting ----
    for (const b of B.banners) {
      const k = b.t / b.dur, a = k < 0.12 ? k / 0.12 : k > 0.8 ? (1 - k) / 0.2 : 1;
      const yy = Math.round(h * 0.36);
      ctx.globalAlpha = a; ctx.textAlign = 'center';
      const ease = 1 - Math.pow(1 - Math.min(1, k / 0.12), 3);
      const lw3 = Math.min(460, w * 0.4) * ease;
      ctx.fillStyle = 'rgba(14,11,10,0.55)'; ctx.fillRect(w / 2 - lw3, yy - (b.title ? 46 : 22), lw3 * 2, b.title ? 72 : 34);
      ctx.fillStyle = rgba(fL.ui, 0.9); ctx.fillRect(w / 2 - lw3, yy - (b.title ? 46 : 22), lw3 * 2, 1);
      if (b.title) {
        ctx.font = `700 30px ${FONT}`; ctx.fillStyle = '#f6ede2';
        if (ctx.letterSpacing !== undefined) ctx.letterSpacing = '6px';
        ctx.fillText(b.title, w / 2, yy - 6);
        if (ctx.letterSpacing !== undefined) ctx.letterSpacing = '0px';
      }
      ctx.font = `500 12px ${FONT}`; ctx.fillStyle = 'rgba(240,228,214,0.75)';
      if (ctx.letterSpacing !== undefined) ctx.letterSpacing = '3px';
      ctx.fillText(b.sub.toUpperCase(), w / 2, yy + (b.title ? 16 : 0));
      if (ctx.letterSpacing !== undefined) ctx.letterSpacing = '0px';
      ctx.globalAlpha = 1;
    }
    ctx.restore();
  }
};
