'use strict';
// BAXHAND's rules played by themselves, without browser and picture: every mutant against
// every other one at the same level, then the levels against each other.
//   node tools/collection-tests/baxhand-balance.js [matches per pairing, default 40] [one part only: 0, 1, 2 or levels]
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const os = require('os');
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');
const ROOT = process.env.ROOT || path.resolve(__dirname, '../..');
const FILES = ['shared/util.js', 'baxhand/00-core.js', 'baxhand/01-data.js', 'baxhand/02-ball.js', 'baxhand/03-match.js', 'baxhand/04-ai.js'];

function load() {
  const ctx = vm.createContext({ console });
  vm.runInContext(FILES.map((f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/^'use strict';/, '')).join('\n;\n') + '\n;this.X = { Game, MUTANTS, ORDER, LEVELS, KINDS, Flight, makeBall, COURT, TICK };', ctx);
  return ctx.X;
}

// one match; returns the winner and what happened in it
function play(X, who, brains, seed, need = 2) {
  const G = X.Game, why = {}, n = { rallies: 0, hits: 0, turbo: 0, open: 0, special: 0, by: {} }; G.listeners = {};
  G.on('point', (w, y) => { why[y] = (why[y] || 0) + 1; }); G.on('hit', (P, b, h) => { n.hits++; if (h.serve) n.rallies++; if (h.turbo) n.turbo++; }); G.on('open', () => n.open++); let sp = null; G.on('special', (P, b, w) => { n.special++; const q = n.by[w] = n.by[w] || [0, 0]; q[0]++; sp = [w, P.id, G.points]; }); G.on('point', (w) => { if (sp) { if (w === sp[1]) n.by[sp[0]][1]++; sp = null; } });
  G.start({ who, brains, need, seed }); let t = 0; while (G.phase !== 'over' && t < 60 * 60 * 20) { G.tick(); t++; }
  return { winner: G.winner, secs: t * X.TICK, why, n, stats: JSON.parse(JSON.stringify(G.stats)), stuck: G.phase !== 'over' };
}
module.exports = { load, play };

// jobs: [[a, b], [level, level], seed], spread over the processors
function many(jobs) {
  const T = Math.min(4, os.cpus().length), out = new Array(jobs.length);
  return Promise.all(Array.from({ length: T }, (_, k) => new Promise((done, fail) => {
    const w = new Worker(__filename, { workerData: jobs.map((j, i) => [i, j]).filter(([i]) => i % T === k) });
    w.on('message', (m) => { for (const [i, r] of m) out[i] = r; done(); }); w.on('error', fail);
  }))).then(() => out);
}

if (!isMainThread) {
  const X = load(); parentPort.postMessage(workerData.map(([i, j]) => [i, play(X, ...j)]));
} else if (require.main === module) (async () => {
  const X = load(), N = +process.argv[2] || 40, ONLY = process.argv[3]; let bad = 0;
  const ok = (name, cond, info) => { console.log(cond ? 'ok  ' : 'FAIL', name, info === undefined ? '' : JSON.stringify(info)); if (!cond) bad++; };
  for (let lv = 0; lv < 3; lv++) {
    if (ONLY && +ONLY !== lv) continue;
    const jobs = [], tag = [];
    X.ORDER.forEach((a, i) => X.ORDER.forEach((b, j) => { if (j > i) for (let k = 0; k < N; k++) { const swap = k % 2; jobs.push([swap ? [b, a] : [a, b], [lv, lv], 1000 * i + 100 * j + k + 7 * lv]); tag.push([a, b, swap ? 1 : 0]); } }));
    const res = await many(jobs), won = {}, all = {}, why = {}, pair = {}, sum = (f) => res.reduce((s, r) => s + f(r), 0); let points = 0;
    res.forEach((r, i) => { const [a, b, me] = tag[i], aWon = r.winner === me, k = a + '-' + b; won[aWon ? a : b] = (won[aWon ? a : b] || 0) + 1; for (const m of [a, b]) all[m] = (all[m] || 0) + 1; pair[k] = (pair[k] || 0) + (aWon ? 100 / N : 0); for (const y in r.why) { why[y] = (why[y] || 0) + r.why[y]; points += r.why[y]; } });
    const rate = Object.fromEntries(X.ORDER.map((k) => [k, Math.round((won[k] || 0) / all[k] * 100)])), per = (f) => (sum(f) / res.length).toFixed(1);
    const by = (L) => { const q = {}; for (const r of L) for (const k in r.n.by) { q[k] = q[k] || [0, 0]; q[k][0] += r.n.by[k][0]; q[k][1] += r.n.by[k][1]; } return Object.entries(q).map(([k, [a, b]]) => `${k} ${Math.round(b / a * 100)}%`).join(', '); };
    console.log(`\n${X.LEVELS[lv].name}: ${per((r) => r.secs)} s a match, ${(sum((r) => r.n.hits) / sum((r) => r.n.rallies)).toFixed(1)} hits a point, turbo ${per((r) => r.n.turbo)}, crates ${per((r) => r.n.open)}, specials ${per((r) => r.n.special)} a match; points by`, Object.entries(why).map(([k, v]) => `${k} ${Math.round(v / points * 100)}%`).join(', '), '|', Object.entries(pair).map(([k, v]) => k + ' ' + Math.round(v)).join(', '), '| wins the point it was used in:', by(res));
    ok(`${X.LEVELS[lv].name}: every match ends`, res.every((r) => !r.stuck));
    ok(`${X.LEVELS[lv].name}: nobody wins under 35 or over 65 %`, Object.values(rate).every((r) => r >= 35 && r <= 65), rate);
  }
  for (const [a, b] of [[1, 0], [2, 1]]) {
    if (ONLY && ONLY !== 'levels') break;
    const jobs = Array.from({ length: N * 2 }, (_, k) => { const m = X.ORDER[k % 4], s = k >> 2 & 1; return [[m, m], s ? [b, a] : [a, b], 5000 + k]; }), res = await many(jobs), w = res.filter((r, k) => r.winner === (k >> 2 & 1 ? 1 : 0)).length / jobs.length;
    ok(`${X.LEVELS[a].name} beats ${X.LEVELS[b].name} in 65 to 97 %`, w >= 0.65 && w <= 0.97, Math.round(w * 100));
  }
  console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exitCode = bad ? 1 : 0;
})();
