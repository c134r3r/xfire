// A purposeful player: march on the enemy capital, recruit everything, auto-resolve.
//   node campaign-long.js [turns]
const { suite } = require('./lib');
const TURNS = +process.argv[2] || 25;
suite(async ({ ok, open, start }) => {
  const p = await open({ viewport: { width: 800, height: 500 } });
  await start(p);
  for (let t = 0; t < TURNS; t++) {
    const before = await p.evaluate(() => {
      const s = Camp.s;
      for (const a of s.armies.filter((x) => x.side === s.player && !x.moved)) {
        const cap = Camp.capital(s.ai);
        const o = MapGeo.adj[a.r].map((to) => ({ to, it: Camp.intent(a, to) })).filter((o) => o.it && o.it.kind !== 'battle' && o.it.kind !== 'merge');
        o.sort((x, y) => MapGeo.dists[x.to][cap] - MapGeo.dists[y.to][cap]);
        if (o[0]) Camp.doMove(a, o[0].to);
      }
      for (const k of ['inf', 'veh', 'art']) for (let i = 0; i < 20 && Camp.recruit(s.player, k); i++);
      endTurn();
      return s.turn;
    });
    // answer the enemy's attacks until it is our move again
    const state = await p.evaluate(async () => {
      for (let k = 0; k < 4000; k++) {
        if (game.mode === 'prompt') document.getElementById('bpAuto').click();
        if (game.mode === 'map' || game.mode === 'over') break;
        await new Promise((r) => setTimeout(r, 15));
      }
      const s = Camp.s;
      return { mode: game.mode, turn: s.turn, oil: s.oil, armies: s.armies.length, doubled: s.armies.length - new Set(s.armies.map((a) => a.r)).size, own: s.regions.map((r) => (r.owner || '-')[0]).join('') };
    });
    const fine = (state.mode === 'over' || (state.mode === 'map' && state.turn === before + 1)) && state.doubled === 0 && Object.values(state.oil).every((v) => v >= 0);
    ok(`turn ${before}`, fine, state);
    if (!fine || state.mode === 'over') break;
  }
});
