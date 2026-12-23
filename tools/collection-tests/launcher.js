'use strict';
// Launcher: six playable tiles with all targets and pictures, a teaser and the locked one last, arrow keys, Enter, the last game
// stays chosen, tap-then-tap on touch, and over http the burning picture comes up.
const fs = require('fs');
const path = require('path');
const { suite, serve, frames, until, ROOT } = require('./lib');

const KEYS = ['xfire', 'ironclad', 'underworks', 'warhead', 'dustline', 'longshot'];
const state = (page) => page.evaluate(() => ({
  sel: document.querySelector('.tile.sel')?.dataset.key,
  title: document.getElementById('title').textContent.replace(/\s/g, ''),
  play: document.getElementById('play').getAttribute('href')
}));
const leftFor = async (page, file) => { await page.waitForURL((u) => u.pathname.endsWith('/' + file), { timeout: 30000, waitUntil: 'commit' }); return true; };

suite(async ({ ok, open, mode }) => {
  const page = await open('index.html');
  await until(page, () => document.querySelectorAll('.tile img').length === 8 && [...document.querySelectorAll('.tile img')].every((i) => i.complete && i.naturalWidth > 0));
  const tiles = await page.evaluate(() => [...document.querySelectorAll('a.tile')].map((t) => ({ key: t.dataset.key, href: t.getAttribute('href'), img: t.querySelector('img').getAttribute('src') })));
  ok('six playable tiles', tiles.length === 6 && KEYS.every((k, i) => tiles[i].key === k), tiles.map((t) => t.key));
  const missing = tiles.flatMap((t) => [t.href, t.img, `assets/collection/${t.key}.webp`]).filter((f) => !fs.existsSync(path.join(ROOT, f)));
  ok('every target and picture exists', missing.length === 0, missing);

  const off = await page.evaluate(() => { const t = document.querySelector('.strip > :last-child'); return { key: t.dataset.key, link: !!t.closest('a') || !!t.querySelector('a'), focusable: t.tabIndex >= 0 }; });
  ok('Neon Regent is last, no link, not focusable', off.key === 'neonregent' && !off.link && !off.focusable, off);
  await page.click('.tile.off'); await page.hover('.tile.off'); await page.waitForTimeout(500);
  const after = { sel: (await state(page)).sel, file: new URL(page.url()).pathname.split('/').pop() };
  ok('click and hover leave the choice alone', after.sel === 'xfire' && after.file === 'index.html', after);

  await page.click('.tile[data-key="nodimension"]'); await page.keyboard.press('Enter'); await page.waitForTimeout(700);
  const soon = await page.evaluate(() => ({ sel: document.querySelector('.tile.sel').dataset.key, href: document.getElementById('play').getAttribute('href'), label: document.getElementById('play').textContent, file: location.pathname.split('/').pop() }));
  ok('teaser: shown, nothing starts', soon.sel === 'nodimension' && soon.href === null && soon.label === 'Coming soon' && soon.file === 'index.html', soon);
  await page.hover('.tile[data-key="xfire"]'); await page.waitForTimeout(300);

  let s = await state(page);
  ok('starts on the first game', s.sel === 'xfire' && s.title === 'XFIRE' && s.play === 'xfire.html', s);
  await page.keyboard.press('ArrowRight'); await page.waitForTimeout(200);
  s = await state(page);
  ok('arrow right: next title and Play target', s.sel === 'ironclad' && s.title === 'IRONCLAD' && s.play === 'ironclad.html', s);
  await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowLeft'); await page.keyboard.press('ArrowRight'); await page.waitForTimeout(200);
  s = await state(page);
  ok('left and right again', s.sel === 'underworks' && s.title === 'UNDERWORKS' && s.play === 'underworks.html', s);

  await page.keyboard.press('ArrowUp');
  ok('arrow up: the way to the COMIX Edition', await page.evaluate(() => document.activeElement.id === 'edition' && document.activeElement.getAttribute('href') === 'comix.html') && fs.existsSync(path.join(ROOT, 'comix.html')));
  await page.keyboard.press('Enter');
  ok('Enter opens it', await leftFor(page, 'comix.html'));
  await page.goBack(); await page.waitForURL((u) => u.pathname.endsWith('/index.html')); await frames(page, 4);
  await page.keyboard.press('ArrowRight'); await page.keyboard.press('ArrowRight'); await page.waitForTimeout(200);
  await page.keyboard.press('ArrowUp'); await page.keyboard.press('ArrowDown');
  s = await state(page);
  ok('arrow down: back to the games', s.sel === 'underworks', s);

  await page.keyboard.press('Enter');
  ok('Enter starts it', await leftFor(page, 'underworks.html'));
  await page.waitForURL((u) => u.pathname.endsWith('/underworks.html'));   // loaded: going back in the middle of a page change fails now and then
  await page.goBack(); await page.waitForURL((u) => u.pathname.endsWith('/index.html'));
  await frames(page, 4);
  s = await state(page);
  ok('back: the game played last is chosen', s.sel === 'underworks' && s.title === 'UNDERWORKS', s);
  await page.goto(page.url()); await frames(page, 4);
  s = await state(page);
  ok('after a fresh load too', s.sel === 'underworks', s);
  await page.click('#play');
  ok('the Play button starts it', await leftFor(page, 'underworks.html'));

  // a finger has no hover: the first tap looks, the second plays
  const phone = await open('index.html', { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
  await until(phone, () => !!document.querySelector('.tile.sel'));
  await phone.tap('.tile[data-key="warhead"]'); await phone.waitForTimeout(900);
  s = await state(phone);
  ok('first tap chooses, does not start', s.sel === 'warhead' && phone.url().includes('index.html'), s);
  await phone.tap('.tile[data-key="warhead"]');
  ok('second tap starts', await leftFor(phone, 'warhead.html'));

  // over http: the picture on the GPU (without WebGL the plain pictures stay)
  const server = await serve();
  try {
    const web = await open('index.html', { url: server.url });
    if (mode.gl) {
      await until(web, () => !!(window.launcher && launcher.GL && launcher.GL.ready), null, 60000);
      ok('http: launcher.GL.ready', await web.evaluate(() => launcher.GL.ready && launcher.GL.on));
      await web.keyboard.press('ArrowRight'); await web.waitForTimeout(2000);
      ok('http: still running after a change of game', await web.evaluate(() => launcher.GL.on && document.getElementById('stage').classList.contains('live')));
    } else {
      await until(web, () => !!document.querySelector('.stage img.on'), null, 30000);
      ok('http: plain picture without WebGL', await web.evaluate(() => !launcher.GL && document.querySelector('.stage img.on').naturalWidth > 0));
    }
  } finally { server.close(); }
});
