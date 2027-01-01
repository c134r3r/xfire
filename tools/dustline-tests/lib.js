'use strict';
// Shared frame for the DUSTLINE checks: open the game, collect ok / FAIL lines,
// always close the browser and end with exit code 1 if anything failed.
const path = require('path');
const fs = require('fs');
const { chromium } = require('playwright');
const ROOT = path.resolve(__dirname, '../..');
const OUT = path.join(__dirname, 'out');

// waits for n animation frames: the state after it has been drawn
const frames = (page, n = 2) => page.evaluate((n) => new Promise((res) => { const f = () => (n-- > 0 ? requestAnimationFrame(f) : res()); f(); }), n);

async function suite(fn, { launch } = {}) {
  fs.mkdirSync(OUT, { recursive: true });
  let bad = 0;
  const ok = (name, cond, info) => { console.log(cond ? 'ok  ' : 'FAIL', name, info === undefined ? '' : JSON.stringify(info)); if (!cond) bad++; };
  const browser = await chromium.launch(launch);
  // a fresh page with an empty save; `store` presets localStorage
  const open = async ({ viewport = { width: 1200, height: 760 }, scale = 1, store = { 'dustline.coachMap': 'true', 'dustline.coachBattles': '9' }, touch = false } = {}) => {
    const page = await browser.newPage({ viewport, deviceScaleFactor: scale, hasTouch: touch, isMobile: touch });
    page.on('pageerror', (e) => ok('page error', false, e.message));
    await page.goto('file://' + ROOT + '/dustline.html');
    await page.evaluate((s) => { localStorage.clear(); for (const [k, v] of Object.entries(s)) localStorage.setItem(k, v); }, store);
    await page.reload();
    await page.waitForFunction(() => !document.getElementById('newBtn').disabled, null, { timeout: 90000 });
    return page;
  };
  const start = async (page) => { await page.click('#newBtn'); await page.waitForFunction(() => game.mode === 'map' && !!MapView.terrain); await frames(page); };
  try { await fn({ ok, open, start, frames }); }
  catch (e) { ok('no exception', false, e.message.split('\n')[0]); }
  finally { await browser.close(); }
  console.log(bad ? 'FAILED ' + bad : 'ALL OK');
  process.exitCode = bad ? 1 : 0;
}
module.exports = { suite, frames, ROOT, OUT };
