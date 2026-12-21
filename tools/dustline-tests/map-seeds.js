// A second campaign gets its own borders, not the cached ones of the first.
const { suite } = require('./lib');
suite(async ({ ok, open }) => {
  const p = await open({ store: { 'dustline.coachMap': 'true' } });
  const r = await p.evaluate(() => {
    const sig = (ch) => ch.length + ':' + Math.round(ch.reduce((s, c) => s + c.pts[0][0] * 7 + c.pts[0][1] * 13, 0));
    beginCampaign(true); MapView.buildOwnership();
    const first = sig(MapView.borders), seedA = Camp.s.seed;
    menu(); beginCampaign(true); MapView.buildOwnership();
    const used = sig(MapView.borders), seedB = Camp.s.seed, saved = MapView.borders;
    MapView.buildBorders(); const fresh = sig(MapView.borders); MapView.borders = saved;
    return { seedA, seedB, first, used, fresh };
  });
  ok('the two campaigns have different seeds', r.seedA !== r.seedB, r);
  ok('borders belong to the current seed', r.used === r.fresh, r);
  const bad = await p.evaluate(() => {
    const out = [];
    for (let i = 0; i < 20; i++) {
      Camp.newGame(i % 2 ? 'evolved' : 'survivors', 'normal');
      const a = Camp.income('survivors').inc, b = Camp.income('evolved').inc;
      if (a !== b || a === 0) out.push({ seed: Camp.s.seed, survivors: a, evolved: b });
    }
    return out;
  });
  ok('both sides start with the same income', bad.length === 0, bad.slice(0, 3));
});
