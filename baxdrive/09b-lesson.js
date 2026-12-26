'use strict';
// ============================================================
// BAXDrive - the driving lesson: alone on the road, one thing at a time. A step ends when it has
// been done, never by itself. The control it is about pulses, the others step back, and the
// moment to let go comes in slow motion.
// ============================================================
// what each control looks like and what to do with it, for keys, a gamepad and a thumb
const Teach = {
  key: (...k) => k.map((q) => `<span class="key">${q}</span>`).join(''),
  steer: (d) => (d === 'touch' ? '<i class="t-pad"><b></b></i>' : d === 'pad' ? Teach.key('Stick') : Teach.key('A', 'D')), slide: (d) => (d === 'touch' ? '<i class="t-btn">Slide</i>' : Teach.key(d === 'pad' ? 'A' : 'Space')), item: (d) => (d === 'touch' ? '<i class="t-btn t-item"></i>' : Teach.key(d === 'pad' ? 'B' : 'E')), brake: (d) => (d === 'touch' ? '<i class="t-pad t-down"><b></b></i>' : Teach.key(d === 'pad' ? 'LT' : 'S')),
  // everything on one page: menu, pause, end of the lesson
  table(d) { const r = (c, n, t) => `<div class="ctl"><span class="c">${c}</span><b>${n}</b><span>${t}</span></div>`; return r(this.steer(d), 'Steer', d === 'touch' ? 'left thumb, sideways' : 'or the arrow keys') + r(this.slide(d), 'Slide', 'steer and hold, let go on green: boost') + r(this.slide(d), 'Hop', 'tap it: over puddles') + r(this.item(d), 'Crate', 'use what was inside') + r(this.brake(d), 'Brake', d === 'touch' ? 'pull the thumb down' : 'the gas is always on'); }
};
const STEPS = [
  { id: 'steer', on: 'steer', title: 'Steer', text: (d) => (d === 'touch' ? 'Put the left thumb down and pull it left, then right. The gas is always on.' : 'Left and right, once each. The gas is always on.') },
  { id: 'hop', on: 'slide', how: 'tap', title: 'Hop', text: () => 'Tap it. That gets you over puddles.' },
  { id: 'slide', on: 'slide', both: true, how: 'hold', title: 'Slide', text: () => 'Both at once: steer to one side and hold the button. A ring fills up round the car.' },
  { id: 'now', on: 'slide', both: true, how: 'let', title: 'Let go on green', text: () => 'Slide again, and let go when the ring is green. That is a baxfire: a big push.' },
  { id: 'crate', on: 'steer', title: 'Get a crate', text: () => 'Drive through one of the crates with the X.' },
  { id: 'use', on: 'item', how: 'tap', title: 'Use it', text: () => 'Moonshine goes into the tank. Fast, but hardly straight.' }
];
const Lesson = {
  on: false, i: 0, wait: 0, acc: 0, note: '', left: 0, right: 0,
  init() {
    const me = (c) => this.on && c.me; Race.on('hop', (c) => { if (me(c)) this.did('hop'); }); Race.on('item', (c) => { if (me(c)) this.did('crate'); }); Race.on('use', (c) => { if (me(c)) this.did('use'); });
    Race.on('fire', (c, w) => { if (!me(c)) return; if (w === 2) this.did('now'); else this.say('Too early. Wait until the ring is green.'); }); Race.on('misfire', (c) => { if (me(c)) this.say('Too long, so it bangs. Let go a little sooner.'); });
  },
  start() { this.on = true; this.i = 0; this.wait = 0; this.acc = 0; this.left = this.right = 0; this.note = ''; Race.start({ field: [UI.who], me: 0, level: 0, laps: 99, lesson: true }); Race.phase = 'race'; Race.me().pace = 0.6; document.body.classList.add('lesson'); this.show(); },
  stop() { this.on = false; document.body.classList.remove('lesson'); delete document.body.dataset.teach; document.body.classList.remove('teach-both'); $('teach').classList.add('hidden'); },
  now() { return STEPS[this.i]; }, did(id) { if (this.on && !this.wait && this.now() && this.now().id === id) { this.wait = 1.1; $('teach').classList.add('done'); $('teachText').textContent = pick(['Yes!', 'That is it!', 'Like that!', 'Good!']); Snd.shot({ t: ['triangle', 660, 990], v: 0.25, l: 0.18 }); } }, say(t) { if (this.now() && this.now().id === 'now' && !this.wait) { $('teachText').textContent = t; $('teach').classList.remove('nudge'); void $('teach').offsetWidth; $('teach').classList.add('nudge'); } },
  show() { const s = this.now(), d = UI.device, T = $('teach'); this.dev = d; document.body.dataset.teach = s.on; T.className = 'cx ' + (s.how ? 'do-' + s.how : 'do-steer'); $('teachPic').innerHTML = (s.both ? Teach.steer(d) : '') + Teach[s.on](d); $('teachPic').classList.toggle('both', !!s.both); document.body.classList.toggle('teach-both', !!s.both); $('teachTitle').textContent = s.title; $('teachText').textContent = s.text(d); $('teachDots').innerHTML = STEPS.map((_, i) => `<i class="${i < this.i ? 'on' : i === this.i ? 'at' : ''}"></i>`).join(''); },
  step(dt) {
    if (!this.on) return; const c = Race.me(), s = this.now(); if (!s) return; if (this.dev !== UI.device && !this.wait) this.show(); if (this.wait > 0) { if ((this.wait -= dt) <= 0) { this.wait = 0; this.i++; if (this.i >= STEPS.length) { store.set('licence', 1); this.stop(); UI.licence(); return; } c.pace = [0.6, 0.7, 0.72, 0.76, 0.76, 0.9][this.i]; this.show(); } return; }
    if (s.id === 'steer') { if (Input.raw < -0.3) this.left += dt; if (Input.raw > 0.3) this.right += dt; if (this.left > 0.25 && this.right > 0.25) this.did('steer'); } if (s.id === 'slide' && c.side && c.hold > FIRE.some) this.did('slide'); if (s.id === 'crate' && c.item) this.did('crate');
  },
  // the share of normal time: slow round the moment to let go
  scale() { const c = this.on && Race.me(); return c && c.side && this.now() && this.now().id === 'now' && !this.wait && c.hold > FIRE.ready - 0.3 ? 0.32 : 1; }
};
