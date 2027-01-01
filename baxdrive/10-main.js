'use strict';
// ============================================================
// BAXDrive - input, menus, cameras, main loop
// ============================================================
const $ = (id) => document.getElementById(id);
const clock = Forge.ticker(60, 5);

// ---------- input: a wheel, the fire button, the slot ----------
const KEYS = { left: ['KeyA', 'ArrowLeft'], right: ['KeyD', 'ArrowRight'], brake: ['KeyS', 'ArrowDown'], fire: ['Space', 'KeyJ', 'KeyW', 'ArrowUp'], item: ['KeyE', 'KeyK', 'ShiftLeft', 'ShiftRight', 'Enter', 'NumpadEnter'] };
const Input = {
  keys: {}, tap: {}, was: {}, pad: null, raw: 0, stick: { x: 0, y: 0, fire: false, item: false },
  clear() { this.keys = {}; this.tap = {}; Object.assign(this.stick, { x: 0, y: 0, fire: false, item: false }); },
  down(code) { this.keys[code] = true; for (const k of ['fire', 'item']) if (KEYS[k].includes(code)) this.tap[k] = true; },
  poll() {
    const p = navigator.getGamepads ? [...navigator.getGamepads()].find((q) => q && q.connected) : null; if (!p) { this.pad = null; return; } const b = (i) => !!(p.buttons[i] && p.buttons[i].pressed), ax = p.axes[0] || 0, ay = p.axes[1] || 0, dead = Math.hypot(ax, ay) < 0.2, s = { x: dead ? (b(15) ? 1 : 0) - (b(14) ? 1 : 0) : ax, y: dead ? (b(12) ? 1 : 0) - (b(13) ? 1 : 0) : -ay, fire: b(0) || b(7), item: b(1) || b(2) || b(5), brake: b(6), start: b(9) }, o = this.was; this.was = s; this.pad = s; if (s.fire || s.item || !dead) UI.use('pad'); if (s.start && !o.start && (UI.playing() || UI.paused)) UI.pause(!UI.paused);
    if (!UI.playing()) { const X = Math.abs(s.x) > 0.6 ? Math.sign(s.x) : 0, Y = Math.abs(s.y) > 0.6 ? Math.sign(s.y) : 0; if ((X || Y) && X + ',' + Y !== o.dir) UI.move(X, -Y); s.dir = X + ',' + Y; if (b(0) && !o.a && document.activeElement) document.activeElement.click(); if (b(1) && !o.b) UI.back(); s.a = b(0); s.b = b(1); } else { s.a = b(0); s.b = b(1); for (const k of ['fire', 'item']) if (s[k] && !o[k]) this.tap[k] = true; }
  },
  // into the car, once per tick. A tap shorter than a tick still counts
  feed() {
    const c = Race.me(); if (!c || c.brain) return; const K = (n) => KEYS[n].some((k) => this.keys[k]), p = this.pad, s = this.stick; let x = (K('right') ? 1 : 0) - (K('left') ? 1 : 0); if (!x && p) x = p.x; if (!x) x = s.x; this.raw = x;
    c.in.own = x; c.in.x = Race.guide(c, x); c.in.brake = K('brake') || !!(p && p.brake) || s.y < -0.75; for (const k of ['fire', 'item']) { c.in[k] = K(k) || !!(p && p[k]) || s[k] || !!this.tap[k]; this.tap[k] = false; }
  }
};

// best laps: the first track keeps the name it had when it was the only one
const BEST = (i) => (i ? 'best.' + TRACKS[i].id : 'best'), best = (i = Road.i) => store.get(BEST(i), 0);
// somebody with a lap time does not need the lesson pushed
const b1 = () => TRACKS.some((_, i) => best(i) > 0);

const PAPER = { gertie: '#ffb3d3', hank: '#b9d7ff', twins: '#ffd9a0', spitney: '#ffe08a' };
// something that looks like a car of Race and just stands there
const parked = (id, who, x) => ({ id, who, st: DRIVERS[who], p: [x, 0, 0], v: [0, 0], vz: 0, yaw: 2.75, steer: 0, air: false, hold: -1, side: 0, push: 0, choke: 0, tumble: 0, spin: 0, shine: 0, soot: 0, squash: 0, slip: 0, in: {} });

const UI = {
  touch: matchMedia('(pointer: coarse)').matches, device: 'keys', paused: false, screen: 'menuScreen', screens: ['menuScreen', 'pickScreen', 'pauseScreen', 'overScreen', 'licenceScreen', 'trackScreen'], dolls: [], gallery: [], focus: 0, dirty: false, who: store.get('who', 'spitney'),
  playing() { return !Race.demo && Race.phase !== 'menu' && !this.screen && !this.paused; }, use(d) { if (this.device !== d) { this.device = d; document.body.dataset.device = d; this.controls(); } },
  controls() { for (const e of document.querySelectorAll('.controls')) e.innerHTML = Teach.table(this.device); },
  open(id) { this.screen = id; for (const s of this.screens) { const on = s === id; $(s).classList.toggle('hidden', !on); $(s).inert = !on; } document.body.classList.toggle('playing', !id); $('hud').classList.toggle('hidden', !!id && id !== 'pauseScreen'); this.dirty = true; if (id) { const f = $(id).querySelector('[data-first]') || $(id).querySelector('button,a'); if (f) f.focus({ preventScroll: true }); } else if (document.activeElement) document.activeElement.blur(); },
  move(dx, dy) { if (!this.screen) return; const all = [...$(this.screen).querySelectorAll('button,a')].filter((e) => e.offsetParent && !e.disabled), now = document.activeElement; if (!all.includes(now)) { if (all[0]) all[0].focus(); return; } const c = (e) => { const r = e.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; }, a = c(now); let best = null, bd = 1e9; for (const e of all) { if (e === now) continue; const b = c(e), x = b[0] - a[0], y = b[1] - a[1], l = x * dx + y * dy, q = Math.abs(x * dy) + Math.abs(y * dx); if (l < 6) continue; const d = l + q * 2.2; if (d < bd) { bd = d; best = e; } } if (best) best.focus(); },
  back() { if (this.screen === 'trackScreen') this.choose(); else if (this.screen === 'pickScreen' || this.screen === 'licenceScreen') this.menu(); else if (this.screen === 'pauseScreen') this.pause(false); else if (this.screen === 'overScreen') this.menu(); },

  // ---------- screens ----------
  menu() { this.paused = false; Lesson.stop(); Comic.clear(); if (Snd.ac) Snd.ac.resume(); this.demo(); this.track(store.get('track', 0)); const b = best(); $('record').textContent = b ? `Best lap, ${Road.T.name}: ${time(b)}` : ''; this.first(); this.open('menuScreen'); },
  // whoever has not had the lesson is offered it first
  first() { const L = store.get('licence', 0) || b1(); for (const [id, on] of [['raceBtn', L], ['learnBtn', !L]]) { const e = $(id); e.classList.toggle('second', !on); e.classList.toggle('small', !on); if (on) e.dataset.first = ''; else delete e.dataset.first; e.parentNode[on ? 'prepend' : 'append'](e); } },
  // the world changes: road, scenery, picture, map
  track(i) { i = clamp(i | 0, 0, TRACKS.length - 1); if (Road.i !== i) { Road.use(i); Props.build(); Race.start({ field: FIELD.slice(), me: -1, level: 1, demo: true, laps: 9 }); if (View.on) View.scene(); Hud.track(); } },
  where() { Snd.init(); this.open('trackScreen'); this.place(clamp(store.get('track', 0), 0, 3)); if (this.device !== 'touch') $('track' + this.spot).focus({ preventScroll: true }); },
  place(i) { this.spot = i; TRACKS.forEach((T, k) => $('track' + k).classList.toggle('look', k === i)); const b = best(i); $('trackLine').textContent = TRACKS[i].line; $('trackBest').textContent = b ? 'Best lap ' + time(b) : 'No lap yet'; },
  learn() { if (!View.on) return; this.track(0); Snd.init(); this.full(); this.paused = false; Comic.clear(); Input.clear(); Hints.start(); clock.reset(); Lesson.start(); this.seat(); Hud.last = null; this.open(null); },
  licence() { this.dolls.forEach((d) => { d.mood = 'cheer'; }); Race.me().brain = new Brain(Race.me(), 0); View.joy = 1; this.open('licenceScreen'); },
  full() { const de = document.documentElement; if (this.touch && de.requestFullscreen && !document.fullscreenElement) de.requestFullscreen({ navigationUI: 'hide' }).catch(() => {}); },
  demo() { Race.start({ field: FIELD.slice().sort(() => Math.random() - 0.5), me: -1, level: 1, demo: true, laps: 9 }); Race.phase = 'race'; this.seat(); },
  seat() { this.dolls = Race.cars.map((c) => new Doll(c.who, c)); for (const d of this.dolls) d.update(TICK); Show.reset(); },
  choose() { Snd.init(); this.gallery = FIELD.map((w, i) => new Doll(w, parked(i, w, i * 30))); this.open('pickScreen'); this.show(Math.max(0, FIELD.indexOf(this.who))); $('card' + this.focus).focus({ preventScroll: true }); },
  show(i) { this.focus = i; const w = FIELD[i], d = DRIVERS[w], q = (v, a, b) => clamp(Math.round(1 + 4 * (v - a) / (b - a)), 1, 5), bar = (n, v) => `<div class="stat"><span>${n}</span><b>${Array.from({ length: 5 }, (_, k) => `<i class="${k < v ? 'on' : ''}"></i>`).join('')}</b></div>`; FIELD.forEach((_, k) => $('card' + k).classList.toggle('look', k === i)); $('bio').style.setProperty('--c', d.color); $('bio').innerHTML = `<div class="words"><h3>${d.name.replace('&', '&amp;')} <small>in ${d.ride}</small></h3><p>${d.line}</p></div><div class="stats">${bar('Top speed', q(d.speed, 39.6, 41.6))}${bar('Pick-up', q(d.accel, 15, 23))}${bar('Corners', q(d.turn * d.grip, 10.5, 16.4))}${bar('Weight', q(d.mass, 0.75, 1.7))}</div>`; },
  go(who, i = store.get('track', 0)) {
    if (!View.on) return; this.who = who; store.set('who', who); store.set('track', i); this.track(i); Snd.init(); this.full(); Lesson.stop(); this.paused = false; Comic.clear(); Input.clear(); Hints.start(); clock.reset();
    const f = FIELD.filter((w) => w !== who).sort(() => Math.random() - 0.5); f.push(who); Race.start({ field: f, me: 3, level: store.get('lv', 0), laps: store.get('laps', 3) }); this.seat(); Hud.last = null; $('place').textContent = ''; this.open(null);
  },
  pause(on) { if (on === this.paused || (on && !this.playing())) return; this.paused = on; Input.clear(); if (on) { showFx(); this.open('pauseScreen'); if (Snd.ac) Snd.ac.suspend(); } else { this.open(null); clock.reset(); if (Snd.ac) Snd.ac.resume(); } },
  over(L) {
    const m = Race.me(), n = L.indexOf(m), old = best(), rec = m.best && (!old || m.best < old) && Race.o.laps; if (rec) store.set(BEST(Road.i), m.best); $('overTitle').textContent = ['First!', 'Second.', 'Third.', 'Last.'][n]; $('overNote').textContent = deal(SHOUTS[n < 2 ? 'pass' : 'hurt'][m.who]); $('overScreen').style.setProperty('--c', DRIVERS[m.who].color);
    $('overStats').innerHTML = L.map((c, i) => `<tr class="${c.me ? 'me' : ''}"><td>${i + 1}</td><th>${c.st.name.replace('&', '&amp;')}</th><td>${time(c.fin || Race.t * Race.laps * Road.L / Math.max(1, c.prog))}</td></tr>`).join('') + `<tr class="sum"><td colspan="3">Best lap ${m.best ? time(m.best) : '-'}${rec ? ', a record!' : ''} &nbsp; Baxfires ${m.stat.fires} &nbsp; Hits ${m.stat.hits} &nbsp; Longest jump ${m.stat.air.toFixed(1)} s</td></tr>`;
    this.dolls.forEach((d) => { d.mood = L.indexOf(d.c) < 2 ? 'cheer' : 'sulk'; }); this.star = new Doll(m.who, parked(m.id, m.who, 200)); this.star.mood = n < 2 ? 'cheer' : 'sulk'; this.open('overScreen');
  },
  options() { $('soundBtn').textContent = 'Sound: ' + (Snd.muted ? 'off' : 'on'); $('musicBtn').textContent = 'Music: ' + (Music.on ? 'on' : 'off'); for (const [row, key, d] of [['levelRow', 'lv', 0], ['lapRow', 'laps', 3]]) { const v = store.get(key, d); $(row).querySelectorAll('button').forEach((b) => b.classList.toggle('on', +b.value === v)); } }
};

// ---------- the first race explains itself ----------
const Hints = {
  left: store.get('hints', {}), now: '', age: 0, start() { this.now = ''; $('hint').classList.add('hidden'); },
  init() { Race.on('fire', (c, w) => { if (c.me && w === 2 && Race.phase === 'race' && Race.t > 0.5) this.done('slide'); }); Race.on('use', (c) => { if (c.me) this.done('item'); }); Race.on('go', () => { if (!Race.demo) this.done('grid'); }); }, done(k) { if (!Race.demo) { this.left[k] = 1; store.set('hints', this.left); } },
  draw(dt) {
    const m = Race.me(); let k = ''; if (UI.paused) return; if (UI.playing() && m && !m.fin && !Lesson.on) { if (Race.phase === 'grid') k = this.left.grid ? '' : 'grid'; else if (m.item && !this.left.item) k = 'item'; else if (Race.t > 4 && !this.left.slide) k = 'slide'; } if (k === this.now) { this.age += dt; if (k === 'slide' && this.age > 22) this.done('slide'); return; }
    this.now = k; this.age = 0; if (!k) { $('hint').classList.add('hidden'); return; } const f = Teach.slide(UI.device), i = Teach.item(UI.device); $('hint').innerHTML = { grid: `Hot start: hold ${f} when the 1 comes up.`, slide: `In a bend: steer and hold ${f}. Let go on green.`, item: `${ITEMS[m.item] ? ITEMS[m.item].name + '. ' + ITEMS[m.item].text : ''} ${i}` }[k]; $('hint').classList.remove('hidden');
  }
};

// ---------- cameras ----------
const Show = {
  yaw: 0, kick: 0, spot: null, reset() { this.spot = null; const m = Race.me(); if (m) this.yaw = m.yaw; this.pos = null; this.z = null; },
  ground: (x, y, near) => { const z = Road.ground(x, y, Road.find(x, y, near)); return z > Road.UP / 2 && !Road.inLoop(Road.mod(near)) ? z - Road.UP : z; },
  // beside the road, like somebody with a camera and no sense of danger
  tv(dt) {
    const L = Race.cars.slice().sort((a, b) => b.prog - a.prog), k = this.spot; if (!k || (k.t -= dt) < 0 || Math.hypot(...sub(Road.world(k.c.p), k.eye)) > 75) { const c = L[(Math.random() * 3) | 0]; let s = c.s + 26 + Math.random() * 12; if (Road.inLoop(Road.mod(s))) s = Road.loop.b + 24; const side = Math.random() < 0.5 ? 1 : -1, w = Road.at(s).w, p = Road.at(s, side * (w + (Road.T.walls ? -0.7 : 1.2))); this.spot = { c, t: 6.5, eye: [p.x, p.y, Math.max(p.z, this.ground(p.x, p.y, s)) + rand(1.3, 3.4)], at: Road.world(c.p).slice() }; }
    const q = this.spot; q.at = mix3(q.at, add(Road.world(q.c.p), [0, 0, 1.3]), 1 - Math.exp(-14 * dt)); const wide = innerWidth > innerHeight, d = Math.hypot(q.at[0] - q.eye[0], q.at[1] - q.eye[1]), f = clamp(1300 / Math.max(18, d * 1.4), 24, 62), t = norm(sub(q.at, q.eye)), side = [t[1], -t[0], 0]; return { eye: q.eye, at: wide ? add(q.at, side, -d * Math.tan(f * DEG / 2) * 0.42) : add(q.at, [0, 0, 1], -d * 0.1), fov: wide ? f : Math.min(80, f * 1.5) };
  },
  chase(dt) {
    const c = Race.me(), sp = Race.speed(c), up = innerHeight > innerWidth, asp = innerWidth / innerHeight, way = sp > 4 && c.tumble <= 0 ? Math.atan2(c.v[1], c.v[0]) : this.yaw, want = c.spin > 0 || c.tumble > 0 ? this.yaw : c.yaw + clamp(wrap(way - c.yaw), -0.7, 0.7) * 0.5; this.yaw += wrap(want - this.yaw) * (1 - Math.exp(-7 * dt)); this.kick = damp(this.kick, c.push > 0 && c.pushK > 1.3 || c.shine > 0 ? 1 : 0, 6, dt); this.z = this.z === null ? c.p[2] : damp(this.z, c.p[2], c.air ? 5 : 11, dt);
    const D = (up ? 11 : 9.2) + this.kick * 1.3, H = up ? 5.9 : 4.5, a = this.yaw, cs = Math.cos(a), sn = Math.sin(a), fov = up ? clamp(2 * Math.atan(Math.tan(25.5 * DEG) / asp) / DEG, 56, 84) : 54; let eye = [c.p[0] - cs * D, c.p[1] - sn * D, this.z + H], at = [c.p[0] + cs * 7, c.p[1] + sn * 7, this.z + (up ? 0.2 : 1.1)]; eye[2] = Math.max(eye[2], this.ground(eye[0], eye[1], c.s) + 1.6);
    // in the loop the whole view goes over with the car. Who asked for less motion watches from the sand
    const wind = Road.turn(c.p); if (wind) { if (View.calm) { const O = Road.loop, p = Road.world(c.p); return { eye: [O.E[0] - 34 * Math.cos(O.yaw) + 46 * Math.sin(O.yaw), O.E[1] - 34 * Math.sin(O.yaw) - 46 * Math.cos(O.yaw), 9], at: p, fov: up ? 70 : 52 }; } return { eye: at4(wind, eye), at: at4(wind, at), up: dir4(wind, [0, 0, 1]), fov: fov + this.kick * 9 }; }
    // before the start once round the car
    if (Race.phase === 'grid') { const k = 1 - easeOut(clamp((3.9 - Race.count) / 2.2, 0, 1)), b = a + 2.7 * k, R = lerp(D, 7.5, k); eye = [c.p[0] - Math.cos(b) * R, c.p[1] - Math.sin(b) * R, this.z + lerp(H, 2.4, k)]; at = mix3(at, add(c.p, [0, 0, 1.4]), k); } if (c.fin) { this.orbit = (this.orbit || 0) + dt * 0.5; const b = a + Math.PI * 0.8 * smooth(0, 2, this.orbit * 2); eye = [c.p[0] - Math.cos(b) * D, c.p[1] - Math.sin(b) * D, this.z + 3.6]; eye[2] = Math.max(eye[2], this.ground(eye[0], eye[1], c.s) + 1.4); at = add(c.p, [0, 0, 1.4]); } else this.orbit = 0; return { eye, at, fov: fov + this.kick * 9 };
  },
  // a parked car fills a panel
  card(d, asp, { color, turn = 0 }) { const p = d.c.p, a = d.c.yaw - 0.6 + turn, R = 13, h = 3.3 + (d.M.roof - 1.5), at = [p[0], p[1], h * 0.45], wide = Math.max(2 * Math.atan(2.62 / asp / R), 2 * Math.atan(1.95 / R)); return { eye: [p[0] + Math.cos(a) * R, p[1] + Math.sin(a) * R, 3.7], at, fov: wide / DEG, color: hex3(color) }; }
};
Race.on('loop', (c, on) => { if (c.me && Show.z !== null) Show.z += on ? Road.UP : -Road.UP; });
Race.on('over', (L) => { if (Race.demo) UI.demo(); else UI.over(L); }); Race.on('*', (...a) => { if (!Race.demo) Snd.handle(...a); else if (a[0] === 'start') Snd.cars(); });

// ---------- keyboard ----------
const ARROW = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };
addEventListener('keydown', (e) => { const k = e.code; if (e.ctrlKey || e.metaKey || e.altKey) return; UI.use('keys'); if (k === 'KeyM' && !e.repeat) { Snd.init(); Snd.toggle(); UI.options(); return; } if ((k === 'KeyP' || k === 'Escape') && !e.repeat) { if (UI.playing() || UI.paused) UI.pause(!UI.paused); else if (k === 'Escape') UI.back(); return; } if (!UI.playing()) { if (ARROW[k]) { e.preventDefault(); UI.move(...ARROW[k]); } return; } if (/^(Space|Arrow|Enter|Tab|Quote|Slash)/.test(k)) e.preventDefault(); if (!e.repeat) Input.down(k); });
addEventListener('keyup', (e) => { Input.keys[e.code] = false; });

// ---------- touch: the left thumb steers from wherever it lands, two buttons for the right one ----------
const zone = $('stick'), knob = $('knob'); let thumb = null;
zone.addEventListener('pointerdown', (e) => { if (thumb) return; e.preventDefault(); UI.use('touch'); try { zone.setPointerCapture(e.pointerId); } catch { /* released already */ } thumb = { id: e.pointerId, x: e.clientX, y: e.clientY }; knob.style.left = e.clientX + 'px'; knob.style.top = e.clientY + 'px'; knob.classList.add('on'); });
zone.addEventListener('pointermove', (e) => { if (!thumb || e.pointerId !== thumb.id) return; const R = 46, x = e.clientX - thumb.x, y = e.clientY - thumb.y, k = clamp(x / R, -1, 1); knob.firstElementChild.style.transform = `translate(${k * R}px,${clamp(y, 0, R)}px)`; Input.stick.x = Math.abs(k) < 0.12 ? 0 : k; Input.stick.y = -clamp(y / 70, 0, 1); if (Math.abs(x) > R * 1.5) { thumb.x += x - Math.sign(x) * R * 1.5; knob.style.left = thumb.x + 'px'; } });
for (const n of ['pointerup', 'pointercancel']) zone.addEventListener(n, (e) => { if (!thumb || e.pointerId !== thumb.id) return; thumb = null; Input.stick.x = Input.stick.y = 0; knob.classList.remove('on'); knob.firstElementChild.style.transform = ''; });
// the big button names what it wants next: slide, steer, let go
let asks = '';
function label() { const m = Race.me(); let k = ''; if (m && UI.playing() && Race.phase === 'race' && m.hold >= 0) k = m.side ? (Race.worth(m) === 2 ? 'go' : '') : m.in.fire && !m.air ? 'steer' : ''; if (k === asks) return; asks = k; const b = $('tFire'); b.classList.toggle('go', k === 'go'); b.classList.toggle('steer', k === 'steer'); b.textContent = { go: 'Let go!', steer: 'Steer!' }[k] || 'Slide'; }
// nobody looks for a button while driving: everything on the right slides, only the crate needs its own
for (const [id, k, show] of [['tFire', 'fire', 'tFire'], ['slide', 'fire', 'tFire'], ['tItem', 'item', 'tItem']]) { const b = $(id), s = $(show); b.addEventListener('pointerdown', (e) => { e.preventDefault(); UI.use('touch'); try { b.setPointerCapture(e.pointerId); } catch { /* released already */ } s.classList.add('down'); Input.stick[k] = true; Input.tap[k] = true; }); for (const n of ['pointerup', 'pointercancel']) b.addEventListener(n, () => { s.classList.remove('down'); Input.stick[k] = false; }); }
$('tPause').addEventListener('click', () => UI.pause(true)); document.body.classList.toggle('touch', UI.touch); if (UI.touch) UI.device = 'touch'; document.body.dataset.device = UI.device; document.addEventListener('contextmenu', (e) => { if (UI.playing()) e.preventDefault(); });

// ---------- buttons ----------
const click = (id, f) => $(id).addEventListener('click', f); document.addEventListener('click', (e) => { if (e.target.closest('button') && !UI.paused) { Snd.init(); Snd.ui(); } });
click('raceBtn', () => UI.choose()); click('learnBtn', () => UI.learn()); click('teachSkip', () => UI.menu()); click('licRace', () => UI.choose()); click('licAgain', () => UI.learn()); click('licMenu', () => UI.menu()); click('pickBack', () => UI.back()); click('resumeBtn', () => UI.pause(false)); click('quitBtn', () => UI.menu()); click('nextBtn', () => UI.go(UI.who)); click('otherBtn', () => UI.choose()); click('overMenuBtn', () => UI.menu()); click('againBtn', () => (Lesson.on ? UI.learn() : UI.go(UI.who)));
click('soundBtn', () => { Snd.init(); Snd.toggle(); if (UI.paused && Snd.ac) Snd.ac.suspend(); UI.options(); }); click('musicBtn', () => { Music.toggle(); UI.options(); });
FIELD.forEach((w, i) => { const c = $('card' + i); c.querySelector('.name').textContent = DRIVERS[w].name; c.style.setProperty('--c', DRIVERS[w].color); c.addEventListener('click', () => { if (UI.device === 'touch' && UI.focus !== i) { UI.show(i); return; } UI.who = w; UI.where(); }); c.addEventListener('focus', () => { if (UI.device !== 'touch') UI.show(i); }); c.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') UI.show(i); }); c.addEventListener('pointerdown', (e) => { UI.use(e.pointerType === 'touch' ? 'touch' : 'keys'); }); }); click('goBtn', () => { UI.who = FIELD[UI.focus]; UI.where(); }); click('trackBack', () => UI.back()); click('trackGo', () => UI.go(UI.who, UI.spot));
TRACKS.forEach((T, i) => { const c = $('track' + i); c.querySelector('.name').textContent = T.name; c.addEventListener('click', () => { if (UI.device === 'touch' && UI.spot !== i) { UI.place(i); return; } UI.go(UI.who, i); }); c.addEventListener('focus', () => { if (UI.device !== 'touch') UI.place(i); }); c.addEventListener('pointerenter', (e) => { if (e.pointerType === 'mouse') UI.place(i); }); c.addEventListener('pointerdown', (e) => { UI.use(e.pointerType === 'touch' ? 'touch' : 'keys'); }); });
for (const [row, key] of [['levelRow', 'lv'], ['lapRow', 'laps']]) $(row).addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { store.set(key, +b.value); UI.options(); } });
const fxShow = Forge.control($('fxBtn'), $('fxNote')), fxNote = () => { $('fxNote').textContent = 'Effects apply at the next start. Off: lowest quality.'; }, showFx = () => { fxShow(); fxNote(); }; $('fxBtn').addEventListener('click', fxNote);
addEventListener('blur', () => UI.pause(true)); document.addEventListener('visibilitychange', () => { if (document.hidden) UI.pause(true); }); addEventListener('resize', () => { if (View.on) View.size(); Comic.size(); UI.dirty = true; }); for (const n of ['pointerdown', 'keydown']) addEventListener(n, () => { if (!UI.paused) Snd.init(); }, { once: true });

// ---------- loop ----------
let lastT = 0, eyeAt = null;
// the state between two ticks, for displays faster than the rules
const between = { list: [], keep() { this.list = Race.cars.map((c) => [c, c.p.slice(), c.yaw]); }, in(k) { this.real = []; if (k >= 1) return; for (const [c, p, y] of this.list) { if (Math.hypot(c.p[0] - p[0], c.p[1] - p[1]) > 3 || Math.abs(c.p[2] - p[2]) > 90) continue; this.real.push([c, c.p, c.yaw]); c.p = c.p.map((v, i) => lerp(p[i], v, k)); c.yaw = y + wrap(c.yaw - y) * k; } }, out() { for (const [c, p, y] of this.real) { c.p = p; c.yaw = y; } } };
function picture(dt) {
  let cam = null, panels = [], dolls = UI.dolls; View.bare = false; const panel = (id, d, o) => { const r = $(id).getBoundingClientRect(); return r.width < 30 ? null : { rect: [r.left / innerWidth, r.top / innerHeight, r.width / innerWidth, r.height / innerHeight], poly: [0, 0.07, 0.93, 1], edge: 7, dolls: [d], cam: Show.card(d, r.width / r.height, o) }; };
  if (UI.screen === 'pickScreen') { View.bare = true; UI.gallery.forEach((d, i) => { const on = i === UI.focus; d.mood = on ? 'cheer' : ''; d.c.steer = on ? Math.sin(View.t * 2) * 0.7 : 0; d.turn = on ? undefined : -0.5; d.update(dt, true); }); panels = UI.gallery.map((d, i) => panel('art' + i, d, { color: PAPER[d.who], turn: i === UI.focus ? Math.sin(View.t * 0.8) * 0.35 : 0 })).filter(Boolean); View.render(dt, { panels }); }
  else if (UI.screen === 'trackScreen') { View.bare = true; View.render(dt, { panels }); }
  else { between.in(Lesson.scale() < 1 ? Lesson.acc : clock.alpha); for (const d of dolls) d.update(dt); if (dt > 0) Fx.step(dt); const m = Race.me(); cam = Race.demo ? Show.tv(dt) : Show.chase(dt); const at = m && !Race.demo ? add(Road.world(m.p), [Math.cos(Show.yaw) * 20, Math.sin(Show.yaw) * 20, 0]) : cam.at; if (UI.screen === 'overScreen' && UI.star) { UI.star.update(dt, true); const p = panel('overArt', UI.star, { color: PAPER[UI.star.who], turn: Math.sin(View.t * 0.7) * 0.4 }); if (p) panels = [p]; } eyeAt = cam; View.render(dt, { cam, dolls, panels, at }); between.out(); }
  Comic.panels = panels; Comic.draw(dt); Hud.draw(); Hints.draw(dt); label();
}
function frame(now) {
  requestAnimationFrame(frame); const ms = lastT ? now - lastT : 16.7, dt = Math.min(0.1, ms / 1000); lastT = now; if (!View.on) return; Input.poll(); if (UI.paused) { if (UI.dirty) { UI.dirty = false; picture(0); } return; } UI.dirty = false; View.tune(ms); let n = clock.advance(ms); const k = Lesson.scale(); if (k < 1) { Lesson.acc += n * k; n = Math.floor(Lesson.acc); Lesson.acc -= n; } else Lesson.acc = 0; if (UI.playing()) Lesson.step(dt); if (UI.screen !== 'pickScreen') for (; n > 0; n--) { between.keep(); Input.feed(); Race.tick(); } Snd.step(dt, eyeAt); picture(dt);
}
function fail() { for (const id of ['raceBtn', 'learnBtn', 'wait']) $(id).classList.add('hidden'); $('noGl').textContent = View.why + ' BAXDrive needs it.'; $('noGl').classList.remove('hidden'); UI.paused = false; Race.phase = 'menu'; UI.open('menuScreen'); }
// signs and number plates are lettered, so the fonts come first - but nobody waits long for them
const fonts = document.fonts ? Promise.race([Promise.all([document.fonts.load('40px Bangers'), document.fonts.load('700 20px "Comic Neue"')]), new Promise((r) => setTimeout(r, 1500))]).catch(() => {}) : Promise.resolve();
Road.use(clamp(store.get('track', 0) | 0, 0, TRACKS.length - 1)); Props.build(); UI.options(); UI.controls(); UI.first(); UI.open('menuScreen');
fonts.then(() => new Promise((r) => setTimeout(r, 30))).then(() => { Comic.init(); View.onstop = fail; if (!View.init($('game'))) { fail(); return; } Fx.init(); Hints.init(); Lesson.init(); Hud.init(); document.body.classList.add('ready'); UI.menu(); requestAnimationFrame(frame); });
// for the checks in tools/collection-tests
window.__baxdrive = { Race, View, UI, Comic, Hud, Hints, Lesson, Input, Snd, Music, Show, Doll, Road, Props, Brain, TRACKS, DRIVERS, FIELD, ITEMS, LEVELS, FIRE, picture, store };
