'use strict';
// ============================================================
// BAXHAND - what everything looks like: the four mutants, their rackets, the crowd,
// the court with its scrap stands. Figures stand at the origin, face +y, right hand +x.
// A mutant is: j (joints of the rest pose, right side only), skin (also for the eyelids), neckAt
// and mouths (what heads and mouths turn and open around, two of each for two heads), top (height),
// and build(g), which adds the blobs. The bones are the same for all of them (B).
// ============================================================
const B = { pelvis: 0, chest: 1, head: 2, armR: 3, foreR: 4, handR: 5, armL: 6, foreL: 7, handL: 8, thighR: 9, shinR: 10, footR: 11, thighL: 12, shinL: 13, footL: 14, mouth: 15, head2: 16, mouth2: 17, arm3: 18, fore3: 19, hand3: 20 };
const NB = 21;
const INK = '#20141c', WHITE = '#fff8ec';
const { cap, ell, box } = Shape;
const mir = (p, s) => [p[0] * s, p[1], p[2]];
// arm and leg blobs along the joints; r: radii shoulder, elbow, wrist, hand / hip, knee, ankle
const arms = (j, r) => both((s, S) => [cap(B['arm' + S], mir(j.sh, s), mir(j.el, s), r[0], r[1]), cap(B['fore' + S], mir(j.el, s), mir(j.ha, s), r[1], r[2]), ell(B['hand' + S], add(mir(j.ha, s), [0.03 * s, 0.02, -0.04]), [r[3], r[3] * 0.85, r[3] * 1.1])]).flat();
const legs = (j, r) => both((s, S) => [cap(B['thigh' + S], mir(j.th, s), mir(j.kn, s), r[0], r[1]), cap(B['shin' + S], mir(j.kn, s), mir(j.an, s), r[1], r[2])]).flat();
const shoes = (j, r, l = 0.17) => both((s, S) => ell(B['foot' + S], add(mir(j.an, s), [0.01 * s, l * 0.4, -j.an[2] + r * 0.72]), [r, l, r * 0.74]));
// eyeballs: the shader paints pupil and lids; the red channel says which side the eye is on
const eyes = (g, list, bone, opt = {}) => list.forEach(([c, r], i) => g.blob([ell(bone, c, [r, r * 0.9, r])], [i ? 1 : 0, 1, 1], { mat: MAT.eye, cell: r / 3.4, ...opt }));
const teeth = (g, bone, list) => { for (const [x, y, z, w, h] of list) g.box([x, y, z], [w, 0.012, h], WHITE, { bone }); };

const ARM3 = [[0, -0.14, 1.72], [0.2, -0.5, 1.92], [0.4, -0.3, 2.3]];     // Hank's arm for the mirror: shoulder, elbow, hand
const MODEL = {
  gertie: {
    j: { hip: [0, 0, 0.92], neck: [0, 0.02, 1.98], sh: [0.6, 0, 1.66], el: [0.92, -0.05, 1.32], ha: [1.12, 0.1, 0.98], th: [0.27, 0, 0.82], kn: [0.3, 0.05, 0.46], an: [0.3, 0, 0.12] },
    skin: '#ff8fbd', scale: 1, wide: 1, neckAt: [[0, 0.02, 1.98]], mouths: [[0, 0.3, 2.025]], top: 2.75,
    build(g) {
      const j = this.j, skin = this.skin;
      g.blob([ell(B.pelvis, [0, 0, 1.0], [0.55, 0.45, 0.38]), ell(B.chest, [0, 0.02, 1.52], [0.62, 0.45, 0.45]), cap(B.chest, [0, 0.02, 1.8], [0, 0.03, 2.02], 0.2, 0.16), arms(j, [0.24, 0.17, 0.23, 0.19]), legs(j, [0.27, 0.2, 0.15])], skin, { cell: 0.065, k: 0.14 });
      g.blob([ell(B.head, [0, 0.05, 2.18], [0.25, 0.24, 0.26]), ell(B.head, [0, 0.12, 2.07], [0.24, 0.2, 0.15])], skin, { cell: 0.045, k: 0.1 });
      // a sundress that used to be a tent, and a tutu
      g.blob([ell(B.pelvis, [0, 0, 1.02], [0.6, 0.5, 0.36]), ell(B.chest, [0, 0.03, 1.42], [0.65, 0.49, 0.38])], '#18b7b0', { cell: 0.065, k: 0.16, mat: MAT.dots });
      both((s) => g.blob([cap(B.chest, [0.3 * s, 0.32, 1.62], [0.36 * s, -0.12, 1.96], 0.06), cap(B.chest, [0.36 * s, -0.12, 1.96], [0.3 * s, -0.38, 1.6], 0.06)], '#18b7b0', { cell: 0.05 }));
      g.lathe([[0.5, 1.02], [0.72, 0.99], [0.98, 0.9]], '#ffe45c', { seg: 44, wave: 11, deep: 0.075, bone: B.pelvis }); g.lathe([[0.98, 0.89], [0.72, 0.965], [0.5, 1.0]], '#f7a823', { seg: 44, wave: 11, deep: 0.075, bone: B.pelvis });
      shoes(j, 0.17, 0.27).forEach((s) => g.blob([s], '#ff4d3d', { cell: 0.05 }));
      // curlers
      g.blob([ell(B.head, [0, -0.03, 2.3], [0.27, 0.25, 0.2])], '#a8452a', { cell: 0.05 });
      for (const [x, y, z, r] of [[0, 0.13, 2.47, 0], [0, -0.02, 2.52, 0], [0, -0.17, 2.46, 0], [0.2, 0.05, 2.42, 0.7], [-0.2, 0.05, 2.42, -0.7], [0.2, -0.13, 2.4, 0.7], [-0.2, -0.13, 2.4, -0.7]]) g.lathe([[0, -0.1], [0.075, -0.1], [0.075, 0.1], [0, 0.1]], r ? '#ffd23a' : '#ff6fae', { m: mul4(rot4(0, 0, 0, [x, y, z]), rot4(0, 0, Math.PI / 2 + r)), seg: 9, bone: B.head });
      eyes(g, [[[0.115, 0.25, 2.24], 0.115], [[-0.115, 0.25, 2.24], 0.115]], B.head);
      g.blob([ell(B.head, [0, 0.33, 2.14], [0.07, 0.07, 0.055])], '#ff5f9a', { cell: 0.03 });
      g.blob([ell(B.mouth, [0, 0.3, 2.025], [0.13, 0.05, 0.05])], '#5b1230', { cell: 0.028 }); teeth(g, B.mouth, [[0.045, 0.352, 2.045, 0.026, 0.03]]);
      both((s) => g.ball([0.255 * s, 0.05, 2.08], 0.045, '#ffd23a', { bone: B.head, mat: MAT.gloss }));
    }
  },
  hank: {
    j: { hip: [0, 0, 1.2], neck: [0, 0.02, 1.98], sh: [0.34, 0, 1.84], el: [0.56, -0.06, 1.5], ha: [0.7, 0.08, 1.14], th: [0.13, 0, 1.12], kn: [0.17, 0.05, 0.62], an: [0.17, 0, 0.13] },
    skin: '#8ed04a', scale: 1, wide: 0.8, neckAt: [[0, 0.02, 1.98]], mouths: [[0, 0.255, 2.085]], top: 2.95,
    build(g) {
      const j = this.j, skin = this.skin;
      g.blob([ell(B.pelvis, [0, 0, 1.18], [0.19, 0.15, 0.17]), ell(B.chest, [0, 0.01, 1.68], [0.33, 0.2, 0.28]), cap(B.chest, [0, 0, 1.2], [0, 0, 1.6], 0.14, 0.2), cap(B.chest, [0, 0.02, 1.86], [0, 0.04, 2.06], 0.09), arms(j, [0.095, 0.065, 0.075, 0.115]), legs(j, [0.115, 0.075, 0.065])], skin, { cell: 0.045, k: 0.08 });
      // the arm that gave the game its name
      g.blob([cap(B.arm3, ARM3[0], ARM3[1], 0.085, 0.06), cap(B.fore3, ARM3[1], add(ARM3[2], [0, 0, -0.06]), 0.06, 0.07), ell(B.hand3, ARM3[2], [0.1, 0.07, 0.11])], skin, { cell: 0.045, k: 0.05 });
      g.lathe([[0, -0.02], [0.19, -0.02], [0.19, 0.02], [0, 0.02]], '#ffd23a', { m: rot4(0, -1.45, 0, add(ARM3[2], [0, 0.06, 0.26])), seg: 16, bone: B.hand3, mat: MAT.gloss }); g.lathe([[0, 0], [0.15, 0]], '#dff6ff', { m: rot4(0, -1.45, 0, add(ARM3[2], [0, 0.085, 0.26])), seg: 16, bone: B.hand3, mat: MAT.glow }); g.tube([add(ARM3[2], [0, 0.02, -0.04]), add(ARM3[2], [0, 0.05, 0.1])], 0.025, '#ffd23a', { bone: B.hand3 });
      // a head that is mostly chin
      g.blob([ell(B.head, [0, 0.03, 2.28], [0.2, 0.19, 0.23]), ell(B.head, [0, 0.12, 2.04], [0.2, 0.16, 0.13]), ell(B.head, [0.075, 0.24, 1.99], [0.07, 0.05, 0.07]), ell(B.head, [-0.075, 0.24, 1.99], [0.07, 0.05, 0.07])], skin, { cell: 0.04, k: 0.07 });
      // vest, shorts, striped socks
      g.blob([ell(B.chest, [0, 0.01, 1.66], [0.35, 0.22, 0.26]), cap(B.chest, [0, 0, 1.3], [0, 0.01, 1.6], 0.17, 0.22)], '#fff3dc', { cell: 0.045, k: 0.09 });
      g.blob([ell(B.pelvis, [0, 0, 1.17], [0.215, 0.18, 0.15]), both((s, S) => cap(B['thigh' + S], [0.13 * s, 0, 1.12], [0.15 * s, 0.02, 0.92], 0.135, 0.13))], '#ff4d3d', { cell: 0.042, k: 0.05 });
      both((s, S) => g.blob([cap(B['shin' + S], [0.17 * s, 0.02, 0.42], [0.17 * s, 0, 0.14], 0.088, 0.08)], '#fff3dc', { cell: 0.036, mat: MAT.stripes }));
      shoes(j, 0.115, 0.22).forEach((s) => g.blob([s], '#3b6fe0', { cell: 0.04 }));
      // the hair: engineering
      g.blob([ell(B.head, [0, 0.13, 2.56], [0.2, 0.25, 0.13], 0.35), ell(B.head, [0, 0.27, 2.62], [0.15, 0.12, 0.1]), ell(B.head, [0, -0.1, 2.38], [0.215, 0.17, 0.22]), both((s) => cap(B.head, [0.2 * s, 0.0, 2.32], [0.195 * s, 0.05, 2.12], 0.045, 0.03))], '#2a1b3d', { cell: 0.042, k: 0.06, mat: MAT.gloss });
      eyes(g, [[[0.095, 0.185, 2.3], 0.1], [[-0.095, 0.185, 2.3], 0.1]], B.head);
      g.blob([cap(B.head, [0, 0.21, 2.25], [0, 0.31, 2.17], 0.035, 0.05)], '#6fb535', { cell: 0.028 });
      g.blob([ell(B.mouth, [0, 0.255, 2.085], [0.115, 0.05, 0.045])], '#5b1230', { cell: 0.026 }); teeth(g, B.mouth, [[0, 0.306, 2.1, 0.085, 0.018]]);
    }
  },
  twins: {
    j: { hip: [0, 0, 0.86], neck: [0, 0, 1.62], sh: [0.47, 0, 1.44], el: [0.7, -0.05, 1.14], ha: [0.84, 0.1, 0.84], th: [0.2, 0, 0.8], kn: [0.22, 0.05, 0.46], an: [0.22, 0, 0.13] },
    skin: '#ffa552', scale: 1, wide: 0.95, neckAt: [[0.27, 0.02, 1.75], [-0.27, 0.02, 1.71]], mouths: [[0.29, 0.255, 1.82], [-0.29, 0.255, 1.76]], top: 2.45,
    build(g) {
      const j = this.j, skin = this.skin;
      g.blob([ell(B.pelvis, [0, 0, 0.94], [0.4, 0.33, 0.33]), ell(B.chest, [0, 0.01, 1.28], [0.47, 0.35, 0.36]), cap(B.chest, [0.16, 0, 1.45], [0.27, 0.02, 1.8], 0.12, 0.1), cap(B.chest, [-0.16, 0, 1.45], [-0.27, 0.02, 1.76], 0.12, 0.1), arms(j, [0.15, 0.115, 0.13, 0.145]), legs(j, [0.19, 0.15, 0.12])], skin, { cell: 0.055, k: 0.1 });
      g.blob([ell(B.head, [0.29, 0.03, 1.97], [0.225, 0.22, 0.25]), ell(B.head, [0.29, 0.1, 1.84], [0.19, 0.17, 0.13])], skin, { cell: 0.042, k: 0.08 });
      g.blob([ell(B.head2, [-0.29, 0.03, 1.94], [0.24, 0.22, 0.22]), ell(B.head2, [-0.29, 0.09, 1.81], [0.2, 0.17, 0.12])], '#ffb768', { cell: 0.042, k: 0.08 });
      // a striped shirt, dungarees over it
      g.blob([ell(B.chest, [0, 0.01, 1.32], [0.5, 0.375, 0.34]), both((s, S) => cap(B['arm' + S], [0.45 * s, 0, 1.45], [0.6 * s, -0.04, 1.27], 0.18, 0.165))], WHITE, { cell: 0.052, k: 0.08, mat: MAT.stripes });
      g.blob([ell(B.pelvis, [0, 0, 0.92], [0.44, 0.37, 0.32]), ell(B.chest, [0, 0.03, 1.12], [0.46, 0.37, 0.2]), both((s, S) => cap(B['thigh' + S], [0.2 * s, 0, 0.8], [0.22 * s, 0.05, 0.5], 0.225, 0.2)), both((s, S) => cap(B['shin' + S], [0.22 * s, 0.05, 0.48], [0.22 * s, 0.01, 0.26], 0.19, 0.18))], '#2f6fe0', { cell: 0.055, k: 0.08 });
      g.blob([box(B.chest, [0, 0.36, 1.33], [0.2, 0.045, 0.16], 0.03, 0.12), both((s) => cap(B.chest, [0.17 * s, 0.36, 1.46], [0.23 * s, 0.02, 1.68], 0.04)), both((s) => cap(B.chest, [0.23 * s, 0.02, 1.68], [0.16 * s, -0.34, 1.3], 0.04))], '#2f6fe0', { cell: 0.042, k: 0.03 });
      both((s) => g.ball([0.16 * s, 0.42, 1.44], 0.035, '#ffd23a', { bone: B.chest, mat: MAT.gloss }));
      shoes(j, 0.15, 0.26).forEach((s) => g.blob([s], '#7a3b1e', { cell: 0.048 }));
      // Wright: headband and opinions. Lefty: woolly hat and other opinions
      g.lathe([[0.215, -0.045], [0.243, -0.045], [0.24, 0.045], [0.205, 0.045]], '#ff3b30', { m: rot4(0, 0.1, 0, [0.29, 0.03, 2.1]), seg: 18, bone: B.head }); g.blob([cap(B.head, [0.29, -0.19, 2.1], [0.36, -0.36, 1.98], 0.035, 0.05)], '#ff3b30', { cell: 0.035 });
      for (let i = 0; i < 5; i++) g.lathe([[0.045, 0], [0, 0.2]], '#3a2216', { m: rot4(i * 1.3, 0.35, 0, [0.29 + Math.cos(i * 1.26) * 0.08, 0.02 + Math.sin(i * 1.26) * 0.08, 2.18]), seg: 6, bone: B.head });
      g.blob([ell(B.head2, [-0.29, 0.0, 2.08], [0.25, 0.235, 0.16])], '#7b3fc4', { cell: 0.045 }); g.lathe([[0.235, -0.04], [0.262, -0.04], [0.262, 0.05], [0.235, 0.05]], '#ffd23a', { m: rot4(0, 0.08, 0, [-0.29, 0.01, 2.04]), seg: 18, bone: B.head2 }); g.ball([-0.29, 0, 2.27], 0.075, '#ffd23a', { bone: B.head2 });
      eyes(g, [[[0.375, 0.2, 2.0], 0.092], [[0.205, 0.2, 2.0], 0.092]], B.head); eyes(g, [[[-0.2, 0.2, 1.95], 0.092], [[-0.375, 0.2, 1.95], 0.092]], B.head2);
      g.blob([ell(B.head, [0.29, 0.27, 1.93], [0.055, 0.06, 0.045])], '#f07a2a', { cell: 0.028 }); g.blob([ell(B.head2, [-0.29, 0.29, 1.89], [0.075, 0.075, 0.06])], '#ff6f3a', { cell: 0.03 });
      g.blob([ell(B.mouth, [0.29, 0.255, 1.82], [0.115, 0.05, 0.05])], '#5b1230', { cell: 0.026 }); teeth(g, B.mouth, [[0.29, 0.305, 1.838, 0.085, 0.016]]);
      g.blob([ell(B.mouth2, [-0.29, 0.255, 1.76], [0.1, 0.05, 0.045])], '#5b1230', { cell: 0.026 }); teeth(g, B.mouth2, [[-0.33, 0.302, 1.778, 0.02, 0.022], [-0.24, 0.302, 1.778, 0.02, 0.022]]);
      g.blob([both((s) => cap(B.head2, [-0.29 + 0.02 * s, 0.31, 1.83], [-0.29 + 0.15 * s, 0.25, 1.8], 0.032, 0.02))], '#5a2c14', { cell: 0.024, k: 0.02 });
    }
  },
  spitney: {
    j: { hip: [0, 0, 0.62], neck: [0, 0.02, 1.0], sh: [0.29, 0, 0.94], el: [0.5, -0.05, 0.76], ha: [0.62, 0.1, 0.56], th: [0.19, -0.02, 0.56], kn: [0.3, 0.12, 0.36], an: [0.24, 0, 0.1] },
    skin: '#2fd0bd', scale: 1.12, wide: 0.75, neckAt: [[0, 0.02, 1.02]], mouths: [[0, 0.29, 1.19]], top: 1.85,
    build(g) {
      const j = this.j, skin = this.skin;
      g.blob([ell(B.pelvis, [0, -0.02, 0.62], [0.27, 0.25, 0.22]), ell(B.chest, [0, 0, 0.84], [0.28, 0.23, 0.22]), arms(j, [0.085, 0.06, 0.065, 0.1]), legs(j, [0.135, 0.085, 0.06])], skin, { cell: 0.045, k: 0.09 });
      g.blob([ell(B.head, [0, 0.03, 1.27], [0.43, 0.33, 0.25]), ell(B.head, [0, 0.08, 1.15], [0.45, 0.32, 0.14]), both((s) => ell(B.head, [0.22 * s, 0.1, 1.48], [0.17, 0.155, 0.17]))], skin, { cell: 0.046, k: 0.08 });
      g.blob([ell(B.head, [0, 0.12, 1.12], [0.4, 0.3, 0.115])], '#ffe98a', { cell: 0.046 });
      g.blob([ell(B.chest, [0, 0.01, 0.82], [0.31, 0.26, 0.18]), both((s, S) => cap(B['arm' + S], [0.27 * s, 0, 0.94], [0.36 * s, -0.02, 0.86], 0.115, 0.1))], '#ff5fa2', { cell: 0.044, k: 0.06 });
      g.lathe([[0.24, 0.7], [0.33, 0.62], [0.42, 0.52]], '#ffd23a', { seg: 36, wave: 9, deep: 0.04, bone: B.pelvis, mat: MAT.flat }); g.lathe([[0.42, 0.515], [0.33, 0.61], [0.24, 0.69]], '#e39a12', { seg: 36, wave: 9, deep: 0.04, bone: B.pelvis });
      // flippers
      both((s, S) => g.blob([ell(B['foot' + S], [0.25 * s, 0.1, 0.055], [0.12, 0.24, 0.05]), ell(B['foot' + S], [0.17 * s, 0.24, 0.045], [0.05, 0.13, 0.035], 0, 0), ell(B['foot' + S], [0.34 * s, 0.23, 0.045], [0.05, 0.13, 0.035])], '#ff9a3d', { cell: 0.036, k: 0.05 }));
      // pigtails of something from a pond
      both((s) => { g.blob([ell(B.head, [0.45 * s, -0.08, 1.4], [0.13, 0.12, 0.12]), ell(B.head, [0.58 * s, -0.12, 1.27], [0.12, 0.11, 0.13]), ell(B.head, [0.64 * s, -0.13, 1.09], [0.085, 0.08, 0.13])], '#f4e04a', { cell: 0.046, k: 0.03 }); g.ball([0.37 * s, -0.04, 1.44], 0.075, '#ff3b30', { bone: B.head, mat: MAT.gloss }); });
      eyes(g, [[[0.225, 0.17, 1.5], 0.155], [[-0.225, 0.17, 1.5], 0.155]], B.head);
      g.blob([ell(B.mouth, [0, 0.29, 1.19], [0.3, 0.1, 0.055])], '#5b1230', { cell: 0.036 }); g.blob([ell(B.mouth, [0.05, 0.39, 1.165], [0.09, 0.08, 0.03]), ell(B.mouth, [0.06, 0.45, 1.12], [0.075, 0.03, 0.07])], '#ff6f91', { cell: 0.03 });
      both((s) => g.ball([0.05 * s, 0.355, 1.3], 0.014, '#157a70', { bone: B.head }));
    }
  }
};

// ---------- rackets: the handle starts at the origin, the head is up +z, the face looks +y ----------
const RACKET = {
  gertie: { len: 0.74, r: 0.34, build(g, A) { g.tube([[0, 0, -0.16], [0, 0, 0.55]], 0.035, '#9aa3ad', { seg: 6 }); const ring = Array.from({ length: 8 }, (_, i) => [Math.cos((i + 0.5) / 8 * TAU) * 0.37, Math.sin((i + 0.5) / 8 * TAU) * 0.37]); g.gid++; for (const s of [1, -1]) { g.face((s > 0 ? ring.slice().reverse() : ring).map(([x, z]) => [x, s * 0.022, z + 0.74]), [0, s, 0], hex3('#e8322a')); } ring.forEach(([x, z], i) => { const [u, w] = ring[(i + 1) % 8]; g.face([[x, -0.022, z + 0.74], [u, -0.022, w + 0.74], [u, 0.022, w + 0.74], [x, 0.022, z + 0.74]], norm([x + u, 0, z + w]), hex3(WHITE)); }); g.sign([0, 0.028, 0.74], [-0.31, 0, 0], [0, 0, 0.13], A.stop); g.sign([0, -0.028, 0.74], [0.31, 0, 0], [0, 0, 0.13], A.stop); } },
  hank: { len: 0.86, r: 0.27, build(g) { const m = rot4(0, Math.PI / 2, 0, [0, 0.05, 0.86]); g.lathe([[0, 0], [0.27, 0], [0.27, 0.1], [0, 0.1]], '#b5651d', { m, seg: 20 }); g.lathe([[0.24, -0.006], [0.285, -0.006], [0.285, 0.106], [0.24, 0.106]], '#d9dde2', { m, seg: 20, mat: MAT.gloss }); g.lathe([[0, 0.104], [0.24, 0.104]], '#fff3dc', { m, seg: 20 }); g.lathe([[0.24, -0.004], [0, -0.004]], '#fff3dc', { m, seg: 20 }); g.box([0, 0, 0.28], [0.03, 0.022, 0.34], '#5a2c14'); g.box([0, 0, -0.12], [0.055, 0.02, 0.09], '#3a1c0c'); for (const s of [-1, 1]) for (const z of [-0.08, -0.15]) g.ball([0.07 * s, 0, z], 0.022, '#ffd23a', { seg: 6, rows: 4 }); for (const x of [-0.012, 0.012]) g.box([x, 0.062, 0.5], [0.003, 0.002, 0.52], '#fff8ec'); } },
  twins: { len: 0.66, r: 0.27, build(g) { const m = rot4(0, Math.PI / 2, 0, [0, 0.03, 0.66]); g.lathe([[0, 0], [0.24, 0], [0.285, 0.085], [0.265, 0.085], [0.225, 0.02], [0, 0.02]], '#3b3f4a', { m, seg: 20, mat: MAT.gloss }); g.box([0, 0, 0.2], [0.03, 0.02, 0.22], '#20232b'); g.box([0, 0, -0.05], [0.04, 0.028, 0.1], '#c0392b'); g.blob([ell(0, [0.05, 0.0, 0.68], [0.12, 0.02, 0.1])], '#ffffff', { cell: 0.03 }); g.blob([ell(0, [0.05, -0.02, 0.69], [0.05, 0.03, 0.05])], '#ffc21a', { cell: 0.022 }); } },
  spitney: { len: 0.74, r: 0.24, build(g) { g.tube([[0, 0, -0.18], [0, 0, 0.5]], 0.018, '#fff3dc', { seg: 6 }); const col = '#ff4d8d'; g.box([0, 0, 0.5], [0.2, 0.012, 0.02], col); g.box([0, 0, 0.98], [0.2, 0.012, 0.02], col, { keep: true }); for (let i = -3; i <= 3; i++) g.box([i * 0.064, 0, 0.74], [0.014, 0.01, 0.24], col, { keep: true }); for (let i = -2; i <= 2; i++) g.box([0, 0, 0.74 + i * 0.09], [0.2, 0.01, 0.014], col, { keep: true }); } }
};

// ---------- the crowd: four bodies, the rest is colour. bones: 0 body, 1 arm right, 2 arm left, 3 head, 4 cigarette ----------
const FOLK = [
  (g) => { g.blob([ell(0, [0, 0, 0.42], [0.27, 0.22, 0.42])], [1, 1, 1], { cell: 0.085 }); g.blob([ell(3, [0, 0.02, 1.0], [0.2, 0.19, 0.23])], '#e7a56b', { cell: 0.07 }); g.blob([ell(3, [0, -0.04, 1.07], [0.24, 0.21, 0.24])], [0.6, 0.6, 0.6], { cell: 0.075 }); },
  (g) => { g.blob([ell(0, [0, 0, 0.42], [0.38, 0.32, 0.44])], [1, 1, 1], { cell: 0.095 }); g.blob([ell(3, [0, 0.02, 0.98], [0.25, 0.23, 0.2])], '#9fd06a', { cell: 0.075 }); for (let i = 0; i < 4; i++) g.lathe([[0.05, 0], [0, 0.24]], '#ff4d8d', { m: rot4(0, 0.5 - i * 0.35, 0, [0, 0.14 - i * 0.09, 1.13]), seg: 5, bone: 3 }); },
  (g) => { g.blob([ell(0, [0, 0, 0.45], [0.2, 0.17, 0.45])], [1, 1, 1], { cell: 0.08 }); g.blob([ell(3, [0, 0.02, 1.12], [0.16, 0.16, 0.25])], '#c9a0e8', { cell: 0.065 }); g.blob([ell(3, [0, -0.02, 1.3], [0.18, 0.17, 0.1]), box(3, [0, 0.2, 1.27], [0.14, 0.12, 0.025], 0.02)], [0.75, 0.3, 0.2], { cell: 0.06 }); },
  (g) => { g.blob([ell(0, [0, 0, 0.36], [0.33, 0.27, 0.38])], [1, 1, 1], { cell: 0.09, mat: MAT.dots }); g.blob([ell(3, [0, 0.02, 0.86], [0.19, 0.18, 0.2])], '#f2b48a', { cell: 0.07 }); g.blob([ell(3, [0, -0.06, 0.93], [0.22, 0.17, 0.2]), ell(3, [0, -0.08, 1.16], [0.11, 0.1, 0.1])], '#d9dde2', { cell: 0.07 }); }
];
const FOLK_H = [0.78, 0.8, 0.86, 0.68];     // where the arms start
function folk(i) {
  const g = new Geo(), h = FOLK_H[i], w = [0.24, 0.34, 0.19, 0.29][i], top = [1.0, 0.98, 1.12, 0.86][i]; FOLK[i](g);
  for (const s of [1, -1]) g.blob([cap(s > 0 ? 1 : 2, [w * s, 0, h], [(w + 0.1) * s, 0.1, h - 0.3], 0.07, 0.06), ell(s > 0 ? 1 : 2, [(w + 0.11) * s, 0.12, h - 0.34], [0.07, 0.07, 0.08])], [0.92, 0.92, 0.92], { cell: 0.075 });
  for (const s of [1, -1]) { g.ball([0.075 * s, 0.17, top + 0.05], 0.055, '#ffffff', { seg: 6, rows: 4, bone: 3 }); g.ball([0.075 * s, 0.22, top + 0.05], 0.024, INK, { seg: 5, rows: 4, bone: 3, mat: MAT.wire }); }
  g.box([0, 0.19, top - 0.07], [0.07, 0.02, 0.018], '#5b1230', { bone: 3 }); g.tube([[0.05, 0.2, top - 0.07], [0.09, 0.36, top - 0.09]], 0.017, WHITE, { seg: 5, bone: 4 }); g.ball([0.093, 0.375, top - 0.092], 0.026, '#ff5a1f', { seg: 5, rows: 4, bone: 4, mat: MAT.glow });
  return g.done();
}
const CLOTH = ['#ff6b4a', '#3fa7d6', '#f2c14e', '#7b5cc4', '#59b36b', '#e85d9c', '#e8e0cf', '#c46a3a', '#2f7f86'];

// ---------- the ground the place stands on, the stands, the wire ----------
const STAND = { x: 8.9, step: 1.25, rise: 0.62, rows: 3 };
function seats(r) {      // [x, y, z, yaw] of every place, a few stay empty
  const out = [];
  for (let k = 0; k < STAND.rows; k++) for (const s of [1, -1]) for (let y = -9.5; y < 13; y += 0.92) if (r() < 0.84) out.push([s * (STAND.x + 0.25 + k * STAND.step), y + (r() - 0.5) * 0.25, 0.5 + k * STAND.rise, s > 0 ? Math.PI / 2 : -Math.PI / 2]);
  for (let k = 0; k < STAND.rows; k++) for (let x = -7.2; x < 7.4; x += 0.94) if (r() < 0.86) out.push([x + (r() - 0.5) * 0.25, 18.4 + k * STAND.step, 0.5 + k * STAND.rise, Math.PI]);
  return out;
}
function scenery(A) {
  const g = new Geo(), r = mulberry(77), wood = ['#c98b4e', '#b87440', '#d9a05e'], rust = ['#a8502c', '#bf6a35', '#8c4326'], paint = ['#2f9fa8', '#e0503a', '#f0b429', '#6a4fb0'];
  // stands from planks, containers and good will
  for (let k = 0; k < STAND.rows; k++) {
    const z = 0.5 + k * STAND.rise;
    for (const s of [1, -1]) for (let y = -9.9; y < 12.8; y += 2.85) { const x = s * (STAND.x + 0.3 + k * STAND.step), t = (r() - 0.5) * 0.06; g.box([x, y + 1.4, z - 0.06], [0.52, 1.4, 0.06], pick(wood, r), { m: rot4(0, t, 0, [0, 0, 0]) }); g.box([x + s * 0.1, y + 1.4, (z - 0.12) / 2], [0.42, 1.34, (z - 0.12) / 2], k ? pick(rust, r) : pick(paint, r)); }
    for (let x = -7.8; x < 7.2; x += 3.1) { const y = 18.45 + k * STAND.step; g.box([x + 1.55, y, z - 0.06], [1.52, 0.52, 0.06], pick(wood, r)); g.box([x + 1.55, y + 0.1, (z - 0.12) / 2], [1.46, 0.42, (z - 0.12) / 2], k ? pick(rust, r) : pick(paint, r)); }
  }
  // boards in front of the far stand: the sponsors
  A.ads.forEach((q, i) => { const x = -6.1 + i * 4.07; g.box([x, 17.35, 0.5], [1.98, 0.05, 0.46], ['#ffd23a', '#19b5b0', '#ff5a3c', '#8a5bd6'][i]); g.sign([x, 17.29, 0.5], [1.9, 0, 0], [0, 0, 0.4], q); });
  // posts, wire, what hangs in it
  for (const s of [1, -1]) { const x = s * COURT.POST; g.lathe([[0.13, 0], [0.11, 1.5], [0, 1.62]], '#8a5a34', { m: rot4(0, 0.04 * s, 0.07 * s, [x, 0, 0]), seg: 7 }); g.lathe([[0.17, 1.12], [0.17, 1.2]], '#9aa3ad', { m: rot4(0, 0, 0, [x, 0, 0]), seg: 8 }); g.lathe([[0.42, 0], [0.3, 0.22], [0, 0.26]], '#e8b265', { m: rot4(0, 0, 0, [x, 0, 0]), seg: 9 }); }
  g.blob([ell(0, [COURT.POST, 0, 1.72], [0.13, 0.15, 0.13]), ell(0, [COURT.POST, -0.05, 1.62], [0.085, 0.09, 0.08])], '#f4ead2', { cell: 0.045, k: 0.04 }); for (const s of [1, -1]) g.ball([COURT.POST + 0.055 * s, -0.125, 1.73], 0.04, INK, { seg: 6, rows: 4, mat: MAT.wire });
  g.lathe([[0.1, 0], [0.13, 0.16], [0, 0.16]], '#ff5a1f', { m: rot4(0, 0, 0, [-COURT.POST, 0, 1.6]), seg: 8, mat: MAT.glow });
  const steel = '#5d6773';
  for (const h of [1, 0.62, 0.26]) { const pts = []; for (let i = 0; i <= 30; i++) { const x = lerp(-COURT.POST, COURT.POST, i / 30); pts.push([x, 0, netTop(x) * h + Math.sin(i * 1.9 + h * 9) * 0.012]); } g.tube(pts, 0.017, steel, { seg: 4, mat: MAT.wire }); }
  for (const [h, rad, ph] of [[0.7, 0.29, 0], [0.33, 0.27, 2]]) { const pts = [], n = 540; for (let i = 0; i <= n; i++) { const x = lerp(-COURT.POST + 0.15, COURT.POST - 0.15, i / n), a = i / n * TAU * 27 + ph; pts.push([x + Math.cos(a * 0.5) * 0.04, Math.cos(a) * 0.16, netTop(x) * h + Math.sin(a) * rad]); } g.tube(pts, 0.013, '#78828e', { seg: 4, mat: MAT.wire }); for (let i = 5; i < n; i += 9) { const p = pts[i], a = r() * 3; for (const t of [a, a + 1.5]) g.tube([add(p, [Math.cos(t) * 0.065, 0.02, Math.sin(t) * 0.065], -1), add(p, [Math.cos(t) * 0.065, 0.02, Math.sin(t) * 0.065])], 0.009, '#aab4bf', { seg: 3, mat: MAT.wire, keep: true }); } }
  // somebody lost these
  g.gid++; { const c = [2.35, -0.19, 0.99], P = (x, z, d = 0) => [c[0] + x, c[1] - d, c[2] + z]; g.face([P(-0.3, 0), P(-0.36, -0.36, 0.06), P(-0.07, -0.4, 0.09), P(0, -0.24, 0.04), P(0.07, -0.4, 0.09), P(0.36, -0.34, 0.03), P(0.3, 0)], [0, -1, 0.1], hex3('#fff8ec'), { mat: MAT.dots }); g.box([c[0], c[1], c[2] - 0.02], [0.31, 0.02, 0.035], '#ff4d3d'); }
  // red barrels in the corners, tyres, a cactus that has seen things, the wreck of something
  for (const [x, y] of [[-7.7, -8.6], [7.8, 8.2], [7.2, 15.6], [-7.3, 15.9], [-6.6, 16.3]]) { g.lathe([[0, 0], [0.34, 0], [0.34, 0.95], [0, 0.95]], '#e0352b', { m: rot4(0, 0, 0, [x, y, 0]), seg: 12, mat: MAT.gloss }); for (const z of [0.3, 0.64]) g.lathe([[0.34, z - 0.03], [0.37, z], [0.34, z + 0.03]], '#ff6a4a', { m: rot4(0, 0, 0, [x, y, 0]), seg: 12 }); }
  for (const [x, y, n] of [[7.7, -7.9, 3], [-7.8, 7.4, 2], [-7.7, 14.2, 3]]) for (let k = 0; k < n; k++) g.lathe([[0.2, 0], [0.42, 0.02], [0.46, 0.13], [0.42, 0.24], [0.2, 0.26]], '#3a3440', { m: rot4(0, 0, 0, [x + (r() - 0.5) * 0.14, y, k * 0.26]), seg: 14 });
  const cactus = (x, y, s) => { const m = (p) => [x + p[0] * s, y + p[1] * s, p[2] * s]; g.blob([cap(0, m([0, 0, 0]), m([0, 0, 2.3]), 0.3 * s, 0.26 * s), cap(0, m([0, 0, 1.1]), m([0.75, 0, 1.2]), 0.17 * s), cap(0, m([0.75, 0, 1.2]), m([0.8, 0, 1.9]), 0.17 * s), cap(0, m([0, 0, 0.8]), m([-0.65, 0, 0.9]), 0.15 * s), cap(0, m([-0.65, 0, 0.9]), m([-0.7, 0, 1.5]), 0.15 * s)], '#3f9d5a', { cell: 0.11 * s, k: 0.1 * s }); };
  cactus(-14.5, 15.8, 1.4); cactus(15.5, 20, 1.8); cactus(-19, 27, 2.2); cactus(13.8, -4, 1.1);
  // umpire's chair
  const ux = -COURT.POST - 1.05; for (const [a, b] of [[-0.3, -0.3], [0.3, -0.3], [-0.3, 0.3], [0.3, 0.3]]) g.tube([[ux + a * 1.35, b * 1.35, 0], [ux + a, b, 1.9]], 0.045, '#8a5a34', { seg: 5 }); for (const z of [0.5, 1, 1.5]) g.box([ux, -0.36 - (1.9 - z) * 0.055, z], [0.32, 0.03, 0.035], '#c98b4e'); g.box([ux, 0, 1.93], [0.36, 0.36, 0.04], '#d9a05e'); g.box([ux - 0.36, 0, 2.3], [0.035, 0.36, 0.36], '#d9a05e');
  // a parasol made from a satellite dish
  g.tube([[ux - 0.42, 0.3, 1.9], [ux - 0.42, 0.3, 3.7]], 0.03, '#9aa3ad'); g.lathe([[1, 3.45], [0.6, 3.68], [0, 3.8]], '#ff5a3c', { m: rot4(0, 0, 0, [ux - 0.1, 0.15, 0]), seg: 10 }); g.lathe([[0, 3.77], [0.6, 3.65], [1, 3.43]], '#b5341f', { m: rot4(0, 0, 0, [ux - 0.1, 0.15, 0]), seg: 10 });
  return g.done();
}
// the umpire: has been dead for years, still fairer than the last one. Sits facing +x; bones: 0 body, 1 jaw and head
function umpire() {
  const g = new Geo(), b = '#f4ead2';
  g.blob([ell(0, [0, 0, 0.12], [0.17, 0.19, 0.1]), cap(0, [0, 0, 0.15], [-0.02, 0, 0.62], 0.045)], b, { cell: 0.05 }); for (let i = 0; i < 4; i++) g.lathe([[0.15 - Math.abs(i - 1) * 0.015, -0.022], [0.185 - Math.abs(i - 1) * 0.015, 0], [0.15 - Math.abs(i - 1) * 0.015, 0.022]], b, { m: rot4(0, 0, 0, [0.02, 0, 0.32 + i * 0.09]), seg: 10 });
  for (const s of [1, -1]) { g.tube([[0, 0.15 * s, 0.1], [0.42, 0.16 * s, 0.12], [0.45, 0.16 * s, -0.34]], 0.04, b); g.blob([ell(0, [0.52, 0.16 * s, -0.38], [0.13, 0.06, 0.05])], '#ff4d3d', { cell: 0.045 }); }
  g.tube([[0, -0.2, 0.6], [0.12, -0.34, 0.36], [0.36, -0.24, 0.55]], 0.03, b); g.tube([[0, 0.2, 0.6], [0.1, 0.3, 0.32], [0.34, 0.2, 0.18]], 0.03, b);
  g.lathe([[0.04, 0], [0.06, 0.16], [0.16, 0.42]], '#ffd23a', { m: mul4(rot4(0, 0, 0, [0.34, -0.24, 0.6]), rot4(-Math.PI / 2, -Math.PI / 2 + 0.1)), seg: 12 });
  g.blob([ell(1, [0.02, 0, 0.86], [0.18, 0.16, 0.17]), ell(1, [0.1, 0, 0.74], [0.11, 0.1, 0.09])], b, { cell: 0.045, k: 0.05 }); for (const s of [1, -1]) g.ball([0.165, 0.065 * s, 0.86], 0.05, INK, { seg: 7, rows: 5, bone: 1, mat: MAT.wire }); g.box([0.2, 0, 0.715], [0.012, 0.07, 0.018], INK, { bone: 1, mat: MAT.wire });
  g.lathe([[0.3, 0.98], [0.17, 1.0], [0.16, 1.14], [0, 1.16]], '#fff3dc', { m: rot4(0, 0, 0.12), seg: 14, bone: 1 }); g.lathe([[0, 0.97], [0.3, 0.975]].reverse(), '#d9c9a5', { m: rot4(0, 0, 0.12), seg: 14, bone: 1 }); g.lathe([[0.172, 1.01], [0.17, 1.05]], '#2f9fa8', { m: rot4(0, 0, 0.12), seg: 14, bone: 1 });
  return g.done();
}

// ---------- things that fly ----------
function crateMesh(A, kind) {
  const g = new Geo(), h = 0.42; g.box([0, 0, 0], [h, h * 0.8, h], '#d99a4e'); for (const s of [1, -1]) for (const t of [1, -1]) { g.box([s * h * 0.93, t * h * 0.8, 0], [0.06, 0.03, h + 0.02], '#a8652c'); g.box([0, t * h * 0.82, s * h * 0.93], [h + 0.02, 0.03, 0.06], '#a8652c'); }
  g.sign([0, -h * 0.84, 0], [h * 0.74, 0, 0], [0, 0, h * 0.74], A[kind]); g.sign([0, h * 0.84, 0], [-h * 0.74, 0, 0], [0, 0, h * 0.74], A[kind]); return g.done();
}
function chuteMesh() {
  const g = new Geo(), n = 10; for (let i = 0; i < n; i++) { const c = hex3(i % 2 ? '#fff3dc' : '#ff5a3c'), P = (r, z, k) => [Math.cos(k / n * TAU) * r, Math.sin(k / n * TAU) * r, z]; g.gid++; const ring = [[0.95, 1.5], [0.82, 1.85], [0.48, 2.12], [0, 2.22]]; for (let k = 0; k < 3; k++) { const [r0, z0] = ring[k], [r1, z1] = ring[k + 1], pts = [P(r0, z0, i), P(r0, z0, i + 1), P(r1, z1, i + 1), P(r1, z1, i)], nn = norm([Math.cos((i + 0.5) / n * TAU) * (z1 - z0), Math.sin((i + 0.5) / n * TAU) * (z1 - z0), r0 - r1]); g.face(pts, nn, c); g.face(pts.map((q) => add(q, nn, -0.03)).reverse(), nn.map((v) => -v), c.map((v) => v * 0.7)); } if (i % 2) g.tube([P(0.93, 1.5, i), [Math.cos(i / n * TAU) * 0.3, Math.sin(i / n * TAU) * 0.25, 0.4]], 0.011, '#fff3dc', { seg: 3, mat: MAT.wire }); }
  return g.done();
}
// what the dirty tricks bring along: a block of ice for the feet, a dustbin, and what was in it
function iceMesh() { const g = new Geo(), r = mulberry(11); for (let i = 0; i < 13; i++) { const a = i / 13 * TAU + r() * 0.3, d = 0.3 + r() * 0.42, h = 0.35 + r() * 0.75, w = 0.13 + r() * 0.12, lean = 0.12 + r() * 0.4; g.lathe([[w, -0.05], [w * 1.12, h * 0.55], [0, h]], pick(['#bff1fb', '#8fdcf2', '#e6fbff'], r), { seg: 5, mat: MAT.gloss, m: rot4(a, lean, r() * 6, [-Math.sin(a) * d, Math.cos(a) * d, 0]) }); } return g.done(); }
function binMesh() { const g = new Geo(); g.lathe([[0, 0], [0.42, 0], [0.56, 1.05], [0.62, 1.05], [0.62, 1.14], [0.5, 1.14], [0.4, 0.1], [0, 0.1]], '#5f8f4e', { seg: 14 }); for (const z of [0.3, 0.7]) g.lathe([[0.45 + z * 0.12, z - 0.04], [0.5 + z * 0.12, z], [0.45 + z * 0.12, z + 0.04]], '#4a743d', { seg: 14 }); for (const s of [1, -1]) g.tube([[0.55 * s, -0.12, 0.85], [0.72 * s, -0.12, 0.85], [0.72 * s, 0.12, 0.85], [0.55 * s, 0.12, 0.85]], 0.035, '#39434a', { seg: 5 }); return g.done(); }
const TRASH = {
  // a fish that was eaten a while ago
  fish(g) { g.tube([[0, 0, -0.3], [0, 0, 0.22]], 0.028, '#fff6e0', { seg: 5 }); for (let i = 0; i < 4; i++) g.tube([[-0.13 + i * 0.012, 0, -0.17 + i * 0.1], [0, 0, -0.13 + i * 0.1], [0.13 - i * 0.012, 0, -0.17 + i * 0.1]], 0.02, '#fff6e0', { seg: 4 }); g.ball([0, 0, 0.31], 0.13, '#fff6e0', { seg: 9, rows: 7, sq: [0.7, 0.6, 1] }); for (const s of [1, -1]) { g.ball([0.055 * s, -0.03, 0.33], 0.035, INK, { seg: 6, rows: 5, mat: MAT.wire }); g.tube([[0, 0, -0.29], [0.13 * s, 0, -0.42]], 0.035, '#fff6e0', { seg: 4 }); } },
  // a banana without the banana
  peel(g) { for (let i = 0; i < 4; i++) { const a = i / 4 * TAU + 0.4, c = Math.cos(a), s = Math.sin(a); g.tube([[0, 0, 0.16], [c * 0.12, s * 0.12, 0.15], [c * 0.25, s * 0.25, 0.02], [c * 0.31, s * 0.31, -0.13]], 0.062, i & 1 ? '#ffd93a' : '#f4c61e', { seg: 5 }); } g.tube([[0, 0, 0.13], [0.03, 0, 0.29]], 0.036, '#7a5a1e', { seg: 5 }); },
  can(g) { g.lathe([[0, -0.15], [0.12, -0.15], [0.12, 0.15], [0.1, 0.15], [0.1, 0], [0, 0]], '#c9d2d8', { seg: 10, mat: MAT.gloss }); g.lathe([[0.123, -0.09], [0.127, 0], [0.123, 0.09]], '#ff5a3c', { seg: 10 }); g.lathe([[0, 0], [0.115, 0], [0.115, 0.012], [0, 0.012]], '#dfe6ea', { seg: 10, m: rot4(0, 1.1, 0, [0, 0.1, 0.24]) }); },
  core(g) { g.lathe([[0, -0.15], [0.1, -0.13], [0.045, -0.02], [0.045, 0.03], [0.1, 0.13], [0, 0.16]], '#f3dca4', { seg: 9 }); g.lathe([[0.03, 0.12], [0.108, 0.125], [0.06, 0.17], [0, 0.165]], '#d8402f', { seg: 9 }); g.tube([[0, 0, 0.15], [0.03, 0, 0.25]], 0.014, '#5a3a22', { seg: 4 }); },
  leaf(g) { for (let i = 0; i < 5; i++) { const a = i / 5 * TAU, c = Math.cos(a), s = Math.sin(a); g.ball([c * 0.13, s * 0.13, 0.03 * Math.sin(i * 3)], 0.12, i & 1 ? '#8ccf4a' : '#6db83a', { seg: 8, rows: 5, sq: [1, 1, 0.3] }); } }
};
const trashMesh = (k) => { const g = new Geo(); TRASH[k](g); return g.done(); };
// the heap somebody stands in afterwards
function heapMesh() { const g = new Geo(), r = mulberry(4); for (let i = 0; i < 15; i++) { const a = r() * TAU, d = 0.25 + r() * 0.5; g.ball([Math.cos(a) * d, Math.sin(a) * d, 0.02], 0.13 + r() * 0.16, pick(['#7a5a2e', '#8f7a35', '#5f7a35', '#6b4a38', '#a08a4a'], r), { seg: 8, rows: 6, sq: [1.15, 1.15, 0.72] }); } return g.done(); }
const BALLS = {
  normal(g) { g.ball([0, 0, 0], 1, '#d8f23a', { seg: 16, rows: 10 }); for (const s of [1, -1]) g.tube(Array.from({ length: 13 }, (_, i) => { const a = lerp(-1.25, 1.25, i / 12), y = Math.sin(a) * 0.86, x = s * (0.42 + 0.3 * Math.sin(a) ** 2), z = Math.sqrt(Math.max(0, 1 - x * x - y * y)); return [x, y, z * 1.01]; }), 0.05, WHITE, { seg: 4, mat: MAT.wire }); },
  turbo(g) { g.ball([0, 0, 0], 1.05, '#ffe45c', { seg: 16, rows: 10, mat: MAT.glow }); },
  bomb(g) { g.ball([0, 0, 0], 1.35, '#2b2635', { seg: 18, rows: 12, mat: MAT.gloss }); g.lathe([[0.42, 1.2], [0.42, 1.55], [0, 1.55]], '#6b6577', { seg: 10 }); g.tube([[0, 0, 1.5], [0.1, 0, 1.9], [0.45, 0, 2.15]], 0.1, '#e8b265', { seg: 5 }); },
  drunk(g) { g.ball([0, 0, 0], 1.1, '#b06cf0', { seg: 16, rows: 10, mat: MAT.gloss }); for (const s of [1, -1]) { g.ball([0.38 * s, -0.88, 0.25], 0.3, '#ffffff', { seg: 8, rows: 6 }); g.ball([0.38 * s + 0.08, -1.1, 0.2 + 0.1 * s], 0.12, INK, { seg: 6, rows: 5, mat: MAT.wire }); } }
};
const ballMesh = (k) => { const g = new Geo(); BALLS[k](g); return g.done(); };

// ---------- the atlas: everything with letters or a picture on it ----------
function atlas() {
  const S = 1024, c = mkCanvas(S, S), x = c.getContext('2d'), A = { ads: [] }; x.textAlign = 'center'; x.textBaseline = 'middle';
  const put = (name, X, Y, W, H, draw) => { x.save(); x.beginPath(); x.rect(X, Y, W, H); x.clip(); x.translate(X, Y); draw(W, H); x.restore(); const q = [X / S, Y / S, W / S, H / S]; if (name === 'ad') A.ads.push(q); else A[name] = q; };
  const font = (px, f = 'Bangers') => { x.font = `${px}px ${f}, "Barlow Condensed", sans-serif`; }, text = (s, X, Y, px, fill, line = INK, w = 7, max) => { font(px); x.lineJoin = 'round'; x.lineWidth = w; if (line) { x.strokeStyle = line; x.strokeText(s, X, Y, max); } x.fillStyle = fill; x.fillText(s, X, Y, max); };
  const ad = (i, bg, a, b, fill) => put('ad', 8, 8 + i * 116, 496, 104, (W, H) => { x.fillStyle = bg; x.fillRect(0, 0, W, H); text(a, W / 2, 42, 62, fill, INK, 9, W - 24); font(26, '"Comic Neue"'); x.fillStyle = INK; x.fillText(b, W / 2, 86, W - 24); });
  ad(0, '#ffd23a', 'GLOW COLA', 'now with 3 % more glow', '#ffffff'); ad(1, '#19b5b0', "SANDY'S SAND", 'it is sand. we have a lot of it', '#fff3dc'); ad(2, '#ff5a3c', 'CAN O\' MEAT', 'do not ask which', '#ffe45c'); ad(3, '#8a5bd6', 'DR. ROTT, DENTIST', 'pays you per tooth', '#ffffff');
  put('stop', 8, 480, 248, 104, (W, H) => { x.fillStyle = '#e8322a'; x.fillRect(0, 0, W, H); text('STOP', W / 2, H / 2 + 6, 108, WHITE, null, 0, W - 8); });
  const icon = (name, i, bg, draw) => put(name, 8 + i * 168, 600, 160, 160, (W) => { x.fillStyle = bg; x.fillRect(0, 0, W, W); x.translate(W / 2, W / 2); x.lineWidth = 9; x.strokeStyle = INK; x.lineJoin = 'round'; draw(); });
  icon('turbo', 0, '#ff5a3c', () => { x.fillStyle = '#ffe45c'; x.beginPath(); x.moveTo(0, -62); x.bezierCurveTo(50, -20, 58, 20, 30, 52); x.bezierCurveTo(12, 66, -12, 66, -30, 52); x.bezierCurveTo(-58, 22, -44, -4, -20, -18); x.bezierCurveTo(-18, -2, -6, 0, -4, -8); x.bezierCurveTo(4, -28, -8, -44, 0, -62); x.fill(); x.stroke(); });
  icon('bomb', 1, '#ffd23a', () => { x.fillStyle = '#2b2635'; x.beginPath(); x.arc(-6, 14, 42, 0, 7); x.fill(); x.stroke(); x.beginPath(); x.moveTo(20, -22); x.quadraticCurveTo(34, -56, 54, -40); x.stroke(); x.fillStyle = '#ff5a1f'; x.beginPath(); x.arc(56, -42, 13, 0, 7); x.fill(); });
  icon('double', 2, '#19b5b0', () => { for (const [a, b] of [[-24, 14], [24, -12]]) { x.fillStyle = '#d8f23a'; x.beginPath(); x.arc(a, b, 34, 0, 7); x.fill(); x.stroke(); } });
  icon('drunk', 3, '#fff3dc', () => { x.rotate(0.35); x.fillStyle = '#b06cf0'; x.beginPath(); x.moveTo(-13, -62); x.lineTo(13, -62); x.lineTo(13, -26); x.quadraticCurveTo(34, -14, 32, 8); x.lineTo(32, 58); x.lineTo(-32, 58); x.lineTo(-32, 8); x.quadraticCurveTo(-34, -14, -13, -26); x.closePath(); x.fill(); x.stroke(); text('XXX', 0, 30, 34, WHITE, INK, 6); });
  A.canvas = c; return A;
}
