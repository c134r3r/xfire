// ============================================
// DUSTLINE prop renderer.
// Every pass renders the model with ONE shadowed light taken from an area
// sun or from the sky dome and with a sub-pixel camera offset; the passes are
// averaged in a float target. That gives soft shadows, sky occlusion and
// clean antialiasing without any post effects.
//   axes: x right, y up, z toward the viewer; orthographic camera tilted down
//   by `elev`. One world unit is one game unit on screen, on both axes for
//   the plane z = 0 ('side') or for the ground y = 0 ('field').
// ============================================
import * as THREE from 'three';

const SUN = new THREE.Vector3(-0.62, 0.72, 0.62).normalize();   // same side as the unit sprites: from the upper left
let renderer = null, envTex = null;

function getRenderer() {
    if (renderer) return renderer;
    renderer = new THREE.WebGLRenderer({ alpha: true, antialias: false, preserveDrawingBuffer: true });
    renderer.setPixelRatio(1);
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.setClearColor(0x000000, 0);
    // dusk environment, for reflections on metal
    const s = new THREE.Scene();
    const m = new THREE.ShaderMaterial({
        side: THREE.BackSide,
        vertexShader: 'varying vec3 d; void main(){ d = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.); }',
        fragmentShader: `varying vec3 d; void main(){ vec3 n = normalize(d); float h = n.y;
          vec3 c = mix(vec3(1.25,.62,.32), vec3(.34,.26,.36), smoothstep(-.02,.5,h));
          c = mix(c, vec3(.16,.15,.24), smoothstep(.45,1.,h));
          if (h < 0.) c = mix(vec3(.62,.36,.2), vec3(.16,.1,.07), smoothstep(0.,-.4,h));
          float s = max(0., dot(n, normalize(vec3(-.62,.42,.62)))); c += vec3(3.4,2.,1.)*pow(s,24.) + vec3(.6,.32,.16)*pow(s,3.);
          gl_FragColor = vec4(c,1.); }`
    });
    s.add(new THREE.Mesh(new THREE.SphereGeometry(10, 48, 32), m));
    envTex = new THREE.PMREMGenerator(renderer).fromScene(s, 0.02).texture;
    return renderer;
}

const quadScene = new THREE.Scene(), quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const quadMat = new THREE.ShaderMaterial({
    uniforms: { t: { value: null }, k: { value: 1 }, mode: { value: 0 } }, transparent: true, depthTest: false, depthWrite: false,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor,
    vertexShader: 'varying vec2 u; void main(){ u = uv; gl_Position = vec4(position.xy,0.,1.); }',
    fragmentShader: 'varying vec2 u; uniform sampler2D t; uniform float k; void main(){ gl_FragColor = texture2D(t,u)*k; }'
});
quadScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), quadMat));

const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };

// spec: { x0, x1, y0, y1 } screen window in units (y up), S px per unit
export function renderProp(group, spec, opt = {}) {
    const r = getRenderer(), S = spec.S || 3, W = Math.round((spec.x1 - spec.x0) * S), H = Math.round((spec.y1 - spec.y0) * S);
    const elev = (opt.elev === undefined ? 10 : opt.elev) * Math.PI / 180, field = !!opt.field, N = opt.samples || 48;
    r.setSize(W, H, false);
    const mk = () => new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    const rt = mk(), acc = mk();
    const cam = new THREE.OrthographicCamera(spec.x0, spec.x1, spec.y1, spec.y0, 1, 4000);
    cam.up.set(0, 1, 0);
    const dir = new THREE.Vector3(0, Math.sin(elev), Math.cos(elev));
    cam.position.copy(dir).multiplyScalar(1500);
    cam.lookAt(0, 0, 0);
    // undo the foreshortening of the plane that carries the game coordinates
    group.scale.set(1, field ? 1 : 1 / Math.cos(elev), opt.ground ? 1 / Math.sin(elev) : 1);
    group.updateMatrixWorld(true);

    const scene = new THREE.Scene();
    scene.add(group);
    scene.environment = envTex; scene.environmentIntensity = opt.env === undefined ? 0.55 : opt.env;
    const L = new THREE.DirectionalLight(0xffffff, 1), ext = opt.ext || Math.max(spec.x1 - spec.x0, spec.y1 - spec.y0) * 0.75;
    L.castShadow = true;
    Object.assign(L.shadow.camera, { left: -ext, right: ext, top: ext, bottom: -ext, near: 10, far: 4000 });
    L.shadow.mapSize.set(2048, 2048); L.shadow.radius = 1.5; L.shadow.bias = -0.0004; L.shadow.normalBias = ext / 700;
    const cx = (spec.x0 + spec.x1) / 2, cy = opt.cy === undefined ? (field ? 0 : (spec.y0 + spec.y1) / 2) : opt.cy;
    L.target.position.set(cx, cy, 0);
    scene.add(L, L.target);

    // light samples: a share for the sun disc, the rest over the sky dome
    const lights = [], nSun = Math.round(N * 0.4), sunI = 3.9 * (opt.sun === undefined ? 1 : opt.sun), skyI = 2.5;
    for (let i = 0; i < N; i++) {
        const u = halton(i + 1, 2), v = halton(i + 1, 3);
        if (i < nSun) {
            const a = (i + 0.5) / nSun, q = Math.sqrt(a) * 0.075, t = i * 2.39996;
            const d = SUN.clone().add(new THREE.Vector3(Math.cos(t) * q, Math.sin(t) * q, Math.sin(t + 1) * q)).normalize();
            lights.push({ d, c: new THREE.Color(1, 0.74, 0.5), i: sunI * N / nSun });
        } else {
            const y = Math.sqrt(0.02 + 0.98 * u), q = Math.sqrt(1 - y * y), t = v * Math.PI * 2;
            const d = new THREE.Vector3(Math.cos(t) * q, y, Math.sin(t) * q * 0.9 + 0.15).normalize();
            const warm = Math.pow(1 - y, 1.2), c = new THREE.Color().lerpColors(new THREE.Color(0.5, 0.52, 0.74), new THREE.Color(1.0, 0.56, 0.36), warm);
            lights.push({ d, c, i: skyI * N / (N - nSun) });
        }
    }
    const run = (each) => {
        r.setRenderTarget(acc); r.clear();
        lights.forEach((l, i) => {
            const jx = halton(i + 1, 5) - 0.5, jy = halton(i + 1, 7) - 0.5;
            cam.setViewOffset(W, H, jx, jy, W, H);
            L.color.copy(l.c); L.intensity = l.i; L.position.copy(L.target.position).addScaledVector(l.d, 1400);
            each(l);
            r.setRenderTarget(rt); r.clear(); r.render(scene, cam);
            r.autoClear = false; quadMat.uniforms.t.value = rt.texture; quadMat.uniforms.k.value = 1 / N;
            r.setRenderTarget(acc); r.render(quadScene, quadCam); r.autoClear = true;
        });
        const buf = new Uint16Array(W * H * 4);
        r.readRenderTargetPixels(acc, 0, 0, W, H, buf);
        const f = new Float32Array(buf.length);
        for (let i = 0; i < buf.length; i++) f[i] = THREE.DataUtils.fromHalfFloat(buf[i]);
        return f;
    };
    r.toneMapping = THREE.NoToneMapping;
    const col = run(() => {});

    // ground shadow: a white floor that only receives
    let shd = null, ref = null;
    if (opt.shadow !== false) {
        const saved = [];
        group.traverse((o) => { if (o.isMesh) saved.push([o, o.material]); });
        const hid = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
        for (const [o] of saved) o.material = hid;
        const floor = new THREE.Mesh(new THREE.PlaneGeometry(6000, 6000), new THREE.MeshLambertMaterial({ color: 0xffffff }));
        floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; floor.position.y = opt.floorY || 0; scene.add(floor);
        scene.environment = null;
        shd = run(() => {});
        group.visible = false; ref = run(() => {}); group.visible = true;
        for (const [o, m] of saved) o.material = m;
        scene.remove(floor);
    }
    // tone map (filmic shoulder), premultiplied -> straight alpha, shadow underneath
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const g = cv.getContext('2d'), img = g.createImageData(W, H), d = img.data;
    const tm = (x) => { x = Math.max(0, x * (opt.exposure || 0.92)); x = (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14); x = Math.min(1, x); return (x <= 0.0031308 ? x * 12.92 : 1.055 * Math.pow(x, 1 / 2.4) - 0.055) * 255; };
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4, j = ((H - 1 - y) * W + x) * 4, a = Math.min(1, col[j + 3]);
        let s = 0;
        if (shd) {
            const q = ref[j + 1] > 0.001 ? shd[j + 1] / ref[j + 1] : 1;
            s = Math.max(0, 1 - q - 0.02) * (opt.shadowK || 0.8);
            const e = Math.min(1, Math.min(x, W - 1 - x, y, H - 1 - y) / (S * 7)); s *= e * e * (3 - 2 * e);
        }
        const A = a + s * (1 - a);
        if (A <= 0.002) continue;
        for (let c = 0; c < 3; c++) {
            const px = a > 0.001 ? tm(col[j + c] / a) : 0, sh = [16, 9, 8][c];
            d[i + c] = (px * a + sh * s * (1 - a)) / A;
        }
        d[i + 3] = A * 255;
    }
    g.putImageData(img, 0, 0);
    rt.dispose(); acc.dispose();
    return cv;
}

// ---------- weathered material ----------
// World-space noise in the shader: paint blotches, rust, height dirt, run-off
// streaks and a fine bump, so no model needs texture coordinates.
const NOISE = `
float h31(vec3 p){ p = fract(p*vec3(.1031,.1030,.0973)); p += dot(p,p.yxz+33.33); return fract((p.x+p.y)*p.z); }
float vn(vec3 p){ vec3 i=floor(p), f=fract(p); f=f*f*(3.-2.*f);
 return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
            mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z); }
float fb(vec3 p){ float s=0.,a=.5; for(int i=0;i<4;i++){ s+=a*vn(p); p=p*2.03+7.1; a*=.5; } return s/.9375; }
float bh(vec3 p){ return fb(p*.42)*2.2 + vn(p*1.5)*.5; }
`;
export function mat(o = {}) {
    const m = new THREE.MeshStandardMaterial({ color: o.c || '#777', metalness: o.metal === undefined ? 0 : o.metal, roughness: o.rough === undefined ? 0.75 : o.rough, side: o.side || THREE.FrontSide, flatShading: !!o.flat });
    if (o.emissive) { m.emissive = new THREE.Color(o.emissive); m.emissiveIntensity = o.glow || 2; }
    const v = (c) => new THREE.Color(c);
    const U = {
        uVar: { value: v(o.c2 || o.c || '#777') }, uRust: { value: v(o.rustC || '#4d2a19') }, uRustK: { value: o.rust || 0 }, uDirt: { value: v(o.dirtC || '#7a5a40') },
        uDirtH: { value: o.dirtH || 1 }, uDirtK: { value: o.dirt === undefined ? 0.5 : o.dirt }, uStreak: { value: o.streak || 0 }, uBump: { value: o.bump === undefined ? 0.1 : o.bump },
        uSc: { value: o.sc || 1 }, uOff: { value: o.seed || 0 }, uGrain: { value: o.grain === undefined ? 0.16 : o.grain }
    };
    m.onBeforeCompile = (s) => {
        Object.assign(s.uniforms, U);
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vW;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvW = (modelMatrix*vec4(position,1.)).xyz;');
        s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vW; uniform vec3 uVar,uRust,uDirt; uniform float uRustK,uDirtH,uDirtK,uStreak,uBump,uSc,uOff,uGrain; float gRust = 0.; ${NOISE}`)
            .replace('#include <color_fragment>', `#include <color_fragment>
vec3 P = vW*uSc + uOff*vec3(17.3,9.1,5.7);
float blot = fb(P*.045); diffuseColor.rgb = mix(diffuseColor.rgb, uVar, smoothstep(.38,.68,blot));
diffuseColor.rgb *= 1. + (fb(P*.6)-.5)*uGrain*2.2 + (vn(P*3.1)-.5)*uGrain;
float st = fb(vec3(P.x*.32,P.y*.022,P.z*.32)+3.); diffuseColor.rgb *= 1. - uStreak*smoothstep(.5,.78,st);
float rn = fb(P*.09+11.)*.46 + fb(P*.38+2.)*.34 + vn(P*1.9)*.2; gRust = smoothstep(.98-uRustK*.72, 1.1-uRustK*.72, rn*1.25)*.92;
diffuseColor.rgb = mix(diffuseColor.rgb, uRust*(.55+.9*fb(P*.9)), gRust);
float dk = uDirtK*clamp(1.-vW.y/uDirtH,0.,1.)*(.45+.9*fb(P*.16+4.)); diffuseColor.rgb = mix(diffuseColor.rgb, uDirt*(.8+.4*vn(P*1.7)), clamp(dk,0.,.9));`)
            .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, .92, max(gRust, clamp(dk,0.,1.))); roughnessFactor = clamp(roughnessFactor + (fb(P*.35+9.)-.5)*.35, .12, 1.);')
            .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = metalness*(1.-gRust)*(1.-clamp(dk,0.,1.));')
            .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
{ vec3 e = vec3(.35,0.,0.); float h0 = bh(P), q0 = 1./.35;
  vec3 gw = vec3(bh(P+e.xyy)-h0, bh(P+e.yxy)-h0, bh(P+e.yyx)-h0)*q0;
  vec3 gv = (viewMatrix*vec4(gw,0.)).xyz; normal = normalize(normal - uBump*(gv - dot(gv,normal)*normal)); }`);
    };
    m.customProgramCacheKey = () => 'weathered';
    return m;
}
