'use strict';
// Pictures of the launcher and of XFIRE, IRONCLAD, UNDERWORKS and WARHEAD (menu, game,
// pause, end) in the common window sizes, into tools/collection-tests/out/ - to be
// looked at. It also lists buttons that are not wholly in view and, on the touch
// sizes, buttons lower than 40 px.
//   node tools/collection-tests/screenshots.js [launcher xfire ironclad underworks warhead]
//   SIZES=844x390,1280x720   only these sizes
//   MODE=webgl               with the GPU graphics (software renderer, slow)
const fs = require('fs');
const path = require('path');
const { chromium } = require('playwright');
const { ROOT, OUT, until, frames } = require('./lib');

const DESK = ['1280x720', '1366x768', '1920x1080', '2560x1440'], TOUCH = ['844x390', '390x844', '820x1180'];
const SIZES = process.env.SIZES ? process.env.SIZES.split(',') : [...DESK, ...TOUCH];
const GL = process.env.MODE === 'webgl';
const QUERY = GL ? '?forge=1&flevel=0&fpx=0.6' : '?forge=0';
const wait = (p, ms) => p.waitForTimeout(ms);
const click = (p, id) => p.evaluate((id) => document.getElementById(id).click(), id);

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
    await p.evaluate(() => { togglePause(); gameOver(); });
    await wait(p, 900);
    await shot('end');
    await p.evaluate(() => { document.getElementById('overScreen').classList.add('hidden'); G.levelStart = G.levelStart || { time: 0, kills: 0, finishers: 0, deaths: 0 }; levelComplete(); });
    await wait(p, 900);
    await shot('won');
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
  const browser = await chromium.launch({ args: GL ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] : [] });
  let bad = 0;
  for (const size of SIZES) for (const name of names) {
    const [width, height] = size.split('x').map(Number), touch = TOUCH.includes(size);
    const context = await browser.newContext({ viewport: { width, height }, hasTouch: touch, isMobile: touch });
    const page = await context.newPage();
    page.on('pageerror', (e) => { bad++; console.log('PAGEERROR', size, name, e.message.split('\n')[0]); });
    const shot = async (screen) => {
      await frames(page);
      await page.screenshot({ path: path.join(OUT, `${GL ? 'gl-' : ''}${size}-${name}-${screen}.png`) });
      const list = await page.evaluate(CHECK, touch);
      if (list.length) console.log('check', size, name, screen, list.join(', '));
    };
    try { await GAMES[name](page, shot, (game) => 'file://' + ROOT + '/' + game + '.html' + (game === 'index' ? '' : QUERY)); }
    catch (e) { bad++; console.log('FAIL', size, name, e.message.split('\n')[0]); }
    await context.close();
  }
  await browser.close();
  console.log(bad ? 'FAILED ' + bad : 'done: ' + OUT);
  process.exitCode = bad ? 1 : 0;
})();
