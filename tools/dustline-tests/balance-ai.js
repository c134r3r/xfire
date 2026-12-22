// Balance numbers, not a check: the campaign AI plays both sides, battles are
// auto-resolved, no browser needed. Who moves first alternates.
//   node balance-ai.js [campaigns] [maxTurns] [game directory]
const vm = require('vm'), fs = require('fs'), path = require('path');
const N = +process.argv[2] || 400, TURNS = +process.argv[3] || 80;
const DIR = path.resolve(process.argv[4] || path.join(__dirname, '../..'), 'dustline');
const stub = new Proxy(function () { return stub; }, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : stub), apply: () => stub });
const box = { window: stub, document: stub, localStorage: { getItem: () => null, setItem() {}, removeItem() {} }, Image: stub, devicePixelRatio: 1, console };
vm.createContext(box);
const SCRIPTS = ['../shared/util.js', '00-core.js', '02-campaign.js'].map((f) => path.join(DIR, f)).filter((f) => fs.existsSync(f));
vm.runInContext(SCRIPTS.map((f) => fs.readFileSync(f, 'utf8')).join('\n') + `
this.play = (seed, first, TURNS) => {
  Math.random = mulberry(seed);
  Camp.newGame('survivors', 'normal');
  const s = Camp.s, order = [first, other(first)];
  const act = (side) => {                       // one side's half of a round
    s.ai = side; s.player = other(side);
    Camp.startTurnFor(side);
    Camp.collect(side);
    for (let guard = 30; guard > 0 && !s.over; guard--) {
      const m = Camp.aiNextMove();
      if (!m) break;
      const it = Camp.intent(m.a, m.to);
      if (!it) { m.a.moved = true; continue; }
      if (it.kind === 'battle') { const r = Camp.simulate(m.a, it.other); Camp.applyBattle(m.a, it.other, r.att, r.def, r.winner); }
      else Camp.doMove(m.a, m.to);
    }
    if (!s.over) Camp.aiRecruit();
  };
  const start = {};
  for (const side of order) start[side] = Camp.income(side).inc;
  while (s.turn <= TURNS && !s.over) {
    for (const side of order) if (!s.over) act(side);
    if (!s.over) { s.turn++; Camp.events(); }
  }
  return { winner: s.over ? s.over.winner : null, turns: s.turn, start };
};`, box);
const res = [];
for (let i = 0; i < N; i++) res.push(box.play(5000 + i, i % 2 ? 'evolved' : 'survivors', TURNS));
const count = (w) => res.filter((r) => r.winner === w).length;
const ended = res.filter((r) => r.winner).map((r) => r.turns).sort((a, b) => a - b);
console.log('RESULT', JSON.stringify({ campaigns: N, survivors: count('survivors'), evolved: count('evolved'), open: count(null), median: ended[ended.length >> 1] ?? null, startIncome: res[0].start }));
