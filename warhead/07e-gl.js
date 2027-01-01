'use strict';
// ============================================================
// WARHEAD - the table drawn on the GPU
// Same camera as the canvas version (07b-scene.js, P() still holds), but the
// table is real geometry (07d-mesh.js) and the light is real too:
//   bake      once: a height picture of the table seen from above, and with it the light of
//             every lamp under the plastics, with soft shadows of posts and walls
//   lamps     per frame: lit inserts, reactors, muzzle flashes and explosions add their light,
//             in table space (282 x 520 texels), again with shadows
//   radiance  the lit playfield, small, with mip levels: what chrome, balls and plastics reflect
//   mirror    everything standing on the table upside down, for the clear coat
//   picture   multisampled geometry, balls that trace their reflections, plastics, particles
//   post      bloom, shock refraction and grade from shared/forge.js
// Costs next to nothing in JavaScript; the picture scales down by itself when a
// GPU can't hold the frame rate, and the canvas version takes over without WebGL2.
// ============================================================
const GLT = (() => {
const LW = 564, LH = 1040, DW = 282, DH = 520, MAXP = 1400, MAXDL = 96;
const HEAD = window.Forge ? Forge.kit ? '#version 300 es\nprecision highp float;precision highp int;precision highp sampler2D;\n' : '' : '';
const COMMON = `
const vec2 TS=vec2(${TW}.,${TH}.);
uniform sampler2D uLS,uLK,uLD,uLE,uRad,uH,uNoi,uBG,uDm; uniform vec3 uEye,uKeyD,uKeyC,uSky; uniform float uGI,uT; uniform vec4 uLed; uniform vec3 uRm;
uniform vec4 uB[6]; uniform vec4 uBl[18]; uniform int uNB; uniform vec4 uF[2]; uniform float uDmd;
vec2 tq(vec2 p){ return clamp(p/TS,vec2(.003),vec2(.997)); }
float sm(float a,float b,float x){ return smoothstep(a,b,x); }
// the room: backbox with the lit picture and the display, a big soft light, two tubes, dark walls
vec3 room(vec3 p,vec3 r,float ro){
  vec3 c=vec3(.03,.024,.026)+vec3(.05,.042,.045)*max(r.z,0.); float w=40.+ro*520.;
  if(r.y<-.02){ float t=(-60.-p.y)/r.y; vec2 h=vec2(p.x+r.x*t,p.z+r.z*t);
    float in1=sm(-10.-w,-10.+w*.2,h.x)*sm(574.+w,574.-w*.2,h.x);
    float art=in1*sm(360.-w*.4,364.+w*.4,h.y)*sm(905.+w*.4,900.-w*.4,h.y), dm=in1*sm(262.-w*.3,268.+w*.3,h.y)*sm(352.+w*.3,346.-w*.3,h.y);
    vec3 a=textureLod(uBG,vec2((h.x+10.)/584.,1.-(h.y-360.)/540.),1.6+ro*8.).rgb; c=mix(c,a*uRm.x+.015,art);
    if(dm>.001){ vec2 u=vec2((h.x+6.)/576.,(348.-h.y)/82.); float sc=mix(texture(uDm,clamp(u,0.,1.)).r,uDmd*.3,sm(.06,.3,ro)); c=mix(c,vec3(.02,.006,.002),dm)+vec3(3.2,.85,.1)*dm*sc; } }
  if(r.z>.18){ float t=(900.-p.z)/r.z; vec2 h=p.xy+r.xy*t; float q=ro*700.;
    float f=sm(-800.-q,-380.+q,h.x)*sm(1364.+q,944.-q,h.x)*sm(-300.-q,100.+q,h.y)*sm(2900.+q,2400.-q,h.y); c+=vec3(.62,.72,.9)*f*uRm.y;
    float tb=(sm(80.+q,10.,abs(h.y-560.))+sm(80.+q,10.,abs(h.y-1450.)))*sm(-520.-q,-440.,h.x)*sm(1084.+q,1004.,h.x); c+=vec3(1.,.93,.82)*tb*(uRm.z/(1.+ro*9.)); }
  return c; }
// what a ray sees: the lit playfield below, the room above
vec3 env(vec3 p,vec3 r,float ro){
  if(r.z<-.004){ float t=p.z/-r.z; vec2 h=p.xy+r.xy*t; vec2 e=max(vec2(0.)-h,h-TS); float o=max(e.x,e.y);
    vec3 c=textureLod(uRad,tq(h),clamp(ro*7.+log2(1.+t*.012),0.,6.)).rgb; return mix(c,vec3(.02,.012,.008)+uLed.rgb*uLed.a*.05,sm(0.,30.,o)); }
  return mix(room(p,r,ro),textureLod(uRad,tq(p.xy),6.).rgb,ro*.25); }
// lamp light for a surface at p facing n
vec3 lamps(vec3 p,vec3 n,out float ao){
  vec2 q=tq(p.xy+n.xy*8.); vec4 s=texture(uLS,q),k=texture(uLK,q),d=texture(uLD,q),e=texture(uLE,q);
  float la=dot(s.rgb,vec3(.4))+1e-3, lb=dot(d.rgb,vec3(.4))+1e-3; ao=mix(k.w,1.,clamp(p.z*.045,0.,1.));
  float up=.42+.3*n.z; return s.rgb*uGI*clamp(up+.8*dot(n.xy,k.xy/la),.04,1.5)+d.rgb*clamp(up+.8*dot(n.xy,e.xy/lb),.04,1.6); }
float keySh(vec3 p){ float v=1.; for(int i=1;i<9;i++){ vec3 q=p+uKeyD*(float(i)*5.); float h=textureLod(uH,q.xy/TS,0.).r; v=min(v,clamp(1.-(h-q.z)*.35,0.,1.)); } return v; }
vec3 fres(vec3 f0,float c){ float x=1.-c,x2=x*x; return f0+(1.-f0)*x2*x2*x; }
vec3 hash3(vec2 p){ return fract(sin(vec3(dot(p,vec2(12.98,78.2)),dot(p,vec2(39.3,11.1)),dot(p,vec2(73.1,52.2))))*43758.5); }
`;
const FULL = HEAD + `out vec2 v; void main(){ v=vec2((gl_VertexID<<1)&2,gl_VertexID&2); gl_Position=vec4(v*2.-1.,0.,1.); }`;
const SOLID_VS = HEAD + `layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec3 aC; layout(location=3) in vec4 aM; layout(location=4) in vec2 aU;
uniform mat4 uVP,uW; uniform vec4 uPush; uniform float uZ; out vec3 vP,vN,vC,vL; flat out vec4 vM; out vec2 vU;
void main(){ vec4 w=uW*vec4(aP,1.); w.xyz+=uPush.xyz*aM.w; vP=w.xyz; vL=aP; vN=mat3(uW)*aN; vC=aC*aC; vM=vec4(aM.x*255.,aM.yzw); vU=aU; gl_Position=uVP*vec4(w.xy,w.z*uZ,1.); }`;
const HGT_VS = HEAD + `layout(location=0) in vec3 aP; layout(location=3) in vec4 aM; uniform mat4 uW; out float vZ; void main(){ vec4 w=uW*vec4(aP,1.); vZ=aM.x>.009&&aM.x<.014&&aM.w>.4?0.:w.z; gl_Position=vec4(w.xy/vec2(${TW}.,${TH}.)*2.-1.,0.,1.); }`;
const FS = {
  hgt: HEAD + `in float vZ; out vec4 o; void main(){ o=vec4(max(vZ,0.)); }`,
  // one lamp: soft shadows by marching the height picture towards points on the lamp
  bake: HEAD + `in vec2 v; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; uniform sampler2D uH; uniform vec4 uL,uC; uniform float uA; const vec2 TS=vec2(${TW}.,${TH}.);
void main(){ vec3 p=vec3(v*TS,.4); vec3 l=uL.xyz-p; float d=length(l); if(d>uL.w){ discard; }
  float s=0.; float j=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453);
  for(int a=0;a<12;a++){ float g=(float(a)+j)*2.39996; float rr=sqrt((float(a)+.5)/12.)*uA; vec3 q=uL.xyz+vec3(cos(g)*rr,sin(g)*rr,0.)-p; float vis=1.;
    for(int i=0;i<30;i++){ float t=(float(i)+.3+j*.7)/30.; vec3 w=p+q*t; float h=textureLod(uH,w.xy/TS,0.).r; if(h>w.z+.2&&distance(w.xy,uL.xy)>4.5){ vis=0.; break; } } s+=vis; }
  s/=12.; float f=1.-pow(d/uL.w,3.); f*=f; float at=f/(1.+d*d/(uL.w*uL.w*.07)); float nl=.25+.75*l.z/d;
  float e=s*at*nl; o0=vec4(uC.rgb*e,0.); o1=vec4(l.xy/d*dot(uC.rgb,vec3(.4))*e,0.,0.); }`,
  // key light and sky visibility
  sky: HEAD + `in vec2 v; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; uniform sampler2D uH; uniform vec3 uKeyD; const vec2 TS=vec2(${TW}.,${TH}.);
void main(){ vec3 p=vec3(v*TS,.4); float j=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453), s=0.,a=0.;
  for(int k=0;k<10;k++){ float g=(float(k)+j)*2.39996,rr=sqrt((float(k)+.5)/10.)*.16; vec3 d=normalize(uKeyD+vec3(cos(g)*rr,sin(g)*rr,0.)); float vis=1.; for(int i=0;i<14;i++){ vec3 w=p+d*((float(i)+j)*4.6); if(textureLod(uH,w.xy/TS,0.).r>w.z){ vis=0.; break; } } s+=vis; }
  for(int k=0;k<14;k++){ float g=(float(k)+j)*.4488; vec2 d=vec2(cos(g),sin(g)); float hz=0.; for(int i=1;i<7;i++){ float t=(float(i)-j*.6)*5.5; hz=max(hz,textureLod(uH,(p.xy+d*t)/TS,0.).r/length(vec2(t,6.))); } a+=1.-hz/sqrt(1.+hz*hz); }
  o0=vec4(0.,0.,0.,s/10.); o1=vec4(0.,0.,0.,a/14.); }`,
  blur: HEAD + `in vec2 v; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; uniform sampler2D uA,uB2; uniform vec2 uPx;
void main(){ vec4 a=vec4(0.),b=vec4(0.); for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){ float w=float((2-abs(x))*(2-abs(y)))/16.; vec2 q=v+vec2(x,y)*uPx; a+=texture(uA,q)*w; b+=texture(uB2,q)*w; } o0=a; o1=b; }`,
  lampVS: HEAD + `layout(location=0) in vec4 l0; layout(location=1) in vec4 l1; out vec2 vP; flat out vec4 L; flat out vec4 C; void main(){ vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.; vP=l0.xy+c*l0.w; L=l0; C=l1; gl_Position=vec4(vP/vec2(${TW}.,${TH}.)*2.-1.,0.,1.); }`,
  lamp: HEAD + `in vec2 vP; flat in vec4 L; flat in vec4 C; layout(location=0) out vec4 o0; layout(location=1) out vec4 o1; uniform sampler2D uH; const vec2 TS=vec2(${TW}.,${TH}.);
void main(){ vec3 p=vec3(vP,2.); vec3 l=L.xyz-p; float d=length(l); if(d>L.w) discard; float vis=1.;
  if(C.a>.5){ float j=fract(sin(dot(gl_FragCoord.xy,vec2(12.9898,78.233)))*43758.5453); for(int i=0;i<10;i++){ vec3 q=p+l*((float(i)+.2+j)/11.); vis=min(vis,clamp(1.-(textureLod(uH,q.xy/TS,0.).r-q.z)*.3,0.,1.)); } }
  float f=1.-d/L.w; f*=f; float e=f*vis*(.35+.65*l.z/d)/(1.+d*d/(L.w*L.w*.12)); o0=vec4(C.rgb*e,0.); o1=vec4(l.xy/d*dot(C.rgb,vec3(.4))*e,0.,0.); }`,
  // the lit playfield, small
  rad: HEAD + COMMON + `in vec2 v; out vec4 o; uniform sampler2D uPF;
void main(){ vec4 s=texture(uLS,v),k=texture(uLK,v); vec3 e=s.rgb*uGI+texture(uLD,v).rgb+uKeyC*s.a*uKeyD.z+uSky*k.w; vec3 a=textureLod(uPF,v,1.5).rgb; float h=textureLod(uH,v,0.).r; o=vec4(mix(a,vec3(.35),sm(4.,10.,h))*e,1.); }`,
  // playfield
  pfVS: HEAD + `uniform mat4 uVP; out vec2 vT; void main(){ vT=vec2(gl_VertexID&1,gl_VertexID>>1)*vec2(${TW}.,${TH + 14}.); gl_Position=uVP*vec4(vT,0.,1.); }`,
  pf: HEAD + COMMON + `in vec2 vT; out vec4 o; uniform sampler2D uPF,uMir; uniform vec2 uPx; uniform vec4 uHole[2]; uniform float uMk;
void main(){ for(int i=0;i<2;i++) if(distance(vT,uHole[i].xy)<uHole[i].z) discard; if(vT.y<272.&&distance(vT,vec2(282.,272.))>281.) discard;
  vec3 p=vec3(vT,0.); vec2 q=tq(vT); vec3 alb=texture(uPF,vT/TS).rgb; alb=max(mix(vec3(dot(alb,vec3(.3,.55,.15))),alb,1.3),0.)*1.45; vec4 s=texture(uLS,q),k=texture(uLK,q); vec3 d=texture(uLD,q).rgb;
  float key=s.a,ao=k.w,sh=0.;
  for(int i=0;i<uNB;i++){ vec3 b=uB[i].xyz-p; float r=uB[i].w,l2=dot(b,b); if(l2>22000.) continue; float bo=dot(b,uKeyD);
    if(bo>0.) key*=smoothstep(r*.5,r*1.2+bo*.14,sqrt(max(0.,l2-bo*bo))); ao*=1.-min(.97,clamp(b.z/sqrt(l2),0.,1.)*r*r/l2);
    for(int j=0;j<3;j++){ vec4 L=uBl[i*3+j]; if(L.w<.01) continue; vec3 ld=L.xyz-p; float Ln=length(ld); ld/=Ln; float t=dot(b,ld); if(t>0.&&t<Ln+r) sh+=L.w*(1.-smoothstep(r*.55,r*1.15+t*.09,sqrt(max(0.,l2-t*t)))); } }
  for(int i=0;i<2;i++){ vec2 a=uF[i].xy,e=uF[i].zw-a; for(int j=0;j<2;j++){ vec2 g=j==0?vT:vT+uKeyD.xy/uKeyD.z*8.; vec2 w=g-a; float h=clamp(dot(w,e)/dot(e,e),0.,1.),dd=length(w-e*h)-mix(11.,6.5,h); if(j==0) ao*=mix(.45,1.,smoothstep(0.,13.,dd)); else key*=smoothstep(-2.5,4.,dd); } }
  s.rgb*=1.-min(sh,.9); vec3 E=s.rgb*uGI+d+uKeyC*key*uKeyD.z+uSky*ao;
  // LED strip along the rail
  float ex=min(vT.x-10.,554.-vT.x); if(vT.y<272.) ex=272.-distance(vT,vec2(282.,272.)); E+=uLed.rgb*uLed.a*exp(-max(ex,0.)*.045)*.55*ao;
  vec3 c=alb*E*mix(ao,1.,.35);
  // clear coat: a little orange peel, the mirrored parts, the room
  vec2 pe=(texture(uNoi,vT*.006).gb-.5)*.012; vec3 V=normalize(uEye-p), N=normalize(vec3(pe,1.)), R=reflect(-V,N); float F=fres(vec3(.045),max(V.z,0.)).x*uMk;
  vec3 r=env(p,R,.05); vec4 m=textureLod(uMir,gl_FragCoord.xy*uPx+pe*vec2(.25,.5),1.1); r=r*(1.-m.a)+m.rgb;
  float wear=.82+.36*texture(uNoi,vT*.0047+.3).g; c+=min(r,vec3(5.))*F*wear;
  o=vec4(min(c,vec3(9.)),1.); }`,
  // walls, posts, flippers, reactors, guns ...
  solid: HEAD + COMMON + `in vec3 vP,vN,vC,vL; flat in vec4 vM; in vec2 vU; out vec4 o; uniform sampler2D uPF; uniform vec4 uE; uniform float uZ,uHeat;
void main(){ if(uZ<0.&&vP.z<-.5) discard; vec3 p=vP,n=normalize(vN),V=normalize(uEye-p); if(dot(n,V)<0.) n=-n; int id=int(vM.x+.5); float ro=vM.y,me=vM.z; vec3 a=vC,em=vec3(0.);
  vec4 nz=texture(uNoi,p.xy*.011+p.z*.021);
  if(id==1) a=texture(uPF,vL.xy/TS).rgb*1.15;
  else if(id==2){ float g=texture(uNoi,vec2(p.x+p.y*.1,p.y*.12+p.z*.4)*.013).g; a=mix(vec3(.02,.009,.006),vec3(.1,.04,.018),g*g); float l=smoothstep(1.6,.4,abs(p.z-38.)); em=uLed.rgb*uLed.a*(l*2.6+exp(-abs(p.z-38.)*.14)*.10); ro=.28; }
  else if(id==7){ float g=texture(uNoi,vec2(vU.x,p.z*.05)+p.xy*vec2(.31,.012)).a; ro=clamp(ro+(g-.5)*.18,.05,1.); a*=.86+.2*nz.g; }
  float ao; vec3 E=lamps(p,n,ao); float kd=max(dot(n,uKeyD),0.); if(kd>0.) kd*=keySh(p+n*1.5); vec3 bounce=textureLod(uRad,tq(p.xy+n.xy*10.),4.).rgb;
  E+=uKeyC*kd+uSky*ao*(.5+.5*n.z)+bounce*(.55-.45*n.z);
  float ndv=max(dot(n,V),.02);
  if(id==3){ vec3 th=textureLod(uRad,tq(p.xy),3.).rgb, st=texture(uLS,tq(p.xy)).rgb*uGI;
    if(vM.w>.9){ // printed sling plastic: hazard edge, the lamps shine through
      float hz=step(.5,fract((p.x+p.y)*.045)); a=mix(a,vec3(.02,.012,.01),hz*.82*step(.5,fract((p.y)*.0105+.18))); em=a*(st*1.7+th*.4)+a*texture(uLD,tq(p.xy)).rgb*1.3; }
    else if(vM.w>.45) em=a*3.6*uGI;
    else em=a*(st*.9+th*.9)*1.1+a*uE.rgb*uE.a; E*=.45; }
  else if(id==5){ // reactor cap: the sign turns, lit from inside
    float an=atan(vL.y,vL.x)-uT*.6, r=length(vL.xy); float bl=smoothstep(.06,-.06,abs(fract(an/2.0944)-.5)-.25)*smoothstep(4.6,5.4,r)*smoothstep(16.6,15.8,r); bl=max(bl,smoothstep(3.6,2.8,r)); float rim=smoothstep(17.,18.,r);
    a=mix(a,vec3(.004,.02,.011),bl); em=mix(a,vec3(.75,1.,.86),clamp(uE.a*.4,0.,.75)*(1.-bl))*(uE.a*(1.35-.5*r/22.))*(1.-bl*.94)*(1.-rim*.35); E*=.5; }
  else if(id==6){ if(vM.w<.4){ float st=step(.5,fract((vL.x+vL.z)*.11)); a=mix(a,vec3(.015),st*step(abs(vL.x),6.2)*step(3.,vL.z)); } else { float t=smoothstep(4.6,4.2,length(vL.yz-vec2(0.,14.))); a=mix(a,vec3(.75,.7,.62),max(t,step(14.,abs(vL.y))*.8)); } em=a*uE.rgb*uE.a; }
  else if(uE.a>0.&&vM.w<.5&&me<.5) em=uE.rgb*uE.a*a;
  if(me>.5&&uHeat>0.) em+=vec3(2.6,.5,.06)*uHeat*smoothstep(30.,52.,vL.x);
  // dust and edge wear
  ro=clamp(ro+(nz.b-.5)*.1,.03,1.); vec3 f0=mix(vec3(.045),a,me), F=fres(f0,ndv)*(1.-ro*.45); vec3 R=reflect(-V,n);
  vec3 sp=min(env(p+n,R,ro),vec3(7.))*F*mix(ao,1.,.4);
  // key highlight
  vec3 H=normalize(V+uKeyD); float gl=pow(max(dot(n,H),0.),mix(900.,14.,sqrt(ro))); sp+=uKeyC*F*gl*(1.-ro)*3.*step(.001,kd);
  vec3 c=a*(1.-me)*E*mix(ao,1.,.3)+a*me*E*ro*.5+sp+em; o=vec4(min(c,vec3(9.)),1.); }`,
  // polished ball: every pixel follows its reflection into the table
  ball: HEAD + COMMON + `in vec3 vP,vN,vL; out vec4 o; uniform float uZ,uFade; uniform vec4 uS[12]; uniform vec4 uSc[12]; uniform int uNS; uniform int uSteps; uniform vec4 uBoom[4];
void main(){ if(uZ<0.&&vP.z<0.) discard; vec3 n=normalize(vN),V=normalize(uEye-vP),R=reflect(-V,n),p=vP+n*.3; vec3 c=vec3(0.); bool hit=false; float best=1e9;
  for(int i=0;i<uNS;i++){ vec3 q=p-uS[i].xyz; float b=dot(q,R),cc=dot(q,q)-uS[i].w*uS[i].w,ds=b*b-cc; if(ds<=0.) continue; float t=-b-sqrt(ds); if(t<=.5||t>=best) continue; best=t; vec3 m=(q+R*t)/uS[i].w; c=uSc[i].rgb*(.3+.7*max(m.z,0.))+uSc[i].rgb*uSc[i].a; if(uSc[i].a<0.) c=room(p+R*t,reflect(R,m),.1)*.8; hit=true; }
  if(uSteps>0){ float tp=R.z<0.?-p.z/R.z:220.; tp=min(tp,min(best,220.)); if(!(R.z>.5)){ float t=3.; for(int i=0;i<uSteps;i++){ if(t>tp) break; vec3 q=p+R*t; if(q.x<0.||q.x>TS.x||q.y<0.||q.y>TS.y||q.z>52.) break; float h=textureLod(uH,q.xy/TS,0.).r;
      if(q.z<h-.3&&q.z>.3){ float e=2.5; vec2 g=vec2(textureLod(uH,(q.xy-vec2(e,0.))/TS,0.).r-textureLod(uH,(q.xy+vec2(e,0.))/TS,0.).r,textureLod(uH,(q.xy-vec2(0.,e))/TS,0.).r-textureLod(uH,(q.xy+vec2(0.,e))/TS,0.).r); vec2 gn=g/max(length(g),.01); vec3 wn=normalize(vec3(gn,.25));
        c=env(q+wn*2.,reflect(R,wn),.3)*.62+textureLod(uRad,tq(q.xy+gn*8.),2.).rgb*.5; hit=true; break; } t+=2.2+t*.05; } } }
  if(!hit) c=env(p,R,.0);
  // its own shadow on the playfield, seen in itself
  if(!hit&&R.z<0.){ vec2 h=p.xy+R.xy*(p.z/-R.z); vec2 d=h-uB[0].xy; }
  float ndv=max(dot(n,V),0.); vec3 F=fres(vec3(.82,.84,.88),ndv); c=min(c,vec3(8.))*F;
  vec3 H=normalize(V+uKeyD); c+=uKeyC*pow(max(dot(n,H),0.),1400.)*14.;
  for(int i=0;i<4;i++){ vec3 l=uBoom[i].xyz-vP; float d=length(l); c+=vec3(1.,.5,.18)*uBoom[i].w*max(dot(n,l/max(d,1.)),0.)/(1.+d*d*.0002); }
  c*=mix(.55,1.,smoothstep(-1.,-.1,n.z)); o=vec4(min(c,vec3(9.)),1.)*uFade; }`,
  // see-through ramps
  ramp: HEAD + COMMON + `in vec3 vP,vN,vC; in vec2 vU; out vec4 o; uniform vec4 uRun; uniform float uZ;
void main(){ vec3 n=normalize(vN),V=normalize(uEye-vP); if(dot(n,V)<0.) n=-n; float ao; vec3 E=lamps(vP,n,ao)+uKeyC*max(dot(n,uKeyD),0.)*.6+uSky*.7; vec3 bn=textureLod(uRad,tq(vP.xy),4.).rgb;
  float b=abs(vU.y), wall=step(1.02,b), lip=wall*smoothstep(1.86,1.95,b), foot=wall*smoothstep(1.16,1.06,b)+(1.-wall)*smoothstep(.9,.99,b); float ndv=abs(dot(n,V));
  vec3 c=vC*(E+bn)*mix(.10,.16,wall); float al=mix(.16,.2,wall)+foot*.3;
  // printed arrows on the floor; light runs along them and in the lips
  float f=fract(vU.x/46.-b*.32), ar=(1.-wall)*smoothstep(.0,.03,f)*smoothstep(.26,.23,f)*smoothstep(.62,.56,b); al+=ar*.5; c+=vC*ar*(E*.5+.02);
  float ph=fract(vU.x/184.-uRun.x); float pu=pow(ph,5.)*smoothstep(1.,.97,ph); vec3 gl=vC*(uRun.y*pu*3.4+uRun.z);
  c+=gl*(ar*1.4+lip*1.2+foot*.35); c+=vC*lip*(E*.9+bn*1.4+.05); al+=lip*.55;
  vec3 R=reflect(-V,n); float F=fres(vec3(.05),ndv).x; c+=min(env(vP+n,R,.06),vec3(5.))*F*1.3; al=min(al+F*.4,1.);
  o=vec4(min(c,vec3(7.)),al); }`,
  insVS: HEAD + `layout(location=0) in vec4 l0; layout(location=1) in vec4 l1; uniform mat4 uVP; out vec2 vT; flat out vec4 C; void main(){ vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.; vT=l0.xy+c*l0.zw; C=l1; gl_Position=uVP*vec4(vT,.06,1.); }`,
  ins: HEAD + `in vec2 vT; flat in vec4 C; out vec4 o; uniform sampler2D uIn; uniform float uGain; void main(){ vec4 t=texture(uIn,vT/vec2(${TW}.,${TH}.)); o=vec4(t.rgb*C.a*uGain*(.55+.45*C.rgb+t.rgb*.6),t.a*min(C.a,1.)*.85); }`,
  insRadVS: HEAD + `layout(location=0) in vec4 l0; layout(location=1) in vec4 l1; out vec2 vT; flat out vec4 C; void main(){ vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.; vT=l0.xy+c*l0.zw; C=l1; gl_Position=vec4(vT/vec2(${TW}.,${TH}.)*2.-1.,0.,1.); }`,
  // the hall behind the machine: polished floor with the glow of its lights in it
  hall: HEAD + COMMON + `in vec2 v; out vec4 o; uniform vec4 uCam; uniform vec4 uCa; // F, OX, OY / rect
void main(){ vec2 s=uCa.xy+vec2(v.x,1.-v.y)*uCa.zw; vec3 d=normalize(vec3((s.x-uCam.y)/uCam.x, ${'uFy'}-${'uUy'}*(s.y-uCam.z)/uCam.x, ${'uFz'}-${'uUz'}*(s.y-uCam.z)/uCam.x)); float t=(-560.-uEye.z)/min(d.z,-.05); vec2 h=uEye.xy+d.xy*t;
  vec2 q=abs(h-vec2(282.,560.))-vec2(300.,560.); float e=length(max(q,0.))+min(max(q.x,q.y),0.);
  float g=texture(uNoi,h*.0016).g, tile=smoothstep(.0,.008,abs(fract(h.x/420.)-.5)-.0)*smoothstep(.0,.008,abs(fract(h.y/420.)-.5)); vec3 c=vec3(.0062,.0058,.0074)*(.6+.8*g)*(.6+.4*tile); float wet=smoothstep(.38,.66,texture(uNoi,h*.0007+.37).r);
  c+=(uLed.rgb*uLed.a*.07+vec3(.02,.008,.003)*uGI)*exp(-max(e,0.)*.006)*(.5+g);
  // neon signs somewhere in the hall, smeared in the floor
  for(int i=0;i<3;i++){ float x=i==0?-900.:i==1?1500.:-300.; vec3 nc=i==0?vec3(.02,.35,.5):i==1?vec3(.55,.08,.03):vec3(.4,.2,.03); float a=exp(-pow((h.x-x+(g-.5)*90.)/150.,2.))*smoothstep(1400.,-900.,h.y); float b=a*(.35+.65*smoothstep(.25,.75,texture(uNoi,vec2(h.x*.012,h.y*.0009)).r)); c+=nc*(a*.06+b*wet*.16)*(.7+.3*tile); }
  // tubes over the next row of machines, mirrored as short bars
  for(int i=0;i<4;i++){ vec2 m=vec2(i<2?-420.:990.,(i&1)==0?180.:820.); vec2 u=abs(h-m+(g-.5)*40.)/vec2(26.,190.); vec3 nc=(i&1)==0?vec3(.55,.16,.04):vec3(.05,.3,.42); c+=nc*exp(-dot(u*u,vec2(1.,1.))*1.6)*(.05+.16*wet)*(.7+.3*tile); }
  o=vec4(c,1.); }`.replace(/uFy/g, 'uFw.x').replace(/uFz/g, 'uFw.y').replace(/uUy/g, 'uFw.z').replace(/uUz/g, 'uFw.w').replace('uniform vec4 uCam;', 'uniform vec4 uCam,uFw;'),
  // glass over the table: a faint sheen of the soft light and the backbox
  glass: HEAD + `in vec2 vT; out vec4 o; uniform sampler2D uBG; uniform float uDmd; void main(){ vec2 u=vT/vec2(${TW}.,${TH}.); float a=u.x*.8+u.y*.6; float s=smoothstep(.34,.42,a)*smoothstep(.56,.47,a)+.5*smoothstep(.8,.83,a)*smoothstep(.9,.86,a); vec3 b=textureLod(uBG,vec2(u.x,.95-u.y*2.6),3.).rgb*smoothstep(.34,.0,u.y); o=vec4(vec3(.55,.68,.9)*s*.011+b*.05+vec3(1.,.3,.05)*uDmd*.02*smoothstep(.1,.0,u.y),0.); }`,
  glassVS: HEAD + `uniform mat4 uVP; out vec2 vT; void main(){ vT=vec2(gl_VertexID&1,gl_VertexID>>1)*vec2(${TW}.,${TH}.); gl_Position=uVP*vec4(vT,50.,1.); }`,
  // ---- fire, smoke, sparks, rings: one batch ----
  partVS: HEAD + `layout(location=0) in vec4 a0; layout(location=1) in vec4 a1; layout(location=2) in vec4 a2; layout(location=3) in vec4 a3; uniform mat4 uVP; uniform vec4 uFw; out vec2 vU; flat out vec4 K; flat out vec4 C; out vec3 vP;
void main(){ vec2 c=vec2(gl_VertexID&1,gl_VertexID>>1)*2.-1.; vU=c; K=vec4(a0.w,a3.yzw); C=a2; vec3 p; int k=int(a0.w+.5); vec3 up=vec3(0.,uFw.z,uFw.w), rt=vec3(1.,0.,0.);
  if(k==3){ vec3 d=a1.xyz-a0.xyz; vec2 s=vec2(d.x,dot(d,up)); float l=length(s); s=l>.01?s/l:vec2(0.,1.); vec3 al=rt*s.x+up*s.y, sd=rt*-s.y+up*s.x; p=mix(a0.xyz,a1.xyz,c.x*.5+.5)+al*c.x*a3.x+sd*c.y*a3.x; }
  else if(k>=4&&k<8) p=a0.xyz+vec3(c*a3.x,0.); else p=a0.xyz+rt*c.x*a3.x+up*c.y*a3.x;
  vP=p; gl_Position=uVP*vec4(p,1.); }`,
  part: HEAD + `in vec2 vU; in vec3 vP; flat in vec4 K; flat in vec4 C; out vec4 o; uniform sampler2D uNoi,uLD,uLS; uniform float uT,uGI; uniform vec4 uBs[6]; uniform int uNB; uniform vec2 uRes;
vec3 bb(float t){ return vec3(.42,.045,.006)*smoothstep(.02,.42,t)+vec3(.8,.2,.016)*smoothstep(.34,.8,t)+vec3(.95,.5,.12)*1.2*smoothstep(.74,1.15,t)+vec3(.7,.66,.5)*1.3*smoothstep(1.12,1.5,t); }
void main(){ int k=int(K.x+.5); float a=K.y,sd=K.z,I=K.w,r=length(vU); if(r>1.&&k!=3) discard; vec3 c=C.rgb; o=vec4(0.);
  if(k==0||k==7){ float f=1.-r; o=vec4(c*f*f*(1.+f*2.)*I,0.); }
  else if(k==1){ vec2 q=vU*.2+vec2(sd*7.3,sd*3.1), w=(texture(uNoi,q*.8+vec2(a*.12,sd)).gb-.5)*.16; float n=texture(uNoi,q+w+vec2(0.,a*.1)).r*.55+texture(uNoi,q*2.7+w*2.-vec2(a*.14,sd)).r*.45; n=clamp((n-.5)*1.5+.5,0.,1.); float d=(1.-r*r)*1.5-(1.-n)*mix(1.25,2.2,a)-a*.25; float al=smoothstep(0.,.28,d); vec3 f=bb(clamp(d*1.5,0.,1.4)*(1.-a*.65)+.1)*I; float s=smoothstep(.45,1.,a); o=vec4(mix(f*al*1.5,vec3(.03,.022,.018)*al,s),al*mix(.62,.8,s)*(1.-a*a)); }
  else if(k==2){ vec2 q=vU*.18+vec2(sd*5.1,sd*9.7); float n=texture(uNoi,q+vec2(0.,a*.12)).r*.65+texture(uNoi,q*2.4+vec2(sd,-a*.1)).r*.35; float d=(1.-r*r)*1.4-(1.-n)*1.25; float al=smoothstep(0.,.9,d)*sin(3.1416*min(1.,a*1.05))*C.a; vec2 t=clamp(vP.xy/vec2(${TW}.,${TH}.),0.,1.); vec3 li=vec3(.06,.055,.055)+texture(uLD,t).rgb*.5+texture(uLS,t).rgb*.16*uGI; o=vec4(c*li*(.6+.8*n)*al,al); }
  else if(k==3){ float w=max(0.,1.-abs(vU.y)),t=smoothstep(-1.,.8,vU.x)*smoothstep(1.,.9,vU.x); o=vec4(mix(c,vec3(1.),pow(w,5.)*.6)*w*w*t*I,0.); }
  else if(k==4){ float w=mix(.3,.05,a); float x=smoothstep(w,0.,abs(r-(1.-w))); o=vec4(c*x*I,0.); }
  else if(k==5){ float n=texture(uNoi,vP.xy*.012+sd).r; float x=smoothstep(1.,.15,r+(n-.5)*.7)*I; o=vec4(vec3(.012,.008,.006)*x+vec3(2.4,.42,.05)*smoothstep(.35,.0,a)*x*n*n*.8,x*.86); }
  else if(k==6){ float an=atan(vU.y,vU.x); float x=smoothstep(.05,.0,abs(r-.76))+smoothstep(.05,0.,abs(r-mix(.76,.1,a)))+smoothstep(.03,0.,min(abs(vU.x),abs(vU.y)))*step(.5,r); o=vec4(c*x*I+c*.12*(1.-r)*I,0.); }
  // never hide a ball
  vec2 s=gl_FragCoord.xy/uRes; float cl=1.; for(int i=0;i<uNB;i++){ vec2 d=(s-uBs[i].xy)*vec2(uBs[i].w,1.); cl=min(cl,smoothstep(uBs[i].z*.95,uBs[i].z*1.7,length(d))); } if(k!=5) o*=mix(.12,1.,cl); }`
};

let K = null, gl = null, cv = null, T0 = null, tgt = null, on = false, M = {}, ramps = [], tex = {}, level = 0, dirty = true, time = 0, rect = null, vp = null, ladder = null, samples = 4;
const lampV = new Map(), lightB = { data: new Float32Array(MAXDL * 8), n: 0 }, insB = { data: new Float32Array(64 * 8), n: 0 }, partB = { data: new Float32Array(MAXP * 16), n: 0 };
const LV = [{ s: 1, ms: 4, mir: 0.5, st: 22, b: 0 }, { s: 0.8, ms: 4, mir: 0.4, st: 16, b: 0 }, { s: 0.66, ms: 2, mir: 0.33, st: 10, b: 1 }, { s: 0.5, ms: 0, mir: 0, st: 0, b: 2 }];
const KEYD = (() => { const x = -0.38, y = 0.34, z = 0.86, l = Math.hypot(x, y, z); return [x / l, y / l, z / l]; })();
const srgb = (hex) => { const [r, g, b] = rgbOf(hex); return [(r / 255) ** 2, (g / 255) ** 2, (b / 255) ** 2]; };
const colCache = new Map(), C = (hex) => { let c = colCache.get(hex); if (!c) colCache.set(hex, c = srgb(hex)); return c; };
const I4 = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1];
const rotZ = (x, y, z, a, s = 1) => { const c = Math.cos(a) * s, n = Math.sin(a) * s; return [c, n, 0, 0, -n, c, 0, 0, 0, 0, s, 0, x, y, z, 1]; };

function meshVAO(m) {
  const n = m.n, buf = new ArrayBuffer(n * 40), f = new Float32Array(buf), u = new Uint8Array(buf), v = m.v;
  for (let i = 0; i < n; i++) {
    const a = i * 15, b = i * 10, c = i * 40;
    for (let k = 0; k < 6; k++) f[b + k] = v[a + k];
    for (let k = 0; k < 3; k++) u[c + 24 + k] = v[a + 6 + k];
    u[c + 28] = v[a + 9]; u[c + 29] = v[a + 10] * 255; u[c + 30] = v[a + 11] * 255; u[c + 31] = v[a + 12] * 255;
    f[b + 8] = v[a + 13]; f[b + 9] = v[a + 14];
  }
  const va = gl.createVertexArray(); gl.bindVertexArray(va);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, buf, gl.STATIC_DRAW);
  gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 3, gl.FLOAT, false, 40, 0); gl.enableVertexAttribArray(1); gl.vertexAttribPointer(1, 3, gl.FLOAT, false, 40, 12);
  gl.enableVertexAttribArray(2); gl.vertexAttribPointer(2, 3, gl.UNSIGNED_BYTE, true, 40, 24); gl.enableVertexAttribArray(3); gl.vertexAttribPointer(3, 4, gl.UNSIGNED_BYTE, true, 40, 28);
  gl.enableVertexAttribArray(4); gl.vertexAttribPointer(4, 2, gl.FLOAT, false, 40, 32);
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint32Array(m.i), gl.STATIC_DRAW); gl.bindVertexArray(null);
  return { va, n: m.i.length };
}
function instances(b, floats, attrs) {
  b.b = gl.createBuffer(); b.va = gl.createVertexArray(); b.f = floats;
  gl.bindVertexArray(b.va); gl.bindBuffer(gl.ARRAY_BUFFER, b.b); gl.bufferData(gl.ARRAY_BUFFER, b.data.byteLength, gl.DYNAMIC_DRAW);
  for (let i = 0; i < attrs; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, gl.FLOAT, false, floats * 4, i * 16); gl.vertexAttribDivisor(i, 1); }
  gl.bindVertexArray(null);
}
const drawInst = (b, up = true) => { if (!b.n) return; if (up) { gl.bindBuffer(gl.ARRAY_BUFFER, b.b); gl.bufferSubData(gl.ARRAY_BUFFER, 0, b.data, 0, b.n * b.f); } gl.bindVertexArray(b.va); gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, b.n); };
const emptyDraw = (n) => { gl.bindVertexArray(T0); gl.drawArrays(n === 4 ? gl.TRIANGLE_STRIP : gl.TRIANGLES, 0, n); };
function picture(src, old) {
  if (old) gl.deleteTexture(old);
  const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.SRGB8_ALPHA8, gl.RGBA, gl.UNSIGNED_BYTE, src); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  const an = gl.getExtension('EXT_texture_filter_anisotropic'); if (an) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, 8);
  gl.generateMipmap(gl.TEXTURE_2D); return t;
}

function init(canvas) {
  if (!window.Forge || !Forge.kit || !Forge.supported()) return false;
  try {
    cv = document.createElement('canvas'); cv.id = 'glTable';
    gl = cv.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    if (!gl) return false;
    gl.getExtension('EXT_color_buffer_float'); gl.getExtension('EXT_color_buffer_half_float');
    K = Forge.kit(gl); T0 = gl.createVertexArray(); level = Math.max(0, Forge.forced);
    const sm = gl.getInternalformatParameter(gl.RENDERBUFFER, gl.RGBA16F, gl.SAMPLES); samples = sm && sm.length ? sm[0] : 0;
    tex.noise = K.noise(); tex.blank = K.mkTex(1, 1, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.NEAREST, null, new Uint8Array(4));
    for (const [k, v, f] of [['pf', FS.pfVS, FS.pf], ['solid', SOLID_VS, FS.solid], ['ball', SOLID_VS, FS.ball], ['ramp', SOLID_VS, FS.ramp], ['part', FS.partVS, FS.part], ['hall', FULL, FS.hall], ['rad', FULL, FS.rad], ['lamp', FS.lampVS, FS.lamp], ['bake', FULL, FS.bake], ['sky', FULL, FS.sky], ['ins', FS.insVS, FS.ins], ['down', K.QUAD_VS, K.FS.down], ['up', K.QUAD_VS, K.FS.up], ['final', K.QUAD_VS, K.FS.final]]) K.prewarm(k, v, f);
    M.fixed = meshVAO(fixedMesh()); const mv = movingMeshes(); for (const n in mv) M[n] = meshVAO(mv[n]);
    ramps = ['ridge', 'supply'].map(k => ({ key: k, lamp: k === 'supply' ? 'rampL' : 'rampR', m: meshVAO(rampMesh(RAILS[k])), len: RAILS[k].len, run: 0, on: 0 }));
    instances(lightB, 8, 2); instances(insB, 8, 2); instances(partB, 16, 4);
    bakeLight();
    ladder = Forge.ladder(LV.length, () => level, (n) => { level = n; dirty = true; }, stop);
    cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); stop('context lost'); });
    Object.assign(cv.style, { position: 'fixed', left: 0, top: 0, pointerEvents: 'none' });
    canvas.parentNode.insertBefore(cv, canvas); on = true;
  } catch (e) { console.warn('WARHEAD: canvas picture instead of WebGL:', e.message); Forge.why = e.message; on = false; if (cv && cv.parentNode) cv.remove(); }
  return on;
}
function stop(why) { if (!on) return; on = false; Forge.why = why; cv.remove(); if (GLT.onstop) GLT.onstop(why); }

// height picture, lamps under the plastics, key light and sky: once
function bakeLight() {
  const H = K.mkTex(LW, LH, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT), hf = K.fbo(H);
  K.bind(hf, LW, LH); gl.clearColor(0, 0, 0, 0); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendEquation(gl.MAX); gl.blendFunc(gl.ONE, gl.ONE);
  K.use(K.prog('hgt', HGT_VS, FS.hgt)); const mat = (m) => gl.uniformMatrix4fv(K.cur.uW, false, m), dr = (m) => { gl.bindVertexArray(m.va); gl.drawElements(gl.TRIANGLES, m.n, gl.UNSIGNED_INT, 0); };
  mat(I4); dr(M.fixed); for (const b of T.bumpers) { mat(rotZ(b.x, b.y, 0, 0)); dr(M.bumper); } for (const d of T.drops) { mat(rotZ((d.ax + d.bx) / 2, d.ay, 0, 0)); dr(M.drop); } for (const c of T.cmd) { mat(rotZ(c.ax, (c.ay + c.by) / 2, 0, 0)); dr(M.cmd); }
  gl.blendEquation(gl.FUNC_ADD);
  const mk = () => { const a = K.hdr(LW, LH), b = K.hdr(LW, LH); return { a, b, f: K.fbo(a, b) }; }, A = mk(), B = mk();
  K.bind(A.f, LW, LH); gl.clear(gl.COLOR_BUFFER_BIT); K.use(K.prog('bake', FULL, FS.bake)); K.tex(0, 'uH', H); gl.enable(gl.SCISSOR_TEST);
  for (const [x, y, z, R, k, c] of BULBS) { gl.scissor(Math.max(0, x - R), Math.max(0, y - R), Math.max(1, Math.min(LW, x + R) - Math.max(0, x - R)), Math.max(1, Math.min(LH, y + R) - Math.max(0, y - R))); K.f4('uL', x, y, z, R); K.f4('uC', c[0] * k * 1.5, c[1] * k * 1.5, c[2] * k * 1.5, 0); K.f1('uA', z > 40 ? z * 0.14 : 3); emptyDraw(3); }
  gl.disable(gl.SCISSOR_TEST); K.use(K.prog('sky', FULL, FS.sky)); K.tex(0, 'uH', H); K.f3('uKeyD', KEYD); emptyDraw(3); gl.disable(gl.BLEND);
  K.bind(B.f, LW, LH); K.use(K.prog('lblur', FULL, FS.blur)); K.tex(0, 'uA', A.a); K.tex(1, 'uB2', A.b); K.f2('uPx', 1 / LW, 1 / LH); emptyDraw(3);
  gl.deleteFramebuffer(A.f); gl.deleteTexture(A.a); gl.deleteTexture(A.b); gl.deleteFramebuffer(B.f); gl.deleteFramebuffer(hf);
  Object.assign(tex, { h: H, ls: B.a, lk: B.b });
  tex.ld = K.hdr(DW, DH); tex.le = K.hdr(DW, DH); tex.ldf = K.fbo(tex.ld, tex.le);
  tex.rad = K.mkTex(DW, DH, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, gl.LINEAR_MIPMAP_LINEAR); gl.generateMipmap(gl.TEXTURE_2D); tex.radf = K.fbo(tex.rad);
}
// printed playfield, lit inserts and the backglass picture
function paint(k) {
  if (!on) return;
  k = Math.min(3, Math.max(1.4, k)); const key = k.toFixed(2) + (backglass.complete && backglass.naturalWidth ? 'b' : '') + (GLT.font || '');
  if (tex.key === key) return; tex.key = key;
  try {
    tex.pf = picture(Art.paintPlayfield(k, true), tex.pf); tex.ins = picture(Art.paintInserts(Math.min(2, k)), tex.ins);
    if (backglass.complete && backglass.naturalWidth) { const c = mkCanvas(512, 340), g = c.getContext('2d'); g.drawImage(backglass, 0, 0, 512, 340); tex.bg = picture(c, tex.bg); }
  } catch (e) { stop(e.message); }
}

function targets() {
  dirty = false;
  if (tgt) { tgt.t.forEach(t => gl.deleteTexture(t)); tgt.f.forEach(f => gl.deleteFramebuffer(f)); tgt.r.forEach(r => gl.deleteRenderbuffer(r)); }
  const q = LV[level], dpr = Math.min(window.devicePixelRatio || 1, 2.5); let w = rect.w * dpr, h = rect.h * dpr;
  const k = Math.min(1, Math.sqrt((Forge.testPx ? Forge.testPx * 1e6 : 2.6e6) / (w * h))) * q.s; w = Math.max(16, Math.round(w * k)); h = Math.max(16, Math.round(h * k));
  cv.width = w; cv.height = h; const S = tgt = { w, h, t: [], f: [], r: [] }, kt = (t) => (S.t.push(t), t), kf = (f) => (S.f.push(f), f), n = Math.min(q.ms, samples);
  const depth = (f, w, h, n) => { const r = gl.createRenderbuffer(); S.r.push(r); gl.bindRenderbuffer(gl.RENDERBUFFER, r); n ? gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, gl.DEPTH_COMPONENT24, w, h) : gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, r); };
  S.scene = kt(K.hdr(w, h)); S.sceneF = kf(K.fbo(S.scene));
  if (n) {
    const r = gl.createRenderbuffer(); S.r.push(r); gl.bindRenderbuffer(gl.RENDERBUFFER, r); gl.renderbufferStorageMultisample(gl.RENDERBUFFER, n, gl.RGBA16F, w, h);
    S.ms = kf(gl.createFramebuffer()); gl.bindFramebuffer(gl.FRAMEBUFFER, S.ms); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.RENDERBUFFER, r); depth(S.ms, w, h, n);
    if (gl.checkFramebufferStatus(gl.FRAMEBUFFER) !== gl.FRAMEBUFFER_COMPLETE) { samples = 0; targets(); return; }
  } else depth(S.sceneF, w, h, 0);
  if (q.mir) { S.mw = Math.round(w * q.mir); S.mh = Math.round(h * q.mir); S.mir = kt(K.mkTex(S.mw, S.mh, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, gl.LINEAR_MIPMAP_LINEAR)); gl.generateMipmap(gl.TEXTURE_2D); S.mirF = kf(K.fbo(S.mir)); depth(S.mirF, S.mw, S.mh, 0); }
  S.mip = []; let mw = w >> 1, mh = h >> 1; for (let i = 0; i < 6 - q.b && Math.min(mw, mh) > 6; i++) { const t = kt(K.glow(mw, mh)); S.mip.push({ t, f: kf(K.fbo(t)), w: mw, h: mh }); mw >>= 1; mh >>= 1; }
  S.st = null; if (level < 2 && S.mip.length > 3) { const m = S.mip[2]; S.st = [0, 1].map(() => { const t = kt(K.glow(m.w, m.h)); return { t, f: kf(K.fbo(t)) }; }); }
}
// the part of the window the picture covers; the camera is the one of P()
function layoutGL(r) {
  if (!on) return; if (!rect || rect.w !== r.w || rect.h !== r.h) dirty = true; rect = r;
  Object.assign(cv.style, { left: r.x + 'px', top: r.y + 'px', width: r.w + 'px', height: r.h + 'px' });
  aim();
}
function aim() {
  if (!rect) return; const r = rect, n = 1000, f = 4600, A = (f + n) / (f - n), Bz = -2 * f * n / (f - n), F2 = 2 * CAM.F, ox = 2 * (CAM.OX - r.x) / r.w - 1, oy = 1 - 2 * (CAM.OY - r.y) / r.h;
  // d = fy*(y-cy) + fz*(z-cz)
  const d = [0, CAM.fy, CAM.fz, -CAM.fy * CAM.cy - CAM.fz * CAM.cz], u = [0, CAM.uy, CAM.uz, -CAM.uy * CAM.cy - CAM.uz * CAM.cz];
  const X = [F2 / r.w, 0, 0, -F2 / r.w * CAM.cx].map((v, i) => v + ox * d[i]), Y = u.map((v, i) => F2 / r.h * v + oy * d[i]), Z = d.map((v, i) => A * v + (i === 3 ? Bz : 0));
  vp = []; for (let c = 0; c < 4; c++) vp.push(X[c], Y[c], Z[c], d[c]);
}

// ---- things to draw this frame ----
const addLight = (x, y, z, r, c, k, shadow) => { if (lightB.n >= MAXDL || k < 0.004) return; lightB.data.set([x, y, z, r, c[0] * k, c[1] * k, c[2] * k, shadow ? 1 : 0], lightB.n++ * 8); };
const addPart = (kind, x, y, z, size, c, a, age, seed, inten, x2 = 0, y2 = 0, z2 = 0) => { if (partB.n >= MAXP) return; const d = partB.data, i = partB.n++ * 16; d[i] = x; d[i + 1] = y; d[i + 2] = z; d[i + 3] = kind; d[i + 4] = x2; d[i + 5] = y2; d[i + 6] = z2; d[i + 8] = c[0]; d[i + 9] = c[1]; d[i + 10] = c[2]; d[i + 11] = a; d[i + 12] = size; d[i + 13] = age; d[i + 14] = seed; d[i + 15] = inten; };
const S = { balls: [], lampsOf: new Float32Array(72), ballU: new Float32Array(24), ballS: new Float32Array(24), sph: new Float32Array(48), sphC: new Float32Array(48), nS: 0, boom: new Float32Array(16), flip: new Float32Array(8), gi: 1, led: [1, 0.42, 0.1, 0.5], flash: [0, 0, 0], dmd: 1, sh: new Float32Array(32), sw: new Float32Array(32), nSh: 0 };
const mixP = (o, n, a) => Math.abs(n - o) > 90 ? n : o + (n - o) * a;
// remember where moving things were before a game step (for displays faster than 60 Hz)
function snap() { for (const b of balls) { b.gx = b.x; b.gy = b.y; b.gz = heightOf(b); } for (const f of FL) f.ga = f.ang; T.spinner.ga = T.spinner.ang; T.plunger.gy = T.plunger.y; }
function heightOf(b) {
  let z = b.mode === 'rail' ? b.z : Math.max(b.zv || 0, b.hz || 0);
  if (b.hold === 'bunker') z = -13; if (b.hold === 'saucer') z = -9;
  if (b.hold === 'cannon') { const c = game.cannon; if (c.state !== 'load') return -999; const k = Math.min(1, c.t / 40); z = 30 * k + Math.sin(k * Math.PI) * 24; }
  if (b.mode === 'play' && b.y > 985 && b.x < 502) z -= Math.min(24, (b.y - 985) * 0.6);
  return z;
}
function gather(dt, alpha) {
  lightB.n = insB.n = partB.n = 0; S.balls.length = 0; S.nS = 0;
  // lamps glow up fast and cool down slowly, like bulbs
  const up = 1 - Math.exp(-dt / 0.03), dn = 1 - Math.exp(-dt / 0.09);
  for (const l of INSERTS) {
    let v = lampV.get(l.id) || 0; const t = blinkOn(lampState(l.id)) ? 1 : 0; v += (t - v) * (t > v ? up : dn); lampV.set(l.id, v); if (v < 0.01) continue;
    const c = C(l.color), hw = l.shape === 'arrow' ? l.h * 0.62 : l.shape === 'rect' ? Math.max(l.w, l.h) * 0.62 : l.w * 1.35;
    insB.data.set([l.x, l.y, hw, hw, c[0], c[1], c[2], v], insB.n++ * 8);
    addLight(l.x, l.y, 5, 74 + hw * 1.6, c, v * 1.9, 0); if (v > 0.25) addPart(0, l.x, l.y, 7, hw * 2.3, c, 1, 0, 0, v * 0.2);
  }
  for (const b of T.bumpers) { addLight(b.x, b.y, 27, 170 + b.flash * 190, [0.13, 1, 0.42], 0.75 * S.gi + b.flash * 5.5, 1); addPart(0, b.x, b.y, 34, 52 + b.flash * 46, [0.12, 1, 0.42], 1, 0, 0, 0.1 * S.gi + b.flash * 0.9); }
  for (const c of T.cmd) { const lit = blinkOn(lampState('cmd' + c.id)) ? 1 : 0; if (lit || c.flash > 0.03) addLight(c.ax - 8, (c.ay + c.by) / 2, 16, 120, [1, 0.12, 0.05], lit * 0.9 + c.flash * 4, 0); }
  T.slings.forEach((sl) => { const k = sl.kicker.kick; if (k > 0.05) addLight((sl.A[0] + sl.B[0] + sl.C[0]) / 3, (sl.A[1] + sl.B[1] + sl.C[1]) / 3, 14, 230, [1, 0.42, 0.12], k * 5, 1); });
  const cn = game.cannon; if (cn.state === 'aim' || cn.state === 'load') addLight(T.cannon.x, T.cannon.y, 40, 130, [1, 0.1, 0.04], 1.1 + Math.sin(time * 9) * 0.6, 1);
  const s = T.sentry; if (s.flash > 0.05) addLight(s.x + Math.cos(s.ang) * 52, s.y + Math.sin(s.ang) * 52, 34, 230, [1, 0.75, 0.3], s.flash * 6, 1);
  // explosions: light, shock ring, scorch
  S.boom.fill(0); S.nSh = 0; let nb = 0;
  for (const b of FX.booms) {
    const I = boomLight(b); if (I > 0.02) { addLight(b.x, b.y, 34, 260 + 120 * b.k, [1, 0.46, 0.14], I * (2.8 + 1.7 * b.k), 1); if (nb < 4) S.boom.set([b.x, b.y, 40, I * b.k * 1.5], nb++ * 4); }
    addPart(5, b.x, b.y, 0.4, 36 + 18 * b.k, [0, 0, 0], 1, b.t / b.life, b.x * 0.013, Math.min(1, b.t * 9) * (1 - b.t / b.life) * 0.95);
    if (b.t < 0.12) addPart(0, b.x, b.y, 16, (40 + 20 * b.k) * (0.7 + b.t * 3), [1, 0.82, 0.55], 1, 0, 0, 1.5 * (1 - b.t / 0.12));
    if (b.t < 0.9) for (let j = 0; j < 9; j++) { const h = Math.sin(b.x * 3.1 + b.y * 1.7 + j * 12.9) * 43758.5, q = h - Math.floor(h), life = 0.45 + 0.42 * q; if (b.t > life) continue; const u = b.t / life, a = j / 9 * 6.283 + q * 1.1, d = (26 + 62 * q) * b.k ** 0.6 * (1 - (1 - u) ** 3), s = (17 + 15 * q) * (0.55 + 0.75 * u) * (0.8 + 0.2 * b.k); addPart(1, b.x + Math.cos(a) * d, b.y + Math.sin(a) * d, 8 + 46 * u * (1 - q * 0.6), s, [1, 1, 1], 1, u, q, 1.15 * (1 - u * 0.4)); addPart(3, b.x + Math.cos(a) * d * 0.5, b.y + Math.sin(a) * d * 0.5, 10 + 30 * u, 1.5, [1, 0.6, 0.22], 1, 0, 0, 5 * (1 - u) ** 2, b.x + Math.cos(a) * d * 1.9, b.y + Math.sin(a) * d * 1.9, 14 + 52 * u * (1.3 - u)); }
    if (b.t < 1.1) { const u = b.t / 1.1; for (let j = 0; j < 8; j++) { const a = j * 0.785 + b.x, d = (34 + 74 * (1 - (1 - u) ** 2)) * b.k ** 0.5; addPart(2, b.x + Math.cos(a) * d, b.y + Math.sin(a) * d, 5 + 16 * u, 20 + 26 * u, [0.62, 0.5, 0.4], 0.24, u, (j * 0.37 + b.x) % 1, 1); } }
    if (b.t < 0.55) {
      const u = b.t / 0.55, e = 1 - (1 - u) * (1 - u), R = 14 + (70 + 38 * b.k) * e; addPart(4, b.x, b.y, 1.2, R, [1, 0.55, 0.2], 1, u, 0, 2 * (1 - u));
      if (S.nSh < 8) { const p = P(b.x, b.y, 6), i = S.nSh++ * 4; S.sh.set([p.x - rect.x, p.y - rect.y, R * p.s * 1.35, 13 * Math.min(2, b.k) * (1 - u) * (1 - u) * CAM.F / 2000], i); S.sw.set([0.66, Math.max(5, R * p.s * 0.2), 0, 0], i); }
    }
  }
  // balls: where they are now, and the lamps that throw their shadows
  S.lampsOf.fill(0);
  for (const b of balls) {
    const z = heightOf(b); if (z < -100 || S.balls.length >= 6) continue;
    const bx = b.gx === undefined ? b.x : mixP(b.gx, b.x, alpha), by = b.gy === undefined ? b.y : mixP(b.gy, b.y, alpha), bz = b.gz === undefined || b.gz < -100 ? z : mixP(b.gz, z, alpha), i = S.balls.length;
    S.balls.push({ b, x: bx, y: by, z: bz + BALL_R }); S.ballU.set([bx, by, bz + BALL_R, BALL_R], i * 4);
    const p = P(bx, by, bz + BALL_R); S.ballS.set([(p.x - rect.x) / rect.w, 1 - (p.y - rect.y) / rect.h, BALL_R * p.s / rect.h, rect.w / rect.h], i * 4);
    const best = [0, 0, 0], at = [-1, -1, -1];
    for (let j = 0; j < BULBS.length; j++) { const L = BULBS[j], d = Math.hypot(L[0] - bx, L[1] - by, L[2] - bz); if (d > L[3] * 0.8) continue; const w = L[4] * (1 - d / L[3]) ** 2 / (1 + d * d / (L[3] * L[3] * 0.07)); for (let q = 0; q < 3; q++) if (w > best[q]) { best.splice(q, 0, w); at.splice(q, 0, j); best.length = at.length = 3; break; } }
    const sum = best[0] + best[1] + best[2] + 0.05; for (let q = 0; q < 3; q++) if (at[q] >= 0) { const L = BULBS[at[q]]; S.lampsOf.set([L[0], L[1], L[2], best[q] / sum * 0.8], (i * 3 + q) * 4); }
  }
  // what balls see near them as solid shapes: flippers, reactors, each other
  const sph = (x, y, z, r, c, e) => { if (S.nS < 12) { S.sph.set([x, y, z, r], S.nS * 4); S.sphC.set([c[0], c[1], c[2], e], S.nS++ * 4); } };
  if (S.balls.length) {
    const near = (x, y, r) => S.balls.some(b => Math.hypot(b.x - x, b.y - y) < r);
    for (const b of T.bumpers) if (near(b.x, b.y, 170)) sph(b.x, b.y, 18, 22, [0.1, 0.75, 0.35], 0.4 + b.flash * 4);
    for (const f of FL) if (near(f.x, f.y, 150)) for (const t of [0.05, 0.4, 0.75]) sph(f.x + Math.cos(f.ang) * f.len * t, f.y + Math.sin(f.ang) * f.len * t, 7, f.r0 + (f.r1 - f.r0) * t, [0.62, 0.5, 0.42], 0.05);
    if (S.balls.length > 1) for (const b of S.balls) sph(b.x, b.y, b.z, BALL_R, [0.5, 0.5, 0.5], -1);
  }
  FL.forEach((f, i) => { const a = f.ga === undefined ? f.ang : lerp(f.ga, f.ang, alpha); f.va = a; S.flip.set([f.x, f.y, f.x + Math.cos(a) * f.len, f.y + Math.sin(a) * f.len], i * 4); });
  // particles of the game (07-render.js), drawn as fire instead of discs
  for (const f of FX.fire) {
    if (f.delay > 0) continue; const age = clamp(1 - f.life / f.max, 0, 1); if (f.sd === undefined) f.sd = Math.random();
    if (f.kind === 'smoke') addPart(2, f.x, f.y, f.z + 6, f.r * (1.5 + age * 2.2), [0.5, 0.46, 0.44], 0.42, age, f.sd, 1);
    else if (f.kind === 'ember') addPart(0, f.x, f.y, f.z, f.r * 1.9, [1, 0.42, 0.1], 1, 0, 0, (1 - age) * (2.2 + 1.6 * Math.sin(time * 34 + f.seed * 7)));
    else addPart(1, f.x, f.y, f.z + 4, f.r * (1.5 + age * 1.5), [1, 1, 1], 1, age, f.sd, 0.95);
  }
  for (const p of FX.parts) addPart(3, p.x - p.vx * 0.02, p.y - p.vy * 0.02, Math.max(0.5, p.z - p.vz * 0.02), 1.25, C(p.color), 1, 0, 0, Math.min(1, p.life / p.max * 1.6) * 3.4, p.x, p.y, p.z);
  for (const t of FX.tracers) { const k = t.life / 0.09; addPart(3, lerp(t.x0, t.x1, 1 - k), lerp(t.y0, t.y1, 1 - k), lerp(t.z0, t.z1, 1 - k), 2, [1, 0.8, 0.36], 1, 0, 0, k * 6, t.x1, t.y1, t.z1); }
  if (s.state === 'track' && s.lock > 0 && s.target) { const [mx, my] = sentryMuzzle(); addPart(3, mx, my, s.z + 5, 1.1, [1, 0.05, 0.03], 1, 0, 0, Math.min(1, s.lock / 25) * (3 + 2 * Math.sin(time * 54)), s.target.x, s.target.y, BALL_R); }
  if (cn.state === 'aim') { const G = T.cannon; for (let d = 56; d < 620; d += 15) { const o = (time * 60) % 15; addPart(3, G.x + Math.cos(G.ang) * (d + o), G.y + Math.sin(G.ang) * (d + o), 0.7, 1.2, [1, 0.07, 0.03], 1, 0, 0, 2.6 * (1 - d / 760), G.x + Math.cos(G.ang) * (d + o + 8), G.y + Math.sin(G.ang) * (d + o + 8), 0.7); } }
  for (const sh of T.shells) {
    const u = sh.t / sh.fall; addPart(6, sh.x, sh.y, 0.8, 38, [1, 0.12, 0.06], 1, u, 0, ((sh.t >> 2) % 2 === 0 || u > 0.7 ? 2.6 : 1.1)); addLight(sh.x, sh.y, 10, 100, [1, 0.12, 0.05], 0.4 + u, 0);
    if (u > 0.72) { const v = (u - 0.72) / 0.28, h = 520 * (1 - v); addPart(3, sh.x - h * 0.25, sh.y - h * 0.5, h + 70, 3.4, [1, 0.6, 0.22], 1, 0, 0, 5, sh.x - h * 0.2, sh.y - h * 0.4, h); addPart(0, sh.x - h * 0.2, sh.y - h * 0.4, h, 18, [1, 0.5, 0.15], 1, 0, 0, 3); addLight(sh.x, sh.y, Math.max(10, h * 0.5), 200, [1, 0.5, 0.18], v * 2.4, 1); }
  }
  if (s.flash > 0.05) addPart(0, s.x + Math.cos(s.ang) * 56, s.y + Math.sin(s.ang) * 56, s.z + 5, 30, [1, 0.75, 0.35], 1, 0, 0, s.flash * 4);
  for (const b of T.bumpers) if (b.flash > 0.08) addPart(4, b.x, b.y, 1.5, 30 + (1 - b.flash) * 44, [0.2, 1, 0.5], 1, 1 - b.flash, 0, b.flash * 2);
  for (const m of T.mines) if (m.live && m.t >= 0) { const armed = m.t >= 36, lit = armed ? (game.t >> 2) % 2 === 0 : (game.t >> 4) % 2 === 0; if (lit) { addLight(m.x, m.y, 9, armed ? 90 : 55, [1, 0.08, 0.04], armed ? 2 : 1, 0); addPart(0, m.x, m.y, 9, armed ? 20 : 12, [1, 0.1, 0.05], 1, 0, 0, 1.6); } }
  // ---- mood of the lamps: dark on tilt, breathing in the menu, storm in multiball ----
  const st = game.state; let gi = 1;
  if (st === 'attract' || st === 'over') gi = 0.72 + 0.2 * Math.sin(time * 1.1); else if (game.tilted) gi = 0.03;
  else if (game.mission && game.mission.def.name === 'BLACKOUT') gi = 0.16 + (Math.sin(time * 23) > 0.93 ? 0.4 : 0); else if (game.mb) gi = 0.62 + 0.3 * Math.sin(time * 7.5);
  S.gi += (gi - S.gi) * Math.min(1, dt * 9);
  let fr = 0, fg = 0, fb = 0; for (const f of FX.flashes) { const c = C(f.color); fr += c[0] * f.a; fg += c[1] * f.a; fb += c[2] * f.a; }
  S.flash[0] = Math.min(1.3, fr); S.flash[1] = Math.min(1.3, fg); S.flash[2] = Math.min(1.3, fb);
  const base = game.tilted ? [0.6, 0.02, 0.01, 0.35] : game.mb ? [1, 0.1 + 0.2 * Math.max(0, Math.sin(time * 7.5)), 0.03, 1.3] : [1, 0.36, 0.08, st === 'attract' || st === 'over' ? 0.8 + 0.35 * Math.sin(time * 1.7) : 0.7], fl = fr + fg + fb;
  for (let i = 0; i < 3; i++) S.led[i] = lerp(base[i], fl > 0.02 ? [fr, fg, fb][i] / Math.max(fr, fg, fb) : base[i], Math.min(1, fl * 1.6)); S.led[3] = base[3] + Math.min(3, fl * 2.6);
}

// ============================================================
// frame
// ============================================================
const MOOD = { key: [0.3, 0.36, 0.48], sky: [0.075, 0.08, 0.1] };
function common(z) {
  K.tex(0, 'uLS', tex.ls); K.tex(1, 'uLK', tex.lk); K.tex(2, 'uLD', tex.ld); K.tex(3, 'uLE', tex.le); K.tex(4, 'uRad', tex.rad); K.tex(5, 'uH', tex.h); K.tex(6, 'uNoi', tex.noise); K.tex(7, 'uBG', tex.bg || tex.blank); K.tex(8, 'uPF', tex.pf); K.tex(10, 'uDm', tex.dmd || tex.blank); K.f3('uRm', [0.8, 0.28, 1.6]);
  K.f3('uEye', [CAM.cx, CAM.cy, CAM.cz * z]); K.f3('uKeyD', KEYD); const g = 0.55 + 0.45 * Math.min(1, S.gi), F = S.flash;
  K.f3('uKeyC', [MOOD.key[0] * g, MOOD.key[1] * g, MOOD.key[2] * g]); K.f3('uSky', [MOOD.sky[0] * g + F[0] * 0.34, MOOD.sky[1] * g + F[1] * 0.34, MOOD.sky[2] * g + F[2] * 0.34]);
  K.f1('uGI', S.gi); K.f1('uT', time); K.f4('uLed', ...S.led); K.f1('uDmd', S.dmd); K.f1('uZ', z); K.i1('uNB', S.balls.length);
  if (K.cur.uB) gl.uniform4fv(K.cur.uB, S.ballU); if (K.cur.uBl) gl.uniform4fv(K.cur.uBl, S.lampsOf); if (K.cur.uF) gl.uniform4fv(K.cur.uF, S.flip); if (K.cur.uVP) gl.uniformMatrix4fv(K.cur.uVP, false, vp);
}
// what the display shows right now, for its reflections
function display(buf) { if (!on) return; gl.activeTexture(gl.TEXTURE0); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1); if (!tex.dmd) tex.dmd = K.mkTex(128, 32, gl.R8, gl.RED, gl.UNSIGNED_BYTE); const d = display.d || (display.d = new Uint8Array(4096)); for (let i = 0; i < 4096; i++) d[i] = [6, 90, 170, 255][buf[i]]; gl.bindTexture(gl.TEXTURE_2D, tex.dmd); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 128, 32, gl.RED, gl.UNSIGNED_BYTE, d); gl.pixelStorei(gl.UNPACK_ALIGNMENT, 4); }
const put = (m, w, e, push, heat) => { gl.uniformMatrix4fv(K.cur.uW, false, w || I4); K.f4('uE', e ? e[0] : 0, e ? e[1] : 0, e ? e[2] : 0, e ? e[3] : 0); K.f4('uPush', push ? push[0] : 0, push ? push[1] : 0, push ? push[2] : 0, 0); K.f1('uHeat', heat || 0); gl.bindVertexArray(m.va); gl.drawElements(gl.TRIANGLES, m.n, gl.UNSIGNED_INT, 0); };
function solids(z, alpha) {
  K.use(K.prog('solid', SOLID_VS, FS.solid)); common(z); put(M.fixed);
  for (const f of FL) put(M.flipper, f.side === 0 ? rotZ(f.x, f.y, 0, f.va) : rotZ(f.x, f.y, 0, f.va));
  for (const b of T.bumpers) put(M.bumper, rotZ(b.x, b.y, 0, 0), [0.16, 1, 0.5, 0.42 * S.gi + 0.12 + b.flash * 3.2], [0, 0, -9 * Math.min(1, b.flash * 1.3)]);
  for (const d of T.drops) { const h = d.down ? d.anim : 1; if (h > 0.02) put(M.drop, rotZ((d.ax + d.bx) / 2, d.ay, -21 * (1 - h), 0), [1, 0.9, 0.7, 0.12]); }
  for (const c of T.cmd) { const lit = blinkOn(lampState('cmd' + c.id)) ? 1 : 0; put(M.cmd, rotZ(c.ax + c.flash * 3, (c.ay + c.by) / 2, 0, 0), [1, 0.9, 0.8, lit * 2.6 + c.flash * 5 + 0.12]); }
  T.slings.forEach((sl, i) => { const k = sl.kicker.kick, dx = sl.C[0] - sl.A[0], dy = sl.C[1] - sl.A[1], L = Math.hypot(dx, dy), sg = i === 0 ? 1 : -1, nx = dy / L * sg, ny = -dx / L * sg; put(M.sling, [dx, dy, 0, 0, -dy / L, dx / L, 0, 0, 0, 0, 1, 0, sl.A[0] + nx * 4, sl.A[1] + ny * 4, 0, 1], null, [nx * k * 9, ny * k * 9, 0]); });
  const sp = T.spinner, sa = sp.ga === undefined ? sp.ang : lerp(sp.ga, sp.ang, alpha), sc = Math.cos(sa), ss = Math.sin(sa); put(M.spinner, [1, 0, 0, 0, 0, sc, ss, 0, 0, -ss, sc, 0, (sp.x0 + sp.x1) / 2, sp.y, 15, 1]);
  const pl = T.plunger, py = pl.gy === undefined ? pl.y : lerp(pl.gy, pl.y, alpha); put(M.knob, [1, 0, 0, 0, 0, 0, 1, 0, 0, -1, 0, 0, 524, py + 3, 10, 1]); put(M.coil, [1, 0, 0, 0, 0, Math.max(8, TH + 6 - py - 14), 0, 0, 0, 0, 1, 0, 524, py + 12, 10, 1]);
  const G = T.cannon, cn = game.cannon; put(M.cannon, rotZ(G.x, G.y, 29.5, G.ang, 1.12), null, null, cn.state === 'aim' ? 0.5 + 0.3 * Math.sin(time * 9) : 0);
  const s = T.sentry; if (s.state !== 'off' && s.out > 0.02) { const k = s.out * s.out * (3 - 2 * s.out), x = lerp(588, s.x, k); put(M.sentryArm, rotZ(x, s.y, s.z, 0)); put(s.state === 'dead' ? M.wreck : M.sentry, rotZ(x, s.y, s.z, s.ang), null, null, s.flash || 0); }
  for (const m of T.mines) if (m.live && m.t >= 0) put(M.mine, rotZ(m.x, m.y, 0, 0, Math.min(1, m.t / 10)), [1, 0.4, 0.3, (m.t >= 36 ? (game.t >> 2) % 2 === 0 : (game.t >> 4) % 2 === 0) ? 5 : 0.1]);
}
function ballsPass(z, steps) {
  if (!S.balls.length) return;
  K.use(K.prog('ball', SOLID_VS, FS.ball)); common(z); gl.uniform4fv(K.cur.uS, S.sph); gl.uniform4fv(K.cur.uSc, S.sphC); gl.uniform4fv(K.cur.uBoom, S.boom); K.i1('uSteps', steps); K.f3('uRm', [1.9, 1.5, 6.5]);
  for (const q of S.balls) {
    K.i1('uNS', S.nS); const v = Math.hypot(q.b.vx || 0, q.b.vy || 0);
    // a shutter's worth of blur when it really flies
    if (z > 0 && v > 1300 && q.b.mode === 'play') { gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); const k = Math.min(1, (v - 1300) / 2200); for (let i = 5; i > 0; i--) { K.f1('uFade', 0.2 * k * (1 - i / 7)); put(M.ball, rotZ(q.x - q.b.vx * 0.0028 * i, q.y - q.b.vy * 0.0028 * i, q.z, 0)); } gl.disable(gl.BLEND); gl.depthMask(true); }
    K.f1('uFade', 1); put(M.ball, rotZ(q.x, q.y, q.z, 0));
  }
}
function rampPass(z) {
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); K.use(K.prog('ramp', SOLID_VS, FS.ramp)); common(z);
  for (const r of ramps) { K.f4('uRun', r.run, r.on, 0.03 + 0.07 * S.gi, 0); put(r.m); }
  gl.depthMask(true); gl.disable(gl.BLEND);
}
function render(dt, alpha) {
  if (!on || !tex.pf || !rect) return;
  try {
    if (dirty || !tgt) targets(); time += dt;
    for (const r of ramps) { const v = lampV.get(r.lamp) || 0, att = game.state === 'attract' || game.state === 'over'; r.on += ((att ? 0.8 : game.mb ? 1.2 : v > 0.5 ? 1.3 : 0.04) - r.on) * Math.min(1, dt * 6); r.run = (r.run + dt * (game.mb ? 1.9 : 0.8)) % 64; }
    gather(dt, alpha); draw(alpha);
  } catch (e) { console.warn('WARHEAD: GPU picture stopped:', e.message); stop(e.message); }
}
function draw(alpha) {
  const q = LV[level], Z = tgt; gl.disable(gl.DEPTH_TEST); gl.blendEquation(gl.FUNC_ADD); gl.clearColor(0, 0, 0, 0);
  // lamp light of this frame
  K.bind(tex.ldf, DW, DH); gl.clear(gl.COLOR_BUFFER_BIT); gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); K.use(K.prog('lamp', FS.lampVS, FS.lamp)); K.tex(5, 'uH', tex.h); drawInst(lightB);
  // the lit playfield in small
  gl.disable(gl.BLEND); K.bind(tex.radf, DW, DH); K.use(K.prog('rad', FULL, FS.rad)); common(1); emptyDraw(3);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); K.use(K.prog('insr', FS.insRadVS, FS.ins)); K.tex(8, 'uIn', tex.ins); K.f1('uGain', 2.4); drawInst(insB); gl.disable(gl.BLEND);
  gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, tex.rad); gl.generateMipmap(gl.TEXTURE_2D);
  gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
  // mirror image for the clear coat
  if (Z.mir) { K.bind(Z.mirF, Z.mw, Z.mh); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); solids(-1, alpha); ballsPass(-1, 0); rampPass(-1); gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, Z.mir); gl.generateMipmap(gl.TEXTURE_2D); }
  // the picture
  K.bind(Z.ms || Z.sceneF, Z.w, Z.h); gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT); gl.disable(gl.DEPTH_TEST);
  K.use(K.prog('hall', FULL, FS.hall)); common(1); K.f4('uCam', CAM.F, CAM.OX, CAM.OY, 0); K.f4('uCa', rect.x, rect.y, rect.w, rect.h); K.f4('uFw', CAM.fy, CAM.fz, CAM.uy, CAM.uz); emptyDraw(3);
  gl.enable(gl.DEPTH_TEST); solids(1, alpha);
  K.use(K.prog('pf', FS.pfVS, FS.pf)); common(1); K.tex(9, 'uMir', Z.mir || tex.blank); K.f2('uPx', 1 / Z.w, 1 / Z.h); K.f1('uMk', 2.3); if (K.cur.uHole) gl.uniform4fv(K.cur.uHole, [T.bunker.x, T.bunker.y, 15, 0, T.saucer.x, T.saucer.y, 15, 0]); emptyDraw(4);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false); K.use(K.prog('ins', FS.insVS, FS.ins)); gl.uniformMatrix4fv(K.cur.uVP, false, vp); K.tex(8, 'uIn', tex.ins); K.f1('uGain', 2.6); drawInst(insB, false); gl.depthMask(true); gl.disable(gl.BLEND);
  ballsPass(1, q.st); rampPass(1);
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA); gl.depthMask(false);
  if (partB.n) { K.use(K.prog('part', FS.partVS, FS.part)); common(1); K.f4('uFw', CAM.fy, CAM.fz, CAM.uy, CAM.uz); K.f2('uRes', Z.w, Z.h); if (K.cur.uBs) gl.uniform4fv(K.cur.uBs, S.ballS); drawInst(partB); }
  K.use(K.prog('glass', FS.glassVS, FS.glass)); common(1); emptyDraw(4); gl.depthMask(true); gl.disable(gl.BLEND); gl.disable(gl.DEPTH_TEST);
  if (Z.ms) { gl.bindFramebuffer(gl.READ_FRAMEBUFFER, Z.ms); gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, Z.sceneF); gl.blitFramebuffer(0, 0, Z.w, Z.h, 0, 0, Z.w, Z.h, gl.COLOR_BUFFER_BIT, gl.NEAREST); }
  // bloom and grade: the programs every game shares
  const mp = Z.mip; K.use(K.prog('down', K.QUAD_VS, K.FS.down));
  for (let i = 0; i < mp.length; i++) { K.bind(mp[i].f, mp[i].w, mp[i].h); K.tex(0, 'uA', i ? mp[i - 1].t : Z.scene); K.f2('uT', 1 / (i ? mp[i - 1].w : Z.w), 1 / (i ? mp[i - 1].h : Z.h)); K.f2('uTh', i ? 0 : 0.9, 0.7); emptyDraw(3); }
  if (Z.st) { const m = mp[2]; K.use(K.prog('streak', K.QUAD_VS, K.FS.streak)); for (const [i, src, step] of [[0, m.t, 1.5], [1, Z.st[0].t, 7]]) { K.bind(Z.st[i].f, m.w, m.h); K.tex(0, 'uA', src); K.f2('uT', step / m.w, 0); K.f1('uTh', i ? 0 : 0.6); emptyDraw(3); } }
  gl.enable(gl.BLEND); gl.blendFunc(gl.ONE, gl.ONE); K.use(K.prog('up', K.QUAD_VS, K.FS.up));
  for (let i = mp.length - 1; i > 0; i--) { K.bind(mp[i - 1].f, mp[i - 1].w, mp[i - 1].h); K.tex(0, 'uA', mp[i].t); K.f2('uT', 1 / mp[i].w, 1 / mp[i].h); K.f1('uG', 0.82); emptyDraw(3); }
  gl.disable(gl.BLEND); K.bind(null, Z.w, Z.h); K.use(K.prog('final', K.QUAD_VS, K.FS.final)); K.tex(0, 'uA', Z.scene); K.tex(1, 'uB', mp.length ? mp[0].t : tex.blank); K.tex(3, 'uNoi', tex.noise);
  K.f2('uView', rect.w, rect.h); K.f1('uT', time); if (K.cur.uSh) gl.uniform4fv(K.cur.uSh, S.sh); if (K.cur.uSw) gl.uniform4fv(K.cur.uSw, S.sw); K.i1('uNs', S.nSh); K.i1('uNh', 0);
  K.f4('uG', 0.34, GLT.look.exposure, GLT.look.saturation, GLT.look.contrast); K.f3('uTint', [1, 1, 1]); K.f3('uLift', [0.004, 0.003, 0.006]); K.f4('uVg', 0.34, 0.03, 0.06, level < 2 ? 0.14 : 0); K.f4('uFl', 0, 0, 0, 0); K.tex(2, 'uC', Z.st ? Z.st[1].t : tex.blank); const sk = Z.st ? 0.34 : 0; K.f4('uSt', sk, sk * 0.66, sk * 0.42, 0); K.f3('uShd', [0.9, 0.98, 1.14]); K.f3('uHil', [1.05, 1, 0.94]); emptyDraw(3);
}
return { init, layout: layoutGL, aim, paint, display, render, snap, stop, bulbs: BULBS, look: { exposure: 1.34, saturation: 1.1, contrast: 0.2 }, tune: (ms) => { if (on) ladder(ms); }, skip: () => on && ladder.skip(), S, get on() { return on; }, get canvas() { return cv; }, get level() { return level; }, set level(n) { level = n; dirty = true; }, get gl() { return gl; }, onstop: null };
})();
