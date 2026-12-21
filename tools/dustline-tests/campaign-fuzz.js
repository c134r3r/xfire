// Random play through the real clicks, checking the campaign rules after every action.
//   node campaign-fuzz.js [campaigns] [turns]
const { suite } = require('./lib');
const SEEDS = +process.argv[2] || 3, TURNS = +process.argv[3] || 25;
suite(async ({ ok, open, start }) => {
  for (let run = 0; run < SEEDS; run++) {
    const p = await open();
    await start(p);
    const res = await p.evaluate(async (TURNS) => {
      const probs = [], note = (m) => { if (probs.length < 12) probs.push(`T${Camp.s.turn} ${m}`); };
      const inv = (ctx) => {
        const s = Camp.s, seen = new Map();
        for (const a of s.armies) {
          if (seen.has(a.r)) note(`${ctx}: two armies in ${RDEF[a.r].name} (${seen.get(a.r).side}/${a.side})`); seen.set(a.r, a);
          for (const t of TYPES) if (!Number.isInteger(a[t]) || a[t] < 0 || a[t] > ARMY_MAX[t]) note(`${ctx}: bad ${t}=${a[t]} side ${a.side}`);
          if (armySize(a) === 0) note(`${ctx}: empty army`);
          if (a._skip !== undefined) note(`${ctx}: _skip leaked`);
        }
        for (const k of ['survivors', 'evolved']) if (!Number.isFinite(s.oil[k]) || s.oil[k] < 0) note(`${ctx}: oil ${k}=${s.oil[k]}`);
        if (JSON.stringify(s).includes('null,null')) note(`${ctx}: save json oddity`);
      };
      const clickBtn = (id) => document.getElementById(id).click();
      const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
      const settle = async () => {
        let g = 0;
        while ((game.mode === 'prompt' || game.mode === 'battle' || game.mode === 'mini') && g++ < 200) {
          if (game.mode === 'prompt') {
            const mini = !document.getElementById('miniPrompt').classList.contains('hidden'), r = Math.random();
            if (mini) clickBtn(r < 0.25 ? 'mpCancel' : 'mpAuto'); else clickBtn(r < 0.15 ? 'bpCancel' : 'bpAuto');
          }
          await sleep(20);
        }
        if (game.mode !== 'map' && game.mode !== 'over') note(`stuck in mode ${game.mode}`);
      };
      const pick = (a) => a[(Math.random() * a.length) | 0];
      for (let turn = 0; turn < TURNS && !Camp.s.over; turn++) {
        for (let n = 0; n < 8; n++) {
          const mine = Camp.s.armies.filter((a) => a.side === Camp.s.player && !a.moved && armySize(a) > 0);
          if (!mine.length) break;
          const a = pick(mine); game.selArmy = a;
          if (Camp.raidTarget(a) >= 0 && Math.random() < 0.5) { promptRaid(); await settle(); inv('raid'); continue; }
          clickRegion(pick(MapGeo.adj[a.r]), Math.random() < 0.5); await settle(); game.selArmy = null; inv('move');
          if (game.mode === 'over') break;
        }
        for (const t of TYPES) if (Math.random() < 0.7) document.querySelector(`.rbtn[data-type=${t}]`).click();
        inv('recruit');
        if (Camp.s.over) break;
        const turnDone = endTurn(); let g = 0;
        while (game.mode !== 'map' && game.mode !== 'over' && g++ < 4000) { if (game.mode === 'prompt') clickBtn('bpAuto'); await sleep(15); }
        if (game.mode !== 'map' && game.mode !== 'over') { note(`enemy turn stuck in mode ${game.mode}`); break; }
        await turnDone; inv('endturn');
      }
      return { turn: Camp.s.turn, over: Camp.s.over, probs, mode: game.mode, armies: Camp.s.armies.length };
    }, TURNS);
    ok(`campaign ${run + 1} keeps the rules`, res.probs.length === 0, res);
    await p.close();
  }
});
