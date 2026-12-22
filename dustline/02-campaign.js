'use strict';
// ============================================================
// DUSTLINE - campaign: the wasteland map, regions, armies, oil,
// supply lines, events and the strategic AI
// ============================================================
const BOARD_W = 1600, BOARD_H = 1000;

// West belongs to the Survivors, east to the Evolved. Fields pump oil,
// towns add a little, wastes only give ground. `river`: the battle
// there is fought over an oil channel with one bridge.
const RDEF = [
  { name: 'FORT HAMMER', x: 170, y: 520, type: 'capital', home: 'survivors' },
  { name: 'RUST FLATS', x: 230, y: 300, type: 'field' },
  { name: 'SCRAPTOWN', x: 300, y: 740, type: 'town' },
  { name: 'CINDER GAP', x: 410, y: 470, type: 'waste' },
  { name: 'DERRICK ROW', x: 440, y: 200, type: 'field', river: true },
  { name: 'TAR PITS', x: 520, y: 800, type: 'field' },
  { name: 'BURNT MILE', x: 600, y: 590, type: 'waste', river: true },
  { name: 'GALLOWS PASS', x: 650, y: 340, type: 'town' },
  { name: 'BLACKWATER', x: 700, y: 120, type: 'field', river: true },
  { name: 'SALT SCAR', x: 760, y: 850, type: 'waste' },
  { name: 'OLD REFINERY', x: 800, y: 500, type: 'field', river: true },
  { name: 'THE SPINE', x: 900, y: 260, type: 'waste' },
  { name: 'GLASS DESERT', x: 990, y: 700, type: 'waste', river: true },
  { name: 'SULFUR WELLS', x: 960, y: 120, type: 'field' },
  { name: 'KILN RIDGE', x: 1030, y: 450, type: 'town' },
  { name: 'BONEYARD', x: 1100, y: 880, type: 'field' },
  { name: 'ASH BASIN', x: 1180, y: 240, type: 'field', river: true },
  { name: 'REDWATER', x: 1220, y: 640, type: 'field', river: true },
  { name: 'HOLLOW KNOT', x: 1260, y: 420, type: 'waste' },
  { name: 'DEADMAN\'S CUT', x: 1370, y: 820, type: 'town' },
  { name: 'PIPELINE 9', x: 1400, y: 180, type: 'field' },
  { name: 'THE HIVE', x: 1440, y: 490, type: 'capital', home: 'evolved' }
];
const RVALUE = { capital: 40, field: 60, town: 25, waste: 0 };

// ---------- map raster: warped Voronoi regions ----------
const MapGeo = {
  RS: 2, RW: BOARD_W / 2, RH: BOARD_H / 2, own: null, adj: null, dists: null, noise: null, borderLen: null,
  build(seed) {
    const rng = mulberry(seed);
    const fbm = this.noise = makeNoise(rng);
    const { RS, RW, RH } = this;
    const own = this.own = new Int8Array(RW * RH);
    for (let py = 0; py < RH; py++) for (let px = 0; px < RW; px++) {
      const x = px * RS + 2, y = py * RS + 2;
      const wx = x + (fbm(x / 170, y / 170) - 0.5) * 190;
      const wy = y + (fbm(x / 170 + 40, y / 170 + 40) - 0.5) * 190;
      const edge = Math.min(x, BOARD_W - x, y, BOARD_H - y) + (fbm(x / 90 + 9, y / 90 + 9) - 0.5) * 110;
      let best = -1, bd = 1e9;
      for (let i = 0; i < RDEF.length; i++) {
        const d = (wx - RDEF[i].x) ** 2 + (wy - RDEF[i].y) ** 2;
        if (d < bd) { bd = d; best = i; }
      }
      own[py * RW + px] = (edge < 34 || bd > 255 * 255) ? -1 : best;
    }
    // warping leaves small enclaves cut off from their region: hand them to whoever surrounds them
    const seen = new Uint8Array(RW * RH), home = RDEF.map((d) => Math.floor(d.y / RS) * RW + Math.floor(d.x / RS));
    const flood = (start, visit) => { const v = own[start], st = [start]; seen[start] = 1; while (st.length) { const p = st.pop(), px = p % RW; visit(p); for (const q of [px ? p - 1 : -1, px < RW - 1 ? p + 1 : -1, p - RW, p + RW]) if (q >= 0 && q < own.length && !seen[q] && own[q] === v) { seen[q] = 1; st.push(q); } } };
    home.forEach((p, i) => { if (own[p] === i && !seen[p]) flood(p, () => {}); });
    for (let p = 0; p < own.length; p++) {
      if (seen[p] || own[p] < 0) continue;
      const part = [], cnt = {}, v = own[p];
      flood(p, (q) => part.push(q));
      for (const q of part) for (const o of [q - 1, q + 1, q - RW, q + RW]) if (o >= 0 && o < own.length && own[o] !== v) cnt[own[o]] = (cnt[own[o]] || 0) + 1;
      const best2 = Object.keys(cnt).sort((a, b) => cnt[b] - cnt[a])[0];
      if (best2 !== undefined) for (const q of part) own[q] = +best2;
    }
    // adjacency: shared border length in raster cells
    const n = RDEF.length, cnt = Array.from({ length: n }, () => new Int32Array(n));
    for (let py = 0; py < RH - 1; py++) for (let px = 0; px < RW - 1; px++) {
      const a = own[py * RW + px];
      if (a < 0) continue;
      const b = own[py * RW + px + 1], c = own[(py + 1) * RW + px];
      if (b >= 0 && b !== a) { cnt[a][b]++; cnt[b][a]++; }
      if (c >= 0 && c !== a) { cnt[a][c]++; cnt[c][a]++; }
    }
    this.adj = cnt.map((row) => { const l = []; row.forEach((v, j) => { if (v >= 14) l.push(j); }); return l; });
    // all-pairs hop distances (tiny graph)
    this.dists = RDEF.map((_, s) => {
      const d = new Array(n).fill(99); d[s] = 0; const q = [s];
      while (q.length) { const u = q.shift(); for (const v of this.adj[u]) if (d[v] > d[u] + 1) { d[v] = d[u] + 1; q.push(v); } }
      return d;
    });
  },
  regionAt(x, y) {
    const px = Math.floor(x / this.RS), py = Math.floor(y / this.RS);
    if (px < 0 || py < 0 || px >= this.RW || py >= this.RH) return -1;
    return this.own[py * this.RW + px];
  }
};

// ---------- campaign state ----------
const Camp = {
  s: null,
  newGame(player, diff) {
    const seed = (Math.random() * 1e9) | 0;
    MapGeo.build(seed);
    const ai = other(player);
    const s = this.s = {
      seed, turn: 1, player, ai, diff, oil: { survivors: 220, evolved: 220 },
      regions: RDEF.map((d) => ({ owner: d.home || null, cache: 0, storm: 0 })),
      armies: [], nextId: 1, log: [], over: null, stats: { won: 0, lost: 0 }
    };
    for (const side of ['survivors', 'evolved']) {
      const cap = this.capital(side);
      // one neighbouring field and one neighbouring town start in friendly
      // hands, so both sides earn the same. The Hive borders two fields: it gets
      // the northern one, the mirror image of the Survivors.
      const next = (type) => MapGeo.adj[cap].filter((r) => RDEF[r].type === type && !s.regions[r].owner).sort((a, b) => RDEF[a].y - RDEF[b].y)[0];
      const field = next('field'), town = next('town');
      for (const r of [field, town]) if (r !== undefined) s.regions[r].owner = side;
      this.addArmy(side, cap, 6, 2, 1);
      this.addArmy(side, field ?? town, 4, 1, 0);
    }
    this.log(`${FACTIONS[player].capital} stands. Take the oil fields and keep the pipelines open.`);
    this.save();
  },
  load() {
    const s = store.get('save', null);
    if (!s || !s.regions || s.regions.length !== RDEF.length) return false;
    this.s = s; MapGeo.build(s.seed);
    for (const r of new Set(s.armies.map((a) => a.r))) this.regroup(r);   // heal saves with split-off ghosts
    return true;
  },
  save() { if (this.s && !this.s.over) store.set('save', this.s); else store.del('save'); },
  log(msg, kind = '') { this.s.log.unshift({ t: this.s.turn, msg, kind }); this.s.log.length = Math.min(this.s.log.length, 40); },

  capital(side) { return RDEF.findIndex((d) => d.home === side); },
  addArmy(side, r, inf, veh, art) {
    const a = { id: this.s.nextId++, side, r, inf, veh, art, moved: false };
    this.s.armies.push(a); return a;
  },
  armyAt(r) { return this.s.armies.find((a) => a.r === r) || null; },
  // Two armies of one side must never share a region: a split-off part that
  // could not move on (full target army) or survived a lost attack rejoins its
  // parent, which is the oldest army standing there.
  regroup(r) {
    const here = this.s.armies.filter((a) => a.r === r);
    if (here.length < 2) return;
    const base = here[0];
    for (const x of here.slice(1)) {
      if (x.side !== base.side) continue;
      for (const t of TYPES) { const m = Math.min(ARMY_MAX[t] - base[t], x[t]); base[t] += m; x[t] -= m; }
      if (armySize(x) === 0) this.removeArmy(x);
    }
  },
  removeArmy(a) { const i = this.s.armies.indexOf(a); if (i >= 0) this.s.armies.splice(i, 1); },

  // regions linked to the capital through friendly ground: only their oil arrives
  supplied(side) {
    const s = this.s, cap = this.capital(side), set = new Set();
    if (s.regions[cap].owner !== side) return set;
    const q = [cap]; set.add(cap);
    while (q.length) {
      const u = q.shift();
      for (const v of MapGeo.adj[u]) if (!set.has(v) && s.regions[v].owner === side) { set.add(v); q.push(v); }
    }
    return set;
  },
  // pipeline route from a region back to the capital (for the convoy animation)
  route(side, from) {
    const s = this.s, cap = this.capital(side), prev = new Map([[from, -1]]), q = [from];
    while (q.length) {
      const u = q.shift();
      if (u === cap) break;
      for (const v of MapGeo.adj[u]) if (!prev.has(v) && s.regions[v].owner === side) { prev.set(v, u); q.push(v); }
    }
    if (!prev.has(cap)) return null;
    const path = []; let c = cap;
    while (c !== -1) { path.push(c); c = prev.get(c); }
    return path.reverse();
  },
  income(side) {
    const sup = this.supplied(side);
    let inc = 0, cut = 0;
    this.s.regions.forEach((r, i) => {
      if (r.owner !== side) return;
      const v = RVALUE[RDEF[i].type];
      if (sup.has(i)) inc += v; else cut += v;
    });
    if (side === this.s.ai && this.s.diff === 'hard') inc = Math.round(inc * 1.3);
    return { inc, cut };
  },
  // every region a side's oil convoys pass through this turn
  pipeRegions(side) {
    const sup = this.supplied(side), set = new Set();
    this.s.regions.forEach((r, i) => {
      if (r.owner !== side || RDEF[i].type !== 'field' || !sup.has(i)) return;
      const p = this.route(side, i);
      if (p) p.forEach((v) => set.add(v));
    });
    return set;
  },
  // convoy raid: an unmoved player army next to (or on) an enemy pipeline, once a turn
  raidTarget(a) {
    const s = this.s;
    if (!a || a.side !== s.player || a.moved || s.raided === s.turn || !a.inf) return -1;
    if (s.regions[a.r].storm > 0) return -1;
    const pipe = this.pipeRegions(s.ai);
    if (pipe.has(a.r)) return a.r;
    for (const v of MapGeo.adj[a.r]) if (pipe.has(v)) return v;
    return -1;
  },
  canRecruit(side) {
    const cap = this.capital(side), a = this.armyAt(cap);
    if (this.s.regions[cap].owner !== side) return false;
    return !a || a.side === side;
  },
  recruit(side, type) {
    const s = this.s, cap = this.capital(side), cost = UNIT[type].cost;
    const r = this.recruitRegion(side, type);
    if (r < 0 || s.oil[side] < cost) return false;
    let a = this.armyAt(r);
    if (!a) { a = this.addArmy(side, r, 0, 0, 0); a.moved = true; }
    a[type]++; s.oil[side] -= cost;
    return true;
  },
  // where the next recruit of this kind would stand: the capital, next door if
  // the garrison is full, -1 if there is no room at all
  recruitRegion(side, type) {
    if (!this.canRecruit(side)) return -1;
    const free = (r) => { const b = this.armyAt(r); return !b || (b.side === side && b[type] < ARMY_MAX[type]); };
    const cap = this.capital(side);
    if (free(cap)) return cap;
    const r = MapGeo.adj[cap].find((q) => this.s.regions[q].owner === side && free(q));
    return r === undefined ? -1 : r;
  },
  // can a march of `a` into its own army `b` move anybody over?
  canJoin(a, b) { return TYPES.some((t) => a[t] > 0 && b[t] < ARMY_MAX[t]); },

  // what entering region `to` with army `a` means
  intent(a, to) {
    const s = this.s;
    if (a.moved || !MapGeo.adj[a.r].includes(to)) return null;
    if (s.regions[a.r].storm > 0) return null;
    const b = this.armyAt(to);
    if (!b) return { kind: s.regions[to].owner === a.side ? 'move' : 'capture' };
    if (b.side === a.side) return { kind: 'merge', other: b };
    return { kind: 'battle', other: b };
  },
  // split off half an army (shift-move); returns the moving part
  splitOff(a) {
    if (armySize(a) < 2) return null;
    const p = { inf: Math.floor(a.inf / 2), veh: Math.floor(a.veh / 2), art: Math.floor(a.art / 2) };
    if (p.inf + p.veh + p.art === 0) { if (a.inf) p.inf = 1; else if (a.veh) p.veh = 1; else p.art = 1; }
    if (p.inf + p.veh + p.art >= armySize(a)) return null;
    a.inf -= p.inf; a.veh -= p.veh; a.art -= p.art;
    const n = this.addArmy(a.side, a.r, p.inf, p.veh, p.art);
    // the split part stands in the same region only for this instant
    return n;
  },
  // peaceful move / capture / merge. Battles go through resolve*.
  doMove(a, to) {
    const it = this.intent(a, to);
    if (!it || it.kind === 'battle') return false;
    if (it.kind === 'merge') {
      const b = it.other;
      for (const t of TYPES) { const room = ARMY_MAX[t] - b[t], m = Math.min(room, a[t]); b[t] += m; a[t] -= m; }
      b.moved = true;
      if (armySize(a) === 0) this.removeArmy(a); else { a.moved = true; this.regroup(a.r); }
      return true;
    }
    a.r = to; a.moved = true;
    if (it.kind === 'capture') this.capture(a.side, to);
    this.pickup(a);
    return true;
  },
  capture(side, r) {
    const s = this.s, prev = s.regions[r].owner;
    s.regions[r].owner = side;
    const d = RDEF[r];
    if (side === s.player) this.log(`${d.name} taken.`, 'good');
    else if (side === s.ai) this.log(`${FACTIONS[side].name} take ${d.name}.`, prev === s.player ? 'bad' : '');
    if (d.type === 'capital' && d.home && d.home !== side) {
      s.over = { winner: side };
      this.log(`${d.name} has fallen.`, side === s.player ? 'good' : 'bad');
    }
  },
  pickup(a) {
    const s = this.s, r = s.regions[a.r];
    if (r.cache && a.side !== 'series9') {
      r.cache = 0; s.oil[a.side] += 150;
      if (a.side === s.player) { this.log(`Supply drop at ${RDEF[a.r].name}: +150 oil.`, 'good'); Snd.coins(); }
      else this.log(`${FACTIONS[a.side].name} looted the supply drop at ${RDEF[a.r].name}.`);
    }
  },
  // after a battle (fought or simulated). att/def are campaign armies;
  // left/right counts are the survivors.
  applyBattle(att, def, attLeft, defLeft, winner) {
    const s = this.s, from = att.r, to = def.r;
    Object.assign(att, attLeft); Object.assign(def, defLeft);
    att.moved = true;
    if (winner === att.side) {
      if (armySize(def) > 0) {
        // the beaten defender falls back if it can, else it is lost
        const back = MapGeo.adj[to].filter((v) => !this.armyAt(v) && s.regions[v].owner === def.side);
        if (back.length) { def.r = back[0]; def.moved = true; } else this.removeArmy(def);
      } else this.removeArmy(def);
      if (armySize(att) > 0) { att.r = to; this.capture(att.side, to); this.pickup(att); }
      else this.removeArmy(att);
    } else {
      if (armySize(att) === 0) this.removeArmy(att); else att.r = from;
      if (armySize(def) === 0) this.removeArmy(def);
    }
    if (att.side === s.player || def.side === s.player) {
      if (winner === s.player) s.stats.won++; else s.stats.lost++;
    }
    this.regroup(from);   // survivors of a lost split-off attack rejoin their parent
  },
  // quick result without fighting it out
  simulate(att, def) {
    const pa = armyPower(att) * rand(0.8, 1.2), pd = armyPower(def) * 1.1 * rand(0.8, 1.2);
    const winner = pa >= pd ? att.side : def.side;
    const W = pa >= pd ? att : def, ratio = Math.min(1, (pa >= pd ? pd / pa : pa / pd));
    const kill = (arm, frac) => { const o = {}; for (const t of TYPES) o[t] = Math.max(0, arm[t] - Math.round(arm[t] * frac + (Math.random() < frac ? 0.4 : 0))); return o; };
    let wLeft = kill(W, ratio * 0.65);
    if (armySize(wLeft) === 0) wLeft = { inf: W.inf ? 1 : 0, veh: W.inf ? 0 : (W.veh ? 1 : 0), art: (W.inf || W.veh) ? 0 : 1 };
    const L = W === att ? def : att, lLeft = kill(L, 0.6 + Math.random() * 0.4);
    return W === att ? { winner, att: wLeft, def: lLeft } : { winner, att: lLeft, def: wLeft };
  },

  // ---------- turn flow ----------
  // income for one side; returns the convoy routes for the animation
  collect(side) {
    const s = this.s, sup = this.supplied(side), routes = [];
    const { inc } = this.income(side);
    s.oil[side] += inc;
    s.regions.forEach((r, i) => {
      if (r.owner === side && RDEF[i].type === 'field' && sup.has(i)) { const p = this.route(side, i); if (p && p.length > 1) routes.push(p); }
    });
    return { inc, routes };
  },
  startTurnFor(side) { for (const a of this.s.armies) if (a.side === side) a.moved = false; },
  // events roll at the start of each new round
  events() {
    const s = this.s, out = [];
    s.regions.forEach((r) => { if (r.storm > 0) r.storm--; });
    // Series 9 drones settle on unclaimed or quiet ground
    if (s.turn % 4 === 0) {
      const free = s.regions.map((r, i) => i).filter((i) => RDEF[i].type !== 'capital' && !this.armyAt(i) && s.regions[i].owner !== s.player && s.regions[i].owner !== s.ai);
      const pool = free.length ? free : s.regions.map((r, i) => i).filter((i) => RDEF[i].type !== 'capital' && !this.armyAt(i));
      if (pool.length) {
        const r = pick(pool), n = Math.min(10, 3 + Math.floor(s.turn / 4));
        s.regions[r].owner = 'series9';
        this.addArmy('series9', r, n, Math.floor(n / 4), s.turn > 10 ? 1 : 0).moved = true;
        this.log(`Series 9 drones have landed at ${RDEF[r].name}. They hold the ground.`, 'warn');
        out.push({ kind: 's9', r });
      }
    }
    if (Math.random() < 0.35) {
      const pool = s.regions.map((r, i) => i).filter((i) => !this.armyAt(i) && !s.regions[i].cache && RDEF[i].type !== 'capital');
      if (pool.length) { const r = pick(pool); s.regions[r].cache = 1; this.log(`A supply drop came down at ${RDEF[r].name}.`); out.push({ kind: 'cache', r }); }
    }
    if (s.turn > 2 && Math.random() < 0.22) {
      const r = randi(0, RDEF.length - 1);
      const area = [r, ...MapGeo.adj[r].filter(() => Math.random() < 0.5)];
      area.forEach((i) => { s.regions[i].storm = 1; });
      this.log(`Dust storm over ${RDEF[r].name}: armies there cannot move this turn.`, 'warn');
      out.push({ kind: 'storm', r });
    }
    return out;
  },

  // ---------- strategic AI: one move at a time ----------
  aiRecruit() {
    const s = this.s, side = s.ai;
    const want = { inf: 6, veh: 3, art: 1 };
    let guard = 40;
    while (guard-- > 0) {
      const cap = this.capital(side), a = this.armyAt(cap);
      if (!this.canRecruit(side)) break;
      const have = a || { inf: 0, veh: 0, art: 0 };
      const opts = TYPES.filter((t) => s.oil[side] >= UNIT[t].cost);
      if (!opts.length) break;
      opts.sort((x, y) => (have[x] / want[x]) - (have[y] / want[y]));
      if (!opts.some((t) => this.recruit(side, t))) break;
    }
  },
  aiNextMove() {
    const s = this.s, side = s.ai, foe = s.player;
    const cap = this.capital(side), foeCap = this.capital(foe);
    const threat = MapGeo.adj[cap].some((v) => { const b = this.armyAt(v); return b && b.side === foe; });
    let best = null;
    const foePipe = this.pipeRegions(foe);
    for (const a of s.armies) {
      if (a.side !== side || a.moved || s.regions[a.r].storm > 0 || armySize(a) === 0) continue;
      const mine = armyPower(a);
      let stay = 0;
      if (a.r === cap && threat) stay = 400;
      // a lone guard at home while the enemy is two steps away
      if (a.r === cap && MapGeo.dists[cap].some((d, i) => d <= 2 && this.armyAt(i) && this.armyAt(i).side === foe)) stay = Math.max(stay, 120);
      for (const to of MapGeo.adj[a.r]) {
        const b = this.armyAt(to), rd = RDEF[to];
        let sc = -1e9, kind = 'move';
        const val = rd.type === 'capital' && rd.home === foe ? 260 : RVALUE[rd.type] + (rd.type === 'waste' ? 14 : 0);
        if (b && b.side !== side) {
          const ratio = mine / (armyPower(b) * 1.1);
          const need = s.diff === 'hard' ? 0.92 : 1.05;
          if (ratio > need) sc = 90 + val + ratio * 10 + (foePipe.has(to) ? 35 : 0);
          kind = 'battle';
        } else if (b && b.side === side) {
          sc = (to === cap && threat) ? 150 : -5;
        } else if (s.regions[to].owner !== side) {
          sc = 40 + val + (s.regions[to].cache ? 50 : 0);
          // capturing a player region also cuts his pipeline
          if (s.regions[to].owner === foe) sc += 25;
          if (foePipe.has(to)) sc += 45;
        } else {
          sc = 12 - MapGeo.dists[to][foeCap] * 3 + (s.regions[to].cache ? 50 : 0);
        }
        if (to === cap && threat) sc += 100;
        if (sc > stay && (!best || sc > best.sc)) best = { a, to, sc, kind };
      }
    }
    return best;
  }
};
