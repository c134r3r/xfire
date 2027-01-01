'use strict';
// ============================================================
// LONGSHOT - the picture (WebGL2 on the toolkit of shared/forge.js)
// One scene, two cameras. Order: static shadow map (again when a barrel goes), ground, boxes,
// figures (one shader, one texture with the bones of everything that moves),
// lumps (tracers, spit), sky, the figures' shadows on the ground (stencil),
// particles, glints, then bloom and the lens. The lens is a real picture at the real zoom, so what
// lies under the crosshair is what the bullet is sent to.
// ============================================================
// low, from the left and a little ahead: every wall has a lit and a shaded side, and the streets lie in long shadows
const SUN = norm([-0.80, 0.50, 0.34]);
const GLSL = `
uniform vec3 uEye,uSun,uSunC,uFogC,uFogB,uGlowC,uAmbLo,uAmbHi; uniform float uFogK,uFogD,uShade,uFireK,uMuzK,uT; uniform vec3 uMuz; uniform sampler2D uN; uniform highp sampler2DShadow uS; uniform mat4 uSM; uniform vec4 uFire[8];
// the air: warm towards the sun, cool away from it
vec3 haze(vec3 v){ float s=max(dot(v,uSun),0.), a=.5+.5*dot(normalize(v.xy+vec2(1e-4,0.)),normalize(uSun.xy)); return mix(uFogB,uFogC,a*a*(3.-2.*a))+uGlowC*(pow(s,6.)*.42+pow(s,26.)*.45); }
vec3 fogged(vec3 c, vec3 P){ vec3 d=P-uEye; float l=length(d); vec3 v=d/l; float k=1.-exp(-l*uFogK*uFogD*exp(-max(P.z,0.)*.02)); return mix(c,haze(v),k); }
float sunlit(vec3 P, vec3 N){ vec4 q=uSM*vec4(P+N*.22,1.); vec3 s=q.xyz*.5+.5; if(any(lessThan(s,vec3(.002)))||any(greaterThan(s,vec3(.998)))) return 1.; float a=0.; float e=1./float(textureSize(uS,0).x);
  for(int i=0;i<5;i++){ vec2 o=i==0?vec2(0.):vec2(i<3?-1.:1.,i%2==0?-1.:1.)*.8; a+=texture(uS,vec3(s.xy+o*e,s.z-.0007)); } return a/5.; }
vec3 lit(vec3 alb, vec3 N, vec3 P, float ao, float sh){
  vec3 amb=mix(uAmbLo,uAmbHi,N.z*.5+.5)*ao; vec3 c=alb*(amb+uSunC*max(dot(N,uSun),0.)*sh);
  for(int i=0;i<8;i++){ vec3 d=uFire[i].xyz-P; float r=uFire[i].w, l2=dot(d,d); if(l2>r*r) continue; float f=1.-sqrt(l2)/r; c+=alb*vec3(3.2,1.15,.28)*uFireK*f*f*(max(dot(N,normalize(d)),0.)+.2)*(.8+.3*sin(uT*9.+float(i)*4.)*sin(uT*5.3+float(i))); }
  if(uMuzK>0.){ vec3 d=uMuz-P; float l=length(d), f=max(0.,1.-l/45.); c+=alb*vec3(3.,1.9,.9)*uMuzK*f*f*(max(dot(N,d/max(l,.01)),0.)+.25); }
  return c; }
`;
const VSB = `uniform mat4 uVP;`;
// a row of the bone texture holds one figure: 3 texels per bone, then tint + seed, ground plane, state, glow
// Bodies use 15 bones; behind them: 45-47 wounds, 48 heat + dye of the cloth, 49 shirt and where it ends.
const ROW = 64, ROWS_MAX = 256, ASH = 520, MARKS = 160;
const VSF = VSB + `uniform highp sampler2D uB; uniform int uRow; layout(location=0) in vec3 p; layout(location=1) in vec3 n; layout(location=2) in vec4 c; layout(location=3) in vec4 k;
mat3x4 bone(int b,int r){ return mat3x4(texelFetch(uB,ivec2(b*3,r),0),texelFetch(uB,ivec2(b*3+1,r),0),texelFetch(uB,ivec2(b*3+2,r),0)); }
mat3x4 pose(int r){ return k.z<.004?bone(int(k.x),r):bone(int(k.x),r)*(1.-k.z)+bone(int(k.y),r)*k.z; }
`;

// the light of each mood. View blends from one to the next
const AIR = {
  dusk:  { uSunC: [4.3, 2.05, 0.86], uFogC: [0.34, 0.158, 0.088], uFogB: [0.108, 0.098, 0.145], uGlowC: [1.25, 0.5, 0.16], uAmbLo: [0.105, 0.078, 0.078], uAmbHi: [0.205, 0.215, 0.31],
    uSkyHi: [0.045, 0.075, 0.155], uCloudA: [1.25, 0.52, 0.2], uCloudB: [0.10, 0.082, 0.125], uGlare: [1.1, 0.48, 0.16], uDisc: [22, 11, 4.4],
    uFogD: 0.00145, scopeK: 0.5, uShade: 1, uFireK: 1.2, muz: 0, eyeS: 1, eyeA: 1, eyeK: 0, eyeMin: 0, ash: 0, shaft: 1, wet: 1 },
  storm: { uSunC: [1.7, 1.15, 0.72], uFogC: [0.33, 0.215, 0.13], uFogB: [0.135, 0.115, 0.105], uGlowC: [0.5, 0.28, 0.11], uAmbLo: [0.115, 0.092, 0.08], uAmbHi: [0.26, 0.225, 0.205],
    uSkyHi: [0.085, 0.07, 0.065], uCloudA: [0.42, 0.28, 0.18], uCloudB: [0.075, 0.06, 0.057], uGlare: [0.5, 0.28, 0.12], uDisc: [1.2, 0.7, 0.35],
    uFogD: 0.0052, scopeK: 0.95, uShade: 0.8, uFireK: 1.2, muz: 0.1, eyeS: 1.3, eyeA: 1.5, eyeK: 0.8, eyeMin: 4.5, ash: 1, shaft: 0.7, wet: 0.3 },
  night: { uSunC: [0.36, 0.54, 0.98], uFogC: [0.026, 0.04, 0.078], uFogB: [0.010, 0.015, 0.032], uGlowC: [0.05, 0.085, 0.17], uAmbLo: [0.022, 0.028, 0.05], uAmbHi: [0.062, 0.088, 0.16],
    uSkyHi: [0.004, 0.008, 0.021], uCloudA: [0.10, 0.15, 0.27], uCloudB: [0.007, 0.010, 0.022], uGlare: [0.05, 0.09, 0.18], uDisc: [5.5, 6.6, 8.6],
    uFogD: 0.0021, scopeK: 0.55, uShade: 0.22, uFireK: 2, muz: 1, eyeS: 1.35, eyeA: 1.7, eyeK: 0.8, eyeMin: 4.5, ash: 0, shaft: 0.5, wet: 1 }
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
        H + G + `in vec3 P,Nn; out vec4 o; uniform sampler2D uOcc; uniform vec3 uSkyHi; uniform float uWet;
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
  col=mix(col,mix(tar*.8,vec3(.165,.145,.135)*(.8+.4*c.g),ash*.38),road*.95); col=mix(col,vec3(.035,.03,.028),road*soot*.6);
  float slab=step(.05,fract((g.x<g.y?P.y:P.x)*.5));
  col=mix(col,mix(vec3(.21,.19,.175),vec3(.12,.10,.09),soot)*(.8+.4*c.g)*(.75+.25*slab),walk*.85);
  float e=.012; vec2 bm=vec2(texture(uN,P.xy*.53+vec2(e,0.)).g-texture(uN,P.xy*.53).g,texture(uN,P.xy*.53+vec2(0.,e)).g-texture(uN,P.xy*.53).g)*1.5;
  N=normalize(N-vec3(bm,0.));
  float occ=texture(uOcc,vec2(P.x/560.+.5,(P.y-130.)/560.)).r, ao=1.-.62*occ, s=sunlit(P,normalize(Nn));
  // water stands on the road: dark at its rim, a mirror in the middle
  float pool=smoothstep(.535,.60,texture(uN,p1*.019+.2).g*.62+b.g*.38)*uWet*road*(1.-walk)*step(.985,Nn.z/length(Nn)), rim=smoothstep(0.,.5,pool); col*=1.-.5*rim;
  vec3 c2=lit(col,N,P,ao,s);
  if(pool>.01){ vec3 V=normalize(uEye-P), M=normalize(vec3((c.g-.5)*.03,(b.r-.5)*.03,1.)), R=reflect(-V,M); float F=.05+.95*pow(1.-max(dot(V,M),0.),4.); float cl=texture(uN,R.xy/(R.z+.09)*.05+uT*.0006).g; vec3 sk=mix(haze(R),uSkyHi,smoothstep(.02,.4,R.z)); sk+=sk*smoothstep(.45,.65,cl)*.9;
    c2=mix(c2,sk*(.45+.55*ao),pool*F)+uSunC*pow(max(dot(R,uSun),0.),220.)*6.*s*pool; }
  o=vec4(fogged(c2,P),1.); }`],
      box: [H + VSB + `layout(location=0) in vec3 p; layout(location=1) in vec3 n; layout(location=2) in vec4 c; layout(location=3) in vec4 h; layout(location=4) in vec4 q; layout(location=5) in vec4 k;
out vec3 P,Nn,L,Ln; out float foot; flat out vec3 col; flat out vec3 mid; vec3 rot(vec3 v){ return v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v); }
void main(){ L=p*h.xyz; Ln=n; P=c.xyz+rot(L); Nn=rot(n); col=k.xyz; mid=vec3(c.w,h.w,k.w); foot=L.z+h.z; gl_Position=uVP*vec4(P,1.); }`,
        H + G + `in vec3 P,Nn,L,Ln; in float foot; flat in vec3 col; flat in vec3 mid; out vec4 o;
void main(){ vec3 N=normalize(Nn), a=abs(Ln); vec2 u=a.x>.5?L.yz:a.y>.5?L.xz:L.xy; u+=mid.z*37.;
  vec4 f=texture(uN,u*.31), g=texture(uN,vec2(P.x+P.y,P.z*.55)*.045+mid.z*.02);
  float in_=step(dot(N.xy,P.xy-mid.xy),-.01)*step(.001,abs(mid.x-P.x)+abs(mid.y-P.y))*(1.-step(.8,abs(N.z)));
  vec3 c=col*(.62+.5*f.g+.28*g.g); c*=1.-.45*smoothstep(.10,.03,f.b); c=mix(c,vec3(.045,.036,.032),smoothstep(.48,.72,g.r*.55+g.g*.55)*.82);
  float e=.02; vec2 b=vec2(texture(uN,u*.31+vec2(e,0.)).g-f.g,texture(uN,u*.31+vec2(0.,e)).g-f.g)*1.5; vec3 t=a.x>.5?vec3(0.,b):a.y>.5?vec3(b.x,0.,b.y):vec3(b,0.);
  N=normalize(N-t); float ao=mix(1.,.34,in_)*mix(1.,.55,step(N.z,-.7))*mix(.62,1.,clamp(foot*.42+step(.7,N.z),0.,1.));
  o=vec4(fogged(lit(c,N,P,ao,sunlit(P,normalize(Nn))),P),1.); }`],
      lump: [H + VSB + `layout(location=0) in vec3 p; layout(location=1) in vec3 ax; layout(location=2) in vec3 ay; layout(location=3) in vec3 az; layout(location=4) in vec3 c; layout(location=5) in vec4 k; layout(location=6) in vec4 g;
out vec3 P,Nn,L; flat out vec4 col; flat out float sd; void main(){ vec3 s=p*1.035; P=c+ax*s.x+ay*s.y+az*s.z; Nn=ax*p.x/dot(ax,ax)+ay*p.y/dot(ay,ay)+az*p.z/dot(az,az); L=vec3(p.x*length(ax),p.y*length(ay),p.z*length(az)); col=k; sd=g.w; gl_Position=uVP*vec4(P,1.); }`,
        H + G + `in vec3 P,Nn,L; flat in vec4 col; flat in float sd; out vec4 o;
void main(){ vec3 N=normalize(Nn), w=abs(normalize(L)); vec2 u=(w.x>w.y?L.yz:L.xz)*1.7+sd*7.; vec4 f=texture(uN,u); float e=.03;
  vec2 b=vec2(texture(uN,u+vec2(e,0.)).g-f.g,texture(uN,u+vec2(0.,e)).g-f.g); N=normalize(N+vec3(b.x,b.x*.5,b.y)*1.6);
  vec3 c=col.rgb*(.55+.8*f.g); c=mix(c,vec3(.16,.03,.018),smoothstep(.56,.74,texture(uN,u*.6+.4).g)*.75*step(-.01,col.a)*step(col.a,.01));
  vec3 v=normalize(uEye-P); float rim=pow(1.-max(dot(N,v),0.),3.);
  c=lit(c,N,P,.9,sunlit(P,N))+c*rim*uSunC*vec3(.5,.59,.76)*step(-.01,col.a); c=mix(c,col.rgb*(3.+2.*col.a),clamp(col.a,0.,1.)); o=vec4(fogged(c,P),1.); }`],
      fig: [H + VSF + `out vec3 P,Nn,Q,Qn; out vec4 C; flat out float mat; flat out vec4 T,X,W0,W1,W2,U,S; flat out vec3 G;
void main(){ int r=uRow+gl_InstanceID; mat3x4 m=pose(r); P=vec4(p,1.)*m; Nn=n*mat3(m); Q=p; Qn=n; T=texelFetch(uB,ivec2(60,r),0); X=texelFetch(uB,ivec2(62,r),0); G=texelFetch(uB,ivec2(63,r),0).rgb; C=vec4(c.rgb,k.w); mat=c.w;
  W0=texelFetch(uB,ivec2(45,r),0); W1=texelFetch(uB,ivec2(46,r),0); W2=texelFetch(uB,ivec2(47,r),0); U=texelFetch(uB,ivec2(48,r),0); S=texelFetch(uB,ivec2(49,r),0);
  if(X.z>0.){ float h=k.x==2.?1.-k.z:k.y==2.?k.z:0.; C.rgb=mix(C.rgb,vec3(.09,.008,.006),smoothstep(0.,.35,h)); } gl_Position=uVP*vec4(P,1.); }`,
        H + G + `in vec3 P,Nn,Q,Qn; in vec4 C; flat in float mat; flat in vec4 T,X,W0,W1,W2,U,S; flat in vec3 G; out vec4 o;
vec4 tri(vec3 q){ vec3 w=abs(normalize(Qn)); w=max(w-.25,0.); w/=w.x+w.y+w.z; return texture(uN,q.yz)*w.x+texture(uN,q.xz+.37)*w.y+texture(uN,q.xy+.71)*w.z; }
// a wound sits on the skin as it was built, so it moves with the body; what runs out of it runs down
vec2 gash(vec4 w, float n){ if(w.w<=0.) return vec2(0.); vec3 d=Q-w.xyz; float l=length(d); if(d.z<0.) d.z*=.42; float r=length(d)+n; return vec2(smoothstep(w.w,w.w*.62,r),smoothstep(.034,.018,l+n*.25)); }
void main(){ int m=int(mat+.5); float edge=step(.1,mat-float(m)); vec3 N=normalize(Nn), V=normalize(uEye-P); if(dot(N,V)<-.2&&m==1) N=-N; vec3 q=Q+T.w*3.1; vec4 f=tri(q*1.9), g=tri(q*7.3); vec3 c=C.rgb; float ao=C.a, ro=.6, me=0., wrap=0., h=0., env=.5; vec3 glow=vec3(0.);
  if(m==0&&S.a>0.){ float t=(f.g-.5)*.34+(g.r-.5)*.1, i=min(min(Q.z-S.a,1.475-Q.z+t*.3),.36-abs(Q.x))+t; if(i>0.){ m=1; c=S.rgb*(.55+C.r*1.5)*mix(.45,1.,smoothstep(0.,.02,i)); } else ao*=mix(.45,1.,smoothstep(0.,-.045,i)); }
  else if(m==1) c*=U.yzw;
  if(m==0){ c*=T.rgb*3.3; float ve=abs(f.b-.5), liv=smoothstep(.42,.66,f.g), sore=smoothstep(.62,.72,f.r*.65+g.g*.35); c=mix(c*vec3(1.0,1.02,.98),c*vec3(.60,.46,.54),liv*.8); c*=.74+.5*g.g; c=mix(c,c*vec3(.66,.44,.50),smoothstep(.03,.0,ve)*.45);
    c=mix(c,vec3(.075,.012,.009),sore*.75); c*=.4+.6*ao; c*=mix(.5,1.,smoothstep(.05,.42,Q.z)); ro=mix(.74,.42,max(sore,g.r*g.r)); wrap=1.; h=g.g*.004+f.g*.006+smoothstep(.05,.0,ve)*.0006; }
  else if(m==1){ float th=texture(uN,q.xz*vec2(31.,5.)).g+texture(uN,q.xy*vec2(5.,29.)).g-1., fo=texture(uN,vec2((q.x+q.y)*1.5,q.z*.55+q.x*.4)).g; c*=.82+.42*(fo-.5)*2.+.22*th+.25*(f.g-.5); c*=.55+.45*ao; float du=smoothstep(.1,.95,N.z)*.24+smoothstep(.55,.72,f.r*.6+g.g*.4)*.16; c=mix(c,vec3(.17,.125,.088),du); ro=.88; h=fo*.02+th*.0011+g.g*.0018; env=.25; }
  else if(m==2){ float ru=smoothstep(.50,.68,f.g*.6+g.g*.4)*T.r, sc=texture(uN,q.xy*vec2(2.3,.21)+q.z).b; sc=smoothstep(.485,.5,sc)*smoothstep(.515,.5,sc); float wo=edge*smoothstep(.40,.56,g.g*.6+f.r*.4)+sc*.35; c*=.86+.28*g.r; c=mix(c,vec3(.30,.275,.25),clamp(wo,0.,1.)*.62*(1.-ru)); c=mix(c,vec3(.125,.056,.030)*(.5+.9*g.g),ru*.8); me=mix(.3,.95,clamp(wo,0.,1.))*(1.-ru); ro=mix(.52+.2*(f.r-.5)-.1*wo,.85,ru); h=ru*g.g*.003+g.r*.0002; env=.8; }
  else if(m==4){ c*=.6+.7*g.g; c*=.45+.55*ao; ro=.6; h=g.g*.003; }
  else if(m==5){ float gr=texture(uN,vec2(q.y*.35,(q.x+q.z)*4.7)).g, fi=texture(uN,vec2(q.y*1.1,(q.x+q.z)*17.)).g; c*=.45+.62*gr+.35*fi; c=mix(c,c*1.7+.015,edge*smoothstep(.38,.6,g.g)*.7); ro=.46+.25*fi; h=gr*.0012+fi*.0006; env=.7; }
  else if(m==6){ c*=.75+.5*g.g; c=mix(c,c*1.8+.01,edge*.35); ro=.7; h=g.g*.0012; }
  else if(m==7){ float r=max(dot(N,V),0.), pu=.55+X.x*2.2; c*=.7+.7*f.g; glow=c*(1.4*pow(1.-r,1.4)+.65*r)*pu*(.6+.8*f.r)*(1.-smoothstep(.02,.0,abs(f.b-.5))*.6); ro=.16; h=f.g*.006; env=1.; }
  else if(m==8){ ro=.07; me=.0; env=4.; c*=.35; glow=haze(reflect(-V,N)).bgr*vec3(.10,.05,.16); }
  else if(m==9){ float l=fract((abs(Qn.z)>.4?Q.y*sign(Qn.z):Q.z*sign(Qn.y))*3.6+X.w*3.6*(abs(Qn.x)>.6?0.:1.)); c=mix(vec3(.028,.025,.022),vec3(.13,.10,.075)*(.6+.8*g.g),smoothstep(.12,.2,l)*smoothstep(.95,.85,l)); ro=.6; }
  if(X.y>0.){ c=mix(c,vec3(.018,.015,.014),X.y*(.75+.25*g.g)); ro=mix(ro,.95,X.y); me*=1.-X.y; glow+=vec3(2.4,.5,.07)*X.y*X.x*smoothstep(.60,.78,f.g*.5+g.r*.5); }
  if(m==3){ vec3 e=c*G; o=vec4(fogged(mix(c*.12,e*(3.2+2.*X.x),step(.001,X.x)),P),1.); return; }
  if(m==2&&U.x>0.) glow+=mix(vec3(1.6,.10,.01),vec3(3.6,1.1,.16),U.x*U.x)*U.x*U.x*smoothstep(.55,1.05,Q.y);
  if(W0.w>0.){ float n=(f.g-.5)*.075+(g.g-.5)*.06; vec2 w=max(max(gash(W0,n),gash(W1,n)),gash(W2,n)); vec3 bl=G.y>.9?vec3(.10,.16,.012):vec3(.058,.0032,.002); c=mix(c,bl*(.55+.7*g.g),w.x*.94); c=mix(c,vec3(.012,.001,.001),w.y); ro=mix(ro,.34,w.x); me*=1.-w.x; h-=w.y*.012; }
  // the relief from its own slope on the screen: no texture is read again for it
  vec3 dx=dFdx(P), dy=dFdy(P), a1=cross(dy,N), a2=cross(N,dx); float de=dot(dx,a1), ad=abs(de); vec3 sl=sign(de)*(dFdx(h)*a1+dFdy(h)*a2); sl*=min(1.,.8*ad/max(length(sl),1e-12)); N=normalize(ad*N-sl+N*1e-12);
  float s=sunlit(P,normalize(Nn))*(.35+.65*smoothstep(.05,.5,ao)), nl=dot(N,uSun), nv=max(dot(N,V),0.); vec3 F0=mix(vec3(.036),c*1.7+.06,me), H=normalize(uSun+V), R=reflect(-V,N);
  vec3 k=lit(c*(1.-.6*me),N,P,ao,s); if(wrap>0.) k+=c*uSunC*vec3(.367,.132,.125)*smoothstep(-.45,.1,nl)*smoothstep(.55,.05,nl)*s*.8;
  float al=ro*ro, a22=al*al, nh=max(dot(N,H),0.), lh=max(dot(uSun,H),0.), d=nh*nh*(a22-1.)+1.0001; k+=uSunC*F0*min(a22/(d*d*max(.1,lh*lh)*(ro*4.+2.)),mix(3.,7.,me))*max(nl,0.)*s;
  float fr=pow(1.-nv,5.)*(1.-ro*.8); k+=mix(uAmbLo,haze(R),smoothstep(-.35,.2,R.z))*(F0+fr*.6)*env*(1.-ro*.55)*ao*1.5; k+=c*pow(1.-nv,4.)*uSunC*vec3(.567,.658,.833)*ao*(.12+.5*s);
  o=vec4(fogged(k+glow,P),1.); }`],
      cast: [H + VSF + `uniform vec3 uSun; out vec3 P; flat out float edge; void main(){ int r=uRow+gl_InstanceID; vec4 g=texelFetch(uB,ivec2(61,r),0); P=vec4(p,1.)*pose(r); vec3 n=vec3(-g.y,-g.z,1.); float t=dot(P-vec3(0.,0.,g.x),n)/dot(uSun,n); P-=uSun*max(t,0.); P.z+=.05; edge=g.w; gl_Position=uVP*vec4(P,1.); }`,
        H + G + `in vec3 P; flat in float edge; out vec4 o; void main(){ if(edge>0.&&P.y>edge) discard; float s=sunlit(P,vec3(0.,0.,1.)); o=vec4(fogged(vec3(.035,.024,.02)*uShade,P)*.78*s,.78*s); }`],
      depthB: [H + VSB + `layout(location=0) in vec3 p; layout(location=2) in vec4 c; layout(location=3) in vec4 h; layout(location=4) in vec4 q; void main(){ vec3 v=p*h.xyz; gl_Position=uVP*vec4(c.xyz+v+2.*cross(q.xyz,cross(q.xyz,v)+q.w*v),1.); }`, H + `out vec4 o; void main(){ o=vec4(1.); }`],
      depthG: [H + VSB + `layout(location=0) in vec3 p; void main(){ gl_Position=uVP*vec4(p,1.); }`, H + `out vec4 o; void main(){ o=vec4(1.); }`],
      sky: [H + `out vec2 v; void main(){ v=vec2((gl_VertexID<<1)&2,gl_VertexID&2)*2.-1.; gl_Position=vec4(v,1.,1.); }`,
        H + G + `in vec2 v; out vec4 o; uniform vec3 uF,uR,uU,uSkyHi,uCloudA,uCloudB,uGlare,uDisc;
// heavy clouds from two drifting layers, the second bends the first
float cloud(vec2 q){ float w=texture(uN,q*.031-uT*.0004).g; return smoothstep(.47,.70,texture(uN,q*.043+w*.11+uT*.0006).g*.56+texture(uN,q*.117-uT*.0009).g*.29+texture(uN,q*.33+uT*.0012).g*.15); }
void main(){ vec3 d=normalize(uF+uR*v.x+uU*v.y); float z=max(d.z,0.), s=max(dot(d,uSun),0.); vec3 c=mix(haze(d),uSkyHi+uGlowC*pow(s,3.)*.16,smoothstep(0.,.34,z));
  vec2 q=d.xy/(z+.085); float far=smoothstep(.012,.13,z);
  // thin veils high up, drawn out by the wind
  float ve=texture(uN,vec2(q.x*.016+q.y*.007,q.y*.085)+uT*.0002).g*.6+texture(uN,vec2(q.x*.05,q.y*.21)).g*.4; c+=uCloudA*(.10+.5*pow(s,4.))*smoothstep(.46,.68,ve)*far*.5;
  float a=cloud(q); if(a>.003){ vec2 to=normalize(uSun.xy); float b=cloud(q+to*.55), e=cloud(q+to*1.5), li=exp(-b*1.5-e*1.3)*(1.-.35*a), rim=a*(1.-a)*4.;
    vec3 k=mix(uCloudB,uCloudA*(.55+1.3*pow(s,3.)),li)+uGlare*rim*(pow(s,7.)*1.4+.03); c=mix(c,mix(k,haze(d),.45*(1.-smoothstep(.03,.3,z))),a*far*.94); }
  // three ranges, each dark along its ridge and drowned in haze below
  float az=atan(d.x,d.y), m=0.; for(int i=0;i<3;i++){ float fi=float(i), w=az*(.34+fi*.13)+fi*.37, n=texture(uN,vec2(w,.31+fi*.21)).g, n2=texture(uN,vec2(w*5.3,.13+fi*.17)).g, h=(.098-fi*.030)*(1.-abs(n-.5)*3.2)+(n2-.5)*(.022-fi*.004)-.004, dy=h-d.z; if(i==2) m=h; c=mix(c,mix(haze(d),uSkyHi*.9+haze(d)*.22,(.34+.17*fi)*exp(-max(dy,0.)*(34.-fi*4.))),smoothstep(-.0012,.0012,dy)); }
  if(uShade<.5){ vec2 st=vec2(az,d.z)*160.; float h=fract(sin(dot(floor(st),vec2(12.9898,78.233)))*43758.5453); c+=vec3(.22,.26,.36)*step(.985,h)*(.4+.6*fract(h*371.))*smoothstep(.42,.05,length(fract(st)-.5))*smoothstep(.07,.2,d.z)*(1.-a)*(1.-uShade*2.); }
  c+=uGlare*(pow(s,24.)*.6+pow(s,180.)*1.5)*(1.-.6*a)+uDisc*smoothstep(.99905,.9994,s)*(1.-.8*a)*step(m,d.z); o=vec4(c,1.); }`],
      // kinds: 0 smoke, 1 flame, 2 spark, 3 dust, 4 drops, 5 glowing smoke, 6 fireball that turns to soot, 7 signal smoke, 9 blood mist, 10 blood in strands
      part: [H + VSB + `uniform vec3 uR,uU,uEye; uniform float uT,uWind,uAsh; layout(location=0) in vec4 a; layout(location=1) in vec4 b; layout(location=2) in vec4 c; layout(location=3) in vec4 d; out vec2 v; out vec3 P; out vec4 col; flat out float kind; out float age; flat out float sd;
void main(){ float lf=abs(b.w), t=uT-a.w; if(b.w<0.) t=mod(t,lf); age=t/lf; kind=c.z; sd=c.w; col=d; v=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.;
  if(age<0.||age>=1.){ gl_Position=vec4(2.,2.,2.,1.); return; }
  int k=int(kind);
  if(k==8){ if(uAsh<=0.){ gl_Position=vec4(2.,2.,2.,1.); return; }
    vec3 box=vec3(28.,28.,14.), q=a.xyz+vec3(uWind*2.2,0.,-.7)*uT+vec3(sin(uT*1.3+sd*30.),cos(uT*.9+sd*50.),0.)*.5; P=uEye+mod(q-uEye,box)-box*.5; col.a*=uAsh*smoothstep(1.5,4.,length(P-uEye))*smoothstep(14.,9.,length(P-uEye));
    float g=sd*6.28+uT*(2.+sd*3.); vec3 r8=uR*cos(g)+uU*sin(g), u8=(uU*cos(g)-uR*sin(g))*(.35+.3*sd); P+=(r8*v.x+u8*v.y)*c.x; gl_Position=uVP*vec4(P,1.); return; } float dr=k==0?.12:k==3?2.4:k==5?1.8:k==6?3.2:k==7?.45:k==9?3.4:0.; vec3 m=dr>0.?b.xyz*(1.-exp(-dr*t))/dr:b.xyz*t; if(k==2||k==4||k==10) m.z-=4.9*t*t; if(k==9) m.z-=1.1*t*t;
  if(k==6) m.z+=t*t*1.1; if(k==0||k==3||k==5||k==7) m.x+=uWind*t*(k==0?.32:.22)+(k==0?sin(sd*40.+t*.3)*t*.12:0.);
  P=a.xyz+m; float s=mix(c.x,c.y,k==0?age:sqrt(age)); vec3 r=uR,u=uU;
  float far=length(uEye-P); s=min(s,far*(k==2||k==4?.0035:.24));
  if(k==2||k==10){ vec3 w=b.xyz-vec3(0.,0.,9.8*t); float sp=length(w); w/=max(sp,.01); vec3 e=normalize(uEye-P); u=w*(k==2?7.:1.2+sp*.42); r=normalize(cross(w,e)); } else { float g=sd*6.28+t*(sd-.5)*(k==0?.25:.9); if(k==1) g=(sd-.5)*.7; r=uR*cos(g)+uU*sin(g); u=uU*cos(g)-uR*sin(g); }
  P+=(r*v.x+u*v.y*(k==1?1.5:1.))*s; gl_Position=uVP*vec4(P,1.); }`,
        H + G + `in vec2 v; in vec3 P; in vec4 col; flat in float kind,sd; in float age; out vec4 o; uniform vec3 uR,uU;
void main(){ int k=int(kind); float r=length(v); if(r>1.) discard; vec2 u=v*.21+sd*vec2(3.7,9.1);
  if(k==8){ float f=smoothstep(1.,.4,r)*col.a; o=vec4(fogged(col.rgb*(.3+.7*uShade),P)*f,f); return; }
  if(k==1){ float y=v.y*.5+.5, n=texture(uN,vec2(v.x*.17+sd*3.7,y*.30-uT*.36-sd)).g-.5, n2=texture(uN,vec2(v.x*.43+sd*1.3,y*.62-uT*.74)).g-.5, x=v.x+n*1.7*y, d=(1.-y)*.95-abs(x)*(.85+y*1.5)+n2*1.15+.12-age*.35, f=smoothstep(.0,.34,d)*smoothstep(0.,.16,y)*smoothstep(0.,.12,age)*col.a, h=clamp(d*1.25+.12-age*.25,0.,1.);
    vec3 c=mix(vec3(1.5,.16,.012),vec3(4.2,1.25,.14),smoothstep(.08,.45,h)); c=mix(c,vec3(7.,4.,1.25),smoothstep(.5,.95,h)); o=vec4(c*f,f*.35); return; }
  if(k==2){ o=vec4(col.rgb*4.*(1.-r)*(1.-age),0.); return; }
  if(k==9){ float n=texture(uN,u*1.9+sd).g*.55+texture(uN,u*5.1).g*.45, f=smoothstep(.28+age*.5,.62+age*.5,(1.-r)*.85+(n-.5)*1.5+.12)*col.a*(1.-age); vec3 c=col.rgb*(uAmbHi*1.5+uSunC*(.22+.35*clamp(v.y*.4-v.x*.5+(n-.4),0.,1.))); o=vec4(fogged(c,P)*f,f); return; }
  if(k==10){ float n=texture(uN,vec2(v.x*.09,v.y*.21)+sd*vec2(3.7,9.1)).g, w=(.62-.34*v.y)*(.55+.9*n), f=smoothstep(w,w*.6,abs(v.x+(n-.5)*.7))*smoothstep(1.,.8,abs(v.y))*(1.-age*age*age)*col.a; vec3 c=col.rgb*(uAmbHi*1.6+uSunC*.42)+uSunC*.05*smoothstep(.3,.0,length(v-vec2(-.18,.3))); o=vec4(fogged(c,P)*f,f); return; }
  if(k==4){ float f=smoothstep(1.,.6,r+texture(uN,u).g*.5-.2)*(1.-age*age)*col.a; o=vec4(fogged(col.rgb*(.3+.7*uShade),P)*f,f); return; }
  if(k==6){ float n=texture(uN,u*1.3+uT*.01).g*.6+texture(uN,u*3.1-uT*.02).g*.4, d=(1.-r)*1.3+(n-.5)*1.9, f=smoothstep(.1,.5,d)*(1.-smoothstep(.55,1.,age))*smoothstep(1.,.7,r); float h=clamp((1.-age*1.7)*1.15+(d-.8)*.35-(1.-n)*.5,0.,1.); vec3 c=mix(vec3(.028,.021,.018)+uSunC*.022*clamp(-v.x*.5+v.y*.4+(n-.4)*2.,0.,1.),vec3(1.7,.2,.018),smoothstep(.06,.32,h)); c=mix(c,vec3(4.6,1.5,.18),smoothstep(.28,.62,h)); c=mix(c,vec3(10.,6.2,2.3),smoothstep(.62,.95,h)); o=vec4(fogged(c,P)*f*col.a,f*col.a); return; }
  float n=texture(uN,u+uT*.003).g*.65+texture(uN,u*2.3-uT*.006).g*.35, f=smoothstep(.15,.75,(1.-r)*1.25+(n-.5)*1.5)*col.a*smoothstep(1.,.7,r); f*=k==0?smoothstep(0.,.08,age)*pow(1.-age,.8):(1.-age)*(1.-age*.4);
  vec2 sl=vec2(dot(uSun,uR),dot(uSun,uU)); float n3=texture(uN,u+uT*.003+sl*.035).g*.65+texture(uN,u*2.3-uT*.006+sl*.07).g*.35, li=clamp(.34+dot(v,sl)*.5+(n-n3)*2.6,0.,1.);
  vec3 c=col.rgb*(uAmbHi*vec3(1.28,1.24,1.1)+uSunC*.5*li*li); if(k==0) c+=vec3(2.4,.62,.1)*(exp(-age*20.)+.25*exp(-age*7.)*smoothstep(.5,.7,n3))*uFireK; if(k==5) c=col.rgb*1.7; if(k==7){ f*=smoothstep(0.,.06,age); c=col.rgb*(.45+.8*clamp(v.y*.4-v.x*.5+(n-.4)*1.8+.3,0.,1.))*(.35+.65*uShade); }
  o=vec4(fogged(c,P)*f,f); }`],
      // flat on the surface: kind 0 a bullet hole with its chipped rim, 1 blood, 2 what a spitter leaves, 3 a scuff in the earth,
      // 4 soot, 5 a pool that spreads. c: when it came, how long it spreads, how far it is drawn out, turn
      decal: [H + VSB + `uniform float uT; layout(location=0) in vec4 a; layout(location=1) in vec4 b; layout(location=2) in vec4 c; out vec2 v; out vec3 P; flat out vec3 n; flat out float kind, sd, dry;
void main(){ v=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.; n=b.xyz; vec3 t=normalize(cross(n,abs(n.z)<.9?vec3(0.,0.,1.):vec3(1.,0.,0.))), s=cross(n,t), t2=t*cos(c.w)+s*sin(c.w); s=cross(n,t2); float age=uT-c.x, w=a.w*(c.y>0.?.25+.75*(1.-pow(1.-clamp(age/c.y,0.,1.),2.)):1.); P=a.xyz+(t2*v.x*c.z+s*v.y)*w; kind=b.w; dry=clamp(age/45.,0.,1.); sd=fract(dot(a.xyz,vec3(.37,.73,.19))); gl_Position=uVP*vec4(P,1.); }`,
        H + G + `in vec2 v; in vec3 P; flat in vec3 n; flat in float kind, sd, dry; out vec4 o;
void main(){ float r=length(v), z=texture(uN,v*.23+sd*vec2(5.1,8.7)).g; vec3 c; float f;
  if(kind>4.5||(kind>.5&&kind<2.5)){ bool pool=kind>4.5; float z2=texture(uN,v*.71+sd*vec2(8.3,2.9)).g, q=r*(pool?1.:1.25)+(z-.5)*(pool?.9:1.5)+(z2-.5)*(pool?.2:.7), body=smoothstep(pool?.86:.62,pool?.78:.5,q), dots=pool?0.:smoothstep(.63,.68,z2+.12*texture(uN,v*1.9+sd).g)*smoothstep(1.,.75,r); f=max(body,dots)*.95; if(f<.01) discard;
    bool green=kind>1.5&&kind<2.5; vec3 al=green?vec3(.10,.16,.014):mix(vec3(.052,.0028,.0018),vec3(.022,.006,.0045),dry); al*=mix(1.5,.75,smoothstep(.0,.5,(pool?.86:.62)-q));
    vec3 V=normalize(uEye-P), N=normalize(n+vec3(z-.5,z2-.5,0.)*.22), R=reflect(-V,N); float s=sunlit(P,n), wet=(1.-dry*.8)*body; c=lit(al,N,P,1.,s)+(haze(R)*(.05+.5*pow(1.-max(dot(N,V),0.),4.))+uSunC*s*pow(max(dot(R,uSun),0.),90.)*.5)*wet; o=vec4(fogged(c,P)*f,f); return; }
  if(kind>3.5){ float q=r+(z-.5)*1.1; f=smoothstep(1.,.15,q)*.85; c=mix(vec3(.006,.005,.004),vec3(.05,.035,.025),smoothstep(.2,.8,q)); }
  else if(kind>2.5){ float q=r+(z-.5)*1.3; f=smoothstep(.9,.35,q)*.8; c=vec3(.035,.024,.018); }
  else { float q=r+(z-.5)*.7; f=smoothstep(1.,.75,q); c=mix(vec3(.012,.009,.008),vec3(.36,.29,.23),smoothstep(.34,.55,q)); f*=mix(1.,.75,smoothstep(.34,.55,q)); }
  if(f<.01) discard; o=vec4(fogged(c*uShade,P)*f,f); }`],
      glint: [H + VSB + `uniform float uPx,uMin; layout(location=0) in vec4 a; layout(location=1) in vec4 b; out vec4 c; void main(){ gl_Position=uVP*vec4(a.xyz,1.); float s=a.w*uPx/gl_Position.w; gl_PointSize=max(s,uMin); c=vec4(b.rgb,b.a); }`,
        H + `in vec4 c; out vec4 o; void main(){ float r=length(gl_PointCoord-.5)*2.; float f=max(0.,1.-r); o=vec4(c.rgb*(f*f*c.a*3.+smoothstep(.55,.2,r)*c.a),0.); }`],
      down: [this.K.QUAD_VS, H + `in vec2 v; out vec4 o; uniform sampler2D uA; uniform float uCut; void main(){ vec2 e=.5/vec2(textureSize(uA,0)); vec3 c=vec3(0.); for(int i=0;i<4;i++){ vec2 q=vec2(i&1,i>>1)*2.-1.; c+=min(texture(uA,v+q*e*1.6).rgb,vec3(24.)); } c*=.25; float l=max(c.r,max(c.g,c.b)); c*=uCut>0.?smoothstep(uCut,uCut*2.2,l):1.; o=vec4(c,1.); }`],
      up: [this.K.QUAD_VS, H + `in vec2 v; out vec4 o; uniform sampler2D uA; void main(){ vec2 e=1./vec2(textureSize(uA,0)); vec3 c=texture(uA,v).rgb*4.; for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ if(x==0&&y==0) continue; c+=texture(uA,v+vec2(x,y)*e).rgb*(x==0||y==0?2.:1.); } o=vec4(c/16.,1.); }`],
      lens: [this.K.QUAD_VS, H + `in vec2 v; out vec4 o; uniform sampler2D uA,uB,uN; uniform vec2 uRes,uOff; uniform vec3 uRay; uniform float uRad,uScope,uFlash,uHurt,uT,uDuck,uDry,uBl,uSharp;
vec3 tone(vec3 c){ c*=1.12; return clamp((c*(2.51*c+.03))/(c*(2.43*c+.59)+.14),0.,1.); }
// edges a little crisper, without a bright halo
vec3 crisp(vec2 w){ vec3 c=texture(uA,w).rgb; if(uSharp<=0.) return c; vec2 e=1./uRes; vec3 a=min(texture(uA,w+vec2(e.x,0.)).rgb,8.)+min(texture(uA,w-vec2(e.x,0.)).rgb,8.)+min(texture(uA,w+vec2(0.,e.y)).rgb,8.)+min(texture(uA,w-vec2(0.,e.y)).rgb,8.); vec3 d=c-a*.25; return max(c+clamp(d,-.35*c,.35*c)*uSharp,0.); }
void main(){ vec2 q=(v-.5)*uRes/uRad; float r=length(q); vec3 c;
  if(uScope>0.){ vec2 w=v; float b=smoothstep(.8,1.,r); w=(v-.5)*(1.-b*b*.05)+.5; vec2 ca=(v-.5)*b*.006; c=crisp(w); if(b>.0){ c.r=mix(c.r,texture(uA,w+ca).r,b); c.b=mix(c.b,texture(uA,w-ca).b,b); } c+=texture(uB,w).rgb*.5*uBl;
    float open=uScope*1.02, s=smoothstep(open,open-.05,r)*smoothstep(1.16,.9,length(q-uOff)); c*=s*(1.-.35*r*r); c*=vec3(1.04,1.,.93);
    float ring=smoothstep(.012,.0,abs(r-1.012))*uScope; vec3 body=vec3(.012,.0105,.0095)+vec3(.10,.06,.035)*ring*(.4+.6*smoothstep(-.4,1.,-q.x*.7+q.y*.6)); c=mix(c,body,smoothstep(.994,1.004,r)); }
  else { c=crisp(v)+texture(uB,v).rgb*.6*uBl;
    // light beams: what shines around the sun, drawn outwards, cut by whatever stands before it
    if(uRay.z>.003){ float as=uRes.x/uRes.y; vec2 st=(uRay.xy-v)/14.*.66, w=v+st*texture(uN,gl_FragCoord.xy/256.).a; vec3 a=vec3(0.); float k=1.; for(int i=0;i<14;i++){ float n=length((w-uRay.xy)*vec2(as,1.)); a+=min(texture(uB,w).rgb,1.2)*k*smoothstep(1.15,.25,n)*step(0.,w.y)*step(w.y,1.)*step(0.,w.x)*step(w.x,1.); k*=.95; w+=st; } c+=a*uRay.z*.034; }
    vec2 m=v-.5; c*=1.-dot(m,m)*.9; }
  c+=vec3(1.6,.9,.4)*uFlash*(uScope>0.?.10*smoothstep(1.,.2,r):.05);
  c=tone(c); c=pow(c,vec3(1./2.2)); float l=dot(c,vec3(.3,.6,.1)); c=mix(vec3(l),c,1.14); c*=mix(vec3(.90,.99,1.12),vec3(1.04,1.,.94),smoothstep(.06,.62,l)); c=clamp(c,0.,1.); l=dot(c,vec3(.3,.6,.1)); c=mix(c,vec3(l),uDry*.75); c=mix(c,c*c*(3.-2.*c),.40);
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
    this.occ = this.footprints();
    // boxes: the city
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
    this.shots = set(200);
    this.figures();
    // particles: loops (fires, columns of smoke) stand in the first part, bursts go round in the rest
    this.MAXP = 2200 + ASH; const pd = this.loops(); this.ring = this.loopN; this.pv = vao(); this.pb = this.buf(new Float32Array(this.MAXP * 16), gl.DYNAMIC_DRAW); gl.bufferSubData(gl.ARRAY_BUFFER, 0, pd); this.attr(this.pb, [[0, 4, 0], [1, 4, 4], [2, 4, 8], [3, 4, 12]], 16, true); this.pend = [];
    this.dv = vao(); this.dd = new Float32Array(MARKS * 12); this.db = this.buf(this.dd, gl.DYNAMIC_DRAW); this.attr(this.db, [[0, 4, 0], [1, 4, 4], [2, 4, 8]], 12, true); this.dn = 0; this.di = 0;
    this.gv = vao(); this.gd = new Float32Array(200 * 8); this.gb = this.buf(this.gd, gl.DYNAMIC_DRAW); this.attr(this.gb, [[0, 4, 0], [1, 4, 4]], 8);
    gl.bindVertexArray(null);
    this.fires = new Float32Array(32); City.fires.slice().sort((a, b) => a.p[1] - b.p[1]).slice(0, 8).forEach((f, i) => this.fires.set([f.p[0], f.p[1], f.p[2] + 2, 13 + f.r * 5], i * 4)); this.fire7 = this.fires.slice(28); this.boomL = null;
  },
  // what stands on the ground, seen from above and blurred: the dark at the foot of the walls
  footprints() {
    const gl = this.gl, S = 768, W = 560, k = S / W, A = new Float32Array(S * S);
    for (const b of City.boxes) {
      if (b.gone || b.c[2] - b.h[2] - City.ground(b.c[0], b.c[1]) > 1.2 || b.h[2] < 0.25) continue; const r = Math.hypot(b.h[0], b.h[1], b.h[2]), v = Math.min(1, b.h[2] * 0.8 + 0.25), x0 = Math.max(0, Math.floor((b.c[0] - r + W / 2) * k)), x1 = Math.min(S - 1, Math.ceil((b.c[0] + r + W / 2) * k)), y0 = Math.max(0, Math.floor((b.c[1] - r - 130) * k)), y1 = Math.min(S - 1, Math.ceil((b.c[1] + r - 130) * k));
      for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const dx = (x + 0.5) / k - W / 2 - b.c[0], dy = (y + 0.5) / k + 130 - b.c[1]; if (Math.abs(dx * b.ax[0] + dy * b.ax[1]) < b.h[0] + 0.35 && Math.abs(dx * b.ay[0] + dy * b.ay[1]) < b.h[1] + 0.35) { const i = y * S + x; if (A[i] < v) A[i] = v; } }
    }
    const T = new Float32Array(S * S), pass = (a, o, s, R) => { for (let j = 0; j < S; j++) { let q = 0; const at = (i) => (s === 1 ? j * S + i : i * S + j); for (let i = -R; i < S; i++) { if (i + R < S) q += a[at(i + R)]; if (i - R - 1 >= 0) q -= a[at(i - R - 1)]; if (i >= 0) o[at(i)] = q / (2 * R + 1); } } };
    pass(A, T, 1, 2); pass(T, A, S, 2); pass(A, T, 1, 2); pass(T, A, S, 2); const D = new Uint8Array(S * S); for (let i = 0; i < D.length; i++) D[i] = Math.min(255, Math.sqrt(Math.max(0, A[i])) * 255);
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, S, S, 0, gl.RED, gl.UNSIGNED_BYTE, D); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); for (const q of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, q, gl.CLAMP_TO_EDGE); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); return t;
  },
  loops() {
    const out = [], R = mulberry(77), rr = (a, b) => a + R() * (b - a);
    const col = City.smokes.slice().sort((a, b) => b.p[1] - a.p[1]);
    for (const s of col) for (let i = 0; i < 26; i++) { const life = 34, g = rr(0.10, 0.17); out.push(s.p[0] + rr(-1, 1), s.p[1] + rr(-1, 1), s.p[2], -life * i / 26 - 100, rr(-0.2, 0.2), rr(-0.2, 0.2), s.h / life * rr(1.1, 1.6), -life, s.r * 1.3, s.r * rr(5, 8), 0, R(), g * 0.7, g * 0.6, g * 0.58, 0.6); }
    for (const f of City.fires) for (let i = 0; i < 12; i++) { const life = rr(0.7, 1.4); out.push(f.p[0] + rr(-1, 1) * f.r, f.p[1] + rr(-1, 1) * f.r * 0.7, f.p[2] + 0.3, -rr(0, 9) - 100, rr(-0.3, 0.3), 0, rr(1.6, 3.6), -life, f.r * 0.75, f.r * 0.25, 1, R(), 1, 0.5, 0.2, 0.9); }
    for (let i = 0; i < ASH; i++) out.push(rr(0, 28), rr(0, 28), rr(0, 14), -100, 0, 0, 0, -1, rr(0.022, 0.055), 0, 8, R(), 0.1, 0.082, 0.07, rr(0.6, 0.95));
    this.loopN = out.length / 16; return new Float32Array(out);
  },
  // ---------- figures: skins, rigs and the texture with their bones ----------
  mesh(m) { const gl = this.gl, v = gl.createVertexArray(); gl.bindVertexArray(v); this.attr(this.buf(m.v), [[0, 3, 0], [1, 3, 3], [2, 4, 6], [3, 4, 10]], VF); const ib = gl.createBuffer(); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.i, gl.STATIC_DRAW); gl.bindVertexArray(null); return { v, n: m.i.length }; },
  figures() {
    const gl = this.gl; this.far = {}; this.lo = {}; this.hi = {}; this.rigs = {}; for (const k in BODY) { this.lo[k] = this.mesh(Mesh.skin(BODY[k].prims, 0.04)); if (k !== 'sniper') this.far[k] = this.mesh(Mesh.skin(BODY[k].prims, 0.075)); } for (const k in RIGS) this.rigs[k] = this.mesh(Mesh.rig(RIGS[k]));
    this.bagsMesh = this.mesh(Mesh.skin(this.bags(), 0.045)); this.todo = ['sniper', 'husk', 'spitter', 'runner', 'brute', 'biker'];
    this.bt = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, this.bt); gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32F, ROW, ROWS_MAX); for (const k of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, k, gl.NEAREST);
    this.bd = new Float32Array(ROW * ROWS_MAX * 4); this.batch = new Map(); this.selfF = new Float32Array(NJ * 12); this.selfJ = Array.from({ length: NJ }, () => [0, 0, 0]); this.F1 = {}; for (const k of ['rifle', 'launcher', 'mg']) this.F1[k] = new Float32Array(RIGS[k].n * 12); this.beltF = Array.from({ length: BELT.n + 1 }, () => new Float32Array(12)); this.one = new Float32Array(12); setFrame(this.one, 0, [0, 0, 0], [0, 0, 1], [1, 0, 0]);
    this.perchF = new Float32Array(12); const x = City.nest[0], y = 0.72; setFrame(this.perchF, 0, [x, y, City.ground(x, y) - 0.02], [0, 0, 1], [0.99, 0.1, 0]);
  },
  // the fine skins are made a few milliseconds at a time, first behind the menu; until then the coarse ones serve
  weave(ms) {
    if (!this.todo.length) return; const t = performance.now(), k = this.todo[0]; this.loom = this.loom || Mesh.weave(BODY[k].prims, 0.018);
    do { const r = this.loom.next(); if (r.done) { this.hi[k] = this.mesh(r.value); this.loom = null; this.todo.shift(); return; } } while (performance.now() - t < ms);
  },
  // two short walls of sandbags with a gap for the rifle
  bags() {
    const R = mulberry(9), rr = (a, b) => a + R() * (b - a), list = [];
    for (const s of [-1, 1]) for (let row = 0; row < 3; row++) for (let i = 0; i < 6 - row; i++) {
      const x = s * (0.64 + row * 0.16 + i * 0.5 + (row % 2) * 0.2), y = 1.02 - Math.pow(Math.max(0, Math.abs(x) - 1.6), 2) * 0.3, z = City.ground(x, y) + 0.08 + row * 0.165, a = s * Math.max(0, Math.abs(x) - 1.6) * -0.55 + rr(-0.12, 0.12), d = [Math.cos(a) * 0.13, Math.sin(a) * 0.13, rr(-0.02, 0.02)], k = rr(0.8, 1.15);
      list.push({ bone: 0, zone: '', a: sub([x, y, z], d), b: add([x, y, z], d), rx: 0.15, ry: 0.088, cap: 0.115, side: [-d[1], d[0], 0], col: [0.165 * k, 0.128 * k, 0.086 * k], mat: M.cloth, k: 0.012, cut: false, bag: true });
    }
    // low in the gap, where the bipod stands when the sniper kneels
    for (let row = 0; row < 3; row++) for (const x of row % 2 ? [-0.02, 0.4] : [-0.2, 0.22]) {
      const y = 0.72, z = City.ground(x, y) + 0.07 + row * 0.16, k = rr(0.8, 1.15), d = [0.12, rr(-0.015, 0.015), 0];
      list.push({ bone: 0, zone: '', a: sub([x, y, z], d), b: add([x, y, z], d), rx: 0.14, ry: 0.095, cap: 0.11, side: [-d[1], d[0], 0], col: [0.165 * k, 0.128 * k, 0.086 * k], mat: M.cloth, k: 0.012, cut: false, bag: true });
    }
    return list;
  },
  // one figure into the batch of its mesh. F: frames of now, B: frames of the resting body (none for rigs)
  add(mesh, F, n, B, o = {}) { if (!mesh) return; let l = this.batch.get(mesh); if (!l) this.batch.set(mesh, l = []); l.push([F, n, B, o]); },
  rows() {
    const D = this.bd, W = [1, 1, 1]; let r = 0; this.calls = [];
    for (const [mesh, l] of this.batch) {
      const first = r; for (const [F, n, B, o] of l) {
        if (r >= ROWS_MAX) break; const at = r++ * ROW * 4;
        for (let k = 0; k < n; k++) {
          const i = k * 12, q = at + i; if (!B) { D[q] = F[i]; D[q + 1] = F[i + 3]; D[q + 2] = F[i + 6]; D[q + 3] = F[i + 9]; D[q + 4] = F[i + 1]; D[q + 5] = F[i + 4]; D[q + 6] = F[i + 7]; D[q + 7] = F[i + 10]; D[q + 8] = F[i + 2]; D[q + 9] = F[i + 5]; D[q + 10] = F[i + 8]; D[q + 11] = F[i + 11]; continue; }
          for (let y = 0; y < 3; y++) { const a = F[i + y], b = F[i + 3 + y], c = F[i + 6 + y], m0 = a * B[i] + b * B[i + 3] + c * B[i + 6], m1 = a * B[i + 1] + b * B[i + 4] + c * B[i + 7], m2 = a * B[i + 2] + b * B[i + 5] + c * B[i + 8]; D[q + y * 4] = m0; D[q + y * 4 + 1] = m1; D[q + y * 4 + 2] = m2; D[q + y * 4 + 3] = F[i + 9 + y] - m0 * B[i + 9] - m1 * B[i + 10] - m2 * B[i + 11]; }
        }
        if (o.noHead) { const q = at + HEAD * 12, i = CHEST * 12; for (let y = 0; y < 3; y++) { D[q + y * 4] = D[q + y * 4 + 1] = D[q + y * 4 + 2] = 0; D[q + y * 4 + 3] = lerp(F[HEAD * 12 + 9 + y], F[i + 9 + y], 0.42); } }
        const t = o.tint || W, p = o.plane || [-1e3, 0, 0], g = o.glow || W; D.set([t[0], t[1], t[2], o.seed || 0, p[0], p[1], p[2], p[3] || 0, o.lit === undefined ? 0.3 : o.lit, o.burn || 0, o.noHead ? 1 : 0, o.travel || 0, g[0], g[1], g[2], 0], at + 240);
        const w = o.wounds, dye = o.dye || W, sh = o.shirt; for (let k = 0; k < 3; k++) { const q = at + 180 + k * 4, v = w && w[k]; if (v) { D[q] = v.p[0]; D[q + 1] = v.p[1]; D[q + 2] = v.p[2]; D[q + 3] = v.r * (0.35 + 0.65 * smooth(0, 2.5, Game.t - v.t)); } else D[q + 3] = 0; }
        D[at + 192] = o.heat || 0; D[at + 193] = dye[0]; D[at + 194] = dye[1]; D[at + 195] = dye[2]; if (sh) { D[at + 196] = sh[0]; D[at + 197] = sh[1]; D[at + 198] = sh[2]; D[at + 199] = sh[3]; } else D[at + 199] = 0;
      }
      this.calls.push([mesh, first, r - first]);
    }
    if (r) { const gl = this.gl; gl.activeTexture(gl.TEXTURE2); gl.bindTexture(gl.TEXTURE_2D, this.bt); gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, ROW, r, gl.RGBA, gl.FLOAT, D, 0); }
  },
  // skip or only: lists of meshes
  drawFigures(skip, only) { const gl = this.gl, K = this.K; K.tex(2, 'uB', this.bt); for (const [m, first, n] of this.calls) { if ((skip && skip.includes(m)) || (only && !only.includes(m))) continue; K.i1('uRow', first); gl.bindVertexArray(m.v); gl.drawElementsInstanced(gl.TRIANGLES, m.n, gl.UNSIGNED_INT, 0, n); } },
  // fine skin for what is large in the picture, coarse for the rest, a handful of triangles for specks
  skinOf(kind, px) { const h = this.hi[kind]; return h && px > (this.level === 2 ? 260 : 150) ? h : px < 48 && this.far[kind] || this.lo[kind]; },
  // everybody the camera can see: a cone around the picture
  crowd(eye, f, th, asp) {
    const wide = Math.atan(th * Math.hypot(1, asp)), cw = Math.cos(Math.min(1.5, wide)), sw = Math.sin(Math.min(1.5, wide)), px = this.H / 2 / th;
    const seen = (p, r) => { const d = sub(p, eye), z = dot(d, f), l2 = dot(d, d), x = Math.sqrt(Math.max(0, l2 - z * z)); return z > -r && x * cw - z * sw < r; };
    for (const m of Horde.list) {
      const c = m.middle(), r = m.wide + 9; if (!seen(c, r)) continue; const d = len(sub(c, eye)), sl = m.roof ? [0, 0] : m.lie(), z = m.floor(m.p[0], m.p[1]), plane = [z - sl[0] * m.p[0] - sl[1] * m.p[1], sl[0], sl[1]], burnt = m.dead && m.kind === 'tank' ? 1 : 0;
      if (m.rig) this.add(this.rigs[m.kind === 'tank' ? 'tank' : 'bike'], m.R, m.rig.n, null, { seed: m.seed, plane, burn: burnt, lit: m.dead ? (burnt ? Math.max(0, 1 - m.dead / 25) : 0) : 0.4 + m.charge * 3, travel: m.travel });
      if (m.body) this.add(this.skinOf(m.kind, m.size * 1.7 * px / d), m.bones(), NJ, m.body.B, { tint: m.skin, seed: m.seed, plane, wounds: m.wounds, dye: this.dress(m).dye, shirt: m.dress.shirt, noHead: m.noHead, lit: m.dead ? 0 : 0.35 + m.charge * 1.4, glow: m.K.glow });
    }
    const flat = (x, y) => { const s = City.slope(x, y); return [City.ground(x, y) - s[0] * x - s[1] * y, s[0], s[1]]; };
    for (const c of Gear.crates) { if (!seen(c.p, 12)) continue; const plane = flat(c.x, c.y); this.add(this.rigs.crate, c.F, 1, null, { plane, seed: 0.3, lit: 0.4 + 0.4 * Math.sin(this.time * 5) }); if (!c.down) this.add(this.rigs.chute, c.F, 1, null, { plane, seed: 0.6 }); }
    for (const b of Gear.rolling) if (seen(b.p, 4)) this.add(this.rigs.barrel, b.F, 1, null, { plane: flat(b.p[0], b.p[1]), seed: 0.2 });
    for (const b of Game.bullets) if (b.arm === ROCKET) { const F = new Float32Array(12), v = [b.v[0], b.v[1], b.v[2] - b.bal.G * b.t]; this.pointed(F, 0, b.p, norm(v)); this.add(this.rigs.rocket, F, 1, null, { seed: 0.1 }); }
  },
  // no two alike: the colour of the trousers, and what is left of a shirt
  dress(m) {
    if (m.dress) return m.dress; const r = mulberry(m.seed * 1e9 | 0), any = (l) => l[(r() * l.length) | 0], k = 0.75 + r() * 0.5;
    const dye = m.kind === 'biker' ? [1, 1, 1] : any([[1, 1, 1], [0.62, 0.86, 1.3], [0.95, 1.12, 0.8], [0.6, 0.62, 0.68], [1.35, 1.3, 1.25]]).map((v) => v * k);
    const shirt = m.kind === 'husk' && r() < 0.72 ? [...any([[0.2, 0.185, 0.165], [0.05, 0.075, 0.11], [0.12, 0.075, 0.05], [0.075, 0.085, 0.05], [0.16, 0.115, 0.06], [0.06, 0.055, 0.055]]).map((v) => v * k), 0.92 + r() * 0.24] : null;
    return m.dress = { dye, shirt };
  },
  pointed(F, k, o, f) { const r = norm(cross(f, [0, 0, 1])); setFrame(F, k, o, cross(r, f), r); },

  // ---------- targets ----------
  size() {
    const gl = this.gl, K = this.K, L = this.LV[this.level], w = innerWidth, h = innerHeight, cap = Forge.testPx ? Forge.testPx * 1e6 : L.px, d = Math.min(devicePixelRatio || 1, Math.sqrt(cap / (w * h)));
    const W = Math.max(8, Math.round(w * d)), H = Math.max(8, Math.round(h * d)); this.cv.width = W; this.cv.height = H; this.W = W; this.H = H; this.rad = 0.47 * Math.min(W, H);
    if (this.rt) { gl.deleteFramebuffer(this.rt.f); gl.deleteRenderbuffer(this.rt.c); gl.deleteRenderbuffer(this.rt.d); gl.deleteTexture(this.hdr); gl.deleteFramebuffer(this.hf); for (const b of this.blooms) { gl.deleteTexture(b.t); gl.deleteFramebuffer(b.f); } }
    const rb = (fmt) => { const r = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, Math.min(L.ms, gl.getParameter(gl.MAX_SAMPLES)), fmt, W, H); return r; };
    const c = rb(gl.RGBA16F), z = rb(gl.DEPTH24_STENCIL8), f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, c); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_STENCIL_ATTACHMENT, gl.RENDERBUFFER, z);
    this.rt = { f, c, d: z }; this.hdr = K.hdr(W, H); this.hf = K.fbo(this.hdr); this.blooms = [];
    for (let i = 0, bw = W, bh = H; i < (L.bloom || 1); i++) { bw = Math.max(2, bw >> 1); bh = Math.max(2, bh >> 1); const t = K.glow(bw, bh); this.blooms.push({ t, f: K.fbo(t), w: bw, h: bh }); }
  },
  shadow(again) {
    const gl = this.gl, K = this.K, S = Math.round(this.LV[this.level].sh * Math.min(1, Forge.testPx ? 0.5 : 1)); const same = this.sm && this.sm.S === S; if (same && !again) return;
    // a barrel gone or back: drawn anew into the same texture, a new one would cost a hitch in the middle of a fight
    if (same) gl.bindFramebuffer(gl.FRAMEBUFFER, this.sm.f); else this.shadowMap(S);
    gl.viewport(0, 0, S, S); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.CULL_FACE); gl.clearDepth(1); gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 3);
    K.use(this.P('depthB')); gl.uniformMatrix4fv(K.cur.uVP, false, this.sm.m); gl.bindVertexArray(this.city.v); gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, this.city.n);
    K.use(this.P('depthG')); gl.uniformMatrix4fv(K.cur.uVP, false, this.sm.m); gl.bindVertexArray(this.ground.v); gl.drawElements(gl.TRIANGLES, this.ground.n, gl.UNSIGNED_INT, 0); gl.disable(gl.POLYGON_OFFSET_FILL);
  },
  shadowMap(S) {
    const gl = this.gl; if (this.sm) { gl.deleteTexture(this.sm.t); gl.deleteFramebuffer(this.sm.f); }
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, S, S, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null);
    for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]) gl.texParameteri(gl.TEXTURE_2D, a, b);
    const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t, 0); gl.drawBuffers([gl.NONE]);
    // an upright box around the city as the sun sees it
    const d = [-SUN[0], -SUN[1], -SUN[2]], v = viewMat([0, 400, 0], d); let lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9];
    for (const x of [-250, 250]) for (const y of [150, 670]) for (const z of [-2, 40]) for (let k = 0; k < 3; k++) { const q = v[k] * x + v[4 + k] * y + v[8 + k] * z + v[12 + k]; lo[k] = Math.min(lo[k], q); hi[k] = Math.max(hi[k], q); }
    const o = new Float32Array(16); for (let k = 0; k < 3; k++) { const s = k === 2 ? -1 : 1; o[k * 5] = s * 2 / (hi[k] - lo[k]); o[12 + k] = -s * (hi[k] + lo[k]) / (hi[k] - lo[k]); } o[15] = 1;
    this.sm = { t, f, S, m: mul4(o, v) };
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
  // a mark that stays: MARKS of them, the oldest goes first. o: grow (seconds), long (drawn out), way (its direction)
  decal(p, n, r, kind, o = {}) {
    const gl = this.gl, at = this.di * 12; let a = rand(0, TAU);
    if (o.way) { const t = norm(cross(n, Math.abs(n[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0])); a = Math.atan2(dot(o.way, cross(n, t)), dot(o.way, t)); }
    this.dd.set([p[0] + n[0] * 0.05, p[1] + n[1] * 0.05, p[2] + n[2] * 0.05, r, n[0], n[1], n[2], kind, Game.t, o.grow || 0, o.long || 1, a], at);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.db); gl.bufferSubData(gl.ARRAY_BUFFER, at * 4, this.dd, at, 12);
    this.di = (this.di + 1) % MARKS; this.dn = Math.min(MARKS, this.dn + 1);
  },
  // blood: a short mist, strands that fly on with the bullet, a little back towards the shooter, and marks where it lands
  bleed(h, dir) {
    const m = h.m, p = h.p, acid = m.kind === 'spitter', red = acid ? [0.16, 0.25, 0.025] : [0.105, 0.005, 0.003], dark = acid ? [0.1, 0.16, 0.02] : [0.055, 0.003, 0.002], head = h.zone === 'head', mg = Game.gunner, k = (head ? 1.7 : h.zone === 'limb' ? 0.7 : 1) * (mg ? 0.45 : 1);
    this.burst(Math.ceil(5 * k), p, dir, 0.3, 4.5, 0.5, 0.07, 0.42 * (head ? 1.4 : 1), 9, red, 0.62); this.burst(Math.ceil(15 * k), p, [dir[0], dir[1], dir[2] + 0.22], 0.3, 8, 0.8, 0.03, 0.022, 10, dark, 1); this.burst(Math.ceil(5 * k), p, [-dir[0], -dir[1], 0.5], 0.45, 3, 0.7, 0.024, 0.02, 10, dark, 1);
    if (head) { this.burst(7, p, [dir[0], dir[1], 0.5], 0.6, 6.5, 1.1, 0.05, 0.05, 4, [0.13, 0.03, 0.022], 1); this.burst(5, p, [dir[0], dir[1], 0.6], 0.7, 7, 1.1, 0.032, 0.03, 4, [0.4, 0.33, 0.25], 1); }
    if (m.body && h.bone !== undefined) {             // the spot on the body as it was built
      const F = m.bones(), o = h.bone * 12, l = intoFrame(F, h.bone, p), q = (i) => F[o + i] ** 2 + F[o + i + 1] ** 2 + F[o + i + 2] ** 2, w = m.wounds || (m.wounds = []);
      w.unshift({ p: frameAt(m.body.B, h.bone, l[0] / q(0), l[1] / q(3), l[2] / q(6)), t: Game.t, r: (h.zone === 'limb' ? 0.1 : 0.17) * (mg ? 0.7 : 1) }); if (w.length > 3) w.length = 3;
    }
    if (mg && Math.random() < 0.6) return;
    const kind = acid ? 2 : 1, back = City.cast(p, add(p, dir, 7));
    if (back && back.barrel === undefined) this.decal(back.p, back.n, rand(0.45, 0.7) * (head ? 1.3 : 1), kind, back.n[2] > 0.7 ? { way: dir, long: 1.7 } : {});
    else for (const [d, r, long] of [[1.3, 0.5, 1.9], [2.6, 0.32, 2.2]]) this.splat(m, p[0] + dir[0] * d + rand(-0.3, 0.3), p[1] + dir[1] * d, r * rand(0.8, 1.3), kind, { way: dir, long });
  },
  // a mark on the ground or on the roof the mutant stands on
  splat(m, x, y, r, kind, o) { const z = m.floor(x, y), roof = Math.abs(z - City.ground(x, y)) > 0.01, s = roof ? [0, 0] : City.slope(x, y); this.decal([x, y, z], norm([-s[0], -s[1], 1]), r, kind, o); },
  // the wounded drip while they walk, the dead lie in what they lose
  gore(m, dt) {
    if (!m.body || !m.wounds) return; const acid = m.kind === 'spitter', kind = acid ? 2 : 1, neck = m.dead && m.noHead && m.dead < 1.6 && !m.vehicle;
    if (!m.dead) { if (m.vehicle) return; const l = m.drip || (m.drip = m.p.slice()); if (Math.hypot(m.p[0] - l[0], m.p[1] - l[1]) > 1.7) { m.drip = m.p.slice(); this.splat(m, m.p[0] + rand(-0.15, 0.15), m.p[1] + rand(-0.15, 0.15), rand(0.09, 0.2), kind); } return; }
    if (neck) for (let i = this.rate(46 * (1 - m.dead / 1.6) * (0.4 + 0.6 * Math.abs(Math.sin(m.dead * 9))), dt); i > 0; i--) { const u = norm(sub(m.J[HEAD], m.J[CHEST])); this.spawn(mix3(m.J[CHEST], m.J[HEAD], 0.65), [u[0] * 2.4 + rand(-0.5, 0.5), u[1] * 2.4 + rand(-0.5, 0.5), u[2] * 2.4 + rand(-0.3, 0.7)], 0.7, 0.028, 0.02, 10, acid ? [0.1, 0.16, 0.02] : [0.06, 0.003, 0.002], 1); }
    if (m.dead > 1.3 && !m.pool) { m.pool = true; const c = m.noHead ? mix3(m.J[CHEST], m.J[HEAD], 0.8) : m.J[CHEST]; if (c[2] - m.floor(c[0], c[1]) < 0.9) this.splat(m, c[0], c[1], 0.72 * m.size * rand(0.85, 1.15), acid ? 2 : 5, { grow: 9, long: 1.25 }); }
  },
  spawn(p, v, life, s0, s1, kind, col, a, delay = 0) { this.pend.push([p[0], p[1], p[2], Game.t + delay, v[0], v[1], v[2], life, s0, s1, kind, Math.random(), col[0], col[1], col[2], a]); },
  burst(n, p, dir, spread, sp, life, s0, s1, kind, col, a) { for (let i = 0; i < n; i++) { const k = rand(0.3, 1) * sp; this.spawn(p, [(dir[0] + rand(-spread, spread)) * k, (dir[1] + rand(-spread, spread)) * k, (dir[2] + rand(-spread, spread)) * k], life * rand(0.6, 1.2), s0 * rand(0.7, 1.3), s1 * rand(0.7, 1.3), kind, col, a); } },
  handle(name, a, b) {
    if (name === 'barrel' || (name === 'restock' && a)) this.stale = true;
    if (!this.on) return; const dust = [0.5, 0.4, 0.31];
    if (name === 'start') { this.flash = 0; this.pend.length = 0; this.dn = this.di = 0; }
    if (name === 'shot' && a === MACHINE) { this.flash = 0.55; if (this.ejector) this.spawn(this.ejector, [rand(1.4, 2.4), rand(-0.6, 0), rand(0.8, 1.8)], 0.8, 0.012, 0.012, 4, [0.6, 0.38, 0.12], 1); }
    if (name === 'shot' && a !== MACHINE) { this.flash = 1; this.lens = [rand(-0.05, 0.05), -0.22]; if (a === ROCKET) { this.shake = 0.6; const d = dirOf(...Game.aim()); this.burst(18, add(Game.eye(), d, -0.8), [-d[0], -d[1], 0.05], 0.3, 7, 1.6, 0.25, 1.4, 3, [0.5, 0.45, 0.4], 0.5); } }
    if (name === 'impact' && b === MACHINE) { const n = a.n; this.burst(2, a.p, n, 0.5, 4, 0.8, 0.1, 0.55, 3, dust, 0.32); this.burst(3, a.p, n, 0.6, 8, 0.6, 0.035, 0.03, a.ground ? 4 : 2, a.ground ? [0.12, 0.09, 0.07] : [1, 0.6, 0.25], 1); if (Math.random() < 0.3) this.decal(a.p, n, 0.09, a.mat === 'earth' ? 3 : 0); return; }
    if (name === 'boom' || name === 'shell') {
      const near = name === 'shell', p = near ? [0, 1.8, City.eye[2] - 0.9] : a, r = near ? 4 : b, up = [0, 0, 0.7], d = len(sub(p, Game.eye()));
      const gz = City.ground(p[0], p[1]); if (p[2] - gz < 2.5) { const s = City.slope(p[0], p[1]); this.decal([p[0], p[1], gz], norm([-s[0], -s[1], 1]), r * 0.55, 4); } this.boomL = { p, r: r * 1.6, t: 0.45 }; this.shake = Math.max(this.shake, near ? 1 : clamp(1.1 - d / 160, 0, 0.9));
      // a hot core, fire thrown outwards, a pillar of soot that goes on rising, a ring of dust along the ground, sparks and clods
      this.burst(7, p, [0, 0, 0.5], 0.5, r * 0.9, 1.6, r * 0.45, r * 1.15, 6, [1, 1, 1], 1); this.burst(20, p, up, 0.9, r * 3.1, 1.3, r * 0.2, r * 0.7, 6, [1, 1, 1], 1); this.burst(8, p, [0, 0, 0.2], 0.4, r * 1.2, 0.8, r * 0.2, r * 0.5, 6, [1, 1, 1], 1);
      for (let i = 0; i < 16; i++) this.spawn(p, [rand(-0.25, 0.25) * r, rand(-0.25, 0.25) * r, r * rand(1.6, 5)], rand(4.5, 7.5), r * 0.3, r * rand(1.1, 1.7), 3, [0.062, 0.05, 0.045], 0.82, 0.3 + i * 0.03);
      for (let i = 0; i < 18; i++) { const w = i / 18 * TAU + rand(-0.1, 0.1), v = r * rand(2.6, 3.6); this.spawn([p[0], p[1], p[2] + 0.2], [Math.cos(w) * v, Math.sin(w) * v, r * rand(0.05, 0.25)], rand(1.1, 1.8), r * 0.12, r * rand(0.4, 0.62), 3, dust, 0.55); }
      this.burst(46, p, [0, 0, 0.7], 1, r * 3.6, 1.5, 0.08, 0.05, 2, [1, 0.6, 0.22], 1); this.burst(22, p, [0, 0, 1], 0.8, r * 2.2, 1.8, 0.17, 0.12, 4, [0.07, 0.055, 0.045], 1);
    }
    if (name === 'cannon') { const p = a.muzzle(), d = frameDir(a.R, 2, 0, 1, 0); this.burst(12, p, d, 0.25, 12, 0.3, 0.3, 0.9, 5, [3, 1.2, 0.35], 0.9); this.burst(14, p, d, 0.5, 6, 2, 0.4, 2, 3, dust, 0.55); }
    if (name === 'crate') { this.burst(16, a, [0, 0, 0.7], 0.8, 7, 1.3, 0.12, 0.09, 4, [0.3, 0.19, 0.1], 1); this.burst(12, a, [0, 0, 0.6], 0.8, 4, 1.4, 0.4, 1.7, 7, [0.07, 0.42, 0.38], 0.7); this.burst(18, a, [0, 0, 0.8], 0.9, 11, 0.9, 0.05, 0.03, 2, [0.3, 1, 0.9], 1); }
    if (name === 'landed') this.burst(14, [a.x, a.y, a.z - 0.5], [0, 0, 0.15], 1, 4, 1.6, 0.4, 1.8, 3, dust, 0.5);
    if (name === 'impact') {                                                       // what flies depends on what was struck
      const n = a.n, p = a.p; this.decal(p, n, a.mat === 'tin' ? 0.11 : 0.17, a.mat === 'earth' ? 3 : 0);
      if (a.mat === 'tin') { this.burst(22, p, n, 0.8, 18, 0.45, 0.04, 0.02, 2, [1, 0.75, 0.35], 1); this.burst(3, p, n, 0.4, 3, 0.9, 0.15, 0.7, 3, [0.16, 0.14, 0.13], 0.4); }
      else if (a.mat === 'earth') { this.burst(10, p, [n[0], n[1], n[2] + 0.6], 0.35, 7, 2, 0.25, 1.9, 3, [0.36, 0.25, 0.16], 0.65); this.burst(9, p, n, 0.6, 8, 0.8, 0.07, 0.06, 4, [0.1, 0.07, 0.045], 1); }
      else { const brick = a.mat === 'brick'; this.burst(9, p, n, 0.5, 5, 1.5, 0.22, 1.5, 3, brick ? [0.45, 0.17, 0.09] : [0.55, 0.52, 0.48], 0.65); this.burst(9, p, n, 0.6, 10, 0.8, 0.055, 0.045, 4, brick ? [0.22, 0.06, 0.03] : [0.24, 0.22, 0.2], 1); this.burst(5, p, n, 0.7, 14, 0.3, 0.03, 0.02, 2, [1, 0.6, 0.25], 1); }
    }
    // the air the bullet tore up, seen through the scope: it shows where a miss went
    if (name === 'flight' && a.arm === RIFLE && Game.aimed()) { const d = sub(a.p, a.q); for (let i = 0; i < 3; i++) { const p = add(a.q, d, i / 3); if (len(sub(p, City.eye)) > 30) this.spawn(p, [rand(-0.7, 0.7), rand(-0.7, 0.7), rand(-0.4, 0.8)], 0.4, 0.04, 0.2, 3, [0.85, 0.8, 0.75], 0.085, -0.0055 * i); } }
    if (name === 'hit') { if (/plate|armor|metal|vent|fuel/.test(a.zone)) { if (!Game.gunner || Math.random() < 0.6) this.burst(16, a.p, [-b[0], -b[1], 0.3], 0.8, 16, 0.4, 0.03, 0.02, 2, [1, 0.7, 0.3], 1); } else this.bleed(a, b); }
    if (name === 'blast' || name === 'shotdown') { const g = [0.45, 0.7, 0.12], r = name === 'blast' ? b : 2.5; this.burst(16, a, [0, 0, 0.5], 1, r * 1.6, 1.4, 0.6, r * 0.45, 5, g, 0.55); this.burst(24, a, [0, 0, 0.8], 1, r * 2, 1.2, 0.07, 0.05, 2, [0.6, 1, 0.2], 1); this.burst(8, a, [0, 0, 0.7], 0.7, 4, 3, 0.8, r * 0.6, 3, [0.24, 0.23, 0.14], 0.5); }
    if (name === 'barrel') { this.burst(14, a, [0, 0, 0.6], 1, 9, 0.8, 1.4, 4.5, 1, [1, 0.5, 0.2], 0.9); this.burst(30, a, [0, 0, 0.7], 1, 22, 1.1, 0.08, 0.05, 2, [1, 0.6, 0.2], 1); this.burst(12, a, [0, 0, 0.9], 0.7, 7, 3.5, 1, 6, 3, [0.09, 0.075, 0.07], 0.75); }
    if (name === 'splash') { const p = [0, 1.6, City.eye[2] - 0.9]; this.shake = 1; this.burst(12, p, [0, -0.2, 0.7], 1, 6, 0.8, 0.2, 0.8, 5, [0.22, 0.36, 0.06], 0.3); this.burst(30, p, [0, 0, 0.8], 1, 8, 1, 0.05, 0.04, 2, [0.6, 1, 0.2], 1); }
    if (name === 'hurt') this.shake = 1;
  },
  // new particles go round in a ring: one upload, two when the ring closes
  flush() {
    const gl = this.gl, P = this.pend; if (!P.length) return; gl.bindBuffer(gl.ARRAY_BUFFER, this.pb); if (P.length > this.MAXP - this.loopN) P.splice(0, P.length - (this.MAXP - this.loopN));
    for (let i = 0; i < P.length;) { const n = Math.min(P.length - i, this.MAXP - this.ring), d = new Float32Array(n * 16); for (let k = 0; k < n; k++) d.set(P[i + k], k * 16); gl.bufferSubData(gl.ARRAY_BUFFER, this.ring * 64, d); i += n; this.ring += n; if (this.ring >= this.MAXP) this.ring = this.loopN; } P.length = 0;
  },
  // so many per second, whatever the frame rate
  rate(perSec, dt) { const n = perSec * dt; return Math.floor(n) + (Math.random() < n % 1 ? 1 : 0); },
  // what smokes and burns by itself
  trails(dt) {
    if (Game.state === 'over' && dt === 0) return;
    for (const b of Game.bullets) if (b.arm === ROCKET) { const n = Math.min(12, Math.ceil(len(sub(b.p, b.last || b.o)) / 0.9)), a = b.last || b.o, d = norm(b.v); for (let i = 0; i < n; i++) { const p = mix3(a, b.p, i / n); this.spawn(p, [rand(-0.5, 0.5) - d[0] * 3, rand(-0.5, 0.5) - d[1] * 3, rand(-0.2, 0.7)], rand(1.2, 2.4), 0.16, rand(0.8, 1.5), 3, [0.5, 0.46, 0.43], 0.42); } for (let i = 0; i < 2; i++) this.spawn(add(b.p, d, -0.45), [-d[0] * 12, -d[1] * 12, -d[2] * 12], 0.12, 0.22, 0.05, 5, [2.6, 1.2, 0.35], 0.9); b.last = b.p.slice(); }
    for (const b of Gear.rolling) { for (let i = this.rate(26, dt); i > 0; i--) this.spawn(add(b.p, [rand(-0.35, 0.35), rand(-0.2, 0.2), rand(0, 0.3)]), [rand(-0.3, 0.3), rand(-0.3, 0.3), rand(1.2, 2.4)], rand(0.35, 0.7), 0.42, 0.14, 1, [1, 0.5, 0.2], 0.95); for (let i = this.rate(6, dt); i > 0; i--) this.spawn(add(b.p, [0, 0, 0.6]), [rand(-0.3, 0.3), 0, rand(1.4, 2.4)], rand(1.6, 2.6), 0.25, 1.3, 3, [0.06, 0.05, 0.045], 0.5); }
    for (const c of Gear.crates) if (c.down) for (let i = this.rate(7, dt); i > 0; i--) this.spawn(add(c.p, [0, 0, 0.7]), [rand(-0.3, 0.3), rand(-0.3, 0.3), rand(3, 5)], rand(4, 6.5), 0.35, rand(2, 3.4), 7, [0.07, 0.42, 0.38], 0.6);
    for (const m of Horde.list) this.gore(m, dt);
    for (const m of Horde.list) if (m.kind === 'tank') {
      if (m.dead) { const k = Math.max(0, 1 - m.dead / 40), o = add(m.p, [0, 0, 1.6]); for (let i = this.rate(9 * k, dt); i > 0; i--) this.spawn(add(o, [rand(-0.8, 0.8), rand(-0.8, 0.8), 0]), [rand(-0.3, 0.3), 0, rand(3, 5)], rand(3, 5), 0.8, rand(2.6, 4.4), 3, [0.05, 0.042, 0.04], 0.6); for (let i = this.rate(16 * k, dt); i > 0; i--) this.spawn(add(o, [rand(-0.7, 0.7), rand(-0.7, 0.7), 0]), [0, 0, rand(1.6, 3.2)], rand(0.5, 0.9), 0.9, 0.3, 1, [1, 0.5, 0.2], 0.9); } else {
        for (let i = this.rate(5, dt); i > 0; i--) this.spawn(frameAt(m.R, 0, pick([-0.8, 0.8]), -3.05, 1.45), [rand(-0.2, 0.2), 0, rand(1, 1.8)], rand(1.2, 2), 0.16, 0.9, 3, [0.08, 0.07, 0.065], 0.5); if (m.speed > 0.8) for (let i = this.rate(8, dt); i > 0; i--) this.spawn(frameAt(m.R, 0, pick([-1.4, 1.4]), -2.6, 0.2), [rand(-0.6, 0.6), rand(-0.6, 0.6), rand(0.3, 1)], rand(1, 2), 0.3, 1.6, 3, [0.45, 0.36, 0.28], 0.35); if (m.charge > 0) this.spawn(m.muzzle(), [rand(-1, 1), rand(-1, 1), rand(-1, 1)], 0.3, 0.1 + m.charge * 0.2, 0.05, 5, [2, 0.7, 0.2], 0.6);
      }
    } else if (m.kind === 'biker' && m.speed > 3 && m.dead < 4) for (let i = this.rate(14, dt); i > 0; i--) this.spawn(frameAt(m.R, 0, 0, -0.95, 0.1), [rand(-0.7, 0.7), rand(-0.7, 0.7), rand(0.4, 1.3)], rand(0.8, 1.6), 0.18, rand(0.9, 1.5), 3, [0.5, 0.4, 0.31], 0.4);
    if (Game.gunner && (Game.heat > 0.55 || (Game.reload > 0 && Game.reload > Game.loadTime() * 0.5))) for (let i = this.rate(10, dt); i > 0; i--) this.spawn(add(this.gunMuzzle || City.nest, [rand(-0.04, 0.04), 0, 0]), [0, 0, rand(0.4, 0.9)], rand(0.8, 1.4), 0.03, 0.2, 3, [0.4, 0.37, 0.35], 0.12);
  },

  // ---------- the sniper and the weapons ----------
  figure(yaw, pitch, up) {
    const G = Game, J = this.selfJ, L = BODY.sniper.L, duck = G.duck, e = City.eye, co = Math.cos(yaw), si = Math.sin(yaw), base = [e[0] - 0.12 * co, e[1] - 0.14, e[2] - EYE_H], low = smooth(0, 1, Math.sin(clamp(G.swap / SWAP, 0, 1) * Math.PI)), big = G.arm === ROCKET;
    const W = (x, y, z) => [base[0] + x * co + y * si, base[1] - x * si + y * co, base[2] + z], put = (k, p) => { J[k][0] = p[0]; J[k][1] = p[1]; J[k][2] = p[2]; }, br = Math.sin(G.t * 1.5) * 0.006;
    // trunk: bladed towards the target, forward into the rifle, down on one knee behind the bags
    const pz = lerp(0.93, 0.44, duck), ln = 0.1 + up * 0.12 + duck * 0.3, tw = 0.28 + up * 0.22, ch = [0, -0.02 + Math.sin(ln) * 0.4, pz + Math.cos(ln) * 0.4 + br], sd = [Math.cos(tw), -Math.sin(tw)];
    put(PELVIS, W(0, -0.02, pz)); put(CHEST, W(...ch)); put(HEAD, W(0.03 + up * 0.035, ch[1] + 0.07 + up * 0.03, ch[2] + 0.25 - up * 0.015));
    const sh = (d) => W(ch[0] + sd[0] * 0.19 * d, ch[1] - 0.01 + sd[1] * 0.19 * d, ch[2] + 0.1 + br);
    // the weapon: held low while looking around, at the shoulder when the scope is up
    // kneeling, the rifle rests on the low bags
    const kn = big ? 0 : duck, f = norm(mix3(dirOf(yaw + (1 - up) * 0.16, pitch * up - (1 - up) * (big ? -0.16 : 0.4) - low * 0.5), dirOf(yaw, -0.02), kn)), hold = add(mix3(W(0.17, 0.1, lerp(big ? 1.4 : 1.2, big ? 1.52 : 1.47, up) - low * 0.25 - duck * 0.62), W(0.17, -0.02, 0.73), kn), f, -Game.kick * 3), r = norm(cross(f, [0, 0, 1])), u = cross(r, f), at = (y, x, z) => add(add(add(hold, f, y), r, x), u, z);
    const load = G.reload > 0 ? 1 - G.reload / G.loadTime() : 0, bt = big ? 0 : load > 0 ? clamp((load - 0.78) / 0.22, 0, 1) : G.bolt > 0 && Gear.semi <= 0 ? clamp(1 - G.bolt / G.boltTime(), 0, 1) : 0, pull = bt > 0 ? smooth(0.25, 0.45, bt) - smooth(0.6, 0.8, bt) : 0, reach = bt > 0 ? smooth(0.05, 0.22, bt) - smooth(0.82, 1, bt) : 0, F = this.F1, mv = (S, k, y, z) => setFrame(S, k, at(y, 0, z), u, r);
    let hR, hL; if (big) {
      const S = F.launcher, out = load > 0 ? 1 - smooth(0.55, 0.85, load) : G.ammo ? 0 : 1; mv(S, 0, 0, 0); mv(S, 1, out * 0.55, 0); if (out > 0.98 && load < 0.3) S.fill(0, 12, 21); this.muzzle = at(-0.6, 0, 0);
      hR = at(0.2, 0, -0.1); hL = mix3(at(0.4, 0, -0.09), at(0.8 + out * 0.5, -0.03, -0.09), load > 0 ? smooth(0, 0.2, load) - smooth(0.88, 1, load) : 0);
    } else {
      const S = F.rifle, mg = load > 0 ? smooth(0.08, 0.25, load) - smooth(0.5, 0.75, load) : 0; mv(S, 0, 0, 0); mv(S, 1, -pull * 0.1, 0); this.muzzle = at(1.6, 0, 0.014);
      // the empty magazine falls, the hand brings a full one from the belt; the bipod comes down when kneeling
      const grip = at(0.34, -0.01, -0.12 - mg * 0.28), belt = load > 0.25 && load < 0.5 ? Math.sin((load - 0.25) * 4 * Math.PI) : 0, hand = mix3(grip, W(-0.2, 0.08, pz + 0.05), belt);
      setFrame(S, 2, add(at(0, 0, -mg * 0.28), sub(hand, grip)), u, r); if (load > 0.25 && load < 0.375) S.fill(0, 24, 33);
      const gone = (load - 0.25) * G.loadTime(); setFrame(S, 4, add(at(0, 0, -0.28), [0, 0, 1], -4.9 * gone * gone), u, r); if (load < 0.25 || gone > 0.5) S.fill(0, 48, 57);
      const fold = 1.45 * (1 - smooth(0.4, 0.9, kn)); setFrame(S, 3, at(0.82, 0, 0), add(add([0, 0, 0], u, Math.cos(fold)), f, -Math.sin(fold)), r);
      hR = mix3(at(0.115, 0, -0.08), at(0.185 - pull * 0.1, 0.062, 0), reach); hL = mix3(at(0.56, 0, -0.05), hand, load > 0 ? smooth(0, 0.1, load) - smooth(0.78, 0.9, load) : 0);
    }
    for (const [S, h, d] of [[SHL, hL, -1], [SHR, hR, 1]]) { const a = sh(d), b = h.slice(), x = norm(sub(b, a)), g = add(b, x, -0.05), k = bend(a, g, L[S], L[S + 1], [co * d * 0.55, -si * d * 0.55, -1]); put(S, a); put(S + 1, k); put(S + 2, g); }
    for (const [H, d, fy, bk] of [[HIL, -1, 0.16, 0.24], [HIR, 1, -0.2, -0.42]]) { const a = W(d * 0.1, -0.02, pz - 0.03), h = W(d * 0.2, lerp(fy, bk, duck), 0.1 + (d > 0 ? duck * 0.05 : 0)), k = bend(a, h, L[H], L[H + 1], [si + co * d * 0.2, co - si * d * 0.2, d > 0 ? -duck * 0.8 : 0.2]); put(H, a); put(H + 1, k); put(H + 2, h); }
    jointFrames(J, this.selfF, 1, L);
  },
  // the machine gun moves with the eye behind it, otherwise it looks out over the city
  mounted(eye, yaw, pitch) {
    const G = Game, m = G.gunner ? smooth(0.6, 1, G.mount) : 0, f = norm(mix3(dirOf(-0.12, -0.16), dirOf(yaw, pitch), m)), r = norm(cross(f, [0, 0, 1])), u = cross(r, f), n = City.nest, S = this.F1.mg, o = add(add(m > 0 ? mix3(n, eye, m) : n, f, 0.62 + 0.1 * m - G.kick * 2.2 * m), u, -0.188 - (G.reload > 0 ? 0.05 * m : 0)); setFrame(S, 1, o, u, r);
    const q = add(add(n, dirOf(-0.12, -0.16), 0.62), [0, 0, 1], -0.17); setFrame(S, 0, [q[0], q[1], q[2] - 0.02], [0, 0, 1], [1, 0, 0]); if (m > 0.2) S.fill(0, 0, 9); this.gunMuzzle = frameAt(S, 1, 0, 1.38, 0.06); this.ejector = frameAt(S, 1, 0.06, 0.05, 0.05);
  },
  // The belt: every shot pulls it on by one round, and only rounds that are left are there, so its end comes
  // out of the box and runs into the gun. Loading: what is left slides back into the box, a new belt comes up.
  belt() {
    const G = Game, S = this.F1.mg, on = G.gunner, mag = G.mags.mg, load = on && G.reload > 0 ? 1 - G.reload / G.loadTime() : -1, fresh = load > 0.4, left = fresh ? MACHINE.mag : on ? G.ammo : mag === undefined ? MACHINE.mag : mag;
    const back = load < 0 ? 0 : fresh ? 1 - smooth(0.5, 0.85, load) : smooth(0.02, 0.25, load), pull = on ? smooth(0, 1, G.bolt / MACHINE.bolt) : 0, shiver = on && load < 0 ? Math.max(0, 1 - G.aired / 0.25) * 0.004 : 0, u = frameDir(S, 1, 0, 0, 1), r = frameDir(S, 1, 1, 0, 0); let n = 0;
    for (let i = 0; i < Math.min(left, BELT.n + 1); i++) {
      const s = (i + pull) * BELT.pitch + back * BELT.L; if (s >= BELT.L) break; const [x, z, tx, tz] = BELT.at(s), F = this.beltF[n++];
      setFrame(F, 0, frameAt(S, 1, x, 0, z + Math.sin(s / BELT.L * Math.PI) * Math.sin(G.t * 70 - s * 45) * shiver), add(add([0, 0, 0], u, tx), r, -tz), add(add([0, 0, 0], r, tx), u, tz));
    }
    return n;
  },
  // weapons not in use lean against the bags
  leaning(name, x) { const S = this.F1[name], y = 0.72, z = City.ground(x, y), f = norm([0.12, 0.28, 1]), r = norm([1, -0.3, 0]), side = norm(add(r, f, -dot(r, f))), u = cross(side, f); for (let k = 0; k < RIGS[name].n; k++) setFrame(S, k, [x, y - 0.08, z + (name === 'launcher' ? 0.58 : 0.24)], u, side); if (name === 'rifle') { setFrame(S, 3, add([x, y - 0.08, z + 0.24], f, 0.82), add([0, 0, 0], f, -1), side); S.fill(0, 48, 57); } },

  // ---------- one picture ----------
  camera() {
    const G = Game, [y, p] = G.aim(), f = dirOf(y, p); let s = G.scope; s = s * s * (3 - 2 * s);
    if (G.state === 'menu') { const a = Math.sin(this.time * 0.05) * 0.1 - 0.13, q = dirOf(a, -0.2); return { eye: add(City.eye, [-1.75, -4.3, 0.75]), f: q, fov: VIEW.fov, s: 0 }; }
    const m = smooth(0, 1, G.mount), eye = mix3(G.behind(y, p), G.eye(), Math.max(G.gunner ? 0 : s, m)); if (G.gunner) return { eye, f, fov: lerp(lerp(VIEW.fov, 48 * DEG, m), 31 * DEG, s), s: 0 };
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
    this.weave(G.state === 'play' ? 2 : 7);
    const cam = this.camera(), inside = G.aimed(); this.flash = Math.max(0, this.flash - dt * 9); this.shake = Math.max(0, this.shake - dt * 2.2); const kl = Math.exp(-dt * 8); this.lens[0] *= kl; this.lens[1] *= kl;
    let f = cam.f; if (this.shake > 0) { const a = this.shake * this.shake * 0.018; f = norm(add(f, [rand(-a, a), 0, rand(-a, a)])); }
    const eye = cam.eye, asp = this.W / this.H, VP = mul4(perspMat(cam.fov, asp, inside ? 1.5 : G.mount > 0 ? 0.09 : 0.25, 2400), viewMat(eye, f)), r = norm(cross(f, [0, 0, 1])), u = cross(r, f), th = Math.tan(cam.fov / 2);
    // moving instances
    if (this.flash > 0.95 && !inside) this.flash = 0.95;
    const extra = [], tr = (a, b, rad, col, gl_) => { const o = new Float32Array(LF); putLump(o, 0, a, b, rad, rad, rad, [1, 0, 0], col, gl_, [-1e3, 0, 0], 0); extra.push(o); };
    for (const b of G.bullets) { if (b.arm === ROCKET || (b.arm === MACHINE && !b.tracer)) continue; const d = len(sub(b.p, eye)), mg = b.arm === MACHINE; if (mg && d < 14) continue; tr(add(b.p, sub(b.q, b.p), mg ? Math.min(1, b.t * 40) : 1.3), b.p, (mg ? 0.016 : 0.012) + d * (mg ? 0.0004 : 0.00022), mg ? [1, 0.5, 0.16] : [1, 0.72, 0.4], mg ? 1 : 0.75); }
    for (const l of Horde.spits) { if (l.kind === 'shell') { tr(l.p, add(l.p, [0, 0, 0.1]), 0.24, [1, 0.45, 0.14], 1); if (Math.random() < 0.8) this.spawn(l.p, [rand(-0.4, 0.4), rand(-0.4, 0.4), rand(-0.2, 0.4)], 1.3, 0.2, 0.9, 3, [0.16, 0.14, 0.13], 0.5); continue; } tr(l.p, add(l.p, [0, 0, 0.1]), 0.42, KINDS.spitter.glow, 1); if (Math.random() < 0.7) this.spawn(l.p, [rand(-0.4, 0.4), rand(-0.4, 0.4), rand(-0.4, 0.4)], 1.1, 0.3, 0.9, 5, [0.35, 0.55, 0.1], 0.4); }
    this.trails(dt); this.flush();
    if (extra.length > this.shots.cap) extra.length = this.shots.cap; gl.bindBuffer(gl.ARRAY_BUFFER, this.shots.b); extra.forEach((e, i) => gl.bufferSubData(gl.ARRAY_BUFFER, i * LF * 4, e));
    const [ay, ap] = G.state === 'menu' ? [Math.sin(this.time * 0.05) * 0.25, -0.1] : G.aim(), self = !inside && (G.gunner ? 0 : G.scope) < 0.75 && G.mount < 0.3; this.batch.clear(); this.crowd(eye, f, th, asp); let mine = [], close = [];
    if (!inside) {
      const plane = [City.ground(0, 0), 0, 0, 1.15], look = { seed: 0.4, plane, tint: [0.22, 1, 1], glow: [0.28, 0.28, 0.28] }, put = (k, n) => this.add(this.rigs[k], this.F1[k], n, null, { ...look, heat: k === 'mg' ? smooth(0.3, 1, G.heat) : 0 }); this.mounted(G.eye(), ay, ap); put('mg', 2); for (let i = this.belt(); i-- > 0;) this.add(this.rigs.cartridge, this.beltF[i], 1, null, look); if (G.mount < 0.7) this.add(this.rigs.perch, this.perchF, 1, null, { seed: 0.7, plane }); this.add(this.bagsMesh, this.one, 1, null, { seed: 0.5, plane });
      const hand = G.arm === ROCKET ? 'launcher' : 'rifle'; if (self) { this.figure(ay, ap, smooth(0, 0.7, G.gunner ? 0 : G.scope)); this.add(this.hi.sniper || this.lo.sniper, this.selfF, NJ, BODY.sniper.B, { seed: 0.37, plane }); } if (G.gunner && !self) { this.leaning('rifle', -2.95); this.leaning('launcher', -2.6); } else this.leaning(hand === 'rifle' ? 'launcher' : 'rifle', -2.6);
      put('rifle', RIGS.rifle.n); put('launcher', 2); mine = [this.bagsMesh, this.rigs.perch]; close = [...mine, this.rigs.mg, this.rigs.cartridge, this.rigs.rifle, this.rigs.launcher, this.hi.sniper, this.lo.sniper];
    }
    this.rows(); const boom = this.boomL; if (boom) { boom.t -= dt; const k = Math.max(0, boom.t / 0.45); this.fires.set([boom.p[0], boom.p[1], boom.p[2] + 1.5, k > 0 ? boom.r * 3.2 * Math.sqrt(k) : 0.01], 28); if (k <= 0) { this.fires.set(this.fire7, 28); this.boomL = null; } }

    K.bind(this.rt.f, this.W, this.H); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LEQUAL); gl.disable(gl.BLEND); gl.clearStencil(0); gl.clear(gl.DEPTH_BUFFER_BIT | gl.STENCIL_BUFFER_BIT);
    // behind the scope only the lens is seen: the rest of the window, more than half of it, is not drawn at all
    if (inside) { gl.clearColor(0, 0, 0, 1); gl.clear(gl.COLOR_BUFFER_BIT); const q = Math.ceil(this.rad * 1.03); gl.enable(gl.SCISSOR_TEST); gl.scissor(Math.max(0, Math.floor(this.W / 2) - q), Math.max(0, Math.floor(this.H / 2) - q), q * 2, q * 2); }
    const sky = () => { for (const k in air) if (k[0] === 'u') { if (air[k].length) K.f3(k, air[k]); else K.f1(k, air[k]); } K.f3('uMuz', (G.gunner && this.gunMuzzle) || this.muzzle || [0, 0, 0]); K.f1('uMuzK', this.flash * air.muz); };
    const use = (k) => { K.use(this.P(k)); sky(); const c = K.cur; if (c.uVP) gl.uniformMatrix4fv(c.uVP, false, VP); if (c.uSM) gl.uniformMatrix4fv(c.uSM, false, this.sm.m); if (c.uFire) gl.uniform4fv(c.uFire, this.fires); K.f3('uEye', eye); K.f3('uSun', SUN); K.f1('uFogK', inside ? air.scopeK : 1); K.f1('uT', G.t); K.tex(0, 'uN', this.noise); K.tex(1, 'uS', this.sm.t); K.f3('uR', r); K.f3('uU', u); };
    const lumps = (o, c) => { gl.bindVertexArray(o.v); gl.drawArraysInstanced(gl.TRIANGLES, 0, this.ballN, c); };
    // what stands right before the eye comes first: the city behind it need not be shaded
    if (close.length) { use('fig'); this.drawFigures(null, close); }
    gl.enable(gl.CULL_FACE);
    use('box'); gl.bindVertexArray(this.city.v); gl.drawArraysInstanced(gl.TRIANGLES, 0, 36, this.city.n); 
    use('ground'); K.tex(3, 'uOcc', this.occ); K.f1('uWet', air.wet); gl.bindVertexArray(this.ground.v); gl.drawElements(gl.TRIANGLES, this.ground.n, gl.UNSIGNED_INT, 0); gl.disable(gl.CULL_FACE);
    use('fig'); this.drawFigures(close); if (extra.length) { use('lump'); lumps(this.shots, extra.length); }
    K.use(this.P('sky')); sky(); K.f3('uSun', SUN); K.f1('uT', G.t); K.tex(0, 'uN', this.noise); K.f3('uF', f); K.f3('uR', [r[0] * th * asp, r[1] * th * asp, r[2] * th * asp]); K.f3('uU', [u[0] * th, u[1] * th, u[2] * th]); K.tri();
    // shadows of the living and the dead: each spot is darkened once
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
    if (this.dn) { gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-3, -6); use('decal'); gl.bindVertexArray(this.dv); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.dn); gl.disable(gl.POLYGON_OFFSET_FILL); }
    if (this.calls.length) { gl.enable(gl.STENCIL_TEST); gl.stencilFunc(gl.EQUAL, 0, 255); gl.stencilOp(gl.KEEP, gl.KEEP, gl.INCR); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(-2, -4); use('cast'); this.drawFigures(mine); gl.disable(gl.POLYGON_OFFSET_FILL); gl.disable(gl.STENCIL_TEST); }
    use('part'); K.f1('uWind', 1.6 + G.wind); K.f1('uAsh', inside ? 0 : air.ash); gl.bindVertexArray(this.pv); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.MAXP);
    // eyes: the dots by which you find them from the ridge
    let g = 0; const px = this.H / 2 / th;
    for (const m of Horde.list) { if (m.dead || g > 190) continue; const h = m.J[HEAD], look = Math.cos(m.yaw - Math.atan2(eye[0] - h[0], eye[1] - h[1])), k = Math.max(air.eyeK, m.vehicle ? (0.3 + 1.2 * smooth(-0.1, 0.7, look)) * 1.3 : 0.4 + 0.6 * smooth(-0.1, 0.7, look)) + m.charge * 1.5; if (k > 0) this.gd.set([h[0], h[1] - 0.2, h[2] + 0.05, (inside ? 0.2 * m.size + m.charge * 0.2 : 0.9 + m.charge) * air.eyeS, ...m.K.glow, (inside ? 0.2 : 0.55) * k * air.eyeA], g++ * 8); }
    for (const c of Gear.crates) this.gd.set([c.p[0], c.p[1], c.p[2] + 0.75, inside ? 0.6 : 1.4, 0.15, 1, 0.9, (inside ? 0.4 : 0.8) * (0.6 + 0.4 * Math.sin(this.time * 6))], g++ * 8);
    for (const b of Gear.rolling) this.gd.set([b.p[0], b.p[1], b.p[2] + 0.4, 2.2, 1, 0.42, 0.1, 0.7], g++ * 8); for (const b of G.bullets) if (b.arm === ROCKET && g < 198) this.gd.set([...add(b.p, norm(b.v), -0.6), 2.4, 1, 0.55, 0.2, 1.4], g++ * 8);
    if (this.flash > 0 && G.gunner && this.gunMuzzle) this.gd.set([...this.gunMuzzle, 0.1, 1, 0.55, 0.2, this.flash * 1.3], g++ * 8);   // small: the eye looks straight over it else if (this.flash > 0 && self) this.gd.set([...this.muzzle, G.arm === ROCKET ? 2.2 : 1.3, 1, 0.6, 0.25, this.flash * 5], g++ * 8);
    if (g) { gl.bindBuffer(gl.ARRAY_BUFFER, this.gb); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.gd, 0, g * 8); use('glint'); K.f1('uPx', px); K.f1('uMin', (inside ? air.eyeMin : 8.5) * this.H / 1000); gl.bindVertexArray(this.gv); gl.drawArrays(gl.POINTS, 0, g); }
    gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);

    gl.disable(gl.SCISSOR_TEST);
    gl.bindFramebuffer(gl.READ_FRAMEBUFFER, this.rt.f); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, this.hf); gl.blitFramebuffer(0, 0, this.W, this.H, 0, 0, this.W, this.H, gl.COLOR_BUFFER_BIT, gl.NEAREST);
    const bl = this.LV[this.level].bloom, B = this.blooms;
    if (bl) {
      K.use(this.P('down')); B.forEach((b, i) => { K.bind(b.f, b.w, b.h); K.tex(0, 'uA', i ? B[i - 1].t : this.hdr); K.f1('uCut', i ? 0 : 1.05); K.tri(); });
      K.use(this.P('up')); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); for (let i = B.length - 1; i > 0; i--) { K.bind(B[i - 1].f, B[i - 1].w, B[i - 1].h); K.tex(0, 'uA', B[i].t); K.tri(); } gl.disable(gl.BLEND);
    }
    K.bind(null, this.W, this.H); K.use(this.P('lens')); K.tex(0, 'uA', this.hdr); K.tex(1, 'uB', B[0].t); K.tex(2, 'uN', this.noise); K.f2('uRes', this.W, this.H); K.f1('uSharp', this.level < 2 ? 0.55 : 0); { const z = dot(SUN, f), a = z > 0.02 && bl && !inside ? air.shaft * smooth(0.02, 0.35, z) : 0; K.f3('uRay', a > 0 ? [0.5 + dot(SUN, r) / z / th / asp / 2, 0.5 + dot(SUN, u) / z / th / 2, a] : [0, 0, 0]); } K.f2('uOff', this.lens[0] + G.sway[0] * 30, this.lens[1] + G.sway[1] * 30 - G.kick * 9);
    this.iris = inside ? Math.min(1, (this.iris || 0) + dt * 5) : 0; K.f1('uRad', this.rad); K.f1('uScope', inside ? Math.max(0.05, this.iris) : 0); K.f1('uFlash', this.flash); K.f1('uHurt', Math.max(G.hurt, G.state === 'play' && G.hp < 30 ? 0.3 + 0.1 * Math.sin(this.time * 5) : 0)); K.f1('uT', this.time); K.f1('uDuck', G.duck); K.f1('uDry', G.state === 'over' ? 1 : 0); K.f1('uBl', bl ? 1 : 0); K.tri();
    if (gl.getError && this.check) { const e = gl.getError(); if (e) throw new Error('GL error ' + e); }
  },
  // window coordinates of a point in the world, or null behind the camera
  project(p) { const c = this.camera(), d = sub(p, c.eye), r = norm(cross(c.f, [0, 0, 1])), u = cross(r, c.f), z = dot(d, c.f); if (z < 0.1) return null; const k = innerHeight / 2 / Math.tan(c.fov / 2) / z; return [innerWidth / 2 + dot(d, r) * k, innerHeight / 2 - dot(d, u) * k, z]; }
};
Game.listeners.push((n, a, b) => View.handle(n, a, b));
