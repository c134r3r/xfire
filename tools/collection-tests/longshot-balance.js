'use strict';
// LONGSHOT: plays the rules without a picture, as three shooters of different skill, and
// prints where each run ends. Fails when a wave cannot be finished or the order of skill
// is broken. A bot always knows the most urgent target and the right lead: a person does worse.
// The three play at the same time, each in a process of its own.
//   node tools/collection-tests/longshot-balance.js [runs per shooter, default 3]
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const { spawn } = require('child_process');
global.localStorage = { getItem: () => null, setItem: () => {} };
const DIR = path.resolve(__dirname, '../../longshot');
const src = ['00-core', '01-ballistics', '02-city', '03-mutants', '04-game'].map((f) => fs.readFileSync(path.join(DIR, f + '.js'), 'utf8')).join('\n');

function bot(runs, who) {
  const med = (a) => a.slice().sort((x, y) => x - y)[a.length >> 1];
  let bad = 0;
  City.build();
  // aim error in mrad, seconds to react, share of spits it ducks from
  for (const [name, err, react, duck] of [['weak', 2.5, 3, 0.4], ['fair', 1.2, 2, 0.7], ['good', 0.3, 1, 0.95]]) {
    if (name !== who) continue;
    const ends = [];
    for (let r = 0; r < runs; r++) {
      Game.start(); let wait = 0, aim = null, dodge = null, since = 0, wave = 0, stuck = false;
      while (Game.state === 'play' && Game.wave < 20) {
        Game.tick(); since = Game.wave === wave ? since + TICK : 0; wave = Game.wave;
        if (since > 420) { stuck = true; break; }
        const s = Horde.spits.find((l) => l.t > SPIT_T - 0.6);
        if (s && dodge !== s) { dodge = s; s.seen = Math.random() < duck; }
        Game.setDuck(!!(s && s.seen)); if (Game.ducking) { wait = 0.5; continue; }
        if (wait > 0) { wait -= TICK; continue; }
        if (!Game.want) { Game.setScope(true); continue; }
        if (!Game.aimed() || Game.bolt > 0 || Game.reload > 0 || Game.bullets.length) continue;
        const rank = (m) => (m.state === 'march' ? m.p[1] : m.state === 'spit' ? 250 : 700 + m.p[1]);
        // a barrel with two or more beside it comes first: the check has to feel what barrels are worth
        const keg = City.barrels.find((k) => !k.gone && Horde.list.filter((o) => !o.dead && len(sub(add(o.p, [0, 0, 1]), k.p)) < 6).length >= 2 && City.sees(Game.eye(), add(k.p, [0, 0, 0.4])));
        if (keg) {
          if (aim !== keg) { aim = keg; wait = react; continue; }
          const a = Bal.solve(Game.eye(), keg.p, [0, 0, 0], Game.wind), off = () => (Math.random() + Math.random() + Math.random() - 1.5) * 1.15 * err / 1000;
          Game.yaw += a[0] + off() - Game.aim()[0]; Game.pitch += a[1] + off() - Game.aim()[1]; Game.trigger(); wait = react / 2; continue;
        }
        const m = Horde.list.filter((o) => !o.dead && City.sees(Game.eye(), add(o.p, [0, 0, 1.2 * o.size]))).sort((a, b) => rank(a) - rank(b))[0];
        if (!m) continue;
        if (aim !== m) { aim = m; wait = react; continue; }
        const a = Bal.solve(Game.eye(), m.J[m.kind === 'brute' ? HEAD : CHEST], m.vel, Game.wind), off = () => (Math.random() + Math.random() + Math.random() - 1.5) * 1.15 * err / 1000;
        Game.yaw += a[0] + off() - Game.aim()[0]; Game.pitch += a[1] + off() - Game.aim()[1]; Game.trigger(); wait = react / 2;
      }
      if (stuck) { bad++; console.log('FAIL wave', Game.wave, 'does not end:', Horde.list.filter((m) => !m.dead).map((m) => m.kind + ' ' + m.state).join(', ')); }
      ends.push([Game.wave, Math.round(Game.t), Game.score, Math.round(100 * Game.hits / Math.max(1, Game.shots))]);
    }
    console.log(name.padEnd(5), ends.map((e) => `wave ${e[0]}, ${Math.floor(e[1] / 60)} min, ${e[2]} points, ${e[3]} % hits`).join(' | '), '| median', med(ends.map((e) => e[0])));
  }
  process.exitCode = bad ? 1 : 0;
}
const runs = Math.max(1, +process.argv[2] || 3);
if (process.argv[3]) {
  global.process = process; global.console = console;
  vm.runInThisContext(src + `;(${bot})(${runs}, ${JSON.stringify(process.argv[3])})`);
} else {
  Promise.all(['weak', 'fair', 'good'].map((who) => new Promise((done) => {
    const c = spawn(process.execPath, [__filename, String(runs), who]); let out = '';
    c.stdout.on('data', (d) => (out += d)); c.stderr.on('data', (d) => (out += d));
    c.on('close', (code) => { process.stdout.write(out); done({ code, wave: +(/median (\d+)/.exec(out) || [0, 0])[1] }); });
  }))).then((r) => {
    let bad = r.filter((x) => x.code).length;
    if (!(r[0].wave < r[1].wave && r[1].wave < r[2].wave)) { bad++; console.log('FAIL better shooters should get further:', r.map((x) => x.wave).join(' / ')); }
    console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exitCode = bad ? 1 : 0;
  });
}
