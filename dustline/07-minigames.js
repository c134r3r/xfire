'use strict';
// ============================================================
// DUSTLINE - minigames: side-view action between turns
//   convoy : jump along a moving oil convoy, reach the cab
//   bunker : storm a fortified town, plant a charge at the core
// ============================================================
const MG_H = 540;            // world height (screen is scaled to fit)
const MG_GRAV = 1900, MG_JUMP = 720, MG_RUN = 260;
const GANTRY_LOW = 326;       // underside of the gantry beam (world y); duck to pass

// baked trailers: deck height and length must match tools/asset-baker/lib/props.js
const TRAILERS = { tankerA: { w: 320, h: 108 }, tankerB: { w: 290, h: 106 }, tankerC: { w: 270, h: 104 }, cab: { w: 260, h: 150 } };

const Mini = {
  active: false, kind: null, keys: {}, res: null,

  start(opt) {
    this.opt = opt; this.kind = opt.kind; this.active = true; this.done = false; this.ended = false; this.res = null;
    this.keys = {}; this.t = 0; this.bullets = []; this.fx = []; this.pick = []; this.enemies = [];
    this.solids = []; this.hazards = []; this.msg = null; this.oil = 0; this.lives = opt.lives; this.deaths = 0;
    this.limit = opt.kind === 'convoy' ? 75 : 120;
    this.plant = 0; this.shake = 0; this.flash = 0;
    if (opt.kind === 'convoy') this.buildConvoy(); else this.buildBunker();
    this.p = { x: this.spawn.x, y: this.spawn.y, vx: 0, vy: 0, ground: false, duck: false, face: 1, cool: 0, inv: 1.5, walk: 0, dead: 0 };
    this.cam = this.spawn.x - 300;
    this.buildSky();
    this.banner(opt.kind === 'convoy' ? 'REACH THE CAB' : 'BLOW THE CORE', opt.kind === 'convoy' ? 'Duck under the gantries, grab oil drums' : 'Clear the nests, ' + (TOUCH ? 'stop' : 'hold E') + ' at the blast door');
  },
  banner(a, b) { this.msg = { a, b, t: 0 }; },

  // ---------- levels ----------
  buildConvoy() {
    // the convoy is the world: trailers ride on the road, the road scrolls under them
    this.road = 470; this.len = 3300; let x = 120;
    this.cars = [];
    const n = 8;
    for (let i = 0; i < n; i++) {
      // near-equal deck heights: one gantry fits every trailer; never the same trailer twice in a row
      const kind = i === n - 1 ? 'cab' : ['tankerA', 'tankerB', 'tankerC'][(i + (this.shuffle = i ? this.shuffle : randi(0, 2))) % 3], { w, h } = TRAILERS[kind];
      const top = this.road - h, c = { x, w, top, kind, cab: i === n - 1, bob: rand(0, TAU) };
      this.cars.push(c);
      this.solids.push({ x, y: top, w, h: 6, car: c });
      if (!c.cab && i > 0) {
        if (Math.random() < 0.75) this.enemies.push(this.guard(x + w * rand(0.45, 0.8), top, 'rifle'));
        for (let k = 0; k < 2; k++) this.pick.push({ x: x + rand(30, w - 30), y: top - 16, kind: 'drum', got: false });
      }
      if (i === 3 || i === 6) this.enemies.push(this.guard(x + w * 0.3, top, 'mg'));
      x += w + (i === n - 2 ? 70 : rand(70, 120));
    }
    this.goal = this.cars[n - 1];
    this.len = x + 200;
    this.spawn = { x: 180, y: this.cars[0].top };
    this.nextGantry = 4;
  },
  buildBunker() {
    this.road = 470; this.len = 2500;
    const S = (x, y, w, h, kind = 'block') => this.solids.push({ x, y, w, h, kind });
    S(-200, this.road, this.len + 400, 200, 'floor');
    // terraces, walls and nests
    S(420, 400, 160, 70, 'blockA'); S(760, 360, 220, 22, 'deckA'); S(1050, 400, 120, 70, 'blockB');
    S(1300, 330, 260, 22, 'deckB'); S(1340, 352, 26, 118, 'pillar'); S(1500, 352, 26, 118, 'pillar');
    S(1680, 410, 140, 60, 'blockC'); S(1880, 340, 180, 22, 'deckC');
    S(2150, 250, 350, 220, 'core');
    this.enemies.push(this.guard(520, 400, 'rifle'), this.guard(880, 360, 'rifle'), this.guard(1110, 400, 'mg'),
      this.guard(1450, 330, 'rifle'), this.guard(1250, this.road, 'rifle'), this.guard(1750, 410, 'mg'),
      this.guard(1990, 340, 'rifle'), this.guard(2080, this.road, 'rifle'));
    for (const x of [300, 720, 1000, 1560, 1980]) this.pick.push({ x, y: this.road - 16, kind: 'drum', got: false });
    this.door = { x: 2130, y: this.road };
    this.spawn = { x: 120, y: this.road };
    this.checkpoints = [120, 1000, 1600];
  },
  guard(x, y, kind) {
    return { x, y, kind, hp: kind === 'mg' ? 5 : 1, face: -1, cool: rand(0.6, 1.6), alive: true, hit: 0, dead: 0, burst: 0 };
  },

  // ---------- update ----------
  // Fixed small steps: bullets, jumps and gantries must behave the same at any
  // frame rate. With one step per frame, shots jumped over guards and a slow
  // machine could not jump as high as a fast one.
  update(dt) {
    for (let left = dt; this.active && left > 1e-6; left -= 1 / 120) this.step(Math.min(left, 1 / 120));
  },
  step(dt) {
    if (!this.active) return;
    this.t += dt;
    if (this.msg) { this.msg.t += dt; if (this.msg.t > 2.6) this.msg = null; }
    this.shake = Math.max(0, this.shake - dt * 30); this.flash = Math.max(0, this.flash - dt * 3);
    for (const f of this.fx) f.t += dt;
    this.fx = this.fx.filter((f) => f.t < f.life);
    if (this.done) { this.doneT += dt; if (this.doneT > 2.2 && !this.ended) { this.ended = true; this.active = false; this.opt.onEnd(this.res); } return; }
    if (this.t > this.limit) return this.finish(false, 'TIME IS UP');
    const p = this.p;
    if (this.kind === 'convoy') this.updateConvoy(dt);
    if (p.dead > 0) {
      p.dead -= dt;
      if (p.dead <= 0) this.respawn();
    } else this.updatePlayer(dt);
    this.updateEnemies(dt);
    this.updateBullets(dt);
    // camera leads the runner
    const vw = this.vw || 1200, want = p.x - Math.min(340, vw * 0.36) + p.face * Math.min(60, vw * 0.07);
    this.cam += (want - this.cam) * Math.min(1, dt * 4);
    this.cam = clamp(this.cam, -100, this.len - Math.min(900, vw));
  },
  // trailers only bob in the picture; collision stays on the fixed deck, so
  // ground contact (and ducking) cannot flicker at high frame rates
  carBob(c) { return c ? Math.sin(this.t * 7 + c.bob) * 1.6 : 0; },
  updateConvoy(dt) {
    // overhead gantries sweep back along the convoy
    this.nextGantry -= dt;
    if (this.nextGantry <= 0) {
      this.nextGantry = rand(3.2, 5.2);
      this.hazards.push({ x: this.p.x + 900, warn: 1.4, kind: 'gantry' });
    }
    for (const h of this.hazards) { if (h.warn > 0) h.warn -= dt; else h.x -= 620 * dt; }
    this.hazards = this.hazards.filter((h) => h.x > this.cam - 200);
  },
  standH() { return this.p.duck ? 28 : 46; },   // matches the ~44 unit sprite (squashed to ~27 when ducking)
  updatePlayer(dt) {
    const p = this.p, k = this.keys;
    const L = k.KeyA || k.ArrowLeft, R = k.KeyD || k.ArrowRight;
    p.duck = !!(k.KeyS || k.ArrowDown) && p.ground;
    const sp = p.duck ? MG_RUN * 0.35 : MG_RUN;
    const tx = (R ? 1 : 0) - (L ? 1 : 0);
    p.vx += (tx * sp - p.vx) * Math.min(1, dt * (p.ground ? 14 : 5));
    if (tx) p.face = tx;
    if ((k.KeyW || k.ArrowUp || k.Space) && p.ground && !p.jumpHeld) { p.vy = -MG_JUMP; p.ground = false; Snd.click(); }
    p.jumpHeld = !!(k.KeyW || k.ArrowUp || k.Space);
    p.vy += MG_GRAV * dt;
    const ox = p.x, oy = p.y;
    p.x += p.vx * dt; p.y += p.vy * dt;
    p.x = clamp(p.x, 20, this.len - 20);
    // collisions: tops of everything, sides of solid blocks
    p.ground = false;
    for (const s of this.solids) {
      const inX = p.x > s.x - 8 && p.x < s.x + s.w + 8;
      if (inX && p.vy >= 0 && oy <= s.y + 2 && p.y >= s.y) { p.y = s.y; p.vy = 0; p.ground = true; p.surf = s; }
      if (s.h > 30 && p.y > s.y + 4 && p.y - this.standH() < s.y + s.h) {
        if (ox <= s.x - 8 && p.x > s.x - 8) p.x = s.x - 8;
        if (ox >= s.x + s.w + 8 && p.x < s.x + s.w + 8) p.x = s.x + s.w + 8;
      }
    }
    if (Math.abs(p.vx) > 20 && p.ground) p.walk += dt * Math.abs(p.vx) / 26;
    p.cool -= dt; p.inv -= dt;
    if (k.KeyF || k.KeyJ || k.Enter || (TOUCH && this.foeAhead(tx))) this.shoot();
    // fell between trailers or off the world
    if (p.y > MG_H + 60) return this.die('FELL UNDER THE WHEELS');
    // gantries take the head off anyone standing on a trailer
    for (const h of this.hazards) {
      if (h.warn > 0) continue;
      if (Math.abs(h.x - p.x) < 20 && p.y - this.standH() < GANTRY_LOW) return this.die('HIT BY A GANTRY');
    }
    for (const q of this.pick) {
      if (!q.got && Math.abs(q.x - p.x) < 22 && Math.abs(q.y - (p.y - 16)) < 30) {
        q.got = true; this.oil += 15; Snd.coins();
        this.fx.push({ kind: 'text', x: q.x, y: q.y - 20, txt: '+15', t: 0, life: 1 });
      }
    }
    // goals
    if (this.kind === 'convoy' && p.surf === this.solids.find((s) => s.car === this.goal) && p.ground) return this.finish(true, 'CONVOY STOPPED');
    if (this.kind === 'bunker') {
      const atDoor = Math.abs(p.x - (this.door.x - 10)) < 40 && p.ground && p.y >= this.road - 2;
      if (atDoor && (k.KeyE || (TOUCH && !tx))) {
        this.plant += dt;
        if (Math.random() < dt * 8) Snd.click();
        if (this.plant >= 1.6) {
          for (let i = 0; i < 16; i++) this.fx.push({ kind: 'boom', x: this.door.x + 60 + rand(-60, 160), y: this.road - rand(0, 200), t: -i * 0.06, life: 0.9 });
          this.shake = 22; this.flash = 1; Snd.boom();
          return this.finish(true, 'CORE DESTROYED');
        }
      } else this.plant = Math.max(0, this.plant - dt * 2);
      for (const c of this.checkpoints) if (p.x > c) this.spawn = { x: c, y: this.road };
    }
  },
  // a thumb has enough to do with running: whoever stands in the line of fire is shot at
  foeAhead(tx) {
    const p = this.p, y = p.y - (p.duck ? 18 : 32), reach = Math.min(560, (this.vw || 1200) * 0.72); let back = false;
    for (const e of this.enemies) {
      const dx = e.x - p.x, d = Math.abs(dx); if (!e.alive || d > reach || y <= e.y - 50 || y >= e.y) continue;
      if (this.solids.some((s) => s.h > 30 && y > s.y && y < s.y + s.h && Math.min(p.x, e.x) < s.x + s.w && Math.max(p.x, e.x) > s.x)) continue;
      if (dx * p.face > 0) return true; back = true;
    }
    if (back && !tx) { p.face = -p.face; return true; }
    return false;
  },
  shoot() {
    const p = this.p;
    if (p.cool > 0) return;
    p.cool = 0.22;
    const y = p.y - (p.duck ? 18 : 32);
    // `from`: the shot is checked from the shooter's body on, so a guard closer than the muzzle is hit too
    this.bullets.push({ x: p.x + p.face * 18, from: p.x, y, vx: p.face * 1300, vy: 0, mine: true, life: 0.7 });
    this.fx.push({ kind: 'flash', x: p.x + p.face * 22, y, t: 0, life: 0.06 });
    Snd.rifle();
  },
  updateEnemies(dt) {
    const p = this.p;
    for (const e of this.enemies) {
      if (!e.alive) { e.dead += dt; continue; }
      e.hit = Math.max(0, e.hit - dt);
      // ride the trailers in the convoy
      if (this.kind === 'convoy') {
        const s = this.solids.find((q) => q.car && e.x >= q.x && e.x <= q.x + q.w);
        if (s) { e.y = s.y; e.car = s.car; }
      }
      const dx = p.x - e.x, dist = Math.abs(dx);
      e.face = dx > 0 ? 1 : -1;
      if (p.dead > 0 || dist > Math.min(520, (this.vw || 1200) * 0.62)) continue;      // only what is on screen shoots
      e.cool -= dt;
      if (e.cool <= 0) {
        if (e.kind === 'mg') {
          e.burst = 4; e.cool = 2.4;
        } else { e.cool = rand(1.5, 2.4); this.enemyShot(e); }
      }
      if (e.burst > 0 && (e.bt = (e.bt || 0) - dt) <= 0) { e.bt = 0.11; e.burst--; this.enemyShot(e); }
    }
  },
  enemyShot(e) {
    // chest height: ducking lets it pass overhead
    const y = e.y - 34;     // chest height: a ducked runner (28) lets it pass
    this.bullets.push({ x: e.x + e.face * 18, y, vx: e.face * 640, vy: 0, mine: false, life: 1.3 });
    this.fx.push({ kind: 'flash', x: e.x + e.face * (e.kind === 'mg' ? 56 : 22), y, t: 0, life: 0.06 });
    if (e.kind === 'mg') Snd.mg(); else Snd.rifle();
  },
  updateBullets(dt) {
    const p = this.p;
    for (const b of this.bullets) {
      b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
      for (const s of this.solids) if (s.h > 30 && b.x > s.x && b.x < s.x + s.w && b.y > s.y && b.y < s.y + s.h) { b.life = 0; this.fx.push({ kind: 'spark', x: b.x, y: b.y, t: 0, life: 0.2 }); }
      if (b.life <= 0) continue;
      if (b.mine) {
        // the stretch covered since the last step; the nearest guard on it takes the bullet
        const from = b.from === undefined ? b.x - b.vx * dt : b.from, lo = Math.min(from, b.x), hi = Math.max(from, b.x);
        b.from = undefined;
        let e = null;
        for (const q of this.enemies) {
          if (!q.alive || q.x + 16 < lo || q.x - 16 > hi || b.y <= q.y - 50 || b.y >= q.y) continue;
          if (!e || Math.abs(q.x - from) < Math.abs(e.x - from)) e = q;
        }
        if (e) {
          b.life = 0; e.hp--; e.hit = 0.12;
          if (e.hp <= 0) { e.alive = false; Snd.cry(); this.fx.push({ kind: 'text', x: e.x, y: e.y - 70, txt: e.kind === 'mg' ? 'NEST DOWN' : '', t: 0, life: 1 }); }
        }
      } else if (p.dead <= 0 && p.inv <= 0 && Math.abs(b.x - p.x) < 12 && b.y > p.y - this.standH() && b.y < p.y) {
        b.life = 0; this.die('SHOT');
      }
    }
    this.bullets = this.bullets.filter((b) => b.life > 0);
  },
  die(why) {
    const p = this.p;
    if (p.dead > 0) return;
    p.dead = 1.3; this.lives--; this.deaths++;
    this.shake = 10; Snd.cry();
    this.banner(why, this.lives > 0 ? `${this.lives} left` : 'NO ONE LEFT');
    if (this.lives <= 0) this.finish(false, why);
  },
  respawn() {
    const p = this.p;
    let sx = this.spawn.x, sy = this.spawn.y;
    if (this.kind === 'convoy') {
      // back onto the last trailer behind where we fell
      const c = [...this.cars].reverse().find((q) => q.x < p.x) || this.cars[0];
      sx = c.x + 40; sy = c.top;
    }
    Object.assign(p, { x: sx, y: sy - 1, vx: 0, vy: 0, inv: 1.6, dead: 0 });
    this.bullets = this.bullets.filter((b) => b.mine);
  },
  finish(ok, why) {
    if (this.done) return;
    this.done = true; this.doneT = 0;
    this.res = { ok, oil: this.oil, deaths: this.deaths, why };
    this.banner(ok ? why : 'FAILED', ok ? (this.kind === 'convoy' ? 'The drivers bail out. The oil is ours.' : 'The garrison scatters.') : why);
    Snd.sting(ok);
  },

  // ---------- drawing ----------
  // The backdrop is painted once per screen size: a sky, then three depth
  // layers that slide at different speeds. Skyline parts are the exact
  // structures of the battle horizon, only larger.
  buildSky() { this.bd = null; },
  renderBackdrop(w, h) {
    const z = h / MG_H, night = this.kind === 'bunker', rng = mulberry(night ? 9 : 5), HZ = this.road - 34;   // HZ: horizon line
    const bd = this.bd = { w, h, z, HZ, layers: [], flares: [], beacons: [] };
    // sky at reduced size: gradient, cloud banks lit from below, dither against banding
    const sw = Math.ceil(w / 3), sh = Math.ceil(HZ * z / 3) + 2, n = makeNoise(mulberry(night ? 31 : 12)), sunX = sw * 0.27, sunY = sh * (night ? 1.02 : 0.9);
    const stops = night ? [[0, 9, 10, 20], [0.45, 27, 23, 39], [0.75, 72, 42, 47], [0.92, 132, 70, 48], [1, 168, 92, 54]] : [[0, 30, 24, 39], [0.35, 77, 44, 53], [0.62, 150, 72, 51], [0.84, 219, 122, 63], [1, 246, 176, 104]];
    const c = mkCanvas(sw, sh), g = c.getContext('2d'), img = g.createImageData(sw, sh), d = img.data, u0 = sw / 420;
    for (let y = 0; y < sh; y++) {
      const t = y / (sh - 1); let k = 0; while (k < stops.length - 2 && t > stops[k + 1][0]) k++;
      const a = stops[k], b = stops[k + 1], f = clamp((t - a[0]) / (b[0] - a[0]), 0, 1);
      for (let x = 0; x < sw; x++) {
        let R = lerp(a[1], b[1], f), G = lerp(a[2], b[2], f), B = lerp(a[3], b[3], f);
        const dx = (x - sunX) / sh, dy = (y - sunY) / sh, r2 = dx * dx + dy * dy, halo = Math.exp(-r2 * 7) * (night ? 0.3 : 0.62) + Math.exp(-r2 * 70) * (night ? 0.12 : 0.5);
        R += halo * 190; G += halo * 112; B += halo * 46;
        const px = x / u0, cl = clamp((n(px / 92, y / u0 / 13 + 4, 5) - 0.5) * 4.6, 0, 1) * clamp(1.15 - Math.abs(t - 0.46) * 2.1, 0, 1);
        const under = clamp((n(px / 92, (y / u0 + 2.6) / 13 + 4, 5) - n(px / 92, (y / u0 - 1) / 13 + 4, 5)) * -7 + 0.35, 0, 1) * (0.35 + halo * 1.6 + t * 0.5);
        R = lerp(R, 40 + under * 215, cl * 0.62); G = lerp(G, 28 + under * 112, cl * 0.62); B = lerp(B, 40 + under * 62, cl * 0.62);
        const q = (Math.random() - 0.5) * 5, i = (y * sw + x) * 4;
        d[i] = clamp(R + q, 0, 255); d[i + 1] = clamp(G + q, 0, 255); d[i + 2] = clamp(B + q, 0, 255); d[i + 3] = 255;
      }
    }
    g.putImageData(img, 0, 0);
    const sky = bd.sky = mkCanvas(w, h), sg = sky.getContext('2d');
    sg.imageSmoothingEnabled = true; sg.imageSmoothingQuality = 'high'; sg.drawImage(c, 0, 0, w, HZ * z + 1);
    if (night) for (let i = 0; i < 130; i++) { const y = rng() * rng() * HZ * 0.6 * z, a = rng() * 0.6 * (1 - y / (HZ * 0.66 * z)); sg.fillStyle = `rgba(255,240,224,${a})`; const q = (0.5 + rng() * 0.8) * z * 0.6; sg.fillRect(rng() * w, y, q, q); }
    else { sg.fillStyle = '#ffeccb'; sg.beginPath(); sg.arc(w * 0.27, HZ * z * 0.9, 21 * z, 0, TAU); sg.fill(); }
    // depth layers
    const layer = (W, H, speed, paint) => { const L = mkCanvas(W * z, H * z), q = L.getContext('2d'); q.scale(z, z); paint(q, W, H); bd.layers.push({ c: L, W, H, speed }); };
    const wave = (x, W, list) => list.reduce((s, [k, a, p]) => s + Math.sin(x / W * TAU * k + p) * a, 0);   // repeats after W
    const mesa = (q, W, H, base, amp, col, rim, list, cut2) => {
      const top = (x) => base - clamp(wave(x, W, list), 0, cut2) / cut2 * amp - wave(x, W, [[23, 1.1, 1], [57, 0.6, 2]]);
      q.fillStyle = col; q.beginPath(); q.moveTo(0, H); for (let x = 0; x <= W; x += 2) q.lineTo(x, top(x)); q.lineTo(W, H); q.fill();
      q.strokeStyle = rim; q.lineWidth = 0.8; q.beginPath(); for (let x = 0; x <= W; x += 2) x ? q.lineTo(x, top(x)) : q.moveTo(x, top(x)); q.stroke();
    };
    layer(1500, 170, 0.05, (q, W, H) => {
      mesa(q, W, H, H - 16, 92, night ? '#3a2830' : '#a45a43', night ? 'rgba(210,120,80,0.25)' : 'rgba(255,190,130,0.4)', [[2, 0.8, 1.2], [5, 0.45, 3], [9, 0.22, 0.4]], 0.62);
      mesa(q, W, H, H - 4, 50, night ? '#2b1f27' : '#7d4236', night ? 'rgba(210,120,80,0.2)' : 'rgba(255,170,110,0.35)', [[3, 0.8, 4.2], [7, 0.4, 1], [13, 0.2, 2]], 0.5);
    });
    const kinds = ['column', 'cooler', 'tank', 'flare', 'sphere', 'column', 'rack', 'crane', 'pylon', 'tank', 'column'];
    const plant = (W, H, k, step, ink, rim, id) => (q) => {
      q.save(); q.scale(k, k); q.lineWidth = 0.8;
      for (let x = 36, i = 0; x < W / k - 74; i++) {
        const it = { kind: kinds[(rng() * kinds.length) | 0], x, h: 0, s: 0.8 + rng() * 0.45, r: rng() };
        BattleView.structure(q, it, H / k, ink, rim, id === 1 ? -1 : 1e9);
        const e = { layer: id, x: x * k, y: (it.top || 0) * k, r: it.r, k };
        if (it.kind === 'flare') bd.flares.push(e); else if (['column', 'crane', 'pylon'].includes(it.kind)) bd.beacons.push(e);
        // lit windows and platform lamps
        if (it.kind === 'column' || it.kind === 'tank') for (let j = 0; j < 4; j++) { q.fillStyle = `rgba(255,${180 + rng() * 40},110,${0.35 + rng() * 0.5})`; q.fillRect(x - 3 + rng() * 6, H / k - 4 - rng() * (it.kind === 'tank' ? 10 : 44), 0.9, 0.9); }
        x += 24 + rng() * 40 + (rng() < 0.2 ? 60 : 0);
      }
      q.restore();
    };
    layer(1700, 190, 0.14, plant(1700, 190, 1.35, 1, night ? '#241a21' : '#6a3a32', night ? 'rgba(220,120,80,0.4)' : 'rgba(255,180,120,0.55)', 1));
    layer(2100, 300, 0.3, plant(2100, 300, 2.3, 1, night ? '#130e13' : '#38201f', night ? 'rgba(230,120,70,0.45)' : 'rgba(255,160,96,0.6)', 2));
    // ground band between horizon and road
    const gb = bd.ground = mkCanvas(700 * z, (MG_H - HZ) * z), gg = gb.getContext('2d'); gg.scale(z, z);
    const gr = gg.createLinearGradient(0, 0, 0, MG_H - HZ);
    if (night) { gr.addColorStop(0, '#4a2f28'); gr.addColorStop(0.3, '#6a4a38'); gr.addColorStop(0.46, '#80604a'); gr.addColorStop(1, '#2c1e18'); }
    else { gr.addColorStop(0, '#94553a'); gr.addColorStop(0.3, '#7c4c36'); gr.addColorStop(1, '#4a2f24'); }
    gg.fillStyle = gr; gg.fillRect(0, 0, 700, MG_H - HZ);
    gg.save(); gg.scale(1, 0.42); Art.roughen(gg, 0, 0, 700, 400, 700 / 1024, 0.85); Art.roughen(gg, 0, 0, 700, 400, 700 / 512, 0.4, 'soft-light'); gg.restore();
    // asphalt, smeared along the direction of travel
    const RH = MG_H - this.road + 8, rd = bd.road = mkCanvas(960 * z / 2, RH * z), rg = rd.getContext('2d'); rg.scale(z / 2, z);
    const ag = rg.createLinearGradient(0, 0, 0, RH); ag.addColorStop(0, '#4d3f3a'); ag.addColorStop(0.16, '#3b3230'); ag.addColorStop(1, '#1b1616');
    rg.fillStyle = ag; rg.fillRect(0, 0, 960, RH);
    rg.save(); rg.scale(5, 0.5); Art.roughen(rg, 0, 0, 192, RH * 2, 0.375, 0.6); rg.restore();
    for (let i = 0; i < 9; i++) { const y = 8 + rng() * (RH - 14); const q = rg.createLinearGradient(0, y - 3, 0, y + 3); q.addColorStop(0, 'rgba(10,7,7,0)'); q.addColorStop(0.5, `rgba(10,7,7,${0.15 + rng() * 0.2})`); q.addColorStop(1, 'rgba(10,7,7,0)'); rg.fillStyle = q; rg.fillRect(0, y - 3, 960, 6); }
    const vg = bd.vig = mkCanvas(w / 4, h / 4), v2 = vg.getContext('2d'), rgd = v2.createRadialGradient(w / 8, h / 7, h * 0.12, w / 8, h / 8, w * 0.16);
    rgd.addColorStop(0, 'rgba(8,4,4,0)'); rgd.addColorStop(1, 'rgba(8,4,4,0.5)'); v2.fillStyle = rgd; v2.fillRect(0, 0, w, h);
  },
  // repeat a strip of period W (units) scrolled by off (units), top at y (units)
  strip(ctx, c, W, H, off, y, z, w) {
    const o = ((off % W) + W) % W;
    for (let x = -o; x * z < w; x += W) ctx.drawImage(c, Math.round(x * z), Math.round(y * z), Math.ceil(W * z) + 1, Math.ceil(H * z));
  },
  glow(g, x, y, r, col, a) { const q = g.createRadialGradient(x, y, 0, x, y, r); q.addColorStop(0, `rgba(${col},${a})`); q.addColorStop(0.35, `rgba(${col},${a * 0.36})`); q.addColorStop(1, `rgba(${col},0)`); g.fillStyle = q; g.fillRect(x - r, y - r, r * 2, r * 2); },
  draw(ctx, w, h, time) {
    const z = h / MG_H, p = this.p; this.vw = w / z;
    if (!this.bd || this.bd.w !== w || this.bd.h !== h) this.renderBackdrop(w, h);
    const bd = this.bd, run = this.kind === 'convoy' ? this.t * 160 : 0;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bd.sky, 0, 0);
    bd.layers.forEach((L, id) => {
      const off = this.cam * L.speed + run * L.speed * 1.6;
      this.strip(ctx, L.c, L.W, L.H, off, bd.HZ - L.H + 2, z, w);
      ctx.save(); ctx.globalCompositeOperation = 'lighter';
      for (const [list, isF] of [[bd.flares, true], [bd.beacons, false]]) for (const e of list) {
        if (e.layer !== id || (!isF && (Math.floor(time * 1.1) % 2 === 0) === (e.r > 0.5))) continue;
        const x0 = ((e.x - off) % L.W + L.W) % L.W, y = bd.HZ - L.H + 2 + e.y;
        for (const x of [x0, x0 - L.W]) {
          if (x < -60 || x * z > w + 60 * z) continue;
          if (!isF) { this.glow(ctx, x * z, y * z, 7 * e.k * z, '255,64,40', 0.7); continue; }
          const f = 0.8 + 0.2 * Math.sin(time * 13 + e.r * 20) * Math.sin(time * 7.3), H = 13 * e.k * f;
          this.glow(ctx, x * z, (y - H * 0.4) * z, H * 3.2 * z, '255,140,60', 0.5);
          ctx.fillStyle = 'rgba(255,212,140,0.95)'; ctx.beginPath(); ctx.moveTo((x - 1.6 * e.k) * z, y * z); ctx.quadraticCurveTo((x - 2.6 * e.k) * z, (y - H * 0.6) * z, (x + Math.sin(time * 9 + e.r * 9) * 1.6 * e.k) * z, (y - H) * z); ctx.quadraticCurveTo((x + 2.6 * e.k) * z, (y - H * 0.5) * z, (x + 1.6 * e.k) * z, y * z); ctx.fill();
        }
      }
      ctx.restore();
      // air between the layers
      const hz = ctx.createLinearGradient(0, (bd.HZ - 130) * z, 0, bd.HZ * z), hc = this.kind === 'bunker' ? '150,78,54' : '244,150,92';
      hz.addColorStop(0, `rgba(${hc},0)`); hz.addColorStop(1, `rgba(${hc},${[0.34, 0.3, 0.16][id]})`);
      ctx.fillStyle = hz; ctx.fillRect(0, (bd.HZ - 130) * z, w, 130 * z);
    });
    this.strip(ctx, bd.ground, 700, MG_H - bd.HZ, this.cam + (run ? this.t * 620 : 0), bd.HZ, z, w);
    const sx = (Math.random() - 0.5) * this.shake * z, sy = (Math.random() - 0.5) * this.shake * z;
    ctx.translate(sx - this.cam * z, sy);
    ctx.scale(z, z);
    if (this.kind === 'convoy') this.drawConvoy(ctx, time); else this.drawBunker(ctx, time);
    // pickups
    for (const q of this.pick) {
      if (q.got) continue;
      const near = clamp(1 - Math.abs(q.x - p.x) / 220, 0, 1);
      this.glow(ctx, q.x, q.y + 4, 30, '255,150,70', 0.12 + 0.12 * near + 0.05 * Math.sin(time * 4 + q.x));
      Art.draw(ctx, 'drum', q.x, q.y + 16);
    }
    for (const e of this.enemies) this.drawGuard(ctx, e, time);
    // player
    if (p.dead <= 0 && (p.inv <= 0 || Math.floor(time * 14) % 2)) {
      const dir = p.face > 0 ? 14 : 6;
      const fr = !p.ground ? 2 : Math.abs(p.vx) > 30 ? 1 + (Math.floor(p.walk) % 4) : 0;
      ctx.save(); ctx.translate(p.x, p.y + (p.ground && p.surf ? this.carBob(p.surf.car) : 0));
      if (p.duck) ctx.scale(1, 0.62);
      if (!Sprites.draw(ctx, 'unit', 'trooper', this.opt.fac, dir, fr, 0, 0, 1.85)) { ctx.fillStyle = FACTIONS[this.opt.fac].ui; ctx.fillRect(-8, -54, 16, 54); }
      ctx.restore();
      // a marker so you never lose yourself
      const my = p.y - (p.duck ? 46 : 66) + Math.sin(time * 4) * 1.2;
      ctx.beginPath(); ctx.moveTo(p.x - 6, my); ctx.lineTo(p.x, my + 3); ctx.lineTo(p.x + 6, my); ctx.lineTo(p.x, my + 8); ctx.closePath();
      ctx.lineWidth = 2.4; ctx.strokeStyle = 'rgba(16,8,4,0.7)'; ctx.stroke(); ctx.fillStyle = FACTIONS[this.opt.fac].ui; ctx.fill();
    }
    // the beam reaches over the road, so it passes in front of everyone
    for (const q of this.hazards) if (q.warn <= 0) { Art.draw(ctx, 'gantryBeam', q.x, GANTRY_LOW); ctx.save(); ctx.globalCompositeOperation = 'lighter'; for (const s of [-15, 15]) this.glow(ctx, q.x + s, GANTRY_LOW - 42, 26, '255,90,40', 0.5 + 0.3 * Math.sin(time * 18)); ctx.restore(); }
    // bullets: tracers with a hot core
    ctx.lineCap = 'round';
    for (const b of this.bullets) {
      const x2 = b.x - b.vx * 0.026, q = ctx.createLinearGradient(b.x, 0, x2, 0), c = b.mine ? '255,214,140' : '255,96,56';
      q.addColorStop(0, `rgba(${c},0.95)`); q.addColorStop(1, `rgba(${c},0)`); ctx.strokeStyle = q; ctx.lineWidth = 3.2;
      ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(x2, b.y); ctx.stroke();
      ctx.strokeStyle = 'rgba(255,250,236,0.95)'; ctx.lineWidth = 1.2; ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(b.x - b.vx * 0.008, b.y); ctx.stroke();
    }
    for (const f of this.fx) this.drawFx(ctx, f);
    ctx.restore();
    if (this.flash > 0) { ctx.fillStyle = `rgba(255,220,180,${this.flash * 0.6})`; ctx.fillRect(0, 0, w, h); }
    ctx.drawImage(bd.vig, 0, 0, w, h);
    this.hud(ctx, w, h, time);
  },
  // a bouncing pointer with a word on it: this is where you have to go
  pointer(g, x, y, txt, time) {
    const b = Math.abs(Math.sin(time * 3)) * 5;
    g.font = `700 17px ${FONT_HD}`; g.textAlign = 'center';
    const tw = g.measureText(txt).width + 18;
    g.fillStyle = '#ff7a2e'; g.beginPath(); g.moveTo(x - tw / 2, y - 36 - b); g.lineTo(x + tw / 2, y - 36 - b); g.lineTo(x + tw / 2, y - 13 - b); g.lineTo(x + 7, y - 13 - b); g.lineTo(x, y - 4 - b); g.lineTo(x - 7, y - 13 - b); g.lineTo(x - tw / 2, y - 13 - b); g.closePath(); g.fill();
    g.fillStyle = '#1a0d05'; g.fillText(txt, x, y - 18.5 - b); g.textAlign = 'left';
  },
  drawConvoy(g, time) {
    const R = this.road, L = this.cam - 40, W = this.bd.w / this.bd.z + 80, dist2 = this.t * 900;
    // roadside posts racing past, stretched by speed
    const po = dist2 % 260;
    for (let x = Math.floor(L / 260) * 260 - po + 260; x < L + W + 260; x += 260) { const q = g.createLinearGradient(x - 11, 0, x + 11, 0); q.addColorStop(0, 'rgba(24,14,12,0)'); q.addColorStop(0.5, 'rgba(24,14,12,0.55)'); q.addColorStop(1, 'rgba(24,14,12,0)'); g.fillStyle = q; g.fillRect(x - 11, R - 40, 22, 36); }
    g.fillStyle = 'rgba(30,18,15,0.75)'; g.fillRect(L, R - 40, W, 6); g.fillStyle = 'rgba(255,176,120,0.28)'; g.fillRect(L, R - 40, W, 1.2);
    for (const q of this.hazards) if (q.warn <= 0) Art.draw(g, 'gantryMast', q.x, R - 2);
    // the road
    const o = ((dist2 % 960) + 960) % 960;
    for (let x = Math.floor((L + o) / 960) * 960 - o; x < L + W; x += 960) g.drawImage(this.bd.road, x, R - 8, 961, MG_H - R + 8);
    g.fillStyle = 'rgba(255,190,130,0.22)'; g.fillRect(L, R - 8, W, 1);
    const off = dist2 % 150;
    for (let x = Math.floor(L / 150) * 150 - off; x < L + W; x += 150) { const q = g.createLinearGradient(x, 0, x + 92, 0); q.addColorStop(0, 'rgba(236,206,160,0)'); q.addColorStop(0.25, 'rgba(236,206,160,0.55)'); q.addColorStop(0.75, 'rgba(236,206,160,0.55)'); q.addColorStop(1, 'rgba(236,206,160,0)'); g.fillStyle = q; g.fillRect(x, R + 44, 92, 3.4); }
    // trailers
    this.cars.forEach((c, i) => {
      if (c.x > L + W + 60 || c.x + c.w + 120 < L) return;
      const bob = this.carBob(c), x = c.x, meta = Art.props[c.kind], next = this.cars[i + 1];
      g.fillStyle = 'rgba(6,3,3,0.55)'; g.beginPath(); g.ellipse(x + c.w / 2 + 8, R + 3, c.w / 2 + 22, 9, 0, 0, TAU); g.fill();
      if (next) { g.fillStyle = '#1d1613'; g.fillRect(x + c.w + 30, R - 29 + bob, next.x - x - c.w - 28, 5); }
      Art.draw(g, c.kind, x, R + bob);
      if (!meta) return;
      const wp = Art.props.wheel;
      for (const ax of meta.axles) {
        g.save(); g.translate(x + ax, R - 15); g.rotate(time * 21); g.drawImage(wp.img, wp.x0, -wp.y1, wp.w, wp.h); g.restore();
        g.fillStyle = 'rgba(10,5,4,0.4)'; g.beginPath(); g.arc(x + ax, R - 15, 16.4, Math.PI * 1.02, Math.PI * 1.98); g.fill();   // the body shades the upper half
        // dust thrown up behind the tyre
        for (let k = 0; k < 3; k++) { const t = (time * 1.9 + k / 3 + ax * 0.013) % 1; const r = 7 + t * 20, dx = x + ax - 12 - t * 62, dy = R - 2 - t * 13, q = g.createRadialGradient(dx, dy, 0, dx, dy, r); q.addColorStop(0, `rgba(190,130,92,${0.3 * (1 - t)})`); q.addColorStop(1, 'rgba(190,130,92,0)'); g.fillStyle = q; g.fillRect(dx - r, dy - r, r * 2, r * 2); }
      }
      if (c.cab) {
        for (let k = 0; k < 9; k++) { const t = (time * 1.1 + k / 9) % 1, r = 5 + t * 24; const q = g.createRadialGradient(x + 158 - t * 190, R - 184 - t * 26, 0, x + 158 - t * 190, R - 184 - t * 26, r); q.addColorStop(0, `rgba(34,24,24,${0.5 * (1 - t)})`); q.addColorStop(1, 'rgba(34,24,24,0)'); g.fillStyle = q; g.fillRect(x + 158 - t * 190 - r, R - 184 - t * 26 - r, r * 2, r * 2); }
        g.save(); g.globalCompositeOperation = 'lighter'; this.glow(g, x + 316, R - 66, 70, '255,200,130', 0.6);
        const q = g.createLinearGradient(x + 316, 0, x + 640, 0); q.addColorStop(0, 'rgba(255,206,140,0.34)'); q.addColorStop(1, 'rgba(255,206,140,0)'); g.fillStyle = q; g.beginPath(); g.moveTo(x + 316, R - 72); g.lineTo(x + 640, R - 116); g.lineTo(x + 640, R + 34); g.lineTo(x + 316, R - 60); g.fill(); g.restore();
        if (!this.done) this.pointer(g, x + 78, c.top - 22, 'GET ON THE CAB', time);
      }
    });
  },
  drawBunker(g, time) {
    const R = this.road, d = this.door, L = this.cam - 60, W = this.bd.w / this.bd.z + 120;
    // scattered rock behind the walkway keeps the ground from being a bare strip
    for (let i = 0; i < 26; i++) { const x = i * 113 - 60 + (i * 47) % 60; if (x > L && x < L + W && x < d.x - 60) Art.draw(g, 'rock' + i % 6, x, R - 14 - (i * 7) % 12, 0.16 + (i * 13 % 10) / 32, i % 2); }
    const lamp = (x, y, r, a) => { g.save(); g.globalCompositeOperation = 'lighter'; this.glow(g, x, y, 24, '255,196,110', 0.75); const q = g.createRadialGradient(x, R, 0, x, R, r); q.addColorStop(0, `rgba(255,176,96,${a})`); q.addColorStop(1, 'rgba(255,176,96,0)'); g.fillStyle = q; g.save(); g.translate(0, R); g.scale(1, 0.2); g.translate(0, -R); g.fillRect(x - r, R - r, r * 2, r * 2); g.restore(); g.restore(); };
    for (const s of this.solids) {
      if (s.kind === 'floor' || s.x > L + W + 60 || s.x + s.w + 160 < L) continue;
      if (s.kind === 'core') {
        // the wall goes on past the baked front
        g.fillStyle = '#2f2825'; g.fillRect(s.x + 460, s.y + 6, 700, s.h - 6);
        Art.draw(g, 'core', s.x, s.y + s.h);
        const pulse = 0.5 + 0.5 * Math.sin(time * 4);
        g.save(); g.globalCompositeOperation = 'lighter';
        for (const q of [-6, 76]) this.glow(g, s.x + q, R - 142, 46, '255,80,40', 0.3 + pulse * 0.5);
        for (const q of [172, 284, 396]) this.glow(g, s.x + q, R - 145, 60, '255,150,70', 0.22);
        this.glow(g, s.x + 262, s.y - 122, 18, '255,60,40', pulse * 0.9);
        g.restore();
        if (!this.done && this.plant <= 0) this.pointer(g, s.x + 35, R - 152, Math.abs(this.p.x - d.x + 10) < 40 ? (TOUCH ? 'STAY HERE' : 'HOLD E') : 'BLAST DOOR', time);
        continue;
      }
      Art.draw(g, s.kind, s.x, s.kind.startsWith('deck') ? s.y : s.y + s.h);
      if (s.kind.startsWith('deck')) lamp(s.x + s.w / 2, s.y + 26, 130, 0.36);
    }
    // checkpoint flags
    for (const c of this.checkpoints.slice(1)) {
      const on = this.spawn.x >= c, col = on ? FACTIONS[this.opt.fac].ui : '#8d8178', f = (k) => Math.sin(time * 5 + k) * (on ? 2.4 : 1);
      g.fillStyle = 'rgba(0,0,0,0.3)'; g.beginPath(); g.ellipse(c + 5, R + 2, 13, 3, 0, 0, TAU); g.fill();
      const q = g.createLinearGradient(c - 1.6, 0, c + 1.6, 0); q.addColorStop(0, '#a99c8e'); q.addColorStop(1, '#3a302a'); g.fillStyle = q; g.fillRect(c - 1.6, R - 88, 3.2, 88);
      const cl = g.createLinearGradient(c, 0, c + 44, 0); cl.addColorStop(0, col); cl.addColorStop(0.5, rgba(col, 0.78)); cl.addColorStop(1, col);
      g.fillStyle = cl; g.beginPath(); g.moveTo(c + 1.6, R - 86); g.bezierCurveTo(c + 16, R - 90 + f(0), c + 28, R - 81 + f(1), c + 44, R - 85 + f(2)); g.lineTo(c + 37, R - 74 + f(2)); g.lineTo(c + 44, R - 62 + f(2)); g.bezierCurveTo(c + 28, R - 58 + f(1), c + 16, R - 66 + f(0), c + 1.6, R - 62); g.fill();
    }
  },
  drawGuard(g, e, time) {
    const dir = e.face > 0 ? 14 : 6, y = e.y + this.carBob(e.car);
    if (e.alive || e.dead <= 3) {
      g.save(); g.translate(e.x, y);
      if (!e.alive) { g.globalAlpha = clamp(1 - e.dead / 3, 0, 1); g.scale(1, 0.4); }
      if (!Sprites.draw(g, 'unit', 'trooper', this.opt.foe, dir, 0, 0, 0, 1.85, !e.alive ? 'dead' : e.hit > 0 ? 'hit' : null)) { g.fillStyle = '#c44'; g.fillRect(-8, -54, 16, 54); }
      g.restore();
    }
    if (e.kind !== 'mg') return;
    Art.draw(g, 'nest', e.x + e.face * 6, y + 3, 1, e.face > 0);     // stays behind when the gunner is gone
    if (e.alive) for (let k = 0; k < 5; k++) { g.fillStyle = 'rgba(16,8,5,0.8)'; g.fillRect(e.x - 21 + k * 8.6, y - 71, 8, 5); g.fillStyle = k < e.hp ? '#ff6a48' : 'rgba(255,255,255,0.16)'; g.fillRect(e.x - 20 + k * 8.6, y - 70, 6, 3); }
  },
  drawFx(g, f) {
    if (f.t < 0) return;
    const k = f.t / f.life;
    if (f.kind === 'flash') { g.save(); g.globalCompositeOperation = 'lighter'; this.glow(g, f.x, f.y, 34, '255,190,110', 0.9 * (1 - k)); g.restore(); g.fillStyle = `rgba(255,244,214,${1 - k})`; g.beginPath(); for (let i = 0; i < 10; i++) { const a = i / 10 * TAU, r = i % 2 ? 3 : 9; g.lineTo(f.x + Math.cos(a) * r * 1.3, f.y + Math.sin(a) * r * 0.7); } g.fill(); }
    else if (f.kind === 'spark') { g.fillStyle = `rgba(255,200,120,${1 - k})`; g.fillRect(f.x - 2, f.y - 2, 4, 4); }
    else if (f.kind === 'text' && f.txt) { g.fillStyle = `rgba(255,207,106,${1 - k})`; g.font = `700 19px ${FONT_HD}`; g.textAlign = 'center'; g.fillText(f.txt, f.x, f.y - k * 30); g.textAlign = 'left'; }
    else if (f.kind === 'boom') {
      const r = 20 + k * 90, gr = g.createRadialGradient(f.x, f.y, 0, f.x, f.y, r);
      gr.addColorStop(0, `rgba(255,240,200,${1 - k})`); gr.addColorStop(0.4, `rgba(255,130,50,${0.8 * (1 - k)})`); gr.addColorStop(1, 'rgba(60,30,20,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(f.x, f.y, r, 0, TAU); g.fill();
    }
  },
  hud(ctx, w, h, time) {
    ctx.save();
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    const cw = w / DPR, ch = h / DPR, F = FACTIONS[this.opt.fac], INK = '#f4ebe0', DIM = 'rgba(244,235,224,0.62)';
    const text = (t, x, y, size, col, align = 'left', weight = 600, font = FONT_HD) => { ctx.font = `${weight} ${size}px ${font}`; ctx.fillStyle = col; ctx.textAlign = align; ctx.fillText(t, x, y); };
    const plate = (x, y, w2, h2, c = 10) => { ctx.fillStyle = 'rgba(19,15,13,0.86)'; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + w2, y); ctx.lineTo(x + w2, y + h2 - c); ctx.lineTo(x + w2 - c, y + h2); ctx.lineTo(x, y + h2); ctx.closePath(); ctx.fill(); ctx.strokeStyle = 'rgba(255,240,220,0.13)'; ctx.lineWidth = 1; ctx.stroke(); };
    // left: what and where
    ctx.font = `700 22px ${FONT_HD}`; const nameW = Math.max(150, ctx.measureText(this.opt.title || '').width + 30);
    if (!TOUCH) plate(20, 14, nameW, 56), text(this.kind === 'convoy' ? 'Convoy raid' : 'Bunker assault', 34, 34, 15, DIM, 'left', 500), text(this.opt.title || '', 34, 58, 22, INK, 'left', 700);
    // centre: the way still to go, with every trailer / checkpoint marked
    const tall = cw < 560, bw = tall ? cw - 104 : Math.min(420, cw * 0.32), bx = tall ? 78 : cw / 2 - bw / 2, end = this.kind === 'convoy' ? this.goal.x + 40 : this.door.x, prog = clamp(this.p.x / end, 0, 1);
    plate(bx - 16, 14, bw + 32, 56);
    text(this.kind === 'convoy' ? 'To the cab' : 'To the blast door', bx, 34, 15, DIM, 'left', 500);
    ctx.fillStyle = 'rgba(255,240,220,0.14)'; ctx.fillRect(bx, 49, bw, 6);
    ctx.fillStyle = F.ui; ctx.fillRect(bx, 49, bw * prog, 6);
    for (const x of this.kind === 'convoy' ? this.cars.slice(1).map((c) => c.x) : this.checkpoints.slice(1)) { ctx.fillStyle = 'rgba(19,15,13,0.95)'; ctx.fillRect(bx + bw * clamp(x / end, 0, 1) - 1, 49, 2, 6); }
    ctx.fillStyle = '#fff4e2'; ctx.fillRect(bx + bw * prog - 1.5, 46, 3, 12);
    const left = Math.max(0, Math.ceil(this.limit - this.t));
    text(`${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`, bx + bw, 39, 24, left < 15 && Math.floor(time * 2) % 2 ? '#ff5a40' : INK, 'right');
    // right: men left and oil taken
    const lw = this.opt.lives * 24, rw = lw + 128;
    const ry = tall ? 78 : 14, re = tall ? 10 : 20;   // upright it goes below the progress plate
    plate(cw - re - rw, ry, rw, 56);
    for (let i = 0; i < this.opt.lives; i++) { ctx.globalAlpha = i < this.lives ? 1 : 0.2; Sprites.portrait(ctx, 'inf', this.opt.fac, cw - re - rw + 12 + i * 24, ry + 8, 22, 40, 0); }
    ctx.globalAlpha = 1;
    text(`+${this.oil}`, cw - re - 16, ry + 33, 28, '#ffcf6a', 'right'); text('oil', cw - re - 16, ry + 48, 14, DIM, 'right', 500);
    // keys
    const hints = [['A D', 'Run'], ['W', 'Jump'], ['S', 'Duck'], ['F', 'Fire']];
    if (this.kind === 'bunker') hints.push(['E', 'Hold to plant']);
    let x = 22;
    if (!TOUCH) for (const [k, t] of hints) {
      ctx.font = `600 14px ${FONT_HD}`; const kw = ctx.measureText(k).width + 14;
      ctx.fillStyle = 'rgba(19,15,13,0.82)'; ctx.fillRect(x, ch - 40, kw, 21); ctx.fillStyle = 'rgba(255,240,220,0.32)'; ctx.fillRect(x, ch - 20, kw, 1.5);
      text(k, x + kw / 2, ch - 24.5, 14, INK, 'center'); text(t, x + kw + 7, ch - 24.5, 16, 'rgba(244,235,224,0.85)', 'left', 500);
      x += kw + ctx.measureText(t).width + 24;
    }
    // charge meter, right above the runner
    if (this.kind === 'bunker' && this.plant > 0 && !this.done) {
      const z = ch / MG_H, px = clamp((this.p.x - this.cam) * z, 130, cw - 130), py = (this.p.y - 104) * z;
      plate(px - 110, py - 42, 220, 44); text('Planting the charge', px, py - 22, 17, INK, 'center');
      ctx.fillStyle = 'rgba(255,240,220,0.16)'; ctx.fillRect(px - 96, py - 13, 192, 6); ctx.fillStyle = '#ff7a2e'; ctx.fillRect(px - 96, py - 13, 192 * Math.min(1, this.plant / 1.6), 6);
    }
    // a gantry is coming up from the right: warn below the progress plate
    if (this.gantryNear()) {
      const on = Math.floor(time * 6) % 2 === 0;
      ctx.fillStyle = on ? '#ffbe3c' : '#d8921e'; ctx.fillRect(cw / 2 - 128, 82, 256, 34);
      ctx.save(); ctx.beginPath(); ctx.rect(cw / 2 - 128, 110, 256, 6); ctx.clip(); ctx.fillStyle = '#1a0f06'; for (let i = -1; i < 24; i++) { ctx.beginPath(); ctx.moveTo(cw / 2 - 128 + i * 12, 116); ctx.lineTo(cw / 2 - 122 + i * 12, 116); ctx.lineTo(cw / 2 - 116 + i * 12, 110); ctx.lineTo(cw / 2 - 122 + i * 12, 110); ctx.fill(); } ctx.restore();
      text(TOUCH ? 'Low gantry, duck!' : 'Low gantry, duck!  S', cw / 2, 104, 21, '#1a0f06', 'center', 700);
    }
    // banner
    if (this.msg) {
      const a = this.done ? Math.min(1, this.msg.t * 4) : clamp(Math.min(1, this.msg.t * 4, (2.6 - this.msg.t) * 2), 0, 1), y = ch * 0.3, half = Math.min(520, cw * 0.42);
      ctx.globalAlpha = a;
      const gr = ctx.createLinearGradient(cw / 2 - half, 0, cw / 2 + half, 0); for (const [q, al] of [[0, 0], [0.28, 0.82], [0.72, 0.82], [1, 0]]) gr.addColorStop(q, `rgba(16,11,9,${al})`);
      ctx.fillStyle = gr; ctx.fillRect(cw / 2 - half, y - 54, half * 2, 100);
      ctx.font = `700 56px ${FONT_HD}`; const fit = Math.min(56, 56 * (cw - 24) / ctx.measureText(this.msg.a).width);
      text(this.msg.a, cw / 2, y + 4, fit, this.done && this.res && !this.res.ok ? '#ff8a6a' : '#f8efe3', 'center', 700);
      text(this.msg.b, cw / 2, y + 30, 17, 'rgba(244,235,224,0.85)', 'center', 500, FONT_UI);
      ctx.globalAlpha = 1;
    }
    ctx.textAlign = 'left';
    ctx.restore();
  },
  gantryNear() { return this.kind === 'convoy' && !this.done && this.p.dead <= 0 && this.hazards.some((q) => q.x > this.p.x - 40 && q.x - this.p.x < 1100); }
};
