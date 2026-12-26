'use strict';
// Pictures of the launcher and of XFIRE, IRONCLAD, UNDERWORKS, WARHEAD, LONGSHOT, BAXHAND and BAXDrive (menu, game,
// pause, end) in the common window sizes, into tools/collection-tests/out/ - to be
// looked at. It also lists buttons that are not wholly in view and, on the touch
// sizes, buttons lower than 40 px.
//   node tools/collection-tests/screenshots.js [launcher xfire ironclad underworks warhead longshot baxhand baxdrive]
// LONGSHOT, BAXHAND and BAXDrive have no picture without WebGL: they always get the software renderer.
//   SIZES=844x390,1280x720   only these sizes
//   MODE=webgl               with the GPU graphics (software renderer, slow)
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const { ROOT, OUT, until, frames, GL_ARGS } = require('./lib');

const DESK = ['1280x720', '1366x768', '1920x1080', '2560x1440'], TOUCH = ['844x390', '390x844', '820x1180'];
const SIZES = process.env.SIZES ? process.env.SIZES.split(',') : [...DESK, ...TOUCH];
const GL = process.env.MODE === 'webgl';
const QUERY = GL ? '?forge=1&flevel=0&fpx=0.6' : '?forge=0';
const wait = (p, ms) => p.waitForTimeout(ms);
const click = (p, id) => p.evaluate((id) => document.getElementById(id).click(), id);
const NEEDS_GL = ['longshot', 'baxhand', 'baxdrive'];

// each game: walks through its screens and calls shot(name) on each one
const GAMES = {
  async launcher(p, shot, file) {
    await p.goto(file('index'));
    await wait(p, 1500);
    await shot('menu');
  },
  async xfire(p, shot, file) {
    await p.goto(file('xfire'));
    await until(p, () => window.__xfireBooted && getComputedStyle(document.getElementById('goButton')).display !== 'none');
    await click(p, 'goButton');
    await wait(p, 900);
    await shot('menu');
    await click(p, 'settingsBtn');
    await wait(p, 600);
    await shot('setup');
    await p.evaluate(() => { document.getElementById('mapSizeSelect').value = 'small'; document.getElementById('startGameBtn').click(); });
    await until(p, () => game.status === 'PLAYING' && typeof BattleFX !== 'undefined' && !BattleFX.loading);
    await wait(p, 2500);
    await p.evaluate(() => { game.selection = [game.buildings.find((b) => b.playerId === 0 && b.type === 'hq')]; renderSelectionPanel(); });
    await wait(p, 500);
    await shot('game');
    await p.evaluate(() => togglePause());
    await wait(p, 700);
    await shot('pause');
    await click(p, 'helpBtn');
    await wait(p, 300);
    await shot('help');
    await click(p, 'helpBackBtn');
    await p.evaluate(() => {
      togglePause();
      game.units = game.units.filter((u) => u.playerId !== 0); game.buildings = game.buildings.filter((b) => b.playerId !== 0);
      checkLoseCondition();
    });
    await wait(p, 900);
    await shot('end');
  },
  async ironclad(p, shot, file) {
    await p.goto(file('ironclad'));
    await wait(p, 3500);
    await shot('menu');
    await p.evaluate(() => startGame());
    await wait(p, 4000);
    await shot('game');
    await p.evaluate(() => togglePause());
    await wait(p, 700);
    await shot('pause');
    await click(p, 'helpBtn');
    await wait(p, 300);
    await shot('help');
    await click(p, 'helpBackBtn');
    await p.evaluate(() => { togglePause(); game.pu.shield = 0; game.player.invuln = 0; game.player.hp = 0; damagePlayer(1); });
    await until(p, () => !document.getElementById('overScreen').classList.contains('hidden'));
    await wait(p, 900);
    await shot('end');
  },
  async underworks(p, shot, file) {
    await p.goto(file('underworks'));
    await wait(p, 2000);
    await shot('menu');
    await p.evaluate(() => startGame(0));
    await until(p, () => state === 'intro' && S.intro.t > 20);
    await wait(p, 400);
    await shot('intro');
    await p.keyboard.press('j');
    await until(p, () => state === 'play');
    await p.evaluate(() => { for (const q of S.players) q.inv = 1e6; });
    await wait(p, 2500);
    await shot('game');
    await p.evaluate(() => togglePause());
    await wait(p, 700);
    await shot('pause');
    await click(p, 'helpBtn');
    await wait(p, 300);
    await shot('help');
    await click(p, 'helpBackBtn');
    await p.evaluate(() => { togglePause(); gameOver(); });
    await wait(p, 900);
    await shot('end');
    await p.evaluate(() => { document.getElementById('overScreen').classList.add('hidden'); G.levelStart = G.levelStart || { time: 0, kills: 0, finishers: 0, deaths: 0 }; levelComplete(); });
    await wait(p, 900);
    await shot('won');
  },
  async longshot(p, shot) {
    await p.goto('file://' + ROOT + '/longshot.html?forge=1&flevel=1&fpx=0.6');
    await until(p, () => !!window.__longshot && __longshot.View.time > 0.1, null, 180000);
    await shot('menu');
    await p.evaluate(() => { __longshot.UI.lock = () => {}; document.getElementById('startBtn').click(); });
    // a software renderer is far too slow to play: hold the loop, step the rules, draw once
    const draw = () => p.evaluate(() => { const { View, Hud } = __longshot; View.draw(0.1); View.draw(0.1); Hud.draw(0.1); });
    // a wave on the way, with wind, so that every readout is there
    await p.evaluate(() => { const { Game, Horde, UI } = __longshot; UI.paused = true; Game.wave = 3; Game.nextWave(); Game.wind = Game.windTo = 6; for (const m of Horde.list) m.wake = m.t + 1; for (let i = 0; i < 180; i++) Game.tick(); });
    await draw();
    await shot('game');
    // the banner gone: the first hint stands where it belongs
    await p.evaluate(() => document.getElementById('banner').classList.remove('on'));
    await wait(p, 700);
    await shot('hint');
    await p.evaluate(() => { const { Game, Horde, City, add, sub, anglesOf } = __longshot; const m = Horde.list.find((o) => City.sees(Game.eye(), add(o.p, [0, 0, 1.2]))) || Horde.list[0]; [Game.yaw, Game.pitch] = anglesOf(sub(add(m.p, [0, 0, 1.2]), Game.eye())); Game.setScope(true); [Game.yaw, Game.pitch] = anglesOf(sub(add(m.p, [0, 0, 1.2]), Game.eye())); for (let i = 0; i < 60; i++) Game.tick(); });
    await draw();
    await shot('scope');
    await p.evaluate(() => { __longshot.UI.paused = false; __longshot.UI.pause(true); });
    await wait(p, 700);
    await shot('pause');
    await click(p, 'helpBtn');
    await wait(p, 300);
    await shot('help');
    await click(p, 'helpBackBtn');
    await p.evaluate(() => { __longshot.UI.pause(false); Object.assign(__longshot.Game, { score: 184350, kills: 143, heads: 61, shots: 201, hits: 150, longest: 612, wave: 12 }); __longshot.Game.hurtBy(500, 'husk'); });
    await until(p, () => !document.getElementById('overScreen').classList.contains('hidden'), null, 180000);
    await wait(p, 900);
    await shot('end');
  },
  async baxhand(p, shot) {
    await p.goto('file://' + ROOT + '/comix.html');
    await wait(p, 600);
    await shot('shelf');
    await p.goto('file://' + ROOT + '/baxhand.html?forge=1&flevel=1&fpx=1.2');
    await until(p, () => !!window.__baxhand && __baxhand.View.on && __baxhand.View.t > 0, null, 180000);
    // a software renderer is far too slow to play: hold the loop, step the rules, draw now and then
    await p.evaluate(() => {
      const { Game, View, UI, picture } = __baxhand;
      View.on = false;
      window.T = {
        run(sec, stop) { for (let i = 0; i < sec * 60; i++) { Game.tick(); for (const a of UI.actors) a.update(1 / 60, Game); if (i % 6 === 0) { View.on = true; picture(0.1); View.on = false; } if (stop && stop()) return; } },
        see() { View.on = true; picture(1 / 60); View.on = false; },
        match() { __baxhand.Comic.smears = []; View.on = true; UI.go({ mode: 'quick', who: ['hank', 'gertie'], level: 1, need: 2 }); View.on = false; },
        // the far player plays a dirty trick on the near one
        trick(who, turn) { T.match(); Game.phase = 'rally'; const F = Game.players[1], b = Game.balls[0] || { p: [0, 0, 3], v: [0, 0, 0] }; F.who = who; F.st = __baxhand.MUTANTS[who]; F.turn = turn; F.brain = null; UI.actors[1] = new __baxhand.Actor(who, F); Game.players[0].p = [0, -11]; Game.special(F, b); Game.balls = []; },
      };
    });
    const see = () => p.evaluate(() => T.see());
    await see(); await shot('menu');
    await p.evaluate(() => { __baxhand.UI.choose('quick'); T.see(); }); await see(); await shot('pick');
    await p.evaluate(() => { T.match(); T.run(1.4); }); await shot('vs');
    await p.evaluate(() => T.run(6, () => __baxhand.Game.phase === 'serve')); await p.evaluate(() => T.run(0.6)); await shot('serve');
    await p.evaluate(() => { const { Game } = __baxhand; Game.players[0].brain = new Brain(Game.players[1].brain.lv, Game.players[0]); T.run(8, () => Game.rally >= 2); T.run(0.3); }); await shot('rally');
    for (const [name, who, turn, sec] of [['frost', 'hank', 1, 0.3], ['dump', 'gertie', 1, 1.2], ['ice', 'spitney', 1, 1]]) {
      await p.evaluate(([who, turn, sec]) => { T.trick(who, turn); T.run(sec); }, [who, turn, sec]);
      await shot(name);
    }
    await p.evaluate(() => { T.match(); T.run(6, () => __baxhand.Game.phase === 'serve'); T.run(0.6); __baxhand.UI.pause(true); T.see(); }); await shot('pause');
    await p.evaluate(() => { const { Game, UI } = __baxhand; UI.pause(false); Game.ready(); Game.games = [1, 0]; Game.pts = [3, 0]; Game.phase = 'rally'; Game.point(0, 'miss', Game.balls[0]); T.run(8, () => UI.screen === 'overScreen'); T.run(1); });
    await see(); await shot('end');
  },
  async baxdrive(p, shot) {
    await p.goto('file://' + ROOT + '/baxdrive.html?forge=1&flevel=1&fpx=1.2');
    await until(p, () => !!window.__baxdrive && __baxdrive.View.on && __baxdrive.View.t > 0, null, 180000);
    await p.evaluate(() => {
      const { Race, View, UI, Lesson, Brain, picture } = __baxdrive; View.on = false;
      window.T = {
        run(sec, stop) { for (let i = 0; i < sec * 60; i++) { Race.tick(); if (i % 4 === 0) { for (const d of UI.dolls) d.update(1 / 15); if (!Race.demo) __baxdrive.Show.chase(1 / 15); } if (stop && stop()) break; } __baxdrive.Comic.clear(); T.see(); },
        see() { for (let i = 0; i < 4; i++) picture(1 / 60); },
        go(f) { View.on = true; f(); View.on = false; },
        lesson(i) { T.go(() => UI.learn()); Lesson.i = i; Lesson.show(); T.run(1.2); },
        // the player in a slide, h seconds into it
        slide(h) { const c = Race.me(); c.brain = null; Object.assign(c, { side: -1, hold: h, air: false }); c.in.x = 1; c.in.fire = true; T.see(); },
        race() { T.go(() => UI.go('spitney', 0)); Race.me().brain = new Brain(Race.me(), 2); T.run(6, () => Race.phase === 'race'); },
        track(i, sec) { T.go(() => UI.go('spitney', i)); Race.me().brain = new Brain(Race.me(), 1); T.run(6, () => Race.phase === 'race'); T.run(sec); },
      };
    });
    const step = async (name, f, arg) => { await p.evaluate(f, arg); await wait(p, 150); await shot(name); };
    await step('menu', () => T.see());
    await step('lesson', () => T.lesson(0)); await step('letgo', () => { T.lesson(3); T.slide(1); });
    await step('licence', () => { __baxdrive.Lesson.stop(); __baxdrive.UI.licence(); T.see(); });
    await step('pick', () => { __baxdrive.UI.choose(); T.see(); });
    await step('tracks', () => { __baxdrive.UI.where(); T.see(); });
    await step('grid', () => { T.go(() => __baxdrive.UI.go('spitney', 0)); T.run(2.4); });
    await step('race', () => { T.race(); T.run(9); }); await step('boost', () => { __baxdrive.Race.fire(__baxdrive.Race.me(), 2); T.run(0.15); });
    await step('mine', () => T.track(1, 13)); await step('city', () => T.track(2, 7)); await step('loop', () => T.track(3, 9)); await step('ring', () => T.run(40, () => __baxdrive.Race.me().s > __baxdrive.Road.loop.cross - 40));
    await step('pause', () => { __baxdrive.UI.pause(true); T.see(); });
    await step('end', () => { __baxdrive.UI.pause(false); T.run(200, () => __baxdrive.UI.screen === 'overScreen'); T.see(); });
  },
  async warhead(p, shot, file) {
    await p.goto(file('warhead'));
    await until(p, () => !!window.__warhead);
    await wait(p, GL ? 6000 : 2000);
    await shot('menu');
    await click(p, 'startBtn');
    await until(p, () => __warhead.balls.some((b) => b.y > 900));
    await wait(p, GL ? 6000 : 2000);
    await p.evaluate(() => { const g = __warhead.game; Object.assign(g, { arm: 2, locks: 1, lanes: [true, false, false], bonusX: 3, plungedOnce: true, score: 12345670, missionLit: true }); g.at = [280, 500]; __warhead.addScore(2500000); });
    await wait(p, GL ? 2000 : 450);
    await shot('game');
    await p.evaluate(() => __warhead.UI.setPaused(true));
    await wait(p, 700);
    await shot('pause');
    await click(p, 'helpBtn');
    await wait(p, 300);
    await shot('help');
    await click(p, 'helpBackBtn');
    await p.evaluate(() => {
      __warhead.UI.setPaused(false);
      const { game, balls, Rules } = __warhead;
      Object.assign(game, { ball: 3, extraBalls: 0, ballSave: 0, mb: false, tilted: false });
      for (const b of [...balls]) Rules.event('drain', 0, b, 0);
      for (let i = 0; i < 600; i++) __warhead.tick();
    });
    await wait(p, GL ? 3000 : 800);
    await shot('end');
  },
  async dustline(p, shot, file) {
    await p.goto(file('dustline'));
    await p.evaluate(() => localStorage.clear());
    await p.reload();
    await until(p, () => !document.getElementById('newBtn').disabled);
    await click(p, 'newBtn');
    await wait(p, 800);
    await shot('menu');
    await p.evaluate(() => setPaused(true));
    await wait(p, 500);
    await shot('pause');
    await click(p, 'helpBtn');
    await wait(p, 300);
    await shot('help');
    await click(p, 'helpBackBtn');
    await p.evaluate(() => setPaused(false));
  },
};

// Lists buttons that are not wholly in view (outside the window, or below the fold
// of a scrolling panel) and, on touch sizes, buttons lower than 40 px.
const CHECK = (touch) => [...document.querySelectorAll('button, a.btn, .btn, select, [role="button"]')].flatMap((e) => {
  const r = e.getBoundingClientRect(), s = getComputedStyle(e);
  if (!r.width || !r.height || s.visibility === 'hidden' || e.closest('.hidden, [hidden], [inert]')) return [];
  let box = { top: 0, left: 0, bottom: innerHeight, right: innerWidth };
  for (let p = e.parentElement; p; p = p.parentElement) {
    if (!/auto|scroll|hidden/.test(getComputedStyle(p).overflowY) || p === document.body || p === document.documentElement) continue;
    const b = p.getBoundingClientRect();
    box = { top: Math.max(box.top, b.top), left: Math.max(box.left, b.left), bottom: Math.min(box.bottom, b.bottom), right: Math.min(box.right, b.right) };
  }
  const out = r.top < box.top - 1 || r.left < box.left - 1 || r.bottom > box.bottom + 1 || r.right > box.right + 1;
  const x = r.x + r.width / 2, y = r.y + r.height / 2;
  if (!out) {
    const top = document.elementFromPoint(x, y);
    if (top && top !== e && !e.contains(top) && !top.contains(e)) return [];   // covered by another screen
  }
  const low = touch && r.height < 39.5;
  return out || low ? [`${e.id || e.className || e.tagName}:${Math.round(r.width)}x${Math.round(r.height)}${out ? ' not in view' : ''}`] : [];
});

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const names = process.argv.slice(2).length ? process.argv.slice(2) : Object.keys(GAMES);
  const browser = await chromium.launch({ args: GL ? GL_ARGS : [] });
  const glBrowser = !GL && names.some((n) => NEEDS_GL.includes(n)) ? await chromium.launch({ args: GL_ARGS }) : browser;
  let bad = 0;
  for (const size of SIZES) for (const name of names) {
    const [width, height] = size.split('x').map(Number), touch = TOUCH.includes(size);
    const context = await (NEEDS_GL.includes(name) ? glBrowser : browser).newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch });
    const page = await context.newPage();
    page.on('pageerror', (e) => { bad++; console.log('PAGEERROR', size, name, e.message.split('\n')[0]); });
    const shot = async (screen) => {
      await frames(page);
      await page.screenshot({ path: path.join(OUT, `${GL || NEEDS_GL.includes(name) ? 'gl-' : ''}${size}-${name}-${screen}.png`) });
      const list = await page.evaluate(CHECK, touch);
      if (list.length) console.log('check', size, name, screen, list.join(', '));
    };
    try { await GAMES[name](page, shot, (game) => 'file://' + ROOT + '/' + game + '.html' + (game === 'index' ? '' : QUERY)); }
    catch (e) { bad++; console.log('FAIL', size, name, e.message.split('\n')[0]); }
    await context.close();
  }
  if (glBrowser !== browser) await glBrowser.close();
  await browser.close();
  console.log(bad ? 'FAILED ' + bad : 'done: ' + OUT);
  process.exitCode = bad ? 1 : 0;
})();
