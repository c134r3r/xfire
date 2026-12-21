// Balance numbers, not a check: campaigns of a random player against the AI, all
// battles auto-resolved. A random player is no measure for a human.
//   node balance.js <survivors|evolved> <normal|hard> [campaigns] [maxTurns]
// Prints one JSON line.
const { suite } = require('./lib');
const [SIDE = 'survivors', DIFF = 'normal'] = process.argv.slice(2);
const N = +process.argv[4] || 10, TURNS = +process.argv[5] || 80;
suite(async ({ ok, open }) => {
  const p = await open();
  await p.evaluate(() => {
    const real = window.setTimeout.bind(window);
    window.setTimeout = (f) => real(f, 0);      // no waiting for animations
    MapView.busy = () => false; MapView.animate = () => {}; MapView.convoy = () => {}; MapView.draw = () => {};
    game.paused = false;
  });
  const out = [];
  for (let run = 0; run < N; run++) {
    out.push(await p.evaluate(async ({ SIDE, DIFF, TURNS, run }) => {
      Math.random = mulberry(1000 + run);       // same maps and dice for every side and build
      for (const [k, v] of [['fac', SIDE], ['diff', DIFF]]) document.querySelector(`input[name=${k}][value=${v}]`).checked = true;
      menu(); beginCampaign(true);
      const sleep = () => new Promise((r) => setTimeout(r, 0));
      const click = (id) => document.getElementById(id).click();
      const settle = async () => {
        for (let g = 0; g < 200 && (game.mode === 'prompt' || game.mode === 'battle' || game.mode === 'mini'); g++) {
          if (game.mode === 'prompt') click(document.getElementById('miniPrompt').classList.contains('hidden') ? 'bpAuto' : 'mpAuto');
          await sleep();
        }
      };
      const pick = (a) => a[(Math.random() * a.length) | 0];
      let turn = 0, probs = 0;
      for (; turn < TURNS && !Camp.s.over; turn++) {
        for (let n = 0; n < 8 && !Camp.s.over; n++) {
          const mine = Camp.s.armies.filter((a) => a.side === SIDE && !a.moved && armySize(a) > 0);
          if (!mine.length) break;
          const a = pick(mine); game.selArmy = a;
          if (Camp.raidTarget(a) >= 0 && Math.random() < 0.5) { promptRaid(); await settle(); continue; }
          clickRegion(pick(MapGeo.adj[a.r]), Math.random() < 0.5); await settle(); game.selArmy = null;
        }
        for (const t of TYPES) if (Math.random() < 0.7) document.querySelector(`.rbtn[data-type=${t}]`).click();
        if (Camp.s.over) break;
        const done = endTurn(); let g = 0;
        while (game.mode !== 'map' && game.mode !== 'over' && g++ < 4000) { if (game.mode === 'prompt') click('bpAuto'); await sleep(); }
        if (game.mode !== 'map' && game.mode !== 'over') { probs++; break; }
        await done;
      }
      return { winner: Camp.s.over ? Camp.s.over.winner : null, turns: Camp.s.turn, probs };
    }, { SIDE, DIFF, TURNS, run }));
  }
  const won = out.filter((r) => r.winner === SIDE).length, lost = out.filter((r) => r.winner && r.winner !== SIDE).length;
  const ended = out.filter((r) => r.winner).map((r) => r.turns).sort((a, b) => a - b);
  const mid = ended.length ? (ended[(ended.length - 1) >> 1] + ended[ended.length >> 1]) / 2 : null;
  console.log('RESULT', JSON.stringify({ side: SIDE, diff: DIFF, campaigns: N, won, lost, open: N - won - lost, median: mid, min: ended[0] ?? null, max: ended[ended.length - 1] ?? null, stuck: out.reduce((s, r) => s + r.probs, 0) }));
  ok('every turn ran through', out.every((r) => !r.probs));
});
