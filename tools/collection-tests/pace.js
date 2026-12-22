// Smooth motion, checked with made-up displays (no browser): Forge.ladder, which picks the
// quality level and the pace, and Forge.ticker, which turns frame times into simulation steps.
//   node tools/collection-tests/pace.js
const fs = require('fs'), path = require('path');
const src = fs.readFileSync(path.join(__dirname, '../../shared/forge.js'), 'utf8');
const cut = (a, b) => { const i = src.indexOf(a); return src.slice(i, src.indexOf(b, i)); };
const Forge = new Function('document', `let forceLevel = -1; const wanted = () => 'auto', Forge = {};
${cut('Forge.ladder = function', "Object.defineProperty(Forge, 'forced'")}
${cut('Forge.ticker = function', '// Times of day')} return Forge;`)({ hidden: false });

let failed = 0, seed = 7;
const rnd = () => (seed = seed * 16807 % 2147483647) / 2147483647;
const check = (name, ok, info = '') => { if (!ok) failed++; console.log(`${ok ? 'ok  ' : 'FAIL'} ${name} ${info}`); };

// A picture takes `cost` ms on the graphics card (less on lower levels), `script` ms of script,
// and is shown at the next refresh. Returns where the ladder ends and what the last 15 s look like.
function play(hz, cost, { script = () => 0, asks = true, level = 0, secs = 60 } = {}) {
  const ref = 1000 / hz, share = [1, .72, .52, .38]; let l = level, stopped = false, t = 0, n = 0, late = 0; const moves = [];
  const tune = Forge.ladder(4, () => l, (to, why) => { moves.push(why); l = to; }, () => { stopped = true; });
  for (let k = 0; t < secs * 1000 && !stopped; k++) {
    if (asks) tune.skip();
    const need = Math.max(cost * share[l] * (.88 + rnd() * .24), script(k)), ms = Math.max(tune.div, Math.ceil(need / ref - 1e-6)) * ref + (rnd() - .5) * .3;
    t += ms; tune(ms);
    if (t > secs * 1000 - 15000) { n++; if (ms > ref * (tune.div + .5)) late++; }
  }
  return { level: l, div: tune.div, late: Math.round(100 * late / Math.max(1, n)), stopped, moves: moves.join(' ') };
}
const say = JSON.stringify;
let r = play(60, 6); check('60 Hz, light: best quality, untouched', r.level === 0 && !r.moves && r.late === 0, say(r));
r = play(60, 15.8); check('60 Hz, slightly too heavy: every third picture late is not accepted', r.level === 1 && r.late === 0, say(r));
r = play(60, 24); check('60 Hz, heavy: settles two levels down', r.level === 2 && r.late === 0, say(r));
r = play(60, 200); check('60 Hz, hopeless: gives up', r.stopped, say(r));
r = play(120, 8); check('120 Hz, too heavy for 120: every second refresh, full quality', r.level === 0 && r.div === 2 && r.late === 0, say(r));
r = play(120, 8, { asks: false }); check('120 Hz, game cannot skip: lower level instead', r.level > 0 && r.late === 0, say(r));
r = play(240, 3); check('240 Hz, light: full pace', r.level === 0 && r.div === 1 && r.late === 0, say(r));
r = play(50, 6); check('50 Hz: nothing to do', r.level === 0 && !r.moves, say(r));
r = play(60, 5, { script: () => 33 }); check('held at 30 by the browser: quality comes back', r.level === 0 && !r.stopped, say(r));
r = play(60, 6, { level: 2 }); check('started too low: one step up after 20 s', r.level === 1, say(r));
r = play(60, 17, { level: 1 }); check('step up failed: back, and it stays there', r.level === 1 && r.moves === 'up back' && r.late === 0, say(r));

// An object that moves 1 per step must move evenly per picture, blended with alpha
for (const hz of [60, 75, 90, 120, 144, 165, 240]) for (const whole of [false, true]) {
  const T = Forge.ticker(60, 6), seen = []; let x = 0, was = 0, exact = 0, last = 0;
  for (let i = 0; i < 900; i++) {
    exact += 1000 / hz; const now = whole ? Math.round(exact) : exact;
    for (let n = T.advance(now - last); n > 0; n--) { was = x; x++; }
    last = now; if (i > 500) seen.push(T.alpha < .999 ? was + (x - was) * T.alpha : x);
  }
  const d = seen.slice(1).map((v, i) => v - seen[i]), mean = 60 / hz, off = Math.max(...d.map((v) => Math.abs(v - mean))) / mean;
  check(`${hz} Hz${whole ? ', clock in whole ms' : ''}: even motion`, off < .08, `off by ${(off * 100).toFixed(1)} % at most`);
}
console.log(failed ? `${failed} failed` : 'ALL OK');
process.exitCode = failed ? 1 : 0;
