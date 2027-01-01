'use strict';
// XFIRE: oil patches burn. What lights them, what stops, who gets hurt, and that it ends.
const { suite, frames, until } = require('./lib');

suite(async ({ ok, open, mode }) => {
  const page = await open('xfire.html');
  await until(page, () => window.__xfireBooted && getComputedStyle(document.getElementById('goButton')).display !== 'none');
  await page.click('#goButton');
  await page.waitForSelector('#mainMenu:not(.hidden)');
  await page.click('#settingsBtn');
  await page.selectOption('#mapSizeSelect', 'small');
  await page.selectOption('#tutorialSelect', 'off');
  await page.selectOption('#timeLimitSelect', 'unlimited');
  await page.click('#startGameBtn');
  await until(page, () => game.status === 'PLAYING' && !BattleFX.loading);

  // one derrick and nobody else near it; the clock is ours from here on
  const start = await page.evaluate(() => {
    updateAI = () => {}; updateScavengers = () => {};
    game.units.length = 0;
    const t = game.oilTiles.find((t) => canBuildAt('derrick', t.x, t.y, 1) && game.buildings.every((b) => Math.hypot(b.x - t.x, b.y - t.y) > 5));
    if (!t) return null;
    window.T = { t, hq: game.buildings.find((b) => b.playerId === 0 && b.type === 'hq'), run(sec) { for (let i = 0; i < sec * 60; i++) update(1 / 60); }, shot: (weapon, n) => { for (let i = 0; i < n; i++) oilSpark({ weapon, playerId: 1, splash: 0 }, t.x + 0.5, t.y + 0.5, T.d); } };
    centerCameraOn(t.x, t.y);
    T.d = createBuilding('derrick', 0, t.x, t.y); T.run(0.1);
    return { bound: !!T.d.oilTile, patches: game.oilTiles.length };
  });
  ok('a derrick stands on a patch', start && start.bound, start);

  const rifle = await page.evaluate(() => { T.shot('mg', 300); T.shot('hmg', 300); return game.oilFires.length; });
  ok('rifles and machine guns do not light the oil', rifle === 0, rifle);
  const pump = await page.evaluate(() => { const a = game.players[0].oil; T.run(1); return game.players[0].oil - a; });
  const lit = await page.evaluate(() => {
    T.shot('arty', 1);
    const a = game.players[0].oil, hp = T.d.hp, banner = game.banner && game.banner.text.startsWith('Oil fire!');
    T.run(3);
    return { fire: oilOnFire(T.d), pumped: game.players[0].oil - a, lost: hp - T.d.hp, banner, rate: document.getElementById('oilRate').textContent };
  });
  ok('a shell lights it: no income, the derrick suffers, the player is told', pump > 5 && lit.fire && lit.pumped === 0 && lit.lost > 10 && lit.lost < 30 && lit.banner && lit.rate === '+0/s', { pump, ...lit });
  await frames(page, 3);

  const men = await page.evaluate(() => {
    const f = game.oilFires[0], out = [];
    for (const [dx, dy] of [[1.1, 0], [0, 1.1], [-1.1, 0.2]]) { const p = nearestWalkable(f.x + dx, f.y + dy, 2); const u = spawnUnit('trooper', 0, p.x, p.y); if (u) { u.x = p.x; u.y = p.y; out.push(u); } }
    T.run(4);
    return out.map((u) => ({ hp: u.hp, away: !inOilFire(u.x, u.y) }));
  });
  ok('idle men step out of the flames alive', men.length === 3 && men.every((m) => m.hp > 20 && m.away), men);

  const spread = await page.evaluate(() => { let most = 0; const seen = new Set(); for (let i = 0; i < 90; i++) { T.run(1); most = Math.max(most, game.oilFires.length); for (const f of game.oilFires) seen.add(f.x + ',' + f.y); } return { left: game.oilFires.length, most, patches: seen.size, alive: T.d.hp > 0, again: oilOnFire(T.d) }; });
  ok('the fire leaps three times at most and goes out', spread.left === 0 && spread.patches <= 4 && spread.alive, spread);
  const after = await page.evaluate(() => { const a = game.players[0].oil; T.run(1); const pumped = game.players[0].oil - a; T.d.oilTile.restUntil = game.tick + 600; const soon = igniteOil(T.t.x, T.t.y); T.d.oilTile.restUntil = 0; return { pumped, soon, later: igniteOil(T.t.x, T.t.y) }; });
  ok('the derrick pumps again; a burnt patch rests before it can burn anew', after.pumped > 5 && !after.soon && after.later, after);

  const rules = await page.evaluate(() => {
    const o = game.oilTiles.find((o) => o !== T.t && !game.map[o.y][o.x].fire && canBuildAt('derrick', o.x, o.y, 1)), before = buildBlockReason('derrick', o.x, o.y, 1);
    game.map[o.y][o.x].restUntil = 0; igniteOil(o.x, o.y); const during = buildBlockReason('derrick', o.x, o.y, 1);
    const hx = Math.floor(T.hq.x), hy = Math.floor(T.hq.y); game.map[hy][hx].oil = true; const sealed = igniteOil(hx, hy); game.map[hy][hx].oil = false;
    T.d.oilTile.fire.t = 1e9; T.run(0.1); T.d.oilTile.restUntil = 0; T.d.hp = 0; T.run(0.1);
    return { before, during, sealed, well: !!game.map[T.t.y][T.t.x].fire, gone: !game.buildings.includes(T.d) };
  });
  ok('no building on burning oil; oil under the HQ is sealed; a shot-up derrick leaves a burning well', rules.before === null && /burning/.test(rules.during) && !rules.sealed && rules.well && rules.gone, rules);
  await frames(page, 4);
  if (mode.gl) ok('GPU battlefield still on', await page.evaluate(() => BattleFX.on));
});
