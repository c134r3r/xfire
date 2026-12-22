'use strict';
// Enemy AI in the field battle: a squad with losses must not wander to an edge,
// guns stop once in reach and spare their own, shot-up raiders fall back, sound
// raiders flank, riflemen use cover.
const { suite } = require('./lib.js');
suite(async ({ ok, open, start }) => {
  const page = await open(); await start(page);
  const r = await page.evaluate(() => {
    // nobody shoots, no rocks: only the movement orders are under test
    const setup = (right) => {
      Battle.start({ left: { fac: 'survivors', inf: 7, veh: 0, art: 0 }, right: { fac: 'evolved', inf: 0, veh: 0, art: 0, ...right }, river: false, region: 'test', attacker: 'L', onEnd() {} });
      Battle.rocks = []; Battle.aiVolley = 1e9;
      for (const u of Battle.units) u.cd = 1e9;
    };
    const run = (secs) => { for (let i = 0; i < secs * 60; i++) Battle.update(1 / 60); };
    const mean = (side, type, k) => { const a = Battle.alive(side, type); return a.reduce((n, u) => n + u[k], 0) / a.length; };
    const inf = (keep) => {
      setup({ inf: 7 });
      for (const u of Battle.groups.R.inf.units) if (!keep(u)) u.alive = false;
      const y0 = mean('R', 'inf', 'y');
      run(40);
      return { y0: Math.round(y0), y: Math.round(mean('R', 'inf', 'y')), gap: Math.round(mean('R', 'inf', 'x') - mean('L', 'inf', 'x')) };
    };
    const out = { top: inf((u) => u.oy < 0), bottom: inf((u) => u.oy > 0) };
    setup({ art: 2 });
    run(40);
    out.gunGap = Math.round(Math.min(...Battle.alive('R', 'art').map((g) => Math.min(...Battle.alive('L').map((v) => Math.hypot(g.x - v.x, g.y - v.y))))));
    setup({ veh: 2 });
    run(6);
    for (const u of Battle.groups.R.veh.units) u.hp = u.max * 0.2;
    run(20);
    out.raiderOff = Math.round(Math.abs(mean('R', 'veh', 'x') - Battle.groups.R.veh.home.x));
    // one boulder in rifle range: two men step behind it, away from the player
    setup({ inf: 5 });
    for (const [g, x] of [[Battle.groups.L.inf, 900], [Battle.groups.R.inf, 1100]]) { g.tx = x; for (const u of g.units) u.x = x; }
    Battle.rocks = [{ x: 1085, y: 320, r: 34, seed: 1 }];
    run(8);
    out.cover = Battle.alive('R', 'inf').filter((u) => u.cover && u.x > 1085 && Battle.inCover(u)).length;
    // raiders start behind their line with the player's guns beyond the enemy rifles: they go round
    Camp.s.diff = 'hard';
    Battle.start({ left: { fac: 'survivors', inf: 7, veh: 0, art: 2 }, right: { fac: 'evolved', inf: 7, veh: 2, art: 0 }, river: false, region: 'test', attacker: 'L', onEnd() {} });
    Battle.rocks = []; Battle.aiVolley = 1e9;
    for (const u of Battle.units) { u.cd = 1e9; u.hp = u.max = 1e6; }
    let widest = 0;
    for (let i = 0; i < 25 * 60; i++) { Battle.update(1 / 60); widest = Math.max(widest, Math.abs(mean('R', 'veh', 'y') - 320)); }
    out.flank = Math.round(widest);
    out.atGuns = Math.round(Math.min(...Battle.alive('R', 'veh').map((v) => Math.min(...Battle.alive('L', 'art').map((g) => Math.hypot(v.x - g.x, v.y - g.y))))));
    Camp.s.diff = 'normal';
    // a target in the middle of the gunner's own men is left alone
    setup({ art: 1, inf: 3 });
    const foes = Battle.alive('L'), mate = Battle.alive('R', 'inf')[0];
    for (const u of foes) Object.assign(u, { x: 800, y: 320 });
    Object.assign(mate, { x: 820, y: 320 });
    out.ownFire = Battle.gunTarget(foes) === null;
    Object.assign(mate, { x: 1500 });
    out.clearShot = Battle.gunTarget(foes) !== null;
    return out;
  });
  // the player formation spans y 164..476; the enemy heads for one of those men, never for an edge (26 / 626)
  for (const k of ['top', 'bottom']) ok(`infantry with only the ${k} places left stays off the edges`, r[k].y > 120 && r[k].y < 520 && r[k].gap > 100, r[k]);
  ok('guns halt soon after they have the reach', r.gunGap > 1000, r.gunGap);
  ok('shot-up raiders fall back home', r.raiderOff < 60, r.raiderOff);
  ok('riflemen take cover behind a boulder', r.cover >= 1, r.cover);
  ok('raiders swing wide of the rifle line', r.flank > 150, r.flank);
  ok('and reach the guns', r.atGuns < 120, r.atGuns);
  ok('guns do not shell their own men', r.ownFire && r.clearShot, r);
});
