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
  paused: false, selArmy: null, time: 0, busy: false, epoch: 0
};
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const waitMap = async () => { while (MapView.busy()) await wait(50); };

function resize() {
  const [w, h] = TOUCH ? Pads.stage(Pads.mode || 'menu') : [window.innerWidth, window.innerHeight];   // a phone keeps room for its buttons
  W = Math.floor(w * DPR); H = Math.floor(h * DPR);
  canvas.width = W; canvas.height = H;
  if (TOUCH) { canvas.style.width = w + 'px'; canvas.style.height = h + 'px'; document.body.style.setProperty('--stage', h + 'px'); }
}
window.addEventListener('resize', resize);
resize();

// ---------- panels ----------
const show = (id, on) => { $(id).classList.toggle('hidden', !on); modality(); };
// One dialog at a time owns the keyboard: whatever lies behind it is inert.
// Later entries lie on top, the pause screen over everything.
const DIALOGS = ['menuScreen', 'battlePrompt', 'miniPrompt', 'endScreen', 'pauseScreen'];
function modality() {
  const top = DIALOGS.filter((id) => !$(id).classList.contains('hidden')).pop();
  for (const id of DIALOGS) $(id).inert = id !== top;
  $('side').inert = $('coach').inert = !!top;
}
modality();
function setPhase(txt) { show('phase', !!txt); if (txt) $('phase').textContent = txt; }

// an army that can do nothing more this turn
const spent = (a) => a.moved || Camp.s.regions[a.r].storm > 0;

// a unit rendered into an <img>, and names in normal case for running text
const unitImg = (t, fac, w, h, dir = t === 'inf' ? 0 : 15) => Sprites.loaded ? `<img src="${Sprites.portraitURL(t, fac, w, h, dir)}" width="${w}" height="${h}" alt="">` : '';
const title = (n) => n.toLowerCase().replace(/(^|[\s-])\w/g, (c) => c.toUpperCase());

function refreshSide() {
  const s = Camp.s;
  if (!s) return;
  const me = s.player, F = FACTIONS[me];
  $('turnLbl').textContent = `Turn ${s.turn}`;
  $('oil').innerHTML = `${s.oil[me]}<small>barrels</small>`;
  const { inc, cut } = Camp.income(me);
  $('income').innerHTML = `<span style="color:var(--good)">+${inc} a turn</span>` + (cut ? `<br><span style="color:var(--bad)">−${cut} cut off</span>` : '');
  const can = Camp.canRecruit(me) && game.mode === 'map';
  const cap = Camp.capital(me), home = Camp.armyAt(cap);
  document.querySelectorAll('.rbtn').forEach((b) => {
    const t = b.dataset.type, to = Camp.recruitRegion(me, t), there = to >= 0 ? Camp.armyAt(to) : home;
    // how full the army is that takes the next recruit, and where it stands
    const room = to < 0 ? 'No room' : `${there ? there[t] : 0}/${ARMY_MAX[t]}`;
    const where = to >= 0 && to !== cap ? `<em>to ${title(RDEF[to].name)}</em>` : '';
    b.innerHTML = `${F.units[t]}${unitImg(t, me, 78, t === 'inf' ? 40 : 38)}<small>${UNIT[t].cost} oil<i>${room}</i></small>${where}`;
    b.disabled = !can || to < 0 || s.oil[me] < UNIT[t].cost;
  });
  $('recruitLbl').textContent = `Recruit at ${title(F.capital)}`;
  $('recruitNote').textContent = `Limit per army: ${TYPES.map((t) => ARMY_MAX[t]).join(' / ')}. A full garrison musters recruits next door.`;
  $('endTurn').disabled = game.mode !== 'map';
  const rt = game.mode === 'map' ? Camp.raidTarget(game.selArmy) : -1;
  show('raidBtn', rt >= 0);
  if (TOUCH) { const a = game.selArmy; show('halfBtn', game.mode === 'map' && !!a && armySize(a) > 1); $('halfBtn').textContent = Pads.half ? 'Sending half' : 'Send half'; $('halfBtn').classList.toggle('on', Pads.half); }
  if (rt >= 0) $('raidBtn').textContent = `Raid the convoy at ${title(RDEF[rt].name)}`;
  // info: selected army or hovered region
  const a = game.selArmy, r = a ? a.r : MapView.hover;
  let html = '';
  if (r >= 0) {
    const d = RDEF[r], reg = s.regions[r], own = reg.owner;
    html += `<div class="row"><h2>${d.name}</h2><span class="tag">${{ capital: 'Capital', field: 'Oil field', town: 'Town', waste: 'Wasteland' }[d.type]}</span></div>`;
    html += `<div>${own ? `<span class="fac-n" style="color:${FACTIONS[own].ui}">${title(FACTIONS[own].name)}</span>` : 'Unclaimed'}`;
    if (RVALUE[d.type]) html += `, ${RVALUE[d.type]} oil a turn`;
    if (d.river) html += ', oil channel';
    html += '</div>';
    if (reg.storm) html += '<div style="color:var(--warn)">Dust storm: no movement this turn</div>';
    if (reg.cache) html += '<div style="color:var(--warn)">Supply drop: +150 oil to whoever gets there</div>';
    const ar = a || Camp.armyAt(r);
    if (ar) {
      html += `<div style="margin-top:7px"><span class="fac-n" style="color:${FACTIONS[ar.side].ui}">${ar.side === me ? 'Your army' : `${title(FACTIONS[ar.side].name)} army`}</span>${ar.side === me && spent(ar) ? `, <span style="color:var(--warn)">${ar.moved ? 'done for this turn' : 'held by the storm'}</span>` : ''}</div>`;
      html += `<div class="army">${TYPES.map((t) => `<div class="${ar[t] ? '' : 'none'}" title="${FACTIONS[ar.side].units[t]}"><b>${ar[t]}${ar.side === me ? `<small>/${ARMY_MAX[t]}</small>` : ''}</b>${unitImg(t, ar.side, t === 'inf' ? 36 : 62, 42)}</div>`).join('')}</div>`;
    }
  } else html = TOUCH ? 'Tap one of your armies, or a region to see what it is worth.' : 'Pick an army, or point at a region to see what it is worth.';
  $('info').innerHTML = html;
  updateCoach();
  $('log').innerHTML = s.log.map((l) => `<div class="${l.kind}"><i>${l.t}</i><span>${l.msg.replace(/\b[A-Z][A-Z' ]*[A-Z](?: \d+)?\b/g, title)}</span></div>`).join('');
}

// ---------- map coach: a short walkthrough for the first campaign ----------
function updateCoach() {
  const el = $('coach'), s = Camp.s;
  if (!s || game.mode !== 'map' || store.get('coachMap', false)) { show('coach', false); return; }
  const me = s.player, moved = s.armies.some((a) => a.side === me && a.moved);
  let step, head, body;
  if (s.turn === 1 && game.selArmy) { step = 2; head = 'Choose a destination'; body = 'Glowing regions are in reach. <b>Gold</b>: march in or capture. <b>Red</b>: an enemy army, and that means battle.'; }
  else if (s.turn === 1 && !moved) { step = 1; head = 'Pick an army'; body = (TOUCH ? 'Tap' : 'Click') + ' one of your armies. The plate below it counts <b>infantry, raiders and guns</b>.'; }
  else if (s.turn === 1) { step = 3; head = 'Spend and end the turn'; body = TOUCH ? 'Every army moves once per turn. Recruit at your capital, then <b>End turn</b>.' : 'Every army moves once per turn. Recruit at your capital on the right, then <b>End turn</b> (Enter).'; }
  else { step = 4; head = 'Keep the oil flowing'; body = 'Oil only arrives through a chain of your own regions. A field marked <b>Cut off</b> pays nothing. Cut theirs the same way. Capture their capital to win.'; }
  el.innerHTML = `<div class="ch"><span><em>${step} of 4</em>${head}</span><button id="coachX" title="Hide tips">Hide tips</button></div><p>${body}</p>` + (step === 4 ? '<button class="btn" id="coachOk" style="height:36px;margin-top:10px">Got it</button>' : '');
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
    if (!it) act = MapGeo.adj[a.r].includes(r) ? 'Cannot move (storm)' : 'Out of reach: one region per turn';
    else if (it.kind === 'battle') {
      const q = armyPower(a) / Math.max(0.1, armyPower(it.other) * 1.1);
      act = `Attack, odds ${q > 1.5 ? 'good' : q > 1.05 ? 'slightly ours' : q > 0.8 ? 'even' : 'poor'}`; cls = 'bad';
    } else if (it.kind === 'capture') act = `Capture${RVALUE[d.type] ? `, +${RVALUE[d.type]} oil a turn` : ''}${reg.cache ? ', supply drop' : ''}`, cls = 'good';
    else if (it.kind === 'merge') act = Camp.canJoin(a, it.other) ? 'Join the army there<small>The joined army cannot move again this turn</small>' : 'No room: that army is full', cls = Camp.canJoin(a, it.other) ? '' : 'bad';
    else act = 'March';
    act += it && (it.kind !== 'merge' || Camp.canJoin(a, it.other)) ? '<small>Click to go, Shift+click sends half</small>' : '';
  } else {
    const b = Camp.armyAt(r);
    if (b && b.side === s.player) act = b.moved ? 'Done for this turn<small>It marched, joined or was just raised. It moves again next turn.</small>' : spent(b) ? 'Held by the storm' : 'Click to select';
    else act = reg.owner ? title(FACTIONS[reg.owner].name) : 'Unclaimed';
  }
  el.innerHTML = `<b>${title(d.name)}</b><span class="${cls}">${act}</span>`;
  el.style.transform = `translate(${Math.round(mx / DPR + 16)}px, ${Math.round(my / DPR + 18)}px)`;
  show('tip', true);
}

// ---------- menu ----------
function menu() {
  game.epoch++;                     // any turn still awaiting timers must stop touching the game
  game.mode = 'menu'; game.selArmy = null;
  show('menuScreen', true); show('side', false); show('endScreen', false); setPhase(''); show('tip', false); show('coach', false);
  const saved = !!store.get('save', null);
  show('contBtn', saved); $('newBtn').classList.toggle('secondary', saved);   // one primary action at a time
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
  setPhase('Your move');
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
      if (it.kind === 'merge' && !Camp.canJoin(a, it.other)) { Snd.deny(); return; }
      let mover = a;
      if (shift) { mover = Camp.splitOff(a); if (!mover) { Snd.deny(); return; } }
      if (it.kind === 'battle') { promptBattle(mover, it.other, mover !== a ? a : null); return; }
      if (it.kind === 'capture' && s.regions[r].owner === s.ai && ['town', 'capital'].includes(RDEF[r].type) && mover.inf > 0) {
        promptStorm(mover, r, mover !== a ? a : null); return;
      }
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
  const to = Camp.recruitRegion(Camp.s.player, b.dataset.type);
  if (Camp.recruit(Camp.s.player, b.dataset.type)) { Snd.coins(); MapView.ping(to, FACTIONS[Camp.s.player].ui); Camp.save(); }
  else Snd.deny();
  refreshSide();
}));
$('endTurn').addEventListener('click', () => endTurn());

// ---------- minigames: convoy raid + bunker assault ----------
let miniPending = null;
function openMini(cfg) {
  miniPending = cfg;
  game.mode = 'prompt';
  $('mpEye').textContent = cfg.eye; $('mpTitle').textContent = cfg.title;
  $('mpSub').textContent = cfg.sub; $('mpOdds').innerHTML = cfg.odds.map(([n, t]) => `<div><b>${n}</b>${t}</div>`).join('');
  show('miniPrompt', true); Snd.radio();
  refreshSide();
}
function closeMini(back = true) {
  show('miniPrompt', false);
  if (back) { game.mode = 'map'; game.selArmy = null; }
}
function stormChance(a, r) { return clamp(0.3 + 0.07 * a.inf + 0.05 * a.veh + 0.04 * a.art - (RDEF[r].type === 'capital' ? 0.25 : 0), 0.1, 0.9); }
function promptStorm(a, r, splitFrom) {
  const s = Camp.s, chance = stormChance(a, r);
  openMini({
    kind: 'bunker', a, r, splitFrom,
    eye: 'Fortified ' + RDEF[r].type, title: `Storm ${RDEF[r].name}`,
    sub: `The ${title(FACTIONS[s.ai].name)} have dug in. Fight your way to the blast door and plant a charge. Every soldier you lose costs the army one infantry.`,
    odds: [[Math.min(5, a.inf), 'lives if you lead'], [`${Math.round(chance * 100)} %`, 'chance on auto-resolve'], ['1 to 3', 'infantry lost on auto-resolve']]
  });
}
function promptRaid() {
  const s = Camp.s, a = game.selArmy, r = Camp.raidTarget(a);
  if (r < 0) return;
  openMini({
    kind: 'convoy', a, r,
    eye: 'Pipeline raid', title: `Raid at ${RDEF[r].name}`,
    sub: `A convoy of the ${title(FACTIONS[s.ai].name)} is rolling through. Jump aboard, fight your way to the cab and the load is yours. The army counts as moved.`,
    odds: [[3, 'lives if you lead'], [Math.min(s.oil[s.ai], 120), 'oil to win, 15 more per drum'], ['55 %', 'chance of half the load on auto-resolve']]
  });
}
$('raidBtn').addEventListener('click', () => { if (game.mode === 'map') promptRaid(); });
$('mpCancel').addEventListener('click', () => {
  const m = miniPending; if (!m) return;
  if (m.splitFrom) { for (const t of TYPES) m.splitFrom[t] += m.a[t]; Camp.removeArmy(m.a); }
  miniPending = null; closeMini(); refreshSide();
});
$('mpAuto').addEventListener('click', () => {
  const m = miniPending; if (!m) return;
  closeMini();
  if (m.kind === 'convoy') finishRaid(m, { ok: Math.random() < 0.55, oil: 0 }, 0.5);
  else finishStorm(m, { ok: Math.random() < stormChance(m.a, m.r), deaths: Math.floor(rand(1, 4)) });
});
$('mpGo').addEventListener('click', () => {
  const m = miniPending; if (!m) return;
  closeMini(false);
  const s = Camp.s;
  game.mode = 'mini'; show('side', false); setPhase(''); show('tip', false); show('coach', false);
  Music.setMode('battle');
  Mini.start({
    kind: m.kind, fac: s.player, foe: s.ai, lives: m.kind === 'convoy' ? 3 : Math.min(5, m.a.inf),
    title: RDEF[m.r].name,
    onEnd: (res) => {
      show('side', true); Music.setMode('map');
      game.mode = 'map';
      if (m.kind === 'convoy') finishRaid(m, res, 1); else finishStorm(m, res);
    }
  });
});
function finishRaid(m, res, share) {
  const s = Camp.s;
  s.raided = s.turn; m.a.moved = true;
  const loot = res.ok ? Math.round(Math.min(s.oil[s.ai], 120) * share) : 0;
  s.oil[s.ai] -= loot; s.oil[s.player] += loot + res.oil;
  if (loot + res.oil) { Snd.coins(); MapView.ping(m.r, '#ffcf6a'); }
  Camp.log(res.ok ? `Convoy raided at ${RDEF[m.r].name}: +${loot + res.oil} oil.` : `The raid at ${RDEF[m.r].name} failed${res.oil ? ` (+${res.oil} oil in drums)` : ''}.`, res.ok ? 'good' : 'bad');
  miniPending = null; game.mode = 'map'; game.selArmy = null;
  Camp.save(); refreshSide();
}
function finishStorm(m, res) {
  const a = m.a;
  a.inf = Math.max(0, a.inf - (res.deaths || 0));
  if (armySize(a) === 0) {
    Camp.removeArmy(a);
    Camp.log(`The assault on ${RDEF[m.r].name} was wiped out.`, 'bad');
  } else if (res.ok) {
    const from = a.r;
    Camp.doMove(a, m.r);
    if (a.r === m.r) MapView.animate(a, from, m.r);
    Snd.march();
  } else {
    a.moved = true;
    Camp.log(`The assault on ${RDEF[m.r].name} was beaten back.`, 'bad');
    Camp.regroup(a.r);    // a split-off detachment that failed rejoins its army
  }
  MapView.ping(m.r, res.ok ? '#9be05a' : '#ff5a40');
  miniPending = null; game.mode = 'map'; game.selArmy = null;
  Camp.save(); refreshSide();
  checkOver();
}

// ---------- battles ----------
let pending = null;
function promptBattle(att, def, splitFrom) {
  const s = Camp.s, playerAtt = att.side === s.player;
  const mine = playerAtt ? att : def, theirs = playerAtt ? def : att;
  pending = { att, def, splitFrom };
  game.mode = 'prompt';
  const R = RDEF[def.r];
  $('bpTitle').textContent = playerAtt ? `Attack ${R.name}` : `${R.name} under attack`;
  $('bpSub').textContent = (playerAtt ? '' : `The ${title(FACTIONS[att.side].name)} are coming. `) + (R.river ? 'Fought across an oil channel with a single bridge.' : 'Fought on open ground.');
  const card = (a, el) => {
    const F = FACTIONS[a.side];
    $(el).innerHTML = `<h3 style="color:${F.ui}">${a.side === s.player ? 'You' : F.name}</h3><ul>` + TYPES.map((t) => `<li class="${a[t] ? '' : 'none'}">${unitImg(t, a.side, t === 'inf' ? 38 : 70, 46, a === mine ? (t === 'inf' ? 0 : 15) : (t === 'inf' ? 4 : 5))}<b>${a[t]}</b><span>${F.units[t]}</span></li>`).join('') + '</ul>';
  };
  card(mine, 'bpL'); card(theirs, 'bpR');
  const share = armyPower(mine) / Math.max(0.1, armyPower(mine) + armyPower(theirs)) * 100;
  $('bpBar').innerHTML = `<i style="width:${share}%;background:${FACTIONS[mine.side].team}"></i><i style="width:${100 - share}%;background:${FACTIONS[theirs.side].team}"></i>`;
  const r = armyPower(mine) / Math.max(0.1, armyPower(theirs) * (playerAtt ? 1.1 : 1 / 1.1));
  $('bpOdds').textContent = r > 1.5 ? 'The odds are clearly in our favour.' : r > 1.05 ? 'The odds are slightly ours.' : r > 0.8 ? 'An even fight.' : r > 0.55 ? 'The odds are against us.' : 'Hopeless on paper.';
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
    $('endTitle').textContent = win ? 'Victory' : 'Defeat';
    $('endSub').textContent = win ? `${title(FACTIONS[s.ai].capital)} has fallen. The pipelines are yours.` : `${title(FACTIONS[s.player].capital)} has fallen. The oil flows the other way now.`;
    const held = s.regions.filter((r) => r.owner === s.player).length;
    $('endStats').innerHTML = `<div><b>${s.turn}</b>turns</div><div><b>${s.stats.won}</b>battles won</div><div><b>${s.stats.lost}</b>battles lost</div><div><b>${held}</b>regions held</div>`;
    show('endScreen', true); show('side', false); setPhase('');
    Music.setMode('menu');
    Snd.sting(win);
  }, 900);
  return true;
}

// ---------- turn flow ----------
async function endTurn() {
  if (game.mode !== 'map') return;
  const s = Camp.s, ep = game.epoch, gone = () => ep !== game.epoch;   // quitting to the menu cancels the turn
  game.selArmy = null; game.mode = 'ai'; game.aiTurn = true;
  refreshSide();
  // our convoys roll
  const mine = Camp.collect(s.player);
  MapView.convoy(mine.routes);
  if (mine.inc) { Snd.coins(); Camp.log(`Pipelines delivered ${mine.inc} oil.`); }
  setPhase('Convoys rolling');
  await wait(400); await waitMap();
  if (gone()) return;
  // the enemy moves
  setPhase(`The ${title(FACTIONS[s.ai].name)} are moving`);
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
        if (gone()) return;
        await promptBattle(m.a, def, null);
        while (!gone() && (game.mode === 'battle' || game.mode === 'prompt')) await wait(100);
        if (gone()) return;
      } else {
        // AI against Series 9 drones: settled off-screen
        const r = Camp.simulate(m.a, def);
        Camp.applyBattle(m.a, def, r.att, r.def, r.winner);
        Camp.log(`${FACTIONS[s.ai].name} ${r.winner === s.ai ? 'cleared' : 'failed against'} the drones at ${RDEF[m.to].name}.`);
      }
      await wait(250);
      if (gone()) return;
    } else {
      const from = m.a.r;
      Camp.doMove(m.a, m.to);
      if (m.a.r === m.to) MapView.animate(m.a, from, m.to);
      await wait(380);
      if (gone()) return;
    }
    refreshSide();
    if (s.over) break;
  }
  if (checkOver()) return;
  const theirs = Camp.collect(s.ai);
  Camp.aiRecruit();
  MapView.convoy(theirs.routes);
  await wait(300); await waitMap();
  if (gone()) return;
  // a new round
  s.turn++;
  const ev = Camp.events();
  ev.forEach((e) => MapView.ping(e.r, e.kind === 's9' ? '#6fd0ff' : e.kind === 'storm' ? '#c09050' : '#ffcf6a'));
  if (ev.length) Snd.radio();
  Camp.startTurnFor(s.player);
  game.aiTurn = false; game.mode = 'map';
  setPhase(`Turn ${s.turn}: your move`);
  Camp.save();
  refreshSide();
}

// ---------- pause ----------
function setPaused(p) {
  if (game.mode === 'menu' || game.mode === 'over') return;
  if (p) showFx();
  game.paused = p; show('pauseScreen', p); pauseHelp(false); show('retreatBtn', p && game.mode === 'battle' && !Battle.over);
  $('pauseSub').textContent = game.mode === 'battle' || game.mode === 'mini' ? 'If you quit now the battle is abandoned, and the campaign resumes from the start of this turn.' : 'The campaign is saved each turn.';
}
$('resumeBtn').addEventListener('click', () => setPaused(false));
// the controls list from the pause menu
function pauseHelp(on) { $('pauseMenu').classList.toggle('hidden', on); $('pauseHelp').classList.toggle('hidden', !on); }
$('helpBtn').addEventListener('click', () => pauseHelp(true));
$('helpBackBtn').addEventListener('click', () => pauseHelp(false));
$('retreatBtn').addEventListener('click', () => { setPaused(false); if (game.mode === 'battle' && !Battle.over) Battle.retreat(); });
$('musicToggleBtn').addEventListener('click', () => Music.toggle());
Music.label();
const showFx = window.Forge ? Forge.control($('fxBtn'), $('fxNote')) : () => {};
$('quitBtn').addEventListener('click', () => {
  setPaused(false);
  Battle.active = false; Battle.over = null; Mini.active = false; Mini.kind = null; miniPending = null; show('miniPrompt', false);
  game.aiTurn = false; show('battlePrompt', false);
  if (pending) { const done = pending.done; pending = null; if (done) done(); }   // frees a turn waiting on this prompt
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
  if (!Camp.s || game.mode === 'menu' || game.mode === 'mini') return;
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
      const m = BattleView.mapRect, px = Battle.mouse.x / DPR, py = Battle.mouse.y / DPR;
      if (m && px >= m[0] && px <= m[0] + m[2] && py >= m[1] && py <= m[1] + m[3]) { Battle.cam.target = clamp((px - m[0]) / m[2] * FW - BattleView.viewW / 2, 0, Math.max(0, FW - BattleView.viewW)); return; }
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
  if (game.mode === 'mini') {
    Mini.keys[e.code] = true;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Tab'].includes(e.code)) e.preventDefault();
    return;
  }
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
  // Enter ends the turn, unless the keyboard sits on a button: then it presses that one
  if (game.mode === 'map' && k === 'enter' && !e.repeat && !e.target.closest('button, a')) { e.preventDefault(); endTurn(); }
});
// a mouse click must not leave the focus behind, or the next Enter would repeat it
// (capture phase: before the button redraws its content and e.target is gone)
document.addEventListener('click', (e) => { const b = e.detail && e.target.closest('button'); if (b) b.blur(); }, true);
window.addEventListener('keyup', (e) => { Battle.keys[e.key.toLowerCase()] = false; Mini.keys[e.code] = false; });
window.addEventListener('blur', () => { Battle.keys = {}; Mini.keys = {}; });

// ---------- loop ----------
let last = performance.now(), still = null;
const clock = Forge.ticker(60, 6);
function frame(now) {
  requestAnimationFrame(frame);
  if (game.mode === 'battle' && !game.paused && BattleGL.skip()) return;   // half pace on a fast display, see Forge.ladder
  const ms = Math.max(0, now - last), dt = Math.min(0.1, ms / 1000); last = now;
  if (!game.paused) {
    game.time += dt;
    if (game.mode === 'battle' || (Battle.active && Battle.over)) {
      for (let n = clock.advance(ms); n > 0; n--) { for (const u of Battle.units) { u.px = u.x; u.py = u.y; } Battle.update(TICK); }
      BattleView.alpha = clock.alpha;
    } else if (game.mode === 'mini') Mini.update(dt);
    else MapView.update(dt);
  }
  // behind the pause menu nothing changes: draw it once and leave the machine alone
  const key = game.paused && !$('pauseScreen').classList.contains('hidden') ? game.mode + W + 'x' + H : null;
  if (key && key === still) return;
  still = key;
  if (TOUCH) Pads.frame(dt);
  BattleGL.show(game.mode === 'battle' && !!Battle.groups);
  if (game.mode === 'mini' && Mini.kind) Mini.draw(ctx, W, H, game.time);
  else if (game.mode === 'battle' && Battle.groups) BattleView.draw(ctx, W, H, game.time);
  else if (Camp.s && game.mode !== 'menu') {
    MapView.layout(W, H, TOUCH ? 0 : PANEL * DPR);
    MapView.draw(ctx, W, H, game.time, { selArmy: game.selArmy, mode: game.mode });
  } else {
    ctx.fillStyle = '#120c0a'; ctx.fillRect(0, 0, W, H);
  }
}
requestAnimationFrame(frame);

// ---------- boot ----------
if (TOUCH) Pads.init();
menu();
BattleGL.init(canvas);
// browsers only allow sound after a first click or key
const unlock = () => { Music.start(); window.removeEventListener('pointerdown', unlock); window.removeEventListener('keydown', unlock); };
window.addEventListener('pointerdown', unlock); window.addEventListener('keydown', unlock);
Promise.all([Sprites.load(), Art.load()]).then(() => {
  $('newBtn').disabled = false;
  document.querySelectorAll('.crew').forEach((el) => { const f = el.dataset.fac; el.innerHTML = unitImg('art', f, 74, 60) + unitImg('veh', f, 66, 48) + unitImg('inf', f, 32, 50); });
  $('loadLbl').textContent = '';
  setTimeout(BattleGL.warm, 60);   // compile the battle's shaders while the menu is up
});
