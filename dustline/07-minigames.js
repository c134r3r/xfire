'use strict';
// ============================================================
// DUSTLINE - minigames: side-view action between turns
//   convoy : jump along a moving oil convoy, reach the cab
//   bunker : storm a fortified town, plant a charge at the core
// ============================================================
const MG_H = 540;            // world height (screen is scaled to fit)
const MG_GRAV = 1900, MG_JUMP = 720, MG_RUN = 260;
const GANTRY_LOW = 326;       // underside of the gantry beam (world y); duck to pass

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
    this.banner(opt.kind === 'convoy' ? 'REACH THE CAB' : 'BLOW THE CORE', opt.kind === 'convoy' ? 'Duck under gantries · grab oil drums' : 'Clear the nests · hold E at the blast door');
  },
  banner(a, b) { this.msg = { a, b, t: 0 }; },

  // ---------- levels ----------
  buildConvoy() {
    // the convoy is the world: trailers ride on the road, the road scrolls under them
    this.road = 470; this.len = 3300; let x = 120;
    this.cars = [];
    const n = 8;
    for (let i = 0; i < n; i++) {
      const w = i === n - 1 ? 260 : rand(250, 330), top = this.road - (i === n - 1 ? 150 : rand(104, 112));   // near-equal heights: one gantry fits every trailer
      const c = { x, w, top, cab: i === n - 1, bob: rand(0, TAU) };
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
    S(420, 400, 160, 70); S(760, 360, 220, 22, 'deck'); S(1050, 400, 120, 70);
    S(1300, 330, 260, 22, 'deck'); S(1340, 352, 26, 118, 'pillar'); S(1500, 352, 26, 118, 'pillar');
    S(1680, 410, 140, 60); S(1880, 340, 180, 22, 'deck');
    S(2150, 250, 350, 220, 'core');
    this.enemies.push(this.guard(520, 400, 'rifle'), this.guard(880, 360, 'rifle'), this.guard(1110, 400, 'mg'),
      this.guard(1450, 330, 'rifle'), this.guard(1250, this.road, 'rifle'), this.guard(1750, 410, 'mg'),
      this.guard(1990, 340, 'rifle'), this.guard(2080, this.road, 'rifle'));
    for (let k = 0; k < 5; k++) this.pick.push({ x: 300 + k * 420, y: this.road - 16, kind: 'drum', got: false });
    this.door = { x: 2130, y: this.road };
    this.spawn = { x: 120, y: this.road };
    this.checkpoints = [120, 1000, 1600];
  },
  guard(x, y, kind) {
    return { x, y, kind, hp: kind === 'mg' ? 5 : 1, face: -1, cool: rand(0.6, 1.6), alive: true, hit: 0, dead: 0, burst: 0 };
  },

  // ---------- update ----------
  update(dt) {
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
    const want = p.x - 340 + p.face * 60;
    this.cam += (want - this.cam) * Math.min(1, dt * 4);
    this.cam = clamp(this.cam, -100, this.len - 900);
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
    if (k.KeyF || k.KeyJ || k.Enter) this.shoot();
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
      if (atDoor && k.KeyE) {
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
  shoot() {
    const p = this.p;
    if (p.cool > 0) return;
    p.cool = 0.22;
    const y = p.y - (p.duck ? 18 : 32);
    this.bullets.push({ x: p.x + p.face * 18, y, vx: p.face * 1300, vy: 0, mine: true, life: 0.7 });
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
      if (p.dead > 0 || dist > 520) continue;      // only what is on screen shoots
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
    this.fx.push({ kind: 'flash', x: e.x + e.face * 22, y, t: 0, life: 0.06 });
    if (e.kind === 'mg') Snd.mg(); else Snd.rifle();
  },
  updateBullets(dt) {
    const p = this.p;
    for (const b of this.bullets) {
      b.x += b.vx * dt; b.y += b.vy * dt; b.life -= dt;
      for (const s of this.solids) if (s.h > 30 && b.x > s.x && b.x < s.x + s.w && b.y > s.y && b.y < s.y + s.h) { b.life = 0; this.fx.push({ kind: 'spark', x: b.x, y: b.y, t: 0, life: 0.2 }); }
      if (b.life <= 0) continue;
      if (b.mine) {
        for (const e of this.enemies) {
          if (!e.alive) continue;
          if (Math.abs(b.x - e.x) < 16 && b.y > e.y - 50 && b.y < e.y) {
            b.life = 0; e.hp--; e.hit = 0.12;
            if (e.hp <= 0) { e.alive = false; Snd.cry(); this.fx.push({ kind: 'text', x: e.x, y: e.y - 70, txt: e.kind === 'mg' ? 'NEST DOWN' : '', t: 0, life: 1 }); }
            break;
          }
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
    this.banner(ok ? why : 'FAILED', ok ? (this.kind === 'convoy' ? 'The drivers bail out - the oil is ours' : 'The garrison scatters') : why);
    Snd.sting(ok);
  },

  // ---------- drawing ----------
  buildSky() {
    // far industrial skyline, rendered once
    const W = 2600, c = this.far = mkCanvas(W, 300), g = c.getContext('2d'), rng = mulberry(this.kind === 'convoy' ? 5 : 9);
    let x = 0;
    while (x < W) {
      const w = 18 + rng() * 60, h = 30 + rng() * 140;
      g.fillStyle = `rgba(${40 + rng() * 14},${24 + rng() * 10},${26},1)`;
      g.fillRect(x, 300 - h, w, h);
      if (rng() < 0.3) { g.fillRect(x + w * 0.4, 300 - h - 50, 5, 50); }
      if (rng() < 0.25) { g.beginPath(); g.ellipse(x + w / 2, 300 - h, w / 2, w / 3, 0, Math.PI, 0); g.fill(); }
      x += w + rng() * 30;
    }
  },
  draw(ctx, w, h, time) {
    const z = h / MG_H, p = this.p;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    // sky
    const sky = ctx.createLinearGradient(0, 0, 0, h);
    const night = this.kind === 'bunker';
    sky.addColorStop(0, night ? '#0e0c14' : '#1a1218'); sky.addColorStop(0.45, night ? '#2a1c24' : '#4a2626');
    sky.addColorStop(0.8, night ? '#6a3424' : '#c2602e'); sky.addColorStop(1, night ? '#93502e' : '#efa060');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, w, h);
    // sun disc / flare glow
    const sg = ctx.createRadialGradient(w * 0.72, h * 0.72, 0, w * 0.72, h * 0.72, h * 0.6);
    sg.addColorStop(0, 'rgba(255,190,120,0.55)'); sg.addColorStop(1, 'rgba(255,190,120,0)');
    ctx.fillStyle = sg; ctx.fillRect(0, 0, w, h);
    const sx = (Math.random() - 0.5) * this.shake * z, sy = (Math.random() - 0.5) * this.shake * z;
    // parallax skyline: the convoy races past it
    const speed = this.kind === 'convoy' ? this.t * 160 : 0;
    const fx = ((this.cam * 0.25 + speed * 0.3) * z) % (2600 * z);
    for (let k = -1; k < 3; k++) {
      ctx.globalAlpha = 0.9;
      ctx.drawImage(this.far, k * 2600 * z - fx, (this.road - 300 - 40) * z, 2600 * z, 300 * z);
    }
    ctx.globalAlpha = 1;
    // haze
    const hz = ctx.createLinearGradient(0, (this.road - 160) * z, 0, this.road * z);
    hz.addColorStop(0, 'rgba(230,140,80,0)'); hz.addColorStop(1, 'rgba(230,140,80,0.35)');
    ctx.fillStyle = hz; ctx.fillRect(0, (this.road - 160) * z, w, 160 * z);

    ctx.translate(sx - this.cam * z, sy);
    ctx.scale(z, z);
    if (this.kind === 'convoy') this.drawConvoy(ctx, time); else this.drawBunker(ctx, time);
    // pickups
    for (const q of this.pick) {
      if (q.got) continue;
      const yy = q.y + Math.sin(time * 4 + q.x) * 2;
      const gr = ctx.createLinearGradient(q.x - 9, 0, q.x + 9, 0);
      gr.addColorStop(0, '#3a2a20'); gr.addColorStop(0.45, '#b4552a'); gr.addColorStop(1, '#2a1c16');
      ctx.fillStyle = gr; ctx.fillRect(q.x - 9, yy - 12, 18, 26);
      ctx.fillStyle = 'rgba(255,200,140,0.6)'; ctx.fillRect(q.x - 9, yy - 6, 18, 1.5); ctx.fillRect(q.x - 9, yy + 6, 18, 1.5);
    }
    // enemies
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
      ctx.fillStyle = FACTIONS[this.opt.fac].ui;
      ctx.beginPath(); ctx.moveTo(p.x - 5, p.y - (p.duck ? 44 : 62)); ctx.lineTo(p.x + 5, p.y - (p.duck ? 44 : 62)); ctx.lineTo(p.x, p.y - (p.duck ? 38 : 56)); ctx.fill();
    }
    // bullets: tracer streaks
    ctx.lineCap = 'round';
    for (const b of this.bullets) {
      ctx.strokeStyle = b.mine ? 'rgba(255,236,190,0.95)' : 'rgba(255,120,70,0.95)'; ctx.lineWidth = 2;
      ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(b.x - b.vx * 0.022, b.y); ctx.stroke();
    }
    for (const f of this.fx) this.drawFx(ctx, f);
    ctx.restore();
    if (this.flash > 0) { ctx.fillStyle = `rgba(255,220,180,${this.flash * 0.6})`; ctx.fillRect(0, 0, w, h); }
    // vignette
    const vg = ctx.createRadialGradient(w / 2, h / 2, h * 0.4, w / 2, h / 2, h * 1.05);
    vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(0,0,0,0.55)');
    ctx.fillStyle = vg; ctx.fillRect(0, 0, w, h);
    this.hud(ctx, w, h, time);
  },
  drawConvoy(g, time) {
    const R = this.road, L = this.cam - 200, Rr = this.cam + 2400;
    // asphalt with racing lane marks
    const rg = g.createLinearGradient(0, R, 0, MG_H + 40);
    rg.addColorStop(0, '#3a2c26'); rg.addColorStop(1, '#16100e');
    g.fillStyle = rg; g.fillRect(L, R, Rr - L, 200);
    g.fillStyle = 'rgba(240,200,140,0.5)';
    const off = (this.t * 900) % 120;
    for (let x = Math.floor(L / 120) * 120 - off; x < Rr; x += 120) g.fillRect(x, R + 36, 54, 3);
    g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(L, R, Rr - L, 6);
    // trailers
    for (const c of this.cars) {
      const top = c.top + this.carBob(c), x = c.x, w = c.w, body = R - 26 - top;
      // shadow
      g.fillStyle = 'rgba(0,0,0,0.45)'; g.beginPath(); g.ellipse(x + w / 2, R + 4, w / 2 + 10, 7, 0, 0, TAU); g.fill();
      if (c.cab) {
        const cg = g.createLinearGradient(0, top, 0, R);
        cg.addColorStop(0, '#5a4034'); cg.addColorStop(1, '#241814');
        g.fillStyle = cg; g.fillRect(x, top, w - 70, body + 6);
        g.fillStyle = '#3a2a24'; g.beginPath(); g.moveTo(x + w - 70, top + 40); g.lineTo(x + w - 10, top + 60); g.lineTo(x + w, R - 26); g.lineTo(x + w - 70, R - 26); g.fill();
        g.fillStyle = 'rgba(255,170,90,0.6)'; g.fillRect(x + w - 60, top + 50, 36, 20);
        g.fillStyle = '#ffcf6a'; g.fillRect(x + w - 6, R - 46, 6, 8);
        // exhaust stacks
        g.fillStyle = '#1c1412'; g.fillRect(x + w - 96, top - 50, 8, 50);
        for (let k = 0; k < 4; k++) { const tt = (time * 1.6 + k / 4) % 1; g.fillStyle = `rgba(40,30,30,${0.4 * (1 - tt)})`; g.beginPath(); g.arc(x + w - 92 - tt * 120, top - 54 - tt * 30, 6 + tt * 18, 0, TAU); g.fill(); }
        g.strokeStyle = 'rgba(255,122,46,0.9)'; g.lineWidth = 2; g.setLineDash([6, 5]);
        g.strokeRect(x - 4, top - 4, w - 62, body + 14); g.setLineDash([]);
      } else {
        // oil tank on a flatbed
        const tg = g.createLinearGradient(0, top, 0, R - 26);
        tg.addColorStop(0, '#6b5a50'); tg.addColorStop(0.18, '#9c8574'); tg.addColorStop(0.5, '#3c302a'); tg.addColorStop(1, '#1c1412');
        g.fillStyle = tg;
        const rr = body / 2;
        g.beginPath(); g.moveTo(x + rr, top); g.lineTo(x + w - rr, top); g.arc(x + w - rr, top + rr, rr, -Math.PI / 2, Math.PI / 2); g.lineTo(x + rr, top + body); g.arc(x + rr, top + rr, rr, Math.PI / 2, Math.PI * 1.5); g.fill();
        g.strokeStyle = 'rgba(0,0,0,0.4)'; g.lineWidth = 1.5;
        for (let k = 1; k < 4; k++) { g.beginPath(); g.moveTo(x + (w * k) / 4, top + 2); g.lineTo(x + (w * k) / 4, top + body - 2); g.stroke(); }
        g.fillStyle = 'rgba(255,220,170,0.18)'; g.fillRect(x + rr, top + 4, w - 2 * rr, 3);
        g.fillStyle = 'rgba(255,122,46,0.75)'; g.font = '700 13px Inter, system-ui, sans-serif'; g.fillText('CRUDE', x + w / 2 - 22, top + body / 2 + 5);
        g.fillStyle = '#1a1210'; g.fillRect(x, R - 30, w, 8);
      }
      // wheels
      g.fillStyle = '#0e0a09';
      const nw = Math.max(2, Math.floor(w / 80));
      for (let k = 0; k < nw; k++) {
        const wx = x + 30 + (k * (w - 60)) / Math.max(1, nw - 1);
        g.beginPath(); g.arc(wx, R - 14, 15, 0, TAU); g.fill();
        g.strokeStyle = 'rgba(160,140,120,0.5)'; g.lineWidth = 2; g.beginPath(); g.arc(wx, R - 14, 7, time * 14, time * 14 + 4); g.stroke();
      }
    }
    // gantries: warning chevrons ahead, then the beam sweeps in
    for (const hz of this.hazards) {
      if (hz.warn > 0) continue;   // announced in the HUD
      // a beam hung on a chain from above the screen
      g.fillStyle = '#2a201c'; g.fillRect(hz.x - 3, 0, 6, GANTRY_LOW - 30);
      g.fillStyle = '#4a3a30'; g.fillRect(hz.x - 60, GANTRY_LOW - 30, 120, 30);
      g.fillStyle = 'rgba(255,190,60,0.9)';
      for (let k = 0; k < 5; k++) g.fillRect(hz.x - 56 + k * 24, GANTRY_LOW - 8, 12, 6);
    }
  },
  drawBunker(g, time) {
    for (const s of this.solids) {
      if (s.kind === 'floor') {
        const fg = g.createLinearGradient(0, s.y, 0, s.y + 120);
        fg.addColorStop(0, '#7a5a40'); fg.addColorStop(0.08, '#4c3628'); fg.addColorStop(1, '#1c120e');
        g.fillStyle = fg; g.fillRect(this.cam - 200, s.y, 2400, s.h);
        continue;
      }
      if (s.kind === 'core') {
        const cg = g.createLinearGradient(0, s.y, 0, s.y + s.h);
        cg.addColorStop(0, '#5c5450'); cg.addColorStop(1, '#262020');
        g.fillStyle = cg; g.fillRect(s.x, s.y, s.w, s.h);
        g.fillStyle = 'rgba(255,255,255,0.08)'; for (let y = s.y + 30; y < s.y + s.h; y += 34) g.fillRect(s.x, y, s.w, 1.5);
        // blast door
        const d = this.door, pulse = 0.5 + 0.5 * Math.sin(time * 4);
        g.fillStyle = '#1a1414'; g.fillRect(d.x + 18, d.y - 120, 70, 120);
        g.strokeStyle = `rgba(255,122,46,${0.5 + pulse * 0.5})`; g.lineWidth = 3; g.strokeRect(d.x + 18, d.y - 120, 70, 120);
        g.fillStyle = 'rgba(255,190,60,0.8)'; for (let k = 0; k < 4; k++) g.fillRect(d.x + 22 + k * 17, d.y - 10, 9, 6);
        // antenna and warning light
        g.fillStyle = '#2a2222'; g.fillRect(s.x + 260, s.y - 80, 6, 80);
        g.fillStyle = `rgba(255,60,40,${pulse})`; g.beginPath(); g.arc(s.x + 263, s.y - 84, 5, 0, TAU); g.fill();
        continue;
      }
      const bg = g.createLinearGradient(0, s.y, 0, s.y + s.h);
      bg.addColorStop(0, s.kind === 'deck' ? '#7a6a5a' : '#8a7660'); bg.addColorStop(0.12, '#544638'); bg.addColorStop(1, '#2a2018');
      g.fillStyle = bg; g.fillRect(s.x, s.y, s.w, s.h);
      g.fillStyle = 'rgba(255,230,190,0.25)'; g.fillRect(s.x, s.y, s.w, 2);
      if (s.kind === 'block') { g.fillStyle = 'rgba(0,0,0,0.25)'; for (let x = s.x + 20; x < s.x + s.w; x += 40) g.fillRect(x, s.y + 8, 1.5, s.h - 8); }
    }
    // sandbags in front of MG nests
    for (const e of this.enemies) {
      if (e.kind !== 'mg') continue;
      g.fillStyle = '#6a5440';
      for (let k = 0; k < 3; k++) { g.beginPath(); g.ellipse(e.x - 26 + k * 0 + (e.face < 0 ? -10 : 10) * 0, e.y - 6 - k * 9, 18, 6, 0, 0, TAU); g.fill(); }
    }
    // checkpoint flags
    for (const c of this.checkpoints.slice(1)) {
      const on = this.spawn.x >= c;
      g.fillStyle = '#2a2222'; g.fillRect(c, this.road - 70, 3, 70);
      g.fillStyle = on ? FACTIONS[this.opt.fac].ui : 'rgba(200,190,180,0.5)';
      g.beginPath(); g.moveTo(c + 3, this.road - 70); g.lineTo(c + 30, this.road - 62 + Math.sin(time * 5) * 2); g.lineTo(c + 3, this.road - 54); g.fill();
    }
  },
  drawGuard(g, e, time) {
    if (!e.alive && e.dead > 3) return;
    const dir = e.face > 0 ? 14 : 6;
    g.save(); g.translate(e.x, e.y + this.carBob(e.car));
    if (!e.alive) { g.globalAlpha = clamp(1 - e.dead / 3, 0, 1); g.filter = 'brightness(0.4)'; g.scale(1, 0.4); }
    else if (e.hit > 0) g.filter = 'brightness(2.4)';
    const role = e.kind === 'mg' ? 'trooper' : 'trooper';
    if (!Sprites.draw(g, 'unit', role, this.opt.foe, dir, 0, 0, 0, e.kind === 'mg' ? 1.95 : 1.85)) { g.fillStyle = '#c44'; g.fillRect(-8, -54, 16, 54); }
    g.restore();
    if (e.alive && e.kind === 'mg') {
      // nest HP pips
      for (let k = 0; k < 5; k++) { g.fillStyle = k < e.hp ? '#ff5a40' : 'rgba(255,255,255,0.15)'; g.fillRect(e.x - 15 + k * 6.5, e.y - 68, 5, 3); }
    }
  },
  drawFx(g, f) {
    if (f.t < 0) return;
    const k = f.t / f.life;
    if (f.kind === 'flash') { g.fillStyle = `rgba(255,220,150,${1 - k})`; g.beginPath(); g.arc(f.x, f.y, 7, 0, TAU); g.fill(); }
    else if (f.kind === 'spark') { g.fillStyle = `rgba(255,200,120,${1 - k})`; g.fillRect(f.x - 2, f.y - 2, 4, 4); }
    else if (f.kind === 'text' && f.txt) { g.fillStyle = `rgba(255,207,106,${1 - k})`; g.font = '700 15px Inter, system-ui, sans-serif'; g.textAlign = 'center'; g.fillText(f.txt, f.x, f.y - k * 30); g.textAlign = 'left'; }
    else if (f.kind === 'boom') {
      const r = 20 + k * 90, gr = g.createRadialGradient(f.x, f.y, 0, f.x, f.y, r);
      gr.addColorStop(0, `rgba(255,240,200,${1 - k})`); gr.addColorStop(0.4, `rgba(255,130,50,${0.8 * (1 - k)})`); gr.addColorStop(1, 'rgba(60,30,20,0)');
      g.fillStyle = gr; g.beginPath(); g.arc(f.x, f.y, r, 0, TAU); g.fill();
    }
  },
  hud(ctx, w, h, time) {
    ctx.save();
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    const cw = w / DPR, ch = h / DPR, F = FACTIONS[this.opt.fac];
    // top strip
    ctx.fillStyle = 'rgba(12,9,8,0.78)'; ctx.fillRect(0, 0, cw, 52);
    ctx.fillStyle = 'rgba(255,255,255,0.08)'; ctx.fillRect(0, 52, cw, 1);
    ctx.font = '600 11px Inter, system-ui, sans-serif'; ctx.fillStyle = 'rgba(232,220,206,0.55)';
    ctx.fillText(this.kind === 'convoy' ? 'CONVOY RAID' : 'BUNKER ASSAULT', 22, 21);
    ctx.font = '700 17px Inter, system-ui, sans-serif'; ctx.fillStyle = '#efe4d6';
    ctx.fillText(this.opt.title || '', 22, 41);
    // progress
    const prog = this.kind === 'convoy' ? clamp(this.p.x / (this.goal.x + 40), 0, 1) : clamp(this.p.x / this.door.x, 0, 1);
    const bx = cw / 2 - 160;
    ctx.fillStyle = 'rgba(255,255,255,0.1)'; ctx.fillRect(bx, 24, 320, 4);
    ctx.fillStyle = F.ui; ctx.fillRect(bx, 24, 320 * prog, 4);
    ctx.fillStyle = '#ff7a2e'; ctx.fillRect(bx + 318, 20, 2, 12);
    // right: lives, oil, time
    ctx.font = '500 13px "JetBrains Mono", ui-monospace, monospace'; ctx.textAlign = 'right';
    const left = Math.max(0, Math.ceil(this.limit - this.t));
    ctx.fillStyle = left < 15 && Math.floor(time * 2) % 2 ? '#ff5a40' : '#efe4d6';
    ctx.fillText(`${Math.floor(left / 60)}:${String(left % 60).padStart(2, '0')}`, cw - 22, 33);
    ctx.fillStyle = '#ffcf6a'; ctx.fillText(`+${this.oil} oil`, cw - 90, 33);
    ctx.fillStyle = '#efe4d6'; ctx.fillText(`${'■'.repeat(Math.max(0, this.lives))}${'□'.repeat(Math.max(0, this.opt.lives - this.lives))}`, cw - 180, 33);
    ctx.textAlign = 'left';
    // key hints
    const hints = [['A D', 'run'], ['W', 'jump'], ['S', 'duck'], ['F', 'fire']];
    if (this.kind === 'bunker') hints.push(['E', 'hold: charge']);
    let x = 22;
    ctx.font = '600 11px Inter, system-ui, sans-serif';
    for (const [k, t] of hints) {
      const kw = ctx.measureText(k).width + 12;
      ctx.strokeStyle = 'rgba(255,255,255,0.25)'; ctx.lineWidth = 1; ctx.strokeRect(x + 0.5, ch - 34.5, kw, 20);
      ctx.fillStyle = '#efe4d6'; ctx.fillText(k, x + 6, ch - 20);
      ctx.fillStyle = 'rgba(232,220,206,0.55)'; ctx.fillText(t, x + kw + 6, ch - 20);
      x += kw + ctx.measureText(t).width + 22;
    }
    // charge meter
    if (this.kind === 'bunker' && this.plant > 0) {
      ctx.fillStyle = 'rgba(12,9,8,0.8)'; ctx.fillRect(cw / 2 - 110, ch / 2 + 60, 220, 30);
      ctx.fillStyle = '#ff7a2e'; ctx.fillRect(cw / 2 - 106, ch / 2 + 78, 212 * Math.min(1, this.plant / 1.6), 6);
      ctx.fillStyle = '#efe4d6'; ctx.font = '600 11px Inter, system-ui, sans-serif'; ctx.fillText('PLANTING CHARGE', cw / 2 - 106, ch / 2 + 73);
    }
    // a gantry is coming up from the right: warn at screen top-centre
    if (this.kind === 'convoy' && this.p.dead <= 0 && this.hazards.some((h) => h.x > this.p.x - 40 && h.x - this.p.x < 1100) && Math.floor(time * 5) % 2 === 0) {
      ctx.textAlign = 'center'; ctx.font = '700 13px Inter, system-ui, sans-serif'; ctx.fillStyle = '#ffbe3c';
      ctx.fillText('LOW GANTRY AHEAD  -  DUCK  [S]', cw / 2, 76); ctx.textAlign = 'left';
    }
    // banner
    if (this.msg) {
      const a = Math.min(1, this.msg.t * 4, (2.6 - this.msg.t) * 2) * (this.done ? 1 : 1);
      ctx.globalAlpha = this.done ? 1 : clamp(a, 0, 1); ctx.textAlign = 'center';
      ctx.font = '800 38px Inter, system-ui, sans-serif'; ctx.fillStyle = '#efe4d6';
      ctx.fillText(this.msg.a, cw / 2, ch * 0.34);
      ctx.font = '500 14px Inter, system-ui, sans-serif'; ctx.fillStyle = 'rgba(232,220,206,0.7)';
      ctx.fillText(this.msg.b, cw / 2, ch * 0.34 + 28);
      ctx.textAlign = 'left'; ctx.globalAlpha = 1;
    }
    ctx.restore();
  }
};
