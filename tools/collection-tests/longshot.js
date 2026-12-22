'use strict';
// LONGSHOT: the mechanics the game stands on. The page's own loop is held after the
// start and stepped by hand, so a slow software renderer does not change the result.
// Without WebGL the menu has to say why there is no game.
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
    const m = new L.Mutant('husk', { p: [0, 0], near: L.City.nodes[5] }, 1e9); m.yaw = m.look = Math.PI; m.p = [...s.p, L.City.ground(...s.p)]; m.home = [...s.p]; m.cool = 1e9; m.rouse = () => {}; m.pose(); L.Horde.list.push(m); L.Horde.skin(); window.__m = m;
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
  await page.reload(); await until(page, () => !!window.__longshot && __longshot.View.time > 0.1);
  await page.evaluate(() => { __longshot.UI.lock = () => {}; });
  await page.click('#startBtn'); await until(page, () => __longshot.Game.state === 'play' && __longshot.Game.t > 0.5);
  ok('hints: a second game shows none', (await hint()) === '' && (await page.evaluate(() => __longshot.Hints.step === 4)));
  await page.close();
}

suite(async ({ ok, open, mode }) => {
  const page = await open(null);
  await page.addInitScript(() => { const raf = window.requestAnimationFrame.bind(window); window.requestAnimationFrame = (f) => raf((t) => { if (window.__hold) window.__held = f; else f(t); }); });
  if (!mode.gl) await page.addInitScript(() => { const get = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function (k, ...a) { return /^webgl/.test(k) ? null : get.call(this, k, ...a); }; });
  await page.goto('file://' + require('./lib').ROOT + '/longshot.html' + mode.query.replace('flevel=0&fpx=0.3', 'flevel=2&fpx=0.06'));
  await until(page, () => !!window.__longshot);
  if (!(await page.evaluate(() => __longshot.View.on))) {
    ok('without WebGL: says why, offers the way back', !mode.gl && (await page.evaluate(() => !document.getElementById('noGl').classList.contains('hidden') && document.getElementById('noGl').textContent.length > 20 && document.getElementById('startBtn').classList.contains('hidden') && !!document.querySelector('#menuScreen a[href="index.html"]'))));
    return;
  }
  await until(page, () => __longshot.View.time > 0.1);
  await page.evaluate(() => { __longshot.UI.lock = () => {}; });
  await page.click('#startBtn');
  await until(page, () => __longshot.Game.state === 'play' && __longshot.Game.t > 0);
  await page.evaluate(() => {
    window.__hold = true; const L = __longshot, G = L.Game;
    window.T = {
      run(n) { for (let i = 0; i < n; i++) G.tick(); },
      // an empty range with a wave that never comes
      clear() { L.Horde.clear(); G.bullets.length = 0; Object.assign(G, { rest: 1e9, hp: 100, wind: 0, windTo: 0, ammo: 5, bolt: 0, reload: 0, kick: 0, kickV: 0, slipYaw: 0, slipPitch: 0, breath: 1, winded: 0, state: 'play' }); },
      put(kind, x, y) { const m = new L.Mutant(kind, { p: [0, 0], near: L.City.nodes[5] }, 1e9); m.yaw = m.look = Math.PI; m.p = [x, y, L.City.ground(x, y)]; m.home = [x, y]; m.goal = null; m.cool = 1e9; m.pose(); L.Horde.list.push(m); L.Horde.skin(); return m; },
      scope() { G.setScope(true); this.run(60); },
      still() { G.amp = 0; G.sway = [0, 0]; }
    };
  });

  // the marks in the scope: aim so that the mark of the range lies on the chest
  const marks = await page.evaluate(() => {
    const L = __longshot, G = L.Game, out = []; T.clear(); T.scope();
    for (const R of [200, 300, 400, 500, 600]) {
      T.clear(); // the bullet flies an arc above the line of sight, so the arc has to be free, for a small and a large mutant
      const clear = (p) => { const a = L.Bal.solve(G.eye(), p, [0, 0, 0], 0), b = L.Bal.fire(G.eye(), a[0], a[1], 0), end = a[2] / L.Bal.V - 0.004; for (let t = 0; t < end; t += 0.02) if (L.City.cast(L.Bal.at(b, t), L.Bal.at(b, Math.min(end, t + 0.02)))) return false; return true; };
      const spot = L.City.spots.filter((s) => Math.abs(s.d - Math.sqrt(R * R - 8100)) < 12 && [1.1, 1.45, 1.7].every((z) => clear(L.add([...s.p, L.City.ground(...s.p)], [0, 0, z]))))[0]; if (!spot) { out.push([R, 'no place']); continue; }
      const m = T.put('husk', spot.p[0], spot.p[1]), c = m.J[1], d = L.sub(c, G.eye()), a = L.anglesOf(d), r = L.len(d); T.still();
      G.yaw = a[0]; G.pitch = a[1] + L.Bal.hold(r, a[1]); G.trigger(); T.run(110); out.push([Math.round(r), m.dead > 0]);
    }
    return out;
  });
  ok('range marks: the mark on the chest kills at every range', marks.every((m) => m[1] === true), marks);
  const drop = await page.evaluate(() => { const L = __longshot, G = L.Game; T.clear(); const s = L.City.spots.filter((q) => q.d > 560 && q.d < 620)[0], m = T.put('husk', s.p[0], s.p[1]), a = L.anglesOf(L.sub(m.J[1], G.eye())); T.still(); G.yaw = a[0]; G.pitch = a[1]; G.trigger(); T.run(120); return { hp: m.hp, streak: G.streak }; });
  ok('crosshair on the chest at 600 m: falls short', drop.hp === 100 && drop.streak === 0, drop);
  const lead = await page.evaluate(() => { const L = __longshot, G = L.Game; T.clear(); G.wind = G.windTo = 0; const m = T.put('runner', 0, 300); m.J[1][2] += 0; const v = [5, 0, 0], a = L.Bal.solve(G.eye(), m.J[1], v, 8), b = L.Bal.fire(G.eye(), a[0], a[1], 8), t = L.len(L.sub(m.J[1], G.eye())) / L.Bal.V; let best = 9; for (let k = t - 0.1; k < t + 0.1; k += 0.001) best = Math.min(best, L.len(L.sub(L.Bal.at(b, k), L.add(m.J[1], v, k)))); return best; });
  ok('lead and wind: the solved shot meets a moving target', lead < 0.2, lead);

  const zones = await page.evaluate(() => {
    const L = __longshot, G = L.Game, shoot = (m, p) => { G.bullets.length = 0; G.bolt = G.reload = G.kick = G.kickV = 0; G.ammo = 5; T.still(); const a = L.Bal.solve(G.eye(), p, [0, 0, 0], 0); G.yaw = a[0]; G.pitch = a[1]; G.trigger(); T.run(100); };
    const o = {}; T.clear(); G.setZoom(3); let m = T.put('brute', 0, 217); m.yaw = Math.PI; T.run(1); shoot(m, L.add(m.J[1], [0, -0.3, -0.1])); o.plate = m.hp; T.clear(); m = T.put('brute', 0, 217); shoot(m, m.J[2]); o.head = m.dead > 0;
    T.clear(); m = T.put('husk', 3, 217); const n = T.put('husk', 10, 217); n.state = 'idle'; shoot(m, m.J[13]); o.lame = m.lame; o.woke = m.state; o.heard = n.wake < 1e8; return o;
  });
  ok('brute: armour holds, the head does not', zones.plate > 200 && zones.head, zones);
  ok('a hit leg slows, shots wake the neighbours', zones.lame < 1 && zones.woke !== 'idle' && zones.heard, zones);

  // a barrel between three: one shot, all dead, half again on top; gone until the next wave
  const keg = await page.evaluate(() => {
    const L = __longshot, G = L.Game, C = L.City, out = { places: 0 }; T.clear(); G.restock(); T.scope();
    const free = (p) => { const a = L.Bal.solve(G.eye(), p, [0, 0, 0], 0), b = L.Bal.fire(G.eye(), a[0], a[1], 0), end = a[2] / L.Bal.V - 0.006; for (let t = 0; t < end; t += 0.02) if (C.cast(L.Bal.at(b, t), L.Bal.at(b, Math.min(end, t + 0.02)))) return false; return true; };
    const centre = (b) => b.p; out.places = C.barrels.filter((b, i) => !C.barrels.slice(0, i).some((o) => L.len(L.sub(o.p, b.p)) < 9)).length;
    // streets run at every 54 m: how far the farthest barrel stands from the middle of one
    const off = (v) => Math.abs(((v % 54) + 54) % 54 - 27);
    out.street = Math.max(...C.barrels.map((b) => Math.min(off(b.p[0]), off(b.p[1] - 163 + 27))));
    const k = C.barrels.findIndex((b) => free(b.p) && C.barrels.some((o) => o !== b && L.len(L.sub(o.p, b.p)) < 9)), b = C.barrels[k], mate = C.barrels.find((o) => o !== b && L.len(L.sub(o.p, b.p)) < 9);
    const men = [[-3, 0], [3, 0], [0, 3]].map(([x, y]) => T.put('husk', centre(b)[0] + x, centre(b)[1] + y));
    const a = L.Bal.solve(G.eye(), b.p, [0, 0, 0], 0); T.still(); G.yaw = a[0]; G.pitch = a[1]; const s0 = G.score; G.trigger();
    let first = 0, second = 0; for (let i = 0; i < 120; i++) { T.run(1); if (b.gone && !first) first = i; if (mate.gone && !second) second = i; }
    out.dead = men.filter((m) => m.dead).length; out.points = G.score - s0; out.delay = (second - first) / 60; out.through = !C.cast(L.add(b.p, [-1, 0, 0.3]), L.add(b.p, [1, 0, 0.3]));
    T.run(1); G.wave = 0; G.nextWave(); L.Horde.clear(); out.back = !b.gone && !mate.gone && !!C.cast(L.add(b.p, [-1, 0, 0.3]), L.add(b.p, [1, 0, 0.3]));
    return out;
  });
  ok('barrels: 20 to 25 places, at most 6 m off the middle of a street', keg.places >= 20 && keg.places <= 25 && keg.street <= 6, [keg.places, keg.street]);
  ok('barrels: one shot takes three, chain pays half again, the next goes 0.25 s later', keg.dead === 3 && keg.points === 450 && Math.abs(keg.delay - 0.25) < 0.05, keg);
  ok('barrels: gone for bullets and sight, back with the next wave', keg.through && keg.back, keg);

  // every kind within its budget of lumps, the new pieces with their zones
  const body = await page.evaluate(() => {
    const L = __longshot, out = {};
    for (const kind of Object.keys(L.KINDS)) {
      T.clear(); const m = T.put(kind, 0, 300); m.charge = kind === 'spitter' ? 0.8 : 0; m.pose(); L.Horde.skin();
      const zones = L.Horde.zones.slice(m.first, m.first + m.count), n = (z) => zones.filter((q) => q === z).length;
      out[kind] = [m.count, n('head'), n('plate'), n('sac'), Math.round(100 * Math.min(m.J[5][2], m.J[8][2]) - 100 * m.p[2]) / 100];
    }
    return out;
  });
  ok('looks: at most 30 lumps, heads stay open, runner hands near the ground', Object.values(body).every((b) => b[0] <= 30 && b[1] >= 4) && body.brute[2] === 4 && body.spitter[3] === 1 && body.runner[4] < 0.25 && body.husk[4] > body.runner[4], body);

  // the sniper: kneels when ducking, works the bolt, changes the magazine; 16 boxes at most
  const figure = await page.evaluate(() => {
    const L = __longshot, G = L.Game, V = L.View, keep = [G.duck, G.bolt, G.reload]; let most = 0, lumps = 0;
    const pose = (duck, bolt, reload) => { Object.assign(G, { duck, bolt, reload }); V.figure(0, -0.2, 0); most = Math.max(most, V.gun.n); lumps = Math.max(lumps, V.self.n); let top = -1e9; for (let i = 0; i < V.self.n; i++) top = Math.max(top, V.selfD[i * 20 + 11]); const box = (i) => [...V.gun.d.slice(i * 16, i * 16 + 3)]; return { head: top - (L.City.eye[2] - 1.62), knob: box(11), mag: box(7) }; };
    const stand = pose(0, 0, 0), kneel = pose(1, 0, 0), bolt = pose(0, L.RIFLE.bolt * 0.55, 0), swap = pose(0, 0, L.RIFLE.reload * 0.65);
    for (let t = 0.01; t < L.RIFLE.reload; t += 0.05) pose(0, 0, t);
    [G.duck, G.bolt, G.reload] = keep;
    return { boxes: most, lumps, stand: +stand.head.toFixed(2), kneel: +kneel.head.toFixed(2), bolt: +L.len(L.sub(bolt.knob, stand.knob)).toFixed(2), mag: +L.len(L.sub(swap.mag, stand.mag)).toFixed(2) };
  });
  ok('sniper: kneels, moves bolt and magazine, within 16 boxes and 120 lumps', figure.boxes <= 16 && figure.lumps <= 120 && figure.kneel < figure.stand - 0.45 && figure.bolt > 0.08 && figure.mag > 0.15, figure);

  // marks stay where bullets and blood went, at most 96; the material decides what flies
  const marks96 = await page.evaluate(() => {
    const L = __longshot, G = L.Game, V = L.View, C = L.City; T.clear(); T.scope(); V.dn = V.di = 0;
    const wake = []; const spawn = V.spawn; V.spawn = function (...a) { if (a[2] === 0.4) wake.push(1); return spawn.apply(this, a); };
    const s = C.spots.find((q) => q.d > 280 && q.d < 340), m = T.put('husk', s.p[0], s.p[1]), a = L.Bal.solve(G.eye(), m.J[1], [0, 0, 0], 0); T.still(); G.yaw = a[0]; G.pitch = a[1]; G.trigger(); T.run(100); V.spawn = spawn;
    const out = { blood: V.dd[7], n: V.dn, wake: wake.length, mats: [...new Set(C.boxes.map((b) => b.mat))].sort() };
    const at = [s.p[0], s.p[1], C.ground(...s.p)], hit = C.cast(L.add(at, [0.3, 0, 30]), L.add(at, [0.3, 0, -3])); V.handle('impact', hit);
    out.hole = V.dd[8 + 7]; out.up = +V.dd[8 + 6].toFixed(2);
    for (let i = 0; i < 200; i++) V.decal(at, [0, 0, 1], 0.2, 0); out.most = V.dn; V.draw(0.016); out.gl = V.gl.getError();
    return out;
  });
  ok('marks: blood behind a hit, a hole where a bullet struck, 96 at most; a wake in the scope', marks96.n === 1 && marks96.blood === 1 && marks96.hole === 3 && marks96.up > 0.5 && marks96.most === 96 && marks96.gl === 0 && marks96.wake > 20 && marks96.mats.join() === 'brick,concrete,tin', marks96);

  // six landmarks the ridge can see, the streets free; enough places and roofs; within the box budget
  const town = await page.evaluate(() => {
    const L = __longshot, C = L.City, G = L.Game, mod = (v) => ((v % 54) + 54) % 54;
    const reach = (e, k) => Math.abs(e.ax[k]) * e.h[0] + Math.abs(e.ay[k]) * e.h[1] + Math.abs(e.az[k]) * e.h[2];
    // streets run every 54 m, at x = 27 and y = 163: how close does a landmark come to the middle of one,
    // with anything a mutant could run into (what hangs higher may reach over)
    const low = C.landmarks.flatMap((l) => l.boxes).filter((e) => e.c[2] - reach(e, 2) < C.ground(e.c[0], e.c[1]) + 3.5);
    const clear = Math.min(...low.map((e) => Math.min(Math.abs(mod(e.c[0]) - 27) - reach(e, 0), Math.min(mod(e.c[1] - 163), 54 - mod(e.c[1] - 163)) - reach(e, 1))));
    const seen = C.landmarks.map((l) => { let n = 0; for (const e of l.boxes) { const h = C.cast(G.eye(), e.c); if (h && L.len(L.sub(h.p, e.c)) < 3) n++; } return [l.name, n]; });
    return { seen, clear: +clear.toFixed(1), boxes: C.boxes.length, spots: C.spots.length, roofs: C.roofs.length, high: Math.max(...C.boxes.map((e) => e.c[2] + reach(e, 2))) };
  });
  ok('city: six landmarks in view, over 500 places and 300 roofs, at most 28000 boxes, nothing above 40 m', town.seen.length === 6 && town.seen.every((s) => s[1] >= 3) && town.clear > 8 && town.boxes <= 28000 && town.spots > 500 && town.roofs > 300 && town.high < 40, town);

  // every four waves another light; the storm blows harder; in the dark every mutant shows its eyes
  const moods = await page.evaluate(() => {
    const L = __longshot, G = L.Game, V = L.View, out = { seq: [1, 4, 5, 8, 9, 12, 13].map((w) => G.moodOf(w)[0]).join(''), wind: {}, eyes: {} };
    for (const [mood, w] of [['dusk', 4], ['storm', 8], ['night', 9]]) {
      let most = 0; for (let i = 0; i < 40; i++) { T.clear(); G.wave = w - 1; G.nextWave(); most = Math.max(most, Math.abs(G.windTo)); }
      out.wind[mood] = +most.toFixed(1); V.draw(1.5); const half = V.blend; V.draw(1.6);
      for (const m of L.Horde.list) m.yaw = 0;                  // all facing away
      let lit = 0; const gl = V.gl, draw = gl.drawArrays; gl.drawArrays = function (mode, a, n) { if (mode === gl.POINTS) lit = n; return draw.apply(this, arguments); }; V.draw(0.02); gl.drawArrays = draw;
      out.eyes[mood] = { lit, alive: G.alive(), mood: V.mood, half: mood === 'dusk' ? 1 : +half.toFixed(2), blend: V.blend };
    }
    // the light turns while the next wave is still on its way
    T.clear(); G.wave = 4; G.mood = 'storm'; G.rest = 0; T.run(1); out.after = G.mood; G.wave = 8; G.rest = 0; T.run(1); out.before = G.mood;
    T.clear(); G.mood = 'dusk'; G.wave = 1; G.windTo = G.wind = 0; V.draw(4); V.draw(4); G.rest = 1e9;
    return out;
  });
  ok('moods: sunset, ash storm, night, four waves each; three seconds from one to the next', moods.seq === 'ddssnnd' && moods.after === 'storm' && moods.before === 'night' && ['storm', 'night'].every((k) => moods.eyes[k].mood === k && moods.eyes[k].half > 0.4 && moods.eyes[k].half < 0.6 && moods.eyes[k].blend === 1), moods);
  ok('moods: the storm blows harder, in storm and night every living mutant shows eyes', moods.wind.storm > 11.5 && moods.wind.storm <= 15 && moods.wind.dusk <= 7 && ['storm', 'night'].every((k) => moods.eyes[k].lit >= moods.eyes[k].alive), moods);

  // sound: a pad that fills as they climb, a voice per kind, all but the heart muffled on a held breath
  const sound = await page.evaluate(() => {
    const L = __longshot, G = L.Game, S = L.Snd, M = L.Music, out = { pad: [], calls: {}, deaths: {} }; S.init(); T.clear();
    const count = (fn) => { let n = 0; const t = S.tone, h = S.hiss; S.tone = function (...a) { n++; return t.apply(this, a); }; S.hiss = function (...a) { n++; return h.apply(this, a); }; fn(); S.tone = t; S.hiss = h; return n; };
    for (const n of [0, 1, 4, 12]) { M.step(n); out.pad.push(M.level); }
    for (const kind of ['husk', 'runner', 'brute', 'spitter']) {
      const m = T.put(kind, 0, 300); S.last.wake = 0; out.calls[kind] = count(() => { m.state = 'idle'; m.setOff(); }); out.deaths[kind] = count(() => S.handle('kill', m, { zone: 'body' }));
    }
    T.clear(); G.setScope(true); T.run(60); const beat = []; const tone = S.tone; S.tone = function (...a) { if (a[4] && a[4].to) beat.push(a[4].to === S.beat); return tone.apply(this, a); };
    G.holding = true; S.last.step = S.last.heart = 0; S.step(G.t + 5); out.held = S.muffled; G.holding = false; S.step(G.t + 7); out.free = S.muffled; S.tone = tone; out.beat = beat; G.setScope(false); T.run(90);
    const m = T.put('brute', -20, 80); m.state = 'march'; S.last.foot = 0; S.last.growl = 1e9; out.steps = count(() => S.step(G.t + 9)); out.climb = M.level; T.clear();
    const b = document.getElementById('musicBtn'); b.click(); out.off = [M.on, b.textContent, M.g.gain.value]; b.click(); out.on = [M.on, b.textContent];
    return out;
  });
  ok('sound: the pad fills with the climbers, every kind calls and dies in its own voice', sound.pad.join() === '1,2,3,5' && ['husk', 'runner', 'brute', 'spitter'].every((k) => sound.calls[k] > 0 && sound.deaths[k] > 0) && sound.steps > 0 && sound.climb === 2, sound);
  ok('sound: a held breath muffles everything but the heart; Music can be switched off', sound.held === true && sound.free === false && sound.beat.length === 2 && sound.beat.every(Boolean) && sound.off[0] === false && sound.off[1] === 'Music: off' && sound.on[0] === true, sound);

  // both views on the same spot, and back again without drift
  const swap = await page.evaluate(() => { const L = __longshot, G = L.Game, out = []; T.clear(); G.setScope(false); T.run(90); for (const [y, p] of [[0.05, -0.2], [-0.4, -0.25], [0.5, -0.17], [0, -0.45]]) { T.still(); G.slipYaw = G.slipPitch = 0; G.yaw = y; G.pitch = p; const c = G.behind(y, p), far = (e, a, b) => { const h = L.City.cast(e, L.add(e, L.dirOf(a, b), 1100)); return h ? h.p : L.add(e, L.dirOf(a, b), 800); }, P = far(c, y, p); G.setScope(true); const Q = far(G.eye(), G.yaw, G.pitch); T.run(90); G.setScope(false); out.push([L.len(L.sub(P, Q)), Math.hypot(G.yaw - y, G.pitch - p)]); T.run(90); } return out; });
  ok('scope opens on the spot under the dot and gives it back', swap.every((s) => s[0] < 1 && s[1] < 0.004), swap.map((s) => s.map((v) => +v.toFixed(4))));

  // spit: ducking saves you, standing does not, and it can be shot down
  const spit = await page.evaluate(() => { const L = __longshot, G = L.Game, r = L.City.roofs[0], go = (duck) => { T.clear(); const m = new L.Mutant('spitter', r, 1e9); L.Horde.list.push(m); m.spit(); G.setDuck(duck); T.run(240); G.setDuck(false); T.run(60); return G.hp; }; return { stand: go(false), duck: go(true), roofs: L.City.roofs.length }; });
  ok('spit hurts, ducking saves', spit.stand < 100 && spit.duck === 100 && spit.roofs > 40, spit);

  const breath = await page.evaluate(() => { const G = __longshot.Game, wide = (n) => { let m = 0; for (let i = 0; i < n; i++) { G.tick(); m = Math.max(m, Math.hypot(...G.sway)); } return m; }; T.clear(); T.scope(); T.run(120); const free = wide(200); G.holding = true; T.run(60); const held = wide(120); T.run(130); const spent = wide(60); G.holding = false; return { free, held, spent }; });
  ok('held breath steadies, too long makes it worse', breath.held < breath.free * 0.3 && breath.spent > breath.free, breath);

  // real keys and buttons
  await page.evaluate(() => { T.clear(); __longshot.Game.setScope(false); T.run(90); window.__hold = false; const f = window.__held; if (f) requestAnimationFrame(f); });
  await page.keyboard.press('f'); await until(page, () => __longshot.Game.aimed());
  await page.keyboard.press('Enter'); await until(page, () => __longshot.Game.ammo === 4);
  await page.keyboard.press('r'); await until(page, () => __longshot.Game.reload > 0);
  await page.keyboard.down('s'); await until(page, () => __longshot.Game.ducking && !__longshot.Game.want); await page.keyboard.up('s');
  ok('keys: scope, fire, reload, duck', true);
  await page.mouse.move(600, 300); await page.mouse.down({ button: 'right' }); await until(page, () => __longshot.Game.want); await page.waitForTimeout(400); await page.mouse.up({ button: 'right' }); await until(page, () => !__longshot.Game.want);
  ok('right button held: scope up, let go: down', true);
  await page.keyboard.press('p'); const t0 = await page.evaluate(() => __longshot.Game.t); await page.waitForTimeout(400);
  ok('pause stops the game', await page.evaluate((t) => __longshot.UI.paused && __longshot.Game.t === t && !document.getElementById('pauseScreen').classList.contains('hidden') && document.activeElement.id === 'resumeBtn' && document.getElementById('menuScreen').inert, t0));
  await page.keyboard.press('Enter'); await until(page, (t) => !__longshot.UI.paused && __longshot.Game.t > t, t0); ok('Enter resumes', true);

  await page.evaluate(() => { const G = __longshot.Game; G.score = 1234; G.hurtBy(500, 'husk'); });
  await until(page, () => !document.getElementById('overScreen').classList.contains('hidden'));
  ok('game over with figures and best score', await page.evaluate(() => document.querySelectorAll('#overStats .row').length === 6 && /1,234/.test(document.getElementById('overStats').textContent) && __longshot.Game.best === 1234));
  await page.click('#againBtn'); await until(page, () => __longshot.Game.state === 'play' && __longshot.Game.t > 0);
  ok('a new game starts fresh', await page.evaluate(() => __longshot.Game.score === 0 && __longshot.Game.hp === 100 && __longshot.Game.ammo === 5));
  const err = await page.evaluate(() => { const V = __longshot.View; for (const l of [2, 1, 0]) { V.level = l; V.size(); V.shadow(); V.draw(0.016); } V.level = 2; V.size(); V.shadow(); return __longshot.View.gl.getError(); });
  ok('no GL error', err === 0, err);
  await page.close();

  mode.query = mode.query.replace('flevel=0&fpx=0.3', 'flevel=2&fpx=0.06');
  await hints({ ok, open });
  const phone = await open('longshot.html', { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
  await until(phone, () => !!window.__longshot && __longshot.View.time > 0.1); await phone.tap('#startBtn'); await until(phone, () => __longshot.Game.state === 'play');
  await phone.tap('#tScope'); await until(phone, () => __longshot.Game.aimed()); await phone.tap('#tFire'); await until(phone, () => __longshot.Game.shots === 1);
  ok('touch: scope and fire buttons', true);
});
