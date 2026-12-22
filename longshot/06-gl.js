'use strict';
// ============================================================
// LONGSHOT - the picture (WebGL2 on the toolkit of shared/forge.js)
// One scene, two cameras. Order: static shadow map (once), ground, boxes,
// lumps, their shadows on the ground (stencil), sky, particles, glints, then
// bloom and the lens. The lens is a real picture at the real zoom, so what
// lies under the crosshair is what the bullet is sent to.
// ============================================================
const SUN = norm([-0.80, -0.26, 0.47]);
const GLSL = `
uniform vec3 uEye,uSun,uSunC,uFogC,uGlowC,uAmbLo,uAmbHi; uniform float uFogK,uFogD,uShade,uFireK,uMuzK,uT; uniform vec3 uMuz; uniform sampler2D uN; uniform highp sampler2DShadow uS; uniform mat4 uSM; uniform vec4 uFire[8];
vec3 haze(vec3 v){ float s=max(dot(v,uSun),0.); return uFogC*(1.-.38*clamp(v.x*.8+.2,0.,1.))+uGlowC*pow(s,5.)*.6; }
vec3 fogged(vec3 c, vec3 P){ vec3 d=P-uEye; float l=length(d); vec3 v=d/l; float k=1.-exp(-l*uFogK*uFogD*exp(-max(P.z,0.)*.011)); return mix(c,haze(v),k); }
float sunlit(vec3 P, vec3 N){ vec4 q=uSM*vec4(P+N*.22,1.); vec3 s=q.xyz*.5+.5; if(any(lessThan(s,vec3(.002)))||any(greaterThan(s,vec3(.998)))) return 1.; float a=0.; float e=1./float(textureSize(uS,0).x);
  for(int i=0;i<5;i++){ vec2 o=i==0?vec2(0.):vec2(i<3?-1.:1.,i%2==0?-1.:1.)*.8; a+=texture(uS,vec3(s.xy+o*e,s.z-.0007)); } return a/5.; }
vec3 lit(vec3 alb, vec3 N, vec3 P, float ao, float sh){
  vec3 amb=mix(uAmbLo,uAmbHi,N.z*.5+.5)*ao; vec3 c=alb*(amb+uSunC*max(dot(N,uSun),0.)*sh);
  for(int i=0;i<8;i++){ vec3 d=uFire[i].xyz-P; float r=uFire[i].w, l2=dot(d,d); if(l2>r*r) continue; float f=1.-sqrt(l2)/r; c+=alb*vec3(3.2,1.15,.28)*uFireK*f*f*(max(dot(N,normalize(d)),0.)+.2)*(.8+.3*sin(uT*9.+float(i)*4.)*sin(uT*5.3+float(i))); }
  if(uMuzK>0.){ vec3 d=uMuz-P; float l=length(d), f=max(0.,1.-l/45.); c+=alb*vec3(3.,1.9,.9)*uMuzK*f*f*(max(dot(N,d/max(l,.01)),0.)+.25); }
  return c; }
`;
const VSB = `uniform mat4 uVP;`;

// the light of each mood. View blends from one to the next
const AIR = {
  dusk:  { uSunC: [3.0, 1.52, 0.72], uFogC: [0.275, 0.135, 0.088], uGlowC: [0.8, 0.34, 0.13], uAmbLo: [0.13, 0.08, 0.062], uAmbHi: [0.25, 0.21, 0.235],
    uSkyHi: [0.075, 0.058, 0.07], uCloudA: [0.42, 0.175, 0.09], uCloudB: [0.05, 0.038, 0.043], uGlare: [1.4, 0.62, 0.2], uDisc: [9, 4.6, 2],
    uFogD: 0.00135, scopeK: 0.62, uShade: 1, uFireK: 1, muz: 0, eyeS: 1, eyeA: 1, eyeK: 0, eyeMin: 0, ash: 0 },
  storm: { uSunC: [1.25, 0.9, 0.66], uFogC: [0.2, 0.145, 0.11], uGlowC: [0.2, 0.12, 0.06], uAmbLo: [0.12, 0.095, 0.08], uAmbHi: [0.27, 0.23, 0.2],
    uSkyHi: [0.085, 0.065, 0.055], uCloudA: [0.23, 0.165, 0.12], uCloudB: [0.07, 0.055, 0.05], uGlare: [0.15, 0.09, 0.05], uDisc: [0, 0, 0],
    uFogD: 0.0046, scopeK: 1, uShade: 0.75, uFireK: 1.1, muz: 0.1, eyeS: 1.3, eyeA: 1.5, eyeK: 0.8, eyeMin: 4.5, ash: 1 },
  night: { uSunC: [0.2, 0.3, 0.56], uFogC: [0.01, 0.015, 0.03], uGlowC: [0.025, 0.04, 0.08], uAmbLo: [0.022, 0.028, 0.048], uAmbHi: [0.06, 0.082, 0.145],
    uSkyHi: [0.003, 0.005, 0.013], uCloudA: [0.018, 0.027, 0.05], uCloudB: [0.003, 0.004, 0.01], uGlare: [0.02, 0.035, 0.07], uDisc: [2.2, 2.7, 3.6],
    uFogD: 0.0017, scopeK: 0.62, uShade: 0.18, uFireK: 1.7, muz: 1, eyeS: 1.35, eyeA: 1.7, eyeK: 0.8, eyeMin: 4.5, ash: 0 }
};

const View = {
  on: false, why: '', level: 0, bursts: 0, flash: 0, lens: [0, 0], shake: 0,
  LV: [{ ms: 4, px: 3.7e6, sh: 4096, bloom: 4 }, { ms: 2, px: 2.1e6, sh: 2048, bloom: 4 }, { ms: 0, px: 1.1e6, sh: 2048, bloom: 0 }],

  init(cv) {
    this.cv = cv;
    const gl = this.gl = cv.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    if (!gl) { this.why = 'This browser or graphics card offers no WebGL 2.'; return false; }
    if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) { this.why = 'The graphics card cannot draw to float targets.'; return false; }
    const forced = /[?&]forge=(\w+)/.exec(location.search), off = forced ? /^(0|off)$/.test(forced[1]) : Forge.setting() === 'off';
    this.level = Forge.forced >= 0 ? Math.min(2, Forge.forced) : off ? 2 : store.get('level', 0); this.fixed = off;
    try { this.K = Forge.kit(gl); this.build(); } catch (e) { console.warn(e.message); this.why = 'The graphics driver refused a shader.'; return false; }
    cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.on = false; this.why = 'The graphics card dropped the picture. Reload the page.'; if (this.onstop) this.onstop(); });
    this.tune = Forge.ladder(this.LV.length, () => this.level, (l) => { if (this.fixed) return; this.level = l; store.set('level', l); this.size(); this.shadow(); }, () => {});
    this.size(); this.shadow(); this.on = true; return true;
  },

  // ---------- programs ----------
  shaders() {
    const H = this.K.HEAD, G = GLSL;
    return {
      ground: [H + VSB + `layout(location=0) in vec3 p; layout(location=1) in vec3 n; out vec3 P,Nn; void main(){ P=p; Nn=n; gl_Position=uVP*vec4(p,1.); }`,
        H + G + `in vec3 P,Nn; out vec4 o;
void main(){ vec3 N=normalize(Nn); mat2 m1=mat2(.80,.60,-.60,.80), m2=mat2(.39,.92,-.92,.39); vec2 p1=m1*P.xy, p2=m2*P.xy;
  vec4 a=texture(uN,p1*.0121), b=mix(texture(uN,p2*.047+.3),texture(uN,p1*.113+.6),.45), c=mix(texture(uN,P.xy*.53),texture(uN,p2*1.31),.4); float mac=texture(uN,p2*.0043+.1).g*.55+a.g*.45;
  float city=smoothstep(150.,158.,P.y)*smoothstep(664.,656.,P.y)*smoothstep(252.,246.,abs(P.x)), burnt=smoothstep(60.,170.,P.y);
  vec2 g=vec2(mod(P.x,54.)-27.,mod(P.y-190.+27.,54.)); g.y=min(g.y,54.-g.y); g.x=abs(g.x); float st=min(g.x,g.y);
  float road=(1.-smoothstep(7.6,8.,st+(b.g-.5)*.9))*city, walk=(1.-smoothstep(10.2,10.5,st))*city-road;
  float ash=smoothstep(.40,.62,mac*.55+b.g*.45), soot=smoothstep(.50,.66,texture(uN,p1*.0083+.55).g*.6+b.g*.4);
  vec3 dirt=mix(vec3(.17,.115,.082),vec3(.265,.20,.155),b.g)*(.7+.6*c.g), rock=mix(vec3(.13,.088,.068),vec3(.25,.175,.13),b.r*.6+c.g*.5);
  dirt=mix(dirt,mix(vec3(.105,.088,.082),vec3(.235,.205,.19),ash)*(.75+.5*c.g),burnt); dirt=mix(dirt,vec3(.040,.034,.032),soot*burnt*.75);
  vec3 col=mix(dirt,rock,smoothstep(.86,.70,N.z+(b.g-.5)*.2));
  float crack=smoothstep(.07,.015,abs(texture(uN,P.xy*.047+.7).g-.5))*.6;
  float line=step(st,.13)*step(.45,fract((g.x<g.y?P.y:P.x)*.16))*step(.46,b.g);
  vec3 tar=vec3(.072,.066,.066)*(.75+.5*c.g)*(1.-crack*.6)+line*.17;
  col=mix(col,mix(tar,vec3(.19,.165,.15)*(.8+.4*c.g),ash*.55),road*.95); col=mix(col,vec3(.035,.03,.028),road*soot*.6);
  float slab=step(.05,fract((g.x<g.y?P.y:P.x)*.5));
  col=mix(col,mix(vec3(.21,.19,.175),vec3(.12,.10,.09),soot)*(.8+.4*c.g)*(.75+.25*slab),walk*.85);
  float e=.012; vec2 bm=vec2(texture(uN,P.xy*.53+vec2(e,0.)).g-texture(uN,P.xy*.53).g,texture(uN,P.xy*.53+vec2(0.,e)).g-texture(uN,P.xy*.53).g)*1.5;
  N=normalize(N-vec3(bm,0.));
  o=vec4(fogged(lit(col,N,P,1.,sunlit(P,normalize(Nn))),P),1.); }`],
      box: [H + VSB + `layout(location=0) in vec3 p; layout(location=1) in vec3 n; layout(location=2) in vec4 c; layout(location=3) in vec4 h; layout(location=4) in vec4 q; layout(location=5) in vec4 k;
out vec3 P,Nn,L,Ln; flat out vec3 col; flat out vec3 mid; vec3 rot(vec3 v){ return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v); }
void main(){ L=p*h.xyz; Ln=n; P=c.xyz+rot(L); Nn=rot(n); col=k.xyz; mid=vec3(c.w,h.w,k.w); gl_Position=uVP*vec4(P,1.); }`,
        H + G + `in vec3 P,Nn,L,Ln; flat in vec3 col; flat in vec3 mid; out vec4 o;
void main(){ vec3 N=normalize(Nn), a=abs(Ln); vec2 u=a.x>.5?L.yz:a.y>.5?L.xz:L.xy; u+=mid.z*37.;
  vec4 f=texture(uN,u*.31), g=texture(uN,vec2(P.x+P.y,P.z*.55)*.045+mid.z*.02);
  float in_=step(dot(N.xy,P.xy-mid.xy),-.01)*step(.001,abs(mid.x-P.x)+abs(mid.y-P.y))*(1.-step(.8,abs(N.z)));
  vec3 c=col*(.62+.5*f.g+.28*g.g); c*=1.-.45*smoothstep(.10,.03,f.b); c=mix(c,vec3(.045,.036,.032),smoothstep(.48,.72,g.r*.55+g.g*.55)*.82);
  float e=.02; vec2 b=vec2(texture(uN,u*.31+vec2(e,0.)).g-f.g,texture(uN,u*.31+vec2(0.,e)).g-f.g)*1.5; vec3 t=a.x>.5?vec3(0.,b):a.y>.5?vec3(b.x,0.,b.y):vec3(b,0.);
  N=normalize(N-t); float ao=mix(1.,.34,in_)*mix(1.,.55,step(N.z,-.7));
  o=vec4(fogged(lit(c,N,P,ao,sunlit(P,normalize(Nn))),P),1.); }`],
      lump: [H + VSB + `layout(location=0) in vec3 p; layout(location=1) in vec3 ax; layout(location=2) in vec3 ay; layout(location=3) in vec3 az; layout(location=4) in vec3 c; layout(location=5) in vec4 k; layout(location=6) in vec4 g;
out vec3 P,Nn,L; flat out vec4 col; flat out float sd; void main(){ vec3 s=p*1.035; P=c+ax*s.x+ay*s.y+az*s.z; Nn=ax*p.x/dot(ax,ax)+ay*p.y/dot(ay,ay)+az*p.z/dot(az,az); L=vec3(p.x*length(ax),p.y*length(ay),p.z*length(az)); col=k; sd=g.w; gl_Position=uVP*vec4(P,1.); }`,
        H + G + `in vec3 P,Nn,L; flat in vec4 col; flat in float sd; out vec4 o;
void main(){ vec3 N=normalize(Nn), w=abs(normalize(L)); vec2 u=(w.x>w.y?L.yz:L.xz)*1.7+sd*7.; vec4 f=texture(uN,u); float e=.03;
  vec2 b=vec2(texture(uN,u+vec2(e,0.)).g-f.g,texture(uN,u+vec2(0.,e)).g-f.g); N=normalize(N+vec3(b.x,b.x*.5,b.y)*1.6);
  vec3 c=col.rgb*(.55+.8*f.g); c=mix(c,vec3(.16,.03,.018),smoothstep(.56,.74,texture(uN,u*.6+.4).g)*.75*step(-.01,col.a)*step(col.a,.01));
  vec3 v=normalize(uEye-P); float rim=pow(1.-max(dot(N,v),0.),3.);
  c=lit(c,N,P,.9,sunlit(P,N))+c*rim*uSunC*vec3(.5,.59,.76)*step(-.01,col.a); c=mix(c,col.rgb*(3.+2.*col.a),clamp(col.a,0.,1.)); o=vec4(fogged(c,P),1.); }`],
      cast: [H + VSB + `uniform vec3 uSun; layout(location=0) in vec3 p; layout(location=1) in vec3 ax; layout(location=2) in vec3 ay; layout(location=3) in vec3 az; layout(location=4) in vec3 c; layout(location=6) in vec4 g; out vec3 P;
void main(){ P=c+ax*p.x+ay*p.y+az*p.z; vec3 n=vec3(-g.y,-g.z,1.); float t=dot(P-vec3(0.,0.,g.x),n)/dot(uSun,n); P-=uSun*t; P.z+=.05; gl_Position=uVP*vec4(P,1.); }`,
        H + G + `in vec3 P; out vec4 o; void main(){ float s=sunlit(P,vec3(0.,0.,1.)); o=vec4(fogged(vec3(.035,.024,.02)*uShade,P)*.78*s,.78*s); }`],
      depthB: [H + VSB + `layout(location=0) in vec3 p; layout(location=2) in vec4 c; layout(location=3) in vec4 h; layout(location=4) in vec4 q; void main(){ vec3 v=p*h.xyz; gl_Position=uVP*vec4(c.xyz+v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v),1.); }`, H + `out vec4 o; void main(){ o=vec4(1.); }`],
      depthG: [H + VSB + `layout(location=0) in vec3 p; void main(){ gl_Position=uVP*vec4(p,1.); }`, H + `out vec4 o; void main(){ o=vec4(1.); }`],
      sky: [H + `out vec2 v; void main(){ v=vec2((gl_VertexID<<1)&2,gl_VertexID&2)*2.-1.; gl_Position=vec4(v,1.,1.); }`,
        H + G + `in vec2 v; out vec4 o; uniform vec3 uF,uR,uU,uSkyHi,uCloudA,uCloudB,uGlare,uDisc; void main(){ vec3 d=normalize(uF+uR*v.x+uU*v.y); vec3 c=haze(d); float z=max(d.z,0.);
  c=mix(c,uSkyHi,smoothstep(0.,.36,z)); vec2 q=d.xy/(z+.09); float n=texture(uN,q*.05+uT*.0006).g*.6+texture(uN,q*.13-uT*.0011).g*.4;
  c=mix(c,mix(uCloudA,uCloudB,smoothstep(.38,.62,n)),smoothstep(.02,.16,z)*.72);
  float m=texture(uN,vec2(atan(d.x,d.y)*.42+.2,.31)).g*.085-.012; c=mix(c,uFogC*.74,smoothstep(m+.004,m-.004,d.z)*.55);
  float s=max(dot(d,uSun),0.); c+=uGlare*pow(s,24.)*.6+uDisc*smoothstep(.9991,.9995,s); o=vec4(c,1.); }`],
      // kinds: 0 smoke, 1 flame, 2 spark, 3 dust, 4 drops, 5 glowing smoke
      part: [H + VSB + `uniform vec3 uR,uU,uEye; uniform float uT,uWind; layout(location=0) in vec4 a; layout(location=1) in vec4 b; layout(location=2) in vec4 c; layout(location=3) in vec4 d; out vec2 v; out vec3 P; out vec4 col; flat out float kind; out float age; flat out float sd;
void main(){ float lf=abs(b.w), t=uT-a.w; if(b.w<0.) t=mod(t,lf); age=t/lf; kind=c.z; sd=c.w; col=d; v=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;
  if(age<0.||age>=1.){ gl_Position=vec4(2.,2.,2.,1.); return; }
  int k=int(kind); float dr=k==0?.12:k==3?2.4:k==5?1.8:0.; vec3 m=dr>0.?b.xyz*(1.-exp(-dr*t))/dr:b.xyz*t; if(k==2||k==4) m.z-=4.9*t*t;
  if(k==0||k==3||k==5) m.x+=uWind*t*(k==0?.32:.22)+(k==0?sin(sd*40.+t*.3)*t*.12:0.);
  P=a.xyz+m; float s=mix(c.x,c.y,k==0?age:sqrt(age)); vec3 r=uR,u=uU;
  if(k==2){ vec3 w=normalize(b.xyz-vec3(0.,0.,9.8*t)); vec3 e=normalize(uEye-P); u=w*7.; r=normalize(cross(w,e)); } else { float g=sd*6.28+t*(sd-.5)*(k==0?.25:.9); if(k==1) g=(sd-.5)*.7; r=uR*cos(g)+uU*sin(g); u=uU*cos(g)-uR*sin(g); }
  P+=(r*v.x+u*v.y*(k==1?1.5:1.))*s; gl_Position=uVP*vec4(P,1.); }`,
        H + G + `in vec2 v; in vec3 P; in vec4 col; flat in float kind,sd; in float age; out vec4 o;
void main(){ int k=int(kind); float r=length(v); if(r>1.) discard; vec2 u=v*.21+sd*vec2(3.7,9.1);
  if(k==1){ float n=texture(uN,vec2(u.x*1.6,u.y-uT*.55)).g; float f=smoothstep(.0,.5,(1.-r)*1.35-n*.75-age*.42+.12); vec3 c=mix(vec3(2.6,.42,.05),vec3(4.2,2.,.6),f*(1.-age)); o=vec4(c*f*col.a*smoothstep(0.,.12,age),f*.2*col.a); return; }
  if(k==2){ o=vec4(col.rgb*4.*(1.-r)*(1.-age),0.); return; }
  if(k==4){ float f=smoothstep(1.,.6,r+texture(uN,u).g*.5-.2)*(1.-age*age)*col.a; o=vec4(fogged(col.rgb,P)*f,f); return; }
  float n=texture(uN,u+uT*.003).g*.65+texture(uN,u*2.3-uT*.006).g*.35, f=smoothstep(.15,.75,(1.-r)*1.25+(n-.5)*1.5)*col.a; f*=k==0?smoothstep(0.,.08,age)*pow(1.-age,.8):(1.-age)*(1.-age*.4);
  vec3 N=normalize(vec3(v.x,-.4,v.y)); vec3 c=col.rgb*(uAmbHi*vec3(1.28,1.24,1.1)+uSunC*.34*clamp(-v.x*.6+v.y*.35+(n-.4)*1.2,0.,1.)); if(k==0) c+=vec3(1.5,.4,.08)*exp(-age*22.); if(k==5) c=col.rgb*1.7;
  o=vec4(fogged(c,P)*f,f); }`],
      // flat on the surface: kind 0 a bullet hole with its chipped rim, 1 blood, 2 what a spitter leaves, 3 a scuff in the earth
      decal: [H + VSB + `layout(location=0) in vec4 a; layout(location=1) in vec4 b; out vec2 v; out vec3 P; flat out float kind, sd;
void main(){ v=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.; vec3 n=b.xyz, t=normalize(cross(n,abs(n.z)<.9?vec3(0.,0.,1.):vec3(1.,0.,0.))), s=cross(n,t); P=a.xyz+(t*v.x+s*v.y)*a.w; kind=b.w; sd=fract(dot(a.xyz,vec3(.37,.73,.19))); gl_Position=uVP*vec4(P,1.); }`,
        H + G + `in vec2 v; in vec3 P; flat in float kind, sd; out vec4 o;
void main(){ float r=length(v), n=texture(uN,v*.23+sd*vec2(5.1,8.7)).g; vec3 c; float f;
  if(kind>2.5){ float q=r+(n-.5)*1.3; f=smoothstep(.9,.35,q)*.8; c=vec3(.035,.024,.018); }
  else if(kind<.5){ float q=r+(n-.5)*.7; f=smoothstep(1.,.75,q); c=mix(vec3(.012,.009,.008),vec3(.36,.29,.23),smoothstep(.34,.55,q)); f*=mix(1.,.75,smoothstep(.34,.55,q)); }
  else { float q=r+(n-.5)*1.7; f=smoothstep(.85,.6,q)*.92; c=kind<1.5?vec3(.085,.004,.002):vec3(.09,.15,.012); }
  if(f<.01) discard; o=vec4(fogged(c*uShade,P)*f,f); }`],
      glint: [H + VSB + `uniform float uPx,uMin; layout(location=0) in vec4 a; layout(location=1) in vec4 b; out vec4 c; void main(){ gl_Position=uVP*vec4(a.xyz,1.); float s=a.w*uPx/gl_Position.w; gl_PointSize=max(s,uMin); c=vec4(b.rgb,b.a); }`,
        H + `in vec4 c; out vec4 o; void main(){ float r=length(gl_PointCoord-.5)*2.; float f=max(0.,1.-r); o=vec4(c.rgb*(f*f*c.a*3.+smoothstep(.55,.2,r)*c.a),0.); }`],
      down: [this.K.QUAD_VS, H + `in vec2 v; out vec4 o; uniform sampler2D uA; uniform float uCut; void main(){ vec2 e=.5/vec2(textureSize(uA,0)); vec3 c=vec3(0.); for(int i=0;i<4;i++){ vec2 q=vec2(i&1,i>>1)*2.-1.; c+=min(texture(uA,v+q*e*1.6).rgb,vec3(24.)); } c*=.25; float l=max(c.r,max(c.g,c.b)); c*=uCut>0.?smoothstep(uCut,uCut*2.2,l):1.; o=vec4(c,1.); }`],
      up: [this.K.QUAD_VS, H + `in vec2 v; out vec4 o; uniform sampler2D uA; void main(){ vec2 e=1./vec2(textureSize(uA,0)); vec3 c=texture(uA,v).rgb*4.; for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ if(x==0&&y==0) continue; c+=texture(uA,v+vec2(x,y)*e).rgb*(x==0||y==0?2.:1.); } o=vec4(c/16.,1.); }`],
      lens: [this.K.QUAD_VS, H + `in vec2 v; out vec4 o; uniform sampler2D uA,uB,uN; uniform vec2 uRes,uOff; uniform float uRad,uScope,uFlash,uHurt,uT,uDuck,uDry,uBl;
vec3 tone(vec3 c){ c*=1.12; return clamp((c*(2.51*c+.03))/(c*(2.43*c+.59)+.14),0.,1.); }
void main(){ vec2 q=(v-.5)*uRes/uRad; float r=length(q); vec3 c;
  if(uScope>0.){ vec2 w=v; float b=smoothstep(.8,1.,r); w=(v-.5)*(1.-b*b*.05)+.5; vec2 ca=(v-.5)*b*.006; c=vec3(texture(uA,w+ca).r,texture(uA,w).g,texture(uA,w-ca).b); c+=texture(uB,w).rgb*.5*uBl;
    float open=uScope*1.02, s=smoothstep(open,open-.05,r)*smoothstep(1.16,.9,length(q-uOff)); c*=s*(1.-.35*r*r); c*=vec3(1.04,1.,.93);
    float ring=smoothstep(.012,.0,abs(r-1.012))*uScope; vec3 body=vec3(.012,.0105,.0095)+vec3(.10,.06,.035)*ring*(.4+.6*smoothstep(-.4,1.,-q.x*.7+q.y*.6)); c=mix(c,body,smoothstep(.994,1.004,r)); }
  else { c=texture(uA,v).rgb+texture(uB,v).rgb*.55*uBl; vec2 m=v-.5; c*=1.-dot(m,m)*.85; }
  c+=vec3(1.6,.9,.4)*uFlash*(uScope>0.?.10*smoothstep(1.,.2,r):.05);
  c=tone(c); c=pow(c,vec3(1./2.2)); float l=dot(c,vec3(.3,.6,.1)); c=mix(c,vec3(l),uDry*.75); c=mix(c,c*c*(3.-2.*c),.32);
  vec2 m=(v-.5)*2.; c=mix(c,vec3(.45,.03,.0),uHurt*smoothstep(.35,1.5,length(m))*.85); c*=1.-uDuck*.25;
  c+=(texture(uN,gl_FragCoord.xy/256.+fract(uT*vec2(7.3,3.1))).a-.5)*.028; o=vec4(c,1.); }`]
    };
  },
  P(key) { const s = this.src[key]; return this.K.prog('ls-' + key, s[0], s[1]); },

  // ---------- buffers ----------
  attr(buf, list, stride, div) { const gl = this.gl; gl.bindBuffer(gl.ARRAY_BUFFER, buf); for (const [loc, n, off] of list) { gl.enableVertexAttribArray(loc); gl.vertexAttribPointer(loc, n, gl.FLOAT, false, stride * 4, off * 4); if (div) gl.vertexAttribDivisor(loc, 1); } },
  buf(data, use) { const gl = this.gl, b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data, use || gl.STATIC_DRAW); return b; },
  build() {
    const gl = this.gl, K = this.K; this.src = this.shaders(); for (const k in this.src) K.prewarm('ls-' + k, this.src[k][0], this.src[k][1]);
    this.noise = K.noise(); { const x = gl.getExtension('EXT_texture_filter_anisotropic'); if (x) gl.texParameterf(gl.TEXTURE_2D, x.TEXTURE_MAX_ANISOTROPY_EXT, 8); } const vao = () => { const v = gl.createVertexArray(); gl.bindVertexArray(v); return v; };
    // ground
    const X = City.xs, Y = City.ys, n = X.length, m = Y.length, V = new Float32Array(n * m * 6), I = new Uint32Array((n - 1) * (m - 1) * 6);
    for (let j = 0; j < m; j++) for (let i = 0; i < n; i++) {
      const k = j * n + i, a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), c = Math.max(0, j - 1), d = Math.min(m - 1, j + 1), N = norm([-(City.H[j * n + b] - City.H[j * n + a]) / (X[b] - X[a]), -(City.H[d * n + i] - City.H[c * n + i]) / (Y[d] - Y[c]), 1]); V.set([X[i], Y[j], City.H[k], ...N], k * 6);
    }
    let t = 0; for (let j = 0; j < m - 1; j++) for (let i = 0; i < n - 1; i++) { const k = j * n + i; I[t++] = k; I[t++] = k + 1; I[t++] = k + n; I[t++] = k + 1; I[t++] = k + n + 1; I[t++] = k + n; }
    const ground = vao(); this.attr(this.buf(V), [[0, 3, 0], [1, 3, 3]], 6); const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, I, gl.STATIC_DRAW); this.ground = { v: ground, n: I.length };
    // boxes: the city, and a small second set that moves (the rifle)
    const cube = []; for (let f = 0; f < 6; f++) { const ax = f >> 1, s = f & 1 ? 1 : -1, u = (ax + 1) % 3, w = (ax + 2) % 3; for (const [a, b] of s > 0 ? [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]] : [[-1, -1], [1, 1], [1, -1], [-1, -1], [-1, 1], [1, 1]]) { const p = [0, 0, 0], q = [0, 0, 0]; p[ax] = s; p[u] = a; p[w] = b; q[ax] = s; cube.push(...p, ...q); } }
    const cb = this.buf(new Float32Array(cube)), inst = [[2, 4, 0], [3, 4, 4], [4, 4, 8], [5, 4, 12]];
    const B = new Float32Array(City.boxes.length * 16); City.boxes.forEach((b, i) => B.set([...b.c, b.cx, ...b.h, b.cy, ...b.q, ...b.col, b.seed], i * 16));
    this.city = { v: vao(), n: City.boxes.length, d: B }; this.attr(cb, [[0, 3, 0], [1, 3, 3]], 6); this.city.b = this.buf(B, gl.DYNAMIC_DRAW); this.attr(this.city.b, inst, 16, true);
    this.gun = { v: vao(), n: 0, d: new Float32Array(16 * 16) }; this.attr(cb, [[0, 3, 0], [1, 3, 3]], 6); this.gun.b = this.buf(this.gun.d, gl.DYNAMIC_DRAW); this.attr(this.gun.b, inst, 16, true);
    // lumps: one ball for all of them
    const ball = [], RI = 10, SG = 16, pt = (a, b) => { const x = a / RI * Math.PI, y = b / SG * TAU; return [Math.sin(x) * Math.cos(y), Math.sin(x) * Math.sin(y), Math.cos(x)]; };
    for (let a = 0; a < RI; a++) for (let b = 0; b < SG; b++) { const p = pt(a, b), q = pt(a + 1, b), r = pt(a + 1, b + 1), s = pt(a, b + 1); if (a < RI - 1) ball.push(...p, ...q, ...r); if (a > 0) ball.push(...p, ...r, ...s); }
    const bb = this.buf(new Float32Array(ball)); this.ballN = ball.length / 3;
    const set = (cap) => { const o = { v: vao(), n: 0, cap }; this.attr(bb, [[0, 3, 0]], 3); o.b = this.buf(new Float32Array(cap * LF), gl.DYNAMIC_DRAW); this.attr(o.b, [[1, 3, 0], [2, 3, 3], [3, 3, 6], [4, 3, 9], [5, 4, 12], [6, 4, 16]], LF, true); return o; };
    this.horde = set(120 * PER); this.self = set(120); this.selfD = new Float32Array(120 * LF);
    // particles: loops (fires, columns of smoke) stand in the first part, bursts go round in the rest
    this.MAXP = 1600; const pd = this.loops(); this.ring = this.loopN; this.pv = vao(); this.pb = this.buf(new Float32Array(this.MAXP * 16), gl.DYNAMIC_DRAW); gl.bufferSubData(gl.ARRAY_BUFFER, 0, pd); this.attr(this.pb, [[0, 4, 0], [1, 4, 4], [2, 4, 8], [3, 4, 12]], 16, true); this.pend = [];
    this.dv = vao(); this.dd = new Float32Array(96 * 8); this.db = this.buf(this.dd, gl.DYNAMIC_DRAW); this.attr(this.db, [[0, 4, 0], [1, 4, 4]], 8, true); this.dn = 0; this.di = 0;
    this.gv = vao(); this.gd = new Float32Array(200 * 8); this.gb = this.buf(this.gd, gl.DYNAMIC_DRAW); this.attr(this.gb, [[0, 4, 0], [1, 4, 4]], 8);
    this.rocks = this.makeRocks(); gl.bindVertexArray(null);
    this.fires = new Float32Array(32); City.fires.slice().sort((a, b) => a.p[1] - b.p[1]).slice(0, 8).forEach((f, i) => this.fires.set([f.p[0], f.p[1], f.p[2] + 2, 13 + f.r * 5], i * 4));
  },
  loops() {
    const out = [], R = mulberry(77), rr = (a, b) => a + R() * (b - a);
    const col = City.smokes.slice().sort((a, b) => b.p[1] - a.p[1]);
    for (const s of col) for (let i = 0; i < 26; i++) { const life = 34, g = rr(0.10, 0.17); out.push(s.p[0] + rr(-1, 1), s.p[1] + rr(-1, 1), s.p[2], -life * i / 26 - 100, rr(-0.2, 0.2), rr(-0.2, 0.2), s.h / life * rr(1.1, 1.6), -life, s.r * 1.3, s.r * rr(5, 8), 0, R(), g * 0.7, g * 0.6, g * 0.58, 0.6); }
    for (const f of City.fires) for (let i = 0; i < 12; i++) { const life = rr(0.7, 1.4); out.push(f.p[0] + rr(-1, 1) * f.r, f.p[1] + rr(-1, 1) * f.r * 0.7, f.p[2] + 0.3, -rr(0, 9) - 100, rr(-0.3, 0.3), 0, rr(1.6, 3.6), -life, f.r * 0.75, f.r * 0.25, 1, R(), 1, 0.5, 0.2, 0.9); }
    this.loopN = out.length / 16; return new Float32Array(out);
  },
  // the nest: two short walls of sandbags with a gap for the rifle
  makeRocks() {
    const R = mulberry(9), rr = (a, b) => a + R() * (b - a), list = [];
    for (const s of [-1, 1]) for (let row = 0; row < 3; row++) for (let i = 0; i < 5 - row; i++) {
      const x = s * (0.62 + row * 0.16 + i * 0.5 + (row % 2) * 0.2), y = 0.62 - Math.pow(Math.max(0, Math.abs(x) - 0.9), 2) * 0.32, z = City.ground(x, y) + 0.09 + row * 0.165, a = s * Math.max(0, Math.abs(x) - 0.9) * -0.55 + rr(-0.12, 0.12), d = [Math.cos(a) * 0.13, Math.sin(a) * 0.13, rr(-0.02, 0.02)], k = rr(0.8, 1.15);
      list.push([sub([x, y, z], d), add([x, y, z], d), 0.165, 0.105, 0.17, [0.115 * k, 0.092 * k, 0.066 * k], [-d[1], d[0], 0]]);
    }
    // low in the gap, where the bipod stands when she kneels
    for (let row = 0; row < 3; row++) for (const x of row % 2 ? [-0.02, 0.4] : [-0.2, 0.22]) {
      const y = 0.72, z = City.ground(x, y) + 0.07 + row * 0.16, k = rr(0.8, 1.15), d = [0.12, rr(-0.015, 0.015), 0];
      list.push([sub([x, y, z], d), add([x, y, z], d), 0.14, 0.095, 0.11, [0.115 * k, 0.092 * k, 0.066 * k], [-d[1], d[0], 0]]);
    }
    this.rockList = list; return list;
  },

  // ---------- targets ----------
  size() {
    const gl = this.gl, K = this.K, L = this.LV[this.level], w = innerWidth, h = innerHeight, cap = Forge.testPx ? Forge.testPx * 1e6 : L.px, d = Math.min(devicePixelRatio || 1, Math.sqrt(cap / (w * h)));
    const W = Math.max(8, Math.round(w * d)), H = Math.max(8, Math.round(h * d)); this.cv.width = W; this.cv.height = H; this.W = W; this.H = H; this.rad = 0.47 * Math.min(W, H);
    if (this.rt) { gl.deleteFramebuffer(this.rt.f); gl.deleteRenderbuffer(this.rt.c); gl.deleteRenderbuffer(this.rt.d); gl.deleteTexture(this.hdr); gl.deleteFramebuffer(this.hf); for (const b of this.blooms) { gl.deleteTexture(b.t); gl.deleteFramebuffer(b.f); } }
    const rb = (fmt) => { const r = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, Math.min(L.ms, gl.getParameter(gl.MAX_SAMPLES)), fmt, W, H); return r; };
    const c = rb(gl.RGBA16F), z = rb(gl.DEPTH24_STENCIL8), f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, c); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT, gl.RENDERBUFFER, z);
    this.rt = { f, c, d: z }; this.hdr = K.hdr(W, H); this.hf = K.fbo(this.hdr); this.blooms = [];
    for (let i = 0, bw = W, bh = H; i < (L.bloom || 1); i++) { bw = Math.max(2, bw >> 1); bh = Math.max(2, bh >> 1); const t = K.hdr(bw, bh); this.blooms.push({ t, f: K.fbo(t), w: bw, h: bh }); }
  },
  shadow(again) {
    const gl = this.gl, K = this.K, S = Math.round(this.LV[this.level].sh * Math.min(1, Forge.testPx ? 0.5 : 1)); if (this.sm && this.sm.S === S && !again) return; if (this.sm) { gl.deleteTexture(this.sm.t); gl.deleteFramebuffer(this.sm.f); }
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, S, S, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]) gl.texParameteri(gl.TEXTURE_2D, a, b);
    const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t, 0); gl.drawBuffers([gl.NONE]);
    // an upright box around the city as the sun sees it
    const d = [-SUN[0], -SUN[1], -SUN[2]], v = viewMat([0, 400, 0], d); let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (const x of [-250, 250]) for (const y of [150, 670]) for (const z of [-2, 40]) for (let k = 0; k < 3; k++) { const q = v[k] * x + v[4 + k] * y + v[8 + k] * z + v[12 + k]; lo[k] = Math.min(lo[k], q); hi[k] = Math.max(hi[k], q); }
    const o = new Float32Array(16); for (let k = 0; k < 3; k++) { const s = k === 2 ? -1 : 1; o[k * 5] = s * 2 / (hi[k] - lo[k]); o[12 + k] = -s * (hi[k] + lo[k]) / (hi[k] - lo[k]); } o[15] = 1;
    this.sm = { t, f, S, m: mul4(o, v) };
    gl.viewport(0, 0, S, S); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 3);
    K.use(this.P('depthB')); gl.uniformMatrix4fv(K.cur.uVP, false, this.sm.m); gl.bindVertexArray(this.city.v); gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, this.city.n);
    K.use(this.P('depthG')); gl.uniformMatrix4fv(K.cur.uVP, false, this.sm.m); gl.bindVertexArray(this.ground.v); gl.drawElements(gl.TRIANGLES, this.ground.n, gl.UNSIGNED_INT, 0); gl.disable(gl.POLYGON_OFFSET_FILL);
  },

  // a barrel that is gone has no size any more, in the picture and in the shadow map
  barrels() {
    const gl = this.gl, first = City.boxes.indexOf(City.barrels[0].boxes[0]); this.stale = false;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.city.b);
    for (let i = first; i < City.boxes.length; i++) { const b = City.boxes[i], o = i * 16; this.city.d.set(b.gone ? [0, 0, 0] : b.h, o + 4); }
    gl.bufferSubData(gl.ARRAY_BUFFER, first * 64, this.city.d, first * 16);
    this.shadow(true);
  },

  // ---------- particles ----------
  // a mark that stays: 96 of them, the oldest goes first
  decal(p, n, r, kind) {
    const gl = this.gl, o = this.di * 8; this.dd.set([p[0] + n[0] * 0.05, p[1] + n[1] * 0.05, p[2] + n[2] * 0.05, r, n[0], n[1], n[2], kind], o);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.db); gl.bufferSubData(gl.ARRAY_BUFFER, o * 4, this.dd, o, 8);
    this.di = (this.di + 1) % 96; this.dn = Math.min(96, this.dn + 1);
  },
  spawn(p, v, life, s0, s1, kind, col, a, delay = 0) { this.pend.push([p[0], p[1], p[2], Game.t + delay, v[0], v[1], v[2], life, s0, s1, kind, Math.random(), col[0], col[1], col[2], a]); },
  burst(n, p, dir, spread, sp, life, s0, s1, kind, col, a) { for (let i = 0; i < n; i++) { const k = rand(0.3, 1) * sp; this.spawn(p, [(dir[0] + rand(-spread, spread)) * k, (dir[1] + rand(-spread, spread)) * k, (dir[2] + rand(-spread, spread)) * k], life * rand(0.6, 1.2), s0 * rand(0.7, 1.3), s1 * rand(0.7, 1.3), kind, col, a); } },
  handle(name, a, b) {
    if (name === 'barrel' || name === 'restock') this.stale = true;
    if (!this.on) return; const dust = [0.5, 0.4, 0.31];
    if (name === 'start') { this.flash = 0; this.pend.length = 0; this.dn = this.di = 0; }
    if (name === 'shot') { this.flash = 1; this.lens = [rand(-0.05, 0.05), -0.22]; }
    if (name === 'impact') {                                                       // what flies depends on what was struck
      const n = a.n, p = a.p; this.decal(p, n, a.mat === 'tin' ? 0.11 : 0.17, a.mat === 'earth' ? 3 : 0);
      if (a.mat === 'tin') { this.burst(22, p, n, 0.8, 18, 0.45, 0.04, 0.02, 2, [1, 0.75, 0.35], 1); this.burst(3, p, n, 0.4, 3, 0.9, 0.15, 0.7, 3, [0.16, 0.14, 0.13], 0.4); }
      else if (a.mat === 'earth') { this.burst(10, p, [n[0], n[1], n[2] + 0.6], 0.35, 7, 2, 0.25, 1.9, 3, [0.36, 0.25, 0.16], 0.65); this.burst(9, p, n, 0.6, 8, 0.8, 0.07, 0.06, 4, [0.1, 0.07, 0.045], 1); }
      else { const brick = a.mat === 'brick'; this.burst(9, p, n, 0.5, 5, 1.5, 0.22, 1.5, 3, brick ? [0.45, 0.17, 0.09] : [0.55, 0.52, 0.48], 0.65); this.burst(9, p, n, 0.6, 10, 0.8, 0.055, 0.045, 4, brick ? [0.22, 0.06, 0.03] : [0.24, 0.22, 0.2], 1); this.burst(5, p, n, 0.7, 14, 0.3, 0.03, 0.02, 2, [1, 0.6, 0.25], 1); }
    }
    // the air the bullet tore up, seen through the scope: it shows where a miss went
    if (name === 'flight' && Game.aimed()) { const d = sub(a.p, a.q); for (let i = 0; i < 3; i++) { const p = add(a.q, d, i / 3); if (len(sub(p, City.eye)) > 30) this.spawn(p, [rand(-0.7, 0.7), rand(-0.7, 0.7), rand(-0.4, 0.8)], 0.4, 0.04, 0.2, 3, [0.85, 0.8, 0.75], 0.085, -0.0055 * i); } }
    // blood on whatever stands behind, or on the ground below
    if (name === 'hit' && a.zone !== 'plate') { const back = City.cast(a.p, add(a.p, b, 7)), g = City.ground(a.p[0], a.p[1]), sl = City.slope(a.p[0], a.p[1]), kind = a.m.kind === 'spitter' ? 2 : 1;
      if (back && back.barrel === undefined) this.decal(back.p, back.n, rand(0.5, 0.8), kind); else this.decal([a.p[0] + b[0] * 1.2, a.p[1] + b[1] * 1.2, City.ground(a.p[0] + b[0] * 1.2, a.p[1] + b[1] * 1.2)], norm([-sl[0], -sl[1], 1]), rand(0.55, 0.85), kind); }
    if (name === 'hit') { const p = a.p, red = a.m.kind === 'spitter' ? [0.2, 0.3, 0.04] : [0.16, 0.012, 0.008], k = a.zone === 'head' ? 1.6 : 1; if (a.zone === 'plate') this.burst(16, p, [-b[0], -b[1], 0.3], 0.8, 16, 0.4, 0.03, 0.02, 2, [1, 0.7, 0.3], 1); else { this.burst(10 * k, p, b, 0.35, 5, 0.8, 0.12, 0.7 * k, 3, red, 0.75); this.burst(14 * k, p, [b[0], b[1], 0.4], 0.45, 7, 1.1, 0.055, 0.04, 4, red, 1); } }
    if (name === 'blast' || name === 'shotdown') { const g = [0.45, 0.7, 0.12], r = name === 'blast' ? b : 2.5; this.burst(16, a, [0, 0, 0.5], 1, r * 1.6, 1.4, 0.6, r * 0.45, 5, g, 0.55); this.burst(24, a, [0, 0, 0.8], 1, r * 2, 1.2, 0.07, 0.05, 2, [0.6, 1, 0.2], 1); this.burst(8, a, [0, 0, 0.7], 0.7, 4, 3, 0.8, r * 0.6, 3, [0.24, 0.23, 0.14], 0.5); }
    if (name === 'barrel') { this.burst(14, a, [0, 0, 0.6], 1, 9, 0.8, 1.4, 4.5, 1, [1, 0.5, 0.2], 0.9); this.burst(30, a, [0, 0, 0.7], 1, 22, 1.1, 0.08, 0.05, 2, [1, 0.6, 0.2], 1); this.burst(12, a, [0, 0, 0.9], 0.7, 7, 3.5, 1, 6, 3, [0.09, 0.075, 0.07], 0.75); }
    if (name === 'splash') { const p = [0, 1.6, City.eye[2] - 0.9]; this.shake = 1; this.burst(22, p, [0, -0.2, 0.7], 1, 6, 1, 0.3, 1.4, 5, [0.45, 0.7, 0.12], 0.6); this.burst(30, p, [0, 0, 0.8], 1, 8, 1, 0.05, 0.04, 2, [0.6, 1, 0.2], 1); }
    if (name === 'hurt') this.shake = 1;
  },
  flush() {
    const gl = this.gl; if (!this.pend.length) return; gl.bindBuffer(gl.ARRAY_BUFFER, this.pb);
    for (const p of this.pend) { gl.bufferSubData(gl.ARRAY_BUFFER, this.ring * 64, new Float32Array(p)); if (++this.ring >= this.MAXP) this.ring = this.loopN; } this.pend.length = 0;
  },

  // ---------- the sniper and the rifle ----------
  figure(yaw, pitch, up) {
    const A = this.selfD; let n = 0; const pl = [-1e3, 0, 0], G = Game, k = smooth(0, 1, G.duck), e = City.eye, base = [e[0] - 0.12 * Math.cos(yaw), e[1] - 0.16, e[2] - EYE_H], co = Math.cos(yaw), si = Math.sin(yaw), side = [co, -si, 0];
    const W = (x, y, z) => [base[0] + x * co + y * si, base[1] - x * si + y * co, base[2] + z];
    // the upper body: kneeling takes it down and forward over the rifle
    const T = (x, y, z) => W(x, y + k * 0.1 * clamp(z - 0.95, 0, 1), z - k * 0.6);
    // a leg joint, standing or kneeling
    const L = (a, b) => W(...mix3(a, b, k));
    const put = (a, b, rx, ry, cap, col, glow = 0, s = side) => putLump(A, n++, a, b, rx, ry, cap, s, col, glow || -1, pl, 0.37);
    const cloak = [0.062, 0.052, 0.043], cloth = [0.05, 0.045, 0.042], skin = [0.32, 0.21, 0.15], strap = [0.07, 0.05, 0.035], boot = [0.035, 0.026, 0.02], canvas = [0.095, 0.085, 0.05], glove = [0.1, 0.065, 0.04];
    const breathe = Math.sin(G.t * 1.5) * 0.008, shade = (c, m) => [c[0] * m, c[1] * m, c[2] * m];
    // legs: the left foot forward, the right knee goes to the ground
    for (const [sx, hip, hipK, knee, kneeK, ankle, ankleK, toe, toeK] of [
      [-1, [-0.16, 0.12, 0.95], [-0.15, -0.02, 0.45], [-0.2, 0.22, 0.52], [-0.2, 0.3, 0.52], [-0.2, 0.1, 0.11], [-0.2, 0.28, 0.1], [-0.21, 0.3, 0.045], [-0.21, 0.48, 0.045]],
      [1, [0.12, -0.08, 0.95], [0.13, -0.08, 0.44], [0.2, -0.16, 0.5], [0.2, 0.02, 0.09], [0.22, -0.32, 0.11], [0.22, -0.42, 0.11], [0.25, -0.14, 0.045], [0.23, -0.52, 0.05]]]) {
      const H = L(hip, hipK), K = L(knee, kneeK), F = L(ankle, ankleK), t = L(toe, toeK);
      put(H, K, 0.12, 0.13, 0.05, cloth); put(K, F, 0.085, 0.095, 0.04, cloth); put(add(K, [0, 0, -0.01]), add(K, [0, 0, 0.02]), 0.085, 0.085, 0.04, strap);   // thigh, shin, knee pad
      put(add(F, [0, 0, 0.09]), add(F, [0, 0, -0.04]), 0.078, 0.085, 0.03, boot); put(add(F, [0, 0, -0.045]), t, 0.068, 0.055, 0.045, boot); put(add(F, [0, 0, -0.082]), add(t, [0, 0, -0.022]), 0.076, 0.022, 0.06, shade(boot, 0.5));   // shaft, foot, sole
    }
    // trunk and cloak
    put(T(0, -0.03, 0.95), T(-0.02, 0.02, 1.3), 0.19, 0.14, 0.12, cloak); put(T(-0.13, 0.02, 1.41 + breathe), T(0.13, 0, 1.41 + breathe), 0.125, 0.135, 0.12, cloak, 0, [0, 0, 1]);
    // the cloak hangs in five strips from the shoulders and moves with the wind
    for (let i = -2; i <= 2; i++) { const sw = Math.sin(G.t * 1.9 + i * 0.9) * 0.035 + (G.wind + 1.5) * 0.012, m = 1 + 0.18 * (i & 1); put(T(i * 0.082, -0.1 + Math.abs(i) * 0.03, 1.42), T(i * 0.125 + sw, -0.24 + Math.abs(i) * 0.05, 0.62 + Math.abs(i) * 0.05), 0.085, 0.045, 0.05, shade(cloak, m)); }
    // the pack over the cloak: sack, lid, a side pocket, the rolled mat on top, two straps
    put(T(0, -0.25, 1.06), T(0, -0.23, 1.36), 0.135, 0.085, 0.05, canvas, 0, side); put(T(-0.08, -0.27, 1.34), T(0.08, -0.27, 1.34), 0.07, 0.085, 0.05, shade(canvas, 0.75), 0, [0, 0, 1]);
    put(T(0.14, -0.24, 1.08), T(0.14, -0.24, 1.19), 0.045, 0.05, 0.03, shade(canvas, 0.85)); put(T(-0.16, -0.22, 1.48), T(0.16, -0.22, 1.48), 0.06, 0.06, 0.04, [0.11, 0.06, 0.035], 0, [0, 0, 1]);
    for (const x of [-0.11, 0.11]) put(T(x, -0.2, 1.52), T(x * 1.05, -0.31, 1.3), 0.018, 0.012, 0.03, boot);
    put(T(-0.17, 0, 1.47), T(0.17, 0, 1.47), 0.075, 0.15, 0.06, [0.17, 0.052, 0.03], 0, [0, 0, 1]);                       // red scarf: you find yourself at a glance
    // rifle: held low while looking around, at the shoulder when the scope is up; kneeling it rests on the bags
    const look = dirOf(yaw, pitch * up - (1 - up) * 0.42), f = norm(mix3(look, dirOf(yaw, -0.02), k));
    const hd = T(0.05 + up * 0.03, 0.08, 1.61 + breathe), hood = shade(cloak, 1.25);
    put(add(hd, f, -0.035), add(hd, [0, 0, 0.055]), 0.115, 0.125, 0.095, hood); put(add(hd, f, 0.055), add(hd, f, 0.07), 0.072, 0.082, 0.055, skin);
    // the hood: a brim over the face, its sides, and the point that falls down the neck
    put(add(add(hd, side, -0.07), [0, 0, 0.085]), add(add(hd, side, 0.07), [0, 0, 0.085]), 0.04, 0.085, 0.03, hood, 0, f);
    for (const x of [-0.092, 0.092]) put(add(add(hd, side, x), [0, 0, 0.05]), add(add(hd, side, x * 0.9), [0, 0, -0.08]), 0.03, 0.075, 0.03, hood, 0, f);
    put(add(add(hd, f, -0.11), [0, 0, 0.02]), add(add(hd, f, -0.16), [0, 0, -0.12]), 0.07, 0.04, 0.03, hood);
    const hold = mix3(W(0.17, 0.12, lerp(1.2, 1.46, up)), W(0.17, -0.02, 0.73), k), r = norm(cross(f, [0, 0, 1])), u = cross(r, f), at = (a, b, c) => add(add(add(hold, f, a), r, b), u, c);
    const gun = this.gun.d, steel = [0.075, 0.07, 0.068], wood = [0.14, 0.085, 0.05], rag = [0.2, 0.075, 0.04]; let g = 0;
    const m = [r[0], r[1], r[2], f[0], f[1], f[2], u[0], u[1], u[2]], tr = m[0] + m[4] + m[8]; let q;
    if (tr > 0) { const s = Math.sqrt(tr + 1) * 2; q = [(m[5] - m[7]) / s, (m[6] - m[2]) / s, (m[1] - m[3]) / s, s / 4]; } else if (m[0] > m[4] && m[0] > m[8]) { const s = Math.sqrt(1 + m[0] - m[4] - m[8]) * 2; q = [s / 4, (m[3] + m[1]) / s, (m[6] + m[2]) / s, (m[5] - m[7]) / s]; } else if (m[4] > m[8]) { const s = Math.sqrt(1 + m[4] - m[0] - m[8]) * 2; q = [(m[3] + m[1]) / s, s / 4, (m[7] + m[5]) / s, (m[6] - m[2]) / s]; } else { const s = Math.sqrt(1 + m[8] - m[0] - m[4]) * 2; q = [(m[6] + m[2]) / s, (m[7] + m[5]) / s, s / 4, (m[1] - m[3]) / s]; }
    const part = (a, b, c, hx, hy, hz, col) => { const p = at(a, b, c); gun.set([p[0], p[1], p[2], p[0], hx, hy, hz, p[1], ...q, ...col, 0.3], g++ * 16); };
    // the bolt: the right hand lifts the knob, pulls it back, rams it home and returns to the grip
    const work = G.reload > 0 ? smooth(0.7, 1, 1 - G.reload / RIFLE.reload) : G.bolt > 0 ? 1 - G.bolt / RIFLE.bolt : 0;
    const onBolt = smooth(0, 0.18, work) * (1 - smooth(0.82, 1, work)), lift = smooth(0.18, 0.3, work) * (1 - smooth(0.7, 0.82, work)), pull = smooth(0.3, 0.47, work) * (1 - smooth(0.52, 0.68, work));
    const knob = [0.2 - pull * 0.11, 0.05 + lift * 0.006, 0.01 + lift * 0.045];
    // reloading: the empty magazine drops out, the left hand brings a full one from the belt
    const load = G.reload > 0 ? 1 - G.reload / RIFLE.reload : -1, out = load < 0 ? 0 : smooth(0.12, 0.3, load) * (1 - smooth(0.42, 0.62, load)), onMag = load < 0 ? 0 : smooth(0, 0.14, load) * (1 - smooth(0.66, 0.78, load));
    const mag = [0.27 - out * 0.12, -out * 0.07, -0.09 - out * 0.3];
    part(-0.07, 0, -0.04, 0.022, 0.13, 0.055, wood); part(-0.21, 0, -0.045, 0.026, 0.018, 0.064, steel); part(0.02, 0, 0.022, 0.019, 0.07, 0.022, wood);   // stock, butt plate, cheek rest
    part(0.32, 0, 0, 0.027, 0.23, 0.036, steel); part(0.66, 0, -0.014, 0.025, 0.21, 0.028, wood); part(1.07, 0, 0.012, 0.0125, 0.4, 0.0125, steel); part(1.5, 0, 0.012, 0.027, 0.07, 0.022, steel);
    part(...mag, 0.017, 0.045, 0.062, steel);
    part(0.3, 0, 0.085, 0.022, 0.16, 0.022, steel); part(0.48, 0, 0.085, 0.032, 0.048, 0.032, steel); part(0.12, 0, 0.085, 0.028, 0.042, 0.028, steel);        // scope
    part(...knob, 0.032, 0.011, 0.011, steel);
    part(1.0, 0, 0.012, 0.022, 0.085, 0.022, rag);                                                                                                               // cloth wound round the barrel
    // bipod: folded along the barrel, down on the bags when kneeling
    for (const x of [-0.045, 0.045]) { if (k > 0.6) part(0.86, x, -0.1, 0.008, 0.008, 0.105, steel); else part(0.76, x * 0.7, -0.045, 0.008, 0.105, 0.008, steel); }
    if (load > 0.12 && load < 0.5) part(0.27, 0, -0.39 - (load - 0.12) * 2.6, 0.017, 0.045, 0.062, steel);                                                       // the empty one falling
    this.gun.n = g; this.muzzle = at(1.6, 0, 0.012);
    // arms and gloved hands
    const belt = T(-0.2, 0.08, 0.98), grip = at(0.1, 0.02, -0.08), rest = at(0.6, -0.02, -0.05);
    const hR = mix3(grip, at(knob[0], knob[1] + 0.045, knob[2]), onBolt), hL = mix3(rest, load > 0.3 && load < 0.5 ? mix3(at(...mag), belt, Math.sin((load - 0.3) / 0.2 * Math.PI)) : at(mag[0], mag[1], mag[2] - 0.07), onMag);
    for (const [sx, sh, hand] of [[1, T(0.2, 0.02, 1.4), hR], [-1, T(-0.2, 0.04, 1.4), hL]]) {
      const el = add(mix3(sh, hand, 0.5), [sx * co * (sx > 0 ? 0.13 : 0.08), -sx * si * (sx > 0 ? 0.13 : 0.08), -0.135]);
      put(sh, el, 0.075, 0.075, 0.05, cloak); put(el, hand, 0.055, 0.055, 0.04, cloth); put(mix3(el, hand, 0.82), mix3(el, hand, 0.9), 0.052, 0.052, 0.02, strap);   // cuff
      put(hand, add(hand, f, 0.035), 0.042, 0.036, 0.022, glove); put(add(hand, f, 0.045), add(add(hand, f, 0.075), u, -0.015), 0.036, 0.022, 0.016, glove); put(add(hand, u, 0.015), add(add(hand, f, 0.055), u, 0.03), 0.014, 0.014, 0.012, glove);   // palm, fingers, thumb
    }
    for (const b of this.rockList) putLump(A, n++, b[0], b[1], b[2], b[3], b[4], b[6], b[5], -1, pl, b[2] * 3.7);
    this.self.n = n;
  },

  // ---------- one picture ----------
  camera() {
    const G = Game, [y, p] = G.aim(), f = dirOf(y, p); let s = G.scope; s = s * s * (3 - 2 * s);
    if (G.state === 'menu') { const a = Math.sin(this.time * 0.05) * 0.1 - 0.13, q = dirOf(a, -0.2); return { eye: add(City.eye, [-1.75, -4.3, 0.75]), f: q, fov: VIEW.fov, s: 0 }; }
    const eye = mix3(G.behind(y, p), G.eye(), s);
    // the zoom counts for the lens circle, not for the whole window
    const k = this.H / (2 * this.rad), wide = Math.tan(VIEW.fov / 2), tight = Math.tan(VIEW.fov / 2) / G.z * k;
    return { eye, f, fov: 2 * Math.atan(Math.exp(lerp(Math.log(wide), Math.log(G.scope >= 1 ? tight : Math.max(tight, wide / 3)), s))), s };
  },
  // radians per pixel of the window at the centre of the picture
  perPixel() { const c = this.camera(); return 2 * Math.tan(c.fov / 2) / innerHeight; },
  // towards the mood of the rules, over three seconds
  light(dt) {
    const want = Game.state === 'menu' ? 'dusk' : Game.mood;
    if (want !== this.mood) { this.from = this.air || AIR[want]; this.mood = want; this.blend = 0; }
    if (this.blend >= 1) return; this.blend = Math.min(1, this.blend + dt / 3); const a = AIR[want], o = this.from, t = smooth(0, 1, this.blend), air = {};
    for (const k in a) air[k] = a[k].length ? a[k].map((v, i) => lerp(o[k][i], v, t)) : lerp(o[k], a[k], t);
    this.air = air;
  },
  draw(dt) {
    if (!this.on) return; if (this.stale) this.barrels(); const gl = this.gl, K = this.K, G = Game; this.time = (this.time || 0) + dt; this.light(dt); const air = this.air;
    const cam = this.camera(), inside = G.scope >= 1; this.flash = Math.max(0, this.flash - dt * 9); this.shake = Math.max(0, this.shake - dt * 2.2); const kl = Math.exp(-dt * 8); this.lens[0] *= kl; this.lens[1] *= kl;
    let f = cam.f; if (this.shake > 0) { const a = this.shake * this.shake * 0.018; f = norm(add(f, [rand(-a, a), 0, rand(-a, a)])); }
    const eye = cam.eye, asp = this.W / this.H, VP = mul4(perspMat(cam.fov, asp, inside ? 1.5 : 0.25, 2400), viewMat(eye, f)), r = norm(cross(f, [0, 0, 1])), u = cross(r, f), th = Math.tan(cam.fov / 2);
    // moving instances
    if (this.flash > 0.95 && !inside) this.flash = 0.95;
    const extra = [], tr = (a, b, rad, col, gl_) => { const o = new Float32Array(LF); putLump(o, 0, a, b, rad, rad, rad, [1, 0, 0], col, gl_, [-1e3, 0, 0], 0); extra.push(o); };
    for (const b of G.bullets) { const d = len(sub(b.p, eye)); tr(add(b.p, sub(b.q, b.p), 1.3), b.p, 0.012 + d * 0.00022, [1, 0.72, 0.4], 0.75); }
    for (const l of Horde.spits) { tr(l.p, add(l.p, [0, 0, 0.1]), 0.42, KINDS.spitter.glow, 1); if (Math.random() < 0.7) this.spawn(l.p, [rand(-0.4, 0.4), rand(-0.4, 0.4), rand(-0.4, 0.4)], 1.1, 0.3, 0.9, 5, [0.35, 0.55, 0.1], 0.4); }
    // ash driving past on the wind
    if (air.ash > 0.3 && G.state === 'play') for (let i = 0; i < 3; i++) if (Math.random() < air.ash * dt * 45) { const d = inside ? rand(60, 250) : rand(5, 70), side = rand(-0.5, 0.5) * d * (inside ? 0.25 : 1.6); this.spawn([eye[0] + f[0] * d + r[0] * side - G.wind * 0.6, eye[1] + f[1] * d + r[1] * side, eye[2] + f[2] * d + rand(-0.2, 0.3) * d * (inside ? 0.4 : 1)], [G.wind * 1.2 + 2, rand(-0.6, 0.6), rand(-0.9, 0.3)], 1.6, d * 0.0022, d * 0.0022, 3, [0.3, 0.25, 0.22], 0.55); }
    this.flush();
    const n = Math.min(Horde.n, this.horde.cap - extra.length); gl.bindBuffer(gl.ARRAY_BUFFER, this.horde.b); if (n) gl.bufferSubData(gl.ARRAY_BUFFER, 0, Horde.lumps, 0, n * LF); extra.forEach((e, i) => gl.bufferSubData(gl.ARRAY_BUFFER, (n + i) * LF * 4, e));
    const [ay, ap] = G.state === 'menu' ? [Math.sin(this.time * 0.05) * 0.25, -0.1] : G.aim(), self = G.scope < 0.75; if (self) { this.figure(ay, ap, smooth(0, 0.7, G.scope)); gl.bindBuffer(gl.ARRAY_BUFFER, this.self.b); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.selfD, 0, this.self.n * LF); gl.bindBuffer(gl.ARRAY_BUFFER, this.gun.b); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.gun.d); }

    K.bind(this.rt.f, this.W, this.H); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LEQUAL); gl.disable(gl.BLEND); gl.clearStencil(0); gl.clear(gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    const sky = () => { const c = K.cur; for (const k in air) if (k[0] === 'u') { if (air[k].length) K.f3(k, air[k]); else K.f1(k, air[k]); } K.f3('uMuz', this.muzzle || [0, 0, 0]); K.f1('uMuzK', this.flash * air.muz); };
    const use = (k) => { K.use(this.P(k)); sky(); const c = K.cur; if (c.uVP) gl.uniformMatrix4fv(c.uVP, false, VP); if (c.uSM) gl.uniformMatrix4fv(c.uSM, false, this.sm.m); if (c.uFire) gl.uniform4fv(c.uFire, this.fires); K.f3('uEye', eye); K.f3('uSun', SUN); K.f1('uFogK', inside ? air.scopeK : 1); K.f1('uT', G.t); K.tex(0, 'uN', this.noise); K.tex(1, 'uS', this.sm.t); K.f3('uR', r); K.f3('uU', u); };
    const lumps = (o, c) => { gl.bindVertexArray(o.v); gl.drawArraysInstanced(gl.TRIANGLES, 0, this.ballN, c); };
    gl.enable(gl.CULL_FACE);
    use('box'); gl.bindVertexArray(this.city.v); gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, this.city.n); if (self) { gl.bindVertexArray(this.gun.v); gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, this.gun.n); }
    use('ground'); gl.bindVertexArray(this.ground.v); gl.drawElements(gl.TRIANGLES, this.ground.n, gl.UNSIGNED_INT, 0); gl.disable(gl.CULL_FACE);
    use('lump'); if (n + extra.length) lumps(this.horde, n + extra.length); if (self) lumps(this.self, this.self.n);
    K.use(this.P('sky')); sky(); K.f3('uSun', SUN); K.f1('uT', G.t); K.tex(0, 'uN', this.noise); K.f3('uF', f); K.f3('uR', [r[0] * th * asp, r[1] * th * asp, r[2] * th * asp]); K.f3('uU', [u[0] * th, u[1] * th, u[2] * th]); K.tri();
    // shadows of the living and the dead: each spot is darkened once
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    if (n) { gl.enable(gl.STENCIL_TEST); gl.stencilFunc(gl.EQUAL, 0, 255); gl.stencilOp(gl.KEEP, gl.KEEP, gl.INCR); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-2, -4); use('cast'); lumps(this.horde, n); gl.disable(gl.POLYGON_OFFSET_FILL); gl.disable(gl.STENCIL_TEST); }
    if (this.dn) { gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-3, -6); use('decal'); gl.bindVertexArray(this.dv); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.dn); gl.disable(gl.POLYGON_OFFSET_FILL); }
    use('part'); K.f1('uWind', 1.6 + G.wind); gl.bindVertexArray(this.pv); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.MAXP);
    // eyes: the dots by which you find them from the ridge
    let g = 0; const px = this.H / 2 / th;
    for (const m of Horde.list) { if (m.dead || g > 190) continue; const h = m.J[HEAD], look = Math.cos(m.yaw - Math.atan2(eye[0] - h[0], eye[1] - h[1])), k = Math.max(air.eyeK, 0.4 + 0.6 * smooth(-0.1, 0.7, look)) + m.charge * 1.5; if (k > 0) this.gd.set([h[0], h[1] - 0.2, h[2] + 0.05, (inside ? 0.34 : 0.9 + m.charge) * air.eyeS, ...m.K.glow, (inside ? 0.3 : 0.55) * k * air.eyeA], g++ * 8); }
    if (this.flash > 0 && self) this.gd.set([...this.muzzle, 1.3, 1, 0.6, 0.25, this.flash * 5], g++ * 8);
    if (g) { gl.bindBuffer(gl.ARRAY_BUFFER, this.gb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.gd, 0, g * 8); use('glint'); K.f1('uPx', px); K.f1('uMin', (inside ? air.eyeMin : 8.5) * this.H / 1000); gl.bindVertexArray(this.gv); gl.drawArrays(gl.POINTS, 0, g); }
    gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);

    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.rt.f); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.hf); gl.blitFramebuffer(0, 0, this.W, this.H, 0, 0, this.W, this.H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    const bl = this.LV[this.level].bloom, B = this.blooms;
    if (bl) {
      K.use(this.P('down')); B.forEach((b, i) => { K.bind(b.f, b.w, b.h); K.tex(0, 'uA', i ? B[i - 1].t : this.hdr); K.f1('uCut', i ? 0 : 1.05); K.tri(); });
      K.use(this.P('up')); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); for (let i = B.length - 1; i > 0; i--) { K.bind(B[i - 1].f, B[i - 1].w, B[i - 1].h); K.tex(0, 'uA', B[i].t); K.tri(); } gl.disable(gl.BLEND);
    }
    K.bind(null, this.W, this.H); K.use(this.P('lens')); K.tex(0, 'uA', this.hdr); K.tex(1, 'uB', B[0].t); K.tex(2, 'uN', this.noise); K.f2('uRes', this.W, this.H); K.f2('uOff', this.lens[0] + G.sway[0] * 30, this.lens[1] + G.sway[1] * 30 - G.kick * 9);
    this.iris = inside ? Math.min(1, (this.iris || 0) + dt * 5) : 0; K.f1('uRad', this.rad); K.f1('uScope', inside ? Math.max(0.05, this.iris) : 0); K.f1('uFlash', this.flash); K.f1('uHurt', Math.max(G.hurt, G.state === 'play' && G.hp < 30 ? 0.3 + 0.1 * Math.sin(this.time * 5) : 0)); K.f1('uT', this.time); K.f1('uDuck', G.duck); K.f1('uDry', G.state === 'over' ? 1 : 0); K.f1('uBl', bl ? 1 : 0); K.tri();
    if (gl.getError && this.check) { const e = gl.getError(); if (e) throw new Error('GL error ' + e); }
  },
  // window coordinates of a point in the world, or null behind the camera
  project(p) { const c = this.camera(), d = sub(p, c.eye), r = norm(cross(c.f, [0, 0, 1])), u = cross(r, c.f), z = dot(d, c.f); if (z < 0.1) return null; const k = innerHeight / 2 / Math.tan(c.fov / 2) / z; return [innerWidth / 2 + dot(d, r) * k, innerHeight / 2 - dot(d, u) * k, z]; }
};
Game.listeners.push((n, a, b) => View.handle(n, a, b));
