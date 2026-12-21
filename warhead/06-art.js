'use strict';
// ============================================================
// WARHEAD - playfield art
// The painted playfield (paint, murals, inserts, holes, apron) is drawn
// once per resize in table units; 07b-scene.js warps it into the 3D
// view and builds the raised parts on top of it. The centre art is the XFire
// key art (assets/keyart.bundle.js); the cannon's turret comes from the baked
// Ironclad sprite pack (assets/sprites/ironclad.bundle.js). Without either
// the table still works, the art is just left out.
// ============================================================
const Art = {
  pack: {}, ready: false, sheets: new Map(),
  load(done) {
    const A = window.IRONCLAD_ASSETS;
    if (!A) { this.ready = true; done(); return; }
    let left = 0;
    const fin = () => { if (--left === 0) { this.ready = true; done(); } };
    for (const n of ['turret190', 'turret135']) {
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

function stencil(g, text, x, y, size, color, ang = 0, spacing = 0.12) {
  g.save();
  g.translate(x, y); g.rotate(ang);
  g.font = `900 ${size}px ${'Arial Black, Arial, sans-serif'}`;
  g.textAlign = 'center'; g.textBaseline = 'middle';
  if ('letterSpacing' in g) g.letterSpacing = (size * spacing) + 'px';
  g.fillStyle = 'rgba(0,0,0,0.55)'; g.fillText(text, 1, 1.5);
  g.lineJoin = 'round'; g.lineWidth = Math.max(1.2, size * 0.14); g.strokeStyle = 'rgba(12,6,3,0.8)'; g.strokeText(text, 0, 0);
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
    // the bulb underneath makes a hot spot; the plastic saturates toward the
    // edge, which sits a little sunk in the clear coat (dark rim, bright bevel)
    const R = l.shape === 'round' ? l.w : Math.max(l.w, l.h) * 0.62;
    const gr = g.createRadialGradient(-R * 0.08, -R * 0.08, 0, 0, 0, R);
    gr.addColorStop(0, '#fffaf2'); gr.addColorStop(0.22, shade(l.color, 62)); gr.addColorStop(0.65, shade(l.color, 28)); gr.addColorStop(1, shade(l.color, 5));
    g.fillStyle = gr; g.fill();
    g.strokeStyle = shade(l.color, -45); g.lineWidth = 1.3; g.stroke();
    g.save(); g.clip();
    g.strokeStyle = 'rgba(255,255,255,0.45)'; g.lineWidth = 0.8;
    g.translate(-0.5, -0.6); insertPath(g, l); g.stroke();
    g.restore();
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
    // the clear coat catches the room light in a small glint
    const R = l.shape === 'round' ? l.w : Math.min(l.w, l.h) * 0.5;
    const gl = g.createRadialGradient(-R * 0.35, -R * 0.4, 0, -R * 0.35, -R * 0.4, R * 0.55);
    gl.addColorStop(0, 'rgba(255,255,255,0.22)'); gl.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = gl; g.fillRect(-40, -40, 80, 80);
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
    else if (!l.id.startsWith('lane')) { g.lineJoin = 'round'; g.lineWidth = 2.2; g.strokeStyle = 'rgba(10,5,2,0.85)'; g.strokeText(l.label, lx, ly + 0.5); g.fillStyle = '#f6ead8'; }
    g.fillText(l.label, lx, ly + 0.5);
    g.restore();
  }
}

// lit: printed for the GPU table (07e-gl.js), which brings its own light, holes and apron relief
Art.paintPlayfield = function (scale, lit = false) {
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

  // ---- centre art: the XFire key art (battle and cable field below its logo) ----
  // Stretched vertically in table units: the camera's foreshortening takes
  // most of that back out, so on screen it keeps roughly its proportions.
  // Kept dark and soft-edged so inserts and the ball stay the brightest things.
  if (backglass.complete && backglass.naturalWidth) {
    const iw = backglass.naturalWidth, ih = backglass.naturalHeight;
    const band = (sy0, sy1, dy, dh, f0, f1, alpha) => {
      const t = mkCanvas(Math.ceil(TW * scale), Math.ceil(dh * scale)), tg = t.getContext('2d');
      tg.drawImage(backglass, iw * 0.04, ih * sy0, iw * 0.92, ih * (sy1 - sy0), 0, 0, t.width, t.height);
      tg.globalCompositeOperation = 'destination-in';
      const m = tg.createLinearGradient(0, 0, 0, t.height);
      m.addColorStop(0, 'rgba(0,0,0,0)'); m.addColorStop(f0, 'rgba(0,0,0,1)');
      m.addColorStop(1 - f1, 'rgba(0,0,0,1)'); m.addColorStop(1, 'rgba(0,0,0,0)');
      tg.fillStyle = m; tg.fillRect(0, 0, t.width, t.height);
      g.globalAlpha = alpha; g.drawImage(t, 0, dy, TW, dh); g.globalAlpha = 1;
    };
    band(0.40, 0.72, 392, 268, 0.28, 0.12, lit ? 1 : 0.92);
    band(0.69, 1.0, 628, 300, 0.12, 0.2, lit ? 0.95 : 0.8);
    // print it into the paint: darker, warmer, lower contrast than the original
    if (!lit) { g.fillStyle = 'rgba(40,16,6,0.28)'; g.fillRect(0, 380, TW, 560); }
  }

  // ---- insert field: the art is shaded where the lamps are, like the
  // darker print around the inserts on a real playfield ----
  const field = (x, y, rx, ry, a) => {
    g.save(); g.translate(x, y); g.scale(1, ry / rx);
    const f = g.createRadialGradient(0, 0, rx * 0.2, 0, 0, rx);
    f.addColorStop(0, `rgba(14,7,4,${a})`); f.addColorStop(0.7, `rgba(14,7,4,${a * 0.6})`); f.addColorStop(1, 'rgba(14,7,4,0)');
    g.fillStyle = f; g.fillRect(-rx, -rx, rx * 2, rx * 2); g.restore();
  };
  field(XC, 650, 190, 150, 0.55);
  field(151, 610, 70, 90, 0.5); field(371, 610, 70, 90, 0.5);
  field(XC, 510, 70, 60, 0.5);
  // missions and bonus sit on a steel-framed panel
  g.save();
  g.beginPath(); g.roundRect ? g.roundRect(184, 612, 152, 136, 10) : g.rect(184, 612, 152, 136);
  const pg = g.createLinearGradient(0, 612, 0, 748);
  pg.addColorStop(0, 'rgba(10,6,4,0.78)'); pg.addColorStop(1, 'rgba(24,12,6,0.7)');
  g.fillStyle = pg; g.fill();
  g.lineWidth = 1.6; g.strokeStyle = 'rgba(255,122,46,0.55)'; g.stroke();
  g.lineWidth = 0.8; g.strokeStyle = 'rgba(255,220,180,0.25)'; g.beginPath(); g.moveTo(194, 690); g.lineTo(326, 690); g.stroke();
  g.restore();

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

  // slingshots, rails, posts and ramps are 3D solids now (07b-scene.js)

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
  card(376, ['2 ORBITS LIGHT MISSION', 'MISSIONS LIGHT EXTRA BALL', 'W-A-R: BONUS X, KICKBACK', 'W-A-R STARTS A SPECIAL', 'COMMAND x3 KILLS SENTRY']);
  stencil(g, 'WARHEAD', XC, 1022, 14, 'rgba(255,122,46,0.9)', 0, 0.3);
  g.restore();

  // light and shade are added live (07b-scene.js: drawLight)
  return c;
};
// the inserts as they look with the bulb on, everything else see-through
Art.paintInserts = function (scale) {
  const c = mkCanvas(TW * scale, TH * scale), g = c.getContext('2d');
  g.scale(scale, scale);
  for (const l of INSERTS) insertDraw(g, l, true);
  return c;
};
