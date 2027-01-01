// ============================================
// XFire - battlefield renderer on top of shared/forge.js
//
// Units, buildings and overlays stay Canvas 2D. When the machine has a GPU,
// Forge draws the ground, lights, particles and the final picture:
//
//   - the map becomes one height field, baked on the GPU while the loading
//     bar runs: sand, oil pools, water, ridges and a canyon rim behind it
//   - every rock tile is ray-marched out of that same height field into a
//     sprite, so ridges are continuous rock and still sort by depth
//   - explosions, muzzle flashes, headlights and burning wrecks light the
//     scene; craters and tracks are relief in the ground and stay
//
// World units: 32 per tile, shifted by MT tiles of scenery around the map.
// Without a GPU `BattleFX.on` is false and terrain.js / render.js paint
// everything the way they did before.
// ============================================

const BattleFX = (() => {
    const U = 32, MT = 3;
    const wx = (t) => (t + MT) * U;
    const rand = (a, b) => a + Math.random() * (b - a);
    const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
    const touch = window.matchMedia('(pointer: coarse)').matches;

    let F = null, main = null, ui = null, uctx = null, uiScale = 1;
    let jobs = null, jobsTotal = 1, armies = 0, armyLeft = 0, ready = false, reveal = 1, dt = 0;
    let walls = [], props = [], decalQueue = [], hour = null, clock = 0;

    const WARM = [1, 0.6, 0.27], LAMP = [1, 0.86, 0.62], GREEN = [0.16, 1, 0.5], RED = [1, 0.1, 0.05], BONE = [1, 0.86, 0.5];
    const FIREC = [1, 0.8, 0.62], GREENFIRE = [0.25, 1, 0.55];

    // ---------- set-up ----------
    function init(canvasEl, context) {
        main = context;
        if (typeof Forge === 'undefined') return;
        F = Forge.create({ source: canvasEl, layer: true, painter: true, veil: true, absolute: true, maxPixels: touch ? 1.3e6 : 2.6e6, name: 'xfire' });
        if (!F) return;
        ui = document.createElement('canvas');
        ui.style.cssText = 'position:absolute;pointer-events:none;margin:0';
        F.canvas.parentNode.insertBefore(ui, F.canvas.nextSibling);
        uctx = ui.getContext('2d');
        setTimeout(() => { if (isOn()) { F.warm(true); F.prewarm('xfire-wall', F.helpers.QUAD_VS, WALL_FS()); } }, 60);   // shaders compile behind the menu
        F.onlevel = () => { if (typeof resizeCanvas === 'function') resizeCanvas(); };
        F.onstop = () => {
            ui.remove();
            ctx = main;
            const loading = !!jobs;
            jobs = null; ready = false; walls = []; props = [];
            if (Array.isArray(game.particles)) game.particles = [];
            resizeCanvas();
            if (game.map.length && (loading || game.status !== 'MENU')) { Terrain.build(); updateFogCanvas(); }
        };
    }
    const isOn = () => !!F && !F.dead;

    // How sharp the overlay (bars, texts, markers) is drawn; follows the quality level
    function layerScale(dpr) { return Math.min(dpr, [2, 1.5, 1.25, 1][F.level]); }
    function resize(w, h, dpr) {
        if (!isOn()) return;
        uiScale = Math.min(layerScale(dpr), Math.sqrt(4.2e6 / (w * h)));
        ui.width = Math.round(w * uiScale); ui.height = Math.round(h * uiScale);
        F.resize(w, h);
        Object.assign(ui.style, { left: F.canvas.style.left, top: F.canvas.style.top, width: w + 'px', height: h + 'px' });
    }

    // ---------- the map as a height field ----------
    const hex = (h) => { const n = parseInt(h, 16); return [(n >> 16) / 255, (n >> 8 & 255) / 255, (n & 255) / 255]; };

    // 1 = rock. Tiles left of and behind the map form a canyon rim.
    function rockTile(tx, ty, ms, seed) {
        if (tx >= 0 && ty >= 0) return tx < ms && ty < ms && game.map[ty][tx].type === 'hill' ? 1 : 0;
        return Math.max(-tx, -ty) > 1 || Terrain.fbm(tx * 0.4 + 9, ty * 0.4, seed + 61, 2) > 0.46 ? 1 : 0;
    }

    function build(seed) {
        const ms = getMapSize(), N = ms + 2 * MT, R = 8, mw = N * R, W = N * U, cell = U / R;
        F.reset(); F.freeGround(); F.paint.reset();
        ready = false; walls = []; props = []; decalQueue = []; hour = null; clock = 0;
        const rock = new Uint8Array(N * N), water = new Uint8Array(N * N);
        for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
            rock[y * N + x] = rockTile(x - MT, y - MT, ms, seed);
            water[y * N + x] = game.map[y - MT]?.[x - MT]?.type === 'water' ? 1 : 0;
        }
        // tile grids, softened into round outlines
        const field = (g, px, py) => {
            const x = px / R - 0.5, y = py / R - 0.5, x0 = Math.floor(x), y0 = Math.floor(y);
            const fx = x - x0, fy = y - y0, sx = fx * fx * (3 - 2 * fx), sy = fy * fy * (3 - 2 * fy);
            const at = (a, b) => g[clamp(b, 0, N - 1) * N + clamp(a, 0, N - 1)];
            return (at(x0, y0) * (1 - sx) + at(x0 + 1, y0) * sx) * (1 - sy) + (at(x0, y0 + 1) * (1 - sx) + at(x0 + 1, y0 + 1) * sx) * sy;
        };
        const inRock = new Uint8Array(mw * mw), inWater = new Uint8Array(mw * mw);
        for (let y = 0; y < mw; y++) for (let x = 0; x < mw; x++) {
            // the rim gets buttresses and bays, the ridges on the map keep to their tiles
            const tx = x / R - MT, ty = y / R - MT, edge = Math.min(tx, ty);
            const rough = edge < 1.2 ? (Terrain.fbm(tx * 0.55 + 3, ty * 0.55, seed + 77, 3) - 0.5) * 1.5 * clamp(1.2 - edge, 0, 1) : 0;
            inRock[y * mw + x] = field(rock, x + 0.5, y + 0.5) + rough > 0.44 ? 1 : 0;
            inWater[y * mw + x] = field(water, x + 0.5, y + 0.5) > 0.47 ? 1 : 0;
        }
        const sr = Forge.sdf(inRock, mw, mw), sw = Forge.sdf(inWater, mw, mw), data = new Float32Array(mw * mw * 4);
        for (let y = 0; y < mw; y++) for (let x = 0; x < mw; x++) {
            const i = y * mw + x, tx = x / R - MT, ty = y / R - MT, rim = Math.max(-tx, -ty);
            data[i * 4] = sr[i] * cell;
            data[i * 4 + 1] = sw[i] * cell;
            data[i * 4 + 3] = rim > -0.4 ? 24 + Terrain.fbm(tx * 0.3, ty * 0.3, seed + 52, 2) * 22 + clamp((rim - 1.2 - Terrain.fbm(tx * 0.5, ty * 0.5, seed + 53, 2) * 0.9) * 3, 0, 1) * 24 : 24 + Terrain.fbm(tx * 0.35, ty * 0.35, seed + 50, 2) * 20;
        }
        // oil: a few overlapping blobs per patch
        const rnd = Terrain.seededRnd(seed + 7);
        for (const t of game.oilTiles || []) {
            for (let k = 0; k < 5; k++) {
                const ox = (t.x + MT + 0.5) * R + (rnd() - 0.5) * 5, oy = (t.y + MT + 0.5) * R + (rnd() - 0.5) * 5, r = 2 + rnd() * 1.7;
                for (let y = Math.floor(oy - 7); y <= oy + 7; y++) for (let x = Math.floor(ox - 7); x <= ox + 7; x++) {
                    if (x < 0 || y < 0 || x >= mw || y >= mw) continue;
                    const i = (y * mw + x) * 4 + 2;
                    data[i] = Math.max(data[i], clamp(1 - (Math.hypot(x + 0.5 - ox, y + 0.5 - oy) - r + 1.6) / 4, 0, 1));
                }
            }
        }
        const texels = touch ? 2.4e6 : 5.6e6;
        F.bakeGround({
            w: W, h: W, res: Math.min(1, Math.sqrt(texels) / W), seed: seed % 97, mask: { w: mw, h: mw, data },
            sun: [-0.5, 0.36, 0.62], dune: 7, slope: 10, warp: 8, depth: 5, crack: 5, plateau: 5, strata: 0.3, sandTop: 0.7, absorb: 12,
            detail: [1 / 118, 1 / 96, 1 / 80, 0.6], oil: true, keepHeight: true, sliced: true,
            colors: ['8b6f53', 'b99c72', '95704f', '5a4433', 'a17a52', '0b0907', '54482f', '143038'].map(hex)
        });
        F.fx.dustColor = [0.44, 0.31, 0.17];
        planWalls(ms, N, rock, seed);
        planProps(ms, seed);
        jobsTotal = jobs.length; armies = armyLeft = 0;
        game.particles = sink();
    }

    // ---------- rock sprites, ray-marched from the height field ----------
    const ZMAX = 74, PADX = 42, TOP = ZMAX + 22, BOT = 21;
    const WALL_FS = () => F.helpers.HEAD + F.helpers.NOISE + `in vec2 v; out vec4 o;
uniform sampler2D uH,uT0,uT1,uOwn; uniform sampler2DArray uDet; uniform vec2 uW,uTile; uniform vec4 uRect; uniform vec3 uSun,uSunC,uAmb; uniform vec3 uRk[3]; uniform float uN,uOrg;
float H(vec2 p){ vec4 h=textureLod(uH,p/uW,0.); return h.r+h.g*(textureLod(uDet,vec3(p/46.,1.),0.).a-.5)*3.4; }
bool own(vec2 p){ vec2 t=floor(p/32.); if(t.x<0.||t.y<0.||t.x>=uN||t.y>=uN) return false; vec2 k=floor(texelFetch(uOwn,ivec2(t),0).xy*255.+.5); return k==uTile; }
void main(){
  vec2 q=uRect.xy+v*uRect.zw, p0=vec2(q.x*.5+q.y,q.y-q.x*.5); o=vec4(0.);
  float z=${ZMAX}., dz=z/64.; bool hit=false;
  for(int i=0;i<64;i++){ if(H(p0+z)>=z){ hit=true; break; } z-=dz; }
  if(!hit||z<.6) return;
  float a=z,b=z+dz; for(int i=0;i<6;i++){ float m=(a+b)*.5; if(H(p0+m)>=m) a=m; else b=m; } z=a;
  vec2 p=p0+z; vec4 hh=texture(uH,p/uW); if(hh.g<.2) return;
  // neighbouring sprites overlap by a hair, so no seam shows between them
  if(!(own(p)||own(p+vec2(.9,0.))||own(p-vec2(.9,0.))||own(p+vec2(0.,.9))||own(p-vec2(0.,.9)))) return;
  vec2 g=vec2(H(p+vec2(1.2,0.))-H(p-vec2(1.2,0.)),H(p+vec2(0.,1.2))-H(p-vec2(0.,1.2)))/2.4; vec3 N=normalize(vec3(-g,1.));
  vec3 w=pow(abs(N),vec3(5.)); w/=w.x+w.y+w.z; const float S=1./62.;
  vec4 dx=textureLod(uDet,vec3(p.y*S,z*S*1.15,1.),.4), dy=textureLod(uDet,vec3(p.x*S+.37,z*S*1.15,1.),.4), dt=textureLod(uDet,vec3(p*S,1.),.4);
  vec3 dn=vec3(0.,dx.xy*2.-1.)*w.x+vec3(dy.x*2.-1.,0.,dy.y*2.-1.)*w.y+vec3(dt.xy*2.-1.,0.)*w.z; float dh=dx.a*w.x+dy.a*w.y+dt.a*w.z, dc=dx.z*w.x+dy.z*w.y+dt.z*w.z;
  N=normalize(N+dn*.75);
  vec4 t0=texture(uT0,p/uW); float sh=texture(uT1,p/uW).z; vec2 s=p*.05;
  // bedding: bands that run through the whole ridge, bent a little
  float bz=z*.34+fbm(s*.35)*7.; float b1=vn(vec2(bz,3.)), b2=vn(vec2(bz*2.9+fbm(s)*2.,8.));
  vec3 rk=mix(uRk[0],uRk[1],clamp(b1*.85+b2*.4-.15,0.,1.)); rk*=1.-.42*smoothstep(.78,.9,b2)*w.z*0.-.34*smoothstep(.74,.86,vn(vec2(bz*1.7,21.)));
  vec3 alb=mix(rk*rk*(.72+.62*fbm(vec2(dot(p,vec2(.7,-.7)),z)*.07)),t0.rgb*t0.rgb,smoothstep(.62,.9,N.z));
  alb*=1.+(dc-.45)*1.15; alb*=mix(.5,1.,smoothstep(.04,.42,dh));
  float ndl=max(dot(N,uSun),0.); ndl*=mix(1.,sh,smoothstep(.25,.75,N.z)*.9+.1);
  float ao=mix(.62,1.,smoothstep(0.,24.,z))*mix(.75,1.,t0.a);
  vec3 L=uSunC*ndl+uAmb*ao*(.55+.5*N.z)+uRk[2]*uRk[2]*uSunC*.32*(1.-N.z)*ao;
  // a lit lip where the top breaks into the face
  float lip=clamp((H(p-vec2(3.))-H(p+vec2(3.)))*.05,0.,1.)*smoothstep(.45,.85,N.z); L*=1.+lip*.35;
  // the rim sinks into the dark behind the map
  float out_=max(uOrg-min(p.x,p.y),0.)/32.; L*=1.-smoothstep(.7,2.7,out_);
  o=vec4(sqrt(alb*L),smoothstep(1.,4.5,z)*smoothstep(.2,.45,hh.g));
}`;

    function planWalls(ms, N, rock, seed) {
        // which rock tile owns a piece of rock that bulges out of its tile
        const own = new Uint8Array(N * N * 4), list = [];
        for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
            let bx = 255, by = 255, bd = 9;
            for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
                const a = x + dx, b = y + dy;
                if (a < 0 || b < 0 || a >= N || b >= N || !rock[b * N + a]) continue;
                const d = dx * dx + dy * dy + (dx + dy < 0 ? 0.1 : 0);
                if (d < bd) { bd = d; bx = a; by = b; }
            }
            own.set([bx, by, 0, 255], (y * N + x) * 4);
            if (rock[y * N + x]) list.push([x, y]);
        }
        const S = list.length > 850 || touch ? 1.25 : list.length < 420 && window.devicePixelRatio > 1.2 ? 2 : 1.5;
        const cw = Math.round(2 * PADX * S), ch = Math.round((TOP + BOT) * S), page = 1000, nx = Math.floor(page / cw), per = nx * Math.floor(page / ch);
        jobs = [];
        let own_t, target, fb, prog, spec;
        jobs.push(() => {
            const h = F.helpers, gl = F.gl; spec = F.ground.spec;
            own_t = h.mkTex(N, N, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.NEAREST, null, own);
            target = h.mkTex(page, page, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE); fb = h.fbo(target);
            prog = F.prog('xfire-wall', h.QUAD_VS, WALL_FS());
        });
        for (let k = 0; k < list.length; k += per) {
            const part = list.slice(k, k + per), sheet = { width: page, height: Math.ceil(part.length / nx) * ch };
            for (let i = 0; i < part.length; i += 10) jobs.push(() => {
                const h = F.helpers, gl = F.gl, G = F.ground, H = Forge.hours.afternoon;
                h.bind(fb, page, page); gl.disable(gl.BLEND);
                if (!i) { gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); }
                h.use(prog); h.tex(0, 'uH', G.hm); h.tex(1, 'uT0', G.t0); h.tex(2, 'uT1', G.t1); h.tex(3, 'uOwn', own_t); h.tex(4, 'uDet', h.detail, gl.TEXTURE_2D_ARRAY);
                h.f2('uW', G.w, G.h); h.f1('uN', N); h.f1('uOrg', MT * U); h.f3('uSun', G.sun); h.f3('uSunC', H.sun); h.f3('uAmb', H.gamb);
                gl.uniform3fv(h.cur.uRk, new Float32Array([...spec.colors[3], ...spec.colors[4], ...spec.colors[1]]));
                part.slice(i, i + 10).forEach(([tx, ty], j) => {
                    const c = (i + j) % nx, r = Math.floor((i + j) / nx), mx = (tx + 0.5) * U, my = (ty + 0.5) * U;
                    gl.viewport(c * cw, r * ch, cw, ch); h.f2('uTile', tx, ty);
                    gl.uniform4f(h.cur.uRect, mx - my - PADX, (mx + my) / 2 - TOP, 2 * PADX, TOP + BOT); h.tri();
                });
                h.sync();
            });
            jobs.push(() => {
                const gl = F.gl; F.helpers.bind(fb, page, page);
                const cv = document.createElement('canvas'); cv.width = page; cv.height = sheet.height;
                const img = new ImageData(page, cv.height); gl.readPixels(0, 0, page, cv.height, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(img.data.buffer));
                cv.getContext('2d').putImageData(img, 0, 0);
                F.paint.adopt(sheet, cv);   // now, or it would go to the GPU, and cost a frame, when it first scrolls into view
            });
            part.forEach(([tx, ty], j) => walls.push({
                tx: clamp(tx - MT, 0, ms - 1), ty: clamp(ty - MT, 0, ms - 1), x: tx - MT + 0.5, y: ty - MT + 0.5, depth: tx + ty - 2 * MT + 1,
                img: sheet, sx: j % nx * cw, sy: Math.floor(j / nx) * ch, sw: cw, sh: ch
            }));
        }
        jobs.push(() => {
            const gl = F.gl, G = F.ground; gl.deleteTexture(own_t); gl.deleteTexture(target); gl.deleteFramebuffer(fb);
            if (G.hm) { gl.deleteTexture(G.hm); G.hm = null; }
        });
        jobs.push(() => { F.warm(true); });
        jobs.push(() => { camera(); F.calibrate(); });
    }

    function drawWall(w) {
        const zoom = getZoom(), s = worldToScreen(w.x, w.y);
        ctx.drawImage(w.img, w.sx, w.sy, w.sw, w.sh, s.x - PADX * zoom, s.y - TOP * zoom, 2 * PADX * zoom, (TOP + BOT) * zoom);
    }

    // ---------- small things on the ground ----------
    const art = { rocks: [], sets: null };
    function loadProps() {
        const P = window.DESERT_PROPS || {};
        for (const k of ['rock0', 'rock1', 'rock2', 'rock3', 'rock4', 'rock5', 'drum', 'wheel']) if (P[k]) { const i = new Image(); i.src = P[k].src; art.rocks.push({ name: k, img: i, m: P[k] }); }
    }
    // scrub and bones: a few variants each, drawn once at three times their size
    function propSets() {
        if (art.sets) return art.sets;
        const make = (n, w, h, fn) => Array.from({ length: n }, (_, k) => {
            const c = document.createElement('canvas'); c.width = w * 3; c.height = h * 3;
            const g = c.getContext('2d'); g.scale(3, 3); g.lineCap = 'round'; fn(g, w / 2, h - 8, Terrain.seededRnd(k * 977 + 13)); return { c, w, h, ay: h - 8 };
        });
        const D = Terrain.paint;
        return (art.sets = {
            tuft: make(8, 40, 30, (g, x, y, r) => { g.fillStyle = 'rgba(20,12,6,.3)'; g.beginPath(); g.ellipse(x + 4, y, 8, 2.4, 0, 0, 7); g.fill(); for (let i = 0; i < 3; i++) D.tuft(g, x + (r() - 0.5) * 7, y + (r() - 0.5) * 2, 0.8 + r() * 0.5, r); }),
            bush: make(6, 56, 44, (g, x, y, r) => D.deadBush(g, x, y, r)),
            bones: make(3, 44, 26, (g, x, y, r) => D.bones(g, x, y, r))
        });
    }
    function planProps(ms, seed) {
        const sets = propSets(), rnd = Terrain.seededRnd(seed + 99), hash = Terrain.hash, pick = (a) => a[Math.floor(rnd() * a.length)];
        const add = (x, y, o) => props.push({ x, y, ...o });
        const boulder = (x, y, s) => { const r = art.rocks[Math.floor(rnd() * 6)]; if (r) add(x, y, { r, s }); };
        for (let ty = 0; ty < ms; ty++) for (let tx = 0; tx < ms; tx++) {
            const t = game.map[ty][tx]; if (t.type !== 'grass' || t.oil) continue;
            const near = (k) => [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [-1, -1]].some(([a, b]) => game.map[ty + b]?.[tx + a]?.type === k);
            const r = hash(tx, ty, seed + 400), x = tx + 0.2 + rnd() * 0.6, y = ty + 0.2 + rnd() * 0.6;
            if (near('hill')) { if (r < 0.5) boulder(x, y, 0.14 + rnd() * 0.16); if (r > 0.7) add(x, y, { set: pick(sets.tuft), s: 0.9 }); continue; }
            if (near('water')) { if (r < 0.55) { add(x, y, { set: pick(sets.tuft), s: 1.1 + rnd() * 0.3 }); add(x + 0.25, y - 0.1, { set: pick(sets.tuft), s: 1 }); } continue; }
            if (r < 0.022) { boulder(x, y, 0.16 + rnd() * 0.2); if (rnd() < 0.6) boulder(x + 0.4, y + 0.1, 0.1 + rnd() * 0.08); }
            else if (r < 0.05) add(x, y, { set: pick(sets.bush), s: 0.9 + rnd() * 0.4 });
            else if (r < 0.053) add(x, y, { set: pick(sets.bones), s: 0.9 });
            else if (r < 0.064) { const k = art.rocks[rnd() < 0.6 ? 6 : 7]; if (k) add(x, y, { r: k, s: 0.36 }); }
            else if (r < 0.2) add(x, y, { set: pick(sets.tuft), s: 0.8 + rnd() * 0.5 });
            else if (r > 0.975) decalQueue.push([0, wx(x), wx(y), 9 + rnd() * 20, rnd() * 6.28, 1, -0.45 - rnd() * 0.4]);
        }
        props.sort((a, b) => a.x + a.y - b.x - b.y);
        // old supply tracks between the bases and across the map
        const from = [10, 10], to = [ms - 12, ms - 12];
        for (const [a, b, bend] of [[from, to, 0.24], [from, [ms * 0.8, ms * 0.25], -0.2], [[ms * 0.2, ms * 0.8], to, 0.2]]) {
            const L = Math.hypot(b[0] - a[0], b[1] - a[1]), nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L; let lx = a[0], ly = a[1];
            for (let d = 0.35; d < L; d += 0.3) {
                const k = d / L, o = Math.sin(k * Math.PI) * bend * L * 0.4 + Math.sin(d * 0.35 + bend * 9) * 0.7, x = a[0] + (b[0] - a[0]) * k + nx * o, y = a[1] + (b[1] - a[1]) * k + ny * o;
                const t = game.map[Math.floor(y)]?.[Math.floor(x)], ang = Math.atan2(y - ly, x - lx); lx = x; ly = y;
                if (!t || t.type !== 'grass' || t.oil || Terrain.fbm(x * 0.3, y * 0.3, seed + 5, 2) < 0.42) continue;
                for (const s of [-7, 7]) decalQueue.push([2, wx(x) - Math.sin(ang) * s, wx(y) + Math.cos(ang) * s, 6, ang, 0.5, 0.75]);
            }
        }
    }
    function drawProps() {
        const zoom = getZoom();
        for (const p of props) {
            const s = worldToScreen(p.x, p.y);
            if (s.x < -50 || s.y < -40 || s.x > viewW + 50 || s.y > viewH + 50 || tileFog(p.x, p.y) === 0) continue;
            const k = p.s * zoom;
            if (p.set) ctx.drawImage(p.set.c, s.x - p.set.w / 2 * k, s.y - p.set.ay * k, p.set.w * k, p.set.h * k);
            else ctx.drawImage(p.r.img, s.x + p.r.m.x0 * k, s.y - p.r.m.y1 * k, p.r.m.w * k, p.r.m.h * k);
        }
    }
    function oilSpent(tx, ty) { for (let i = 0; i < 4; i++) decalQueue.push([1, wx(tx + 0.5) + rand(-8, 8), wx(ty + 0.5) + rand(-8, 8), 22, rand(0, 6), 1, -1.2]); }

    // ---------- loading ----------
    // Runs a slice of the bake; true when the battle can start
    function step() {
        if (!jobs) return true;
        if (!isOn()) { jobs = null; return true; }
        const t0 = performance.now();
        try {
            if (!F.bakeStep(14)) return false;
            while (jobs.length && performance.now() - t0 < 14) jobs.shift()();
        } catch (e) { console.warn('[BattleFX]', e.message); F.stop(e.message); return true; }
        if (!isOn()) return true;
        if (jobs.length) return false;
        // every picture of both armies: unpacking a sheet takes 10 to 20 ms, a dropped frame if it happens in battle
        const left = IsoSprites.prewarmStep(14, F.paint.preload); armies = Math.max(armies, left);
        if (left) { armyLeft = left; return false; }
        for (const r of art.rocks) F.paint.preload(r.img);
        for (const set of Object.values(propSets())) for (const p of set) F.paint.preload(p.c);
        F.paint.settle();
        jobs = null; ready = true; reveal = 0;
        return true;
    }
    function drawLoading() {
        const g = uctx, w = viewW, h = viewH, k = F.bakeProgress() * 0.5 + (jobs ? 1 - jobs.length / jobsTotal : 1) * 0.3 + (armies ? 1 - armyLeft / armies : 0) * 0.2, bw = Math.min(360, w * 0.6), x = w / 2 - bw / 2, y = h / 2;
        g.setTransform(uiScale, 0, 0, uiScale, 0, 0);
        g.fillStyle = '#0b0a08'; g.fillRect(0, 0, w, h);
        g.font = "600 22px 'Barlow Condensed', 'Arial Narrow', sans-serif"; g.textAlign = 'left'; g.textBaseline = 'alphabetic';
        g.fillStyle = '#e9e1d2'; g.fillText('SURVEYING THE WASTELAND', x, y - 14);
        g.textAlign = 'right'; g.fillStyle = '#ff8a2a'; g.fillText(Math.round(k * 100) + ' %', x + bw, y - 14);
        g.fillStyle = 'rgba(255,255,255,.12)'; g.fillRect(x, y, bw, 4);
        g.fillStyle = '#ff8a2a'; g.fillRect(x, y, bw * k, 4);
    }

    // ---------- frame ----------
    function camera() {
        const z = getZoom(), o = worldToScreen(-MT, -MT);
        F.setCamera(z, z / 2, -z, z / 2, o.x, o.y, 0, -z);
    }
    function begin(frameDt) {
        dt = frameDt;
        ctx = F.paint;   // units, buildings, ridges and fog go straight to the GPU
        ctx.begin(viewW, viewH);
    }
    function overlay() {
        uctx.setTransform(uiScale, 0, 0, uiScale, 0, 0);
        uctx.clearRect(0, 0, viewW, viewH);
        ctx = uctx;
    }
    const onScreen = (x, y, m) => { const s = worldToScreen(x, y); return s.x > -m && s.y > -m && s.x < viewW + m && s.y < viewH + m; };

    // a full day takes 16 minutes; every match starts in the late morning
    const DAY = [['noon', 0], ['afternoon', 3], ['low', 5.5], ['dusk', 7.5], ['night', 8.8], ['night', 11.6], ['dawn', 13], ['noon', 14.6], ['noon', 16]];
    function daylight(min) {
        min %= 16; let i = 0; while (i < DAY.length - 2 && DAY[i + 1][1] <= min) i++;
        const [a, ta] = DAY[i], [b, tb] = DAY[i + 1];
        return Forge.mixLight(Forge.hours[a], Forge.hours[b], (min - ta) / (tb - ta));
    }

    function finish() {
        ctx = main;
        const play = game.status === 'PLAYING', L = F.look, T = play ? dt : 0;
        clock += T;
        if (!hour || F.frames % 20 === 0) hour = daylight((game.dayStart ?? 0) + clock / 60);
        const H = hour, night = H.night;
        // it never gets so dark that a unit is hard to find
        L.sun = H.sun.map((v) => v + 0.1 * night); L.gamb = H.gamb.map((v) => v * (1 + 0.35 * night)); L.amb = H.amb.map((v, i) => Math.max(v * 1.12, [0.46, 0.5, 0.68][i]));
        L.partAmb = H.amb; L.sky = H.sky; L.fog = [H.fog * 0.5, H.fog * 0.36, H.fog * 0.25];
        L.cloud = 0.34 * (1 - night); L.cloudScale = 0.0005; L.wind = [0.75, -0.25]; L.ringSquash = 0.5; L.unitH = 0; L.relief = 1.9; L.rim = 0.9; L.keep = 0.9; L.bloom = 0.62; L.threshold = 0.9;
        L.vignette = 0.42; L.saturation = 1.12; L.contrast = 0.3; L.grain = 0.022; L.aberration = Math.min(1, (game.shake || 0) * 0.08);
        L.sunScreen = [-0.86, -0.4];
        L.haze = [H.sky[0] * 0.2 + H.sun[0] * 0.05, H.sky[1] * 0.2 + H.sun[1] * 0.042, H.sky[2] * 0.2 + H.sun[2] * 0.03, 0.1];
        L.shaft = 0.055 * (1 - night); L.shaftTint = H.sun; L.streak = 0.3; L.sharp = 0.2;
        L.veil = fogCanvas && { src: fogCanvas, x: wx((getMapSize() - fogCanvas.width) / 2), y: wx((getMapSize() - fogCanvas.width) / 2), w: fogCanvas.width * U, h: fogCanvas.width * U, sun: 0.05 * (1 - night * 0.8), amb: [0.017 + 0.004 * (1 - night), 0.018, 0.026] };
        reveal = Math.min(1, reveal + Math.min(dt, 0.05) * 1.3); L.exposure = 1.05 * reveal * reveal * (3 - 2 * reveal);
        for (const d of decalQueue.splice(0, 300)) F.decal(...d);
        lights(night);
        F.render(T);
        if (F.dead) return;
        if (play) F.tune(dt * 1000);
    }

    // lamps, headlights, fires
    function lights(night) {
        for (const b of game.buildings) {
            if (b.playerId !== 0 && !isVisible(b.x, b.y)) continue;
            if (!onScreen(b.x, b.y, 260)) continue;
            const t = BUILDING_TYPES[b.type], x = wx(b.x), y = wx(b.y), s9 = getFaction(b.playerId) === 'series9';
            if (b.isUnderConstruction) { if (Math.random() < 0.25) F.light(x + rand(-12, 12), y + rand(-12, 12), 24, 110, [0.6, 0.8, 1], 1.6); continue; }
            if (night > 0.03) F.light(x + 10, y + 12, 18 + t.size * 9, 70 + t.size * 52, s9 ? [0.4, 1, 0.8] : LAMP, 0.62 * night);
            if (b.hp < t.hp * 0.4) F.light(x, y, 26, 120 + t.size * 30, WARM, (1.2 + night) * (0.75 + 0.25 * Math.sin(F.time * 13 + b.x)) * (0.8 + 0.2 * Math.sin(F.time * 31)));
        }
        if (night > 0.03) {
            let n = 0;
            for (const u of game.units) {
                const t = UNIT_TYPES[u.type]; if (n > 44 || (u.playerId !== 0 && !isVisible(u.x, u.y)) || !onScreen(u.x, u.y, 160)) continue;
                const a = u.angle || 0, x = wx(u.x), y = wx(u.y);
                if (t.category === 'infantry') { if (u.playerId === 0) F.light(x, y, 22, 62, LAMP, 0.3 * night, 0); continue; }
                n++; const r = unitRadius(t) * U;
                F.cone(x + Math.cos(a) * r, y + Math.sin(a) * r, 9, 190 + t.size * 3, a, 0.16, 0.5, getFaction(u.playerId) === 'series9' ? [0.5, 1, 0.85] : LAMP, 1.5 * night, 1);
                F.glow(x - Math.cos(a) * r, y - Math.sin(a) * r, 8, 3.4, RED, 1.2 * night);
            }
        }
        for (const b of game.bunkers || []) if (!b.claimed && isVisible(b.x, b.y)) F.light(wx(b.x), wx(b.y), 30, 130, [0.2, 0.75, 1], 0.5 + night * 0.8 + 0.25 * Math.sin(F.time * 3));
        for (const d of game.decals || []) if (d.type === 'wreck' && d.maxLife - d.life < 14 && isVisible(d.x, d.y)) {
            const k = 1 - (d.maxLife - d.life) / 14, x = wx(d.x), y = wx(d.y);
            F.light(x, y, 22, 130, WARM, k * (1.3 + 0.5 * Math.sin(F.time * 17 + d.x * 9)));
            if (Math.random() < dt * 12 * k) F.fx.fire(x + rand(-6, 6), y + rand(-6, 6), 8, 8);
            if (Math.random() < dt * 5) F.fx.smoke(x, y, 16, 9 + 6 * k);
            if (Math.random() < dt * 3 * k) F.emit(7, x, y, 14, rand(-14, 14), rand(-14, 14), rand(20, 50), rand(0.8, 1.8), 1.6, 0.4, 1, 0, 3, 0, WARM);
            if (onScreen(d.x, d.y, 0)) F.heat(x, y, 26, 26, 0.5 * k);
        }
        for (const f of game.oilFires || []) if (seen(f.x, f.y) && onScreen(f.x, f.y, 320)) oilFire(f);
    }

    // A burning oil patch: flames all over the pool, a black column that the wind takes along, embers
    const SOOT = [0.016, 0.014, 0.013];
    function oilFire(f) {
        const k = oilFireHeight(f), x = wx(f.x), y = wx(f.y), flick = 0.78 + 0.14 * Math.sin(F.time * 11 + f.x * 7) + 0.08 * Math.sin(F.time * 27 + f.y * 5);
        // high above the pool: close to it, oil and floor plates would turn white
        F.light(x + 10 * Math.sin(F.time * 7), y + 10 * Math.cos(F.time * 9), 90, 270, [1, 0.42, 0.13], 0.5 * k * flick);
        F.glow(x, y, 14, 46, [1, 0.36, 0.08], 0.32 * k * flick);
        F.heat(x, y, 34, 40, 0.8 * k);
        if (game.status !== 'PLAYING') return;
        const rate = dt * [1, 0.8, 0.6, 0.45][F.level], many = (n) => { const v = n * rate; return Math.floor(v) + (Math.random() < v % 1 ? 1 : 0); };
        const at = (r) => { const a = rand(0, 6.283), d = Math.sqrt(Math.random()) * r; return [x + Math.cos(a) * d, y + Math.sin(a) * d]; };
        for (let i = many(74); i--;) { const [a, b] = at(23), mid = 1 - Math.hypot(a - x, b - y) / 32, s = rand(10, 18) * (0.45 + 0.55 * k) * (0.6 + 0.6 * mid); F.emit(0, a, b, 2, rand(-4, 7), rand(-5, 4), rand(26, 64) * (0.5 + mid) * (0.5 + 0.5 * k), rand(0.45, 0.95), s, s * 0.45, 0.8, 0, rand(1.5, 2.3), rand(-1, 1), FIREC); }
        for (let i = many(13 * (0.35 + 0.65 * k)); i--;) { const [a, b] = at(12); F.emit(1, a, b, rand(20, 34), rand(3, 12), rand(-8, 0), rand(34, 58), rand(2.6, 4.4), rand(9, 13), rand(30, 46), 0.5, 0, 0.5 * k, rand(-0.5, 0.5), SOOT, 0.82); }
        for (let i = many(9 * k); i--;) { const [a, b] = at(18); F.emit(7, a, b, rand(8, 24), rand(-12, 18), rand(-14, 10), rand(30, 86), rand(1, 2.2), rand(1.1, 1.8), 0.4, 0.8, 0, 3.2, 0, WARM); }
    }

    // ---------- projectiles ----------
    function projectile(p) {
        if (!isVisible(p.x, p.y) && !isVisible(p.aimX, p.aimY)) return;
        const x = wx(p.x), y = wx(p.y), z = p.z || 8, s9 = p.faction === 'series9', evo = p.faction === 'evolved';
        let vx = p.vx || 0, vy = p.vy || 0; const vl = Math.hypot(vx, vy) || 1; vx /= vl; vy /= vl;
        const moved = p._px === undefined ? 0 : Math.hypot(x - p._px, y - p._py); p._px = x; p._py = y;
        const tail = (len, w, c, k) => F.beam(x - vx * len, y - vy * len, z, x, y, z, w, c, k);
        // puffs by distance flown, so the trail is the same at any frame rate
        const trail = (gap, fn) => { p._tr = (p._tr || 0) + moved; for (let n = 0; p._tr > gap && n < 6; n++) { p._tr -= gap; fn(x - vx * p._tr, y - vy * p._tr); } };
        const zv = p.arc ? Math.cos((p.progress || 0) * Math.PI) * p.apex * Math.PI / Math.max(1, p.T) : 0;
        switch (p.weapon) {
            case 'flame': {
                const c = s9 ? GREENFIRE : FIREC;
                trail(5, (a, b) => F.emit(0, a, b, z, vx * 60 + rand(-14, 14), vy * 60 + rand(-14, 14), rand(2, 22), rand(0.22, 0.42), 5, 15, 3, 0, 2, rand(-2, 2), c));
                F.light(x, y, z + 8, 130, s9 ? GREEN : WARM, 1.5, 0); break;
            }
            case 'rocket':
                F.beam(x - vx * 8, y - vy * 8, z, x, y, z, 1.8, evo ? [0.6, 0.55, 0.4] : [0.25, 0.26, 0.22], 0.7);
                F.glow(x - vx * 9, y - vy * 9, z, 9, s9 ? GREEN : WARM, 2.6); F.light(x, y, z + 6, 120, s9 ? GREEN : WARM, 1.5);
                trail(7, (a, b) => F.emit(1, a - vx * 8, b - vy * 8, z, rand(-5, 5), rand(-5, 5), rand(2, 9), rand(0.7, 1.4), 2.6, rand(8, 13), 1.6, 0, 0.5, rand(-1, 1), [0.3, 0.28, 0.25], 0.5)); break;
            case 'cannon':
                if (s9) { tail(26, 4.4, GREEN, 3.4); F.glow(x, y, z, 12, GREEN, 2.2); F.light(x, y, z + 6, 150, GREEN, 1.8); trail(16, (a, b) => F.emit(7, a, b, z, rand(-9, 9), rand(-9, 9), rand(0, 14), 0.4, 1.6, 0.4, 2, 0, 3, 0, GREEN)); }
                else { tail(20, 2.9, evo ? BONE : WARM, 3); F.light(x, y, z + 6, 95, WARM, 1, 0); }
                break;
            case 'arty': {
                F.emit(3, x, y, z, 0, 0, 0, 0.09, 8, 5, 0, 0, 1.6, 0, s9 ? GREEN : WARM);
                F.beam(x - vx * vl * 60, y - vy * vl * 60, z - zv * 2, x, y, z, 2.6, s9 ? GREEN : WARM, 2.4); F.light(x, y, Math.max(10, z), 110, s9 ? GREEN : WARM, 0.9, 0);
                trail(9, (a, b) => F.emit(1, a, b, z, rand(-3, 3), rand(-3, 3), rand(-2, 4), rand(0.6, 1.1), 2, 8, 1, 0, 0.2, 0, [0.28, 0.26, 0.23], 0.36)); break;
            }
            default: {
                const h = p.weapon === 'hmg';
                tail(h ? 19 : 14, h ? 2.2 : 1.6, s9 ? GREEN : evo ? BONE : WARM, h ? 2.8 : 2.2); if (h) F.light(x, y, z + 6, 60, s9 ? GREEN : WARM, 0.5, 0);
            }
        }
    }
    // landing zone of a shell and its shadow: stay on the overlay
    function artilleryMark(p) {
        if (!isVisible(p.aimX, p.aimY)) return;
        const t = worldToScreen(p.aimX, p.aimY), k = p.progress || 0, r = (p.splash || 1) * 32 * Math.SQRT2 * getZoom() * (1.3 - k * 0.3);
        ctx.save(); ctx.strokeStyle = `rgba(255,86,52,${0.3 + k * 0.55})`; ctx.lineWidth = 1.5; ctx.setLineDash([9, 6]); ctx.lineDashOffset = -Date.now() / 40;
        ctx.beginPath(); ctx.ellipse(t.x, t.y, r, r / 2, 0, 0, 7); ctx.stroke(); ctx.restore();
    }

    // ---------- effects ----------
    const seen = (x, y) => isVisible(x, y);
    function explosion(x, y, big) {
        if (!seen(x, y)) return;
        F.fx.explosion(wx(x), wx(y), 5, big ? 34 : 22, { smoke: big ? 1.3 : 1 });
    }
    // a building comes down: a chain of blasts, a dust front, a fire that burns on
    function collapse(b, size) {
        if (!seen(b.x, b.y)) return;
        const x = wx(b.x), y = wx(b.y), r = size * 15;
        F.fx.explosion(x, y, 8, 40 + size * 7, { smoke: 2, dust: 2.4, light: 1.2 });
        for (let i = 0; i < 4 + size * 2; i++) {
            const a = rand(0, 6.28), d = rand(0.2, 1) * r, px = x + Math.cos(a) * d, py = y + Math.sin(a) * d, t = 0.12 + i * 0.11;
            F.emit(0, px, py, rand(6, 24), 0, 0, 30, 0.55, 9, 26, 3, 0, 2, rand(-1, 1), FIREC, 1, t);
            F.emit(1, px, py, rand(10, 30), rand(-8, 8), rand(-8, 8), rand(26, 60), rand(2, 4), 14, rand(34, 54), 0.9, 0, 1, rand(-0.4, 0.4), F.fx.smokeColor, 0.9, t);
            F.emit(6, px, py, 14, rand(-60, 60), rand(-60, 60), rand(60, 170), rand(1, 1.8), rand(2, 4.4), 2, 0.7, 420, 0.5, 0, F.fx.debrisColor, 1, t);
        }
        for (let i = 0; i < 26; i++) { const a = i / 26 * 6.283, v = rand(70, 130); F.emit(4, x, y, 2, Math.cos(a) * v, Math.sin(a) * v, rand(2, 14), rand(1.4, 2.6), 12, rand(26, 44), 2, 0, 0, rand(-0.5, 0.5), F.fx.dustColor, 0.5, 0.25); }
        F.decal(1, x, y, 26 + size * 13, 0, 1, 1); F.decal(0, x, y, 22 + size * 7, rand(0, 6), 1, 0.8);
    }
    function impact(x, y, weapon) {
        if (!seen(x, y)) return;
        if (weapon === 'cannon' || weapon === 'rocket' || weapon === 'arty') F.fx.explosion(wx(x), wx(y), 7, 13, { crater: false, smoke: 0.6, dust: 0.5, shock: 0.5 });
        else F.fx.impact(wx(x), wx(y), 9, rand(0, 6.28), 4.4);
    }
    // the patch goes up: a flat fireball, then the flames run over the pool
    function oilIgnite(tx, ty) {
        if (!seen(tx, ty)) return;
        const x = wx(tx), y = wx(ty);
        F.fx.explosion(x, y, 5, 24, { crater: false, smoke: 1.5, dust: 0.4, shock: 0.7 });
        for (let i = 0; i < 26; i++) { const a = i / 26 * 6.283, v = rand(30, 62); F.emit(0, x, y, 2, Math.cos(a) * v, Math.sin(a) * v, rand(4, 20), rand(0.45, 0.8), 6, 12, 1.6, 0, 2, rand(-1, 1), FIREC, 1, rand(0, 0.12)); }
        F.decal(1, x, y, 34, rand(0, 6), 1, 0.5);
    }
    function blood(x, y, s9, big) {
        if (!seen(x, y)) return;
        const c = s9 ? [0.02, 0.025, 0.035] : [0.2, 0.012, 0.01];
        for (let i = 0; i < (big ? 16 : 6); i++) { const a = rand(0, 6.28), v = rand(12, big ? 60 : 36); F.emit(10, wx(x), wx(y), rand(6, 11), Math.cos(a) * v, Math.sin(a) * v, rand(24, big ? 84 : 54), rand(0.3, 0.6), rand(1, 2.4), 1, 1.4, 420, 0, 0, c, 0.95); }
    }
    function muzzle(x, y, z, ang, weapon, faction) {
        if (!seen(x, y) || weapon === 'flame') return;
        const s9 = faction === 'series9', size = { mg: 6, hmg: 9, rocket: 13, cannon: 16, arty: 20 }[weapon] || 7;
        F.fx.muzzle(wx(x), wx(y), z, ang, size, s9 ? GREEN : null, size > 12 ? 1.1 : 0.8);
        if (size > 12) {
            F.fx.muzzleSmoke(wx(x), wx(y), z, ang, size * 0.7, 4);
            for (let i = 0; i < 6; i++) { const a = ang + rand(-1.7, 1.7); F.emit(4, wx(x), wx(y), 1, Math.cos(a) * rand(20, 70), Math.sin(a) * rand(20, 70), rand(1, 8), rand(0.5, 1), 5, rand(11, 18), 3, 0, 0, rand(-1, 1), F.fx.dustColor, 0.34); }
        }
    }
    // tyre and track marks, dust behind the wheels: once per tick and vehicle
    function tracks(u, type) {
        const x = wx(u.x), y = wx(u.y);
        if (u._tx === undefined) { u._tx = x; u._ty = y; return; }
        const d = Math.hypot(x - u._tx, y - u._ty); if (d < 5) return;
        const a = Math.atan2(y - u._ty, x - u._tx); u._tx = x; u._ty = y;
        if (d > 40 || !seen(u.x, u.y)) return;
        const r = unitRadius(type) * U, w = type.size >= 15 ? 0.62 : 0.42;
        for (const o of [-w, w]) F.decal(2, x - Math.sin(a) * r * o, y + Math.cos(a) * r * o, 4.6, a, type.size >= 15 ? 0.62 : 0.36, type.size >= 15 ? 0.7 : 0.45);
        if (Math.random() < 0.55) F.emit(4, x - Math.cos(a) * r, y - Math.sin(a) * r, 2, -Math.cos(a) * 12 + rand(-6, 6), -Math.sin(a) * 12 + rand(-6, 6), rand(3, 12), rand(0.7, 1.4), 4, 9 + type.size * 0.45, 1.6, 0, 0, rand(-1, 1), F.fx.dustColor, 0.26);
    }

    // The game still describes many small effects as records pushed to
    // game.particles; this list turns them into GPU particles on the way in.
    function sink() {
        const a = [];
        a.push = (...list) => { for (const p of list) record(p); return 0; };
        return a;
    }
    function record(p) {
        if (!isOn() || !seen(p.x, p.y)) return;
        const K = 60 * U, x = wx(p.x), y = wx(p.y), z = p.z || 0, vx = p.vx * K, vy = p.vy * K, vz = (p.vz || 0) * 60, life = p.life / (p.decay || 0.02) / 60, g = (p.grav || 0) * 3600, s = p.size, c = F.css(p.color || '#ffffff');
        const drag = p.drag ? -Math.log(p.drag) * 60 : 0.4;
        switch (p.type) {
            case 'smoke': F.emit(1, x, y, z, vx, vy, vz, life, s, s * (1 + (p.grow || 1.2)), drag, 0, 0.1, rand(-0.6, 0.6), c.map((v) => v * 1.3 + 0.012), 0.72); break;
            case 'dust': F.emit(4, x, y, z, vx, vy, vz, life * 1.4, s, s * (1 + (p.grow || 1.4) * 1.3), drag, 0, 0, rand(-0.8, 0.8), F.fx.dustColor, 0.34); break;
            case 'fire': case 'explosion': F.emit(0, x, y, z, vx, vy, Math.max(12, vz), Math.max(0.35, life), s, s * 1.5, drag, 0, 1.9, rand(-1, 1), c[1] > c[0] ? GREENFIRE : FIREC); break;
            case 'flash': case 'muzzle': F.emit(3, x, y, z, 0, 0, 0, life, s * 1.5, s, 0, 0, 2.4, 0, c); F.flash(x, y, z + 8, s * 9, c, 1.4, life * 1.4); break;
            case 'light': F.flash(x, y, 24, s * 2.4, c, 2, life); break;
            case 'shockwave': F.emit(5, x, y, 1, 0, 0, 0, life, 4, p.maxR || 30, 0, 0, 0.9, 0, c); break;
            case 'spark': F.emit(2, x, y, z, vx, vy, vz, life, Math.max(0.8, s * 0.8), 0.3, 0.6, Math.max(120, g), 4, 0, c); break;
            case 'debris': F.emit(6, x, y, z, vx, vy, vz, life, s, s * 0.8, 0.6, Math.max(200, g), 0.2, 0, c); break;
            default: F.emit(10, x, y, z, vx, vy, vz, Math.min(life, 1.2), s, s * 0.7, 0.4, Math.max(200, g), 0, 0, c, 0.95);
        }
    }

    // Lasting marks: craters and burns go into the ground relief.
    // Returns true when nothing is left for the 2D decal list.
    function decal(d) {
        if (!isOn() || (d.type !== 'crater' && d.type !== 'scorch')) return false;
        if (d.type === 'scorch') return false;                 // rubble is still drawn; collapse() burnt the ground
        if (seen(d.x, d.y) && d.size < 12) F.decal(0, wx(d.x), wx(d.y), d.size * 1.3, rand(0, 6.28), 1, 0.45);
        return true;                                           // bigger ones come with explosion()
    }

    return {
        MT, init, resize, layerScale, build, step, drawLoading, begin, camera, overlay, finish, drawProps, drawWall, oilSpent, projectile, artilleryMark,
        explosion, collapse, oilIgnite, impact, blood, muzzle, tracks, decal, sink, loadProps,
        reset() { if (isOn()) { ready = false; jobs = null; walls = []; props = []; F.reset(); game.particles = sink(); } },
        skip: () => isOn() && F.skip(), get on() { return isOn(); }, get loading() { return isOn() && !!jobs; }, get ready() { return isOn() && ready; }, get walls() { return walls; }, get forge() { return F; }, get hour() { return hour; }
    };
})();
