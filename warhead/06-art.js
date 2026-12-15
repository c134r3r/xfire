'use strict';
// ============================================================
// WARHEAD - playfield art
// The static playfield (paint, inserts, rails, rubbers, apron) and the
// plastic ramps are painted once into canvases at screen resolution and
// repainted on resize. Vehicle art comes from the baked Ironclad sprite
// pack (assets/sprites/ironclad.bundle.js); without it the table still
// works, the murals are just left out.
// ============================================================
const Art = {
  pack: {}, ready: false, sheets: new Map(),
  load(done) {
    const A = window.IRONCLAD_ASSETS;
    if (!A) { this.ready = true; done(); return; }
    let left = 0;
    const fin = () => { if (--left === 0) { this.ready = true; done(); } };
    for (const n of ['tank', 'boss', 'heli', 'apc', 'truck', 'buggy', 'turret190', 'crate', 'barrel', 'dozer']) {
      const e = A[n];
      if (!e) continue;
      const p = { cell: e.cell, dirs: e.dirs, color: new Image(), mask: new Image() };
      left += 2;
      p.color.onload = p.mask.onload = fin;
      p.color.onerror = p.mask.onerror = fin;
      p.color.src = e.color; p.mask.src = e.mask;
      this.pack[n] = p;
    }
    if (!left) { this.ready = true; done(); }
  },
  packImg(n) { const p = this.pack[n]; return p && p.color.complete && p.color.naturalWidth ? p.color : null; },
  // one direction of a pack sprite, paint mask tinted with `color`
  cell(n, dir, color) {
    const key = n + '|' + dir + '|' + color;
    if (this.sheets.has(key)) return this.sheets.get(key);
    const p = this.pack[n];
    if (!p || !p.color.naturalWidth) return null;
    const c = p.cell * 2;
    const out = mkCanvas(c, c), g = out.getContext('2d');
    g.drawImage(p.color, dir * c, 0, c, c, 0, 0, c, c);
    if (color && p.mask.naturalWidth) {
      try {
        const m = mkCanvas(c, c), mg = m.getContext('2d');
        mg.drawImage(p.mask, dir * c, 0, c, c, 0, 0, c, c);
        const d = mg.getImageData(0, 0, c, c), a = d.data;
        for (let i = 0; i < a.length; i += 4) { a[i + 3] = a[i] > 6 ? a[i] : 0; a[i] = a[i + 1] = a[i + 2] = 0; }
        mg.putImageData(d, 0, 0);
        mg.globalCompositeOperation = 'source-in';
        mg.fillStyle = color; mg.fillRect(0, 0, c, c);
        g.globalCompositeOperation = 'multiply'; g.drawImage(m, 0, 0);
        g.globalCompositeOperation = 'destination-in';
        g.drawImage(p.color, dir * c, 0, c, c, 0, 0, c, c);
      } catch (e) { /* tainted canvas: keep the untinted sprite */ }
    }
    this.sheets.set(key, out);
    return out;
  }
};

// a deterministic random for paint, so the table looks the same every load
function seeded(seed) { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; }

function railStroke(g, ax, ay, bx, by, r, mat) {
  g.lineCap = 'round';
  g.beginPath(); g.moveTo(ax + 1.5, ay + 2.5); g.lineTo(bx + 1.5, by + 2.5);
  g.strokeStyle = 'rgba(0,0,0,0.45)'; g.lineWidth = r * 2 + 1.5; g.stroke();
  g.beginPath(); g.moveTo(ax, ay); g.lineTo(bx, by);
  if (mat === 'plastic') { g.strokeStyle = 'rgba(255,170,90,0.55)'; g.lineWidth = r * 2; g.stroke(); g.strokeStyle = 'rgba(255,235,210,0.7)'; g.lineWidth = 1; g.stroke(); return; }
  if (mat === 'rubber') { g.strokeStyle = '#121010'; g.lineWidth = r * 2; g.stroke(); g.strokeStyle = 'rgba(255,255,255,0.18)'; g.lineWidth = 1; g.stroke(); return; }
  g.strokeStyle = '#5d6166'; g.lineWidth = r * 2; g.stroke();
  g.beginPath(); g.moveTo(ax - 0.6, ay - 0.6); g.lineTo(bx - 0.6, by - 0.6);
  g.strokeStyle = '#d8dde2'; g.lineWidth = Math.max(1, r * 0.8); g.stroke();
}
function postDraw(g, x, y, r) {
  g.fillStyle = 'rgba(0,0,0,0.45)'; g.beginPath(); g.arc(x + 1.5, y + 2.5, r + 1, 0, TAU); g.fill();
  g.fillStyle = '#141111'; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
  g.strokeStyle = 'rgba(255,255,255,0.25)'; g.lineWidth = 0.9; g.beginPath(); g.arc(x, y, r - 0.8, Math.PI * 1.1, Math.PI * 1.7); g.stroke();
  g.fillStyle = '#b9bec4'; g.beginPath(); g.arc(x, y, r * 0.42, 0, TAU); g.fill();
  g.fillStyle = '#fff'; g.beginPath(); g.arc(x - r * 0.12, y - r * 0.14, r * 0.14, 0, TAU); g.fill();
}
function stencil(g, text, x, y, size, color, ang = 0, spacing = 0.12) {
  g.save();
  g.translate(x, y); g.rotate(ang);
  g.font = `900 ${size}px ${'Arial Black, Arial, sans-serif'}`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  if ('letterSpacing' in g) g.letterSpacing = (size * spacing) + 'px';
  g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillText(text, 1, 1.5);
  g.fillStyle = color; g.fillText(text, 0, 0);
  g.restore();
}
function insertPath(g, l) {
  g.beginPath();
  if (l.shape === 'round') { g.arc(0, 0, l.w, 0, TAU); return; }
  if (l.shape === 'rect') { const w = l.w, h = l.h; g.roundRect ? g.roundRect(-w / 2, -h / 2, w, h, 3) : g.rect(-w / 2, -h / 2, w, h); return; }
  // arrow pointing along +x (rotated by ang)
  const L = l.h, W = l.w;
  g.moveTo(L / 2, 0); g.lineTo(-L / 6, -W / 2); g.lineTo(-L / 6, -W / 4.5); g.lineTo(-L / 2, -W / 4.5);
  g.lineTo(-L / 2, W / 4.5); g.lineTo(-L / 6, W / 4.5); g.lineTo(-L / 6, W / 2); g.closePath();
}
// unlit insert: dark coloured plastic with a gloss line; lit ones are drawn live
function insertDraw(g, l, lit) {
  g.save();
  g.translate(l.x, l.y);
  g.rotate(l.shape === 'arrow' ? l.ang : 0);
  insertPath(g, l);
  if (lit) {
    g.fillStyle = shade(l.color, 35); g.fill();
    g.strokeStyle = shade(l.color, 70); g.lineWidth = 1; g.stroke();
    // labels printed inside the insert stay readable when it lights up
    if (l.label && (l.id.startsWith('lane') || (l.shape === 'rect' && !l.id.startsWith('cmd')))) {
      g.font = l.id.startsWith('lane') ? '800 8px Arial, sans-serif' : '800 5.2px Arial, sans-serif';
      g.textAlign = 'center'; g.textBaseline = 'middle';
      g.fillStyle = 'rgba(30,14,6,0.85)';
      g.fillText(l.label, 0, 0.5);
    }
  } else {
    g.fillStyle = shade(l.color, -72); g.fill();
    g.strokeStyle = 'rgba(0,0,0,0.75)'; g.lineWidth = 1.4; g.stroke();
    g.save(); g.clip();
    const gr = g.createLinearGradient(0, -l.h / 2 - l.w, 0, l.h / 2 + l.w);
    gr.addColorStop(0, rgba(l.color, 0.32)); gr.addColorStop(0.5, rgba(l.color, 0.08)); gr.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = gr; g.fillRect(-40, -40, 80, 80);
    g.restore();
  }
  g.restore();
  if (l.label && !lit) {
    const fs = l.small ? 6.2 : 7;
    let lx = l.x, ly = l.y;
    if (l.shape === 'arrow') ly = l.y + l.h / 2 + 8;
    else if (l.shape === 'rect') ly = l.y + l.h / 2 + 6;
    else ly = l.y + l.w + 6;
    if (l.id.startsWith('lane')) ly = l.y;   // the letter sits inside the lamp
    g.save();
    g.font = `800 ${l.id.startsWith('lane') ? 8 : fs}px Arial, sans-serif`;
    g.textAlign = 'center'; g.textBaseline = 'middle';
    g.fillStyle = l.id.startsWith('lane') ? 'rgba(0,0,0,0.7)' : 'rgba(243,233,220,0.85)';
    if (l.shape === 'rect' && !l.id.startsWith('cmd')) { g.font = `800 5.2px Arial, sans-serif`; ly = l.y; g.fillStyle = 'rgba(255,255,255,0.75)'; }
    g.fillText(l.label, lx, ly + 0.5);
    g.restore();
  }
}

Art.paintPlayfield = function (scale) {
  const c = mkCanvas(TW * scale, TH * scale), g = c.getContext('2d');
  g.scale(scale, scale);
  const rnd = seeded(1977);

  // ---- base: rusted steel and desert under a burning sky ----
  const sky = g.createLinearGradient(0, 0, 0, TH);
  sky.addColorStop(0, '#3b1a0e'); sky.addColorStop(0.18, '#6e2c12'); sky.addColorStop(0.32, '#8a4a22');
  sky.addColorStop(0.5, '#5a3a22'); sky.addColorStop(0.78, '#3a2618'); sky.addColorStop(1, '#1d130c');
  g.fillStyle = sky; g.fillRect(0, 0, TW, TH);
  // the sun behind the top arc
  const sun = g.createRadialGradient(282, 150, 10, 282, 150, 260);
  sun.addColorStop(0, 'rgba(255,200,110,0.65)'); sun.addColorStop(0.25, 'rgba(255,140,60,0.35)'); sun.addColorStop(1, 'rgba(255,120,40,0)');
  g.fillStyle = sun; g.fillRect(0, 0, TW, 500);
  // ridgelines
  for (let k = 0; k < 3; k++) {
    g.beginPath();
    const base = 300 + k * 70;
    g.moveTo(0, base + 40);
    for (let x = 0; x <= TW; x += 16) g.lineTo(x, base - Math.sin(x * 0.012 + k * 2) * 26 - Math.sin(x * 0.05 + k) * 8 - rnd() * 6);
    g.lineTo(TW, TH); g.lineTo(0, TH); g.closePath();
    g.fillStyle = ['rgba(70,34,18,0.55)', 'rgba(56,30,18,0.6)', 'rgba(44,26,16,0.7)'][k];
    g.fill();
  }
  // grit and dunes
  for (let i = 0; i < 1600; i++) {
    const x = rnd() * TW, y = 280 + rnd() * (TH - 280);
    g.fillStyle = rnd() > 0.5 ? 'rgba(255,190,120,0.05)' : 'rgba(0,0,0,0.08)';
    g.fillRect(x, y, 1 + rnd() * 3, 1);
  }
  for (let i = 0; i < 9; i++) {
    const y = 520 + i * 55;
    g.strokeStyle = 'rgba(255,170,100,0.05)'; g.lineWidth = 2;
    g.beginPath(); g.moveTo(0, y);
    for (let x = 0; x <= TW; x += 20) g.lineTo(x, y + Math.sin(x * 0.02 + i) * 8);
    g.stroke();
  }

  // ---- murals from the Ironclad pack ----
  const mural = (n, dir, color, x, y, size, alpha) => {
    const s = Art.cell(n, dir, color);
    if (!s) return;
    g.save();
    g.globalAlpha = alpha * 0.5;
    g.filter = 'blur(3px)';
    g.drawImage(s, x - size / 2 + 6, y - size / 2 + 9, size, size);
    g.filter = 'none';
    g.globalAlpha = alpha;
    g.drawImage(s, x - size / 2, y - size / 2, size, size);
    g.restore();
  };
  mural('boss', 12, '#7c1f18', 262, 660, 190, 0.34);
  mural('heli', 9, '#556048', 166, 300, 120, 0.55);
  mural('heli', 11, '#556048', 410, 380, 86, 0.4);
  mural('tank', 4, '#3f93a8', 430, 690, 92, 0.42);
  mural('apc', 13, '#7a5a3a', 110, 470, 86, 0.38);
  mural('dozer', 12, '#8e2f24', 380, 560, 70, 0.32);
  // warm wash over the murals so they read as printed art, not toys
  g.fillStyle = 'rgba(120,50,20,0.16)'; g.fillRect(0, 0, TW, TH);

  // ---- stencils and markings ----
  stencil(g, 'WARHEAD', XC, 790, 30, 'rgba(255,122,46,0.85)', 0, 0.2);
  stencil(g, 'WASTELAND PINBALL', XC, 812, 7.5, 'rgba(243,233,220,0.55)', 0, 0.4);
  stencil(g, 'REACTOR', 324, 330, 9, 'rgba(77,255,166,0.55)', 0, 0.3);
  stencil(g, 'COMMAND', 466, 525, 7, 'rgba(255,90,70,0.7)', -Math.PI / 2, 0.3);
  stencil(g, 'BARRICADE', XC, 456, 6.5, 'rgba(255,207,58,0.75)', 0, 0.3);
  stencil(g, 'AMMO', 122, 624, 7, 'rgba(255,90,70,0.85)', 0, 0.25);
  stencil(g, 'BONUS', XC, 708, 6, 'rgba(255,179,92,0.7)', 0, 0.4);
  stencil(g, 'MISSIONS', XC, 624, 6, 'rgba(63,169,255,0.8)', 0, 0.4);
  // hazard bands along the inlanes
  for (const m of [false, true]) {
    g.save();
    g.beginPath();
    const X = (x) => m ? mirrorX(x) : x;
    g.moveTo(X(66), 880); g.lineTo(X(150), 944); g.lineTo(X(150), 954); g.lineTo(X(66), 890); g.closePath();
    g.clip();
    for (let i = -20; i < 40; i++) { g.fillStyle = i % 2 ? '#1c1a16' : '#c8a23c'; g.beginPath(); g.moveTo(X(40 + i * 6), 860); g.lineTo(X(46 + i * 6), 860); g.lineTo(X(86 + i * 6), 960); g.lineTo(X(80 + i * 6), 960); g.closePath(); g.fill(); }
    g.restore();
  }

  // ---- shooter lane ----
  g.fillStyle = 'rgba(10,6,4,0.6)'; g.fillRect(505, 330, 39, 710);
  for (let y = 420; y < 960; y += 60) {
    g.fillStyle = 'rgba(255,122,46,0.35)';
    g.beginPath(); g.moveTo(524, y - 10); g.lineTo(532, y + 2); g.lineTo(516, y + 2); g.closePath(); g.fill();
  }
  stencil(g, 'LAUNCH', 524, 900, 6, 'rgba(255,179,92,0.8)', -Math.PI / 2, 0.3);

  // ---- holes ----
  // bunker: sandbag ring around a dark pit
  g.fillStyle = 'rgba(0,0,0,0.85)'; g.beginPath(); g.arc(T.bunker.x, T.bunker.y, 15, 0, TAU); g.fill();
  const pit = g.createRadialGradient(T.bunker.x - 3, T.bunker.y - 4, 2, T.bunker.x, T.bunker.y, 15);
  pit.addColorStop(0, 'rgba(255,170,60,0.25)'); pit.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = pit; g.fill();
  // saucer: steel cup
  const s = T.saucer;
  g.fillStyle = '#0d0b0a'; g.beginPath(); g.arc(s.x, s.y, 14, 0, TAU); g.fill();
  g.strokeStyle = '#9aa0a6'; g.lineWidth = 2.5; g.beginPath(); g.arc(s.x, s.y, 14, 0, TAU); g.stroke();
  g.strokeStyle = 'rgba(255,255,255,0.5)'; g.lineWidth = 1; g.beginPath(); g.arc(s.x, s.y, 14, Math.PI * 1.1, Math.PI * 1.6); g.stroke();

  // ---- inserts (unlit) ----
  for (const l of INSERTS) if (l.id !== 'ammo') insertDraw(g, l, false);

  // ---- slingshot plastics ----
  for (const sl of T.slings) {
    const { A, B, C } = sl;
    g.beginPath(); g.moveTo(A[0], A[1]); g.lineTo(B[0], B[1]); g.lineTo(C[0], C[1]); g.closePath();
    const gr = g.createLinearGradient(A[0], A[1], C[0], C[1]);
    gr.addColorStop(0, 'rgba(255,140,60,0.75)'); gr.addColorStop(1, 'rgba(160,50,20,0.85)');
    g.fillStyle = gr; g.fill();
    g.strokeStyle = 'rgba(255,220,180,0.6)'; g.lineWidth = 1; g.stroke();
    stencil(g, '!', (A[0] + B[0] + C[0]) / 3, (A[1] + B[1] + C[1]) / 3 + 2, 14, 'rgba(30,14,6,0.75)', 0, 0);
  }

  // ---- rails, guides, posts ----
  for (const col of COLL) {
    if (!col.draw || col.kind === 'gate' || col.kind === 'drop' || col.kind === 'cmd' || col.kind === 'bumper' || col.kind === 'plunger') continue;
    if (col.kind === 'sling') continue;
    if (col.t === 's') railStroke(g, col.ax, col.ay, col.bx, col.by, col.r, col.mat);
  }
  for (const col of COLL) if (col.t === 'c' && col.draw && col.kind === 'post') postDraw(g, col.x, col.y, col.r);
  for (const sl of T.slings) for (const p of [sl.A, sl.B, sl.C]) postDraw(g, p[0], p[1], 6);

  // ---- outer shell: chrome edge of the cabinet ----
  g.save();
  g.beginPath();
  g.moveTo(20, TH);
  g.lineTo(20, 272);
  g.arc(282, 272, 262, Math.PI, TAU);
  g.lineTo(544, TH);
  g.lineTo(TW + 10, TH); g.lineTo(TW + 10, -10); g.lineTo(-10, -10); g.lineTo(-10, TH);
  g.closePath();
  const wood = g.createLinearGradient(0, 0, TW, 0);
  wood.addColorStop(0, '#2a1d16'); wood.addColorStop(0.5, '#3a2a20'); wood.addColorStop(1, '#2a1d16');
  g.fillStyle = wood; g.fill();
  g.restore();
  g.save();
  g.beginPath(); g.moveTo(20, TH); g.lineTo(20, 272); g.arc(282, 272, 262, Math.PI, TAU); g.lineTo(544, TH);
  g.strokeStyle = 'rgba(0,0,0,0.6)'; g.lineWidth = 9; g.stroke();
  g.strokeStyle = '#9aa0a6'; g.lineWidth = 4; g.stroke();
  g.strokeStyle = 'rgba(255,255,255,0.55)'; g.lineWidth = 1.2; g.stroke();
  g.restore();

  // ---- apron ----
  g.save();
  g.beginPath();
  g.moveTo(16, 1040); g.lineTo(16, 960); g.lineTo(154, 960); g.lineTo(176, 1000); g.lineTo(344, 1000); g.lineTo(366, 960); g.lineTo(502, 960); g.lineTo(502, 1040); g.closePath();
  const ap = g.createLinearGradient(0, 960, 0, 1040);
  ap.addColorStop(0, '#4a4e52'); ap.addColorStop(0.08, '#2c2f32'); ap.addColorStop(1, '#17191b');
  g.fillStyle = ap; g.fill();
  g.strokeStyle = '#a7adb3'; g.lineWidth = 1.5; g.stroke();
  // rules cards
  const card = (x, lines) => {
    g.fillStyle = '#e8dcc4'; g.fillRect(x, 975, 118, 52);
    g.strokeStyle = '#7a5a3a'; g.lineWidth = 1; g.strokeRect(x + 2, 977, 114, 48);
    g.fillStyle = '#2a1a10'; g.font = '800 6.2px Arial, sans-serif'; g.textAlign = 'left'; g.textBaseline = 'top';
    lines.forEach((ln, i) => g.fillText(ln, x + 6, 981 + i * 8.2));
  };
  card(26, ['BARRICADE OPENS BUNKER', '3 LOCKS = MULTIBALL', 'RAMPS ARM THE CANNON', 'AMMO HOLE LOADS IT', 'LAUNCH BUTTON FIRES']);
  card(376, ['2 ORBITS LIGHT MISSION', 'MISSIONS LIGHT EXTRA BALL', 'W-A-R RAISES BONUS X', 'W-A-R RELIGHTS KICKBACK', '3 BALLS PER GAME']);
  stencil(g, 'WARHEAD', XC, 1022, 14, 'rgba(255,122,46,0.9)', 0, 0.3);
  g.restore();

  // ---- general illumination: warm pools along the sides, vignette ----
  const vg = g.createRadialGradient(XC, 560, 200, XC, 560, 720);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.5)');
  g.fillStyle = vg; g.fillRect(0, 0, TW, TH);
  return c;
};

// clear plastic ramps and wire rails, drawn over the balls on the playfield
Art.paintRamps = function (scale) {
  const c = mkCanvas(TW * scale, TH * scale), g = c.getContext('2d');
  g.scale(scale, scale);
  g.lineCap = 'round'; g.lineJoin = 'round';
  const path = (r, off = 0) => {
    g.beginPath();
    r.pts.forEach((p, i) => { const x = p[0] + p[2] * 0.12 + off, y = p[1] - p[2] * 0.18 + off; i ? g.lineTo(x, y) : g.moveTo(x, y); });
  };
  for (const key of ['bunker', 'supply', 'ridge']) {
    const r = RAILS[key];
    // shadow on the playfield
    g.save(); g.translate(5, 8); path(r); g.strokeStyle = 'rgba(0,0,0,0.25)'; g.lineWidth = r.wire ? 6 : 30; g.stroke(); g.restore();
    if (r.wire) {
      for (const o of [-4, 4]) {
        g.save(); g.translate(o * 0.7, o * 0.7);
        path(r); g.strokeStyle = '#3a3d40'; g.lineWidth = 2.4; g.stroke();
        path(r); g.strokeStyle = '#dfe4e8'; g.lineWidth = 1.1; g.stroke();
        g.restore();
      }
      continue;
    }
    // plastic channel: tinted body, bright edges
    path(r); g.strokeStyle = rgba(r.color, 0.22); g.lineWidth = 28; g.stroke();
    path(r); g.strokeStyle = rgba('#ffffff', 0.08); g.lineWidth = 18; g.stroke();
    for (const side of [-1, 1]) {
      g.save(); g.translate(side * 9.5, side * -4);
      path(r); g.strokeStyle = rgba(r.color, 0.85); g.lineWidth = 2.2; g.stroke();
      path(r); g.strokeStyle = 'rgba(255,255,255,0.45)'; g.lineWidth = 0.8; g.stroke();
      g.restore();
    }
    // name plate at the ramp mouth
    const p0 = r.pts[0];
    stencil(g, r.name, p0[0], p0[1] + 14, 6, '#fff', 0, 0.2);
  }
  return c;
};
