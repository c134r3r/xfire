'use strict';
// ============================================================
// WARHEAD - specials. Completing the W-A-R lanes starts the next one
// (held back while a mission or multiball runs):
//   SENTRY GUN  a machine-gun turret swings out over the shooter lane,
//               locks on with a laser and fires bursts at the ball; every
//               round that hits knocks it off course. Three COMMAND target
//               hits shoot it down.
//   MINEFIELD   five mines are laid on the playfield. Rolling over one sets
//               it off and throws the ball. Clear them all.
//   BARRAGE     shells come in on marked spots, often close to the ball;
//               the blasts shove it around. Survive it.
// Fair play: every push is announced (laser, blinking mines, target
// markers), small enough for the flippers to recover, never strongly
// toward the drain, and nothing fires in the flipper zone.
// ============================================================
const SPECIALS = [
  { key: 'sentry', name: 'SENTRY GUN', sub: 'HIT COMMAND 3X', secs: 22, done: 750000 },
  { key: 'mines', name: 'MINEFIELD', sub: 'CLEAR 5 MINES', secs: 30, done: 1000000 },
  { key: 'barrage', name: 'BARRAGE', sub: 'SURVIVE', secs: 15, done: 500000 }
];
const SAFE_Y = 690;   // below this line (toward the flippers) nothing shoots or blows up
// the turret: hangs on an arm from the right cabinet wall, over the shooter lane
T.sentry = { x: 522, y: 596, z: 36, ang: Math.PI, out: 0, hp: 3, state: 'off', t: 0, shots: 0, smoke: 0, target: null };
const MINE_SPOTS = [[150, 330], [420, 320], [209, 482], [311, 482], [260, 575], [110, 690], [410, 690], [182, 640], [338, 640]];

function specialReset() {
  game.special = null; game.specialPending = false;
  const s = T.sentry;
  s.state = 'off'; s.out = 0; s.hp = 3; s.t = 0; s.target = null;
  T.mines = []; T.shells = [];
  for (const b of balls) { b.hz = 0; b.hv = 0; }
}
specialReset();
game.nextSpecial = 0;

function queueSpecial() {
  if (game.special) return;
  game.specialPending = true;
  if (game.mb || game.mission) callout('SPECIAL READY', 'AFTER ' + (game.mb ? 'MULTIBALL' : 'MISSION'), 70, 2);
}
function startSpecial() {
  const def = SPECIALS[game.nextSpecial % SPECIALS.length];
  game.nextSpecial++;
  game.specialPending = false;
  game.special = { def, left: def.secs * 60, t: 0, count: 0 };
  DMD.show(Scenes.boom(def.name, def.sub), 140, 4);
  Snd.play('alarm');
  if (!game.mb) Music.setMood('mode');
  if (def.key === 'sentry') {
    const s = T.sentry;
    Object.assign(s, { state: 'deploy', t: 0, hp: 3, shots: 0, ang: Math.PI * 0.95, target: null });
    Snd.play('servo');
  } else if (def.key === 'mines') {
    const spots = MINE_SPOTS.slice().sort(() => Math.random() - 0.5).slice(0, 5);
    T.mines = spots.map(([x, y], i) => ({ x, y, t: -i * 12, live: true }));
  } else {
    game.special.nextShell = 50;
  }
}
function endSpecial(won, quiet) {
  const sp = game.special;
  if (!sp) return;
  game.special = null;
  const s = T.sentry;
  if (s.state !== 'off' && s.state !== 'dead') s.state = 'retract';
  T.mines = []; T.shells = [];
  if (!quiet) {
    if (won) {
      // the big award goes off where the fight was
      game.at = sp.def.key === 'sentry' ? [s.x - 14, s.y] : sp.def.key === 'mines' ? [XC, 600] : [XC, 520];
      addScore(sp.def.done);
      DMD.show(Scenes.boom(sp.def.key === 'sentry' ? 'SENTRY DOWN' : sp.def.key === 'mines' ? 'FIELD CLEARED' : 'SURVIVED', fmt(sp.def.done)), 150, 5);
      Snd.play('missionDone');
    } else {
      callout(sp.def.key === 'sentry' ? 'SENTRY WITHDRAWS' : sp.def.key === 'mines' ? 'MINES DEFUSED' : 'BARRAGE OVER', '', 90, 3);
    }
  }
  if (!game.mb) Music.setMood(game.mission ? 'mode' : 'play');
}

// a shove from a blast or a bullet: never strongly toward the drain
function shove(b, dx, dy, mag, hop = 0) {
  const l = Math.hypot(dx, dy) || 1;
  let vx = dx / l * mag, vy = dy / l * mag;
  if (vy > mag * 0.25) vy = mag * 0.25;
  b.vx += vx; b.vy += vy;
  if (hop) { b.hv = Math.max(b.hv || 0, hop); b.hz = b.hz || 0.01; }
}
const targetable = (b) => b.mode === 'play' && !b.hold && !b.lane && b.y < SAFE_Y && b.x < 500;

// ---------- the sentry gun ----------
function sentryMuzzle() { const s = T.sentry; return [s.x + Math.cos(s.ang) * 44, s.y + Math.sin(s.ang) * 44]; }
function sentryStep() {
  const s = T.sentry, sp = game.special;
  s.t++;
  if (s.state === 'deploy') { s.out = Math.min(1, s.out + 1 / 40); if (s.out >= 1) { s.state = 'track'; s.t = 0; } return; }
  if (s.state === 'retract' || s.state === 'off') {
    s.out = Math.max(0, s.out - 1 / 50);
    if (s.out <= 0) s.state = 'off';
    return;
  }
  if (s.state === 'dead') { s.out = Math.max(0, s.out - 1 / 90); if (s.out <= 0) s.state = 'off'; return; }
  // pick the nearest ball it can shoot at
  let tgt = null, best = 1e9;
  for (const b of balls) if (targetable(b)) { const d = Math.hypot(b.x - s.x, b.y - s.y); if (d < best) { best = d; tgt = b; } }
  if (tgt) {
    const want = Math.atan2(tgt.y - s.y, tgt.x - s.x);
    let da = want - s.ang;
    while (da > Math.PI) da -= TAU;
    while (da < -Math.PI) da += TAU;
    s.ang += clamp(da, -0.1, 0.1);
    s.aimErr = Math.abs(da);
    s.onTarget = s.aimErr < 0.25;
  } else s.onTarget = false;
  s.target = tgt;
  if (s.state === 'track') {
    // laser lock for a moment before every burst: the player sees it coming
    if (tgt && s.aimErr < 0.4) { s.lock = (s.lock || 0) + 1; if (s.lock % 12 === 1) Snd.play('lockOn'); }
    else s.lock = Math.max(0, (s.lock || 0) - 2);
    if (s.lock > 50) { s.state = 'burst'; s.t = 0; s.shots = 0; s.lock = 0; }
  } else if (s.state === 'burst') {
    if (s.t % 5 === 1) {
      const [mx, my] = sentryMuzzle();
      Snd.play('mg', s.x);
      s.flash = 1;
      if (tgt && s.onTarget) {
        // a hit: the round knocks the ball along its line of fire
        const ex = tgt.x + rand(-3, 3), ey = tgt.y + rand(-3, 3);
        FX.tracer(mx, my, 34, ex, ey, BALL_R);
        shove(tgt, tgt.x - mx, tgt.y - my, 210);
        FX.burst(tgt.x, tgt.y, '#ffe08a', 5, BALL_R);
        Snd.play('ricochet', tgt.x);
        addScore(5000);
        sp.count++;
      } else {
        // missed: the round sprays into the playfield past the ball
        const a = s.ang + rand(-0.08, 0.08), d = rand(220, 420);
        FX.tracer(mx, my, 34, mx + Math.cos(a) * d, my + Math.sin(a) * d, 0);
        FX.burst(mx + Math.cos(a) * d, my + Math.sin(a) * d, '#ffb35c', 3, 0);
      }
      if (++s.shots >= 4) { s.state = 'cool'; s.t = 0; }
    }
  } else if (s.state === 'cool') {
    if (s.t > 55) { s.state = 'track'; s.t = 0; }
  }
  s.flash = (s.flash || 0) * 0.6;
  if (s.hp < 3 && game.t % (s.hp === 1 ? 6 : 14) === 0) FX.smoke(s.x + rand(-6, 6), s.y + rand(-6, 6), 40, 0.6 + (3 - s.hp) * 0.3);
}
function sentryHit() {
  const s = T.sentry;
  if (s.state === 'off' || s.state === 'dead' || s.state === 'retract' || s.out < 0.9) return;
  s.hp--;
  game.at = [s.x - 14, s.y];
  if (s.hp <= 0) {
    s.state = 'dead'; s.t = 0;
    endSpecial(true);
    return;
  }
  addScore(100000);
  callout('SENTRY HIT', s.hp + ' MORE', 70, 3);
  Snd.play('directHit');
  s.state = 'cool'; s.t = 0;   // knocked off aim
}

// ---------- mines ----------
function minesStep() {
  for (const m of T.mines) {
    if (!m.live) continue;
    m.t++;
    if (m.t === 1) Snd.play('mineArm', m.x);
    if (m.t < 36) continue;   // armed after a moment
    for (const b of balls) {
      if (b.mode !== 'play' || b.hold || (b.hz || 0) > 6) continue;
      const dx = b.x - m.x, dy = b.y - m.y, d = Math.hypot(dx, dy);
      if (d > 17) continue;
      m.live = false;
      game.at = [m.x, m.y];
      game.special.count++;
      addScore(150000);
      // thrown up and away from the blast; straight over it: along its way
      if (d < 3) shove(b, b.vx || rand(-1, 1), b.vy || -1, 650, 230);
      else shove(b, dx, dy, 650, 230);
      phys.shake = Math.min(1, phys.shake + 0.4);
      const left = T.mines.filter(q => q.live).length;
      if (!left) { endSpecial(true); return; }
      callout('MINE CLEARED', left + ' LEFT', 60, 2);
      break;
    }
  }
}

// ---------- barrage ----------
function barrageStep() {
  const sp = game.special;
  if (--sp.nextShell <= 0 && sp.left > 90) {
    sp.nextShell = 78;
    // most shells land close to a ball (near misses that shove it), some anywhere
    const live = balls.filter(targetable);
    let x, y;
    if (live.length && Math.random() < 0.65) {
      const b = live[randi(0, live.length - 1)], a = rand(0, TAU), r = rand(38, 80);
      x = b.x + Math.cos(a) * r + b.vx * 0.5; y = b.y + Math.sin(a) * r + b.vy * 0.5;
    } else { x = rand(80, 440); y = rand(220, SAFE_Y); }
    T.shells.push({ x: clamp(x, 70, 450), y: clamp(y, 200, SAFE_Y - 20), t: 0, fall: 72 });
    Snd.play('whistle', x);
  }
  for (const sh of T.shells) {
    if (++sh.t < sh.fall) continue;
    sh.done = true;
    // the blast: points for surviving, a shove for every ball close by
    FX.explode(sh.x, sh.y, 25000);
    addScore(25000);
    for (const b of balls) {
      if (b.mode !== 'play' || b.hold) continue;
      const dx = b.x - sh.x, dy = b.y - sh.y, d = Math.hypot(dx, dy);
      if (d < 95 && b.y < SAFE_Y + 40) shove(b, dx || 1, dy, 900 * (1 - d / 95) + 150, d < 50 ? 200 : 110);
    }
  }
  T.shells = T.shells.filter(s => !s.done);
}

// called every tick from rulesStep
function specialsStep() {
  for (const b of balls) {
    // a ball thrown up by a blast: height only for the view, the physics stays flat
    if (b.hv || b.hz > 0) {
      b.hz += b.hv * TICK; b.hv -= 1100 * TICK;
      if (b.hz <= 0) { if (b.hv < -120) Snd.play('clack', b.x, 0.8); b.hz = 0; b.hv = 0; }
    }
  }
  if (T.sentry.state !== 'off') sentryStep();
  if (game.state !== 'play' || game.tilted) return;
  if (!game.special && game.specialPending && !game.mb && !game.mission && game.cannon.state === 'idle' && balls.some(b => b.mode === 'play' && !b.lane)) startSpecial();
  const sp = game.special;
  if (!sp) return;
  sp.t++;
  if (sp.def.key === 'mines') minesStep();
  else if (sp.def.key === 'barrage') barrageStep();
  if (game.special && --game.special.left <= 0) endSpecial(sp.def.key === 'barrage');
}
