'use strict';
// BAXDrive's rules driven by themselves, without browser and picture: the four opponents against each other on
// every level of every track, then three made-up people against them (one who does nothing, one who only steers, one who also slides).
//   node tools/collection-tests/baxdrive-balance.js [races per level, default 24] [track, default all of them]
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const ROOT = process.env.ROOT || path.resolve(__dirname, '../..'), N = +process.argv[2] || 24;
const FILES = ['shared/util.js', 'baxdrive/00-core.js', 'baxdrive/01-data.js', 'baxdrive/02-track.js', 'baxdrive/02b-props.js', 'baxdrive/03-race.js', 'baxdrive/04-ai.js'];
const ctx = vm.createContext({ console, localStorage: { getItem: () => null, setItem() {} } });
vm.runInContext(FILES.map((f) => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/^'use strict';/, '')).join('\n;\n') + '\n;this.X = { Race, Road, Props, TRACKS, FIELD, LEVELS, FIRE };', ctx);
const { Race, Road, Props, TRACKS, FIELD, LEVELS, FIRE } = ctx.X, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), mean = (l) => l.reduce((a, b) => a + b, 0) / l.length;
let bad = 0; const ok = (name, cond, info) => { console.log(cond ? 'ok  ' : 'FAIL', name, JSON.stringify(info)); if (!cond) bad++; };

// what they do every fifth of a second: they see where the road goes and turn the wheel all the way or not at all
const steer = (c) => { const t = Road.ahead(c, 14 + Race.speed(c) * 0.3, 0), a = wrap(Math.atan2(t.y - c.p[1], t.x - c.p[0]) - c.yaw); return Math.abs(a) > 0.12 ? -Math.sign(a) : 0; };

TRACKS.forEach((T, i) => {
  if (process.argv[3] && process.argv[3] !== T.id) return; Road.use(i); Props.build(); const at = T.name + ', ';
  for (let level = 0; level < 3; level++) {
    const wins = Object.fromEntries(FIELD.map((w) => [w, 0])), time = [], gap = []; let lost = 0, passed = 0; Race.ears = {}; Race.on('rescue', () => lost++); Race.on('passed', () => passed++);
    for (let g = 0; g < N; g++) {
      Race.start({ field: [0, 1, 2, 3].map((i) => FIELD[(i + g) % 4]), me: -1, level, seed: 100 + g }); let k = 0; while (Race.phase !== 'over' && k++ < 60 * 240) Race.tick();
      const L = Race.cars.map((c) => c.fin || 999).sort((a, b) => a - b); wins[Race.cars.find((c) => c.fin === L[0]).who]++; time.push(L[0]); gap.push(L[3] - L[0]);
    }
    const r = { wins, race: +mean(time).toFixed(1), gap: +mean(gap).toFixed(1), overtaking: +(passed / N).toFixed(1), rescues: +(lost / N).toFixed(1) };
    ok(at + LEVELS[level].name + ': nobody wins more than half, the last one is close, all arrive', Math.max(...Object.values(wins)) <= N * 0.55 && r.gap < 14 && r.overtaking > 5 && r.rescues < 1, r);
  }

  const people = { 'lets go of the wheel': [() => 0, false], 'only steers': [steer, false], 'steers and slides': [steer, true] }, places = {}, times = {};
  for (const [name, [wheel, slides]] of Object.entries(people)) for (let level = 0; level < (name === 'lets go of the wheel' ? 1 : 2); level++) {
    const place = [0, 0, 0, 0], time = [], n = 20; let fires = 0;
    for (let g = 0; g < n; g++) {
      const who = FIELD[g % 4]; Race.ears = {}; Race.start({ field: [...FIELD.filter((w) => w !== who), who], me: 3, level, seed: 300 + g }); const c = Race.me(); let k = 0, x = 0, want = 1;
      while (Race.phase !== 'over' && k++ < 60 * 240) {
        if (!c.brain && Race.phase === 'race') {
          if (k % 12 === 0) x = wheel(c); c.in.own = x; c.in.x = Race.guide(c, x); c.in.item = !!c.item && k % 40 === 0;
          // lets go somewhere round the green part, not always inside it
          if (slides) { if (!c.in.fire && x && !c.air && k % 12 === 0 && Math.abs(Road.curve[Math.floor(c.s + 12) % Road.N]) > 0.012) { c.in.fire = true; want = FIRE.ready + 0.17 + (Race.rng() - 0.5) * 0.7; } else if (c.in.fire && (c.hold > want || c.hold < 0 && !c.air || !c.side && !x)) c.in.fire = false; }
        } Race.tick();
      }
      place[c.place - 1]++; time.push(c.fin || 240); fires += c.stat.fires;
    }
    places[name + level] = +mean(place.map((p, i) => p * (i + 1) * 4 / n)).toFixed(2); times[name + level] = mean(time); console.log('    ', name, '|', LEVELS[level].name, '| places 1 to 4:', place.join(' '), '|', mean(time).toFixed(1), 's | baxfires', (fires / n).toFixed(1));
  }
  ok(at + 'rusty: whoever only steers mostly comes in first or second, whoever does nothing comes in last', places['only steers0'] <= 2.5 && places['lets go of the wheel0'] >= 3.5, places);
  ok(at + 'sliding pays on rusty and costs nothing on mean', times['steers and slides0'] < times['only steers0'] - 1 && times['steers and slides1'] < times['only steers1'] + 1, { rusty: +(times['only steers0'] - times['steers and slides0']).toFixed(1), mean: +(times['only steers1'] - times['steers and slides1']).toFixed(1) });
  // anywhere on the road, to either side: on the easy level nobody loses the road by holding the button
  let held = 0, tries = 0;
  for (const side of [-1, 1]) for (let s = 0; s < Road.L; s += 25) {
    Race.ears = {}; Race.start({ field: ['spitney'], me: 0, level: 0, laps: 99, seed: 3 }); Object.assign(Race, { phase: 'race', t: 5, crates: [] }); let bang = false; Race.on('misfire', () => { bang = true; });
    const c = Race.me(), p = Road.at(s, 0); Object.assign(c, { p: [p.x, p.y, p.z], v: [Math.cos(p.yaw) * 33, Math.sin(p.yaw) * 33], yaw: p.yaw, s: p.s, lat: 0 }); c.in.fire = true;
    for (let k = 0; k < 150 && !bang; k++) { c.in.own = side; c.in.x = Race.guide(c, side); Race.tick(); } tries++; if (bang) held++;
  }
  ok(at + 'rusty: a slide held to the end stays on the road nearly everywhere', held >= tries * 0.9, { held, tries });
});
console.log(bad ? 'FAILED ' + bad : 'ALL OK'); process.exitCode = bad ? 1 : 0;
