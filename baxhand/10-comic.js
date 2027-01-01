'use strict';
// ============================================================
// BAXHAND - what is lettered over the picture: sound words, speech bubbles, the power
// meter, the ring that closes when it is time to hit, and the score plates (HTML).
// ============================================================
const Comic = {
  words: [], bubbles: [], quiet: 0,
  init() { this.cv = $('letters'); this.x = this.cv.getContext('2d'); this.size(); this.listen(); },
  size() { if (!this.cv) return;      // a resize may come while the fonts are still on the way
    const d = Math.min(2, devicePixelRatio || 1); this.d = d; this.cv.width = Math.round(innerWidth * d); this.cv.height = Math.round(innerHeight * d); this.u = clamp(Math.min(innerHeight / 800, innerWidth / 900), 0.55, 1.7); },
  clear() { this.words.length = this.bubbles.length = 0; },
  // at: a point of the world, or [share of width, share of height] of the screen
  word(text, at, { size = 44, col = '#ffd23a', star = null, life = 0.85, rise = 0.6, aside = false, tilt = rand(-0.16, 0.16) } = {}) { if (this.words.length > 7) this.words.shift(); at = at.slice(); if (at.length === 3) for (const w of this.words) if (w.t < 0.5 && w.at.length === 3 && len(sub(w.at, at)) < 1.4) at[2] = w.at[2] + 1.1; this.words.push({ text, at, size, col, star, life, rise, aside, tilt, t: 0, spikes: Array.from({ length: 22 }, () => rand(0.86, 1.14)) }); },
  say(text, at, { life = 2.4, shout = false, color = '#fffdf6', first = false } = {}) { if (this.bubbles.length > 1) { if (!first) return; this.bubbles.shift(); } this.bubbles.push({ text, at: at.slice(), life: life + text.length * 0.02, shout, color, t: 0, side: 0 }); },
  heckle(kind) { if (!View.on || this.quiet > 0 || Game.chill > 0 || !Game.players.length || Game.demo) return; this.quiet = 2.6; const s = View.someone(), t = deal(HECKLES[kind] || HECKLES.idle); this.say(t, [s[0], s[1], s[2] + 1.35], { shout: kind !== 'idle' && Math.random() < 0.5 }); Snd.voice(t, { pitch: rand(90, 260), pan: s[0] / 12, vol: 0.15, to: Snd.stands, air: 0.3 }); },
  listen() {
    const top = (P, k = 1) => [P.p[0], P.p[1], P.z + MODEL[P.who].top * MODEL[P.who].scale * k + 0.2], SW = { gertie: 'KLONNG!', hank: 'TWANNG!', twins: 'BONKK!', spitney: 'FWAPP!' };
    Game.on('hit', (P, b, h) => { if (Game.demo) return; const p = add(b.p, [0, 0, 0.5]); if (h.turbo) this.word('TURBO!', p, { size: 74, col: '#ffe45c', star: '#ff4d2e', life: 1 }); else if (h.smash) this.word('SMASH!', p, { size: 62, star: '#7b4bd0' }); else if (h.perfect && !P.brain) this.word('PERFECT!', p, { size: 46, col: '#8ff0c8' }); else if (h.shaken) this.word('OOF!', p, { size: 44, col: '#fffdf6' }); else if (h.dive) this.word('GOTCHA!', p, { size: 38, col: '#fffdf6' }); else if (h.pow > 0.55) this.word(SW[P.who], p, { size: 40, col: MUTANTS[P.who].color }); });
    Game.on('hit', (P, b, h) => { if (!Game.demo && h.perfect && !h.serve && Math.random() < 0.5) this.later(600, () => this.heckle('perfect')); });
    Game.on('open', (c, b) => { if (!Game.demo) this.word(KINDS[c.kind].name.toUpperCase() + '!', b.p, { size: 64, col: '#fffdf6', star: '#19b5b0', life: 1.1 }); });
    Game.on('boom', (p) => { this.word(pick(['KA-BOOOM!', 'KRAWUMMM!', 'BA-DOOOM!']), add(p, [0, 0, 3.6]), { size: 110, col: '#ffe45c', star: '#ff4d2e', life: 1.3, rise: 0.3 }); if (Math.random() < 0.7) this.later(700, () => this.heckle('boom')); });
    Game.on('net', (b) => { this.word('TWOINNNG!', add(b.p, [0, 0, 0.6]), { size: 56, col: '#d9e2ea' }); this.later(500, () => this.heckle('net')); });
    Game.on('out', (b) => { this.word('OUT!', add(b.p, [0, 0, 0.6]), { size: 56, col: '#fffdf6', star: '#ff4d2e' }); this.later(600, () => this.heckle('out')); });
    Game.on('slip', (P) => { this.word('WHOOOPS!', top(P), { size: 50, col: '#c9f28a' }); this.later(500, () => this.heckle('slip')); }); Game.on('down', (P) => this.word('FLOMP!', top(P, 0.4), { size: 44, col: '#f3b65c' })); Game.on('ouch', (P) => this.word('YEEOUCH!', top(P), { size: 58, col: '#fffdf6', star: '#ff4d2e' })); Game.on('quake', (P) => this.word('RRRUMMS!', [P.p[0], P.p[1] + P.face * 5, 0.6], { size: 80, col: '#ff6fae', star: '#20141c', life: 1.1 }));
    Game.on('whiff', (P, near) => { if (near && Game.phase === 'rally' && !Game.demo) this.word('SWISH', top(P, 0.7), { size: 34, col: '#fffdf6' }); }); Game.on('splat', (l) => this.word('SPLORTCH!', add(l.to, [0, 0, 0.7]), { size: 52, col: '#a8f04a' })); Game.on('cramp', (P) => { if (!P.brain) this.word('CRAMP!', top(P), { size: 40, col: '#ff4d2e' }); });
    Game.on('arm', (P) => { if (!Game.demo) this.word(SPECIALS[Game.next(P)].name.toUpperCase() + (SPECIALS[Game.next(P)].name.endsWith('!') ? '' : '!'), top(P), { size: 58, col: MUTANTS[P.who].color, star: '#20141c', life: 1.2 }); }); Game.on('crowdhit', (b) => { const s = View.nearest(b.p); if (s) this.word('BONK!', [s[2][0], s[2][1], s[2][2] + 1.3], { size: 40 }); this.quiet = 0; this.later(250, () => { if (!s || Game.demo) return; const t = deal(HECKLES.hit); this.say(t, [s[2][0], s[2][1], s[2][2] + 1.35], { shout: true, first: true }); }); });
    Game.on('special', (P, b, w) => { if (Game.demo) return; const F = Game.players[other(P.id)]; if (w === 'freeze') { this.bubbles.length = 0; this.word('BRRRRR!', top(F, 0.6), { size: 70, col: '#c4f3ff', star: '#2a7fb8', life: 1.2, aside: true }); } if (w === 'ice') this.word('SKRRRIIITSCH!', [F.p[0] > 0 ? -5.6 : 5.6, F.side * 8.5, 1], { size: 54, col: '#e6fbff', star: '#2a7fb8', life: 1 }); if (w === 'dump') this.word('HEADS UP!', top(F, 0.8), { size: 40, col: '#ffd93a', aside: true, life: 0.7 }); if (w === 'ice') this.later(900, () => this.heckle('ice')); });
    Game.on('crack', (P) => { if (!P.brain) this.word(pick(['KRK!', 'KNACK!', 'TOCK!']), add(top(P, 0.6), [rand(-0.8, 0.8), 0, 0]), { size: 30, col: '#c4f3ff', life: 0.5 }); }); Game.on('thaw', (P) => this.word('KLIRRR!', top(P, 0.8), { size: 44, col: '#e6fbff', aside: true })); Game.on('warm', () => { this.quiet = 0; this.later(150, () => this.heckle('cold')); });
    Game.on('dumped', (P) => { if (Game.demo) return; this.word('SPLODDERRR!', top(P, 0.5), { size: 60, col: '#8ccf4a', star: '#5a3a22', life: 1.1, aside: true }); if (!P.brain) this.smear(P); this.later(700, () => this.heckle('dump')); });
    Game.on('heckle', (k) => this.heckle(k));
    Game.on('point', (w, why, b, o) => {
      if (Game.demo) return; const G = Game, [p, q] = G.pts, W = ['LOVE', 'FIFTEEN', 'THIRTY', 'FORTY'], S = G.server, a = G.pts[S], c = G.pts[other(S)]; if (why === 'ace') this.word('ACE!', [0.5, 0.4], { size: 110, star: '#ff4d2e', life: 1.4 });
      const t = o.match ? 'THAT IS IT. ' + G.players[w].st.name.toUpperCase() + ' WINS. GO HOME.' : o.game ? 'GAME! ' + G.players[w].st.name.toUpperCase() + '.' : p === 3 && q === 3 ? 'FORTY ALL. NEXT POINT WINS. I HAVE NOT GOT ALL DEATH.' : a === c ? W[a] + ' ALL.' : W[a] + ' - ' + W[c] + '.';
      this.later(350, () => { this.say(t, [-COURT.POST - 0.75, 0, 3.0], { first: true, color: '#fff1b8' }); Snd.voice(t, { pitch: 82, pan: -0.5, vol: 0.55, horn: true }); }); if (why === 'miss' || why === 'ace') this.later(1000, () => this.heckle(why));
      // whoever needs one more point for the match. Early, so that the stands talk about this and nothing else
      if (!o.game && !o.match && [0, 1].some((i) => G.pts[i] === 3 && G.games[i] === G.need - 1)) this.later(450, () => { this.quiet = 0; this.heckle('matchpoint'); });
    });
    Game.on('match', () => this.later(900, () => this.heckle('win')));
  },
  // delayed lettering belongs to the match it was said in
  later(ms, fn) { const s = Game.seed; setTimeout(() => { if (Game.seed === s && Game.phase !== 'menu' && !UI.paused) fn(); }, ms); },
  place(at) { if (at.length === 2) return [at[0] * innerWidth, at[1] * innerHeight]; return View.project(at); },
  letters(text, px, fill, line) { const x = this.x; x.font = `${px}px Bangers, "Barlow Condensed", Impact, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.lineJoin = 'round'; x.lineWidth = px * 0.2; x.strokeStyle = line || '#20141c'; x.fillStyle = '#20141c'; x.strokeText(text, px * 0.05, px * 0.06); x.strokeText(text, 0, 0); x.fillStyle = fill; x.fillText(text, 0, 0); },
  draw(dt) {
    const x = this.x, u = this.u; x.setTransform(this.d, 0, 0, this.d, 0, 0); x.clearRect(0, 0, innerWidth, innerHeight); this.quiet -= dt;
    if (UI.screen === 'pickScreen') { this.paper(); return; } if (UI.vs) this.versus(UI.vs);
    if (Game.phase !== 'menu' && !Game.demo && View.PV) for (const P of Game.players) if (!P.brain) this.meter(P);
    let n = 0; for (const b of this.bubbles) { b.t += dt; if (b.t < b.life) { this.bubbles[n++] = b; this.bubble(b); } } this.bubbles.length = n; n = 0;
    for (const w of this.words) {
      w.t += dt; if (w.t >= w.life) continue; this.words[n++] = w; const p = this.place(w.at); if (!p) continue; const k = w.t / w.life, pop = w.t < 0.12 ? lerp(0.3, 1.18, w.t / 0.12) : lerp(1.18, 1, smooth(0.12, 0.22, w.t)), px = w.size * u; x.save(); x.font = `${px}px Bangers, sans-serif`; const W = x.measureText(w.text).width * 0.5 + px * 0.5, ax = clamp(p[0] + (w.aside ? (p[0] > innerWidth / 2 ? -1 : 1) * (W * 1.25 + 34 * u) : 0), W + 6, innerWidth - W - 6), ay = clamp(p[1] - w.rise * 46 * u * easeOut(k), px * 0.8, innerHeight - px * 0.8);
      x.translate(ax, ay); x.rotate(w.tilt); x.scale(pop, pop * (k > 0.88 ? 1 - (k - 0.88) / 0.12 : 1)); if (w.star) { x.beginPath(); const N = w.spikes.length; for (let i = 0; i < N * 2; i++) { const a = i / (N * 2) * TAU, r = (i & 1 ? 0.8 : 1.22) * w.spikes[i >> 1]; x.lineTo(Math.cos(a) * (W + px * 0.1) * r, Math.sin(a) * px * 0.92 * r); } x.closePath(); x.lineWidth = Math.max(3, px * 0.07); x.lineJoin = 'round'; x.strokeStyle = '#20141c'; x.fillStyle = w.star; x.fill(); x.stroke(); } this.letters(w.text, px, w.col); x.restore();
    } this.words.length = n;
    this.dirt(dt); if (UI.panel) this.caption(UI.panel);
  },
  // some of it lands on the glass, at the edges, and slides down. With two players only on the victim's half
  smears: [],
  smear(P) { const two = UI.match && UI.match.mode === 'two', r = Math.random; for (let i = 0; i < 7; i++) { const left = i & 1, y = two ? (P.id ? 0.08 : 0.55) + r() * 0.28 : 0.1 + r() * 0.62; this.smears.push({ x: left ? 0.02 + r() * 0.16 : 0.82 + r() * 0.16, y, r: 26 + r() * 34, t: -r() * 0.12, v: 0.03 + r() * 0.05, c: pick(['#7a5a2e', '#8ccf4a', '#8f7a35']), k: Array.from({ length: 9 }, () => 0.72 + r() * 0.5), life: 2.4 + r() }); } },
  dirt(dt) {
    const x = this.x, u = this.u; this.smears = this.smears.filter((q) => (q.t += dt) < q.life && Game.phase !== 'menu'); for (const q of this.smears) {
      if (q.t < 0) continue; const R = q.r * u * easeOut(Math.min(1, q.t * 9)), fall = q.v * innerHeight * q.t * q.t, X = q.x * innerWidth, Y = q.y * innerHeight + fall, n = q.k.length, out = 1 - smooth(q.life - 0.5, q.life, q.t), P = q.k.map((k, i) => [X + Math.cos(i / n * TAU) * R * k, Y + Math.sin(i / n * TAU) * R * k]); x.save(); x.globalAlpha = 0.92 * out; x.beginPath(); x.moveTo((P[0][0] + P[n - 1][0]) / 2, (P[0][1] + P[n - 1][1]) / 2); P.forEach((p, i) => { const b = P[(i + 1) % n]; x.quadraticCurveTo(p[0], p[1], (p[0] + b[0]) / 2, (p[1] + b[1]) / 2); }); x.closePath(); x.lineWidth = 5 * u; x.strokeStyle = '#20141c'; x.stroke(); x.fillStyle = q.c; x.fill();
      x.lineCap = 'round'; x.lineWidth = R * 0.42; x.beginPath(); x.moveTo(X, Y); x.lineTo(X, Y - fall * 0.85); x.strokeStyle = q.c; x.stroke(); x.fillStyle = 'rgba(255,255,255,0.4)'; x.beginPath(); x.ellipse(X - R * 0.3, Y - R * 0.3, R * 0.2, R * 0.12, -0.7, 0, TAU); x.fill(); x.restore(); }
  },
  // printed dots round the four panels
  paper() { const x = this.x, s = 11 * this.d; if (!this.dot || this.dotS !== s) { const c = mkCanvas(s, s), y = c.getContext('2d'); y.fillStyle = 'rgba(240,150,60,0.5)'; y.beginPath(); y.arc(s / 2, s / 2, s * 0.24, 0, TAU); y.fill(); this.dot = x.createPattern(c, 'repeat'); this.dotS = s; } x.setTransform(1, 0, 0, 1, 0, 0); x.fillStyle = this.dot; x.fillRect(0, 0, this.cv.width, this.cv.height); for (const { rect: [a, b, w, h] } of this.panels || []) x.clearRect(a * this.cv.width, b * this.cv.height, w * this.cv.width, h * this.cv.height); },
  // the two names before a match
  versus(k) {
    const x = this.x, up = innerHeight > innerWidth, u = this.u, W = innerWidth, H = innerHeight, [a, b] = Game.players, fit = (t, w) => { x.font = '100px Bangers, sans-serif'; return Math.min(92 * u, w / x.measureText(t).width * 100); }, off = (1 - k) * W * 0.6, w = up ? W * 0.86 : W * 0.38;
    for (const [P, X, Y, s] of [[a, up ? W * 0.5 : W * 0.24, H * 0.86, -1], [b, up ? W * 0.5 : W * 0.76, up ? H * 0.37 : H * 0.86, 1]]) { const t = P.st.name.toUpperCase(), px = fit(t, w); x.save(); x.translate(X + s * off, Y); x.rotate(-0.045); this.letters(t, px, P.st.color); const l = 19 * Math.max(0.85, u); x.font = `700 ${l}px "Comic Neue", "Comic Sans MS", sans-serif`; const q = x.measureText(P.st.line).width / 2 + l; x.translate(0, px * 0.72); x.fillStyle = '#20141c'; x.fillRect(-q - 3, -l * 0.9 - 3, q * 2 + 6, l * 1.8 + 6); x.fillStyle = '#fffdf6'; x.fillRect(-q, -l * 0.9, q * 2, l * 1.8); x.fillStyle = '#20141c'; x.fillText(P.st.line, 0, 0); x.restore(); }
    x.save(); x.translate(W / 2, up ? H * 0.5 : H * 0.42); x.rotate(-0.12); x.scale(k, k); this.letters('VS', 150 * u, '#ff4d2e'); x.restore();
  },
  wrap(text, max) { const out = []; let l = ''; for (const w of text.split(' ')) { if (l && (l + ' ' + w).length > max) { out.push(l); l = w; } else l = l ? l + ' ' + w : w; } out.push(l); return out; },
  bubble(b) {
    const x = this.x, u = Math.max(0.8, this.u), p = this.place(b.at); if (!p) return; const px = 17 * u, L = this.wrap(b.text, 20); x.save(); x.font = `700 ${px}px "Comic Neue", "Comic Sans MS", sans-serif`; const w = Math.max(...L.map((s) => x.measureText(s).width)) / 2 + px * 1.1, h = L.length * px * 0.6 + px * 0.9;
    if (!b.side) b.side = p[0] > innerWidth / 2 ? -1 : 1; const cx = clamp(p[0] + b.side * w * 0.55, w + 8, innerWidth - w - 8), cy = clamp(p[1] - h - 34 * u, h + 74 * u, innerHeight - h - 8), pop = b.t < 0.14 ? lerp(0.2, 1.08, b.t / 0.14) : b.t > b.life - 0.12 ? (b.life - b.t) / 0.12 : 1;
    const tx = clamp(p[0], 6, innerWidth - 6) - cx, ty = clamp(p[1], 6, innerHeight - 6) - cy; x.translate(cx, cy); x.scale(pop, pop); x.beginPath(); if (b.shout) { const N = 20; for (let i = 0; i < N * 2; i++) { const a = i / (N * 2) * TAU, r = i & 1 ? 1.02 : 1.26 + 0.08 * Math.sin(i * 7); x.lineTo(Math.cos(a) * w * r * 1.04, Math.sin(a) * h * r * 1.1); } x.closePath(); } else x.ellipse(0, 0, w * 1.12, h * 1.18, 0, 0, TAU);
    const q = new Path2D(), l = Math.hypot(tx, ty) || 1, nx = -ty / l * 11 * u, ny = tx / l * 11 * u, sx = tx / l * w * 0.5, sy = ty / l * h * 0.7; q.moveTo(sx + nx, sy + ny); q.lineTo(tx, ty); q.lineTo(sx - nx, sy - ny); q.closePath(); x.strokeStyle = '#20141c'; x.lineJoin = 'round'; x.lineWidth = 6.5 * u; x.stroke(); x.stroke(q); x.fillStyle = b.color; x.fill(); x.fill(q); x.fillStyle = '#20141c'; x.textAlign = 'center'; x.textBaseline = 'middle'; L.forEach((s, i) => x.fillText(s, 0, (i - (L.length - 1) / 2) * px * 1.18)); x.restore();
  },
  // power beside the figure; round the ball a ring that closes at the right moment to let go
  meter(P) {
    const x = this.x, u = this.u, M = MODEL[P.who], a = View.project([P.p[0] + 1.25, P.p[1], 1.9 * M.scale]), b = View.project([P.p[0] + 1.25, P.p[1], 0.3]); if (!a || !b) return;
    if (P.holding) { const h = b[1] - a[1], w = Math.max(11, h * 0.17), c = P.charge, hot = P.cramp > 0 && c >= 1, j = hot ? 2.5 * u : c * u; x.save(); x.translate(a[0] + rand(-j, j), a[1] + rand(-j, j)); x.transform(1, 0, -0.12, 1, 0, 0); x.fillStyle = '#20141c'; x.fillRect(-4, -4, w + 8, h + 8); x.fillStyle = '#fff4dc'; x.fillRect(0, 0, w, h); x.fillStyle = c >= FULL ? (Math.floor(Game.t * 16) % 2 ? '#ff4d2e' : '#ffe45c') : c > 0.55 ? '#ff9a3d' : '#ffd23a'; x.fillRect(0, h * (1 - c), w, h * c); x.fillStyle = '#20141c'; for (let i = 1; i < 5; i++) x.fillRect(0, h * i / 5 - 1, w * (i & 1 ? 0.4 : 0.6), 2); if (c >= FULL) { x.translate(w / 2, -16 * u); this.letters('MAX', 26 * u, '#ff4d2e', '#fffdf6'); } x.restore(); }
    const c = Game.phase === 'rally' && !P.state && !(P.swing && P.swing.done) && Game.coming(P); if (!c || c.d > Game.reach(P) + DIVE) return; const t = c.i * TICK; if (t > 0.62) return; const p = View.project(c.p); if (!p) return; const r = 17 * u, now = t <= PERFECT, s = r * (1 + Math.max(0, t - PERFECT * 0.5) * 5.4);
    x.lineWidth = 7 * u; x.strokeStyle = '#20141c'; x.beginPath(); x.arc(p[0], p[1], s, 0, TAU); x.stroke(); x.lineWidth = 3.6 * u; x.strokeStyle = now ? '#8ff0c8' : '#fffdf6'; x.stroke(); x.lineWidth = 2.5 * u; x.strokeStyle = now ? '#8ff0c8' : 'rgba(255,253,246,0.75)'; x.beginPath(); x.arc(p[0], p[1], r, 0, TAU); x.stroke();
  },
  // the narrator's box under a close-up
  caption(p) { if (!p.text) return; const x = this.x, u = this.u, [X, Y, W, H] = p.rect, px = 23 * u, L = this.wrap(p.text, 22); x.save(); x.font = `700 ${px}px "Comic Neue", "Comic Sans MS", sans-serif`; const w = Math.max(...L.map((s) => x.measureText(s).width)) + px * 1.4, h = L.length * px * 1.2 + px * 0.8; x.translate(clamp((X + W / 2) * innerWidth - w / 2, 8, innerWidth - w - 8), (Y + H) * innerHeight - h * 0.55); x.rotate(-0.02); x.fillStyle = '#20141c'; x.fillRect(5, 5, w + 4, h + 4); x.fillRect(-4, -4, w + 8, h + 8); x.fillStyle = '#ffd23a'; x.fillRect(0, 0, w, h); x.fillStyle = '#20141c'; x.textAlign = 'center'; x.textBaseline = 'middle'; L.forEach((s, i) => x.fillText(s, w / 2, px * 1.02 + i * px * 1.2)); x.restore(); }
};

const Hud = {
  last: '',
  init() { const el = (i) => ({ box: $('p' + i), name: $('name' + i), pts: $('pts' + i), games: $('games' + i), rage: $('rage' + i), hint: $('spec' + i) }); this.p = [el(0), el(1)]; },
  draw() {
    const G = Game; if (!G.players.length) return; const key = G.players.map((P, i) => [P.who, G.pts[i], G.games[i], Math.round(P.rage * 50), P.armed, P.turn, P.long > 0, G.server === i].join()).join('|') + G.need + UI.device; if (key === this.last) return; this.last = key;
    G.players.forEach((P, i) => { const e = this.p[i]; e.box.style.setProperty('--c', P.st.color); e.name.textContent = P.st.name; e.pts.textContent = SCORE_WORDS[G.pts[i]]; e.games.innerHTML = Array.from({ length: G.need }, (_, k) => `<i class="${k < G.games[i] ? 'on' : ''}"></i>`).join(''); e.rage.style.transform = `scaleX(${P.rage})`; e.box.classList.toggle('full', P.rage >= 1 || P.armed || P.long > 0); e.box.classList.toggle('serves', G.server === i); const S = SPECIALS[G.next(P)].name; if (!i) $('tSpecial').classList.toggle('ready', P.rage >= 1 && !P.armed); e.hint.textContent = P.armed ? S.replace(/!?$/, '!') : P.rage >= 1 ? (P.brain ? 'Watch out' : (UI.device === 'touch' ? '' : UI.specialKey(i) + ': ') + S) : ''; });
  }
};
