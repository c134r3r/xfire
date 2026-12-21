'use strict';
// ============================================================
// WARHEAD - dot-matrix display (128 x 32, four brightness levels)
// A scene is a function (t in ticks, d = DMD) that draws into the
// frame buffer. Callouts queue up and take over the display for their
// duration; otherwise the score scene runs.
// ============================================================
const FONT5 = (() => {
  const g = {
    A: [14, 17, 17, 31, 17, 17, 17], B: [30, 17, 17, 30, 17, 17, 30], C: [14, 17, 16, 16, 16, 17, 14], D: [30, 17, 17, 17, 17, 17, 30],
    E: [31, 16, 16, 30, 16, 16, 31], F: [31, 16, 16, 30, 16, 16, 16], G: [14, 17, 16, 23, 17, 17, 15], H: [17, 17, 17, 31, 17, 17, 17],
    I: [14, 4, 4, 4, 4, 4, 14], J: [7, 2, 2, 2, 2, 18, 12], K: [17, 18, 20, 24, 20, 18, 17], L: [16, 16, 16, 16, 16, 16, 31],
    M: [17, 27, 21, 21, 17, 17, 17], N: [17, 17, 25, 21, 19, 17, 17], O: [14, 17, 17, 17, 17, 17, 14], P: [30, 17, 17, 30, 16, 16, 16],
    Q: [14, 17, 17, 17, 21, 18, 13], R: [30, 17, 17, 30, 20, 18, 17], S: [15, 16, 16, 14, 1, 1, 30], T: [31, 4, 4, 4, 4, 4, 4],
    U: [17, 17, 17, 17, 17, 17, 14], V: [17, 17, 17, 17, 17, 10, 4], W: [17, 17, 17, 21, 21, 21, 10], X: [17, 17, 10, 4, 10, 17, 17],
    Y: [17, 17, 17, 10, 4, 4, 4], Z: [31, 1, 2, 4, 8, 16, 31],
    0: [14, 17, 19, 21, 25, 17, 14], 1: [4, 12, 4, 4, 4, 4, 14], 2: [14, 17, 1, 2, 4, 8, 31], 3: [31, 2, 4, 2, 1, 17, 14],
    4: [2, 6, 10, 18, 31, 2, 2], 5: [31, 16, 30, 1, 1, 17, 14], 6: [6, 8, 16, 30, 17, 17, 14], 7: [31, 1, 2, 4, 8, 8, 8],
    8: [14, 17, 17, 14, 17, 17, 14], 9: [14, 17, 17, 15, 1, 2, 12],
    ' ': [0, 0, 0, 0, 0, 0, 0], '!': [4, 4, 4, 4, 4, 0, 4], '?': [14, 17, 1, 2, 4, 0, 4], '.': [0, 0, 0, 0, 0, 12, 12],
    ',': [0, 0, 0, 0, 12, 4, 8], ':': [0, 12, 12, 0, 12, 12, 0], '-': [0, 0, 0, 31, 0, 0, 0], '+': [0, 4, 4, 31, 4, 4, 0],
    '/': [0, 1, 2, 4, 8, 16, 0], "'": [4, 4, 8, 0, 0, 0, 0], '%': [24, 25, 2, 4, 8, 19, 3], '>': [8, 4, 2, 1, 2, 4, 8],
    '<': [2, 4, 8, 16, 8, 4, 2], '#': [10, 10, 31, 10, 31, 10, 10], '*': [0, 4, 21, 14, 21, 4, 0], '=': [0, 0, 31, 0, 31, 0, 0],
    '_': [0, 0, 0, 0, 0, 0, 31], '(': [2, 4, 8, 8, 8, 4, 2], ')': [8, 4, 2, 2, 2, 4, 8]
  };
  return g;
})();

const DMD = {
  W: 128, H: 32,
  buf: new Uint8Array(128 * 32),
  small: null, sctx: null, img: null, big: null, bctx: null, mask: null, pitch: 0,
  queue: [], cur: null, t: 0, idle: null,
  init() {
    this.small = mkCanvas(128, 32);
    this.sctx = this.small.getContext('2d');
    this.img = this.sctx.createImageData(128, 32);
  },
  clear() { this.buf.fill(0); },
  px(x, y, b = 3) {
    x |= 0; y |= 0;
    if (x < 0 || y < 0 || x >= 128 || y >= 32) return;
    const i = y * 128 + x;
    if (b > this.buf[i]) this.buf[i] = b;
  },
  fill(x, y, w, h, b = 3) { for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) this.px(x + i, y + j, b); },
  frame(x, y, w, h, b = 1) {
    for (let i = 0; i < w; i++) { this.px(x + i, y, b); this.px(x + i, y + h - 1, b); }
    for (let j = 0; j < h; j++) { this.px(x, y + j, b); this.px(x + w - 1, y + j, b); }
  },
  textWidth(s, sc = 1) { return s.length * 6 * sc - sc; },
  // draw text; sc = pixel scale (1 or 2), align: 'l' | 'c' | 'r'
  text(str, x, y, sc = 1, b = 3, align = 'c') {
    str = String(str).toUpperCase();
    const w = this.textWidth(str, sc);
    let cx = align === 'c' ? Math.round(x - w / 2) : align === 'r' ? x - w : x;
    for (const ch of str) {
      const g = FONT5[ch] || FONT5['?'];
      for (let r = 0; r < 7; r++) {
        const row = g[r];
        if (!row) continue;
        for (let c = 0; c < 5; c++) if (row & (16 >> c)) {
          if (sc === 1) this.px(cx + c, y + r, b);
          else this.fill(cx + c * sc, y + r * sc, sc, sc, b);
        }
      }
      cx += 6 * sc;
    }
  },
  // big text that is wider than the display scrolls; otherwise centered
  bigText(str, y, b = 3) {
    str = String(str);
    if (this.textWidth(str, 2) <= 126) this.text(str, 64, y, 2, b);
    else if (this.textWidth(str, 1) <= 126) this.text(str, 64, y + 4, 1, b);
    else this.text(str, 64, y + 4, 1, b);
  },
  score(n, y = 2) {
    const s = fmt(n);
    if (this.textWidth(s, 2) <= 126) this.text(s, 64, y, 2, 3);
    else this.text(s, 64, y + 4, 1, 3);
  },
  // sprites from the Ironclad pack, thresholded to dots
  sprites: {},
  spriteFrom(img, cell, dir, w, h) {
    const key = img.src.length + '|' + dir + '|' + w;
    if (this.sprites[key]) return this.sprites[key];
    const c = mkCanvas(w, h), g = c.getContext('2d');
    g.drawImage(img, dir * cell, 0, cell, cell, 0, 0, w, h);
    let out = null;
    try {
      const d = g.getImageData(0, 0, w, h).data;
      out = new Uint8Array(w * h);
      for (let i = 0; i < w * h; i++) {
        const a = d[i * 4 + 3], l = (d[i * 4] + d[i * 4 + 1] + d[i * 4 + 2]) / 3;
        out[i] = a < 90 ? 0 : l > 150 ? 3 : l > 80 ? 2 : 1;
      }
    } catch (e) { out = null; }
    this.sprites[key] = out;
    return out;
  },
  blit(sp, w, h, x, y) {
    if (!sp) return;
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) { const v = sp[j * w + i]; if (v) this.px(x + i, y + j, v); }
  },
  // ---- scene queue ----
  // a callout replaces anything of the same or lower priority; a lower
  // priority one waits its turn (the queue stays short)
  show(scene, dur, prio = 1) {
    const item = { scene, dur, prio, t: 0 };
    if (this.cur && this.cur.prio > prio) { if (this.queue.length < 4) this.queue.push(item); return; }
    this.cur = item;
  },
  flushCallouts() { this.queue.length = 0; this.cur = null; },
  update() {
    this.clear();
    this.t++;
    if (this.cur) {
      this.cur.scene(this.cur.t, this);
      if (++this.cur.t >= this.cur.dur) this.cur = this.queue.shift() || null;
    } else if (this.idle) this.idle(this.t, this);
  },
  // ---- rendering ----
  render(ctx, x, y, w, h) {
    const p = Math.max(GLT.on ? 1 : 2, Math.floor(Math.min(w / 128, h / 32) * 4) / 4);
    if (p !== this.pitch) {
      this.pitch = p;
      this.big = mkCanvas(Math.round(128 * p), Math.round(32 * p));
      this.bctx = this.big.getContext('2d');
      this.mask = mkCanvas(this.big.width, this.big.height);
      const m = this.mask.getContext('2d');
      m.fillStyle = '#fff';
      for (let j = 0; j < 32; j++) for (let i = 0; i < 128; i++) { m.beginPath(); m.arc(i * p + p / 2, j * p + p / 2, p * 0.42, 0, TAU); m.fill(); }
    }
    const pal = [[46, 20, 8], [150, 62, 14], [232, 118, 28], [255, 200, 96]];
    const d = this.img.data;
    for (let i = 0; i < 4096; i++) {
      const c = pal[this.buf[i]];
      d[i * 4] = c[0]; d[i * 4 + 1] = c[1]; d[i * 4 + 2] = c[2]; d[i * 4 + 3] = 255;
    }
    this.sctx.putImageData(this.img, 0, 0);
    const b = this.bctx;
    b.globalCompositeOperation = 'source-over';
    b.imageSmoothingEnabled = false;
    b.clearRect(0, 0, this.big.width, this.big.height);
    b.drawImage(this.small, 0, 0, this.big.width, this.big.height);
    b.globalCompositeOperation = 'destination-in';
    b.drawImage(this.mask, 0, 0);
    const ox = x + Math.round((w - this.big.width) / 2), oy = y + Math.round((h - this.big.height) / 2);
    ctx.fillStyle = '#0b0604';
    ctx.fillRect(x, y, w, h);
    ctx.drawImage(this.big, ox, oy);
    // glow: the 128x32 frame stretched smoothly over the dots (a cheap blur;
    // canvas blur filters are slow and missing on older Safari)
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = 0.32;
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(this.small, ox - p, oy - p, this.big.width + p * 2, this.big.height + p * 2);
    ctx.restore();
  }
};

// ---------- reusable scenes ----------
const Scenes = {
  // big word with a subtitle, flashing for the first frames
  callout(title, sub, flash = true) {
    return (t, d) => {
      const on = !flash || t > 24 || (t >> 2) % 2 === 0;
      if (on) d.bigText(title, sub ? 3 : 9, 3);
      if (sub) d.text(sub, 64, 23, 1, 2);
    };
  },
  award(title, pts) {
    return (t, d) => {
      d.text(title, 64, 3, 1, 3);
      const k = Math.min(1, t / 20);
      d.score(Math.round(pts * k), 14);
    };
  },
  // expanding rings and sparks, then a word punches in
  boom(title, sub) {
    const sparks = Array.from({ length: 40 }, () => ({ a: rand(0, TAU), v: rand(0.6, 2.2) }));
    return (t, d) => {
      if (t < 30) {
        const r = t * 2.2;
        for (let a = 0; a < TAU; a += 0.05) d.px(64 + Math.cos(a) * r, 16 + Math.sin(a) * r * 0.55, 3 - Math.min(2, (t / 12) | 0));
        for (const s of sparks) d.px(64 + Math.cos(s.a) * s.v * t, 16 + Math.sin(s.a) * s.v * t * 0.5, 2);
      }
      if (t > 10) {
        const on = t > 50 || (t >> 2) % 2 === 0;
        if (on) d.bigText(title, sub ? 3 : 9, 3);
        if (sub && t > 20) d.text(sub, 64, 23, 1, 2);
      }
    };
  },
  // a convoy of tanks rolling across with a title above
  convoy(title, sub) {
    return (t, d) => {
      const A = window.IRONCLAD_ASSETS, img = Art.packImg('tank');
      d.text(title, 64, 1, 1, 3);
      if (sub) d.text(sub, 64, 9, 1, 2);
      for (let i = 0; i < 3; i++) {
        const x = 140 - ((t * 1.6 + i * 46) % 190);
        if (img && A) d.blit(d.spriteFrom(img, A.tank.cell * 2, 8, 22, 14), 22, 14, x, 17);
        else d.fill(x, 21, 18, 8, 2);
      }
      for (let i = 0; i < 128; i += 4) d.px(i - (t % 4), 31, 1);
    };
  },
  scrollText(str, y = 12) {
    return (t, d) => d.text(str, 130 - t * 1.4, y, 1, 3, 'l');
  },
  countdown(title, n0, secs) {
    return (t, d) => {
      d.text(title, 64, 3, 1, 3);
      const left = Math.max(0, secs - t / 60);
      d.text(String(Math.ceil(left)), 64, 14, 2, 3);
    };
  }
};
