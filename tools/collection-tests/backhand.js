'use strict';
// BACKHAND and the start page of the COMIX Edition: links, menus with keys, the rules (played through the
// buttons, time moved by hand so that a slow machine changes nothing), cup, two players, touch. The balance
// between the mutants has its own check: backhand-balance.js.
const fs = require('fs');
const path = require('path');
const { suite, until, ROOT } = require('./lib');

// the page's loop stands still; T.run(seconds, until) moves the rules, T.see() draws one picture
const hold = (page) => page.evaluate(() => {
  const { Game, View, UI, Input, picture } = window.__backhand; View.on = false;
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
  ok('comix: the game is chosen, targets and pictures exist', links.focus === 'backhand' && [...links.all, ...links.imgs].every((f) => fs.existsSync(path.join(ROOT, f))), links);
  await shelf.keyboard.press('ArrowDown'); ok('comix: arrow down goes to the way back', await shelf.evaluate(() => document.activeElement.id === 'back' && document.activeElement.getAttribute('href') === 'index.html'));
  await shelf.keyboard.press('ArrowUp'); await shelf.keyboard.press('Enter'); await shelf.waitForURL((u) => u.pathname.endsWith('/backhand.html'), { waitUntil: 'commit' }); ok('comix: Enter starts BACKHAND', true); await shelf.close();

  const page = await open('backhand.html');
  if (!mode.gl) {
    await until(page, () => !document.getElementById('noGl').classList.contains('hidden'));
    ok('without WebGL: says so, only the way back is left', await page.evaluate(() => /needs it/.test(document.getElementById('noGl').textContent) && [...document.querySelectorAll('#menuScreen button, #menuScreen a')].filter((e) => e.offsetParent).map((e) => e.getAttribute('href')).join() === 'comix.html')); return;
  }
  await until(page, () => !!window.__backhand && __backhand.View.on && __backhand.View.t > 0);

  // ---------- menus ----------
  const now = () => page.evaluate(() => ({ screen: __backhand.UI.screen, focus: document.activeElement.id, phase: __backhand.Game.phase, demo: __backhand.Game.demo }));
  let s = await now(); ok('menu: the cup is chosen, two mutants play behind it', s.screen === 'menuScreen' && s.focus === 'cupBtn' && s.demo, s);
  await page.keyboard.press('Enter'); s = await now(); ok('Enter opens the four', s.screen === 'pickScreen' && s.focus === 'card0', s);
  await page.keyboard.press('ArrowRight'); ok('arrow right: Hank and what he can do', await page.evaluate(() => document.activeElement.id === 'card1' && /Handsome Hank[\s\S]*Long arms/.test(document.getElementById('bio').textContent)));
  await page.keyboard.press('Escape'); s = await now(); ok('Escape goes back', s.screen === 'menuScreen', s);
  await hold(page); await page.evaluate(() => { __backhand.UI.choose('two'); T.see(); }); await page.keyboard.press('Enter'); const second = await page.evaluate(() => ({ off: document.getElementById('card0').disabled, focus: document.activeElement.id, title: document.getElementById('pickTitle').textContent })); ok('two players: the first one\'s mutant is taken', second.off && second.focus === 'card1' && /Player 2/.test(second.title), second);

  // ---------- one button: hold and let go ----------
  const serves = await page.evaluate(() => { const { Game, Input } = __backhand, out = []; for (const t of [0.05, 0.45, 1.05]) { T.match(['hank', 'gertie']); Input.keys.Space = true; T.run(t); const c = Game.players[0].charge; Input.keys.Space = false; T.run(2, () => Game.phase === 'rally'); out.push({ c: +c.toFixed(2), v: Math.round(Math.hypot(...Game.balls[0].v)) }); } return out; });
  ok('the longer the button is held, the harder the serve', serves[0].v < serves[1].v && serves[1].v < serves[2].v && serves[2].c === 1, serves);
  const shot = (t, how) => page.evaluate(([t, how]) => { const { Game, Input } = __backhand; let h = null; Game.on('hit', (P, b, x) => { if (P.id === 0) h = x; }); T.match(['hank', 'gertie']); T.feed(1.4); const P = Game.players[0], b = Game.balls[0]; Input.keys.Space = true; P.in.hit = true; T.run(4, () => { const c = Game.look(P, b, 200); if (!c || (t !== null && c.i / 60 <= t)) { Input.keys.Space = false; return true; } return !!h; }); if (t === null) T.run(1, () => !!h); Input.keys.Space = false; if (how === 'back') { Input.keys.KeyS = true; } T.run(1, () => !!h); Input.keys.KeyS = false; return h && { perfect: !!h.perfect, turbo: !!h.turbo, lob: !!h.lob, charge: +h.charge.toFixed(2), kmh: h.kmh }; }, [t, how]);
  const perfect = await shot(0.05), early = await shot(0.35), lazy = await shot(null), lob = await shot(0.05, 'back');
  ok('full charge, let go as the ring closes: a turbo ball', perfect && perfect.perfect && perfect.turbo, perfect); ok('let go too early: neither perfect nor turbo', early && !early.perfect && !early.turbo && early.kmh < perfect.kmh, early); ok('never let go: he swings by himself, but not perfectly', lazy && !lazy.perfect && !lazy.turbo, lazy); ok('stick back while hitting: a lob', lob && lob.lob && !lob.turbo, lob);
  await page.evaluate(() => T.see());

  // ---------- what the balls do ----------
  const two = await page.evaluate(() => { const { Game } = __backhand; T.match(['hank', 'gertie']); T.feed(1.2); Game.change(Game.balls[0], 'double'); const n = Game.live().length; Game.players[0].p = [-7, -15]; Game.players[0].v = [0, 0]; T.run(6, () => !Game.live().length); return { n, pts: Game.pts.slice() }; });
  ok('double: two balls, two points', two.n === 2 && two.pts[0] + two.pts[1] === 2, two);
  const bomb = await page.evaluate(() => { const { Game } = __backhand; T.match(['hank', 'gertie']); const b = T.feed(0.25); Game.change(b, 'bomb'); const lit = b.kind; b.fuse = 0.2; T.run(3, () => Game.stats.booms > 0); const r = { lit, booms: Game.stats.booms, craters: Game.craters.length, state: Game.players[0].state, pts: Game.pts.slice() }; T.see(); T.run(2.5); T.see(); return { ...r, back: Game.players[0].state === '' && Game.players[0].z === 0 }; });
  ok('bomb: goes off on the near side, costs the point, throws him up, leaves a hole', bomb.lit === 'bomb' && bomb.booms === 1 && bomb.craters === 1 && bomb.state === 'air' && bomb.pts[1] === 1 && bomb.back, bomb);
  const wire = await page.evaluate(() => { const { Game, Input } = __backhand; T.match(['hank', 'gertie']); Game.phase = 'rally'; Game.balls = []; Game.players[0].p = [0, -3]; Input.keys.KeyW = true; const hurt = T.run(2, () => Game.players[0].state === 'ouch'); Input.keys.KeyW = false; return { hurt, y: +Game.players[0].p[1].toFixed(2) }; }); ok('running into the barbed wire hurts', wire.hurt && wire.y < -0.6, wire);
  const specials = await page.evaluate(() => { const { Game, Input, ORDER } = __backhand, out = {}; for (const w of ORDER) { T.match([w, ORDER.find((o) => o !== w)]); let used = false; Game.on('special', (P) => { if (P.id === 0) used = true; }); Game.players[0].rage = 1; T.feed(1.3); Input.tap[0].special = true; Input.keys.Space = true; T.run(4, () => { const c = Game.look(Game.players[0], Game.balls[0], 200); return used || !c || c.i <= 3; }); Input.keys.Space = false; T.run(1, () => used); T.see(); T.run(1); out[w] = used && Game.players[0].rage < 1; } return out; });
  ok('all four specials go off', Object.values(specials).every(Boolean), specials);

  // ---------- pause ----------
  await page.evaluate(() => { T.match(['twins', 'spitney']); __backhand.View.on = true; }); await page.keyboard.press('KeyP'); s = await now(); const t0 = await page.evaluate(() => __backhand.Game.t); await page.waitForTimeout(400);
  ok('P stops the match, Resume is chosen', s.screen === 'pauseScreen' && s.focus === 'resumeBtn' && t0 === await page.evaluate(() => __backhand.Game.t), s);
  await page.keyboard.press('Enter'); await page.waitForTimeout(300); ok('Enter resumes and does not swing', await page.evaluate(() => !__backhand.UI.paused && !__backhand.UI.screen && !__backhand.Game.players[0].holding && !__backhand.Game.players[0].swing)); await page.evaluate(() => { __backhand.View.on = false; });

  // ---------- cup ----------
  const cup = await page.evaluate(() => { const { Game, UI, store } = __backhand, win = (w) => { T.run(6, () => Game.phase === 'serve'); let n = 0; while (Game.winner < 0 && n++ < 40) { Game.phase = 'rally'; Game.point(w, 'miss', Game.balls[0]); T.run(8, () => Game.phase === 'serve' || Game.winner >= 0); } T.run(8, () => UI.screen === 'overScreen'); return document.getElementById('overTitle').textContent; }, out = []; T.go(() => UI.cup('hank', 0)); out.push([Game.players[1].who, win(0), store.get('cup').round]); T.go(() => UI.next()); out.push([Game.players[1].who, win(1), store.get('cup').round]); T.go(() => UI.next()); out.push([Game.players[1].who, win(0), store.get('cup').round]); T.go(() => UI.next()); out.push([Game.players[1].who, win(0), store.get('cup', null), store.get('cups').hank]); T.see(); return out; });
  ok('cup: three opponents, a defeat repeats the round, then the hubcap', cup[0].join() === 'gertie,Round 1 won!,1' && cup[1].join() === 'twins,You lose!,1' && cup[2].join() === 'twins,Round 2 won!,2' && cup[3].join() === 'spitney,The cup is yours!,,1', cup);

  // ---------- a whole match between two machines, drawn now and then ----------
  const whole = await page.evaluate(() => { const { Game, UI } = __backhand; T.match(['gertie', 'spitney']); const L = Game.players[1].brain.lv; Game.players[0].brain = new Brain(L, Game.players[0]); for (let i = 0; i < 90 && Game.winner < 0; i++) { T.run(10, () => Game.winner >= 0); if (i % 4 === 0) T.see(); } T.run(6, () => UI.screen === 'overScreen'); T.see(); return { t: Math.round(Game.t), games: Game.games, screen: UI.screen, rows: document.querySelectorAll('#overStats tr').length }; });
  ok('a match runs to its end and its page', whole.screen === 'overScreen' && Math.max(...whole.games) === 2 && whole.rows === 7, whole);

  // ---------- two people, one keyboard ----------
  await page.evaluate(() => { T.match(['hank', 'twins'], 'two'); Game.phase = 'rally'; Game.balls = []; }); await page.keyboard.down('KeyA'); await page.keyboard.down('ArrowRight'); await page.keyboard.down('Enter'); const both = await page.evaluate(() => { const x = Game.players.map((P) => P.p[0]); T.run(0.4); return Game.players.map((P, i) => [Math.sign(P.p[0] - x[i]), P.holding]); }); for (const k of ['KeyA', 'ArrowRight', 'Enter']) await page.keyboard.up(k);
  ok('two players: each has keys of their own', both.join() === '-1,false,1,true', both);
  await page.close();

  // ---------- touch, upright and flat ----------
  for (const [w, h] of [[390, 844], [844, 390]]) {
    const phone = await open('backhand.html', { viewport: { width: w, height: h }, hasTouch: true, isMobile: true }); await until(phone, () => !!window.__backhand && __backhand.View.on && __backhand.View.t > 0); await hold(phone);
    const out = await phone.evaluate(() => { const bad = []; const look = (id) => { for (const e of document.getElementById(id).querySelectorAll('button,a,h1,h2')) { const r = e.getBoundingClientRect(); if (e.offsetParent && (r.left < -1 || r.right > innerWidth + 1 || r.top < -1 || r.bottom > innerHeight + 1)) bad.push(id + ' ' + (e.id || e.textContent)); } }; look('menuScreen'); __backhand.UI.choose('quick'); T.see(); look('pickScreen'); T.match(['hank', 'gertie']); T.see(); __backhand.UI.pause(true); look('pauseScreen'); __backhand.UI.pause(false); return bad; }); ok(`touch ${w}x${h}: nothing sticks out`, out.length === 0, out);
    await phone.evaluate(() => { const at = (el, type, x, y, id) => el.dispatchEvent(new PointerEvent(type, { pointerId: id, pointerType: 'touch', clientX: x, clientY: y, bubbles: true, cancelable: true })), st = document.getElementById('stick'); at(st, 'pointerdown', 90, innerHeight - 100, 5); at(st, 'pointermove', 140, innerHeight - 100, 5); at(document.getElementById('tHit'), 'pointerdown', 1, 1, 6); });
    const moved = await phone.evaluate(() => { const { Game } = __backhand; Game.phase = 'rally'; Game.balls = []; const x = Game.players[0].p[0]; T.run(0.4); return { dx: Game.players[0].p[0] - x, hold: Game.players[0].holding }; }); ok(`touch ${w}x${h}: stick runs, button charges`, moved.dx > 0.2 && moved.hold, moved); await phone.close();
  }
});
