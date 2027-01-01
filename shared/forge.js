// ============================================================
// FORGE: one WebGL2 renderer shared by every XFIRE game.
//
// The games keep drawing their units with Canvas 2D. Forge takes that canvas as
// a texture once per frame and adds what Canvas 2D cannot do:
//
//   light     A directional light buffer at a fraction of the screen size. Every
//             light is one instanced quad, so a hundred cost about as much as ten.
//             Each marches towards its source through a height map (rocks, walls,
//             tiles, units), so explosions throw moving shadows.
//   ground    A height field baked once on the GPU (normals, occlusion, soft sun
//             shadows), lit per pixel, with a live decal map: craters and tracks
//             are real relief and stay.
//   particles Fire, lit smoke, sparks, debris. A particle is uploaded once when it
//             is born; the vertex shader works out where it is. No per-frame CPU.
//   post      HDR bloom, shock waves that bend the picture, heat haze, grade.
//
// World space is (x, y, z) with z up. setCamera() maps it to view pixels, so the
// same code serves a top-down, an isometric and a side view.
//
// Forge.create() returns null when the machine cannot do it (no WebGL2, no float
// targets, software rendering). Every game then draws the way it did before.
// ============================================================
(function () {
'use strict';
const Forge = window.Forge = { VERSION: '20261226g' };
// ?perf=1 shows refresh rate, late pictures, script and GPU time (shared/perf.js)
if (/[?&]perf=1/.test(location.search) && document.currentScript) { const s = document.createElement('script'); s.src = document.currentScript.src.replace('forge.js', 'perf.js'); document.head.appendChild(s); }

// ---- GLSL shared by several programs ----
const NOISE = `
uint hsh(uvec2 v){ v=v*1664525u+1013904223u; v.x+=v.y*1664525u; v.y+=v.x*1664525u; v^=v>>16u; v.x+=v.y*1664525u; v.y+=v.x*1664525u; v^=v>>16u; return v.x; }
float h1(ivec2 p){ return float(hsh(uvec2(p+ivec2(70000)))>>8)/16777215.; }
vec2 h2(ivec2 p){ return vec2(h1(p),h1(p+ivec2(911,357))); }
vec2 qf(vec2 f){ return f*f*f*(f*(f*6.-15.)+10.); }
float vn(vec2 p){ ivec2 i=ivec2(floor(p)); vec2 f=qf(fract(p)); return mix(mix(h1(i),h1(i+ivec2(1,0)),f.x),mix(h1(i+ivec2(0,1)),h1(i+ivec2(1,1)),f.x),f.y); }
float fbm(vec2 p){ float a=.5,s=0.; mat2 m=mat2(.8,.6,-.6,.8); for(int i=0;i<5;i++){ s+=a*vn(p); p=m*p*2.03+17.; a*=.5; } return s/.97; }
float rfbm(vec2 p){ float a=.5,s=0.; mat2 m=mat2(.8,.6,-.6,.8); for(int i=0;i<5;i++){ s+=a*(1.-abs(2.*vn(p)-1.)); p=m*p*2.03+17.; a*=.5; } return s/.97; }
vec3 wor(vec2 p){ ivec2 i=ivec2(floor(p)); vec2 f=fract(p); float a=9.,b=9.,id=0.; for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ ivec2 o=ivec2(x,y); vec2 r=vec2(o)+h2(i+o)-f; float d=dot(r,r); if(d<a){b=a;a=d;id=h1(i+o+ivec2(77,13));}else if(d<b)b=d; } return vec3(sqrt(a),sqrt(b),id); }
`;
// the same noises on a wrapping lattice, for textures that have to tile
const TILE_NOISE = `
int wrapi(int a,int n){ return ((a%n)+n)%n; }
ivec2 wr(ivec2 i,int n){ return ivec2(wrapi(i.x,n),wrapi(i.y,n)); }
float tvn(vec2 p,int n){ ivec2 i=ivec2(floor(p)); vec2 f=qf(fract(p)); return mix(mix(h1(wr(i,n)),h1(wr(i+ivec2(1,0),n)),f.x),mix(h1(wr(i+ivec2(0,1),n)),h1(wr(i+ivec2(1,1),n)),f.x),f.y); }
float tfbm(vec2 u,int n,int oct){ float a=.5,s=0.,w=0.; for(int i=0;i<oct;i++){ s+=a*tvn(u*float(n)+float(i)*.37,n); w+=a; n*=2; a*=.5; } return s/w; }
float tbil(vec2 u,int n,int oct){ float a=.5,s=0.,w=0.; for(int i=0;i<oct;i++){ s+=a*abs(2.*tvn(u*float(n)+float(i)*.37,n)-1.); w+=a; n*=2; a*=.55; } return s/w; }
vec3 twor(vec2 u,int n){ vec2 p=u*float(n); ivec2 i=ivec2(floor(p)); vec2 f=fract(p); float a=9.,b=9.,id=0.; for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ ivec2 o=ivec2(x,y); ivec2 c=wr(i+o,n); vec2 r=vec2(o)+h2(c)-f; float d=dot(r,r); if(d<a){b=a;a=d;id=h1(c+ivec2(77,13));}else if(d<b)b=d; } return vec3(sqrt(a),sqrt(b),id); }
`;
const HEAD = '#version 300 es\nprecision highp float;precision highp int;precision highp sampler2D;precision highp sampler2DArray;\n';
const QUAD_VS = HEAD + `out vec2 v; void main(){ v=vec2((gl_VertexID<<1)&2,gl_VertexID&2); gl_Position=vec4(v*2.-1.,0.,1.); }`;

const FS = {};
FS.noise = HEAD + NOISE + TILE_NOISE + `in vec2 v; out vec4 o;
void main(){ o=vec4(smoothstep(.42,.92,1.-tbil(v,4,5)), tfbm(v,4,5), twor(v,8).x, h1(ivec2(gl_FragCoord.xy))); }`;

// Tiling close-up materials: normal.xy, albedo change, height. 0 sand, 1 rock, 2 gravel
FS.detail = HEAD + NOISE + TILE_NOISE + `in vec2 v; out vec4 o; uniform int uK; uniform float uPx;
float H(vec2 u){
  if(uK==0){
    float w=tfbm(u,3,3), w2=tfbm(u+.31,5,3);
    float rip=sin(6.28318*(u.x*5.+u.y*22.+(w-.5)*6.+(w2-.5)*2.));
    rip=mix(rip,1.-pow(abs(rip),.7)*2.,.35);
    float amp=smoothstep(.36,.66,tfbm(u+.13,3,2));
    vec3 pb=twor(u,24); float peb=pb.z>.86?smoothstep(.34,.0,pb.x):0.;
    return rip*.16*amp+tfbm(u,48,3)*.34+tfbm(u,10,3)*.3+peb*.5;
  } else if(uK==1){
    vec2 q=u+vec2(tfbm(u,6,3),tfbm(u+.5,6,3))*.06;
    vec3 a=twor(q,7), b=twor(q+.21,17);
    float cr=smoothstep(.0,.13,a.y-a.x), cr2=smoothstep(.0,.16,b.y-b.x);
    return cr*.45+cr2*.16+a.z*.34+b.z*.12+tfbm(u,20,4)*.55;
  }
  vec3 a=twor(u,26), b=twor(u+.37,52);
  return max(sqrt(max(0.,.36-a.x*a.x))*(.5+a.z*.8), sqrt(max(0.,.3-b.x*b.x))*.5)+tfbm(u,40,2)*.22;
}
void main(){ float e=uPx, h=H(v); vec2 g=vec2(H(v+vec2(e,0))-H(v-vec2(e,0)),H(v+vec2(0,e))-H(v-vec2(0,e)));
  float st=uK==1?5.2:uK==0?3.4:4.2; vec3 n=normalize(vec3(-g*st,1.)); o=vec4(n.xy*.5+.5, clamp(h*.8+.1,0.,1.), clamp(h,0.,1.)); }`;

// ---- ground bake ----
// mask: r = signed distance to the rock edge in world units (inside > 0),
//       g = signed distance to the liquid edge, b = road 0..1, a = rock height
FS.height = HEAD + NOISE + `in vec2 v; out vec4 o; uniform sampler2D uMask; uniform vec2 uW; uniform vec4 uP; uniform float uSeed; uniform vec4 uR;
// uP: dune height, slope width, edge warp, liquid depth. uR: ledges, crack depth, ruts, plateau noise
void main(){
  vec2 w=v*uW, s=w+uSeed*131.7;
  vec2 wp=(vec2(fbm(s*.021),fbm(s*.021+43.))-.5)*uP.z;
  vec4 m=texture(uMask,(w+wp)/uW);
  float sd=m.r+(fbm(s*.06)-.5)*uP.z*.45+(fbm(s*.19)-.5)*uP.z*.16;
  float p=clamp(sd/uP.y,0.,1.);
  float big=fbm(s*.0042+9.), dn=rfbm(vec2(s.x*.0034+big*1.4,s.y*.0068-big));
  float base=(dn-.5)*uP.x+(fbm(s*.02)-.5)*uP.x*.34;
  float led=(fbm(s*.03)-.5)*.22;
  float mesa=smoothstep(0.,.34+led,p)*.5+smoothstep(.4+led,.6+led,p)*.29+smoothstep(.72,.95,p)*.21;
  mesa=mix(smoothstep(0.,.8,p),mesa,uR.x);
  vec2 cw=vec2(fbm(s*.03),fbm(s*.03+60.))*1.6; vec3 wo=wor(s*.021+cw), wo2=wor(s*.075+cw*1.3);
  float crack=smoothstep(.09,.0,wo.y-wo.x)*.75+smoothstep(.10,.0,wo2.y-wo2.x)*.25*wo.z;
  float rock=smoothstep(-1.5,3.,sd);
  float h=base*(1.-.7*rock)+m.a*mesa;
  h+=rock*((wo.z-.5)*uR.w+(wo2.z-.5)*uR.w*.45-crack*uR.y*smoothstep(.1,.5,p)+(fbm(s*.09)-.5)*uR.w*.8);
  // loose blocks around the foot of the cliffs
  float skirt=smoothstep(-26.,-2.,sd)*(1.-rock);
  vec3 bl=wor(s*.055+(fbm(s*.12)-.5)*.5); float blk=bl.z>.45?smoothstep(.0,.3,(.2+bl.z*.22)-bl.x):0.; blk*=skirt;
  h+=blk*(2.5+bl.z*4.);
  // roads: a shallow bed with two ruts
  h=mix(h,base*.55-1.2+(vn(s*.16)-.5)*.8,m.b*(1.-rock));
  float liq=smoothstep(-9.,7.,m.g+(fbm(s*.05)-.5)*16.);
  h-=liq*uP.w*(1.-rock);
  // one channel for both: road above zero, scattered blocks below
  o=vec4(h,rock,m.b*(1.-rock)-step(.12,blk)*(1.-rock),liq*(1.-rock));
}`;

FS.surface = HEAD + NOISE + `in vec2 v; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; layout(location=2) out vec4 o2;
uniform sampler2D uH; uniform vec2 uW; uniform vec2 uTx; uniform vec3 uSun; uniform float uSeed,uHk; uniform vec3 uC[8]; uniform vec2 uStrata; uniform float uOil,uMac;
float H(vec2 w){ return texture(uH,w/uW).r; }
void main(){
  vec2 w=v*uW, s=w+uSeed*131.7; vec4 c=texelFetch(uH,ivec2(gl_FragCoord.xy),0); float h=c.r, e=uTx.x;
  vec2 g=vec2(H(w+vec2(e,0))-H(w-vec2(e,0)),H(w+vec2(0,e))-H(w-vec2(0,e)))/(2.*e);
  vec3 N=normalize(vec3(-g,1.));
  // ambient occlusion from two rings
  float ao=0.; float j=h1(ivec2(gl_FragCoord.xy))*6.283;
  for(int i=0;i<10;i++){ float a=j+float(i)*.6283; vec2 d=vec2(cos(a),sin(a));
    ao+=clamp((H(w+d*5.)-h)/5.-.1,0.,1.6)*.5+clamp((H(w+d*17.)-h)/17.-.06,0.,1.4)+clamp((H(w+d*44.)-h)/44.-.05,0.,1.)*.8; }
  ao=1./(1.+ao*.16);
  // sun shadow: march the height field, widening the penumbra with distance
  float sh=1.; vec2 sd=normalize(uSun.xy); float rise=uSun.z/length(uSun.xy); float jj=.5+h1(ivec2(gl_FragCoord.yx))*.9;
  for(int i=0;i<44;i++){ float t=(float(i)+jj)*(1.4+float(i)*.055); float d=H(w+sd*t)-(h+rise*t+.35); sh=min(sh,1.-clamp(d/(.9+t*.085),0.,1.)); }
  // colour
  float rock=c.g, road=max(c.b,0.), liq=c.a, blk=max(-c.b,0.);
  float m1=fbm(s*.0061), m2=fbm(s*.021+5.), m3=fbm(s*.11);
  vec3 sand=mix(uC[0],uC[1],smoothstep(.28,.74,m1*.62+m2*.38+(h*.006)));
  sand=mix(sand,uC[2],smoothstep(.56,.76,fbm(s*.0092+31.))*.72);
  // dried clay plates in the hollows
  vec3 cl=wor(s*.052+fbm(s*.03)); float clay=smoothstep(.6,.72,fbm(s*.0075+71.))*smoothstep(1.,-3.,h);
  sand=mix(sand,uC[2]*(.82+cl.z*.3)*(1.-.4*smoothstep(.09,.0,cl.y-cl.x)),clay*.75);
  sand*=.9+m3*.22;
  // from far away no desert is one colour: iron-red and pale salt regions, gravel fans drawn out by the wind
  if(uMac>0.){ float r1=fbm(s*.0019+140.), r2=fbm(vec2(s.x*.0016+s.y*.0009,s.y*.0062-s.x*.003)+(m1-.5)*1.6+17.), fan=smoothstep(.5,.72,r2);
    sand*=mix(vec3(1.),mix(vec3(1.13,.93,.78),vec3(.9,.98,1.08),smoothstep(.36,.64,r1)),uMac);
    sand*=1.-uMac*.42*fan*(.55+.6*m3); float pb=vn(s*.55)*.6+vn(s*1.3)*.4; sand*=1.+uMac*fan*smoothstep(.56,.75,pb)*.55-uMac*fan*smoothstep(.42,.25,pb)*.3;
    sand*=1.-uMac*.3*smoothstep(1.5,-4.,h); }
  float band=vn(vec2(h*uStrata.x+m2*3.,2.)), band2=vn(vec2(h*uStrata.x*2.7+m2*2.,9.));
  vec3 rk=mix(uC[3],uC[4],clamp(band*.75+band2*.35-.05,0.,1.));
  float flat_=smoothstep(.55,.9,N.z);
  rk=mix(rk,mix(uC[4],uC[1],.45)*(.8+m3*.35),flat_*uStrata.y);
  rk*=.72+.5*fbm(s*.05+90.);
  vec3 col=mix(sand,rk,max(rock,blk*.85));
  // the road channel can hold oil instead: a stained rim and a black pool
  float rd=uOil>0.?max(smoothstep(.0,.55,road)*(.35+.5*m3),smoothstep(.5,.62,road)):road*(.72+.4*m3);
  col=mix(col,uC[5]*(.86+m2*.3),clamp(rd,0.,1.));
  // drifted sand settles in sheltered corners of the rock
  col=mix(col,sand*1.02,rock*flat_*smoothstep(.93,.7,ao)*.7);
  float wet=smoothstep(.02,.5,liq)*(1.-smoothstep(.5,.95,liq)*.4);
  col=mix(col,uC[6],wet*.8); col=mix(col,uC[7],smoothstep(.45,.75,liq));
  o0=vec4(col,ao);
  o1=vec4(N.xy*.5+.5,sh,clamp(h/uHk*.5+.25,0.,1.));
  o2=vec4(max(rock,blk*.7),road,liq,smoothstep(.35,.7,vn(s*.03+7.))*(1.-rock));
}`;

// ---- light buffer ----
const LIGHT_VS = HEAD + `layout(location=0) in vec4 l0; layout(location=1) in vec4 l1; layout(location=2) in vec4 l2;
uniform vec4 uM; uniform vec4 uO; uniform vec2 uView; out vec2 vP; flat out vec4 L0; flat out vec4 L1; flat out vec4 L2; flat out mat2 vI;
void main(){ vec2 c=vec2(float(gl_VertexID&1),float(gl_VertexID>>1))*2.-1.;
  vec2 ext=vec2(length(uM.xz),length(uM.yw))*l0.w; vec2 ctr=uM.xy*l0.x+uM.zw*l0.y+uO.xy; vec2 p=ctr+c*ext;
  vP=p; L0=l0; L1=l1; L2=l2; mat2 m=mat2(uM.xy,uM.zw); vI=inverse(m);
  gl_Position=vec4(p.x/uView.x*2.-1.,1.-p.y/uView.y*2.,0.,1.); }`;
const lightFS = (steps) => HEAD + `in vec2 vP; flat in vec4 L0; flat in vec4 L1; flat in vec4 L2; flat in mat2 vI;
layout(location=0) out vec4 o0; layout(location=1) out vec4 o1;
uniform vec4 uM; uniform vec4 uO; uniform vec2 uView; uniform sampler2D uHgt; uniform sampler2D uSrc; uniform vec4 uOcc; uniform vec4 uOw; uniform vec4 uSR;
// uOcc: world height scale, unit height, absorption length, unit occlusion on. uOw: world origin, size
float occ(vec2 q,float rz){ float b=0.;
  if(uOcc.x>0.){ vec2 t=(q-uOw.xy)/uOw.zw; if(t.x>0.&&t.y>0.&&t.x<1.&&t.y<1.) b=clamp((textureLod(uHgt,t,0.).a*2.-.5)*uOcc.x-rz,0.,2.)*.5; }
  if(uOcc.w>0.){ vec2 s=uSR.z>0.?(q-uSR.xy)/uSR.zw:(uM.xy*q.x+uM.zw*q.y+uO.xy)/uView; b=max(b,step(.6,textureLod(uSrc,vec2(s.x,1.-s.y),0.).a)*clamp(uOcc.y-rz,0.,2.)*.5); }
  return b; }
void main(){
  vec2 p=vI*(vP-uO.xy); vec2 d=L0.xy-p; float z=L0.z; float ds=length(d); float dist=sqrt(ds*ds+z*z); float x=dist/L0.w;
  if(x>=1.) discard;
  float att=1.-x*x*x*x; att=att*att/(1.+9.*x*x);
  if(L2.z>-1.){ float a=dot(-d/max(ds,.001),L2.xy); att*=smoothstep(L2.w,L2.z,a)*smoothstep(2.,60.,ds); }
  float sh=1.;
  ${steps ? `if(L1.a>0.){ float n=${steps}.; float jt=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715)))); float T=0.;
    for(int i=0;i<${steps};i++){ float s=(float(i)+jt)/n; vec2 q=p+d*s; float near=ds*s, far=ds*(1.-s);
      float b=0.; if(near>uOw.x*0.+3.) { b=occ(q,z*s+1.); if(uOcc.w>0.&&(far<30.||near<15.)) b=uOcc.x>0.?clamp((textureLod(uHgt,(q-uOw.xy)/uOw.zw,0.).a*2.-.5)*uOcc.x-z*s-1.,0.,2.)*.5:0.; }
      T+=b*ds/n; }
    sh=mix(1.,exp(-T/uOcc.z),L1.a); }` : ''}
  vec3 c=L1.rgb*att*sh; float w=max(c.r,max(c.g,c.b));
  o0=vec4(c,w); o1=vec4(vec3(d,z)/max(dist,.001)*w,w);
}`;
FS.blur = HEAD + `in vec2 v; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; uniform sampler2D uA; uniform sampler2D uB; uniform vec2 uT;
void main(){ vec4 a=vec4(0.),b=vec4(0.); float s=0.; for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ float w=(x==0?2.:1.)*(y==0?2.:1.); vec2 q=v+vec2(x,y)*uT*1.35; a+=texture(uA,q)*w; b+=texture(uB,q)*w; s+=w; } o0=a/s; o1=b/s; }`;

// ---- scene: ground or frame, lit ----
const sceneFS = (o) => HEAD + (o.ground ? '#define GROUND\n' : '') + (o.layer ? '#define LAYER\n' : '') + (o.lite ? '#define LITE\n' : '') + (o.stage ? '#define STAGE\n' : '') + (o.pixelated ? '#define PIXELATED\n' : '') + (o.veil ? '#define VEIL\n' : '') + `
in vec2 v; out vec4 o;
uniform sampler2D uSrc,uL0,uL1,uNoi; uniform vec2 uView; uniform vec4 uM; uniform vec4 uO; uniform vec4 uInv; uniform float uT; uniform vec2 uSrcPx;
uniform vec3 uAmb,uSunC,uSunD,uFog; uniform vec4 uK; // uK: relief, rim, lit gain, keep-bright
uniform vec4 uCloud; uniform vec2 uWind; uniform vec4 uSR;
#ifdef VEIL
uniform sampler2D uVeil; uniform vec4 uVR; uniform vec3 uVS,uVA;
#endif
#ifdef GROUND
uniform sampler2D uT0,uT1,uT2,uDec; uniform sampler2DArray uDet; uniform vec4 uOw; uniform vec3 uGAmb; uniform vec2 uDecPx; uniform vec4 uDetS,uLod; uniform vec3 uSky; uniform vec3 uSoot; uniform float uUnit,uOil,uTar;
#endif
float lum(vec3 c){ return dot(c,vec3(.3,.59,.11)); }
vec3 hot(float t){ return vec3(1.,.32,.06)*t+vec3(.9,.7,.25)*max(0.,t-.8)+vec3(.4,.6,.9)*max(0.,t-2.); }
// square texels with a one-pixel soft edge: pixel art that scrolls by fractions without shimmer
vec2 sharp(vec2 u,vec2 ts){ vec2 p=u*ts, i=floor(p+.5); return (i+clamp((p-i)/max(fwidth(p),1e-4),-.5,.5))/ts; }
${o.stage ? o.stage.glsl : ''}
void main(){
  vec2 px=vec2(v.x,1.-v.y)*uView; vec2 w=mat2(uInv.xy,uInv.zw)*(px-uO.xy);
  vec4 l0=texture(uL0,v), l1=texture(uL1,v); l0.rgb/=1.+.2*max(l0.r,max(l0.g,l0.b)); // many lamps on one spot do not burn it out
  vec3 ld=l1.w>1e-4?l1.xyz/l1.w:vec3(0.,0.,1.); float dirn=clamp(length(ld),0.,1.);
  float cl=1.;
  if(uCloud.w>0.){ vec2 q=w*uCloud.z+uWind*uT*uCloud.x; cl=1.-uCloud.w*smoothstep(.44,.66,texture(uNoi,q).g*.62+texture(uNoi,q*2.3+.4).g*.38); }
  vec2 su=uSR.z>0.?vec2((w.x-uSR.x)/uSR.z,1.-(w.y-uSR.y)/uSR.w):v;
#ifdef PIXELATED
  vec4 s=texture(uSrc,sharp(su,vec2(textureSize(uSrc,0))));
#else
  vec4 s=texture(uSrc,su);
#endif
  vec3 g=vec3(0.);
#ifdef GROUND
  // Everything below that only some pixels need sits in a branch. In there the level of detail
  // is given, not derived: Direct3D would otherwise work out both sides of every branch.
  // uLod: log2 of texels per pixel for the three detail layers, and for the noise at scale 1.
  #define NOI(q,k) textureLod(uNoi,q,uLod.w+log2(k))
  #define DET(k,n) textureLod(uDet,vec3(w*uDetS[k],n),uLod[k])
  #define DEC(x,y) textureLod(uDec,gu+vec2(x,y),0.).r
  vec2 gu=(w-uOw.xy)/uOw.zw; float inb=step(0.,gu.x)*step(0.,gu.y)*step(gu.x,1.)*step(gu.y,1.);
  vec4 t0=texture(uT0,gu), t1=texture(uT1,gu), t2=texture(uT2,gu); vec4 dc=texture(uDec,gu);
#ifdef LAYER
  if(inb>0.&&s.a<.999){   // off the map or covered: nothing to see
#endif
  vec2 bn=t1.xy*2.-1.; vec3 N=vec3(bn,sqrt(max(.02,1.-dot(bn,bn))));
  vec4 d0=DET(0,0.), d1=vec4(0.), d2=vec4(0.);
  float gr=clamp(t2.a*.8+t2.g*.55,0.,1.);
  if(t2.r>0.) d1=DET(1,1.);
  if(gr>0.){ d2=DET(2,2.); gr*=smoothstep(.3,.75,d2.a+t2.g*.3); }
  vec4 det=mix(mix(d0,d2,gr),d1,t2.r);
  float liq=smoothstep(.45,.75,t2.b);
  N.xy+=(det.xy*2.-1.)*uDetS.w*(1.-liq)*(1.-.45*t2.g);
  if(dc.g>0.) N.xy-=vec2(DEC(uDecPx.x,0.)-DEC(-uDecPx.x,0.),DEC(0.,uDecPx.y)-DEC(0.,-uDecPx.y))*.5*(1.-liq);
  vec3 alb=t0.rgb*t0.rgb; float dm=det.z-.45;
  alb*=1.+dm*(.75+.3*t2.r);
  float soot=clamp(dc.g*(.8+.5*d0.a),0.,1.); alb=mix(alb,uSoot,soot*.86);
  alb*=1.-clamp(dc.b,0.,1.)*.42;
  vec3 wv=vec3(0.);
  if(liq>0.01){ vec2 q=w*.012; wv.xy=vec2(NOI(q+uT*vec2(.012,.005),.012).g-NOI(q*1.7-uT*vec2(.009,.011),.0204).g, NOI(q.yx*1.3+uT*.01,.0156).g-.5)*.32; N=normalize(mix(N,vec3(wv.xy,1.),liq)); }
  float oil=uOil>0.?max(smoothstep(.5,.62,t2.g),liq*uTar)*(1.-smoothstep(.35,.8,soot)):0.;
  if(oil>.01){ vec2 q=w*.016; wv.xy=vec2(NOI(q+uT*.006,.016).g-.5,NOI(q.yx-uT*.005,.016).g-.5)*.2; N=mix(N,vec3(wv.xy,1.),oil); }
  N=normalize(N);
  float cav=mix(1.,smoothstep(.1,.6,det.a),.35);
  float ndl=max(dot(N,uSunD),0.)*t1.z;
  vec3 light=uSunC*ndl*cl+uGAmb*t0.a*cav*(.72+.28*N.z);
  float ll=max(dot(N,ld),0.)+(1.-dirn)*.55; light+=l0.rgb*ll*uK.z*(.6+.4*t0.a);
  g=alb*light;
  // wet and oily surfaces mirror the sky and the fires around them
  vec3 V=vec3(0.,.35,.94); float sp=pow(max(dot(reflect(-uSunD,N),V),0.),60.)*t1.z*cl; float wet=max(max(liq,oil),smoothstep(.03,.4,t2.b)*.4);
  g+=wet*(uSky*(1.-.78*oil)*(.16+.5*pow(1.-max(dot(N,V),0.),2.))+uSunC*sp*1.6+l0.rgb*pow(max(dot(N,normalize(ld+V)),0.),18.)*(1.4-.9*oil));
  if(oil>.01){ float th=NOI(w*.0045+wv.xy*.5,.0045).g*3.+N.x*4.; g+=oil*(.5+.5*cos(6.283*(th+vec3(0.,.33,.67))))*(uSky+l0.rgb)*.05*uOil*smoothstep(.5,.7,NOI(w*.006+.3,.006).g+N.y*1.5); }
  if(dc.a>0.) g+=hot(clamp(dc.a,0.,4.)*smoothstep(.25,.85,NOI(w*.02,.02).r+.25*sin(uT*3.+w.x*.1)))*1.5;
#ifndef LITE
  // sand smoking across the ground with the wind
  float bs=NOI(vec2(dot(w,uWind),dot(w,vec2(-uWind.y,uWind.x))*3.6)*.0011-vec2(uT*.055,0.),.0034).g;
  if(bs>.3) bs*=NOI(w*.0019-uWind*uT*.04,.0019).g;
  g+=uSunC*uC_dust(bs)*cl*(1.-liq);
#endif
#ifdef LAYER
  }
#else
  g*=inb;
#endif
  g=sqrt(max(g,0.));
#endif
#ifdef STAGE
  g=sqrt(max(stage(w,l0.rgb*uK.z,ld),0.));
#endif
  #define SRC(d) textureLod(uSrc,su+(d),0.)
#ifdef LAYER
  if(s.a>.004){
#endif
  vec3 c=s.rgb; float a=max(s.a,.001);
  vec2 e=uSrcPx; float lx=lum(SRC(vec2(e.x,0.)).rgb)-lum(SRC(vec2(-e.x,0.)).rgb), ly=lum(SRC(vec2(0.,-e.y)).rgb)-lum(SRC(vec2(0.,e.y)).rgb);
  vec2 sd=uM.xy*ld.x+uM.zw*ld.y; float sl=length(sd); sd=sl>.001?sd/sl*min(1.,length(ld.xy)):vec2(0.);
  vec3 n=normalize(vec3(-vec2(lx,ly)*uK.x,1.)); float dl=max(dot(n,normalize(vec3(sd,.55+ld.z))),0.);
  float rim=0.;
#ifdef LAYER
  #ifdef PIXELATED
  rim=clamp(a-SRC(vec2(sd.x,-sd.y)*e*1.1).a,0.,1.)*uK.y;
#else
  rim=clamp(a-SRC(vec2(sd.x,-sd.y)*e*3.).a,0.,1.)*uK.y;
#endif
#endif
  vec3 lit=uAmb*cl+l0.rgb*uK.z*(.35+.9*dl+rim*2.2);
  float br=max(c.r,max(c.g,c.b))/a; lit=mix(lit,max(lit,vec3(1.)),smoothstep(uK.w,uK.w+.16,br));
  c*=sqrt(max(lit,0.)); c+=sqrt(l0.rgb*uK.z)*rim*.12*a;
#ifdef LAYER
  g=c+g*(1.-s.a); }
#else
  g=c;
#endif
  vec3 hdr=g*g;
  if(uFog!=vec3(0.)) hdr+=l0.rgb*uFog*(.55+.9*texture(uNoi,w*.0016+uWind*uT*.012).g);
#ifdef STAGE
  hdr=front(hdr,w,l0.rgb*uK.z);
#endif
#ifdef VEIL
  // What nobody has seen lies under slow clouds, what was seen before is dim and cold.
  { vec2 ts=uVR.zw*vec2(textureSize(uVeil,0)), k=uWind*uT; vec2 wb=vec2(textureLod(uNoi,w*.0013+k*.004,0.).g,textureLod(uNoi,w.yx*.0013-k*.003,0.).g)-.5;
    #define VL(p) (textureLod(uVeil,((p)-uVR.xy)*uVR.zw,0.).a)
    vec2 q=w+wb*64., h=.5/ts; float vv=(VL(q+h)+VL(q-h)+VL(q+vec2(h.x,-h.y))+VL(q+vec2(-h.x,h.y)))*.25;
    if(vv>.004){ float dim=smoothstep(.0,.58,vv); hdr=mix(hdr,mix(hdr,vec3(lum(hdr)),.55)*vec3(.16,.18,.235),dim);
      if(vv>.45){ vec2 p=w*.00085+k*.0035+wb*.035, sd=normalize(uM.xy*uVS.x+uM.zw*uVS.y); vec2 up=vec2(uVS.xy)*.016;
        #define CL(a) (textureLod(uNoi,a,0.).g*.56+textureLod(uNoi,(a)*2.3-k*.004,0.).r*.28+textureLod(uNoi,(a)*5.9+k*.006,0.).r*.16)
        float n=CL(p), n2=CL(p+up), cv=smoothstep(.62,.9,vv+(n-.5)*.7), re=clamp(.42+(n-n2)*5.5,0.,1.);
        vec3 cc=uVA*(.15+3.2*n*n)+uVS.z*vec3(1.,.8,.58)*re*re*(.2+1.3*n*n)*(.5+5.*cv*(1.-cv)); cc+=l0.rgb*uK.z*.1*(.4+re);
        hdr=mix(hdr,cc,cv); } } }
#endif
  o=vec4(hdr,1.);
}`.replace('uC_dust(bs)', '(uSky*.25+.2)*smoothstep(.3,.52,bs)*.07');

// ---- decal stamps: r relief, g soot, b pressed track, a heat ----
const DECAL_VS = HEAD + `layout(location=0) in vec4 d0; layout(location=1) in vec4 d1; uniform vec4 uOw; uniform float uPad; out vec2 v; flat out vec4 D;
void main(){ vec2 c=vec2(float(gl_VertexID&1),float(gl_VertexID>>1))*2.-1.; D=d1; float s=sin(d0.w),k=cos(d0.w); vec2 q=vec2(d0.z,d0.z*d1.y); v=c*(1.+uPad/max(abs(q),vec2(.01))); q*=v;
  vec2 w=d0.xy+vec2(q.x*k-q.y*s,q.x*s+q.y*k); vec2 t=(w-uOw.xy)/uOw.zw; gl_Position=vec4(t*2.-1.,0.,1.); }`;
FS.decal = HEAD + NOISE + `in vec2 v; flat in vec4 D; out vec4 o; // D: kind, aspect, strength, seed
// A trace of soot marks the stamp and two texels around it: where there is none, the scene shader need not look for edges
void main(){ if(max(abs(v.x),abs(v.y))>1.){ o=vec4(0.,1e-5,0.,0.); return; }
  float r=length(v), a=atan(v.y,v.x); float k=abs(D.z), hot=step(0.,D.z); o=vec4(0.);
  if(D.x<.5){ // crater: bowl, raised lip, thrown rays
    float n=fbm(vec2(cos(a),sin(a))*1.7+D.w*19.)*.5+fbm(v*4.+D.w*7.)*.3; float q=r*(1.25-n*.62);
    float bowl=-smoothstep(.42,.0,q)*3.4, lip=exp(-pow((q-.5)/.12,2.))*2.6*(.6+n);
    float ray=pow(vn(vec2(a*5.1+D.w*50.,D.w*9.)),2.)*smoothstep(1.,.35,r);
    o=vec4((bowl+lip+(fbm(v*9.+D.w)-.5)*1.2*smoothstep(.8,.3,r))*k, (smoothstep(.95,.1,q)*.75+ray*.55)*min(1.,k), 0., smoothstep(.42,.05,q)*2.2*k*hot);
  } else if(D.x<1.5){ // scorch
    float n=fbm(v*3.+D.w*31.); o.g=smoothstep(1.,.1,r*(1.5-n))*.7*k; o.a=smoothstep(.4,.0,r)*.7*k*hot;
  } else if(D.x<2.5){ // track link
    float bar=smoothstep(.15,.5,abs(v.x)); float edge=smoothstep(1.,.75,abs(v.y))*smoothstep(1.,.7,abs(v.x)); o=vec4(-(.35+.5*(1.-bar))*edge*k,0.,edge*(.1+.1*(1.-bar))*k,0.);
  } else { // splat
    float n=fbm(vec2(cos(a),sin(a))*2.4+D.w*23.); o.b=smoothstep(1.,.75,r*(1.7-n*1.1))*k; o.g=o.b*.3; }
  o.g+=1e-5;
}`;

// ---- particles ----
// 0 fire 1 smoke 2 spark 3 glow 4 dust 5 ring 6 debris 7 ember 8 muzzle 9 beam 10 splash
const PART_VS = HEAD + `layout(location=0) in vec4 a0; layout(location=1) in vec4 a1; layout(location=2) in vec4 a2; layout(location=3) in vec4 a3; layout(location=4) in vec4 a4;
uniform vec4 uM,uO; uniform vec4 uV; uniform float uT; uniform vec2 uWind; uniform sampler2D uL0,uL1; uniform vec3 uAmb;
out vec2 vU; out vec2 vS; flat out vec4 vA; flat out vec4 vC; flat out vec4 vB; flat out vec3 vL; flat out vec2 vD;
vec2 pj(vec3 p){ return uM.xy*p.x+uM.zw*p.y+uO.xy+uO.zw*p.z; }
void main(){ vec2 c=vec2(float(gl_VertexID&1),float(gl_VertexID>>1))*2.-1.; float t=uT-a0.w,L=a1.w,k=t/L; gl_Position=vec4(3.,3.,0.,1.); if(t<0.||t>L) return;
  int kd=int(a3.x+.5); float dr=max(a2.z,.001), ex=exp(-dr*t), e=(1.-ex)/dr; vec3 p=a0.xyz, vel=a1.xyz; vec2 dir=vec2(1.,0.); float spd=0.;
  if(kd==9){ vec2 A=pj(a0.xyz),B=pj(a1.xyz); vec2 d=B-A; float ln=max(length(d),.01); d/=ln; float w=a2.x*uV.z; vec2 q=mix(A,B,c.x*.5+.5)+d*c.x*w+vec2(-d.y,d.x)*c.y*w; vU=vec2(c.x,c.y); vA=vec4(9.,0.,a3.y,a3.z); vB=vec4(ln,w,0.,0.); vC=a4; vS=q/uV.xy; vL=vec3(0.); vD=vec2(0.); gl_Position=vec4(vS.x*2.-1.,1.-vS.y*2.,0.,1.); return; }
  p.xy+=vel.xy*e; float g=a2.w;
  if(g>0.){ float fl=a3.w; float z0=max(p.z-fl,.01); float vi=sqrt(vel.z*vel.z+2.*g*z0), t1=(vel.z+vi)/g; if(t<t1){ p.z=fl+z0+vel.z*t-.5*g*t*t; vel.z-=g*t; } else { float v2=vi*.34,t2=2.*v2/g,tb=t-t1; if(tb<t2){ p.z=fl+v2*tb-.5*g*tb*tb; vel.z=v2-g*tb; } else { p.z=fl; vel.z=0.; ex*=.05; } } }
  else p.z+=vel.z*e;
  if(kd==1||kd==4||kd==7||kd==0) p.xy+=uWind*t*t*(kd==7?9.:5.)*min(1.,t);
  vel.xy*=ex; if(g<=0.) vel.z*=ex;
  float s=mix(a2.x,a2.y,1.-pow(1.-k,2.2))*uV.z; vec2 ctr=pj(p); vec2 sv=(uM.xy*vel.x+uM.zw*vel.y+uO.zw*vel.z); spd=length(sv);
  vec2 q; float rot=a3.y*6.283+(g>0.?t*(a3.y-.5)*22.*step(.5,ex*8.):a3.w*t);
  if(kd==2||kd==8||kd==10){ dir=spd>.01?sv/spd:vec2(1.,0.); float ln=kd==2?max(s,min(spd*.045,s*16.)):s; if(kd==8) ln=s*2.1; q=ctr+dir*(c.x*ln+(kd==8?ln*.72:0.))+vec2(-dir.y,dir.x)*c.y*s; vB=vec4(ln,s,0.,0.); }
  else { float cr=cos(rot),sr=sin(rot); vec2 r=kd==5?c*vec2(1.,uV.w):vec2(c.x*cr-c.y*sr,c.x*sr+c.y*cr); q=ctr+r*s; vB=vec4(cr,sr,s,0.); }
  vU=c; vA=vec4(float(kd),k,a3.y,a3.z); vC=a4; vS=q/uV.xy; vec2 cs=clamp(ctr/uV.xy,0.,1.); vL=textureLod(uL0,vec2(cs.x,1.-cs.y),0.).rgb;
  vec4 ld=textureLod(uL1,vec2(cs.x,1.-cs.y),0.); vec2 lv=uM.xy*ld.x+uM.zw*ld.y; float ll=length(lv); vD=ll>1e-4?lv/ll*min(1.,length(ld.xy)/max(ld.w,1e-4)*1.4):vec2(0.);   // on the screen, towards the light
  gl_Position=vec4(vS.x*2.-1.,1.-vS.y*2.,0.,1.); }`;
FS.part = HEAD + `in vec2 vU; in vec2 vS; flat in vec4 vA; flat in vec4 vC; flat in vec4 vB; flat in vec3 vL; flat in vec2 vD; out vec4 o;
uniform sampler2D uNoi; uniform float uT; uniform vec3 uAmb; uniform vec2 uSunS;
vec3 bb(float t){ return vec3(.55,.07,.008)*smoothstep(.02,.4,t)+vec3(.95,.3,.03)*smoothstep(.3,.75,t)+vec3(1.,.62,.2)*1.6*smoothstep(.62,1.05,t)+vec3(.7,.7,.6)*2.*smoothstep(.95,1.4,t); }
void main(){ int kd=int(vA.x+.5); float k=vA.y,sd=vA.z,I=vA.w,r=length(vU); vec3 c=vC.rgb; o=vec4(0.);
  if(kd==9){ float x=max(0.,(abs(vU.x)*(vB.x*.5+vB.y)-vB.x*.5)/vB.y); float d=length(vec2(x,vU.y)); float a=exp(-d*d*5.)*smoothstep(1.,.7,d); float core=exp(-d*d*42.); o=vec4((c*a+core*1.6)*I*vC.a,0.); return; }
  if(r>1.&&kd!=2&&kd!=6&&kd!=8) discard;
  if(kd==0||kd==1||kd==4){
    vec2 q=vU*.21+vec2(sd*7.3,sd*3.1); float body=1.-r*r;
    if(kd==0){
      // a rolling ball of fire: the flow folds the noise, what cools down turns to soot with glowing seams
      q+=(vec2(texture(uNoi,q*.8+vec2(k*.06,sd)).g,texture(uNoi,q*.8+vec2(sd,-k*.08)).g)-.5)*(.1+.1*k);
      float n=texture(uNoi,q+vec2(0.,k*.10)).r*.58+texture(uNoi,q*2.6-vec2(k*.12,sd)).r*.28+texture(uNoi,q*6.1+vec2(sd,k*.2)).r*.14;
      float d=body*1.5-(1.-n)*mix(.95,2.1,k)-k*.2, a=smoothstep(.0,.26,d);
      float T=clamp(d*1.5+(n-.52)*mix(.5,2.1,k),0.,1.45)*(1.-k*.62)+.1*(1.-k), cold=smoothstep(.5,.12,T)*smoothstep(.12,.5,k);
      vec3 f=bb(T)*I*c, soot=vec3(.045,.038,.033)*(uAmb*.8+vL*.9)*(.6+.8*n); float fade=1.-smoothstep(.55,1.,k);
      o=vec4((f*(1.-cold)+soot*cold*a)*a*fade,a*mix(.84,.95,cold)*fade*vC.a); return; }
    float n=texture(uNoi,q+vec2(0.,k*.10)).r*.62+texture(uNoi,q*2.6-vec2(k*.12,sd)).r*.38;
    float d=body*1.45-(1.-n)*mix(.75,1.35,k); float a=smoothstep(.0,kd==4?1.1:.62,d)*smoothstep(0.,.1,k)*pow(1.-k,.95)*vC.a;
    // the puff as a ball of folds: bright towards the sun, lit by fires from their side, dark in between
    vec2 up=vec2(uSunS.x*vB.x+uSunS.y*vB.y,-uSunS.x*vB.y+uSunS.y*vB.x), sl=vec2(vD.x*vB.x+vD.y*vB.y,-vD.x*vB.y+vD.y*vB.x);   // both into the puff's own frame
    float n2=texture(uNoi,q+up*.024+vec2(0.,k*.10)).r, fold=(n-n2)*1.9;
    float lm=clamp(.56+.44*dot(vU,up)+fold,.14,1.5), sd2=clamp(.42+.75*dot(vU,sl)+(n-.5)*.9,.05,1.6);
    vec3 col=c*(uAmb*lm*1.06+vL*sd2)*(.72+.56*n);
    if(I>0.){ float h=smoothstep(.45,.0,k)*smoothstep(.1,.8,d)*(.35+1.3*smoothstep(.45,.8,n)); col+=bb(h*.9)*I*h; }
    o=vec4(col*a,a); return; }
  if(kd==2){ float x=vU.x; float w=max(0.,1.-abs(vU.y)*1.05); float t=smoothstep(-1.,.85,x)*smoothstep(1.,.85,x); o=vec4(mix(c,vec3(1.),pow(w,6.)*.6)*w*w*t*I*(1.-k*k),0.); return; }
  if(kd==3){ float f=1.-r; o=vec4(c*f*f*(1.+f*f*2.)*I*(1.-k)*vC.a,0.); return; }
  if(kd==5){ float w=mix(.34,.06,k); float a=smoothstep(w,0.,abs(r-(1.-w)))*pow(1.-k,1.6); o=vec4(c*a*I*vC.a,0.); return; }
  if(kd==6){ vec2 p=vU; float a=atan(p.y,p.x); float R=.62+.22*sin(a*3.+sd*40.)+.14*sin(a*5.+sd*90.); float d=R-length(p); float m=smoothstep(.0,.12,d); float sh=.45+.75*clamp(dot(normalize(p+vec2(.001)),vec2(-.6,-.7))*.5+.5,0.,1.); vec3 col=c*(uAmb*sh+vL)*vC.a; float h=(1.-smoothstep(0.,.55,k))*I; col+=bb(.35+h*.5)*h*smoothstep(0.,.3,d); float f=1.-smoothstep(.85,1.,k); o=vec4(col*m*f,m*f); return; }
  if(kd==7){ float f=max(0.,1.-r); float fl=.6+.4*sin(uT*21.+sd*60.); o=vec4(c*f*f*3.*I*fl*(1.-k)*smoothstep(0.,.08,k),0.); return; }
  if(kd==8){ float x=vU.x*.5+.5, y=abs(vU.y); float n=texture(uNoi,vec2(x*.3+sd,vU.y*.22+sd*3.)).r; float w=mix(.16,.5,sin(min(1.,x*1.15)*3.1416)); float f=smoothstep(w,w*.1,y*(1.25-n*.5))*smoothstep(1.,.35,x+n*.25-.1)*smoothstep(0.,.06,x); float st=exp(-pow(y*7.,2.))*exp(-x*3.); o=vec4((bb(f*1.3)*c+vec3(1.,.85,.6)*st)*I*(1.-k),f*.2); return; }
  if(kd==10){ float d=1.-length(vU*vec2(1.,1.35)); float n=texture(uNoi,vU*.16+sd).r; float m=smoothstep(.25,.4,d+n*.5-.22-k*.25); o=vec4(c*(uAmb+vL)*m*vC.a,m*vC.a)*(1.-smoothstep(.7,1.,k)); }
}`;

// ---- post ----
FS.down = HEAD + `in vec2 v; out vec4 o; uniform sampler2D uA; uniform vec2 uT; uniform vec2 uTh;
vec3 s(vec2 d){ return min(texture(uA,v+d*uT).rgb,vec3(24.)); }
vec3 kn(vec3 c){ if(uTh.x<=0.) return c; float l=max(c.r,max(c.g,c.b)); float f=clamp((l-uTh.x)/uTh.y,0.,1.); return c*(f*f+uTh.y*.02); }
void main(){ vec3 a=s(vec2(-1,-1))+s(vec2(1,-1))+s(vec2(-1,1))+s(vec2(1,1)); vec3 b=s(vec2(0,-2))+s(vec2(-2,0))+s(vec2(2,0))+s(vec2(0,2)); vec3 d=s(vec2(-2,-2))+s(vec2(2,-2))+s(vec2(-2,2))+s(vec2(2,2)); vec3 e=s(vec2(0));
  o=vec4(kn(a*.125+b*.0625+d*.03125+e*.125),1.); }`;
FS.up = HEAD + `in vec2 v; out vec4 o; uniform sampler2D uA; uniform vec2 uT; uniform float uG;
void main(){ vec3 c=vec3(0.); for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++) c+=texture(uA,v+vec2(x,y)*uT*1.2).rgb*float((2-abs(x))*(2-abs(y))); o=vec4(c/16.*uG,1.); }`;
// Very bright light smears sideways, as in a wide film lens: two passes over a small picture
FS.streak = HEAD + `in vec2 v; out vec4 o; uniform sampler2D uA; uniform vec2 uT; uniform float uTh;
void main(){ vec3 c=vec3(0.); float s=0.; for(int i=-6;i<=6;i++){ float w=exp(-abs(float(i))*.36); vec3 a=texture(uA,v+uT*float(i)).rgb; if(uTh>0.) a*=smoothstep(uTh,uTh*3.,max(a.r,max(a.g,a.b))); c+=a*w; s+=w; } o=vec4(c/s,1.); }`;
FS.final = HEAD + `in vec2 v; out vec4 o; uniform sampler2D uA,uB,uNoi; uniform vec2 uView; uniform float uT; uniform vec4 uSh[8]; uniform vec4 uSw[8]; uniform vec4 uHt[8]; uniform int uNs,uNh;
uniform vec4 uG; uniform vec3 uTint,uLift; uniform vec4 uVg; uniform vec4 uFl; uniform sampler2D uC; uniform vec4 uSt; uniform vec3 uShd,uHil; uniform vec4 uHz,uSfD,uSfC; uniform vec2 uOff; // uG: bloom, exposure, saturation, contrast. uVg: vignette, grain, aberration, sharpness. uFl: flash. uSt: streaks. uShd, uHil: colour of shade and light
// What is too bright keeps its hue and then goes to white, as film does. Channel by channel alone,
// every orange fire ends as the same flat yellow; a part of it stays in for the warmth.
float kn(float x){ const float a=.58; return x<a?x:a+(1.-a)*(1.-exp(-(x-a)/(1.-a))); }
vec3 tm(vec3 x){ float p=max(max(x.r,max(x.g,x.b)),1e-4), q=kn(p); vec3 h=x*(q/p); h=mix(h,vec3(q),1.-1./(.035*max(p-q,0.)+1.)); return mix(h,vec3(kn(x.r),kn(x.g),kn(x.b)),.5); }
vec3 sq(vec2 u){ vec3 c=min(texture(uA,u).rgb,vec3(16.)); return c/(1.+max(c.r,max(c.g,c.b))); }
void main(){ vec2 px=vec2(v.x,1.-v.y)*uView, d=vec2(0.); float ed=0.;
  for(int i=0;i<uNs;i++){ vec2 q=(px-uSh[i].xy)/vec2(1.,uSw[i].x); float l=length(q); float x=(l-uSh[i].z)/uSw[i].y; float a=exp(-x*x)*uSh[i].w; d+=q/max(l,1.)*a*(x<0.?1.:-.6); ed+=a*.012; }
  for(int i=0;i<uNh;i++){ vec2 q=(px-uHt[i].xy)/uHt[i].z; float a=max(0.,1.-dot(q,q)); if(a>0.){ vec2 n=vec2(texture(uNoi,px*.0042+vec2(0.,uT*.33)).g,texture(uNoi,px*.0051+vec2(.4,uT*.41)).g)-.5; d+=n*a*a*uHt[i].w; } }
  vec2 u=v+vec2(d.x,-d.y)/uView; vec2 cc=v-.5; float ca=uVg.z*dot(cc,cc)+ed*.35; vec3 c;
  if(ca>.0004){ vec2 k=cc*ca*.05+vec2(d.x,-d.y)/uView*.1; c=vec3(texture(uA,u+k).r,texture(uA,u).g,texture(uA,u-k).b); } else c=texture(uA,u).rgb;
  // sharper where there is room for it: no halo at hard edges, nothing at the bright end
  if(uVg.w>0.){ vec2 e=1./vec2(textureSize(uA,0)); vec3 m=sq(u), n0=sq(u+vec2(0.,e.y)), n1=sq(u-vec2(0.,e.y)), n2=sq(u+vec2(e.x,0.)), n3=sq(u-vec2(e.x,0.));
    vec3 lo=min(m,min(min(n0,n1),min(n2,n3))), hi=max(m,max(max(n0,n1),max(n2,n3))); vec3 w=-sqrt(clamp(min(lo,1.-hi)/max(hi,1e-3),0.,1.))*uVg.w; vec3 s=(m+(n0+n1+n2+n3)*w)/(1.+4.*w); c*=max(s,0.)/max(m,1e-3); }
  if(uHz.a>0.){ float n=texture(uNoi,(px-uOff)*vec2(.00042,.0009)+uT*vec2(.006,.001)).g; float z=smoothstep(.25,1.05,v.y)*uHz.a*(.45+1.1*n); c=mix(c,uHz.rgb,clamp(z,0.,.9)); }
  // beams through gaps in the clouds: they lie still over the land and breathe slowly
  if(uSfC.a>0.){ vec2 q=(px-uOff)/uView.y; float a=dot(q,vec2(-uSfD.y,uSfD.x)), b=dot(px/uView.y-vec2(.5*uView.x/uView.y,.5),uSfD.xy);
    float s=texture(uNoi,vec2(a*.11+uT*.0016,uSfD.z+uT*.0023)).g*.6+texture(uNoi,vec2(a*.41-uT*.002,uSfD.z+.37)).g*.4; s=smoothstep(.47,.74,s);
    c+=uSfC.rgb*uSfC.a*s*(1.-smoothstep(-.75,.8,b))*(.55+.9*texture(uNoi,q*.33+uT*vec2(.01,.004)).g); }
  c+=texture(uB,u).rgb*uG.x+texture(uC,u).rgb*uSt.rgb;
  c*=uG.y; c=c*uTint+uLift*(1.-min(vec3(1.),c*3.)); float l=dot(c,vec3(.25,.65,.1)); c=max(mix(vec3(l),c,uG.z),0.); c*=mix(uShd,uHil,smoothstep(.02,.55,l));
  c=mix(c,uFl.rgb,uFl.a);
  c=sqrt(tm(c)); c=mix(c,c*c*(3.-2.*c),uG.w);
  float vg=dot(cc*vec2(1.1,1.),cc*vec2(1.1,1.)); c*=1.-uVg.x*smoothstep(.12,.62,vg);
  c+=(texture(uNoi,gl_FragCoord.xy/256.+fract(uT*vec2(7.31,3.17))).a-.5)*uVg.y;
  o=vec4(c,1.); }`;
FS.copy = HEAD + `in vec2 v; out vec4 o; uniform sampler2D uA; void main(){ o=texture(uA,vec2(v.x,1.-v.y)); }`;

// ============================================================
// capability check, one shared switch for all games
// ============================================================
let support = null;
Forge.setting = function (v) {
  try {
    if (v !== undefined) { if (v === 'auto') localStorage.removeItem('xfire-forge'); else localStorage.setItem('xfire-forge', v); }
    return localStorage.getItem('xfire-forge') || 'auto';
  } catch { return 'auto'; }
};
Forge.why = '';
// The switch in the pause menus: the line beside it says when a choice applies and,
// while the GPU graphics are off, why. control() cycles auto, on, off on a button
// and returns what to call when its menu opens.
Forge.note = () => { Forge.supported(); return 'Applies at the next start.' + (Forge.why ? ' GPU graphics off: ' + Forge.why + '.' : ''); };
Forge.control = function (button, note) {
  const next = { auto: 'on', on: 'off', off: 'auto' };
  const label = () => { button.textContent = 'Effects: ' + Forge.setting(); };
  const show = () => { label(); note.textContent = Forge.note(); };
  button.addEventListener('click', () => { Forge.setting(next[Forge.setting()] || 'auto'); show(); });
  label();
  return show;
};
// ?fres=0.4 bakes smaller, ?fpx=0.4 renders at most 0.4 megapixels: for tests on software GL
Forge.testRes = +(/[?&]fres=([\d.]+)/.exec(location.search) || [0, 1])[1];
const forceLevel = +(/[?&]flevel=(\d)/.exec(location.search) || [0, -1])[1];
const testPx = +(/[?&]fpx=([\d.]+)/.exec(location.search) || [0, 0])[1];
function wanted() {
  const m = /[?&]forge=(\w+)/.exec(location.search);
  return m ? (m[1] === '0' || m[1] === 'off' ? 'off' : 'on') : Forge.setting();
}
Forge.supported = function () {
  if (support !== null) return support;
  const no = (w) => { Forge.why = w; return (support = false); };
  const want = wanted();
  if (want === 'off') return no('switched off');
  const c = document.createElement('canvas'); c.width = c.height = 4;
  let gl; try { gl = c.getContext('webgl2', { failIfMajorPerformanceCaveat: want !== 'on' }); } catch { gl = null; }
  if (!gl) return no('no hardware WebGL2');
  if (!gl.getExtension('EXT_color_buffer_float') && !gl.getExtension('EXT_color_buffer_half_float')) return no('no float render targets');
  const dbg = gl.getExtension('WEBGL_debug_renderer_info');
  const name = dbg ? String(gl.getParameter(dbg.UNMASKED_RENDERER_WEBGL)) : '';
  Forge.renderer = name;
  const lose = gl.getExtension('WEBGL_lose_context'); if (lose) lose.loseContext();
  if (want !== 'on' && /swiftshader|llvmpipe|softpipe|software|basic render/i.test(name)) return no('software renderer');
  return (support = true);
};

// Fixed-step clock for every game. Browsers report frame times that wobble around
// the display rate; fed into a plain accumulator that gives frames with zero or two
// steps, which looks like stutter although nothing is slow. Times within 1.2 ms of a
// whole number of refreshes are snapped to it. alpha says how far the picture is
// between the last two steps, for displays faster than the simulation; ms is the smoothed
// frame time, for what moves once per picture (a scrolling camera).
Forge.ticker = function (hz = 60, maxSteps = 5) {
  const step = 1000 / hz; let acc = 0, ref = 1000 / 60, seen = 0;
  const T = { alpha: 1, steps: 0, ms: step, reset() { acc = 0; T.alpha = 1; } };
  T.advance = function (ms) {
    if (!(ms > 0)) ms = step;
    if (ms > 250) { acc = 0; ms = step; }
    // learn the refresh interval from the frames that fit one of the usual rates
    for (const r of [60, 75, 90, 100, 120, 144, 165, 240, 50]) { const t = 1000 / r; if (Math.abs(ms - t) < .5) { if (Math.abs(ref - t) > .1) { if (++seen > 20) { ref = t; seen = 0; } } else seen = 0; break; } }
    const n = Math.round(ms / ref); if (n > 0 && Math.abs(ms - n * ref) < 1.2) ms = n * ref;
    acc += ms; T.ms = ms; let c = Math.floor(acc / step + .02);
    if (c > maxSteps) { c = maxSteps; acc = c * step; }
    acc = Math.max(0, acc - c * step); T.steps = c;
    // no blending (and no lag) where the display is not faster; whole ratios show the newest state
    const m = step / ref; T.alpha = m < 1.03 ? 1 : Math.min(1, (acc + (Math.abs(m - Math.round(m)) < .03 ? ref : 0)) / step);
    return c;
  };
  return T;
};

// Times of day, the same in every game: sun, ground ambient, what the sprites get, sky, haze, darkness
Forge.hours = {
  noon: { sun: [1.95, 1.72, 1.34], gamb: [.36, .41, .5], amb: [1.04, 1.02, .98], sky: [.5, .62, .8], fog: .008, night: 0 },
  afternoon: { sun: [1.95, 1.6, 1.16], gamb: [.34, .38, .48], amb: [1.02, .98, .94], sky: [.5, .6, .75], fog: .012, night: 0 },
  low: { sun: [1.95, 1.22, .7], gamb: [.32, .31, .42], amb: [1.04, .9, .76], sky: [.7, .5, .45], fog: .02, night: 0 },
  dusk: { sun: [1.35, .58, .3], gamb: [.25, .22, .36], amb: [.76, .58, .58], sky: [.7, .34, .3], fog: .035, night: .55 },
  night: { sun: [.2, .26, .42], gamb: [.085, .105, .19], amb: [.3, .34, .5], sky: [.1, .14, .26], fog: .055, night: 1 },
  dawn: { sun: [.85, .62, .55], gamb: [.21, .23, .33], amb: [.62, .6, .68], sky: [.5, .45, .5], fog: .045, night: .6 }
};
Forge.mixLight = function (a, b, k) { const o = {}; for (const n in b) o[n] = Array.isArray(b[n]) ? b[n].map((v, i) => a[n][i] + (v - a[n][i]) * k) : a[n] + (b[n] - a[n]) * k; return o; };

const PF = 20, MAXP = 8192, MAXI = 640, LF = 12, MAXL = 160, DF = 8, MAXD = 512;
const lin = (r) => r * r;
Forge.rgb = function (hex) {
  const n = parseInt(hex.slice(1), 16);
  return [lin((n >> 16 & 255) / 255), lin((n >> 8 & 255) / 255), lin((n & 255) / 255)];
};

// WebGL2 toolkit: programs, uniforms by name, textures, targets. Forge.create builds on
// it, and so does any game that draws its own geometry (WARHEAD's table).
Forge.kit = function (gl) {
  // ---- programs, compiled on demand ----
  const progs = {};
  function prog(key, vs, fs) {
    if (progs[key]) return progs[key];
    prewarm(key, vs, fs);
    const { p, a, b } = early[key]; delete early[key];
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      const log = [gl.getShaderInfoLog(a), gl.getShaderInfoLog(b), gl.getProgramInfoLog(p)].filter(Boolean).join('\n');
      throw new Error('Forge shader ' + key + ': ' + log);
    }
    const u = {}, n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) { const inf = gl.getActiveUniform(p, i), nm = inf.name.replace('[0]', ''); u[nm] = gl.getUniformLocation(p, inf.name); }
    return (progs[key] = { p, u });
  }
  // Hand a program to the driver without waiting for it. prog() picks it up later;
  // most drivers compile on another thread, so nothing stalls. The flush matters: a canvas
  // that is not drawing yet keeps its commands to itself, and all of it would land in the first frame.
  const early = {}; let pushing = false;
  const push = () => { if (pushing) return; pushing = true; queueMicrotask(() => { pushing = false; gl.flush(); }); };
  const prewarm = function (key, vs, fs) {
    if (progs[key] || early[key]) return;
    const p = gl.createProgram(), mk = (t, src) => { const h = gl.createShader(t); gl.shaderSource(h, src); gl.compileShader(h); gl.attachShader(p, h); return h; };
    early[key] = { p, a: mk(gl.VERTEX_SHADER, vs), b: mk(gl.FRAGMENT_SHADER, fs) }; gl.linkProgram(p); push();
  };
  let cur = null;
  const use = (q) => { cur = q.u; gl.useProgram(q.p); };
  const f1 = (n, a) => cur[n] && gl.uniform1f(cur[n], a), i1 = (n, a) => cur[n] && gl.uniform1i(cur[n], a);
  const f2 = (n, a, b) => cur[n] && gl.uniform2f(cur[n], a, b), f3 = (n, a) => cur[n] && gl.uniform3f(cur[n], a[0], a[1], a[2]);
  const f4 = (n, a, b, c, d) => cur[n] && gl.uniform4f(cur[n], a, b, c, d);
  function tex(unit, name, t, target) { if (!cur[name]) return; gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(target || gl.TEXTURE_2D, t); gl.uniform1i(cur[name], unit); }

  function mkTex(w, h, ifmt, fmt, type, filt, wrap, data) {
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, ifmt, w, h, 0, fmt, type, data || null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filt || gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filt === gl.NEAREST ? gl.NEAREST : gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap || gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap || gl.CLAMP_TO_EDGE);
    return t;
  }
  const hdr = (w, h) => mkTex(w, h, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT);
  // Light without alpha in half the memory, for what gets blurred anyway (bloom): many chips
  // filter it twice as fast. Not every one can draw into it.
  let slim = null;
  function glow(w, h) {
    const mk = (w, h) => mkTex(w, h, gl.R11F_G11F_B10F, gl.RGB, gl.UNSIGNED_INT_10F_11F_11F_REV);
    if (slim === null) { const t = mk(4, 4); slim = true; try { gl.deleteFramebuffer(fbo(t)); } catch { slim = false; } gl.deleteTexture(t); }
    return slim ? mk(w, h) : hdr(w, h);
  }
  function fbo(...ts) {
    const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    ts.forEach((t, i) => gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0));
    gl.drawBuffers(ts.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) throw new Error('Forge: render target incomplete');
    return f;
  }
  const emptyVAO = gl.createVertexArray();
  const bind = (f, w, h) => { gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.viewport(0, 0, w, h); };
  const tri = () => { gl.bindVertexArray(emptyVAO); gl.drawArrays(gl.TRIANGLES, 0, 3); };

  return { gl, prog, prewarm, use, get cur() { return cur; }, f1, i1, f2, f3, f4, tex, mkTex, hdr, glow, fbo, bind, tri, QUAD_VS, HEAD, NOISE, FS,
    noise() { const t = mkTex(256, 256, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR_MIPMAP_LINEAR, gl.REPEAT); bind(fbo(t), 256, 256); gl.disable(gl.BLEND); use(prog('noise', QUAD_VS, FS.noise)); tri(); gl.bindTexture(gl.TEXTURE_2D, t); gl.generateMipmap(gl.TEXTURE_2D); return t; } };
};

// Quality ladder: pass the time between two pictures. The eye does not mind a lower rate, it
// minds an uneven one, so what counts is how many pictures come a refresh late. From one in ten
// (over 1.2 s) the ladder acts:
//  - on a fast display it first shows every second refresh: a steady 60 or 72 looks better than
//    a ragged 144. Needs a game that asks tune.skip() at the start of each frame.
//  - then it steps down. Later it tries one step up, once, and takes it back when that shows.
//  - if no step helps, the graphics card is not what holds things up (a browser saving power,
//    a busy computer): then the picture gets its quality back. Far too slow: stop().
// set(level, why): why is 'down', 'up' (a trial) or 'back' (the trial failed: this is the limit)
Forge.ladder = function (n, get, set, stop) {
  const times = [];
  let span = 0, wait = 40, long = false, ref = 1000 / 60, div = 1, asks = false, odd = false, clean = 0, trial = 0, start = null, done = false;
  const go = (l, why) => { set(l, why); times.length = span = clean = 0; wait = 24; };
  function tune(ms) {
    if (document.hidden || forceLevel >= 0 || done) return;
    if (wait > 0) { wait -= Math.max(1, ms / 25); return; }   // shaders and textures settle
    const pause = ms > 120 && !long; long = ms > 120;
    if (!(ms > 0) || pause) return;                  // a single long pause is not a matter of quality
    times.push(ms); span += ms;
    if ((times.length < (trial === 1 ? 30 : 45) && span < 2500) || span < (trial === 1 ? 500 : 1200)) return;
    const s = times.slice().sort((a, b) => a - b), mid = s[s.length >> 1];
    if (div === 1) ref = Math.max(4, Math.min(17.2, s[Math.floor(s.length * .2)]));
    // under 50 a second is late too, however evenly it comes
    const late = mid > 20.6 ? 1 : s.filter((t) => t > ref * (div + .5)).length / s.length, l = get();
    tune.late = late; tune.ref = ref; times.length = 0;
    if (late > .1) {
      clean = 0;
      if (trial === 1) { trial = 2; go(l + 1, 'back'); }
      else if (div === 1 && asks && ref < 12.2) { div = 2; span = 0; wait = 10; }
      else if (l < n - 1) { if (!start) start = { l, mid }; go(l + 1, 'down'); }
      else if (start && mid > start.mid * .92 && mid < 40) { done = true; go(start.l, 'down'); }
      else if (mid > 34 && late > .85 && wanted() !== 'on') { done = true; stop('too slow here'); }
    } else {
      start = null; clean += span;
      if (trial === 1) { if (clean > 6000) { trial = 2; } }
      else if (l > 0 && !trial && late < .03 && clean > 20000) { trial = 1; go(l - 1, 'up'); }
    }
    span = 0;
  }
  tune.skip = () => { asks = true; odd = div > 1 && !odd; return odd; };
  tune.limit = () => { trial = 2; };                 // no trial upwards: known from an earlier visit
  Object.defineProperty(tune, 'div', { get: () => div });
  return tune;
};
Object.defineProperty(Forge, 'forced', { get: () => forceLevel });
Forge.testPx = testPx;

Forge.create = function (opts) {
  if (!Forge.supported()) return null;
  const o = Object.assign({ source: null, layer: false, maxPixels: 2.4e6, lightDiv: 4, shadows: 10, bloomLevels: 6, z: null }, opts);
  if (testPx) o.maxPixels = testPx * 1e6;
  const cv = document.createElement('canvas');
  const gl = cv.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, desynchronized: false, powerPreference: 'high-performance' });
  if (!gl) return null;
  gl.getExtension('EXT_color_buffer_float'); gl.getExtension('EXT_color_buffer_half_float'); gl.getExtension('OES_texture_float_linear');
  const F = { canvas: cv, gl, on: true, dead: false, time: 0, level: Math.max(0, forceLevel), opts: o, stats: { lights: 0, parts: 0 } };

  const K = Forge.kit(gl), { prog, prewarm, use, f1, i1, f2, f3, f4, tex, mkTex, hdr, glow, fbo, bind, tri } = K;
  F.prewarm = (key, vs, fs) => { if (!F.dead) K.prewarm(key, vs, fs); };

  // ---- instance buffers ----
  function inst(floats, max, attrs) {
    const b = gl.createBuffer(), va = gl.createVertexArray(), data = new Float32Array(floats * max);
    gl.bindVertexArray(va); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data.byteLength, gl.DYNAMIC_DRAW);
    for (let i = 0; i < attrs; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, floats * 4, i * 16); gl.vertexAttribDivisor(i, 1); }
    gl.bindVertexArray(null);
    return { b, va, data, n: 0, max, f: floats };
  }

  let noise, detail, partBuf, immBuf, lightBuf, decBuf, blankTex, srcTex, srcW = 0, srcH = 0;
  try {
    noise = K.noise();
    partBuf = inst(PF, MAXP, 5); immBuf = inst(PF, MAXI, 5); lightBuf = inst(LF, MAXL, 3); decBuf = inst(DF, MAXD, 2);
    blankTex = mkTex(1, 1, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.NEAREST, null, new Uint8Array([0, 0, 0, 0]));
    srcTex = mkTex(1, 1, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE);
    for (let i = 0; i < MAXP; i++) partBuf.data[i * PF + 3] = -1e6;
    gl.bindBuffer(gl.ARRAY_BUFFER, partBuf.b); gl.bufferSubData(gl.ARRAY_BUFFER, 0, partBuf.data);
  } catch (e) { console.warn(e); Forge.why = e.message; return null; }

  // ---- placement: sits exactly over the 2D canvas and lets the pointer through ----
  cv.className = 'forge';
  Object.assign(cv.style, { position: 'fixed', pointerEvents: 'none', margin: 0, padding: 0, border: 0 });
  if (o.z !== null) cv.style.zIndex = o.z;
  { const at = o.anchor || o.source; if (at.parentNode) at.parentNode.insertBefore(cv, at.nextSibling); }
  F.place = function () {
    const at = o.anchor || o.source, r = at.getBoundingClientRect();
    if (o.absolute) { Object.assign(cv.style, { position: 'absolute', left: at.offsetLeft + 'px', top: at.offsetTop + 'px', width: at.offsetWidth + 'px', height: at.offsetHeight + 'px' }); }
    else Object.assign(cv.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
    F.cssW = r.width; F.cssH = r.height;
  };

  // ---- targets ----
  const LV = [{ s: 1, l: 1, sh: 1, b: 0 }, { s: .8, l: 1, sh: .7, b: 0 }, { s: .64, l: 1.35, sh: .5, b: 1 }, { s: .5, l: 1.6, sh: 0, b: 2 }];
  let T = null, viewW = 1, viewH = 1, dirty = true;
  F.resize = function (vw, vh) { viewW = vw; viewH = vh; F.place(); dirty = true; };
  function targets() {
    dirty = false;
    if (T) { T.tex.forEach(t => gl.deleteTexture(t)); T.fb.forEach(f => gl.deleteFramebuffer(f)); }
    const q = LV[F.level], dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    let w = Math.max(2, (F.cssW || viewW) * dpr), h = Math.max(2, (F.cssH || viewH) * dpr);
    const k = Math.min(1, Math.sqrt(o.maxPixels / (w * h))) * q.s;
    w = Math.max(16, Math.round(w * k)); h = Math.max(16, Math.round(h * k));
    cv.width = w; cv.height = h;
    T = { w, h, tex: [], fb: [] };
    const keep = (t) => (T.tex.push(t), t), kf = (f) => (T.fb.push(f), f);
    T.scene = keep(hdr(w, h)); T.sceneF = kf(fbo(T.scene));
    const dv = o.lightDiv * q.l * Math.max(.5, w / 1920); T.lw = Math.max(8, Math.round(w / dv)); T.lh = Math.max(8, Math.round(h / dv));
    T.a0 = keep(hdr(T.lw, T.lh)); T.a1 = keep(hdr(T.lw, T.lh)); T.lf = kf(fbo(T.a0, T.a1));
    T.b0 = keep(hdr(T.lw, T.lh)); T.b1 = keep(hdr(T.lw, T.lh)); T.lbf = kf(fbo(T.b0, T.b1));
    T.mip = []; T.st = null; let mw = w >> 1, mh = h >> 1;
    for (let i = 0; i < o.bloomLevels - q.b && mw > 7 && mh > 7; i++) { const t = keep(glow(mw, mh)); T.mip.push({ t, w: mw, h: mh, f: kf(fbo(t)) }); mw >>= 1; mh >>= 1; }
    if (T.mip.length > 2 && F.level < 2) { const m = T.mip[2], mk = () => { const t = keep(glow(m.w, m.h)); return { t, f: kf(fbo(t)) }; }; T.st = [mk(), mk()]; }
    F.pixels = [w, h];
  }

  // ---- camera: X = a x + c y + e + zx z,  Y = b x + d y + f + zy z ----
  const M = [1, 0, 0, 1], O4 = [0, 0, 0, -1], INV = [1, 0, 0, 1]; let unit = 1;
  F.setCamera = function (a, b, c, d, e, f, zx = 0, zy = -1) {
    M[0] = a; M[1] = b; M[2] = c; M[3] = d; O4[0] = e; O4[1] = f; O4[2] = zx; O4[3] = zy;
    const k = 1 / (a * d - b * c); INV[0] = d * k; INV[1] = -b * k; INV[2] = -c * k; INV[3] = a * k;
    unit = Math.hypot(zx, zy) || 1;
  };
  F.project = (x, y, z = 0) => [M[0] * x + M[2] * y + O4[0] + O4[2] * z, M[1] * x + M[3] * y + O4[1] + O4[3] * z];

  // ---- lights ----
  const flashes = [];
  F.light = function (x, y, z, r, rgb, k = 1, shadow = 1) {
    if (lightBuf.n >= MAXL) return;
    // skip what cannot reach the view
    const cx = M[0] * x + M[2] * y + O4[0], cy = M[1] * x + M[3] * y + O4[1], ex = Math.hypot(M[0], M[2]) * r, ey = Math.hypot(M[1], M[3]) * r;
    if (cx + ex < 0 || cy + ey < 0 || cx - ex > viewW || cy - ey > viewH) return;
    const d = lightBuf.data, i = lightBuf.n++ * LF;
    d[i] = x; d[i + 1] = y; d[i + 2] = z; d[i + 3] = r; d[i + 4] = rgb[0] * k; d[i + 5] = rgb[1] * k; d[i + 6] = rgb[2] * k; d[i + 7] = shadow;
    d[i + 8] = 0; d[i + 9] = 0; d[i + 10] = -2; d[i + 11] = -2;
    return i;
  };
  // a head light or search light: half angles in radians
  F.cone = function (x, y, z, r, ang, inner, outer, rgb, k = 1, shadow = 1) {
    const i = F.light(x, y, z, r, rgb, k, shadow); if (i === undefined) return;
    const d = lightBuf.data; d[i + 8] = Math.cos(ang); d[i + 9] = Math.sin(ang); d[i + 10] = Math.cos(inner); d[i + 11] = Math.cos(outer);
  };
  F.flash = function (x, y, z, r, rgb, k, life, shadow = 1) { if (flashes.length > 90) flashes.shift(); flashes.push({ x, y, z, r, rgb, k, t0: F.time, life, shadow }); };

  // ---- particles ----
  // a ring: tail is the oldest particle that can still be alive, ends says how long each one lives
  const ends = new Float64Array(MAXP);
  let head = 0, tail = 0, dirtyFrom = -1, dirtyN = 0;
  function living(from, to) {
    if (to <= from) return;
    gl.bindVertexArray(partBuf.va); gl.bindBuffer(gl.ARRAY_BUFFER, partBuf.b);
    for (let i = 0; i < 5; i++) gl.vertexAttribPointer(i, 4, gl.FLOAT, false, PF * 4, (from * PF + i * 4) * 4);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, to - from);
  }
  function put(d, i, kind, x, y, z, vx, vy, vz, life, s0, s1, drag, grav, seed, inten, spin, r, g, b, a, birth) {
    d[i] = x; d[i + 1] = y; d[i + 2] = z; d[i + 3] = birth; d[i + 4] = vx; d[i + 5] = vy; d[i + 6] = vz; d[i + 7] = life;
    d[i + 8] = s0; d[i + 9] = s1; d[i + 10] = drag; d[i + 11] = grav; d[i + 12] = kind; d[i + 13] = seed; d[i + 14] = inten; d[i + 15] = spin;
    d[i + 16] = r; d[i + 17] = g; d[i + 18] = b; d[i + 19] = a;
  }
  // spin doubles as the floor height for falling particles
  F.emit = function (kind, x, y, z, vx, vy, vz, life, s0, s1, drag, grav, inten, spin, rgb, a = 1, delay = 0) {
    if (F.level > 1 && (kind === 1 || kind === 4) && Math.random() < .35) return;
    put(partBuf.data, head * PF, kind, x, y, z, vx, vy, vz, life, s0, s1, drag, grav, Math.random(), inten, spin, rgb[0], rgb[1], rgb[2], a, F.time + delay);
    if (dirtyFrom < 0) dirtyFrom = head;
    ends[head] = F.time + delay + life;
    dirtyN++; head = (head + 1) % MAXP; if (head === tail) tail = (tail + 1) % MAXP;
  };
  // drawn for this frame only
  F.beam = function (x1, y1, z1, x2, y2, z2, w, rgb, inten = 1, a = 1) {
    if (immBuf.n >= MAXI) return;
    put(immBuf.data, immBuf.n++ * PF, 9, x1, y1, z1, x2, y2, z2, 1e9, w, w, 0, 0, 0, inten, 0, rgb[0], rgb[1], rgb[2], a, 0);
  };
  F.glow = function (x, y, z, size, rgb, inten = 1) {
    if (immBuf.n >= MAXI) return;
    put(immBuf.data, immBuf.n++ * PF, 3, x, y, z, 0, 0, 0, 1e9, size, size, 0, 0, 0, inten, 0, rgb[0], rgb[1], rgb[2], 1, 0);
  };

  // ---- shock waves and heat ----
  const shocks = [], heats = [];
  F.shock = function (x, y, z, r, k = 1, life = .5) { if (shocks.length > 7) shocks.shift(); shocks.push({ x, y, z, r, k, life, t0: F.time }); };
  F.heat = function (x, y, z, r, k = 1) { if (heats.length < 8) heats.push([x, y, z, r, k]); };

  // ---- shared effect library: r is the blast radius in world units ----
  const RND = Math.random, rr = (a, b) => a + RND() * (b - a);
  const FIRE = [1, .8, .62], ORANGE = [1, .42, .12], SPARKC = [1, .62, .22], WHITE = [1, .92, .78];
  let budget = 1;
  const cnt = (n) => Math.max(1, Math.round(n * budget));
  F.fx = {
    dustColor: [.42, .27, .15], smokeColor: [.05, .043, .038], debrisColor: [.09, .07, .055],
    explosion(x, y, z, r, k) {
      const q = Object.assign({ grav: 420, floor: 0, crater: true, dust: 1, light: 1, smoke: 1, shock: 1, tint: FIRE, side: false }, k);
      if (!q.tint) q.tint = FIRE;
      const E = F.emit, s = q.side ? 0 : 1;
      const go = (kind, a, v, up, life, s0, s1, drag, grav, inten, spin, rgb, al, dl, off) => q.side
        ? E(kind, x + Math.cos(a) * (off || 0), y, z - Math.sin(a) * (off || 0), Math.cos(a) * v, 0, -Math.sin(a) * v + up * .45, life, s0, s1, drag, grav, inten, spin, rgb, al, dl)
        : E(kind, x + Math.cos(a) * (off || 0), y + Math.sin(a) * (off || 0), z + r * .2, Math.cos(a) * v, Math.sin(a) * v, up, life, s0, s1, drag, grav, inten, spin, rgb, al, dl);
      E(3, x, y, z, 0, 0, 0, .11, r * 2.4, r * 1.6, 0, 0, 3.2, 0, [1, .78, .55]);
      for (let i = cnt(7); i--;) go(0, rr(0, 6.283), rr(.5, 2.4) * r, rr(.3, 1.7) * r, rr(.34, .7), r * .3, r * rr(.7, 1.1), 4.2, 0, rr(1.3, 2.1), rr(-1.4, 1.4), q.tint, 1, rr(0, .05), r * .15);
      E(0, x, y, z + r * .2, 0, 0, r * .8, .8, r * .55, r * 1.4, 3, 0, 2.2, rr(-1, 1), q.tint);
      for (let i = cnt(8 * q.smoke); i--;) go(1, rr(0, 6.283), rr(.2, 1.2) * r, rr(.5, 1.6) * r, rr(1.4, 2.9), r * .45, r * rr(1.1, 1.8), 1.9, 0, rr(.3, 1.1), rr(-.5, .5), F.fx.smokeColor, .9, rr(.06, .24), r * .35);
      for (let i = cnt(12); i--;) go(2, rr(0, 6.283), rr(2.5, 8.5) * r, rr(1.2, 5.6) * r, rr(.3, .8), rr(.7, 1.5) * Math.max(1, r * .028), .5, 2.6, q.grav, rr(3, 6), q.floor, SPARKC);
      for (let i = cnt(7); i--;) go(6, rr(0, 6.283), rr(1.2, 4.2) * r, rr(2.2, 5.6) * r, rr(.8, 1.5), rr(.05, .11) * r + .8, rr(.05, .1) * r + .6, .9, q.grav, RND() < .5 ? .8 : 0, q.floor, F.fx.debrisColor);
      // a few glowing pieces fly in an arc and pull smoke behind them: the puffs wait along the way until the piece has come by
      if (r > 15) for (let i = cnt(Math.min(6, 2 + r * .06) * q.smoke); i--;) {
        const a = rr(0, 6.283), v = rr(1.8, 4.2) * r, up = rr(2.6, 5) * r, dr = .9, n = 11, T = Math.min(1.1, up * 1.7 / q.grav), sz = r * rr(.07, .13) + 1;
        for (let j = 1; j <= n; j++) {
          const s0 = T * j / n, e = (1 - Math.exp(-dr * s0)) / dr * v, zz = up * s0 - .5 * q.grav * s0 * s0, px = x + Math.cos(a) * e, k = 1 - j / n;
          const py = q.side ? y - Math.abs(Math.sin(a)) * e * .6 - zz * .55 : y + Math.sin(a) * e, pz = q.side ? z : z + r * .2 + zz; if (!q.side && pz < q.floor) break;
          E(1, px, py, pz, rr(-4, 4), q.side ? 0 : rr(-4, 4), rr(2, 10), rr(.5, .9) + k * .5, sz * (1.1 + k), sz * (2.6 + 2.4 * k), 1.4, 0, .9 * k, rr(-1, 1), F.fx.smokeColor, .5 + .3 * k, s0);
          if (j < 7) E(0, px, py, pz, 0, 0, 0, .16 + .1 * k, sz * 1.5, sz * .7, 1, 0, 2.2, rr(-1, 1), q.tint, 1, s0);
        }
      }
      // what burns on inside goes up a moment later
      if (r > 20) for (let i = cnt(3); i--;) { const a = rr(0, 6.283), o = r * rr(.25, .7), dl = rr(.09, .26); E(0, x + Math.cos(a) * o, q.side ? y - Math.abs(Math.sin(a)) * o * .6 : y + Math.sin(a) * o, z + r * .3, 0, 0, r * rr(.5, 1.3) * s, rr(.42, .7), r * .2, r * rr(.6, .85), 2.4, 0, rr(1.5, 2.2), rr(-1, 1), q.tint, 1, dl); }
      if (q.dust) for (let i = cnt(9 * q.dust); i--;) { const a = i / 9 * 6.283 + rr(-.3, .3), v = rr(2.2, 3.6) * r; E(4, x, y, z + (q.side ? q.floor : 0), Math.cos(a) * v, Math.sin(a) * v * s, rr(.02, .3) * r, rr(.7, 1.3), r * .25, r * rr(.6, 1), 4.6, 0, 0, rr(-.8, .8), F.fx.dustColor, .42); }
      for (let i = cnt(9); i--;) E(7, x + rr(-r, r) * .5, y + rr(-r, r) * .5 * s, z + r * .3, rr(-1, 1) * r * .7, rr(-1, 1) * r * .7 * s, rr(.6, 2.2) * r, rr(.9, 2.2), rr(1.4, 2.4) * Math.max(.7, r * .02), .4, 1.2, 0, 3, 0, ORANGE);
      if (q.light) { F.flash(x, y, z + r * .55, r * 7.5 * q.light, [1, .56, .24], 5.5, .5); F.flash(x, y, z + r * .4, r * 4, [1, .8, .55], 7, .1, 0); F.flash(x, y, z + r * .9, r * 5.5 * q.light, [1, .34, .09], 1.5, 1.5); }
      if (q.shock) F.shock(x, y, z, r * 3.1, Math.min(2.4, .35 + r * .02) * q.shock, .34 + r * .0016);
      if (q.crater) F.decal(0, x, y, r * 1.05, rr(0, 6.283), 1, Math.min(1.5, .5 + r * .012));
    },
    muzzle(x, y, z, ang, size, rgb, k = 1) {
      const c = Math.cos(ang), s = Math.sin(ang);
      F.emit(8, x, y, z, c * 8, s * 8, 0, .055, size, size * 1.15, 0, 0, 3.2 * k, 0, rgb || WHITE);
      F.flash(x + c * size * .6, y + s * size * .6, z + 6, size * 13, rgb || [1, .7, .36], 1.5 * k, .075);
    },
    muzzleSmoke(x, y, z, ang, size, n = 2) { const c = Math.cos(ang), s = Math.sin(ang); for (let i = n; i--;) { const v = rr(1, 5) * size; F.emit(1, x + c * size, y + s * size, z, c * v + rr(-1, 1) * size, s * v + rr(-1, 1) * size, rr(.2, 1.4) * size, rr(.35, .8), size * .5, size * rr(1.4, 2.4), 3.4, 0, 0, rr(-1, 1), [.24, .22, .2], .34); } },
    impact(x, y, z, ang, size, rgb) {
      for (let i = cnt(4); i--;) { const a = ang + rr(-.9, .9), v = rr(8, 34) * size; F.emit(2, x, y, z, Math.cos(a) * v, Math.sin(a) * v, rr(5, 26) * size, rr(.14, .34), rr(.5, .9) * Math.max(1, size * .18), .3, 3, 420, 4, 0, rgb || SPARKC); }
      F.emit(4, x, y, z, Math.cos(ang) * 5 * size, Math.sin(ang) * 5 * size, 5 * size, .5, size * .7, size * 2.6, 4, 0, 0, rr(-1, 1), F.fx.dustColor, .42);
      F.emit(3, x, y, z, 0, 0, 0, .07, size * 2.2, size, 0, 0, 2.4, 0, rgb || SPARKC);
    },
    dust(x, y, z, vx, vy, size, a = .4) { F.emit(4, x, y, z, vx, vy, rr(.2, .9) * size, rr(.6, 1.2), size * .5, size * rr(1.6, 2.4), 2.4, 0, 0, rr(-.8, .8), F.fx.dustColor, a); },
    smoke(x, y, z, size, dark = 1, hot = 0) { F.emit(1, x, y, z, rr(-.4, .4) * size, rr(-.4, .4) * size, rr(1.2, 2.6) * size, rr(1.2, 2.4), size * .5, size * rr(1.5, 2.4), .9, 0, hot, rr(-.5, .5), dark ? F.fx.smokeColor : [.3, .28, .26], .6); },
    fire(x, y, z, size) { F.emit(0, x + rr(-.3, .3) * size, y + rr(-.2, .2) * size, z, rr(-.3, .3) * size, rr(-.2, .2) * size, rr(1.6, 3) * size, rr(.4, .8), size * .6, size * .35, 1, 0, rr(1.6, 2.4), rr(-1, 1), FIRE); },
    sparks(x, y, z, n, speed, size = 1, rgb, floor = 0) { for (let i = cnt(n); i--;) { const a = rr(0, 6.283), v = rr(.3, 1) * speed; F.emit(2, x, y, z, Math.cos(a) * v, Math.sin(a) * v, rr(.1, .8) * speed, rr(.2, .55), size, .3, 2.6, 420, 4, floor, rgb || SPARKC); } },
    blood(x, y, z, ang, size) { for (let i = cnt(5); i--;) { const a = ang + rr(-.8, .8), v = rr(4, 22) * size; F.emit(10, x, y, z, Math.cos(a) * v, Math.sin(a) * v, rr(4, 14) * size, rr(.3, .6), size * rr(.4, 1), size * .5, 2.5, 320, 0, 0, [.24, .012, .01], .9); } }
  };

  // ---- adapter: takes the particle records the Canvas 2D games already build ----
  // (px per tick at 60 Hz, drag per tick, css colours). side: y is up and down
  const css = {};
  F.css = function (c) {
    if (css[c]) return css[c];
    if (c[0] === '#') return (css[c] = Forge.rgb(c.length === 4 ? '#' + c[1] + c[1] + c[2] + c[2] + c[3] + c[3] : c));
    const m = c.match(/[\d.]+/g) || [255, 255, 255]; return (css[c] = [lin(m[0] / 255), lin(m[1] / 255), lin(m[2] / 255)]);
  };
  F.tones = { dark: [.045, .038, .034], grey: [.19, .17, .155], dust: [.34, .22, .125], steam: [.6, .62, .64] };
  F.part = function (p, side, floor = 0) {
    const life = p.life / 60, dr = p.drag < 1 ? -Math.log(p.drag) * 60 : 0, vx = (p.vx || 0) * 60, sy = (p.vy || 0) * 60;
    const y = p.y, z = side ? 0 : p.z || 0, vy = side ? 0 : sy, vz = side ? -sy : (p.vz || 0) * 60, g = (p.grav || 0) * 3600, gr = (p.grow || 0) * p.life, k = p.kind || p.k;
    switch (k) {
      case 'glow': F.emit(3, p.x, y, z, vx, vy, vz, life, p.size, Math.max(.5, p.size + gr), dr, 0, 1.5, 0, F.css(p.color)); break;
      case 'light': F.flash(p.x, y, 30, p.size * 1.7, F.css(p.color), 2.4, life); break;
      case 'smoke': F.emit(1, p.x, y, z, vx, vy, vz, life, p.size, p.size + gr, dr, 0, 0, RND() - .5, F.tones[p.variant || p.tone || (p.dark === false ? 'dust' : 'dark')] || F.tones.dark, .62); break;
      case 'spark': F.emit(2, p.x, y, z, vx, vy, vz, life * 1.25, p.size, .3, dr, side ? g : 0, 3.4, floor, F.css(p.color)); break;
      case 'ember': F.emit(7, p.x, y, z, vx, vy, vz, life, p.size * 1.7, .4, dr, 0, 2.4, 0, F.css(p.color)); break;
      case 'ring': F.emit(5, p.x, y, z, 0, 0, 0, life * 1.3, 6, p.size * 1.15, 0, 0, 1.1, 0, F.css(p.color)); break;
      case 'debris': F.emit(6, p.x, y, z, vx, vy, vz, life, p.size * .75, p.size * .7, dr, side ? g : 420, p.burning || p.burn ? .8 : 0, floor, F.css(p.color), 1.6); break;
    }
  };

  // ============================================================
  // ground
  // ============================================================
  let G = null, occ = null;
  F.occluder = function (data, w, h, wx, wy, ww, wh, K, absorb) {   // one byte per cell, 255 = blocks everything up to height K
    const px = new Uint8Array(w * h * 4); for (let i = 0; i < w * h; i++) px[i * 4 + 3] = 64 + (data[i] * 191 / 255);
    if (occ && occ.own) gl.deleteTexture(occ.t);
    occ = { own: true, t: mkTex(w, h, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR, null, px), x: wx, y: wy, w: ww, h: wh, K: K / 1.5, absorb: absorb || 8 };
  };
  F.noOccluder = () => { if (occ && occ.own) gl.deleteTexture(occ.t); occ = null; };

  function detailTex() {
    if (detail) return detail;
    gl.disable(gl.BLEND); gl.disable(gl.SCISSOR_TEST);
    const N = 512; detail = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D_ARRAY, detail);
    gl.texStorage3D(gl.TEXTURE_2D_ARRAY, 9, gl.RGBA8, N, N, 3);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
    gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D_ARRAY, gl.TEXTURE_WRAP_T, gl.REPEAT);
    const f = gl.createFramebuffer(), p = prog('detail', QUAD_VS, FS.detail);
    for (let k = 0; k < 3; k++) { gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTextureLayer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, detail, 0, k); gl.viewport(0, 0, N, N); use(p); i1('uK', k); f1('uPx', 1 / N); tri(); }
    gl.bindTexture(gl.TEXTURE_2D_ARRAY, detail); gl.generateMipmap(gl.TEXTURE_2D_ARRAY); gl.deleteFramebuffer(f);
    return detail;
  }
  F.freeGround = function () { if (!G) return; [G.t0, G.t1, G.t2, G.hm, G.dec].forEach(t => t && gl.deleteTexture(t)); [G.df].forEach(f => gl.deleteFramebuffer(f)); G = null; if (occ && !occ.own) occ = null; };
  // spec: w,h world size; res texels per world unit; mask {w,h,data} (see FS.height);
  //       macro: how far regions differ in colour; sun direction; colors 8 x rgb (srgb 0..1): sand lo, sand hi, clay, rock lo, rock hi, road, liquid rim, liquid
  F.bakeGround = function (spec) {
    const s = Object.assign({ res: 1, seed: 1, sun: [-.52, -.5, .69], dune: 9, slope: 20, warp: 26, depth: 6, ledges: 1, crack: 7, plateau: 5, strata: .42, sandTop: .7, detail: [1 / 150, 1 / 120, 1 / 95, .62], occlude: true, absorb: 14, keepHeight: false, macro: .6 }, spec);
    F.freeGround();
    const cap = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), 8192), k = Math.min(s.res * Forge.testRes, cap / s.w, cap / s.h), w = Math.round(s.w * k), h = Math.round(s.h * k);
    const sl = Math.hypot(...s.sun), sun = s.sun.map(v => v / sl);
    gl.disable(gl.BLEND);
    const mask = mkTex(s.mask.w, s.mask.h, gl.RGBA16F, gl.RGBA, gl.FLOAT, null, null, s.mask.data);
    const hm = hdr(w, h), hf = fbo(hm), hk = s.heightRange || 64;
    const mk = () => mkTex(w, h, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.LINEAR_MIPMAP_LINEAR), t0 = mk(), t1 = mk(), t2 = mk(), sf = fbo(t0, t1, t2);
    const dw = Math.round(s.w * Math.min(k, .6)), dh = Math.round(s.h * Math.min(k, .6)), dec = hdr(dw, dh), df = fbo(dec);
    bind(df, dw, dh); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    // The work is cut into strips so no single frame has to carry all of it.
    const jobs = [], strips = Math.max(1, Math.round(w * h / 2.6e5));
    const strip = (i, fn) => { const y0 = Math.floor(h * i / strips), y1 = Math.floor(h * (i + 1) / strips); gl.enable(gl.SCISSOR_TEST); gl.scissor(0, y0, w, y1 - y0); gl.disable(gl.BLEND); fn(); gl.disable(gl.SCISSOR_TEST); };
    for (let i = 0; i < strips; i += 3) jobs.push(() => { for (let j = i; j < Math.min(strips, i + 3); j++) strip(j, () => {
      bind(hf, w, h); use(prog('height', QUAD_VS, FS.height)); tex(0, 'uMask', mask); f2('uW', s.w, s.h); f1('uSeed', s.seed);
      f4('uP', s.dune, s.slope, s.warp, s.depth); f4('uR', s.ledges, s.crack, 0, s.plateau); tri(); }); });
    for (let i = 0; i < strips; i++) jobs.push(() => strip(i, () => {
      bind(sf, w, h); use(prog('surface', QUAD_VS, FS.surface)); tex(0, 'uH', hm); f2('uW', s.w, s.h); f2('uTx', 1 / k, 1 / k); f3('uSun', sun); f1('uSeed', s.seed); f1('uHk', hk);
      f2('uStrata', s.strata, s.sandTop); f1('uOil', s.oil ? 1 : 0); f1('uMac', s.macro); gl.uniform3fv(K.cur.uC, new Float32Array(s.colors.flat())); tri(); }));
    const aniso = gl.getExtension('EXT_texture_filter_anisotropic');
    for (const t of [t0, t1, t2]) jobs.push(() => { gl.bindTexture(gl.TEXTURE_2D, t); gl.generateMipmap(gl.TEXTURE_2D); if (aniso) gl.texParameterf(gl.TEXTURE_2D, aniso.TEXTURE_MAX_ANISOTROPY_EXT, 4); });
    jobs.push(() => { gl.deleteTexture(mask); gl.deleteFramebuffer(hf); gl.deleteFramebuffer(sf); if (!s.keepHeight) gl.deleteTexture(hm); });
    detailTex();
    G = { w: s.w, h: s.h, tw: w, th: h, t0, t1, t2, hm: s.keepHeight ? hm : null, dec, df, dw, dh, sun, hk, detail: s.detail, soot: s.soot || [.012, .01, .009], cool: 0, spec: s, jobs, total: jobs.length };
    if (s.occlude) occ = { own: false, t: t1, x: 0, y: 0, w: s.w, h: s.h, K: hk, absorb: s.absorb };
    F.ground = G;
    if (!s.sliced) F.bakeStep(1e9);
    return G;
  };
  // Runs strips for about ms milliseconds; true when the ground is ready.
  // finish() keeps the driver from queueing the lot into one long stall.
  F.bakeStep = function (ms = 6) {
    if (!G || !G.jobs) return true;
    const t0 = performance.now();
    while (G.jobs.length) { G.jobs.shift()(); gl.flush(); if (performance.now() - t0 > ms) break; if (ms < 1e6) sync(); }
    if (!G.jobs.length) G.jobs = null;
    return !G.jobs;
  };
  // waits until the GPU has really done the work (a 1x1 read back)
  const sync1 = { t: null, f: null };
  function sync() {
    if (!sync1.t) { sync1.t = mkTex(1, 1, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE); sync1.f = fbo(sync1.t); }
    gl.bindFramebuffer(gl.FRAMEBUFFER, sync1.f); gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  }

  const sceneKey = (ground, lite) => 'scene' + (ground ? 'g' : '') + (o.layer ? 'l' : '') + (lite ? 's' : '') + (o.veil ? 'v' : '') + (o.stage ? o.stage.key : '');
  const sceneSrc = (ground, lite) => sceneFS({ ground, layer: o.layer, lite, stage: o.stage, pixelated: o.pixelated, veil: o.veil });
  const sceneProg = (ground, lite) => prog(sceneKey(ground, lite), QUAD_VS, sceneSrc(ground, lite));
  // Hand every program the game can need to the driver. It compiles them on its own threads,
  // so call this in the menu: neither the first blast nor the first map then waits for a shader.
  F.warm = function (ground = false) {
    for (const l of LV) { const n = Math.round(o.shadows * l.sh); prewarm('light' + n, LIGHT_VS, lightFS(n)); }
    prewarm('blur', QUAD_VS, FS.blur); prewarm('part', PART_VS, FS.part); prewarm('down', QUAD_VS, FS.down); prewarm('up', QUAD_VS, FS.up); prewarm('streak', QUAD_VS, FS.streak); prewarm('final', QUAD_VS, FS.final);
    for (const lite of [false, true]) prewarm(sceneKey(ground, lite), QUAD_VS, sceneSrc(ground, lite));
    if (ground) { prewarm('detail', QUAD_VS, FS.detail); prewarm('height', QUAD_VS, FS.height); prewarm('surface', QUAD_VS, FS.surface); prewarm('decal', DECAL_VS, FS.decal); prewarm('copy', QUAD_VS, FS.copy);
      setTimeout(() => { if (!F.dead) { detailTex(); gl.flush(); } }, 900); }   // the close-up sand, rock and gravel, once their shader stands
  };

  // Pick the quality level before play starts: time a crowded frame per level and
  // take the best one that leaves room in 16.7 ms. The answer is remembered.
  // The ladder adds what it learns in play; x.5 means: x is the limit, do not try more.
  const LEVELS = 'xfire-forge-level';
  const levelId = () => [Forge.VERSION, Forge.renderer, F.cssW | 0, F.cssH | 0, window.devicePixelRatio, o.name || ''].join('|');
  const keepLevel = (id, l) => { try { const m = JSON.parse(localStorage.getItem(LEVELS) || '{}'); m[id] = l; localStorage.setItem(LEVELS, JSON.stringify(m)); } catch { /* private mode */ } };
  F.calibrate = function (budgetMs = 7.5) {
    if (F.dead || forceLevel >= 0) return;
    const id = levelId();
    try { const m = JSON.parse(localStorage.getItem(LEVELS) || '{}'); if (m[id] !== undefined) { if (m[id] < 0) F.stop('too slow here'); else { F.setLevel(Math.floor(m[id])); if (m[id] % 1) ladder.limit(); } return; } } catch { /* private mode */ }
    let pick = -1; const t = F.time, res = [];
    for (let l = 0; l < LV.length; l++) {
      F.setLevel(l); let best = 1e9;
      for (let k = 0; k < 4; k++) {
        for (let i = 0; i < 24; i++) F.light(...F.unproject(viewW * RND(), viewH * RND()), 20, 260 / unit, WHITE, .001, 1);
        const a = performance.now(); draw(0); sync(); if (k) best = Math.min(best, performance.now() - a);
      }
      res.push(+best.toFixed(1));
      if (best < budgetMs || (l === LV.length - 1 && best < 14)) { pick = l; break; }
    }
    F.time = t; F.measured = res;
    keepLevel(id, pick);
    if (pick < 0) { if (wanted() === 'on') F.setLevel(LV.length - 1); else F.stop('too slow here'); }
  };
  F.unproject = (X, Y) => [INV[0] * (X - O4[0]) + INV[2] * (Y - O4[1]), INV[1] * (X - O4[0]) + INV[3] * (Y - O4[1])];

  F.bakeProgress = () => !G ? 0 : G.jobs ? 1 - G.jobs.length / G.total : 1;
  // kind: 0 crater, 1 scorch, 2 track, 3 splat
  F.decal = function (kind, x, y, size, ang = 0, aspect = 1, k = 1) {
    if (!G || decBuf.n >= MAXD) return;
    const d = decBuf.data, i = decBuf.n++ * DF; d[i] = x; d[i + 1] = y; d[i + 2] = size; d[i + 3] = ang; d[i + 4] = kind; d[i + 5] = aspect; d[i + 6] = k; d[i + 7] = Math.random();
  };
  F.clearDecals = function () { if (!G) return; decBuf.n = 0; bind(G.df, G.dw, G.dh); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); };
  function stamp(dt) {
    if (!G || G.jobs) return;
    G.cool += dt;
    if (decBuf.n) {
      bind(G.df, G.dw, G.dh); gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE);
      use(prog('decal', DECAL_VS, FS.decal)); f4('uOw', 0, 0, G.w, G.h); f1('uPad', 2 * Math.max(G.w / G.dw, G.h / G.dh));
      gl.bindBuffer(gl.ARRAY_BUFFER, decBuf.b); gl.bufferSubData(gl.ARRAY_BUFFER, 0, decBuf.data, 0, decBuf.n * DF);
      gl.bindVertexArray(decBuf.va); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, decBuf.n); decBuf.n = 0; G.hotUntil = F.time + 9;
    }
    // craters stop glowing; tracks slowly blow over
    if (G.cool > .2 && F.time < (G.hotUntil || 0)) {
      const f = Math.exp(-G.cool * .75), b = Math.exp(-G.cool * .02); G.cool = 0;
      bind(G.df, G.dw, G.dh); gl.enable(gl.BLEND); gl.blendColor(b, 1, b, f); gl.blendFuncSeparate(gl.ZERO, gl.CONSTANT_COLOR, gl.ZERO, gl.CONSTANT_ALPHA);
      use(prog('copy', QUAD_VS, FS.copy)); tex(0, 'uA', blankTex); tri();
    }
  }

  // ============================================================
  // frame
  // ============================================================
  const D = { amb: [1, 1, 1], sun: [1, .93, .8], gamb: [.42, .47, .58], sky: [.5, .6, .75], fog: [0, 0, 0], wind: [.8, .3], cloud: 0, cloudScale: .00032,
    relief: 3, rim: 1, gain: 1, keep: .86, unitH: 0, bloom: .8, threshold: .82, exposure: 1, saturation: 1.06, contrast: .12, tint: [1, 1, 1], lift: [0, 0, 0], vignette: .5, grain: .03, aberration: 0, flash: [0, 0, 0, 0], ringSquash: 1, partAmb: null, srcStep: 1,
    haze: [0, 0, 0, 0], shaft: 0, shaftTint: [1, .78, .5], veil: null, sharp: .16, streak: .3, streakTint: [1, .66, .42], shade: [.94, .99, 1.08], light: [1.03, 1, .96] };
  F.look = Object.assign({}, D);
  function upload(src) {
    gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, srcTex);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
    if (src.width !== srcW || src.height !== srcH) {
      srcW = src.width; srcH = src.height; gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, src);
    } else gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, gl.RGBA, gl.UNSIGNED_BYTE, src);
    gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  }
  const shA = new Float32Array(32), swA = new Float32Array(32), htA = new Float32Array(32);

  F.render = function (dt) {
    if (F.dead) return false;
    try { if (F.probe) F.probe(false); draw(dt); if (F.probe) F.probe(true); return true; }
    catch (e) { console.warn('Forge stopped:', e.message); F.stop(e.message); return false; }
  };
  F.stop = function (why) { F.dead = true; F.on = false; F.why = why; Forge.why = why; if (cv.parentNode) cv.parentNode.removeChild(cv); if (F.onstop) F.onstop(why); };
  cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); F.stop('context lost'); });

  // the veil: a small canvas, one pixel per tile; its alpha says how hidden a tile is. _v counts its changes.
  let veilTex = null, veilSrc = null, veilV = -1;
  function veil(c) {
    if (veilSrc === c && veilV === c._v) return;
    if (!veilTex) veilTex = mkTex(1, 1, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE);
    gl.activeTexture(gl.TEXTURE0 + 9); gl.bindTexture(gl.TEXTURE_2D, veilTex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, c);
    veilSrc = c; veilV = c._v;
  }
  const srcRect = () => { const r = F.look.srcRect; r ? f4('uSR', r[0], r[1], r[2], r[3]) : f4('uSR', 0, 0, 0, 0); };
  function draw(dt) {
    const L = F.look; F.time += dt;
    if (dirty || !T) targets();
    // lights that fade by themselves
    for (let i = flashes.length - 1; i >= 0; i--) { const f = flashes[i], k = (F.time - f.t0) / f.life; if (k >= 1) { flashes[i] = flashes[flashes.length - 1]; flashes.pop(); continue; } F.light(f.x, f.y, f.z, f.r, f.rgb, f.k * (1 - k) * (1 - k), f.shadow); }
    stamp(dt);
    if (F.paint) { const p = F.paint.flush(T.w, T.h); srcTex = p.t; srcW = p.w; srcH = p.h; } else upload(o.source);

    // ---- light buffer ----
    const q = LV[F.level], steps = Math.round(o.shadows * q.sh);
    bind(T.lf, T.lw, T.lh); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT);
    F.stats.lights = lightBuf.n;
    if (lightBuf.n) {
      gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE);
      use(prog('light' + steps, LIGHT_VS, lightFS(steps))); gl.uniform4fv(K.cur.uM, M); gl.uniform4fv(K.cur.uO, O4); f2('uView', viewW, viewH);
      tex(1, 'uHgt', occ ? occ.t : blankTex); tex(0, 'uSrc', srcTex);
      f4('uOcc', occ ? occ.K : 0, L.unitH, occ ? occ.absorb : 10, L.unitH > 0 && o.layer ? 1 : 0); f4('uOw', occ ? occ.x : 0, occ ? occ.y : 0, occ ? occ.w : 1, occ ? occ.h : 1); srcRect();
      gl.bindBuffer(gl.ARRAY_BUFFER, lightBuf.b); gl.bufferSubData(gl.ARRAY_BUFFER, 0, lightBuf.data, 0, lightBuf.n * LF);
      gl.bindVertexArray(lightBuf.va); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, lightBuf.n);
    }
    gl.disable(gl.BLEND);
    bind(T.lbf, T.lw, T.lh);
    if (lightBuf.n) { use(prog('blur', QUAD_VS, FS.blur)); tex(0, 'uA', T.a0); tex(1, 'uB', T.a1); f2('uT', 1 / T.lw, 1 / T.lh); tri(); }
    else gl.clear(gl.COLOR_BUFFER_BIT);
    lightBuf.n = 0;

    // ---- scene ----
    const ground = !!(G && !G.jobs && L.ground !== false), lite = F.level > 1;
    bind(T.sceneF, T.w, T.h); use(sceneProg(ground, lite));
    tex(0, 'uSrc', srcTex); tex(1, 'uL0', T.b0); tex(2, 'uL1', T.b1); tex(3, 'uNoi', noise);
    f2('uView', viewW, viewH); gl.uniform4fv(K.cur.uM, M); gl.uniform4fv(K.cur.uO, O4); K.cur.uInv && gl.uniform4fv(K.cur.uInv, INV); f1('uT', F.time); f2('uSrcPx', L.srcStep / srcW, L.srcStep / srcH);
    f3('uAmb', L.amb); f3('uFog', L.fog); f4('uK', L.relief, L.rim, L.gain, L.keep); f4('uCloud', .012, 0, L.cloudScale, L.cloud); f2('uWind', L.wind[0], L.wind[1]); srcRect();
    if (o.stage) o.stage.bind(F, F.helpers);
    if (o.veil) { const V = L.veil; if (V) { veil(V.src); f4('uVR', V.x, V.y, 1 / V.w, 1 / V.h); const d = L.sunDir || G && G.sun || [-.5, -.5, .6], m = 1 / Math.hypot(d[0], d[1]); f3('uVS', [d[0] * m, d[1] * m, V.sun]); f3('uVA', V.amb); } tex(9, 'uVeil', V ? veilTex : blankTex); }
    if (ground) {
      tex(4, 'uT0', G.t0); tex(5, 'uT1', G.t1); tex(6, 'uT2', G.t2); tex(7, 'uDec', G.dec); tex(8, 'uDet', detail, gl.TEXTURE_2D_ARRAY);
      f4('uOw', 0, 0, G.w, G.h); f3('uGAmb', L.gamb); f3('uSunC', L.sun); f3('uSunD', L.sunDir || G.sun); f3('uSky', L.sky); f3('uSoot', G.soot); f2('uDecPx', 1 / G.dw, 1 / G.dh); f4('uDetS', ...G.detail);
      const fine = Math.log2(Math.max(Math.hypot(INV[0], INV[1]) * viewW / T.w, Math.hypot(INV[2], INV[3]) * viewH / T.h));   // world units per pixel
      f4('uLod', ...[0, 1, 2].map((i) => fine + 9 + Math.log2(G.detail[i])), fine + 8); f1('uTar', G.spec.tar ? 1 : 0); f1('uOil', +G.spec.oil || 0);   // how strongly the film on oil shimmers
     
    }
    tri();

    // ---- particles ----
    gl.enable(gl.BLEND); gl.blendEquation(gl.FUNC_ADD); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    use(prog('part', PART_VS, FS.part)); gl.uniform4fv(K.cur.uM, M); gl.uniform4fv(K.cur.uO, O4); f4('uV', viewW, viewH, unit, L.ringSquash); f1('uT', F.time); f2('uWind', L.wind[0], L.wind[1]);
    tex(1, 'uL0', T.b0); tex(2, 'uL1', T.b1); tex(3, 'uNoi', noise); f3('uAmb', L.partAmb || L.amb); f2('uSunS', L.sunScreen ? L.sunScreen[0] : -.6, L.sunScreen ? L.sunScreen[1] : -.7);
    gl.bindBuffer(gl.ARRAY_BUFFER, partBuf.b);
    if (dirtyN) {
      if (dirtyN >= MAXP) gl.bufferSubData(gl.ARRAY_BUFFER, 0, partBuf.data);
      else {
        const n1 = Math.min(dirtyN, MAXP - dirtyFrom);
        gl.bufferSubData(gl.ARRAY_BUFFER, dirtyFrom * PF * 4, partBuf.data, dirtyFrom * PF, n1 * PF);
        if (dirtyN > n1) gl.bufferSubData(gl.ARRAY_BUFFER, 0, partBuf.data, 0, (dirtyN - n1) * PF);
      }
      dirtyFrom = -1; dirtyN = 0;
    }
    while (tail !== head && ends[tail] <= F.time) tail = (tail + 1) % MAXP;
    if (tail <= head) living(tail, head); else { living(tail, MAXP); living(0, head); }
    if (immBuf.n) {
      gl.bindBuffer(gl.ARRAY_BUFFER, immBuf.b); gl.bufferSubData(gl.ARRAY_BUFFER, 0, immBuf.data, 0, immBuf.n * PF);
      gl.bindVertexArray(immBuf.va); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, immBuf.n); immBuf.n = 0;
    }

    // ---- bloom ----
    gl.disable(gl.BLEND); const mp = T.mip; use(prog('down', QUAD_VS, FS.down));
    for (let i = 0; i < mp.length; i++) { const sT = i ? mp[i - 1].t : T.scene, sw = i ? mp[i - 1].w : T.w, sh = i ? mp[i - 1].h : T.h; bind(mp[i].f, mp[i].w, mp[i].h); tex(0, 'uA', sT); f2('uT', 1 / sw, 1 / sh); f2('uTh', i ? 0 : L.threshold, .6); tri(); }
    const streak = T.st && L.streak > 0;
    if (streak) { const m = mp[2]; use(prog('streak', QUAD_VS, FS.streak)); for (const [i, src, step] of [[0, m.t, 1.5], [1, T.st[0].t, 8]]) { bind(T.st[i].f, m.w, m.h); tex(0, 'uA', src); f2('uT', step / m.w, 0); f1('uTh', i ? 0 : .5); tri(); } }
    gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); use(prog('up', QUAD_VS, FS.up));
    for (let i = mp.length - 1; i > 0; i--) { bind(mp[i - 1].f, mp[i - 1].w, mp[i - 1].h); tex(0, 'uA', mp[i].t); f2('uT', 1 / mp[i].w, 1 / mp[i].h); f1('uG', .82); tri(); }
    gl.disable(gl.BLEND);

    // ---- to the screen ----
    let ns = 0, nh = 0;
    for (let i = shocks.length - 1; i >= 0; i--) { const s = shocks[i], k = (F.time - s.t0) / s.life; if (k >= 1 || k < 0) { shocks.splice(i, 1); continue; } const p = F.project(s.x, s.y, s.z), R = s.r * unit; shA[ns * 4] = p[0]; shA[ns * 4 + 1] = p[1]; shA[ns * 4 + 2] = R * (1 - Math.pow(1 - k, 2.4)); shA[ns * 4 + 3] = 15 * s.k * unit * (1 - k) * (1 - k); swA[ns * 4] = L.ringSquash; swA[ns * 4 + 1] = Math.max(6, R * .16); ns++; }
    for (const h of heats) { const p = F.project(h[0], h[1], h[2]); htA.set([p[0], p[1], h[3] * unit, h[4] * 14 * unit], nh++ * 4); }
    heats.length = 0;
    bind(null, T.w, T.h); use(prog('final', QUAD_VS, FS.final)); tex(0, 'uA', T.scene); tex(1, 'uB', mp.length ? mp[0].t : blankTex); tex(2, 'uC', streak ? T.st[1].t : blankTex); tex(3, 'uNoi', noise);
    f2('uView', viewW, viewH); f1('uT', F.time); gl.uniform4fv(K.cur.uSh, shA); gl.uniform4fv(K.cur.uSw, swA); gl.uniform4fv(K.cur.uHt, htA); i1('uNs', ns); i1('uNh', nh);
    f4('uG', L.bloom, L.exposure, L.saturation, L.contrast); f3('uTint', L.tint); f3('uLift', L.lift); f4('uVg', L.vignette, L.grain, L.aberration, F.level < 2 ? L.sharp : 0); const sk = streak ? L.streak : 0; f4('uSt', L.streakTint[0] * sk, L.streakTint[1] * sk, L.streakTint[2] * sk, 0); f3('uShd', L.shade); f3('uHil', L.light); f4('uHz', ...L.haze); { const s = L.sunScreen || [-.6, -.7], m = -1 / Math.hypot(s[0], s[1]); f4('uSfD', s[0] * m, s[1] * m, .13, 0); f4('uSfC', ...L.shaftTint, F.level < 3 ? L.shaft : 0); f2('uOff', O4[0], O4[1]); } f4('uFl', L.flash[0], L.flash[1], L.flash[2], L.flash[3]); tri();
    F.frames = (F.frames || 0) + 1;
  }

  const ladder = Forge.ladder(LV.length, () => F.level, (n, why) => { F.setLevel(n); budget = n > 2 ? .5 : n > 1 ? .7 : 1; if (why !== 'up') keepLevel(levelId(), why === 'back' ? n + .5 : n); }, (why) => { if (!o.forced) F.stop(why); });
  F.tune = (ms) => { if (!F.dead) ladder(ms); };
  F.skip = () => !F.dead && ladder.skip();   // true: leave this refresh out
  F.ladder = ladder;
  F.setLevel = (n) => { n = Math.max(0, Math.min(LV.length - 1, n)); if (n === F.level && T) return; F.level = n; dirty = true; if (F.onlevel) F.onlevel(n); };
  F.reset = function () { flashes.length = shocks.length = heats.length = 0; lightBuf.n = immBuf.n = decBuf.n = 0; for (let i = 0; i < MAXP; i++) partBuf.data[i * PF + 3] = -1e6; dirtyFrom = 0; dirtyN = MAXP; head = tail = 0; F.clearDecals(); };
  F.prog = prog; F.helpers = { use, tex, f1, f2, f3, f4, i1, tri, bind, mkTex, fbo, hdr, noise, get detail() { return detail; }, get blank() { return blankTex; }, sync, get cur() { return K.cur; }, QUAD_VS, HEAD, NOISE, get occ() { return occ; } };
  Forge.last = F;
  if (o.painter && Forge.painter) F.paint = Forge.painter(F);   // shared/painter.js draws the layer, no 2D canvas to upload
  return F;
};

// ---- signed distance (in cells) to the edge of a boolean grid: > 0 inside ----
Forge.sdf = function (inside, w, h) {
  const INF = 1e12, f = new Float64Array(Math.max(w, h)), z = new Float64Array(Math.max(w, h) + 1), v = new Int32Array(Math.max(w, h)), d = new Float64Array(Math.max(w, h));
  const run = (want) => {
    const g = new Float64Array(w * h); for (let i = 0; i < g.length; i++) g[i] = !!inside[i] === want ? 0 : INF;
    const one = (n) => { let k = 0; v[0] = 0; z[0] = -INF; z[1] = INF; for (let q = 1; q < n; q++) { let s; do { const r = v[k]; s = (f[q] + q * q - f[r] - r * r) / (2 * q - 2 * r); } while (s <= z[k] && --k > -1); k++; v[k] = q; z[k] = s; z[k + 1] = INF; } k = 0; for (let q = 0; q < n; q++) { while (z[k + 1] < q) k++; d[q] = (q - v[k]) * (q - v[k]) + f[v[k]]; } };
    for (let x = 0; x < w; x++) { for (let y = 0; y < h; y++) f[y] = g[y * w + x]; one(h); for (let y = 0; y < h; y++) g[y * w + x] = d[y]; }
    for (let y = 0; y < h; y++) { for (let x = 0; x < w; x++) f[x] = g[y * w + x]; one(w); for (let x = 0; x < w; x++) g[y * w + x] = d[x]; }
    return g;
  };
  const a = run(false), b = run(true), out = new Float32Array(w * h);
  for (let i = 0; i < out.length; i++) out[i] = a[i] > 0 ? Math.sqrt(a[i]) - .5 : .5 - Math.sqrt(b[i]);
  return out;
};
})();
