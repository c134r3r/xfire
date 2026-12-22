'use strict';
// ============================================================
// DUSTLINE - core: constants, helpers, factions, unit stats,
// sprite pack access (the same pre-rendered 3D sheets XFire uses)
// ============================================================
const TAU = Math.PI * 2;
const TICK = 1 / 60;

const pick = (arr) => arr[(Math.random() * arr.length) | 0];
const dist = (ax, ay, bx, by) => Math.hypot(bx - ax, by - ay);
// seeded generator, so a saved campaign rebuilds the same map
function mulberry(seed) {
  let a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
// smooth value noise with octaves, for terrain and warped borders
function makeNoise(rng) {
  const P = 256, g = new Float32Array(P * P);
  for (let i = 0; i < g.length; i++) g[i] = rng();
  const at = (x, y) => g[((y & (P - 1)) * P) + (x & (P - 1))];
  const sm = (t) => t * t * (3 - 2 * t);
  function n2(x, y) {
    const xi = Math.floor(x), yi = Math.floor(y), xf = sm(x - xi), yf = sm(y - yi);
    const a = at(xi, yi), b = at(xi + 1, yi), c = at(xi, yi + 1), d = at(xi + 1, yi + 1);
    return lerp(lerp(a, b, xf), lerp(c, d, xf), yf);
  }
  return function fbm(x, y, oct = 4) {
    let s = 0, amp = 0.5, f = 1, norm = 0;
    for (let o = 0; o < oct; o++) { s += n2(x * f, y * f) * amp; norm += amp; amp *= 0.5; f *= 2.03; }
    return s / norm;
  };
}

const store = {
  get(k, d) { try { const v = localStorage.getItem('dustline.' + k); return v === null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem('dustline.' + k, JSON.stringify(v)); } catch { /* private mode */ } },
  del(k) { try { localStorage.removeItem('dustline.' + k); } catch { /* private mode */ } }
};

// ---------- factions ----------
const FACTIONS = {
  survivors: { name: 'SURVIVORS', team: '#c9772e', ui: '#ff9a3c', dark: '#5a2c0c', capital: 'FORT HAMMER',
    units: { inf: 'Machine Gunners', veh: 'Dirt Bikes', art: 'Barrage Crafts' } },
  evolved: { name: 'EVOLVED', team: '#7dbb34', ui: '#a8e04a', dark: '#28400c', capital: 'THE HIVE',
    units: { inf: 'Berserkers', veh: 'Dire Wolves', art: 'Missile Crabs' } },
  series9: { name: 'SERIES 9', team: '#3aa8e8', ui: '#6fd0ff', dark: '#0c2c40', capital: '',
    units: { inf: 'Seeders', veh: 'Probes', art: 'Tremors' } }
};
const other = (f) => f === 'survivors' ? 'evolved' : 'survivors';

// ---------- unit stats (battle) ----------
// inf: line infantry with rifles, volley on command
// veh: fast raiders: short MG, run infantry and guns down
// art: slow guns, shells arc, splash, can break bridges
const UNIT = {
  inf: { hp: 34, speed: 40, range: 250, dmg: 7, reload: 1.5, cost: 40, radius: 12, sprite: 'trooper', vs: { inf: 1, veh: 0.45, art: 1.1 } },
  veh: { hp: 95, speed: 125, range: 95, dmg: 5, reload: 0.22, cost: 90, radius: 22, sprite: 'bike', ram: 55, vs: { inf: 1.2, veh: 0.7, art: 1.6 } },
  art: { hp: 70, speed: 20, range: 1150, minRange: 260, dmg: 46, reload: 4.6, cost: 130, radius: 30, sprite: 'artillery', splash: 72, vs: { inf: 1, veh: 0.85, art: 1 } }
};
const TYPES = ['inf', 'veh', 'art'];
const ARMY_MAX = { inf: 14, veh: 7, art: 3 };
const armySize = (a) => a.inf + a.veh + a.art;
const armyPower = (a) => a.inf * 1 + a.veh * 2.3 + a.art * 3.1;

// ---------- sprite pack ----------
// Sheets: columns are 16 directions, rows are animation frames. The team
// mask is tinted per side. Screen-angle -> sheet column: the pack is baked
// for the isometric XFire camera, where column 14 faces screen-right.
const Sprites = {
  entries: new Map(), cache: new Map(), cacheBytes: 0, CACHE_MAX: 160e6, loaded: false, OUT: 2,
  async load() {
    // 4 px per logical px where DUSTLINE's own HQ bake exists, else the shared 2x pack
    const std = window.XFIRE_ASSETS || {}, hq = window.XFIRE_ASSETS_HQ || {};
    const img = (src) => new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
    const jobs = [], merged = {};
    for (const src of [std, hq]) for (const fac of Object.keys(src)) merged[fac] = { ...(merged[fac] || {}), ...src[fac] };
    for (const fac of Object.keys(merged)) for (const [key, e] of Object.entries(merged[fac])) {
      if (!/^(unit\|(trooper|bike|artillery|buggy|tank)|building\|(hq|derrick|factory|bunker|tower|barracks|powerStation))\|/.test(key)) continue;
      jobs.push((async () => {
        const [color, mask] = await Promise.all([img(e.color), img(e.mask)]);
        if (!color) return;
        let maskA = null;
        if (mask) {
          maskA = mkCanvas(mask.width, mask.height);
          const mc = maskA.getContext('2d');
          mc.drawImage(mask, 0, 0);
          const d = mc.getImageData(0, 0, mask.width, mask.height);
          for (let i = 0; i < d.data.length; i += 4) { const v = d.data[i]; d.data[i + 3] = v > 8 ? v : 0; d.data[i] = d.data[i + 1] = d.data[i + 2] = 255; }
          mc.putImageData(d, 0, 0);
        }
        this.entries.set(key, { ...e, O: e.out || this.OUT, colorImg: color, maskA });
      })());
    }
    await Promise.all(jobs);
    this.loaded = true;
  },
  dirFromAngle(a) { return ((Math.round(14 + a / TAU * 16) % 16) + 16) % 16; },
  // LRU cache capped by pixel memory: the 4x sheets hold ~230 KB per cell
  // (and a third more for the mips), so a long campaign must not keep them all
  lru(key) {
    const c = this.cache.get(key);
    if (c) { this.cache.delete(key); this.cache.set(key, c); }
    return c;
  },
  put(key, c) {
    const size = (cv) => cv.width * cv.height * 4;
    this.cache.set(key, c); this.cacheBytes += size(c) * (4 / 3);
    for (const [k, v] of this.cache) {
      if (this.cacheBytes <= this.CACHE_MAX || k === key) break;
      this.cache.delete(k); this.cacheBytes -= size(v) * (4 / 3); v.mips = null;
    }
  },
  // one tinted cell, cached; returns canvas with anchor info or null
  cell(kind, role, fac, dir, frame) {
    const e = this.entries.get(`${kind}|${role}|${fac}`);
    if (!e) return null;
    frame = Math.min(frame, e.frames - 1); dir = dir % e.dirs;
    const key = `${kind}|${role}|${fac}|${dir}|${frame}`;
    let c = this.lru(key);
    if (c) return c;
    const O = e.O, cw = e.w * O, ch = e.h * O, sx = dir * cw, sy = frame * ch;
    c = mkCanvas(cw, ch);
    const cc = c.getContext('2d');
    cc.drawImage(e.colorImg, sx, sy, cw, ch, 0, 0, cw, ch);
    if (e.maskA) {
      const t = mkCanvas(cw, ch), tc = t.getContext('2d');
      tc.drawImage(e.maskA, sx, sy, cw, ch, 0, 0, cw, ch);
      tc.globalCompositeOperation = 'source-in';
      tc.fillStyle = FACTIONS[fac].team; tc.fillRect(0, 0, cw, ch);
      cc.globalCompositeOperation = 'multiply'; cc.drawImage(t, 0, 0);
      cc.globalCompositeOperation = 'destination-in'; cc.drawImage(e.colorImg, sx, sy, cw, ch, 0, 0, cw, ch);
      cc.globalCompositeOperation = 'source-over';
    }
    c.w = e.w; c.h = e.h; c.ax = e.ax; c.ay = e.ay; c.frames = e.frames;
    this.put(key, c);
    return c;
  },
  frames(kind, role, fac) { const e = this.entries.get(`${kind}|${role}|${fac}`); return e ? e.frames : 1; },
  // draw at (x, y) = ground point, scale s
  // Pre-filtered half-size copies: the browser's bilinear filter only looks at
  // 2x2 texels, so shrinking a 4x sheet by more than 2x shimmers. Each level is
  // a properly box-filtered halving of the one before.
  mip(c, lvl) {
    if (!c.mips) c.mips = [c];
    while (c.mips.length <= lvl) {
      const src = c.mips[c.mips.length - 1];
      const m = mkCanvas(Math.max(1, Math.ceil(src.width / 2)), Math.max(1, Math.ceil(src.height / 2)));
      const g = m.getContext('2d');
      g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
      g.drawImage(src, 0, 0, m.width, m.height);
      c.mips.push(m);
    }
    return c.mips[lvl];
  },
  // draw at (x, y) = ground point, scale s
  draw(ctx, kind, role, fac, dir, frame, x, y, s, tint) {
    const c = tint ? this.tinted(tint, kind, role, fac, dir, frame) : this.cell(kind, role, fac, dir, frame);
    if (!c) return false;
    // device pixels the sprite lands on per stored pixel
    const t = ctx.getTransform(), k = Math.hypot(t.a, t.b) * s * c.w / c.width;
    const lvl = k < 0.7 ? Math.min(3, Math.floor(Math.log2(1 / k) + 0.35)) : 0;
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(lvl ? this.mip(c, lvl) : c, x - c.ax * s, y - c.ay * s, c.w * s, c.h * s);
    return true;
  },
  // Recoloured copies of a cell, drawn once and cached: no ctx.filter, Safari
  // has none. Per tint: how far to grey (0..1), then the brightness
  TINTS: { dead: [0, 0.4], hit: [0, 2.4], neutral: [0.85, 0.8], grey: [1, 1] },
  tinted(tint, kind, role, fac, dir, frame) {
    const key = `${tint}|${kind}|${role}|${fac}|${dir}|${frame}`;
    let c = this.lru(key);
    if (c) return c;
    const base = this.cell(kind, role, fac, dir, frame);
    if (!base) return null;
    c = mkCanvas(base.width, base.height);
    const cc = c.getContext('2d');
    cc.drawImage(base, 0, 0);
    const img = cc.getImageData(0, 0, c.width, c.height), d = img.data, [grey, light] = this.TINTS[tint];
    for (let i = 0; i < d.length; i += 4) {
      const lum = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
      for (let k = i; k < i + 3; k++) d[k] = (d[k] + (lum - d[k]) * grey) * light;
    }
    cc.putImageData(img, 0, 0);
    c.w = base.w; c.h = base.h; c.ax = base.ax; c.ay = base.ay; c.frames = base.frames;
    this.put(key, c);
    return c;
  },
  // burnt wreck: darkened silhouette of the unit
  wreck(role, fac, dir) {
    const key = `wreck|${role}|${fac}|${dir}`;
    let c = this.lru(key);
    if (c) return c;
    const base = this.cell('unit', role, fac, dir, 0);
    if (!base) return null;
    c = mkCanvas(base.width, base.height);
    const cc = c.getContext('2d');
    cc.drawImage(base, 0, 0);
    cc.globalCompositeOperation = 'source-atop'; cc.fillStyle = 'rgba(26,18,13,0.76)'; cc.fillRect(0, 0, c.width, c.height);   // no ctx.filter: Safari has none
    c.w = base.w; c.h = base.h; c.ax = base.ax; c.ay = base.ay;
    this.put(key, c);
    return c;
  }
};
