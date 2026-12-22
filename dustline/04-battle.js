'use strict';
// ============================================================
// DUSTLINE - field battle: simulation, player orders, enemy AI.
// A 3/4 view field: the player always deploys on the left.
// ============================================================
const FW = 2200, FH = 640;           // field size (world units)
const SKY = 190;                     // backdrop strip above the field
const CH_X = FW / 2, CH_W = 150;     // oil channel (river battles)
const BR_Y0 = FH / 2 - 62, BR_Y1 = FH / 2 + 62;
const BATTLE_TIME = 240;

const Battle = {
  active: false, t: 0, over: null, units: [], groups: null, shells: [], fx: [], tracers: [], lights: [], banners: [],
  rocks: [], wrecks: [], river: false, bridge: null, sel: 'inf', cam: { x: 0 }, shake: 0, volleyCd: 0,
  info: null, timers: [], drag: null, hoverEnemy: null, keys: {}, mouse: { x: 0, y: 0, wx: 0, wy: 0, in: false }, aiT: {}, aiVolley: 6,

  // cfg: { left:{fac,inf,veh,art}, right:{...}, river, region, attacker:'L'|'R', kind, onEnd }
  start(cfg) {
    this.info = cfg;
    this.active = true; this.t = 0; this.over = null; this.units = []; this.shells = []; this.fx = []; this.tracers = [];
    this.banners = []; this.wrecks = []; this.shake = 0; this.volleyCd = 0; this.aiVolley = 7; this.aiT = { art: 3, veh: 5, cover: 2 };
    this.timers = []; this.drag = null; this.hoverEnemy = null;
    this.river = !!cfg.river;
    this.bridge = this.river ? { hp: 320, max: 320, dead: false } : null;
    this.rocks = [];
    const rng = Math.random;
    for (let i = 0; i < 60 && this.rocks.length < (this.river ? 7 : 9); i++) {
      const x = rand(560, FW - 560), y = rand(90, FH - 60), r = rand(26, 44);
      if (this.river && Math.abs(x - CH_X) < CH_W) continue;
      if (this.rocks.some((q) => dist(q.x, q.y, x, y) < q.r + r + 60)) continue;   // always room for a squad to pass between
      this.rocks.push({ x, y, r, seed: rng() * 100 });
    }
    this.groups = { L: {}, R: {} };
    for (const side of ['L', 'R']) {
      const a = side === 'L' ? cfg.left : cfg.right, dirX = side === 'L' ? 1 : -1, baseX = side === 'L' ? 0 : FW;
      for (const type of TYPES) {
        const n = a[type];
        const gx = baseX + dirX * (type === 'inf' ? 520 : type === 'veh' ? 360 : 200);
        const gy = FH / 2;
        const grp = this.groups[side][type] = { side, type, tx: gx, ty: gy, units: [], home: { x: gx, y: gy } };
        for (let i = 0; i < n; i++) {
          let ox, oy;
          if (type === 'inf') { const cols = Math.ceil(n / 7), row = i % 7, col = Math.floor(i / 7); ox = -dirX * col * 50; oy = (row - Math.min(6, n - 1 - col * 7) / 2) * 52; if (cols > 1) ox += dirX * 25; }
          else if (type === 'veh') { ox = -dirX * (i % 2) * 56; oy = (i - (n - 1) / 2) * 74; }
          else { ox = 0; oy = (i - (n - 1) / 2) * 140; }
          const u = {
            side, fac: a.fac, type, grp, ox, oy, x: gx + ox + rand(-6, 6), y: gy + oy + rand(-6, 6),
            hp: UNIT[type].hp, max: UNIT[type].hp, cd: rand(0.5, 1.6), ang: side === 'L' ? 0 : Math.PI,
            alive: true, walk: rand(0, 5), hit: 0, moving: false, dead: 0
          };
          grp.units.push(u); this.units.push(u);
        }
      }
    }
    this.sel = TYPES.find((t) => this.groups.L[t].units.length) || 'inf';
    this.selected = new Set([this.sel]);
    this.cam.x = 0; this.cam.target = null;
    const seen = store.get('coachBattles', 0);
    this.coach = seen < 2 ? { step: 0, t: 0, done: false } : null;
    store.set('coachBattles', seen + 1);
    BattleView.prepare(cfg);
    this.banner(cfg.region.toUpperCase(), cfg.attacker === 'L' ? 'ATTACK' : 'DEFEND', 2.6);
    Snd.radio();
  },

  // game-time timers: they stop while paused and die with the battle
  later(delay, fn) { this.timers.push({ t: delay, fn }); },
  banner(title, sub, dur = 2) { this.banners.push({ title, sub, t: 0, dur }); },
  alive(side, type) { return this.units.filter((u) => u.alive && u.side === side && (!type || u.type === type)); },
  power(side) { return this.alive(side).reduce((s, u) => s + (u.type === 'inf' ? 1 : u.type === 'veh' ? 2.3 : 3.1) * (u.hp / u.max * 0.5 + 0.5), 0); },
  enemyOf(side) { return side === 'L' ? 'R' : 'L'; },

  // ---------- player orders ----------
  // Standard RTS handling: select squads (click, box, 1-3, cards), then
  // right-click: ground = move, enemy = attack. Artillery alone on its own
  // shells the ground; Shift+right-click moves it.
  squadAlive(t) { return this.groups.L[t].units.some((u) => u.alive); },
  liveSel() { return [...this.selected].filter((t) => this.squadAlive(t)); },
  select(type, add) {
    if (!this.squadAlive(type)) { Snd.deny(); return; }
    // pressing the key of the only selected squad again centres the view on it
    if (!add && this.selected.size === 1 && this.selected.has(type)) { this.centerOn(type); return; }
    if (!add) this.selected.clear();
    if (add && this.selected.has(type) && this.selected.size > 1) this.selected.delete(type); else this.selected.add(type);
    this.sel = type;
    this.coachEvent('select');
    Snd.click();
  },
  selectAll() { this.selected = new Set(TYPES.filter((t) => this.squadAlive(t))); this.sel = [...this.selected][0] || this.sel; this.coachEvent('select'); Snd.click(); },
  selectBox(x0, y0, x1, y1, add) {
    const ax = Math.min(x0, x1), bx = Math.max(x0, x1), ay = Math.min(y0, y1), by = Math.max(y0, y1);
    const hit = new Set();
    for (const u of this.units) if (u.alive && u.side === 'L' && u.x > ax - 10 && u.x < bx + 10 && u.y > ay - 10 && u.y < by + 30) hit.add(u.type);
    if (!hit.size) return false;
    if (!add) this.selected.clear();
    hit.forEach((t) => this.selected.add(t));
    this.sel = [...hit][0];
    this.coachEvent('select');
    Snd.click();
    return true;
  },
  cycle() { const order = TYPES.filter((t) => this.squadAlive(t)); if (!order.length) return; this.selected.clear(); this.select(order[(order.indexOf(this.sel) + 1) % order.length]); },
  centerOn(type) {
    const us = this.groups.L[type].units.filter((u) => u.alive);
    if (!us.length) return;
    this.cam.target = clamp(us.reduce((s, u) => s + u.x, 0) / us.length - BattleView.viewW / 2, 0, Math.max(0, FW - BattleView.viewW));
  },
  centroid(g) { const us = g.units.filter((u) => u.alive); return us.length ? [us.reduce((s, u) => s + u.x, 0) / us.length - avgOx(us), us.reduce((s, u) => s + u.y, 0) / us.length - avgOy(us)] : null; },
  // right-click on the ground
  orderGround(wx, wy, shift) {
    const sel = this.liveSel();
    if (!sel.length) { Snd.deny(); this.banner('', 'SELECT TROOPS FIRST', 1.2); return; }
    if (sel.length === 1 && sel[0] === 'art' && !shift) { this.fireArt(wx, wy); return; }
    // squads keep their relative placement around the clicked point
    const cs = sel.map((t) => this.centroid(this.groups.L[t])).filter(Boolean);
    const mx = cs.reduce((s, c) => s + c[0], 0) / cs.length, my = cs.reduce((s, c) => s + c[1], 0) / cs.length;
    for (const t of sel) {
      const g = this.groups.L[t], c = this.centroid(g);
      const spread = sel.length > 1 ? 0.35 : 0;
      g.tx = clamp(wx + (c[0] - mx) * spread, 40, FW - 40); g.ty = clamp(wy + (c[1] - my) * spread, 40, FH - 30);
      g.focus = null; g.order = 'move';
    }
    this.fx.push({ k: 'mark', x: wx, y: wy, t: 0, life: 0.8 });
    if (sel.includes('veh')) Snd.engine(0); else Snd.march();
    this.coachEvent('order');
  },
  // right-click on an enemy unit
  orderAttack(target) {
    const sel = this.liveSel();
    if (!sel.length) { Snd.deny(); this.banner('', 'SELECT TROOPS FIRST', 1.2); return; }
    for (const t of sel) {
      const g = this.groups.L[t];
      g.focus = target; g.order = 'attack';
      if (t === 'art') this.fireArt(target.x, target.y);
    }
    this.fx.push({ k: 'target', x: target.x, y: target.y, t: 0, life: 0.9 });
    Snd.radio();
    this.coachEvent('order');
  },
  fireArt(wx, wy) {
    const guns = this.alive('L', 'art').filter((u) => u.cd <= 0);
    this.groups.L.art.lastManual = this.t;
    if (!guns.length) { Snd.deny(); this.banner('', 'GUNS RELOADING', 1); return; }
    let fired = 0;
    guns.forEach((u, i) => {
      const d = dist(u.x, u.y, wx, wy);
      if (d < UNIT.art.minRange || d > UNIT.art.range) return;
      this.later(i * 0.18, () => { if (u.alive) this.shoot(u, wx, wy, 26 + d * 0.035); });
      u.cd = UNIT.art.reload; fired++;
    });
    if (!fired) { Snd.deny(); this.banner('', 'OUT OF RANGE', 1); } else this.coachEvent('fire');
  },
  // first-battle coaching: a short sequence of tips that advance on use
  coachEvent(ev) {
    const c = this.coach;
    if (!c || c.done) return;
    const need = ['select', 'order', 'fire', null][c.step];
    if (ev === need) { c.step++; c.t = 0; }
  },
  volley() {
    if (this.volleyCd > 0) { Snd.deny(); return; }
    const inf = this.alive('L', 'inf');
    let n = 0;
    for (const u of inf) { const t = this.nearestEnemy(u, UNIT.inf.range); if (t) { this.rifle(u, t, 1.7, 0.2); u.cd = UNIT.inf.reload * 2; n++; } }
    if (n) { this.volleyCd = 7; Snd.volley(this.panOf(inf[0].x)); this.banner('', 'VOLLEY!', 0.9); } else Snd.deny();
  },
  retreat() { this.finish(this.enemyOf('L'), 'retreat'); },

  // ---------- helpers ----------
  panOf(x) { return clamp((x - (this.cam.x + BattleView.viewW / 2)) / (BattleView.viewW * 0.6), -1, 1); },
  nearestEnemy(u, range, pref) {
    let best = null, bd = 1e9;
    for (const v of this.units) {
      if (!v.alive || v.side === u.side) continue;
      let d = dist(u.x, u.y, v.x, v.y) - UNIT[v.type].radius;
      if (d > range) continue;
      if (pref && v.type === pref) d *= 0.6;
      if (d < bd) { bd = d; best = v; }
    }
    return best;
  },
  nearestOf(u, type, range) {
    let best = null, bd = range;
    for (const v of this.units) {
      if (!v.alive || v.side === u.side || v.type !== type) continue;
      const d = dist(u.x, u.y, v.x, v.y) - UNIT[v.type].radius;
      if (d <= bd) { bd = d; best = v; }
    }
    return best;
  },
  inCover(u) { return u.type === 'inf' && this.rocks.some((r) => dist(u.x, u.y, r.x, r.y) < r.r + 34); },
  damage(v, amount, fromX) {
    if (!v.alive) return;
    v.hp -= amount; v.hit = 0.12;
    if (v.hp <= 0) this.kill(v, fromX);
  },
  kill(v, fromX) {
    v.alive = false; v.dead = 0;
    const pan = this.panOf(v.x);
    if (v.type === 'inf') { Snd.cry(pan); BattleView.decal('blood', v.x, v.y); }
    else {
      Snd.boom(pan, v.type === 'art' ? 1.1 : 0.8);
      this.explode(v.x, v.y - 8, v.type === 'art' ? 1.3 : 1);
      this.wrecks.push({ x: v.x, y: v.y, fac: v.fac, type: v.type, dir: Sprites.dirFromAngle(v.ang), smoke: 18 });
      BattleView.decal('scorch', v.x, v.y, 46);
    }
  },
  rifle(u, t, mul = 1, bonus = 0) {
    const d = dist(u.x, u.y, t.x, t.y);
    let p = 0.62 - d / UNIT.inf.range * 0.3 + bonus;
    if (t.type === 'veh' && t.moving) p -= 0.15;
    const hit = Math.random() < p;
    const dmg = UNIT.inf.dmg * UNIT.inf.vs[t.type] * mul * (this.inCover(t) ? 0.6 : 1) * (u.side === 'R' ? this.aiMul() : 1);
    u.ang = Math.atan2(t.y - u.y, t.x - u.x); u.flash = 0.07;
    const ex = hit ? t.x : t.x + rand(-28, 28), ey = hit ? t.y - 12 : t.y + rand(-20, 20);
    this.tracers.push({ x0: u.x + Math.cos(u.ang) * 12, y0: u.y - 16, x1: ex, y1: ey, t: 0, life: 0.09, c: u.fac });
    this.lights.push({ x: u.x + Math.cos(u.ang) * 14, y: u.y - 16, r: 40, c: '#ffc060', a: 0.7, life: 0.05 });
    if (hit) this.damage(t, dmg, u.x); else this.fx.push({ k: 'puff', x: ex, y: ey + 12, t: 0, life: 0.5 });
    Snd.rifle(this.panOf(u.x), 0.8);
  },
  shoot(u, wx, wy, scatter) {
    const a = rand(0, TAU), r = Math.sqrt(Math.random()) * scatter;
    const tx = clamp(wx + Math.cos(a) * r, 0, FW), ty = clamp(wy + Math.sin(a) * r * 0.7, 0, FH);
    const d = dist(u.x, u.y, tx, ty);
    u.ang = Math.atan2(ty - u.y, tx - u.x); u.flash = 0.15;
    const sx = u.x + Math.cos(u.ang) * 34, sy = u.y - 30;
    this.shells.push({ side: u.side, fac: u.fac, x0: sx, y0: sy, x1: tx, y1: ty, t: 0, dur: 0.9 + d / 900, h: 120 + d * 0.32, trail: [] });
    this.lights.push({ x: sx, y: sy, r: 120, c: '#ffb050', a: 1, life: 0.12 });
    for (let i = 0; i < 8; i++) this.fx.push({ k: 'smoke', x: sx, y: sy, vx: Math.cos(u.ang) * rand(20, 60) + rand(-15, 15), vy: rand(-30, -5), t: 0, life: rand(1.2, 2.2), s: rand(10, 20) });
    this.shake = Math.max(this.shake, u.side === 'L' ? 4 : 2);
    Snd.cannon(this.panOf(u.x));
    if (u.side === 'R') this.later(d / 900, () => Snd.whistle(this.panOf(tx), 0.8));
  },
  explode(x, y, size = 1) {
    if (BattleGL.on) { BattleGL.explode(x, y, size); return; }
    this.lights.push({ x, y: y - 10, r: 190 * size, c: '#ff9a40', a: 1, life: 0.35 });
    this.fx.push({ k: 'blast', x, y, t: 0, life: 0.45, s: size });
    for (let i = 0; i < 16 * size; i++) {
      const a = rand(0, TAU), sp = rand(60, 260) * size;
      this.fx.push({ k: 'spark', x, y: y - 6, vx: Math.cos(a) * sp, vy: Math.sin(a) * sp * 0.5 - rand(80, 220), t: 0, life: rand(0.4, 1.0) });
    }
    for (let i = 0; i < 10 * size; i++) this.fx.push({ k: 'smoke', x: x + rand(-20, 20), y: y - rand(0, 20), vx: rand(-25, 25), vy: rand(-50, -15), t: 0, life: rand(1.6, 3.2), s: rand(18, 34) * size });
    for (let i = 0; i < 8 * size; i++) this.fx.push({ k: 'dirt', x, y, vx: rand(-140, 140), vy: rand(-320, -120), z: 0, t: 0, life: rand(0.6, 1.1) });
  },
  land(s) {
    const { x1: x, y1: y } = s;
    this.explode(x, y, 1);
    BattleView.decal('crater', x, y, 40);
    this.shake = Math.max(this.shake, 9);
    Snd.boom(this.panOf(x), 1);
    for (const v of this.units) {
      if (!v.alive) continue;
      const d = dist(x, y, v.x, v.y);
      if (d > UNIT.art.splash + UNIT[v.type].radius) continue;
      const f = 1 - clamp(d - UNIT[v.type].radius, 0, UNIT.art.splash) / UNIT.art.splash;
      let dmg = UNIT.art.dmg * UNIT.art.vs[v.type] * (0.35 + 0.65 * f) * (this.inCover(v) ? 0.75 : 1);
      if (v.side === s.side) dmg *= 0.5;
      if (s.side === 'R') dmg *= this.aiMul();
      this.damage(v, dmg, x);
    }
    // the bridge takes hits
    if (this.bridge && !this.bridge.dead && Math.abs(x - CH_X) < CH_W / 2 + 20 && y > BR_Y0 - 20 && y < BR_Y1 + 20) {
      this.bridge.hp -= UNIT.art.dmg * 1.4;
      if (this.bridge.hp <= 0) {
        this.bridge.dead = true;
        Snd.crack(this.panOf(CH_X));
        for (let i = 0; i < 4; i++) this.later(i * 0.16, () => this.explode(CH_X + rand(-50, 50), FH / 2 + rand(-60, 60), 0.8));
        this.banner('', 'BRIDGE DESTROYED', 2);
        // whoever stood on it falls into the oil
        for (const v of this.units) if (v.alive && Math.abs(v.x - CH_X) < CH_W / 2) this.kill(v, CH_X);
      }
    }
  },
  aiMul() { return Camp.s && Camp.s.diff === 'hard' ? 1.15 : 0.9; },

  // ---------- movement ----------
  // intermediate point so units take the bridge over the channel
  steer(u, tx, ty) {
    if (!this.river) return [tx, ty];
    const ls = u.x < CH_X, lt = tx < CH_X, half = CH_W / 2 + 14;
    const inCh = (x) => Math.abs(x - CH_X) < half;
    if (this.bridge.dead) {
      // stuck on this bank
      if (ls !== lt || inCh(tx)) tx = ls ? CH_X - half - 4 : CH_X + half + 4;
      return [tx, ty];
    }
    const onBridgeBand = u.y > BR_Y0 + 14 && u.y < BR_Y1 - 14;
    if (ls === lt && !inCh(u.x)) return [inCh(tx) ? (ls ? CH_X - half - 4 : CH_X + half + 4) : tx, ty];
    if (inCh(u.x)) return [lt ? CH_X - half - 30 : CH_X + half + 30, clamp(u.y, BR_Y0 + 20, BR_Y1 - 20)];
    if (!onBridgeBand) return [ls ? CH_X - half - 10 : CH_X + half + 10, clamp(u.y, BR_Y0 + 24, BR_Y1 - 24)];
    return [lt ? CH_X - half - 30 : CH_X + half + 30, clamp(u.y, BR_Y0 + 24, BR_Y1 - 24)];
  },
  moveUnit(u, tx, ty, dt) {
    const [sx, sy] = this.steer(u, tx, ty);
    const dx = sx - u.x, dy = sy - u.y, d = Math.hypot(dx, dy);
    const sp = UNIT[u.type].speed;
    if (d > 4) {
      const st = Math.min(d, sp * dt);
      u.x += dx / d * st; u.y += dy / d * st;
      const want = Math.atan2(dy, dx);
      const da = Math.atan2(Math.sin(want - u.ang), Math.cos(want - u.ang));
      u.ang += clamp(da, -6 * dt, 6 * dt);
      u.moving = true; u.walk += dt * (u.type === 'inf' ? 9 : 14);
    } else u.moving = false;
  },
  separate(dt) {
    const us = this.units.filter((u) => u.alive);
    for (let i = 0; i < us.length; i++) {
      const a = us[i];
      for (let j = i + 1; j < us.length; j++) {
        const b = us[j], rr = UNIT[a.type].radius + UNIT[b.type].radius;
        const dx = b.x - a.x, dy = b.y - a.y, d2 = dx * dx + dy * dy;
        if (d2 >= rr * rr || d2 === 0) continue;
        const d = Math.sqrt(d2), push = (rr - d) * 0.5;
        // raiders run infantry and gunners down
        if (a.side !== b.side) {
          if (a.type === 'veh' && b.type !== 'veh') this.ram(a, b, dt);
          else if (b.type === 'veh' && a.type !== 'veh') this.ram(b, a, dt);
        }
        const wa = a.type === 'art' ? 0.2 : 1, wb = b.type === 'art' ? 0.2 : 1;
        a.x -= dx / d * push * wa / Math.max(wa, wb); a.y -= dy / d * push * wa / Math.max(wa, wb);
        b.x += dx / d * push * wb / Math.max(wa, wb); b.y += dy / d * push * wb / Math.max(wa, wb);
      }
      for (const r of this.rocks) {
        const dx = a.x - r.x, dy = a.y - r.y, d = Math.hypot(dx, dy), rr = r.r + UNIT[a.type].radius;
        if (d < rr && d > 0) { a.x = r.x + dx / d * rr; a.y = r.y + dy / d * rr; }
      }
      a.x = clamp(a.x, 20, FW - 20); a.y = clamp(a.y, 26, FH - 14);
      // the channel itself is not walkable except on the bridge
      if (this.river) {
        const half = CH_W / 2 + 10;
        const onBridge = !this.bridge.dead && a.y > BR_Y0 && a.y < BR_Y1;
        if (Math.abs(a.x - CH_X) < half && !onBridge) a.x = a.x < CH_X ? CH_X - half : CH_X + half;
        if (onBridge && Math.abs(a.x - CH_X) < half) a.y = clamp(a.y, BR_Y0 + 8, BR_Y1 - 8);
      }
    }
  },
  ram(v, t, dt) {
    this.damage(t, UNIT.veh.ram * UNIT.veh.vs[t.type] * dt * (v.side === 'R' ? this.aiMul() : 1), v.x);
    this.damage(v, 7 * dt, t.x);
    if (Math.random() < dt * 6) this.fx.push({ k: 'dirt', x: t.x, y: t.y, vx: rand(-80, 80), vy: rand(-160, -60), t: 0, life: 0.6 });
  },

  // ---------- enemy AI ----------
  ai(dt) {
    const foe = this.alive('L');
    if (!foe.length) return;
    const near = (u) => foe.reduce((b, v) => { const d = dist(u.x, u.y, v.x, v.y); return d < b.d ? { v, d } : b; }, { v: null, d: 1e9 });
    const gI = this.groups.R.inf, gV = this.groups.R.veh, gA = this.groups.R.art;
    // infantry: advance until the enemy is in reach, then hold and fire
    const inf = gI.units.filter((u) => u.alive);
    if (inf.length) {
      const c = inf.reduce((s, u) => [s[0] + u.x / inf.length, s[1] + u.y / inf.length], [0, 0]);
      const n = near({ x: c[0], y: c[1] });
      if (n.v) {
        // Orders go to the squad's anchor, not to where the survivors stand: each man adds his own
        // formation offset, so after losses the latter walks the squad off to an edge of the field.
        const free = inf.filter((u) => !u.cover), a = free.length && this.centroid({ units: free });
        if (!a) gI.holding = false;       // every man is behind a rock: no order to give
        else if (n.d > UNIT.inf.range * 0.8) { gI.tx = a[0] + (n.v.x - c[0]) * 0.3; gI.ty = a[1] + (n.v.y - c[1]) * 0.3; gI.holding = false; }
        else if (!gI.holding) { gI.tx = a[0]; gI.ty = a[1]; gI.holding = true; }
      }
      this.aiT.cover -= dt;
      if (this.aiT.cover <= 0) { this.takeCover(inf, foe); this.aiT.cover = 1; }
      this.aiVolley -= dt;
      if (this.aiVolley <= 0) {
        let k = 0;
        for (const u of inf) { const t = this.nearestEnemy(u, UNIT.inf.range); if (t) { this.rifle(u, t, 1.6, 0.15); u.cd = UNIT.inf.reload * 2; k++; } }
        if (k >= 2) Snd.volley(this.panOf(inf[0].x));
        this.aiVolley = rand(8, 12);
      }
    }
    // raiders: wait a moment, then go for the guns around the flank; fall back when shot up
    this.aiT.veh -= dt;
    const veh = gV.units.filter((u) => u.alive);
    if (veh.length && this.aiT.veh <= 0) { this.raid(gV, veh, foe); this.aiT.veh = 0.6; }
    // guns: shell the thickest enemy cluster
    this.aiT.art -= dt;
    if (this.aiT.art <= 0) {
      for (const u of gA.units) {
        if (!u.alive || u.cd > 0) continue;
        const cand = foe.filter((v) => { const d = dist(u.x, u.y, v.x, v.y); return d > UNIT.art.minRange && d < UNIT.art.range; });
        if (!cand.length) continue;
        const best = this.gunTarget(cand);
        if (!best) continue;
        const lead = best.moving ? 40 : 0;
        const sc = (Camp.s && Camp.s.diff === 'hard' ? 45 : 75) + dist(u.x, u.y, best.x, best.y) * 0.06;
        this.shoot(u, best.x + Math.cos(best.ang) * lead, best.y + Math.sin(best.ang) * lead, sc);
        u.cd = UNIT.art.reload * rand(1.05, 1.4);
      }
      this.aiT.art = 0.8;
      // with no reach, the guns roll forward; they halt as soon as they have it
      const guns = this.centroid(gA);
      if (guns) {
        const reach = foe.some((v) => gA.units.some((u) => u.alive && dist(u.x, u.y, v.x, v.y) < UNIT.art.range));
        if (!reach) { gA.tx = guns[0] - 60; gA.rolling = true; }
        else if (gA.rolling) { gA.tx = guns[0]; gA.rolling = false; }
      }
    }
    // an attacking AI that is bled white pulls back
    if (this.info.attacker === 'R' && this.t > 20 && this.power('R') < this.power('L') * 0.25) this.finish('L', 'enemy-retreat');
  },

  // A gunner's choice: the most worth inside one blast, and never a spot where
  // the shell would come down among his own side.
  gunTarget(cand) {
    const worth = { inf: 1, veh: 1, art: 2.5 }, mates = this.alive('R');
    let best = null, bs = 0;
    for (const v of cand) {
      if (mates.some((m) => dist(m.x, m.y, v.x, v.y) < UNIT.art.splash + UNIT[m.type].radius)) continue;
      let score = 0;
      for (const w of cand) if (dist(v.x, v.y, w.x, w.y) < 110) score += worth[w.type] * (w.moving ? 0.6 : 1);
      if (score > bs) { bs = score; best = v; }
    }
    return best;
  },
  // Riflemen near a boulder step behind it, as long as they can still shoot
  // from there; two to a boulder.
  takeCover(inf, foe) {
    const taken = new Map();
    for (const u of inf) {
      u.cover = null;
      for (const r of this.rocks) {
        const n = taken.get(r) || 0;
        if (n >= 2 || dist(u.x, u.y, r.x, r.y) > r.r + 110) continue;
        const threat = foe.reduce((b, v) => dist(r.x, r.y, v.x, v.y) < dist(r.x, r.y, b.x, b.y) ? v : b);
        const ang = Math.atan2(r.y - threat.y, r.x - threat.x) + (n ? 0.6 : -0.3), d = r.r + 18;
        const x = r.x + Math.cos(ang) * d, y = r.y + Math.sin(ang) * d;
        if (y < 30 || y > FH - 18 || dist(x, y, threat.x, threat.y) > UNIT.inf.range) continue;
        u.cover = { x, y }; taken.set(r, n + 1);
        break;
      }
    }
  },
  // Raiders hunt guns first. They do not drive through the rifle line to get
  // there but swing along the emptier edge. With no guns left to hunt they
  // wait behind their own line until it is engaged or threatened.
  raid(g, veh, foe) {
    const mean = (us, k) => us.reduce((s, u) => s + u[k], 0) / us.length;
    g.chase = false;
    if (veh.reduce((s, u) => s + u.hp / u.max, 0) / veh.length < 0.3) { g.tx = g.home.x; g.ty = g.home.y; return; }
    const x = mean(veh, 'x'), y = mean(veh, 'y');
    const nearest = (pool) => pool.reduce((b, v) => dist(x, y, v.x, v.y) < dist(x, y, b.x, b.y) ? v : b);
    const own = this.alive('R').filter((u) => u.type !== 'veh'), line = foe.filter((v) => v.type === 'inf');
    // enemy raiders among our men come before everything else
    const intruders = foe.filter((v) => v.type === 'veh' && own.some((u) => dist(u.x, u.y, v.x, v.y) < 220));
    const guns = foe.filter((v) => v.type === 'art');
    const engaged = !own.some((u) => u.type === 'inf') || own.some((u) => u.type === 'inf' && line.some((v) => dist(u.x, u.y, v.x, v.y) < UNIT.inf.range));
    let tgt = null;
    if (intruders.length) tgt = nearest(intruders);
    else if (guns.length) tgt = nearest(guns);
    else if (engaged || line.length <= 3 || (this.info.attacker === 'R' && this.t > 90)) tgt = nearest(foe);
    if (!tgt) { g.tx = clamp(mean(own, 'x') + 110, 40, FW - 40); g.ty = mean(own, 'y'); return; }
    const inTheWay = line.filter((v) => v.x < x - 60 && v.x > tgt.x + 60).length;
    if (!intruders.length && inTheWay >= 3 && x - tgt.x > 260) {
      // pick the edge once, so the column does not waver between the two
      if (g.lane === undefined) g.lane = mean(line, 'y') > FH / 2 ? 80 : FH - 70;
      g.tx = tgt.x + 60; g.ty = g.lane;
    } else { g.tx = tgt.x; g.ty = tgt.y; g.chase = true; g.prey = Camp.s && Camp.s.diff === 'hard' ? tgt.type : null; }
  },

  // ---------- step ----------
  update(dt) {
    if (!this.active || this.over) {
      this.updateFx(dt);
      // the result stands for a moment, then the campaign takes over
      if (this.active && this.over && !this.over.ended && (this.over.t += dt) >= 2.6) { this.over.ended = true; this.active = false; this.info.onEnd(this.over); }
      return;
    }
    this.t += dt;
    if (this.timers.length) {
      for (const q of this.timers) q.t -= dt;
      const due = this.timers.filter((q) => q.t <= 0);
      this.timers = this.timers.filter((q) => q.t > 0);
      for (const q of due) q.fn();
    }
    this.volleyCd = Math.max(0, this.volleyCd - dt);
    // squads with an attack order close in on their target
    for (const t of TYPES) {
      const g = this.groups.L[t];
      if (!g.focus) continue;
      if (!g.focus.alive) { g.focus = null; const c = this.centroid(g); if (c) { g.tx = c[0]; g.ty = c[1]; } continue; }
      const c = this.centroid(g);
      if (!c || t === 'art') continue;
      const reach = t === 'inf' ? UNIT.inf.range * 0.8 : 0;
      const d = dist(c[0], c[1], g.focus.x, g.focus.y);
      if (d > reach) { const k2 = (d - reach) / d; g.tx = c[0] + (g.focus.x - c[0]) * k2; g.ty = c[1] + (g.focus.y - c[1]) * k2; }
    }
    if (this.coach && !this.coach.done) { this.coach.t += dt; if (this.coach.step === 2 && this.coach.t > 16) { this.coach.step = 3; this.coach.t = 0; } if (this.coach.step === 3 && this.coach.t > 10) this.coach.done = true; }
    this.ai(dt);
    for (const u of this.units) {
      if (!u.alive) { u.dead += dt; continue; }
      u.cd -= dt; u.hit = Math.max(0, u.hit - dt); u.flash = Math.max(0, (u.flash || 0) - dt);
      const grp = u.grp;
      let tx = grp.tx + u.ox, ty = grp.ty + u.oy;
      if (u.cover) { tx = u.cover.x; ty = u.cover.y; }
      // raiders on the move chase what they were sent at; idle ones guard
      if (u.type === 'veh') {
        if (u.side === 'L' && grp.focus && grp.focus.alive) { tx = grp.focus.x; ty = grp.focus.y; }
        else {
          const guard = u.side === 'L';
          // on hard, enemy raiders close in only on the kind of prey their squad picked
          const t = guard ? this.nearestEnemy(u, 220) : grp.chase ? (grp.prey ? this.nearestOf(u, grp.prey, 420) : this.nearestEnemy(u, 420)) : null;
          if (t) { if (guard && dist(t.x, t.y, grp.tx, grp.ty) > 300) { /* stay on station */ } else { tx = t.x; ty = t.y; } }
        }
      }
      this.moveUnit(u, tx, ty, dt);
      // weapons
      if (u.cd <= 0) {
        if (u.type === 'inf') {
          const f = u.grp.focus, t = (f && f.alive && dist(u.x, u.y, f.x, f.y) - UNIT[f.type].radius <= UNIT.inf.range) ? f : this.nearestEnemy(u, UNIT.inf.range);
          if (t) { this.rifle(u, t); u.cd = UNIT.inf.reload * rand(0.95, 1.4) * (u.moving ? 1.5 : 1); }
        } else if (u.type === 'veh') {
          const t = this.nearestEnemy(u, UNIT.veh.range);
          if (t) {
            const dmg = UNIT.veh.dmg * UNIT.veh.vs[t.type] * (this.inCover(t) ? 0.6 : 1) * (u.side === 'R' ? this.aiMul() : 1);
            if (Math.random() < 0.6) this.damage(t, dmg, u.x);
            u.flash = 0.05;
            this.tracers.push({ x0: u.x, y0: u.y - 18, x1: t.x + rand(-8, 8), y1: t.y - 10, t: 0, life: 0.06, c: u.fac });
            Snd.mg(this.panOf(u.x));
            u.cd = UNIT.veh.reload;
          }
        } else if (u.type === 'art' && u.side === 'L' && grp.focus && grp.focus.alive) {
          const d = dist(u.x, u.y, grp.focus.x, grp.focus.y);
          if (d > UNIT.art.minRange && d < UNIT.art.range) { this.shoot(u, grp.focus.x, grp.focus.y, 26 + d * 0.035); u.cd = UNIT.art.reload; }
        } else if (u.type === 'art' && u.side === 'L' && this.t - (grp.lastManual || -99) > 8) {
          // unattended guns fire on their own, slow and loose
          const cand = this.units.filter((v) => v.alive && v.side === 'R' && dist(u.x, u.y, v.x, v.y) > UNIT.art.minRange && dist(u.x, u.y, v.x, v.y) < UNIT.art.range);
          if (cand.length) { const t = pick(cand); this.shoot(u, t.x, t.y, 70 + dist(u.x, u.y, t.x, t.y) * 0.09); u.cd = UNIT.art.reload * 1.7; }
        }
      }
    }
    this.separate(dt);
    for (const s of this.shells) {
      s.t += dt;
      const k = Math.min(1, s.t / s.dur);
      s.x = lerp(s.x0, s.x1, k); s.y = lerp(s.y0, s.y1, k) - Math.sin(k * Math.PI) * s.h;
      s.trail.push([s.x, s.y]); if (s.trail.length > 14) s.trail.shift();
      if (k >= 1 && !s.done) { s.done = true; this.land(s); }
    }
    this.shells = this.shells.filter((s) => !s.done);
    for (const w of this.wrecks) {
      if (w.smoke > 0) {
        w.smoke -= dt;
        if (Math.random() < dt * 8) this.fx.push({ k: 'smoke', x: w.x + rand(-6, 6), y: w.y - 14, vx: rand(4, 18), vy: rand(-40, -20), t: 0, life: rand(2, 3.5), s: rand(12, 22), dark: 1 });
        if (Math.random() < dt * 5) this.lights.push({ x: w.x, y: w.y - 10, r: 60, c: '#ff7030', a: 0.6, life: 0.2 });
      }
    }
    this.updateFx(dt);
    // end conditions
    const L = this.alive('L').length, R = this.alive('R').length;
    if (!R) this.finish('L', 'won');
    else if (!L) this.finish('R', 'lost');
    else if (this.t >= BATTLE_TIME) this.finish(this.info.attacker === 'L' ? 'R' : 'L', 'time');
  },
  updateFx(dt) {
    this.shake = Math.max(0, this.shake - dt * 30);
    for (const f of this.fx) {
      f.t += dt;
      if (f.vx !== undefined) { f.x += f.vx * dt; f.y += f.vy * dt; }
      if (f.k === 'spark' || f.k === 'dirt') f.vy += 600 * dt;
      if (f.k === 'smoke') { f.vx *= 0.98; f.vy *= 0.985; }
    }
    this.fx = this.fx.filter((f) => f.t < f.life);
    for (const t of this.tracers) t.t += dt;
    this.tracers = this.tracers.filter((t) => t.t < t.life);
    for (const l of this.lights) l.life -= dt;
    this.lights = this.lights.filter((l) => l.life > 0);
    for (const b of this.banners) b.t += dt;
    this.banners = this.banners.filter((b) => b.t < b.dur);
  },
  finish(winner, why) {
    if (this.over) return;
    const count = (side) => { const o = { inf: 0, veh: 0, art: 0 }; for (const u of this.alive(side)) o[u.type]++; return o; };
    this.over = { winner, why, L: count('L'), R: count('R'), t: 0 };
    const win = winner === 'L';
    const msg = { won: 'VICTORY', lost: 'DEFEAT', retreat: 'RETREAT', time: win ? 'THE LINE HELD' : 'ATTACK STALLED', 'enemy-retreat': 'THE ENEMY BREAKS' }[why];
    this.banner(msg, win ? 'The field is ours' : 'The field is lost', 3);
    Snd.sting(win);
  }
};
function avgOx(us) { return us.reduce((s, u) => s + u.ox, 0) / us.length; }
function avgOy(us) { return us.reduce((s, u) => s + u.oy, 0) / us.length; }
