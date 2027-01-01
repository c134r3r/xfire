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
});
