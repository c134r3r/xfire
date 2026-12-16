'use strict';
// ============================================================
// WARHEAD - rules
//   BARRICADE  3 drop targets guard the BUNKER. Knock them all down to
//              light the lock; 3 locks start WARHEAD MULTIBALL.
//   MULTIBALL  3 balls, both ramps carry a JACKPOT; 3 jackpots light the
//              SUPER JACKPOT on the cannon.
//   ARTILLERY  every ramp (or all 3 COMMAND targets) charges the cannon;
//              charged, the AMMO hole loads it. It sweeps the table -
//              press LAUNCH to fire at the lit COMMAND target.
//   MISSIONS   2 left orbits light a mission at the bunker (CONVOY,
//              MELTDOWN, BREACH, BLACKOUT); each won mission lights
//              EXTRA BALL at the orbit.
//   W-A-R      top lanes (lane change with the flippers) raise the
//              bonus multiplier, relight the kickback and start the next
//              special (05b-specials.js).
// ============================================================
const MISSIONS = [
  { name: 'CONVOY', sub: 'SHOOT 4 RAMPS', on: 'ramp', goal: 4, secs: 45, each: 150000, done: 1000000 },
  { name: 'MELTDOWN', sub: 'HIT REACTORS 40X', on: 'bumper', goal: 40, secs: 30, each: 15000, done: 750000 },
  { name: 'BREACH', sub: 'CLEAR BARRICADE 2X', on: 'barricade', goal: 2, secs: 40, each: 100000, done: 1000000 },
  { name: 'BLACKOUT', sub: 'SPIN 60 TIMES', on: 'spin', goal: 60, secs: 40, each: 5000, done: 750000 }
];
const BALLS_PER_GAME = 3;
const DEFAULT_SCORES = [['WAR', 25000000], ['S9X', 15000000], ['IRN', 10000000], ['KKD', 6000000], ['DUN', 3000000]];

const game = {
  t: 0, state: 'attract', score: 0, ball: 0, extraBalls: 0, timers: [],
  last: store.get('last', 0), hiscores: store.get('hiscores', DEFAULT_SCORES)
};

function resetProgress() {
  Object.assign(game, {
    score: 0, ball: 0, extraBalls: 0, timers: [],
    locks: 0, lockLit: false, mb: false, jackpots: 0, superLit: false,
    arm: 0, cmdLit: [false, false, false], directHits: 0,
    orbits: 0, missionLit: false, mission: null, missionsWon: [false, false, false, false], nextMission: 0,
    extraLit: false, combo: { last: '', t: -999, n: 0 }, mbCount: 0,
    cannon: { state: 'idle', t: 0, target: 0, ball: null, hit: false },
    stats: { ramps: 0, targets: 0, lanes: 0, orbits: 0, missions: 0, bumpers: 0 }
  });
  for (const d of T.drops) { d.down = false; d.on = true; d.anim = 0; }
}
function resetBall() {
  Object.assign(game, {
    bonusX: 1, lanes: [false, false, false], skillLane: -1, skillT: 0, kickback: true,
    ballSave: 0, saveArmed: true, tiltMeter: 0, tiltWarn: 0, tilted: false, plungedOnce: false,
    stats: { ramps: 0, targets: 0, lanes: 0, orbits: 0, missions: 0, bumpers: 0 }
  });
  for (const f of FL) f.dead = false;
}
resetProgress();
resetBall();

function after(ticks, fn) { game.timers.push({ t: game.t + ticks, fn }); }
// game.at: where on the table the current award was earned (set per event)
function addScore(n) {
  if (game.tilted || game.state !== 'play') return;
  game.score += n;
  if (n >= BIG_SCORE && game.at) FX.explode(game.at[0], game.at[1], n);
}
function callout(title, sub, dur = 90, prio = 2) { DMD.show(Scenes.callout(title, sub), dur, prio); }

// ---------- serving and ending balls ----------
function serveBall(auto = false) {
  const b = newBall(524, 975);
  b.lane = true;
  if (auto) after(45, () => { if (b.lane && b.y > 900) { firePlunger(rand(0.42, 0.58)); Snd.play('plunge', 524, 0.8); } });
  return b;
}
function startGame() {
  Snd.init();
  balls.length = 0;
  resetProgress();
  game.state = 'play';
  game.ball = 1;
  game.at = [XC, 560];
  FX.clear();
  specialReset(); game.nextSpecial = 0;
  resetBall();
  DMD.flushCallouts();
  DMD.show(Scenes.boom('WARHEAD', 'PLAYER 1 - BALL 1'), 120, 3);
  Snd.play('start');
  Music.setMood('play');
  newBallReady();
}
function newBallReady() {
  resetBall();
  game.skillLane = randi(0, 2);
  serveBall(false);
}
function endOfBall() {
  if (game.state !== 'play') return;
  game.state = 'bonus';
  Music.setMood('off');
  const st = game.stats;
  const lines = [
    ['RAMPS', st.ramps * 10000], ['TARGETS', st.targets * 2000], ['ORBITS', st.orbits * 5000],
    ['LANES', st.lanes * 10000], ['MISSIONS', st.missions * 50000], ['REACTORS', st.bumpers * 200]
  ];
  const base = lines.reduce((a, l) => a + l[1], 0);
  const total = game.tilted ? 0 : base * game.bonusX;
  let t0 = 0;
  if (game.tilted) {
    DMD.show(Scenes.callout('TILT', 'NO BONUS', false), 150, 4);
    t0 = 150;
  } else {
    lines.forEach(([n, v], i) => {
      after(i * 30, () => { DMD.show((t, d) => { d.text('BONUS', 64, 2, 1, 2); d.text(n, 64, 12, 1, 3); d.text(fmt(v), 64, 22, 1, 3); }, 30, 4); Snd.play('tick'); });
    });
    t0 = lines.length * 30;
    after(t0, () => { DMD.show((t, d) => { d.text(game.bonusX + 'X BONUS', 64, 2, 1, 2); d.score(total, 13); }, 70, 4); game.score += total; Snd.play('laneDone'); });
    t0 += 70;
  }
  after(t0 + 10, () => {
    game.timers = game.timers.filter(x => x.t <= game.t);
    if (game.extraBalls > 0) {
      game.extraBalls--;
      game.state = 'play';
      callout('SHOOT AGAIN', 'SAME PLAYER', 110, 3);
      Music.setMood('play');
      newBallReady();
    } else if (game.ball < BALLS_PER_GAME) {
      game.ball++;
      game.state = 'play';
      callout('BALL ' + game.ball, fmt(game.score), 100, 3);
      Music.setMood('play');
      newBallReady();
    } else gameOver();
  });
}
function gameOver() {
  game.state = 'over';
  game.last = game.score;
  store.set('last', game.score);
  Music.setMood('attract');
  const hs = game.hiscores;
  if (game.score > hs[hs.length - 1][1]) {
    game.entry = { letters: [0, 0, 0], pos: 0, t: 0 };
    DMD.flushCallouts();
    Snd.play('knocker');
  } else {
    DMD.show(Scenes.callout('GAME OVER', fmt(game.score), false), 220, 5);
    after(240, () => toAttract());
  }
}
const INITIAL_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 <';
function entryInput(dir) {
  const e = game.entry;
  if (!e) return;
  if (dir === 0) {
    const ch = INITIAL_CHARS[e.letters[e.pos]];
    if (ch === '<') { if (e.pos > 0) { e.pos--; } return; }
    if (++e.pos >= 3) {
      const name = e.letters.map(i => INITIAL_CHARS[i]).join('').replace(/</g, ' ');
      game.hiscores.push([name, game.score]);
      game.hiscores.sort((a, b) => b[1] - a[1]);
      game.hiscores.length = 5;
      store.set('hiscores', game.hiscores);
      game.entry = null;
      DMD.show(Scenes.callout('HIGH SCORE', name + ' ' + fmt(game.score), false), 150, 5);
      Snd.play('missionDone');
      after(170, () => toAttract());
    } else Snd.play('lane');
    return;
  }
  e.letters[e.pos] = (e.letters[e.pos] + dir + INITIAL_CHARS.length) % INITIAL_CHARS.length;
  Snd.play('tick');
}
function toAttract() {
  game.state = 'attract';
  balls.length = 0;
  UI.showMenu();
}

// ---------- multiball ----------
function startMultiball() {
  game.mb = true; game.mbCount++;
  game.locks = 0; game.lockLit = false; game.jackpots = 0; game.superLit = false;
  game.ballSave = 60 * 15;
  DMD.show(Scenes.boom('MULTIBALL', 'WARHEAD ARMED'), 160, 4);
  Snd.play('multiball');
  Music.setMood('multiball');
  FX.flash('#ff3b30', 1);
  phys.shake = 1;
  after(70, () => serveBall(true));
  after(150, () => serveBall(true));
}
function endMultiball() {
  game.mb = false; game.superLit = false;
  callout('MULTIBALL OVER', game.jackpots + ' JACKPOTS', 100, 3);
  Music.setMood(game.mission ? 'mode' : 'play');
}

// ---------- missions ----------
function startMission() {
  const i = game.nextMission;
  const m = MISSIONS[i];
  game.missionLit = false;
  game.mission = { id: i, def: m, left: m.secs * 60, count: 0 };
  DMD.show(Scenes.convoy('MISSION: ' + m.name, m.sub), 150, 4);
  Snd.play('missionStart');
  if (!game.mb) Music.setMood('mode');
}
function missionProgress(kind, n = 1) {
  const ms = game.mission;
  if (!ms || ms.def.on !== kind) return;
  ms.count += n;
  addScore(ms.def.each * n);
  if (ms.count >= ms.def.goal) {
    game.missionsWon[ms.id] = true;
    game.stats.missions++;
    addScore(ms.def.done);
    DMD.show(Scenes.boom(ms.def.name, 'COMPLETE ' + fmt(ms.def.done)), 150, 4);
    Snd.play('missionDone');
    FX.flash('#3fa9ff', 0.8);
    game.extraLit = true;
    endMission();
  } else if (kind !== 'bumper' && kind !== 'spin') callout(ms.def.name, (ms.def.goal - ms.count) + ' TO GO', 60, 2);
}
function endMission(failed) {
  if (failed && game.mission) { callout('MISSION FAILED', game.mission.def.name, 100, 3); Snd.play('rampFail'); }
  game.mission = null;
  // next mission not yet won
  for (let k = 1; k <= 4; k++) {
    const j = (game.nextMission + k) % 4;
    if (!game.missionsWon[j] || game.missionsWon.every(Boolean)) { game.nextMission = j; break; }
  }
  if (game.missionsWon.every(Boolean)) game.missionsWon = [false, false, false, false];
  if (!game.mb) Music.setMood('play');
}

// ---------- the cannon ----------
const CANNON_SWEEP = 150;   // ticks per sweep
function loadCannon(b) {
  const c = game.cannon;
  b.mode = 'held'; b.hold = 'cannon'; b.x = T.saucer.x; b.y = T.saucer.y;
  c.state = 'load'; c.t = 0; c.ball = b; c.hit = false;
  c.target = randi(0, 2);
  Snd.play('saucerIn', T.saucer.x);
  after(10, () => Snd.play('cannonLoad'));
  DMD.show((t, d) => { d.text(game.mb ? 'SUPER JACKPOT' : 'ARTILLERY', 64, 4, 1, 3); d.text('LOADING', 64, 18, 1, (t >> 3) % 2 ? 3 : 1); }, 40, 4);
}
function fireCannon() {
  const c = game.cannon;
  if (c.state !== 'aim' || !c.ball) return;
  const b = c.ball;
  const a = T.cannon.ang;
  b.mode = 'play'; b.hold = null;
  b.x = T.cannon.x + Math.cos(a) * (T.cannon.len + 4);
  b.y = T.cannon.y + Math.sin(a) * (T.cannon.len + 4);
  b.px = b.x; b.py = b.y;
  b.vx = Math.cos(a) * 3300; b.vy = Math.sin(a) * 3300;
  b.zv = 28;   // seen leaving the raised barrel, drops to the playfield
  c.state = 'fired'; c.t = 0; c.ball = null;
  Snd.play('boom', T.cannon.x, 1);
  phys.shake = 1;
  FX.burst(b.x, b.y, '#ffb35c', 24);
  FX.flash('#ff7a2e', 0.6);
}
function updateCannon() {
  const c = game.cannon, C = T.cannon;
  c.t++;
  if (c.state === 'load') {
    if (c.ball) {   // ball rides up into the breech
      const k = Math.min(1, c.t / 40);
      c.ball.x = lerp(T.saucer.x, C.x, k); c.ball.y = lerp(T.saucer.y, C.y, k) - Math.sin(k * Math.PI) * 30;
    }
    if (c.t >= 44) { c.state = 'aim'; c.t = 0; DMD.show((t, d) => cannonScene(t, d), 6 * 60, 4); }
  } else if (c.state === 'aim') {
    const ph = (c.t % (CANNON_SWEEP * 2)) / CANNON_SWEEP;
    const k = ph < 1 ? ph : 2 - ph;
    C.ang = lerp(C.a0, C.a1, 0.5 - 0.5 * Math.cos(k * Math.PI));
    if (c.ball) { c.ball.x = C.x; c.ball.y = C.y; }
    if (c.t % 20 === 0) Snd.play('servo');
    if (c.t >= 6 * 60) fireCannon();
  } else if (c.state === 'fired') {
    if (c.t > 150) {
      c.state = 'idle';
      if (!c.hit) { addScore(25000); callout('MISSED', '25,000', 70, 3); }
    }
  } else {
    C.ang = lerp(C.ang, -0.82, 0.05);
  }
}
function cannonScene(t, d) {
  const c = game.cannon;
  const left = Math.max(0, 6 - t / 60);
  d.text('FIRE AT TARGET ' + (c.target + 1), 2, 1, 1, 3, 'l');
  d.text(Math.ceil(left) + 'S', 126, 1, 1, 2, 'r');
  d.text('PRESS LAUNCH', 64, 24, 1, (t >> 3) % 2 ? 3 : 1);
  // crosshair sweeping with the turret
  const k = (T.cannon.ang - T.cannon.a0) / (T.cannon.a1 - T.cannon.a0);
  const x = 8 + k * 112;
  d.frame(4, 11, 120, 10, 1);
  d.fill(x - 1, 12, 3, 8, 3);
  const tx = 8 + [0.62, 0.48, 0.34][c.target] * 112;   // rough angle of each target
  d.frame(tx - 3, 12, 7, 8, 2);
}

// ---------- combos ----------
function combo(shot) {
  const c = game.combo;
  if (game.t - c.t < 4 * 60 && c.last !== shot) {
    c.n++;
    const v = c.n === 1 ? 100000 : c.n === 2 ? 250000 : 500000;
    addScore(v);
    callout(c.n === 1 ? 'COMBO' : c.n === 2 ? 'DOUBLE COMBO' : 'SUPER COMBO', fmt(v), 70, 2);
  } else c.n = 0;
  c.last = shot; c.t = game.t;
}

// ---------- event dispatch from the physics ----------
const Rules = {
  event(kind, id, b, imp, extra) {
    const play = game.state === 'play' && !game.tilted;
    const x = b ? b.x : TW / 2;
    if (b) game.at = [b.x, b.y];
    switch (kind) {
      case 'wall': Snd.play('wall', x, clamp(imp / 1500, 0.15, 1), extra); break;
      case 'rubber': Snd.play('rubber', x, clamp(imp / 900, 0.3, 1)); addScore(10); break;
      case 'clack': Snd.play('clack', x, clamp(imp / 1200, 0.2, 1)); break;
      case 'flipperHit': Snd.play('rubber', x, clamp(imp / 900, 0.2, 0.7)); break;
      case 'bumper': {
        T.bumpers[id].flash = 1;
        Snd.play('bumper', x, 1, id);
        FX.burst(T.bumpers[id].x, T.bumpers[id].y, '#4dffa6', 6);
        if (!play) break;
        addScore(1000);
        game.stats.bumpers++;
        missionProgress('bumper');
        break;
      }
      case 'sling': Snd.play('sling', x); if (play) addScore(110); break;
      case 'drop': {
        const d = T.drops[id];
        if (d.down) break;
        d.down = true; d.on = false; d.anim = 1;
        Snd.play('drop', x);
        if (!play) break;
        addScore(3000); game.stats.targets++;
        if (T.drops.every(q => q.down)) {
          missionProgress('barricade');
          if (game.mission && game.mission.def.on === 'barricade') { after(50, raiseDrops); break; }
          if (!game.mb && !game.lockLit) { game.lockLit = true; callout('BUNKER OPEN', 'LOCK IS LIT', 100, 3); Snd.play('laneDone'); }
          else if (game.mb) { addScore(50000); after(60, raiseDrops); }
        }
        break;
      }
      case 'cmd': {
        Snd.play('target', x);
        T.cmd[id].flash = 1;
        if (!play) break;
        const c = game.cannon;
        if (game.special && game.special.def.key === 'sentry') sentryHit();
        game.at = [T.cmd[id].ax - 14, (T.cmd[id].ay + T.cmd[id].by) / 2];
        if (c.state === 'fired' && !c.hit && id === c.target) {
          c.hit = true;
          if (game.mb && game.superLit) {
            const v = 3000000 + game.mbCount * 1000000;
            addScore(v); game.superLit = false; game.jackpots = 0;
            DMD.show(Scenes.boom('SUPER JACKPOT', fmt(v)), 200, 5);
            Snd.play('superJackpot'); FX.flash('#ffd84a', 1); phys.shake = 1;
          } else {
            game.directHits++;
            const v = 250000 * game.directHits;
            addScore(v);
            DMD.show(Scenes.boom('DIRECT HIT', fmt(v)), 140, 5);
            Snd.play('directHit'); FX.flash('#ff3b30', 0.9);
            if (game.directHits % 3 === 0) game.extraLit = true;
          }
          FX.burst(T.cmd[id].ax, (T.cmd[id].ay + T.cmd[id].by) / 2, '#ff7a2e', 30);
          break;
        }
        addScore(5000); game.stats.targets++;
        game.cmdLit[id] = true;
        if (game.cmdLit.every(Boolean)) { game.cmdLit = [false, false, false]; chargeArtillery(3); }
        break;
      }
      case 'spinner': {
        const sp = T.spinner;
        sp.w = clamp(Math.abs(b.vy) / 55, 4, 60) * Math.sign(b.vy || 1);
        break;
      }
      case 'spin': Snd.play('spin', 40); if (game.state === 'play' && !game.tilted) { addScore(game.mission && game.mission.def.on === 'spin' ? 0 : 100); missionProgress('spin'); } break;
      case 'orbitTop': {
        Snd.play('gate', x);
        if (!play) break;
        addScore(20000); game.stats.orbits++;
        if (game.extraLit) {
          game.extraLit = false; game.extraBalls++;
          DMD.show(Scenes.boom('EXTRA BALL', ''), 140, 5);
          Snd.play('knocker'); FX.flash('#ffd84a', 0.8);
        } else if (!game.mission && !game.missionLit && !game.mb) {
          game.orbits++;
          if (game.orbits >= 2) { game.orbits = 0; game.missionLit = true; callout('MISSION LIT', 'SHOOT THE BUNKER', 90, 2); }
          else callout('ORBIT', '1 MORE LIGHTS MISSION', 60, 1);
        }
        combo('orbit');
        break;
      }
      case 'lane': {
        Snd.play('lane', x);
        if (!play) break;
        addScore(1000);
        if (game.skillT > 0 && game.skillLane >= 0) {
          if (id === game.skillLane) { addScore(100000); DMD.show(Scenes.boom('SKILL SHOT', '100,000'), 120, 4); Snd.play('skill'); FX.flash('#ffd84a', 0.6); }
          game.skillT = 0; game.skillLane = -1;
        }
        game.lanes[id] = true;
        if (game.lanes.every(Boolean)) {
          game.lanes = [false, false, false];
          game.bonusX = Math.min(6, game.bonusX + 1);
          game.stats.lanes++;
          game.kickback = true;
          callout('W A R', game.bonusX + 'X BONUS', 80, 2);
          Snd.play('laneDone');
          queueSpecial();
        }
        break;
      }
      case 'inlane': Snd.play('lane', x, 0.5); if (play) addScore(1000); break;
      case 'outlane': if (play) addScore(5000); break;
      case 'kickback': {
        if (!game.kickback || game.tilted) break;
        game.kickback = false;
        b.vx = 40; b.vy = -2600;
        Snd.play('kick', 38); FX.burst(38, 888, '#57e07a', 14);
        callout('KICKBACK', '', 50, 2);
        break;
      }
      case 'rampEnter': Snd.play('rampIn', x); break;
      case 'railFail': Snd.play('rampFail'); break;
      case 'railDone': {
        if (extra === 'bunker') break;
        Snd.play('rampMade');
        FX.flash(extra === 'supply' ? '#ff7a2e' : '#5fd4e6', 0.35);
        if (!play) break;
        // the award goes off at the ramp that was made, not where the ball comes out
        game.at = [RAILS[extra].pts[0][0], RAILS[extra].pts[0][1] - 14];
        game.stats.ramps++;
        if (game.mb) {
          const v = 500000 + 100000 * game.jackpots;
          game.jackpots++;
          addScore(v);
          DMD.show(Scenes.boom('JACKPOT', fmt(v)), 120, 5);
          Snd.play('jackpot'); FX.flash('#ffd84a', 0.8);
          if (game.jackpots % 3 === 0) { game.superLit = true; callout('SUPER JACKPOT', 'LOAD THE CANNON', 100, 4); }
        } else {
          addScore(50000);
          if (!game.mission || game.mission.def.on !== 'ramp') callout(extra === 'supply' ? 'SUPPLY RUN' : 'RIDGE RUN', '50,000', 50, 1);
        }
        missionProgress('ramp');
        chargeArtillery(1);
        combo(extra);
        break;
      }
      case 'bunker': {
        b.mode = 'held'; b.hold = 'bunker'; b.x = T.bunker.x; b.y = T.bunker.y; b.vx = b.vy = 0;
        Snd.play('saucerIn', x);
        let wait = 50;
        if (play) {
          addScore(25000);
          if (game.lockLit && !game.mb) {
            game.locks++; game.lockLit = false;
            if (game.locks >= 3) { wait = 150; startMultiball(); }
            else { callout('BALL ' + game.locks + ' LOCKED', (3 - game.locks) + ' MORE FOR MULTIBALL', 110, 3); Snd.play('lock'); wait = 100; }
            after(wait + 40, raiseDrops);
          } else if (game.missionLit && !game.mission && !game.mb) { startMission(); wait = 140; }
          else callout('BUNKER', '25,000', 50, 1);
        }
        after(wait, () => { Snd.play('kick', T.bunker.x); enterRail(b, 'bunker', 1, 1800); b.hold = null; });
        break;
      }
      case 'saucer': {
        if (play && (game.superLit || game.arm >= 3) && game.cannon.state === 'idle') {
          if (!game.mb) game.arm = 0;
          loadCannon(b);
          break;
        }
        b.mode = 'held'; b.hold = 'saucer'; b.x = T.saucer.x; b.y = T.saucer.y; b.vx = b.vy = 0;
        Snd.play('saucerIn', x);
        if (play) { addScore(15000); callout('AMMO', game.arm >= 3 ? 'CANNON BUSY' : (3 - game.arm) + ' RAMPS TO ARM', 60, 1); }
        after(55, () => {
          b.mode = 'play'; b.hold = null;
          b.x = T.saucer.x + 4; b.y = T.saucer.y + 14; b.px = b.x; b.py = b.y;
          b.vx = rand(240, 320); b.vy = rand(380, 460);
          Snd.play('kick', T.saucer.x);
        });
        break;
      }
      case 'plunged': {
        Snd.play('gate', x);
        if (!game.plungedOnce) {
          game.plungedOnce = true;
          game.ballSave = Math.max(game.ballSave, 60 * 8);
          game.skillT = 60 * 4;
        }
        break;
      }
      case 'drain': {
        removeBall(b);
        if (game.state !== 'play') break;
        if (game.ballSave > 0 && !game.tilted) {
          callout('BALL SAVED', '', 70, 3);
          Snd.play('ballSave');
          serveBall(true);
          break;
        }
        if (game.mb && balls.length <= 1) endMultiball();
        if (balls.length === 0) {
          Snd.play('drain');
          if (game.mission) endMission(true);
          endSpecial(false, true);
          if (game.cannon.state !== 'idle') game.cannon.state = 'idle';
          after(40, endOfBall);
        }
        break;
      }
    }
  }
};

function raiseDrops() {
  // never pop a target up through a ball
  for (const b of balls) if (b.mode === 'play' && Math.abs(b.y - 432) < 20 && b.x > 226 && b.x < 294) { after(30, raiseDrops); return; }
  for (const d of T.drops) { d.down = false; d.on = true; d.anim = 1; }
  Snd.play('dropReset');
}
function chargeArtillery(n) {
  if (game.mb || game.state !== 'play') return;
  const before = game.arm;
  game.arm = Math.min(3, game.arm + n);
  if (game.arm >= 3 && before < 3) { callout('ARTILLERY ARMED', 'SHOOT THE AMMO HOLE', 90, 3); Snd.play('laneDone'); }
}

// ---------- per-step rule updates ----------
function rulesStep() {
  game.t++;
  // timers
  if (game.timers.length) {
    const due = game.timers.filter(x => x.t <= game.t);
    if (due.length) { game.timers = game.timers.filter(x => x.t > game.t); for (const x of due) x.fn(); }
  }
  if (game.state === 'play') {
    if (game.ballSave > 0 && game.plungedOnce) game.ballSave--;
    if (game.skillT > 0 && --game.skillT === 0) game.skillLane = -1;
    if (game.mission && !game.tilted) {
      if (--game.mission.left <= 0) endMission(true);
    }
    game.tiltMeter = Math.max(0, game.tiltMeter - 1 / 60 * 0.8);
  }
  updateCannon();
  specialsStep();
  for (const d of T.drops) d.anim *= 0.85;
  for (const c of T.cmd) c.flash *= 0.9;
}

// tilt bob: every nudge adds to the meter, which drains slowly
function onNudge() {
  if (game.state !== 'play' || game.tilted) return;
  game.tiltMeter += 1;
  if (game.tiltMeter > 2.6) {
    game.tiltMeter = 0.8;
    game.tiltWarn++;
    if (game.tiltWarn >= 3) {
      game.tilted = true;
      endSpecial(false, true);
      for (const f of FL) { f.dead = true; f.held = false; }
      game.ballSave = 0;
      if (game.mission) endMission(true);
      DMD.flushCallouts();
      DMD.show(Scenes.callout('TILT', '', false), 600, 6);
      Snd.play('tilt');
      Music.setMood('off');
    } else {
      DMD.show(Scenes.callout('DANGER', game.tiltWarn === 2 ? 'LAST WARNING' : 'WARNING', true), 70, 4);
      Snd.play('tiltWarn');
    }
  }
}

// ---------- lamp state for the renderer: 0 off, 1 on, 2 slow blink, 3 fast blink ----------
function lampState(id) {
  const g = game;
  if (g.state === 'attract' || g.state === 'over') {
    // attract show: a slow sweep down the table
    const l = INSERTS.find(q => q.id === id);
    const ph = (g.t * 6 - (l ? l.y : 0)) % 900;
    return ph > 0 && ph < 140 ? 1 : 0;
  }
  if (g.tilted) return 0;
  switch (id) {
    case 'rampL': return g.mb ? 3 : g.mission && g.mission.def.on === 'ramp' ? 2 : g.combo.last === 'ridge' && g.t - g.combo.t < 240 ? 3 : 0;
    case 'rampR': return g.mb ? 3 : g.mission && g.mission.def.on === 'ramp' ? 2 : g.combo.last === 'supply' && g.t - g.combo.t < 240 ? 3 : 0;
    case 'jackL': case 'jackR': return g.mb ? 2 : 0;
    case 'bunker': return g.lockLit ? 3 : g.missionLit ? 2 : 0;
    case 'orbit': return g.extraLit ? 3 : g.orbits > 0 ? 1 : 0;
    case 'extra': return g.extraLit ? 2 : 0;
    case 'ammo': return (g.arm >= 3 || g.superLit) ? 3 : g.cannon.state !== 'idle' ? 1 : 0;
    case 'kickback': return g.kickback ? 1 : 0;
    case 'again': return g.extraBalls > 0 ? 1 : g.ballSave > 0 && g.plungedOnce ? (g.ballSave < 120 ? 3 : 2) : 0;
    case 'inL': case 'inR': return 0;
    case 'outL': case 'outR': return 0;
  }
  if (id.startsWith('lock')) { const i = +id[4]; return i < g.locks ? 1 : i === g.locks && g.lockLit ? 3 : 0; }
  if (id.startsWith('arm')) { const i = +id[3]; return g.mb ? (g.superLit ? 3 : 0) : i < g.arm ? (g.arm >= 3 ? 2 : 1) : 0; }
  if (id.startsWith('mis')) { const i = +id[3]; return g.mission && g.mission.id === i ? 3 : g.missionsWon[i] ? 1 : (g.missionLit && g.nextMission === i) ? 2 : 0; }
  if (id.startsWith('bx')) { const i = +id[2]; return i + 2 <= g.bonusX ? 1 : 0; }
  if (id.startsWith('lane')) { const i = +id[4]; return g.lanes[i] ? 1 : g.skillLane === i && g.skillT > 0 ? 3 : g.skillLane === i && !g.plungedOnce ? 3 : 0; }
  if (id.startsWith('cmd')) {
    const i = +id[3];
    if (g.cannon.state === 'aim' || g.cannon.state === 'load') return g.cannon.target === i ? 3 : 0;
    return g.cmdLit[i] ? 1 : 0;
  }
  return 0;
}

// lane change: flippers rotate the lit top lanes
function laneChange(dir) {
  if (game.state !== 'play' || game.tilted || !game.lanes.some(Boolean) || game.lanes.every(Boolean)) return;
  const l = game.lanes;
  game.lanes = dir < 0 ? [l[1], l[2], l[0]] : [l[2], l[0], l[1]];
}

// ---------- the idle (score) and attract display scenes ----------
function scoreScene(t, d) {
  const g = game;
  if (g.state === 'play' || g.state === 'bonus') {
    d.score(g.score, 3);
    d.text('BALL ' + g.ball, 2, 24, 1, 2, 'l');
    let st = '';
    if (g.mission) st = g.mission.def.name + ' ' + Math.ceil(g.mission.left / 60);
    else if (g.special) st = g.special.def.name + ' ' + Math.ceil(g.special.left / 60);
    else if (g.mb) st = g.superLit ? 'SUPER LIT' : 'JACKPOTS ' + g.jackpots;
    else if (g.lockLit) st = 'LOCK LIT';
    else if (g.arm >= 3) st = 'CANNON ARMED';
    else if (g.missionLit) st = 'MISSION LIT';
    else if (g.extraBalls) st = 'SHOOT AGAIN';
    if (st) d.text(st, 126, 24, 1, (t >> 4) % 2 && !g.mission ? 2 : 3, 'r');
    if (g.tiltWarn && g.state === 'play') d.text('!'.repeat(g.tiltWarn), 64, 24, 1, 3);
    return;
  }
  if (g.state === 'over' && g.entry) {
    const e = g.entry;
    d.text('GREAT SCORE', 64, 1, 1, 3);
    d.text('ENTER INITIALS', 64, 9, 1, 2);
    for (let i = 0; i < 3; i++) {
      const ch = INITIAL_CHARS[e.letters[i]];
      const show = i !== e.pos || (t >> 3) % 2;
      if (show) d.text(ch === '<' ? '<' : ch, 52 + i * 12, 18, 1, i === e.pos ? 3 : 2);
      if (i === e.pos) d.fill(51 + i * 12, 26, 7, 1, 3);
    }
    return;
  }
  // attract: title, scores, last game, a convoy
  const cyc = Math.floor(t / 240) % 4, u = t % 240;
  if (cyc === 0) { Scenes.boom('WARHEAD', 'WASTELAND PINBALL')(u, d); }
  else if (cyc === 1) {
    d.text('HIGH SCORES', 64, 0, 1, 3);
    game.hiscores.slice(0, 3).forEach(([n, s], i) => { d.text((i + 1) + ' ' + n, 4, 9 + i * 8, 1, 2, 'l'); d.text(fmt(s), 124, 9 + i * 8, 1, 3, 'r'); });
  } else if (cyc === 2) { d.text('LAST GAME', 64, 2, 1, 2); d.score(game.last, 13); }
  else Scenes.convoy('PRESS START', 'SURVIVORS VS SERIES 9')(u, d);
}
DMD.idle = scoreScene;
