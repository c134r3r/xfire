// The launcher's picture: the chosen game burns its way through the last one, and the
// stills keep a little life - fires flicker, heat shimmers, embers rise, the view leans
// with the pointer. One full-screen shader on the toolkit of forge.js.
//
//   const S = Stage(host, {maxPixels}); S && S.show(url, {fx, fy, x, y, accent}); S.push()
//
// Returns null without WebGL2 or when the page runs from file:// (the browser does not let
// a page read local pictures); the launcher then fades between plain <img> elements.
'use strict';
(function () {
  const FS = (K) => K.HEAD + `
in vec2 v; out vec4 o;
uniform sampler2D uA,uB,uN; uniform vec2 uRes,uLean,uFA,uFB,uFrom; uniform float uT,uTime,uPush,uUp; uniform vec3 uCol;
const float RI=16./9.;
// cover fit around the picture's own centre of interest, with room to lean
vec2 fit(vec2 p, vec2 f){ float ra=uRes.x/uRes.y; vec2 s=ra>RI?vec2(1.,RI/ra):vec2(ra/RI,1.); s*=.955/uPush; vec2 c=clamp(f,s*.5+.02,1.-s*.5-.02); return c+(p-.5)*s; }
vec3 pic(sampler2D t, vec2 p, vec2 f){
  vec2 q=fit(vec2(p.x,1.-p.y),f); q.y+=uUp; float under=smoothstep(1.,.985,q.y); q+=uLean*vec2(.011,.008)*(.35+(1.-p.y)*1.1);          // the ground in front moves more than the horizon
  vec3 lo=textureLod(t,q+vec2(0.,.02),5.).rgb; float hot=smoothstep(.22,.75,lo.r-lo.b*.85);
  vec4 n=texture(uN,vec2(q.x*2.1,q.y*2.1+uTime*.16)); vec4 n2=texture(uN,vec2(uTime*.11,q.x*.35+q.y*.2));
  vec3 c=texture(t,q+(n.rg-.5)*hot*.0055).rgb, b=textureLod(t,q,4.).rgb;
  return (c*(1.+hot*(n2.g-.42)*.7)+b*b*(.16+hot*.3))*under;
}
vec3 fire(float x){ return mix(uCol*uCol*.7,mix(uCol*1.6,vec3(2.6,2.2,1.7),smoothstep(.45,1.,x)),smoothstep(0.,.5,x)); }
void main(){
  vec2 p=v; float asp=uRes.x/uRes.y; vec3 c; float glow=0.;
  if(uT>=1.){ c=pic(uB,p,uFB); }
  else {
    vec2 a=p*vec2(asp,1.); float n=texture(uN,a*.55).g*.62+texture(uN,a*1.9+.3).g*.27+texture(uN,a*6.).r*.11;
    float d=length((p-uFrom)*vec2(asp,1.))/length(vec2(max(uFrom.x,1.-uFrom.x)*asp,max(uFrom.y,1.-uFrom.y)));
    float k=uT*1.75-.32-(n*.62+d*.72);                                                     // > 0: burnt through
    vec2 w=(texture(uN,a*2.3+uTime*.2).rg-.5)*exp(-k*k*90.)*.03;
    if(k>.0) c=pic(uB,p+w,uFB); else { c=pic(uA,p+w,uFA); float ch=smoothstep(-.13,-.005,k); c=mix(c,vec3(dot(c,vec3(.3)))*vec3(.16,.09,.06),ch*.94); }
    float e=k>0.?exp(-k*26.):exp(k*70.); glow=e; c+=fire(e)*e*1.25;
  }
  // embers: three sheets of cells, the near ones bigger and faster
  for(int i=0;i<3;i++){ float fi=float(i); vec2 g=vec2(7.+fi*5.)*vec2(asp,1.); vec2 q=p; q.y-=uTime*(.055-.012*fi); q.x+=sin(uTime*.5+p.y*6.+fi*2.)*.012-uLean.x*.012*(3.-fi);
    vec2 id=floor(q*g), r=texelFetch(uN,ivec2(mod(id*vec2(7.,13.)+fi*vec2(31.,57.),256.)),0).aa; r.y=texelFetch(uN,ivec2(mod(id*vec2(11.,5.)+9.,256.)),0).a;
    vec2 e=fract(q*g)-.5-(r-.5)*.72; float life=.5+.5*sin(uTime*(1.5+r.y*3.)+r.x*40.), z=.045+.05*r.y;
    c+=uCol*(.7+.8*r.y)*smoothstep(z,0.,length(e))*step(.74,r.x)*life*(1.-p.y*.75)*1.5; }
  c=c/(1.+max(max(c.r,c.g),c.b)*.16)*1.1;
  vec2 m=(p-.5)*vec2(.92,1.05); c*=1.-dot(m,m)*.75;
  o=vec4(c+(texelFetch(uN,ivec2(gl_FragCoord.xy)&255,0).a-.5)/255.,1.);
}`;
  window.Stage = function (host, opts) {
    if (!/^http/.test(location.protocol) || !window.Forge || !Forge.supported() || !window.createImageBitmap) return null;
    const cv = document.createElement('canvas'), gl = cv.getContext('webgl2', { alpha: false, antialias: false, depth: false, powerPreference: 'high-performance' });
    if (!gl) return null;
    let K, noise, maxPx = opts.maxPixels || 1.6e6;
    try { K = Forge.kit(gl); K.prewarm('stage', K.QUAD_VS, FS(K)); noise = K.noise(); } catch (e) { return null; }
    const S = { canvas: cv, on: true, ready: false, onstop: null };
    const pics = new Map(); let A = null, B = null, t = 1, want = '', from = [.5, 0], lean = [0, 0], aim = [0, 0], push = 1, pushing = false, last = 0, time = 0, col = [1, .48, .18], colTo = col, level = 0;
    const SCALE = [1, .75, .55];
    cv.className = 'gl'; host.appendChild(cv);
    function size() { const r = host.getBoundingClientRect(), w = r.width, h = r.height, d = Math.min(window.devicePixelRatio || 1, Math.sqrt(maxPx / (w * h)) || 1) * SCALE[level]; cv.width = Math.max(2, Math.round(w * d)); cv.height = Math.max(2, Math.round(h * d)); }
    async function load(url) {
      if (pics.has(url)) return pics.get(url);
      const job = fetch(url).then(r => r.blob()).then(b => createImageBitmap(b)).then(bmp => {
        const tx = K.mkTex(bmp.width, bmp.height, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR_MIPMAP_LINEAR);
        gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, bmp); gl.generateMipmap(gl.TEXTURE_2D); bmp.close(); return tx;
      });
      pics.set(url, job); job.catch(() => pics.delete(url)); return job;
    }
    S.load = load;
    S.show = async function (url, o) {
      want = url; let tx; try { tx = await load(url); } catch (e) { return; }
      if (want !== url || (B && B.tx === tx)) return;            // moved on while it loaded
      if (B && t > .35) A = B;                                   // mid-burn: the picture that shows stays the old one
      B = { tx, f: [o.fx, o.fy] }; from = [o.x, o.y]; colTo = o.accent; t = A ? 0 : 1; if (!A) col = colTo;
      if (!S.ready) { S.ready = true; host.classList.add('live'); }
    };
    S.push = function () { pushing = true; };
    S.rest = function () { pushing = false; push = 1; };
    S.lean = function (x, y) { aim = [x, y]; };
    S.stop = function (why) { if (!S.on) return; S.on = false; S.why = why; host.classList.remove('live'); cv.remove(); if (S.onstop) S.onstop(); };
    cv.addEventListener('webglcontextlost', () => S.stop('context lost'));
    addEventListener('resize', size); size();
    const tune = Forge.ladder(3, () => level, (l) => { level = l; size(); }, (why) => S.stop(why));
    function frame(now) {
      if (!S.on) return; requestAnimationFrame(frame);
      const ms = now - (last || now); last = now; const dt = Math.min(.05, ms / 1000); if (!B) return;
      time += dt; t = Math.min(1, t + dt / .95); if (t >= 1) A = null; tune(ms);
      const f = 1 - Math.exp(-dt * 4); for (let i = 0; i < 2; i++) lean[i] += (aim[i] - lean[i]) * f; col = col.map((c, i) => c + (colTo[i] - c) * f);
      if (pushing) push += (1.16 - push) * Math.min(1, dt * 5);
      try { K.use(K.prog('stage', K.QUAD_VS, FS(K))); } catch (e) { console.warn(e.message); S.stop('shader'); return; }
      K.bind(null, cv.width, cv.height); gl.disable(gl.BLEND);
      K.tex(0, 'uA', (A || B).tx); K.tex(1, 'uB', B.tx); K.tex(2, 'uN', noise);
      K.f2('uRes', cv.width, cv.height); K.f2('uLean', lean[0], lean[1]); K.f2('uFA', ...(A || B).f); K.f2('uFB', ...B.f); K.f2('uFrom', ...from);
      const e = t * t * (3 - 2 * t); K.f1('uT', t >= 1 ? 1 : t * .55 + e * .45); K.f1('uTime', time); K.f1('uPush', push); K.f1('uUp', cv.width > cv.height ? opts.up : 0); K.f3('uCol', col); K.tri();
    }
    requestAnimationFrame(frame);
    return S;
  };
})();
