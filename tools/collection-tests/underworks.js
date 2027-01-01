'use strict';
// UNDERWORKS: every level can be picked with an empty save, start level 1 (intro skipped
// with a key), then every section of every level for 60 pictures, co-op, pause and "restart section".
const { suite, frames, until } = require('./lib');

// the intro ends at a real key press once it has run for a moment
async function skipIntro(page) {
  await until(page, () => state === 'intro' && S.intro.t > 20);
  await page.keyboard.press('j');
  await until(page, () => state === 'play');
}

suite(async ({ ok, open, mode }) => {
  const page = await open('underworks.html');
  for (const l of [1, 2]) {
    await page.click(`.lvl[data-level="${l}"]`, { timeout: 5000 });
    ok(`level ${l + 1} can be picked with an empty save`, await page.evaluate((l) => state === 'play' && G.level === l && G.section === 0, l));
    await page.reload();
  }
  await page.click('.lvl[data-level="0"]');
  await skipIntro(page);
  if (mode.gl) ok('GPU stage is on', await page.evaluate(() => FX.on));
  ok('level 1 starts after the intro', await page.evaluate(() => G.level === 0 && G.section === 0 && S.players.length === 1 && !document.body.classList.contains('intro')));

  const levels = await page.evaluate(() => LEVELS.map((l) => l.sections.length));
  ok('three levels', levels.length === 3, levels);
  for (let l = 0; l < levels.length; l++) for (let s = 0; s < levels[l]; s++) {
    await page.evaluate(([l, s]) => { state = 'play'; beginLevel(l, s); for (const p of S.players) p.inv = 1e6; }, [l, s]);
    await frames(page, 60);
    const r = await page.evaluate(() => ({ name: S.def.name, mode: S.mode, level: G.level, section: G.section, time: S.time, state }));
    ok(`level ${l + 1} section ${s + 1} runs: ${r.name}`, r.level === l && r.section === s && r.time >= 20 && r.state === 'play', r);
  }

  // back to the menu, then two players on one keyboard
  await page.keyboard.press('p');
  await page.click('#quitBtn');
  ok('quit: back in the menu', await page.evaluate(() => state === 'menu' && !document.getElementById('menuScreen').classList.contains('hidden')));
  await page.click('#modeSel .mode[data-mode="2"]');
  await page.click('.lvl[data-level="0"]');
  ok('co-op shows the key check first', await page.isVisible('#coopScreen'));
  await page.click('#coopGo');
  await skipIntro(page);
  const from = await page.evaluate(() => S.players.map((p) => p.x));
  ok('two pilots', from.length === 2 && (await page.evaluate(() => S.coop && G.coop)), from);
  await page.keyboard.down('d'); await page.keyboard.down('ArrowRight');
  const t0 = await page.evaluate(() => S.time);
  await until(page, (t) => S.time > t + 40, t0);
  await page.keyboard.up('d'); await page.keyboard.up('ArrowRight');
  const to = await page.evaluate(() => S.players.map((p) => p.x));
  ok('each pilot has own keys', to[0] > from[0] + 10 && to[1] > from[1] + 10, [from, to]);

  // pause, restart the section
  await page.keyboard.press('p');
  const p = await page.evaluate(() => ({ state, time: S.time, shown: !document.getElementById('pauseScreen').classList.contains('hidden') }));
  await page.waitForTimeout(600);
  ok('pause stops the game', p.state === 'paused' && p.shown && (await page.evaluate(() => S.time)) === p.time, p);
  await page.click('#resumeBtn');
  ok('resume', await page.evaluate(() => state === 'play'));
  await page.keyboard.press('p');
  await page.click('#restartBtn');
  const r = await page.evaluate(() => ({ state, time: S.time, hp: G.php, x: S.players.map((q) => q.x), start: S.L.start.x, shown: !document.getElementById('pauseScreen').classList.contains('hidden') }));
  ok('restart section starts it anew', r.state === 'play' && !r.shown && r.time < p.time && r.hp[0] === 6 && r.hp[1] === 6 && Math.abs(r.x[0] - r.start) < 30, r);
  await frames(page, 20);
  if (mode.gl) ok('GPU stage still on', await page.evaluate(() => FX.on));
});
