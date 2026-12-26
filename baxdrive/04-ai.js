'use strict';
// ============================================================
// BAXDrive - how the other three drive. They use the same wheel and the same button as the
// player: look ahead on the road, steer there, hold the button through bends and let go
// more or less in time.
// ============================================================
class Brain {
  constructor(c, level) { this.c = c; this.l = LEVELS[level]; this.lane = c.lat; this.want = c.lat * 0.6; this.wait = 0; this.let = 9; this.think1 = 0; this.keep = 0; this.r = mulberry(Race.seed + c.id * 77 + 5); this.start = FIRE.ready + 0.12 + (this.r() - 0.5) * this.l.late * 3.2; }
  // on the grid: start holding so that the pressure is right at zero
  grid(left) { this.c.in.fire = left < this.start; }
  think(dt) {
    const c = this.c, I = c.in, l = this.l, sp = Race.speed(c), me = Race.me(), r = this.r; I.item = false; I.brake = false; I.own = undefined;
    // keep the race together: nobody runs away, nobody is left behind
    c.pace = l.pace * (me && me !== c ? 1 + clamp((me.prog - c.prog) / 160, -1, 1) * l.elastic * (me.prog > c.prog ? 1 : 1.6) : 1) * (c.fin ? 1 : [1, 0.995, 1.005, 1][c.id]);
    if ((this.think1 -= dt) <= 0) { this.think1 = 0.35 + r() * 0.3; this.plan(sp); }
    this.lane = damp(this.lane, this.want, 1.8, dt); const look = 9 + sp * 0.36, t = Road.ahead(c, look, this.lane), a = wrap(Math.atan2(t.y - c.p[1], t.x - c.p[0]) - c.yaw); I.x = clamp(-a * 2.6, -1, 1);
    // bends: the sum of the curve over the next metres says whether a slide pays
    let bend = 0; for (let k = 4; k < 44; k += 4) bend += Road.curve[Math.floor(Road.mod(c.s + k)) % Road.N] * 4; this.wait -= dt;
    if (I.fire) { const over = c.hold >= this.let || c.hold < 0 || (c.side && Math.abs(bend) < 0.14 && c.hold > FIRE.some) || Math.abs(c.lat) > c.w + 2; if (over) { I.fire = false; this.wait = 0.25 + r() * 0.5; } else if (c.side && Math.sign(c.side) !== Math.sign(a) && Math.abs(a) > 0.5) I.fire = false; }
    else if (this.wait <= 0 && Math.abs(bend) > 0.52 && sp > 22 && !c.air && c.road && Math.sign(-I.x) === Math.sign(bend) && Math.abs(I.x) > 0.25) { if (r() < 0.25 + l.wits * 0.75) { I.fire = true; this.let = lerp(FIRE.ready, FIRE.late, 0.45) + (r() - 0.5) * 2 * l.late; if (r() < 0.05 * (1.1 - l.wits)) this.let = 9; } else this.wait = 1.2; }
    if (Math.abs(a) > 1 && sp > 20) I.brake = true;
    // too fast for what comes next, and not sliding through it: off the gas for a moment
    if (!c.side && !c.air) { let k = 0; for (let d = 4; d < 30; d += 5) k = Math.max(k, Math.abs(Road.curve[Math.floor(Road.mod(c.s + d)) % Road.N])); if (k > 0.02 && sp > c.st.turn * (0.82 + 0.1 * l.wits) / k) I.brake = true; }
    // the potato makes faster than the bends allow: back to the usual speed before one
    if (!c.air && sp > c.st.speed * c.pace * 1.02 && c.push <= 0 && Race.bombs.length && Race.tater(c)) { let k = 0; for (let d = 8; d < 60; d += 6) k = Math.max(k, Math.abs(Road.curve[Math.floor(Road.mod(c.s + d)) % Road.N])); if (k > 0.016) I.brake = true; }
    // stuck behind something: back out
    if (sp < 4 && Race.t > 2 && c.tumble <= 0 && c.spin <= 0) this.keep += dt; else this.keep = Math.max(0, this.keep - dt * 2); if (this.keep > 0.7) { I.brake = true; I.x = -I.x; if (this.keep > 1.5) this.keep = 0; }
    if (c.item && r() < dt * (0.35 + l.wits)) this.item();
  }
  plan(sp) {
    const c = this.c, l = this.l, r = this.r, ahead = (o) => Road.gap(c.s, o.s), W = c.w - 2.2; let bend = 0; for (let k = 10; k < 70; k += 6) bend += Road.curve[Math.floor(Road.mod(c.s + k)) % Road.N] * 6;
    // cut the bend a little, everybody misses differently
    let want = clamp(bend * 5.5, -W * 0.75, W * 0.75) + (r() - 0.5) * 2 * l.off + (c.id - 1.5) * 0.9;
    for (const P of PADS) { const d = ahead(P); if (d > 8 && d < 55 && r() < l.wits) want = P.lat; }
    if (!c.item && c.roll <= 0) { let best = null, bd = 9; for (const k of Race.crates) { const d = ahead(k); if (k.off <= 0 && d > 6 && d < 50) { const m = Math.abs(k.lat - this.lane); if (m < bd) { bd = m; best = k; } } } if (best) want = best.lat; }
    for (const g of Race.goo) { const d = ahead(g); if (d > 0 && d < 40 && Math.abs(g.lat - want) < 3.4 && r() < 0.3 + l.wits * 0.7) want = g.lat + (want >= g.lat ? 4.2 : -4.2); }
    for (const o of Race.solids) { if (o.off > 0 || o.soft || o.s === undefined || Math.abs(o.lat) > c.w + 2) continue; const d = ahead(o); if (d > 0 && d < 45 && Math.abs(o.lat - want) < o.r + 2.4) want = o.lat + (o.lat > 0 ? -1 : 1) * (o.r + 3); }
    for (const o of Race.cars) { const d = ahead(o); if (o !== c && d > 2 && d < 14 && Race.speed(o) < sp - 1 && Math.abs(o.lat - want) < 2.8) want = o.lat + (o.lat > 0 ? -3.4 : 3.4); }
    // whoever has the potato wants somebody to give it to
    const hot = Race.tater(c); if (hot && r() < l.wits) { const v = Race.cars.filter((o) => o !== c && !o.fin && !(o === hot.last && hot.back > 0) && ahead(o) > -12 && ahead(o) < 40).sort((a, b) => Math.abs(ahead(a)) - Math.abs(ahead(b)))[0]; if (v) want = v.lat; }
    this.want = clamp(want, -W, W);
  }
  item() {
    const c = this.c, k = c.item, near = (a, b) => Race.cars.some((o) => o !== c && !o.fin && o.prog - c.prog > a && o.prog - c.prog < b); let bend = 0; for (let q = 5; q < 60; q += 5) bend += Math.abs(Road.curve[Math.floor(Road.mod(c.s + q)) % Road.N]) * 5;
    if (k === 'shine' ? bend < 0.55 && c.road : k === 'slop' ? near(-30, -4) || this.r() < 0.05 : k === 'ball' ? near(12, 150) : Race.ahead(c) || c.place === 1) c.in.item = true;
  }
}
