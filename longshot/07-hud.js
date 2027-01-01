'use strict';
// ============================================================
// LONGSHOT - readouts: the reticle on a canvas of its own, everything else in HTML
// ============================================================
// The first game teaches the four steps of a shot, one at a time: a hint stays until
// the player has done it. The first bullet that falls short says which mark to use -
// into the ground, or into a leg although the crosshair itself lay on the mutant.
const HINTS = [
  ['Look around: move the mouse', 'Look around: drag across the picture'],
  ['Find glowing eyes, then right click or F for the scope', 'Tap a mutant: the scope opens on it'],
  ['Hold your breath: keep Space down', 'Follow it with the finger. Close to it, the sight slides on and the breath is held'],
  ['The lines under the dot are for the range: 4 means 400 m. Put that line on the target, then fire', 'The lines under the dot are for the range: 4 means 400 m. Put that line on the target, then tap Fire', 'Now Fire. The rifle allows for distance and wind by itself']
];
// once more, at the first wind: what the ticks to the sides are for
const WIND_HINT = 'Wind: aim against the arrow. 1 side tick at 400 m for every 5 m/s';
const Hints = {
  step: HINTS.length, told: true, did: 0, shot: null, windT: 0,
  start() { this.windT = 0; if (!store.get('hinted', false)) this.again(); else { this.step = HINTS.length; this.told = true; this.shot = null; } },
  again() { store.set('hinted', true); store.set('windhinted', false); this.windT = 0; this.step = 0; this.told = false; this.did = 0; this.shot = null; },
  next() { this.step++; this.did = 0; },
  easy() { return !!(window.__longshot && __longshot.Easy && __longshot.Easy.live); },
  // the mutant under the crosshair: its distance, or 0
  under(slack) {
    const e = Game.eye(), [y, p] = Game.aim();
    for (const m of Horde.list) {
      if (m.dead) continue;
      const d = sub(m.J[CHEST], e), a = anglesOf(d);
      if (Math.hypot(turn(a[0] - y) * Math.cos(p), a[1] - p) < slack && City.sees(e, m.J[CHEST])) return len(d);
    }
    return 0;
  },
  handle(name, a) {
    if (name === 'start') return this.start();
    if (name === 'turn' && this.step === 0 && (this.did += a) > 0.25) this.next();
    // this.shot: the range, when the crosshair lay on a mutant beyond the zero (no mark used)
    if (name === 'shot' && a === RIFLE) { const [y, p] = Game.aim(), e = Game.eye(), far = add(e, dirOf(y, p), 1000), h = Horde.hit(e, far), c = h && City.cast(e, far); this.shot = h && (!c || h.t < c.t) && h.t * 1000 > 250 ? h.t * 1000 : null; }
    if (name === 'hit' && this.windT > 0 && Game.arm === RIFLE) store.set('windhinted', true);
    const low = !this.easy() && this.shot && (name === 'impact' || (name === 'hit' && a.zone === 'limb'));
    if (low && !this.told) { Hud.note('Too low: use mark ' + clamp(Math.round(this.shot / 100), 3, 6), 'hot'); this.told = true; }
    if (name === 'hit' && this.step === 3 && !low && Game.arm === RIFLE) this.next();
    if (name === 'hit' || name === 'impact') this.shot = null;
  },
  // the two steps that are a state and not an event, and the text on screen
  draw(dt) {
    if (this.step === 1 && Game.aimed() && this.under(0.012)) this.next();
    if (this.step === 2 && Game.aimed() && Game.holding && Game.winded <= 0 && (this.did += dt) > 0.8) this.next();
    const first = this.step < HINTS.length, wind = !first && !this.easy() && Game.arm === RIFLE && Game.aimed() && Math.abs(Game.windTo) > 0 && !store.get('windhinted', false);
    // eight seconds in the scope, or a hit, and it has been read
    if (wind && (this.windT += dt) > 8) store.set('windhinted', true);
    const on = Game.state === 'play' && (first || wind);
    Hud.show('hint', on); if (on) Hud.set('hint', wind ? WIND_HINT : HINTS[this.step][UI.touch ? (this.easy() && HINTS[this.step][2] ? 2 : 1) : 0]);
  }
};

const Hud = {
  $: {}, ctx: null, texts: {}, marker: 0, pops: [],
  init() {
    for (const id of ['hud', 'reticle', 'wave', 'left', 'score', 'hp', 'hpBar', 'ammo', 'ammoText', 'breath', 'breathBar', 'windBox', 'windArrow', 'wind', 'banner', 'note', 'incoming', 'incomingBar', 'hint', 'arms', 'gunText', 'heat', 'heatBar', 'barrels', 'barrelN', 'ups']) this.$[id] = document.getElementById(id);
    this.ctx = this.$.reticle.getContext('2d'); this.size();
    this.slots = [...this.$.arms.children];
  },
  size() { const c = this.$.reticle, d = Math.min(2, devicePixelRatio || 1); c.width = innerWidth * d; c.height = innerHeight * d; this.d = d; this.dirty = true; },
  set(id, v) { if (this.texts[id] === v) return; this.texts[id] = v; this.$[id].textContent = v; },
  show(id, on) { if (this.texts['.' + id] === on) return; this.texts['.' + id] = on; this.$[id].classList.toggle('hidden', !on); },
  bar(id, v) { v = Math.round(v * 200) / 200; if (this.texts['=' + id] === v) return; this.texts['=' + id] = v; this.$[id].style.transform = `scaleX(${v})`; },
  say(big, small, ms = 2400) { const b = this.$.banner; b.innerHTML = big + (small ? `<small>${small}</small>` : ''); b.classList.add('on'); clearTimeout(this.sayT); this.sayT = setTimeout(() => b.classList.remove('on'), ms); },
  note(text, cls = '') { const n = this.$.note; n.textContent = text; n.className = 'note on ' + cls; void n.offsetWidth; clearTimeout(this.noteT); this.noteT = setTimeout(() => n.classList.remove('on'), 1500); },
  handle(name, a, b) {
    Hints.handle(name, a);
    if (name === 'start') this.pops.length = 0;
    // the points stand where the mutant fell: from the ridge that is the only way to see which dot is gone
    if (name === 'kill') this.pops.push({ p: add(a.J[CHEST], [0, 0, 0.8]), text: '+' + fmt(b.pts), hot: /head|sac|rocket|fuel|vent/.test(b.zone), t: 0 });
    if (name === 'swept') this.pops.push({ p: add(a, [0, 0, 1.5]), text: '+' + fmt(b.pts), hot: true, t: 0 });
    if (name === 'chain' && a.at) this.pops.push({ p: add(a.at, [0, 0, 1.5]), text: '+' + fmt(a.pts), hot: true, t: 0 });
    if (name === 'wave') { const m = Game.mix(a), fresh = { 2: 'Runners weave between the ruins. Lead them.', 3: 'Wind from now on. Spitters on the roofs: shoot the sac, or duck.', 4: 'Brutes wear scrap iron. Aim for the head.', 5: 'Motorbikes. Fast, but one good hit is enough.', 7: 'A tank. Rockets, or the glowing vent at its front.' }[a], air = Game.mood !== Game.moodOf(a - 1) && { dusk: 'The sun is back.', storm: 'Ash storm: strong wind, short sight. Look for their eyes.', night: 'Night. Look for their eyes.' }[Game.mood], tell = [air, fresh].filter(Boolean).join('<br>'); this.say('Wave ' + a, tell || `${Object.values(m).reduce((s, n) => s + n, 0)} mutants in the city`, tell ? 4200 : 2400); }
    if (name === 'clear') this.say('Clear', '+20 health');
    if (name === 'hit') this.marker = /plate|armor|metal/.test(a.zone) ? -1 : 1;
    if (name === 'kill') { const z = { head: 'Head shot', sac: 'Sac burst', rocket: 'Direct hit', fuel: 'Fuel tank', vent: 'Vent hit' }[b.zone] || 'Kill'; this.marker = 2; this.note(`${z}  ${Math.round(b.R)} m  +${fmt(b.pts)}`, /head|sac|rocket|fuel|vent/.test(b.zone) ? 'hot' : ''); }
    if (name === 'chain') { this.marker = 2; this.note(`${a.n >= 3 ? 'Chain' : 'Barrel'}  ${a.n} ${a.n > 1 ? 'kills' : 'kill'}  +${fmt(a.pts)}`, a.n >= 3 ? 'hot' : ''); }
    if (name === 'swept') { this.marker = 2; this.note(`${b.n > 1 ? b.n + ' at once' : 'Blown up'}  +${fmt(b.pts)}`, 'hot'); }
    if (name === 'shotdown') { this.marker = 2; this.note('Shot down  +300', 'hot'); }
    if (name === 'hurt') this.note(a === 'spit' ? 'Hit by a spitter. Duck next time.' : a === 'shell' ? 'Hit by a tank shell. Duck next time.' : 'One of them reached you', 'bad');
    if (name === 'dodged') this.note('Dodged');
    if (name === 'hit' && a.zone === 'plate') this.note('Armour. Aim for the head.');
    if (name === 'hit' && a.zone === 'armor' && !Game.gunner) this.note('Armour. Use a rocket, or hit the glowing vent.');
    if (name === 'hit' && Game.gunner && Game.t > (this.farT || 0) && len(sub(a.p, City.eye)) > MG_DAMAGE.far - 60) { this.farT = Game.t + 6; this.note('Too far for the machine gun'); }
    if (name === 'drop') this.say('Supply crate', 'It comes down over the city. Shoot it open.', 3200);
    if (name === 'cratelost') this.note('The crate is gone');
    if (name === 'crate') this.say('Crate open', BONUS[b].text, 3400);
    if (name === 'nobarrel') this.note('No barrel. Crates sometimes hold one.');
    if (name === 'hot') this.note('Barrel too hot. Short bursts last longer.');
  },
  draw(dt) {
    const G = Game, on = G.state === 'play'; this.show('hud', on); this.marker = this.marker > 0 ? Math.max(0, this.marker - dt * 2.5) : Math.min(0, this.marker + dt * 2.5);
    if (on) {
      Hints.draw(dt); if (UI.touch && this.pads) this.pads();
      this.set('wave', String(Math.max(1, G.wave))); this.set('left', String(G.alive())); this.set('score', fmt(G.score)); this.set('hp', String(Math.ceil(G.hp))); this.bar('hpBar', G.hp / 100);
      const am = G.reload > 0 ? 'Reloading' : Gear.semi > 0 && G.arm === RIFLE ? 'Semi-auto ' + Gear.semi : ''; this.set('ammoText', am); const mg = G.gunner, size = mg ? 0 : G.magSize(), key = mg ? -1 : size * 100 + G.ammo;
      if (this.texts.am !== key) { this.texts.am = key; const box = this.$.ammo; if (box.children.length !== size) box.innerHTML = '<i></i>'.repeat(size); box.classList.toggle('big', G.arm === ROCKET); [...box.children].forEach((e, i) => e.classList.toggle('on', i < G.ammo)); }
      this.show('gunText', mg); this.show('heat', mg); if (mg) { this.set('gunText', String(G.ammo)); this.bar('heatBar', G.heat); }
      if (this.texts.arm !== G.arm) { this.texts.arm = G.arm; this.slots.forEach((e, i) => e.classList.toggle('on', ARMS[i] === G.arm)); }
      this.show('barrels', Gear.barrels > 0); this.set('barrelN', String(Gear.barrels)); const U = Gear.up; this.set('ups', [U.mag && 'Magazine +' + U.mag, U.reload && 'Reload -' + U.reload * 12 + ' %', U.bolt && 'Bolt -' + U.bolt * 10 + ' %', U.breath && 'Breath +' + U.breath * 20 + ' %'].filter(Boolean).join('   '));
      this.show('breath', G.aimed()); if (this.texts.sc !== G.aimed()) { this.texts.sc = G.aimed(); document.body.classList.toggle('scoped', G.aimed()); } this.bar('breathBar', G.winded > 0 ? 0 : G.breath); this.show('windBox', Math.abs(G.windTo) > 0);
      if (Math.abs(G.windTo) > 0) { this.set('wind', Math.abs(G.wind).toFixed(1) + ' m/s'); const l = G.wind < 0; if (this.texts.wl !== l) { this.texts.wl = l; this.$.windArrow.style.transform = l ? 'scaleX(-1)' : ''; } }
      let t = 9; for (const s of Horde.spits) t = Math.min(t, SPIT_T - s.t); this.show('incoming', t < 9); if (t < 9) this.bar('incomingBar', t / SPIT_T);
    }
    const c = this.ctx; if (this.dirty) { c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, this.$.reticle.width, this.$.reticle.height); this.dirty = false; }
    if (!on) return; this.dirty = true; c.setTransform(this.d, 0, 0, this.d, 0, 0);
    const X = innerWidth / 2, Y = innerHeight / 2;
    if (Gear.plotting) this.path(c); if (G.aimed()) this.reticle(c, X, Y); else if (G.gunner) this.irons(c, X, Y); else if (G.scope === 0 && G.duck < 0.5) {      // the point the scope will open on
      c.fillStyle = 'rgba(255,240,220,.9)'; c.beginPath(); c.arc(X, Y, 1.8, 0, TAU); c.fill(); c.strokeStyle = 'rgba(255,240,220,.5)'; c.lineWidth = 1.2; c.beginPath(); c.arc(X, Y, 13, 0, TAU); c.stroke();
    }
    this.climbers(c, X, Y); this.points(c, dt);
  },
  points(c, dt) {
    const P = this.pops; if (!P.length) return; c.font = '700 20px "Barlow Condensed", sans-serif'; c.textAlign = 'center'; c.textBaseline = 'middle'; c.lineJoin = 'round'; c.lineWidth = 3.5; c.strokeStyle = 'rgba(10,7,5,.8)';
    const R = 0.47 * Math.min(innerWidth, innerHeight);
    for (let i = P.length - 1; i >= 0; i--) {
      const o = P[i]; o.t += dt; if (o.t > 1.1) { P.splice(i, 1); continue; } const q = View.project(o.p); if (!q || (Game.aimed() && Math.hypot(q[0] - innerWidth / 2, q[1] - innerHeight / 2) > R * 0.9)) continue;
      const y = q[1] - 14 - o.t * 34; c.globalAlpha = Math.min(1, (1.1 - o.t) * 2.5); c.strokeText(o.text, q[0], y); c.fillStyle = o.hot ? '#ff8a55' : '#ffe9cf'; c.fillText(o.text, q[0], y);
    }
    c.globalAlpha = 1;
  },
  // behind the machine gun: four short lines that open with the heat, the sights are on the gun itself
  irons(c, X, Y) {
    const G = Game; if (G.mount < 1 || G.duck > 0.5) return; const w = (0.0022 + G.heat * 0.0055) * (G.scope > 0.5 ? 0.65 : 1), r = 5 + w / View.perPixel(); c.strokeStyle = G.reload > 0 ? 'rgba(255,240,220,.35)' : 'rgba(255,240,220,.9)'; c.lineWidth = 1.8; c.beginPath();
    for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { c.moveTo(X + x * r, Y + y * r); c.lineTo(X + x * (r + 9), Y + y * (r + 9)); } c.stroke(); if (this.marker) this.cross(c, X, Y);
    if (G.reload > 0) { c.strokeStyle = 'rgba(255,240,220,.9)'; c.lineWidth = 3; c.beginPath(); c.arc(X, Y, 26, -Math.PI / 2, -Math.PI / 2 + TAU * (1 - G.reload / G.loadTime())); c.stroke(); }
  },
  // the way a barrel will roll, dot by dot, and where it ends
  path(c) {
    const P = Gear.path; if (!P) return; c.fillStyle = '#ff8a3a'; c.strokeStyle = 'rgba(0,0,0,.55)'; c.lineWidth = 1.5; for (let i = 1; i < P.length - 1; i++) { const q = View.project(P[i]); if (!q || q[2] < 16) continue; c.beginPath(); c.arc(q[0], q[1], clamp(120 / q[2], 1.8, 5), 0, TAU); c.stroke(); c.fill(); }
    const e = P[P.length - 1], q = View.project(e), s = View.project(add(e, [BARREL.r, 0, 0])); if (q && s) { const r = Math.max(8, Math.hypot(s[0] - q[0], s[1] - q[1])); c.lineWidth = 2.5; c.strokeStyle = '#ff5a2a'; c.beginPath(); c.ellipse(q[0], q[1], r, r * 0.42, 0, 0, TAU); c.stroke(); }
  },
  cross(c, X, Y) { const k = Math.min(1, Math.abs(this.marker)), a = 9 + (1 - k) * 5, b = a + 9; c.strokeStyle = this.marker < 0 ? `rgba(190,190,190,${k})` : this.marker > 1 ? `rgba(255,70,30,${k})` : `rgba(255,245,230,${k})`; c.lineWidth = 2.4; c.beginPath(); for (const [x, y] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) { c.moveTo(X + x * a, Y + y * a); c.lineTo(X + x * b, Y + y * b); } c.stroke(); },
  reticle(c, X, Y) {
    const G = Game, R = 0.47 * Math.min(innerWidth, innerHeight), pp = 1 / View.perPixel(), [, pitch] = G.aim(), ink = View.air && View.air.uShade < 0.5 ? 'rgba(255,128,70,.85)' : 'rgba(12,8,6,.88)';   // lit at night
    c.save(); c.beginPath(); c.arc(X, Y, R * 0.985 * (View.iris || 0), 0, TAU); c.clip(); c.strokeStyle = ink; c.fillStyle = ink; const line = (a, b, d, e, w) => { c.lineWidth = w; c.beginPath(); c.moveTo(a, b); c.lineTo(d, e); c.stroke(); };
    line(X - R, Y, X - R * 0.45, Y, 3.4); line(X + R * 0.45, Y, X + R, Y, 3.4); line(X, Y + R * 0.72, X, Y + R, 3.4); line(X - R * 0.45, Y, X - 5, Y, 1.1); line(X + 5, Y, X + R * 0.45, Y, 1.1); line(X, Y - R, X, Y - 5, 1.1); line(X, Y + 5, X, Y + R * 0.72, 1.1);
    // sideways: one tick per mil (1 m at 1000 m), every fifth longer
    for (let i = 1; i < 40; i++) { const x = Math.tan(i / 1000) * pp; if (x > R * 0.44) break; if (x * 1 < 5 * i && i % 5) continue; const h = i % 5 ? 3 : 7; line(X + x, Y - h, X + x, Y + h, 1); line(X - x, Y - h, X - x, Y + h, 1); }
    // down: the marks of the bullet's own fall. The one that fits the measured range lights up.
    const f = clamp(R / 28, 12, 17), rg = G.range; c.font = `600 ${f}px "Barlow Condensed", sans-serif`; c.textBaseline = 'middle'; let ly = -99;
    const bal = G.arm.bal; for (const m of bal.marks) {
      const y = Math.tan(bal.hold(m, pitch)) * pp, w = 26 - (m - 300) / 100 * 4, hot = rg > 0 && Math.abs(rg - m) < 50; if (y > R * 0.72) break;
      c.strokeStyle = c.fillStyle = hot ? '#ff4a1c' : ink; line(X - w / 2, Y + y, X + w / 2, Y + y, hot ? 2 : 1.3);
      if (y - ly > f * 0.95 || hot) { if (y - ly > f * 0.95) { c.fillText(String(m / 100), X + w / 2 + 5, Y + y + 1); ly = y; } }
    }
    c.fillStyle = '#ff3a14'; c.beginPath(); c.arc(X, Y, 1.9, 0, TAU); c.fill();
    if (this.marker) this.cross(c, X, Y);
    const big = clamp(R / 15, 20, 32), tx = X + R * 0.40, ty = Y + R * 0.52; c.textAlign = 'left'; c.font = `700 ${big}px "Barlow Condensed", sans-serif`; c.lineJoin = 'round'; c.lineWidth = 4;
    const lab = (s, x, y) => { c.strokeStyle = 'rgba(10,7,5,.75)'; c.strokeText(s, x, y); c.fillStyle = '#ffe9cf'; c.fillText(s, x, y); };
    lab(rg > 0 && rg < 900 ? Math.round(rg) + ' m' : '--- m', tx, ty); c.font = `600 ${big * 0.62}px "Barlow Condensed", sans-serif`; lab(G.arm.zooms[G.zoom] + 'x', tx, ty + big * 0.9); c.restore();
  },
  // whatever is on the slope and out of the picture: an arrow at the edge, bigger the closer it is
  climbers(c, X, Y) {
    const R = 0.47 * Math.min(innerWidth, innerHeight), rr = Game.aimed() ? R * 0.93 : Math.min(X, Y) * 0.8;
    for (const m of Horde.list) {
      if (m.dead || m.state !== 'march' || m.p[1] > 125) continue; const q = View.project(add(m.p, [0, 0, 1])); let dx, dy;
      if (q) { dx = q[0] - X; dy = q[1] - Y; if (Math.abs(dx) < X * 0.95 && Math.abs(dy) < Y * 0.95 && (!Game.aimed() || Math.hypot(dx, dy) < R)) continue; } else { dx = 0; dy = 1; }
      const a = Math.atan2(dy, dx), s = lerp(20, 9, clamp(m.p[1] / 125, 0, 1)), x = X + Math.cos(a) * rr, y = Y + Math.sin(a) * rr; c.save(); c.translate(x, y); c.rotate(a); c.fillStyle = m.p[1] < 50 ? '#ff3a14' : '#ffb03a'; c.strokeStyle = 'rgba(0,0,0,.6)'; c.lineWidth = 2; c.beginPath(); c.moveTo(s, 0); c.lineTo(-s * 0.6, s * 0.8); c.lineTo(-s * 0.2, 0); c.lineTo(-s * 0.6, -s * 0.8); c.closePath(); c.stroke(); c.fill(); c.restore();
    }
  }
};
Game.listeners.push((n, a, b) => Hud.handle(n, a, b));
