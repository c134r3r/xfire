'use strict';
// LONGSHOT: plays the rules without a picture, as three shooters of different skill, and
// prints where each run ends. Fails when a wave cannot be finished or the order of skill
// is broken. A bot always knows the most urgent target and the right lead: a person does worse.
// Runs are spread over the processor cores.
//   node tools/collection-tests/longshot-balance.js [runs per shooter, default 4] [option ...]
//   options: rifle  only the rifle, as if there were no other weapon
//            bare   no crates
//            max    every upgrade from the start: how much are they worth together?
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const os = require('os');
const { spawn } = require('child_process');
global.localStorage = { getItem: () => null, setItem: () => {} };
const DIR = path.resolve(__dirname, '../../longshot');
const src = ['00-core', '01-ballistics', '02-city', '02b-bodies', '03-mutants', '03b-vehicles', '04-game', '04b-gear'].map((f) => fs.readFileSync(path.join(DIR, f + '.js'), 'utf8')).join('\n');

// aim error in mrad, seconds to react, share of spits it ducks from
const WHO = { weak: [2.5, 3, 0.4], fair: [1.2, 2, 0.7], good: [0.3, 1, 0.95] };

function bot([err, react, duck], opt) {
  City.build(); if (opt.includes('bare')) Gear.plan = () => {};
  Game.start(); if (opt.includes('max')) Gear.up = { mag: 3, reload: 3, bolt: 3, breath: 2 };
  let wait = 0, aim = null, dodge = null, since = 0, wave = 0, stuck = '', armT = 0; const kills = {}, by = (id) => { kills[id] = (kills[id] || 0) + 1; }, all = !opt.includes('rifle');
  Game.listeners.push((n) => { if (n === 'kill' || n === 'swept' || n === 'chain') by(Game.arm.id); if (n === 'crate') by('crates'); if (n === 'roll') by('barrels'); });
  while (Game.state === 'play' && Game.wave < 20) {
    Game.tick(); since = Game.wave === wave ? since + TICK : 0; wave = Game.wave; armT += TICK;
    if (since > 420) { stuck = Horde.list.filter((m) => !m.dead).map((m) => m.kind + ' ' + m.state).join(', '); break; }
    const s = Horde.spits.find((l) => l.t > SPIT_T - 0.6);
    if (s && dodge !== s) { dodge = s; s.seen = Math.random() < duck; }
    Game.setDuck(!!(s && s.seen)); if (Game.ducking) { wait = 0.5; Game.firing = false; continue; }
    if (wait > 0) { wait -= TICK; continue; }
    if (Game.swap > 0) continue;
    // which weapon
    const near = Horde.list.filter((m) => !m.dead && m.state === 'march' && m.p[1] < 105), tank = Horde.list.find((m) => !m.dead && m.kind === 'tank' && m.state === 'march' && City.sees(Game.eye(), add(m.p, [0, 0, 1.6])));
    if (all && armT > 3) { const to = near.length > 2 ? 2 : tank && !near.length ? 1 : 0; if (ARMS[to] !== Game.arm) { Game.setArm(to); armT = 0; aim = null; wait = react / 2; continue; } }
    if (Gear.barrels && near.length > 1 && all) { const m = near[0], a = anglesOf(sub(m.p, Game.behind(Game.yaw, Game.pitch))); Game.yaw = a[0]; Game.pitch = a[1]; Gear.plot(true); Gear.release(); wait = react; continue; }
    const off = () => (Math.random() + Math.random() + Math.random() - 1.5) * 1.15 * err / 1000;
    if (Game.gunner) {
      const m = near.sort((a, b) => a.p[1] - b.p[1])[0]; if (!m || Game.reload > 0) { Game.firing = false; continue; }
      if (aim !== m) { aim = m; wait = react / 3; Game.firing = false; continue; }
      if (Game.rangeN % 12 === 0) { const a = BalGun.solve(Game.eye(), m.J[CHEST], m.vel, Game.wind); Game.yaw = a[0] + off() * 2; Game.pitch = a[1] + off() * 2; } Game.rangeN++; Game.firing = true; continue;
    }
    if (!Game.want) { Game.setScope(true); continue; }
    if (!Game.aimed() || Game.bolt > 0 || Game.reload > 0 || Game.bullets.length) continue;
    const fire = (p, v) => { const a = Game.arm.bal.solve(Game.eye(), p, v, Game.wind); Game.yaw += a[0] + off() - Game.aim()[0]; Game.pitch += a[1] + off() - Game.aim()[1]; Game.trigger(); wait = react / 2; };
    const box = Gear.crates.find((c) => c.down && City.sees(Game.eye(), c.p)), rank = (m) => (m.state === 'march' ? m.p[1] : m.state === 'spit' ? 250 : 700 + m.p[1]) - (m.kind === 'biker' ? 90 : 0);
    const m = Horde.list.filter((o) => !o.dead && (Game.arm === ROCKET ? o === tank : true) && City.sees(Game.eye(), add(o.p, [0, 0, 1.2 * o.size]))).sort((a, b) => rank(a) - rank(b))[0];
    if (box && Game.arm === RIFLE && (!m || rank(m) > 200)) { fire(box.p, [0, 0, 0]); continue; }
    // a red barrel with two or more beside it comes first: the check has to feel what barrels are worth
    const keg = Game.arm === RIFLE && City.barrels.find((k) => !k.gone && Horde.list.filter((o) => !o.dead && len(sub(add(o.p, [0, 0, 1]), k.p)) < 6).length >= 2 && City.sees(Game.eye(), add(k.p, [0, 0, 0.4])));
    if (keg) { if (aim !== keg) { aim = keg; wait = react; continue; } fire(keg.p, [0, 0, 0]); continue; }
    if (!m) continue;
    if (aim !== m) { aim = m; wait = react; continue; }
    fire(m.kind === 'tank' ? (Game.arm === ROCKET ? add(m.p, [0, 0, 1.3]) : m.J[HEAD]) : m.J[m.kind === 'brute' ? HEAD : CHEST], m.vel);
  }
  console.log(JSON.stringify({ wave: Game.wave, min: Math.floor(Game.t / 60), score: Game.score, hits: Math.round(100 * Game.hits / Math.max(1, Game.shots)), kills, stuck }));
}
const args = process.argv.slice(2);
if (args[0] === '--one') { global.console = console; vm.runInThisContext(src + `;(${bot})(${JSON.stringify(WHO[args[1]])}, ${JSON.stringify(args.slice(2))})`); } else {
  const runs = Math.max(1, +args[0] || 4), opt = args.slice(1), jobs = [], res = { weak: [], fair: [], good: [] }; for (let i = 0; i < runs; i++) for (const who of ['good', 'fair', 'weak']) jobs.push(who);
  const one = (who) => new Promise((done) => { const c = spawn(process.execPath, [__filename, '--one', who, ...opt]); let out = ''; c.stdout.on('data', (d) => (out += d)); c.stderr.on('data', (d) => (out += d)); c.on('close', () => { try { res[who].push(JSON.parse(out)); } catch { res[who].push({ wave: 0, stuck: out.slice(0, 600) }); } done(); }); });
  Promise.all(Array.from({ length: os.cpus().length }, async () => { while (jobs.length) await one(jobs.shift()); })).then(() => {
    let bad = 0; const med = {};
    for (const who in res) { const r = res[who]; med[who] = r.map((e) => e.wave).sort((x, y) => x - y)[r.length >> 1]; console.log(who.padEnd(5), 'median wave', med[who]); for (const e of r) { console.log(`   wave ${e.wave}, ${e.min} min, ${e.score} points, ${e.hits} % hits, ${JSON.stringify(e.kills)}`); if (e.stuck) { bad++; console.log('FAIL does not end:', e.stuck); } } }
    if (!(med.weak < med.fair && med.fair < med.good)) { bad++; console.log('FAIL better shooters should get further'); }
    console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exitCode = bad ? 1 : 0;
  });
}
