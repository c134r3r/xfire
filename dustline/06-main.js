'use strict';
// ============================================================
// DUSTLINE - main: loop, input, campaign turn flow, panels
// ============================================================
const $ = (id) => document.getElementById(id);
const canvas = $('game'), ctx = canvas.getContext('2d');
const DPR = Math.min(window.devicePixelRatio || 1, 2);
const PANEL = 340;
let W = 0, H = 0;

const game = {
  mode: 'menu',        // menu | map | ai | prompt | battle | over
  paused: false, selArmy: null, time: 0, busy: false
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const waitMap = async () => { while (MapView.busy()) await wait(50); };

function resize() {
  W = Math.floor(window.innerWidth * DPR); H = Math.floor(window.innerHeight * DPR);
  canvas.width = W; canvas.height = H;
}
window.addEventListener('resize', resize);
resize();

// ---------- panels ----------
const show = (id, on) => $(id).classList.toggle('hidden', !on);
function setPhase(txt) { show('phase', !!txt); if (txt) $('phase').textContent = txt; }

function refreshSide() {
  const s = Camp.s;
  if (!s) return;
  const me = s.player, F = FACTIONS[me];
  $('turnLbl').textContent = `TURN ${String(s.turn).padStart(2, '0')}`;
  $('oil').innerHTML = `${s.oil[me]}<small>bbl</small>`;
  const { inc, cut } = Camp.income(me);
  $('income').innerHTML = `<span style="color:var(--good)">+${inc}/turn</span>` + (cut ? `<br><span style="color:var(--bad)">−${cut} cut off</span>` : '');
  const can = Camp.canRecruit(me) && game.mode === 'map';
  const capArmy = Camp.armyAt(Camp.capital(me));
  document.querySelectorAll('.rbtn').forEach((b) => {
    const t = b.dataset.type;
    b.innerHTML = `${F.units[t]}<small>${UNIT[t].cost} oil</small>`;
    const full = false;
    b.disabled = !can || s.oil[me] < UNIT[t].cost || full;
  });
  $('recruitLbl').textContent = `Recruit at ${F.capital}`;
  $('endTurn').disabled = game.mode !== 'map';
  // info: selected army or hovered region
  const a = game.selArmy, r = a ? a.r : MapView.hover;
  let html = '';
  if (r >= 0) {
    const d = RDEF[r], reg = s.regions[r], own = reg.owner;
    html += `<div class="row" style="margin-bottom:4px"><b>${d.name}</b><span class="tag">${d.type}</span></div>`;
    html += `<div>${own ? `<span class="fac" style="color:${FACTIONS[own].ui}">${FACTIONS[own].name}</span>` : 'unclaimed'}`;
    if (RVALUE[d.type]) html += ` · ${RVALUE[d.type]} oil a turn`;
    if (d.river) html += ' · oil channel';
    html += '</div>';
    if (reg.storm) html += '<div style="color:var(--warn)">Dust storm: no movement this turn</div>';
    if (reg.cache) html += '<div style="color:var(--warn)">Supply drop: +150 oil to whoever gets there</div>';
    const ar = a || Camp.armyAt(r);
    if (ar) {
      const U = FACTIONS[ar.side].units;
      html += `<div style="margin-top:6px"><span class="fac" style="color:${FACTIONS[ar.side].ui}">${ar.side === me ? 'YOUR ARMY' : FACTIONS[ar.side].name}</span>${ar.moved && ar.side === me ? ' · has moved' : ''}</div>`;
      html += TYPES.map((t) => `<div><span class="num">${String(ar[t]).padStart(2, '\u2007')}</span>&nbsp; ${U[t]}</div>`).join('');
    }
  } else html = 'Pick an army - or look around the wasteland.';
  $('info').innerHTML = html;
  updateCoach();
  $('log').innerHTML = s.log.map((l) => `<div class="${l.kind}"><i>T${l.t}</i>${l.msg}</div>`).join('');
}

// ---------- map coach: a short walkthrough for the first campaign ----------
function updateCoach() {
  const el = $('coach'), s = Camp.s;
  if (!s || game.mode === 'menu' || game.mode === 'over' || store.get('coachMap', false)) { show('coach', false); return; }
  const me = s.player, moved = s.armies.some((a) => a.side === me && a.moved);
  let step, head, body;
  if (game.mode === 'ai') { show('coach', false); return; }
  if (s.turn === 1 && game.selArmy) { step = 2; head = 'Choose a destination'; body = 'Glowing regions are in reach. <b>Gold</b>: march in or capture. <b>Red</b>: an enemy army - that means battle.'; }
  else if (s.turn === 1 && !moved) { step = 1; head = 'Pick an army'; body = 'Click one of your armies - the discs with the numbers <b>infantry · raiders · guns</b>.'; }
  else if (s.turn === 1) { step = 3; head = 'Spend and end the turn'; body = 'Every army moves once per turn. Recruit at your capital on the right, then <b>End turn</b> (Enter).'; }
  else { step = 4; head = 'Keep the oil flowing'; body = 'Oil only arrives through a chain of your own regions. A field marked <b>CUT OFF</b> pays nothing - cut theirs the same way. Capture their capital to win.'; }
  el.innerHTML = `<div class="ch"><span>${step}/4 · ${head}</span><button id="coachX" title="Hide tips">Hide tips</button></div><p>${body}</p>` + (step === 4 ? '<button class="btn" id="coachOk" style="height:36px;margin-top:10px">Got it</button>' : '');
  show('coach', true);
  $('coachX').onclick = () => { store.set('coachMap', true); show('coach', false); };
  if ($('coachOk')) $('coachOk').onclick = () => { store.set('coachMap', true); show('coach', false); };
}
// what a click on the hovered region would do
function mapTip(mx, my, r) {
  const el = $('tip'), s = Camp.s;
  if (r < 0 || game.mode !== 'map') { show('tip', false); return; }
  const d = RDEF[r], a = game.selArmy, reg = s.regions[r];
  let act = '', cls = '';
  if (a && r !== a.r) {
    const it = Camp.intent(a, r);
    if (!it) act = MapGeo.adj[a.r].includes(r) ? 'Cannot move (storm)' : 'Out of reach - one region per turn';
    else if (it.kind === 'battle') {
      const q = armyPower(a) / Math.max(0.1, armyPower(it.other) * 1.1);
      act = `Attack · odds ${q > 1.5 ? 'good' : q > 1.05 ? 'slightly ours' : q > 0.8 ? 'even' : 'poor'}`; cls = 'bad';
    } else if (it.kind === 'capture') act = `Capture${RVALUE[d.type] ? ` · +${RVALUE[d.type]} oil/turn` : ''}${reg.cache ? ' · supply drop' : ''}`, cls = 'good';
    else if (it.kind === 'merge') act = 'Join the army there';
    else act = 'March';
    act += it ? '<small>click · shift-click sends half</small>' : '';
  } else {
    const b = Camp.armyAt(r);
    if (b && b.side === s.player) act = b.moved ? 'Has moved this turn' : 'Click to select';
    else act = reg.owner ? FACTIONS[reg.owner].name : 'Unclaimed';
  }
  el.innerHTML = `<b>${d.name}</b><span class="${cls}">${act}</span>`;
  el.style.transform = `translate(${Math.round(mx / DPR + 16)}px, ${Math.round(my / DPR + 18)}px)`;
  show('tip', true);
}

// ---------- menu ----------
function menu() {
  game.mode = 'menu'; game.selArmy = null;
  show('menuScreen', true); show('side', false); show('endScreen', false); setPhase(''); show('tip', false); show('coach', false);
  show('contBtn', !!store.get('save', null));
  Music.setMode('menu');
}
function beginCampaign(fresh) {
  Snd.init(); Music.start();
  if (fresh) {
    const fac = document.querySelector('input[name=fac]:checked').value;
    const diff = document.querySelector('input[name=diff]:checked').value;
    Camp.newGame(fac, diff);
  } else if (!Camp.load()) { menu(); return; }
  MapView.init();
  show('menuScreen', false); show('side', true);
  game.mode = 'map'; game.selArmy = null;
  Music.setMode('map');
  setPhase(`${FACTIONS[Camp.s.player].name} · YOUR MOVE`);
  refreshSide();
}
$('newBtn').addEventListener('click', () => { if (store.get('save', null) && !confirm('Start a new campaign? The saved one is lost.')) return; beginCampaign(true); });
$('contBtn').addEventListener('click', () => beginCampaign(false));
$('againBtn').addEventListener('click', () => { show('endScreen', false); menu(); });

// ---------- player actions on the map ----------
function clickRegion(r, shift) {
  const s = Camp.s;
  if (game.mode !== 'map' || r < 0) return;
  const a = game.selArmy;
  if (a && r !== a.r) {
    const it = Camp.intent(a, r);
    if (it) {
      let mover = a;
      if (shift) { mover = Camp.splitOff(a); if (!mover) { Snd.deny(); return; } }
      if (it.kind === 'battle') { promptBattle(mover, it.other, mover !== a ? a : null); return; }
      const from = mover.r;
      Camp.doMove(mover, r);
      if (mover.r === r) MapView.animate(mover, from, r);
      Snd.march();
      game.selArmy = null;
      Camp.save();
      checkOver();
      refreshSide();
      return;
    }
  }
  const b = Camp.armyAt(r);
  if (b && b.side === s.player && !b.moved) { game.selArmy = b; Snd.click(); }
  else { game.selArmy = null; if (b && b.side === s.player) Snd.deny(); }
  refreshSide();
}
document.querySelectorAll('.rbtn').forEach((b) => b.addEventListener('click', () => {
  if (game.mode !== 'map') return;
  if (Camp.recruit(Camp.s.player, b.dataset.type)) { Snd.coins(); MapView.ping(Camp.capital(Camp.s.player), FACTIONS[Camp.s.player].ui); Camp.save(); }
  else Snd.deny();
  refreshSide();
}));
$('endTurn').addEventListener('click', () => endTurn());

// ---------- battles ----------
let pending = null;
function promptBattle(att, def, splitFrom) {
  const s = Camp.s, playerAtt = att.side === s.player;
  const mine = playerAtt ? att : def, theirs = playerAtt ? def : att;
  pending = { att, def, splitFrom };
  game.mode = 'prompt';
  const R = RDEF[def.r];
  $('bpTitle').textContent = playerAtt ? `ATTACK ${R.name}` : `${R.name} UNDER ATTACK`;
  $('bpSub').textContent = (R.river ? 'Fought across an oil channel - one bridge' : 'Open ground') + (playerAtt ? '' : ` · ${FACTIONS[att.side].name} are coming`);
  const card = (a, el) => {
    const F = FACTIONS[a.side];
    $(el).innerHTML = `<h3 style="color:${F.ui}">${a.side === s.player ? 'YOU' : F.name}</h3>` + TYPES.map((t) => `<div><b>${a[t]}</b> ${F.units[t]}</div>`).join('');
  };
  card(mine, 'bpL'); card(theirs, 'bpR');
  const r = armyPower(mine) / Math.max(0.1, armyPower(theirs) * (playerAtt ? 1.1 : 1 / 1.1));
  $('bpOdds').textContent = r > 1.5 ? 'Odds: clearly in our favour' : r > 1.05 ? 'Odds: slightly ours' : r > 0.8 ? 'Odds: even' : r > 0.55 ? 'Odds: against us' : 'Odds: hopeless on paper';
  show('bpCancel', playerAtt);
  show('battlePrompt', true);
  Snd.radio();
  refreshSide();
  return new Promise((res) => { pending.done = res; });
}
function closePrompt() { show('battlePrompt', false); }
$('bpCancel').addEventListener('click', () => {
  const p = pending; if (!p) return;
  closePrompt();
  if (p.splitFrom) { for (const t of TYPES) p.splitFrom[t] += p.att[t]; Camp.removeArmy(p.att); }
  pending = null; game.mode = 'map'; game.selArmy = null; refreshSide();
  if (p.done) p.done();
});
$('bpAuto').addEventListener('click', () => {
  const p = pending; if (!p) return;
  closePrompt();
  const r = Camp.simulate(p.att, p.def);
  afterBattle(p, r.winner, r.att, r.def, 'Simulated');
});
$('bpFight').addEventListener('click', () => {
  const p = pending; if (!p) return;
  closePrompt();
  const s = Camp.s, playerAtt = p.att.side === s.player;
  const mine = playerAtt ? p.att : p.def, theirs = playerAtt ? p.def : p.att;
  const R = RDEF[p.def.r];
  game.mode = 'battle'; show('side', false); setPhase(''); show('tip', false); show('coach', false);
  Music.setMode('battle');
  Battle.start({
    left: { fac: mine.side, inf: mine.inf, veh: mine.veh, art: mine.art },
    right: { fac: theirs.side, inf: theirs.inf, veh: theirs.veh, art: theirs.art },
    river: !!R.river, region: R.name, kind: R.type, attacker: playerAtt ? 'L' : 'R',
    onEnd: (res) => {
      const winSide = res.winner === 'L' ? mine.side : theirs.side;
      const attLeft = playerAtt ? res.L : res.R, defLeft = playerAtt ? res.R : res.L;
      show('side', true);
      Music.setMode('map');
      afterBattle(p, winSide, attLeft, defLeft, 'Battle');
    }
  });
});
function afterBattle(p, winner, attLeft, defLeft, how) {
  const s = Camp.s, R = RDEF[p.def.r], playerWon = winner === s.player;
  const involved = p.att.side === s.player || p.def.side === s.player;
  const from = p.att.r;
  Camp.applyBattle(p.att, p.def, attLeft, defLeft, winner);
  if (p.att.r !== from && s.armies.includes(p.att)) MapView.animate(p.att, from, p.att.r);
  if (involved) Camp.log(`${how} at ${R.name}: ${playerWon ? 'won' : 'lost'}.`, playerWon ? 'good' : 'bad');
  MapView.ping(p.def.r !== undefined ? RDEF.indexOf(R) : 0, playerWon ? '#9be05a' : '#ff5a40');
  pending = null; game.selArmy = null;
  game.mode = game.aiTurn ? 'ai' : 'map';
  Camp.save();
  refreshSide();
  if (p.done) p.done();
  checkOver();
}
function checkOver() {
  const s = Camp.s;
  if (!s.over) return false;
  game.mode = 'over';
  const win = s.over.winner === s.player;
  store.del('save');
  setTimeout(() => {
    $('endTitle').textContent = win ? 'VICTORY' : 'DEFEAT';
    $('endSub').textContent = win ? `${FACTIONS[s.ai].capital} has fallen. The pipelines are yours.` : `${FACTIONS[s.player].capital} has fallen.`;
    const held = s.regions.filter((r) => r.owner === s.player).length;
    $('endStats').innerHTML = `<div>Turns<b>${s.turn}</b></div><div>Won<b>${s.stats.won}</b></div><div>Lost<b>${s.stats.lost}</b></div><div>Regions<b>${held}</b></div>`;
    show('endScreen', true); show('side', false); setPhase('');
    Music.setMode('menu');
    Snd.sting(win);
  }, 900);
  return true;
}

// ---------- turn flow ----------
async function endTurn() {
  if (game.mode !== 'map') return;
  const s = Camp.s;
  game.selArmy = null; game.mode = 'ai'; game.aiTurn = true;
  refreshSide();
  // our convoys roll
  const mine = Camp.collect(s.player);
  MapView.convoy(mine.routes);
  if (mine.inc) { Snd.coins(); Camp.log(`Pipelines delivered ${mine.inc} oil.`); }
  setPhase('CONVOYS ROLLING');
  await wait(400); await waitMap();
  // the enemy moves
  setPhase(`${FACTIONS[s.ai].name} ARE MOVING`);
  Camp.startTurnFor(s.ai);
  let guard = 30;
  while (guard-- > 0 && !s.over) {
    const m = Camp.aiNextMove();
    if (!m) break;
    const it = Camp.intent(m.a, m.to);
    if (!it) { m.a.moved = true; continue; }
    if (it.kind === 'battle') {
      const def = it.other;
      MapView.ping(m.to, '#ff5a40');
      if (def.side === s.player) {
        await wait(300);
        await promptBattle(m.a, def, null);
        while (game.mode === 'battle' || game.mode === 'prompt') await wait(100);
      } else {
        // AI against Series 9 drones: settled off-screen
        const r = Camp.simulate(m.a, def);
        Camp.applyBattle(m.a, def, r.att, r.def, r.winner);
        Camp.log(`${FACTIONS[s.ai].name} ${r.winner === s.ai ? 'cleared' : 'failed against'} the drones at ${RDEF[m.to].name}.`);
      }
      await wait(250);
    } else {
      const from = m.a.r;
      Camp.doMove(m.a, m.to);
      if (m.a.r === m.to) MapView.animate(m.a, from, m.to);
      await wait(380);
    }
    refreshSide();
    if (s.over) break;
  }
  if (checkOver()) return;
  const theirs = Camp.collect(s.ai);
  Camp.aiRecruit();
  MapView.convoy(theirs.routes);
  await wait(300); await waitMap();
  // a new round
  s.turn++;
  const ev = Camp.events();
  ev.forEach((e) => MapView.ping(e.r, e.kind === 's9' ? '#6fd0ff' : e.kind === 'storm' ? '#c09050' : '#ffcf6a'));
  if (ev.length) Snd.radio();
  Camp.startTurnFor(s.player);
  game.aiTurn = false; game.mode = 'map';
  setPhase(`TURN ${s.turn} · YOUR MOVE`);
  Camp.save();
  refreshSide();
}

// ---------- pause ----------
function setPaused(p) {
  if (game.mode === 'menu' || game.mode === 'over') return;
  game.paused = p; show('pauseScreen', p);
  $('pauseSub').textContent = game.mode === 'battle' ? 'Quitting now abandons the battle - the campaign resumes from the start of this turn' : 'The campaign is saved each turn';
}
$('resumeBtn').addEventListener('click', () => setPaused(false));
$('musicToggleBtn').addEventListener('click', () => Music.toggle());
Music.label();
$('quitBtn').addEventListener('click', () => {
  setPaused(false);
  Battle.active = false; Battle.over = null;
  game.aiTurn = false; pending = null; show('battlePrompt', false);
  menu();
});

// ---------- input ----------
function battleMouse(e) {
  const r = canvas.getBoundingClientRect();
  const mx = (e.clientX - r.left) * DPR, my = (e.clientY - r.top) * DPR;
  Battle.mouse.x = mx; Battle.mouse.y = my; Battle.mouse.in = true;
  Battle.mouse.wx = mx / BattleView.z + Battle.cam.x; Battle.mouse.wy = my / BattleView.z - SKY;
}
const enemyAt = (wx, wy) => Battle.units.find((u) => u.alive && u.side === 'R' && dist(u.x, u.y - 16, wx, wy) < UNIT[u.type].radius + 16) || null;
const ownAt = (wx, wy) => Battle.units.find((u) => u.alive && u.side === 'L' && dist(u.x, u.y - 16, wx, wy) < UNIT[u.type].radius + 16) || null;
const cardAt = (mx, my) => { for (const t of TYPES) { const r = BattleView.cardRects[t]; if (r && mx / DPR >= r[0] && mx / DPR <= r[0] + r[2] && my / DPR >= r[1] && my / DPR <= r[1] + r[3]) return t; } return null; };
canvas.addEventListener('mousemove', (e) => {
  if (game.mode === 'battle') {
    battleMouse(e);
    const B = Battle;
    if (B.drag && Math.hypot(B.mouse.x - B.drag.sx, B.mouse.y - B.drag.sy) > 6 * DPR) B.drag.moved = true;
    B.hoverEnemy = enemyAt(B.mouse.wx, B.mouse.wy);
    canvas.style.cursor = B.hoverEnemy && B.liveSel().length ? 'crosshair' : (ownAt(B.mouse.wx, B.mouse.wy) || cardAt(B.mouse.x, B.mouse.y)) ? 'pointer' : 'default';
    return;
  }
  if (!Camp.s || game.mode === 'menu') return;
  const r = canvas.getBoundingClientRect();
  const mx = (e.clientX - r.left) * DPR, my = (e.clientY - r.top) * DPR;
  const h = MapView.pick(mx, my);
  if (h !== MapView.hover) { MapView.hover = h; refreshSide(); }
  mapTip(mx, my, h);
  canvas.style.cursor = h >= 0 ? 'pointer' : 'default';
});
canvas.addEventListener('mouseleave', () => { Battle.mouse.in = false; show('tip', false); });
window.addEventListener('mouseup', (e) => {
  const B = Battle, d = B.drag;
  if (game.mode !== 'battle' || !d || e.button !== 0) return;
  B.drag = null;
  if (d.moved) { B.selectBox(d.wx, d.wy, B.mouse.wx, B.mouse.wy, d.add); return; }
  const own = ownAt(B.mouse.wx, B.mouse.wy);
  if (own) B.select(own.type, d.add);
});
canvas.addEventListener('contextmenu', (e) => e.preventDefault());
canvas.addEventListener('mousedown', (e) => {
  if (game.paused) return;
  Snd.init();
  if (game.mode === 'battle') {
    battleMouse(e);
    if (Battle.over) return;
    const { wx, wy } = Battle.mouse;
    if (e.button === 0) {
      const card = cardAt(Battle.mouse.x, Battle.mouse.y);
      if (card) { Battle.select(card, e.shiftKey); return; }
      Battle.drag = { sx: Battle.mouse.x, sy: Battle.mouse.y, wx, wy, moved: false, add: e.shiftKey };
    } else if (e.button === 2) {
      const foe = enemyAt(wx, wy);
      if (foe) Battle.orderAttack(foe); else Battle.orderGround(wx, wy, e.shiftKey);
    }
    return;
  }
  if (game.mode !== 'map') return;
  const r = canvas.getBoundingClientRect();
  if (e.button === 2) { game.selArmy = null; refreshSide(); return; }
  clickRegion(MapView.pick((e.clientX - r.left) * DPR, (e.clientY - r.top) * DPR), e.shiftKey);
});
window.addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (k === 'p' || k === 'escape') {
    if (game.mode === 'map' && game.selArmy && k === 'escape') { game.selArmy = null; refreshSide(); return; }
    setPaused(!game.paused); e.preventDefault(); return;
  }
  if (k === 'm') { Snd.setMuted(!Snd.muted); return; }
  if (game.paused) return;
  if (game.mode === 'battle') {
    Battle.keys[k] = true;
    if (e.repeat) { if ([' ', 'tab'].includes(k)) e.preventDefault(); return; }
    const dg = e.code === 'Digit1' || e.code === 'Numpad1' ? 'inf' : e.code === 'Digit2' || e.code === 'Numpad2' ? 'veh' : e.code === 'Digit3' || e.code === 'Numpad3' ? 'art' : null;
    if (dg) Battle.select(dg, e.shiftKey);
    else if (k === 'q') Battle.selectAll();
    else if (k === 'tab') Battle.cycle();
    else if (k === ' ') Battle.volley();
    else if (k === 'r' && !Battle.over) { if (confirm('Retreat? The army falls back with what is left.')) Battle.retreat(); }
    if ([' ', 'tab', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) e.preventDefault();
    return;
  }
  if (game.mode === 'map' && k === 'enter') { e.preventDefault(); endTurn(); }
});
window.addEventListener('keyup', (e) => { Battle.keys[e.key.toLowerCase()] = false; });
window.addEventListener('blur', () => { Battle.keys = {}; });

// ---------- loop ----------
let last = performance.now(), acc = 0;
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000); last = now;
  if (!game.paused) {
    game.time += dt;
    if (game.mode === 'battle' || (Battle.active && Battle.over)) {
      acc += dt;
      while (acc >= TICK) { Battle.update(TICK); acc -= TICK; }
    } else MapView.update(dt);
  }
  if (game.mode === 'battle' && Battle.groups) BattleView.draw(ctx, W, H, game.time);
  else if (Camp.s && game.mode !== 'menu') {
    MapView.layout(W, H, PANEL * DPR);
    MapView.draw(ctx, W, H, game.time, { selArmy: game.selArmy });
  } else {
    ctx.fillStyle = '#120c0a'; ctx.fillRect(0, 0, W, H);
  }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// ---------- boot ----------
menu();
// browsers only allow sound after a first click or key
const unlock = () => { Music.start(); window.removeEventListener('pointerdown', unlock); window.removeEventListener('keydown', unlock); };
window.addEventListener('pointerdown', unlock); window.addEventListener('keydown', unlock);
Sprites.load().then(() => {
  $('newBtn').disabled = false;
  $('loadLbl').textContent = '';
});
