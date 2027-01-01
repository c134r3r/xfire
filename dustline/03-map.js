'use strict';
// ============================================================
// DUSTLINE - strategic map view: a lit diorama of the wasteland,
// faction-tinted territory, pipelines, armies, convoys
// ============================================================
const CLIFF = 64;             // room under the plateau for its rock face (board units)
const MapView = {
  terrain: null, ownC: null, ownKey: '', masks: [], scene: null, cloud: null,
  view: { s: 1, ox: 0, oy: 0 },
  hover: -1, sel: null, anims: [], convoys: [], pings: [], dust: [],

  init() {
    this.buildTerrain();
    this.buildMasks();
    this.ownKey = ''; this.borders = null; this.shade = null;   // both belong to the seed's raster: rebuild per campaign
    this.anims = []; this.convoys = []; this.pings = []; this.hover = -1;
    if (!this.cloud) this.buildCloud();
    if (!this.dust.length) for (let i = 0; i < 70; i++) this.dust.push({ x: Math.random(), y: Math.random(), v: rand(0.004, 0.014), s: rand(0.6, 2.2), a: rand(0.1, 0.4) });
  },

  // ---- static board: a mesa seen from above, with a rock face to the south ----
  buildTerrain() {
    const W = BOARD_W, H = BOARD_H + CLIFF, fbm = MapGeo.noise, { RW, RH, own } = MapGeo;
    // smooth plateau outline: the region raster, blurred and cut at half height
    const m0 = mkCanvas(RW, RH), mg = m0.getContext('2d'), mi = mg.createImageData(RW, RH);
    for (let p = 0; p < RW * RH; p++) if (own[p] >= 0) mi.data[p * 4 + 3] = 255;
    mg.putImageData(mi, 0, 0);
    const soft = (blur) => { const c = mkCanvas(W, H), g = c.getContext('2d', { willReadFrequently: true }); g.imageSmoothingQuality = 'high'; g.filter = `blur(${blur}px)`; g.drawImage(m0, 0, 0, BOARD_W, BOARD_H); return g.getImageData(0, 0, W, H).data; };
    const near = soft(3), wide = soft(16);
    // height field: rolling ground, ridged ranges, terraced tops
    const hgt = new Float32Array(W * H);
    for (let y = 0; y < H; y += 2) for (let x = 0; x < W; x += 2) {
      const rid = 1 - Math.abs(fbm(x / 210 + 30, y / 170 + 12, 5) - 0.5) * 2, up = clamp((fbm(x / 330 + 80, y / 330, 2) - 0.46) * 4, 0, 1);
      const q = Math.pow(rid, 5) * up, ter = Math.floor(q * 5) + clamp((q * 5 % 1) * 3 - 1, 0, 1);
      hgt[y * W + x] = fbm(x / 150, y / 120, 5) * 17 + ter * 3.1 + q * 7;
    }
    // fill the odd samples
    for (let y = 0; y < H; y += 2) for (let x = 1; x < W; x += 2) hgt[y * W + x] = (hgt[y * W + x - 1] + hgt[y * W + Math.min(W - 2, x + 1)]) / 2;
    for (let y = 1; y < H; y += 2) { const b = Math.min(H - 2, y + 1); for (let x = 0; x < W; x++) hgt[y * W + x] = (hgt[(y - 1) * W + x] + hgt[b * W + x]) / 2; }
    const c1 = mkCanvas(W, H), g1 = c1.getContext('2d'), img = g1.createImageData(W, H), d = img.data;
    const last = new Int32Array(W).fill(-9999);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const p = y * W + x, i = p * 4, k = near[i + 3] / 255;
      if (k > 0.5) {
        last[x] = y;
        const h = hgt[p], t = h / 24, sl = (h - hgt[p - (x ? 1 : 0)]) * 0.75 + (h - hgt[p - (y ? W : 0)]);
        const sh = clamp(sl * 34, -62, 52), rough = h - Math.floor(h / 2.2) * 2.2 < 0.35 ? -4 : 0;
        const rim = wide[i + 3] / 255, worn = clamp((0.86 - rim) * 2.6, 0, 1);      // bare, paler rock toward the edge
        let R = 121 + t * 58 + sh + rough, G = 99 + t * 47 + sh * 0.86 + rough, B = 78 + t * 36 + sh * 0.7 + rough;
        R = lerp(R, 168, worn * 0.4); G = lerp(G, 138, worn * 0.4); B = lerp(B, 108, worn * 0.4);
        d[i] = clamp(R, 0, 255); d[i + 1] = clamp(G, 0, 255); d[i + 2] = clamp(B, 0, 255); d[i + 3] = clamp((k - 0.5) * 9, 0, 1) * 255;
        if (d[i + 3] < 255) { d[i + 3] = 255; const e = clamp((k - 0.5) * 9, 0, 1); d[i] = lerp(214, d[i], e); d[i + 1] = lerp(172, d[i + 1], e); d[i + 2] = lerp(128, d[i + 2], e); }
      } else {
        // below the edge: strata, vertical flutes, scree fading into the dark
        const t = y - last[x], cl = 30 + (fbm(x / 26, 7, 3) - 0.5) * 22;
        if (t < 0 || t > cl + 26) continue;
        const fl = fbm(x / 6.5, y / 46 + 20, 3), st = Math.sin((t + fbm(x / 60, 3, 3) * 14) * 0.62) * 0.5 + 0.5, k2 = t / cl;
        if (k2 < 1) { const v = (0.82 - k2 * 0.62) * (0.5 + fl * 0.8) * (0.8 + st * 0.26); d[i] = 176 * v; d[i + 1] = 116 * v; d[i + 2] = 78 * v; d[i + 3] = 255; }
        else { const a = 1 - (t - cl) / 26; d[i] = 32; d[i + 1] = 21; d[i + 2] = 16; d[i + 3] = 255 * a * a * (0.55 + fl * 0.5); }
      }
    }
    g1.putImageData(img, 0, 0);
    const c = this.terrain = mkCanvas(W * 2, H * 2), g = c.getContext('2d');
    g.scale(2, 2); g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high'; g.drawImage(c1, 0, 0, W, H);
    // everything below is painted onto the plateau only
    g.save(); g.globalCompositeOperation = 'source-atop';
    // tracks between neighbouring regions: two ruts
    this.links = {};
    g.lineCap = 'round';
    RDEF.forEach((a, i) => MapGeo.adj[i].forEach((j) => {
      if (j < i) return;
      const b = RDEF[j], mx = (a.x + b.x) / 2 + (fbm(i * 7.3, j * 3.1, 2) - 0.5) * 120, my = (a.y + b.y) / 2 + (fbm(j * 5.7, i * 2.3, 2) - 0.5) * 120;
      this.links[i + ':' + j] = [mx, my];
      const run = (col, w, off, dash) => { g.strokeStyle = col; g.lineWidth = w; g.setLineDash(dash || []); g.beginPath(); g.moveTo(a.x, a.y + off); g.quadraticCurveTo(mx, my + off, b.x, b.y + off); g.stroke(); };
      run('rgba(214,180,136,0.2)', 7, 0); run('rgba(52,34,22,0.3)', 1.7, -2.2); run('rgba(52,34,22,0.3)', 1.7, 2.2); run('rgba(40,26,17,0.22)', 1.7, 0, [1.5, 7]);
      g.setLineDash([]);
    }));
    RDEF.forEach((dd, i) => { if (dd.river) this.paintChannel(g, dd, i); });
    // oil seeps around the fields, kept clear of the derrick
    const rng = mulberry(Camp.s.seed || 1);
    RDEF.forEach((dd) => {
      if (dd.type !== 'field') return;
      for (let k = 0; k < 5; k++) { const a = rng() * TAU, q = 46 + rng() * 26; Art.stamp(g, Art.pool(5 + rng() * 7, rng(), 3), dd.x - 26 + Math.cos(a) * q, dd.y + Math.sin(a) * q * 0.55 + 4); }
    });
    for (let k = 0; k < 26; k++) Art.stamp(g, Art.crater(k % 4), rng() * BOARD_W, rng() * BOARD_H, 0.12 + rng() * 0.2);
    for (let k = 0; k < 150; k++) {
      const x = rng() * BOARD_W, y = rng() * BOARD_H, r = MapGeo.regionAt(x, y);
      if (r >= 0 && dist(x, y, RDEF[r].x, RDEF[r].y) > 70) Art.draw(g, 'rock' + (k % 6), x, y, 0.09 + rng() * rng() * 0.3, rng() < 0.5);
    }
    Art.roughen(g, 0, 0, W, H, 0.5, 0.55); Art.roughen(g, 0, 0, W, H, 1.5, 0.3, 'soft-light');
    g.restore();
    // blending modes other than source-atop also paint outside the plateau: cut back to its shape
    g.save(); g.globalCompositeOperation = 'destination-in'; g.drawImage(c1, 0, 0, W, H); g.restore();
  },
  // a small cut with oil in it, tapering at both ends
  paintChannel(g, dd, i) {
    const fbm = MapGeo.noise, pts = [];
    for (let k = -56; k <= 56; k++) {
      const y = dd.y + k * 2, x = dd.x + 46 + Math.sin(k * 0.055 + i) * 13 + (fbm(i * 3, k * 0.05, 3) - 0.5) * 22;
      if (MapGeo.regionAt(x, y) !== i) { if (pts.length) break; continue; }
      pts.push([x, y]);
    }
    if (pts.length < 12) return;
    const n = pts.length, edge = (w, dx, dy, j) => {   // one closed outline, so no segment seams
      const at = (k, s) => { const t = Math.sin(Math.PI * k / (n - 1)), q = w * Math.pow(t, 0.55) * (0.82 + fbm(k * 0.16 + j, s * 5 + i, 3) * 0.4); return [pts[k][0] + s * q + dx, pts[k][1] + dy]; };
      g.beginPath(); for (let k = 0; k < n; k++) { const [x, y] = at(k, -1); k ? g.lineTo(x, y) : g.moveTo(x, y); } for (let k = n - 1; k >= 0; k--) g.lineTo(...at(k, 1)); g.closePath();
    };
    g.fillStyle = 'rgba(58,38,26,0.4)'; edge(9.5, 0, 0, 1); g.fill();
    g.fillStyle = '#a3744d'; edge(7, 0.6, 0.6, 2); g.fill();
    g.fillStyle = '#3b271b'; edge(6.6, -0.5, -0.4, 2); g.fill();
    g.fillStyle = '#0e0b0d'; edge(4.8, 0.5, 0.6, 3); g.fill();
    g.fillStyle = 'rgba(196,120,92,0.42)'; edge(1, 1.6, 0, 4); g.fill();
  },
  buildMasks() {
    const { RW, RH, own } = MapGeo;
    this.masks = RDEF.map((_, i) => {
      const c = mkCanvas(RW, RH), g = c.getContext('2d'), img = g.createImageData(RW, RH);
      for (let p = 0; p < RW * RH; p++) if (own[p] === i) { img.data[p * 4] = img.data[p * 4 + 1] = img.data[p * 4 + 2] = 255; img.data[p * 4 + 3] = 255; }
      g.putImageData(img, 0, 0);
      return c;
    });
  },
  buildCloud() {
    const c = this.cloud = mkCanvas(256, 256), g = c.getContext('2d'), img = g.createImageData(256, 256);
    const fbm = makeNoise(mulberry(77));
    for (let y = 0; y < 256; y++) for (let x = 0; x < 256; x++) {
      // tileable: blend four samples that meet at the tile edge
      const fx = x / 256, fy = y / 256;
      const n = (a, b) => fbm((x + 256 + a) / 50, (y + 256 + b) / 50);   // fades into the sample one tile to the left / above
      const v = n(0, 0) * (1 - fx) * (1 - fy) + n(-256, 0) * fx * (1 - fy) + n(0, -256) * (1 - fx) * fy + n(-256, -256) * fx * fy;
      const a = clamp((v - 0.5) * 3, 0, 1);
      const i = (y * 256 + x) * 4; img.data[i] = img.data[i + 1] = img.data[i + 2] = 0; img.data[i + 3] = a * 255;
    }
    g.putImageData(img, 0, 0);
  },
  // territory tint + borders, rebuilt when ownership changes
  // region borders as smooth vector lines: trace the raster edges between
  // two regions into chains, then relax the staircase away
  buildBorders() {
    const { RW, RH, own } = MapGeo, VW = RW + 1;
    const groups = new Map();
    const add = (ra, rb, x0, y0, x1, y1) => {
      if (ra === rb || (ra < 0 && rb < 0)) return;
      const key = Math.min(ra, rb) + ':' + Math.max(ra, rb);
      let gr = groups.get(key);
      if (!gr) groups.set(key, gr = { a: Math.min(ra, rb), b: Math.max(ra, rb), adj: new Map() });
      const u = y0 * VW + x0, v = y1 * VW + x1;
      (gr.adj.get(u) || gr.adj.set(u, []).get(u)).push(v);
      (gr.adj.get(v) || gr.adj.set(v, []).get(v)).push(u);
    };
    const at = (x, y) => (x < 0 || y < 0 || x >= RW || y >= RH) ? -1 : own[y * RW + x];
    for (let y = -1; y < RH; y++) for (let x = -1; x < RW; x++) {
      const c = at(x, y);
      if (y >= 0) add(c, at(x + 1, y), x + 1, y, x + 1, y + 1);
      if (x >= 0) add(c, at(x, y + 1), x, y + 1, x + 1, y + 1);
    }
    const S = MapGeo.RS, chains = [];
    for (const gr of groups.values()) {
      const seen = new Set(), ek = (u, v) => u < v ? u + ',' + v : v + ',' + u;
      const walk = (start) => {
        const pts = [start];
        let prev = -1, cur = start;
        for (;;) {
          const nx = (gr.adj.get(cur) || []).find((n) => n !== prev && !seen.has(ek(cur, n)));
          if (nx === undefined) break;
          seen.add(ek(cur, nx)); pts.push(nx); prev = cur; cur = nx;
          if (gr.adj.get(cur).length !== 2) break;
        }
        return pts;
      };
      // open chains start at junctions, the rest are loops
      const starts = [...gr.adj.keys()].sort((u, v) => (gr.adj.get(u).length === 2) - (gr.adj.get(v).length === 2));
      for (const st of starts) {
        while ((gr.adj.get(st) || []).some((n) => !seen.has(ek(st, n)))) {
          const ids = walk(st);
          if (ids.length < 2) break;
          let pts = ids.map((id) => [(id % VW) * S, ((id / VW) | 0) * S]);
          // relax: moving average with fixed ends, a few passes
          for (let pass = 0; pass < 6; pass++) {
            const q = pts.map((p) => p.slice());
            for (let i = 1; i < pts.length - 1; i++) {
              q[i][0] = (pts[i - 1][0] + pts[i][0] * 2 + pts[i + 1][0]) / 4;
              q[i][1] = (pts[i - 1][1] + pts[i][1] * 2 + pts[i + 1][1]) / 4;
            }
            pts = q;
          }
          // thin out
          const out = [pts[0]];
          for (let i = 1; i < pts.length - 1; i++) if (i % 2 === 0) out.push(pts[i]);
          out.push(pts[pts.length - 1]);
          chains.push({ a: gr.a, b: gr.b, pts: out });
        }
      }
    }
    this.borders = chains;
  },
  buildOwnership() {
    const s = Camp.s, key = s.regions.map((r) => r.owner || '-').join(',');
    if (key === this.ownKey) return;
    this.ownKey = key;
    if (!this.borders) this.buildBorders();
    const { RW, RH, own } = MapGeo;
    // territory: a light wash plus a glow along the inside of the border
    const K = 2, c = this.ownC = this.ownC && this.ownC.width === BOARD_W * K ? this.ownC : mkCanvas(BOARD_W * K, BOARD_H * K), g = c.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height);
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    const T = mkCanvas(BOARD_W, BOARD_H), tg = T.getContext('2d');
    for (const o of Object.keys(FACTIONS)) {
      const fill = mkCanvas(RW, RH), fg = fill.getContext('2d'), img = fg.createImageData(RW, RH), col = parseInt(FACTIONS[o].team.slice(1), 16);
      let any = false;
      for (let p = 0; p < RW * RH; p++) if (own[p] >= 0 && s.regions[own[p]].owner === o) { any = true; const i = p * 4; img.data[i] = col >> 16; img.data[i + 1] = (col >> 8) & 255; img.data[i + 2] = col & 255; img.data[i + 3] = 255; }
      if (!any) continue;
      fg.putImageData(img, 0, 0);
      tg.globalCompositeOperation = 'copy'; tg.filter = 'blur(1.2px)'; tg.drawImage(fill, 0, 0, BOARD_W, BOARD_H);
      g.globalAlpha = 0.2; g.drawImage(T, 0, 0, c.width, c.height);
      tg.globalCompositeOperation = 'destination-out'; tg.filter = 'blur(13px)'; tg.drawImage(fill, 0, 0, BOARD_W, BOARD_H); tg.filter = 'none';
      g.globalAlpha = 0.95; g.drawImage(T, 0, 0, c.width, c.height); g.globalAlpha = 1;
    }
    g.scale(K, K);
    g.lineCap = 'round'; g.lineJoin = 'round';
    const path = (pts) => {
      g.beginPath(); g.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length - 1; i++) g.quadraticCurveTo(pts[i][0], pts[i][1], (pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2);
      g.lineTo(pts[pts.length - 1][0], pts[pts.length - 1][1]);
    };
    const col = (o, a) => { const n = parseInt(FACTIONS[o].team.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`; };
    for (const ch of this.borders) {
      const oa = ch.a >= 0 ? s.regions[ch.a].owner : null, ob = s.regions[ch.b].owner;
      path(ch.pts);
      if (ch.a < 0) {
        // plateau rim: only owned land gets a coloured edge
        if (ob) { g.strokeStyle = col(ob, 0.9); g.lineWidth = 2; g.stroke(); }
        continue;
      }
      g.strokeStyle = oa && oa === ob ? 'rgba(22,14,9,0.4)' : 'rgba(18,11,7,0.72)'; g.lineWidth = oa && oa === ob ? 1.8 : 3.4; g.stroke();
      if (oa && oa === ob) { /* inner border: the dark line is enough */ }
      else if (oa || ob) {
        if (oa && ob) { g.strokeStyle = col(oa, 0.95); g.lineWidth = 3; g.stroke(); g.strokeStyle = col(ob, 0.95); g.lineWidth = 1.3; g.stroke(); }
        else { g.strokeStyle = col(oa || ob, 0.9); g.lineWidth = 1.8; g.stroke(); }
      } else { g.strokeStyle = 'rgba(236,208,170,0.3)'; g.lineWidth = 0.9; g.stroke(); }
    }
  },

  layout(w, h, panelW) {
    const aw = w - panelW, s = Math.min(aw / BOARD_W, h / (BOARD_H + CLIFF)) * 0.99;
    this.view = { s, ox: (aw - BOARD_W * s) / 2, oy: (h - (BOARD_H + CLIFF) * s) / 2 };
  },
  toBoard(mx, my) { const v = this.view; return [(mx - v.ox) / v.s, (my - v.oy) / v.s]; },
  pick(mx, my) { const [x, y] = this.toBoard(mx, my); return MapGeo.regionAt(x, y); },

  // a point on the track between two neighbouring regions; straight if there is none
  linkPt(i, j, t) {
    const a = RDEF[i], b = RDEF[j], m = (this.links || {})[Math.min(i, j) + ':' + Math.max(i, j)];
    if (!m) return [lerp(a.x, b.x, t), lerp(a.y, b.y, t)];
    const u = 1 - t;
    return [u * u * a.x + 2 * u * t * m[0] + t * t * b.x, u * u * a.y + 2 * u * t * m[1] + t * t * b.y];
  },
  // army screen position (animated)
  armyPos(a) {
    const an = this.anims.find((q) => q.a === a);
    const d = RDEF[a.r];
    if (an) {
      const k = clamp(an.t / an.dur, 0, 1), e = k * k * (3 - 2 * k);
      const [x, y] = this.linkPt(an.from, an.to, e); return [x, y + 30];
    }
    return [d.x, d.y + 30];
  },
  animate(a, from, to, dur = 0.55) { this.anims.push({ a, from, to, t: 0, dur }); },
  ping(r, color) { this.pings.push({ r, color, t: 0 }); },
  convoy(routes) { routes.forEach((p, k) => this.convoys.push({ p, t: -k * 0.25, speed: 2.4 / Math.max(1, p.length - 1) })); },
  busy() { return this.anims.length > 0 || this.convoys.length > 0; },

  update(dt) {
    for (const a of this.anims) a.t += dt;
    this.anims = this.anims.filter((a) => a.t < a.dur);
    for (const c of this.convoys) c.t += dt * c.speed;
    this.convoys = this.convoys.filter((c) => c.t < 1);
    for (const p of this.pings) p.t += dt;
    this.pings = this.pings.filter((p) => p.t < 2.2);
    for (const q of this.dust) { q.x += q.v * dt * 3; if (q.x > 1.05) { q.x = -0.05; q.y = Math.random(); } }
  },

  draw(ctx, w, h, time, ui) {
    const s = Camp.s, v = this.view;
    this.buildOwnership();
    if (!this.scene || this.scene.width !== w || this.scene.height !== h) this.scene = mkCanvas(w, h);
    const g = this.scene.getContext('2d');
    // backdrop: the canyon floor far below, out of the light
    if (!this.floor || this.floor.width !== w || this.floor.height !== h) {
      const f = this.floor = mkCanvas(w, h), fg = f.getContext('2d'), k = DPR;
      const bg = fg.createRadialGradient(w * 0.36, h * 0.4, 50, w * 0.4, h * 0.5, Math.max(w, h) * 0.75);
      bg.addColorStop(0, '#3a281d'); bg.addColorStop(0.6, '#20150f'); bg.addColorStop(1, '#0d0807');
      fg.fillStyle = bg; fg.fillRect(0, 0, w, h);
      Art.roughen(fg, 0, 0, w, h, 2.6 * k, 0.4); Art.roughen(fg, 0, 0, w, h, 0.8 * k, 0.32);
    }
    // Ground and structures only change with ownership or window size: both are kept as
    // ready-made pictures, so a frame draws just what moves.
    const sup2 = { survivors: Camp.supplied('survivors'), evolved: Camp.supplied('evolved') };
    const view = [w, h, v.s, v.ox, v.oy].join(), state = s.regions.map((r, i) => (r.owner || '-') + (sup2[r.owner] && !sup2[r.owner].has(i) ? '!' : '')).join();
    const layer = (name, key, paint) => {
      const L = this.layers || (this.layers = {}); let q = L[name];
      if (!q || q.key !== key || q.t !== this.terrain) {
        const c = q && q.c.width === w && q.c.height === h ? q.c : mkCanvas(w, h), lg = c.getContext('2d');
        lg.setTransform(1, 0, 0, 1, 0, 0); lg.clearRect(0, 0, w, h);
        lg.save(); paint(lg); lg.restore(); q = L[name] = { key, c, t: this.terrain };
      }
      return q.c;
    };
    const main = g;
    g.drawImage(layer('ground', view + state, (g) => {
    g.drawImage(this.floor, 0, 0);
    g.translate(v.ox, v.oy); g.scale(v.s, v.s);
    // the plateau throws a long shadow to the east
    const BH = BOARD_H + CLIFF;
    if (!this.shade) { const c = this.shade = mkCanvas(BOARD_W / 4, BH / 4), q = c.getContext('2d'); q.drawImage(this.terrain, 0, 0, c.width, c.height); q.globalCompositeOperation = 'source-in'; q.fillStyle = '#050302'; q.fillRect(0, 0, c.width, c.height); const b = mkCanvas(c.width + 40, c.height + 40), bq = b.getContext('2d'); bq.filter = 'blur(7px)'; bq.drawImage(c, 20, 20); this.shade = b; }
    g.globalAlpha = 0.72; g.drawImage(this.shade, -80 + 26, -80 + 30, BOARD_W + 160, BH + 160); g.globalAlpha = 1;
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    g.drawImage(this.terrain, 0, 0, BOARD_W, BH);
    g.drawImage(this.ownC, 0, 0, BOARD_W, BOARD_H);
    }), 0, 0);
    g.save(); g.translate(v.ox, v.oy); g.scale(v.s, v.s);
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';

    // reachable / hover highlights
    const sel = ui.selArmy;
    const pulse = 0.5 + 0.5 * Math.sin(time * 5);
    const tint = (r, col, a, blend = 'lighter') => {
      const m = this.masks[r], t = this.tmpMask || (this.tmpMask = mkCanvas(MapGeo.RW, MapGeo.RH)), tg = t.getContext('2d');
      tg.globalCompositeOperation = 'copy'; tg.drawImage(m, 0, 0);
      tg.globalCompositeOperation = 'source-in'; tg.fillStyle = col; tg.fillRect(0, 0, t.width, t.height);
      g.globalAlpha = a; g.globalCompositeOperation = blend; g.drawImage(t, 0, 0, BOARD_W, BOARD_H);
      g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    };
    if (sel && !sel.moved) {
      for (const to of MapGeo.adj[sel.r]) {
        const it = Camp.intent(sel, to);
        if (!it) continue;
        tint(to, it.kind === 'battle' ? '#ff3020' : '#ffd080', (it.kind === 'battle' ? 0.22 : 0.12) + pulse * 0.1);
      }
    }
    // ground where one of your armies is done for this turn lies greyed out
    if (ui.mode === 'map') for (const a of s.armies) if (a.side === s.player && (a.moved || s.regions[a.r].storm > 0)) tint(a.r, '#201d1b', 0.62, 'source-over');
    if (this.hover >= 0) tint(this.hover, '#ffffff', 0.08);
    // storms: brown haze over the region
    s.regions.forEach((r, i) => { if (r.storm > 0) tint(i, '#7a5a30', 0.25 + 0.1 * Math.sin(time * 2 + i)); });

    // pipelines: steel along the tracks, oil pulsing toward the capital
    for (const side of ['survivors', 'evolved']) {
      const sup = Camp.supplied(side), done = new Set();
      g.lineCap = 'round'; g.lineJoin = 'round';
      s.regions.forEach((r, i) => {
        if (r.owner !== side || RDEF[i].type !== 'field' || !sup.has(i)) return;
        const p = Camp.route(side, i);
        if (!p) return;
        for (let j = 0; j < p.length - 1; j++) {
          const key = p[j] + '>' + p[j + 1];
          if (done.has(key)) continue;
          done.add(key);
          const line = (col, lw, dy = 0) => { g.strokeStyle = col; g.lineWidth = lw; g.beginPath(); for (let q = 0; q <= 16; q++) { const [x, y] = this.linkPt(p[j], p[j + 1], q / 16); q ? g.lineTo(x, y + dy) : g.moveTo(x, y + dy); } g.stroke(); };
          line('rgba(14,8,5,0.5)', 5.5, 3); line('#2a211c', 5.4); line('#8d7f72', 3.2); line('rgba(255,236,210,0.5)', 0.9, -0.9);
          g.setLineDash([7, 21]); g.lineDashOffset = -time * 34; line(FACTIONS[side].ui, 2.6); g.setLineDash([]);
        }
      });
    }

    // structures: capitals, derricks, towns, two animation frames; the names lie on top of them
    const fr = Math.floor(time * 4) % 2, px = DPR / v.s;
    const top = layer('top' + fr, view + state, (g) => {
    g.translate(v.ox, v.oy); g.scale(v.s, v.s);
    s.regions.forEach((r, i) => {
      const d = RDEF[i], fac = r.owner || 'survivors';
      const role = d.type === 'capital' ? 'hq' : d.type === 'field' ? 'derrick' : d.type === 'town' ? 'factory' : null;
      if (!role) return;
      const sc = d.type === 'capital' ? 0.62 : 0.48;
      Sprites.draw(g, 'building', role, fac === 'series9' ? 'series9' : fac, 0, fr, d.x - (d.type === 'capital' ? 0 : 26), d.y - 6, sc, r.owner ? null : 'neutral');
    });
    // labels: set in screen pixels, always light on a dark halo; ownership is the coloured bar
    const sp = (n) => { if (g.letterSpacing !== undefined) g.letterSpacing = n + 'px'; };
    g.lineJoin = 'round';
    // a small board (a phone) has smaller names, a very small one only the places that matter
    const cs = v.s / DPR, fs = clamp(cs / 0.5, 0.74, 1), tight = cs < 0.3;
    const halo = (txt, x, y, col) => { g.strokeStyle = 'rgba(18,11,7,0.78)'; g.lineWidth = 3.4 * px; g.strokeText(txt, x, y); g.fillStyle = col; g.fillText(txt, x, y); };
    s.regions.forEach((r, i) => {
      const d = RDEF[i], cap = d.type === 'capital', val = RVALUE[d.type];
      if (tight && d.type === 'waste' && !r.owner) return;
      const size = (cap ? 19 : 15) * fs * px, y = d.y - (cap ? 68 : d.type === 'waste' ? 30 : 58);
      g.textAlign = 'center'; g.font = `${cap ? 700 : 600} ${size}px ${FONT_HD}`; sp(0.5 * px);
      // name, then what it pays, on one line
      const sup = !val || !r.owner || !FACTIONS[r.owner].capital || Camp.supplied(r.owner).has(i), pay = val ? (!sup ? 'Cut off' : tight ? '' : '+' + val) : '';
      const nw = g.measureText(d.name).width, tw = nw + (pay ? 6 * px + g.measureText(pay).width : 0);
      g.textAlign = 'left';
      const lx = clamp(d.x - tw / 2, 5 * px - v.ox / v.s, (w - v.ox) / v.s - tw - 5 * px);   // never over the edge
      halo(d.name, lx, y, r.owner || val ? '#fff3e2' : 'rgba(244,226,202,0.78)');
      if (pay) halo(pay, lx + nw + 6 * px, y, sup ? '#ffcf7a' : '#ff7a5c');
      if (r.owner) { g.fillStyle = 'rgba(18,11,7,0.78)'; g.fillRect(lx - px, y + 3.2 * px, tw + 2 * px, 4 * px); g.fillStyle = FACTIONS[r.owner].ui; g.fillRect(lx, y + 4.2 * px, tw, 2 * px); }
      sp(0);
    });

    });
    main.save(); main.setTransform(1, 0, 0, 1, 0, 0); main.drawImage(top, 0, 0); main.restore();
    // supply caches
    s.regions.forEach((r, i) => {
      if (!r.cache) return;
      const d = RDEF[i], y = d.y - 30 + Math.sin(time * 3 + i) * 3;
      g.fillStyle = 'rgba(255,200,80,0.25)'; g.beginPath(); g.arc(d.x + 40, y, 16 + pulse * 4, 0, TAU); g.fill();
      g.fillStyle = '#6b4a22'; g.fillRect(d.x + 32, y - 7, 16, 14);
      g.strokeStyle = '#ffcf6a'; g.lineWidth = 1.5; g.strokeRect(d.x + 32, y - 7, 16, 14);
      g.beginPath(); g.moveTo(d.x + 40, y - 7); g.lineTo(d.x + 40, y + 7); g.stroke();
    });

    // armies
    const armies = s.armies.slice().sort((a, b) => this.armyPos(a)[1] - this.armyPos(b)[1]);
    for (const a of armies) this.drawArmy(g, a, time, a === sel);

    // convoys: tankers running down the pipeline to the capital
    for (const c of this.convoys) {
      if (c.t < 0) continue;
      const segs = c.p.length - 1, f = c.t * segs, k = Math.min(segs - 1, Math.floor(f)), e = f - k;
      const [x, y] = this.linkPt(c.p[k], c.p[k + 1], e), [x2, y2] = this.linkPt(c.p[k], c.p[k + 1], Math.min(1, e + 0.03));
      const side = s.regions[c.p[0]].owner;
      g.fillStyle = rgba(FACTIONS[side].ui, 0.35); g.beginPath(); g.ellipse(x, y + 6, 26, 12, 0, 0, TAU); g.fill();
      Sprites.draw(g, 'unit', 'buggy', side, Sprites.dirFromAngle(Math.atan2(y2 - y, x2 - x || 0.01)), 0, x, y + 6, 0.62);
    }
    // pings
    for (const p of this.pings) {
      const d = RDEF[p.r], k = p.t / 2.2;
      g.strokeStyle = rgba(p.color, 1 - k); g.lineWidth = 3;
      g.beginPath(); g.arc(d.x, d.y, 20 + k * 90, 0, TAU); g.stroke();
    }
    g.restore();

    // cloud shadows drifting across
    g.save();
    g.globalAlpha = 0.22; g.globalCompositeOperation = 'multiply';
    const pat = g.createPattern(this.cloud, 'repeat');
    const cs = 4 * v.s, off = (time * 6) % (256 * cs);
    g.translate(-off, -off * 0.4); g.scale(cs, cs);
    g.fillStyle = pat; g.fillRect(0, 0, (w + 600) / cs, (h + 600) / cs);
    g.restore();
    // warm evening light from the west, cold shade in the east
    const lg = g.createLinearGradient(0, 0, w, h);
    lg.addColorStop(0, 'rgba(255,150,70,0.13)'); lg.addColorStop(0.6, 'rgba(0,0,0,0)'); lg.addColorStop(1, 'rgba(20,30,60,0.22)');
    g.fillStyle = lg; g.fillRect(0, 0, w, h);

    ctx.drawImage(this.scene, 0, 0);
    // drifting dust
    for (const q of this.dust) { ctx.fillStyle = `rgba(255,220,170,${q.a * 0.5})`; ctx.fillRect(q.x * w, q.y * h, q.s, q.s); }
    // vignette
    const vg = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.75);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.42)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, w, h);
  },

  drawArmy(g, a, time, selected) {
    const [x, y] = this.armyPos(a), fac = a.side;
    const moving = this.anims.some((q) => q.a === a);
    const mine = a.side === Camp.s.player, spent = mine && (a.moved || Camp.s.regions[a.r].storm > 0), px = DPR / this.view.s * clamp(this.view.s / DPR / 0.5, 0.78, 1);
    const col = spent ? '#9a948c' : FACTIONS[fac].ui;
    // the squad stands in a ring of its colour, big enough to be read as men and machines
    const rx = 54, ry = 21, cy = y + 16;
    const gr = g.createRadialGradient(0, 0, 4, 0, 0, rx); gr.addColorStop(0, rgba(col, 0.3)); gr.addColorStop(0.75, rgba(col, 0.2)); gr.addColorStop(1, rgba(col, 0.36));
    g.save(); g.translate(x, cy); g.scale(1, ry / rx);
    g.fillStyle = 'rgba(20,11,6,0.45)'; g.beginPath(); g.arc(0, 0, rx + 3, 0, TAU); g.fill();
    g.fillStyle = gr; g.beginPath(); g.arc(0, 0, rx, 0, TAU); g.fill(); g.restore();
    g.strokeStyle = spent ? rgba(col, 0.4) : col; g.lineWidth = 2.4; g.beginPath(); g.ellipse(x, cy, rx, ry, 0, 0, TAU); g.stroke();
    if (selected) { const k = Math.sin(time * 5) * 2.5; g.strokeStyle = '#fff3dc'; g.lineWidth = 2.6; g.beginPath(); g.ellipse(x, cy, rx + 7 + k, ry + 4 + k * 0.45, 0, 0, TAU); g.stroke(); }
    const f = fac !== 'evolved' ? 1 : -1;   // the Survivors come from the west
    const dir = Sprites.dirFromAngle(f > 0 ? 0.35 : Math.PI - 0.35);
    const fr = moving ? 1 + Math.floor(time * 10) % 4 : 0;
    if (spent) g.globalAlpha = 0.72;
    if (a.art) Sprites.draw(g, 'unit', 'artillery', fac, dir, 0, x - (a.veh ? 20 : 8) * f, cy - 6, 1.05);
    if (a.veh) Sprites.draw(g, 'unit', 'bike', fac, dir, moving ? Math.floor(time * 8) % 4 : 0, x + 25 * f, cy + 1, 1.25);
    if (a.inf) {
      Sprites.draw(g, 'unit', 'trooper', fac, dir, fr, x - (a.veh || a.art ? 10 : 6) * f, cy + 9, 1.4);
      if (a.inf > 7 || !a.veh) Sprites.draw(g, 'unit', 'trooper', fac, dir, moving ? 1 + (fr + 1) % 4 : 0, x + 9 * f, cy + 13, 1.4);
    }
    g.globalAlpha = 1;
    // strength plate: a pictogram and a number per arm
    const parts = TYPES.filter((t) => a[t] > 0), size = 14 * px;
    g.font = `700 ${size}px ${FONT_HD}`; g.textAlign = 'left';
    const ic = 11 * px, gap = 3 * px, sep = 8 * px, ws = parts.map((t) => ic + gap + g.measureText(a[t]).width);
    const tw = ws.reduce((q, n) => q + n, 0) + sep * (parts.length - 1) + 14 * px, ph = 19 * px, x0 = x - tw / 2, y0 = cy + ry + 2;
    g.fillStyle = 'rgba(16,11,8,0.92)'; g.fillRect(x0, y0, tw, ph); g.fillStyle = spent ? rgba(col, 0.45) : col; g.fillRect(x0, y0, tw, 2 * px);
    let cx = x0 + 7 * px;
    if (spent) { const dw = g.measureText('DONE').width + 10 * px; g.fillStyle = '#d8d2ca'; g.fillRect(x0 + tw, y0, dw, ph); g.fillStyle = '#17110d'; g.fillText('DONE', x0 + tw + 5 * px, y0 + 15.4 * px); }
    parts.forEach((t, i) => {
      this.icon(g, t, cx, y0 + 5 * px, ic, rgba(col, spent ? 0.5 : 0.95));
      g.fillStyle = spent ? 'rgba(248,238,224,0.55)' : '#f8eee0'; g.fillText(a[t], cx + ic + gap, y0 + 15.4 * px); cx += ws[i] + sep;
    });
  },
  // pictograms on a 12-unit grid: helmet and shoulders, wheel, shell
  icon(g, t, x, y, s, col) {
    g.save(); g.translate(x, y); g.scale(s / 12, s / 12); g.fillStyle = g.strokeStyle = col;
    g.beginPath();
    if (t === 'inf') { g.arc(6, 4.2, 3.4, Math.PI, 0); g.lineTo(10.6, 4.2); g.lineTo(10.6, 5.6); g.lineTo(1.4, 5.6); g.lineTo(1.4, 4.2); g.closePath(); g.fill(); g.beginPath(); g.moveTo(1, 12); g.quadraticCurveTo(1.2, 7, 6, 7); g.quadraticCurveTo(10.8, 7, 11, 12); g.fill(); }
    else if (t === 'veh') { g.lineWidth = 2.4; g.arc(6, 6.4, 4.4, 0, TAU); g.stroke(); g.beginPath(); g.arc(6, 6.4, 1.5, 0, TAU); g.fill(); }
    else { g.moveTo(3, 12); g.lineTo(3, 5.6); g.quadraticCurveTo(3.4, 2, 6, 0); g.quadraticCurveTo(8.6, 2, 9, 5.6); g.lineTo(9, 12); g.closePath(); g.fill(); g.fillStyle = '#100b08'; g.fillRect(2.6, 8.4, 6.8, 1.1); }
    g.restore();
  }
};
