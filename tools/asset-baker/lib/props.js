// ============================================
// DUSTLINE props: side-view set pieces for the minigames and field pieces for
// the battles. Sizes are game units; the origin of each model is the anchor
// the game places it by. Collision data in dustline/07-minigames.js relies on
// the deck heights given here.
// ============================================
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { renderProp, mat } from './props-render.js';

const rngOf = (a) => () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };

// ---- small modelling kit ----
class Kit {
    constructor() { this.g = new THREE.Group(); }
    add(geo, m, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
        const o = new THREE.Mesh(geo, m); o.position.set(x, y, z); o.rotation.set(rx, ry, rz); o.castShadow = o.receiveShadow = true; this.g.add(o); return o;
    }
    // box by centre x, bottom y, centre z
    box(m, x, y, z, w, h, d, b = 0.8, rz = 0) { return this.add(new RoundedBoxGeometry(w, h, d, 3, Math.min(b, w / 2.01, h / 2.01, d / 2.01)), m, x, y + h / 2, z, 0, 0, rz); }
    cyl(m, x, y, z, r, len, axis = 'x', r2 = r, seg = 40) { const g = new THREE.CylinderGeometry(r2, r, len, seg); return this.add(g, m, x, y, z, axis === 'z' ? Math.PI / 2 : 0, 0, axis === 'x' ? -Math.PI / 2 : 0); }
    ring(m, x, y, z, r, t, axis = 'x', arc = Math.PI * 2, rz = 0) { return this.add(new THREE.TorusGeometry(r, t, 10, 48, arc), m, x, y, z, axis === 'y' ? Math.PI / 2 : 0, axis === 'x' ? Math.PI / 2 : 0, rz); }
    tube(m, pts, r, seg = 40) { return this.add(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)), false, 'catmullrom', 0.12), seg, r, 10), m); }
    beam(m, a, b, t) { const A = new THREE.Vector3(...a), B = new THREE.Vector3(...b), L = A.distanceTo(B), o = this.add(new THREE.BoxGeometry(t, L, t), m); o.position.copy(A).lerp(B, 0.5); o.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), B.sub(A).normalize()); return o; }
    prism(m, pts, d, x = 0, y = 0, z = 0, bevel = 0.8) {   // side profile extruded along z, centred
        const s = new THREE.Shape(); pts.forEach((p, i) => i ? s.lineTo(...p) : s.moveTo(...p)); s.closePath();
        const g = new THREE.ExtrudeGeometry(s, { depth: d - bevel * 2, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * 0.8, bevelSegments: 2, steps: 1 });
        return this.add(g, m, x, y, z - d / 2 + bevel);
    }
    bolts(m, list, r = 0.8, d = 0.7) { for (const [x, y, z] of list) this.add(new THREE.CylinderGeometry(r * 0.85, r, d, 6), m, x, y, z, Math.PI / 2); }
    // printed plate or decal
    decal(w, h, draw, x, y, z, o = {}) {
        const c = document.createElement('canvas'); c.width = Math.round(w * 8); c.height = Math.round(h * 8);
        const g = c.getContext('2d'); g.scale(8, 8); draw(g, w, h);
        // worn print: scratch holes into the paint
        g.globalCompositeOperation = 'destination-out'; const r = rngOf((x * 97 + w * 13) | 0);
        for (let i = 0; i < w * h * 0.25; i++) { g.globalAlpha = 0.25 + r() * 0.6; g.fillRect(r() * w, r() * h, 0.2 + r() * 1.3, 0.15 + r() * 0.5); }
        const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
        const m = new THREE.MeshStandardMaterial({ map: t, transparent: true, roughness: 0.85, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2 });
        if (o.curve) {   // wrapped on a horizontal cylinder of radius o.curve
            const R = o.curve, th = h / R, geo = new THREE.CylinderGeometry(R, R, w, 48, 1, true, 0, th);
            const uv = geo.attributes.uv, pos = geo.attributes.position;
            for (let i = 0; i < uv.count; i++) { const a = uv.getX(i) * th - th / 2 + (o.tilt || 0), px = uv.getY(i); pos.setXYZ(i, (px - 0.5) * w, Math.sin(a) * R, Math.cos(a) * R); uv.setXY(i, px, uv.getX(i)); }
            geo.computeVertexNormals(); m.side = THREE.DoubleSide;
            const e = this.add(geo, m, x, y, z); e.castShadow = false; return e;
        }
        const e = this.add(new THREE.PlaneGeometry(w, h), m, x, y, z); e.castShadow = false; return e;
    }
}
const FONT = '700 {}px "Barlow Condensed"';
const text = (s, px, col) => (g, w, h) => { g.fillStyle = col; g.font = FONT.replace('{}', px); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(s, w / 2, h / 2 + px * 0.05); };
const hazard = (g, w, h) => { g.fillStyle = '#d8a01e'; g.fillRect(0, 0, w, h); g.fillStyle = '#16120f'; for (let x = -h; x < w + h; x += h * 1.0) { g.beginPath(); g.moveTo(x, h); g.lineTo(x + h * 0.5, h); g.lineTo(x + h * 1.5, 0); g.lineTo(x + h, 0); g.fill(); } };

// ---- materials ----
const M = {
    chassis: () => mat({ c: '#2b2725', c2: '#3a322d', metal: 0.5, rough: 0.6, rust: 0.42, dirt: 0.8, dirtH: 40 }),
    steel: (seed = 0) => mat({ c: '#8d8a84', c2: '#75706a', metal: 0.75, rough: 0.42, rust: 0.34, streak: 0.4, dirt: 0.55, dirtH: 60, seed }),
    dark: () => mat({ c: '#33302e', c2: '#25211f', metal: 0.6, rough: 0.5, rust: 0.3, dirt: 0.4, dirtH: 30 }),
    paint: (c, c2, seed = 0, o = {}) => mat({ c, c2, metal: 0.25, rough: 0.5, rust: 0.42, streak: 0.4, dirt: 0.7, dirtH: 70, seed, ...o }),
    grate: () => mat({ c: '#4b4743', c2: '#5d564f', metal: 0.7, rough: 0.5, rust: 0.4, dirt: 0 }),
    rubber: () => mat({ c: '#1b1918', c2: '#23201e', rough: 0.95, dirt: 0.3, dirtH: 24, dirtC: '#5a4636' }),
    concrete: (seed = 0, o = {}) => mat({ c: '#7f7c78', c2: '#625e59', rough: 0.95, bump: 0.28, streak: 0.5, dirt: 0.75, dirtH: 70, seed, grain: 0.24, rustC: '#5c4a3a', rust: 0.16, ...o }),
    rebar: () => mat({ c: '#6a3b20', metal: 0.4, rough: 0.8, dirt: 0 }),
    bag: (seed = 0) => mat({ c: '#a08457', c2: '#7f6743', rough: 1, bump: 0.25, dirt: 0.5, dirtH: 22, seed, grain: 0.3 }),
    glass: () => mat({ c: '#201a18', metal: 0.2, rough: 0.12, dirt: 0.2, dirtH: 200, grain: 0.02, bump: 0.02 }),
    lamp: (c = '#ffb45a', i = 5) => mat({ c: '#ffd9a0', emissive: c, glow: i * 0.45, dirt: 0, grain: 0 })
};

// ---- trailers: deck height h, walkable from x = 0 to w, front side at +z ----
function underframe(k, w, axles) {
    const m = M.chassis(), z = 17;
    for (const s of [-1, 1]) { k.box(m, w / 2, 27, s * z, w, 7, 4, 0.6); k.box(m, w / 2, 33.2, s * z, w, 1.4, 7, 0.4); }
    for (let x = 12; x < w; x += 24) k.box(m, x, 27, 0, 3, 5, 34, 0.4);
    for (const x of axles) { k.cyl(m, x, 15, 0, 2.6, 40, 'z'); for (const s of [-1, 1]) { k.box(m, x, 21, s * 15, 26, 3, 5, 0.8); k.beam(m, [x - 11, 22, s * 15], [x - 13, 30, s * 15], 2); k.beam(m, [x + 11, 22, s * 15], [x + 13, 30, s * 15], 2); } }
    // air tanks, landing gear, tail lamps, mud flaps
    const mid = w * 0.5; k.cyl(M.steel(4), mid, 20, 14, 5, 30, 'x'); k.cyl(M.steel(5), mid, 20, 2, 5, 30, 'x');
    k.box(m, mid + 34, 8, 14, 3.4, 20, 3.4, 0.4); k.box(m, mid + 34, 6, 14, 9, 2, 8, 0.4);
    k.box(M.lamp('#ff3a20', 4), 1.4, 29, 15, 1.4, 3.4, 5, 0.3);
    k.box(M.rubber(), Math.max(4, axles[0] - 21), 8, 16, 1.2, 18, 11, 0.3);
    // drawbar to the next trailer
    k.beam(m, [w, 29, 0], [w + 46, 26, 0], 4.5); k.ring(M.steel(), w + 48, 26, 0, 4, 1.4, 'y');
}
function walkway(k, w, h, d = 28) {
    const g = M.grate(), m = M.chassis();
    k.box(m, w / 2, h - 5, d / 2, w, 5, 1.8, 0.3); k.box(m, w / 2, h - 5, -d / 2, w, 5, 1.8, 0.3);
    for (let x = 1; x < w; x += 3.4) k.box(g, x, h - 2.2, 0, 1.5, 1.8, d, 0.2);
    for (const z of [-d / 4, 0, d / 4]) k.box(g, w / 2, h - 2.6, z, w, 1.6, 1, 0.2);
    k.decal(26, 3.4, hazard, 13, h - 2.6, d / 2 + 1.1); k.decal(26, 3.4, hazard, w - 13, h - 2.6, d / 2 + 1.1);
}
function ladder(k, x, y0, y1, z, wd = 11) { const m = M.steel(7); for (const s of [-1, 1]) k.cyl(m, x + s * wd / 2, (y0 + y1) / 2, z, 0.8, y1 - y0, 'y'); for (let y = y0 + 3; y < y1; y += 6) k.cyl(m, x, y, z, 0.6, wd, 'x'); }
function tankShell(k, m, x0, x1, cy, R, ribs) {
    const L = x1 - x0; k.cyl(m, (x0 + x1) / 2, cy, 0, R, L, 'x', R, 72);
    for (const [x, s] of [[x0, -1], [x1, 1]]) { const d = k.add(new THREE.SphereGeometry(R, 56, 28, 0, Math.PI * 2, 0, Math.PI / 2), m, x, cy, 0, 0, 0, -s * Math.PI / 2); d.scale.set(1, 0.42, 1); k.ring(M.steel(2), x, cy, 0, R + 0.2, 1.1, 'x'); }
    for (let i = 1; i <= ribs; i++) { const x = x0 + L * i / (ribs + 1); k.ring(M.steel(3), x, cy, 0, R + 0.4, 1.3, 'x'); }
}
const PROPS = {};
PROPS.tankerA = () => {      // one long crude tank
    const k = new Kit(), w = 320, h = 108; underframe(k, w, [42, 84, 268]);
    const R = 31, cy = 66; tankShell(k, M.paint('#8f8579', '#a59a8a', 1, { metal: 0.6, rough: 0.36, rust: 0.4 }), 22, w - 22, cy, R, 4);
    for (const x of [50, 118, 202, 270]) { k.box(M.chassis(), x, 32, 0, 8, 12, 46, 1); k.box(M.chassis(), x, 92, 0, 5, 14, 20, 0.6); }
    k.decal(86, 26, text('CRUDE', 21, '#e9e0d0'), 160, cy, 0, { curve: R + 0.5 });
    k.decal(236, 5, (g, W, H) => { g.fillStyle = '#c9561e'; g.fillRect(0, 0, W, H); }, 160, cy, 0, { curve: R + 0.4, tilt: -0.72 });
    // manholes, vent pipe, valve gear
    for (const x of [96, 224]) { k.cyl(M.steel(8), x, 97, 8, 9, 8, 'y'); k.ring(M.steel(9), x, 101, 8, 7, 1, 'y'); }
    k.tube(M.steel(6), [[34, 42, 24], [34, 36, 31], [150, 36, 31], [286, 36, 31], [286, 46, 25]], 2.2, 90);
    for (const x of [70, 150, 240]) { k.cyl(M.paint('#a8341c', '#8a2a18', 3), x, 36, 34.5, 4.4, 2, 'z'); k.cyl(M.steel(), x, 36, 32, 1.4, 7, 'z'); }
    walkway(k, w, h); ladder(k, 28, 34, h - 3, 27);
    return { k, x0: -26, x1: w + 56, y0: -14, y1: h + 12, w, h, axles: [42, 84, 268], opt: { shadow: false } };
};
PROPS.tankerB = () => {      // two armoured cells behind plate
    const k = new Kit(), w = 290, h = 106; underframe(k, w, [40, 80, 246]);
    const R = 29, cy = 64; for (const [a, b, s] of [[20, 128, 2], [160, 270, 5]]) tankShell(k, M.paint('#6e4a34', '#85604a', s, { rust: 0.62 }), a, b, cy, R, 1);
    // bolted armour with cut-outs
    const pl = (x, y, ww, hh, seed, rz = 0) => { k.box(M.paint('#5f5a50', '#4a463f', seed, { rust: 0.5 }), x, y, 33, ww, hh, 2.4, 0.5, rz); const b = []; for (const sx of [-1, 1]) for (const sy of [0.12, 0.5, 0.88]) b.push([x + sx * (ww / 2 - 3), y + hh * sy, 34.6]); k.bolts(M.steel(), b, 1); };
    pl(48, 36, 60, 36, 3); pl(112, 34, 46, 46, 4, 0.012); pl(186, 35, 50, 40, 6, -0.014); pl(240, 38, 48, 33, 7);
    for (const x of [22, 80, 144, 212, 266]) k.box(M.chassis(), x, 34, 28, 4, 66, 4, 0.5);
    k.decal(34, 22, (g, W, H) => { text('09', 25, '#e6b13a')(g, W, H); }, 112, 58, 34.6);
    k.decal(44, 6, hazard, 186, 39, 34.6);
    for (const x of [74, 214]) { k.cyl(M.steel(8), x, 95, 4, 8, 7, 'y'); }
    walkway(k, w, h); ladder(k, 146, 34, h - 3, 31);
    return { k, x0: -26, x1: w + 56, y0: -14, y1: h + 12, w, h, axles: [40, 80, 246], opt: { shadow: false } };
};
PROPS.tankerC = () => {      // stake bed: pipe sections and drums under a catwalk
    const k = new Kit(), w = 270, h = 104; underframe(k, w, [38, 78, 228]);
    k.box(M.chassis(), w / 2, 34, 0, w, 4, 58, 0.6);
    for (let x = 6; x <= w; x += 43) { k.box(M.chassis(), x, 36, 28, 4.4, h - 40, 4.4, 0.5); k.box(M.chassis(), x, 36, -28, 4.4, h - 40, 4.4, 0.5); k.box(M.chassis(), x, h - 9, 0, 4, 4, 56, 0.5); }
    const cols = ['#7e7a73', '#8c6a50', '#6b6f6c'];
    [[-14, 48], [6, 48], [25, 48], [-4, 65], [15.5, 65], [6, 82]].forEach(([z, y], i) => { const len = 164 - (i % 3) * 7; k.cyl(mat({ c: cols[i % 3], c2: '#5a4638', metal: 0.55, rough: 0.5, rust: 0.55, streak: 0.2, dirt: 0.3, dirtH: 60, seed: i }), 12 + len / 2 + (i % 2) * 5, y, z, 9.6, len, 'x', 9.6, 40); });
    for (const x of [50, 138]) k.ring(M.rubber(), x, 62, 4, 30, 0.9, 'x');
    for (let i = 0; i < 3; i++) { const x = 199 + i * 22; k.cyl(M.paint(['#a84a20', '#3f5a52', '#a84a20'][i], '#7c3518', i), x, 53, 14, 9.6, 30, 'y'); for (const y of [44, 53, 62]) k.ring(M.steel(), x, y, 14, 9.8, 0.7, 'y'); }
    k.box(M.paint('#54604a', '#465040', 4), 221, 69, 6, 58, 20, 36, 1.2); k.decal(20, 11, text('XF', 11, '#d9cfb4'), 206, 79, 24.3);
    k.decal(52, 5, hazard, 30, 36.2, 29.3); k.decal(52, 5, hazard, w - 30, 36.2, 29.3);
    walkway(k, w, h);
    return { k, x0: -26, x1: w + 56, y0: -14, y1: h + 12, w, h, axles: [38, 78, 228], opt: { shadow: false } };
};
PROPS.cab = () => {          // the war rig at the head of the convoy
    const k = new Kit(), h = 150, body = M.paint('#5a2f25', '#6d3a2b', 2, { rust: 0.34, rough: 0.38 }), arm = M.paint('#57524a', '#46413a', 5, { rust: 0.5 }), ch = M.chassis();
    for (const s of [-1, 1]) k.box(ch, 170, 26, s * 16, 330, 8, 5, 0.6);
    // armoured gun box behind the cab
    k.box(arm, 78, 40, 0, 156, h - 45, 58, 2.5);
    for (const x of [28, 78, 128]) { k.box(M.paint('#645e54', '#524d45', x, { rust: 0.55 }), x, 50, 30.2, 44, 62, 2.6, 0.6); const b = []; for (const sx of [-18, 0, 18]) for (const y of [54, 108]) b.push([x + sx, y, 32]); k.bolts(M.steel(), b, 1.1); k.box(M.glass(), x, 92, 31.6, 24, 5, 1.6, 0.4); }
    k.box(ch, 78, h - 6, 0, 162, 6, 62, 0.8); for (let x = 2; x < 156; x += 3.6) k.box(M.grate(), x, h - 1, 0, 1.6, 1.4, 56, 0.2);
    k.decal(150, 5, hazard, 78, h - 3, 31.3);
    k.decal(44, 26, text('XF-7', 24, '#e8dcc4'), 78, 68, 31.8);
    ladder(k, 7, 34, h - 2, 33);
    // cab
    k.prism(body, [[160, 34], [236, 34], [236, 88], [222, 132], [164, 136], [160, 130]], 56, 0, 0, 0, 2.4);
    k.prism(M.glass(), [[196, 92], [229, 92], [218, 126], [196, 127]], 57.4, 0, 0, 0, 0.4);
    k.box(body, 194, 90, 28.4, 2.6, 40, 2, 0.4); k.box(M.steel(3), 180, 80, 29.6, 10, 2, 2, 0.6);
    for (const y of [94, 104, 114]) k.box(arm, 212, y, 29.4, 38, 3, 1.6, 0.3);
    k.box(ch, 192, 26, 24, 60, 7, 14, 1);
    k.box(arm, 190, 136, 0, 44, 3, 60, 0.8); for (const z of [-20, -7, 7, 20]) k.cyl(M.lamp('#ffb45a', 7), 213, 138, z, 4, 5, 'x');
    // bonnet, grille, bull bar
    k.prism(body, [[236, 44], [306, 44], [310, 74], [304, 84], [236, 92]], 46, 0, 0, 0, 3);
    for (let i = 0; i < 6; i++) k.box(ch, 250 + i * 8, 58, 23, 3, 18, 1.4, 0.4, 0.16);
    for (let y = 48; y < 80; y += 5) k.box(M.steel(2), 311, y, 0, 3, 2.4, 38, 0.5);
    k.prism(body, [[246, 34], [252, 48], [262, 54], [292, 54], [302, 48], [308, 34], [300, 34], [294, 43], [262, 43], [256, 34]], 62, 0, 0, 0, 1.4);
    for (const y of [28, 44, 60, 76]) k.cyl(ch, 322, y, 0, 2.6, 62, 'z'); for (const z of [-28, 28, -10, 10]) k.cyl(ch, 322, 52, z, 2.6, 52, 'y');
    for (const z of [-22, 22]) { k.beam(ch, [306, 32, z], [322, 30, z], 4); k.cyl(M.lamp('#ffd9a0', 8), 313, 66, z, 5.6, 4, 'x'); k.ring(M.steel(), 315, 66, z, 6, 1.2, 'x'); }
    // stacks, tank, air horn
    for (const z of [-26, 26]) { k.cyl(M.steel(6), 162, 128, z, 4.4, 92, 'y'); k.cyl(ch, 162, 112, z, 5.6, 40, 'y'); k.add(new THREE.CylinderGeometry(4.6, 4.4, 10, 28, 1, true), M.dark(), 160.4, 178, z, 0, 0, 0.35); }
    k.cyl(M.steel(1), 216, 24, 22, 10, 42, 'x'); for (const x of [202, 230]) k.ring(ch, x, 24, 22, 10.3, 1.1, 'x');
    // roof gun
    k.cyl(arm, 60, h + 4, 0, 13, 8, 'y'); k.box(arm, 58, h + 6, 0, 18, 11, 16, 2); k.cyl(M.dark(), 28, h + 13, 0, 1.9, 48, 'x'); k.box(arm, 46, h + 5, 0, 2.4, 17, 28, 0.6);
    k.box(M.lamp('#ff3a20', 4), 1, 36, 20, 1.4, 5, 8, 0.4);
    return { k, x0: -20, x1: 344, y0: -14, y1: 196, w: 260, h, axles: [40, 82, 124, 277], opt: { shadow: false } };
};
PROPS.wheel = () => {
    const k = new Kit(), rub = M.rubber();
    k.cyl(rub, 0, 0, 0, 15.6, 11, 'z', 15.6, 64); k.ring(rub, 0, 0, 4.4, 14, 1.8, 'z');
    for (let i = 0; i < 26; i++) { const a = i / 26 * Math.PI * 2; k.add(new THREE.BoxGeometry(2, 1.5, 11.5), rub, Math.cos(a) * 15.6, Math.sin(a) * 15.6, 0, 0, 0, a + Math.PI / 2); }
    k.cyl(M.dark(), 0, 0, 5.4, 9.6, 1.4, 'z'); k.ring(M.steel(1), 0, 0, 6, 9.2, 1, 'z'); k.cyl(M.steel(2), 0, 0, 6.4, 3.6, 3, 'z', 2.8);
    for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; k.add(new THREE.CylinderGeometry(0.9, 0.9, 1.4, 6), M.steel(), Math.cos(a) * 6.4, Math.sin(a) * 6.4, 6.6, Math.PI / 2); }
    for (let i = 0; i < 4; i++) { const a = i / 4 * Math.PI * 2 + 0.4; k.cyl(M.rubber(), Math.cos(a) * 7.4, Math.sin(a) * 7.4, 6.2, 1.5, 0.6, 'z'); }
    return { k, x0: -18, x1: 18, y0: -18, y1: 18, opt: { elev: 0, shadow: false, sun: 0.35, env: 0.9 } };
};
// overhead gantry seen end-on: the lattice mast stands behind the road, the beam reaches over it
PROPS.gantryMast = () => {
    const k = new Kit(), m = M.steel(3), z = -30, H = 420;
    for (const [x, zz] of [[-11, -9], [11, -9], [-11, 9], [11, 9]]) k.box(m, x, 0, z + zz, 3.4, H, 3.4, 0.4);
    for (let y = 6, i = 0; y < H - 22; y += 22, i++) { const s = i % 2 ? 1 : -1; k.beam(m, [-11 * s, y, z + 9], [11 * s, y + 22, z + 9], 1.9); k.beam(m, [11 * s, y, z - 9], [-11 * s, y + 22, z - 9], 1.9); k.box(m, 0, y, z + 9, 22, 1.8, 1.8, 0.2); }
    k.box(M.concrete(4), 0, 0, z, 44, 14, 34, 2.5);
    return { k, x0: -28, x1: 28, y0: -8, y1: H, opt: { ext: 420, samples: 36 } };
};
PROPS.gantryBeam = () => {   // underside at y = 0
    const k = new Kit(), m = M.steel(2);
    k.box(M.paint('#8a7f6c', '#6f6556', 3), 0, 0, 0, 40, 38, 60, 1.6);
    k.decal(38, 13, hazard, 0, 7.2, 30.4); k.decal(36, 18, text('3.4 M', 15, '#efe6d2'), 0, 26, 30.4);
    for (const x of [-14, 14]) { k.box(m, x, 38, 0, 4, 40, 4, 0.5); k.beam(m, [x, 38, 0], [-x, 78, 0], 2); }
    k.box(m, 0, 78, 0, 46, 5, 60, 0.8);
    for (const x of [-15, 15]) k.cyl(M.lamp('#ff5a28', 7), x, 42, 24, 3.6, 5, 'y');
    k.bolts(m, [[-17, 34, 30.6], [17, 34, 30.6], [-17, 16, 30.6], [17, 16, 30.6]], 1.2);
    return { k, x0: -30, x1: 30, y0: -4, y1: 92, opt: { shadow: false, cy: 30, ext: 120 } };
};
PROPS.drum = () => {
    const k = new Kit(), m = M.paint('#8e3a1c', '#7a3018', 2, { dirtH: 14, dirt: 0.6, rust: 0.36 });
    k.cyl(m, 0, 13, 0, 9.4, 25.4, 'y', 9.4, 56); for (const y of [0.9, 8.6, 17.2, 25.2]) k.ring(M.steel(1), 0, y, 0, 9.5, 0.8, 'y');
    k.cyl(M.dark(), 4, 26, 2, 1.5, 1, 'y'); k.decal(13, 9, text('OIL', 9, '#f1dfc0'), 0, 13, 0, { curve: 9.6 }).rotation.set(0, 0, 0);
    return { k, x0: -26, x1: 26, y0: -10, y1: 34 };
};
PROPS.nest = () => {         // sandbags with a shielded MG, faces left
    const k = new Kit(), r = rngOf(5);
    for (let row = 0; row < 4; row++) for (let i = 0; i < 4 - (row > 2 ? 1 : 0); i++) for (const z of [11, -2]) {
        const g = new THREE.SphereGeometry(1, 26, 18), p = g.attributes.position;   // squashed superellipsoid
        for (let v = 0; v < p.count; v++) { const f = (a, e) => Math.sign(a) * Math.pow(Math.abs(a), e); p.setXYZ(v, f(p.getX(v), 0.62), f(p.getY(v), 0.7), f(p.getZ(v), 0.7)); }
        g.computeVertexNormals();
        const b = k.add(g, M.bag(row * 4 + i), -20 + i * 14.6 + (row % 2) * 7 + r() * 2 - 1, 4 + row * 6.9, z + r() * 2, r() * 0.12 - 0.06, r() * 0.24 - 0.12, r() * 0.14 - 0.07); b.scale.set(8.4, 4.1, 6.4);
    }
    k.box(M.paint('#4d4a40', '#3f3c34', 2), -12, 27, 5, 2.4, 17, 24, 0.5, 0.14); k.cyl(M.dark(), -26, 34, 5, 1.7, 34, 'x'); k.cyl(M.dark(), -40, 34, 5, 2.3, 7, 'x'); k.box(M.dark(), -4, 31, 5, 15, 7, 6, 0.8); k.box(M.paint('#59604a', '#4c523f', 1), -3, 25, 13, 9, 8, 7, 0.6);
    return { k, x0: -56, x1: 50, y0: -12, y1: 58 };
};
// cast concrete block with chipped arris, tie holes, stencil and rebar
const block = (w, h, seed, label) => () => {
    const k = new Kit(), r = rngOf(seed * 131), D = 50;
    const n = Math.round(w / 40); for (let i = 0; i < n; i++) k.box(M.concrete(seed + i), (i + 0.5) * w / n, 0, 0, w / n - 0.7, h, D, 1.8);
    k.box(M.concrete(seed + 9), w / 2, h - 7, 0, w, 7, D + 5, 1.6);
    for (let i = 0; i < n; i++) for (const y of [h * 0.28, h * 0.62]) for (const s of [-1, 1]) k.cyl(M.dark(), (i + 0.5) * w / n + s * w / n * 0.27, y, D / 2, 1.2, 0.8, 'z');
    for (let i = 0; i < 4; i++) { const x = 8 + r() * (w - 16), y = h * (0.2 + r() * 0.5); k.tube(M.rebar(), [[x, y, D / 2 - 1], [x + 1, y + 1, D / 2 + 4], [x + 3 + r() * 6, y + 4, D / 2 + 6]], 0.7, 10); }
    if (label) k.decal(34, 20, text(label, 22, '#d8cbb0'), w * 0.5, h * 0.42, D / 2 + 0.7);
    k.decal(w * 0.98, 3.4, hazard, w / 2, h - 3.6, D / 2 + 3.2);
    for (let i = 0; i < 9; i++) { const s = 1.5 + r() * 4; k.add(boulder(s, 300 + seed * 9 + i, 0.7, 0.75), M.concrete(i, { dirtH: 6 }), -4 + r() * (w + 8), s * 0.5, D / 2 + 6 + r() * 9, r(), r(), r()); }
    return { k, x0: -30, x1: w + 34, y0: -14, y1: h + 10, w, h };
};
PROPS.blockA = block(160, 70, 3, 'A1'); PROPS.blockB = block(120, 70, 7, 'MG'); PROPS.blockC = block(140, 60, 11, 'B4');
// steel gangway: walkable top at y = 0, trestle legs down to the ground behind it
const deck = (w, drop, seed, legs) => () => {
    const k = new Kit(), m = mat({ c: '#5b554f', c2: '#48433e', metal: 0.5, rough: 0.55, rust: 0.34, dirt: 0, seed }), p = M.paint('#6b6257', '#57504a', seed, { dirt: 0 });
    for (const z of [-19, 19]) { k.box(p, w / 2, -22, z, w, 19, 2.4, 0.5); k.box(p, w / 2, -22.4, z, w, 2.2, 7, 0.4); k.box(p, w / 2, -4, z, w, 2.2, 7, 0.4); for (let x = 14; x < w; x += 28) k.box(p, x, -20, z, 1.6, 16, 6, 0.3); }
    for (let x = 1.4; x < w; x += 3.6) k.box(M.grate(), x, -1.9, 0, 1.6, 1.8, 40, 0.2);
    k.decal(30, 5, hazard, 16, -12, 20.7); k.decal(30, 5, hazard, w - 16, -12, 20.7);
    for (const x of legs) { for (const s of [-1, 1]) k.box(m, x + s * 9, -drop, -12, 3.6, drop - 20, 3.6, 0.4); for (let y = -drop + 5; y < -44; y += 24) { k.beam(m, [x - 9, y, -12], [x + 9, y + 22, -12], 1.7); k.beam(m, [x + 9, y, -12], [x - 9, y + 22, -12], 1.7); } k.box(M.concrete(seed, { dirt: 0.25 }), x, -drop, -12, 32, 6, 22, 1.4); }
    k.tube(M.dark(), [[6, -24, 17], [w * 0.3, -30, 17], [w * 0.6, -25, 17], [w - 6, -28, 17]], 1, 40);
    k.cyl(M.lamp('#ffb45a', 7), w / 2, -26, 8, 3.4, 5, 'y');
    return { k, x0: -26, x1: w + 26, y0: -drop - 12, y1: 10, w, h: 22, opt: { floorY: -drop, cy: -drop / 2 } };
};
PROPS.deckA = deck(220, 110, 2, [30, 190]); PROPS.deckB = deck(260, 140, 5, [130]); PROPS.deckC = deck(180, 130, 8, [28, 152]);
PROPS.pillar = () => {
    const k = new Kit(); k.box(M.concrete(6), 13, 0, 0, 26, 118, 30, 2.4); k.box(M.concrete(7), 13, 0, 0, 34, 12, 38, 2); k.box(M.concrete(8), 13, 108, 0, 34, 10, 38, 2);
    k.decal(24, 14, hazard, 13, 32, 15.6); k.tube(M.dark(), [[4, 108, 17], [4, 60, 17], [6, 12, 20]], 1.2, 20);
    return { k, x0: -16, x1: 42, y0: -10, y1: 124 };
};
PROPS.core = () => {         // the bunker: x = 0 is the front corner, door 18..88 left of centre
    const k = new Kit(), D = 90, h = 220, W = 470, c = (s, o) => M.concrete(s, { dirtH: 90, ...o });
    k.prism(c(2), [[0, 0], [W, 0], [W, h], [34, h], [8, h - 26], [0, h - 60]], D, 0, 0, -8, 3);
    k.box(c(4), W / 2 + 14, h - 12, -8, W, 14, D + 10, 3);
    for (const y of [70, 128, 176]) k.box(M.dark(), W / 2, y, 37.4, W, 1.1, 0.8, 0.2);
    // buttresses
    for (const x of [124, 236, 348, 452]) k.prism(c(x), [[0, 0], [0, h - 40], [8, h - 40], [8, 0]].map(([a, b]) => [a, b]), 26, x, 0, 46, 1.6);
    // door recess: frame, blast door in two leaves, wheels, lamps
    const X = 35;   // door centre
    k.box(M.dark(), X, 0, 36, 78, 126, 6, 1); k.box(c(8), X - 41, 0, 42, 11, 134, 16, 2); k.box(c(9), X + 41, 0, 42, 11, 134, 16, 2); k.box(c(10), X, 124, 42, 96, 14, 18, 2);
    for (const s of [-1, 1]) { k.box(M.paint('#5d564c', '#4a443c', s + 4, { rust: 0.5 }), X + s * 17.4, 1, 41, 33.6, 121, 5, 1); for (const y of [14, 44, 74, 104]) k.box(M.steel(y), X + s * 17.4, y, 44, 29, 5, 2.4, 0.6); k.ring(M.steel(2), X + s * 15, 66, 47, 7.4, 1.2, 'z'); k.cyl(M.steel(2), X + s * 15, 66, 46, 2.4, 4, 'z'); for (let i = 0; i < 3; i++) { const a = i * 2.094; k.beam(M.steel(2), [X + s * 15, 66, 47], [X + s * 15 + Math.cos(a) * 7, 66 + Math.sin(a) * 7, 47], 1.2); } }
    k.decal(92, 9, hazard, X, 131, 51.4); k.decal(64, 6, hazard, X, 5, 44);
    for (const x of [X - 41, X + 41]) k.cyl(M.lamp('#ff4a28', 8), x, 138, 44, 4, 7, 'y');
    // firing slits, vents, cable runs, big stencil
    for (const x of [172, 284, 396]) { k.box(M.dark(), x, 138, 37, 56, 15, 4, 1); k.box(M.lamp('#ff9a4a', 2.2), x, 142, 38.5, 48, 6, 1, 0.3); k.box(c(x), x, 153, 42, 64, 6, 14, 1.6); }
    for (const x of [178, 402]) { k.box(M.dark(), x, 24, 37.6, 44, 34, 3, 1); for (let y = 27; y < 56; y += 5) k.box(M.steel(3), x, y, 39.4, 40, 2.2, 3, 0.4); }
    k.decal(86, 46, text('07', 58, '#cfc3aa'), 291, 90, 38);
    k.tube(M.dark(), [[104, 190, 39], [104, 120, 39], [104, 14, 41], [150, 8, 41], [420, 8, 41]], 1.8, 80); k.tube(M.dark(), [[110, 190, 39], [110, 110, 39], [110, 20, 41], [150, 14, 41], [330, 14, 41]], 1.4, 80);
    // roof: parapet rail, vents, radio mast
    for (let x = 50; x < W; x += 30) k.box(M.steel(1), x, h, 28, 1.8, 17, 1.8, 0.3); for (const y of [h + 9, h + 16]) k.cyl(M.steel(1), W / 2 + 20, y, 28, 0.8, W - 40, 'x');
    for (const x of [150, 200]) { k.cyl(M.steel(5), x, h + 12, 0, 9, 24, 'y'); k.cyl(M.steel(5), x, h + 26, 0, 13, 5, 'y', 8); }
    for (const [x, z] of [[256, -6], [268, -6], [262, 6]]) k.beam(M.steel(2), [x, h, z], [262, h + 92, 0], 1.7); for (let y = 10; y < 84; y += 10) { const q = 6 * (1 - y / 92); k.beam(M.steel(2), [262 - q, h + y, 0], [262 + q, h + y + 9, 0], 1); k.beam(M.steel(2), [262 + q, h + y, 0], [262 - q, h + y + 9, 0], 1); }
    k.cyl(M.steel(2), 262, h + 104, 0, 0.8, 30, 'y');
    const dish = k.add(new THREE.SphereGeometry(17, 36, 14, 0, Math.PI * 2, 0, 1), M.steel(4), 330, h + 24, 0, 0.5, 0, 1.0); dish.material.side = THREE.DoubleSide; k.box(M.steel(), 334, h, 0, 5, 26, 5, 0.6);
    return { k, x0: -40, x1: W, y0: -16, y1: h + 124, opt: { ext: 420, samples: 56 } };
};
// ---- battlefield pieces, seen from the battle camera ----
function boulder(R, seed, sy, flat) {
    const g = new THREE.IcosahedronGeometry(1, 40), p = g.attributes.position, r = rngOf(seed * 7919), v = new THREE.Vector3();
    // planes cutting the sphere give broken rock faces; noise roughens them
    const cuts = Array.from({ length: 15 }, () => { const a = r() * 6.283, y = r() * 1.5 - 0.35, q = Math.sqrt(Math.max(0, 1 - Math.min(1, y * y))); return [new THREE.Vector3(Math.cos(a) * q, y, Math.sin(a) * q).normalize(), 0.66 + r() * 0.26]; });
    cuts.push([new THREE.Vector3(0.05, 1, 0.08).normalize(), flat]);
    const o = r() * 90, n = (x, y, z) => { let s = 0, a = 0.5; for (let i = 0; i < 4; i++) { s += a * Math.sin(x * 2.1 + o + Math.sin(y * 2.7 + o * 1.3) * 1.4) * Math.sin(y * 2.3 + Math.sin(z * 2.9 + o) * 1.3) * Math.cos(z * 2.2 + Math.sin(x * 2.4) * 1.2); x *= 2.1; y *= 2.1; z *= 2.1; a *= 0.5; } return s; };
    for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i).normalize(); let d = 1;
        for (const [c, k] of cuts) { const q = v.dot(c); if (q > 0.01) d = Math.min(d, k / q); }
        const strata = Math.sin((v.y * d + n(v.x, v.y, v.z) * 0.12) * 21) * 0.012;
        d += n(v.x * 1.6, v.y * 1.6, v.z * 1.6) * 0.07 + strata; p.setXYZ(i, v.x * d * R, v.y * d * R * sy, v.z * d * R);
    }
    // the icosphere is not indexed: shade smooth by radius-neighbour normals from a merged copy
    g.computeVertexNormals(); return g;
}
for (let i = 0; i < 6; i++) PROPS['rock' + i] = () => {
    const k = new Kit(), r = rngOf(i * 71 + 3), m = (s) => mat({ c: '#7a6252', c2: '#645043', rough: 0.95, bump: 0.3, grain: 0.3, dirt: 0.8, dirtH: 14, dirtC: '#94694a', rust: 0.12, rustC: '#5b3a26', seed: s });
    const lay = [[[0, 0, 33, 0.78, 0.72]], [[-9, 2, 27, 0.95, 0.8], [17, 9, 17, 0.7, 0.75]], [[2, 0, 35, 0.52, 0.6]], [[10, -3, 26, 1.05, 0.85], [-16, 7, 20, 0.66, 0.7]], [[-12, 0, 24, 0.7, 0.8], [14, -2, 25, 0.85, 0.7], [4, 15, 12, 0.7, 0.8]], [[0, -2, 30, 1.0, 0.78], [-22, 10, 12, 0.8, 0.8]]][i];
    lay.forEach(([x, z, R, sy, fl], j) => k.add(boulder(R, i * 10 + j + 1, sy, fl), m(i * 3 + j), x, R * sy * 0.3, z, 0, r() * 6, 0));
    for (let j = 0; j < 12; j++) { const a = r() * 6.283, q = 30 + r() * 13, s = 1.2 + r() * r() * 5; k.add(boulder(s, 200 + i * 20 + j, 0.7, 0.8), m(j), Math.cos(a) * q, s * 0.2, Math.sin(a) * q * 0.9); }
    return { k, x0: -56, x1: 66, y0: -38, y1: 48, opt: { field: true, elev: 33, ext: 110, S: 4 } };
};
// a stretch of pipeline on trestles, tiles every 240 units
PROPS.pipeline = () => {
    const k = new Kit(), P = 240, m = M.steel(1);
    for (const [z, y, r, mm] of [[-5, 22, 7.6, M.paint('#8b6a50', '#75543e', 2, { metal: 0.5, rust: 0.55, dirt: 0.15 })], [11, 19, 5, M.steel(4)]]) { k.cyl(mm, P / 2, y, z, r, P * 3, 'x', r, 40); for (let i = -1; i < 5; i++) { k.cyl(M.dark(), i * 60 + 12, y, z, r + 1.8, 2, 'x'); k.cyl(M.dark(), i * 60 + 15, y, z, r + 1.8, 2, 'x'); } }
    for (let i = -1; i < 5; i++) { const x = i * 80 + 40; k.box(m, x, 0, -11, 3, 15, 3, 0.4); k.box(m, x, 0, 16, 3, 13, 3, 0.4); k.box(m, x, 12, 3, 4, 3, 36, 0.5); k.box(M.concrete(i + 2), x, 0, -11, 9, 4, 9, 1); k.box(M.concrete(i + 5), x, 0, 16, 9, 4, 9, 1); }
    k.cyl(M.paint('#a8341c', '#8a2a18', 3), 96, 37, -5, 6.4, 1.6, 'y'); k.cyl(m, 96, 32, -5, 1.4, 10, 'y'); k.box(M.dark(), 96, 15, -5, 14, 14, 18, 1.4);
    return { k, x0: 0, x1: P, y0: -18, y1: 46, opt: { field: true, elev: 33, ext: 260, tile: true } };
};
// steel deck bridge over the channel; ground plane is stretched to field coordinates
const bridge = (state) => () => {
    const k = new Kit(), L = 178, hw = 62, m = M.paint('#4a4541', '#37332f', 3, { dirt: 0.25, dirtH: 8, rust: 0.3 }), r = rngOf(state * 17 + 5);
    const gone = (x) => state === 2 && Math.abs(x) < 44 + r() * 12;
    for (const z of [-hw + 6, -20, 20, hw - 6]) { if (state < 2) k.box(M.chassis(), 0, -9, z, L, 8, 4, 0.5); else for (const s of [-1, 1]) k.box(M.chassis(), s * 66, -10, z, 46, 8, 4, 0.5, s * 0.1); }
    for (let x = -L / 2 + 5; x < L / 2; x += 10.4) {
        if (gone(x)) continue;
        const tilt = state === 2 ? Math.sign(x) * (0.05 + r() * 0.12) : state === 1 && r() < 0.3 ? r() * 0.1 - 0.05 : 0;
        if (state === 1 && Math.abs(x - 12) < 15) { k.box(m, x, 0 - 1, -34, 9.2, 3, 52, 0.7, tilt); k.box(m, x, -1, 43, 9.2, 3, 32, 0.7, tilt); } else k.box(m, x, -1 - Math.abs(tilt) * 24, 0, 9.2, 3, hw * 2 - 4, 0.7, tilt);
    }
    for (const z of [-hw, hw]) for (let x = -L / 2 + 4; x <= L / 2; x += 21.2) { if (gone(x)) continue; k.box(M.steel(2), x, 0, z, 2.6, 13, 2, 0.3, state === 2 ? Math.sign(x) * 0.2 : 0); }
    for (const z of [-hw, hw]) for (const y of [7, 12.5]) { if (state < 2) k.cyl(M.steel(3), 0, y, z, 1.05, L, 'x'); else for (const s of [-1, 1]) k.tube(M.steel(3), [[s * 89, y, z], [s * 62, y - 1, z], [s * 46, y - 9, z + 1.5]], 1.05, 16); }
    for (const s of [-1, 1]) { k.box(M.concrete(4), s * (L / 2 + 2), -12, 0, 16, 13, hw * 2 + 14, 1.6); for (const z of [-hw - 3, hw + 3]) { k.box(M.concrete(6), s * (L / 2), 0, z, 11, 14, 5, 1.2); k.box(M.lamp('#ff7a30', 5), s * (L / 2), 14, z, 3, 3, 1.4, 0.4); } }
    return { k, x0: -112, x1: 112, y0: -88, y1: 86, opt: { field: true, ground: true, elev: 33, ext: 190, shadow: state === 2 ? false : false } };
};
PROPS.bridge0 = bridge(0); PROPS.bridge1 = bridge(1); PROPS.bridge2 = bridge(2);

window.propNames = Object.keys(PROPS);
window.bakeProp = async (name, q = {}) => {
    await document.fonts.load('700 20px "Barlow Condensed"');
    const p = PROPS[name](), o = { ...(p.opt || {}), ...q }, S = q.S || o.S || 3;
    const cv = renderProp(p.k.g, { x0: p.x0, x1: p.x1, y0: p.y0, y1: p.y1, S }, o);
    return { png: cv.toDataURL('image/png'), meta: { S, x0: p.x0, y1: p.y1, w: p.x1 - p.x0, h: p.y1 - p.y0, ...(p.axles ? { axles: p.axles, len: p.w, top: p.h } : {}) } };
};
window.bakerReady = true;
