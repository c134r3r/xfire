'use strict';
// ============================================================
// LONGSHOT - rules: rifle, scope, waves, score. No drawing and no input here;
// tick() advances one step of 1/60 s and can run without a picture.
//
// The two views are two tools. Outside the scope you see the whole city but
// cannot shoot; in the scope you can shoot but see one street. What you do not
// see goes on marching.
// ============================================================
const ZOOMS = [6, 10, 16, 24];
const RIFLE = { id: 'rifle', name: 'Rifle', mag: 5, bolt: 1.15, reload: 2.6, raise: 0.3, breath: 4.2, kick: 0.0125, zooms: ZOOMS, start: 1, sway: 1, bal: Bal };
// one round, slow to load, made for machines
const ROCKET = { id: 'rocket', name: 'Rocket launcher', mag: 1, bolt: 0.5, reload: 5.6, raise: 0.38, kick: 0.02, zooms: [3, 5, 8], start: 1, sway: 1.5, bal: BalRocket };
// bolted to the nest, no scope. The barrel is too hot after `hot` seconds of fire; in short bursts it cools and the belt lasts longer.
const MACHINE = { id: 'mg', name: 'Machine gun', mag: 75, bolt: 0.1, reload: 4.4, kick: 0.0016, hot: 5, cool: 3.6, bal: BalGun };
const ARMS = [RIFLE, ROCKET, MACHINE], SWAP = 0.55;
const MG_DAMAGE = { head: 1.3, body: 0.36, limb: 0.22, near: 130, far: 320 };      // share of the rifle's damage; full up to `near` metres
const VIEW = { fov: 50 * DEG, back: 4.4, up: 0.95, right: 0.95 };
const LIMIT = { yaw: 62 * DEG, up: 12 * DEG, down: -56 * DEG };

const Game = {
  state: 'menu', mood: 'dusk', wave: 0, score: 0, best: store.get('best', 0), hp: 100, t: 0, rest: 0, wind: 0, windTo: 0,
  yaw: 0, pitch: -0.17, slipYaw: 0, slipPitch: 0, scope: 0, want: false, zoom: 1, z: ZOOMS[1],
  arm: RIFLE, ammo: RIFLE.mag, mags: {}, swap: 0, mount: 0, firing: false, heat: 0, aired: 0, bolt: 0, reload: 0, breath: 1, holding: false, winded: 0, swayT: 0, sway: [0, 0], kick: 0, kickV: 0,
  duck: 0, ducking: false, bullets: [], range: 0, hurt: 0, streak: 0, shots: 0, hits: 0, heads: 0, kills: 0, longest: 0, last: null,
  fuses: [],
  listeners: [], on(name, a, b) { for (const f of this.listeners) f(name, a, b); },

  // the head: behind the rifle or behind the machine gun
  eye() { const m = smooth(0, 1, this.mount), a = City.eye, b = City.nest; return [lerp(a[0], b[0], m), lerp(a[1], b[1], m), lerp(a[2], b[2], m) - this.duck * 0.95]; },
  get gunner() { return this.arm === MACHINE; },
  aimed() { return this.scope >= 1 && !this.gunner; },
  aim() { return [this.yaw + this.sway[0] + this.slipYaw, clamp(this.pitch + this.sway[1] + this.kick + this.slipPitch, LIMIT.down, LIMIT.up + 0.05)]; },
  behind(yaw, pitch) { const f = dirOf(yaw, pitch), r = [Math.cos(yaw), -Math.sin(yaw), 0]; return add(add(add(this.eye(), f, -VIEW.back), r, VIEW.right), [0, 0, 1], VIEW.up); },

  restock() { this.fuses.length = 0; const gone = City.barrels.some((b) => b.gone); City.restore(); this.on('restock', gone); },
  start() {
    Horde.clear(); this.bullets.length = 0; this.restock();
    Object.assign(this, { state: 'play', mood: 'dusk', wave: 0, score: 0, hp: 100, t: 0, rest: 2.5, wind: 0, windTo: 0, yaw: 0, pitch: -0.17, slipYaw: 0, slipPitch: 0, scope: 0, want: false, arm: RIFLE, ammo: RIFLE.mag, mags: { rocket: ROCKET.mag, mg: MACHINE.mag }, zoom: 1, swap: 0, mount: 0, firing: false, heat: 0, bolt: 0, reload: 0, breath: 1, holding: false, winded: 0, kick: 0, kickV: 0, duck: 0, ducking: false, hurt: 0, streak: 0, shots: 0, hits: 0, heads: 0, kills: 0, longest: 0, last: null });
    Gear.reset(); this.on('start');
  },
  menu() { this.state = 'menu'; Horde.clear(); this.bullets.length = 0; this.scope = 0; this.want = false; this.duck = 0; this.ducking = false; this.arm = RIFLE; this.mount = 0; this.firing = false; Gear.reset(); this.restock(); this.populate(3); for (const m of Horde.list) m.wake = 1e9; },

  // ---- waves ----
  mix(w) { return { husk: Math.min(20, 3 + Math.floor(w * (w < 5 ? 1.5 : 1.2))), runner: w < 2 ? 0 : Math.min(14, Math.floor(w * (w < 5 ? 1.05 : 0.85))), spitter: w < 3 ? 0 : Math.min(7, Math.floor((w - 1) / 2)), brute: w < 4 ? 0 : Math.min(8, Math.floor((w - 1) / 3)), biker: w < 5 ? 0 : Math.min(5, Math.floor((w - 2) / 3)), tank: w < 7 ? 0 : Math.min(3, Math.floor((w - 4) / 3)) }; },
  populate(w) {
    const near = 330 - Math.min(80, w * 8), far = Math.min(660, 420 + w * 40), free = City.spots.filter((s) => s.d > near && s.d < far && Math.abs(s.p[0]) < s.p[1] * 0.75), roofs = City.roofs.filter((r) => { const d = Math.hypot(r.p[0], r.p[1]); return d > 230 && d < far && Math.abs(r.p[0]) < r.p[1] * 0.7; });
    const m = this.mix(w); let k = 0;
    for (const kind in m) for (let i = 0; i < m[kind]; i++) {
      const from = kind === 'spitter' ? roofs : free, spot = from.splice((Math.random() * from.length) | 0, 1)[0]; if (!spot) continue;
      // they do not set off together: whoever shoots the loners first has a smaller horde to stop
      Horde.list.push(makeMutant(kind, spot, kind === 'spitter' ? rand(5, 11) : 6 + k++ * Math.max(0.9, 4.6 - w * 0.42) + rand(0, 3)));
    }
  },
  // every four waves the light turns: sunset, ash storm, night
  moodOf(w) { return ['dusk', 'storm', 'night'][Math.floor(Math.max(0, w - 1) / 4) % 3]; },
  nextWave() {
    this.wave++; this.restock(); this.mood = this.moodOf(this.wave);
    this.windTo = this.wave < 3 ? 0 : (Math.random() < 0.5 ? -1 : 1) * rand(2, Math.min(11, 3 + this.wave)) * (this.mood === 'storm' ? 1.35 : 1);
    if (this.wave > 1) this.hp = Math.min(100, this.hp + 20);
    this.populate(this.wave); Gear.plan(this.wave); this.on('wave', this.wave);
  },
  alive() { let n = 0; for (const m of Horde.list) if (!m.dead) n++; return n; },

  // ---- controls ----
  turnBy(dx, dy) {                                // radians on the screen, already scaled by the zoom
    this.yaw = clamp(this.yaw + dx, -LIMIT.yaw, LIMIT.yaw); this.pitch = clamp(this.pitch + dy, LIMIT.down, LIMIT.up);
    this.on('turn', Math.abs(dx) + Math.abs(dy));
  },
  // where the picture is taken from once the current move is over
  seat(yaw, pitch) { return this.gunner || this.want ? this.head() : this.behind(yaw, pitch); },
  head() { const a = this.gunner ? City.nest : City.eye; return [a[0], a[1], a[2] - this.duck * 0.95]; },
  // both views must look at the same spot although their eyes stand 4 m apart
  keepSpot(change) {
    const [y0, p0] = this.aim(), c = this.seat(this.yaw, this.pitch), d = dirOf(this.yaw, this.pitch), hit = City.cast(c, add(c, d, 1100)), P = hit && hit.t > 0.02 ? hit.p : add(c, d, 800); change();
    for (let i = 0; i < 6; i++) [this.yaw, this.pitch] = anglesOf(sub(P, this.seat(this.yaw, this.pitch)));
    this.yaw = clamp(this.yaw, -LIMIT.yaw, LIMIT.yaw); this.pitch = clamp(this.pitch, LIMIT.down, LIMIT.up);
    this.slipYaw += y0 - this.aim()[0]; this.slipPitch += p0 - this.aim()[1];
  },
  setScope(on) {                                  // behind the machine gun: lean in, a little closer and steadier
    if (on === this.want || this.state !== 'play' || (on && (this.ducking || this.swap > 0))) return;
    this.keepSpot(() => { this.want = on; }); this.on(on ? 'raise' : 'lower');
  },
  setZoom(i) { if (this.gunner) return; i = clamp(i, 0, this.arm.zooms.length - 1); if (i !== this.zoom) { this.zoom = i; this.on('zoom'); } },
  setDuck(on) { if (this.state !== 'play') on = false; if (on === this.ducking) return; if (on) { this.setScope(false); this.firing = false; } this.ducking = on; this.on('duck', on); },
  // a weapon that is put away keeps what is in it. Loading needs hands: it starts over when the weapon comes back.
  setArm(i) {
    const to = ARMS[i]; if (!to || to === this.arm || this.state !== 'play' || this.swap > 0) return;
    this.keepSpot(() => { this.want = false; this.mags[this.arm.id] = this.ammo; if (!this.gunner) this.zooms[this.arm.id] = this.zoom; this.arm = to; });
    this.ammo = this.mags[to.id]; this.zoom = this.zooms[to.id] === undefined ? to.start || 0 : this.zooms[to.id]; if (to.zooms) this.z = to.zooms[this.zoom];
    this.reload = this.bolt = 0; this.firing = false; this.swap = SWAP; this.on('swap', to);
  },
  zooms: {},
  // upgrades from the crates
  magSize() { return this.arm.mag + (this.arm === RIFLE ? Gear.up.mag : 0); },
  loadTime() { return this.arm.reload * (1 - 0.12 * Gear.up.reload); },
  boltTime() { return this.arm !== RIFLE ? this.arm.bolt : Gear.semi > 0 ? 0.45 : RIFLE.bolt * (1 - 0.1 * Gear.up.bolt); },
  startReload() { if (this.state !== 'play' || this.reload > 0 || this.swap > 0 || (this.ammo >= this.magSize() && !(this.gunner && this.heat > 0.5))) return; this.reload = this.loadTime(); this.on('reload', this.arm); },
  press() { this.firing = true; return this.trigger(); },
  trigger() {
    if (this.state !== 'play' || this.swap > 0) return false;
    if (this.gunner) return this.rattle();
    if (!this.want) { this.setScope(true); return false; }
    if (!this.aimed() || this.bolt > 0 || this.reload > 0) return false;
    if (!this.ammo) { this.on('empty'); this.startReload(); return false; }
    const [y, p] = (this.dial && this.dial()) || this.aim(), b = this.arm.bal.fire(this.eye(), y, p, this.wind); b.arm = this.arm; this.bullets.push(b); this.ammo--; this.shots++; this.bolt = this.boltTime(); this.kickV = this.arm.kick * 22 * (Gear.semi > 0 && this.arm === RIFLE ? 1.35 : 1);
    if (this.arm === RIFLE && Gear.semi > 0) Gear.semi--;
    this.on('shot', this.arm); return true;
  },
  // one round of the machine gun; tick() asks for the next as long as the trigger is held
  rattle() {
    if (this.bolt > 0 || this.reload > 0 || this.duck > 0.3 || this.mount < 1) return false; if (!this.ammo) { this.startReload(); return false; }
    const [y, p] = (this.dial && this.dial()) || this.aim(), w = (0.0022 + this.heat * 0.0055) * (this.scope > 0.5 ? 0.65 : 1), a = rand(0, TAU), r = Math.sqrt(Math.random()) * w, b = BalGun.fire(this.eye(), y + Math.cos(a) * r, p + Math.sin(a) * r, this.wind);
    b.arm = MACHINE; b.tracer = this.ammo % 3 === 0; this.bullets.push(b); this.ammo--; this.bolt += MACHINE.bolt; this.aired = 0; this.kickV += MACHINE.kick * 22; this.slipYaw += rand(-1, 1) * 0.0012; this.on('shot', MACHINE); return true;
  },

  // ---- hits ----
  // what one hit takes, by weapon and place
  damage(m, z, arm, R) {
    const K = m.K, d = z === 'head' ? HEAD_DAMAGE : z === 'body' ? K.body : z === 'sac' ? 999 : z === 'plate' ? 30 : K[z] || K.limb; if (arm !== MACHINE) return d;
    const k = lerp(1, 0.15, clamp((R - MG_DAMAGE.near) / (MG_DAMAGE.far - MG_DAMAGE.near), 0, 1)); return k * (z === 'head' ? K.body * MG_DAMAGE.head : z === 'sac' ? 60 : m.vehicle && z !== 'body' ? d * 0.13 : z === 'plate' ? 7 : z === 'body' ? d * MG_DAMAGE.body : d * MG_DAMAGE.limb);
  },
  wound(h, b) {
    const m = h.m, z = h.zone, R = len(sub(h.p, City.eye)), gun = b.arm === MACHINE, d = this.damage(m, z, b.arm, R);
    const idle = m.state === 'idle', dir = norm(b.v);
    m.hp -= d; m.flinch = gun ? Math.max(m.flinch, 0.35) : 1; if (!gun) { this.hits++; this.streak++; }
    if (z === 'limb') m.lame = gun ? Math.max(0.45, m.lame - 0.12) : 0.45;
    m.rouse(0.4);
    this.on('hit', h, dir);
    if (m.hp > 0) return;
    if (z === 'head') this.heads++;
    const p = gun ? 2.5 : 7; this.kill(m, h.p, [dir[0] * p, dir[1] * p, dir[2] * p + 1.2], z); this.reward(m, R, z, idle, gun);
  },
  reward(m, R, z, idle, plain) {
    const pts = Math.round(m.K.score * (R / 200) * (z === 'head' ? 2 : 1) * (m.speed > 1.5 ? 1.25 : 1) * (plain ? 0.7 : 1 + Math.min(10, Math.max(0, this.streak - 1)) * 0.1) / 5) * 5;
    this.score += pts; if (R > this.longest) this.longest = R;
    this.last = { pts, R, zone: z, idle, t: this.t }; this.on('kill', m, this.last);
  },
  kill(m, at, push, zone) {
    if (m.dead) return;
    m.dead = TICK; m.noHead = zone === 'head'; this.kills++; const loaded = m.charge > 0.3; m.drop(at, push);
    if (m.kind === 'spitter' && (zone === 'sac' || loaded)) this.blast(at, 7, m);
    if (m.vehicle && (m.kind === 'tank' || zone === 'fuel')) this.explode(m.middle(), { r: 7, flesh: 160, steel: 120 }, m);
  },
  // the acid of a spitter
  blast(at, r, by) { this.on('blast', at, r); this.shove(at, { r, flesh: 260, steel: 60 }, by); },
  // fire: rockets, barrels, fuel. `flesh` and `steel` are the damage in the middle, falling to a fifth at the rim.
  // Barrels it reaches follow; `chain` adds up what all of them do.
  explode(at, B, by, chain) {
    this.on('boom', at, B.r); const kills = this.kills, score = this.score, n = this.shove(at, B, by, chain); this.scare(at, 45);
    if (chain) { chain.n += this.kills - kills; chain.pts += this.score - score; chain.at = at; }
    const next = chain || { n: 0, pts: 0, open: 0, at };
    for (const o of City.barrels) if (!o.gone && len(sub(o.p, at)) < B.r) this.light(o, next);
    Gear.jolt(at, B.r, next); return n;
  },
  // a barrel, red or rolled, that goes off a quarter second from now
  light(o, chain) { if (this.fuses.some((f) => f.o === o)) return; this.fuses.push({ o, t: 0.25, chain }); chain.open++; },
  shove(at, B, by, quiet) {
    let n = 0, sum = 0; const score = this.score;
    for (const m of Horde.list) {
      if (m.dead || m === by) continue; const c = m.vehicle ? m.middle() : add(m.p, [0, 0, 1]), v = sub(c, at), d = Math.max(0, len(v) - (m.kind === 'tank' ? 2.6 : 0.5)); if (d >= B.r) continue;
      const p = norm(v); m.hp -= (m.vehicle && m.kind === 'tank' ? B.steel : B.flesh) * (1 - 0.8 * d / B.r); m.flinch = 1; m.rouse(0.2); if (m.hp > 0) continue;
      this.kill(m, at, [p[0] * 9, p[1] * 9, 6], 'blast'); this.score += m.K.score; n++; sum = Math.max(sum, len(sub(c, City.eye)));
    }
    if (n) { this.last = { pts: this.score - score, R: sum, zone: 'blast', n, t: this.t }; if (!quiet) this.on('swept', at, this.last); } return n;
  },
  // A red barrel. All that follows from one shot is one chain, whichever barrels are in it;
  // from three dead on it pays half again.
  boom(o, chain = { n: 0, pts: 0, open: 0, at: null }) {
    if (!o.gone) { City.drop(o); this.on('barrel', o.p); this.explode(o.p, BARREL, null, chain); }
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
  setScopeOff() { this.want = false; this.ducking = false; this.firing = false; },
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
    this.swap = Math.max(0, this.swap - dt); this.mount = clamp(this.mount + (this.gunner ? dt : -dt) / SWAP, 0, 1);
    this.scope = clamp(this.scope + (this.want && this.duck < 0.3 && this.swap <= 0 ? dt : -dt * 1.4) / (this.arm.raise || 0.18), 0, 1);
    if (this.arm.zooms) this.z *= Math.pow(this.arm.zooms[this.zoom] / this.z, 0.2);
    if (this.gunner) this.work(dt); else { if (this.bolt > 0) this.bolt -= dt; this.heat = Math.max(0, this.heat - dt / MACHINE.cool); }
    if (!this.ammo && this.bolt <= 0 && this.swap <= 0) this.startReload();
    if (this.reload > 0) { this.reload -= dt; if (this.reload <= 0) { this.reload = 0; this.ammo = this.magSize(); if (this.gunner) this.heat = 0; this.on('loaded'); } }
    const hold = this.holding && this.aimed() && this.winded <= 0 && this.breath > 0;
    if (hold) { this.breath -= dt / (RIFLE.breath * (1 + 0.2 * Gear.up.breath)); if (this.breath <= 0) { this.breath = 0; this.winded = 2.4; this.on('winded'); } }
    else { this.winded = Math.max(0, this.winded - dt); if (!this.holding || this.winded > 0) this.breath = Math.min(1, this.breath + dt / 3.4); }
    // breathing moves the sight in a slow leaning eight, a held breath leaves the pulse
    this.amp = (this.amp || 0) + ((this.aimed() ? (hold ? 0.00010 : this.winded > 0 ? 0.0026 : 0.00125) * this.arm.sway : 0) - (this.amp || 0)) * dt * 6;
    this.swayT += dt * (this.winded > 0 ? 1.7 : 1); const s = this.swayT;
    this.sway = [(Math.sin(s * 0.83) + Math.sin(s * 1.91 + 1) * 0.35) * this.amp, (Math.sin(s * 1.66 + 0.6) * 0.8 + Math.sin(s * 2.7) * 0.25) * this.amp];
    this.kickV -= (this.kick * 90 + this.kickV * 13) * dt; this.kick += this.kickV * dt;
    const k = Math.exp(-dt * 11); this.slipYaw *= k; this.slipPitch *= k; this.hurt = Math.max(0, this.hurt - dt * 1.4);

    for (const m of Horde.list) m.step(dt);
    for (let i = Horde.list.length - 1; i >= 0; i--) { const m = Horde.list[i]; if (m.gone || m.dead > 40) Horde.list.splice(i, 1); }
    // what the crosshair rests on
    if (this.scope > 0.5 && ++this.rangeN % 6 === 0) {
      const [y, p] = this.aim(), e = this.eye(), far = add(e, dirOf(y, p), 1000), c = City.cast(e, far), h = Horde.hit(e, far); this.range = h && (!c || h.t < c.t) ? h.t * 1000 : c ? c.t * 1000 : 0;
    }
    this.fly(dt); this.lob(dt); Gear.step(dt);
    for (let i = this.fuses.length - 1; i >= 0; i--) { const f = this.fuses[i]; if ((f.t -= dt) > 0) continue; this.fuses.splice(i, 1); f.chain.open--; if (f.o.boxes) this.boom(f.o, f.chain); else Gear.ignite(f.o, f.chain); }
  },
  // the machine gun: heat rises with every second of fire and falls in the pauses
  work(dt) {
    this.aired += dt; const on = this.firing && this.reload <= 0 && this.ammo > 0 && this.duck <= 0.3 && this.mount >= 1 && this.state === 'play'; this.bolt = Math.max(on ? this.bolt - dt : 0, this.bolt - dt);
    if (!on) { if (this.aired > 0.15 && this.reload <= 0) this.heat = Math.max(0, this.heat - dt / MACHINE.cool); return; }
    this.heat += dt / MACHINE.hot; if (this.heat >= 1) { this.heat = 1; this.firing = false; this.on('hot'); this.reload = this.loadTime(); this.on('reload', MACHINE); return; } this.rattle();
  },
  rangeN: 0,
  fly(dt) {
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i]; b.q = b.p; b.t += dt; b.p = b.bal.at(b, b.t); this.on('flight', b);
      const c = City.cast(b.q, b.p), h = Horde.hit(b.q, b.p); let s = null;
      for (const l of Horde.spits) { const d = sub(b.p, b.q), k = clamp(dot(sub(l.p, b.q), d) / dot(d, d), 0, 1); if (len(sub(add(b.q, d, k), l.p)) < 0.95 && (!c || k < c.t)) s = l; }
      if (b.arm === ROCKET) {
        const g = Gear.hit(b.q, b.p), t = Math.min(c ? c.t : 2, h ? h.t : 2, g ? g.t : 2, s ? 0 : 2);
        if (t <= 1) { this.bullets.splice(i, 1); this.strike(b, add(b.q, sub(b.p, b.q), t), h && h.t <= t ? h : null, s); } else if (b.t > b.bal.MAX_T) { this.streak = 0; this.bullets.splice(i, 1); this.strike(b, b.p, null, null); }
        continue;
      }
      if (s) { Horde.spits.splice(Horde.spits.indexOf(s), 1); this.hits++; this.streak++; this.score += 300; this.last = { pts: 300, R: len(sub(s.p, City.eye)), zone: 'spit', t: this.t }; this.on('shotdown', s.p, this.last); this.bullets.splice(i, 1); continue; }
      const g = Gear.hit(b.q, b.p); if (g && (!c || g.t <= c.t) && (!h || g.t <= h.t)) { if (b.arm !== MACHINE) this.hits++; this.bullets.splice(i, 1); Gear.shot(g); continue; }
      if (h && (!c || h.t <= c.t)) { this.wound(h, b); this.scare(h.p, b.arm === MACHINE ? 14 : 32); this.bullets.splice(i, 1); continue; }
      if (c && c.barrel !== undefined) { if (b.arm !== MACHINE) { this.hits++; this.streak++; } this.boom(City.barrels[c.barrel]); this.bullets.splice(i, 1); continue; }
      if (c || b.t > b.bal.MAX_T) { if (b.arm !== MACHINE) this.streak = 0; if (c) { this.on('impact', c, b.arm); this.scare(c.p, b.arm === MACHINE ? 10 : 24); } this.bullets.splice(i, 1); }
    }
  },
  // a rocket goes off: whoever it touches takes the full charge, the rest by distance
  strike(b, at, h, spit) {
    if (spit) { Horde.spits.splice(Horde.spits.indexOf(spit), 1); this.score += 300; } const dir = norm(b.v), back = add(at, dir, -0.3); let hit = false;
    if (h) { const m = h.m, idle = m.state === 'idle'; hit = true; this.hits++; this.streak++; m.hp -= m.kind === 'tank' ? 480 : 600; m.flinch = 1; m.rouse(0.2); if (m.hp <= 0) { this.kill(m, at, [dir[0] * 10, dir[1] * 10, 6], 'blast'); this.reward(m, len(sub(at, City.eye)), 'rocket', idle, false); } }
    if (!this.explode(back, { r: 6, flesh: 170, steel: 0 }, h && h.m) && !hit) this.streak = 0; else if (!hit) this.hits++;
  },
  // a bullet striking close by wakes the ones who hear it
  scare(p, r) { for (const m of Horde.list) if (!m.dead && Math.hypot(m.p[0] - p[0], m.p[1] - p[1]) < r) m.rouse(rand(0.3, 1.2)); },
  lob(dt) {
    for (let i = Horde.spits.length - 1; i >= 0; i--) {
      const l = Horde.spits[i]; l.t += dt; l.p = [l.o[0] + l.v[0] * l.t, l.o[1] + l.v[1] * l.t, l.o[2] + l.v[2] * l.t - Bal.G * l.t * l.t / 2];
      if (l.t < SPIT_T) continue;
      Horde.spits.splice(i, 1); this.on(l.kind === 'shell' ? 'shell' : 'splash', l.p); if (this.duck < 0.6) this.hurtBy(l.kind === 'shell' ? SHELL_DAMAGE : 18, l.kind || 'spit'); else this.on('dodged');
    }
  }
};
