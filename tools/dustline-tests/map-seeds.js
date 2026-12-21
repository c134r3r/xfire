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
});
