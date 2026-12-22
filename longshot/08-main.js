'use strict';
// ============================================================
// LONGSHOT - input, menus, main loop
// ============================================================
const $ = (id) => document.getElementById(id);
const UI = {
  touch: matchMedia('(pointer: coarse)').matches, paused: false, sens: store.get('sens', 1), keys: {},
  screens: ['menuScreen', 'pauseScreen', 'overScreen'],
  open(id) {
    for (const s of this.screens) { const on = s === id; $(s).classList.toggle('hidden', !on); $(s).inert = !on; }
    document.body.classList.toggle('playing', !id); if (id && document.pointerLockElement) document.exitPointerLock();
    if (!id && document.activeElement) document.activeElement.blur();
    if (id === 'menuScreen') $('best').textContent = Game.best ? 'Best score ' + fmt(Game.best) : '';
  },
  lock() { if (this.touch) return; try { const p = $('game').requestPointerLock(); if (p && p.catch) p.catch(() => {}); } catch { /* the mouse still works without the lock */ } },
  begin() {
    if (!View.on) return; Snd.init(); const de = document.documentElement; if (this.touch && de.requestFullscreen && !document.fullscreenElement) de.requestFullscreen({ navigationUI: 'hide' }).catch(() => {});
    this.paused = false; this.release(); this.open(null); this.lock(); clock.reset(); Game.start(); Hud.say('Longshot', this.touch ? 'Find the glowing eyes, then raise the scope' : 'Find the glowing eyes, then right click for the scope', 3200);
  },
  pause(on) {
    if (Game.state !== 'play' || on === this.paused) return; this.paused = on; this.release();
    if (on) { showFx(); this.helpView(false); $('hintBtn').textContent = 'Show hints again'; this.open('pauseScreen'); if (Snd.ac) Snd.ac.suspend(); $('resumeBtn').focus({ preventScroll: true }); } else { this.open(null); this.lock(); clock.reset(); if (Snd.ac) Snd.ac.resume(); }
  },
  // the controls list from the pause menu (keyboard or touch, by the CSS class on <body>)
  helpView(on) { $('pauseMenu').classList.toggle('hidden', on); $('pauseHelp').classList.toggle('hidden', !on); },
  quit() { this.paused = false; if (Snd.ac) Snd.ac.resume(); Game.menu(); this.open('menuScreen'); $('startBtn').focus({ preventScroll: true }); },
  release() { this.keys = {}; Game.holding = false; Game.firing = false; Gear.plot(false); Game.setDuck(false); },
  over() {
    const G = Game; $('overTitle').innerHTML = 'Over<em>run</em>'; $('overNote').textContent = G.record ? 'New best score.' : 'Best score ' + fmt(G.best) + '.';
    const rows = [['Score', fmt(G.score)], ['Wave', G.wave], ['Kills', G.kills], ['Head shots', G.heads], ['Hits per shot', G.shots ? Math.round(G.hits / G.shots * 100) + ' %' : '-'], ['Longest kill', G.longest ? Math.round(G.longest) + ' m' : '-']];
    $('overStats').innerHTML = rows.map(([a, b]) => `<div class="row"><span>${a}</span><span>${b}</span></div>`).join('');
    setTimeout(() => { if (Game.state === 'over') { this.open('overScreen'); $('againBtn').focus({ preventScroll: true }); } }, 1400);
  }
};
const clock = Forge.ticker(60, 5);
const playing = () => Game.state === 'play' && !UI.paused;

// ---------- mouse ----------
const cv = $('game'); let rightAt = 0;
addEventListener('mousemove', (e) => { if (!playing() || UI.touch) return; const k = View.perPixel() * UI.sens * (Game.aimed() ? 0.6 : 0.85); Game.turnBy(e.movementX * k, -e.movementY * k); });
cv.addEventListener('mousedown', (e) => {
  if (!playing() || UI.touch) return; if (!document.pointerLockElement) UI.lock();
  if (e.button === 0) { if (Gear.plotting) Gear.release(); else Game.press(); } if (e.button === 2) { rightAt = Game.want ? 0 : e.timeStamp; Game.setScope(!Game.want); }
});
// a short right click switches the scope, a long one holds it
addEventListener('mouseup', (e) => { if (e.button === 0) Game.firing = false; if (e.button === 2 && rightAt && e.timeStamp - rightAt > 350) Game.setScope(false); if (e.button === 2) rightAt = 0; });
addEventListener('contextmenu', (e) => { if (playing()) e.preventDefault(); });
addEventListener('wheel', (e) => { if (playing()) { if (Game.want) Game.setZoom(Game.zoom + (e.deltaY < 0 ? 1 : -1)); else if (e.deltaY < 0) Game.setScope(true); } }, { passive: true });
document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && playing()) UI.pause(true); });

// ---------- keyboard ----------
const HOLD = ['Space', 'ShiftLeft', 'ShiftRight'], DUCK = ['KeyS', 'KeyC'];
addEventListener('keydown', (e) => {
  const k = e.code; if (e.ctrlKey || e.metaKey || e.altKey) return;
  if (k === 'KeyM' && !e.repeat) { Snd.init(); Snd.toggle(); label(); return; }
  if ((k === 'KeyP' || k === 'Escape') && !e.repeat && Game.state === 'play') { UI.pause(!UI.paused); return; }
  if (!playing()) return;
  if (/^(Space|Arrow|Enter|Tab)/.test(k)) e.preventDefault(); UI.keys[k] = true; if (e.repeat) return;
  if (HOLD.includes(k)) Game.holding = true; else if (DUCK.includes(k)) Game.setDuck(true); else if (k === 'KeyF') Game.setScope(!Game.want); else if (k === 'Enter') Game.press(); else if (/^Digit[1-3]$/.test(k)) Game.setArm(+k[5] - 1); else if (k === 'KeyG') Gear.plot(true); else if (k === 'KeyR') Game.startReload(); else if (k === 'KeyE') Game.setZoom(Game.zoom + 1); else if (k === 'KeyQ') Game.setZoom(Game.zoom - 1);
});
addEventListener('keyup', (e) => { UI.keys[e.code] = false; if (HOLD.includes(e.code)) Game.holding = false; if (e.code === 'Enter') Game.firing = false; if (e.code === 'KeyG' && playing()) Gear.release(); if (DUCK.includes(e.code)) Game.setDuck(false); });
function arrows(dt) {
  const K = UI.keys, x = (K.ArrowRight ? 1 : 0) - (K.ArrowLeft ? 1 : 0), y = (K.ArrowUp ? 1 : 0) - (K.ArrowDown ? 1 : 0); UI.ramp = x || y ? Math.min(1, (UI.ramp || 0.12) + dt * 1.3) : 0;
  if (x || y) { const v = View.perPixel() * innerHeight * 0.75 * UI.ramp * dt; Game.turnBy(x * v, y * v); }
}

// ---------- touch: drag to aim, buttons for the rest ----------
let finger = null;
cv.addEventListener('touchstart', (e) => { e.preventDefault(); if (!playing() || finger) return; const t = e.changedTouches[0]; finger = { id: t.identifier, x: t.clientX, y: t.clientY }; }, { passive: false });
cv.addEventListener('touchmove', (e) => { e.preventDefault(); for (const t of e.changedTouches) if (finger && t.identifier === finger.id) { if (playing()) { const k = View.perPixel() * UI.sens * 1.15; Game.turnBy((t.clientX - finger.x) * k, -(t.clientY - finger.y) * k); } finger.x = t.clientX; finger.y = t.clientY; } }, { passive: false });
for (const n of ['touchend', 'touchcancel']) cv.addEventListener(n, (e) => { for (const t of e.changedTouches) if (finger && t.identifier === finger.id) finger = null; });
function pad(id, down, up) { const b = $(id); b.addEventListener('pointerdown', (e) => { e.preventDefault(); try { b.setPointerCapture(e.pointerId); } catch { /* released already */ } b.classList.add('down'); if (playing()) down(); }); for (const n of ['pointerup', 'pointercancel']) b.addEventListener(n, () => { b.classList.remove('down'); if (up) up(); }); }
pad('tFire', () => Game.press(), () => { Game.firing = false; }); pad('tScope', () => Game.setScope(!Game.want)); pad('tDuck', () => Game.setDuck(true), () => Game.setDuck(false)); pad('tBreath', () => { Game.holding = true; }, () => { Game.holding = false; });
pad('tZoom', () => { if (!Game.gunner) Game.setZoom((Game.zoom + 1) % Game.arm.zooms.length); }); pad('tArm', () => Game.setArm((ARMS.indexOf(Game.arm) + 1) % ARMS.length)); pad('tBarrel', () => Gear.plot(true), () => { if (playing()) Gear.release(); }); pad('tReload', () => Game.startReload()); pad('tPause', () => UI.pause(true));
document.body.classList.toggle('touch', UI.touch);

// ---------- menus ----------
const SENS = [[0.6, 'slow'], [1, 'normal'], [1.6, 'fast']];
function label() { $('soundBtn').textContent = 'Sound: ' + (Snd.muted ? 'off' : 'on'); $('musicBtn').textContent = 'Music: ' + (Music.on ? 'on' : 'off'); $('songBtn').textContent = 'Song: ' + Music.title(); $('sensBtn').textContent = 'Aiming: ' + (SENS.find((s) => s[0] === UI.sens) || SENS[1])[1]; }
$('startBtn').addEventListener('click', () => UI.begin()); $('againBtn').addEventListener('click', () => UI.begin()); $('overMenuBtn').addEventListener('click', () => UI.quit());
$('resumeBtn').addEventListener('click', () => UI.pause(false)); $('quitBtn').addEventListener('click', () => UI.quit());
$('musicBtn').addEventListener('click', () => { Music.toggle(); label(); }); $('songBtn').addEventListener('click', () => { Music.pick(); label(); });
$('hintBtn').addEventListener('click', () => { Hints.again(); $('hintBtn').textContent = 'Hints: on resume'; });
$('helpBtn').addEventListener('click', () => UI.helpView(true));
$('helpBackBtn').addEventListener('click', () => UI.helpView(false));
$('soundBtn').addEventListener('click', () => { Snd.init(); Snd.toggle(); if (UI.paused && Snd.ac) Snd.ac.suspend(); label(); });
$('sensBtn').addEventListener('click', () => { UI.sens = SENS[(SENS.findIndex((s) => s[0] === UI.sens) + 1) % 3][0]; store.set('sens', UI.sens); label(); });
const fxShow = Forge.control($('fxBtn'), $('fxNote')), fxNote = () => { $('fxNote').textContent = 'Effects apply at the next start. Off: lowest quality.'; }, showFx = () => { fxShow(); fxNote(); }; $('fxBtn').addEventListener('click', fxNote);
Game.listeners.push((n) => { if (n === 'over') UI.over(); });
addEventListener('blur', () => UI.pause(true)); document.addEventListener('visibilitychange', () => { if (document.hidden) UI.pause(true); });
addEventListener('resize', () => { if (View.on) View.size(); Hud.size(); });

// ---------- loop ----------
let lastT = 0;
function frame(now) {
  requestAnimationFrame(frame); const ms = lastT ? now - lastT : 16.7, dt = Math.min(0.1, ms / 1000); lastT = now; if (!View.on || UI.paused) return;
  View.tune(ms); if (playing()) arrows(dt);
  for (let n = clock.advance(ms); n > 0; n--) Game.tick();
  Snd.step(Game.t); View.draw(dt); Hud.draw(dt);
}
function fail() { $('startBtn').classList.add('hidden'); $('noGl').textContent = View.why + ' LONGSHOT needs it.'; $('noGl').classList.remove('hidden'); UI.paused = false; Game.state = 'menu'; UI.open('menuScreen'); }
label(); UI.open('menuScreen');
City.build(); Hud.init(); Game.menu(); View.onstop = fail;
if (View.init(cv)) requestAnimationFrame(frame); else fail();
// for the checks in tools/collection-tests
window.__longshot = { Hints, AIR, Game, Horde, City, Bal, View, UI, Hud, Snd, Music, SONGS, score, Gear, KINDS, ARMS, RIFLE, ROCKET, MACHINE, ZOOMS, Mutant, makeMutant, BODY, RIGS, Mesh, rigHit, bodyLumps, frameAt, MG_DAMAGE, BalRocket, BalGun, add, sub, len, anglesOf, dirOf, TICK };
