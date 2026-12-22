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
      clear() { L.Horde.clear(); G.bullets.length = 0; L.Horde.spits.length = 0; L.Gear.reset(); Object.assign(G, { arm: L.RIFLE, mags: { rocket: 1, mg: L.MACHINE.mag }, swap: 0, mount: 0, heat: 0, firing: false, rest: 1e9, hp: 100, wind: 0, windTo: 0, ammo: 5, bolt: 0, reload: 0, kick: 0, kickV: 0, slipYaw: 0, slipPitch: 0, breath: 1, winded: 0, state: 'play' }); },
      put(kind, x, y) { const m = L.makeMutant(kind, { p: [0, 0], near: L.City.nodes[5] }, 1e9); m.yaw = m.look = Math.PI; m.p = [x, y, L.City.ground(x, y)]; m.home = [x, y]; m.goal = null; m.cool = 1e9; m.pose(); L.Horde.list.push(m); return m; },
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
      T.clear(); const spot = L.City.spots.filter((s) => Math.abs(s.d - Math.sqrt(R * R - 8100)) < 12 && L.City.sees(G.eye(), L.add([...s.p, L.City.ground(...s.p)], [0, 0, 1.1])) && L.City.sees(G.eye(), L.add([...s.p, L.City.ground(...s.p)], [0, 0, 1.7])))[0]; if (!spot) { out.push([R, 'no place']); continue; }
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
    T.clear(); X.barrels = 1; roll(); const r = X.rolling[0]; r.p = [0, 200, L.City.ground(0, 200) + 0.32]; r.v = 0; r.rest = true; X.pose(r); const m = T.put('husk', 4, 200); T.scope(); T.at(r.p, L.Bal); G.trigger(); T.run(60); o.shot = !X.rolling.length; o.by = m.dead > 0; o.clear = L.City.sees(G.eye(), L.add(r.p, [0, 0, 0.3])); return o;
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
  const err = await page.evaluate(() => { const L = __longshot, V = L.View; for (const [i, k] of ['husk', 'runner', 'brute', 'spitter', 'biker', 'tank'].entries()) { const m = L.makeMutant(k, L.City.spots[i * 9], 1e9); L.Horde.list.push(m); if (i % 2) L.Game.kill(m, m.middle(), [0, 5, 4], 'body'); } L.Gear.drop(); L.Gear.give('barrel'); L.Gear.plot(true); L.Gear.release(); L.Game.on('boom', [0, 200, 2], 8);
    for (const l of [2, 1, 0]) for (const a of [0, 1, 2]) { V.level = l; L.Game.arm = L.ARMS[a]; L.Game.mount = a === 2 ? 1 : 0; V.size(); V.shadow(); V.draw(0.016); } L.Game.arm = L.RIFLE; L.Game.mount = 0; V.level = 2; V.size(); V.shadow(); return __longshot.View.gl.getError(); });
  ok('no GL error', err === 0, err);
  await page.close();

  mode.query = mode.query.replace('flevel=0&fpx=0.3', 'flevel=2&fpx=0.06');
  const phone = await open('longshot.html', { viewport: { width: 844, height: 390 }, hasTouch: true, isMobile: true });
  await until(phone, () => !!window.__longshot && __longshot.View.time > 0.1); await phone.tap('#startBtn'); await until(phone, () => __longshot.Game.state === 'play');
  await phone.tap('#tScope'); await until(phone, () => __longshot.Game.aimed()); await phone.tap('#tFire'); await until(phone, () => __longshot.Game.shots === 1);
  ok('touch: scope and fire buttons', true);
  await phone.evaluate(() => { __longshot.Gear.barrels = 3; }); await phone.tap('#tArm'); await until(phone, () => __longshot.Game.arm.id === 'rocket' && __longshot.Game.swap <= 0); await phone.tap('#tArm'); await until(phone, () => __longshot.Game.gunner && __longshot.Game.mount >= 1);
  const over = () => phone.evaluate(() => { const box = [...document.querySelectorAll('button[id^=t], #arms, #ammo, #gunText, #heat, #barrels, #hp, #left')].filter((e) => e.getBoundingClientRect().width && !e.closest('.hidden')).map((e) => [e.id, e.getBoundingClientRect()]), bad = []; box.forEach(([a, p], i) => { if (p.left < -1 || p.top < -1 || p.right > innerWidth + 1 || p.bottom > innerHeight + 1) bad.push(a + ' outside'); for (const [b, q] of box.slice(i + 1)) if (p.left < q.right - 1 && q.left < p.right - 1 && p.top < q.bottom - 1 && q.top < p.bottom - 1) bad.push(a + ' on ' + b); }); return { n: box.length, bad }; });
  const lay = await over(); ok('touch: nothing lies on top of anything else', lay.n > 8 && !lay.bad.length, lay);
});
