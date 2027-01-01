'use strict';
// ============================================================
// BAXHAND - input, menus, cameras, main loop
// ============================================================
const $ = (id) => document.getElementById(id);
const clock = Forge.ticker(60, 5);

// ---------- input: a stick and two buttons per person ----------
const ONE = { up: ['KeyW', 'ArrowUp'], down: ['KeyS', 'ArrowDown'], left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'], hit: ['Space', 'KeyJ', 'Enter', 'NumpadEnter'], special: ['KeyE', 'KeyK', 'ShiftLeft', 'ShiftRight'] };
const TWO = [{ up: ['KeyW'], down: ['KeyS'], left: ['KeyA'], right: ['KeyD'], hit: ['Space'], special: ['KeyE', 'ShiftLeft'] }, { up: ['ArrowUp'], down: ['ArrowDown'], left: ['ArrowLeft'], right: ['ArrowRight'], hit: ['Enter', 'NumpadEnter'], special: ['ShiftRight', 'Numpad0'] }];
const Input = {
  keys: {}, tap: [{}, {}], pads: [], was: [], stick: { x: 0, y: 0, hit: false, special: false }, aim: null, legs: null,
  map(i) { return UI.match && UI.match.mode === 'two' ? TWO[i] : i ? null : ONE; },
  clear() { this.keys = {}; this.tap = [{}, {}]; Object.assign(this.stick, { x: 0, y: 0, hit: false, special: false }); for (const P of Game.players) if (!P.brain) Object.assign(P.in, { x: 0, y: 0, hit: false, special: false }); },
  down(code) { this.keys[code] = true; for (let i = 0; i < 2; i++) { const m = this.map(i); if (m) for (const k of ['hit', 'special']) if (m[k].includes(code)) this.tap[i][k] = true; } },
  // with one pad and two people the pad is player 2's
  pad(i) { const two = UI.match && UI.match.mode === 'two', n = this.pads.length; return two ? (n > 1 ? this.pads[i] : i ? this.pads[0] : null) : i ? null : this.pads[0]; },
  poll() {
    const all = navigator.getGamepads ? [...navigator.getGamepads()].filter((p) => p && p.connected) : [];
    this.pads = all.map((p, n) => {
      const b = (i) => !!(p.buttons[i] && p.buttons[i].pressed), ax = p.axes[0] || 0, ay = p.axes[1] || 0, dead = Math.hypot(ax, ay) < 0.22, s = { x: dead ? (b(15) ? 1 : 0) - (b(14) ? 1 : 0) : ax, y: dead ? (b(12) ? 1 : 0) - (b(13) ? 1 : 0) : -ay, hit: b(0) || b(2), special: b(1) || b(3) || b(5), start: b(9) };
      const o = this.was[n] || {}; this.was[n] = s; if (s.hit || s.special || !dead) UI.use('pad'); if (s.start && !o.start) UI.playing() || UI.paused ? UI.pause(!UI.paused) : 0;
      if (!UI.playing()) { const X = Math.abs(s.x) > 0.6 ? Math.sign(s.x) : 0, Y = Math.abs(s.y) > 0.6 ? Math.sign(s.y) : 0; if ((X || Y) && X + ',' + Y !== o.dir) UI.move(X, -Y); s.dir = X + ',' + Y; if (s.hit && !o.hit && document.activeElement) document.activeElement.click(); if (s.special && !o.special) UI.back(); }
      else for (const k of ['hit', 'special']) if (s[k] && !o[k]) { const i = [0, 1].find((q) => this.pad(q) === this.pads[n]); if (i !== undefined) this.tap[i][k] = true; } return s;
    });
  },
  // into the players, once per tick. A tap shorter than a tick still counts
  feed() {
    for (const P of Game.players) {
      const m = this.map(P.id); if (P.brain || !m) continue; const K = (n) => m[n].some((c) => this.keys[c]), p = this.pad(P.id), s = P.id ? null : this.stick, t = this.tap[P.id];
      let x = (K('right') ? 1 : 0) - (K('left') ? 1 : 0), y = (K('up') ? 1 : 0) - (K('down') ? 1 : 0); if (p && !x && !y) { x = p.x; y = p.y; } if (s && !x && !y) { x = s.x; y = s.y; }
      P.in.x = x; P.in.y = y; P.aim = null;
      if (s && UI.device === 'touch') { P.aim = this.aim || (x || y ? null : [0, 0]); if (!x && !y) { if (!this.legs || this.legs.P !== P) this.legs = new Legs(P); this.legs.step(Game); } }
      for (const k of ['hit', 'special']) { P.in[k] = K(k) || !!(p && p[k]) || !!(s && s[k]) || !!t[k]; t[k] = false; }
    }
  }
};

// ---------- the four on the cover, in their panels ----------
const PAPER = ['#ffb3d3', '#c5e88f', '#ffc98a', '#8fe3da'];
const stand = (id, who, x = 0, y = 0, face = -1) => ({ id, who, st: MUTANTS[who], face, side: -face, p: [x, y], v: [0, 0], z: 0, vz: 0, state: '', t: 0, dur: 1, swing: null, holding: false, charge: 0, cramp: 0, long: 0, soot: 0, hand: 1, in: {} });
// a camera in front of a figure so that it fills a panel of the given shape
function portrait(a, asp, { close = 1, side = 0.35, color, up = 0, room = 1 } = {}) {     // room: more air above and beside, the feet stay at the edge
  const P = a.P, M = a.rig.M, s = M.scale, lying = Math.abs(a.lie) > 0.6, H = M.top * s, D = 6, mid = lying ? 0.3 : H * lerp(0.74, 0.46, close) + up, hh = lying ? 1.25 : H * lerp(0.34, 0.52, close), w = lying ? 1.3 : lerp(0.75, 1.3, close) * s;
  const at = [P.p[0], P.p[1], P.z + mid + hh * (room - 1)], eye = lying ? [at[0] + 0.8, at[1] + P.face * 4, 4.4] : [at[0] + side * D * 0.3, at[1] + P.face * D, at[2] + 0.3]; return { eye, at, fov: 2 * Math.atan(Math.max(hh, w / asp) * room / D) / DEG, color };
}

const UI = {
  touch: matchMedia('(pointer: coarse)').matches, device: 'keys', paused: false, screen: 'menuScreen', screens: ['menuScreen', 'pickScreen', 'pauseScreen', 'overScreen'], actors: [], panel: null, vs: 0, match: null, dirty: false, focus: 0,
  playing() { return !Game.demo && Game.phase !== 'menu' && !this.screen && !this.paused; },
  use(d) { if (this.device !== d) { this.device = d; document.body.dataset.device = d; } },
  specialKey(i) { return this.device === 'pad' && Input.pad(i) ? 'B' : UI.match && UI.match.mode === 'two' && i ? 'Right Shift' : 'E'; },
  hitKey(i) { return this.device === 'touch' ? 'HIT' : this.device === 'pad' && Input.pad(i) ? 'A' : UI.match && UI.match.mode === 'two' && i ? 'Enter' : 'Space'; },
  open(id) {
    this.screen = id; for (const s of this.screens) { const on = s === id; $(s).classList.toggle('hidden', !on); $(s).inert = !on; } document.body.classList.toggle('playing', !id); $('hud').classList.toggle('hidden', !!id && id !== 'pauseScreen'); this.dirty = true;
    if (id) { const f = $(id).querySelector('[data-first]:not(.hidden)') || $(id).querySelector('button:not(.hidden),a'); if (f) f.focus({ preventScroll: true }); } else if (document.activeElement) document.activeElement.blur();
  },
  // arrows and stick: to the nearest thing in that direction
  move(dx, dy) {
    if (!this.screen) return; const all = [...$(this.screen).querySelectorAll('button,a')].filter((e) => e.offsetParent && !e.disabled), now = document.activeElement; if (!all.includes(now)) { if (all[0]) all[0].focus(); return; } const c = (e) => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, a = c(now); let best = null, bd = 1e9;
    for (const e of all) { if (e === now) continue; const b = c(e), x = b[0] - a[0], y = b[1] - a[1], l = x * dx + y * dy, q = Math.abs(x * dy) + Math.abs(y * dx); if (l < 6) continue; const d = l + q * 2.2; if (d < bd) { bd = d; best = e; } } if (best) best.focus();
  },
  back() { if (this.screen === 'pickScreen') { if (this.pick.who.length) { this.pick.who = []; this.cards(); } else this.menu(); } else if (this.screen === 'pauseScreen') this.pause(false); else if (this.screen === 'overScreen') this.menu(); },

  // ---------- screens ----------
  menu() { this.paused = false; this.match = null; this.vs = 0; this.panel = null; Comic.clear(); if (Snd.ac) Snd.ac.resume(); this.demo(); const c = store.get('cup', null), n = Object.values(store.get('cups', {})).reduce((a, b) => a + b, 0); $('cupBtn').textContent = c ? 'Cup: round ' + (c.round + 1) : 'The cup'; $('record').textContent = n ? 'Golden hubcaps so far: ' + n : ''; this.open('menuScreen'); },
  demo() { const a = ORDER.slice().sort(() => Math.random() - 0.5); Game.start({ who: [a[0], a[1]], brains: [1, 1], demo: true }); },
  choose(mode) { Snd.init(); this.pick = { mode, who: [] }; this.gallery = ORDER.map((w, i) => { const a = new Actor(w, stand(i, w, (i - 1.5) * 7)); a.mood = 'pose'; return a; }); this.cards(); this.open('pickScreen'); },
  cards() {
    const { mode, who } = this.pick, second = who.length === 1, cup = store.get('cup', null), cups = store.get('cups', {}); $('pickTitle').textContent = mode === 'two' ? (second ? 'Player 2: pick your mutant' : 'Player 1: pick your mutant') : second ? 'Who is going to regret it?' : 'Pick your mutant';
    $('levelRow').classList.toggle('hidden', mode !== 'quick'); $('needRow').classList.toggle('hidden', mode === 'cup');
    ORDER.forEach((w, i) => { const c = $('card' + i), t = who.includes(w); c.disabled = t; c.classList.toggle('taken', t); const note = mode === 'cup' && cup && cup.who === w ? 'Round ' + (cup.round + 1) + ' waits' : t ? (mode === 'two' ? 'Player 1' : 'You') : cups[w] ? 'Hubcaps: ' + cups[w] : ''; c.querySelector('.note').textContent = note; });
    const f = ORDER.findIndex((w) => !who.includes(w) && !(mode === 'cup' && cup && cup.who !== w)); this.show(Math.max(0, f)); if (this.screen === 'pickScreen') $('card' + this.focus).focus({ preventScroll: true });
  },
  // the card under the pointer: who is that?
  show(i) { this.focus = i; const m = MUTANTS[ORDER[i]], bar = (n, v) => `<div class="stat"><span>${n}</span><b>${Array.from({ length: 5 }, (_, k) => `<i class="${k < v ? 'on' : ''}"></i>`).join('')}</b></div>`, q = (v, a, b) => clamp(Math.round(1 + 4 * (v - a) / (b - a)), 1, 5); ORDER.forEach((_, k) => $('card' + k).classList.toggle('look', k === i)); $('bio').style.setProperty('--c', m.color);
    $('bio').innerHTML = `<div class="words"><h3>${m.name.replace('&', '&amp;')} <small>${m.racket}</small></h3><p>${m.line}</p>${m.specials.map((k) => `<p><em>${SPECIALS[k].name}</em> ${SPECIALS[k].text}</p>`).join('')}</div><div class="stats">${bar('Speed', q(m.speed, 5.2, 6.4))}${bar('Power', q(m.power, 0.65, 1))}${bar('Reach', q(m.reach, 1.6, 2.25))}${bar('Aim', q(m.control, 0.62, 0.95))}</div>`; },
  taken(i) {
    const p = this.pick, w = ORDER[i]; if (p.who.includes(w)) return; p.who.push(w); this.gallery[i].mood = 'cheer'; Snd.racket(w, 1, [0, -9], true); Snd.voice(pick(TAUNTS[w][0]), { pitch: w === 'gertie' ? 95 : w === 'spitney' ? 260 : 140 });
    if (p.mode === 'cup') { const c = store.get('cup', null); this.cup(w, c && c.who === w ? c.round : 0); } else if (p.who.length === 2) this.go({ mode: p.mode, who: p.who, level: store.get('lv', 0), need: store.get('need', 2) }); else this.cards();
  },
  cup(who, round) { const foes = ORDER.filter((w) => w !== who); store.set('cup', { who, round }); this.go({ mode: 'cup', who: [who, foes[round]], level: round, need: round === 2 ? 3 : 2, round }); },
  go(m) {
    if (!View.on) return; this.match = m; Snd.init(); const de = document.documentElement; if (this.touch && de.requestFullscreen && !document.fullscreenElement) de.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
    this.paused = false; this.panel = null; Comic.clear(); Input.clear(); Hints.start(); clock.reset(); Game.start({ who: m.who, brains: m.mode === 'two' ? [null, null] : [null, m.level], need: m.need }); Hud.last = ''; this.open(null);
  },
  pause(on) { if (on === this.paused || (on && !this.playing())) return; this.paused = on; Input.clear(); if (on) { showFx(); this.open('pauseScreen'); if (Snd.ac) Snd.ac.suspend(); } else { this.open(null); clock.reset(); if (Snd.ac) Snd.ac.resume(); } },
  over(w) {
    const m = this.match, S = Game.stats, P = Game.players, won = w === 0, two = m.mode === 'two', cup = m.mode === 'cup', last = cup && m.round === 2; let title = two ? P[w].st.name + ' wins' : won ? 'You win!' : 'You lose!', note = deal(TAUNTS[P[w].who][0]), next = 'Rematch';
    if (cup) { if (won && last) { const c = store.get('cups', {}); c[P[0].who] = (c[P[0].who] || 0) + 1; store.set('cups', c); store.set('cup', null); title = 'The cup is yours!'; note = 'One golden hubcap, only slightly radioactive.'; next = 'Another cup'; } else if (won) { store.set('cup', { who: P[0].who, round: m.round + 1 }); title = 'Round ' + (m.round + 1) + ' won!'; const f = ORDER.filter((q) => q !== P[0].who)[m.round + 1]; note = 'Next: ' + MUTANTS[f].name + ', and ' + (m.round ? 'nuclear' : 'mean') + '.'; next = 'Next round'; } else { note = 'The cup is patient. ' + P[1].st.name + ' waits.'; next = 'Try again'; } }
    this.next = () => { if (cup) this.cup(P[0].who, won ? (last ? 0 : m.round + 1) : m.round); else this.go(m); }; $('overTitle').textContent = title; $('overNote').textContent = note; $('nextBtn').textContent = next; $('overScreen').style.setProperty('--c', P[w].st.color);
    const row = (n, a, b) => `<tr><td>${a}</td><th>${n}</th><td>${b}</td></tr>`; $('overStats').innerHTML = `<tr class="names"><td>${P[0].st.name.replace('&', '&amp;')}</td><th></th><td>${P[1].st.name.replace('&', '&amp;')}</td></tr>` + row('Games', ...Game.games) + row('Points', ...S.points) + row('Perfect hits', ...S.perfect) + row('Fastest ball', S.fastest[0] + ' km/h', S.fastest[1] + ' km/h') + row('Falls', ...S.falls) + `<tr class="both"><td colspan="3">Longest rally ${S.longest}, explosions ${S.booms}</td></tr>`;
    for (const a of this.actors) a.mood = a.P.id === w ? 'cheer' : 'sulk'; this.panel = null; this.open('overScreen');
  },
  options() { $('soundBtn').textContent = 'Sound: ' + (Snd.muted ? 'off' : 'on'); $('musicBtn').textContent = 'Music: ' + (Music.on ? 'on' : 'off'); for (const [row, key, d] of [['levelRow', 'lv', 0], ['needRow', 'need', 2]]) { const v = store.get(key, d); $(row).querySelectorAll('button').forEach((b) => b.classList.toggle('on', +b.value === v)); } }
};

// ---------- the first match explains itself ----------
const Hints = {
  // every tip comes once in all, stays a few seconds at most and is then kept as seen; "Show hints again" forgets that
  SHOW: 6, left: store.get('hints', {}), now: '', t: 0, age: 0,
  start() { this.now = ''; this.hide(); },
  hide() { $('hint').classList.add('hidden'); },
  done(k) { this.left[k] = 1; store.set('hints', this.left); if (this.now === k) this.did = true; },
  due(k) { return this.now === k ? this.age < this.SHOW && !this.did : !this.left[k]; },
  init() { const me = (P) => !Game.demo && !P.brain; Game.on('toss', (P) => { if (me(P)) this.done('serve'); }); Game.on('hit', (P, b, h) => { if (me(P) && !h.serve && h.charge > 0.5) this.done('hold'); }); Game.on('arm', (P) => { if (me(P)) this.done('special'); }); Game.on('boom', () => { if (!Game.demo) this.done('boom'); }); },
  draw(dt) {
    if (UI.paused) return;      // the tip that stands there waits, hidden by the page
    const P = Game.players[0], b = UI.hitKey(0); let k = ''; if (UI.playing() && P && !P.brain && UI.match.mode !== 'two') { if (P.state === 'frozen') k = this.due('frozen') ? 'frozen' : ''; else if (Game.phase === 'serve' && Game.server === 0 && this.due('serve')) k = 'serve'; else if (Game.phase === 'rally') k = Game.balls.some((q) => q.kind === 'bomb' && !q.dead) && this.due('boom') ? 'boom' : P.rage >= 1 && !P.armed && this.due('special') ? 'special' : this.due('hold') ? 'hold' : ''; }
    if (k && k === this.now) this.age += dt;
    this.t -= dt; if (k === this.now || (!k && this.t > 0 && !this.did)) return;
    this.now = k; this.age = 0; this.did = false; this.t = 1.2; if (!k) { this.hide(); return; }
    this.left[k] = 1; store.set('hints', this.left); const tc = UI.device === 'touch'; $('hint').innerHTML = { frozen: `Hammer <span class="key">${b}</span> to break the ice!`, serve: tc ? 'Hold on the right to charge, drag to aim, let go to serve.' : `Hold <span class="key">${b}</span> to charge, let go to serve. Steer left or right to aim.`, hold: tc ? 'You run by yourself. Hold on the right, drag to aim, let go when the ring closes.' : `Stand beside the marker, hold <span class="key">${b}</span>, let go when the ring closes. Longer means harder.`, special: `You are furious! <span class="key">${this.device()}</span> and your next hit is special.`, boom: 'That is a bomb. Whoever has it when the fuse is through loses the point.' }[k]; $('hint').classList.remove('hidden');
  },
  device() { return UI.device === 'touch' ? 'SPECIAL' : UI.specialKey(0); }
};

// ---------- cameras and panels ----------
const Show = {
  // slowly round the court while the menu is open
  menuCam() { const a = Math.sin(View.t * 0.09) * 0.3 - 0.12, wide = innerWidth > innerHeight; return { eye: [Math.sin(a) * 20, -Math.cos(a) * 21, 4.6], at: wide ? [-4.6 * Math.cos(a), -4.6 * Math.sin(a) - 1, 2.6] : [0, 0, 3.6], fov: wide ? 40 : 58 }; },
  // two slanted halves that fly apart
  versus(t) {
    const [a, b] = UI.actors, up = innerHeight > innerWidth, go = easeOut((t - 2.35) / 0.5), come = 1 - easeOut(t / 0.35), off = go + come, C = [a, b].map((q) => q.P.st.color); UI.vs = go < 1 ? 1 - go : 0; if (go >= 1) return []; const slip = 0.1;
    const R = up ? [[0, 0.5 + off * 0.5, 1, 0.5], [0, -off * 0.5, 1, 0.5]] : [[-off * 0.56, 0, 0.56, 1], [0.44 + off * 0.56, 0, 0.56, 1]], poly = up ? [[0, 0, 1, 1], [0, 0, 1, 1]] : [[-0.1, -0.1, 0.89 - slip, 0.89 + slip], [0.11 - slip, 0.11 + slip, 1.1, 1.1]];
    return [a, b].map((q, i) => { const [x, y, w, h] = R[i], asp = w * innerWidth / (h * innerHeight); q.mood = 'pose'; q.gaze = add([q.P.p[0], q.P.p[1], 1.6], [0, q.P.face * 6, 0]); return { rect: [x, y, w, h], poly: poly[i], edge: 9, list: [q], cam: portrait(q, asp, { close: 0.55, side: i ? -0.4 : 0.4, color: hex3(PAPER[ORDER.indexOf(q.who)]), up: up ? -0.1 : -0.25 }), C: C[i] }; });
  },
  // the face that belongs to the point: whoever got hurt, else whoever won it
  closeUp(w) {
    const L = UI.actors[other(w)], W = UI.actors[w], hurt = L.P.state === 'down' || L.P.state === 'air' || L.P.state === 'slip' || L.P.state === 'ouch' || L.P.soot > 0.5, a = hurt ? L : W, P = a.P, up = innerHeight > innerWidth, right = P.p[0] < 0; a.gaze = [P.p[0], P.p[1] + P.face * 6, 1.6];
    Snd.ui('page'); const rect = up ? [right ? 0.36 : 0.04, P.id ? 0.42 : 0.16, 0.6, 0.27] : [right ? 0.68 : 0.04, 0.2, 0.28, 0.5], t = deal(TAUNTS[P.who][hurt ? 1 : 0]); Snd.voice(t, { pitch: { gertie: 95, hank: 150, twins: 170, spitney: 270 }[P.who], vol: 0.2, pan: right ? 0.4 : -0.4 });
    UI.panel = { t: 0, a, hurt, home: rect, rect, poly: right ? [0, 0.09, 0.93, 1] : [0.07, 0, 1, 0.91], edge: 8, from: right ? 1 : -1, text: t, list: [a], color: hex3(PAPER[ORDER.indexOf(P.who)]) };
  },
  panel(dt) { const p = UI.panel; if (!p) return []; p.t += dt; const k = easeOut(p.t / 0.22), [x, y, w, h] = p.home; p.rect = [x + p.from * (1 - k) * 0.45, y, w, h]; const cam = portrait(p.a, w * innerWidth / (h * innerHeight), { close: p.hurt ? 1 : 0.15, side: p.from * -0.4, color: p.color }); p.cam = p.eye ? { ...cam, eye: mix3(p.eye, cam.eye, 0.15), at: mix3(p.at, cam.at, 0.2) } : cam; p.eye = p.cam.eye; p.at = p.cam.at; return [p]; }
};
Game.on('phase', (n) => {
  if (n === 'intro') { UI.actors = Game.players.map((P) => new Actor(P.who, P)); if (!Game.demo) for (const a of UI.actors) a.mood = 'pose'; for (const P of Game.players) P.p = [0, P.side * 11.4]; UI.intro = 0; }
  if (n === 'serve') { UI.panel = null; for (const a of UI.actors) { a.mood = ''; a.gaze = null; } }
  if (n === 'point' && !Game.demo) { const w = Game.last, s = Game.seed; setTimeout(() => { if (Game.seed === s && Game.phase === 'point' && !UI.paused) Show.closeUp(w); }, 750); }
});
Game.on('match', (w) => { if (!Game.demo) UI.over(w); });
Game.on('*', (...a) => { if (!Game.demo) Snd.handle(...a); });

// ---------- keyboard ----------
const ARROW = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
addEventListener('keydown', (e) => {
  const k = e.code; if (e.ctrlKey || e.metaKey || e.altKey) return; UI.use('keys'); if (k === 'KeyM' && !e.repeat) { Snd.init(); Snd.toggle(); UI.options(); return; }
  if ((k === 'KeyP' || k === 'Escape') && !e.repeat) { if (UI.playing() || UI.paused) UI.pause(!UI.paused); else if (k === 'Escape') UI.back(); return; }
  if (!UI.playing()) { if (ARROW[k]) { e.preventDefault(); UI.move(...ARROW[k]); } return; }
  if (/^(Space|Arrow|Enter|Tab|Quote|Slash)/.test(k)) e.preventDefault(); if (!e.repeat) Input.down(k);
});
addEventListener('keyup', (e) => { Input.keys[e.code] = false; });

// ---------- touch: the right thumb swings - hold, drag to aim, let go. The left one may run, but need not ----------
const zone = $('stick'), knob = $('knob'); let thumb = null;
zone.addEventListener('pointerdown', (e) => { if (thumb) return; e.preventDefault(); UI.use('touch'); try { zone.setPointerCapture(e.pointerId); } catch { /* released already */ } thumb = { id: e.pointerId, x: e.clientX, y: e.clientY }; knob.style.left = e.clientX + 'px'; knob.style.top = e.clientY + 'px'; knob.classList.add('on'); });
zone.addEventListener('pointermove', (e) => { if (!thumb || e.pointerId !== thumb.id) return; const R = 52, x = e.clientX - thumb.x, y = e.clientY - thumb.y, l = Math.hypot(x, y), k = l > R ? R / l : 1; knob.firstElementChild.style.transform = `translate(${x * k}px,${y * k}px)`; const d = l < 9; Input.stick.x = d ? 0 : x * k / R; Input.stick.y = d ? 0 : -y * k / R; if (l > R * 1.7) { thumb.x += x * (1 - R * 1.7 / l); thumb.y += y * (1 - R * 1.7 / l); knob.style.left = thumb.x + 'px'; knob.style.top = thumb.y + 'px'; } });
for (const n of ['pointerup', 'pointercancel']) zone.addEventListener(n, (e) => { if (!thumb || e.pointerId !== thumb.id) return; thumb = null; Input.stick.x = Input.stick.y = 0; knob.classList.remove('on'); knob.firstElementChild.style.transform = ''; });
const hold = (b) => b.setPointerCapture ? (e) => { e.preventDefault(); UI.use('touch'); try { b.setPointerCapture(e.pointerId); } catch { /* released already */ } } : () => {};
{ const b = $('swing'), h = $('tHit'), R = 58; let f = null;
  const draw = (x, y) => { h.classList.toggle('aim', !!Input.aim); h.style.setProperty('--a', Math.atan2(y, x) + 'rad'); h.firstElementChild.style.transform = Input.aim ? `translate(${x * 20}px,${y * 20}px)` : ''; };
  b.addEventListener('pointerdown', (e) => { hold(b)(e); if (f) return; f = { id: e.pointerId, x: e.clientX, y: e.clientY }; Input.aim = null; draw(0, 0); h.classList.add('down'); if (Game.phase === 'intro') Input.tap[0].hit = true; else { Input.stick.hit = true; Input.tap[0].hit = true; } });
  b.addEventListener('pointermove', (e) => { if (!f || e.pointerId !== f.id) return; const x = (e.clientX - f.x) / R, y = (e.clientY - f.y) / R, l = Math.hypot(x, y); if (l < 0.28) { Input.aim = null; draw(0, 0); return; } const k = l > 1 ? 1 / l : 1; Input.aim = [x * k, -y * k]; draw(x * k, y * k); if (l > 1.6) { f.x += x * R * (1 - 1.6 / l); f.y += y * R * (1 - 1.6 / l); } });
  for (const n of ['pointerup', 'pointercancel']) b.addEventListener(n, (e) => { if (!f || e.pointerId !== f.id) return; f = null; Input.stick.hit = false; h.classList.remove('down', 'aim'); h.firstElementChild.style.transform = ''; }); }
{ const b = $('tSpecial'); b.addEventListener('pointerdown', (e) => { hold(b)(e); b.classList.add('down'); Input.stick.special = true; Input.tap[0].special = true; }); for (const n of ['pointerup', 'pointercancel']) b.addEventListener(n, () => { b.classList.remove('down'); Input.stick.special = false; }); }
$('game').addEventListener('pointerdown', () => { if (UI.playing() && Game.phase === 'intro') Input.tap[0].hit = true; });      // a touch skips the introduction
$('tPause').addEventListener('click', () => UI.pause(true)); document.body.classList.toggle('touch', UI.touch); if (UI.touch) UI.device = 'touch'; document.body.dataset.device = UI.device; document.addEventListener('contextmenu', (e) => { if (UI.playing()) e.preventDefault(); });

// ---------- buttons ----------
const click = (id, f) => $(id).addEventListener('click', f);
document.addEventListener('click', (e) => { if (e.target.closest('button') && !UI.paused) { Snd.init(); Snd.ui(); } });     // paused means silent
click('cupBtn', () => UI.choose('cup')); click('quickBtn', () => UI.choose('quick')); click('twoBtn', () => UI.choose('two')); click('pickBack', () => UI.back()); click('resumeBtn', () => UI.pause(false)); click('quitBtn', () => UI.menu()); click('nextBtn', () => UI.next()); click('overMenuBtn', () => UI.menu());
click('soundBtn', () => { Snd.init(); Snd.toggle(); if (UI.paused && Snd.ac) Snd.ac.suspend(); UI.options(); }); click('musicBtn', () => { Music.toggle(); UI.options(); }); click('hintBtn', () => { Hints.left = {}; store.set('hints', {}); $('hintBtn').textContent = 'Hints: on again'; });
ORDER.forEach((w, i) => { const c = $('card' + i); c.querySelector('.name').textContent = MUTANTS[w].name; c.style.setProperty('--c', MUTANTS[w].color); c.addEventListener('click', () => UI.taken(i)); for (const n of ['pointerenter', 'focus']) c.addEventListener(n, () => UI.show(i)); });
for (const [row, key] of [['levelRow', 'lv'], ['needRow', 'need']]) $(row).addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { store.set(key, +b.value); UI.options(); } });
const fxShow = Forge.control($('fxBtn'), $('fxNote')), fxNote = () => { $('fxNote').textContent = 'Effects apply at the next start. Off: lowest quality.'; }, showFx = () => { fxShow(); fxNote(); $('hintBtn').textContent = 'Show hints again'; }; $('fxBtn').addEventListener('click', fxNote);
addEventListener('blur', () => UI.pause(true)); document.addEventListener('visibilitychange', () => { if (document.hidden) UI.pause(true); });
addEventListener('resize', () => { if (View.on) View.size(); Comic.size(); UI.dirty = true; }); for (const n of ['pointerdown', 'keydown']) addEventListener(n, () => { if (!UI.paused) Snd.init(); }, { once: true });

// ---------- loop ----------
let lastT = 0;
// the state between two ticks, for displays faster than the rules
const between = { list: [], keep() { this.list = [...Game.players, ...Game.balls].map((o) => [o, o.p.slice()]); }, in(k) { this.real = []; if (k >= 1) return; for (const [o, was] of this.list) { if (Math.hypot(o.p[0] - was[0], o.p[1] - was[1]) > 1.2) continue; this.real.push([o, o.p]); o.p = o.p.map((v, i) => lerp(was[i], v, k)); } }, out() { for (const [o, p] of this.real) o.p = p; } };
function picture(dt) {
  let list = UI.actors, cam = null, panels = []; View.bare = false;
  if (UI.screen === 'pickScreen') { View.bare = true; list = UI.gallery; panels = UI.gallery.map((a, i) => { const r = $('card' + i).querySelector('.art').getBoundingClientRect(); a.update(dt, null); a.gaze = [a.P.p[0] + Math.sin(View.t * 0.6 + i) * 2, -6, 1.6]; return { rect: [r.left / innerWidth, r.top / innerHeight, r.width / innerWidth, r.height / innerHeight], poly: [0, 0.08, 0.92, 1], edge: 7, list: [a], cam: portrait(a, r.width / r.height, { close: clamp(2.3 - r.width / r.height, 0, 1), room: r.width > r.height * 1.3 ? 1.14 : 1, color: hex3(PAPER[i]), side: i === UI.focus ? 0 : 0.35 }) }; }); Comic.quiet = 1; }
  else {
    between.in(clock.alpha); for (const a of list) a.update(dt, Game); Fx.step(dt); if (Game.demo) cam = Show.menuCam(); else { cam = View.playCam(dt); if (Game.phase === 'intro') { UI.intro += dt; panels = Show.versus(UI.intro); if (UI.intro < 2.3 && panels.length) cam = null; } else { UI.vs = 0; panels = Show.panel(dt); } }
    if (UI.screen === 'overScreen') { const r = $('overArt').getBoundingClientRect(), a = UI.actors[Game.winner]; if (r.width > 40) panels = [{ rect: [r.left / innerWidth, r.top / innerHeight, r.width / innerWidth, r.height / innerHeight], poly: [0, 0.07, 0.93, 1], edge: 9, list: [a], cam: portrait(a, r.width / r.height, { color: hex3(PAPER[ORDER.indexOf(a.who)]), up: 0.15, room: 1.35 }) }]; }
  }
  document.body.classList.toggle('vs', UI.vs > 0); View.render(dt, { list, cam, panels }); if (UI.screen !== 'pickScreen') between.out(); Comic.panels = panels; Comic.draw(dt); Hud.draw(); Hints.draw(dt);
}
function frame(now) {
  requestAnimationFrame(frame); const ms = lastT ? now - lastT : 16.7, dt = Math.min(0.1, ms / 1000); lastT = now; if (!View.on) return; Input.poll(); if (UI.paused) { if (UI.dirty) { UI.dirty = false; picture(0); } return; } UI.dirty = false;
  View.tune(ms); let n = clock.advance(ms), slow = dt; if (Fx.hold > 0) { Fx.hold -= dt; n = 0; slow = dt * 0.15; } if (UI.screen !== 'pickScreen') for (; n > 0; n--) { between.keep(); Input.feed(); if (Game.phase === 'intro' && !Game.demo && Game.players.some((P) => !P.brain && P.in.hit) && UI.intro > 0.5 && UI.intro < 2.35) { UI.intro = 2.35; Game.wait = 0.6; } Game.tick(); }
  Snd.step(dt); picture(slow);
}
function fail() { for (const id of ['cupBtn', 'quickBtn', 'twoBtn']) $(id).classList.add('hidden'); $('noGl').textContent = View.why + ' BAXHAND needs it.'; $('noGl').classList.remove('hidden'); UI.paused = false; Game.phase = 'menu'; UI.open('menuScreen'); }
// the signs on the court are lettered too, so the fonts come first - but nobody waits long for them
const fonts = document.fonts ? Promise.race([Promise.all([document.fonts.load('40px Bangers'), document.fonts.load('700 20px "Comic Neue"')]), new Promise((r) => setTimeout(r, 1500))]).catch(() => {}) : Promise.resolve();
UI.options(); Hud.init(); UI.open('menuScreen');
fonts.then(() => { Comic.init(); View.onstop = fail; if (!View.init($('game'))) { fail(); return; } Fx.init(); Hints.init(); UI.menu(); document.body.classList.add('ready'); requestAnimationFrame(frame); });
// for the checks in tools/collection-tests
window.__baxhand = { Game, View, UI, Comic, Hud, Hints, Input, Fx, Snd, Music, Show, Actor, MUTANTS, ORDER, KINDS, LEVELS, HECKLES, TAUNTS, deal, MODEL, COURT, Flight, TICK, picture, store };
