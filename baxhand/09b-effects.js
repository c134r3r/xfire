'use strict';
// ============================================================
// BAXHAND - what the events of the rules look like: smoke, dust, sparks, a shaking camera,
// a moment of stillness when it was a good one, and the crowd's arms
// ============================================================
const FIRE = ['#fff3a0', '#ffd23a', '#ff9a2e'], DUST = ['#ffd9a0', '#f7bd78', '#eda860'], SMOKE = '#3a2c3a', ICY = ['#ffffff', '#c4f3ff', '#8fdcf2'], MUSH = ['#7a5a2e', '#8ccf4a', '#8f7a35', '#ffd93a'];
const Fx = {
  hold: 0, trail: 0, t: 0,       // hold: seconds the rules stand still
  stop(s) { if (!Game.demo) this.hold = Math.max(this.hold, s); },
  dust(p, n = 6, k = 1) { View.burst(n, [p[0], p[1], 0.12], [0, 0, 0.7], 3 * k, 1, 0.17 * k, 0.5, DUST, { grow: 0.9, drag: 4 }); },
  ring(p, n, r, cols, sp = 6) { for (let i = 0; i < n; i++) { const a = i / n * TAU; View.spawn([p[0] + Math.cos(a) * 0.5, p[1] + Math.sin(a) * 0.5, 0.2], [Math.cos(a) * sp, Math.sin(a) * sp, rand(0.3, 1.4)], r * rand(0.7, 1.2), rand(0.5, 0.9), pick(cols), { grow: 1, drag: 3 }); } },
  init() {
    const V = View, on = (n, f) => Game.on(n, f), mid = (P) => [P.p[0], P.p[1], P.z + 0.9];
    on('hit', (P, b, h) => {
      const d = norm(b.v); if (h.turbo) { V.burst(22, b.p, d, 7, 5, 0.26, 0.5, FIRE, { grow: 0.8, glow: 0.5, to: '#e8452a', drag: 3 }); V.shake = 0.9; V.flash = 0.45; this.stop(0.075); }
      else { V.burst(3 + Math.round(h.pow * 8), b.p, d, 3 + h.pow * 4, 3, 0.09 + h.pow * 0.08, 0.3, h.perfect ? ['#d9ffe9', '#8ff0c8'] : ['#ffffff', '#fff0c8'], { glow: 1, drag: 4 }); if (h.smash) { V.shake = 0.5; this.stop(0.045); } else if (h.perfect) this.stop(0.03); }
      if (P.soot > 0.2) V.burst(5, mid(P), [0, 0, 1], 2, 0.5, 0.16, 0.6, SMOKE, { grow: 1 });
    });
    on('bounce', (b) => this.dust(b.p, b.kind === 'turbo' ? 14 : 5, b.kind === 'turbo' ? 1.5 : 0.8));
    on('net', (b) => { V.shake = 0.25; V.burst(12, b.p, [0, 0, 1], 5, 1, 0.07, 0.45, ['#fff3a0', '#ffffff'], { glow: 1, g: 9 }); V.booT = 1.6; });
    on('out', () => { V.booT = 1.8; });
    on('down', (P) => { this.dust(P.p, 12, 1.2); V.shake = Math.max(V.shake, 0.3); }); on('slip', (P) => V.burst(12, [P.p[0], P.p[1], 0.2], [0, 0, 1], 5, 2, 0.12, 0.6, ['#a8f04a', '#7fd035'], { g: 8 }));
    on('ouch', (P) => V.burst(12, mid(P), [0, 0, 0.6], 6, 1, 0.1, 0.5, ['#fff3a0', '#ffffff'], { glow: 1, g: 4 })); on('stagger', (P) => V.burst(10, mid(P), [0, 0, 0.5], 4, 1, 0.2, 0.5, FIRE, { grow: 0.6, to: SMOKE }));
    on('quake', (P) => { V.shake = 1.8; this.stop(0.06); this.ring(P.p, 34, 0.42, DUST, 11); }); on('splat', (l) => V.burst(18, l.to, [0, 0, 1], 6, 2, 0.15, 0.6, ['#a8f04a', '#7fd035', '#d5ff8a'], { g: 9 }));
    on('open', (c) => { V.burst(16, [c.x, 0, c.z], [0, 0, 0.5], 8, 1, 0.16, 0.7, ['#d99a52', '#b8763a', '#fff3c4'], { g: 9 }); V.shake = Math.max(V.shake, 0.3); }); on('cratelost', (c) => V.burst(7, [c.x, 0, c.z], [0, 0, 0.5], 3, 0.6, 0.2, 0.6, '#efe6ea', { grow: 0.8 }));
    on('split', (b) => V.burst(12, b.p, [0, 0, 0], 6, 0, 0.15, 0.4, ['#ffffff', '#ffb36b'], { glow: 1 })); on('arm', (P) => this.ring(P.p, 18, 0.2, [P.st.color, '#ffffff'], 5));
    on('special', (P, b, w) => { const F = Game.players[other(P.id)]; if (w === 'freeze') { V.flash = 0.5; this.stop(0.07); this.ring(P.p, 16, 0.13, ICY, 13); V.burst(20, mid(F), [0, 0, 0.6], 6, 1, 0.13, 0.7, ICY, { g: 4 }); } if (w === 'ice') { this.stop(0.05); this.ring(F.p, 20, 0.16, ICY, 12); } });
    on('crack', (P) => { V.burst(4, [P.p[0], P.p[1], 0.7], [0, 0, 1], 5, 2, 0.08, 0.5, ICY, { g: 11 }); const a = UI.actors[P.id]; if (a) a.shake = 1; }); on('thaw', (P) => { V.burst(26, mid(P), [0, 0, 1], 8, 3, 0.15, 0.8, ICY, { g: 12, drag: 0.8 }); V.shake = Math.max(V.shake, 0.4); this.stop(0.03); });
    on('dumped', (P) => { V.shake = 0.9; this.stop(0.06); V.burst(26, [P.p[0], P.p[1], 1.5], [0, 0, 0.7], 8, 2, 0.17, 0.8, MUSH, { g: 11, drag: 0.9 }); V.heaps.push({ p: P.p.slice(), t: 0, a: Math.random() * 6, r: P.who === 'gertie' ? 1.35 : 1.05 }); }); on('clean', (P) => V.burst(8, mid(P), [0, 0, 1], 4, 2, 0.12, 0.6, MUSH, { g: 10 }));
    on('boom', (p) => {
      V.shake = 2.4; V.flash = 0.75; this.stop(0.11); V.burst(26, p, [0, 0, 1], 9, 4, 0.75, 0.75, FIRE, { grow: 1.1, glow: 0.3, to: '#d8412a', drag: 3.4 }); V.burst(20, p, [0, 0, 1.3], 8, 4, 0.7, 1.7, ['#5a4350', SMOKE, '#76566a'], { grow: 1.2, drag: 2 }); V.burst(16, p, [0, 0, 1], 15, 8, 0.12, 1.2, ['#8a4a2e', '#c97a3e'], { g: 14, drag: 0.4 });
      this.ring(p, 26, 0.45, DUST, 9); V.cheerT = 2.6; V.booT = 0;
    });
    on('crowdhit', (b) => { const s = V.nearest(b.p); if (!s) return; s[0].c[s[1] * 4 + 3] = 1; V.burst(6, add(s[2], [0, 0, 0.9]), [0, 0, 1], 3, 1, 0.1, 0.4, '#ffffff', { glow: 1 }); });
    on('point', (w, why, b, o) => { if (why !== 'net' && why !== 'out') V.cheerT = Math.max(V.cheerT, o.game ? 3 : 1.7); if (o.match) { V.cheerT = 6; V.booT = 0; } });
  },
  // what things leave behind on their way
  step(dt) {
    if (Game.phase === 'menu') return; for (const h of View.heaps) h.t += dt; this.t += dt; this.trail += dt; if (this.trail < 0.028) return; this.trail %= 0.028; const V = View, r = () => rand(-0.06, 0.06);
    for (const b of Game.balls) {
      if (b.gone || b.held) continue; const p = [b.p[0] + r(), b.p[1] + r(), b.p[2] + r()], sp = len(b.v);
      if (b.kind === 'turbo' && !b.dead) { V.spawn(p, [r(), r(), 0.6], 0.27, 0.42, pick(FIRE), { glow: 0.35, to: '#e8452a', grow: 0.3 }); V.spawn(p, [r() * 4, r() * 4, 0.8], 0.17, 0.75, '#7a5a64', { grow: 0.7 }); }
      else if (b.kind === 'bomb' && !b.dead) { V.spawn(add(b.p, [0, 0, 0.34]), [r() * 20, r() * 20, 1.4], 0.08, 0.25, '#fff3a0', { glow: 1 }); V.spawn(add(b.p, [0, 0, 0.3]), [0, 0, 1], 0.11, 0.7, '#5a4350', { grow: 0.8 }); }
      else if (b.kind === 'drunk' && !b.dead) V.spawn(p, [r() * 6, r() * 6, 0.5], 0.09, 0.8, '#c4e86a', { grow: 0.5 });
      else if (!b.dead && sp > 17) V.spawn(p, [0, 0, 0], 0.05 + sp * 0.0022, 0.22, '#fff8e4', { glow: 1 });
    }
    for (const P of Game.players) {
      const v = Math.hypot(P.v[0], P.v[1]); if (v > 4 && !P.z && !(Game.ice[P.id] > 0) && Math.random() < 0.3) V.spawn([P.p[0], P.p[1], 0.1], [r() * 6, r() * 6, 0.7], 0.14, 0.45, pick(DUST), { grow: 0.8 });
      const slick = Game.ice[P.id] > 0; if (slick && v > 2 && !P.z) V.spawn([P.p[0] + r() * 4, P.p[1] + r() * 4, 0.06], [r() * 14, r() * 14, 1.2], 0.055, 0.4, pick(ICY), { g: 5 });
      if (P.muck > 0) { if (Math.random() < 0.14) V.spawn([P.p[0] + r() * 6, P.p[1] + r() * 6, P.z + rand(0.8, 1.8)], [Math.sin(this.t * 5) * 0.4, 0, 0.9], 0.11, 0.9, '#a5c93a', { grow: 0.9 }); for (let i = 0; i < 2; i++) { const a = this.t * (7 + i * 2) + i * 2.4; V.spawn([P.p[0] + Math.cos(a) * 0.6, P.p[1] + Math.sin(a * 1.3) * 0.5, P.z + 2 + Math.sin(a * 1.7) * 0.3], [0, 0, 0], 0.045, 0.06, '#20141c'); } if (v > 3 && Math.random() < 0.12) V.spawn([P.p[0], P.p[1], 1], [r() * 20, r() * 20, 1], 0.08, 0.6, pick(MUSH), { g: 9 }); }
      if (P.soot > 0.35 && Math.random() < 0.35) V.spawn([P.p[0] + r() * 3, P.p[1], P.z + 1.4], [0, 0, 1], 0.12, 0.8, SMOKE, { grow: 1 }); if ((P.armed || P.long > 0) && Math.random() < 0.5) { const a = rand(0, TAU); V.spawn([P.p[0] + Math.cos(a) * 0.7, P.p[1] + Math.sin(a) * 0.7, 0.1], [0, 0, 3], 0.09, 0.5, P.st.color, { glow: 1, drag: 0.5 }); }
      if (P.holding && P.charge >= 1 && P.cramp < 1.3 && Math.random() < 0.6) { const a = rand(0, TAU); V.spawn([P.p[0] + Math.cos(a), P.p[1] + Math.sin(a), rand(0.5, 2)], [-Math.cos(a) * 3, -Math.sin(a) * 3, 0.5], 0.07, 0.25, '#fff3a0', { glow: 1, drag: 1 }); }
    }
  }
};
