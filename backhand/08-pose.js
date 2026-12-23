'use strict';
// ============================================================
// BACKHAND - how the mutants move
// No recorded animations: a pose is a handful of numbers (where hips, hands and feet are,
// how chest and head are turned, where the racket points). Each state of the rules has a
// pose, the figure is always on its way to it, and arms and legs are solved to reach hands
// and feet - stretching when they have to. At the moment of the hit the racket is exactly on the ball.
// All in the figure's own space: +y is ahead, +x the racket side.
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

class Rig {
  constructor(who) {
    const M = this.M = MODEL[who], j = M.j; this.who = who; this.rest = {}; this.l = { arm: [len(sub(j.el, j.sh)), len(sub(j.ha, j.el))], leg: [len(sub(j.kn, j.th)), len(sub(j.an, j.kn))] }; this.armLen = this.l.arm[0] + this.l.arm[1];
    for (const s of [1, -1]) { const S = s > 0 ? 'R' : 'L', e = [0.3 * s, -0.8, -0.5], k = [0, 1, 0.1]; for (const [n, a, b, h] of [['arm', j.sh, j.el, e], ['fore', j.el, j.ha, e], ['thigh', j.th, j.kn, k], ['shin', j.kn, j.an, k]]) this.rest[n + S] = inv4(along(mir(a, s), mir(b, s), h)); this.rest['hand' + S] = inv4(along(mir(j.ha, s), add(mir(j.ha, s), sub(mir(j.ha, s), mir(j.el, s))), e)); }
    this.a3 = ARM3; this.rest.arm3 = inv4(along(this.a3[0], this.a3[1], [0, 0, 1])); this.rest.fore3 = inv4(along(this.a3[1], this.a3[2], [0, -1, 0]));
    this.out = new Float32Array(NB * 16); this.racket = [IDENT, IDENT]; this.eye = [IDENT, IDENT];
  }
  // q: the pose; root: figure space to world
  solve(q, root) {
    const M = this.M, j = M.j, R = this.rest, put = (n, m) => this.out.set(mul4(root, m), B[n] * 16);
    const pel = mul4(frame4([1, 0, 0], [0, 1, 0], [0, 0, 1], q.hip), about(j.hip, rot4(q.turn[0], q.turn[1], q.turn[2]))), waist = [0, 0, j.hip[2] + 0.12], che = mul4(pel, about(waist, rot4(q.chest[0], q.chest[1], q.chest[2]))); put('pelvis', pel); put('chest', che);
    M.neckAt.forEach((n, i) => { const h = mul4(che, about(n, rot4(q.head[0] + (i ? q.apart : -q.apart), q.head[1] + (i ? 0.08 : 0), q.head[2] + (i ? -q.apart : q.apart) * 0.5))), c = M.mouths[i], o = q.mouth[i && q.mouth.length > 1 ? 1 : 0], mo = mul4(h, about(c, frame4([lerp(1.1, 0.85, clamp(o / 2, 0, 1)), 0, 0], [0, 1, 0], [0, 0, Math.max(0.16, o)], [0, 0, 0]))); put(i ? 'head2' : 'head', h); put(i ? 'mouth2' : 'mouth', mo); this.eye[i] = mul4(root, h); });
    for (const s of [1, -1]) {
      const S = s > 0 ? 'R' : 'L', sh = at4(che, mir(j.sh, s)), ha = s > 0 ? q.handR : q.handL, pole = norm(dir4(che, [0.35 * s, -0.75, -0.55])), el = bend(sh, ha, this.l.arm[0], this.l.arm[1], pole), e = dir4(che, [0.3 * s, -0.8, -0.5]);
      put('arm' + S, mul4(along(sh, el, e, len(sub(el, sh)) / this.l.arm[0]), R['arm' + S])); put('fore' + S, mul4(along(el, ha, e, len(sub(ha, el)) / this.l.arm[1]), R['fore' + S])); put('hand' + S, mul4(along(ha, add(ha, sub(ha, el)), e), R['hand' + S]));
      const th = at4(pel, mir(j.th, s)), an = s > 0 ? q.footR : q.footL, kn = bend(th, an, this.l.leg[0], this.l.leg[1], norm([0.15 * s, 1, 0.1])), k = [0, 1, 0.1];
      put('thigh' + S, mul4(along(th, kn, k, len(sub(kn, th)) / this.l.leg[0]), R['thigh' + S])); put('shin' + S, mul4(along(kn, an, k, len(sub(an, kn)) / this.l.leg[1]), R['shin' + S])); put('foot' + S, mul4(mul4(frame4([1, 0, 0], [0, 1, 0], [0, 0, 1], an), rot4(q.turn[0] * 0.6, s > 0 ? q.toe[0] : q.toe[1])), frame4([1, 0, 0], [0, 1, 0], [0, 0, 1], mir(j.an, s).map((v) => -v))));
      const rk = s > 0 ? q.racket : q.pan, z = norm(rk), f = s > 0 ? q.face : [0, 1, 0]; let y = add(f, z, -dot(f, z)); if (len(y) < 0.05) y = add([0, 0.2, 1], z, -z[2]); y = norm(y); this.racket[s > 0 ? 0 : 1] = mul4(root, frame4(cross(y, z), y, z, ha));
    }
    if (this.who === 'hank') { const [a, b, c] = this.a3, A = at4(che, a), wav = q.wave, H = at4(che, [c[0] + wav[0], c[1] + wav[1], c[2] + wav[2]]), E = bend(A, H, len(sub(b, a)), len(sub(c, b)), dir4(che, [0, -1, 0.2])); put('arm3', mul4(along(A, E, [0, 0, 1], len(sub(E, A)) / len(sub(b, a))), R.arm3)); put('fore3', mul4(along(E, H, [0, -1, 0], len(sub(H, E)) / len(sub(c, b))), R.fore3)); put('hand3', mul4(che, frame4([1, 0, 0], [0, 1, 0], [0, 0, 1], wav))); }
  }
}

// a figure on the court (or in a menu): turns the state of a player into a pose, smoothly
class Actor {
  constructor(who, P) { this.who = who; this.P = P; this.rig = new Rig(who); this.q = null; this.t = Math.random() * 9; this.step = 0; this.yaw = 0; this.sq = 1; this.spin = 0; this.flat = 0; this.lie = 0; this.front = false; this.look = [0, 1, 0]; this.lid = 0.2; this.angry = 0; this.eyes = 0; this.root = IDENT; this.mood = ''; this.contact = 0; }
  // figure space of a world point, without lying down
  mine(p) { const P = this.P, s = this.rig.M.scale, x = (p[0] - P.p[0]) * P.face / s, y = (p[1] - P.p[1]) * P.face / s; return [x, y, (p[2] - P.z) / s]; }
  pose(dt, G) {
    const P = this.P, M = this.rig.M, j = M.j, A = this.rig.armLen * (P.long > 0 ? 1.55 : 1), t = this.t, sh = j.sh, S = P.swing, H = j.hip[2], vx = P.v[0] * P.face, vy = P.v[1] * P.face, sp = Math.hypot(vx, vy), rk = RACKET[this.who], h = P.hand;
    const breath = Math.sin(t * 3.2) * 0.012, q = { hip: [0, 0, -0.07 * H + breath], turn: [0, 0, 0], chest: [0, -0.12, 0], head: [0, 0, 0], handR: [sh[0] * 0.75, A * 0.6, sh[2] - A * 0.4 + breath], handL: [-sh[0] * 0.3, A * 0.66, sh[2] - A * 0.36 + breath], footR: j.an.slice(), footL: mir(j.an, -1), toe: [0, 0], racket: [-0.5, 0.35, 0.8], pan: [0.35, 0.4, 0.8], face: [0, 1, 0], mouth: [0.55, 0.4], apart: 0.12 + Math.sin(t * 0.7) * 0.08, wave: [Math.sin(t * 1.3) * 0.05, 0, Math.sin(t * 1.7) * 0.04] };
    let k = 14, lie = 0, spin = false, lid = 0.22, angry = 0.12, eyesM = 0, up = 0, yaw = 0; const wide = 1.25; q.footR[0] *= wide; q.footL[0] *= wide;
    // running: feet circle along the way, hips turn into it
    if (sp > 0.5 && P.state !== 'air') {
      const r = Math.min(1, sp / 6), st = 0.24 + 0.34 * r, L = this.rig.l.leg[0] + this.rig.l.leg[1]; this.step += dt * (5.5 + sp * 1.55) / Math.max(0.6, L); const dx = vx / sp, dy = vy / sp;
      for (const s of [0, 1]) { const a = this.step + s * Math.PI, f = s ? q.footL : q.footR, c = Math.cos(a) * st * L * 0.85, z = Math.max(0, Math.sin(a)) * (0.1 + 0.24 * r) * L; f[0] = f[0] * (1 - 0.35 * r) + dx * c; f[1] += dy * c; f[2] += z; q.toe[s] = -Math.max(0, Math.sin(a + 0.8)) * 0.5 * r; }
      q.hip[2] += Math.abs(Math.cos(this.step)) * 0.05 * r; q.turn = [-Math.atan2(dx, Math.max(0.35, Math.abs(dy))) * 0.45 * r * (dy < -0.5 ? -0.4 : 1), -0.16 * r * dy, dx * 0.13 * r]; q.chest = [-q.turn[0] * 0.5, -0.12 - 0.1 * r, dx * 0.08 * r]; q.handR = [sh[0] + A * 0.25, A * (0.35 + Math.sin(this.step) * 0.22 * r), sh[2] - A * 0.45]; q.handL = [-sh[0] - A * 0.2, A * (0.3 - Math.sin(this.step) * 0.25 * r), sh[2] - A * 0.45]; q.racket = [0.2, 0.55, 0.75]; q.apart += Math.sin(this.step) * 0.06;
    }
    if (P.holding || S) {
      const c = P.holding ? P.charge : S.charge, back = (w) => { q.chest[0] = -h * (0.45 + 0.65 * c) * w + q.chest[0] * (1 - w); q.turn[0] = -h * 0.3 * w; q.hip[2] -= (0.05 + 0.1 * c) * H * w; q.chest[1] -= 0.1 * c * w; };
      const servant = S ? S.serve : G && G.phase === 'serve', pull = servant ? [sh[0] + A * 0.3, -A * 0.3, sh[2] + A * (0.1 + 0.3 * c)] : h > 0 ? [sh[0] + A * 0.5, -A * (0.3 + 0.45 * c), sh[2] + A * (-0.05 + 0.3 * c)] : [-sh[0] - A * 0.28, -A * (0.05 + 0.2 * c), sh[2] - A * (0.12 - 0.2 * c)], pd = servant ? [0.1, -0.55, 0.8] : h > 0 ? [0.35, -0.6, 0.75] : [-0.65, -0.6, 0.45];
      if (P.holding) { back(1); q.handR = pull; q.racket = pd; q.handL = servant ? [-sh[0] * 0.6, A * 0.55, sh[2] - A * 0.35] : h > 0 ? [-sh[0] * 0.6, A * 0.75, sh[2] - A * 0.05] : add(pull, [0.12, 0.05, -0.1]); const sk = c * c * (P.cramp > 0 ? 0.035 + Math.min(0.06, P.cramp * 0.03) : 0.012); q.handR = q.handR.map((v) => v + (Math.random() - 0.5) * sk * 2); q.hip[0] += (Math.random() - 0.5) * sk; lid = 0.34; angry = 0.35 + c * 0.35; q.mouth = [0.3 + c * 0.3, 0.9]; k = 18; }
      else {
        const b = S.b, near = smooth(S.hitAt - 0.1, S.hitAt, S.t), after = S.t - S.hitAt, whiff = S.whiff; let hit = b && !whiff && !S.done ? this.mine(b.p) : this.hitAt || [h * (sh[0] + A), A * 0.5, sh[2] - 0.3]; if (b && !whiff && !S.done) this.hitAt = hit; if (whiff) { hit = [h * (sh[0] + A * 0.7), A * 0.5, sh[2] - 0.2]; }
        const d = S.serve ? norm([0.08, 0.25, 1]) : norm([h * 0.85, 0.4, clamp((hit[2] - sh[2]) * 0.9, -0.7, 1.1)]), at = add(hit, d, -rk.len);
        if (after < 0.03) { back(1 - near); q.chest[0] += h * 0.35 * near; q.handR = mix3(pull, at, near); q.racket = mix3(pd, d, near); k = near > 0 ? 200 : 26; if (S.serve) { q.handL = [-sh[0] * 0.4, A * 0.45, sh[2] + A * 0.75 * smooth(0, 0.2, S.t) * (1 - near)]; q.head[1] = 0.45; } else q.handL = [-sh[0] - A * 0.4, A * 0.3, sh[2] - A * 0.1]; }
        else { const f = easeOut(after / 0.13); q.chest[0] = h * 0.95 * f; q.turn[0] = h * 0.35 * f; q.handR = mix3(at, h > 0 ? [-sh[0] * 0.9, A * 0.45, sh[2] + A * 0.25] : [sh[0] + A * 0.6, A * 0.1, sh[2] + A * 0.35], f); q.racket = mix3(d, [-h * 0.55, -0.35, 0.8], f); q.handL = [-sh[0] - A * 0.35, -A * 0.1, sh[2] - A * 0.3]; k = 45; }
        if (whiff) { yaw = h * TAU * easeOut(S.t / S.dur); q.mouth = [1.4, 1.4]; lid = 0; } else q.mouth = [1.5 + S.charge * 0.6, 1.8]; angry = 0.5; lid = 0.25;
        if (S.dive) { lie = -1.28 * smooth(0, S.hitAt, S.t); up = 0.35 * Math.sin(Math.min(1, S.t / S.hitAt) * Math.PI * 0.8); this.front = true; q.handL = [-sh[0], A * 0.4, sh[2] + A * 0.7]; q.footR[1] -= 0.1; q.footL[1] -= 0.25; const lb = this.mine(b.p); q.handR = [clamp(lb[0], -A, A) * 0.8, 0.2, sh[2] + A * 0.75]; q.racket = [clamp(lb[0], -1, 1) * 0.6, 0.1, 0.8]; k = 30; q.mouth = [2, 2]; lid = 0; }
      }
    }
    const e = P.t, D = P.dur || 1, rise = smooth(D - 0.28, D, e), star = (a = 1) => { q.handR = [sh[0] + A * 0.75 * a, 0.05, sh[2] + A * 0.35]; q.handL = [-sh[0] - A * 0.75 * a, 0.05, sh[2] + A * 0.35]; q.footR[0] += 0.22 * a; q.footL[0] -= 0.22 * a; q.racket = [0.7, 0, 0.6]; };
    if (P.state === 'down') { lie = (this.front ? -1.5 : 1.5) * (1 - rise); star(1 - rise); up = 0.24 * (1 - rise); eyesM = 1; q.mouth = [1.3, 1.2]; q.footR[2] += Math.sin(t * 22) * 0.05; k = 20; }
    if (P.state === 'slip') { const f = smooth(0, 0.16, e); lie = 1.45 * f * (1 - rise); up = (0.75 * Math.sin(Math.min(1, e / 0.34) * Math.PI) + 0.15) * (1 - rise); star(); q.footR[1] += 0.45; q.footL[1] += 0.35; q.footR[2] += 0.3; lid = 0; q.mouth = [2.4, 2.4]; k = 30; this.front = false; }
    if (P.state === 'air') { spin = true; star(); eyesM = 1; q.mouth = [2.3, 2.3]; this.front = false; }
    if (P.state === 'jump') { const f = smooth(0.18, 0.42, e); lie = -1.45 * f * (1 - smooth(0.62, 0.8, e)); star(); up = 0.3 * f * (1 - smooth(0.62, 0.8, e)); q.mouth = [2, 2]; angry = 0.7; this.front = true; }
    if (P.state === 'stagger') { lie = 0.4 * (1 - rise); const a = t * 26; q.handR = [sh[0] + A * 0.6, Math.cos(a) * A * 0.4, sh[2] + Math.sin(a) * A * 0.5]; q.handL = [-sh[0] - A * 0.6, -Math.cos(a) * A * 0.4, sh[2] - Math.sin(a) * A * 0.5]; q.footR[1] += 0.3; q.footL[1] += 0.45; lid = 0; q.mouth = [1.9, 1.6]; k = 34; }
    if (P.state === 'ouch') { up = 0.7 * Math.abs(Math.sin(e / D * Math.PI)); q.handR = [0.22, -0.4, H + 0.05]; q.handL = [-0.22, -0.4, H + 0.05]; q.racket = [0.6, -0.4, -0.4]; lie = -0.2; q.footR[2] += 0.25; q.footL[2] += 0.12; lid = 0; q.mouth = [2.6, 2.4]; k = 30; }
    // between the points, and in the menus
    const mood = this.mood || (G && G.phase === 'point' && G.last !== undefined && !P.state && !S ? (G.last === P.id ? 'cheer' : 'sulk') : '');
    if (mood === 'cheer') { const a = Math.abs(Math.sin(t * 6)); up = a * 0.38; q.handR = [sh[0] + A * 0.25, 0.1, sh[2] + A * 0.85]; q.racket = [Math.sin(t * 12) * 0.35, 0.1, 1]; q.handL = [-sh[0] - A * 0.3, 0.1, sh[2] + A * (0.5 + 0.3 * Math.sin(t * 12))]; q.footR[2] += a * 0.12; q.chest[0] = Math.sin(t * 6) * 0.25; q.head[1] = 0.12; q.mouth = [1.9, 1.8]; eyesM = 2; angry = 0; }
    if (mood === 'sulk') { q.chest[1] = -0.5; q.head[1] = -0.45; q.handR = [sh[0] * 0.9, 0.2, sh[2] - A * 0.95]; q.racket = [0.15, 0.4, -0.8]; q.handL = [-sh[0] * 1.05, 0.15, sh[2] - A * 0.95]; q.hip[2] -= 0.05; const a = (t * 1.6) % 1; q.footR[1] += Math.sin(a * TAU) * 0.18; q.footR[2] += Math.max(0, Math.cos(a * TAU)) * 0.1; q.mouth = [0.3, 0.9]; lid = 0.5; angry = -0.4; }
    if (mood === 'pose') { q.handR = [sh[0] + A * 0.42, A * 0.12, sh[2] - A * 0.15 + breath * 2]; q.racket = [0.18, -0.25, 1]; q.handL = [-sh[0] - A * 0.12, -0.02, H + 0.1]; q.chest = [0.12 + Math.sin(t * 1.1) * 0.05, 0.03, -0.04]; q.turn[2] = 0.05; q.hip[0] = 0.05; q.head[2] = Math.sin(t * 0.9) * 0.05; q.mouth = [0.8, 0.8]; angry = 0.2; }
    if (P.long > 0) { q.handR = q.handR.map((v, i) => v + Math.sin(t * 17 + i * 2) * 0.05); }
    // eyes and head follow the ball
    let to = this.gaze; if (!to && G) { const b = G.balls.find((o) => !o.dead && o.by !== P.id) || G.balls.find((o) => !o.gone); if (b) to = b.p; }
    if (to) { const m = this.mine(to), n = M.neckAt[0], d = norm([m[0], m[1], m[2] - n[2] - 0.25]); for (let i = 0; i < 3; i++) this.look[i] = damp(this.look[i], d[i], 14, dt); if (!mood && !lie) { q.head[0] += clamp(-Math.atan2(this.look[0], Math.max(0.2, this.look[1])) - q.chest[0] - q.turn[0], -0.9, 0.9); q.head[1] += clamp(Math.asin(clamp(this.look[2], -1, 1)), -0.4, 0.6); } }
    // on its way there
    if (!this.q) this.q = q; const w = 1 - Math.exp(-k * dt), c = this.q; for (const n in q) for (let i = 0; i < q[n].length || (i === 0 && typeof q[n] === 'number'); i++) { if (typeof q[n] === 'number') c[n] = lerp(c[n], q[n], w); else c[n][i] = lerp(c[n][i], q[n][i], n.startsWith('foot') ? Math.max(w, 1 - Math.exp(-30 * dt)) : w); }
    this.lie = damp(this.lie, lie, 22, dt); this.up = damp(this.up || 0, up, 26, dt); this.lid = damp(this.lid, lid, 14, dt); this.angry = damp(this.angry, angry, 10, dt); this.eyes = eyesM; if (spin) this.spin += dt * 11; else this.spin = 0; this.yaw = yaw;
  }
  update(dt, G) {
    this.t += dt; this.pose(dt, G); const P = this.P, M = this.rig.M, s = M.scale;
    // squash on landing, stretch in the air
    this.sq = damp(this.sq, P.state === 'air' ? 1.12 : 1, 12, dt); const z = this.sq, x = 1 / Math.sqrt(z), base = P.face > 0 ? 0 : Math.PI, thick = 0.15;
    const place = frame4([s * x, 0, 0], [0, s * x, 0], [0, 0, s * z], [0, 0, 0]), mid = [0, 0, M.j.hip[2] * 0.8]; let m = place; if (Math.abs(this.lie) > 0.01) m = mul4(rot4(0, this.lie, 0, [0, 0, Math.abs(Math.sin(this.lie)) * thick]), m); if (this.spin) m = mul4(about(mid, rot4(this.spin * 0.6, this.spin)), m);
    this.root = mul4(rot4(base + this.yaw + (this.turned || 0), 0, 0, [P.p[0], P.p[1], P.z + this.up]), m); this.rig.solve(this.q, this.root);
  }
}
