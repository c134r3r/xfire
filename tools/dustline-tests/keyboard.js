// Keyboard use: Enter never ends a turn behind a focused button, a dialog keeps
// the focus to itself, and the chosen radio still shows where the focus is.
const { suite, frames } = require('./lib');
suite(async ({ ok, open, start }) => {
  const p = await open();
  await p.focus('input[name=diff][value=normal]');
  await p.keyboard.press('ArrowRight'); await p.keyboard.press('ArrowLeft');
  const ring = await p.evaluate(() => getComputedStyle(document.activeElement.nextElementSibling).boxShadow);
  ok('menu: the chosen difficulty shows the focus ring', ring.includes('255, 243, 224'), ring);
  await start(p);
  const state = () => p.evaluate(() => ({ mode: game.mode, turn: Camp.s.turn, inf: Camp.s.armies.filter((a) => a.side === Camp.s.player).reduce((s, a) => s + a.inf, 0) }));
  const inFocus = async (n) => {
    const seen = new Set();
    for (let i = 0; i < n; i++) { await p.keyboard.press('Tab'); seen.add(await p.evaluate(() => { const e = document.activeElement; return e === document.body ? '' : (e.closest('.overlay') || {}).id || 'outside'; })); }
    seen.delete('');
    return [...seen];
  };
  let a = await state();
  await p.focus('.rbtn[data-type=inf]'); await p.keyboard.press('Enter');
  let b = await state();
  ok('Enter on a focused recruit button recruits and keeps the turn', b.mode === 'map' && b.turn === a.turn && b.inf === a.inf + 1, { a, b });
  await p.click('.rbtn[data-type=inf]'); a = await state();
  await p.keyboard.press('Enter'); b = await state();
  ok('Enter after a mouse click ends the turn and recruits nothing more', b.mode !== 'map' && b.inf === a.inf, { a, b });
  await p.evaluate(() => { game.epoch++; menu(); });
  await p.evaluate(() => beginCampaign(true)); await frames(p);
  await p.keyboard.press('KeyP');
  let where = await inFocus(8);
  ok('pause on the map: Tab stays in the dialog', where.join() === 'pauseScreen', where);
  await p.keyboard.press('KeyP');
  await p.evaluate(() => { const s = Camp.s, army = s.armies.find((x) => x.side === s.player); promptBattle(army, { side: s.ai, r: RDEF.findIndex((d) => d.river), inf: 8, veh: 2, art: 1, id: 99 }, null); });
  where = await inFocus(8);
  ok('battle prompt: Tab stays in the dialog', where.join() === 'battlePrompt', where);
  await p.keyboard.press('KeyP');
  where = await inFocus(8);
  ok('pause over the prompt: the prompt behind it is out of reach', where.join() === 'pauseScreen', where);
  await p.keyboard.press('KeyP');
  where = await inFocus(8);
  ok('after resume the prompt is back', where.join() === 'battlePrompt', where);
});
