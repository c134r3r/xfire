'use strict';
// BAXHAND and the start page of the COMIX Edition: links, menus with keys, the rules (played through the
// buttons, time moved by hand so that a slow machine changes nothing), cup, two players, touch. The balance
// between the mutants has its own check: baxhand-balance.js.
const fs = require('fs');
const path = require('path');
const { suite, until, ROOT } = require('./lib');

// the page's loop stands still; T.run(seconds, until) moves the rules, T.see() draws one picture
const hold = (page) => page.evaluate(() => {
  const { Game, View, UI, Input, picture } = window.__baxhand; View.on = false;
  window.T = {
    run(sec, stop) { for (let i = 0; i < sec * 60; i++) { Input.feed(); Game.tick(); for (const a of UI.actors) a.update(1 / 60, Game); if (stop && stop()) return true; } return !stop; },
    see: () => picture(1 / 60),
    go(f) { View.on = true; f(); View.on = false; },     // a match only starts where there is a picture
    match(who, mode = 'quick', o = {}) { T.go(() => UI.go({ mode, who, level: 0, need: 2, ...o })); T.run(6, () => Game.phase === 'serve'); },
    // a ball that flies to the near player and can be hit in t seconds
    feed(t) { const P = Game.players[0]; Game.balls = Game.balls.slice(0, 1); const b = Game.balls[0]; Object.assign(b, { held: false, dead: '', gone: false, by: 1, served: false, kind: 'normal', wob: 0, bounces: 0, nets: false, hop: 1.2, roll: 0.75, way: null }); P.p = [0, -11]; P.state = ''; P.swing = null; P.busy = 0; P.holding = false; b.p = [0.9, 8, 1.2]; Flight.aim(b, 0.9, -7.6, 17, 0.4); Game.phase = 'rally'; Game.over = false; Game.crates = []; Game.crateIn = 99; const c = () => Game.look(P, b, 200); T.run(6, () => { const q = c(); return q && q.i / 60 <= t; }); return b; }
  };
});

suite(async ({ ok, open, mode }) => {
  // ---------- the start page of the edition ----------
  const shelf = await open('comix.html');
  const links = await shelf.evaluate(() => ({ focus: document.activeElement.id, all: [...document.querySelectorAll('a')].map((a) => a.getAttribute('href')), imgs: [...document.querySelectorAll('img')].map((i) => i.getAttribute('src')) }));
  ok('comix: the game is chosen, targets and pictures exist', links.focus === 'baxhand' && [...links.all, ...links.imgs].every((f) => fs.existsSync(path.join(ROOT, f))), links);
  await shelf.keyboard.press('ArrowDown'); ok('comix: arrow down goes to the way back', await shelf.evaluate(() => document.activeElement.id === 'back' && document.activeElement.getAttribute('href') === 'index.html'));
  await shelf.keyboard.press('ArrowUp'); await shelf.keyboard.press('Enter'); await shelf.waitForURL((u) => u.pathname.endsWith('/baxhand.html'), { waitUntil: 'commit' }); ok('comix: Enter starts BAXHAND', true); await shelf.close();

  const page = await open('baxhand.html');
  if (!mode.gl) {
    await until(page, () => !document.getElementById('noGl').classList.contains('hidden'));
    ok('without WebGL: says so, only the way back is left', await page.evaluate(() => /needs it/.test(document.getElementById('noGl').textContent) && [...document.querySelectorAll('#menuScreen button, #menuScreen a')].filter((e) => e.offsetParent).map((e) => e.getAttribute('href')).join() === 'index.html')); return;
  }
  await until(page, () => !!window.__baxhand && __baxhand.View.on && __baxhand.View.t > 0);

  // turning the phone while the fonts are still on their way: must not throw (a page error fails the check)
  await page.evaluate(() => { const { Comic } = __baxhand, cv = Comic.cv; Comic.cv = undefined; dispatchEvent(new Event('resize')); Comic.cv = cv; dispatchEvent(new Event('resize')); });

  // ---------- menus ----------
  const now = () => page.evaluate(() => ({ screen: __baxhand.UI.screen, focus: document.activeElement.id, phase: __baxhand.Game.phase, demo: __baxhand.Game.demo }));
  let s = await now(); ok('menu: the cup is chosen, two mutants play behind it', s.screen === 'menuScreen' && s.focus === 'cupBtn' && s.demo, s);
  await page.keyboard.press('Enter'); s = await now(); ok('Enter opens the four', s.screen === 'pickScreen' && s.focus === 'card0', s);
  await page.keyboard.press('ArrowRight'); ok('arrow right: Hank and what he can do', await page.evaluate(() => document.activeElement.id === 'card1' && /Handsome Hank[\s\S]*Long arms/.test(document.getElementById('bio').textContent)));
  await page.keyboard.press('Escape'); s = await now(); ok('Escape goes back', s.screen === 'menuScreen', s);
  await hold(page); await page.evaluate(() => { __baxhand.UI.choose('two'); T.see(); }); await page.keyboard.press('Enter'); const second = await page.evaluate(() => ({ off: document.getElementById('card0').disabled, focus: document.activeElement.id, title: document.getElementById('pickTitle').textContent })); ok('two players: the first one\'s mutant is taken', second.off && second.focus === 'card1' && /Player 2/.test(second.title), second);

  // ---------- one button: hold and let go ----------
  const serves = await page.evaluate(() => { const { Game, Input } = __baxhand, out = []; for (const t of [0.05, 0.45, 1.05]) { T.match(['hank', 'gertie']); Input.keys.Space = true; T.run(t); const c = Game.players[0].charge; Input.keys.Space = false; T.run(2, () => Game.phase === 'rally'); out.push({ c: +c.toFixed(2), v: Math.round(Math.hypot(...Game.balls[0].v)) }); } return out; });
  ok('the longer the button is held, the harder the serve', serves[0].v < serves[1].v && serves[1].v < serves[2].v && serves[2].c === 1, serves);
  const shot = (t, how) => page.evaluate(([t, how]) => { const { Game, Input } = __baxhand; let h = null; Game.on('hit', (P, b, x) => { if (P.id === 0) h = x; }); T.match(['hank', 'gertie']); T.feed(1.4); const P = Game.players[0], b = Game.balls[0]; Input.keys.Space = true; P.in.hit = true; T.run(4, () => { const c = Game.look(P, b, 200); if (!c || (t !== null && c.i / 60 <= t)) { Input.keys.Space = false; return true; } return !!h; }); if (t === null) T.run(1, () => !!h); Input.keys.Space = false; if (how === 'back') { Input.keys.KeyS = true; } T.run(1, () => !!h); Input.keys.KeyS = false; return h && { perfect: !!h.perfect, turbo: !!h.turbo, lob: !!h.lob, charge: +h.charge.toFixed(2), kmh: h.kmh }; }, [t, how]);
  const perfect = await shot(0.05), early = await shot(0.35), lazy = await shot(null), lob = await shot(0.05, 'back');
  ok('full charge, let go as the ring closes: a turbo ball', perfect && perfect.perfect && perfect.turbo, perfect); ok('let go too early: neither perfect nor turbo', early && !early.perfect && !early.turbo && early.kmh < perfect.kmh, early); ok('never let go: he swings by himself, but not perfectly', lazy && !lazy.perfect && !lazy.turbo, lazy); ok('stick back while hitting: a lob', lob && lob.lob && !lob.turbo, lob);
  await page.evaluate(() => T.see());

  // ---------- what the balls do ----------
  const two = await page.evaluate(() => { const { Game } = __baxhand; T.match(['hank', 'gertie']); T.feed(1.2); Game.change(Game.balls[0], 'double'); const n = Game.live().length; Game.players[0].p = [-7, -15]; Game.players[0].v = [0, 0]; T.run(6, () => !Game.live().length); return { n, pts: Game.pts.slice() }; });
  ok('double: two balls, two points', two.n === 2 && two.pts[0] + two.pts[1] === 2, two);
  const bomb = await page.evaluate(() => { const { Game } = __baxhand; T.match(['hank', 'gertie']); const b = T.feed(0.25); Game.change(b, 'bomb'); const lit = b.kind; b.fuse = 0.2; T.run(3, () => Game.stats.booms > 0); const r = { lit, booms: Game.stats.booms, craters: Game.craters.length, state: Game.players[0].state, pts: Game.pts.slice() }; T.see(); T.run(2.5); T.see(); return { ...r, back: Game.players[0].state === '' && Game.players[0].z === 0 }; });
  ok('bomb: goes off on the near side, costs the point, throws him up, leaves a hole', bomb.lit === 'bomb' && bomb.booms === 1 && bomb.craters === 1 && bomb.state === 'air' && bomb.pts[1] === 1 && bomb.back, bomb);
  const wire = await page.evaluate(() => { const { Game, Input } = __baxhand; T.match(['hank', 'gertie']); Game.phase = 'rally'; Game.balls = []; Game.players[0].p = [0, -3]; Input.keys.KeyW = true; const hurt = T.run(2, () => Game.players[0].state === 'ouch'); Input.keys.KeyW = false; return { hurt, y: +Game.players[0].p[1].toFixed(2) }; }); ok('running into the barbed wire hurts', wire.hurt && wire.y < -0.6, wire);
  const specials = await page.evaluate(() => { const { Game, Input, ORDER } = __baxhand, out = {}; let got = null; Game.on('special', (P, b, what) => { if (P.id === 0) got = what; }); for (const w of ORDER) { T.match([w, ORDER.find((o) => o !== w)]); out[w] = []; for (let i = 0; i < 2; i++) { got = null; Game.players[0].rage = 1; T.feed(1.3); Input.tap[0].special = true; Input.keys.Space = true; T.run(4, () => { const c = Game.look(Game.players[0], Game.balls[0], 200); return got || !c || c.i <= 3; }); Input.keys.Space = false; T.run(1, () => got); T.see(); out[w].push(got); T.run(0.6); } } return out; });
  ok('every mutant has two specials that take turns, the twins draw their second', specials.gertie.join() === 'flop,dump' && specials.hank.join() === 'arms,freeze' && specials.spitney.join() === 'loogie,ice' && specials.twins[0] === 'twice' && ['freeze', 'dump', 'ice'].includes(specials.twins[1]), specials);
  // the near player suffers a trick of the far one; o: keys to hold or to hammer for sec seconds
  await page.evaluate(() => { T.trick = (who, turn) => { const { Game } = __baxhand; T.match(['hank', who]); Game.phase = 'rally'; const b = Game.balls[0]; Object.assign(b, { held: false, by: 1, p: [0, 0, 3], v: [0, 0, 0] }); Game.players[1].turn = turn; Game.special(Game.players[1], b); Game.balls = []; Game.players[1].brain = null; return Game.players[0]; }; });
  const cold = await page.evaluate(() => { const { Game, Input } = __baxhand, out = []; for (const hammer of [false, true]) { const P = T.trick('hank', 1); let n = 0; const start = P.state, still = P.p[0]; Input.keys.KeyD = true; T.run(3, () => { n++; if (hammer) Input.keys.Space = n % 8 < 4; return P.state !== 'frozen'; }); Input.keys.KeyD = Input.keys.Space = false; out.push({ start, sec: +(n / 60).toFixed(2), moved: Math.abs(P.p[0] - still) > 0.05, crowd: Game.chill > 0 }); T.run(3); out[out.length - 1].warm = Game.chill === 0; } return out; });
  ok('frozen: stands still with the crowd, hammering breaks the ice sooner, all of it thaws', cold.every((c) => c.start === 'frozen' && !c.moved && c.warm) && cold[1].sec < cold[0].sec * 0.7, cold);
  const run = (kind) => page.evaluate((kind) => { const { Game, Input } = __baxhand; let P; if (kind === 'sand') { P = T.trick('hank', 1); Game.clean(); P.state = ''; } else P = T.trick(kind === 'dump' ? 'gertie' : 'spitney', 1); T.run(3, () => !P.state && !Game.dumps.length && (kind !== 'dump' || P.muck > 0)); T.run(0.1, () => !P.state); P.p = [-3, -11]; P.v = [0, 0]; P.lag = []; Input.keys.KeyD = true; T.run(0.12); const early = P.p[0] + 3; T.run(0.68); const far = P.p[0] + 3; Input.keys.KeyD = false; const x = P.p[0]; T.run(1); return { early: +early.toFixed(2), far: +far.toFixed(2), glide: +(P.p[0] - x).toFixed(2), muck: +P.muck.toFixed(1) }; }, kind);
  const sand = await run('sand'), muck = await run('dump'), ice = await run('ice');
  ok('leftovers: slow and sticky for a while', muck.far < sand.far * 0.75 && muck.muck > 0 && muck.muck < 5, { sand, muck }); ok('ice: starts late, keeps sliding after the key is let go', ice.early < sand.early * 0.6 && ice.glide > sand.glide + 0.6, { sand, ice });

  // ---------- the figures ----------
  const feet = await page.evaluate(() => { const { Game, UI } = __baxhand; T.match(['hank', 'gertie']); const L = Game.players[1].brain.lv; Game.players[0].brain = new Brain(L, Game.players[0]); let n = 0, slid = 0, steps = 0, last = null; T.run(40, () => { const a = UI.actors[0], P = a.P; if (!a.feet || P.state || Game.phase !== 'rally' || (P.swing && P.swing.dive)) { last = null; return Game.winner >= 0; } const now = a.feet.map((f) => ({ on: f.on, p: f.p.slice(), age: f.age })); if (last) now.forEach((f, i) => { if (f.on && !last[i].on) steps++; if (f.on && last[i].on && f.age > last[i].age) { n++; if (Math.hypot(f.p[0] - last[i].p[0], f.p[1] - last[i].p[1]) * 60 > 0.05) slid++; } }); last = now; return false; }); return { n, steps, slid: +(slid / n).toFixed(3) }; });
  ok('standing feet stay where they are', feet.n > 300 && feet.steps > 20 && feet.slid < 0.04, feet);

  // between the points everybody has a way of their own; nobody jumps round when it is over
  const moods = await page.evaluate(() => { const { Game, Actor, MUTANTS, ORDER } = __baxhand, out = {}; Game.phase = 'point'; Game.balls = [];
    for (const w of ORDER) for (const mood of ['cheer', 'sulk']) {
      const P = { id: 0, who: w, st: MUTANTS[w], face: 1, side: -1, p: [0, -8], v: [0, 0], z: 0, vz: 0, state: '', t: 0, dur: 1, swing: null, holding: false, charge: 0, cramp: 0, long: 0, soot: 0, hand: 1, in: { x: 0, y: 0 } }, a = new Actor(w, P); a.mood = mood;
      const seen = []; let bad = 0; for (let i = 0; i < 400; i++) { a.update(1 / 60, Game); if (!a.rig.out.every(Number.isFinite)) bad++; if (i > 90 && i % 7 === 0) seen.push([...a.q.handR, ...a.q.handL, ...a.q.hip, ...a.q.head]); }
      const spread = Math.max(...seen[0].map((_, k) => Math.max(...seen.map((q) => q[k])) - Math.min(...seen.map((q) => q[k]))));
      // the mood over in mid-turn: how far the figure's front moves in one picture
      const front = () => Math.atan2(a.root[4], a.root[5]); let was = front(), jump = 0; a.mood = ''; for (let i = 0; i < 40; i++) { a.update(1 / 60, null); const d = front() - was; jump = Math.max(jump, Math.abs(Math.atan2(Math.sin(d), Math.cos(d)))); was = front(); }
      out[w + ' ' + mood] = { bad, moves: +spread.toFixed(2), jump: +jump.toFixed(2), left: +Math.abs(Math.atan2(Math.sin(front()), Math.cos(front()))).toFixed(2), kick: a.kick };
    }
    return out; });
  ok('moods: all eight move, and when one ends they turn back smoothly', Object.values(moods).every((m) => !m.bad && m.moves > 0.15 && m.jump < 0.75 && m.left < 0.05 && !m.kick), moods);

  // ---------- sound ----------
  await page.evaluate(() => __baxhand.Snd.init()); await until(page, () => __baxhand.Snd.ready);
  const snd = await page.evaluate(() => { const { Snd, Music, Game } = __baxhand, notes = []; const string = Music.string; Music.string = (m) => { notes.push(m); return string.call(Music, m); }; const ac = Snd.ac, was = Game.phase; Music.on = true; Game.phase = 'over'; for (Music.i = 0; Music.i < 256;) { Music.next = ac.currentTime; Music.step(); } Music.string = string; Game.phase = was; const broken = Object.values(Music.bank).filter((b) => !b.getChannelData(0).every(Number.isFinite)).length; Game.demo = false; return { state: ac.state, failed: Snd.failed, names: Snd.names.sort(), empty: Snd.names.filter((n) => !Snd.bank[n]), notes: notes.length, bad: notes.filter((m) => !Number.isFinite(m)).length, broken }; });
  ok('sound: every recording decodes, every note of the music is one', snd.failed === 0 && !snd.empty.length && snd.notes > 300 && !snd.bad && !snd.broken, { ...snd, names: snd.names.length });
  const src = fs.readFileSync(path.join(ROOT, 'baxhand/05-audio.js'), 'utf8'), body = src.replace(/^ *FIRST:.*$/m, '') + fs.readFileSync(path.join(ROOT, 'baxhand/11-main.js'), 'utf8'), unused = snd.names.filter((n) => !new RegExp(`'${n}'`).test(body)), missing = [...src.matchAll(/(?:play|react|ui)\('([a-z]+)'/g)].map((m) => m[1]).filter((n) => !snd.names.includes(n));
  ok('sound: every group is used, none is missing', !unused.length && !missing.length, { unused, missing });

  // ---------- what the stands and the mutants say ----------
  const words = await page.evaluate(() => { const { HECKLES, TAUNTS, ORDER, deal } = __baxhand, taunts = ORDER.flatMap((w) => TAUNTS[w].map((l, i) => [w + (i ? ' lost' : ' won'), l])), groups = [...Object.entries(HECKLES), ...taunts], all = groups.flatMap(([, l]) => l);
    const short = [...Object.entries(HECKLES).filter(([k, l]) => l.length < (k === 'idle' ? 25 : 10)), ...taunts.filter(([, l]) => l.length < 6)].map(([k, l]) => k + ' ' + l.length);
    const wrong = all.filter((t) => t.length > 46 || t !== t.toUpperCase()), twice = all.filter((t, i) => all.indexOf(t) !== i);
    // three times through every group: each round has every line once, and none follows itself
    const repeats = groups.filter(([, l]) => { const fresh = l.slice(), got = Array.from({ length: l.length * 3 }, () => deal(fresh)); return got.some((t, i) => t === got[i - 1]) || [0, 1, 2].some((r) => new Set(got.slice(r * l.length, (r + 1) * l.length)).size !== l.length); }).map(([k]) => k);
    return { perfect: !!HECKLES.perfect, matchpoint: !!HECKLES.matchpoint, short, wrong, twice, repeats }; });
  ok('words: enough in every group, at most 46 capital letters each, none written twice', words.perfect && words.matchpoint && !words.short.length && !words.wrong.length && !words.twice.length, words);
  ok('words: no line comes again before its group is through', !words.repeats.length, words.repeats);
  // which calls the stands are asked for, and when
  const calls = await page.evaluate(async () => { const { Game, Comic } = __baxhand, real = Comic.heckle, heard = [], rnd = Math.random, wait = () => new Promise((r) => setTimeout(r, 800)), out = {}; Comic.heckle = (k) => heard.push(k); Math.random = () => 0.1;
    try {
      for (const [name, pts, games] of [['matchpoint', [2, 0], [1, 0]], ['gamepoint', [2, 0], [0, 0]], ['game', [3, 3], [1, 0]]]) { T.match(['hank', 'gertie']); Game.phase = 'rally'; Game.pts = pts.slice(); Game.games = games.slice(); heard.length = 0; Game.point(name === 'game' ? 1 : 0, 'miss', Game.balls[0]); await wait(); out[name] = heard.slice(); }
      T.match(['hank', 'gertie']); heard.length = 0; Game.emit('hit', Game.players[0], Game.balls[0], { perfect: true, pow: 1 }); await wait(); out.perfect = heard.slice();
    } finally { Comic.heckle = real; Math.random = rnd; }
    return out; });
  ok('words: one point from the match the stands say so, and they cheer a perfect hit', calls.matchpoint.includes('matchpoint') && !calls.gamepoint.includes('matchpoint') && !calls.game.includes('matchpoint') && calls.perfect.includes('perfect'), calls);

  // ---------- pause ----------
  await page.evaluate(() => { T.match(['twins', 'spitney']); __baxhand.View.on = true; }); await page.keyboard.press('KeyP'); s = await now(); const t0 = await page.evaluate(() => __baxhand.Game.t); await page.waitForTimeout(400);
  ok('P stops the match, Resume is chosen', s.screen === 'pauseScreen' && s.focus === 'resumeBtn' && t0 === await page.evaluate(() => __baxhand.Game.t), s);
  // a paused picture is drawn with no time passed; the figures must come through it whole
  const whole_ = await page.evaluate(() => { const { UI, View, picture } = __baxhand; picture(0); picture(0); return UI.actors.map((a) => a.rig.out.every(Number.isFinite) && a.acc.every(Number.isFinite)); });
  ok('pause: nobody falls apart', whole_.length === 2 && whole_.every(Boolean), whole_);
  await page.click('#musicBtn'); await page.click('#musicBtn'); await page.waitForTimeout(150); ok('paused means silent, even after a click', await page.evaluate(() => __baxhand.Snd.ac.state === 'suspended')); await page.focus('#resumeBtn');
  await page.keyboard.press('Enter'); await page.waitForTimeout(300); ok('Enter resumes and does not swing', await page.evaluate(() => !__baxhand.UI.paused && !__baxhand.UI.screen && !__baxhand.Game.players[0].holding && !__baxhand.Game.players[0].swing)); await page.evaluate(() => { __baxhand.View.on = false; });

  // ---------- cup ----------
  const cup = await page.evaluate(() => { const { Game, UI, store } = __baxhand, win = (w) => { T.run(6, () => Game.phase === 'serve'); let n = 0; while (Game.winner < 0 && n++ < 40) { Game.phase = 'rally'; Game.point(w, 'miss', Game.balls[0]); T.run(8, () => Game.phase === 'serve' || Game.winner >= 0); } T.run(8, () => UI.screen === 'overScreen'); return document.getElementById('overTitle').textContent; }, out = []; T.go(() => UI.cup('hank', 0)); out.push([Game.players[1].who, win(0), store.get('cup').round]); T.go(() => UI.next()); out.push([Game.players[1].who, win(1), store.get('cup').round]); T.go(() => UI.next()); out.push([Game.players[1].who, win(0), store.get('cup').round]); T.go(() => UI.next()); out.push([Game.players[1].who, win(0), store.get('cup', null), store.get('cups').hank]); T.see(); return out; });
  ok('cup: three opponents, a defeat repeats the round, then the hubcap', cup[0].join() === 'gertie,Round 1 won!,1' && cup[1].join() === 'twins,You lose!,1' && cup[2].join() === 'twins,Round 2 won!,2' && cup[3].join() === 'spitney,The cup is yours!,,1', cup);

  // ---------- a whole match between two machines, drawn now and then ----------
  const whole = await page.evaluate(() => { const { Game, UI } = __baxhand; T.match(['gertie', 'spitney']); const L = Game.players[1].brain.lv; Game.players[0].brain = new Brain(L, Game.players[0]); for (let i = 0; i < 90 && Game.winner < 0; i++) { T.run(10, () => Game.winner >= 0); if (i % 4 === 0) T.see(); } T.run(6, () => UI.screen === 'overScreen'); T.see(); return { t: Math.round(Game.t), games: Game.games, screen: UI.screen, rows: document.querySelectorAll('#overStats tr').length }; });
  ok('a match runs to its end and its page', whole.screen === 'overScreen' && Math.max(...whole.games) === 2 && whole.rows === 7, whole);

  // ---------- two people, one keyboard ----------
  await page.evaluate(() => { T.match(['hank', 'twins'], 'two'); Game.phase = 'rally'; Game.balls = []; }); await page.keyboard.down('KeyA'); await page.keyboard.down('ArrowRight'); await page.keyboard.down('Enter'); const both = await page.evaluate(() => { const x = Game.players.map((P) => P.p[0]); T.run(0.4); return Game.players.map((P, i) => [Math.sign(P.p[0] - x[i]), P.holding]); }); for (const k of ['KeyA', 'ArrowRight', 'Enter']) await page.keyboard.up(k);
  ok('two players: each has keys of their own', both.join() === '-1,false,1,true', both);
  await page.close();

  // ---------- touch, upright and flat ----------
  for (const [w, h] of [[390, 844], [844, 390]]) {
    const phone = await open('baxhand.html', { viewport: { width: w, height: h }, hasTouch: true, isMobile: true }); await until(phone, () => !!window.__baxhand && __baxhand.View.on && __baxhand.View.t > 0); await hold(phone);
    const out = await phone.evaluate(() => { const bad = []; const look = (id) => { for (const e of document.getElementById(id).querySelectorAll('button,a,h1,h2')) { const r = e.getBoundingClientRect(); if (e.offsetParent && (r.left < -1 || r.right > innerWidth + 1 || r.top < -1 || r.bottom > innerHeight + 1)) bad.push(id + ' ' + (e.id || e.textContent)); } }; look('menuScreen'); __baxhand.UI.choose('quick'); T.see(); look('pickScreen'); T.match(['hank', 'gertie']); T.see(); __baxhand.UI.pause(true); look('pauseScreen'); __baxhand.UI.pause(false); return bad; }); ok(`touch ${w}x${h}: nothing sticks out`, out.length === 0, out);
    // the first match explains itself: beside the other one, never over him, and not for ever
    const hint = await phone.evaluate(() => { const { Game, View, picture } = __baxhand, el = document.getElementById('hint'), see = (n) => { View.on = true; for (let i = 0; i < n; i++) picture(0.1); View.on = false; };
      __baxhand.Hints.left = {}; T.match(['hank', 'gertie']); see(20); const r = el.getBoundingClientRect(), F = Game.players[1], head = View.project([F.p[0], F.p[1], 2.4]), feet = View.project([F.p[0], F.p[1], 0]), P = Game.players[0], own = View.project([P.p[0], P.p[1], 0]);
      const over = !(r.right < head[0] - 20 || r.left > head[0] + 20 || r.bottom < head[1] || r.top > feet[1]), shown = !el.classList.contains('hidden'); see(70); return { shown, over, mine: own[0] > r.left && own[0] < r.right && own[1] > r.top && own[1] < r.bottom, after: !el.classList.contains('hidden'), r: [r.left, r.top, r.right, r.bottom].map(Math.round), head: head.map(Math.round), own: own.map(Math.round) }; });
    ok(`touch ${w}x${h}: the hint leaves both in sight and goes away`, hint.shown && !hint.over && !hint.mine && !hint.after, hint);
    // once in all: not again in the next match, and nothing stays standing when he has done what it says
    const once = await phone.evaluate(() => { const { Game, View, Hints, picture } = __baxhand, el = document.getElementById('hint'), see = (n) => { View.on = true; for (let i = 0; i < n; i++) picture(0.1); View.on = false; }, up = () => !el.classList.contains('hidden');
      T.match(['hank', 'gertie']); see(10); const again = up(); Hints.left = {}; T.match(['hank', 'gertie']); see(10); const fresh = up(); Hints.done('serve'); see(20); const after = up(); T.match(['hank', 'gertie']); see(10); return { again, fresh, after, next: up() }; });
    ok(`touch ${w}x${h}: every tip comes once, and goes when it is done`, !once.again && once.fresh && !once.after && !once.next, once);
    await phone.evaluate(() => { const at = (el, type, x, y, id) => el.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', clientX: x, clientY: y, bubbles: true, cancelable: true })), st = document.getElementById('stick'); at(st, 'pointerdown', 90, innerHeight - 100, 5); at(st, 'pointermove', 140, innerHeight - 100, 5); at(document.getElementById('swing'), 'pointerdown', innerWidth - 80, innerHeight - 90, 6); });
    const moved = await phone.evaluate(() => { const { Game } = __baxhand; Game.phase = 'rally'; Game.balls = []; const x = Game.players[0].p[0]; T.run(0.4); return { dx: Game.players[0].p[0] - x, hold: Game.players[0].holding }; }); ok(`touch ${w}x${h}: stick runs, a thumb on the right charges`, moved.dx > 0.2 && moved.hold, moved);
    // one thumb is enough: the legs go to the ball by themselves, a drag says where to, letting go hits
    const one = await phone.evaluate(() => { const { Game } = __baxhand, X = innerWidth - 90, Y = innerHeight - 90, at = (id, type, x, y, n) => document.getElementById(id).dispatchEvent(new PointerEvent(type, { pointerId: n, pointerType: 'touch', clientX: x, clientY: y, bubbles: true, cancelable: true })); at('stick', 'pointerup', 0, 0, 5); at('swing', 'pointerup', 0, 0, 6); const out = [];
      for (const s of [-1, 1]) { T.match(['hank', 'gertie']); let hit = null; Game.on('hit', (P, b) => { if (!P.id && !hit) hit = Game.landing(b); }); const b = T.feed(9), P = Game.players[0]; P.p = [-4, -11]; const from = P.p[0]; T.run(4, () => { const c = Game.coming(P); return c && c.d < Game.reach(P) && c.i < 24; }); at('swing', 'pointerdown', X, Y, 7); at('swing', 'pointermove', X + s * 50, Y, 7); T.run(4, () => { const c = Game.coming(P); return !c || c.i <= 3; }); const to = P.p[0]; at('swing', 'pointerup', X + s * 50, Y, 7); T.run(1, () => !!hit); out.push({ ran: +(to - from).toFixed(1), x: hit && +hit[0].toFixed(1) }); }
      return out; });
    ok(`touch ${w}x${h}: one thumb: runs by itself, aims with a drag, hits on letting go`, one.every((o) => o.ran > 1.5 && o.x !== null) && one[0].x < -1 && one[1].x > 1, one); await phone.close();
  }
});
