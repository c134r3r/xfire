'use strict';
// IRONCLAD: deploy, drive, shoot, pause, lose, redeploy, quit to the menu.
const { suite, until } = require('./lib');

const playing = (page) => until(page, () => game.state === 'playing' && game.time > 5, null, 150000);
const steps = async (page, n) => { const t = await page.evaluate(() => game.time); await until(page, (t) => game.time >= t, t + n, 120000); };

suite(async ({ ok, open, mode }) => {
  const page = await open('ironclad.html');
  await page.click('#startBtn');
  await playing(page);
  if (mode.gl) ok('GPU desert is on', await page.evaluate(() => !!FX && !FX.dead && FX.bakeProgress() === 1));
  ok('HUD over the game', await page.evaluate(() => document.getElementById('menuScreen').classList.contains('hidden') && document.body.classList.contains('ingame')));

  // drive
  const from = await page.evaluate(() => ({ x: game.player.x, y: game.player.y }));
  await page.keyboard.down('w'); await page.keyboard.down('d');
  await steps(page, 60);
  await page.keyboard.up('w'); await page.keyboard.up('d');
  const moved = await page.evaluate((f) => Math.hypot(game.player.x - f.x, game.player.y - f.y), from);
  ok('the tank drives', moved > 40, Math.round(moved));

  // shoot: count the rounds that leave the barrel (they may hit something at once)
  await page.evaluate(() => { window.__shots = 0; const a = game.bullets, push = Array.prototype.push; a.push = function (...x) { window.__shots += x.length; return push.apply(this, x); }; });
  await page.mouse.move(900, 300);
  await page.mouse.down();
  await steps(page, 60);
  await page.mouse.up();
  const shots = await page.evaluate(() => window.__shots);
  ok('the gun fires', shots >= 3, shots);

  // pause
  await page.keyboard.press('p');
  const t = await page.evaluate(() => ({ state: game.state, time: game.time, shown: !document.getElementById('pauseScreen').classList.contains('hidden') }));
  await page.waitForTimeout(700);
  ok('pause stops the game', t.state === 'paused' && t.shown && (await page.evaluate(() => game.time)) === t.time, t);
  await page.click('#resumeBtn');
  await steps(page, 10);
  ok('resume runs on', await page.evaluate(() => game.state === 'playing' && document.getElementById('pauseScreen').classList.contains('hidden')));

  // lose: no hull left, the next hit ends it
  await page.evaluate(() => { game.pu.shield = 0; game.player.invuln = 0; game.player.hp = 0; damagePlayer(1); });
  ok('the tank burns out', await page.evaluate(() => game.state === 'dying' && game.player.dead));
  await until(page, () => game.state === 'over', null, 120000);
  ok('game over screen with the numbers', await page.evaluate(() => !document.getElementById('overScreen').classList.contains('hidden') && document.getElementById('finalWave').textContent === '1'));

  // again
  await page.click('#retryBtn');
  await playing(page);
  const again = await page.evaluate(() => ({ hp: game.player.hp, score: game.score, wave: game.wave, dead: game.player.dead, over: !document.getElementById('overScreen').classList.contains('hidden') }));
  ok('redeploy starts a new run', again.hp === 100 && again.wave === 1 && !again.dead && !again.over, again);
  await steps(page, 30);
  ok('faster displays: tank and camera are drawn between two steps', await page.evaluate(() => {
    const p = game.player, c = game.cam, from = [p.x, c.x, p.hull];
    remember(); p.x += 4; c.x += 2; p.hull += 0.1;
    const undo = between(0.25), mid = [p.x, c.x, p.hull]; undo();
    const end = [p.x, c.x, p.hull], near = (a, b) => a.every((v, i) => Math.abs(v - from[i] - b[i]) < 1e-6);
    [p.x, c.x, p.hull] = from;
    return near(mid, [1, 0.5, 0.025]) && near(end, [4, 2, 0.1]);
  }));

  await page.keyboard.press('p');
  await page.click('#quitBtn');
  ok('quit: back in the menu', await page.evaluate(() => game.state === 'menu' && !document.getElementById('menuScreen').classList.contains('hidden')));
  if (mode.gl) ok('GPU desert still on', await page.evaluate(() => !FX.dead));
});
