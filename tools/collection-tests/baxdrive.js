'use strict';
// BAXDrive: the panel on the start page, menus with keys, the driving lesson with keys and with a thumb, the
// fire button, crates, a race to its end. Time is moved by hand, so a slow machine changes nothing. How fast
// the opponents are and who wins has its own check: baxdrive-balance.js.
const { suite, until, frames } = require('./lib');

// the page's loop stands still; T.run(seconds, until) moves the rules the way the loop does, T.see() draws
const hold = (page) => page.evaluate(() => {
  const { Race, View, UI, Input, Lesson, Road, picture } = window.__baxdrive; View.on = false; let owed = 0;
  window.T = {
    run(sec, stop) { for (let i = 0; i < sec * 60; i++) { owed += Lesson.scale(); if (UI.playing()) Lesson.step(1 / 60); if (owed >= 1) { owed -= 1; Input.feed(); Race.tick(); } if (stop && stop()) return true; } return !stop; },
    see() { picture(1 / 60); picture(1 / 60); },
    go(f) { View.on = true; f(); View.on = false; },     // a race only starts where there is a picture
    // under way, with as many of the others as wanted: they only roll
    race(who = 'spitney', lv = 0, others = 0) { __baxdrive.store.set('lv', lv); T.go(() => UI.go(who)); T.run(6, () => Race.phase === 'race'); const me = Race.me(), rest = Race.cars.filter((c) => !c.me).slice(0, others); for (const c of rest) c.brain = null; Race.cars = [me, ...rest]; return me; },
    // the player's car on the first straight at full speed
    set(s = 40, v = 30) { const c = Race.me(), p = Road.at(s, 0); Object.assign(c, { p: [p.x, p.y, p.z], v: [Math.cos(p.yaw) * v, Math.sin(p.yaw) * v], vz: 0, yaw: p.yaw, s: p.s, lat: 0, air: false, hold: -1, side: 0, push: 0, choke: 0, tumble: 0, spin: 0, safe: 0, shine: 0, lock: false, was: {}, item: '', roll: 0 }); Race.crates = []; Race.goo = []; Race.balls = []; Race.bombs = []; return c; }
  };
});

suite(async ({ ok, open, mode }) => {
  // ---------- the start page of the edition ----------
  const shelf = await open('comix.html'), at = () => shelf.evaluate(() => document.activeElement.id), way = [];
  for (const k of ['ArrowRight', 'ArrowDown', 'ArrowUp']) { await shelf.keyboard.press(k); way.push(await at()); }
  ok('comix: arrow right goes to BAXDrive, down to the way back, up to BAXDrive again', way.join() === 'baxdrive,back,baxdrive', way);
  await shelf.setViewportSize({ width: 390, height: 844 }); way.length = 0;
  for (const k of ['ArrowUp', 'ArrowDown', 'ArrowDown']) { await shelf.keyboard.press(k); way.push(await at()); }
  ok('comix, narrow: one game above the other, up and down go through them', way.join() === 'baxhand,baxdrive,back', way);
  await shelf.focus('#baxdrive'); await shelf.keyboard.press('Enter'); await shelf.waitForURL((u) => u.pathname.endsWith('/baxdrive.html'), { waitUntil: 'commit' }); ok('comix: Enter starts BAXDrive', true); await shelf.close();

  const page = await open('baxdrive.html');
  if (!mode.gl) {
    await until(page, () => !document.getElementById('noGl').classList.contains('hidden'));
    ok('without WebGL: says so, only the way back is left', await page.evaluate(() => /needs it/.test(document.getElementById('noGl').textContent) && !document.getElementById('wait').offsetParent && [...document.querySelectorAll('#menuScreen button, #menuScreen a')].filter((e) => e.offsetParent).map((e) => e.getAttribute('href')).join() === 'index.html')); return;
  }
  const ready = (p) => until(p, () => !!window.__baxdrive && __baxdrive.View.on && __baxdrive.View.t > 0); await ready(page);

  // ---------- menus ----------
  const now = (p = page) => p.evaluate(() => ({ screen: __baxdrive.UI.screen, focus: document.activeElement.id, phase: __baxdrive.Race.phase, demo: __baxdrive.Race.demo, lesson: __baxdrive.Lesson.on }));
  let s = await now(); ok('first visit: the driving lesson is chosen, four mutants race behind it', s.screen === 'menuScreen' && s.focus === 'learnBtn' && s.demo, s);
  const table = await page.evaluate(() => [...document.querySelectorAll('#menuScreen .ctl')].map((r) => [r.children[0].textContent, r.children[1].textContent])); ok('menu: every control with its key', JSON.stringify(table) === '[["AD","Steer"],["Space","Slide"],["Space","Hop"],["E","Crate"],["S","Brake"]]', table);

  // ---------- the lesson, with keys ----------
  await page.keyboard.press('Enter'); await hold(page); s = await now(); ok('Enter starts the lesson: alone on the road', s.lesson && !s.screen && await page.evaluate(() => __baxdrive.Race.cars.length === 1), s);
  const step = () => page.evaluate(() => ({ i: __baxdrive.Lesson.i, title: document.getElementById('teachTitle').textContent, text: document.getElementById('teachText').textContent }));
  const idle = await page.evaluate(() => { T.run(12); return __baxdrive.Lesson.i; }); ok('lesson: nothing done, nothing ticked off', idle === 0, idle);
  const next = (n) => page.evaluate((n) => T.run(4, () => __baxdrive.Lesson.i === n), n);
  await page.keyboard.down('a'); await page.evaluate(() => T.run(0.4)); await page.keyboard.up('a'); let half = await step(); await page.keyboard.down('d'); await page.evaluate(() => T.run(0.4)); await page.keyboard.up('d');
  ok('lesson: left alone is not enough, left and right is steering', half.i === 0 && await next(1), half);
  await page.keyboard.press('Space'); ok('lesson: a tap hops', await next(2), await step());
  // holding without steering builds nothing up and says so
  await page.evaluate(() => T.set()); await page.keyboard.down('Space'); const still = await page.evaluate(() => { T.run(1.2); T.see(); const c = __baxdrive.Race.me(); return { hold: c.hold, side: c.side, asks: document.getElementById('tFire').textContent }; });
  ok('lesson: held without steering there is no pressure, and it asks to steer', still.hold === 0 && still.side === 0 && still.asks === 'Steer!', still);
  await page.keyboard.down('d'); ok('lesson: steering while it is held starts the slide', await next(3), await step()); await page.keyboard.up('Space'); await page.keyboard.up('d'); await page.evaluate(() => T.run(0.2));
  const let_ = async (from) => { await page.evaluate(() => { T.set(); T.run(0.05); }); await page.keyboard.down('d'); await page.keyboard.down('Space'); const slow = await page.evaluate((from) => { T.run(6, () => __baxdrive.Race.me().hold > from); return __baxdrive.Lesson.scale(); }, from); await page.keyboard.up('Space'); await page.evaluate(() => T.run(0.1)); await page.keyboard.up('d'); return slow; };
  await let_(0.6); const early = await step(); ok('lesson: too early is no baxfire, and it says why', early.i === 3 && /Too early/.test(early.text), early);
  await page.evaluate(() => { T.set(); }); await page.keyboard.down('d'); await page.keyboard.down('Space'); await page.evaluate(() => T.run(12, () => __baxdrive.Race.me().choke > 0)); await page.keyboard.up('Space'); await page.keyboard.up('d'); const late = await step(); ok('lesson: too long bangs, and it says why', late.i === 3 && /Too long/.test(late.text), late);
  await page.evaluate(() => T.run(1.5)); const slow = await let_(0.95); ok('lesson: slow motion round the right moment, let go on green counts', slow < 0.5 && await next(4), { slow, ...await step() });
  const crate = await page.evaluate(() => { const { Race, Road } = __baxdrive, c = T.set(); for (let s = 60; s < 200; s += 20) { const p = Road.at(s, 0); Race.crates.push({ id: s, x: p.x, y: p.y, z: p.z, s: p.s, lat: 0, off: 0 }); } T.run(6, () => __baxdrive.Lesson.i === 5); return { i: __baxdrive.Lesson.i, item: c.item }; }); ok('lesson: the crate holds moonshine', crate.i === 5 && crate.item === 'shine', crate);
  await page.keyboard.press('e'); const done = await page.evaluate(() => T.run(4, () => __baxdrive.UI.screen === 'licenceScreen')); s = await now(); ok('lesson: used, licence granted, the race is next', done && s.focus === 'licRace' && !s.lesson, s);
  await page.evaluate(() => { __baxdrive.View.on = true; T.see(); }); await page.keyboard.press('Escape'); s = await now(); ok('with a licence the race is chosen in the menu', s.screen === 'menuScreen' && s.focus === 'raceBtn', s);

  // ---------- choice ----------
  await page.keyboard.press('Enter'); s = await now(); ok('Enter opens the four', s.screen === 'pickScreen' && /^card/.test(s.focus), s);
  await page.focus('#card0'); await page.keyboard.press('ArrowRight'); ok('arrow right: Hank and his car', await page.evaluate(() => document.activeElement.id === 'card1' && /Handsome Hank[\s\S]*The Mirror/.test(document.getElementById('bio').textContent)));
  await page.keyboard.press('Enter'); s = await now(); ok('Enter on a mutant opens the tracks', s.screen === 'trackScreen' && s.focus === 'track0', s);
  await page.keyboard.press('ArrowRight'); ok('arrow right: the mine and what it is', await page.evaluate(() => document.activeElement.id === 'track1' && /old mine/.test(document.getElementById('trackLine').textContent) && document.getElementById('trackBest').textContent === 'No lap yet'));
  await page.keyboard.press('Enter'); s = await now(); ok('Enter: Hank races in the mine, which is remembered', !s.screen && s.phase === 'grid' && await page.evaluate(() => { const { Road, Race, store, UI } = __baxdrive, r = Road.T.id === 'coal' && Race.me().who === 'hank' && store.get('track', 0) === 1; UI.menu(); return r; }), s);
  await page.evaluate(() => { __baxdrive.UI.choose(); __baxdrive.UI.where(); }); await page.keyboard.press('Escape'); s = await now(); await page.keyboard.press('Escape'); const s2 = await now(); ok('Escape goes back, one page at a time', s.screen === 'pickScreen' && s2.screen === 'menuScreen', [s, s2]); await page.evaluate(() => { __baxdrive.View.on = false; __baxdrive.store.set('track', 0); });

  // ---------- the tracks: each is built, drawn and driven once round ----------
  const tours = await page.evaluate(() => { const { Race, Road, Props, UI, View, Brain, TRACKS, store } = __baxdrive, out = []; store.set('laps', 1); store.set('lv', 1); for (let i = 0; i < TRACKS.length; i++) { T.go(() => UI.go('spitney', i)); const gl = View.gl; while (gl.getError()); Race.me().brain = new Brain(Race.me(), 1); let lost = 0, high = 0, loops = 0, low = 0; Race.on('rescue', () => lost++); Race.on('loop', (c, up) => { if (c.me) loops += up ? 1 : 0.1; }); T.run(90, () => { const c = Race.me(), w = Road.world(c.p); if (Race.phase === 'race' && !c.air) { high = Math.max(high, w[2]); low = Math.min(low, w[2]); } return UI.screen === 'overScreen'; }); T.see(); out.push({ id: Road.T.id, end: UI.screen === 'overScreen', lost, high: Math.round(high), low: Math.round(low), loops, blocks: View.blocks.length, props: Props.list.length, error: gl.getError() }); } store.set('laps', 3); store.set('track', 0); T.go(() => UI.track(0)); return out; });
  ok('four tracks: built, drawn, one lap to its end, nobody lost', tours.length === 4 && tours.every((t) => t.end && !t.lost && t.blocks > 10 && t.props > 100 && !t.error), tours);
  ok('Low Tide: once up and round the loop and out again', tours[3].loops === 1.1 && tours[3].high > 40 && tours.slice(0, 3).every((t) => !t.loops && t.high < 25), tours.map((t) => [t.id, t.loops, t.high]));
  const ring = await page.evaluate(() => { const { Road, TRACKS } = __baxdrive; Road.use(3); const O = Road.loop, top = Road.world([O.E[0] + O.len / 2, O.E[1], Road.UP]), c = Road.at(O.cross), far = Math.hypot(c.x - top[0], c.y - top[1]), across = Math.abs(Math.cos(c.yaw - O.yaw)); Road.use(0); return { far: +far.toFixed(1), across: +across.toFixed(2), order: O.b < O.cross, turned: TRACKS.length }; });
  ok('Low Tide: after the big bend the road goes across through the ring', ring.far < 2 && ring.across < 0.1 && ring.order, ring);

  // ---------- the fire button ----------
  const shots = await page.evaluate(() => { const { Race, Input } = __baxdrive, out = []; T.race('hank', 0); for (const t of [0.05, 0.6, 1, 1.35, 3]) { const c = T.set(), f = c.stat.fires, b = c.stat.chokes; Input.keys.KeyD = Input.keys.Space = true; T.run(t); Input.keys.Space = false; T.run(0.04); Input.keys.KeyD = false; out.push([+c.pushK.toFixed(2), c.stat.fires - f, c.stat.chokes - b].join()); T.run(0.5); } return out; });
  ok('let go: nothing, a little, a baxfire, a little, a bang', shots.join(' ') === '1,0,0 1.22,0,0 1.42,1,0 1.22,0,0 1,0,1', shots);
  const early2 = await page.evaluate(() => { const { Input } = __baxdrive; T.race('hank', 0); const c = T.set(); c.air = true; c.p[2] += 1.5; Input.keys.Space = true; T.run(0.1); const inAir = c.hold; T.run(1.2, () => !c.air); Input.keys.KeyD = true; T.run(0.5); const r = { inAir, side: c.side !== 0, hold: c.hold > 0.3 }; Input.keys.Space = Input.keys.KeyD = false; T.run(0.1); return r; });
  ok('pressed in the air: the slide begins after landing', early2.inAir < 0 && early2.side && early2.hold, early2);
  const hot = await page.evaluate(() => { const { Race, Input, UI } = __baxdrive, out = []; for (const from of [3, 1.9, 0]) { T.go(() => UI.go('hank')); T.run(6, () => Race.count < from || Race.phase === 'race'); if (from) Input.keys.Space = true; T.run(6, () => Race.phase === 'race'); out.push(Race.me().stat.fires + ',' + Race.me().stat.chokes); Input.keys.Space = false; } return out; });
  ok('start: held from the 1 on is a hot start, held too long a bang, not at all neither', hot.join(' ') === '0,1 1,0 0,0', hot);
  const over = await page.evaluate(() => { const { Race, Input } = __baxdrive, out = []; T.race('hank', 2); for (const hop of [false, true]) { const c = T.set(); Race.goo.push({ x: c.p[0] + Math.cos(c.yaw) * 14, y: c.p[1] + Math.sin(c.yaw) * 14, z: c.p[2], r: 2, t: 1, left: 9, by: null }); if (hop) { T.run(0.28); Input.keys.Space = true; T.run(0.05); Input.keys.Space = false; } T.run(1); out.push(c.spin > 0 || c.safe > 0); } return out; });
  ok('a puddle whirls the car round, a hop gets it over', over[0] && !over[1], over);

  // ---------- crates: the four things ----------
  const things = await page.evaluate(() => { const { Race, Input, Road, ITEMS } = __baxdrive, out = {}; for (const w of Object.keys(ITEMS)) { T.race('hank', 0, 1); const c = T.set(), o = Race.cars.find((q) => !q.me), p = Road.at(c.s + 45, 0); Object.assign(o, { p: [p.x, p.y, p.z], v: [0, 0], s: p.s, lat: 0, prog: p.s, yaw: p.yaw }); c.prog = c.s; c.item = w; Input.tap.item = true; T.run(0.05); const used = c.item === ''; let hit = ''; Race.on('blow', (q) => { hit = hit || (q === o ? 'other' : 'me'); }); Race.on('whirl', (q) => { hit = hit || (q === o ? 'other' : 'me'); }); T.see(); T.run(8, () => hit || (w === 'shine' ? c.shine <= 0 : false)); out[w] = { used, hit, goo: Race.goo.length > 0 }; } return out; });
  ok('crates: moonshine, leftovers, baxball and hot potato do what they say', Object.values(things).every((t) => t.used) && things.slop.goo && things.ball.hit === 'other' && things.bomb.hit !== '', things);

  // the potato goes over when bumpers meet, well before the cars push each other, and not straight back
  const tater = await page.evaluate(() => { const { Race, Road } = __baxdrive, place = (o, s, lat) => { const p = Road.at(s, lat); Object.assign(o, { p: [p.x, p.y, p.z], v: [Math.cos(p.yaw) * 30, Math.sin(p.yaw) * 30], yaw: p.yaw, s: p.s, lat, air: false }); }, go = (along, lat) => { T.race('hank', 0, 1); const c = T.set(), o = Race.cars.find((q) => !q.me); place(o, 40 + along, lat); Race.bombs.push({ on: c, by: o, fuse: 1, fly: 0, from: c.p.slice(), hot: 0, back: 0 }); T.run(1 / 60); const q = Race.bombs[0], got = q.on === o, left = q.fuse; T.run(1); return { got, left: +left.toFixed(1), kept: !Race.bombs.length || Race.bombs[0].on === o }; }, top = (hot) => { T.race('hank', 0, 0); const c = T.set(); if (hot) Race.bombs.push({ on: c, by: c, fuse: 9, fly: 0, from: c.p.slice(), hot: 0, back: 0 }); T.run(1.5); return Race.speed(c); }; return { behind: go(4.8, 0), beside: go(0, 2.9), far: go(8, 0).got, wide: go(0, 5).got, faster: +(top(true) / top(false)).toFixed(2) }; });
  ok('hot potato: bumper to bumper or side by side hands it over, with time left for the next one', tater.behind.got && tater.beside.got && tater.behind.kept && tater.behind.left > 2 && !tater.far && !tater.wide, tater);
  ok('hot potato: whoever has it is faster', tater.faster > 1.1 && tater.faster < 1.3, tater.faster);

  // ---------- pause ----------
  await page.evaluate(() => { T.race('twins'); __baxdrive.View.on = true; }); await page.keyboard.press('p'); s = await now(); const t0 = await page.evaluate(() => __baxdrive.Race.t); await page.waitForTimeout(400);
  ok('P stops the race, Resume is chosen, the controls are there', s.screen === 'pauseScreen' && s.focus === 'resumeBtn' && t0 === await page.evaluate(() => __baxdrive.Race.t) && await page.isVisible('#pauseScreen .ctl'), s);
  await page.click('#musicBtn'); await page.click('#musicBtn'); await page.waitForTimeout(150); ok('paused means silent, even after a click', await page.evaluate(() => !__baxdrive.Snd.ac || __baxdrive.Snd.ac.state === 'suspended')); await page.focus('#resumeBtn');
  await page.keyboard.press('Enter'); await page.waitForTimeout(300); ok('Enter resumes and uses nothing', await page.evaluate(() => !__baxdrive.UI.paused && !__baxdrive.UI.screen && __baxdrive.Race.me().hold < 0)); await page.evaluate(() => { __baxdrive.View.on = false; });

  // ---------- a whole race, drawn now and then ----------
  const whole = await page.evaluate(() => { const { Race, UI, Brain, store } = __baxdrive; store.set('laps', 3); store.set('lv', 1); T.go(() => UI.go('spitney')); Race.me().brain = new Brain(Race.me(), 1); let bad = 0; for (let i = 0; i < 40 && UI.screen !== 'overScreen'; i++) { T.run(5, () => UI.screen === 'overScreen'); if (i % 4 === 0) T.see(); for (const c of Race.cars) if (![...c.p, ...c.v, c.yaw].every(Number.isFinite)) bad++; } T.see(); return { screen: UI.screen, t: Math.round(Race.t), rows: document.querySelectorAll('#overStats tr').length, best: store.get('best', 0) > 15, bad, title: document.getElementById('overTitle').textContent }; });
  ok('a race runs to its end and its page', whole.screen === 'overScreen' && whole.rows === 5 && whole.best && !whole.bad && whole.t > 60 && whole.t < 130, whole);
  await page.evaluate(() => { __baxdrive.View.on = true; document.getElementById('nextBtn').focus(); }); await page.keyboard.press('Enter'); s = await now(); ok('Enter: again', !s.screen && s.phase === 'grid', s); await page.close();

  // ---------- a thumb ----------
  const phone = await open('baxdrive.html', { viewport: { width: 390, height: 800 }, hasTouch: true, isMobile: true }); await ready(phone);
  const fit = await phone.evaluate(() => { const m = document.getElementById('menuScreen'), r = [...m.querySelectorAll('button, a')].filter((e) => e.offsetParent).map((e) => e.getBoundingClientRect()); return { wide: document.documentElement.scrollWidth <= 390, tall: r.every((q) => q.height >= 40), names: [...m.querySelectorAll('.ctl')].map((q) => q.children[2].textContent) }; }); ok('phone: the menu shows the thumb controls', fit.wide && fit.tall && /thumb/.test(fit.names[0]), fit);
  await phone.tap('#learnBtn'); await hold(phone); const cdp = await phone.context().newCDPSession(phone), touch = async (type, ...pts) => { await cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts.map(([x, y, id]) => ({ x, y, id })) }); await frames(phone, 2); }, mid = (id) => phone.evaluate((id) => { const r = document.getElementById(id).getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, id), T_ = (sec) => phone.evaluate((sec) => { T.run(sec); T.see(); return { i: __baxdrive.Lesson.i, x: +__baxdrive.Input.stick.x.toFixed(2), label: document.getElementById('tFire').textContent }; }, sec);
  await touch('touchStart', [100, 640, 1]); await touch('touchMove', [50, 640, 1]); const l = await T_(0.4); await touch('touchMove', [150, 640, 1]); const r = await T_(1.8); ok('phone: the left thumb steers, the first step is done', l.x === -1 && r.x === 1 && r.i === 1, { l, r });
  await touch('touchEnd'); const [bx, by] = await mid('tFire'); await touch('touchStart', [bx, by, 2]); await T_(0.05); await touch('touchEnd'); const h = await T_(1.4); ok('phone: a tap on the big button hops', h.i === 2 && h.label === 'Slide', h);
  await phone.evaluate(() => T.set()); await touch('touchStart', [100, 640, 1]); await touch('touchStart', [100, 640, 1], [bx, by, 2]); const w1 = await T_(0.7); await touch('touchMove', [150, 640, 1], [bx, by, 2]); const w2 = await T_(0.95); ok('phone: the button itself says steer, then let go', w1.label === 'Steer!' && w2.label === 'Let go!', { w1, w2 }); await touch('touchEnd');
  await phone.evaluate(() => { __baxdrive.View.on = true; }); await phone.tap('#teachSkip'); s = await now(phone); ok('phone: Skip leads to the menu', s.screen === 'menuScreen' && !s.lesson, s); await phone.close();
});
