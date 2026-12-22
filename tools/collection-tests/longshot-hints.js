'use strict';
// LONGSHOT, the first game: the four hints, and the one for the wind. A file of its own, it plays at the
// pace of a player and can run beside longshot.js.
const { suite, until } = require('./lib');

// The first game, played with mouse and keys only: every hint goes when it is done, the
// short shot names the mark, and a second game shows none.
async function hints({ ok, open }) {
  const page = await open('longshot.html');
  await until(page, () => !!window.__longshot && __longshot.View.time > 0.1);
  await page.evaluate(() => { __longshot.UI.lock = () => {}; });
  await page.click('#startBtn');
  await until(page, () => __longshot.Game.state === 'play');
  // one mutant that stands still, in clear view beyond 300 m, so that the aim can be steered to it
  await page.evaluate(() => {
    const L = __longshot, G = L.Game, clear = (p) => { const a = L.Bal.solve(G.eye(), p, [0, 0, 0], 0), b = L.Bal.fire(G.eye(), a[0], a[1], 0), end = a[2] / L.Bal.V - 0.004; for (let t = 0; t < end; t += 0.02) if (L.City.cast(L.Bal.at(b, t), L.Bal.at(b, Math.min(end, t + 0.02)))) return false; return true; };
    const s = L.City.spots.find((q) => q.d > 350 && q.d < 420 && Math.abs(q.p[0]) < 90 && [0.6, 1.1, 1.45, 1.9].every((z) => clear(L.add([...q.p, L.City.ground(...q.p)], [0, 0, z]))));
    G.rest = 1e9; L.Horde.clear();
    const m = L.makeMutant('husk', { p: [0, 0], near: L.City.nodes[5] }, 1e9); m.yaw = m.look = Math.PI; m.p = [...s.p, L.City.ground(...s.p)]; m.home = [...s.p]; m.cool = 1e9; m.rouse = () => {}; m.pose(); L.Horde.list.push(m); window.__m = m;
  });
  const hint = () => page.evaluate(() => (document.getElementById('hint').classList.contains('hidden') ? '' : document.getElementById('hint').textContent));
  const step = (n) => until(page, (n) => __longshot.Hints.step >= n, n);
  await until(page, () => !document.getElementById('hint').classList.contains('hidden'));
  ok('hints: the first one is to look around', /^Look around/.test(await hint()), await hint());
  // moves the mouse until the middle of the sway lies on the chest (a held breath brings the
  // crosshair there), `below` radians under it (negative: above)
  let x = 640, y = 360;
  const aim = async (below = 0) => {
    for (let i = 0; i < 40; i++) {
      const e = await page.evaluate((below) => { const L = __longshot, G = L.Game, a = L.anglesOf(L.sub(__m.J[1], G.scope > 0 ? G.eye() : G.behind(G.yaw, G.pitch))), d = [G.yaw, G.pitch], k = L.View.perPixel() * L.UI.sens * (G.aimed() ? 0.6 : 0.85); return [(a[0] - d[0]) / k, (a[1] - below - d[1]) / k, Math.hypot(a[0] - d[0], a[1] - below - d[1])]; }, below);
      if (e[2] < 0.0006) return true;
      // at the edge of the window: back to the middle while the game is paused, or the view would turn back
      if (x < 250 || x > 1030 || y < 170 || y > 550) { await page.keyboard.press('p'); x = 640; y = 360; await page.mouse.move(x, y); await page.keyboard.press('p'); }
      x += Math.max(-200, Math.min(200, e[0])); y -= Math.max(-150, Math.min(150, e[1]));
      await page.mouse.move(x, y); await page.waitForTimeout(150);
    }
    return false;
  };
  await page.mouse.move(x, y);
  x += 250; await page.mouse.move(x, y); await step(1);
  ok('hints: looking around brings the scope', /scope/.test(await hint()), await hint());
  await aim();
  await page.keyboard.press('f'); await until(page, () => __longshot.Game.aimed());
  await aim(); await step(2);
  ok('hints: the scope on a mutant brings the breath', /breath/.test(await hint()), await hint());
  await page.keyboard.down('Space'); await step(3);
  ok('hints: a held breath brings the range', /range/.test(await hint()), await hint());
  // breath is held only for the shot: aiming by steps takes longer than a lung lasts
  const fire = async () => { await until(page, () => __longshot.Game.winded <= 0 && __longshot.Game.breath > 0.8 && __longshot.Game.bolt <= 0); await page.keyboard.down('Space'); await until(page, () => __longshot.Game.amp < 0.00015); await page.keyboard.press('Enter'); await page.keyboard.up('Space'); };
  await page.keyboard.up('Space');
  await aim(); await fire();
  await until(page, () => /Too low/.test(document.getElementById('note').textContent));
  ok('hints: a shot without the mark says which one', (await page.evaluate(() => document.getElementById('note').textContent)) === 'Too low: use mark 4' && /range/.test(await hint()));
  await until(page, () => __longshot.Game.bolt <= 0 && Math.abs(__longshot.Game.kick) < 1e-4);
  const hold = await page.evaluate(() => __longshot.Bal.hold(__longshot.len(__longshot.sub(__m.J[1], __longshot.Game.eye())), __longshot.Game.pitch));
  await aim(-hold); await fire(); await step(4);
  ok('hints: a hit ends them', (await hint()) === '');
  await page.keyboard.press('p'); await page.click('#hintBtn'); await page.keyboard.press('p');
  await until(page, () => !document.getElementById('hint').classList.contains('hidden'));
  ok('hints: the pause menu brings them back', /^Look around/.test(await hint()));
  // at the first wind, once: what the side ticks are for
  await page.evaluate(() => { const L = __longshot, G = L.Game; L.Hints.step = 4; G.rest = 1e9; G.windTo = G.wind = 5; G.setScope(true); });
  await until(page, () => /^Wind/.test(document.getElementById('hint').textContent) && !document.getElementById('hint').classList.contains('hidden'));
  await until(page, () => document.getElementById('hint').classList.contains('hidden'));
  ok('hints: the wind hint comes in the scope and goes again', true);
  await page.reload(); await until(page, () => !!window.__longshot && __longshot.View.time > 0.1);
  await page.evaluate(() => { __longshot.UI.lock = () => {}; });
  await page.click('#startBtn'); await until(page, () => __longshot.Game.state === 'play' && __longshot.Game.t > 0.5);
  ok('hints: a second game shows none', (await hint()) === '' && (await page.evaluate(() => __longshot.Hints.step === 4)));
  await page.close();
}

suite(async ({ ok, open, mode }) => {
  if (!mode.gl) return;                     // no picture without WebGL, see longshot.js
  mode.query = mode.query.replace('flevel=0&fpx=0.3', 'flevel=2&fpx=0.06');
  await hints({ ok, open });
});
