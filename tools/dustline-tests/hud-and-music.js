// HUD hit areas, minimap, camera range, gantry warning, music after a sleeping tab.
const { suite } = require('./lib');
suite(async ({ ok, open, start, frames }) => {
  const p = await open({ viewport: { width: 1280, height: 720 } });
  await start(p);
  // music: after the tab slept for 10 s, no burst and still in phase
  await p.evaluate(() => { Music.on = true; Snd.muted = false; Music.start(); });
  await p.waitForFunction(() => Music.band.playing);
  const m = await p.evaluate(() => {
    const b = Music.band, ac = Snd.ac, plays = [], o = b.beat; clearInterval(b.timer);
    b.beat = (t) => plays.push([b.k, t - ac.currentTime]);
    b.tick(); plays.length = 0;
    const at = b.at, k = b.k, dur = 15 / b.song.bpm;
    b.at -= 10; b.tick();
    const steps = Math.round((b.at - (at - 10)) / dur);
    const r = { state: ac.state, n: plays.length, min: Math.min(...plays.map((q) => q[1])), dur, phase: ((k + steps) % 16) - (b.k % 16) };
    b.beat = o; return r;
  });
  ok('music catches up without a burst', m.n > 0 && m.n <= Math.ceil(0.4 / m.dur) + 1 && m.min > -0.06, m);
  ok('music stays in phase', m.phase === 0, m.phase);

  const fight = async (veh) => {
    await p.evaluate((veh) => {
      const s = Camp.s, a = s.armies.find((x) => x.side === s.player);
      a.inf = 10; a.veh = veh; a.art = 2; a.moved = false;
      promptBattle(a, { side: s.ai, r: RDEF.findIndex((d) => !d.river && d.type === 'waste'), inf: 6, veh: 2, art: 1, id: 99 }, null);
    }, veh);
    await p.click('#bpFight');
    await p.waitForFunction(() => !!BattleView.cardRects.inf && !!BattleView.mapRect);
  };
  await fight(5);
  const rects = await p.evaluate(() => JSON.parse(JSON.stringify(BattleView.cardRects)));
  for (const t of ['veh', 'art', 'inf']) {
    const r = rects[t];
    await p.mouse.click(r[0] + r[2] / 2, r[1] + r[3] / 2);
    const s = await p.evaluate(() => [...Battle.selected]);
    ok('card click selects ' + t, s.length === 1 && s[0] === t, s);
  }
  const mr = await p.evaluate(() => { Battle.cam.x = 0; Battle.cam.target = null; return BattleView.mapRect; });
  await p.mouse.click(mr[0] + mr[2] * 0.95, mr[1] + mr[3] / 2);
  const moved = await p.waitForFunction(() => Battle.cam.x > (FW - BattleView.viewW) * 0.8, null, { timeout: 20000 }).then(() => true, () => false);
  const c = await p.evaluate(() => [Battle.cam.x, FW - BattleView.viewW]);
  ok('minimap click moves camera, inside range', moved && c[0] <= c[1] + 1, c);
  const t = await p.evaluate(() => { Battle.centerOn('inf'); return [Battle.cam.target, FW - BattleView.viewW]; });
  ok('centerOn target in range', t[0] >= 0 && t[0] <= t[1], t);
  const leave = () => p.evaluate(() => { Battle.active = false; Battle.over = null; game.mode = 'map'; pending = null; show('side', true); });
  await leave();
  await fight(0);
  const r2 = await p.evaluate(() => Object.keys(BattleView.cardRects));
  ok('no card area for a missing arm', !r2.includes('veh'), r2);

  // gantry warning on screen: read the pixel where the plate is drawn
  await leave();
  await p.evaluate(() => { const s = Camp.s; game.mode = 'mini'; Mini.start({ kind: 'convoy', fac: s.player, foe: s.ai, lives: 3, title: 'X', onEnd() {} }); game.paused = true; Mini.msg = null; });
  const px = async (set) => {
    await p.evaluate(set);
    await frames(p, 3);
    return p.evaluate(() => [...canvas.getContext('2d').getImageData((innerWidth / 2 - 120) * DPR, 90 * DPR, 1, 1).data].slice(0, 3));
  };
  const yellow = (d) => d[0] > 190 && d[1] > 120 && d[2] < 90;
  let d;
  d = await px(() => { Mini.p.dead = 0; Mini.hazards = [{ x: Mini.p.x + 500, warn: 0, kind: 'gantry' }]; });
  ok('gantry ahead: warning drawn', yellow(d), d);
  d = await px(() => { Mini.hazards = [{ x: Mini.p.x - 200, warn: 0, kind: 'gantry' }]; });
  ok('gantry passed: no warning', !yellow(d), d);
  d = await px(() => { Mini.hazards = [{ x: Mini.p.x + 1500, warn: 0, kind: 'gantry' }]; });
  ok('gantry far: no warning', !yellow(d), d);
  d = await px(() => { Mini.hazards = [{ x: Mini.p.x + 500, warn: 0, kind: 'gantry' }]; Mini.p.dead = 1; });
  ok('player down: no warning', !yellow(d), d);
}, { launch: { args: ['--autoplay-policy=no-user-gesture-required'] } });
