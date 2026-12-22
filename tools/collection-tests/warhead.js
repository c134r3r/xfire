'use strict';
// WARHEAD: plunge, 20 seconds of flippers in rhythm, pause, lose the last ball, a new
// game. The state is read through window.__warhead.
const { suite, frames, until } = require('./lib');

const onPlunger = () => __warhead.game.state === 'play' && __warhead.balls.some((b) => b.mode === 'play' && b.x > 503 && b.y > 900);
// steps the table without drawing: the bonus count takes minutes on a software renderer
const advance = (page, n) => page.evaluate((n) => { for (let i = 0; i < n; i++) __warhead.tick(); }, n);
async function plunge(page) {
  await page.keyboard.down('Space'); await page.waitForTimeout(700); await page.keyboard.up('Space');
}

suite(async ({ ok, open, mode }) => {
  const page = await open('warhead.html');
  await until(page, () => !!window.__warhead);
  await page.click('#startBtn');
  await until(page, onPlunger);
  if (mode.gl) ok('GPU table is on', await page.evaluate(() => __warhead.GLT.on));
  ok('game starts with ball 1', await page.evaluate(() => __warhead.game.ball === 1 && __warhead.game.score === 0 && document.getElementById('menuScreen').classList.contains('hidden')));

  await plunge(page);
  await until(page, () => __warhead.balls.some((b) => b.y < 600));
  ok('the ball is shot up the table', true);

  // 20 seconds: left and right in turn, a fresh ball is plunged again
  const t0 = await page.evaluate(() => __warhead.game.t);
  const end = Date.now() + 20000;
  let held = 0, presses = 0;
  while (Date.now() < end) {
    const side = presses++ % 2, key = side ? 'Slash' : 'KeyZ';
    await page.keyboard.down(key);
    await page.waitForTimeout(120);
    if (await page.evaluate((s) => __warhead.FL[s].held, side)) held++;
    await page.keyboard.up(key);
    await page.waitForTimeout(180);
    // the software renderer draws the GPU table at a few pictures per second (one step
    // each): step the table on between presses, so the ball really gets played
    if (mode.gl) await advance(page, 20);
    if (presses % 5 === 0 && (await page.evaluate(onPlunger))) await plunge(page);
  }
  const run = await page.evaluate((t0) => ({ ticks: __warhead.game.t - t0, state: __warhead.game.state, score: __warhead.game.score }), t0);
  ok('flippers answer every press', held > 0 && held >= presses - 8, { held, presses });
  ok('the table keeps running', run.ticks > 300 && run.score > 0, run);

  // pause
  await until(page, () => __warhead.game.state === 'play' || __warhead.game.state === 'bonus');
  await page.keyboard.press('p');
  const p = await page.evaluate(() => ({ paused: __warhead.UI.paused, t: __warhead.game.t, shown: !document.getElementById('pauseScreen').classList.contains('hidden') }));
  await page.waitForTimeout(700);
  ok('pause stops the table', p.paused && p.shown && (await page.evaluate(() => __warhead.game.t)) === p.t, p);
  await page.click('#resumeBtn');
  await until(page, (t) => !__warhead.UI.paused && __warhead.game.t > t, p.t);
  ok('resume runs on', true);

  // game over: the last ball drains without ball save
  await until(page, () => __warhead.game.state === 'play' && __warhead.balls.length > 0, null, 120000);
  await page.evaluate(() => {
    const { game, balls, Rules } = __warhead;
    Object.assign(game, { ball: 3, extraBalls: 0, ballSave: 0, mb: false, tilted: false });
    for (const b of [...balls]) Rules.event('drain', 0, b, 0);
  });
  await advance(page, 600);
  await until(page, () => __warhead.game.state === 'over' || __warhead.game.state === 'attract');
  ok('game over after the last ball', true);
  if (await page.evaluate(() => !!__warhead.game.entry)) for (let i = 0; i < 3; i++) await page.keyboard.press('Space');   // initials
  await advance(page, 300);
  await until(page, () => __warhead.game.state === 'attract' && !document.getElementById('menuScreen').classList.contains('hidden'));
  ok('back in the menu with high scores', await page.evaluate(() => document.querySelectorAll('#hiScores div').length === 5));

  await page.click('#startBtn');
  await until(page, onPlunger);
  ok('a new game starts fresh', await page.evaluate(() => __warhead.game.ball === 1 && __warhead.game.score === 0 && __warhead.balls.length === 1));

  await page.keyboard.press('p');
  await page.click('#quitBtn');
  ok('end game: back in the menu', await page.evaluate(() => __warhead.game.state === 'attract' && !document.getElementById('menuScreen').classList.contains('hidden')));

  // initials by touch: right half = next letter, launch button = take it
  const phone = await open('warhead.html', { viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });
  await until(phone, () => !!window.__warhead);
  await phone.tap('#startBtn');
  await until(phone, () => __warhead.game.state === 'play');
  await phone.evaluate(() => { const { game, balls, Rules } = __warhead; Object.assign(game, { ball: 3, extraBalls: 0, ballSave: 0, score: 99999999 }); for (const b of [...balls]) Rules.event('drain', 0, b, 0); });
  await advance(phone, 600);
  await until(phone, () => !!__warhead.game.entry);
  await phone.touchscreen.tap(330, 380);
  await until(phone, () => __warhead.game.entry.letters[0] === 1);
  const spot = await phone.evaluate(() => { const p = view.pads && view.pads.launch; return p ? [p.x + p.w / 2, p.y + p.h / 2] : [view.launch.x, view.launch.y]; });
  for (let i = 1; i <= 3; i++) { await phone.touchscreen.tap(...spot); await until(phone, (n) => (__warhead.game.entry ? __warhead.game.entry.pos : 3) === n, i); }
  ok('initials can be entered by touch', await phone.evaluate(() => __warhead.game.hiscores[0][0] === 'BAA'), await phone.evaluate(() => __warhead.game.hiscores[0]));
  await frames(page, 4);
  if (mode.gl) ok('GPU table still on', await page.evaluate(() => __warhead.GLT.on));
});
