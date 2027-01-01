'use strict';
// ============================================================
// LONGSHOT - the phone. Not the keyboard as buttons, but a scheme of its own:
// tap a mutant and the scope opens on it, drag to follow, FIRE. DUCK when
// something flies at you, a tap on the weapon bar changes the weapon. All the
// rest happens by itself: the scope picks its zoom, holds the breath, dials
// distance, wind and lead while the sight lies on a body, and the weapon is
// loaded in the pauses. "Aim help: off" in the pause menu brings back the bare
// rifle with its marks.
// ============================================================
const Easy = {
  on: store.get('aimhelp', true), m: null, prev: null, n: 0, moved: 0, back: false, idle: 0,
  get live() { return this.on && UI.touch; },
  // where to hit it, and the span between chest and head the sight may slide along
  spot(m) { return m.vehicle ? [m.middle(), m.middle()] : [m.J[CHEST], m.J[HEAD]]; },
  // angles to the point of that span nearest to the sight
  near(m, y, p) { const e = Game.eye(), [a, b] = this.spot(m).map((q) => anglesOf(sub(q, e))), d = [turn(b[0] - a[0]), b[1] - a[1]], k = clamp(((turn(y - a[0])) * d[0] + (p - a[1]) * d[1]) / Math.max(1e-12, d[0] * d[0] + d[1] * d[1]), 0, 1); return [a[0] + d[0] * k, a[1] + d[1] * k]; },
  seen(m) { const e = Game.eye(), [a, b] = this.spot(m); return City.sees(e, b) || City.sees(e, a); },
  // the mutant closest to a direction, no further off than `reach` radians
  find(y, p, reach) {
    const list = []; for (const m of Horde.list) { if (m.dead) continue; const a = this.near(m, y, p), d = Math.hypot(turn(a[0] - y) * Math.cos(p), a[1] - p); if (d < reach) list.push([d, m]); }
    list.sort((a, b) => a[0] - b[0]); for (const [, m] of list.slice(0, 5)) if (this.seen(m)) return m; return null;
  },
  tick() {
    const G = Game; if (!UI.touch || G.state !== 'play') { this.m = null; return; }
    // loading: whenever there is time for it
    const rest = !G.want && !G.firing && G.bolt <= 0; this.idle = rest ? this.idle + TICK : 0; if (this.idle > (G.gunner ? 1.6 : 0.9) && G.ammo <= G.magSize() * 0.45) G.startReload();
    const using = G.gunner ? G.mount >= 1 && G.duck < 0.3 : G.aimed(); this.moved = Math.max(0, this.moved - TICK);
    if (!using) { this.m = this.prev = null; G.holding = false; return; }
    if (!this.live) { this.m = null; G.holding = !this.moved && !G.gunner && (G.holding || G.breath > 0.5); return; }   // a finger at rest holds the breath
    const pp = View.perPixel(), [y, p] = G.aim();
    if (++this.n % 5 === 0 || (this.m && this.m.dead)) { const was = this.m; this.m = this.find(y, p, (G.gunner ? 64 : 74) * pp); if (this.m !== was) this.prev = null; }
    const m = this.m; if (!m) { G.holding = false; return; }
    const c = this.spot(m)[0], e = G.eye(); if (this.prev) { const a = anglesOf(sub(this.prev, e)), b = anglesOf(sub(c, e)); G.yaw += turn(b[0] - a[0]) * 0.9; G.pitch += (b[1] - a[1]) * 0.9; }   // the sight goes along
    this.prev = c.slice();
    // and slides onto it, gently, as long as the finger does not pull it away
    const t = this.near(m, y, p), k = this.moved > 0 ? 0.02 : 0.06; G.yaw = clamp(G.yaw + turn(t[0] - y) * k, -LIMIT.yaw, LIMIT.yaw); G.pitch = clamp(G.pitch + (t[1] - p) * k, LIMIT.down, LIMIT.up);
    G.holding = !G.gunner && Math.hypot(t[0] - y, t[1] - p) < 30 * pp && (G.holding || G.breath > 0.35);
  },
  // where it will be when the bullet arrives, as a mean speed: the same steps the mutant takes, turns and weaving included
  pace(m, T) {
    const q = m.p.slice(0, 2), n = Math.max(1, Math.round(T * 30)), h = T / n, run = m.kind === 'runner'; let yaw = m.yaw, w = 0;
    if (m.state === 'march' && m.speed > 0.2) for (let i = 0; i < n; i++) {
      let to = m.way[w]; if (to && Math.hypot(to[0] - q[0], to[1] - q[1]) < 1 + m.speed * 0.35 && m.way[w + 1]) to = m.way[++w]; if (!to) break;
      yaw += clamp(turn(Math.atan2(to[0] - q[0], to[1] - q[1]) - yaw), -1, 1) * h * 5; const a = yaw + (run ? Math.sin((m.t + i * h) * 1.7 + m.seed * 9) * 0.35 : 0); q[0] += Math.sin(a) * m.speed * h; q[1] += Math.cos(a) * m.speed * h;
    } else if (m.vel) { q[0] += m.vel[0] * T; q[1] += m.vel[1] * T; }
    return [(q[0] - m.p[0]) / T, (q[1] - m.p[1]) / T, (m.floor(q[0], q[1]) - m.p[2]) / T];
  },
  // What the barrel is really sent to while the sight lies on a body. A finger is coarser than a mouse: close to the
  // body three quarters of the slip are forgiven, further out the shot goes as wide as the sight is.
  dial() {
    const G = Game, [y, p] = G.aim(), m = this.live && this.m; if (!m || m.dead) return null;
    const c = this.spot(m)[0], e = G.eye(), a = anglesOf(sub(c, e)), s = G.arm.bal.solve(e, c, this.pace(m, len(sub(c, e)) / G.arm.bal.V), G.wind); const t = this.near(m, y, p), dy = turn(y - t[0]), dp = p - t[1], k = Math.hypot(dy, dp) < 26 * View.perPixel() ? 0.25 : 1; return [t[0] + dy * k + turn(s[0] - a[0]), t[1] + dp * k + s[1] - a[1]];
  },
  zoomFor(d) { const z = Game.arm.zooms; return z ? clamp(Math.round(lerp(0, z.length - 1, clamp((d - 90) / 380, 0, 1))), 0, z.length - 1) : 0; },
  // scope up on a place in the city
  open(P) {
    const G = Game; if (G.gunner || G.want || G.ducking || G.swap > 0) return; const [y0, p0] = G.aim(); this.ready();
    G.setScope(true); if (!G.want) return; const y1 = G.slipYaw, p1 = G.slipPitch; [G.yaw, G.pitch] = anglesOf(sub(P, G.head())); G.yaw = clamp(G.yaw, -LIMIT.yaw, LIMIT.yaw); G.pitch = clamp(G.pitch, LIMIT.down, LIMIT.up);
    G.slipYaw = G.slipPitch = 0; const a = G.aim(); G.slipYaw = y0 - a[0]; G.slipPitch = p0 - a[1]; if (!isFinite(G.slipYaw + G.slipPitch)) { G.slipYaw = y1; G.slipPitch = p1; }
    G.setZoom(this.zoomFor(len(sub(P, G.head()))));
  },
  // rounds left in it: better than waiting for a full magazine
  ready() { if (Game.reload > 0 && Game.ammo) Game.reload = 0; },
  // a tap in the wide view: the mutant next to the finger, or the place under it
  tap(x, y) {
    const G = Game; let best = null, bd = 54; for (const m of Horde.list) { if (m.dead) continue; const q = View.project(this.spot(m)[0]); if (!q) continue; const d = Math.hypot(q[0] - x, q[1] - y); if (d < bd && this.seen(m)) { bd = d; best = m; } }
    if (best) return this.open(this.spot(best)[0]);
    const c = View.camera(), r = norm(cross(c.f, [0, 0, 1])), u = cross(r, c.f), k = Math.tan(c.fov / 2) / (innerHeight / 2), d = norm(add(add(c.f, r, (x - innerWidth / 2) * k), u, -(y - innerHeight / 2) * k)), h = City.cast(c.eye, add(c.eye, d, 1100)); this.open(h ? h.p : add(c.eye, d, 800));
  },
  // the button: straight to the mutant nearest to the middle
  scope() {
    const G = Game; if (G.want || G.gunner || !this.live) return G.setScope(!G.want); const [y, p] = G.aim(), m = this.find(y, p, 15 * DEG); if (m) this.open(this.spot(m)[0]); else { const d = dirOf(y, p), c = G.behind(G.yaw, G.pitch), h = City.cast(c, add(c, d, 1100)); this.ready(); G.setScope(true); G.setZoom(this.zoomFor(h ? h.t * 1100 : 300)); }
  }
};
Game.helper = () => Easy.tick(); Game.dial = () => Easy.dial();

// ---------- fingers on the picture: drag aims, two fingers zoom, a tap opens the scope (and fires in it) ----------
const Fingers = { map: new Map(), pinch: 0, zoom0: 0, far: 0 };
const aimBy = (dx, dy) => { const k = View.perPixel() * UI.sens * (Easy.m && Easy.live ? 0.8 : 1.15); Game.turnBy(dx * k, -dy * k); Easy.moved = 0.25; };
const spread = () => { const [a, b] = [...Fingers.map.values()]; return Math.hypot(a.x - b.x, a.y - b.y); };
cv.addEventListener('touchstart', (e) => {
  e.preventDefault(); if (!playing()) return;
  for (const t of e.changedTouches) if (Fingers.map.size < 2) Fingers.map.set(t.identifier, { x: t.clientX, y: t.clientY, x0: t.clientX, y0: t.clientY, at: e.timeStamp, far: 0 });
  if (Fingers.map.size === 2) { Fingers.pinch = spread(); Fingers.zoom0 = Game.zoom; for (const f of Fingers.map.values()) f.far = 99; }
}, { passive: false });
cv.addEventListener('touchmove', (e) => {
  e.preventDefault(); if (!playing()) return;
  for (const t of e.changedTouches) {
    const f = Fingers.map.get(t.identifier); if (!f) continue; const dx = t.clientX - f.x, dy = t.clientY - f.y; f.x = t.clientX; f.y = t.clientY; f.far = Math.max(f.far, Math.hypot(f.x - f.x0, f.y - f.y0)); if (Fingers.map.size === 1 && f.far > 4) aimBy(dx, dy);
  }
  if (Fingers.map.size === 2 && Game.want && !Game.gunner) { const d = spread() - Fingers.pinch; if (Math.abs(d) > 46) { Game.setZoom(Game.zoom + Math.sign(d)); Fingers.pinch += d; } }
}, { passive: false });
for (const n of ['touchend', 'touchcancel']) cv.addEventListener(n, (e) => {
  for (const t of e.changedTouches) { const f = Fingers.map.get(t.identifier); Fingers.map.delete(t.identifier); if (!f || n !== 'touchend' || !playing() || f.far > 9 || e.timeStamp - f.at > 320 || Gear.plotting || Game.gunner) continue; if (Game.want) Game.press(), Game.firing = false; else Easy.tap(f.x0, f.y0); }
});

// ---------- the three buttons and the weapon bar ----------
function pad(id, down, up, drag) {
  const b = $(id); let who = null, x = 0, y = 0;
  b.addEventListener('pointerdown', (e) => { e.preventDefault(); who = e.pointerId; x = e.clientX; y = e.clientY; try { b.setPointerCapture(who); } catch { /* released already */ } b.classList.add('down'); if (playing()) down(); });
  // the thumb on the trigger aims as well
  if (drag) b.addEventListener('pointermove', (e) => { if (e.pointerId !== who || !playing()) return; aimBy(e.clientX - x, e.clientY - y); x = e.clientX; y = e.clientY; });
  for (const n of ['pointerup', 'pointercancel']) b.addEventListener(n, () => { who = null; b.classList.remove('down'); if (up) up(); });
}
pad('tFire', () => { if (!Game.want && !Game.gunner) Easy.scope(); else Game.press(); }, () => { Game.firing = false; }, true);
pad('tScope', () => Easy.scope());
// up again, and the eye is back at the scope
pad('tDuck', () => { Easy.back = Game.want && !Game.gunner; Game.setDuck(true); }, () => { Game.setDuck(false); if (Easy.back && playing()) Game.setScope(true); Easy.back = false; });
pad('tBarrel', () => Gear.plot(true), () => { if (playing()) Gear.release(); }, true);
pad('tPause', () => UI.pause(true));
document.querySelectorAll('#tArms button').forEach((b, i) => b.addEventListener('pointerdown', (e) => { e.preventDefault(); if (playing()) { if (ARMS[i] === Game.arm) Game.startReload(); else Game.setArm(i); } }));
Game.listeners.push((n) => { if (n === 'start' || n === 'over') { Fingers.map.clear(); Easy.m = null; } });
const helpLabel = () => { $('aimBtn').textContent = 'Aim help: ' + (Easy.on ? 'on' : 'off'); }; helpLabel();
$('aimBtn').addEventListener('click', () => { Easy.on = !Easy.on; store.set('aimhelp', Easy.on); helpLabel(); });
// what the buttons look like follows the game
Hud.pads = function () {
  const G = Game, set = (k, v) => { if (this.texts['#' + k] !== v) { this.texts['#' + k] = v; return true; } return false; };
  if (set('arm', G.arm)) document.querySelectorAll('#tArms button').forEach((b, i) => b.classList.toggle('on', ARMS[i] === G.arm));
  if (set('want', G.want)) $('tScope').textContent = G.want ? 'Back' : 'Scope';
  if (set('gun', G.gunner)) $('tScope').classList.toggle('hidden', G.gunner);
  const on = Easy.live && !!Easy.m && !G.ducking; if (set('lock', on)) $('tFire').classList.toggle('lock', on);
  const air = Horde.spits.length > 0; if (set('air', air)) $('tDuck').classList.toggle('hot', air);
  if (set('brl', Gear.barrels)) { $('tBarrel').classList.toggle('hidden', !Gear.barrels); $('tBarrel').textContent = 'Barrel' + (Gear.barrels > 1 ? ' ' + Gear.barrels : ''); }
};
window.__longshot.Easy = Easy;
