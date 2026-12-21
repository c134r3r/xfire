// Both minigames from the map to the result. Lives are padded so that a slow
// machine cannot lose the run before the test reaches the goal.
const { suite } = require('./lib');
suite(async ({ ok, open, start }) => {
  const p = await open({ viewport: { width: 1440, height: 860 }, scale: 2, store: { 'dustline.coachMap': 'true' } });
  await start(p);
  ok('border chains built', await p.evaluate(() => MapView.borders.length > 0));
  const play = async (jumps, pause) => {
    await p.keyboard.down('KeyD'); await p.keyboard.down('KeyF');
    for (let i = 0; i < jumps; i++) { await p.keyboard.press('KeyW'); await p.waitForTimeout(pause); }   // playing, not waiting for a result
    await p.keyboard.up('KeyD'); await p.keyboard.up('KeyF');
  };
  const waitFor = (fn) => p.waitForFunction(fn, null, { timeout: 60000 }).then(() => true, () => false);

  // convoy raid: put a player army next to an enemy pipeline
  const raid = await p.evaluate(() => {
    const s = Camp.s, pipe = [...Camp.pipeRegions(s.ai)], a = s.armies.find((x) => x.side === s.player);
    a.r = MapGeo.adj[pipe[pipe.length - 1]].find((r) => !Camp.armyAt(r)) ?? pipe[0]; a.moved = false;
    game.selArmy = a; refreshSide();
    return { target: Camp.raidTarget(a), button: !document.getElementById('raidBtn').classList.contains('hidden'), oil: s.oil[s.player] };
  });
  ok('raid offered next to a pipeline', raid.target >= 0 && raid.button, raid);
  await p.click('#raidBtn');
  await p.click('#mpGo');
  ok('convoy minigame starts', await waitFor(() => game.mode === 'mini' && Mini.kind === 'convoy'));
  const x0 = await p.evaluate(() => { Mini.lives = 99; window.far = Mini.p.x; window.sampler = setInterval(() => { far = Math.max(far, Mini.p.x); }, 20); return Mini.p.x; });
  await play(6, 500);
  const run = await p.evaluate(() => { clearInterval(sampler); return { far, end: Mini.p.x, deaths: 99 - Mini.lives }; });
  ok('the player runs along the convoy', run.far > x0 + 50, { x0, ...run });
  console.log('     run', JSON.stringify(run));
  await p.evaluate(() => Mini.finish(true, 'CONVOY STOPPED'));
  ok('raid returns to the map', await waitFor(() => game.mode === 'map'));
  const after = await p.evaluate(() => ({ msg: Camp.s.log[0].msg, oil: Camp.s.oil[Camp.s.player] }));
  ok('raid pays oil', /Convoy raided/.test(after.msg) && after.oil > raid.oil, after);

  // bunker assault on an empty enemy town
  const town = await p.evaluate(() => {
    const s = Camp.s, t = RDEF.findIndex((d, i) => d.type === 'town' && !Camp.armyAt(i));
    s.regions[t].owner = s.ai; MapView.ownKey = '';
    const a = s.armies.find((x) => x.side === s.player);
    a.r = MapGeo.adj[t].find((r) => !Camp.armyAt(r)) ?? MapGeo.adj[t][0]; a.moved = false; a.inf = 6;
    game.selArmy = a; clickRegion(t, false);
    return t;
  });
  await p.click('#mpGo');
  ok('bunker minigame starts', await waitFor(() => game.mode === 'mini' && Mini.kind === 'bunker'));
  await p.evaluate(() => { Mini.lives = 99; });
  await play(5, 450);
  await p.evaluate(() => { Mini.p.dead = 0; Mini.p.inv = 9; Mini.p.x = 2105; Mini.p.y = Mini.road; Mini.p.vy = 0; Mini.cam = 1700; Mini.bullets = []; Mini.enemies.forEach((e) => (e.alive = false)); });
  await p.keyboard.down('KeyE');
  ok('holding E plants the charge', await waitFor(() => Mini.done));
  await p.keyboard.up('KeyE');
  ok('assault returns to the map', await waitFor(() => game.mode === 'map'));
  const res = await p.evaluate((t) => ({ owner: Camp.s.regions[t].owner, player: Camp.s.player, msg: Camp.s.log[0].msg }), town);
  ok('the town is taken', res.owner === res.player, res);
});
