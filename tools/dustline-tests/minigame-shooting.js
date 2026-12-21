// Every guard in both minigames can be shot, at any frame rate, also point blank;
// and both levels can be walked to the end. Drives Mini.update directly.
const { suite } = require('./lib');
suite(async ({ ok, open }) => {
  const p = await open();
  for (const kind of ['convoy', 'bunker']) {
    const r = await p.evaluate((kind) => {
      const begin = () => { Mini.start({ kind, fac: 'survivors', foe: 'evolved', lives: 99, title: 't', onEnd() {} }); game.mode = 'mini'; Mini.msg = null; Mini.nextGantry = 1e9; };
      game.paused = true;
      Math.random = mulberry(7); begin();
      const n = Mini.enemies.length, out = { n, missed: {} };
      // stand on the guard's own surface and fire: how close and how far does it work?
      for (const fps of [120, 60, 30, 20, 10]) {
        const bad = [];
        for (let i = 0; i < n; i++) for (const gap of [0, 4, 10, 20, 40, 80, 130, 200, 260]) {
          Math.random = mulberry(7); begin();
          const e = Mini.enemies[i], P = Mini.p;
          Mini.enemies.forEach((q, k) => { if (k !== i) q.alive = false; }); e.hp = 1; e.cool = 1e9;
          const s = Mini.solids.filter((s) => e.x >= s.x && e.x <= s.x + s.w && Math.abs(s.y - e.y) < 3).pop();
          let x = e.x - gap;
          if (s && x < s.x) x = e.x + gap;                 // no room on the left: shoot from the right
          if (s && x > s.x + s.w) continue;
          // no standing inside a wall, and no wall in the line of fire (that is cover, not a bug)
          if (Mini.solids.some((w) => w.h > 30 && w !== s && e.y - 32 > w.y && e.y - 32 < w.y + w.h && Math.max(x, e.x) > w.x - 8 && Math.min(x, e.x) < w.x + w.w + 8)) continue;
          Object.assign(P, { x, y: e.y, vx: 0, vy: 0, ground: true, inv: 1e9, cool: 0, face: x <= e.x ? 1 : -1, dead: 0 });
          Mini.keys = { KeyF: true };
          for (let t = 0; t < 0.5 && e.alive; t += 1 / fps) Mini.update(1 / fps);
          if (e.alive) bad.push(`#${i}${e.kind}@${gap}`);
        }
        out.missed[fps] = bad;
      }
      return out;
    }, kind);
    for (const [fps, bad] of Object.entries(r.missed)) ok(`${kind}: every guard can be shot at ${fps} fps`, bad.length === 0, bad.length ? { misses: bad.length, sample: bad.slice(0, 6) } : undefined);
  }
  // no oil drum stuck inside a wall, where nobody can reach it
  for (const kind of ['convoy', 'bunker']) {
    const stuck = await p.evaluate((kind) => {
      Math.random = mulberry(7); Mini.start({ kind, fac: 'survivors', foe: 'evolved', lives: 3, title: 't', onEnd() {} }); game.mode = 'mini';
      return Mini.pick.filter((q) => Mini.solids.some((s) => s.h > 30 && q.x > s.x - 8 && q.x < s.x + s.w + 8 && q.y > s.y && q.y < s.y + s.h)).map((q) => Math.round(q.x));
    }, kind);
    ok(`${kind}: every oil drum can be picked up`, stuck.length === 0, stuck);
  }
  // bunker: a guard standing higher up can also be taken from the ground with a jumping shot
  const high = await p.evaluate(() => {
    const res = [];
    Math.random = mulberry(7);
    const begin = () => { Math.random = mulberry(7); Mini.start({ kind: 'bunker', fac: 'survivors', foe: 'evolved', lives: 99, title: 't', onEnd() {} }); game.mode = 'mini'; game.paused = true; Mini.msg = null; };
    begin();
    for (let i = 0; i < Mini.enemies.length; i++) {
      if (Mini.enemies[i].y >= Mini.road) continue;
      let hit = false;
      for (let gap = 40; gap <= 500 && !hit; gap += 20) for (const side of [-1, 1]) {
        begin();
        const e = Mini.enemies[i], P = Mini.p, x = e.x + side * gap;
        if (Mini.solids.some((w) => w.h > 30 && w.kind !== 'floor' && x > w.x - 8 && x < w.x + w.w + 8)) continue;
        Mini.enemies.forEach((q, k) => { if (k !== i) q.alive = false; }); e.cool = 1e9;
        const hp = e.hp;
        Object.assign(P, { x, y: Mini.road, vx: 0, vy: 0, ground: true, inv: 1e9, cool: 0, face: -side, dead: 0, jumpHeld: false });
        Mini.keys = { KeyF: true, KeyW: true };
        for (let t = 0; t < 1; t += 1 / 60) Mini.update(1 / 60);
        if (e.hp < hp) { hit = true; break; }
      }
      res.push({ i, kind: Mini.enemies[i].kind, y: Mini.enemies[i].y, hit });
    }
    return res;
  });
  ok('bunker: every raised guard can be hit from the ground', high.every((h) => h.hit), high.filter((h) => !h.hit));
  // both levels can be walked to the end with the keys a player has
  for (const [kind, fps] of [['convoy', 60], ['convoy', 20], ['bunker', 60], ['bunker', 20]]) {
    const w = await p.evaluate(([kind, fps]) => {
      Math.random = mulberry(11);
      let res = null;
      Mini.start({ kind, fac: 'survivors', foe: 'evolved', lives: 99, title: 't', onEnd() {} }); game.mode = 'mini'; game.paused = true;
      let lastX = 0, stuck = 0, held = false;
      for (let t = 0; t < 130 && !Mini.done; t += 1 / fps) {
        const P = Mini.p; P.inv = 1e9;
        const gantry = Mini.hazards.some((h) => h.x - P.x > -30 && h.x - P.x < 260);
        const edge = kind === 'convoy' && P.ground && P.surf && P.surf.x + P.surf.w - P.x < 24;
        stuck = P.x - lastX < 1 ? stuck + 1 / fps : 0; lastX = P.x;
        const door = kind === 'bunker' && P.x > Mini.door.x - 30;
        const jump = !door && P.ground && (edge || stuck > 0.15) && !held;
        held = jump;
        Mini.keys = { KeyD: !door, KeyF: true, KeyS: gantry && P.ground && !edge, KeyW: jump, KeyE: door };
        Mini.update(1 / fps);
      }
      res = Mini.res;
      return { ok: !!(res && res.ok), why: res && res.why, x: Math.round(Mini.p.x), t: Math.round(Mini.t), deaths: Mini.deaths };
    }, [kind, fps]);
    ok(`${kind}: the goal is reachable at ${fps} fps`, w.ok, w);
  }
});
