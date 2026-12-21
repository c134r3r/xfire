// Battle timers run on game time: they stop while paused and die with the battle.
const { suite } = require('./lib');
suite(async ({ ok, open, start }) => {
  const p = await open({ viewport: { width: 640, height: 400 } });
  await start(p);
  const a = await p.evaluate(() => {
    const s = Camp.s, army = s.armies.find((x) => x.side === s.player);
    promptBattle(army, { side: s.ai, r: 0, inf: 6, veh: 0, art: 2, id: 99 }, null); document.getElementById('bpFight').click();
    game.paused = true;
    const B = Battle, guns = B.units.filter((u) => u.side === 'L' && u.type === 'art'), tgt = B.units.find((u) => u.side === 'R');
    guns.forEach((u) => { u.cd = 0; u.x = tgt.x - 700; u.y = tgt.y; });
    B.fireArt(tgt.x, tgt.y);
    return { queued: B.timers.length, shells: B.shells.length };
  });
  ok('the second gun fires on a timer', a.queued === 1, a);
  await new Promise((r) => setTimeout(r, 500));   // wall-clock time while paused
  const b = await p.evaluate(() => Battle.shells.length);
  ok('nothing fires while paused', b === a.shells, { before: a.shells, after: b });
  const c = await p.evaluate(() => {
    const B = Battle;
    for (let i = 0; i < 20; i++) B.update(1 / 60);
    return { shells: B.shells.length, left: B.timers.length };
  });
  ok('the timer fires after 20 ticks', c.shells === a.shells + 1 && c.left === 0, c);
  const d = await p.evaluate(() => {
    const B = Battle; let called = 0;
    B.info.onEnd = () => { called++; };
    B.finish('L', 'won');
    for (let i = 0; i < 60; i++) B.update(1 / 60);
    const early = called;
    for (let i = 0; i < 120; i++) B.update(1 / 60);
    return { early, late: called };
  });
  ok('no hand-over after 1 s', d.early === 0, d);
  ok('hand-over once after 3 s', d.late === 1, d);
});
