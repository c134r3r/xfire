'use strict';
// LONGSHOT: the mechanics the game stands on. The page's own loop is held after the
// start and stepped by hand, so a slow software renderer does not change the result.
// Without WebGL the menu has to say why there is no game.
const { suite, until } = require('./lib');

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
      clear() { L.Horde.clear(); G.bullets.length = 0; L.Horde.spits.length = 0; G.fuses.length = 0; L.Gear.reset(); Object.assign(G, { arm: L.RIFLE, mags: { rocket: 1, mg: L.MACHINE.mag }, swap: 0, mount: 0, heat: 0, firing: false, rest: 1e9, hp: 100, wind: 0, windTo: 0, ammo: 5, bolt: 0, reload: 0, kick: 0, kickV: 0, slipYaw: 0, slipPitch: 0, breath: 1, winded: 0, state: 'play' }); },
      put(kind, x, y) { const m = L.makeMutant(kind, { p: [0, 0], near: L.City.nodes[5] }, 1e9); m.yaw = m.look = Math.PI; m.p = [x, y, L.City.ground(x, y)]; m.home = [x, y]; m.goal = null; m.cool = 1e9; m.slT = 0; m.pose(); L.Horde.list.push(m); return m; },      // slT: forget the slope of the old place
      scope() { G.setScope(true); this.run(60); },
      still() { G.amp = 0; G.sway = [0, 0]; },
      // a weapon in the hands, ready
      take(i) { G.setArm(i); this.run(60); if (!G.gunner) { G.setScope(true); this.run(60); } },
      at(p, bal) { const a = bal.solve(G.eye(), p, [0, 0, 0], 0); this.still(); G.slipYaw = G.slipPitch = 0; G.yaw = a[0]; G.pitch = a[1]; }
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

  // rockets, rolled barrels and red ones set each other off, and all of it is one chain
  const mixed = await page.evaluate(() => {
    const L = __longshot, G = L.Game, C = L.City, X = L.Gear, o = {}, chains = [], hear = (n, a) => { if (n === 'chain') chains.push({ n: a.n, pts: a.pts }); }; G.listeners.push(hear);
    const b = C.barrels.find((k) => !C.barrels.some((q) => q !== k && L.len(L.sub(q.p, k.p)) < 12)), near = (dx, dy) => { const p = [b.p[0] + dx, b.p[1] + dy]; return [...p, C.ground(...p) + 0.32]; }, roll = (p) => { const r = X.make(0); r.p = p; r.v = 0; r.rest = true; X.pose(r); X.rolling.push(r); return r; };
    T.clear(); G.restock(); let r = roll(near(5, 0)); const far = T.put('husk', b.p[0] + 11, b.p[1]), men = [T.put('husk', b.p[0] - 3, b.p[1]), T.put('husk', b.p[0], b.p[1] + 3)], s0 = G.score; G.boom(b); T.run(30);
    o.red = X.rolling.length === 0 && far.dead > 0 && men.every((m) => m.dead); o.one = chains.length === 1 && chains[0].n === 3 && chains[0].pts === 450 && G.score - s0 === 450;
    T.clear(); G.restock(); r = roll(near(5, 0)); X.ignite(r); T.run(30); o.rolled = b.gone;
    T.clear(); G.restock(); G.explode(near(4, 0), { r: 6, flesh: 170, steel: 0 }, null); T.run(5); o.early = b.gone; T.run(20); o.rocket = b.gone;
    G.listeners.splice(G.listeners.indexOf(hear), 1); T.clear(); G.restock(); return o;
  });
  ok('barrels: red ones, rolled ones and rockets set each other off, counted as one chain', mixed.red && mixed.one && mixed.rolled && !mixed.early && mixed.rocket, mixed);

  // what tells the kinds apart, in their gait: zones, and hands
  const body = await page.evaluate(() => {
    const L = __longshot, out = {};
    for (const kind of ['husk', 'runner', 'brute', 'spitter']) {
      T.clear(); const m = T.put(kind, 0, 300); m.speed = m.K.speed; let low = 9; for (m.phase = 0; m.phase < 6.3; m.phase += 0.3) { m.pose(); low = Math.min(low, m.J[5][2] - m.p[2], m.J[8][2] - m.p[2]); } const n = (z) => m.body.solid.filter((p) => p.zone === z).length, thick = (k) => Math.max(...m.body.solid.filter((p) => p.bone === k).map((p) => p.rx));
      out[kind] = { head: n('head'), plate: n('plate'), sac: n('sac'), hands: +(low / m.size).toFixed(2), arms: +(thick(7) / thick(4)).toFixed(2) };
    }
    return out;
  });
  ok('looks: heads stay open, armour and sac where they belong, runner on its hands, husk with uneven arms', Object.values(body).every((b) => b.head >= 4) && body.brute.plate >= 4 && body.husk.plate + body.runner.plate + body.spitter.plate === 0 && body.spitter.sac >= 1 && body.runner.hands < 0.35 && body.husk.hands > body.runner.hands && body.husk.arms > 1.3, body);

  // the sniper: kneels when ducking with the rifle on the bags, works the bolt, changes the magazine
  const figure = await page.evaluate(() => {
    const L = __longshot, G = L.Game, V = L.View, keep = [G.duck, G.bolt, G.reload], at = (F, k) => [...F.slice(k * 12 + 9, k * 12 + 12)], up = (F, k) => F[k * 12 + 8], size = (F, k) => Math.hypot(...F.slice(k * 12, k * 12 + 3)), HAND = 8, LEFT = 5;
    const pose = (duck, bolt, reload) => { Object.assign(G, { duck, bolt, reload }); V.figure(0, -0.2, 0); const F = V.F1.rifle; return { head: V.selfJ[2][2] - (L.City.eye[2] - 1.62), hand: V.selfJ[HAND].slice(), left: V.selfJ[LEFT].slice(), body: at(F, 0), bolt: at(F, 1), mag: at(F, 2), spent: size(F, 4), pod: up(F, 3), gunUp: up(F, 0) }; };
    const d = (a, b) => +L.len(L.sub(a, b)).toFixed(2), stand = pose(0, 0, 0), kneel = pose(1, 0, 0), bolt = pose(0, G.boltTime() * 0.5, 0), swap = pose(0, 0, G.loadTime() * 0.7), full = pose(0, 0, G.loadTime() * 0.4), ram = pose(0, 0, G.loadTime() * 0.11);
    [G.duck, G.bolt, G.reload] = keep;
    return { stand: +stand.head.toFixed(2), kneel: +kneel.head.toFixed(2), pod: [stand.pod, kneel.pod].map((v) => +v.toFixed(2)), rest: +(kneel.body[2] - L.City.ground(0, 0.72)).toFixed(2), bolt: d(bolt.bolt, stand.bolt), hand: d(bolt.hand, stand.hand), mag: d(full.mag, stand.mag), belt: d(swap.left, stand.left), ram: d(ram.bolt, stand.bolt), spent: [stand.spent, swap.spent] };
  });
  ok('sniper: kneels with the bipod down, the hand works the bolt and brings a new magazine', figure.kneel < figure.stand - 0.45 && Math.abs(figure.pod[0]) < 0.6 && figure.pod[1] > 0.95 && figure.rest > 0.55 && figure.rest < 0.95 && figure.bolt > 0.08 && figure.hand > 0.08 && figure.mag > 0.1 && figure.belt > 0.2 && figure.ram > 0.08 && figure.spent[0] === 0 && figure.spent[1] > 0.9, figure);

  // marks stay where bullets and blood went, at most 160; the material decides what flies
  const stains = await page.evaluate(() => {
    const L = __longshot, G = L.Game, V = L.View, C = L.City; T.clear(); T.scope(); V.dn = V.di = 0;
    const wake = []; const spawn = V.spawn; V.spawn = function (...a) { if (a[2] === 0.4) wake.push(1); return spawn.apply(this, a); };
    const s = C.spots.find((q) => q.d > 280 && q.d < 340), m = T.put('husk', s.p[0], s.p[1]), a = L.Bal.solve(G.eye(), m.J[1], [0, 0, 0], 0); T.still(); G.yaw = a[0]; G.pitch = a[1]; G.trigger(); T.run(100); V.spawn = spawn;
    const out = { blood: V.dd[7], n: V.dn, wake: wake.length, mats: [...new Set(C.boxes.map((b) => b.mat))].sort() };
    const at = [s.p[0], s.p[1], C.ground(...s.p)], hit = C.cast(L.add(at, [0.3, 0, 30]), L.add(at, [0.3, 0, -3])); V.handle('impact', hit);
    out.hole = V.dd[12 * V.di - 5]; out.up = +V.dd[12 * V.di - 6].toFixed(2);
    for (let i = 0; i < 200; i++) V.decal(at, [0, 0, 1], 0.2, 0); out.most = V.dn; V.draw(0.016); out.gl = V.gl.getError();
    return out;
  });
  ok('marks: blood behind a hit, a hole where a bullet struck, 160 at most; a wake in the scope', stains.n >= 1 && stains.n <= 2 && stains.blood === 1 && stains.hole === 3 && stains.up > 0.5 && stains.most === 160 && stains.gl === 0 && stains.wake > 20 && stains.mats.join() === 'brick,concrete,tin', stains);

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

  // sound: music that fills as they climb, a voice per kind, all but the heart muffled on a held breath
  const sound = await page.evaluate(() => {
    const L = __longshot, G = L.Game, S = L.Snd, M = L.Music, out = { pad: [], calls: {}, deaths: {} }; S.init(); T.clear();
    const count = (fn) => { let n = 0; const t = S.tone, h = S.hiss; S.tone = function (...a) { n++; return t.apply(this, a); }; S.hiss = function (...a) { n++; return h.apply(this, a); }; fn(); S.tone = t; S.hiss = h; return n; };
    for (const n of [0, 1, 4, 12]) { M.step(n); out.pad.push(M.level); }
    for (const kind of ['husk', 'runner', 'brute', 'spitter', 'biker', 'tank']) {
      const m = T.put(kind, 0, 300); S.last.wake = 0; out.calls[kind] = count(() => { m.state = 'idle'; m.setOff(); }); out.deaths[kind] = count(() => S.handle('kill', m, { zone: 'body' }));
    }
    T.clear(); G.setScope(true); T.run(60); const beat = []; const tone = S.tone; S.tone = function (...a) { if (a[4] && a[4].to) beat.push(a[4].to === S.beat); return tone.apply(this, a); };
    G.holding = true; S.last.step = S.last.heart = 0; S.step(G.t + 5); out.held = S.muffled; G.holding = false; S.step(G.t + 7); out.free = S.muffled; S.tone = tone; out.beat = beat; G.setScope(false); T.run(90);
    const m = T.put('brute', -20, 80); m.state = 'march'; S.last.foot = 0; S.last.growl = 1e9; out.steps = count(() => S.step(G.t + 9)); out.climb = M.level; T.clear();
    const b = document.getElementById('musicBtn'); b.click(); out.off = [M.on, b.textContent, M.g.gain.value]; b.click(); out.on = [M.on, b.textContent];
    return out;
  });
  ok('sound: the music fills with the climbers, every kind calls and dies in its own voice', sound.pad.join() === '1,2,3,5' && ['husk', 'runner', 'brute', 'spitter', 'biker', 'tank'].every((k) => sound.calls[k] > 0 && sound.deaths[k] > 0) && sound.steps > 0 && sound.climb === 2, sound);
  ok('sound: a held breath muffles everything but the heart; Music can be switched off', sound.held === true && sound.free === false && sound.beat.length === 2 && sound.beat.every(Boolean) && sound.off[0] === false && sound.off[1] === 'Music: off' && sound.on[0] === true, sound);

  // the three songs: bars and phrases add up, one per wave, the button pins one; notes are really started
  const songs = await page.evaluate(async () => {
    const L = __longshot, G = L.Game, M = L.Music, out = { bad: [], turns: [], titles: [] }, wave = G.wave; T.clear();
    for (const s of L.SONGS) {
      const bars = s.chords.split(' ').length, list = L.score(s); if (!list.length || list.some((e) => e.t >= bars * 16 || [].concat(e.n).some((n) => !Number.isFinite(n)))) out.bad.push(s.name + ': notes');
      for (const v of s.voices) {
        if (v.seq && (v.seq.length !== bars || Object.values(v.pats).some((p) => p.length !== 16))) out.bad.push(s.name + ': ' + v.patch);
        if (v.tune && (v.tune.length * 4 !== bars || v.tune.some((p) => p && p.split(' ').reduce((n, w) => n + Number(w.split(':')[1]), 0) !== 64))) out.bad.push(s.name + ': tune');
      }
    }
    for (const w of [1, 2, 3, 4]) { G.wave = w; out.turns.push(M.song()); }
    G.wave = 1; for (let i = 0; i < 4; i++) { document.getElementById('songBtn').click(); out.titles.push(document.getElementById('songBtn').textContent); }
    M.stop(); for (const end = performance.now() + 20000; performance.now() < end && !(M.cur && M.cur.next);) { M.step(0); await new Promise((r) => setTimeout(r, 100)); } out.started = !!M.cur && M.cur.i === 0 && M.cur.next > 0; const slow = []; for (let i = 0; i < 60; i++) { const t = performance.now(); M.step(3); slow.push(performance.now() - t); } out.ms = Math.round(slow.sort((a, b) => a - b)[30]);
    const b = await M.record(0, () => 1, 2, 0), x = b.getChannelData(0); let top = 0; for (const v of x) top = Math.max(top, Math.abs(v)); out.top = top;
    G.state = 'menu'; M.step(0); out.silent = M.cur === null; G.state = 'play'; G.wave = wave; return out;
  });
  ok('music: three songs in good order, taking turns by wave, or the one you pick', !songs.bad.length && songs.turns.join() === '0,1,2,0' && songs.titles.join() === 'Song: Ash Static,Song: Night Circuit,Song: Dead Channel,Song: taking turns', songs);
  ok('music: it plays in the game, stays quiet and stops in the menu', songs.started && songs.silent && songs.top > 0.02 && songs.top < 0.3, songs);

  // both views on the same spot, and back again without drift
  const swap = await page.evaluate(() => { const L = __longshot, G = L.Game, out = []; T.clear(); G.setScope(false); T.run(90); for (const [y, p] of [[0.05, -0.2], [-0.4, -0.25], [0.5, -0.17], [0, -0.45]]) { T.still(); G.slipYaw = G.slipPitch = 0; G.yaw = y; G.pitch = p; const c = G.behind(y, p), far = (e, a, b) => { const h = L.City.cast(e, L.add(e, L.dirOf(a, b), 1100)); return h ? h.p : L.add(e, L.dirOf(a, b), 800); }, P = far(c, y, p); G.setScope(true); const Q = far(G.eye(), G.yaw, G.pitch); T.run(90); G.setScope(false); out.push([L.len(L.sub(P, Q)), Math.hypot(G.yaw - y, G.pitch - p)]); T.run(90); } return out; });
  ok('scope opens on the spot under the dot and gives it back', swap.every((s) => s[0] < 1 && s[1] < 0.004), swap.map((s) => s.map((v) => +v.toFixed(4))));

  // spit: ducking saves you, standing does not, and it can be shot down
  const spit = await page.evaluate(() => { const L = __longshot, G = L.Game, r = L.City.roofs[0], go = (duck) => { T.clear(); const m = L.makeMutant('spitter', r, 1e9); L.Horde.list.push(m); m.spit(); G.setDuck(duck); T.run(240); G.setDuck(false); T.run(60); return G.hp; }; return { stand: go(false), duck: go(true), roofs: L.City.roofs.length }; });
  ok('spit hurts, ducking saves', spit.stand < 100 && spit.duck === 100 && spit.roofs > 40, spit);

  // ---------- what is drawn is what is hit ----------
  const same = await page.evaluate(() => {
    const L = __longshot, out = {}; T.clear();
    for (const kind of ['husk', 'runner', 'brute', 'spitter']) {
      const m = T.put(kind, 0, 300); m.speed = m.K.speed; m.phase = 1; m.pose(); const M = L.Mesh.skin(m.body.prims, 0.04), F = m.bones(), B = m.body.B, VF = 14, n = M.v.length / VF, P = new Float32Array(n * 3);
      const put = (k, v) => { const i = k * 12, d = [v[0] - B[i + 9], v[1] - B[i + 10], v[2] - B[i + 11]], a = [0, 3, 6].map((c) => d[0] * B[i + c] + d[1] * B[i + c + 1] + d[2] * B[i + c + 2]); return [0, 1, 2].map((y) => F[i + y] * a[0] + F[i + 3 + y] * a[1] + F[i + 6 + y] * a[2] + F[i + 9 + y]); };
      for (let i = 0; i < n; i++) { const o = i * VF, v = [M.v[o], M.v[o + 1], M.v[o + 2]], a = put(M.v[o + 10], v), b = put(M.v[o + 11], v), w = M.v[o + 12]; for (let y = 0; y < 3; y++) P[i * 3 + y] = a[y] * (1 - w) + b[y] * w; }
      // straight rays along y: inside the outline of any triangle or not
      const c = m.middle(), S = {}, H = {}; let deep = 0, all = 0; for (let ix = -14; ix <= 14; ix++) for (let iz = -14; iz <= 14; iz++) {
        const x = c[0] + ix * 0.06 * m.size + 0.003, z = c[2] + iz * 0.07 * m.size + 0.002; let seen = false;
        for (let t = 0; t < M.i.length && !seen; t += 3) { const q = [0, 1, 2].map((k) => M.i[t + k] * 3), e = (a, b) => (P[b] - P[a]) * (z - P[a + 2]) - (P[b + 2] - P[a + 2]) * (x - P[a]), u = e(q[0], q[1]), v = e(q[1], q[2]), w = e(q[2], q[0]); seen = (u >= 0 && v >= 0 && w >= 0) || (u <= 0 && v <= 0 && w <= 0); }
        const hit = !!m.struck([x, c[1] - 6, z], [0, 12, 0]); S[ix + ',' + iz] = seen; H[ix + ',' + iz] = hit; if (seen || hit) all++;
      }
      // the outline may differ by one step of the grid (6 cm), not by more
      const near = (g, x, z) => { for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) if (g[(x + a) + ',' + (z + b)]) return true; return false; };
      for (const k in S) { if (S[k] === H[k]) continue; const [x, z] = k.split(',').map(Number); if (!near(S[k] ? H : S, x, z)) deep++; } out[kind] = [deep, all]; T.clear();
    } return out;
  });
  ok('bullets meet the skin you see', Object.values(same).every(([d, n]) => n > 50 && d <= n * 0.03), same);

  // ---------- weapons ----------
  const arms = await page.evaluate(() => {
    const L = __longshot, G = L.Game, o = {}; T.clear(); G.setScope(false); T.run(60); G.yaw = 0.2; G.pitch = -0.2; G.ammo = 3; const c = G.behind(0.2, -0.2), P = L.City.cast(c, L.add(c, L.dirOf(0.2, -0.2), 1100)).p;
    G.setArm(2); T.run(60); T.still(); const e = G.eye(), a = L.anglesOf(L.sub(P, e)); o.turned = Math.hypot(a[0] - G.yaw, a[1] - G.pitch); o.belt = G.ammo; o.gunner = G.gunner; G.setArm(1); T.run(60); o.rocket = G.ammo; G.setArm(0); T.run(60); o.rifle = G.ammo; return o;
  });
  ok('switching: same spot, and each weapon keeps what is in it', arms.turned < 0.004 && arms.belt === 75 && arms.gunner && arms.rocket === 1 && arms.rifle === 3, arms);
  const rocket = await page.evaluate(() => {
    const L = __longshot, G = L.Game, o = {}, shoot = (kind, i) => { T.clear(); G.setScope(false); T.run(40); const s = L.City.spots.find((q) => q.d > 230 && q.d < 300 && [0.4, 1.8].every((z) => L.City.sees(G.eye(), [...q.p, L.City.ground(...q.p) + z]))), m = T.put(kind, ...s.p); T.take(i); let n = 0; const hp = m.hp; T.at(L.add(m.p, [0, 0, 1.2]), G.arm.bal); G.trigger(); T.run(i ? 200 : 100); return [hp - m.hp, m.dead > 0]; };
    o.tankRocket = shoot('tank', 1); o.left = G.ammo; o.loads = G.reload > 0; let n = 0; while (G.reload > 0 && n++ < 999) G.tick(); o.secs = 200 / 60 + n / 60; o.tankRifle = shoot('tank', 0); o.bikeRocket = shoot('biker', 1); return o;
  });
  ok('rocket: half a tank per hit, a rifle round hardly a dent, one shot and a slow reload', rocket.tankRocket[0] >= 450 && rocket.tankRifle[0] < 40 && rocket.bikeRocket[1] && rocket.left === 0 && rocket.loads && rocket.secs > 5, rocket);
  const gun = await page.evaluate(() => {
    const L = __longshot, G = L.Game, o = {}; T.clear(); G.setScope(false); T.run(40); T.take(2); G.yaw = 0; G.pitch = 0.1; const n0 = G.ammo; let n = 0; G.press(); while (!G.reload && n++ < 900) G.tick(); o.burst = n / 60; o.rounds = n0 - G.ammo;
    T.clear(); T.take(2); n = 0; let fired = 0; while (!G.reload && n++ < 6000) { if (n % 60 === 1) G.press(); if (n % 60 === 24) G.firing = false; if (G.firing) fired++; G.tick(); } o.short = fired / 60; G.firing = false;
    const m = { K: L.KINDS.husk, kind: 'husk' }; o.near = G.damage(m, 'body', L.MACHINE, 90); o.far = G.damage(m, 'body', L.MACHINE, 400); return o;
  });
  ok('machine gun: 5 s of fire, longer in bursts, weak far away', Math.abs(gun.burst - 5) < 0.3 && gun.short > 6 && gun.far < gun.near * 0.2, gun);
  // the belt: pulled on by every shot, its end runs into the gun, nothing left when empty, a new one with the reload
  const belt = await page.evaluate(() => {
    const L = __longshot, G = L.Game, V = L.View, o = {}, look = () => { V.mounted(G.eye(), ...G.aim()); return V.belt(); }, first = () => { look(); return L.len(L.sub([...V.beltF[0].slice(9, 12)], [...V.F1.mg.slice(21, 24)])); };
    T.clear(); G.setScope(false); T.run(40); T.take(2); G.ammo = 75; o.full = look(); G.press(); const a = first(); T.run(3); const b = first(); o.moves = +Math.abs(a - b).toFixed(4); G.firing = false; T.run(20);
    G.ammo = 4; o.four = look(); G.heat = 0; G.press(); let n = 0; while (G.ammo && n++ < 200) G.tick(); G.firing = false; o.empty = look(); while (!G.reload && n++ < 400) G.tick(); G.reload = G.loadTime() * 0.7; o.early = look(); G.reload = G.loadTime() * 0.35; o.feeding = look(); G.reload = 0.01; T.run(2); o.loaded = look();
    G.ammo = 0; G.setArm(0); T.run(60); o.away = look(); T.clear(); return o;
  });
  ok('machine gun: the belt moves with every shot, is gone when empty and comes back with the reload', belt.full >= 9 && belt.moves > 0.004 && belt.four === 4 && belt.empty === 0 && belt.early === 0 && belt.feeding > 0 && belt.feeding < belt.full && belt.loaded === belt.full && belt.away === 0, belt);

  // ---------- crates and barrels ----------
  const crate = await page.evaluate(() => {
    const L = __longshot, G = L.Game, X = L.Gear, o = {}; T.clear(); G.setScope(false); T.run(40); T.scope(); const c = X.drop(); T.run(60 * 12); o.down = c.down > 0; o.sees = L.City.sees(G.eye(), c.p); T.at(c.p, L.Bal); G.trigger(); T.run(100); o.open = !X.crates.length; o.score = G.score >= 150;
    for (let i = 0; i < 80; i++) { X.crates.push(c); X.open(c); } o.up = { ...X.up }; o.semi = X.semi; o.barrels = X.barrels; o.mag = G.magSize(); o.load = G.loadTime(); return o;
  });
  ok('crate: lands in sight, a shot opens it, upgrades end at their caps', crate.down && crate.sees && crate.open && crate.score && crate.mag === 8 && crate.barrels === 3 && crate.semi === 12 && crate.up.reload === 3 && crate.up.bolt === 3 && crate.up.breath === 2 && crate.load > 1.6, crate);
  const barrel = await page.evaluate(() => {
    const L = __longshot, G = L.Game, X = L.Gear, o = {}, roll = () => { X.barrels = 1; X.plot(true); T.run(10); const P = X.path; X.release(); return P; }; T.clear(); G.setScope(false); T.run(60); G.yaw = 0.1; G.pitch = -0.3;
    const P = roll(), b = X.rolling[0], e = P[P.length - 1]; o.left = X.barrels; let n = 0; while (X.rolling.length && !b.rest && n++ < 2400) G.tick(); o.off = Math.hypot(b.p[0] - e[0], b.p[1] - e[1]); o.far = b.p[1];
    // into a group: all of them go
    T.clear(); roll(); const c = X.rolling[0]; T.run(240); const hx = Math.sin(c.yaw), hy = Math.cos(c.yaw), q = [c.p[0] + hx * 12, c.p[1] + hy * 12], ms = [[0, 0], [2.5, 1], [-2.5, 2]].map(([x, y]) => T.put('husk', q[0] + x, q[1] + y)); T.run(240); o.dead = ms.filter((m) => m.dead).length; o.gone = !X.rolling.length;
    // at rest: a rifle round sets it off
    T.clear(); X.barrels = 1; roll(); const r = X.rolling[0]; s = L.City.spots.find((q) => q.d > 200 && q.d < 280 && [0.3, 1].every((z) => L.City.sees(G.eye(), [...q.p, L.City.ground(...q.p) + z]))).p; r.p = [...s, L.City.ground(...s) + 0.32]; r.v = 0; r.rest = true; X.pose(r); const m = T.put('husk', s[0] + 3, s[1]); T.scope(); T.at(r.p, L.Bal); G.trigger(); T.run(60); o.shot = !X.rolling.length; o.by = m.dead > 0; o.clear = L.City.sees(G.eye(), L.add(r.p, [0, 0, 0.3])); return o;
  });
  ok('barrel: rolls where the dots end, takes a group with it, a shot sets it off', barrel.left === 0 && barrel.off < 12 && barrel.far > 60 && barrel.dead === 3 && barrel.gone && barrel.shot && barrel.by, barrel);
  const drive = await page.evaluate(() => { const L = __longshot, G = L.Game, o = {}; for (const k of ['biker', 'tank']) { T.clear(); const s = L.City.spots.filter((q) => q.d > 250 && q.d < 320)[3], m = L.makeMutant(k, s, 0); L.Horde.list.push(m); let n = 0; const y = m.p[1]; while (!m.gone && n++ < 60 * 400) { G.hp = 100; G.tick(); } o[k] = [Math.round(n / 60), Math.round(y)]; } T.clear(); return o; });
  ok('motorbike and tank find their way up', drive.biker[0] < 120 && drive.tank[0] < 390, drive);

  const breath = await page.evaluate(() => { const G = __longshot.Game, wide = (n) => { let m = 0; for (let i = 0; i < n; i++) { G.tick(); m = Math.max(m, Math.hypot(...G.sway)); } return m; }; T.clear(); T.scope(); T.run(120); const free = wide(200); G.holding = true; T.run(60); const held = wide(120); T.run(130); const spent = wide(60); G.holding = false; return { free, held, spent }; });
  ok('held breath steadies, too long makes it worse', breath.held < breath.free * 0.3 && breath.spent > breath.free, breath);

  // real keys and buttons
  await page.evaluate(() => { T.clear(); __longshot.Game.setScope(false); T.run(90); window.__hold = false; const f = window.__held; if (f) requestAnimationFrame(f); });
  await page.keyboard.press('f'); await until(page, () => __longshot.Game.aimed());
  await page.keyboard.press('Enter'); await until(page, () => __longshot.Game.ammo === 4);
  await page.keyboard.press('r'); await until(page, () => __longshot.Game.reload > 0);
  await page.keyboard.down('s'); await until(page, () => __longshot.Game.ducking && !__longshot.Game.want); await page.keyboard.up('s');
  ok('keys: scope, fire, reload, duck', true);
  await page.keyboard.press('3'); await until(page, () => __longshot.Game.gunner && __longshot.Game.mount >= 1 && __longshot.Game.swap <= 0);
  await page.mouse.move(600, 300); await page.mouse.down(); await until(page, () => __longshot.Game.ammo < 70); await page.mouse.up(); const left = await page.evaluate(() => __longshot.Game.ammo); await page.waitForTimeout(400);
  ok('3 and the mouse button held: the machine gun fires until let go', await page.evaluate((n) => !__longshot.Game.firing && __longshot.Game.ammo >= n - 1, left));
  await page.keyboard.press('2'); await until(page, () => __longshot.Game.arm.id === 'rocket' && __longshot.Game.swap <= 0); await page.keyboard.press('1'); await until(page, () => __longshot.Game.arm.id === 'rifle' && __longshot.Game.swap <= 0 && __longshot.Game.mount <= 0);
  await page.evaluate(() => { __longshot.Gear.barrels = 1; }); await page.keyboard.down('g'); await until(page, () => !!__longshot.Gear.path); await page.keyboard.up('g'); await until(page, () => __longshot.Gear.rolling.length === 1 && __longshot.Gear.barrels === 0); ok('keys 1 and 2, G rolls a barrel', true);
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
  const err = await page.evaluate(() => { const L = __longshot, V = L.View; for (const [i, k] of ['husk', 'runner', 'brute', 'spitter', 'biker', 'tank'].entries()) { const m = L.makeMutant(k, L.City.spots[i * 9], 1e9); L.Horde.list.push(m); if (i % 2) L.Game.kill(m, m.middle(), [0, 5, 4], 'body'); } L.Gear.drop(); L.Gear.give('barrel'); L.Gear.plot(true); L.Gear.release(); L.Game.on('boom', [0, 200, 2], 8); const G2 = L.Game; G2.boom(L.City.barrels[0]);
    for (const l of [2, 1, 0]) for (const a of [0, 1, 2]) { V.level = l; L.Game.arm = L.ARMS[a]; L.Game.mount = a === 2 ? 1 : 0; V.size(); V.shadow(); G2.mood = ['dusk', 'storm', 'night'][a]; V.draw(4); } L.Game.arm = L.RIFLE; L.Game.mount = 0; V.level = 2; V.size(); V.shadow(); return __longshot.View.gl.getError(); });
  ok('no GL error', err === 0, err);
  await page.close();

  mode.query = mode.query.replace('flevel=0&fpx=0.3', 'flevel=2&fpx=0.06');
  const phone = await open('longshot.html', { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
  await until(phone, () => !!window.__longshot && __longshot.View.time > 0.1); await phone.tap('#startBtn'); await until(phone, () => __longshot.Game.state === 'play');
  await phone.tap('#tScope'); await until(phone, () => __longshot.Game.aimed()); await phone.tap('#tFire'); await until(phone, () => __longshot.Game.shots === 1);
  ok('touch: scope and fire buttons', true);
  // the phone plays another way: a tap opens the scope on the mutant, the sight slides on and the shot allows for range, wind and walk
  const easy = await phone.evaluate(() => {
    const L = __longshot, G = L.Game, E = L.Easy, o = { shots: 0, kills: 0 }, run = (s) => { for (let i = 0; i < s * 60; i++) { G.helper(); G.tick(); } }, near = L.City.spots.filter((s) => s.d > 220 && s.d < 380); L.View.on = false; G.hurtBy = () => {}; G.rest = 1e9;
    for (let k = 0; k < 60 && o.shots < 12; k++) {
      L.Horde.clear(); const m = L.makeMutant(k % 2 ? 'runner' : 'husk', near[(k * 37) % near.length], 0); L.Horde.list.push(m); G.windTo = G.wind = 7; G.want = false; run(4); if (!E.seen(m)) continue;
      const q = L.View.project(E.spot(m)[0]); if (!q || q[0] < 0 || q[0] > innerWidth || q[1] < 0 || q[1] > innerHeight) { E.open(E.spot(m)[0]); } else E.tap(q[0] + 14, q[1] - 10); run(1.1); if (E.m !== m) continue;
      G.ammo = 5; G.bolt = G.reload = 0; o.held = G.holding; G.press(); G.firing = false; o.shots++; run(1.2); if (m.dead || m.hp < m.K.hp) o.kills++;
    }
    G.want = false; run(1); G.ammo = 1; G.reload = 0; run(1.5); o.loads = G.reload > 0; L.Horde.clear(); L.View.on = true; return o;
  });
  ok('touch: with the aim help nine of twelve shots at walkers in the wind hit', easy.shots === 12 && easy.kills >= 9 && easy.held, easy);
  ok('touch: an almost empty rifle is loaded by itself', easy.loads, easy);
  const arm = (i) => phone.tap(`#tArms button:nth-child(${i + 1})`);
  await phone.evaluate(() => { __longshot.Gear.barrels = 3; }); await arm(1); await until(phone, () => __longshot.Game.arm.id === 'rocket' && __longshot.Game.swap <= 0); await arm(2); await until(phone, () => __longshot.Game.gunner && __longshot.Game.mount >= 1);
  const over = () => phone.evaluate(() => { const box = [...document.querySelectorAll('button[id^=t], #tArms button, #ammo, #gunText, #heat, #barrels, #hp, #left')].filter((e) => e.getBoundingClientRect().width && !e.closest('.hidden')).map((e) => [e.id || e.textContent, e.getBoundingClientRect()]), bad = []; box.forEach(([a, p], i) => { if (p.left < -1 || p.top < -1 || p.right > innerWidth + 1 || p.bottom > innerHeight + 1) bad.push(a + ' outside'); for (const [b, q] of box.slice(i + 1)) if (p.left < q.right - 1 && q.left < p.right - 1 && p.top < q.bottom - 1 && q.top < p.bottom - 1) bad.push(a + ' on ' + b); }); return { n: box.length, bad }; });
  const lay = await over(); ok('touch: nothing lies on top of anything else', lay.n > 8 && !lay.bad.length, lay);
});
