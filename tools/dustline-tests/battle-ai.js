'use strict';
// Enemy AI orders in the field battle: a squad with losses must not wander to
// an edge, guns stop once in reach, shot-up raiders stop chasing.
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
    return out;
  });
  // the player formation spans y 164..476; the enemy heads for one of those men, never for an edge (26 / 626)
  for (const k of ['top', 'bottom']) ok(`infantry with only the ${k} places left stays off the edges`, r[k].y > 120 && r[k].y < 520 && r[k].gap > 100, r[k]);
  ok('guns halt soon after they have the reach', r.gunGap > 1000, r.gunGap);
  ok('shot-up raiders fall back home', r.raiderOff < 60, r.raiderOff);
});
