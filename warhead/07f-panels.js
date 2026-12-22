'use strict';
// ============================================================
// WARHEAD - what stands beside the table, with and without the GPU
// Left the backglass with the shots of the table: the lamp in front of a
// name is lit when that shot is worth something right now. Right the
// display, the score and what is collected so far. Each part is redrawn
// only when something in it changed; the table never waits for text.
// ============================================================
const Panels = {
  sig: {}, art: null, pops: false, layers: {},
  hd: (w, s) => `${w} ${s}px "Barlow Condensed", "Arial Narrow", sans-serif`,
  ui: (w, s) => `${w} ${s}px Barlow, "Segoe UI", sans-serif`,
  reset() { this.sig = {}; this.art = null; ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.clearRect(0, 0, canvas.width, canvas.height); },
  changed(name, s) { if (this.sig[name] === s) return false; this.sig[name] = s; return true; },
  // Without the GPU the whole screen is painted anew every frame, so each side
  // keeps a layer of its own that is repainted only when something in it changed.
  layer(name, r) {
    const d = view.dpr;
    let c = this.layers[name];
    if (!c || c.width !== Math.ceil(r.w * d) || c.height !== Math.ceil(r.h * d)) { c = this.layers[name] = mkCanvas(r.w * d, r.h * d); delete this.sig[name]; }
    this[name](r, c.getContext('2d'), r.x, r.y);
    ctx.drawImage(c, Math.round(r.x * d) / d, Math.round(r.y * d) / d, c.width / d, c.height / d);
  },

  SHOTS: [
    ['orbit', 'Orbit', 'Two spins light a mission', '#57e07a'], ['rampL', 'Supply run', 'Ramps charge the cannon', '#ff7a2e'], ['rampR', 'Ridge run', 'Jackpots in multiball', '#5fd4e6'],
    ['bunker', 'Bunker', 'Behind the barricade: locks, missions', '#ffcf3a'], ['ammo', 'Ammo hole', 'Loads the charged cannon', '#ff3b30'], ['war', 'W-A-R lanes', 'Bonus, kickback and a special', '#ffd84a']
  ],
  shotLit(id) {
    const g = game; if (g.state !== 'play') return false;
    if (id === 'war') return !g.special && !g.specialPending && g.plungedOnce && !g.lanes.every(Boolean) && !g.mb && !g.mission;
    if (id === 'rampL' || id === 'rampR') return g.mb || g.arm < 3 && !g.mission || (g.mission && g.mission.def.on === 'ramp');
    if (id === 'orbit') return g.extraLit || (g.mission ? g.mission.def.on === 'spin' : !g.missionLit && !g.mb);
    if (id === 'bunker') return g.lockLit || g.missionLit || (g.mission && g.mission.def.on === 'barricade');
    return g.arm >= 3 || g.superLit;
  },
  // the one thing to do next
  goal() {
    const g = game; if (g.state !== 'play') return ['', ''];
    const cn = g.cannon.state; if (cn === 'aim' || cn === 'load') return [UI.touch ? 'Tap FIRE' : 'Press SPACE to fire', 'when the laser crosses the lit command target'];
    if (plungerBall() && !g.plungedOnce) return [UI.touch ? 'Hold LAUNCH' : 'Hold SPACE', 'let go to plunge into the flashing lane'];
    if (g.special) return [cap(g.special.def.name), cap(g.special.def.sub) + ' - ' + Math.ceil(g.special.left / 60) + ' s'];
    if (g.mb) return g.superLit ? ['Super jackpot', 'Ammo hole, then the lit command target'] : ['Jackpot on both ramps', (g.jackpots % 3) + ' of 3 to the super jackpot'];
    if (g.mission) return [cap(g.mission.def.name), cap(g.mission.def.sub)];
    if (g.lockLit) return ['Lock the ball', 'Shoot the bunker: ' + (3 - g.locks) + ' to multiball'];
    if (g.arm >= 3) return ['Load the cannon', 'Sink the ammo hole on the left'];
    if (g.missionLit) return ['Start ' + cap(MISSIONS[g.nextMission] ? MISSIONS[g.nextMission].name : 'a mission'), 'Shoot the bunker'];
    if (g.extraLit) return ['Extra ball', 'Shoot the left orbit'];
    return ['Clear the barricade', 'Three drop targets open the bunker'];
  },

  left(r, g = ctx, ox = 0, oy = 0) {
    const lit = this.SHOTS.map(s => this.shotLit(s[0])), fl = Math.min(1, FX.flashes.reduce((a, f) => a + f.a, 0)), q = Math.round(fl * 6);
    const beat = game.state === 'play' ? (game.mb ? (game.t >> 3) % 2 : 0) : (game.t >> 5) % 4;
    if (!this.changed('left', lit.join() + q + beat + r.w + r.h + (backglass.naturalWidth || 0) + GLT.font)) return;
    const d = view.dpr;
    if (!this.art || this.art.width !== Math.ceil(r.w * d)) {
      const c = this.art = mkCanvas(r.w * d, r.h * d), b = c.getContext('2d'); b.scale(d, d); b.fillStyle = '#100b09'; b.fillRect(0, 0, r.w, r.h);
      if (backglass.complete && backglass.naturalWidth) {   // the tower and the battle below the logo of the key art
        const iw = backglass.naturalWidth, ih = backglass.naturalHeight, H2 = r.h * 0.66, sh = ih * 0.6, sw = Math.min(iw, sh * r.w / H2); b.drawImage(backglass, iw * 0.5 - sw / 2, ih * 0.4, sw, sh, 0, 0, r.w, H2);
      }
      const v = b.createLinearGradient(0, 0, 0, r.h); v.addColorStop(0, 'rgba(16,11,9,0.92)'); v.addColorStop(0.16, 'rgba(16,11,9,0.62)'); v.addColorStop(0.3, 'rgba(16,11,9,0)'); v.addColorStop(0.46, 'rgba(16,11,9,0.1)'); v.addColorStop(0.62, 'rgba(16,11,9,0.97)'); v.addColorStop(1, '#100b09'); b.fillStyle = v; b.fillRect(0, 0, r.w, r.h);
      const fs = Math.min(r.w * 0.235, r.h * 0.13); b.font = this.hd(700, fs); b.textBaseline = 'alphabetic'; const w1 = b.measureText('WAR').width, w2 = b.measureText('HEAD').width, x0 = r.w * 0.075;
      b.fillStyle = '#f6ede2'; b.fillText('WAR', x0, fs * 0.98); b.fillStyle = '#ff7a2e'; b.fillText('HEAD', x0 + w1, fs * 0.98); void w2;
    }
    g.setTransform(d, 0, 0, d, -ox * d, -oy * d); g.save(); g.beginPath(); g.rect(r.x, r.y, r.w, r.h); g.clip(); g.drawImage(this.art, r.x, r.y, r.w, r.h);
    // the lamps behind the glass
    const gl = game.state === 'play' ? 0.18 + 0.8 * q / 6 + beat * 0.12 : 0.14 + 0.05 * beat, y0 = r.y + r.h * 0.33, R = r.w * 0.85; g.globalCompositeOperation = 'lighter'; g.globalAlpha = Math.min(1, gl);
    const gr = g.createRadialGradient(r.x + r.w / 2, y0, 0, r.x + r.w / 2, y0, R); gr.addColorStop(0, 'rgba(255,146,62,0.5)'); gr.addColorStop(1, 'rgba(255,120,40,0)'); g.fillStyle = gr; g.fillRect(r.x, r.y, r.w, r.h * 0.62); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
    const x = r.x + r.w * 0.075, top = r.y + r.h * 0.64, rowH = Math.min(52, (r.h * 0.35) / 6), big = rowH > 40, fs = clamp(rowH * 0.42, 13, 20); g.textBaseline = 'alphabetic'; g.textAlign = 'left';
    this.SHOTS.forEach(([, n, sub, col], i) => {
      const y = top + i * rowH, on = lit[i], cy = y + rowH * 0.32;
      g.fillStyle = on ? col : shade(col, -74); g.beginPath(); g.arc(x + 5, cy, 5, 0, TAU); g.fill(); if (on) { g.globalCompositeOperation = 'lighter'; g.drawImage(glowSprite(col), x - 12, cy - 17, 34, 34); g.globalCompositeOperation = 'source-over'; }
      g.font = this.hd(600, fs); g.fillStyle = on ? '#f6ede2' : '#b9aa9b'; g.fillText(n, x + 22, y + rowH * 0.32 + fs * 0.34); const w = g.measureText(n).width;
      g.font = this.ui(400, clamp(fs * 0.72, 11, 14)); g.fillStyle = on ? '#b9aa9b' : '#8f8175'; const room = r.w - 22 - r.w * 0.15;
      if (big) g.fillText(fit(g, sub, room), x + 22, y + rowH * 0.32 + fs * 1.22); else if (w + 12 + g.measureText(sub).width < room) g.fillText(sub, x + 32 + w, y + rowH * 0.32 + fs * 0.34);
    });
    g.restore();
  },

  right(r, g = ctx, ox = 0, oy = 0) {
    const gm = game, [t1, t2] = this.goal(), live = gm.state === 'play' || gm.state === 'bonus';
    const s = [gm.state, gm.score, gm.ball, gm.extraBalls, gm.bonusX, gm.locks, gm.lockLit, gm.arm, gm.missionsWon, gm.mission && gm.mission.id, gm.missionLit, gm.nextMission, gm.lanes, gm.tiltWarn, gm.tilted, gm.mb, gm.jackpots, t1, t2, r.w, r.h, GLT.font, gm.last].join();
    if (!this.changed('right', s)) return; this.sig.dmd = 0;
    const d = view.dpr, D = view.dmd, x = r.x + r.w * 0.075, w = r.w * 0.85, top = D.y + D.h + 14;
    g.setTransform(d, 0, 0, d, -ox * d, -oy * d); g.fillStyle = '#100b09'; g.fillRect(r.x, r.y, r.w, r.h); g.textBaseline = 'alphabetic'; g.textAlign = 'left';
    const f = clamp(r.w / 20, 13, 19); let y = top;
    const label = (t, yy, xx = x) => { g.font = this.hd(600, f); g.fillStyle = '#b9aa9b'; g.fillText(t, xx, yy); };
    const score = fmt(live ? gm.score : gm.hiscores[0][1]); let fs = clamp(r.w * 0.17, 34, 76); g.font = this.hd(700, fs); while (g.measureText(score).width > w && fs > 22) { fs -= 2; g.font = this.hd(700, fs); }
    y += f; label(live ? 'Score' : 'High score', y); y += fs * 0.86; g.font = this.hd(700, fs); g.fillStyle = '#f6ede2'; g.fillText(score, x - 2, y); y += f * 1.5;
    if (!live) { if (gm.last) { label('Last game', y); g.font = this.hd(600, f * 1.4); g.fillStyle = '#f6ede2'; g.textAlign = 'right'; g.fillText(fmt(gm.last), x + w, y); g.textAlign = 'left'; } return; }
    // goal: the one plate on this side
    const sf = clamp(f * 0.86, 12, 16); g.font = this.ui(400, sf); const lines = wrap2(g, gm.tilted ? 'This ball is lost' : t2, w - 4), gh = f * 2.5 + lines.length * sf * 1.32 + f * 0.3; g.fillStyle = gm.tilted ? '#3a1410' : '#2c1c12'; g.beginPath(); g.moveTo(x - 12, y); g.lineTo(x + w + 12, y); g.lineTo(x + w + 12, y + gh - 12); g.lineTo(x + w, y + gh); g.lineTo(x - 12, y + gh); g.fill(); g.fillStyle = gm.tilted ? '#ff4b3e' : '#ff7a2e'; g.fillRect(x - 12, y, 3, gh);
    g.font = this.hd(700, f * 1.5); g.fillStyle = '#f6ede2'; g.fillText(fit(g, gm.tilted ? 'Tilt' : gm.tiltWarn ? 'Tilt warning ' + gm.tiltWarn : t1, w), x + 4, y + f * 1.72); g.font = this.ui(400, sf); g.fillStyle = '#d9cbbb'; lines.forEach((ln, i) => g.fillText(ln, x + 4, y + f * 2 + sf * (1 + i * 1.32))); y += gh + f * 1.7;
    const pips = (name, n, of, col, extra) => { label(name, y); for (let i = 0; i < of; i++) { const px = x + w - (of - i) * f * 1.5 + f * 0.6, on = i < n; g.fillStyle = on ? col : '#33271f'; g.beginPath(); g.arc(px, y - f * 0.32, f * 0.42, 0, TAU); g.fill(); } if (extra) { g.font = this.hd(600, f); g.fillStyle = col; g.textAlign = 'right'; g.fillText(extra, x + w - of * f * 1.5 - 4, y); g.textAlign = 'left'; } y += f * 1.86; };
    pips('Ball', gm.ball, BALLS_PER_GAME, '#f6ede2', gm.extraBalls ? '+' + gm.extraBalls : ''); pips('Locks', gm.mb ? 3 : gm.locks, 3, '#ffcf3a', gm.mb ? 'Multiball' : ''); pips('Cannon', gm.arm, 3, '#ff7a2e'); if (gm.mb) pips('Jackpots', gm.jackpots % 3 || (gm.superLit ? 3 : 0), 3, '#ff5a40');
    label('Bonus', y); g.font = this.hd(700, f * 1.35); g.fillStyle = gm.bonusX > 1 ? '#ffb35c' : '#8f8175'; g.textAlign = 'right'; g.fillText('x' + gm.bonusX, x + w, y); g.textAlign = 'left'; y += f * 1.86;
    label('Lanes', y); ['R', 'A', 'W'].forEach((c, i) => { g.font = this.hd(700, f * 1.3); g.textAlign = 'center'; g.fillStyle = gm.lanes[2 - i] ? '#ffd84a' : '#4a3a2e'; g.fillText(c, x + w - f * 0.5 - i * f * 1.3, y); g.textAlign = 'left'; }); y += f * 2.2;
    if (y + f * 5 < r.y + r.h) { label('Missions', y); y += f * 0.6; const bw = (w - 6) / 2, bh = f * 1.75; MISSIONS.forEach((m, i) => { const bx = x + (i % 2) * (bw + 6), by = y + (i >> 1) * (bh + 6), won = gm.missionsWon[i], act = gm.mission && gm.mission.id === i, nxt = !gm.mission && gm.missionLit && gm.nextMission === i; g.fillStyle = act ? '#3fa9ff' : won ? '#1d3a52' : '#211915'; g.fillRect(bx, by, bw, bh); if (nxt) { g.fillStyle = '#3fa9ff'; g.fillRect(bx, by + bh - 3, bw, 3); } g.font = this.hd(600, f); g.fillStyle = act ? '#0b1a26' : won || nxt ? '#cfe8ff' : '#8f8175'; g.fillText(cap(m.name), bx + 10, by + bh * 0.68); }); y += bh * 2 + f * 1.8; }
    const help = UI.touch ? ['Left and right half: flippers', 'Two fingers up: nudge'] : ['Shift / arrow keys: flippers', 'Space: plunge, fire, nudge', 'P: pause, M: mute']; const hs = clamp(f * 0.8, 12, 15);
    if (r.y + r.h - y > help.length * hs * 1.45) { g.font = this.ui(400, hs); g.fillStyle = '#8f8175'; help.forEach((h, i) => g.fillText(h, x, r.y + r.h - 16 - (help.length - 1 - i) * hs * 1.45)); }
  },

  display() {
    const D = view.dmd; let h = view.dpr * 7 + D.x + D.y * 3 + D.w * 5; const b = DMD.buf; for (let i = 0; i < b.length; i++) h = (h * 31 + b[i]) | 0;
    if (!this.changed('dmd', h)) return; const g = ctx, d = view.dpr, p = 6; let lit = 0; for (let i = 0; i < b.length; i += 3) lit += b[i]; GLT.S.dmd = 0.35 + Math.min(1.4, lit / 700); GLT.display(b);
    g.setTransform(d, 0, 0, d, 0, 0); g.fillStyle = '#060403'; g.fillRect(D.x - p, D.y - p, D.w + p * 2, D.h + p * 2); g.setTransform(1, 0, 0, 1, 0, 0); DMD.render(g, D.x * d, D.y * d, D.w * d, D.h * d);
  },
  // numbers rising out of explosions, buttons: only these touch the area over the table
  over() {
    const live = FX.pops.length > 0, key = UI.touch ? [game.state, !!game.entry, view.pads ? [FL[0].held, FL[1].held] : 0, UI.launchHeld, !!plungerBall(), game.cannon.state].join() : ''; const btn = this.changed('btn', key);
    if (!live && !this.pops && !btn) return; const g = ctx, d = view.dpr, x0 = view.left ? view.left.x + view.left.w : 0, x1 = view.right ? view.right.x : view.W;
    g.setTransform(d, 0, 0, d, 0, 0); g.clearRect(x0, 0, x1 - x0, view.H); if (!view.right) this.sig.dmd = 0; this.pops = live; if (live) drawPops(g, SCENE.rect);
    drawLaunchButton();
  },
  draw() { if (view.menu) return; this.over(); if (view.left) this.left(view.left); if (view.right) this.right(view.right); this.display(); }
};
const cap = (s) => { s = String(s).toLowerCase(); return s[0].toUpperCase() + s.slice(1); };
const fit = (g, s, w) => { if (g.measureText(s).width <= w) return s; while (s.length > 4 && g.measureText(s + '…').width > w) s = s.slice(0, -1); return s + '…'; };
// at most two lines
const wrap2 = (g, s, w) => { if (g.measureText(s).width <= w) return [s]; const a = s.split(' '); let l = ''; while (a.length && g.measureText(l + a[0]).width <= w) l += a.shift() + ' '; return [l.trim(), fit(g, a.join(' '), w)]; };
