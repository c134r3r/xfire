'use strict';
// ============================================================
// DUSTLINE - strategic map view: a lit diorama of the wasteland,
// faction-tinted territory, pipelines, armies, convoys
// ============================================================
const MapView = {
  terrain: null, ownC: null, ownKey: '', masks: [], scene: null, blurC: null, cloud: null,
  view: { s: 1, ox: 0, oy: 0 },
  hover: -1, sel: null, anims: [], convoys: [], pings: [], dust: [],

  init() {
    this.buildTerrain();
    this.buildMasks();
    this.ownKey = ''; this.borders = null;   // both belong to the seed's raster: rebuild per campaign
    this.anims = []; this.convoys = []; this.pings = []; this.hover = -1;
    if (!this.cloud) this.buildCloud();
    if (!this.dust.length) for (let i = 0; i < 70; i++) this.dust.push({ x: Math.random(), y: Math.random(), v: rand(0.004, 0.014), s: rand(0.6, 2.2), a: rand(0.1, 0.4) });
  },

  // ---- static board: sand, cracked flats, canyons, oil seeps, roads, channels ----
  buildTerrain() {
    const W = BOARD_W, H = BOARD_H, c = this.terrain = mkCanvas(W * 2, H * 2), g = c.getContext('2d');
    g.scale(2, 2);   // kept at twice board resolution for sharp roads and labels
    // the noise field is computed at half resolution, then scaled up
    const HW = W / 2, HH = H / 2, half = mkCanvas(HW, HH), hg = half.getContext('2d');
    const fbm = MapGeo.noise, img = hg.createImageData(HW, HH), d = img.data;
    const { RW } = MapGeo;
    const RS = MapGeo.RS, own = (x, y) => MapGeo.own[(Math.min(MapGeo.RH - 1, Math.max(0, (y / RS) | 0))) * RW + Math.min(RW - 1, Math.max(0, (x / RS) | 0))];
    // distance-to-void approximation for cliff shading
    for (let hy = 0; hy < HH; hy++) for (let hx = 0; hx < HW; hx++) {
      const x = hx * 2, y = hy * 2, i = (hy * HW + hx) * 4;
      const n = fbm(x / 260, y / 260, 4), m = fbm(x / 38 + 7, y / 38 + 3, 3), r = Math.abs(fbm(x / 120 + 30, y / 120, 3) - 0.5);
      let R, G, B;
      if (own(x, y) < 0) {
        // canyons around the playable plateau
        const depth = fbm(x / 60 + 90, y / 60, 3);
        R = 26 + depth * 30; G = 18 + depth * 20; B = 16 + depth * 14;
        const up = own(x, y - 6) >= 0 ? 1 : 0;
        if (up) { R += 40; G += 26; B += 16; }
      } else {
        const t = n * 0.7 + m * 0.3;
        R = 150 + t * 70; G = 112 + t * 52; B = 74 + t * 34;
        // dry washes
        if (r < 0.025) { const k = 1 - r / 0.025; R -= 34 * k; G -= 28 * k; B -= 20 * k; }
        // salt crust and scorched patches
        const sc = fbm(x / 70 + 200, y / 70, 3);
        if (sc > 0.66) { const k = (sc - 0.66) * 3; R += 30 * k; G += 28 * k; B += 24 * k; }
        if (sc < 0.3) { const k = (0.3 - sc) * 2.6; R -= 60 * k; G -= 50 * k; B -= 40 * k; }
        // shading from a low sun in the west
        const sh = (fbm((x + 3) / 260, y / 260, 4) - n) * 900;
        R += sh; G += sh * 0.85; B += sh * 0.7;
        // cliff lip toward the canyon
        if (own(x, y + 5) < 0) { R -= 50; G -= 42; B -= 34; }
      }
      const gr = (Math.random() - 0.5) * 10;
      d[i] = clamp(R + gr, 0, 255); d[i + 1] = clamp(G + gr, 0, 255); d[i + 2] = clamp(B + gr, 0, 255); d[i + 3] = 255;
    }
    hg.putImageData(img, 0, 0);
    g.imageSmoothingEnabled = true; g.drawImage(half, 0, 0, W, H);
    // dirt roads between neighbouring regions
    g.save();
    g.lineCap = 'round';
    RDEF.forEach((a, i) => MapGeo.adj[i].forEach((j) => {
      if (j < i) return;
      const b = RDEF[j], mx = (a.x + b.x) / 2 + (fbm(i, j) - 0.5) * 80, my = (a.y + b.y) / 2 + (fbm(j, i) - 0.5) * 80;
      g.strokeStyle = 'rgba(60,38,22,0.2)'; g.lineWidth = 5;
      g.beginPath(); g.moveTo(a.x, a.y); g.quadraticCurveTo(mx, my, b.x, b.y); g.stroke();
      g.strokeStyle = 'rgba(210,170,120,0.14)'; g.lineWidth = 1.5; g.setLineDash([6, 9]);
      g.stroke(); g.setLineDash([]);
    }));
    // oil channels through river regions: banks, a dark oil body, a sheen
    RDEF.forEach((dd, i) => {
      if (!dd.river) return;
      const pts = [];
      for (let k = -14; k <= 14; k++) {
        const y = dd.y + k * 8, x = dd.x + 22 + Math.sin(k * 0.22 + i) * 10 + (fbm(i * 3, k * 0.15) - 0.5) * 12;
        if (MapGeo.regionAt(x, y) !== i) { if (pts.length) break; continue; }
        pts.push([x, y]);
      }
      if (pts.length < 3) return;
      g.lineCap = 'round'; g.lineJoin = 'round';
      // tapering: draw the bed in segments of falling width toward the ends
      // Catmull-Rom densify into a smooth polyline
      const sm = [];
      for (let k = 0; k < pts.length - 1; k++) {
        const p0 = pts[Math.max(0, k - 1)], p1 = pts[k], p2 = pts[k + 1], p3 = pts[Math.min(pts.length - 1, k + 2)];
        for (let u = 0; u < 1; u += 0.2) {
          const u2 = u * u, u3 = u2 * u;
          sm.push([0, 1].map((j) => 0.5 * (2 * p1[j] + (-p0[j] + p2[j]) * u + (2 * p0[j] - 5 * p1[j] + 4 * p2[j] - p3[j]) * u2 + (-p0[j] + 3 * p1[j] - 3 * p2[j] + p3[j]) * u3)));
        }
      }
      sm.push(pts[pts.length - 1]);
      // drawn on its own layer, then laid into the ground semi-transparent
      const L = this.chanL || (this.chanL = mkCanvas(BOARD_W * 2, BOARD_H * 2)), lg = L.getContext('2d');
      lg.setTransform(2, 0, 0, 2, 0, 0); lg.clearRect(0, 0, BOARD_W, BOARD_H); lg.lineCap = 'round';
      const n = sm.length, seg = (w, style, dx = 0, dy = 0) => {
        const g = lg;
        g.strokeStyle = style;
        for (let k = 0; k < n - 1; k++) {
          const t = Math.sin(Math.PI * (k + 0.5) / (n - 1));
          g.lineWidth = w * (0.3 + 0.7 * Math.sqrt(t));
          g.beginPath(); g.moveTo(sm[k][0] + dx, sm[k][1] + dy); g.lineTo(sm[k + 1][0] + dx, sm[k + 1][1] + dy); g.stroke();
        }
      };
      seg(10, 'rgb(112,80,54)');            // damp banks
      seg(6.5, 'rgb(64,44,30)', 0, 0.8);    // cut
      seg(4.2, 'rgb(22,16,16)');            // oil
      seg(2.2, 'rgb(40,32,40)');
      seg(0.7, 'rgb(150,132,150)', -0.6, -0.7);  // sheen
      g.save(); g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 0.8; g.drawImage(L, 0, 0); g.restore();
    });
    // oil seeps around the fields
    RDEF.forEach((dd) => {
      if (dd.type !== 'field') return;
      for (let k = 0; k < 6; k++) {
        const x = dd.x + rand(-55, 55), y = dd.y + rand(-30, 40), rr = rand(4, 10);
        const gr = g.createRadialGradient(x, y, 0, x, y, rr);
        gr.addColorStop(0, 'rgba(8,6,6,0.85)'); gr.addColorStop(0.7, 'rgba(20,14,12,0.55)'); gr.addColorStop(1, 'rgba(20,14,12,0)');
        g.fillStyle = gr; g.beginPath(); g.ellipse(x, y, rr * 1.4, rr, 0, 0, TAU); g.fill();
      }
    });
    // craters
    for (let k = 0; k < 140; k++) {
      const x = rand(0, W), y = rand(0, H);
      if (MapGeo.regionAt(x, y) < 0) continue;
      const rr = rand(3, 11);
      g.fillStyle = 'rgba(40,26,16,0.35)'; g.beginPath(); g.ellipse(x, y, rr, rr * 0.7, 0, 0, TAU); g.fill();
      g.fillStyle = 'rgba(230,200,150,0.18)'; g.beginPath(); g.ellipse(x + 1, y + rr * 0.5, rr, rr * 0.3, 0, 0, Math.PI); g.fill();
    }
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
      // tileable: blend four samples
      const fx = x / 256, fy = y / 256;
      const v = fbm(x / 50, y / 50) * (1 - fx) * (1 - fy) + fbm((x + 256) / 50, y / 50) * fx * (1 - fy) + fbm(x / 50, (y + 256) / 50) * (1 - fx) * fy + fbm((x + 256) / 50, (y + 256) / 50) * fx * fy;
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
    // soft territory tint at raster resolution
    const fill = this.ownFill || (this.ownFill = mkCanvas(RW, RH)), fg = fill.getContext('2d'), img = fg.createImageData(RW, RH);
    for (let p = 0; p < RW * RH; p++) {
      const r = own[p];
      if (r < 0) continue;
      const o = s.regions[r].owner;
      if (!o) continue;
      const n = parseInt(FACTIONS[o].team.slice(1), 16), i = p * 4;
      img.data[i] = n >> 16; img.data[i + 1] = (n >> 8) & 255; img.data[i + 2] = n & 255; img.data[i + 3] = 62;
    }
    fg.putImageData(img, 0, 0);
    // composite at twice board resolution with vector borders on top
    const K = 2, c = this.ownC = this.ownC && this.ownC.width === BOARD_W * K ? this.ownC : mkCanvas(BOARD_W * K, BOARD_H * K), g = c.getContext('2d');
    g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, c.width, c.height);
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    g.filter = 'blur(1.5px)'; g.drawImage(fill, 0, 0, c.width, c.height); g.filter = 'none';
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
        if (ob) { g.strokeStyle = col(ob, 0.85); g.lineWidth = 1.6; g.stroke(); }
        continue;
      }
      g.strokeStyle = 'rgba(22,14,9,0.5)'; g.lineWidth = 2.4; g.stroke();
      if (oa && oa === ob) { g.strokeStyle = col(oa, 0.35); g.lineWidth = 1; g.stroke(); }
      else if (oa || ob) {
        if (oa && ob) { g.strokeStyle = col(oa, 0.95); g.lineWidth = 3; g.stroke(); g.strokeStyle = col(ob, 0.95); g.lineWidth = 1.3; g.stroke(); }
        else { g.strokeStyle = col(oa || ob, 0.9); g.lineWidth = 1.8; g.stroke(); }
      } else { g.strokeStyle = 'rgba(230,200,160,0.16)'; g.lineWidth = 0.8; g.stroke(); }
    }
  },

  layout(w, h, panelW) {
    const aw = w - panelW, s = Math.min(aw / BOARD_W, h / BOARD_H) * 0.96;
    this.view = { s, ox: (aw - BOARD_W * s) / 2, oy: (h - BOARD_H * s) / 2 };
  },
  toBoard(mx, my) { const v = this.view; return [(mx - v.ox) / v.s, (my - v.oy) / v.s]; },
  pick(mx, my) { const [x, y] = this.toBoard(mx, my); return MapGeo.regionAt(x, y); },

  // army screen position (animated)
  armyPos(a) {
    const an = this.anims.find((q) => q.a === a);
    const d = RDEF[a.r];
    if (an) {
      const f = RDEF[an.from], t = RDEF[an.to], k = clamp(an.t / an.dur, 0, 1), e = k * k * (3 - 2 * k);
      return [lerp(f.x, t.x, e), lerp(f.y + 30, t.y + 30, e) - Math.sin(k * Math.PI) * 8];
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
    if (!this.scene || this.scene.width !== w || this.scene.height !== h) { this.scene = mkCanvas(w, h); this.blurC = mkCanvas(Math.ceil(w / 3), Math.ceil(h / 3)); }
    const g = this.scene.getContext('2d');
    // backdrop: dark canyon floor beyond the board
    const bg = g.createRadialGradient(w * 0.42, h * 0.45, 50, w * 0.42, h * 0.5, Math.max(w, h) * 0.8);
    bg.addColorStop(0, '#2a1c14'); bg.addColorStop(1, '#0b0706');
    g.fillStyle = bg; g.fillRect(0, 0, w, h);

    g.save();
    g.translate(v.ox, v.oy); g.scale(v.s, v.s);
    // drop shadow of the plateau
    g.save(); g.shadowColor = 'rgba(0,0,0,0.7)'; g.shadowBlur = 40 * v.s; g.shadowOffsetY = 18 * v.s;
    g.drawImage(this.terrain, 0, 0, BOARD_W, BOARD_H); g.restore();
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    g.drawImage(this.ownC, 0, 0, BOARD_W, BOARD_H);

    // reachable / hover highlights
    const sel = ui.selArmy;
    const pulse = 0.5 + 0.5 * Math.sin(time * 5);
    const tint = (r, col, a) => {
      const m = this.masks[r], t = this.tmpMask || (this.tmpMask = mkCanvas(MapGeo.RW, MapGeo.RH)), tg = t.getContext('2d');
      tg.globalCompositeOperation = 'copy'; tg.drawImage(m, 0, 0);
      tg.globalCompositeOperation = 'source-in'; tg.fillStyle = col; tg.fillRect(0, 0, t.width, t.height);
      g.globalAlpha = a; g.globalCompositeOperation = 'lighter'; g.drawImage(t, 0, 0, BOARD_W, BOARD_H);
      g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    };
    if (sel && !sel.moved) {
      for (const to of MapGeo.adj[sel.r]) {
        const it = Camp.intent(sel, to);
        if (!it) continue;
        tint(to, it.kind === 'battle' ? '#ff3020' : '#ffd080', (it.kind === 'battle' ? 0.22 : 0.12) + pulse * 0.1);
      }
    }
    if (this.hover >= 0) tint(this.hover, '#ffffff', 0.08);
    // storms: brown haze over the region
    s.regions.forEach((r, i) => { if (r.storm > 0) tint(i, '#7a5a30', 0.25 + 0.1 * Math.sin(time * 2 + i)); });

    // pipelines: supplied fields glow along their route to the capital
    for (const side of ['survivors', 'evolved']) {
      const sup = Camp.supplied(side);
      g.lineCap = 'round'; g.lineJoin = 'round';
      s.regions.forEach((r, i) => {
        if (r.owner !== side || RDEF[i].type !== 'field') return;
        const p = sup.has(i) ? Camp.route(side, i) : null;
        if (p) {
          g.strokeStyle = rgba(FACTIONS[side].ui, 0.28); g.lineWidth = 4; g.setLineDash([14, 8]); g.lineDashOffset = -time * 30;
          g.beginPath(); p.forEach((k, j) => j ? g.lineTo(RDEF[k].x, RDEF[k].y) : g.moveTo(RDEF[k].x, RDEF[k].y)); g.stroke(); g.setLineDash([]);
        }
      });
    }

    // structures: capitals, derricks, towns
    s.regions.forEach((r, i) => {
      const d = RDEF[i], fac = r.owner || 'survivors';
      const role = d.type === 'capital' ? 'hq' : d.type === 'field' ? 'derrick' : d.type === 'town' ? 'factory' : null;
      if (!role) return;
      const sc = d.type === 'capital' ? 0.42 : 0.34;
      if (!r.owner) g.filter = 'grayscale(0.85) brightness(0.8)';
      const fr = Math.floor(time * 4) % 2;
      Sprites.draw(g, 'building', role, fac === 'series9' ? 'series9' : fac, 0, fr, d.x - 34, d.y - 8, sc);
      g.filter = 'none';
    });
    // supply caches
    s.regions.forEach((r, i) => {
      if (!r.cache) return;
      const d = RDEF[i], y = d.y - 30 + Math.sin(time * 3 + i) * 3;
      g.fillStyle = 'rgba(255,200,80,0.25)'; g.beginPath(); g.arc(d.x + 40, y, 16 + pulse * 4, 0, TAU); g.fill();
      g.fillStyle = '#6b4a22'; g.fillRect(d.x + 32, y - 7, 16, 14);
      g.strokeStyle = '#ffcf6a'; g.lineWidth = 1.5; g.strokeRect(d.x + 32, y - 7, 16, 14);
      g.beginPath(); g.moveTo(d.x + 40, y - 7); g.lineTo(d.x + 40, y + 7); g.stroke();
    });

    // labels
    g.textAlign = 'center';
    s.regions.forEach((r, i) => {
      const d = RDEF[i], cap = d.type === 'capital';
      g.font = `${cap ? 800 : 700} ${cap ? 21 : 16}px "Inter", "Segoe UI", system-ui, sans-serif`;
      const y = d.y - (cap ? 62 : 50);
      g.fillStyle = 'rgba(0,0,0,0.65)'; g.fillText(d.name, d.x + 1, y + 2);
      g.fillStyle = r.owner ? FACTIONS[r.owner].ui : '#e8d8c0';
      g.fillText(d.name, d.x, y);
      const val = RVALUE[d.type];
      if (val) {
        const sup = r.owner && (r.owner === 'survivors' || r.owner === 'evolved') ? Camp.supplied(r.owner).has(i) : true;
        g.font = '700 13px "Inter", "Segoe UI", system-ui, sans-serif';
        g.fillStyle = sup ? 'rgba(255,220,150,0.85)' : 'rgba(255,90,70,0.95)';
        g.fillText(sup ? `+${val} OIL` : `CUT OFF`, d.x, y + 16);
      }
    });

    // armies
    const armies = s.armies.slice().sort((a, b) => this.armyPos(a)[1] - this.armyPos(b)[1]);
    for (const a of armies) this.drawArmy(g, a, time, a === sel);

    // convoys: tankers running down the pipeline to the capital
    for (const c of this.convoys) {
      if (c.t < 0) continue;
      const segs = c.p.length - 1, f = c.t * segs, k = Math.min(segs - 1, Math.floor(f)), e = f - k;
      const A = RDEF[c.p[k]], B = RDEF[c.p[k + 1]];
      const x = lerp(A.x, B.x, e), y = lerp(A.y, B.y, e);
      const side = s.regions[c.p[0]].owner;
      g.fillStyle = rgba(FACTIONS[side].ui, 0.35); g.beginPath(); g.arc(x, y, 14, 0, TAU); g.fill();
      Sprites.draw(g, 'unit', 'buggy', side, Sprites.dirFromAngle(Math.atan2(B.y - A.y, B.x - A.x)), 0, x, y + 6, 0.36);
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
    lg.addColorStop(0, 'rgba(255,150,60,0.16)'); lg.addColorStop(0.6, 'rgba(0,0,0,0)'); lg.addColorStop(1, 'rgba(20,30,60,0.22)');
    g.fillStyle = lg; g.fillRect(0, 0, w, h);

    // composite with a tilt-shift blur at top and bottom edges
    ctx.drawImage(this.scene, 0, 0);
    const bc = this.blurC, bg2 = bc.getContext('2d');
    bg2.globalCompositeOperation = 'copy';
    bg2.filter = 'blur(3px)'; bg2.drawImage(this.scene, 0, 0, bc.width, bc.height); bg2.filter = 'none';
    bg2.globalCompositeOperation = 'destination-in';
    const tg = bg2.createLinearGradient(0, 0, 0, bc.height);
    tg.addColorStop(0, 'rgba(0,0,0,1)'); tg.addColorStop(0.2, 'rgba(0,0,0,0)'); tg.addColorStop(0.82, 'rgba(0,0,0,0)'); tg.addColorStop(1, 'rgba(0,0,0,1)');
    bg2.fillStyle = tg; bg2.fillRect(0, 0, bc.width, bc.height);
    bg2.globalCompositeOperation = 'source-over';
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(bc, 0, 0, w, h);
    // drifting dust
    for (const q of this.dust) { ctx.fillStyle = `rgba(255,220,170,${q.a * 0.5})`; ctx.fillRect(q.x * w, q.y * h, q.s, q.s); }
    // vignette
    const vg = ctx.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.35, w / 2, h / 2, Math.max(w, h) * 0.75);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.6)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, w, h);
  },

  drawArmy(g, a, time, selected) {
    const [x, y] = this.armyPos(a), fac = a.side, col = FACTIONS[fac].ui;
    const moving = this.anims.some((q) => q.a === a);
    // base disc
    g.fillStyle = 'rgba(0,0,0,0.45)'; g.beginPath(); g.ellipse(x, y + 6, 34, 12, 0, 0, TAU); g.fill();
    g.strokeStyle = rgba(col, selected ? 0.95 : 0.55); g.lineWidth = selected ? 3 : 2;
    g.beginPath(); g.ellipse(x, y + 6, 34 + (selected ? Math.sin(time * 6) * 2 : 0), 12, 0, 0, TAU); g.stroke();
    const face = a.side === Camp.s.player ? 0 : Math.PI;
    const dir = Sprites.dirFromAngle(face + (face ? -0.35 : 0.35));
    const fr = moving ? Math.floor(time * 10) % 5 : 0;
    if (a.art) Sprites.draw(g, 'unit', 'artillery', fac, dir, 0, x + (face ? 14 : -14), y - 2, 0.42);
    if (a.veh) Sprites.draw(g, 'unit', 'bike', fac, dir, Math.floor(time * 8) % 4, x + (face ? -18 : 18), y + 4, 0.48);
    if (a.inf) {
      Sprites.draw(g, 'unit', 'trooper', fac, dir, fr, x - 6, y + 2, 0.55);
      if (a.inf > 3) Sprites.draw(g, 'unit', 'trooper', fac, dir, (fr + 2) % 5, x + 6, y + 8, 0.55);
    }
    // strength plate
    const txt = `${a.inf} · ${a.veh} · ${a.art}`;
    g.font = '700 11px "Inter", "Segoe UI", system-ui, sans-serif';
    const tw = g.measureText(txt).width + 12;
    g.fillStyle = 'rgba(12,8,6,0.82)'; g.fillRect(x - tw / 2, y + 16, tw, 16);
    g.fillStyle = col; g.fillRect(x - tw / 2, y + 16, 3, 16);
    g.fillStyle = '#f3e9dc'; g.textAlign = 'center'; g.fillText(txt, x + 1, y + 28);
    if (a.moved && a.side === Camp.s.player) { g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(x - tw / 2, y + 16, tw, 16); }
  }
};
