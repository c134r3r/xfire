'use strict';
// ============================================================
// DUSTLINE - art kit shared by map, battle and minigames: baked
// 3D props, a seamless sand/grit relief, and lit ground features
// (oil pools, craters, the channel) computed per pixel
// ============================================================
const FONT_HD = '"Barlow Condensed", "Arial Narrow", "Roboto Condensed", sans-serif';   // headings, numbers, labels
const FONT_UI = '"Barlow", "Segoe UI", system-ui, sans-serif';                           // running text

const Art = {
  props: {}, tiles: {},
  async load() {
    const P = { ...window.DESERT_PROPS, ...window.DUSTLINE_PROPS };
    const fonts = document.fonts ? ['600 16px "Barlow Condensed"', '700 16px "Barlow Condensed"', '500 16px "Barlow Condensed"', '500 16px "Barlow"', '600 16px "Barlow"'].map((f) => document.fonts.load(f).catch(() => null)) : [];
    await Promise.all([...fonts, ...Object.entries(P).map(([k, m]) => new Promise((res) => {
      const i = new Image();
      i.onload = () => { this.props[k] = { ...m, img: i }; res(); };
      i.onerror = () => res();
      i.src = m.src;
    }))]);
  },
  has(name) { return !!this.props[name]; },
  // anchor (the model's origin) at (x, y); s scales, flip mirrors
  draw(g, name, x, y, s = 1, flip = false) {
    const p = this.props[name];
    if (!p) return false;
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
    if (flip) { g.save(); g.translate(x, y); g.scale(-1, 1); g.drawImage(p.img, p.x0 * s, -p.y1 * s, p.w * s, p.h * s); g.restore(); }
    else g.drawImage(p.img, x + p.x0 * s, y - p.y1 * s, p.w * s, p.h * s);
    return true;
  },

  // ---------- seamless grit ----------
  // Grey relief around mid grey, laid over flat colour with 'overlay' or
  // 'soft-light'. 512 px, tiles in both directions.
  grit() {
    if (this.tiles.grit) return this.tiles.grit;
    const N = 512, rng = mulberry(4711), H = new Float32Array(N * N);
    // periodic value noise: the lattice of every octave divides the tile
    for (const [cells, amp] of [[8, 1.2], [16, 1.1], [32, 1], [64, 0.9], [128, 0.75], [256, 0.5]]) {
      const L = new Float32Array(cells * cells), q = N / cells;
      for (let i = 0; i < L.length; i++) L[i] = rng();
      for (let y = 0; y < N; y++) {
        const fy = y / q, y0 = fy | 0, y1 = (y0 + 1) % cells; let v = fy - y0; v = v * v * (3 - 2 * v);
        for (let x = 0; x < N; x++) {
          const fx = x / q, x0 = fx | 0, x1 = (x0 + 1) % cells; let u = fx - x0; u = u * u * (3 - 2 * u);
          H[y * N + x] += amp * lerp(lerp(L[y0 * cells + x0], L[y0 * cells + x1], u), lerp(L[y1 * cells + x0], L[y1 * cells + x1], u), v);
        }
      }
    }
    // pebbles: little domes pressed into the height field
    for (let k = 0; k < 520; k++) {
      const cx = rng() * N, cy = rng() * N, r = 1 + rng() * rng() * 5.5, hgt = 0.5 + r * 0.42;
      for (let y = Math.floor(cy - r); y <= cy + r; y++) for (let x = Math.floor(cx - r); x <= cx + r; x++) {
        const d = ((x - cx) ** 2 + ((y - cy) * 1.35) ** 2) / (r * r);
        if (d < 1) H[((y + N) % N) * N + (x + N) % N] += hgt * Math.sqrt(1 - d);
      }
    }
    const c = mkCanvas(N, N), g = c.getContext('2d'), img = g.createImageData(N, N), d = img.data;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = y * N + x, dx = H[i] - H[y * N + (x + N - 1) % N], dy = H[i] - H[((y + N - 1) % N) * N + x];
      const v = clamp(128 + (dx * 0.8 + dy) * 46 + (rng() - 0.5) * 16, 20, 236);   // light from the upper left
      d[i * 4] = d[i * 4 + 1] = d[i * 4 + 2] = v; d[i * 4 + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    return this.tiles.grit = c;
  },
  // lay the grit over what is already painted in (x, y, w, h); px = units per tile pixel
  roughen(g, x, y, w, h, px, alpha, mode = 'overlay', ox = 0) {
    g.save();
    g.globalCompositeOperation = mode; g.globalAlpha = alpha;
    const p = g.createPattern(this.grit(), 'repeat');
    p.setTransform(new DOMMatrix([px, 0, 0, px, ox, 0]));
    g.fillStyle = p; g.fillRect(x, y, w, h);
    g.restore();
  },

  // ---------- per-pixel ground features ----------
  // fn(u, v) -> [r, g, b, a] with a 0..1; the canvas covers w x h units at K px per unit
  paint(w, h, K, fn) {
    const c = mkCanvas(w * K, h * K), g = c.getContext('2d'), img = g.createImageData(c.width, c.height), d = img.data;
    for (let y = 0, i = 0; y < c.height; y++) for (let x = 0; x < c.width; x++, i += 4) {
      const q = fn(x / K, y / K);
      if (!q || q[3] <= 0.004) continue;
      d[i] = q[0]; d[i + 1] = q[1]; d[i + 2] = q[2]; d[i + 3] = q[3] * 255;
    }
    g.putImageData(img, 0, 0);
    c.uw = w; c.uh = h;
    return c;
  },
  // an oil pool: ragged shoreline, soaked rim, black mirror with the dusk sky in it
  pool(r, seed, K = 2) {
    const n = makeNoise(mulberry((seed * 1e6) | 0)), w = r * 4, h = r * 2.6, sm = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
    return this.paint(w, h, K, (x, y) => {
      const dx = (x - w / 2) / (r * 1.5), dy = (y - h / 2) / (r * 0.86), rr = Math.hypot(dx, dy);
      if (rr > 1.32) return null;
      const e = 1 - rr + (n(x / r * 1.25 + 9, y / r * 1.9, 3) - 0.5) * 0.8;          // > 0 inside the oil
      const wet = sm(-0.24, 0.02, e), oil = sm(0.0, 0.07, e);
      const lip = sm(-0.07, 0, e) * (1 - sm(0, 0.05, e));
      // sky reflection: a bright band under the far shore, ripples, a hint of film colours
      const v = (y - h * 0.18) / (h * 0.64), rip = n(x / r * 0.8 + 40, y / r * 2.4, 2) - 0.5;
      const sky = Math.pow(sm(0.95, 0.0, v + rip * 0.28), 1.3) * 0.8 + sm(0.62, 0.74, n(x / r * 0.9, y / r * 2.6 + 60, 2)) * 0.14;
      const film = Math.sin((n(x / r * 1.5 + 5, y / r * 3, 3) * 22)) * 0.5 + 0.5;
      const R = lerp(44, 12 + sky * 128 + film * 7, oil), G = lerp(28, 9 + sky * 66 + film * 4, oil), B = lerp(19, 11 + sky * 48 + (1 - film) * 12, oil);
      return [R + lip * 26, G + lip * 16, B + lip * 9, Math.max(wet * 0.62 * sm(-0.24, -0.05, e), oil * 0.97)];
    });
  },
  // billowing smoke: ragged soft ball, lit from the upper left; tone 'dark' | 'dust' | 'fire'
  puff(tone, seed) {
    const key = tone + seed;
    if (this.tiles[key]) return this.tiles[key];
    const n = makeNoise(mulberry(seed * 131 + 17)), N = 64, sm = (a, b, x) => { x = clamp((x - a) / (b - a), 0, 1); return x * x * (3 - 2 * x); };
    const [lit, shade] = { dark: [[96, 80, 70], [26, 21, 20]], dust: [[206, 172, 134], [112, 88, 68]], fire: [[255, 226, 150], [236, 84, 22]] }[tone];
    return this.tiles[key] = this.paint(N, N, 2, (x, y) => {
      const a = (x - 32) / 30, b = (y - 32) / 30, q = Math.hypot(a, b), f = n(x / 11 + 5, y / 11, 4), e = 1 - q + (f - 0.5) * 0.9;
      if (q > 1) return null;
      const body = sm(0.06, 0.62, e) * sm(1, 0.72, q), l = tone === 'fire' ? sm(0.2, 0.9, e) : clamp(0.42 - (a * 0.5 + b * 0.7) * 0.7 + (f - 0.5) * 1.3, 0, 1);
      return [lerp(shade[0], lit[0], l), lerp(shade[1], lit[1], l), lerp(shade[2], lit[2], l), body];
    });
  },
  // shell crater: bowl, raised rim, soot and ejecta, lit from the upper left
  crater(seed, K = 3) {
    const key = 'crater' + seed;
    if (this.tiles[key]) return this.tiles[key];
    const n = makeNoise(mulberry(seed * 977 + 5)), R = 34, w = R * 4, h = R * 2.7;
    const hgt = (x, y) => {
      const a = (x - w / 2) / R, b = (y - h / 2) / (R * 0.66), r = Math.hypot(a, b) * (0.86 + n(x / 13 + 3, y / 9, 3) * 0.3);
      return (r < 1 ? -7 * (1 - r * r) + 2.6 * r ** 6 : 2.6 * Math.exp(-(r - 1) * 5)) + (n(x / 5, y / 3.6, 3) - 0.5) * 2.6;
    };
    return this.tiles[key] = this.paint(w, h, K, (x, y) => {
      const a = (x - w / 2) / R, b = (y - h / 2) / (R * 0.66), r = Math.hypot(a, b);
      if (r > 1.95) return null;
      const h0 = hgt(x, y), lit = (h0 - hgt(x - 0.8, y)) * 0.55 + (h0 - hgt(x, y - 0.8)) * 0.8;    // slope toward the light
      const ang = Math.atan2(b, a), ray = n(Math.cos(ang) * 4 + 9, Math.sin(ang) * 4 + 9, 3);
      const fade = clamp((1.12 + ray * 1.3 - r) / 0.75, 0, 1), soot = clamp(1.15 - r, 0, 1);
      const sh = 0.5 - soot * 0.34 - lit * 0.4, v = clamp(sh, 0.04, 1);
      return [28 + v * 158, 19 + v * 108, 14 + v * 70, clamp(fade * (0.42 + soot * 0.6 + Math.abs(lit) * 0.35), 0, 0.96)];
    });
  },
  scorch(seed) {
    const key = 'scorch' + seed;
    if (this.tiles[key]) return this.tiles[key];
    const n = makeNoise(mulberry(seed * 313 + 9));
    return this.tiles[key] = this.paint(120, 70, 2, (x, y) => {
      const r = Math.hypot((x - 60) / 58, (y - 35) / 33), a = clamp((1 - r + (n(x / 16, y / 10, 4) - 0.5) * 1.1) * 1.3, 0, 1);
      return [14, 10, 8, a * a * 0.82];
    });
  },
  stamp(g, c, x, y, s = 1) { g.drawImage(c, x - c.uw * s / 2, y - c.uh * s / 2, c.uw * s, c.uh * s); }
};

// solid pixel bounds of a sprite cell (without its ground shadow), for portraits
Sprites.bounds = function (c) {
  if (c.box) return c.box;
  const m = this.mip(c, 1), d = m.getContext('2d').getImageData(0, 0, m.width, m.height).data;
  let x0 = m.width, y0 = m.height, x1 = 0, y1 = 0;
  for (let y = 0; y < m.height; y++) for (let x = 0; x < m.width; x++) if (d[(y * m.width + x) * 4 + 3] > 215) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  const k = c.width / m.width;
  return c.box = [x0 * k, y0 * k, (x1 - x0 + 1) * k, (y1 - y0 + 1) * k];
};
// a unit fitted into the box (x, y, w, h), standing on its lower edge
Sprites.portrait = function (g, type, fac, x, y, w, h, dir = 0, tint) {
  const c = this.cell('unit', UNIT[type].sprite, fac, dir, 0);
  if (!c) return;
  const [bx, by, bw, bh] = this.bounds(c), s = Math.min(w / bw, h / bh);
  g.imageSmoothingEnabled = true; g.imageSmoothingQuality = 'high';
  g.drawImage(tint ? this.tinted(tint, 'unit', UNIT[type].sprite, fac, dir, 0) : c, bx, by, bw, bh, x + (w - bw * s) / 2, y + h - bh * s, bw * s, bh * s);
};
Sprites.portraitURL = function (type, fac, w, h, dir) {
  const key = `${type}|${fac}|${w}|${h}|${dir}`, m = this.urls || (this.urls = {});
  if (m[key]) return m[key];
  const c = mkCanvas(w * 2, h * 2);
  this.portrait(c.getContext('2d'), type, fac, 0, 0, w * 2, h * 2, dir);
  return m[key] = c.toDataURL();
};
