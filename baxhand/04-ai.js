'use strict';
// ============================================================
// BAXHAND - the opponent. It plays through the same stick and buttons as a person
// (P.in) and knows no more than the marker on the ground shows. What makes it weaker
// are the numbers in LEVELS: seconds to react, error in place and time, good decisions.
// ============================================================
class Brain {
  constructor(lv, P) { this.lv = lv; this.P = P; this.plan = null; this.seen = 0; this.idle = 0; }
  gauss(G) { return (G.rng() + G.rng() + G.rng()) * 2 / 3 - 1; }     // about -1..1, mostly near 0
  think(G) {
    const P = this.P, I = P.in; I.x = I.y = 0; I.special = false;
    if (P.state === 'frozen') { I.hit = !I.hit && G.rng() < 0.03 + this.lv.wits * 0.09; return; }     // shakes the ice off like a person would
    if (G.phase === 'serve') { if (G.server === P.id) this.serve(G); else I.hit = false; return; }
    if (G.phase !== 'rally') { I.hit = false; this.plan = null; return; }
    const best = this.pick(G);
    if (P.rage >= 1 && !P.armed && G.rng() < this.lv.wits * 0.02) I.special = true;
    if (!best) { this.home(G); if (P.holding) I.hit = true; else I.hit = false; return; }
    const [d, t] = this.run(best);
    if (!P.holding && !P.swing) {
      const slow = P.st.speed * 0.36 * this.lv.legs, will = this.lv.hold;                                    // hold once the rest of the way can be walked with the racket up
      I.hit = t < 1.15 * P.st.charge + 0.25 && (d < 0.35 || d / slow < t * will) || t < 0.09; this.off = Math.abs(this.gauss(G)) * this.lv.late * 1.5; this.shot = null; return;
    }
    if (P.holding) {
      const c = G.coming(P); I.hit = !(c && c.d <= G.reach(P) + DIVE && c.i * TICK <= 0.05 + this.off);
      if (t < 0.4 || !I.hit) this.aim(G, I);
    } else { I.hit = false; this.aim(G, I); }
  }
  // the ball to go for next, and where to meet it
  pick(G) {
    const P = this.P;
    let best = null;
    for (const b of G.balls) {
      if (b.dead || b.held || b.by === P.id || b.age < this.lv.react) continue;
      // a new shot, or one that changed on the way: think again
      if (!b.think || b.think.way !== b.way || b.think.who !== P.id) b.think = { who: P.id, way: Flight.path(b, G.craters), ex: this.gauss(G) * this.lv.off, ey: this.gauss(G) * this.lv.off * 0.6, leave: G.rng() < this.lv.wits };
      const e = b.think; if (e.m === undefined || b.wayAt >= e.next) { e.m = this.meet(G, b); e.next = b.wayAt + 4; }
      if (e.m) { e.m.i = Math.max(0, e.m.at - b.wayAt); if (!best || e.m.cost < best.cost) best = e.m; }
    }
    return best;
  }
  // the legs: metres still to go, seconds until the ball is there
  run(best) {
    const P = this.P, I = P.in;
    // stand so that the ball passes beside the body, on the side that is closer
    const e = best.b.think, side = best.q[0] + e.ex >= P.p[0] ? 1 : -1, gap = Math.min(0.85, P.st.reach * 0.55), tx = best.q[0] + e.ex - side * gap, ty = best.q[1] + e.ey - P.face * 0.4;
    const dx = tx - P.p[0], dy = ty - P.p[1], d = Math.hypot(dx, dy), t = best.i * TICK; if (d > 0.12) { const k = Math.min(1, d / 0.5); I.x = dx / d * k; I.y = dy / d * k; }
    return [d, t];
  }
  // the first spot of its way where the ball can be met in peace, else the least bad one
  meet(G, b) {
    const P = this.P, w = Flight.path(b, G.craters), sp = P.st.speed * this.lv.legs, R = G.reach(P); let best = null, bc = 1e9; if (b.nets || (b.land && b.bounces === 0 && !Flight.inside(b.land[0], b.land[1]) && !b.wob && b.think.leave)) return null;
    for (let i = 2; b.wayAt + i < w.length; i += 2) {
      const q = w[b.wayAt + i]; if (q[1] * P.side < 0.9 || q[2] > P.st.high - 0.15 || (b.served && !q[3])) continue;
      const need = Math.max(0, Math.hypot(q[0] - P.p[0], q[1] - P.face * 0.4 - P.p[1]) - R * 0.7) / sp, slack = i * TICK - need; let c = slack < 0 ? 8 - slack * 20 : Math.max(0, 0.55 - slack) * 3; c += Math.abs(q[2] - 1) * 0.6 + (q[3] ? 0 : 0.5) + i * 0.004; if (c < bc) { bc = c; best = { b, q, at: b.wayAt + i, cost: i }; }
    }
    if (best && bc > 8) best.cost += 40; return best;
  }
  aim(G, I) {
    const P = this.P, foe = G.players[other(P.id)];
    if (!this.shot) {
      const smart = G.rng() < this.lv.wits, x = smart ? (Math.abs(foe.p[0]) > 0.8 ? -Math.sign(foe.p[0]) : G.rng() < 0.5 ? 1 : -1) * G.r(0.75, 1) : G.r(-0.7, 0.7); let y = 0; const net = Math.abs(foe.p[1]);
      if (smart && net < 5) y = -P.face; else if (smart && net > 12.2 && G.rng() < 0.2) y = -P.face; else if (G.rng() < 0.3) y = P.face;
      if (smart && G.crates.length && G.rng() < 0.5) { const c = G.crates[0], k = Math.abs(P.p[1]) / (Math.abs(P.p[1]) + 8.4); this.shot = [clamp((c.x - P.p[0] * (1 - k)) / k / (COURT.W - 0.75), -1, 1), 0]; } else this.shot = [x, y];
    }
    I.x = this.shot[0]; I.y = this.shot[1];
  }
  home(G) {
    const P = this.P, I = P.in, b = G.balls.find((q) => !q.dead), x = b && b.by === P.id ? clamp(G.landing(b)[0] * 0.18, -1, 1) : 0, dx = x - P.p[0], dy = P.side * 11.2 - P.p[1], d = Math.hypot(dx, dy);
    if (d > 0.3) { const k = Math.min(1, d / 1.2); I.x = dx / d * k; I.y = dy / d * k; }
  }
  serve(G) {
    const P = this.P, I = P.in; this.idle += TICK; I.x = 0;
    if (P.swing) { I.hit = false; I.x = this.sx; return; } if (this.idle < 0.9) { I.hit = false; return; }
    if (!P.holding) { this.till = clamp(G.r(0.55, 1.08) * lerp(0.7, 1, this.lv.wits), 0.2, 1.02); this.sx = G.r(-1, 1); I.hit = true; } else I.hit = P.charge < Math.min(1, this.till) || (this.till > 1 && P.cramp < 0.1);
    if (!I.hit) { this.idle = 0; I.x = this.sx; }
  }
}
// On a phone the figure runs by itself as long as the left thumb does not: legs of a
// good player, nothing else. When to swing and where to is still up to the person.
class Legs extends Brain {
  constructor(P) { super({ react: 0.14, off: 0.04, late: 0, wits: 0.7, hold: 1, legs: 1 }, P); }
  step(G) { const I = this.P.in; I.x = I.y = 0; if (G.phase !== 'rally' || this.P.state) return; const best = this.pick(G); if (best) this.run(best); else this.home(G); }
}
