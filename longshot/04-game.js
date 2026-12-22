'use strict';
// ============================================================
// LONGSHOT - rules: rifle, scope, waves, score. No drawing and no input here;
// tick() advances one step of 1/60 s and can run without a picture.
//
// The two views are two tools. Outside the scope you see the whole city but
// cannot shoot; in the scope you can shoot but see one street. What you do not
// see goes on marching.
// ============================================================
const RIFLE = { mag: 5, bolt: 1.15, reload: 2.6, raise: 0.3, breath: 4.2, kick: 0.0125 };
const ZOOMS = [6, 10, 16, 24];
const VIEW = { fov: 50 * DEG, back: 4.4, up: 0.95, right: 0.95 };
const LIMIT = { yaw: 62 * DEG, up: 12 * DEG, down: -56 * DEG };

const Game = {
  state: 'menu', mood: 'dusk', wave: 0, score: 0, best: store.get('best', 0), hp: 100, t: 0, rest: 0, wind: 0, windTo: 0,
  yaw: 0, pitch: -0.17, slipYaw: 0, slipPitch: 0, scope: 0, want: false, zoom: 1, z: ZOOMS[1],
  ammo: RIFLE.mag, bolt: 0, reload: 0, breath: 1, holding: false, winded: 0, swayT: 0, sway: [0, 0], kick: 0, kickV: 0,
  duck: 0, ducking: false, bullets: [], range: 0, hurt: 0, streak: 0, shots: 0, hits: 0, heads: 0, kills: 0, longest: 0, last: null,
  fuses: [],
  listeners: [], on(name, a, b) { for (const f of this.listeners) f(name, a, b); },

  eye() { return [City.eye[0], City.eye[1], City.eye[2] - this.duck * 0.95]; },
  aimed() { return this.scope >= 1; },
  aim() { return [this.yaw + this.sway[0] + this.slipYaw, clamp(this.pitch + this.sway[1] + this.kick + this.slipPitch, LIMIT.down, LIMIT.up + 0.05)]; },
  behind(yaw, pitch) { const f = dirOf(yaw, pitch), r = [Math.cos(yaw), -Math.sin(yaw), 0]; return add(add(add(this.eye(), f, -VIEW.back), r, VIEW.right), [0, 0, 1], VIEW.up); },

  restock() { this.fuses.length = 0; City.restore(); this.on('restock'); },
  start() {
    Horde.clear(); this.bullets.length = 0; this.restock();
    Object.assign(this, { state: 'play', mood: 'dusk', wave: 0, score: 0, hp: 100, t: 0, rest: 2.5, wind: 0, windTo: 0, yaw: 0, pitch: -0.17, slipYaw: 0, slipPitch: 0, scope: 0, want: false, ammo: RIFLE.mag, bolt: 0, reload: 0, breath: 1, holding: false, winded: 0, kick: 0, kickV: 0, duck: 0, ducking: false, hurt: 0, streak: 0, shots: 0, hits: 0, heads: 0, kills: 0, longest: 0, last: null });
    this.on('start');
  },
  menu() { this.state = 'menu'; Horde.clear(); this.bullets.length = 0; this.restock(); this.scope = 0; this.want = false; this.duck = 0; this.ducking = false; this.populate(3); for (const m of Horde.list) m.wake = 1e9; },

  // ---- waves ----
  mix(w) { return { husk: Math.min(22, 3 + Math.floor(w * 1.5)), runner: w < 2 ? 0 : Math.min(16, Math.floor(w * 1.05)), spitter: w < 3 ? 0 : Math.min(7, Math.floor((w - 1) / 2)), brute: w < 4 ? 0 : Math.min(8, Math.floor((w - 1) / 3)) }; },
  populate(w) {
    const near = 330 - Math.min(80, w * 8), far = Math.min(660, 420 + w * 40), free = City.spots.filter((s) => s.d > near && s.d < far && Math.abs(s.p[0]) < s.p[1] * 0.75), roofs = City.roofs.filter((r) => { const d = Math.hypot(r.p[0], r.p[1]); return d > 230 && d < far && Math.abs(r.p[0]) < r.p[1] * 0.7; });
    const m = this.mix(w); let k = 0;
    for (const kind in m) for (let i = 0; i < m[kind]; i++) {
      const from = kind === 'spitter' ? roofs : free, spot = from.splice((Math.random() * from.length) | 0, 1)[0]; if (!spot) continue;
      // they do not set off together: whoever shoots the loners first has a smaller horde to stop
      Horde.list.push(new Mutant(kind, spot, kind === 'spitter' ? rand(5, 11) : 6 + k++ * Math.max(0.9, 4.6 - w * 0.42) + rand(0, 3)));
    }
    Horde.skin();
  },
  // every four waves the light turns: sunset, ash storm, night
  moodOf(w) { return ['dusk', 'storm', 'night'][Math.floor(Math.max(0, w - 1) / 4) % 3]; },
  nextWave() {
    this.wave++; this.restock(); this.mood = this.moodOf(this.wave);
    this.windTo = this.wave < 3 ? 0 : (Math.random() < 0.5 ? -1 : 1) * rand(2, Math.min(11, 3 + this.wave)) * (this.mood === 'storm' ? 1.35 : 1);
    if (this.wave > 1) this.hp = Math.min(100, this.hp + 20);
    this.populate(this.wave); this.on('wave', this.wave);
  },
  alive() { let n = 0; for (const m of Horde.list) if (!m.dead) n++; return n; },

  // ---- controls ----
  turnBy(dx, dy) {                                // radians on the screen, already scaled by the zoom
    this.yaw = clamp(this.yaw + dx, -LIMIT.yaw, LIMIT.yaw); this.pitch = clamp(this.pitch + dy, LIMIT.down, LIMIT.up);
    this.on('turn', Math.abs(dx) + Math.abs(dy));
  },
  setScope(on) {
    if (on === this.want || this.state !== 'play' || (on && this.ducking)) return;
    const [y0, p0] = this.aim();
    // both views must look at the same spot although their eyes stand 4 m apart
    if (on) {
      const c = this.behind(this.yaw, this.pitch), hit = City.cast(c, add(c, dirOf(this.yaw, this.pitch), 1100)), P = hit && hit.t > 0.02 ? hit.p : add(c, dirOf(this.yaw, this.pitch), 800);
      [this.yaw, this.pitch] = anglesOf(sub(P, this.eye()));
    } else {
      const d = dirOf(this.yaw, this.pitch), hit = City.cast(this.eye(), add(this.eye(), d, 1100)), P = hit && hit.t > 0.02 ? hit.p : add(this.eye(), d, 800);
      for (let i = 0; i < 6; i++) [this.yaw, this.pitch] = anglesOf(sub(P, this.behind(this.yaw, this.pitch)));
    }
    this.yaw = clamp(this.yaw, -LIMIT.yaw, LIMIT.yaw); this.pitch = clamp(this.pitch, LIMIT.down, LIMIT.up);
    this.slipYaw += y0 - this.aim()[0]; this.slipPitch += p0 - this.aim()[1];
    this.want = on; this.on(on ? 'raise' : 'lower');
  },
  setZoom(i) { i = clamp(i, 0, ZOOMS.length - 1); if (i !== this.zoom) { this.zoom = i; this.on('zoom'); } },
  setDuck(on) { if (this.state !== 'play') on = false; if (on === this.ducking) return; if (on) this.setScope(false); this.ducking = on; this.on('duck', on); },
  startReload() { if (this.state !== 'play' || this.reload > 0 || this.ammo === RIFLE.mag) return; this.reload = RIFLE.reload; this.on('reload'); },
  trigger() {
    if (this.state !== 'play') return false;
    if (!this.want) { this.setScope(true); return false; }
    if (!this.aimed() || this.bolt > 0 || this.reload > 0) return false;
    if (!this.ammo) { this.on('empty'); this.startReload(); return false; }
    const [y, p] = this.aim();
    this.bullets.push(Bal.fire(this.eye(), y, p, this.wind)); this.ammo--; this.shots++; this.bolt = RIFLE.bolt; this.kickV = RIFLE.kick * 22; this.on('shot');
    return true;
  },

  // ---- hits ----
  wound(h, b) {
    const m = h.m, K = m.K, z = h.zone, d = z === 'head' ? HEAD_DAMAGE : z === 'body' ? K.body : z === 'sac' ? 999 : z === 'plate' ? 30 : K.limb, R = len(sub(h.p, City.eye));
    const idle = m.state === 'idle', dir = norm(b.v);
    m.hp -= d; m.flinch = 1; this.hits++; this.streak++;
    if (z === 'limb') m.lame = 0.45;
    m.rouse(0.4);
    this.on('hit', h, dir);
    if (m.hp > 0) return;
    if (z === 'head') this.heads++;
    this.kill(m, h.p, [dir[0] * 7, dir[1] * 7, dir[2] * 7 + 1.2], z);
    const pts = Math.round(K.score * (R / 200) * (z === 'head' ? 2 : 1) * (m.speed > 1.5 ? 1.25 : 1) * (1 + Math.min(10, this.streak - 1) * 0.1) / 5) * 5;
    this.score += pts; if (R > this.longest) this.longest = R;
    this.last = { pts, R, zone: z, idle, t: this.t }; this.on('kill', m, this.last);
  },
  kill(m, at, push, zone) {
    if (m.dead) return;
    m.dead = TICK; m.noHead = zone === 'head'; this.kills++; m.drop(at, push);
    if (m.kind === 'spitter' && (zone === 'sac' || m.charge > 0.3)) this.blast(at, 7, m);
  },
  blast(at, r, by, what = 'blast') {
    this.on(what, at, r);
    for (const m of Horde.list) if (!m.dead && m !== by) { const c = add(m.p, [0, 0, 1]), d = len(sub(c, at)); if (d < r) { const p = norm(sub(c, at)); m.hp -= 260 * (1 - d / r) + 60; m.flinch = 1; if (m.hp <= 0) { this.score += m.K.score; this.kill(m, at, [p[0] * 9, p[1] * 9, 6], 'blast'); } } }
  },
  // A barrel: everything around it, and the barrels beside it a quarter second later.
  // All that follows from one shot is one chain; from three dead on it pays half again.
  boom(k, chain = { n: 0, pts: 0, open: 0, at: null }) {
    const b = City.barrels[k]; if (b.gone) return this.settle(chain);
    City.drop(b); chain.at = b.p;
    const kills = this.kills, score = this.score;
    this.blast(b.p, 9, null, 'barrel'); this.scare(b.p, 32);
    chain.n += this.kills - kills; chain.pts += this.score - score;
    City.barrels.forEach((o, j) => { if (!o.gone && len(sub(o.p, b.p)) < 9 && !this.fuses.some((f) => f.k === j)) { this.fuses.push({ k: j, t: 0.25, chain }); chain.open++; } });
    this.settle(chain);
  },
  settle(chain) {
    if (chain.open || !chain.n) return;
    if (chain.n >= 3) { const extra = Math.round(chain.pts / 2); this.score += extra; chain.pts += extra; }
    this.on('chain', chain);
  },
  hurtBy(n, why) {
    if (this.state !== 'play') return;
    this.hp -= n; this.hurt = 1; this.on('hurt', why);
    if (this.hp <= 0) { this.hp = 0; this.state = 'over'; this.setScopeOff(); if (this.score > this.best) { this.best = this.score; store.set('best', this.best); this.record = true; } else this.record = false; this.on('over'); }
  },
  setScopeOff() { this.want = false; this.ducking = false; },
  breach(m) { this.hurtBy(m.K.reach, m.kind); m.gone = true; },

  // ---- one step ----
  tick() {
    const dt = TICK; this.t += dt;
    if (this.state === 'play') {
      if (!this.alive()) { if (this.rest <= 0) { this.rest = 5.5; if (this.wave) { this.mood = this.moodOf(this.wave + 1); this.on('clear'); } } this.rest -= dt; if (this.rest <= 0) this.nextWave(); }
    }
    this.wind += (this.windTo + Math.sin(this.t * 0.31) * Math.abs(this.windTo) * 0.14 - this.wind) * dt * 0.6;
    // rifle
    this.duck += clamp((this.ducking ? 1 : 0) - this.duck, -dt * 5, dt * 6);
    this.scope = clamp(this.scope + (this.want && this.duck < 0.3 ? dt : -dt * 1.4) / RIFLE.raise, 0, 1);
    this.z *= Math.pow(ZOOMS[this.zoom] / this.z, 0.2);
    if (this.bolt > 0) { this.bolt -= dt; if (this.bolt <= 0 && !this.ammo) this.startReload(); }
    if (this.reload > 0) { this.reload -= dt; if (this.reload <= 0) { this.reload = 0; this.ammo = RIFLE.mag; this.on('loaded'); } }
    const hold = this.holding && this.aimed() && this.winded <= 0 && this.breath > 0;
    if (hold) { this.breath -= dt / RIFLE.breath; if (this.breath <= 0) { this.breath = 0; this.winded = 2.4; this.on('winded'); } }
    else { this.winded = Math.max(0, this.winded - dt); if (!this.holding || this.winded > 0) this.breath = Math.min(1, this.breath + dt / 3.4); }
    // breathing moves the sight in a slow leaning eight, a held breath leaves the pulse
    this.amp = (this.amp || 0) + ((this.aimed() ? (hold ? 0.00010 : this.winded > 0 ? 0.0026 : 0.00125) : 0) - (this.amp || 0)) * dt * 6;
    this.swayT += dt * (this.winded > 0 ? 1.7 : 1); const s = this.swayT;
    this.sway = [(Math.sin(s * 0.83) + Math.sin(s * 1.91 + 1) * 0.35) * this.amp, (Math.sin(s * 1.66 + 0.6) * 0.8 + Math.sin(s * 2.7) * 0.25) * this.amp];
    this.kickV -= (this.kick * 90 + this.kickV * 13) * dt; this.kick += this.kickV * dt;
    const k = Math.exp(-dt * 11); this.slipYaw *= k; this.slipPitch *= k; this.hurt = Math.max(0, this.hurt - dt * 1.4);

    for (const m of Horde.list) m.step(dt);
    for (let i = Horde.list.length - 1; i >= 0; i--) { const m = Horde.list[i]; if (m.gone || m.dead > 40) Horde.list.splice(i, 1); }
    Horde.skin();
    // what the crosshair rests on
    if (this.scope > 0.5 && ++this.rangeN % 6 === 0) {
      const [y, p] = this.aim(), e = this.eye(), far = add(e, dirOf(y, p), 1000), c = City.cast(e, far), h = Horde.hit(e, far); this.range = h && (!c || h.t < c.t) ? h.t * 1000 : c ? c.t * 1000 : 0;
    }
    this.fly(dt); this.lob(dt);
    for (let i = this.fuses.length - 1; i >= 0; i--) { const f = this.fuses[i]; if ((f.t -= dt) > 0) continue; this.fuses.splice(i, 1); f.chain.open--; this.boom(f.k, f.chain); }
  },
  rangeN: 0,
  fly(dt) {
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i]; b.q = b.p; b.t += dt; b.p = Bal.at(b, b.t); this.on('flight', b);
      const c = City.cast(b.q, b.p), h = Horde.hit(b.q, b.p); let s = null;
      for (const l of Horde.spits) { const d = sub(b.p, b.q), k = clamp(dot(sub(l.p, b.q), d) / dot(d, d), 0, 1); if (len(sub(add(b.q, d, k), l.p)) < 0.95 && (!c || k < c.t)) s = l; }
      if (s) { Horde.spits.splice(Horde.spits.indexOf(s), 1); this.hits++; this.streak++; this.score += 300; this.last = { pts: 300, R: len(sub(s.p, City.eye)), zone: 'spit', t: this.t }; this.on('shotdown', s.p, this.last); this.bullets.splice(i, 1); continue; }
      if (h && (!c || h.t <= c.t)) { this.wound(h, b); this.scare(h.p, 32); this.bullets.splice(i, 1); continue; }
      if (c && c.barrel !== undefined) { this.hits++; this.streak++; this.boom(c.barrel); this.bullets.splice(i, 1); continue; }
      if (c || b.t > Bal.MAX_T) { this.streak = 0; if (c) { this.on('impact', c); this.scare(c.p, 24); } this.bullets.splice(i, 1); }
    }
  },
  // a bullet striking close by wakes the ones who hear it
  scare(p, r) { for (const m of Horde.list) if (!m.dead && Math.hypot(m.p[0] - p[0], m.p[1] - p[1]) < r) m.rouse(rand(0.3, 1.2)); },
  lob(dt) {
    for (let i = Horde.spits.length - 1; i >= 0; i--) {
      const l = Horde.spits[i]; l.t += dt; l.p = [l.o[0] + l.v[0] * l.t, l.o[1] + l.v[1] * l.t, l.o[2] + l.v[2] * l.t - Bal.G * l.t * l.t / 2];
      if (l.t < SPIT_T) continue;
      Horde.spits.splice(i, 1); this.on('splash', l.p); if (this.duck < 0.6) this.hurtBy(18, 'spit'); else this.on('dodged');
    }
  }
};
