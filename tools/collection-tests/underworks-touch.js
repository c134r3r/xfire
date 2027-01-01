'use strict';
// UNDERWORKS with thumbs: the pad on the left keeps its place, its middle decides
// left, right and down, and the right half jumps at the same time.
const { suite, frames, until } = require('./lib');

suite(async ({ ok, open }) => {
  const page = await open('underworks.html', { viewport: { width: 750, height: 342 }, hasTouch: true, isMobile: true });
  await page.tap('.lvl[data-level="0"]');
  await until(page, () => state === 'intro' && S.intro.t > 20);
  await page.tap('#game, canvas');
  await until(page, () => state === 'play');
  await page.evaluate(() => { S.P.inv = 1e6; });
  const cdp = await page.context().newCDPSession(page);
  const touch = async (type, ...pts) => { await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y, id]) => ({ x, y, id })) }); await frames(page, 3); };
  const now = () => page.evaluate(() => { const r = document.getElementById('stickBase').getBoundingClientRect(), k = document.getElementById('stickKnob').getBoundingClientRect(); return { x: r.left, y: r.top, w: r.width, cx: r.left + r.width / 2, cy: r.top + r.height / 2, kx: k.left + k.width / 2, ky: k.top + k.height / 2, left: input.left, right: input.right, down: input.down, up: input.up, jump: !!touchState.buttons.jump }; });
  const home = await now(), C = [home.cx, home.cy], same = (s) => s.x === home.x && s.y === home.y;
  ok('the pad is on the screen, thumb in the middle', home.x >= 0 && home.y + home.w <= 342 && Math.hypot(home.kx - home.cx, home.ky - home.cy) < 1.5, home);

  await touch('touchStart', [C[0] + 40, C[1], 1]); let s = await now();
  ok('right of the middle: runs right', s.right && !s.left && same(s), s);
  await touch('touchMove', [C[0] + 190, C[1] - 60, 1]); s = await now();
  ok('a thumb far outside: still right, the pad has not moved, the knob stays in it', s.right && !s.up && same(s) && Math.hypot(s.kx - s.cx, s.ky - s.cy) <= home.w / 2, s);
  await touch('touchMove', [C[0] - 30, C[1] + 6, 1]); s = await now();
  ok('across the middle: turns round', s.left && !s.right && same(s), s);
  await touch('touchMove', [C[0] + 4, C[1] + 50, 1]); s = await now();
  ok('pulled down: crouches', s.down && !s.left && !s.right && same(s), s);
  await touch('touchEnd'); s = await now();
  ok('let go: nothing held, knob back in the middle', !s.left && !s.right && !s.down && Math.hypot(s.kx - s.cx, s.ky - s.cy) < 1.5, s);
  await touch('touchStart', [300, 60, 1]); s = await now();
  ok('a thumb that comes down somewhere else does not fetch the pad', same(s) && s.right, s);
  const x0 = await page.evaluate(() => S.P.x);
  await touch('touchStart', [300, 60, 1], [600, 200, 2]); s = await now();
  ok('the other thumb jumps meanwhile', s.jump && s.right, s);
  await until(page, (x) => S.P.x > x + 20, x0);
  await touch('touchEnd');

  // ---------- a tap jumps in every section, from the ground, the bike and whatever moves ----------
  await page.evaluate(() => { const u = updatePlayer; window.JUMP = { y0: 0, top: 0, on: null }; updatePlayer = () => { u(); JUMP.top = Math.min(JUMP.top, S.P.y - (JUMP.on ? JUMP.on.y : JUMP.y0)); }; });
  const tap = async () => {
    await page.evaluate(() => { JUMP.y0 = S.P.y; JUMP.top = 0; });
    await touch('touchStart', [600, 200, 2]);
    const t0 = await page.evaluate(() => S.time); await until(page, (t) => S.time > t + 22, t0);
    await touch('touchEnd');
    return page.evaluate(() => Math.round(-JUMP.top));
  };
  const list = await page.evaluate(() => LEVELS.flatMap((l, i) => l.sections.map((s, k) => ({ l: i, s: k, name: s.name, mode: s.mode || 'run' }))).filter((q) => q.mode !== 'rope'));
  const rise = {};
  for (const q of list) {
    await page.evaluate((q) => { JUMP.on = null; beginLevel(q.l, q.s); S.P.inv = 1e6; }, q);
    await until(page, () => S.time > 40);
    if (q.name === 'THE WARDEN') await page.evaluate(() => meltFloor());
    await page.evaluate(() => {
      const m = S.ents.find((e) => e.type === 'mplat'); S.P.inv = 1e6;
      if (m) { JUMP.on = m; S.P.x = m.x; S.P.y = m.y - 6; S.P.vx = S.P.vy = 0; }
    });
    const t0 = await page.evaluate(() => S.time); await until(page, (t) => S.time > t + 15, t0);
    rise[q.name + (await page.evaluate(() => (JUMP.on ? ' (platform)' : '')))] = await tap();
    if (q.mode === 'bike') {
      const b = await page.evaluate(() => { const r = document.getElementById('bAct').getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2, document.getElementById('bAct').textContent]; });
      await until(page, () => S.P.y >= BIKE_GROUND); await touch('touchStart', [b[0], b[1], 3]);
      ok(q.name + ': the yellow button ducks', b[2] === 'DUCK' && (await page.evaluate(() => S.P.duck)), b); await touch('touchEnd');
    }
  }
  ok('a tap jumps everywhere, on the bike and off moving platforms too', Object.keys(rise).length === 12 && Object.keys(rise).some((n) => /platform/.test(n)) && Object.values(rise).every((r) => r > 35), rise);
});
