// Safari has no ctx.filter: the running map, battle and minigames must not set
// it (drawing without WebGL). Preparing a picture once may still blur.
const { suite } = require('./lib');
suite(async ({ ok, open, start, frames }) => {
  const p = await open();
  await p.goto(p.url().split('?')[0] + '?forge=0');
  await p.waitForFunction(() => !document.getElementById('newBtn').disabled, null, { timeout: 90000 });
  await start(p);
  await p.evaluate(() => {
    const d = Object.getOwnPropertyDescriptor(CanvasRenderingContext2D.prototype, 'filter') || { get() {}, set() {} };
    window.sets = [];
    Object.defineProperty(CanvasRenderingContext2D.prototype, 'filter', { configurable: true, get: d.get, set(v) { sets.push(v); d.set.call(this, v); } });
  });
  const count = async (name) => {
    await frames(p, 5);
    ok(name + ': no filter set', await p.evaluate(() => sets.length === 0), await p.evaluate(() => sets.splice(0).slice(0, 3)));
  };
  const tints = (name) => p.evaluate((name) => [...Sprites.cache.keys()].filter((k) => k.startsWith(name + '|')).length, name);

  // the map, redrawn from scratch (ownership unchanged): neutral buildings are grey
  const neutral = await p.evaluate(() => { MapView.layers = {}; return Camp.s.regions.filter((r, i) => !r.owner && ['capital', 'field', 'town'].includes(RDEF[i].type)).length; });
  await count('map');
  ok('neutral buildings come from grey copies', neutral > 0 && await tints('neutral') > 0, neutral);

  // a field battle with one squad lost: bloom and the grey card picture
  await p.evaluate(() => {
    const s = Camp.s, a = s.armies.find((x) => x.side === s.player);
    a.inf = 10; a.veh = 5; a.art = 2; a.moved = false;
    promptBattle(a, { side: s.ai, r: RDEF.findIndex((d) => !d.river && d.type === 'waste'), inf: 6, veh: 2, art: 1, id: 99 }, null);
  });
  await p.click('#bpFight');
  await p.waitForFunction(() => !!BattleView.cardRects.inf);
  await p.evaluate(() => { for (const u of Battle.groups.L.art.units) u.alive = false; sets.length = 0; });
  await count('battle');
  ok('battle drawn without WebGL', await p.evaluate(() => !BattleGL.on && !!BattleView.bloom));
  ok('the lost squad has a grey picture', await tints('grey') === 1, await tints('grey'));
  await p.evaluate(() => { Battle.active = false; Battle.over = null; game.mode = 'map'; pending = null; show('side', true); });

  // both minigames with a guard just hit and one falling, on screen
  for (const kind of ['convoy', 'bunker']) {
    const seen = await p.evaluate((kind) => {
      const s = Camp.s; game.mode = 'mini';
      Mini.start({ kind, fac: s.player, foe: s.ai, lives: 3, title: 'X', onEnd() {} }); game.paused = true; Mini.msg = null;
      const [a, b] = Mini.enemies;
      a.hit = 0.1; a.alive = true; b.alive = false; b.dead = 0.5;
      Mini.cam = Math.max(0, Math.min(a.x, b.x) - 300);
      sets.length = 0;
      return [a.x - Mini.cam, b.x - Mini.cam];
    }, kind);
    await count(kind);
    ok(kind + ': hit and fallen guards come from tinted copies', await tints('hit') > 0 && await tints('dead') > 0, seen.map(Math.round));
  }
});
