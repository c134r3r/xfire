'use strict';
// The "Effects" switch: a choice made in one game survives a reload and decides whether
// that game draws with the GPU. No ?forge= in the address here, so the saved choice counts;
// software WebGL counts as a GPU only when the choice is "on".
process.env.MODE = 'webgl';
const { suite, until, ROOT } = require('./lib');

const URL = (game) => 'file://' + ROOT + '/' + game + '.html?flevel=0&fpx=0.3';

// how to get from a fresh page to the pause menu, and whether the GPU draws there
const PAUSE = {
  ironclad: {
    go: async (p) => { await p.click('#startBtn'); await until(p, () => game.state === 'playing'); },
    gpu: () => !!FX && FX.on,
  },
  underworks: {
    go: async (p) => {
      await p.click('.lvl[data-level="0"]');
      await until(p, () => state === 'intro' && S.intro.t > 20);
      await p.keyboard.press('j');
      await until(p, () => state === 'play');
    },
    gpu: () => FX.on,
  },
  warhead: {
    go: async (p) => { await until(p, () => !!window.__warhead); await p.click('#startBtn'); await until(p, () => __warhead.game.state === 'play'); },
    gpu: () => __warhead.GLT.on,
  },
  dustline: {
    go: async (p) => {
      await until(p, () => !document.getElementById('newBtn').disabled);
      await p.click((await p.isVisible('#contBtn')) ? '#contBtn' : '#newBtn');   // the first visit left a saved campaign
      await until(p, () => game.mode === 'map');
    },
    gpu: () => Forge.supported(),   // the GPU battlefield is only built for a battle
  },
};

async function xfireSetup(p) {
  await until(p, () => window.__xfireBooted && getComputedStyle(document.getElementById('goButton')).display !== 'none');
  await p.click('#goButton');
  await p.click('#settingsBtn');
}
async function xfireBattle(p) {
  await p.selectOption('#mapSizeSelect', 'small');
  await p.selectOption('#tutorialSelect', 'off');
  await p.click('#startGameBtn');
  await until(p, () => game.status === 'PLAYING' && typeof BattleFX !== 'undefined' && !BattleFX.loading);
}

suite(async ({ ok, open }) => {
  for (const [name, game] of Object.entries(PAUSE)) {
    const page = await open(null);
    const pause = async () => { await game.go(page); await page.keyboard.press('p'); await page.waitForSelector('#fxBtn', { state: 'visible' }); };
    const read = async () => ({ button: await page.textContent('#fxBtn'), note: await page.textContent('#fxNote'), gpu: await page.evaluate(game.gpu) });
    await page.goto(URL(name));
    await pause();
    let r = await read();
    ok(`${name}: starts on auto, with the hint`, r.button === 'Effects: auto' && /next start/.test(r.note), r);
    await page.click('#fxBtn'); await page.click('#fxBtn');
    ok(`${name}: two presses choose off`, (await page.textContent('#fxBtn')) === 'Effects: off');
    await page.reload();
    await pause();
    r = await read();
    ok(`${name}: off after a reload, no GPU, reason shown`, r.button === 'Effects: off' && !r.gpu && /switched off/.test(r.note), r);
    await page.click('#fxBtn'); await page.click('#fxBtn');
    await page.reload();
    await pause();
    r = await read();
    ok(`${name}: on after a reload, GPU draws`, r.button === 'Effects: on' && r.gpu && !/GPU graphics off/.test(r.note), r);
    await page.context().close();
  }

  // LONGSHOT draws with WebGL in any case: "off" means its lowest quality. No flevel here,
  // a pinned quality would win over the choice.
  const ls = await open(null);
  await ls.goto('file://' + ROOT + '/longshot.html?fpx=0.06');
  const lsPause = async () => {
    await until(ls, () => !!window.__longshot && __longshot.View.on);
    await ls.evaluate(() => { __longshot.UI.lock = () => {}; });
    await ls.click('#startBtn');
    await until(ls, () => __longshot.Game.state === 'play');
    await ls.keyboard.press('p');
    await ls.waitForSelector('#fxBtn', { state: 'visible' });
  };
  await lsPause();
  ok('longshot: starts on auto, with the hint', (await ls.textContent('#fxBtn')) === 'Effects: auto' && /next start/.test(await ls.textContent('#fxNote')));
  await ls.click('#fxBtn'); await ls.click('#fxBtn');
  await ls.reload();
  await lsPause();
  const low = await ls.evaluate(() => ({ button: document.getElementById('fxBtn').textContent, level: __longshot.View.level }));
  ok('longshot: off after a reload, lowest quality', low.button === 'Effects: off' && low.level === 2, low);
  await ls.context().close();

  // BAXHAND has no picture without WebGL: "off" means its lowest quality, as in LONGSHOT. Here "auto"
  // finds only the software renderer and refuses, so the visit starts with "on" chosen
  const bh = await open(null);
  await bh.goto('file://' + ROOT + '/baxhand.html?fpx=0.06');
  await bh.evaluate(() => localStorage.setItem('xfire-forge', 'on'));
  const bhPause = async () => {
    await bh.reload();
    await until(bh, () => !!window.__baxhand && __baxhand.View.on);
    await bh.click('#quickBtn'); await bh.click('#card0'); await bh.click('#card1');
    await bh.keyboard.press('p');
    await bh.waitForSelector('#fxBtn', { state: 'visible' });
  };
  await bhPause();
  ok('baxhand: the choice "on" is shown', (await bh.textContent('#fxBtn')) === 'Effects: on' && /next start/.test(await bh.textContent('#fxNote')));
  await bh.click('#fxBtn');
  await bhPause();
  const bhLow = await bh.evaluate(() => ({ button: document.getElementById('fxBtn').textContent, level: __baxhand.View.level, on: __baxhand.View.on }));
  ok('baxhand: off after a reload, lowest quality, still playable', bhLow.button === 'Effects: off' && bhLow.level === 2 && bhLow.on, bhLow);
  await bh.context().close();

  // BAXDrive the same way
  const bf = await open(null);
  await bf.goto('file://' + ROOT + '/baxdrive.html?fpx=0.06');
  await bf.evaluate(() => localStorage.setItem('xfire-forge', 'on'));
  const bfPause = async () => {
    await bf.reload();
    await until(bf, () => !!window.__baxdrive && __baxdrive.View.on && document.body.classList.contains('ready'));
    await bf.click('#raceBtn'); await bf.click('#card0'); await bf.click('#track0');
    await bf.keyboard.press('p');
    await bf.waitForSelector('#fxBtn', { state: 'visible' });
  };
  await bfPause();
  ok('baxdrive: the choice "on" is shown', (await bf.textContent('#fxBtn')) === 'Effects: on' && /next start/.test(await bf.textContent('#fxNote')));
  await bf.click('#fxBtn');
  await bfPause();
  const bfLow = await bf.evaluate(() => ({ button: document.getElementById('fxBtn').textContent, level: __baxdrive.View.level, on: __baxdrive.View.on }));
  ok('baxdrive: off after a reload, lowest quality, still playable', bfLow.button === 'Effects: off' && bfLow.level === 2 && bfLow.on, bfLow);
  await bf.context().close();

  const page = await open(null);
  const read = async () => ({ value: await page.inputValue('#effectsSelect'), note: await page.textContent('#effectsNote') });
  await page.goto(URL('xfire'));
  await xfireSetup(page);
  let r = await read();
  ok('xfire: starts on auto, with the hint', r.value === 'auto' && /next start/.test(r.note), r);
  for (const [choice, gpu] of [['off', false], ['on', true]]) {
    await page.selectOption('#effectsSelect', choice);
    await page.reload();
    await xfireSetup(page);
    r = await read();
    ok(`xfire: ${choice} after a reload`, r.value === choice && /switched off/.test(r.note) === !gpu, r);
    await xfireBattle(page);
    const on = await page.evaluate(() => BattleFX.on);
    ok(`xfire: battlefield ${gpu ? 'with' : 'without'} the GPU`, on === gpu, on);
    await page.reload();
    await xfireSetup(page);
  }
});
