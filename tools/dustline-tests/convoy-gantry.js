// Every trailer top: a gantry kills a standing player and misses a ducking one.
const { suite } = require('./lib');
suite(async ({ ok, open }) => {
  const p = await open();
  const r = await p.evaluate(() => {
    const out = [];
    for (let trial = 0; trial < 2; trial++) for (let ci = 1; ci < 7; ci++) {
      Mini.start({ kind: 'convoy', fac: 'survivors', foe: 'evolved', lives: 3, title: 't', onEnd() {} }); game.mode = 'mini';
      Mini.enemies.forEach((e) => (e.alive = false)); Mini.nextGantry = 999;
      const c = Mini.cars[ci], P = Mini.p;
      P.x = c.x + 120; P.y = c.top; P.vy = 0; P.vx = 0; P.inv = 0; P.ground = true;
      Mini.update(0.016);   // settle onto the car
      Mini.hazards = [{ x: P.x, warn: 0, kind: 'gantry' }];
      Mini.keys = trial ? { KeyS: true } : {};
      Mini.update(0.001);
      out.push({ duck: !!trial, car: ci, top: Math.round(c.top), lives: Mini.lives });
    }
    return out;
  });
  for (const x of r) ok(`${x.duck ? 'ducking survives' : 'standing dies'} on car ${x.car}`, x.lives === (x.duck ? 3 : 2), { top: x.top, lives: x.lives });
});
