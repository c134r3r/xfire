'use strict';
// ============================================================
// LONGSHOT - the bullet
// A real projectile: it takes time, falls, and drifts with the wind. There is
// no drag, so the path has a closed form and the marks in the scope can be
// derived from it instead of being drawn by eye:
//
//   p(t) = muzzle + bore * V * t + 1/2 * a * t^2      a = (wind push, 0, -G)
//   drop below the bore line at range R:  G * cos(pitch) * R / (2 V^2)   [radians]
//
// The rifle is zeroed at ZERO: there the bullet lands on the crosshair. Beyond
// it the player lines the mark of the measured range up with the target.
// ============================================================
const Bal = {
  V: 520,                 // muzzle speed: slow for a rifle, so that range matters inside 650 m
  G: 9.81,
  ZERO: 200,
  WIND_PUSH: 0.28,        // sideways acceleration per m/s of wind
  MAX_T: 2.6,
  marks: [300, 400, 500, 600],
  // how far (radians) the bullet lands under the crosshair at range R
  hold(R, pitch) { return this.G * Math.cos(pitch) * (R - this.ZERO) / (2 * this.V * this.V); },
  // sideways drift in radians at range R, positive to the right
  drift(R, wind) { return wind * this.WIND_PUSH * R / (2 * this.V * this.V); },
  time(R) { return R / this.V; },
  fire(eye, yaw, pitch, wind) {
    const up = this.G * Math.cos(pitch) * this.ZERO / (2 * this.V * this.V);
    const d = dirOf(yaw, pitch + up);
    return { o: eye.slice(), v: [d[0] * this.V, d[1] * this.V, d[2] * this.V], ax: wind * this.WIND_PUSH, bal: this, t: 0, p: eye.slice(), q: eye.slice(), dir: d };
  },
  at(b, t) { return [b.o[0] + b.v[0] * t + b.ax * t * t / 2, b.o[1] + b.v[1] * t, b.o[2] + b.v[2] * t - this.G * t * t / 2]; },
  // where to aim to hit a point that moves with velocity vel: the aim help on phones and the tests use it
  solve(eye, target, vel, wind) {
    let t = len(sub(target, eye)) / this.V, a = [0, 0];
    for (let i = 0; i < 6; i++) {
      const p = add(target, vel, t), R = len(sub(p, eye));
      const q = [p[0] - wind * this.WIND_PUSH * t * t / 2, p[1], p[2] + this.G * t * t / 2];
      a = anglesOf(sub(q, eye)); t = len(sub(q, eye)) / this.V;
      a[1] -= this.G * Math.cos(a[1]) * this.ZERO / (2 * this.V * this.V); a[2] = R;
    }
    return a;
  }
};
// The other weapons fly by the same formula with numbers of their own. The rocket's motor carries part of its
// weight, so it falls less than its speed would suggest; the marks in its sight come from here too.
const BalRocket = Object.assign(Object.create(Bal), { V: 170, G: 4.6, ZERO: 100, WIND_PUSH: 0.5, MAX_T: 5, marks: [200, 300, 400, 500, 600] });
const BalGun = Object.assign(Object.create(Bal), { V: 480, ZERO: 90, MAX_T: 0.95, marks: [] });
