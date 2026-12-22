'use strict';
// XFIRE, looking after the base: repairing buildings (time, price, pauses) and units
// that guard a building (shield cursor, click, drive out, come back).
const { suite, frames, until } = require('./lib');

// everything below steps the simulation itself, so the game's own loop stands still
const freeze = () => { window.requestAnimationFrame = () => 0; };
const near = (a, b, tol) => Math.abs(a - b) <= b * tol;

suite(async ({ ok, open }) => {
  const page = await open('xfire.html');
  await until(page, () => window.__xfireBooted && getComputedStyle(document.getElementById('goButton')).display !== 'none');
  await page.click('#goButton');
  await page.click('#settingsBtn');
  await page.selectOption('#mapSizeSelect', 'medium');
  await page.selectOption('#tutorialSelect', 'off');
  await page.selectOption('#timeLimitSelect', 'unlimited');
  await page.click('#startGameBtn');
  await until(page, () => game.status === 'PLAYING' && !BattleFX.loading);
  await frames(page, 4);
  await page.evaluate(freeze);
  await page.waitForTimeout(100);

  await page.evaluate(() => {
    // an open field as the stage: no rocks, no water, no computer player, no raiders
    window.T = {
      stage() {
        for (const row of game.map) for (const t of row) if (t.type === 'hill' || t.type === 'water') t.type = 'sand';
        game.units.length = 0; game.projectiles.length = 0; game.selection = []; game.bunkers = [];
        for (const b of game.buildings) if (b.playerId === 1) b.hp = BUILDING_TYPES[b.type].hp;
        game.players[0].oil = 5000;
        for (const row of game.fogOfWar) row.fill(2);
      },
      run(n, each) { for (let i = 0; i < n; i++) { game.tick++; updateFogOfWar(); updateUnits(1 / 60); resolveUnitCollisions(); updateBuildings(1 / 60); updateProjectiles(1 / 60); if (each && each(i) === false) return i; } return n; },
      put(role, x, y) { const b = createBuilding(role, 0, x, y); game.fogOfWar.forEach((r) => r.fill(2)); return b; },
      at(e) { const s = worldToScreen(e.x, e.y), box = canvas.getBoundingClientRect(); return { x: box.left + s.x, y: box.top + s.y }; },
      wall(u, b) { return Math.hypot(u.x - b.x, u.y - b.y) - targetRadius(b); },
      draw() { centerCameraOn(T.b.x, T.b.y); game.tick += 3 - game.tick % 3; updateUI(); render(1 / 60); return T.at(T.b); }
    };
    T.stage();
    const c = getMapSize() / 2 | 0;
    T.b = T.put('factory', c, c);
  });

  // ---- repair
  let r = await page.evaluate(() => {
    const b = T.b, type = BUILDING_TYPES.factory, me = game.players[0];
    b.hp = 1; me.oil = 5000;
    toggleRepair(b);
    const ticks = T.run(5000, () => b.repairing);
    return { ticks, half: b.buildTime / 2, paid: 5000 - me.oil, price: type.cost, hp: b.hp, full: type.hp, on: b.repairing };
  });
  ok('repair: from a wreck to full health in half the building time', near(r.ticks, r.half, 0.02) && r.hp === r.full && r.on === false, r);
  ok('repair: costs half the price', near(r.paid, r.price / 2, 0.02), r.paid);
  r = await page.evaluate(() => {
    const b = T.b, type = BUILDING_TYPES.factory, me = game.players[0];
    b.hp = type.hp * 0.8; me.oil = 5000;
    toggleRepair(b);
    const ticks = T.run(5000, () => b.repairing);
    return { ticks, fifth: b.buildTime / 2 / 5, paid: 5000 - me.oil, price: type.cost };
  });
  ok('repair: a fifth of the damage, a fifth of time and price', near(r.ticks, r.fifth, 0.03) && near(r.paid, r.price / 10, 0.03), r);
  r = await page.evaluate(() => {
    const b = T.b, me = game.players[0], type = BUILDING_TYPES.factory;
    b.hp = type.hp / 2; me.oil = 5000;
    toggleRepair(b); T.run(20);
    dealDamage(b, 50, { playerId: 1, source: null });
    const hit = b.hp, oil = me.oil;
    T.run(150); const calm = b.hp === hit && me.oil === oil && repairHold(b) === 'fire';
    T.run(60); const on = b.hp > hit;
    me.oil = 0; const h = b.hp; T.run(30);
    const broke = b.hp === h && me.oil === 0 && repairHold(b) === 'oil';
    me.oil = 500; T.run(30); const again = b.hp > h;
    toggleRepair(b); const s = b.hp; T.run(30);
    return { calm, on, broke, again, stopped: b.hp === s && !b.repairing };
  });
  ok('repair: waits under fire and without oil, goes on by itself, can be stopped', Object.values(r).every(Boolean), r);
  r = await page.evaluate(() => {
    const enemy = game.buildings.find((b) => b.playerId === 1), site = createBuilding('barracks', 0, T.b.tx + 8, T.b.ty, true), hq = game.buildings.find((b) => b.type === 'hq' && b.playerId === 0);
    enemy.hp *= 0.5; hq.hp *= 0.5; T.b.hp = BUILDING_TYPES.factory.hp;
    const res = { enemy: canRepair(enemy), site: canRepair(site), whole: canRepair(T.b), hq: canRepair(hq), quote: repairQuote(hq).oil };
    enemy.hp *= 2; hq.hp *= 2; blockTilesFor(site, false); game.buildings.splice(game.buildings.indexOf(site), 1);
    return res;
  });
  ok('repair: only own, finished, damaged buildings; the HQ has a price too', !r.enemy && !r.site && !r.whole && r.hq && r.quote === 375, r);

  // the computer player: sometimes, not always, and for its own money
  r = await page.evaluate(() => {
    const ai = game.players[1], b = game.buildings.find((x) => x.playerId === 1), full = BUILDING_TYPES[b.type].hp, was = gameSettings.difficulty;
    const share = (level) => {
      gameSettings.difficulty = level;
      let yes = 0;
      for (let i = 0; i < 600; i++) { b.hp = full / 2; b.repairing = false; b._hurtTick = -9999 - i; delete b._repairMind; aiRepairs(ai, [b]); if (b._repairMind.start < Infinity) yes++; }
      return yes / 600;
    };
    const res = { easy: share('easy'), normal: share('normal'), hard: share('hard') };
    gameSettings.difficulty = was;
    // one decision per attack, however often it thinks about it
    b._repairMind = { hurt: b._hurtTick = -9999, start: Infinity };
    for (let i = 0; i < 500; i++) aiRepairs(ai, [b]);
    res.letItBe = !b.repairing;
    b._repairMind.start = game.tick + 100; aiRepairs(ai, [b]); res.waits = !b.repairing;
    b._repairMind.start = 0; ai.oil = 100; aiRepairs(ai, [b]); res.needsOil = !b.repairing;
    ai.oil = 5000; game.players[0].oil = 5000; aiRepairs(ai, [b]);
    const ticks = T.run(5000, () => b.repairing);
    res.done = b.hp === full && near(ticks, b.buildTime / 4) && ai.oil < 5000 && game.players[0].oil === 5000;
    return res;
    function near(x, y) { return Math.abs(x - y) <= y * 0.02; }
  });
  ok('the computer player repairs by chance, more often on hard', Math.abs(r.easy - 0.25) < 0.1 && Math.abs(r.normal - 0.45) < 0.1 && Math.abs(r.hard - 0.7) < 0.1, r);
  ok('it decides once per attack, waits, needs oil and pays itself', r.letItBe && r.waits && r.needsOil && r.done, r);

  // by hand: click the building, press the button in the panel, then the key
  let at = await page.evaluate(() => { T.b.hp = 300; T.b._hurtTick = -9999; game.selection = []; return T.draw(); });
  await page.mouse.click(at.x, at.y);
  await page.evaluate(() => T.draw());
  const label = await page.textContent('.sel-repair');
  ok('panel offers the repair with price and time', /Repair\s*210 oil · 6 s/.test(label), label);
  await page.click('.sel-repair');
  ok('panel button starts it', await page.evaluate(() => T.b.repairing === true));
  await page.evaluate(() => T.draw());
  ok('panel button then stops it', /Stop repair/.test(await page.textContent('.sel-repair')));
  await page.keyboard.press('b');
  ok('key B toggles it', await page.evaluate(() => T.b.repairing === false));
  await page.evaluate(() => { game.selection = []; });
  await page.mouse.move(at.x + 3, at.y);
  await page.keyboard.press('b');
  ok('key B works on the building under the mouse', await page.evaluate(() => T.b.repairing === true));

  // ---- guard: shield cursor, click
  at = await page.evaluate(() => {
    T.stage(); T.b.repairing = false; T.b.hp = BUILDING_TYPES.factory.hp;
    T.g = ['tank', 'tank', 'trooper', 'rocketeer'].map((t, i) => spawnUnit(t, 0, T.b.x - 9 + i, T.b.y + 9));
    game.selection = [...T.g];
    return T.draw();
  });
  await page.mouse.move(at.x, at.y);
  const shield = () => page.evaluate(() => decodeURIComponent(canvas.style.cursor).includes('#2b86c9'));
  ok('shield cursor over an own building', await shield());
  const enemyCursor = await page.evaluate(() => { const e = game.buildings.find((b) => b.playerId === 1), x = e.x; const keep = game.hover; const res = guardOffer(e); game.hover = keep; return { res, x }; });
  ok('no shield for enemy buildings', enemyCursor.res === null);
  await page.mouse.down(); await page.mouse.up();
  r = await page.evaluate(() => ({ guards: guardsOf(T.b).length, selected: game.selection.length, posts: T.g.map((u) => +T.wall(u._guard.post, T.b).toFixed(1)) }));
  ok('left click sends the units on guard and keeps them selected', r.guards === 4 && r.selected === 4 && r.posts.every((d) => d > 0.3 && d < 3.5), r);
  await page.mouse.move(at.x + 2, at.y);
  ok('cursor is back to normal when all of them guard it', !(await shield()));
  await page.mouse.down(); await page.mouse.up();
  ok('second click selects the building', await page.evaluate(() => game.selection.length === 1 && game.selection[0] === T.b));
  await page.evaluate(() => { game.selection = [T.g[0]]; stopUnit(T.g[0]); });
  await page.mouse.click(at.x, at.y, { button: 'right' });
  ok('right click does the same', await page.evaluate(() => guardsOf(T.b).length === 4 && T.g[0]._guard.b === T.b));

  // they take their posts, and are no idle army
  r = await page.evaluate(() => { T.run(1500); const off = T.g.map((u) => +Math.hypot(u.x - u._guard.post.x, u.y - u._guard.post.y).toFixed(2)); game.selection = []; selectAllArmy(true); return { off, idle: game.selection.length }; });
  ok('guards reach their posts', r.off.every((d) => d < 1.5), r.off);
  ok('guards do not count as idle', r.idle === 0, r.idle);

  // raider comes near: they drive out, win and return
  const sortie = (spawn, ticks) => page.evaluate(({ spawn, ticks }) => {
    for (const u of T.g) if (isAlive(u)) u.hp = UNIT_TYPES[u.type].hp;
    T.b.hp = BUILDING_TYPES.factory.hp;
    const foes = spawn.map(([type, dx, dy, hp]) => { const e = spawnUnit(type, 1, T.b.x + dx, T.b.y + dy); if (hp) e.hp = hp; return e; });
    let out = 0, fought = 0;
    T.run(ticks, () => { for (const u of T.g) if (isAlive(u)) { out = Math.max(out, T.wall(u, T.b)); if (foes.includes(u.attackTarget)) fought++; } });
    const alive = T.g.filter(isAlive), left = foes.filter(isAlive).length;
    const off = alive.map((u) => +Math.hypot(u.x - u._guard.post.x, u.y - u._guard.post.y).toFixed(2));
    for (const f of foes) f.hp = 0; T.run(2);
    return { out: +out.toFixed(1), fought, left, alive: alive.length, off, on: alive.every((u) => u._guard && u._guard.b === T.b) };
  }, { spawn, ticks });
  r = await sortie([['trooper', 8, 0], ['trooper', 0, 8]], 1500);   // these two do not come any closer by themselves
  ok('raiders are met outside and beaten', r.left === 0 && r.fought > 0 && r.out > 3 && r.out < 7.6, r);
  r = await sortie([['bike', 8, 0], ['bike', 0, 8], ['buggy', -8, 0]], 1500);
  ok('three sides at once', r.left === 0 && r.out < 7.6 && r.on && r.off.every((d) => d < 1.5), r);
  ok('all guards are back at their posts', r.on && r.off.every((d) => d < 1.5), r.off);

  // out of the beat: not their business
  r = await sortie([['trooper', 16, 0]], 400);
  ok('someone passing far off is left alone', r.fought === 0 && r.out < 3.5, r);

  // artillery shelling the building from its full range is dealt with, and still they return
  r = await page.evaluate(() => {
    for (const u of T.g) u.hp = UNIT_TYPES[u.type].hp;
    const a = spawnUnit('artillery', 1, T.b.x + 9.6, T.b.y); issueAttack(a, T.b);
    let out = 0;
    const n = T.run(4000, () => { for (const u of T.g) if (isAlive(u)) out = Math.max(out, T.wall(u, T.b)); return isAlive(a); });
    T.run(1500);
    const alive = T.g.filter(isAlive);
    return { ticks: n, dead: !isAlive(a), out: +out.toFixed(1), building: isAlive(T.b), off: alive.map((u) => +Math.hypot(u.x - u._guard.post.x, u.y - u._guard.post.y).toFixed(2)) };
  });
  ok('artillery out of sight of the others is hunted down', r.dead && r.building && r.out < 12, r);
  ok('and they are back again', r.off.length > 0 && r.off.every((d) => d < 1.5), r.off);

  // a fast enemy that lures them away: they turn round at the edge
  r = await page.evaluate(() => {
    for (const u of T.g) u.hp = UNIT_TYPES[u.type].hp;
    const e = spawnUnit('bike', 1, T.b.x + 7, T.b.y); e.hp = 1e6;
    let out = 0;
    T.run(1200, (i) => { e.attackTarget = null; e.x = Math.min(T.b.x + 26, T.b.x + 7 + i * 0.03); for (const u of T.g) if (isAlive(u)) out = Math.max(out, T.wall(u, T.b)); });
    T.run(900);
    const res = { out: +out.toFixed(1), off: T.g.filter(isAlive).map((u) => +Math.hypot(u.x - u._guard.post.x, u.y - u._guard.post.y).toFixed(2)) };
    e.hp = 0; T.run(2);
    return res;
  });
  ok('nobody follows a raider that runs away', r.out < 12 && r.off.every((d) => d < 1.5), r);

  // the order ends with any other order, and with the building
  r = await page.evaluate(() => {
    const [a, b, c, d] = T.g.map((u) => isAlive(u) ? u : spawnUnit(u.type, 0, T.b.x + 4, T.b.y + 4));
    assignGuards([a, b, c, d], T.b);
    issueMove(a, a.x + 3, a.y); stopUnit(b);
    const orders = !a._guard && !b._guard && !!c._guard;
    c.waypoints = []; issueMove(c, c.x + 2, c.y); c.waypoints.push({ x: T.b.x, y: T.b.y, guard: T.b });
    T.run(600);
    const queued = c._guard?.b === T.b;
    T.b.hp = 0; T.run(60);
    return { orders, queued, gone: !c._guard && !d._guard, alive: isAlive(d) };
  });
  ok('another order ends it, a queued one starts it, the loss of the building frees them', Object.values(r).every(Boolean), r);
});
