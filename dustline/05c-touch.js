'use strict';
// ============================================================
// DUSTLINE - the phone. The picture takes the room it needs and the thumbs get
// their own strip beside it (phone on its side) or below it (phone upright):
//   map      tap an army, tap where it goes; "Send half" is a switch
//   battle   everybody is picked at the start: tap an enemy to attack, the ground
//            to move, a squad button to lead that squad alone; a drag looks around,
//            otherwise the view stays with the troops. Volley is a button
//   raid     left thumb runs, a tap on the right jumps, one button ducks. The
//            runner fires by himself and plants the charge by himself
// Nothing here runs when a mouse plays.
// ============================================================
const TOUCH = matchMedia('(pointer: coarse)').matches;
const Pads = {
  half: false, moveGuns: false, rest: 9, f: null, stick: null, jump: null, duck: null, mode: '', age: 9,
  side: 236, strip: 158,

  // how much of the screen the picture gets, in CSS pixels
  stage(mode) {
    const w = window.innerWidth, h = window.innerHeight, tall = h > w;
    if (mode === 'battle') return tall ? [w, Math.round(h * 0.57)] : [w - this.strip, h];
    if (mode === 'mini') return tall ? [w, Math.round(h * 0.57)] : [w, h];
    if (mode === 'menu' || mode === 'over') return [w, h];
    return tall ? [w, Math.round(Math.min(h * 0.46, w * 0.665 + 44))] : [w - this.side, h];
  },
  init() {
    document.body.classList.add('touch');
    const on = (el, fn) => $(el).addEventListener('touchstart', (e) => { e.preventDefault(); e.stopPropagation(); if (!game.paused) { Snd.init(); fn(e.changedTouches[0]); } }, { passive: false });
    // ---- the picture: a tap is an order, a drag looks around ----
    canvas.addEventListener('touchstart', (e) => {
      e.preventDefault(); if (game.paused || this.f) return; const t = e.changedTouches[0];
      this.f = { id: t.identifier, x: t.clientX, y: t.clientY, cam: Battle.cam.x, far: false };
    }, { passive: false });
    canvas.addEventListener('touchmove', (e) => {
      e.preventDefault(); const f = this.f; if (!f) return;
      for (const t of e.changedTouches) if (t.identifier === f.id) {
        const dx = t.clientX - f.x; if (Math.hypot(dx, t.clientY - f.y) > 12) f.far = true;
        if (f.far && game.mode === 'battle') { Battle.cam.target = null; this.rest = 0; Battle.cam.x = clamp(f.cam - dx * DPR / BattleView.z, 0, Math.max(0, FW - BattleView.viewW)); }
      }
    }, { passive: false });
    const up = (e, off) => { const f = this.f; if (!f) return; for (const t of e.changedTouches) if (t.identifier === f.id) { this.f = null; if (!off && !f.far && !game.paused) this.tap(t.clientX, t.clientY); } };
    canvas.addEventListener('touchend', (e) => { Snd.init(); up(e); }); canvas.addEventListener('touchcancel', (e) => up(e, true));
    // ---- battle strip ----
    document.querySelectorAll('#deck [data-t]').forEach((b) => b.addEventListener('click', () => { if (!game.paused) { this.moveGuns = false; Battle.select(b.dataset.t); this.rest = 9; this.age = 9; } }));
    $('dkAll').addEventListener('click', () => { if (!game.paused) { this.moveGuns = false; Battle.selectAll(); this.rest = 9; this.age = 9; } });
    $('dkAct').addEventListener('click', () => { if (game.paused || Battle.over) return; if (this.gunsOnly()) this.moveGuns = !this.moveGuns; else Battle.volley(); this.age = 9; });
    $('tMenu').addEventListener('click', () => setPaused(true));
    $('halfBtn').addEventListener('click', () => { this.half = !this.half; refreshSide(); });
    // ---- raids: run left, jump right, duck ----
    on('pads', (t) => {
      const w = window.innerWidth; if (t.clientX < w * 0.46) { if (!this.stick) { this.stick = { id: t.identifier, x: t.clientX, y: t.clientY, dx: 0, dy: 0 }; } } else if (this.jump === null) this.jump = t.identifier;
      this.feed();
    });
    on('pDuck', (t) => { this.duck = t.identifier; this.feed(); });
    on('pJump', (t) => { this.jump = t.identifier; this.feed(); });
    window.addEventListener('touchmove', (e) => {
      const s = this.stick; if (!s || game.mode !== 'mini') return; e.preventDefault();
      for (const t of e.changedTouches) if (t.identifier === s.id) { s.dx = t.clientX - s.x; s.dy = t.clientY - s.y; if (Math.abs(s.dx) > 44) { s.x += s.dx - Math.sign(s.dx) * 44; s.dx = Math.sign(s.dx) * 44; } this.feed(); }   // the centre follows, so turning round is a short way
    }, { passive: false });
    const lift = (e) => { for (const t of e.changedTouches) { if (this.stick && this.stick.id === t.identifier) this.stick = null; if (this.jump === t.identifier) this.jump = null; if (this.duck === t.identifier) this.duck = null; } if (game.mode === 'mini') this.feed(); };
    window.addEventListener('touchend', lift); window.addEventListener('touchcancel', lift);
    document.addEventListener('gesturestart', (e) => e.preventDefault());
  },
  feed() {
    const k = Mini.keys, s = this.stick, down = s && s.dy > 30 && s.dy > Math.abs(s.dx);
    k.KeyD = !!s && !down && s.dx > 9; k.KeyA = !!s && !down && s.dx < -9; k.KeyS = this.duck !== null || !!down; k.KeyW = this.jump !== null;
    const knob = $('pKnob'); knob.style.transform = s ? `translate(${clamp(s.dx, -44, 44)}px, ${clamp(s.dy, 0, 30)}px)` : '';
    $('pDuck').classList.toggle('on', k.KeyS); $('pJump').classList.toggle('on', k.KeyW); $('pStick').classList.toggle('on', !!s);
  },
  gunsOnly() { const s = Battle.liveSel(); return s.length === 1 && s[0] === 'art'; },

  tap(px, py) {
    if (game.mode === 'map') { const r = MapView.pick(px * DPR, py * DPR), a = game.selArmy; MapView.hover = r; clickRegion(r, this.half); if (a && game.selArmy !== a) this.half = false; refreshSide(); return; }
    if (game.mode !== 'battle' || Battle.over) return;
    const B = Battle, z = BattleView.z / DPR, m = BattleView.mapRect;
    if (m && px >= m[0] - 8 && px <= m[0] + m[2] + 8 && py >= m[1] - 8 && py <= m[1] + m[3] + 8) { B.cam.target = clamp((px - m[0]) / m[2] * FW - BattleView.viewW / 2, 0, Math.max(0, FW - BattleView.viewW)); this.rest = 0; return; }
    const wx = px / z + B.cam.x, wy = py / z - SKY, near = (side, reach) => { let best = null, bd = 1e9; for (const u of B.units) if (u.alive && u.side === side) { const d = dist(u.x, u.y - 16, wx, wy) - UNIT[u.type].radius; if (d < reach && d < bd) { bd = d; best = u; } } return best && { u: best, d: bd }; };
    const foe = near('R', 20 / z), own = near('L', 3 / z); this.age = 9;
    if (own && (!foe || own.d < foe.d) && !(B.liveSel().length === 1 && B.selected.has(own.u.type))) { this.moveGuns = false; B.select(own.u.type); return; }
    if (!B.liveSel().length) B.selectAll();
    if (foe) { B.orderAttack(foe.u); return; }
    const guns = this.gunsOnly(); B.orderGround(wx, wy, guns && this.moveGuns); if (guns) this.moveGuns = false;
  },
  // once a frame: show what belongs to this screen, stay with the troops
  frame(dt) {
    const key = game.mode === 'prompt' && Battle.active ? 'battle' : game.mode;
    if (key !== this.mode) {
      this.mode = key; document.body.dataset.mode = key; resize(); this.age = 9; this.rest = 9; this.stick = null; this.jump = this.duck = null; this.moveGuns = false;
      show('deck', key === 'battle'); show('pads', key === 'mini'); show('tMenu', !['menu', 'over'].includes(key));
      if (key === 'battle') { Battle.selectAll(); const c = Battle.coach; if (c) { c.step = Math.max(c.step, 1); } }
      if (key === 'mini') this.feed();
    }
    if (key === 'mini') { const near = Mini.gantryNear(); if (near !== this.warned) { this.warned = near; $('pDuck').classList.toggle('hot', near); } }
    if (key !== 'battle' || !Battle.groups) return;
    const B = Battle, V = BattleView; this.rest += dt; this.age += dt;
    if (this.rest > 2.2 && !B.over && V.viewW < FW - 10) {
      let n = 0, x = 0, far = -1e9; for (const u of B.units) if (u.alive && u.side === 'L' && B.selected.has(u.type)) { n++; x += u.x; far = Math.max(far, u.x); }
      if (n) { const want = clamp(Math.max(x / n + V.viewW * 0.1, far - V.viewW * 0.12) - V.viewW / 2, 0, FW - V.viewW); if (Math.abs(want - B.cam.x) > 24 || B.cam.target !== null) B.cam.x = lerp(B.cam.x, want, 1 - Math.pow(0.12, dt)); B.cam.target = null; }
    }
    if (this.age < 0.15) return; this.age = 0;
    const F = FACTIONS[B.info.left.fac], set = (el, txt) => { if (el.textContent !== txt) el.textContent = txt; };
    document.querySelectorAll('#deck [data-t]').forEach((b) => {
      const t = b.dataset.t, us = B.groups.L[t].units, live = us.filter((u) => u.alive), ready = live.filter((u) => u.cd <= 0).length;
      b.classList.toggle('hidden', !us.length); if (!us.length) return;
      if (b.dataset.f !== B.info.left.fac) { b.dataset.f = B.info.left.fac; b.querySelector('i').innerHTML = unitImg(t, b.dataset.f, t === 'inf' ? 36 : 62, 42); b.style.setProperty('--c', F.ui); }
      b.disabled = !live.length; b.classList.toggle('on', B.selected.has(t) && live.length > 0); set(b.querySelector('b'), String(live.length));
      set(b.querySelector('small'), !live.length ? 'Lost' : t === 'art' ? (ready ? `${ready} loaded` : 'Reloading') : F.units[t]);
      let hp = 0, max = 0; for (const u of us) { max += u.max; if (u.alive) hp += u.hp; } b.style.setProperty('--hp', (hp / max * 100).toFixed(0) + '%');
    });
    const act = $('dkAct'), guns = this.gunsOnly(), inf = B.squadAlive('inf');
    set(act, guns ? (this.moveGuns ? 'Tap a place' : 'Move guns') : B.volleyCd > 0 ? `Volley ${Math.ceil(B.volleyCd)}` : 'Volley');
    act.disabled = !guns && !inf; act.classList.toggle('hot', guns ? this.moveGuns : B.volleyCd <= 0 && inf);
  }
};
