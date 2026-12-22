'use strict';
// ============================================================
// LONGSHOT - supply crates and burning barrels
// A crate comes down by parachute somewhere in the city. It opens when it is
// shot and holds one small upgrade, all of them capped, or a barrel. A barrel
// is rolled down the ridge towards the aim: it goes off when it runs into
// something, and where it comes to rest it waits for a bullet.
// ============================================================
const BONUS = {
  mag:    { text: 'Bigger magazine: +1 round', max: 3, w: 1 },
  reload: { text: 'Faster reload: -12 %', max: 3, w: 1 },
  bolt:   { text: 'Smoother bolt: -10 %', max: 3, w: 1 },
  breath: { text: 'Calmer breath: +20 %', max: 2, w: 0.7 },
  semi:   { text: 'Semi-automatic: the next 12 rifle rounds', w: 0.9 },
  barrel: { text: 'Burning barrel: hold G to aim, let go to roll', w: 1.8 }
};
const SEMI_ROUNDS = 12, MAX_BARRELS = 3, CRATE_LIFE = 80, BARREL_LIFE = 50, BARREL = { r: 9, flesh: 330, steel: 420 };

const Gear = {
  up: { mag: 0, reload: 0, bolt: 0, breath: 0 }, semi: 0, barrels: 0, crates: [], rolling: [], fuses: [], dropAt: 0, dry: 0, plotting: false, path: null, pathT: 0,
  reset() { this.up = { mag: 0, reload: 0, bolt: 0, breath: 0 }; this.semi = this.barrels = this.dry = this.dropAt = 0; this.crates.length = this.rolling.length = this.fuses.length = 0; this.plotting = false; this.path = null; },
  // ---- crates ----
  plan(wave) { if (wave < 2) return; this.dry++; if (this.dry > 2 || Math.random() < 0.55) { this.dry = 0; this.dropAt = Game.t + rand(8, 22); } },
  drop(at) {
    if (!at) { const e = City.eye, free = City.spots.filter((s) => s.d > 210 && s.d < 430 && Math.abs(s.p[0]) < s.p[1] * 0.6 && [0.2, 1].every((z) => City.sees(e, [s.p[0], s.p[1], City.ground(...s.p) + z]))); at = pick(free).p; }
    const z = City.ground(at[0], at[1]) + 0.6, c = { x: at[0], y: at[1], z, p: [at[0], at[1], z + 78], t: 0, down: 0, yaw: rand(0, TAU), F: new Float32Array(12) }; this.place(c); this.crates.push(c); Game.on('drop', c); return c;
  },
  place(c) { const s = c.down ? 0 : Math.min(1, (c.p[2] - c.z) / 20), a = Math.sin(c.t * 1.3) * 0.16 * s; c.p[0] = c.x + Math.sin(c.t * 1.3) * 2.2 * s; setFrame(c.F, 0, c.p, [Math.sin(a), 0, Math.cos(a)], [Math.cos(c.yaw), Math.sin(c.yaw), 0]); },
  open(c) {
    const i = this.crates.indexOf(c); if (i < 0) return; this.crates.splice(i, 1);
    const can = Object.keys(BONUS).filter((k) => (k === 'barrel' ? this.barrels < MAX_BARRELS : k === 'semi' ? this.semi < SEMI_ROUNDS : this.up[k] < BONUS[k].max)), all = can.reduce((s, k) => s + BONUS[k].w, 0); let r = Math.random() * all, k = can[can.length - 1] || 'semi'; for (const q of can) { r -= BONUS[q].w; if (r <= 0) { k = q; break; } }
    Game.score += 150; this.give(k); Game.on('crate', c.p.slice(), k);
  },
  give(k) { if (k === 'barrel') this.barrels = Math.min(MAX_BARRELS, this.barrels + 1); else if (k === 'semi') this.semi = SEMI_ROUNDS; else this.up[k]++; },

  // ---- barrels ----
  make(yaw) { const x = clamp(Math.tan(yaw) * 3, -5, 5), y = 2.2; return { p: [x, y, City.ground(x, y) + 0.32], yaw, v: 6, t: 0, turned: 0, rest: false, F: new Float32Array(12) }; },
  // one step down the hill: it keeps the heading it was given, the slope only sets the pace. Returns true when it strikes a wall.
  roll(b, dt) {
    const h = [Math.sin(b.yaw), Math.cos(b.yaw)], s = City.slope(b.p[0], b.p[1]), g = s[0] * h[0] + s[1] * h[1]; b.t += dt;
    b.v = Math.max(0, b.v - (Bal.G * 0.85 * g / (1 + g * g) + 1.5 + b.v * b.v * 0.0012) * dt); b.yaw += clamp(-(s[0] * h[1] - s[1] * h[0]), -0.6, 0.6) * 0.05 * dt; b.turned += b.v * dt / 0.32;
    const k = Math.sqrt(1 + g * g), q = [b.p[0] + h[0] * b.v * dt / k, b.p[1] + h[1] * b.v * dt / k, 0]; q[2] = City.ground(q[0], q[1]) + 0.32;
    const a = [b.p[0], b.p[1], b.p[2] + 0.25], c = City.cast(a, [q[0] + h[0] * 0.35, q[1] + h[1] * 0.35, q[2] + 0.25]); b.p = q; if (b.v < 0.7 && b.t > 1) { b.v = 0; b.rest = true; } return !!(c && !c.ground);
  },
  // while the key is held the way is shown, letting go rolls it
  plot(on) { if (on && (!this.barrels || Game.state !== 'play' || Game.ducking)) { if (on && !this.barrels && Game.state === 'play') Game.on('nobarrel'); return; } if (on) Game.setScope(false); this.plotting = on; this.path = null; this.pathT = 0; },
  // the direction of the spot under the crosshair, seen from the rim
  heading() { const G = Game, c = G.seat(G.yaw, G.pitch), d = dirOf(G.yaw, G.pitch), h = City.cast(c, add(c, d, 1100)), P = h ? h.p : add(c, d, 800); let a = Math.atan2(P[0], Math.max(5, P[1] - 2)); for (let i = 0; i < 4; i++) { const x = clamp(Math.tan(a) * 3, -5, 5); a = Math.atan2(P[0] - x, Math.max(5, P[1] - 2.2)); } return clamp(a, -1.1, 1.1); },
  trace() { const b = this.make(this.heading()), out = [b.p]; for (let i = 0; i < 1800 && !b.rest; i++) { const wall = this.roll(b, TICK); if (i % 12 === 11 || wall) out.push(b.p); if (wall) break; } return out; },
  release() { if (!this.plotting) return false; this.plotting = false; this.path = null; if (!this.barrels || Game.state !== 'play') return false; this.barrels--; const b = this.make(this.heading()); this.pose(b); this.rolling.push(b); Game.on('roll', b); return true; },
  pose(b) { const s = City.slope(b.p[0], b.p[1]), side = norm([Math.cos(b.yaw), -Math.sin(b.yaw), s[0] * Math.cos(b.yaw) - s[1] * Math.sin(b.yaw)]), f = [Math.sin(b.yaw), Math.cos(b.yaw), 0], c = Math.cos(b.turned), n = Math.sin(b.turned); setFrame(b.F, 0, b.p, [f[0] * n, f[1] * n, c], side); },
  ignite(b) { const i = this.rolling.indexOf(b); if (i < 0) return; this.rolling.splice(i, 1); Game.explode(add(b.p, [0, 0, 0.3]), BARREL, null); },

  // ---- both ----
  hit(a, b) {
    const d = sub(b, a), L = dot(d, d); let best = null;
    const look = (o, R, r, kind) => { const k = clamp(dot(sub(o.p, a), d) / L, 0, 1), q = sub(add(a, d, k), o.p); if (dot(q, q) > r * r) return; const h = rigHit(R, o.F, a, d); if (h && (!best || h.t < best.t)) best = { t: h.t, o, kind }; };
    for (const c of this.crates) look(c, RIGS.crate, 1.6, 'crate'); for (const b of this.rolling) look(b, RIGS.barrel, 0.8, 'barrel'); return best;
  },
  shot(g) { if (g.kind === 'crate') this.open(g.o); else this.ignite(g.o); },
  // an explosion close by: barrels follow a moment later, crates burst open
  jolt(at, r) { for (const b of this.rolling) if (len(sub(b.p, at)) < r) this.fuses.push([b, Game.t + rand(0.12, 0.3)]); for (const c of this.crates.slice()) if (len(sub(c.p, at)) < r * 0.7) this.open(c); },
  step(dt) {
    const G = Game; if (this.dropAt && G.t > this.dropAt && G.state === 'play') { this.dropAt = 0; this.drop(); }
    for (let i = this.crates.length - 1; i >= 0; i--) {
      const c = this.crates[i]; c.t += dt; if (c.down) { c.down += dt; if (c.down > CRATE_LIFE) { this.crates.splice(i, 1); G.on('cratelost'); } continue; }
      c.p[2] -= 7.2 * dt; if (c.p[2] <= c.z) { c.p[2] = c.z; c.down = dt; this.place(c); G.on('landed', c); } else this.place(c);
    }
    for (let i = this.fuses.length - 1; i >= 0; i--) if (G.t > this.fuses[i][1]) { const [b] = this.fuses.splice(i, 1)[0]; this.ignite(b); }
    for (const b of this.rolling.slice()) {
      if (!b.rest) { const wall = this.roll(b, dt); this.pose(b); if (wall) { this.ignite(b); continue; } } else b.t += dt;
      if (b.t > BARREL_LIFE || Horde.list.some((m) => !m.dead && Math.hypot(m.p[0] - b.p[0], m.p[1] - b.p[1]) < (m.kind === 'tank' ? 2.6 : 1.15) && Math.abs(m.p[2] - b.p[2]) < 3)) this.ignite(b);
    }
    if (this.plotting && --this.pathT <= 0) { this.pathT = 9; this.path = this.trace(); }
  }
};
