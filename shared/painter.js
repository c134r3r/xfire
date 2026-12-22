'use strict';
// ============================================================
// Forge.painter: a stand-in for a 2D canvas that draws on the GPU.
//
// Forge lights a layer of figures. Drawn on a 2D canvas, that layer costs the
// same every frame whether it holds one tank or a hundred: clear a full screen,
// rasterise, copy a full screen to the GPU. The painter takes the same calls
// (drawImage, ellipse, stroke, ...) and turns them into triangles that go
// straight into the layer's texture. Pictures are packed into a few big
// textures; preload() puts them there while a loading bar runs.
//
//   const P = Forge.painter(F);     F must have been created with layer: true
//   P.begin(viewW, viewH);          start of a frame; then use P like a context
//   F.render(dt);                   draws what was painted and lights it
//
// Understood: drawImage (3, 5, 9 arguments), save / restore, the transforms,
// globalAlpha, 'source-over' and 'lighter', plain colours, lineWidth, line dashes,
// moveTo, lineTo, closePath, ellipse, arc, rect, stroke, fill (convex shapes),
// fillRect. Not: clip, text, gradients, shadows, filters.
//
// A picture may be a canvas, an image, or { tex, width, height } (a texture whose
// first row is the top). A canvas that changes counts its _v up; _soft asks for
// smooth magnification (a small fog map over the whole screen); solid = [x, y, w, h] names
// the part that is not empty: only that is uploaded and drawn.
// ============================================================
(() => {
  const PAGE = 2048, PAD = 4, UNITS = 14, STRIDE = 8;
  const VS = `#version 300 es
layout(location=0) in vec4 aP; layout(location=1) in vec4 aC; layout(location=2) in vec3 aD;
uniform vec2 uV; out vec2 vT; out vec4 vC; flat out float vS; out vec2 vD;
void main(){ gl_Position=vec4(aP.x/uV.x*2.-1.,1.-aP.y/uV.y*2.,0.,1.); vT=aP.zw; vC=aC; vD=aD.xy; vS=aD.z; }`;
  // vS >= 0: picture in unit vS (+ 32: smooth magnification); -1: line, vD = distance and half width;
  // -2: filled ellipse; below: its outline, -2 - width. vT = place in the ellipse, vD = radii
  const FS = `#version 300 es
precision highp float; precision highp sampler2D;
in vec2 vT; in vec4 vC; flat in float vS; in vec2 vD; out vec4 o; uniform float uS;
${Array.from({ length: UNITS }, (_, i) => `uniform sampler2D u${i};`).join(' ')}
vec4 pick(int s,vec2 t,vec2 x,vec2 y){
${Array.from({ length: UNITS }, (_, i) => `  if(s==${i}) return textureGrad(u${i},t,x,y);`).join('\n')}
  return vec4(0.); }
vec4 soft(int s,vec2 t,vec2 n){
  vec2 p=t*n-.5,f=fract(p),b=p-f; vec2 w0=(1.-f)*(1.-f)*(1.-f)/6.,w1=(4.-6.*f*f+3.*f*f*f)/6.,w3=f*f*f/6.,w2=1.-w0-w1-w3;
  vec2 g0=w0+w1,g1=w2+w3,h0=(b-.5+w1/g0)/n,h1=(b+1.5+w3/g1)/n; vec2 z=vec2(0.);
  return (pick(s,h0,z,z)*g0.x+pick(s,vec2(h1.x,h0.y),z,z)*g1.x)*g0.y+(pick(s,vec2(h0.x,h1.y),z,z)*g0.x+pick(s,h1,z,z)*g1.x)*g1.y; }
void main(){
  vec2 dx=dFdx(vT),dy=dFdy(vT);
  if(vS>31.5) o=soft(int(vS-31.5),vT,vD)*vC;
  else if(vS>-.5) o=pick(int(vS+.5),vT,dx*.75,dy*.75)*vC;
  else if(vS>-1.5) o=vC*clamp((vD.y-abs(vD.x))*uS+.5,0.,1.)*min(1.,vD.y*2.*uS);
  else { vec2 q=vT/vD; float l=max(length(q),1e-4), d=(l-1.)*l/max(length(q/vD),1e-5), w=-vS-2.;
    o=vC*(w<.001?clamp(.5-d*uS,0.,1.):clamp((w*.5-abs(d))*uS+.5,0.,1.)*min(1.,w*uS)); }
}`;

  // '#rgb', '#rrggbb', 'rgb()', 'rgba()' -> [r, g, b, a], 0..1
  const colours = new Map();
  function colour(css) {
    let c = colours.get(css); if (c) return c;
    if (typeof css !== 'string') return [0, 0, 0, 0];
    if (css[0] === '#') { const h = css.length < 7 ? css.slice(1).replace(/./g, '$&$&') : css.slice(1), n = parseInt(h.slice(0, 6), 16); c = [(n >> 16) / 255, (n >> 8 & 255) / 255, (n & 255) / 255, h.length > 6 ? parseInt(h.slice(6, 8), 16) / 255 : 1]; }
    else { const m = css.match(/[\d.]+(?:e-?\d+)?/g) || [0, 0, 0, 0]; c = [m[0] / 255, m[1] / 255, m[2] / 255, m[3] === undefined ? 1 : +m[3]]; }
    if (colours.size > 600) colours.clear();
    colours.set(css, c); return c;
  }

  Forge.painter = function (F) {
    const gl = F.gl, h = F.helpers;
    F.prewarm('painter', VS, FS);
    let cap = 6 * 2048, data = new Float32Array(cap * STRIDE), bytes = new Uint8Array(data.buffer), n = 0;
    const buf = gl.createBuffer(), va = gl.createVertexArray();
    gl.bindVertexArray(va); gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, STRIDE * 4, 0);
    gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 4, gl.UNSIGNED_BYTE, true, STRIDE * 4, 16);
    gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 3, gl.FLOAT, false, STRIDE * 4, 20);
    gl.bindVertexArray(null);

    // ---- pictures: packed row by row into pages; big or changing ones stand alone ----
    let pages = [], where = new WeakMap(), alone = [];
    function texture(w, ht, mips) {
      const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texStorage2D(gl.TEXTURE_2D, mips ? 3 : 1, gl.RGBA8, w, ht);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, mips ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      return t;
    }
    function put(t, x, y, img) {
      gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, x, y, gl.RGBA, gl.UNSIGNED_BYTE, img); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
    }
    function place(w, ht) {
      const H = Math.ceil(ht / 8) * 8; let at = null, on = null;
      for (const p of pages) for (const r of p.rows) if (H <= r.h && H > r.h * .6 && r.x + w <= PAGE && (!at || r.h < at.h)) { at = r; on = p; }
      if (!at) {
        on = pages.find((p) => p.y + H <= PAGE); if (!on) pages.push(on = { t: texture(PAGE, PAGE, true), rows: [], y: 0 });
        on.rows.push(at = { y: on.y, h: H, x: 0 }); on.y += H;
      }
      at.x += w; return { p: on, x: at.x - w, y: at.y };
    }
    let cutter = null;
    function find(img) {
      let e = where.get(img);
      if (e && e.v === img._v) return e;
      if (img.tex) { e = { p: { t: img.tex }, x: 0, y: 0, W: img.width, H: img.height, v: img._v, S: null }; where.set(img, e); return e; }
      let w = img.naturalWidth || img.width, ht = img.naturalHeight || img.height; const S = img.solid || null, own = img;
      if (!w || !ht || img.complete === false) return null;
      if (S) {
        if (!cutter) cutter = document.createElement('canvas').getContext('2d');
        cutter.canvas.width = w = S[2]; cutter.canvas.height = ht = S[3]; cutter.drawImage(img, -S[0], -S[1]); img = cutter.canvas;
      }
      if (e) { put(e.p.t, e.x, e.y, img); e.v = img._v; e.p.stale = e.p.mips; return e; }
      if (img._v !== undefined || w > PAGE / 2 || ht > PAGE / 2) {
        const mips = img._v === undefined; e = { p: { t: texture(w, ht, mips), mips, stale: mips }, x: 0, y: 0, W: w, H: ht, v: img._v, S }; alone.push(e.p.t);
      } else { const at = place(w + PAD * 2, ht + PAD * 2); e = { p: at.p, x: at.x + PAD, y: at.y + PAD, W: PAGE, H: PAGE, v: undefined, S }; at.p.stale = at.p.mips = true; }
      put(e.p.t, e.x, e.y, img); where.set(own, e); return e;
    }

    // ---- batches: up to UNITS textures per draw call ----
    let units = [], spans = [], from = 0, viewW = 1, viewH = 1;
    function cut() { if (n > from) spans.push([from, n - from, units]); from = n; units = []; }
    function unit(p) { let i = units.indexOf(p); if (i < 0) { if (units.length === UNITS) cut(); i = units.push(p) - 1; } return i; }
    function room(k) {
      if (n + k <= cap) return;
      while (n + k > cap) cap *= 2;
      const d = new Float32Array(cap * STRIDE); d.set(data); data = d; bytes = new Uint8Array(d.buffer);
      gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferData(gl.ARRAY_BUFFER, d.byteLength, gl.DYNAMIC_DRAW);
    }
    let cr = 0, cg = 0, cb = 0, ca = 0;
    function vert(x, y, u, v, d, w, s) {
      const i = n++ * STRIDE, k = i * 4 + 16;
      data[i] = M[0] * x + M[2] * y + M[4]; data[i + 1] = M[1] * x + M[3] * y + M[5]; data[i + 2] = u; data[i + 3] = v;
      bytes[k] = cr; bytes[k + 1] = cg; bytes[k + 2] = cb; bytes[k + 3] = ca; data[i + 5] = d; data[i + 6] = w; data[i + 7] = s;
    }
    function quad(x0, y0, x1, y1, u0, v0, u1, v1, d, w, s) {
      room(6);
      vert(x0, y0, u0, v0, d, w, s); vert(x1, y0, u1, v0, d, w, s); vert(x0, y1, u0, v1, d, w, s);
      vert(x0, y1, u0, v1, d, w, s); vert(x1, y0, u1, v0, d, w, s); vert(x1, y1, u1, v1, d, w, s);
    }
    function ink(css) {
      const c = colour(css), a = Math.max(0, Math.min(1, c[3] * P.globalAlpha)) * 255;
      cr = c[0] * a; cg = c[1] * a; cb = c[2] * a; ca = P.globalCompositeOperation === 'lighter' ? 0 : a;
    }

    // ---- the context ----
    let M = [1, 0, 0, 1, 0, 0], dash = [], path = [];
    const stack = [], KEEP = ['globalAlpha', 'globalCompositeOperation', 'fillStyle', 'strokeStyle', 'lineWidth', 'lineDashOffset'];
    const scale = () => Math.sqrt(Math.abs(M[0] * M[3] - M[1] * M[2])) || 1;
    const last = () => path[path.length - 1];
    function ellipsePoints(e) {
      const k = Math.max(16, Math.min(96, Math.ceil(Math.sqrt(Math.max(e.rx, e.ry) * scale()) * 5))), out = [], c = Math.cos(e.rot), s = Math.sin(e.rot);
      for (let i = 0; i <= k; i++) { const a = e.a0 + (e.a1 - e.a0) * i / k, x = Math.cos(a) * e.rx, y = Math.sin(a) * e.ry; out.push(e.x + x * c - y * s, e.y + x * s + y * c); }
      return out;
    }
    // a line of constant width; corners are mitred
    function line(q, closed, half) {
      const m = q.length / 2; if (m < 2) return;
      const pad = half + .5 / px, nx = [], ny = [];
      for (let i = 0; i < m; i++) {
        const a = i ? i - 1 : closed ? m - 2 : 0, b = i < m - 1 ? i + 1 : closed ? 1 : i;
        let x1 = q[i * 2] - q[a * 2], y1 = q[i * 2 + 1] - q[a * 2 + 1], x2 = q[b * 2] - q[i * 2], y2 = q[b * 2 + 1] - q[i * 2 + 1];
        const l1 = Math.hypot(x1, y1), l2 = Math.hypot(x2, y2); if (l1) { x1 /= l1; y1 /= l1; } if (l2) { x2 /= l2; y2 /= l2; } if (!l1) { x1 = x2; y1 = y2; } if (!l2) { x2 = x1; y2 = y1; }
        let tx = x1 + x2, ty = y1 + y2; const t = Math.hypot(tx, ty); if (t < .2) { tx = x1; ty = y1; } else { tx /= t; ty /= t; }
        const k = 1 / Math.max(.4, tx * x1 + ty * y1); nx.push(-ty * k); ny.push(tx * k);
      }
      room((m - 1) * 6);
      for (let i = 0; i < m - 1; i++) {
        const ax = q[i * 2], ay = q[i * 2 + 1], bx = q[i * 2 + 2], by = q[i * 2 + 3], j = i + 1;
        vert(ax + nx[i] * pad, ay + ny[i] * pad, 0, 0, pad, half, -1); vert(bx + nx[j] * pad, by + ny[j] * pad, 0, 0, pad, half, -1); vert(ax - nx[i] * pad, ay - ny[i] * pad, 0, 0, -pad, half, -1);
        vert(ax - nx[i] * pad, ay - ny[i] * pad, 0, 0, -pad, half, -1); vert(bx + nx[j] * pad, by + ny[j] * pad, 0, 0, pad, half, -1); vert(bx - nx[j] * pad, by - ny[j] * pad, 0, 0, -pad, half, -1);
      }
    }
    function dashed(q, half) {
      const total = dash.reduce((a, b) => a + b, 0); if (!(total > .5)) { line(q, false, half); return; }
      let at = ((P.lineDashOffset % total) + total) % total, k = 0; while (at >= dash[k]) { at -= dash[k]; k = (k + 1) % dash.length; }
      let left = dash[k] - at, run = k % 2 ? null : [q[0], q[1]];
      for (let i = 2; i < q.length; i += 2) {
        let x = q[i - 2], y = q[i - 1]; const X = q[i], Y = q[i + 1]; let len = Math.hypot(X - x, Y - y);
        while (len > left) { const f = left / len; x += (X - x) * f; y += (Y - y) * f; len -= left; if (run) { run.push(x, y); line(run, false, half); run = null; } else run = [x, y]; k = (k + 1) % dash.length; left = dash[k] || .001; }
        left -= len; if (run) run.push(X, Y);
      }
      if (run && run.length > 2) line(run, false, half);
    }
    function round(e, w) {   // a whole ellipse is one quad, its shape is worked out per pixel
      const o = w + 1 / px, X = e.rx + o, Y = e.ry + o, m = M; if (e.rx <= 0 || e.ry <= 0) return;
      const c = Math.cos(e.rot), s = Math.sin(e.rot), k = scale();
      M = [m[0] * c + m[2] * s, m[1] * c + m[3] * s, m[2] * c - m[0] * s, m[3] * c - m[1] * s, m[0] * e.x + m[2] * e.y + m[4], m[1] * e.x + m[3] * e.y + m[5]];
      room(6); const t = w ? -2 - w * k : -2, q = (x, y) => vert(x, y, x * k, y * k, e.rx * k, e.ry * k, t);
      q(-X, -Y); q(X, -Y); q(-X, Y); q(-X, Y); q(X, -Y); q(X, Y); M = m;
    }

    let px = 1, target = null;
    const P = {
      globalAlpha: 1, globalCompositeOperation: 'source-over', fillStyle: '#000', strokeStyle: '#000', lineWidth: 1, lineDashOffset: 0, imageSmoothingEnabled: true, imageSmoothingQuality: 'high',
      begin(w, ht) { viewW = w; viewH = ht; px = F.pixels ? F.pixels[0] / w : 1; n = from = 0; spans = []; units = []; stack.length = 0; M = [1, 0, 0, 1, 0, 0]; dash = []; path = []; P.globalAlpha = 1; P.globalCompositeOperation = 'source-over'; },
      save() { stack.push([M, dash, ...KEEP.map((k) => P[k])]); },
      restore() { const s = stack.pop(); if (!s) return; M = s[0]; dash = s[1]; KEEP.forEach((k, i) => { P[k] = s[i + 2]; }); },
      transform(a, b, c, d, e, f) { const m = M; M = [m[0] * a + m[2] * b, m[1] * a + m[3] * b, m[0] * c + m[2] * d, m[1] * c + m[3] * d, m[0] * e + m[2] * f + m[4], m[1] * e + m[3] * f + m[5]]; },
      setTransform(a, b, c, d, e, f) { M = [a, b, c, d, e, f]; },
      translate(x, y) { P.transform(1, 0, 0, 1, x, y); }, scale(x, y) { P.transform(x, 0, 0, y, 0, 0); },
      rotate(a) { const c = Math.cos(a), s = Math.sin(a); P.transform(c, s, -s, c, 0, 0); },
      setLineDash(d) { dash = d.length % 2 ? d.concat(d) : d; },
      beginPath() { path = []; },
      moveTo(x, y) { path.push({ q: [x, y] }); }, lineTo(x, y) { const s = last(); if (s && s.q) s.q.push(x, y); else path.push({ q: [x, y] }); },
      closePath() { const s = last(); if (s && s.q && !s.closed) { s.q.push(s.q[0], s.q[1]); s.closed = true; } },
      ellipse(x, y, rx, ry, rot = 0, a0 = 0, a1 = Math.PI * 2) { path.push({ e: { x, y, rx, ry, rot, a0, a1 }, whole: Math.abs(a1 - a0) > 6.28 }); },
      arc(x, y, r, a0, a1) { P.ellipse(x, y, r, r, 0, a0, a1); },
      rect(x, y, w, ht) { path.push({ q: [x, y, x + w, y, x + w, y + ht, x, y + ht, x, y], closed: true }); },
      stroke() {
        ink(P.strokeStyle); if (!ca && !cr && !cg && !cb) return; const w = P.lineWidth;
        for (const s of path) { if (s.whole && !dash.length) { round(s.e, w); continue; } const q = s.q || ellipsePoints(s.e); if (dash.length) dashed(q, w / 2); else line(q, s.closed || s.whole, w / 2); }
      },
      fill() {
        ink(P.fillStyle);
        for (const s of path) {
          if (s.whole) { round(s.e, 0); continue; }
          const q = s.q || ellipsePoints(s.e), m = q.length / 2; if (m < 3) continue;
          room((m - 2) * 3); for (let i = 1; i < m - 1; i++) for (const j of [0, i, i + 1]) vert(q[j * 2], q[j * 2 + 1], 0, 0, 0, 1e4, -1);
        }
      },
      fillRect(x, y, w, ht) { ink(P.fillStyle); quad(x, y, x + w, y + ht, 0, 0, 0, 0, 0, 1e4, -1); },
      drawImage(img, ...a) {
        const e = find(img); if (!e || P.globalAlpha <= 0) return;
        const w = img.naturalWidth || img.width, ht = img.naturalHeight || img.height;
        let sx = 0, sy = 0, sw = w, sh = ht, x = a[0], y = a[1], dw = w, dh = ht;
        if (a.length >= 8) { [sx, sy, sw, sh, x, y, dw, dh] = a; } else if (a.length >= 4) { dw = a[2]; dh = a[3]; }
        const S = e.S; let ox = 0, oy = 0;
        if (S) {   // only what lies in the solid part
          const kx = dw / sw, ky = dh / sh, l = Math.max(sx, S[0]), t = Math.max(sy, S[1]), r = Math.min(sx + sw, S[0] + S[2]), b = Math.min(sy + sh, S[1] + S[3]); if (r <= l || b <= t) return;
          x += (l - sx) * kx; y += (t - sy) * ky; dw = (r - l) * kx; dh = (b - t) * ky; sx = l; sy = t; sw = r - l; sh = b - t; ox = S[0]; oy = S[1];
        }
        const al = Math.min(1, P.globalAlpha) * 255; cr = cg = cb = al; ca = P.globalCompositeOperation === 'lighter' ? 0 : al;
        const part = sw < (S ? S[2] : w) || sh < (S ? S[3] : ht) ? .5 : 0;   // a cell of a sheet must not pick up its neighbour
        const s = unit(e.p) + (img._soft ? 32 : 0);
        quad(x, y, x + dw, y + dh, (e.x + sx - ox + part) / e.W, (e.y + sy - oy + part) / e.H, (e.x + sx - ox + sw - part) / e.W, (e.y + sy - oy + sh - part) / e.H, w, ht, s);
      },

      // Puts a picture on the GPU ahead of time
      preload(img) { if (img) find(img); },
      // The same under another name: from now on draw `name` ({ width, height }), img can go
      adopt(name, img) { const e = find(img); if (e) where.set(name, e); },
      // Mipmaps of everything that is new; also part of every frame
      settle() { for (const p of pages) if (p.stale) { gl.bindTexture(gl.TEXTURE_2D, p.t); gl.generateMipmap(gl.TEXTURE_2D); p.stale = false; } },
      // Forget all pictures (a new battle brings other armies)
      reset() { for (const p of pages) gl.deleteTexture(p.t); for (const t of alone) gl.deleteTexture(t); pages = []; alone = []; where = new WeakMap(); n = from = 0; spans = []; units = []; },
      get pages() { return pages.length; }, get calls() { return spans.length; }, get verts() { return n; },

      // called by F.render: paints the frame into the layer's texture
      flush(w, ht) {
        if (!target || target.w !== w || target.h !== ht) {
          if (target) { gl.deleteTexture(target.t); gl.deleteFramebuffer(target.f); }
          const t = h.mkTex(w, ht, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE); target = { t, f: h.fbo(t), w, h: ht };
        }
        cut(); P.settle(); gl.activeTexture(gl.TEXTURE0);
        for (const s of spans) for (const p of s[2]) if (p.stale) { gl.bindTexture(gl.TEXTURE_2D, p.t); gl.generateMipmap(gl.TEXTURE_2D); p.stale = false; }
        h.bind(target.f, w, ht); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
        if (n) {
          h.use(F.prog('painter', VS, FS)); h.f2('uV', viewW, viewH); h.f1('uS', w / viewW);
          gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
          gl.bindBuffer(gl.ARRAY_BUFFER, buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, data, 0, n * STRIDE);
          gl.bindVertexArray(va);
          for (const [a, k, us] of spans) { for (let i = 0; i < UNITS; i++) h.tex(i, 'u' + i, us[i] ? us[i].t : h.blank); gl.drawArrays(gl.TRIANGLES, a, k); }
          gl.disable(gl.BLEND);
        }
        return target;
      }
    };
    return P;
  };
})();
