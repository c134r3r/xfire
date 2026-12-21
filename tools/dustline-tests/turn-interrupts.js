// Interrupted turns: no ghost armies, nothing acts after quitting to the menu.
const { suite } = require('./lib');
suite(async ({ ok, open, start, frames }) => {
  const p = await open({ store: { 'dustline.coachBattles': '9' } });
  await start(p);
  // a lost split attack must not leave a ghost army behind
  const lost = await p.evaluate(() => {
    const s = Camp.s, a = s.armies.find((x) => x.side === s.player), nb = MapGeo.adj[a.r][0];
    s.armies = s.armies.filter((x) => x === a || x.r !== nb);
    const e = Camp.addArmy(s.ai, nb, 9, 3, 1), mover = Camp.splitOff(a);
    Camp.applyBattle(mover, e, { inf: 1, veh: 0, art: 0 }, { inf: 5, veh: 2, art: 1 }, s.ai);
    return s.armies.filter((x) => x.r === a.r).length;
  });
  ok('lost split attack leaves one army', lost === 1, lost);
  // a split move that merges and overflows must not leave a ghost either
  const merged = await p.evaluate(() => {
    const s = Camp.s; s.armies = s.armies.filter((x) => x.side === s.player);
    const a = s.armies[0]; a.inf = 10; a.moved = false;
    const nb = MapGeo.adj[a.r][0];
    s.armies = s.armies.filter((x) => x === a); s.regions[nb].owner = s.player; Camp.addArmy(s.player, nb, 14, 0, 0);
    const m = Camp.splitOff(a); game.selArmy = a; Camp.doMove(m, nb);
    return s.armies.filter((x) => x.r === a.r).length;
  });
  ok('merge overflow leaves one army at the start region', merged === 1, merged);

  const p2 = await open({ store: {} });
  await start(p2);
  // quitting during the enemy turn
  const c = await p2.evaluate(async () => {
    const turn = endTurn();
    await new Promise((r) => setTimeout(r, 200));
    const during = game.mode;
    setPaused(true); document.getElementById('quitBtn').click();
    await turn;   // the abandoned turn has run to its end
    const hidden = (id) => document.getElementById(id).classList.contains('hidden');
    return { during, after: game.mode, phase: !hidden('phase'), menu: !hidden('menuScreen'), side: !hidden('side') };
  });
  ok('quit was pressed during the enemy turn', c.during === 'ai', c);
  ok('quit during the enemy turn lands in the menu and stays there', c.after === 'menu' && !c.phase && c.menu && !c.side, c);

  // quitting between the end of a battle and its hand-over
  await p2.evaluate(() => { localStorage.removeItem('dustline.save'); document.getElementById('newBtn').click(); });
  await p2.waitForFunction(() => game.mode === 'map');
  await p2.evaluate(() => {
    const s = Camp.s, a = s.armies.find((x) => x.side === s.player);
    promptBattle(a, { side: s.ai, r: RDEF.findIndex((d) => d.river), inf: 2, veh: 0, art: 0, id: 99 }, null);
    document.getElementById('bpFight').click();
  });
  await p2.waitForFunction(() => game.mode === 'battle');
  await p2.evaluate(() => Battle.finish('L', 'won'));
  await frames(p2, 2);
  const t0 = await p2.evaluate(() => { setPaused(true); document.getElementById('quitBtn').click(); return game.time; });
  // the hand-over would fire after 2.6 s of game time: let that much pass
  await p2.waitForFunction((t) => game.time > t + 3, t0, { timeout: 60000 });
  const d = await p2.evaluate(() => game.mode);
  ok('quit after a battle ended stays in the menu', d === 'menu', d);

  // the coach must not appear over a minigame when the mouse moves
  await p2.evaluate(() => { localStorage.removeItem('dustline.save'); localStorage.removeItem('dustline.coachMap'); document.getElementById('newBtn').click(); });
  await p2.waitForFunction(() => game.mode === 'map');
  await p2.evaluate(() => { const s = Camp.s; document.getElementById('coach').classList.add('hidden'); Mini.start({ kind: 'convoy', fac: s.player, foe: s.ai, lives: 3, title: 'x', onEnd() {} }); game.mode = 'mini'; });
  await p2.mouse.move(300, 300); await p2.mouse.move(420, 380);
  await frames(p2, 2);
  const e = await p2.evaluate(() => !document.getElementById('coach').classList.contains('hidden'));
  ok('no coach over the minigame', !e, e);
});
