'use strict';
// ============================================================
// LONGSHOT - what drives up later: motorbikes and tanks
// Both walk the same streets as the mutants and are kept in the same list. The
// machine is a rig (02b-bodies): what is drawn is what is hit. A bike dies with
// its rider or with its fuel tank; a tank shrugs off bullets except in the
// glowing vent at the front and the fuel drums at the back.
// ============================================================
Object.assign(KINDS, {
  biker: { hp: 110, body: 110, limb: 50, speed: 12, size: 1.04, reach: 24, score: 260, skin: [0.2, 0.15, 0.12], glow: [1.0, 0.62, 0.2], metal: 45, fuel: 999, turn: 3.2 },
  tank:  { hp: 900, body: 0, limb: 0, speed: 2.4, size: 1, reach: 60, score: 1200, skin: [1, 1, 1], glow: [1.0, 0.36, 0.08], armor: 14, vent: 150, fuel: 220, turn: 0.75 }
});
const SHELL_DAMAGE = 20;

class Vehicle extends Mutant {
  constructor(kind, spot, wake) {
    super(kind, spot, wake); this.vehicle = true; this.size = this.K.size; this.rig = RIGS[kind === 'tank' ? 'tank' : 'bike']; this.R = new Float32Array(this.rig.n * 12);
    Object.assign(this, { bank: 0, roll: 0, spin: 0, aim: 0, lift: 0, liftV: 0, tip: 0, recoil: 0, travel: 0, cool: rand(5, 9), skid: 0 }); this.pose();
  }
  step(dt) {
    this.t += dt; this.flinch = Math.max(0, this.flinch - dt * 2.5); this.recoil = Math.max(0, this.recoil - dt * 1.6);
    if (this.dead) { this.dead += dt; this.wreck(dt); return; }
    let want = 0;
    if (this.state === 'idle') { if (this.t > this.wake) this.setOff(); }
    if (this.state === 'march') {
      if (Math.hypot(this.way[0][0] - this.p[0], this.way[0][1] - this.p[1]) < 1 + this.K.speed * 0.38) { this.way.shift(); if (!this.way.length) { this.state = 'here'; Game.breach(this); return; } }
      const off = turn(Math.atan2(this.way[0][0] - this.p[0], this.way[0][1] - this.p[1]) - this.yaw), a = Math.abs(off), rate = clamp(off * 2.5, -1, 1) * this.K.turn;
      this.yaw += rate * dt; this.bank += ((this.kind === 'biker' ? clamp(rate * this.speed * 0.035, -0.6, 0.6) : 0) - this.bank) * Math.min(1, dt * 6);
      want = this.K.speed * (this.kind === 'tank' ? Math.max(0, Math.cos(Math.min(a * 1.6, 1.57))) : 1 - 0.55 * Math.min(1, a)) * (this.p[1] < 118 ? 0.75 : 1);
      if (this.kind === 'tank') want = this.gunnery(dt, want);
    }
    this.speed += (want - this.speed) * Math.min(1, dt * (this.kind === 'tank' ? 1.5 : 2.5)); this.vel = [Math.sin(this.yaw) * this.speed, Math.cos(this.yaw) * this.speed, 0]; this.roll_(dt);
  }
  roll_(dt) {
    this.p[0] += this.vel[0] * dt; this.p[1] += this.vel[1] * dt; const z = City.ground(this.p[0], this.p[1]); this.p[2] += (z - this.p[2]) * Math.min(1, dt * 14); this.travel += this.speed * dt; this.spin -= this.speed * dt / 0.35; this.pose();
  }
  // the tank stops, its muzzle glows, then it fires at the ridge: the same duck that saves you from spit
  gunnery(dt, want) {
    this.aim += clamp(turn(Math.atan2(-this.p[0], -this.p[1]) - this.yaw - this.aim), -1, 1) * dt * 1.2; this.cool -= dt; if (this.cool > 0) return want;
    if (this.charge === 0 && (this.p[1] < 70 || !City.sees(City.eye, this.muzzle()))) { this.cool = 1.5; return want; }
    this.charge += dt / 1.7; if (this.charge < 1) return 0;
    this.charge = 0; this.cool = rand(9, 13); this.recoil = 1; const o = this.muzzle(), d = sub(add(City.eye, [rand(-1, 1), 0.6, -0.4]), o); Horde.spits.push({ kind: 'shell', o, v: [d[0] / SPIT_T, d[1] / SPIT_T, d[2] / SPIT_T + Bal.G * SPIT_T / 2], t: 0, p: o, by: this }); Game.on('cannon', this); return 0;
  }
  muzzle() { return frameAt(this.R, 2, 0, 3.1, 0); }
  pose() {
    if (!this.R) return; this.fresh = false; const sl = City.slope(this.p[0], this.p[1]), up = norm([-sl[0], -sl[1], 1]), co = Math.cos(this.yaw), si = Math.sin(this.yaw), R = this.R, J = this.J, right = [co, -si, 0];
    if (this.kind === 'tank') {
      setFrame(R, 0, this.p, up, right); const at = frameAt(R, 0, 0, -0.35, 1.42 + this.lift), a = this.aim, x = frameDir(R, 0, Math.cos(a), -Math.sin(a), 0), u = add(up, x, this.tip); setFrame(R, 1, at, u, x);
      // the gun follows the ridge in height
      const f = frameDir(R, 1, 0, 1, 0), o = frameAt(R, 1, 0, 0.95 - this.recoil * this.recoil * 0.5, 0.33), g = this.dead ? add(f, frameDir(R, 1, 0, 0, 1), -0.12) : norm(add(f, [0, 0, 1], clamp((City.eye[2] - o[2]) / Math.max(60, Math.hypot(o[0], o[1])) - f[2], -0.1, 0.5))), r = frameDir(R, 1, 1, 0, 0); setFrame(R, 2, o, cross(r, g), r);
      const set = (k, q) => { J[k][0] = q[0]; J[k][1] = q[1]; J[k][2] = q[2]; }; set(CHEST, frameAt(R, 0, 0, 1.2, 1.1)); set(HEAD, frameAt(R, 0, 0, 2.8, 1.2)); set(PELVIS, this.p); set(HAR, frameAt(R, 2, 0, 3.1, 0)); return;
    }
    // the bike leans into the turn, the rider sits on it
    const lean = this.bank + this.roll, u = norm(add(up, norm(cross(cross(up, right), up)), Math.tan(clamp(lean, -1.4, 1.4)))), hop = this.dead ? 0 : Math.sin(this.travel * 1.7) * 0.02 * Math.min(1, this.speed / 6); setFrame(R, 0, add(this.p, up, hop), u, right);
    const steer = clamp(this.bank * 0.5, -0.4, 0.4) + (this.dead ? this.roll * 0.3 : 0); setFrame(R, 1, frameAt(R, 0, 0, 0.5, 0.82), frameDir(R, 0, 0, 0, 1), frameDir(R, 0, Math.cos(steer), -Math.sin(steer), 0));
    const wheel = (k, y) => setFrame(R, k, frameAt(R, 0, 0, y, 0.35), frameDir(R, 0, 0, -Math.sin(this.spin), Math.cos(this.spin)), frameDir(R, 0, 1, 0, 0)); wheel(2, -0.7); wheel(3, 0.77);
    if (this.dead) return; const s = this.size, L = BODY.biker.L, set = (k, q) => { J[k][0] = q[0]; J[k][1] = q[1]; J[k][2] = q[2]; }, at = (x, y, z) => frameAt(R, 0, x, y, z), fl = this.flinch * 0.12, nod = Math.sin(this.t * 11) * 0.006;
    set(PELVIS, at(0, -0.3, 0.93)); set(CHEST, at(0, 0.0 - fl, 1.29 + nod)); set(HEAD, at(0, 0.17 - fl, 1.53 + nod));
    for (const [S, H, d] of [[SHL, HIL, -1], [SHR, HIR, 1]]) {
      const a = at(d * 0.21, -0.03 - fl, 1.4 + nod), h = frameAt(R, 1, d * 0.34, -0.08, 0.25), e = bend(a, h, L[S] * s, L[S + 1] * s, frameDir(R, 0, d, -0.4, 0.3)); set(S, a); set(S + 1, e); set(S + 2, h);
      const b = at(d * 0.1, -0.3, 0.88), f = at(d * 0.21, -0.02, 0.36), k = bend(b, f, L[H] * s, L[H + 1] * s, frameDir(R, 0, d * 0.35, 1, 0.3)); set(H, b); set(H + 1, k); set(H + 2, f);
    }
  }
  struck(p, d) { const a = rigHit(this.rig, this.R, p, d), b = this.body ? super.struck(p, d) : null; return !a || (b && b.t < a.t) ? b : a; }
  middle() { return add(this.p, [0, 0, 1], 1); }
  get wide() { return this.kind === 'tank' ? 4.8 : 1.9; }
  drop(at, push) {
    if (this.kind === 'tank') { this.liftV = 7.5; this.tipV = rand(-0.9, 0.9); this.charge = 0; return; }
    this.vel = this.vel.map((v) => v * 0.8); super.drop(at, push); this.skid = this.speed; this.side = pick([-1, 1]);
  }
  wreck(dt) {
    if (this.kind === 'tank') { if (this.dead > 3) return; this.liftV -= 11 * dt; this.lift = Math.max(0, this.lift + this.liftV * dt); if (this.lift > 0) this.tip += this.tipV * dt; else this.tip = clamp(this.tip, -0.16, 0.16); this.pose(); return; }
    if (this.dead > 5) return; const at = this.p.slice(); this.fall(dt); this.p = at;              // the rider flies on, the bike slides
    this.skid = Math.max(0, this.skid - dt * 7); this.speed = this.skid; this.roll += (this.side * 1.36 - this.roll) * Math.min(1, dt * 4); this.yaw += this.side * this.skid * 0.12 * dt; this.vel = [Math.sin(this.yaw) * this.skid, Math.cos(this.yaw) * this.skid, 0]; this.roll_(dt);
  }
}
const makeMutant = (kind, spot, wake) => (KINDS[kind].turn ? new Vehicle(kind, spot, wake) : new Mutant(kind, spot, wake));
