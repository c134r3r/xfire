'use strict';
// ============================================================
// BAXHAND - how the mutants move
// No recorded animations. A pose is a handful of numbers (where hips, hands and feet are, how
// chest and head are turned, where the racket points), and what makes it look alive is how it changes:
//  - feet stand on the sand. A foot that is down stays where it is until it is lifted, and it is put
//    down where the body will be. So steps get longer, faster, sideways or backwards by themselves.
//  - everything else hangs on springs. Heavy parts come late and swing past, so does a heavy mutant.
//  - strokes are curves through a few key poses: hips, chest, arm and racket one after the other.
//    At the moment of the hit the racket is exactly on the ball.
// Arms and legs are solved to reach hands and feet, stretching when they have to.
// All in the figure's own space: +y is ahead, +x the racket side. Yaw is positive to the left.
// ============================================================
// frame along a -> b with a side taken from hint; k stretches it along the way
function along(a, b, hint, k = 1) { const u = norm(sub(b, a)); let s = cross(u, hint); if (len(s) < 1e-3) s = cross(u, [0.01, 1, 0.02]); s = norm(s); const w = cross(s, u); return frame4(s, w, [u[0] * k, u[1] * k, u[2] * k], a); }
function inv4(m) {         // rotation and uniform or axis-wise scale, and a shift
  const o = new Float32Array(16), c = [[m[0], m[1], m[2]], [m[4], m[5], m[6]], [m[8], m[9], m[10]]]; c.forEach((v, i) => { const l = dot(v, v); for (let r = 0; r < 3; r++) o[r * 4 + i] = v[r] / l; }); const t = [m[12], m[13], m[14]]; for (let i = 0; i < 3; i++) o[12 + i] = -(o[i] * t[0] + o[4 + i] * t[1] + o[8 + i] * t[2]); o[15] = 1; return o;
}
const about = (p, m) => mul4(mul4(frame4([1, 0, 0], [0, 1, 0], [0, 0, 1], p), m), frame4([1, 0, 0], [0, 1, 0], [0, 0, 1], [-p[0], -p[1], -p[2]]));
// elbow or knee: where the middle joint goes, and how much the limb is stretched
function bend(a, t, l1, l2, pole) {
  const d = sub(t, a), D = len(d) || 1e-3, u = [d[0] / D, d[1] / D, d[2] / D], k = Math.max(1, D / ((l1 + l2) * 0.995)); l1 *= k; l2 *= k;
  const x = clamp((D * D + l1 * l1 - l2 * l2) / (2 * D), -l1, l1), h = Math.sqrt(Math.max(0, l1 * l1 - x * x)); let q = add(pole, u, -dot(pole, u)); q = norm(q); return add(add(a, u, x), q, h);
}
// a smooth way through keys [{ t, name: [numbers] }]; before the first and after the last it rests
function curve(keys, t) {
  const n = keys.length; let i = 0; while (i < n - 2 && t > keys[i + 1].t) i++; const a = keys[i], b = keys[i + 1], h = b.t - a.t, u = clamp((t - a.t) / h, 0, 1), u2 = u * u, u3 = u2 * u, z = keys[i - 1], c = keys[i + 2], out = {};
  for (const k in a) if (k !== 't') out[k] = a[k].map((A, m) => { const E = b[k][m], va = z ? (E - z[k][m]) / (b.t - z.t) : 0, vb = c ? (c[k][m] - A) / (c.t - a.t) : 0; return (2 * u3 - 3 * u2 + 1) * A + (u3 - 2 * u2 + u) * h * va + (3 * u2 - 2 * u3) * E + (u3 - u2) * h * vb; });
  return out;
}
const spin2 = (p, a) => { const c = Math.cos(a), s = Math.sin(a); return [p[0] * c - p[1] * s, p[0] * s + p[1] * c]; };

class Rig {
  constructor(who) {
    const M = this.M = MODEL[who], j = M.j; this.who = who; this.rest = {}; this.l = { arm: [len(sub(j.el, j.sh)), len(sub(j.ha, j.el))], leg: [len(sub(j.kn, j.th)), len(sub(j.an, j.kn))] }; this.armLen = this.l.arm[0] + this.l.arm[1];
    for (const s of [1, -1]) { const S = s > 0 ? 'R' : 'L', e = [0.3 * s, -0.8, -0.5], k = [0, 1, 0.1]; for (const [n, a, b, h] of [['arm', j.sh, j.el, e], ['fore', j.el, j.ha, e], ['thigh', j.th, j.kn, k], ['shin', j.kn, j.an, k]]) this.rest[n + S] = inv4(along(mir(a, s), mir(b, s), h)); this.rest['hand' + S] = inv4(along(mir(j.ha, s), add(mir(j.ha, s), sub(mir(j.ha, s), mir(j.el, s))), e)); }
    this.a3 = ARM3; this.rest.arm3 = inv4(along(this.a3[0], this.a3[1], [0, 0, 1])); this.rest.fore3 = inv4(along(this.a3[1], this.a3[2], [0, -1, 0]));
    this.hands = [[0, 0, 0], [0, 0, 0]]; this.out = new Float32Array(NB * 16); this.racket = [IDENT, IDENT]; this.eye = [IDENT, IDENT];
  }
  // q: the pose; root: figure space to world. q.tie 1: hands and rackets go where the chest goes
  solve(q, root) {
    const M = this.M, j = M.j, R = this.rest, put = (n, m) => this.out.set(mul4(root, m), B[n] * 16);
    const pel = mul4(frame4([1, 0, 0], [0, 1, 0], [0, 0, 1], q.hip), about(j.hip, rot4(q.turn[0], q.turn[1], q.turn[2]))), waist = [0, 0, j.hip[2] + 0.12], che = mul4(pel, about(waist, rot4(q.chest[0], q.chest[1], q.chest[2]))); put('pelvis', pel); put('chest', che);
    M.neckAt.forEach((n, i) => { const h = mul4(che, about(n, rot4(q.head[0] + (i ? q.apart[0] : -q.apart[0]), q.head[1] + (i ? 0.08 + q.apart[1] : -q.apart[1]), q.head[2] + (i ? -q.apart[0] : q.apart[0]) * 0.5))), c = M.mouths[i], o = q.mouth[i && q.mouth.length > 1 ? 1 : 0], mo = mul4(h, about(c, frame4([lerp(1.1, 0.85, clamp(o / 2, 0, 1)), 0, 0], [0, 1, 0], [0, 0, Math.max(0.16, o)], [0, 0, 0]))); put(i ? 'head2' : 'head', h); put(i ? 'mouth2' : 'mouth', mo); this.eye[i] = mul4(root, h); });
    for (const s of [1, -1]) {
      const S = s > 0 ? 'R' : 'L', sh = at4(che, mir(j.sh, s)), h0 = s > 0 ? q.handR : q.handL, ha = this.hands[s > 0 ? 0 : 1] = mix3(h0, at4(che, h0), q.tie[0]), pole = norm(dir4(che, [0.35 * s, -0.75, -0.55])), el = bend(sh, ha, this.l.arm[0], this.l.arm[1], pole), e = dir4(che, [0.3 * s, -0.8, -0.5]);
      put('arm' + S, mul4(along(sh, el, e, len(sub(el, sh)) / this.l.arm[0]), R['arm' + S])); put('fore' + S, mul4(along(el, ha, e, len(sub(ha, el)) / this.l.arm[1]), R['fore' + S])); put('hand' + S, mul4(along(ha, add(ha, sub(ha, el)), e), R['hand' + S]));
      const th = at4(pel, mir(j.th, s)), an = s > 0 ? q.footR : q.footL, fy = q.fy[s > 0 ? 0 : 1], ky = fy * 0.6 + q.turn[0] * 0.4, cy = Math.cos(ky), sy = Math.sin(ky), kn = bend(th, an, this.l.leg[0], this.l.leg[1], norm([0.15 * s * cy - sy, 0.15 * s * sy + cy, 0.1])), k = [-sy, cy, 0.1];
      put('thigh' + S, mul4(along(th, kn, k, len(sub(kn, th)) / this.l.leg[0]), R['thigh' + S])); put('shin' + S, mul4(along(kn, an, k, len(sub(an, kn)) / this.l.leg[1]), R['shin' + S])); put('foot' + S, mul4(mul4(frame4([1, 0, 0], [0, 1, 0], [0, 0, 1], an), rot4(fy, s > 0 ? q.toe[0] : q.toe[1])), frame4([1, 0, 0], [0, 1, 0], [0, 0, 1], mir(j.an, s).map((v) => -v))));
      const r0 = s > 0 ? q.racket : q.pan, z = norm(mix3(r0, dir4(che, r0), q.tie[0])), f = s > 0 ? q.face : q.back; let y = add(f, z, -dot(f, z)); if (len(y) < 0.05) y = add([0, 0.2, 1], z, -z[2]); y = norm(y); this.racket[s > 0 ? 0 : 1] = mul4(root, frame4(cross(y, z), y, z, ha));
    }
    if (this.who === 'hank') { const [a, b, c] = this.a3, A = at4(che, a), wav = q.wave, H = at4(che, [c[0] + wav[0], c[1] + wav[1], c[2] + wav[2]]), E = bend(A, H, len(sub(b, a)), len(sub(c, b)), dir4(che, [0, -1, 0.2])); put('arm3', mul4(along(A, E, [0, 0, 1], len(sub(E, A)) / len(sub(b, a))), R.arm3)); put('fore3', mul4(along(E, H, [0, -1, 0], len(sub(H, E)) / len(sub(c, b))), R.fore3)); put('hand3', mul4(che, frame4([1, 0, 0], [0, 1, 0], [0, 0, 1], wav))); }
  }
}

// how each of them walks. bob, sway: up and down, side to side; duty: how long a foot stays down; off: beat of the
// left foot (0.5 is a run, less is a gallop); arms: how much they swing; stiff: how fast the body follows; thud: weight
const GAIT = {
  gertie: { bob: 0.05, sway: 0.1, duty: 1.12, off: 0.5, arms: 0.75, wide: 1.25, lean: 0.8, stiff: 0.82, thud: 1.7, lift: 0.8 },
  hank: { bob: 0.07, sway: 0.035, duty: 0.95, off: 0.5, arms: 1.15, wide: 1.45, lean: 1.1, stiff: 0.95, thud: 0.4, lift: 1.1 },
  twins: { bob: 0.045, sway: 0.09, duty: 1.05, off: 0.5, arms: 0.9, wide: 1.3, lean: 0.9, stiff: 0.9, thud: 1.1, lift: 0.95 },
  spitney: { bob: 0.12, sway: 0.03, duty: 0.8, off: 0.34, arms: 1, wide: 1.2, lean: 1, stiff: 1.15, thud: 0.7, lift: 1.5 }
};
// the springs: [how fast (1/s), damping]. Under 1 it swings past
const SPRING = { hip: [17, 0.8], turn: [15, 0.85], chest: [16, 0.68], head: [15, 0.6], handR: [19, 0.7], handL: [16, 0.6], racket: [17, 0.58], pan: [17, 0.58], face: [20, 1], back: [20, 1], wave: [9, 0.35], mouth: [26, 0.9], footR: [30, 0.9], footL: [30, 0.9], toe: [30, 1], fy: [20, 1], apart: [10, 0.4], tie: [16, 1] };

// a figure on the court (or in a menu): turns the state of a player into a pose
class Actor {
  constructor(who, P) {
    this.who = who; this.P = P; this.rig = new Rig(who); this.g = GAIT[who]; this.t = Math.random() * 9; this.q = null; this.w = null; this.mood = ''; this.look = [0, 1, 0]; this.lid = 0.2; this.angry = 0; this.eyes = 0; this.blink = rand(1, 4); this.root = IDENT;
    this.lie = 0; this.lieV = 0; this.lieDir = 0; this.up = 0; this.upV = 0; this.sq = 1; this.sqV = 0; this.spin = 0; this.yaw = 0; this.front = false; this.head = 0; this.drop = 0; this.soft = 0; this.st = 0; this.sw = null; this.shake = 0;
    this.v = [0, 0]; this.acc = [0, 0]; this.feet = null; this.phase = 0; this.run = false; this.hop = 9; this.rally = 0; this.cold = 0;
  }
  // figure space of a point in the world, lying down included
  mine(p) { return at4(this.inv, p); }

  update(dt, G) {
    this.cold = damp(this.cold, this.P.state === 'frozen' ? 1 : 0, this.P.state === 'frozen' ? 30 : 9, dt); if (this.cold < 0.01) this.cold = 0;
    if (this.P.state === 'frozen' && this.q) { this.freeze(dt); return; }
    const n = clamp(Math.ceil(dt * 75), 1, 7); for (let i = 0; i < n; i++) this.move(dt / n, G);
    this.finish();
  }
  // solid: nothing moves but the shiver, and a jolt with every blow against the ice
  freeze(dt) { this.t += dt; this.shake = damp(this.shake, 0, 9, dt); this.lid = 0; this.eyes = 0; this.q.mouth = [0.5, 0.5]; const a = (0.006 + this.shake * 0.05) * Math.sin(this.t * 75); this.rig.solve({ ...this.q, hip: add(this.q.hip, [a, 0, -this.drop]) }, mul4(rot4(0, 0, 0, [a, 0, 0]), this.root)); }
  finish() { this.rig.solve({ ...this.q, hip: add(this.q.hip, [0, 0, -this.drop]) }, this.root); }

  move(dt, G) {
    this.t += dt; const P = this.P, g = this.g, vx = P.v[0] * P.face, vy = P.v[1] * P.face, sp = Math.hypot(vx, vy);
    for (const [i, v] of [[0, vx], [1, vy]]) { this.acc[i] = damp(this.acc[i], clamp((v - this.v[i]) / dt, -160, 160), 11, dt); this.v[i] = v; }
    // the other one has hit it: a little hop, to be ready for either side
    if (G && G.phase === 'rally' && G.rally !== this.rally) { this.rally = G.rally; if (G.balls.some((b) => !b.dead && b.by !== P.id) && sp < 2.5 && !P.state && !P.swing) this.hop = 0; } this.hop += dt;
    // hips turn to where he runs; straight back he runs sideways, like everybody who does not want to fall over
    const a = sp > 0.6 ? Math.atan2(-vx, vy) : 0, side = Math.abs(this.head) > 0.2 ? Math.sign(this.head) : -1, full = Math.abs(a) > 2.2 ? side * 1.2 * smooth(2.6, 5, sp) : clamp(a, -1.35, 1.35) * smooth(1.5, 4.4, sp); this.head = damp(this.head, P.state ? 0 : full * (P.holding || P.swing ? 0.35 : 1), 11, dt);
    const T = this.target(dt, G, sp);
    // the whole figure: lying, in the air, squashed
    this.soft = damp(this.soft, 0, 3.4, dt); const k = g.stiff * T.k * (1 - 0.55 * this.soft), pull = (x, v, to, w, z) => { v += (w * w * (to - x) - 2 * z * w * v) * dt; return [x + v * dt, v]; };
    [this.lie, this.lieV] = pull(this.lie, this.lieV, T.lie, T.lie ? 26 : 15, 0.85); [this.up, this.upV] = T.hard ? [T.up, 0] : pull(this.up, this.upV, T.up, 28, 0.9); [this.sq, this.sqV] = pull(this.sq, this.sqV, T.sq, 24, 0.32); this.sq = clamp(this.sq, 0.55, 1.35);
    if (T.spin) this.spin += dt * 11; else this.spin = 0; this.yaw = T.yaw;
    const M = this.rig.M, s = M.scale, z = this.sq, x = 1 / Math.sqrt(z), base = (P.face > 0 ? 0 : Math.PI) + (this.turned || 0), place = frame4([s * x, 0, 0], [0, s * x, 0], [0, 0, s * z], [0, 0, 0]); let m = place;
    if (Math.abs(this.lie) > 0.01) { const c = this.lieDir; m = mul4(mul4(rot4(c, this.lie, 0, [0, 0, Math.abs(Math.sin(this.lie)) * 0.15]), rot4(-c)), m); }
    if (this.spin) m = mul4(about([0, 0, M.j.hip[2] * 0.8], rot4(this.spin * 0.6, this.spin)), m);
    this.root = mul4(rot4(base + this.yaw, 0, 0, [P.p[0], P.p[1], P.z + this.up]), m); this.inv = inv4(this.root);
    // everything on its spring
    const q = T.q; if (!this.q) { this.q = q; this.w = {}; for (const n in q) this.w[n] = q[n].map(() => 0); }
    this.walk(dt, q, base, place, T.feet, T.stance, this.slick(G));
    for (const n in q) { const [w0, d] = SPRING[n], w = w0 * (n === 'fy' || n === 'toe' || n.startsWith('foot') ? 1 : k), c = this.q[n], v = this.w[n]; for (let i = 0; i < c.length; i++) [c[i], v[i]] = T.feet && n.startsWith('foot') ? [q[n][i], 0] : pull(c[i], v[i], q[n][i], w, d); }
    this.stroke(dt, G);
    // hips come down when a foot that stands is too far away for the leg
    let low = 0; if (T.feet) for (const i of [0, 1]) { const f = this.feet[i], an = i ? this.q.footL : this.q.footR, t0 = spin2(mir(M.j.th, i ? -1 : 1), this.q.turn[0]), d = Math.hypot(an[0] - t0[0] - this.q.hip[0], an[1] - t0[1] - this.q.hip[1]), L = (this.rig.l.leg[0] + this.rig.l.leg[1]) * (f.on ? 0.985 : 1.06); low = Math.max(low, M.j.th[2] + this.q.hip[2] - an[2] - Math.sqrt(Math.max(0.05, L * L - d * d))); }
    this.drop = damp(this.drop, clamp(low, 0, M.j.hip[2] * 0.4), 30, dt);
    this.blink -= dt; if (this.blink < -0.11) this.blink = rand(1.2, 4.5); this.lid = this.blink < 0 && !T.awake ? damp(this.lid, 1, 60, dt) : damp(this.lid, T.lid, 18, dt); this.angry = damp(this.angry, T.angry, 10, dt); this.eyes = T.eyes;
  }

  // ---------- where everything wants to be ----------
  target(dt, G, sp) {
    const P = this.P, g = this.g, M = this.rig.M, j = M.j, A = this.rig.armLen * (P.long > 0 ? 1.55 : 1), t = this.t, sh = j.sh, H = j.hip[2], r = Math.min(1, sp / 6), Lg = this.rig.l.leg[0] + this.rig.l.leg[1], live = G && (G.phase === 'rally' || G.phase === 'serve') && !this.mood;
    const ph = this.phase * TAU, on = this.run ? smooth(0.4, 2.2, sp) : 0, slow = Math.sin(t * 1.15), breath = Math.sin(t * 2.6), half = (0.5 * lerp(0.62, 0.4, r) * g.duty) * TAU;
    // standing: weight goes from one leg to the other. Ready to go: lower, on the toes, the racket held in front
    const w = live ? 0.35 : 1, low = live ? 0.13 : 0.03;
    const q = {
      hip: [slow * 0.05 * w, live ? 0.03 : 0, -low * H + breath * 0.008], turn: [slow * 0.05 * w, live ? -0.14 : 0, slow * 0.05 * w], chest: [-slow * 0.08 * w, (live ? -0.16 : -0.02) + breath * 0.018, -slow * 0.09 * w], head: [0, live ? 0.2 : 0.02, slow * 0.04 * w],
      handR: live ? [sh[0] * 0.5, A * 0.62, sh[2] - A * 0.42 + breath * 0.012] : [sh[0] + A * 0.2, A * 0.18, sh[2] - A * 0.82], handL: live ? [-sh[0] * 0.15, A * 0.66, sh[2] - A * 0.34 + breath * 0.012] : [-sh[0] - A * 0.2, A * 0.1, sh[2] - A * 0.9],
      footR: j.an.slice(), footL: mir(j.an, -1), toe: [0, 0], fy: [0, 0], racket: live ? [-0.5, 0.35, 0.8] : [0.2, 0.75, -0.25], pan: live ? [0.4, 0.4, 0.8] : [-0.2, 0.75, -0.25], face: [0, 1, 0], back: [0, 1, 0], mouth: [0.55, 0.4], apart: [0.12 + Math.sin(t * 0.7) * 0.08, Math.sin(t * 1.1) * 0.05], wave: [Math.sin(t * 1.3) * 0.05, 0, Math.sin(t * 1.7) * 0.04], tie: [1]
    };
    const T = { q, k: 1, lie: 0, up: 0, sq: 1, yaw: 0, spin: false, feet: true, stance: live ? [[0.07, 0], [-0.07, 0]] : [[0, 0], [0, 0]], lid: 0.22, angry: 0.12, eyes: 0, awake: false, hard: false }; q.footR[0] *= g.wide; q.footL[0] *= g.wide;
    // the hop before a return: down, up, and wide on the ground
    if (live && this.hop < 0.5 && sp < 3) { const h = this.hop; q.hip[2] -= H * 0.1 * smooth(0.14, 0.24, h) * (1 - smooth(0.3, 0.5, h)); T.up = 0.11 * Math.sin(Math.PI * clamp((h - 0.02) / 0.2, 0, 1)); T.hard = true; T.stance = [[0.12, 0], [-0.12, 0]]; }
    if (on > 0) {
      const c1 = Math.cos(ph), cm = Math.cos(ph - half), c2 = Math.cos(2 * (ph - half)), R = r * on, yaw = this.head;
      q.hip = [cm * g.sway * R, 0, -(low * 0.7 + 0.03) * H - c2 * g.bob * Lg * R + 0.02 * Lg * R]; q.turn = [yaw + c1 * 0.2 * R, 0, -cm * 0.07 * R]; q.chest = [-yaw * 0.55 - c1 * 0.42 * R * g.arms, -0.1 - 0.12 * R, cm * 0.08 * R]; q.head = [0, 0.1 + c2 * 0.05 * R, 0];
      // arms go against the legs, elbows bent
      const a = 0.4 * R * g.arms; q.handR = mix3(q.handR, [sh[0] + A * 0.18, A * (0.34 - c1 * a), sh[2] - A * (0.42 + c1 * a * 0.35)], on); q.handL = mix3(q.handL, [-sh[0] - A * 0.12, A * (0.3 + c1 * a * 1.15), sh[2] - A * (0.46 - c1 * a * 0.4)], on); q.racket = mix3(q.racket, [0.25, 0.5 + c1 * 0.25 * R, 0.8], on); q.pan = mix3(q.pan, [-0.25, 0.5 - c1 * 0.25 * R, 0.8], on); q.apart[0] += c1 * 0.09 * R; q.apart[1] += Math.sin(2 * ph) * 0.09 * R; q.wave[2] += c2 * 0.07 * R;
    } else q.turn[0] += this.head;
    // he leans into every start and against every stop
    const lx = clamp(this.acc[0] * 0.0052 + this.v[0] * 0.016, -0.42, 0.42) * g.lean, ly = clamp(this.acc[1] * 0.0052 + this.v[1] * 0.016, -0.34, 0.34) * g.lean, [px, py] = spin2([lx, ly], -q.turn[0]); q.turn[1] -= py; q.turn[2] += px; q.hip[0] += lx * 0.3 * H; q.hip[1] += ly * 0.3 * H; q.head[2] -= lx * 0.5;
    // on ice: arms out, bottom back, and never quite upright
    if (this.slick(G)) { const w = Math.min(1, 0.35 + sp / 5), a = t * 9.5, S = sh[0], Z = sh[2]; if (!P.holding && !P.swing) { q.handR = [S + A * 0.66, A * 0.2, Z - A * 0.1 + A * 0.42 * w * Math.sin(a)]; q.handL = [-S - A * 0.68, A * 0.2, Z - A * 0.1 - A * 0.42 * w * Math.sin(a + 0.5)]; q.racket = [0.75, 0.3, 0.6]; q.pan = [-0.75, 0.3, 0.6]; } q.chest[2] += 0.24 * w * Math.sin(a * 0.8); q.chest[1] -= 0.18 * w; q.turn[2] -= 0.12 * w * Math.sin(a * 0.8 + 0.9); q.hip[1] -= 0.08 * w; q.hip[2] -= 0.05 * H; q.head[1] += 0.12; T.stance = [[0.14, 0.05], [-0.14, -0.08]]; T.lid = 0.02; T.angry = -0.4; q.mouth = [0.8 + 0.8 * w, 1.3]; }
    if (P.muck > 0) { q.chest[1] -= 0.16; q.head[1] -= 0.12; q.mouth = [0.3, 0.9]; T.lid = 0.5; }
    if (P.holding || P.swing) this.windup(T, G, A, sp);
    else if (G && G.phase === 'serve' && G.server === P.id && !this.mood) this.hold(q, G, A);
    if (P.state) this.trouble(T, A, dt);
    const mood = this.mood || (G && G.phase === 'point' && G.last !== undefined && !P.state && !P.swing && sp < 1.5 ? (G.last === P.id ? 'cheer' : 'sulk') : ''); if (mood && !P.state) this.feel(T, mood, A);
    if (P.long > 0) q.handR = q.handR.map((v, i) => v + Math.sin(t * 17 + i * 2) * 0.05);
    // eyes first, then the head, then a bit of the chest
    let to = this.gaze; if (!to && G) { const b = G.balls.find((o) => !o.dead && o.by !== P.id) || G.balls.find((o) => !o.gone); if (b) to = b.p; }
    if (to && this.inv) { const m = this.mine(to), n = M.neckAt[0], d = norm([m[0], m[1], m[2] - n[2] - 0.25]); for (let i = 0; i < 3; i++) this.look[i] = damp(this.look[i], d[i], 16, dt); if (!mood && !P.state) { q.head[0] += clamp(-Math.atan2(this.look[0], Math.max(0.2, this.look[1])) - q.chest[0] - q.turn[0], -1.1, 1.1); q.head[1] += clamp(Math.asin(clamp(this.look[2], -1, 1)), -0.4, 0.6) - q.chest[1] * 0.6; } }
    return T;
  }
  slick(G) { const P = this.P; return !!G && !!G.ice && G.ice[P.id] > 0 && !this.mood && !P.state; }
  // the ball in the free hand before the serve
  hold(q, G, A) { const b = G.balls.find((o) => o.held); if (!b || !this.inv) return; q.handL = add(this.mine(b.p), [0, -0.04, -0.12 / this.rig.M.scale]); q.tie = [0]; q.handR = [this.rig.M.j.sh[0] + A * 0.3, A * 0.35, this.rig.M.j.sh[2] - A * 0.6]; q.racket = [-0.35, 0.8, 0.35]; }

  // ---------- strokes ----------
  // the keys of a stroke, seconds before and after the hit. hit: where the ball is met; c: charge; over: overhead
  keys(hit, c, h, over, serve, A) {
    const j = this.rig.M.j, sh = j.sh, H = j.hip[2], S = sh[0], Z = sh[2], len_ = RACKET[this.who].len, big = 0.55 + 0.45 * c, dip = clamp(Z * 0.6 - hit[2], 0, H * 0.32), k = (t, hand, dir, left, chest, turn, hip) => ({ t, hand, dir, left, chest, turn, hip });
    const reach = (d) => { const at = add(hit, d, -len_), v = sub(at, [S * (h > 0 || over ? 1 : 0.5), 0.12, Z]), far = Math.max(0, len(v) - A * 0.95); return [at, len(v) ? v.map((q) => q / len(v) * Math.min(far, 0.4)) : [0, 0, 0]]; };
    if (over) {
      const d = norm([0.05, 0.12, 1]), [at, ex] = reach(d);
      return [
        k(-0.42, [S + A * 0.35, -A * 0.05, Z - A * 0.35], [0.3, 0.15, 0.9], [-S * 0.3, A * 0.6, Z - A * 0.3], [-0.35, 0.02, 0], [-0.25, 0, 0], [0, -0.05, -0.05 * H]),
        k(-0.2, [S + A * 0.5, -A * 0.38, Z + A * 0.3], [0.05, 0.12, 1], [-S * 0.35, A * 0.45, Z + A * 0.82], [-0.5 - 0.4 * c, 0.3, 0.16], [-0.5, 0.1, 0.05], [0, 0.1, -(0.08 + 0.1 * c) * H]),
        k(-0.09, [S + A * 0.28, -A * 0.36, Z + A * 0.48], [0.2, -0.45, -0.85], [-S * 0.5, A * 0.4, Z + A * 0.35], [-0.32, 0.22, -0.12], [0, 0.05, -0.05], [0, 0.1, -0.02 * H]),
        k(0, at, d, [-S * 0.4, A * 0.32, Z - A * 0.4], [0.18, -0.06, -0.26], [0.24, -0.04, -0.05], add([0, 0.12, 0.03 * H], ex, 0.7)),
        k(0.075, [S * 0.7, A * 0.85, Z + A * 0.05], [-0.15, 0.75, -0.65], [-S * 0.5, A * 0.25, Z - A * 0.6], [0.6, -0.5, -0.08], [0.45, -0.12, 0], [0, 0.16, -0.04 * H]),
        k(0.2, [-S * 0.95, A * 0.42, Z - A * 0.6], [-0.55, -0.2, -0.8], [-S * 1.2, -A * 0.1, Z - A * 0.55], [0.9, -0.6, 0.05], [0.55, -0.14, 0], [0, 0.2, -0.1 * H])
      ].map((o) => (serve ? o : { ...o, t: o.t === -0.42 ? -0.34 : o.t }));
    }
    const d = norm([h * 0.9, 0.3, clamp((hit[2] - Z) * 0.9, -0.75, 0.9)]), [at, ex] = reach(d), under = Math.min(Z - A * 0.35, at[2] - A * 0.12), tilt = h * clamp(ex[0] * h, 0, 0.4) * 0.6;
    if (h > 0) return [
      k(-0.24, [S + A * 0.4 * big, -A * 0.78 * big, Z + A * (0.02 + 0.26 * c)], [0.35, -0.35, 0.95], [-S * 0.2, A * 0.8, Z - A * 0.08], [-0.45 - 0.7 * c, -0.1, 0.05], [-0.3 - 0.35 * c, 0, 0.04], [0.05, -0.13, -(0.08 + 0.1 * c) * H - dip * 0.7]),
      k(-0.1, [S + A * 0.72, -A * 0.6, under], [0.55, -0.85, -0.12], [-S * 0.7, A * 0.72, Z - A * 0.12], [-0.55, -0.16, 0.06 + tilt], [0.02, -0.04, tilt * 0.3], [0, 0, -0.1 * H - dip]),
      k(0, at, d, [-S - A * 0.12, A * 0.5, Z - A * 0.2], [0.08, -0.12, tilt], [0.32, -0.04, tilt * 0.4], add([-0.02, 0.1, -0.05 * H - dip], ex, 0.8)),
      k(0.075, [S * 0.5, A * 0.88, Z + A * 0.02], [-0.45, 0.85, 0.25], [-S - A * 0.3, A * 0.12, Z - A * 0.12], [0.72, -0.12, 0], [0.5, -0.04, 0], [-0.05, 0.16, -0.04 * H - dip * 0.4]),
      k(0.2, [-S * 1.05, A * 0.42, Z + A * 0.34], [-0.55, -0.55, 0.65], [-S - A * 0.42, -A * 0.12, Z - A * 0.3], [1.05, -0.06, -0.04], [0.62, -0.02, 0], [-0.07, 0.18, -0.02 * H])
    ];
    // on the other side: the free hand helps to take it back and flies away for balance
    return [
      k(-0.24, [-S - A * 0.28 * big, -A * 0.3 * big, Z - A * (0.2 - 0.2 * c)], [-0.55, -0.55, 0.75], [-S - A * 0.34 * big, -A * 0.18, Z - A * (0.1 - 0.18 * c)], [0.5 + 0.75 * c, -0.12, -0.05], [0.35 + 0.35 * c, 0, -0.04], [-0.05, -0.1, -(0.08 + 0.1 * c) * H - dip * 0.7]),
      k(-0.1, [-S - A * 0.32, A * 0.05, under], [-0.9, -0.5, -0.12], [-S - A * 0.42, A * 0.05, under + A * 0.18], [0.62, -0.18, -0.06 + tilt], [0.05, -0.04, tilt * 0.3], [0, 0, -0.1 * H - dip]),
      k(0, at, d, [-S - A * 0.45, -A * 0.12, Z - A * 0.3], [0.1, -0.12, tilt], [-0.12, -0.04, tilt * 0.4], add([0.02, 0.1, -0.05 * H - dip], ex, 0.8)),
      k(0.075, [S * 0.6, A * 0.92, Z - A * 0.05], [0.4, 0.85, 0.35], [-S - A * 0.6, -A * 0.4, Z - A * 0.2], [-0.35, -0.08, 0], [-0.22, -0.02, 0], [0.04, 0.14, -0.04 * H - dip * 0.4]),
      k(0.2, [S + A * 0.72, A * 0.42, Z + A * 0.42], [0.6, -0.1, 0.8], [-S - A * 0.55, -A * 0.5, Z - A * 0.1], [-0.62, 0.05, 0.03], [-0.32, 0.02, 0], [0.06, 0.16, -0.02 * H])
    ];
  }
  // which side, which hand. Lefty has a pan of his own and plays his side himself
  plan(hit, c, serve, A) {
    const P = this.P, Z = this.rig.M.j.sh[2], over = serve || hit[2] > Z + this.rig.armLen * 0.5, lefty = this.who === 'twins' && P.hand < 0 && !over, K = this.keys(lefty ? mir(hit, -1) : hit, c, lefty || over ? 1 : P.hand, over, serve, A);
    return { over, lefty, K };
  }
  // from a key to the pose: hands and rackets, mirrored for Lefty. The face of the racket goes where the stroke goes
  dress(o, h, over, lefty) {
    const d = norm(o.dir), f = over ? [0, d[2], -d[1]] : [-d[1] * h, d[0] * h + Math.abs(d[2]), 0]; if (!lefty) return { handR: o.hand, racket: d, face: f, handL: o.left, chest: o.chest, turn: o.turn, hip: o.hip };
    const m = (v) => mir(v, -1), y = (v) => [-v[0], v[1], -v[2]]; return { handL: m(o.hand), pan: m(d), back: m(f), handR: m(o.left), chest: y(o.chest), turn: y(o.turn), hip: m(o.hip) };
  }
  // racket up, weight back: he waits like this until he lets go
  windup(T, G, A, sp) {
    const P = this.P, S = P.swing, q = T.q, c = S ? S.charge : P.charge, serve = S ? S.serve : G && G.phase === 'serve', M = this.rig.M, sh = M.j.sh, h = P.hand;
    T.angry = 0.3 + c * 0.35; T.lid = 0.32; q.mouth = [0.3 + c * 0.3, 0.9]; q.tie = [0];
    if (!S) {
      const b = G && !serve && G.coming(P), hit = b && b.i < 40 ? this.mine(b.p) : [h * (sh[0] + A), A * 0.4, sh[2] * 0.62], { over, lefty, K } = this.plan(hit, c, serve, A), o = this.dress(K[over && !serve ? 1 : 0], over || lefty ? 1 : h, over, lefty), k = 1 - 0.5 * clamp(sp / 5, 0, 1), yaw = this.head;
      q.handR = o.handR; q.handL = o.handL; if (o.racket) { q.racket = o.racket; q.face = o.face; } else { q.pan = o.pan; q.back = o.back; } q.chest = add(add([0, 0, 0], o.chest), [-yaw * 0.6, q.chest[1] * 0.4, 0]); q.turn = add(q.turn, o.turn, k); q.hip = add(q.hip, o.hip, k);
      if (serve) this.hold({ ...q, set handL(v) { q.handL = v; } }, G, A);
      // the arm shakes when it is full, more when it cramps
      const n = c * c * (P.cramp > 0 ? 0.022 + Math.min(0.05, P.cramp * 0.026) : 0.006), t = this.t; q.handR = add(q.handR, [Math.sin(t * 61), Math.sin(t * 73 + 1), Math.sin(t * 67 + 2)], n * 1.6); q.chest[2] += Math.sin(t * 57) * n * 0.8;
    } else { q.mouth = S.whiff ? [1.4, 1.4] : [1.5 + S.charge * 0.6, 1.8]; T.angry = 0.5; }
    // one foot in front of the other, the weight on the back one until the hit
    if (sp < 2.2 || S) { const w = this.rig.l.leg[0] + this.rig.l.leg[1], f = serve || h > 0 || (this.who !== 'twins' && S && S.over) ? 1 : -1; T.stance = f > 0 ? [[0.1, -0.2 * w], [-0.04, 0.26 * w]] : [[0.04, 0.26 * w], [-0.1, -0.2 * w]]; }
    if (S && S.dive) { const f = smooth(0, Math.max(0.1, S.hitAt), S.t), v = P.pull || P.v, d = Math.hypot(v[0], v[1]); if (d > 0.5 && S.t < S.hitAt) this.lieDir = Math.atan2(-v[0] * P.face, v[1] * P.face); T.lie = -1.3 * f; T.up = 0.42 * Math.sin(Math.min(1, S.t / S.hitAt) * Math.PI * 0.85); this.front = true; T.feet = false; q.footR = add(q.footR, [0.02, -0.12, 0.1 * f]); q.footL = add(q.footL, [-0.02, -0.3 * f, 0.16 * f]); q.toe = [-0.9 * f, -0.9 * f]; q.mouth = [2, 2]; T.lid = 0; T.awake = true; }
    if (S && S.whiff) { const u = clamp(S.t / S.dur, 0, 1); T.yaw = h * TAU * smooth(0, 1, u); T.feet = false; q.footL = add(q.footL, [0.12, 0.12, 0.28 * Math.sin(u * Math.PI)]); q.toe = [-0.4 * Math.sin(u * Math.PI), -0.5]; T.up = 0.1 * Math.sin(u * Math.PI); T.lid = 0; T.awake = true; }
    // up to a ball that is too high for him
    if (S && !S.whiff && !S.dive && S.spot) { const need = Math.max(S.spot[2] - (sh[2] + A * 0.72 + RACKET[this.who].len * 0.8) * M.scale, S.spot[2] > (sh[2] + A * 0.5) * M.scale && S.charge > 0.2 ? 0.22 : 0); if (need > 0) { const u = clamp((S.t - S.hitAt + 0.2) / 0.42, 0, 1); T.up = Math.min(1.1, need) * Math.sin(u * Math.PI); T.hard = true; } }
    if (S && S.serve) { const need = Math.max(0.1, 2.55 - (sh[2] + A * 0.78 + RACKET[this.who].len * 0.85) * M.scale), u = clamp((S.t - S.hitAt + 0.16) / 0.36, 0, 1); T.up = need * Math.sin(u * Math.PI); T.hard = true; }
  }
  // the stroke itself is not on springs: it runs through its keys and gives its speed to the springs behind it
  stroke(dt, G) {
    const P = this.P, S = P.swing, q = this.q, v = this.w; if (!S) { if (this.sw) { this.sw = null; this.soft = 1; } return; }
    if (this.sw !== S) { this.sw = S; this.st = 0; this.from = {}; for (const n in q) this.from[n] = q[n].slice(); this.from.handR = this.rig.hands[0].slice(); this.from.handL = this.rig.hands[1].slice(); this.hit = null; }
    this.st = clamp(this.st + dt, S.t - 0.004, S.t + TICK); const st = this.st, tau = st - S.hitAt, M = this.rig.M, A = this.rig.armLen * (P.long > 0 ? 1.55 : 1), sh = M.j.sh, h = P.hand;
    if (S.whiff) this.hit = [h * (sh[0] + A * 0.9), A * 0.5, sh[2] * 0.7]; else if (S.serve) this.hit = this.mine([P.p[0] + P.face * 0.35, P.p[1] + P.face * 0.5, 2.6]); else if (!S.done || !this.hit) this.hit = this.mine(tau > -0.03 && S.b && !S.b.dead ? S.b.p : S.spot);
    const { over, lefty, K } = this.plan(this.hit, S.charge, S.serve, A), o = this.dress(curve(K, S.dive ? Math.min(0, tau) : tau), over || lefty ? 1 : h, over, lefty), w = smooth(0, Math.min(0.1, S.hitAt * 0.85), st);
    if (S.serve && tau < -0.2) { const b = this.mine(S.b.p); if (st < 0.2) o.handL = add(b, [0, -0.04, -0.12 / M.scale]); }
    if (S.dive) { delete o.hip; o.chest = [0, 0.25, 0]; o.turn = [0, 0.1, 0]; }
    for (const n in o) for (let i = 0; i < 3; i++) { const x = lerp(this.from[n][i], o[n][i], w); v[n][i] = clamp((x - q[n][i]) / dt, -14, 14) * 0.6; q[n][i] = x; }
    q.tie[0] = 0; v.tie[0] = 0;
  }

  // ---------- when it goes wrong ----------
  trouble(T, A, dt) {
    const P = this.P, q = T.q, j = this.rig.M.j, sh = j.sh, S = sh[0], Z = sh[2], H = j.hip[2], t = this.t, e = P.t, D = P.dur || 1, s = P.state, flail = (k, w) => { q.handR = [S + A * 0.62, A * 0.3 * Math.sin(t * w), Z + A * (0.25 + 0.4 * Math.cos(t * w)) * k]; q.handL = [-S - A * 0.62, A * 0.3 * Math.sin(t * w * 0.9 + 2), Z + A * (0.25 + 0.4 * Math.cos(t * w * 0.9 + 2)) * k]; q.racket = [0.7, Math.sin(t * w) * 0.5, 0.5]; };
    q.turn = [0, 0, 0]; q.chest = [0, 0, 0]; q.head = [0, 0, 0]; q.hip = [0, 0, 0]; T.awake = true;
    // getting up: knees under the body, a push with the hands, and the head comes last
    const getUp = (a, b) => {
      const k = smooth(a, b, e), m = Math.sin(k * Math.PI), g = this.front ? 1 : -1; T.lie *= 1 - k; q.hip = [0, 0, -0.42 * H * m]; q.chest = [Math.sin(k * 5) * 0.12, -g * 0.25 * m - (g < 0 ? 0.55 * m : 0), 0]; q.head = [0, g * 0.35 * m, 0]; T.up *= 1 - k;
      q.handR = mix3(q.handR, [S * 0.95, g * A * 0.55, Z - A * 0.55], m); q.handL = mix3(q.handL, [-S * 0.95, g * A * 0.6, Z - A * 0.62], m); q.footR = mix3(q.footR, [j.an[0] * 1.6, 0.2, j.an[2] + 0.22 * H * (1 - k)], Math.max(m, k)); q.footL = mix3(q.footL, [-j.an[0] * 1.6, 0.1, j.an[2] + 0.12 * H * (1 - k)], Math.max(m, k)); T.eyes = k > 0.6 ? 0 : T.eyes; if (k > 0.25) { T.feet = true; T.stance = [[0.14, -0.08], [-0.14, 0.1]]; }
    };
    if (s === 'down') {
      T.feet = false; T.lie = (this.front ? -1.5 : 1.5); T.eyes = 1; T.up = 0.14 * Math.abs(Math.sin(Math.min(1, e / 0.16) * Math.PI)) + 0.1; const n = Math.exp(-e * 9); q.handR = [S + A * 0.6, this.front ? 0.12 : -0.12, Z + A * (0.5 + 0.4 * n)]; q.handL = [-S - A * 0.7, this.front ? 0.1 : -0.1, Z + A * (0.3 + 0.5 * n)]; q.racket = [0.7, 0, 0.6];
      q.footR = add(q.footR, [0.16, 0.05, 0]); q.footL = add(q.footL, [-0.2, this.front ? -0.3 * n : 0.34 * n, 0.08]); q.toe = this.front ? [-1, -1] : [0.3, 0.1]; q.chest[1] = (this.front ? 0.35 : -0.3) * n; q.head[1] = (this.front ? 0.45 : -0.4) * n; q.mouth = [1.3, 1.2]; T.k = 1.3; getUp(Math.max(0.12, D - 0.4), D + 0.02);
    } else if (s === 'slip') {
      // the feet go first, everything else finds out later
      const f = smooth(0.02, 0.2, e), v = Math.hypot(...P.v); if (e < 0.05 && v > 0.5) this.lieDir = Math.atan2(-P.v[0] * P.face, P.v[1] * P.face); this.front = false; T.feet = false; T.lie = 1.5 * f; T.up = 0.8 * Math.sin(Math.min(1, e / 0.33) * Math.PI) + 0.1; flail(1, 26); q.footR = add(q.footR, [0.1, 0.6 * (1 - f) + 0.35, 0.3]); q.footL = add(q.footL, [-0.1, 0.45, 0.12]); q.chest[1] = -0.5 * (1 - smooth(0.1, 0.3, e)); q.head[1] = -0.4; T.lid = 0; q.mouth = [2.4, 2.4]; T.k = 1.6; if (e > 0.33) getUp(0.34, D + 0.1);
    } else if (s === 'air') { this.front = false; this.lieDir = 0; T.feet = false; T.spin = true; flail(1, 19); q.footR = add(q.footR, [0.12, 0.4 * Math.sin(t * 17), 0.2]); q.footL = add(q.footL, [-0.12, 0.4 * Math.sin(t * 17 + 2.4), 0.25]); q.chest = [Math.sin(t * 8) * 0.4, Math.sin(t * 11) * 0.3, 0]; T.eyes = 1; T.sq = 1.12; q.mouth = [2.3, 2.3]; T.k = 1.5; }
    else if (s === 'jump') {
      // a short dip, up with everything, and flat
      const dip = smooth(0, 0.09, e) * (1 - smooth(0.09, 0.17, e)), f = smooth(0.2, 0.44, e), out = smooth(0.66, D + 0.1, e); this.front = true; this.lieDir = 0; T.feet = false; T.lie = -1.45 * f; T.up = 0.25 * f; q.hip = [0, 0, -0.3 * H * dip]; T.sq = 1 - 0.18 * dip; const fly = smooth(0.1, 0.24, e); q.handR = mix3([S + A * 0.4, -A * 0.6, Z - A * 0.5], [S + A * 0.72, 0.1, Z + A * 0.45], fly); q.handL = mir(q.handR, -1); q.racket = [0.5, 0, 0.8]; q.footR = add(q.footR, [0.16, -0.1 * fly, 0.12 * fly]); q.footL = add(q.footL, [-0.16, -0.25 * fly, 0.2 * fly]); q.toe = [-0.8 * fly, -0.8 * fly]; q.chest[1] = 0.25 * f; q.head[1] = 0.35 * f; q.mouth = [2, 2]; T.angry = 0.7; T.k = 1.5; if (P.landed && !this.flop) { this.flop = true; this.sqV -= 7; } if (e < 0.5) this.flop = false; if (out > 0) getUp(0.62, D + 0.12);
    } else if (s === 'stagger') { flail(1.2, 15); q.turn = [0, 0.3, 0]; q.chest = [Math.sin(t * 15) * 0.35, 0.2, Math.cos(t * 15) * 0.18]; q.head[1] = 0.25; q.hip = [0, -0.12, -0.12 * H]; T.stance = [[0.12, -0.1], [-0.12, 0.12]]; T.lid = 0; q.mouth = [1.9, 1.6]; T.k = 1.4; }
    else if (s === 'ouch') { const u = (e / D * 2) % 1; T.feet = false; T.hard = true; T.up = 0.5 * (1 - 0.35 * Math.floor(e / D * 2)) * Math.sin(u * Math.PI); q.tie = [0]; q.handR = [0.2, -0.38, H + 0.02]; q.handL = [-0.2, -0.38, H + 0.02]; q.racket = [0.6, -0.4, -0.4]; q.pan = [-0.6, -0.4, -0.4]; q.turn = [0, -0.2, Math.sin(t * 20) * 0.1]; q.chest = [0, 0.4, 0]; q.head[1] = 0.4; q.footR = add(q.footR, [0, 0.3 * Math.sin(u * Math.PI), 0.24 * Math.sin(u * Math.PI)]); q.footL = add(q.footL, [0, -0.05, 0.12 * Math.sin(u * Math.PI)]); T.lid = 0; q.mouth = [2.6, 2.4]; T.k = 1.4; }
    else if (s === 'buried') { const k = smooth(0.24, D, e), w = Math.sin(t * 34) * k * (1 - smooth(D - 0.1, D, e)); T.sq = lerp(0.62, 1, k); q.hip = [0, 0, -0.3 * H * (1 - k)]; q.chest = [w * 0.5, -0.35 * (1 - k), 0]; q.head = [-w * 0.8, -0.3 * (1 - k), w * 0.3]; q.handR = [S + A * 0.25, A * 0.3, Z + A * 0.5 * (1 - k) - A * 0.3 * k]; q.handL = mir(q.handR, -1); T.lid = 1 - k; q.mouth = [0.25, 0.3]; T.k = 1.5; }
  }

  // ---------- between the points, and in the menus ----------
  feel(T, mood, A) {
    const q = T.q, j = this.rig.M.j, sh = j.sh, S = sh[0], Z = sh[2], H = j.hip[2], t = this.t, g = this.g;
    if (mood === 'cheer') {
      // down, up, and the arms a little ahead of the legs
      const u = (t * (1.5 + 0.25 * g.stiff)) % 1, dip = smooth(0, 0.16, u) * (1 - smooth(0.16, 0.28, u)) + 0.7 * smooth(0.7, 0.78, u) * (1 - smooth(0.78, 0.98, u)), air = Math.sin(Math.PI * clamp((u - 0.24) / 0.48, 0, 1)), arm = smooth(0.1, 0.34, u) * (1 - smooth(0.74, 1, u)), odd = Math.floor(t * (1.5 + 0.25 * g.stiff)) & 1;
      T.up = air * (g.thud > 1.5 ? 0.22 : 0.38); T.hard = true; T.sq = 1 - dip * 0.1 + air * 0.04; q.hip = [0, 0, -0.2 * H * dip]; q.chest = [(odd ? 1 : -1) * 0.22 * arm, -0.25 * dip + 0.15 * arm, 0]; q.head = [0, 0.2 * arm - 0.1 * dip, (odd ? 1 : -1) * 0.12]; q.tie = [0.6];
      q.handR = mix3([S + A * 0.35, A * 0.3, Z - A * 0.5], [S + A * 0.25, A * 0.12, Z + A * 0.88], arm); q.handL = mix3([-S - A * 0.35, A * 0.3, Z - A * 0.5], odd ? [-S - A * 0.25, A * 0.12, Z + A * 0.85] : [-S - A * 0.45, A * 0.2, Z + A * 0.1], arm); q.racket = [Math.sin(t * 9) * 0.25, 0.15, 1]; q.pan = [Math.sin(t * 9 + 1) * 0.25, 0.15, 1]; q.mouth = [1.9, 1.8]; T.eyes = 2; T.angry = 0; T.k = 1.3;
    }
    if (mood === 'sulk') {
      // everything hangs; a kick into the sand now and then
      const u = (t * 0.62) % 1, kick = smooth(0.3, 0.42, u) * (1 - smooth(0.5, 0.75, u)), back = smooth(0.12, 0.3, u) * (1 - smooth(0.3, 0.4, u)), sigh = Math.sin(t * 1.9); q.hip = [-0.05, 0, -0.05 * H]; q.turn = [0, 0, -0.05]; q.chest = [0.06, -0.42 + sigh * 0.05, 0.05]; q.head = [Math.sin(t * 2.3) * 0.22, -0.42, 0.05]; q.handR = [S * 0.95, A * 0.3, Z - A * 0.92]; q.handL = [-S * 1.0, A * 0.3, Z - A * 0.94]; q.racket = [0.12, 0.35, -0.85]; q.pan = [-0.12, 0.35, -0.85]; this.kick = kick * 0.34 - back * 0.24; this.kickZ = kick * 0.12 + back * 0.08; q.mouth = [0.3, 0.9]; T.lid = 0.5; T.angry = -0.4; T.k = 0.7;
    } else this.kick = this.kickZ = 0;
    if (mood === 'pose') { const b = Math.sin(t * 1.3); q.hip = [0.06, 0, -0.03 * H + b * 0.006]; q.turn = [0.06, 0, 0.07]; q.chest = [0.1 + b * 0.04, 0.03 + b * 0.012, -0.11]; q.head = [0, 0, 0.04 + Math.sin(t * 0.9) * 0.05]; q.tie = [0.5]; q.handR = [S + A * 0.42, A * 0.12, Z - A * 0.15 + b * 0.02]; q.racket = [0.18, -0.25, 1]; q.pan = [0.3, 0.35, 0.8]; q.handL = this.who === 'twins' ? [-S * 0.2, A * 0.7, Z - A * 0.25] : [-S - A * 0.12, -0.02, H + 0.1]; q.mouth = [0.8, 0.8]; T.angry = 0.2; }
  }

  // ---------- feet ----------
  // q: gets both feet in figure space. planted: false while the pose decides (falling, flying); stance: where they like to stand, right and left
  walk(dt, q, base, place, planted, stance, ice) {
    const P = this.P, g = this.g, M = this.rig.M, s = M.scale, j = M.j, Lg = (this.rig.l.leg[0] + this.rig.l.leg[1]) * s, v = P.v, sp = Math.hypot(v[0], v[1]), r = Math.min(1, sp / 6), up = mul4(rot4(base, 0, 0, [P.p[0], P.p[1], P.z]), place);
    if (!planted) { this.at = null; this.run = false; if (this.feet) this.feet.forEach((f, i) => { const w = at4(this.root, i ? this.q.footL : this.q.footR); f.p = [w[0], w[1], Math.max(0, w[2] - j.an[2] * s)]; f.on = false; f.from = f.p.slice(); f.u = 0.35; f.yaw = 0; }); return; }
    const ang = base + this.head * 0.8, rest = (i) => { const o = spin2([(j.an[0] * g.wide * (i ? -1 : 1) + stance[i][0]) * s, stance[i][1] * s], ang); return [P.p[0] + o[0], P.p[1] + o[1]]; }, off = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);
    if (this.at && off(this.at, P.p) > 0.7) this.feet = null; this.at = [P.p[0], P.p[1]];     // put somewhere else for the next point
    if (!this.feet) this.feet = [0, 1].map((i) => ({ p: [...rest(i), 0], on: true, u: 1, from: null, yaw: 0, toe: 0, age: 9 }));
    const F = this.feet, go = !(ice && Math.hypot(P.in.x, P.in.y) < 0.1) && Math.max(sp, ice ? 2 : 0) > (this.run ? 0.5 : 0.9), duty = lerp(0.62, 0.4, r) * g.duty, T = clamp(Lg * lerp(0.7, 1.35, r) / (Math.max(sp, 0.6) * duty), 0.26, 0.85);
    // the first step is taken by the foot that is behind (or in the air already)
    if (go && !this.run) { this.run = true; const lag = (i) => (F[i].on ? 0 : -9) + (F[i].p[0] - P.p[0]) * v[0] + (F[i].p[1] - P.p[1]) * v[1], one = lag(1) < lag(0) ? 1 : 0; this.phase = duty + (F[one].on ? 0 : F[one].u * (1 - duty)) - one * g.off + 2; } if (!go) this.run = false; if (this.run) this.phase += dt / T * (ice ? 1.7 : 1);
    // on ice the feet that stand slide along with him
    if (ice) for (const f of F) if (f.on) { f.p[0] += v[0] * dt * 0.9; f.p[1] += v[1] * dt * 0.9; }
    F.forEach((f, i) => {
      const R = rest(i), o = F[1 - i]; let to = R; f.age += dt; const down = () => { f.on = true; f.p = [f.p[0], f.p[1], 0]; f.age = 0; this.sqV -= g.thud * (0.18 + 0.5 * r); Snd.foot(P, r); }, lift = () => { f.on = false; f.from = f.p.slice(); f.u = 0; };
      if (this.run) {
        const c = ((this.phase + i * g.off) % 1 + 1) % 1; if (c < duty) { if (!f.on) down(); f.toe = lerp(0.3, 0, smooth(0, duty * 0.3, c)) - 0.75 * smooth(duty * 0.5, duty, c) * (0.4 + 0.6 * r); }
        else { if (f.on) lift(); f.u = Math.max(f.u, (c - duty) / (1 - duty)); const k = (1 - f.u) * (1 - duty) * T + duty * T * 0.5; to = [R[0] + v[0] * k, R[1] + v[1] * k]; f.toe = lerp(-0.75 * (0.4 + 0.6 * r), 0.3, smooth(0.15, 0.85, f.u)); }
      } else if (f.on) { f.toe = damp(f.toe, 0, 18, dt); const d = off(f.p, R); if (d > Lg * 0.16 && o.on && o.age > 0.05 && d >= off(o.p, rest(1 - i)) - 0.01) lift(); }
      else { f.u += dt / 0.2; to = [R[0] + v[0] * 0.08, R[1] + v[1] * 0.08]; f.toe = -0.4 * Math.sin(Math.PI * clamp(f.u, 0, 1)); if (f.u >= 1) { f.p = [...to, 0]; down(); } }
      if (!f.on) { const u = clamp(f.u, 0, 1), e = u * u * (3 - 2 * u); f.p = [lerp(f.from[0], to[0], e), lerp(f.from[1], to[1], e), lerp(f.from[2], 0, e) + Lg * g.lift * (0.07 + 0.24 * r) * Math.sin(Math.PI * u ** 0.75)]; f.yaw = damp(f.yaw, this.head * 0.8, 16, dt); }
      // too far away to stand on: it is dragged along
      const far = off(f.p, P.p), max = Lg * 1.12; if (f.on && far > max) { f.p[0] = P.p[0] + (f.p[0] - P.p[0]) * max / far; f.p[1] = P.p[1] + (f.p[1] - P.p[1]) * max / far; }
    });
    const tilted = Math.abs(this.lie) > 0.03, inv = tilted ? this.inv : inv4(up), H = j.an[2]; F.forEach((f, i) => { const l = at4(inv, tilted ? [f.p[0], f.p[1], f.p[2] + H * s] : f.p); if (!tilted) l[2] = Math.max(0, l[2]) + H + Math.max(0, -f.toe) * 0.14; if (i === 0 && this.kick) { l[1] += this.kick; l[2] += this.kickZ; } q[i ? 'footL' : 'footR'] = l; q.toe[i] = f.toe; q.fy[i] = f.yaw; });
  }
}
