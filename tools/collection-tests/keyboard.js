'use strict';
// Keyboard use of XFIRE, IRONCLAD, UNDERWORKS, WARHEAD, LONGSHOT, BAXHAND and the COMIX start page: in every menu and dialog
// Tab reaches each control in reading order and nothing behind it, the focus shows,
// and Enter (Space too) does its thing exactly once. One way of drawing is enough
// (LONGSHOT and BAXHAND have no picture without WebGL, so they always get the software renderer).
process.env.MODE = process.env.MODE || 'canvas';
const { suite, frames, until, GL_ARGS } = require('./lib');
const { chromium } = require('playwright');

// helpers inside the page
const PAGE = () => {
  const CONTROLS = 'button, a[href], select, input, summary';
  const name = (e) => e.id || (e.dataset.level && 'level' + e.dataset.level) || (e.dataset.a && 'key' + e.dataset.s + e.dataset.a) || (e.dataset.mode && 'mode' + e.dataset.mode) || e.textContent.trim().slice(0, 24) || e.tagName;
  const look = (e) => { const s = getComputedStyle(e); return [s.boxShadow, s.borderTopColor, s.borderBottomColor, s.backgroundColor, ...[...e.children].map((c) => getComputedStyle(c).outlineStyle)].join('|'); };   // or a child of it shows the ring
  let base = new Map();
  window.__kb = {
    // the controls of a dialog, in document order
    list(id) {
      base = new Map([...document.querySelectorAll(CONTROLS)].map((e) => [e, look(e)]));
      return [...document.querySelectorAll('#' + id + ' :is(' + CONTROLS + ')')]
        .filter((e) => !e.disabled && e.getClientRects().length && getComputedStyle(e).visibility !== 'hidden').map(name);
    },
    at() {
      const e = document.activeElement;
      if (!e || e === document.body) return null;
      return { name: name(e), ring: getComputedStyle(e).outlineStyle !== 'none' || (base.has(e) && base.get(e) !== look(e)) };
    },
  };
};

// Tabs through what is open until the first stop comes round again
async function walk(page, ok, label, dialog) {
  await page.evaluate(() => document.activeElement && document.activeElement.blur());
  const want = await page.evaluate((id) => window.__kb.list(id), dialog);
  const got = [], faint = [];
  for (let i = 0; i < want.length * 2 + 6; i++) {
    await page.keyboard.press('Tab');
    const s = await page.evaluate(() => window.__kb.at());
    if (!s) continue;
    if (s.name === got[0]) break;
    got.push(s.name);
    if (!s.ring) faint.push(s.name);
  }
  const from = want.indexOf(got[0]), order = want.slice(from).concat(want.slice(0, from));
  ok(`${label}: Tab goes through its controls in order and nowhere else`, want.length > 0 && got.join() === order.join(), got.join() === order.join() ? want.length : { got, want });
  ok(`${label}: the focus shows on each`, faint.length === 0, faint.length ? faint : undefined);
}

// presses a key on a control and counts the clicks it made
async function press(page, selector, key = 'Enter') {
  await page.evaluate((sel) => {
    window.__clicks = 0;
    const e = document.querySelector(sel);
    const count = (ev) => { window.__clicks++; if (e.tagName === 'A') ev.preventDefault(); };   // stay on the page
    e.addEventListener('click', count);
    window.__uncount = () => e.removeEventListener('click', count);
  }, selector);
  await page.focus(selector);
  await page.keyboard.press(key);
  await frames(page);
  return page.evaluate(() => { window.__uncount(); return window.__clicks; });
}
const shown = (page, id) => page.evaluate((id) => !document.getElementById(id).classList.contains('hidden'), id);
const text = (page, id) => page.evaluate((id) => document.getElementById(id).textContent, id);

async function xfire({ ok, open }) {
  const page = await open(null);
  await page.addInitScript(PAGE);
  await page.goto(open.url('xfire.html'));
  await until(page, () => window.__xfireBooted && getComputedStyle(document.getElementById('goButton')).display !== 'none');
  await walk(page, ok, 'XFIRE loading', 'loadingScreen');
  ok('XFIRE: Enter on GO, once', (await press(page, '#goButton')) === 1 && (await shown(page, 'mainMenu')));
  await walk(page, ok, 'XFIRE menu', 'mainMenu');
  ok('XFIRE: Enter opens the setup', (await press(page, '#settingsBtn')) === 1 && (await shown(page, 'settingsMenu')));
  await walk(page, ok, 'XFIRE setup', 'settingsMenu');
  ok('XFIRE: Enter on Back', (await press(page, '#backBtn')) === 1 && (await shown(page, 'mainMenu')));
  await press(page, '#settingsBtn');
  await page.selectOption('#mapSizeSelect', 'small');
  ok('XFIRE: Enter starts one battle', (await press(page, '#startGameBtn')) === 1);
  await until(page, () => game.status === 'PLAYING' && typeof BattleFX !== 'undefined' && !BattleFX.loading);
  await page.keyboard.press('p');
  await walk(page, ok, 'XFIRE pause', 'pauseScreen');
  await page.focus('#combatSoundToggle');
  await page.keyboard.press('Space');
  ok('XFIRE: Space toggles a box, the pause stays', await page.evaluate(() => !document.getElementById('combatSoundToggle').checked && game.status === 'PAUSED'));
  ok('XFIRE: Enter resumes once', (await press(page, '#resumeBtn')) === 1 && (await page.evaluate(() => game.status)) === 'PLAYING');
  await page.evaluate(() => { game.units = game.units.filter((u) => u.playerId !== 0); game.buildings = game.buildings.filter((b) => b.playerId !== 0); checkLoseCondition(); });
  await walk(page, ok, 'XFIRE defeat', 'defeatScreen');
  ok('XFIRE: Enter retries once', (await press(page, '#retryBtn')) === 1 && (await page.evaluate(() => game.status)) === 'PLAYING');
  await page.evaluate(() => { game.units = game.units.filter((u) => u.playerId !== 1); game.buildings = game.buildings.filter((b) => b.playerId !== 1); checkWinCondition(); });
  await walk(page, ok, 'XFIRE victory', 'victoryScreen');
  ok('XFIRE: Enter to the menu', (await press(page, '#victoryScreen .menu-return')) === 1 && (await shown(page, 'mainMenu')));
}

async function ironclad({ ok, open }) {
  const page = await open(null);
  await page.addInitScript(PAGE);
  await page.goto(open.url('ironclad.html'));
  await page.waitForTimeout(1500);
  await walk(page, ok, 'IRONCLAD menu', 'menuScreen');
  ok('IRONCLAD: Enter deploys once', (await press(page, '#startBtn')) === 1);
  await until(page, () => game.state === 'playing');
  await page.keyboard.press('p');
  await walk(page, ok, 'IRONCLAD pause', 'pauseScreen');
  const before = await text(page, 'musicToggleBtn');
  ok('IRONCLAD: Enter switches the music once', (await press(page, '#musicToggleBtn')) === 1 && (await text(page, 'musicToggleBtn')) !== before);
  ok('IRONCLAD: Space switches it back', (await press(page, '#musicToggleBtn', 'Space')) === 1 && (await text(page, 'musicToggleBtn')) === before);
  ok('IRONCLAD: Enter resumes once', (await press(page, '#resumeBtn')) === 1 && (await page.evaluate(() => game.state)) === 'playing');
  await page.evaluate(() => { game.pu.shield = 0; game.player.invuln = 0; game.player.hp = 0; damagePlayer(1); });
  await until(page, () => !document.getElementById('overScreen').classList.contains('hidden'));
  await walk(page, ok, 'IRONCLAD end', 'overScreen');
  ok('IRONCLAD: Enter redeploys once', (await press(page, '#retryBtn')) === 1 && (await page.evaluate(() => game.state)) === 'playing');
  await page.keyboard.press('p');
  ok('IRONCLAD: Enter quits to the menu', (await press(page, '#quitBtn')) === 1 && (await shown(page, 'menuScreen')));
}

async function underworks({ ok, open }) {
  const page = await open(null);
  await page.addInitScript(PAGE);
  await page.goto(open.url('underworks.html'));
  await page.waitForTimeout(1500);
  const play = async () => {
    await until(page, () => state === 'play' || (state === 'intro' && S.intro.t > 20));
    if ((await page.evaluate(() => state)) === 'intro') { await page.keyboard.press('j'); await until(page, () => state === 'play'); }
    await page.evaluate(() => { for (const q of S.players) q.inv = 1e6; });
  };
  await walk(page, ok, 'UNDERWORKS menu', 'menuScreen');
  ok('UNDERWORKS: Enter opens the key screen', (await press(page, '#keysBtn')) === 1 && (await shown(page, 'coopScreen')));
  await walk(page, ok, 'UNDERWORKS key screen', 'coopScreen');
  const jump = '#kp1 .kbtn[data-a="jump"]';
  await page.focus(jump);
  await page.keyboard.press('Enter');
  await page.keyboard.press('g');
  ok('UNDERWORKS: Enter, then a key, rebinds it and keeps the focus', await page.evaluate((s) => document.activeElement === document.querySelector(s) && document.activeElement.textContent === 'G', jump),
    await page.evaluate((s) => document.querySelector(s).textContent, jump));
  await press(page, '#coopReset');
  ok('UNDERWORKS: Enter on Back', (await press(page, '#coopBack')) === 1 && (await shown(page, 'menuScreen')));
  ok('UNDERWORKS: Enter starts a level once', (await press(page, '#levelSelect .lvl[data-level="0"]')) === 1);
  await play();
  await page.keyboard.press('p');
  await walk(page, ok, 'UNDERWORKS pause', 'pauseScreen');
  ok('UNDERWORKS: Enter resumes once', (await press(page, '#resumeBtn')) === 1 && (await page.evaluate(() => state)) === 'play');
  await page.keyboard.press('p');
  ok('UNDERWORKS: Enter quits to the menu', (await press(page, '#quitBtn')) === 1 && (await shown(page, 'menuScreen')));

  // co-op: the game keys are swallowed while playing, the menus after it must not be
  await press(page, '#modeSel .mode[data-mode="2"]');
  await press(page, '#levelSelect .lvl[data-level="0"]');
  await walk(page, ok, 'UNDERWORKS co-op keys', 'coopScreen');
  ok('UNDERWORKS: Enter starts co-op once', (await press(page, '#coopGo')) === 1);
  await play();
  await page.keyboard.press('p');
  await walk(page, ok, 'UNDERWORKS co-op pause', 'pauseScreen');
  await press(page, '#quitBtn');
  await walk(page, ok, 'UNDERWORKS menu after co-op', 'menuScreen');
  await press(page, '#levelSelect .lvl[data-level="0"]');
  await press(page, '#coopGo');
  await play();
  await page.evaluate(() => gameOver());
  await walk(page, ok, 'UNDERWORKS game over', 'overScreen');
  ok('UNDERWORKS: Enter to the menu', (await press(page, '#overMenuBtn')) === 1 && (await shown(page, 'menuScreen')));
  await press(page, '#modeSel .mode[data-mode="1"]');
  await press(page, '#levelSelect .lvl[data-level="0"]');
  await play();
  await page.evaluate(() => levelComplete());
  await walk(page, ok, 'UNDERWORKS level complete', 'winScreen');
  ok('UNDERWORKS: Enter goes on to the next level once', (await press(page, '#nextBtn')) === 1 && (await page.evaluate(() => state === 'play' && G.level === 1)));
}

async function warhead({ ok, open }) {
  const page = await open(null);
  await page.addInitScript(PAGE);
  await page.goto(open.url('warhead.html'));
  await until(page, () => !!window.__warhead);
  await page.evaluate(() => { window.__starts = 0; const start = window.startGame; window.startGame = () => { window.__starts++; start(); }; });
  await walk(page, ok, 'WARHEAD menu', 'menuScreen');
  ok('WARHEAD: Enter on the link follows it and starts no game', (await press(page, '#menuScreen a.btn')) === 1 && (await page.evaluate(() => window.__starts === 0)));
  await press(page, '#startBtn');
  ok('WARHEAD: Enter starts one game', await page.evaluate(() => window.__starts === 1 && __warhead.game.state === 'play'));
  await page.keyboard.press('p');
  await walk(page, ok, 'WARHEAD pause', 'pauseScreen');
  const before = await text(page, 'musicToggleBtn');
  ok('WARHEAD: Space switches the music once', (await press(page, '#musicToggleBtn', 'Space')) === 1 && (await text(page, 'musicToggleBtn')) !== before);
  ok('WARHEAD: Enter resumes once', (await press(page, '#resumeBtn')) === 1 && (await page.evaluate(() => !__warhead.UI.paused)));
  await page.keyboard.press('p');
  ok('WARHEAD: Enter ends the game', (await press(page, '#quitBtn')) === 1 && (await shown(page, 'menuScreen')));
  await walk(page, ok, 'WARHEAD menu after a game', 'menuScreen');
  await press(page, '#startBtn', 'Space');
  ok('WARHEAD: Space starts one game', await page.evaluate(() => window.__starts === 2));
}

async function longshot({ ok }) {
  const browser = await chromium.launch({ args: GL_ARGS });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    page.on('pageerror', (e) => ok('LONGSHOT: page error', false, e.message.split('\n')[0]));
    await page.addInitScript(PAGE);
    await page.goto('file://' + require('./lib').ROOT + '/longshot.html?forge=1&flevel=2&fpx=0.06');
    await until(page, () => !!window.__longshot && __longshot.View.time > 0.1);
    // count the games started; a headless page gets no pointer lock
    await page.evaluate(() => { const { Game, UI } = __longshot; UI.lock = () => {}; window.__starts = 0; Game.listeners.push((n) => { if (n === 'start') window.__starts++; }); });
    const inert = (on) => page.evaluate((on) => ['menuScreen', 'pauseScreen', 'overScreen'].every((s) => document.getElementById(s).inert === (s !== on)), on);
    await walk(page, ok, 'LONGSHOT menu', 'menuScreen');
    ok('LONGSHOT: only the menu is in reach', await inert('menuScreen'));
    ok('LONGSHOT: Enter on the link follows it and starts no game', (await press(page, '#menuScreen a.btn')) === 1 && (await page.evaluate(() => window.__starts === 0)));
    ok('LONGSHOT: Enter starts one game', (await press(page, '#startBtn')) === 1 && (await page.evaluate(() => window.__starts === 1 && __longshot.Game.state === 'play')));
    await page.keyboard.press('p');
    await walk(page, ok, 'LONGSHOT pause', 'pauseScreen');
    ok('LONGSHOT: only the pause is in reach', await inert('pauseScreen'));
    for (const id of ['soundBtn', 'songBtn', 'sensBtn']) {
      const before = await text(page, id);
      ok(`LONGSHOT: Enter on ${id} switches once, Space once more`, (await press(page, '#' + id)) === 1 && (await text(page, id)) !== before && (await press(page, '#' + id, 'Space')) === 1 && (await shown(page, 'pauseScreen')));
    }
    ok('LONGSHOT: Enter resumes once, and fires no shot', (await press(page, '#resumeBtn')) === 1 && (await page.evaluate(() => !__longshot.UI.paused && __longshot.Game.shots === 0 && !__longshot.Game.want)));
    await page.evaluate(() => __longshot.Game.hurtBy(500, 'husk'));
    await until(page, () => !document.getElementById('overScreen').classList.contains('hidden'));
    await walk(page, ok, 'LONGSHOT end', 'overScreen');
    ok('LONGSHOT: only the end screen is in reach', await inert('overScreen'));
    ok('LONGSHOT: Enter plays again once', (await press(page, '#againBtn')) === 1 && (await page.evaluate(() => window.__starts === 2)));
    await page.keyboard.press('p');
    ok('LONGSHOT: Enter ends the game, the menu is back', (await press(page, '#quitBtn')) === 1 && (await shown(page, 'menuScreen')) && (await inert('menuScreen')));
  } finally { await browser.close(); }
}

async function baxhand({ ok }) {
  const browser = await chromium.launch({ args: GL_ARGS });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    page.on('pageerror', (e) => ok('BAXHAND: page error', false, e.message.split('\n')[0]));
    await page.addInitScript(PAGE);
    const root = 'file://' + require('./lib').ROOT + '/', game = root + 'baxhand.html?forge=1&flevel=2&fpx=0.06';

    await page.goto(root + 'comix.html');
    await page.evaluate(() => { document.querySelector('.page').id = 'shelf'; });
    await walk(page, ok, 'COMIX start page', 'shelf');
    ok('COMIX: Enter on the games, once each', (await press(page, '#baxhand')) === 1 && (await press(page, '#baxdrive')) === 1);
    ok('COMIX: Enter on the way back, once', (await press(page, '#back')) === 1);

    await page.goto(game);
    await until(page, () => !!window.__baxhand && __baxhand.View.on && __baxhand.View.t > 0);
    // count the matches started (the two mutants behind the menu are not one)
    await page.evaluate(() => { const { Game } = __baxhand; window.__starts = 0; Game.on('phase', (n) => { if (n === 'intro' && !Game.demo) window.__starts++; }); });
    const inert = (on) => page.evaluate((on) => ['menuScreen', 'pickScreen', 'pauseScreen', 'overScreen'].every((s) => document.getElementById(s).inert === (s !== on)), on);
    const starts = () => page.evaluate(() => window.__starts);
    await walk(page, ok, 'BAXHAND menu', 'menuScreen');
    ok('BAXHAND: only the menu is in reach', await inert('menuScreen'));
    ok('BAXHAND: Enter on the link follows it', (await press(page, '#menuScreen a.btn')) === 1 && (await starts()) === 0);
    ok('BAXHAND: Enter opens the four once', (await press(page, '#quickBtn')) === 1 && (await shown(page, 'pickScreen')));
    await walk(page, ok, 'BAXHAND choice', 'pickScreen');
    ok('BAXHAND: only the choice is in reach', await inert('pickScreen'));
    ok('BAXHAND: Enter takes a mutant once', (await press(page, '#card0')) === 1 && (await page.evaluate(() => __baxhand.UI.pick.who.length)) === 1);
    ok('BAXHAND: Space takes the second, one match starts', (await press(page, '#card1', 'Space')) === 1 && (await starts()) === 1);
    await page.keyboard.press('p');
    await walk(page, ok, 'BAXHAND pause', 'pauseScreen');
    ok('BAXHAND: only the pause is in reach', await inert('pauseScreen'));
    for (const id of ['soundBtn', 'musicBtn', 'fxBtn']) {
      const before = await text(page, id);
      ok(`BAXHAND: Enter on ${id} switches once, Space once more`, (await press(page, '#' + id)) === 1 && (await text(page, id)) !== before && (await press(page, '#' + id, 'Space')) === 1 && (await shown(page, 'pauseScreen')));
    }
    ok('BAXHAND: Enter resumes once, and does not swing', (await press(page, '#resumeBtn')) === 1 && (await page.evaluate(() => !__baxhand.UI.paused && !__baxhand.Game.players[0].holding && !__baxhand.Game.players[0].swing)));
    // the last point of the match
    await page.evaluate(() => { const { Game } = __baxhand; Game.ready(); Game.games = [1, 0]; Game.pts = [3, 0]; Game.phase = 'rally'; Game.point(0, 'miss', Game.balls[0]); });
    await until(page, () => __baxhand.UI.screen === 'overScreen', null, 180000);
    await walk(page, ok, 'BAXHAND end', 'overScreen');
    ok('BAXHAND: only the end screen is in reach', await inert('overScreen'));
    ok('BAXHAND: Enter starts one rematch', (await press(page, '#nextBtn')) === 1 && (await starts()) === 2);
    await page.keyboard.press('p');
    ok('BAXHAND: Enter gives up, the menu is back', (await press(page, '#quitBtn')) === 1 && (await shown(page, 'menuScreen')) && (await inert('menuScreen')));
  } finally { await browser.close(); }
}

async function baxdrive({ ok }) {
  const browser = await chromium.launch({ args: GL_ARGS });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    page.on('pageerror', (e) => ok('BAXDrive: page error', false, e.message.split('\n')[0]));
    await page.addInitScript(PAGE);
    await page.goto('file://' + require('./lib').ROOT + '/baxdrive.html?forge=1&flevel=2&fpx=0.06');
    await until(page, () => !!window.__baxdrive && __baxdrive.View.on && __baxdrive.View.t > 0);
    // count the races started (the one behind the menu is not one)
    await page.evaluate(() => { const { Race } = __baxdrive; window.__starts = 0; Race.on('start', () => { if (!Race.demo && !Race.o.lesson) window.__starts++; }); });
    const inert = (on) => page.evaluate((on) => ['menuScreen', 'pickScreen', 'trackScreen', 'pauseScreen', 'overScreen', 'licenceScreen'].every((s) => document.getElementById(s).inert === (s !== on)), on);
    const starts = () => page.evaluate(() => window.__starts);
    await walk(page, ok, 'BAXDrive menu', 'menuScreen');
    ok('BAXDrive: only the menu is in reach', await inert('menuScreen'));
    ok('BAXDrive: Enter on the link follows it', (await press(page, '#menuScreen a.btn')) === 1 && (await starts()) === 0);
    ok('BAXDrive: Enter starts the lesson once', (await press(page, '#learnBtn')) === 1 && (await page.evaluate(() => __baxdrive.Lesson.on && !__baxdrive.UI.screen)));
    await page.evaluate(() => { __baxdrive.Lesson.stop(); __baxdrive.UI.licence(); });
    await walk(page, ok, 'BAXDrive licence', 'licenceScreen');
    ok('BAXDrive: Enter opens the four once', (await press(page, '#licRace')) === 1 && (await shown(page, 'pickScreen')));
    await walk(page, ok, 'BAXDrive choice', 'pickScreen');
    ok('BAXDrive: only the choice is in reach', await inert('pickScreen'));
    ok('BAXDrive: Enter takes a mutant and opens the tracks once', (await press(page, '#card1')) === 1 && (await starts()) === 0 && (await shown(page, 'trackScreen')));
    await walk(page, ok, 'BAXDrive tracks', 'trackScreen');
    ok('BAXDrive: only the tracks are in reach', await inert('trackScreen'));
    ok('BAXDrive: Enter takes a track, one race starts there', (await press(page, '#track1')) === 1 && (await starts()) === 1 && (await page.evaluate(() => __baxdrive.Road.T.id === 'coal')));
    await page.keyboard.press('p');
    await walk(page, ok, 'BAXDrive pause', 'pauseScreen');
    ok('BAXDrive: only the pause is in reach', await inert('pauseScreen'));
    for (const id of ['soundBtn', 'musicBtn', 'fxBtn']) {
      const before = await text(page, id);
      ok(`BAXDrive: Enter on ${id} switches once, Space once more`, (await press(page, '#' + id)) === 1 && (await text(page, id)) !== before && (await press(page, '#' + id, 'Space')) === 1 && (await shown(page, 'pauseScreen')));
    }
    ok('BAXDrive: Enter resumes once, and uses nothing', (await press(page, '#resumeBtn')) === 1 && (await page.evaluate(() => !__baxdrive.UI.paused && !__baxdrive.Race.me().in.item && !__baxdrive.Race.me().in.fire)));
    // the player over the line, without driving there
    await page.evaluate(() => { const { Race, Road } = __baxdrive; Race.phase = 'race'; Race.me().prog = Race.laps * Road.L + 1; });
    await until(page, () => __baxdrive.UI.screen === 'overScreen', null, 180000);
    await walk(page, ok, 'BAXDrive end', 'overScreen');
    ok('BAXDrive: only the end screen is in reach', await inert('overScreen'));
    ok('BAXDrive: Enter starts one more race', (await press(page, '#nextBtn')) === 1 && (await starts()) === 2);
    await page.keyboard.press('p');
    ok('BAXDrive: Enter gives up, the menu is back', (await press(page, '#quitBtn')) === 1 && (await shown(page, 'menuScreen')) && (await inert('menuScreen')));
  } finally { await browser.close(); }
}

// a touch device with a keyboard: the on-screen buttons are out of reach behind the pause menu
async function touch({ ok, open }) {
  const games = [
    ['IRONCLAD', 'ironclad.html', 'hud', async (page) => { await page.tap('#startBtn'); await until(page, () => game.state === 'playing'); }],
    ['UNDERWORKS', 'underworks.html', 'touch', async (page) => {
      await press(page, '#levelSelect .lvl[data-level="0"]');
      await until(page, () => state === 'play' || (state === 'intro' && S.intro.t > 20));
      if ((await page.evaluate(() => state)) === 'intro') { await page.keyboard.press('j'); await until(page, () => state === 'play'); }
    }],
  ];
  for (const [name, file, hud, start] of games) {
    const page = await open(null, { hasTouch: true, viewport: { width: 1180, height: 820 } });
    await page.addInitScript(PAGE);
    await page.goto(open.url(file));
    await page.waitForTimeout(1500);
    await start(page);
    await page.keyboard.press('p');
    await walk(page, ok, name + ' pause on touch', 'pauseScreen');
    await press(page, '#resumeBtn');
    ok(name + ': the on-screen buttons are back after the pause', await page.evaluate((id) => !document.getElementById(id).inert, hud));
  }
}

suite(async ({ ok, open, mode }) => {
  // a blank page first, so that the helpers are in before the game's own scripts
  open.url = (file) => 'file://' + require('./lib').ROOT + '/' + file + mode.query;
  for (const game of [xfire, ironclad, underworks, warhead, longshot, baxhand, baxdrive, touch]) {
    try { await game({ ok, open }); }
    catch (e) { ok(game.name + ': no exception', false, e.message.split('\n')[0]); }
  }
});
