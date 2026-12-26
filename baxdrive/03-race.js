'use strict';
// ============================================================
// BAXDrive - the rules: driving, the fire button, crates and what is in them, places and laps
// Runs in steps of 1/60 s without a picture; tells the rest what happens through Race.on().
// Everybody always has the foot down. What a driver does is in car.in: x (steer, right is
// positive), fire (hold and let go), item, brake.
// ============================================================
const G0 = 34, LAPS = 3, R_CAR = 1.75;      // gravity (cartoon), laps, how much room a car takes

const Race = {
  cars: [], goo: [], balls: [], bombs: [], holes: [], crates: [], solids: [], phase: 'menu', t: 0, seed: 1, rng: Math.random, ears: {},
  on(n, f) { for (const k of n.split(' ')) (this.ears[k] = this.ears[k] || []).push(f); }, tell(n, ...a) { for (const f of this.ears[n] || []) f(...a); for (const f of this.ears['*'] || []) f(n, ...a); },

  // o: field (drivers in starting order), me (index of the player or -1), level 0..2, laps
  start(o) {
    this.seed = o.seed || (Math.random() * 1e9) | 0; this.rng = mulberry(this.seed); this.o = o; this.laps = o.laps || LAPS; this.t = 0; this.solids = Props.solids; for (const q of this.solids) q.off = 0; this.goo = []; this.balls = []; this.bombs = []; this.holes = []; this.order = []; this.done = 0; this.phase = 'grid'; this.count = 3.9; this.said = 4; this.demo = !!o.demo;
    this.crates = CRATES.flatMap((s, i) => [-1.5, -0.5, 0.5, 1.5].map((k) => { const p = Road.at(s, k * 3.1); return { id: i * 4 + k + 1.5, x: p.x, y: p.y, z: p.z, s: p.s, lat: k * 3.1, off: 0 }; }));
    this.cars = o.field.map((who, i) => {
      const lat = i % 2 ? -3.2 : 3.2, p = Road.at(-8 - i * 6.5, lat), st = DRIVERS[who];
      return { id: i, who, st, me: i === o.me, brain: null, p: [p.x, p.y, p.z], v: [0, 0], vz: 0, yaw: p.yaw, air: false, loop: false, steer: 0, s: p.s, lat, prog: -8 - i * 6.5, lap: 0, place: i + 1, in: { x: 0, fire: false, item: false, brake: false }, was: {},
        hold: -1, side: 0, flop: 0, keen: false, slip: 0, push: 0, pushK: 0, choke: 0, tumble: 0, spin: 0, safe: 0, slide: 0, item: '', roll: 0, next: '', shine: 0, soot: 0, lost: 0, road: true, fin: 0, best: 0, lapAt: 0, stat: { fires: 0, chokes: 0, hits: 0, air: 0, bumps: 0 }, squash: 0, pitch: 0, bank: 0, flip: 0, wrong: 0 };
    });
    if (typeof Brain !== 'undefined') for (const c of this.cars) if (!c.me) c.brain = new Brain(c, o.level || 0); this.tell('start');
  },
  speed(c) { return Math.hypot(c.v[0], c.v[1]); },

  // ---------- the fire button ----------
  // how good it is to let go now: 0 nothing, 1 some, 2 a perfect one
  worth(c) { return c.hold < FIRE.some ? 0 : c.hold >= FIRE.ready && c.hold <= FIRE.late ? 2 : 1; },
  fire(c, w) {
    if (!w) return; c.stat.fires += w === 2 ? 1 : 0; this.shove(c, w === 2 ? 1.05 : 0.5, w === 2 ? 1.42 : 1.22); this.tell('fire', c, w);
  },
  shove(c, time, k) { c.push = Math.max(c.push, time); c.pushK = Math.max(c.push > 0 ? c.pushK : 0, k); },
  misfire(c) { c.hold = -1; c.side = 0; c.keen = false; c.choke = 1; c.soot = 1; c.push = 0; c.stat.chokes++; this.tell('misfire', c); },

  tick() {
    const dt = TICK; this.t += dt; if (this.phase === 'menu') return;
    if (this.phase === 'grid') {
      this.count -= dt; const n = Math.ceil(this.count - 0.9); if (n < this.said && n >= 0) { this.said = n; this.tell('count', n); }
      for (const c of this.cars) { if (c.brain) c.brain.grid(this.count - 0.9, dt); if (c.in.fire && c.hold >= 0) { c.hold += dt; if (c.hold > FIRE.burst) this.misfire(c); } else if (c.in.fire && !c.was.fire && c.choke <= 0) c.hold = 0; else if (!c.in.fire) c.hold = -1; c.was.fire = c.in.fire; c.choke = Math.max(0, c.choke - dt * 0.5); }
      if (this.count <= 0.9) { this.phase = 'race'; this.t = 0; for (const c of this.cars) { if (c.hold >= 0) { const w = this.worth(c); this.fire(c, w); } c.hold = -1; c.in.fire = false; c.lock = true; } this.tell('go'); }
      return;
    }
    for (const c of this.cars) { if (c.brain) c.brain.think(dt); this.drive(c, dt); }
    this.bump(); this.hand(); this.things(dt); this.rank(dt);
  },

  // ---------- one car ----------
  drive(c, dt) {
    const I = c.in, st = c.st, press = I.fire && !c.was.fire, let_ = !I.fire && c.was.fire; if (c.lock) { if (!I.fire) c.lock = false; } const lock = c.lock; const use = I.item && !c.was.item; c.was.fire = I.fire; c.was.item = I.item;
    for (const k of ['push', 'choke', 'tumble', 'spin', 'safe', 'shine', 'slide']) c[k] = Math.max(0, c[k] - dt); c.soot = Math.max(0, c.soot - dt * 0.35); if (c.push <= 0) c.pushK = 1;
    if (c.roll > 0 && (c.roll -= dt) <= 0) { c.item = c.next; this.tell('item', c); }
    const down = c.tumble > 0 || c.spin > 0, sp0 = Math.hypot(c.v[0], c.v[1]);
    // pressing: a hop, and with the wheel turned a slide begins
    if (press && !down && !lock && c.choke <= 0 && !c.air) { c.vz = 5.6; c.air = true; c.hopped = true; c.hold = 0; c.side = Math.abs(I.x) > 0.25 && sp0 > 12 ? -Math.sign(I.x) : 0; this.tell('hop', c); }
    // pressed in the air, or thrown out of a slide with the button still down: it counts as soon as it can
    if (press && !lock) c.keen = true; if (!I.fire) c.keen = false; if (c.keen && c.hold < 0 && !down && !c.air && c.choke <= 0 && Math.abs(c.lat) < c.w + 1) c.hold = 0;
    if (c.hold >= 0) {
      if (!c.side && I.fire && !c.air && Math.abs(I.x) > 0.35 && sp0 > 12) { c.side = -Math.sign(I.x); c.hold = 0; }
      // through an S the slide changes sides and keeps its pressure; in the sand there is none
      if (c.side && ((I.own === undefined ? I.x : I.own) * c.side > 0.6 || I.x * c.side > 0.72)) { if ((c.flop += dt) > SLIDE.flip) { c.side = -c.side; c.flop = 0; } } else c.flop = 0; if (c.side && !c.air && Math.abs(c.lat) > c.w + 1.6) { c.side = 0; c.hold = -1; }
      if (down) { c.hold = -1; c.side = 0; } else if (c.side && I.fire) { const old = this.worth(c); c.hold += dt; const w = this.worth(c); if (w === 2 && old !== 2) this.tell('ready', c); if (c.hold > FIRE.burst) this.misfire(c); }
      if (let_ || !I.fire) { if (c.side && c.hold >= 0) this.fire(c, this.worth(c)); c.hold = -1; c.side = 0; }
    }
    if (use && c.item && !down && !c.fin) this.use(c);
    // steering
    let x = clamp(I.x, -1, 1); if (c.shine > 0) x = clamp(x + Math.sin(this.t * 5.3 + c.id) * 0.34, -1, 1); if (down) x = 0;
    c.steer = damp(c.steer, x, c.side ? 7 : 10, dt); const cy = Math.cos(c.yaw), sy = Math.sin(c.yaw), along = c.v[0] * cy + c.v[1] * sy, back = along < -0.5;
    let turn = -c.steer * st.turn * clamp(sp0 / 9, 0, 1) * (1 - 0.3 * clamp(sp0 / 60, 0, 1)); if (c.side) { const k = clamp(-c.steer * c.side, -1, 1); turn = c.side * st.turn * (SLIDE.base + k * (k > 0 ? SLIDE.add : SLIDE.back)); } if (back) turn = -turn; if (c.air) turn *= 0.55; if (!down) c.yaw = wrap(c.yaw + turn * dt);
    // where the car stands
    const q = Road.find(c.p[0], c.p[1], c.s), over = Math.abs(q.lat) - q.w; c.road = over < 0.4; c.w = q.w;
    const boost = Math.max(c.push > 0 ? c.pushK : c.shine > 0 ? 1.4 : 1, !c.air && this.bombs.length && this.tater(c) ? TATER.push : 1), sand = c.road || c.air ? 1 : boost > 1.3 ? 0.9 : 0.58, top = st.speed * (c.pace || 1) * boost * sand * (c.side ? 0.95 : 1) * (c.choke > 0 ? 0.45 : 1) * (c.fin ? 0.7 : 1);
    // speed: towards the top, or down to it
    let sp = sp0 * (back ? -1 : 1), way = sp0 > 0.6 ? Math.atan2(c.v[1], c.v[0]) + (back ? Math.PI : 0) : c.yaw;
    if (down) sp *= Math.exp(-(c.tumble > 0 ? 1.9 : 1.5) * dt); else if (I.brake) sp = Math.max(-9, sp - (sp > 0 ? 46 : 16) * dt); else if (!c.air || boost > 1) { if (sp < top) sp += (st.accel * (boost > 1 ? 2.6 : 1) * (1 - 0.72 * clamp(sp / top, 0, 1)) + (sp < 0 ? 30 : 0)) * dt; else sp = damp(sp, top, c.road ? 1.5 : 3.4, dt); }
    const grip = c.slide > 0 || down ? 0.7 : c.air ? 0.8 : c.side ? SLIDE.grip : c.road ? st.grip : 4.2, off = wrap(c.yaw - way); way += off * (1 - Math.exp(-grip * dt)); if (!c.air) sp *= 1 - Math.abs(off) * (c.side ? 0.16 : 0.5) * dt; c.slip = down ? 0 : off; c.v = [Math.cos(way) * sp, Math.sin(way) * sp];
    // the edge of the world: soft, then the vulture
    if (over > 15) { const p = Road.at(q.s), k = (over - 15) * 1.6 * dt; const dx = p.x - c.p[0], dy = p.y - c.p[1], l = Math.hypot(dx, dy) || 1; c.v[0] += dx / l * k * 4; c.v[1] += dy / l * k * 4; }
    // the easy level keeps the player's car from running out of the road
    const hem = c.me && !c.brain && !down && (!c.air || c.hopped) ? [1, 0.5, 0][this.o.level] * clamp((over + 4.4) / 3, 0, 1) : 0; if (hem) { const y = Road.yaw[Math.floor(q.s) % Road.N], g = Math.sign(q.lat), nx = Math.sin(y) * g, ny = -Math.cos(y) * g, out = c.v[0] * nx + c.v[1] * ny; if (out > 0) { const z = out * (1 - Math.exp(-hem * 12 * dt)); c.v[0] -= nx * z; c.v[1] -= ny * z; } }
    c.p[0] += c.v[0] * dt; c.p[1] += c.v[1] * dt; this.walls(c);
    let r = Road.find(c.p[0], c.p[1], c.s); if (Road.loop) r = this.loop(c, r, dt); const ds = Road.gap(c.s, r.s); c.s = r.s; c.lat = r.lat; c.prog += ds;
    // up and down. A car leaves the ground when the ground falls away faster than it would
    const z = Road.ground(c.p[0], c.p[1], r); if (c.air) { c.vz -= G0 * dt; c.p[2] += c.vz * dt; c.fly = (c.fly || 0) + dt; if (c.p[2] <= z) { const hit = -c.vz; c.p[2] = z; c.air = false; c.squash = clamp(hit / 26, 0, 0.5); if (c.fly > 0.55) { c.stat.air = Math.max(c.stat.air, c.fly); this.tell('land', c, hit); } c.fly = 0; c.hopped = false; c.vz = 0; } }
    else { const vz = clamp((z - c.p[2]) / dt, -40, 15), free = c.p[2] + c.vz * dt - G0 * dt * dt * 0.5; if (free > z + 0.05 && sp > 8) { c.air = true; c.fly = 0; c.vz -= G0 * dt; c.p[2] = free; } else { c.vz = lerp(c.vz, vz, 0.5); c.p[2] = z; } }
    c.squash = damp(c.squash, 0, 9, dt);
    // hot spots and puddles
    if (!c.air) for (const P of PADS) if (Math.abs(Road.gap(P.s, c.s)) < 3.4 && Math.abs(c.lat - P.lat) < 2.6 && c.push < 0.7) { this.shove(c, 0.95, 1.38); this.tell('pad', c); }
    if (!c.air && c.safe <= 0) for (const g of this.goo) if (g.t > 0.35 && Math.abs(g.z - c.p[2]) < 4 && Math.hypot(g.x - c.p[0], g.y - c.p[1]) < g.r + 0.9) { g.left = Math.min(g.left, 0.3); this.whirl(c, g.by); break; }
    // stuck, upside down in the dunes or driving home: put back on the road
    const lost = over > 34 || (Math.abs(sp) < 3 && !down && !I.brake && this.t > 2.5); c.lost = lost ? c.lost + dt : 0; c.away = over > 4 && Math.abs(sp) < 16 ? (c.away || 0) + dt : Math.max(0, (c.away || 0) - dt); if (c.lost > (over > 34 ? 0.5 : 1.6) || c.away > 2.2) { c.away = 0; this.rescue(c); }
    const dir = Math.cos(wrap(c.yaw - Road.yaw[Math.floor(c.s) % Road.N])); c.wrong = dir < -0.4 && sp > 6 ? c.wrong + dt : 0;
    // laps
    const lap = Math.floor(c.prog / Road.L); if (lap > c.lap) { const time = this.t - c.lapAt; if (!c.best || time < c.best) c.best = time; c.lapAt = this.t; c.lap = lap; if (lap >= this.laps && !c.fin) { c.fin = this.t; c.place = ++this.done; this.order.push(c); this.tell('finish', c); if (c.me && !c.brain && typeof Brain !== 'undefined') c.brain = new Brain(c, 1); } else if (!c.fin) this.tell('lap', c, lap); }
  },
  rescue(c) { const p = Road.at(c.s, clamp(c.lat, -3, 3)); c.p = [p.x, p.y, p.z + 5]; c.v = [Math.cos(p.yaw) * 6, Math.sin(p.yaw) * 6]; c.vz = 0; c.air = true; c.fly = 0; c.yaw = p.yaw; c.lost = 0; c.safe = 1.5; c.hold = -1; c.side = 0; this.tell('rescue', c); },
  walls(c) {
    for (const f of FENCES) { if (Road.mod(c.s - f.a) > Road.mod(f.b - f.a)) continue; const q = Road.find(c.p[0], c.p[1], c.s), k = Math.abs(q.lat) - q.w - (Road.T.walls ? Road.T.walls - 1 : 0.1); if (k <= 0) continue; const a = Road.yaw[Math.floor(q.s) % Road.N], g = Math.sign(q.lat), nx = Math.sin(a) * g, ny = -Math.cos(a) * g, vn = c.v[0] * nx + c.v[1] * ny; c.p[0] += nx * k; c.p[1] += ny * k; if (vn < 0) { c.v[0] -= nx * vn * 1.3; c.v[1] -= ny * vn * 1.3; if (vn < -7) this.tell('crash', c, null, -vn); } }
    for (const o of this.solids) {
      if (o.off > 0) continue; const dx = c.p[0] - o.x, dy = c.p[1] - o.y, m = o.r + 1.25, d2 = dx * dx + dy * dy; if (d2 > m * m || c.p[2] > o.z + o.h) continue; const d = Math.sqrt(d2) || 0.01, nx = dx / d, ny = dy / d, vn = c.v[0] * nx + c.v[1] * ny;
      if (o.soft) { o.off = 7; if (vn < 0) { c.v[0] *= 0.9; c.v[1] *= 0.9; } this.tell('knock', c, o); continue; }
      c.p[0] = o.x + nx * m; c.p[1] = o.y + ny * m; if (vn < 0) { c.v[0] -= nx * vn * 1.35; c.v[1] -= ny * vn * 1.35; if (vn < -9) { c.v[0] *= 0.72; c.v[1] *= 0.72; c.stat.bumps++; if (vn < -17) { c.hold = -1; c.side = 0; } this.tell('crash', c, o, -vn); } }
    }
  },
  // the potato on a car's roof, once it has landed
  tater(c) { return this.bombs.find((q) => q.on === c && q.fly <= 0) || null; },
  // it goes over at a touch, and the cars are longer than the circles bump() works with
  hand() {
    for (const q of this.bombs) { if (q.fly > 0 || q.hot > 0) continue; const a = q.on, cs = Math.cos(a.yaw), sn = Math.sin(a.yaw);
      for (const b of this.cars) { if (b === a || b.fin || b === q.last && q.back > 0 || Math.abs(a.p[2] - b.p[2]) > 2.2 || this.bombs.some((z) => z.on === b)) continue; const dx = b.p[0] - a.p[0], dy = b.p[1] - a.p[1]; if (((dx * cs + dy * sn) / TATER.along) ** 2 + ((dy * cs - dx * sn) / TATER.across) ** 2 > 1) continue;
        q.n = (q.n || 0) + 1; q.last = a; q.back = TATER.back; q.on = b; q.hot = 0.35; q.fuse = Math.max(q.fuse, TATER.rest - q.n * 0.3); this.tell('pass', q, b); break; } }
  },
  // cars against cars: the heavier one stays
  bump() {
    const C = this.cars; for (let i = 0; i < C.length; i++) for (let j = i + 1; j < C.length; j++) {
      const a = C[i], b = C[j], dx = b.p[0] - a.p[0], dy = b.p[1] - a.p[1], d = Math.hypot(dx, dy) || 0.01, m = R_CAR * 2 * 0.82; if (d > m || Math.abs(a.p[2] - b.p[2]) > 1.7) continue;
      const nx = dx / d, ny = dy / d, A = a.st.mass * (a.shine > 0 ? 2.5 : 1), B_ = b.st.mass * (b.shine > 0 ? 2.5 : 1), k = m - d, wa = B_ / (A + B_), wb = A / (A + B_); a.p[0] -= nx * k * wa; a.p[1] -= ny * k * wa; b.p[0] += nx * k * wb; b.p[1] += ny * k * wb;
      const rel = (b.v[0] - a.v[0]) * nx + (b.v[1] - a.v[1]) * ny; if (rel < 0) { const J = -rel * 1.7; a.v[0] -= nx * J * wa; a.v[1] -= ny * J * wa; b.v[0] += nx * J * wb; b.v[1] += ny * J * wb; }
      const hard = Math.max(-rel, 0); if (hard > 3) { if (!(a.rub > this.t)) this.tell('bonk', a, b, hard); a.rub = b.rub = this.t + 0.4; }
    }
  },
  // spun round by something slippery, thrown over by something that explodes
  whirl(c, by) { if (c.safe > 0 || c.fin) return; c.spin = 1.05; c.safe = 2.1; c.hold = -1; c.side = 0; c.push = 0; c.shine = 0; if (by && by !== c) by.stat.hits++; this.tell('whirl', c, by); },
  blow(c, by, k = 1) { if (c.safe > 0 || c.fin) return; c.tumble = 1.35 * k; c.safe = c.tumble + 1.3; c.vz = 11 * k; c.air = true; c.fly = 0; c.hopped = false; c.hold = -1; c.side = 0; c.push = 0; c.shine = 0; c.soot = 1; c.flip = c.tumble; if (by && by !== c) by.stat.hits++; this.tell('blow', c, by); },

  // ---------- crates and what is in them ----------
  draw(c) { if (this.o.lesson) return 'shine'; const o = Object.entries(ITEMS), w = o.map(([, i]) => i.odds[c.place - 1]); let r = this.rng() * w.reduce((a, b) => a + b, 0); for (let i = 0; i < o.length; i++) if ((r -= w[i]) < 0) return o[i][0]; return 'slop'; },
  ahead(c, n = 1) { let best = null, bd = 1e9; for (const o of this.cars) { const d = o.prog - c.prog; if (o !== c && !o.fin && d > 0 && d < bd) { bd = d; best = o; } } return best; },
  use(c) {
    const k = c.item; c.item = ''; const f = [Math.cos(c.yaw), Math.sin(c.yaw)]; this.tell('use', c, k);
    if (k === 'shine') { c.shine = 1.9; this.shove(c, 0.3, 1.5); }
    if (k === 'slop') { const x = c.p[0] - f[0] * 4.4, y = c.p[1] - f[1] * 4.4, q = Road.find(x, y, c.s); this.goo.push({ x, y, z: Road.ground(x, y, q), r: 2.1, t: 0, left: 26, by: c, s: q.s, lat: q.lat }); if (this.goo.length > 6) this.goo.shift(); }
    if (k === 'ball') this.balls.push({ s: c.s + 5, lat: c.lat, by: c, t: 0, to: this.ahead(c), p: [0, 0, 0], v: 66 });
    if (k === 'bomb') { const to = this.ahead(c) || this.cars.filter((o) => o !== c).sort((a, b) => b.prog - a.prog)[0]; this.bombs.push({ on: to, by: c, fuse: TATER.fuse, fly: 0.7, from: c.p.slice(), hot: 1, back: 0 }); }
  },
  things(dt) {
    for (const o of this.solids) if (o.off > 0) o.off -= dt; for (const h of this.holes) h.t += dt; this.holes = this.holes.filter((h) => h.t < 14);
    for (const k of this.crates) { if (k.off > 0) { k.off -= dt; continue; } for (const c of this.cars) if (Math.hypot(c.p[0] - k.x, c.p[1] - k.y) < 2.5 && c.p[2] < k.z + 2.6 && c.p[2] > k.z - 9) { k.off = 3.5; if (!c.item && c.roll <= 0 && !c.fin) { c.roll = 0.9; c.next = this.draw(c); } this.tell('crate', c, k); break; } }
    for (const g of this.goo) { g.t += dt; g.left -= dt; } this.goo = this.goo.filter((g) => g.left > 0);
    // the ball rolls along the road and leans towards the car it wants
    this.balls = this.balls.filter((b) => {
      b.t += dt; b.s = Road.mod(b.s + b.v * dt); const to = b.to && !b.to.fin ? b.to : null; if (to) { const d = Road.gap(b.s, to.s); b.lat = damp(b.lat, d < 45 && d > -4 ? to.lat : clamp(b.lat, -4, 4), d < 45 ? 5 : 1.5, dt); } const w = Road.at(b.s, b.lat); b.p = [w.x, w.y, w.z + 0.8 + Math.abs(Math.sin(b.t * 7)) * 1.7];
      for (const c of this.cars) if ((c !== b.by || b.t > 1.5) && Math.hypot(c.p[0] - w.x, c.p[1] - w.y) < 2.7 && Math.abs(c.p[2] - w.z) < 3.4) { this.tell('smack', c, b); this.blow(c, b.by, 0.75); return false; } if (b.t > 9) { this.tell('burst', b); return false; } return true;
    });
    this.bombs = this.bombs.filter((q) => { q.hot -= dt; q.back -= dt; if (q.fly > 0) { q.fly -= dt; if (q.fly <= 0) this.tell('land_bomb', q); return true; } const beat = q.fuse < 2 ? 5 : 2, was = Math.ceil(q.fuse * beat); q.fuse -= dt; if (q.on.fin) return false; if (Math.ceil(q.fuse * beat) !== was) this.tell('tick', q); if (q.fuse > 0) return true; const p = q.on.p.slice(); if (!q.on.loop) this.holes.push({ x: p[0], y: p[1], r: 3.2, t: 0 }); if (this.holes.length > 5) this.holes.shift(); this.tell('boom', p, q); q.on.safe = 0; this.blow(q.on, q.by, 1.1); for (const c of this.cars) if (c !== q.on && c.loop === q.on.loop && Math.hypot(c.p[0] - p[0], c.p[1] - p[1]) < 6.5) this.blow(c, q.by, 0.7); return false; });
  },
  // who is where. The player hears about it when it stays that way
  rank() {
    const L = this.cars.slice().sort((a, b) => (a.fin && b.fin ? a.fin - b.fin : a.fin ? -1 : b.fin ? 1 : b.prog - a.prog)); L.forEach((c, i) => { if (c.fin) return; if (i + 1 !== c.place) { const up = i + 1 < c.place; c.place = i + 1; if (this.t > 3 && up) this.tell('passed', c, L[i + 1]); } });
    if (this.phase === 'race' && (this.done === this.cars.length || (this.me() && this.me().fin && this.t > this.me().fin + 3.2))) { this.phase = 'over'; this.tell('over', L); }
  },
  me() { return this.cars.find((c) => c.me); },
  // into the loop, round (slower on the way up, faster on the way down) and out again. r: where the car is now
  loop(c, r, dt) {
    const O = Road.loop, go = (on, dx = 0, dy = 0) => { c.loop = on; c.p[0] += dx; c.p[1] += dy; c.p[2] += on ? Road.UP : -Road.UP; this.tell('loop', c, on); };
    if (!c.loop) { if (!Road.inLoop(r.s)) return r; if (Math.abs(Road.gap(O.a, c.s)) < 8) go(true); else r.s = Road.mod(O.b); return r; }
    const u = Road.along(c.p), cs = Math.cos(O.yaw), sn = Math.sin(O.yaw); if (u >= O.len) { go(false, O.X[0] - O.E[0] - cs * O.len, O.X[1] - O.E[1] - sn * O.len); r = Road.find(c.p[0], c.p[1], O.b); if (Road.inLoop(r.s)) r.s = Road.mod(O.b); return r; } if (u < 0) { go(false); r = Road.find(c.p[0], c.p[1], O.a - 1); if (Road.inLoop(r.s)) r.s = O.a - 0.5; return r; }
    const k = -9 * Road.wound(u).f[2] * dt; c.v[0] += cs * k; c.v[1] += sn * k; return r;
  },
  // the easy level holds the wheel with the player, the next one a little, the last one not at all
  guide(c, x) {
    const L = this.o.level; if (!(L < 2) || (c.air && !c.hopped) || c.spin > 0 || c.tumble > 0 || this.phase !== 'race') return x; const v = this.speed(c), W = c.w - 2.5, look = (d, lane) => { const t = Road.ahead(c, d, clamp(c.lat, -W, W) * lane); return wrap(Math.atan2(t.y - c.p[1], t.x - c.p[0]) - c.yaw); };
    // in a slide: the turn the road asks for, taken back from what the slide does by itself
    if (c.side) { const turn = Road.curve[Math.floor(Road.mod(c.s + v * 0.25)) % Road.N] * v + (look(8 + v * 0.34, 0.5) + c.slip * 0.5) * 2.8, d = turn * c.side / c.st.turn - SLIDE.base, k = d / (d > 0 ? SLIDE.add : SLIDE.back); return clamp(lerp(x, x * 0.12 - c.side * clamp(k, -1, 1), [0.95, 0.6][L]), -1, 1); }
    return clamp(x + clamp(-look(8 + v * 0.34, 0.75) * 1.7, -0.75, 0.75) * [1, 0.35][L] * (1 - 0.55 * Math.abs(x)), -1, 1);
  }
};
