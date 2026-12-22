'use strict';
// ============================================================
// WARHEAD - input, menus and the main loop
// ============================================================
const UI = {
  touch: window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window,
  paused: false, launchHeld: false, actionHeld: false,
  menu: document.getElementById('menuScreen'),
  pause: document.getElementById('pauseScreen'),
  showMenu() {
    this.menu.classList.remove('hidden');
    document.getElementById('hiScores').innerHTML = '<b>High scores</b>' + game.hiscores
      .map(([n, s], i) => `<div><i>${i + 1}</i>${n.replace(/[<>&]/g, '')}<span>${fmt(s)}</span></div>`).join('');
  },
  hideMenu() { this.menu.classList.add('hidden'); },
  setPaused(p) {
    if (game.state !== 'play' && game.state !== 'bonus') p = false;
    this.paused = p;
    if (p) showFx();
    else if (this.pause.contains(document.activeElement)) document.activeElement.blur();
    this.pause.classList.toggle('hidden', !p);
    this.helpView(false);
    if (Snd.ac) { if (p) Snd.ac.suspend(); else Snd.ac.resume(); }
  },
  // the controls list from the pause menu
  helpView(on) {
    document.getElementById('pauseMenu').classList.toggle('hidden', on);
    document.getElementById('pauseHelp').classList.toggle('hidden', !on);
  }
};
if (UI.touch) {
  document.getElementById('kbControls').classList.add('hidden');
  document.getElementById('touchControls').classList.remove('hidden');
  document.getElementById('pauseKb').classList.add('hidden');
  document.getElementById('pauseTouch').classList.remove('hidden');
}
document.getElementById('helpBtn').addEventListener('click', () => UI.helpView(true));
document.getElementById('helpBackBtn').addEventListener('click', () => UI.helpView(false));
Snd.muted = store.get('muted', false);

// ---------- flipper and action controls (shared by keys and touch) ----------
function flipper(side, down) {
  const f = FL[side];
  if (game.state === 'over' && game.entry) { if (down) entryInput(side === 0 ? -1 : 1); return; }
  if (f.held === down) return;
  f.held = down;
  if (f.dead) return;
  if (down) { Snd.play('flip', f.x); laneChange(side === 0 ? -1 : 1); }
  else Snd.play('flipDown', f.x);
}
function actionDown() {
  Snd.init();
  if (game.state === 'over' && game.entry) { entryInput(0); return; }
  if (game.state !== 'play') return;
  if (game.cannon.state === 'aim') { fireCannon(); return; }
  if (plungerBall()) { UI.actionHeld = true; return; }
  doNudge(0, -1);
}
function actionUp() {
  if (!UI.actionHeld) return;
  UI.actionHeld = false;
  const p = T.plunger;
  if (firePlunger(p.pull)) Snd.play('plunge', 524, 0.4 + p.pull * 0.6);
  p.pull = 0;
}
function doNudge(dx, dy) {
  if (game.state !== 'play') return;
  nudge(dx * 220 + rand(-60, 60), dy * 260);
  Snd.play('nudge');
  onNudge();
}

// ---------- keyboard ----------
const LEFT_KEYS = ['ShiftLeft', 'KeyZ', 'ArrowLeft', 'KeyA'];
const RIGHT_KEYS = ['ShiftRight', 'Slash', 'ArrowRight', 'KeyL'];
const ACTION_KEYS = ['Space', 'Enter', 'ArrowDown', 'NumpadEnter'];
window.addEventListener('keydown', (e) => {
  const k = e.code;
  // on a focused button or link of a menu the browser does the work: one press, one action
  const control = (UI.paused || !UI.menu.classList.contains('hidden')) && e.target.closest?.('button, a');
  if (!control && ['Space', 'ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Slash'].includes(k)) e.preventDefault();
  if (k === 'KeyM' && !e.repeat) { Snd.init(); Snd.toggleMute(); return; }
  if ((k === 'KeyP' || k === 'Escape') && !e.repeat) { UI.setPaused(!UI.paused); return; }
  if (UI.paused) return;
  if (!UI.menu.classList.contains('hidden')) {
    if ((k === 'Space' || k === 'Enter') && !e.repeat && !control) beginGame();
    return;
  }
  if (e.repeat) return;
  if (LEFT_KEYS.includes(k)) flipper(0, true);
  else if (RIGHT_KEYS.includes(k)) flipper(1, true);
  else if (ACTION_KEYS.includes(k)) actionDown();
  else if (k === 'ArrowUp' || k === 'KeyW') doNudge(0, -1);
});
window.addEventListener('keyup', (e) => {
  const k = e.code;
  if (LEFT_KEYS.includes(k)) flipper(0, false);
  else if (RIGHT_KEYS.includes(k)) flipper(1, false);
  else if (ACTION_KEYS.includes(k)) actionUp();
});
window.addEventListener('blur', () => { flipper(0, false); flipper(1, false); if (game.state === 'play') UI.setPaused(true); });
document.addEventListener('visibilitychange', () => { if (document.hidden && game.state === 'play') UI.setPaused(true); });

// ---------- touch ----------
const touches = new Map();   // id -> { role, x0, y0, t0 }
function touchRole(x, y) {
  const L = view.launch, pb = view.pauseBtn, P2 = view.pads;
  if (UI.touch && game.state === 'play' && Math.hypot(x - pb.x, y - pb.y) < pb.r * 1.5) return 'pause';
  const naming = UI.touch && game.state === 'over' && game.entry;   // initials: the launch button confirms a letter
  if (P2) {
    const r = P2.launch;
    if ((game.state === 'play' || naming) && x >= r.x && x <= r.x + r.w && y >= r.y - 10) return 'launch';
  } else if ((naming || (game.state === 'play' && (plungerBall() || game.cannon.state === 'aim'))) && Math.hypot(x - L.x, y - L.y) < L.r * 1.25) {
    // the round button sits where the right thumb rests: it only takes the
    // touch while there is something to launch, otherwise that's a flip
    return 'launch';
  }
  return x < view.W / 2 ? 'left' : 'right';
}
canvas.addEventListener('touchstart', (e) => {
  e.preventDefault();
  Snd.init();
  for (const t of e.changedTouches) {
    const role = touchRole(t.clientX, t.clientY);
    touches.set(t.identifier, { role, x0: t.clientX, y0: t.clientY, t0: performance.now() });
    if (role === 'pause') { UI.setPaused(true); continue; }
    if (role === 'launch') { UI.launchHeld = true; actionDown(); }
    else flipper(role === 'left' ? 0 : 1, true);
  }
}, { passive: false });
canvas.addEventListener('touchmove', (e) => {
  e.preventDefault();
  if (e.touches.length < 2) return;
  // two fingers sliding up together: nudge
  let dy = 0;
  for (const t of e.touches) { const s = touches.get(t.identifier); if (s) dy += t.clientY - s.y0; }
  if (dy / e.touches.length < -50) {
    for (const t of e.touches) { const s = touches.get(t.identifier); if (s) s.y0 = t.clientY; }
    doNudge(0, -1);
  }
}, { passive: false });
const touchEnd = (e) => {
  e.preventDefault();
  for (const t of e.changedTouches) {
    const s = touches.get(t.identifier);
    touches.delete(t.identifier);
    if (!s) continue;
    if (s.role === 'pause') continue;
    if (s.role === 'launch') { UI.launchHeld = false; actionUp(); }
    else {
      const side = s.role === 'left' ? 0 : 1;
      const still = [...touches.values()].some(o => o.role === s.role);
      if (!still) flipper(side, false);
    }
  }
};
canvas.addEventListener('touchend', touchEnd, { passive: false });
canvas.addEventListener('touchcancel', touchEnd, { passive: false });
// mouse: click the table halves (handy for testing without a keyboard focus)
canvas.addEventListener('mousedown', (e) => {
  if (UI.touch) return;
  Snd.init();
  const role = touchRole(e.clientX, e.clientY);
  if (role === 'pause') return;
  if (role === 'launch') { actionDown(); UI.mouseRole = role; return; }
  flipper(role === 'left' ? 0 : 1, true); UI.mouseRole = role;
});
window.addEventListener('mouseup', () => {
  if (!UI.mouseRole) return;
  if (UI.mouseRole === 'launch') actionUp(); else flipper(UI.mouseRole === 'left' ? 0 : 1, false);
  UI.mouseRole = null;
});

// ---------- menus ----------
function beginGame() {
  if (UI.menu.classList.contains('hidden')) return;   // Space on a focused button would start twice
  startDrawing();   // started before the typefaces arrived: draw now
  UI.hideMenu();
  if (GLT.on) { view.fly = matchMedia('(prefers-reduced-motion: reduce)').matches ? 0 : 1; canvas.style.opacity = view.fly ? 0 : ''; layout(); }
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  // phones: full screen hides the browser bars (where the browser allows it)
  const de = document.documentElement;
  if (UI.touch && de.requestFullscreen && !document.fullscreenElement) de.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
  startGame();
}
document.getElementById('startBtn').addEventListener('click', beginGame);

// Music on/off from the pause menu (remembered between sessions)
const MusicToggle = {
  on: (() => { try { return localStorage.getItem('warhead_music') !== '0'; } catch { return true; } })(),
  apply() { if (Snd.music) Snd.music.gain.setTargetAtTime(this.on ? 0.34 : 0, Snd.ac.currentTime, 0.05); this.label(); },
  label() { const b = document.getElementById('musicToggleBtn'); if (b) b.textContent = this.on ? 'Music: on' : 'Music: off'; },
  toggle() { this.on = !this.on; try { localStorage.setItem('warhead_music', this.on ? '1' : '0'); } catch { /* private mode */ } this.apply(); }
};
document.getElementById('musicToggleBtn').addEventListener('click', () => MusicToggle.toggle());
MusicToggle.label();
const showFx = window.Forge ? Forge.control(document.getElementById('fxBtn'), document.getElementById('fxNote')) : () => {};
document.getElementById('resumeBtn').addEventListener('click', () => UI.setPaused(false));
document.getElementById('quitBtn').addEventListener('click', () => {
  UI.setPaused(false);
  game.state = 'attract'; game.timers = []; balls.length = 0;
  Music.setMood('attract');
  DMD.flushCallouts();
  UI.showMenu();
  if (GLT.on) { canvas.style.opacity = ''; view.fly = 0; layout(); }
});

// ---------- loop ----------
let lastT = 0, acc = 0;
function tick() {
  const p = T.plunger;
  if (UI.actionHeld && plungerBall()) { p.pull = Math.min(1, p.pull + TICK / 0.9); if (game.t % 6 === 0) Snd.play('plungerPull'); }
  physicsStep();
  rulesStep();
  FX.update();
  DMD.update();
  // table shake from nudges and big hits
  phys.shake *= 0.86;
  phys.shakeX = (Math.random() - 0.5) * phys.shake * 9;
  phys.shakeY = (Math.random() - 0.5) * phys.shake * 9;
  let roll = 0;
  for (const b of balls) if (b.mode === 'play' || b.mode === 'rail') roll = Math.max(roll, Math.hypot(b.vx, b.vy) * (b.mode === 'rail' ? 1.3 : 1));
  Snd.setRoll(roll);
}
const clock = window.Forge && Forge.ticker ? Forge.ticker(60, 5) : null;
let still = false, drawing = false;
function startDrawing() {
  if (drawing) return;
  drawing = true;
  layout();
  requestAnimationFrame(frame);
}
function frame(now) {
  requestAnimationFrame(frame);
  if (GLT.on && GLT.skip()) return;   // half pace on a fast display, see Forge.ladder
  const ms = lastT ? now - lastT : 1000 / 60;
  lastT = now;
  if (GLT.on) GLT.tune(ms);
  else {
    // can't hold the frame rate: step the quality down (07-render.js)
    const dt = ms / 1000;
    if (dt < 0.5) QUAL.ema += (dt - QUAL.ema) * 0.05;
    if (QUAL.settle > 0 || QUAL.locked) { if (QUAL.settle > 0) QUAL.settle--; }
    else if (dt > 1 / 45 && dt < 0.5) { if (++QUAL.slow > 120) qualityDown(); }
    else QUAL.slow = Math.max(0, QUAL.slow - 1);
  }
  let alpha = 1;
  if (!UI.paused) {
    still = false;
    if (clock) { const n = clock.advance(ms); for (let i = 0; i < n; i++) { GLT.snap(); tick(); } alpha = clock.alpha; }
    else { acc += Math.min(0.1, ms / 1000); let n = 0; while (acc >= TICK && n < 5) { tick(); acc -= TICK; n++; } if (n >= 5) acc = 0; }
  } else if (still && GLT.on) return;   // a paused table does not change: leave the GPU alone
  else still = true;
  render(Math.min(0.1, ms / 1000), alpha);
}

DMD.init();
window.addEventListener('resize', () => { still = false; if (drawing) layout(); });
GLT.init(canvas);
GLT.onstop = () => { canvas.style.opacity = ''; view.fly = 0; view.menu = false; if (drawing) layout(); };
UI.showMenu();
Art.load(() => { if (drawing && !GLT.on) layout(); });
// The table and the panels print text into cached pictures, so the first one
// waits for the two typefaces - but never longer than 1.5 s.
const faces = document.fonts && document.fonts.load ? Promise.all(['600 16px "Barlow Condensed"', '700 16px "Barlow Condensed"', '400 16px Barlow', '600 16px Barlow'].map(f => document.fonts.load(f)))
  .then(() => { GLT.font = 'f'; if (drawing) layout(); }, () => {}) : null;   // late after all: paint once more
Promise.race([faces, new Promise((done) => setTimeout(done, 1500))]).then(startDrawing);
// test hook for automated checks
window.__warhead = { GLT, view, Panels, game, balls, FL, T, startGame, serveBall, firePlunger, fireCannon, Rules, phys, DMD, tick, UI, FX, LIGHT, QUAL, addScore };
