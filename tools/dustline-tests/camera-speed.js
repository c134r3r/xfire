// Keyboard scrolling covers the same distance per second at 30, 60 and 144 Hz.
const { suite } = require('./lib');
suite(async ({ ok, open, start }) => {
  const p = await open({ viewport: { width: 640, height: 400 } });
  await start(p);
  const r = await p.evaluate(() => {
    const s = Camp.s, a = s.armies.find((x) => x.side === s.player);
    promptBattle(a, { side: s.ai, r: 0, inf: 3, veh: 0, art: 0, id: 99 }, null); document.getElementById('bpFight').click();
    game.paused = true;   // freeze the simulation, drive the draws by hand
    const res = {};
    for (const hz of [30, 60, 144]) {
      Battle.cam.x = 0; Battle.cam.target = null; BattleView.camT = null; Battle.keys = { d: true }; Battle.mouse.in = false;
      let t = 100; const n = hz / 2;   // half a second
      BattleView.draw(ctx, W, H, t); Battle.cam.x = 0;
      for (let i = 0; i < n; i++) { t += 1 / hz; BattleView.draw(ctx, W, H, t); }
      res[hz] = Math.round(Battle.cam.x);
    }
    return { res, room: FW - BattleView.viewW };
  });
  const v = Object.values(r.res);
  ok('camera moves', Math.min(...v) > 100, r);
  ok('camera does not hit the map edge during the test', Math.max(...v) < r.room, r);
  ok('same speed at every frame rate', Math.max(...v) - Math.min(...v) <= 3, r.res);
});
