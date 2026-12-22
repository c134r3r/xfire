'use strict';
// XFIRE: GO, skirmish on a small map, build a barracks, train and move a unit, pause,
// quit, start a second battle on a medium map.
const { suite, frames, until } = require('./lib');

const running = (page) => until(page, () => game.status === 'PLAYING' && typeof BattleFX !== 'undefined' && !BattleFX.loading);
// runs the simulation ahead without drawing (construction and training take many seconds)
const advance = (page, ticks) => page.evaluate((n) => { for (let i = 0; i < n && game.status === 'PLAYING'; i++) update(1 / 60); }, ticks);

async function battle(page, size, faction) {
  await page.click('#settingsBtn');
  await page.selectOption('#mapSizeSelect', size);
  await page.selectOption('#enemyFactionSelect', faction);
  await page.selectOption('#tutorialSelect', 'off');
  await page.selectOption('#timeLimitSelect', 'unlimited');
  await page.click('#startGameBtn');
  await running(page);
  await frames(page, 4);
}

suite(async ({ ok, open, mode }) => {
  const page = await open('xfire.html');
  await until(page, () => window.__xfireBooted && getComputedStyle(document.getElementById('goButton')).display !== 'none');
  await page.click('#goButton');
  await page.waitForSelector('#mainMenu:not(.hidden)');

  await battle(page, 'small', 'evolved');
  if (mode.gl) ok('GPU battlefield is on', await page.evaluate(() => BattleFX.on));
  let a = await page.evaluate(() => ({ size: getMapSize(), tick: game.tick, time: game.timeElapsed, units: game.units.length, buildings: game.buildings.length }));
  ok('small map is set up', a.size === 32 && a.units >= 6 && a.buildings >= 4, a);
  await page.waitForTimeout(1500);
  const b = await page.evaluate(() => ({ tick: game.tick, time: game.timeElapsed }));
  ok('the battle runs', b.tick > a.tick && b.time > a.time, b);

  // build a barracks on free ground next to the HQ, by clicking sidebar and map
  await page.mouse.move(400, 300);
  await page.click('#buildMenu .build-btn:nth-child(3)');
  ok('barracks ghost follows the pointer', await page.evaluate(() => game.placingBuilding === 'barracks'));
  const site = await page.evaluate(() => {
    const hq = game.buildings.find((b) => b.playerId === 0 && b.type === 'hq'), s = BUILDING_TYPES.barracks.size, box = canvas.getBoundingClientRect();
    for (let r = 2; r < 12; r++) for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const tx = hq.tx + dx, ty = hq.ty + dy;
      if (buildBlockReason('barracks', tx, ty, 0)) continue;
      const p = worldToScreen(tx + (s % 2) / 2, ty + (s % 2) / 2);   // what placementTile() turns into this tile
      if (p.x < 60 || p.y < 60 || p.x > box.width - 60 || p.y > box.height - 60) continue;
      return { x: box.left + p.x, y: box.top + p.y };
    }
    return null;
  });
  ok('a building site is free', !!site);
  if (site) await page.mouse.click(site.x, site.y);
  ok('barracks is being built', await page.evaluate(() => game.buildings.some((b) => b.playerId === 0 && b.type === 'barracks' && b.isUnderConstruction)));
  await page.mouse.move(400, 300);
  await advance(page, 1200);
  ok('barracks finished', await page.evaluate(() => hasBuilding(0, 'barracks')));

  await page.click('#buildTabs .build-tab[data-tab="infantry"]');
  await frames(page);
  const before = await page.evaluate(() => game.units.filter((u) => u.playerId === 0).map((u) => u.id));
  await page.click('#buildMenu .build-btn:nth-child(1)');
  ok('unit queued', await page.evaluate(() => game.buildings.some((b) => b.playerId === 0 && b.productionQueue.length === 1)));
  await advance(page, 1500);
  const unit = await page.evaluate((known) => { const u = game.units.find((u) => u.playerId === 0 && !known.includes(u.id)); return u && u.id; }, before);
  ok('unit trained', !!unit);

  // pick it and send it away with the right mouse button
  if (unit) {
    const at = await page.evaluate((id) => {
      const u = game.units.find((u) => u.id === id);
      centerCameraOn(u.x, u.y);
      const s = worldToScreen(u.x, u.y), box = canvas.getBoundingClientRect();
      return { x: box.left + s.x, y: box.top + s.y - UNIT_TYPES[u.type].size * 0.6 * getZoom(), from: { x: u.x, y: u.y } };
    }, unit);
    await page.mouse.move(at.x, at.y);
    await frames(page);
    await page.mouse.down(); await page.mouse.up();
    const sel = await page.evaluate(() => game.selection.map((s) => s.id));
    ok('unit selected by clicking it', sel.length === 1, sel);
    const to = await page.evaluate(() => {
      const u = game.selection[0], box = canvas.getBoundingClientRect();
      // a free tile a few steps away that is on the screen
      for (const [dx, dy] of [[4, 4], [-4, 4], [4, -4], [-4, -4], [5, 0], [0, 5], [-5, 0], [0, -5]]) {
        const x = u.x + dx, y = u.y + dy, p = nearestWalkable(x, y, 1);
        if (!p || x < 1 || y < 1 || x > getMapSize() - 2 || y > getMapSize() - 2) continue;
        const s = worldToScreen(x, y);
        if (s.x > 60 && s.y > 60 && s.x < box.width - 60 && s.y < box.height - 60) return { x: box.left + s.x, y: box.top + s.y };
      }
      return null;
    });
    if (to) await page.mouse.click(to.x, to.y, { button: 'right' });
    await page.mouse.move(400, 300);
    const id = sel[0];
    const moving = await page.evaluate((id) => { const u = game.units.find((u) => u.id === id); return { x: u.x, y: u.y, order: u.targetX !== undefined }; }, id);
    await advance(page, 240);
    const moved = await page.evaluate(({ id, from }) => { const u = game.units.find((u) => u.id === id); return u ? Math.hypot(u.x - from.x, u.y - from.y) : -1; }, { id, from: moving });
    ok('unit obeys the move order', !!to && moving.order && moved > 1, { order: moving.order, moved });
  }

  // pause and resume with the key, quit from the pause menu
  await page.keyboard.press('p');
  a = await page.evaluate(() => ({ status: game.status, shown: !document.getElementById('pauseScreen').classList.contains('hidden'), tick: game.tick }));
  await page.waitForTimeout(600);
  ok('pause stops the battle', a.status === 'PAUSED' && a.shown && (await page.evaluate(() => game.tick)) === a.tick, a);
  await page.keyboard.press('p');
  await until(page, (t) => game.status === 'PLAYING' && game.tick > t, a.tick);
  ok('resume runs on', true);
  await page.click('#hudPause');
  await page.click('#quitBtn');
  ok('quit: back in the menu', await page.evaluate(() => game.status === 'MENU' && !document.getElementById('mainMenu').classList.contains('hidden') && game.units.length === 0));

  await battle(page, 'medium', 'series9');
  a = await page.evaluate(() => ({ size: getMapSize(), tick: game.tick, units: game.units.length, oil: game.players[0].oil, barracks: hasBuilding(0, 'barracks') }));
  ok('second battle on a medium map starts fresh', a.size === 64 && a.units >= 6 && !a.barracks, a);
  await page.waitForTimeout(1200);
  ok('it runs', await page.evaluate((t) => game.tick > t && game.status === 'PLAYING', a.tick));
  ok('faster displays: units are drawn between two steps', await page.evaluate(() => {
    const u = game.units[0], x = u.x;
    rememberPlaces(); u.x += 0.1;
    const back = betweenSteps(0.25), mid = u.x; back();
    const end = u.x; u.x = x;
    return Math.abs(mid - x - 0.025) < 1e-6 && Math.abs(end - x - 0.1) < 1e-6;
  }));
  if (mode.gl) {
    // scrolling over the whole map: nothing may be left that goes to the GPU only then
    const late = await page.evaluate(() => {
      const gl = BattleFX.forge.gl, send = gl.texSubImage2D, cam = { ...game.camera }, sizes = [];
      gl.texSubImage2D = function (...a) { const i = a[a.length - 1]; if (i && i.width > 100) sizes.push(i.width + 'x' + i.height); return send.apply(this, a); };
      game.status = 'PAUSED';
      for (const row of game.fogOfWar) row.fill(2);
      const w = getMapSize() * TILE_WIDTH / 2, h = getMapSize() * TILE_HEIGHT;
      for (let y = 0; y <= h; y += 420) for (let x = -w; x <= w; x += 700) { game.camera.x = x; game.camera.y = y; render(1 / 60); }
      gl.texSubImage2D = send; Object.assign(game.camera, cam); game.status = 'PLAYING';
      return sizes;
    });
    ok('scrolling loads nothing late', late.length === 0, late);
    ok('GPU battlefield still on', await page.evaluate(() => BattleFX.on && BattleFX.ready));
  }
});
