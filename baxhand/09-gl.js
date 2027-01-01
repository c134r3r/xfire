'use strict';
// ============================================================
// BAXHAND - the picture: a comic, drawn in three steps on the toolkit of shared/forge.js
//  1. the scene, in flat colours with one shadow tone and Ben-Day dots where light turns
//     into shadow. Beside the colour every pixel keeps normal, distance and group.
//  2. ink: a line wherever group, distance or normal jump. Thicker close by.
//  3. smoothing to the screen. A slanted panel can be laid over it (close-ups, VS, choice of player):
//     the same steps again for a smaller rectangle.
// Smoke, fire and dust are balls with ink around them, like in the funnies.
// ============================================================
const GLSL_COMMON = `
uniform vec3 uSun,uEye; uniform mat4 uView,uSM; uniform highp sampler2DShadow uShadow; uniform float uDot,uDark;
layout(location=0) out vec4 oC; layout(location=1) out vec4 oG;
float dots(float p){ vec2 f=fract(mat2(.7071,.7071,-.7071,.7071)*gl_FragCoord.xy/p)-.5; return length(f)*1.4142; }
float sunlit(vec3 p, vec3 n){ vec4 q=uSM*vec4(p+n*.045,1.); vec3 c=q.xyz*.5+.5; if(c.x<0.||c.y<0.||c.x>1.||c.y>1.) return 1.; c.z-=.0012; float s=0.; vec2 t=1./vec2(textureSize(uShadow,0)); for(int i=0;i<4;i++) s+=texture(uShadow,vec3(c.xy+(vec2(float(i&1),float(i>>1))-.5)*t*1.3,c.z)); return s*.25; }
const vec3 SHADE=vec3(.60,.47,.74), LIT=vec3(1.05,1.01,.94);
// one light tone, one shadow tone, dots between them
vec3 toon(vec3 a, vec3 n, float s, float soft){ float v=clamp((dot(n,uSun)+.12)/soft,0.,1.)*s, d=dots(uDot); float k=smoothstep(d-.16,d+.16,v*1.36-.16); return a*mix(mix(SHADE,vec3(.84,.54,.56),clamp(.15-n.z,0.,1.)*.75),LIT,k); }
void out_(vec3 c, vec3 n, vec3 p, float id){ oC=vec4(c*(1.-uDark),1.); vec3 m=mat3(uView)*n; oG=vec4(m.xy,-(uView*vec4(p,1.)).z,id); }
`;
const BODY_FS = `
in vec3 vP,vN,vR,vRN,vC; flat in float vM,vG; uniform vec3 uTint,uLook,uLidCol; uniform vec4 uLid; uniform float uId,uSoot,uIce,uTime; uniform sampler2D uSign;
void main(){
  vec3 n=normalize(vN), a=vC*uTint, e=normalize(uEye-vP); int m=int(vM+.5); float s=sunlit(vP,n), id=uId+mod(vG,380.);
  if(m==3){ a=texture(uSign,vC.xy).rgb; }
  if(m==5){ vec2 q=vec2(atan(vR.x,vR.y)*4.,vR.z*7.5); q.x+=floor(q.y)*.5; vec2 f=fract(q)-.5; a=mix(a,vec3(1.,.97,.9),step(length(f*vec2(.9,1.)),.25)); }
  if(m==6){ a=mix(a,vec3(.93,.25,.2),step(.5,fract(vR.z*9.))); }
  if(m==4||m==7){ oC=vec4(a*(1.-uDark*.6)*mix(1.,.3,uSoot),1.); oG=vec4(0.,0.,-(uView*vec4(vP,1.)).z,m==7?-1.:id); return; }
  a=mix(a,vec3(.12,.09,.1),uSoot*(m==2?0.:.86)); 
  vec3 c=toon(a,n,s,.5);
  if(m==2){                                                     // an eye: white, pupil, two lids
    vec3 d=normalize(vRN); float side=vC.r*2.-1.; c=vec3(1.,.985,.95)*mix(vec3(.72,.66,.86),vec3(1.),smoothstep(-.3,.15,dot(n,uSun)));
    vec3 l=normalize(vec3(uLook.x*.75,max(.62,uLook.y),uLook.z*.75)); vec3 x=normalize(cross(l,vec3(0.,0.,1.))), z=cross(x,l); vec2 q=vec2(dot(d,x),dot(d,z));
    if(uLid.w<.5){ if(dot(d,l)>.86) c=vec3(.13,.08,.11); if(length(q-vec2(-.17,.2))<.13&&dot(d,l)>.5) c=vec3(1.); }
    else if(uLid.w<1.5){ vec2 r=vec2(d.x,d.z); if(d.y>.25&&(abs(r.x-r.y)<.2||abs(r.x+r.y)<.2)&&length(r)<.75) c=vec3(.13,.08,.11); }
    else { float w=abs(length(vec2(d.x,d.z+.35))-.62); c=uLidCol*LIT; if(w<.13&&d.z>-.2) c=vec3(.13,.08,.11); }
    if(uLid.w<.5){ float t=d.z+d.x*side*uLid.y; if(t>1.-uLid.x*1.9||-d.z>1.-uLid.z*1.6){ c=toon(mix(uLidCol,vec3(.12,.09,.1),uSoot*.86),n,s,.5)*.93; id+=45.; } }
  }
  if(m==1){ vec3 h=normalize(uSun+e); c=mix(c,vec3(1.),smoothstep(.93,.95,dot(n,h))*.85*(1.-uSoot)); }
  float rim=1.-max(0.,dot(n,e)), edge=smoothstep(.60,.68,rim)*step(.05,dot(n,uSun))*s*(1.-uSoot); c=mix(c,min(vec3(1.),c*1.22+vec3(.20,.15,.05)),edge*.8);
  // frozen: blue all over, snow on whatever faces up, and a glint
  if(uIce>0.){ float l=dot(c,vec3(.3,.6,.1)); c=mix(c,mix(vec3(.30,.62,.80),vec3(.82,.97,1.),l*1.25),uIce*.8); c=mix(c,vec3(1.),uIce*smoothstep(.45,.6,n.z+.16*sin(vR.x*31.+vG)*sin(vR.y*27.+vR.z*23.))*.9); c=mix(c,vec3(1.),uIce*step(.9,dot(n,normalize(uSun+e)))*.8); }
  out_(c,n,vP,id);
}`;
const SHADERS = (H) => {
  const ATT = `layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec3 aC; layout(location=3) in vec2 aM; layout(location=4) in vec3 aB; uniform mat4 uPV;\n`, VAR = `out vec3 vP,vN,vR,vRN,vC; flat out float vM,vG;\n`;
  const SKIN = H + ATT + VAR + `uniform mat4 uB[${NB}]; void main(){ mat4 a=uB[int(aB.x+.5)], b=uB[int(aB.y+.5)]; vec4 p=mix(a*vec4(aP,1.),b*vec4(aP,1.),aB.z); vP=p.xyz; vN=mix(mat3(a)*aN,mat3(b)*aN,aB.z); vR=aP; vRN=aN; vC=aC; vM=aM.x; vG=aM.y; gl_Position=uPV*vec4(vP,1.); }`;
  const RIGID = H + ATT + VAR + `uniform mat4 uM; void main(){ vec4 p=uM*vec4(aP,1.); vP=p.xyz; vN=mat3(uM)*aN; vR=aP; vRN=aN; vC=aC; vM=aM.x; vG=aM.y; gl_Position=uPV*p; }`;
  // the crowd: iA place and direction, iB colour and own beat, iC what it does: cheer, boo, smokes, knocked over
  const CROWD = H + ATT + VAR + `layout(location=5) in vec4 iA; layout(location=6) in vec4 iB; layout(location=7) in vec4 iC; uniform float uTime; uniform vec2 uPiv; uniform float uWho;
  void main(){ int b=int(aB.x+.5); vec3 p=aP,n=aN; float ph=iB.w*6.283, t=uTime; 
    if(b==1||b==2){ float s=b==1?1.:-1., up=iC.x*(2.5+sin(t*11.+ph)*.35)+iC.y*(b==1?2.1+sin(t*17.+ph)*.5:.2)+(b==1?0.:.12*sin(t*1.3+ph)); vec3 o=vec3(uPiv.x*s,0.,uPiv.y); p-=o; float c=cos(up*s),q=sin(up*s); p.xz=vec2(c*p.x+q*p.z,-q*p.x+c*p.z); n.xz=vec2(c*n.x+q*n.z,-q*n.x+c*n.z); p+=o; }
    if(b>=3){ if(b==4&&iC.z<.5) p=vec3(0.,0.,.5); float a=sin(t*1.7+ph)*.12+iC.y*sin(t*13.+ph)*.1; p.xz=vec2(p.x+a*(p.z-.7),p.z); }
    p.z*=1.+.02*sin(t*2.4+ph); float hop=abs(sin(t*7.+ph))*iC.x*.3; p.z+=hop; if(iC.w>0.){ float a=iC.w*1.5,c=cos(a),q=sin(a); p.yz=vec2(c*p.y-q*p.z,q*p.y+c*p.z); n.yz=vec2(c*n.y-q*n.z,q*n.y+c*n.z); }
    float c=cos(iA.w),s=sin(iA.w); mat2 r=mat2(c,s,-s,c); p.xy=r*p.xy; n.xy=r*n.xy; vP=p+iA.xyz; vN=n; vR=aP; vRN=aN; vec3 col=aC; if(b==0||b==1||b==2) col*=iB.rgb; else if(col.r==col.g&&col.g==col.b&&col.r<.99&&col.r>.5) col=mix(iB.gbr,iB.rgb,.5)*.9; vC=col; vM=aM.x; vG=aM.y+float(gl_InstanceID%40)*14.+uWho; gl_Position=uPV*vec4(vP,1.); }`;
  const PUFF = H + `layout(location=0) in vec3 aP; layout(location=5) in vec4 iA; layout(location=6) in vec4 iB; uniform mat4 uPV; out vec3 vP,vN; flat out vec4 vC; flat out float vI;
  void main(){ float s=float(gl_InstanceID)*1.7+floor(iB.w*.5)*3.; float l=iA.w*(1.+.17*sin(aP.x*5.+s)*sin(aP.y*4.+s*1.3)*step(.12,iA.w)+.1*sin(aP.z*7.+s)); vN=aP; vP=iA.xyz+aP*l; vC=iB; vI=float(gl_InstanceID%250); gl_Position=uPV*vec4(vP,1.); }`;
  const LIT = H + GLSL_COMMON;
  const GROUND_VS = H + `layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; uniform mat4 uPV; out vec3 vP,vN; void main(){ vP=aP; vN=aN; gl_Position=uPV*vec4(aP,1.); }`;
  const GROUND = LIT + `in vec3 vP,vN; uniform sampler2D uN; uniform vec4 uHole[6],uGoo[6],uMark[4],uBall[4]; uniform vec3 uMarkC[4]; uniform vec4 uRink[2]; uniform float uTime;
  float seg(float d,float w,float a){ return 1.-smoothstep(w-a,w+a,abs(d)); }
  void main(){
    vec2 p=vP.xy; vec3 n=normalize(vN); float far=length(vP-uEye), aa=clamp(far*.0011,.006,.05); vec4 t1=texture(uN,p*.031), t2=texture(uN,p*.17); float ns=t2.g;
    float in_=step(abs(p.x),6.7)*step(abs(p.y),14.6+t1.g); vec2 w=vec2(6.75,14.4)+(t2.g-.5)*vec2(.7,.9); float court=smoothstep(.06,-.06,max(abs(p.x)-w.x,abs(p.y)-w.y));
    // sand: two tones and the ripples the wind draws
    vec3 sand=mix(vec3(1.,.79,.42),vec3(.98,.70,.34),step(.52,t1.g+(ns-.5)*.3)); float rip=sin(p.y*5.5+sin(p.x*.7+t1.g*9.)*1.9+t1.g*14.); sand=mix(sand,vec3(.90,.56,.27),smoothstep(.86,.95,rip)*smoothstep(.45,.6,t1.r+ns*.3)*(1.-smoothstep(30.,60.,far)));
    vec3 clay=mix(vec3(.93,.50,.25),vec3(.88,.44,.22),step(.5,fract(p.x*.5+.25)));                       // raked in strips
    float inl=step(abs(p.x),${COURT.W.toFixed(1)})*step(abs(p.y),${COURT.L.toFixed(1)}); clay=mix(clay,clay*vec3(1.06,.93,.86),inl); clay=mix(clay,vec3(.98,.66,.36),smoothstep(.60,.68,t2.g)*.55);
    vec3 a=mix(sand,clay,court); float s=sunlit(vP,vec3(0.,0.,1.));
    // small clouds pass over the desert, never over the court: there only the own shadow counts
    float cs=texture(uN,p*.0085+vec2(uTime*.0042,uTime*.0016)).g*.7+texture(uN,p*.024+vec2(uTime*.006,0.)).g*.3; s*=1.-.6*smoothstep(.56,.62,cs)*smoothstep(10.,19.,max(abs(p.x),abs(p.y)-7.));
    // chalk, worn where they run
    vec2 q=abs(p); float ln=0., W=${COURT.W.toFixed(1)}, L=${COURT.L.toFixed(1)}, S=${COURT.BOX.toFixed(1)}; ln=max(ln,seg(q.x-W,.055,aa)*step(q.y,L+.055)); ln=max(ln,seg(q.y-L,.07,aa)*step(q.x,W+.055)); ln=max(ln,seg(q.y-S,.05,aa)*step(q.x,W)); ln=max(ln,seg(p.x,.05,aa)*step(q.y,S)); ln=max(ln,seg(p.x,.05,aa)*step(abs(q.y-L+.15),.15));
    a=mix(a,vec3(1.,.97,.9),ln*smoothstep(.24,.34,t2.g+.12)*.95);
    vec3 c=toon(a,n,s,.35); float id=1.;
    for(int i=0;i<6;i++){ vec4 h=uHole[i]; if(h.z<=0.) continue; vec2 d=p-h.xy; float r=length(d)/h.z, an=atan(d.y,d.x), z=1.+.13*sin(an*5.+h.w)+.07*sin(an*11.+h.w*2.);
      if(r<z*1.75) c=mix(c,vec3(.30,.17,.17),(1.-smoothstep(z*.9,z*1.75,r+(dots(uDot)-.5)*.5))*.75); if(r<z){ id=2.; float in2=dot(normalize(d+1e-4),uSun.xy); c=r>z*.72?(in2>0.?vec3(.55,.28,.2):vec3(1.,.72,.42)):vec3(.24,.13,.16); if(r>z*.72) id=3.; } }
    for(int i=0;i<6;i++){ vec4 h=uGoo[i]; if(h.z<=0.) continue; vec2 d=p-h.xy; float an=atan(d.y,d.x), g=min(1.,h.w*9.)*min(1.,(7.-h.w)*1.5), z=(1.+.12*sin(an*3.+h.x*9.+uTime)+.1*sin(an*7.-uTime*.7))*g, r=length(d)/h.z; if(r<z){ id=4.; c=vec3(.52,.88,.25)*mix(SHADE,vec3(1.),s); if(length(d-vec2(-.35,.4)*h.z)<.2*h.z*g||length(d-vec2(.3,-.25)*h.z)<.1*h.z*g) c=vec3(.93,1.,.75); if(r>z*.86) c*=.72; } }
    // a half that is ice: spreads from the feet, scratches in it, a white rim
    for(int i=0;i<2;i++){ vec4 h=uRink[i]; if(h.z<=0.) continue; vec2 d=p-h.xy; float an=atan(d.y,d.x), w1=.35*sin(p.x*2.1+sin(p.y*1.3))+.25*sin(p.y*2.7+p.x), b=min(min(6.3+w1*.6-abs(p.x),h.w*p.y-.25+w1*.12),12.9+w1*.7-h.w*p.y), g=min(b,h.z*(1.+.06*sin(an*7.)+.04*sin(an*17.))-length(d));
      if(g>0.){ float r1=texture(uN,p*vec2(.021,.05)+.3).g, k=fract((p.x*.8+p.y*.55)*.16+r1*.25); vec3 ice=mix(vec3(.55,.85,.95),vec3(.70,.93,.99),step(.5,texture(uN,p*.045).g)); ice=mix(ice,vec3(.95,1.,1.),step(k,.12)+step(abs(k-.2),.018));
        float sc=texture(uN,vec2(p.x*.9+p.y*.35,p.y*.05-p.x*.03)).g; ice=mix(ice,vec3(.40,.72,.86),smoothstep(.68,.72,sc)*.7); ice=mix(ice,vec3(1.),ln*.5); c=ice*mix(vec3(.62,.70,.86),vec3(1.),s); id=5.+float(i); if(g<.2) c=mix(c,vec3(1.),.85); } }
    // where the ball comes down
    for(int i=0;i<4;i++){ vec4 h=uMark[i]; if(h.z<=0.) continue; vec2 d=p-h.xy; float r=length(d), a1=atan(d.y,d.x)+uTime*1.5; float ring=seg(r-h.z,.05+aa,aa), star=step(r,.34*(.72+.28*cos(a1*5.))); c=mix(c,uMarkC[i],max(ring,star*.95)); if(seg(r-h.z,.105+aa,aa)>.5&&ring<.3) c=vec3(.13,.08,.11); }
    for(int i=0;i<4;i++){ vec4 h=uBall[i]; if(h.z<=0.) continue; float r=length((p-h.xy)*vec2(1.,1.15)); c=mix(c,vec3(.16,.08,.14),(1.-smoothstep(h.z-aa,h.z+aa,r))*h.w); }
    c=mix(c,vec3(1.,.84,.62),smoothstep(45.,110.,far)*.75); out_(c,n,vP,id);
  }`;
  const PUFF_FS = LIT + `in vec3 vP,vN; flat in vec4 vC; flat in float vI; void main(){ vec3 n=normalize(vN); float g=mod(vC.w,2.); vec3 c=g>.5?vC.rgb*(1.-uDark*.5):toon(vC.rgb,n,1.,.8)*(1.-uDark); vec3 e=normalize(uEye-vP); if(g>.5) c=mix(c,min(vec3(1.),c*1.1+vec3(.25,.3,.12)),step(.8,dot(n,e))); oC=vec4(c,1.); oG=vec4((mat3(uView)*n).xy,-(uView*vec4(vP,1.)).z,1400.+vI); }`;
  // the sky, or the coloured background of a panel
  const SKY = LIT + `in vec2 v; uniform vec3 uR,uU,uF,uPanel; uniform float uMode,uTime; uniform sampler2D uN;
  float ridge(float a,float s,float k){ float x=a*s+k*7.; float i=floor(x), f=fract(x); float h1=fract(sin(i*91.7+k)*437.5), h2=fract(sin((i+1.)*91.7+k)*437.5); float h=mix(h1,h2,smoothstep(.42,.58,f)); return h; }
  void main(){ vec2 p=v*2.-1.; vec3 c;
    if(uMode>.5){ float a=atan(p.y+.25,p.x*1.1), r=length(p-vec2(0.,-.25)); c=uPanel; float ray=step(.5,fract(a*2.8648+uTime*.06)); c=mix(c,c*1.13+.05,ray); float d=dots(uDot*2.1); c=mix(c,c*.72,step(d,.95-(p.y*.5+.5)*1.35)); oC=vec4(c,1.); oG=vec4(0.,0.,300.,-2.); return; }
    vec3 d=normalize(uF+uR*p.x+uU*p.y); float az=atan(d.x,d.y), el=d.z/length(d.xy); float q=dots(uDot*1.7);
    vec3 top=vec3(.10,.62,.74), mid=vec3(.42,.83,.80), low=vec3(1.,.90,.63); float g=el*2.4; c=mix(low,mid,step(q*.5+.02,g*1.5-.1)); c=mix(c,top,step(q*.6+.1,g*.8-.25));
    vec2 su=vec2(az+.42,el-.23); float sr=length(su), sa=atan(su.y,su.x); if(sr>.105) c=mix(c,vec3(1.,.96,.76),step(.5,fract(sa*2.546+uTime*.012))*step(sr,.34+.05*sin(sa*8.))*.55); if(sr<.105) c=vec3(1.,.93,.52); if(abs(sr-.105)<.0035) c=vec3(.95,.55,.25);
    vec2 cp=vec2(az*2.2+uTime*.004,el*5.5); float cl=texture(uN,cp*vec2(.13,.3)+.2).g*.65+texture(uN,cp*vec2(.4,.8)).g*.35, band=smoothstep(.12,.2,el)*smoothstep(.62,.4,el); float cv=cl*band; if(cv>.545) c=mix(vec3(1.),vec3(.80,.90,.93),step(cv,.565+q*.03)); else if(cv>.535) c=vec3(.13,.30,.38);
    // tables of rock, a dead refinery between them
    float h3=.035+.10*ridge(az,3.1,1.)*smoothstep(-.2,.3,ridge(az,1.3,4.)), h2=.02+.085*ridge(az,4.3,2.), h1=.012+.03*ridge(az,2.2,3.)+.008*sin(az*31.);
    float px=.0016; vec3 ink=vec3(.24,.12,.22); if(el<h3){ c=mix(vec3(.80,.46,.62),vec3(.95,.62,.60),step(.5,fract(el*38.+.1*sin(az*20.)))); if(el>h3-px*1.6) c=ink*1.7; }
    float tx=fract(az*5.3), ti=floor(az*5.3), th=fract(sin(ti*17.3)*91.); float tw=th>.62?.03+.10*th:0.; if(abs(tx-.5)<.045*(1.2-el*4.)&&el<tw){ c=ink*1.4; } if(th>.8&&length(vec2((tx-.5)/5.3,el-tw))<.012) c=ink*1.4;
    if(el<h2){ c=mix(vec3(.93,.52,.34),vec3(.99,.65,.38),step(.5,fract(el*55.+.12*sin(az*27.)))); if(el>h2-px*2.) c=ink; } if(el<h1){ c=vec3(1.,.80,.47); if(el>h1-px*1.8) c=ink*1.6; }
    oC=vec4(c*(1.-uDark),1.); oG=vec4(0.,0.,300.,-2.); }`;
  const QUAD = H + `out vec2 v; void main(){ v=vec2((gl_VertexID<<1)&2,gl_VertexID&2); gl_Position=vec4(v*2.-1.,0.,1.); }`;
  const INKFS = H + `in vec2 v; out vec4 o; uniform sampler2D uC,uG; uniform vec2 uPx,uOff,uScale; uniform float uW,uFlash,uCorner; uniform sampler2D uN;
  void main(){ vec2 uv=uOff+v*uScale; vec4 g=texture(uG,uv); float e=0., nd=g.z; vec2 lo=uOff+uPx, hi=uOff+uScale-uPx;
    float w=uW*mix(1.45,.78,smoothstep(8.,52.,g.z));
    if(g.w>-1.5||g.w<-1.5){ for(int i=0;i<8;i++){ float a=float(i)*.7854; vec4 h=texture(uG,clamp(uv+vec2(cos(a),sin(a))*uPx*w,lo,hi)); if(h.w==-1.||g.w==-1.) continue; nd=min(nd,h.z); float d=abs(h.z-g.z), k=0.;
        if(abs(h.w-g.w)>.25) k=1.; else if(g.w>-1.5){ bool gr=g.w<1.5; k=smoothstep(gr?.10:.03,gr?.16:.05,d/min(h.z,g.z)); if(!gr){ vec3 a1=vec3(g.xy,sqrt(max(0.,1.-dot(g.xy,g.xy)))), b1=vec3(h.xy,sqrt(max(0.,1.-dot(h.xy,h.xy)))); k=max(k,1.-smoothstep(.35,.62,dot(a1,b1))); } } e+=k; } }
    e=clamp(e*.42,0.,1.)*mix(1.,.42,smoothstep(38.,95.,nd));
    // the colour plates never sit quite where the ink does
    vec2 m=uPx*vec2(.9,-.6)*step(2.,uW*1.6); vec3 c=vec3(texture(uC,clamp(uv+m,lo,hi)).r,texture(uC,uv).g,texture(uC,clamp(uv-m,lo,hi)).b); float pap=texture(uN,gl_FragCoord.xy/vec2(311.,287.)).a; c*=.975+.03*pap; if(uCorner>0.){ vec2 k=(v-.5)*vec2(1.5,1.25); float h=dot(k,k)-.50, pd=max(4.,uW*3.4); vec2 df=fract(mat2(.7071,.7071,-.7071,.7071)*gl_FragCoord.xy/pd)-.5; if(h>0.) c*=mix(vec3(1.),vec3(.70,.56,.74),uCorner*(1.-smoothstep(-.16,.16,length(df)*1.4142-h*1.5))); } c=mix(c,vec3(1.,.97,.86),uFlash);
    o=vec4(mix(c,vec3(.125,.075,.11),e),dot(c,vec3(.3,.6,.1))*(1.-e)); }`;
  // to the screen: smooths the steps; uPoly cuts a slanted panel out, with paper and ink around it
  const FINAL = H + `in vec2 v; out vec4 o; uniform sampler2D uC; uniform vec2 uPx,uOff,uScale,uRect; uniform vec4 uPoly; uniform float uEdge;
  void main(){ vec2 uv=uOff+v*uScale; float M=texture(uC,uv).a, a=texture(uC,uv+uPx*vec2(-.5,-.5)).a, b=texture(uC,uv+uPx*vec2(.5,-.5)).a, c=texture(uC,uv+uPx*vec2(-.5,.5)).a, d=texture(uC,uv+uPx*vec2(.5,.5)).a; vec2 g=vec2(-((a+b)-(c+d)),(a+c)-(b+d)); float r=max((a+b+c+d)*.03,.008); g=clamp(g/(min(abs(g.x),abs(g.y))+r),-6.,6.)*uPx;
    vec3 A=.5*(texture(uC,uv+g*(-.1667)).rgb+texture(uC,uv+g*.1667).rgb), Bb=A*.5+.25*(texture(uC,uv-g*.5).rgb+texture(uC,uv+g*.5).rgb); float lb=dot(Bb,vec3(.3,.6,.1)), lo=min(M,min(min(a,b),min(c,d))), hi=max(M,max(max(a,b),max(c,d))); vec3 col=hi-lo<.06?texture(uC,uv).rgb:(lb<lo-.02||lb>hi+.02?A:Bb); float al=1.;
    if(uEdge>0.){ vec2 q=v*uRect; float x0=mix(uPoly.x,uPoly.y,v.y)*uRect.x, x1=mix(uPoly.z,uPoly.w,v.y)*uRect.x, dd=min(min(q.x-x0,x1-q.x),min(q.y,uRect.y-q.y)); if(dd<0.) discard; if(dd<uEdge*1.6) col=vec3(1.,.965,.88); if(dd<uEdge*.55||(dd>uEdge*1.6&&dd<uEdge*2.15)) col=vec3(.125,.075,.11); }
    o=vec4(col,al); }`;
  const DEPTH = H + `void main(){}`;
  return { skin: [SKIN, LIT + BODY_FS], rigid: [RIGID, LIT + BODY_FS], crowd: [CROWD, LIT + BODY_FS], puff: [PUFF, PUFF_FS], ground: [GROUND_VS, GROUND], sky: [QUAD, SKY], ink: [QUAD, INKFS], final: [QUAD, FINAL],
    dskin: [H + ATT + `uniform mat4 uB[${NB}]; void main(){ gl_Position=uPV*mix(uB[int(aB.x+.5)]*vec4(aP,1.),uB[int(aB.y+.5)]*vec4(aP,1.),aB.z); }`, DEPTH], drigid: [H + ATT + `uniform mat4 uM; void main(){ gl_Position=uPV*uM*vec4(aP,1.); }`, DEPTH] };
};

const View = {
  on: false, why: '', gl: null, t: 0, LV: [{ px: 2.6e6, sh: 2048 }, { px: 1.5e6, sh: 1536 }, { px: 0.85e6, sh: 1024 }], level: 0, actors: {}, puffs: [], shake: 0, flash: 0, calm: matchMedia('(prefers-reduced-motion: reduce)').matches, MAXP: 420,
  init(cv) {
    // "Effects: off" is one setting for all games. Without WebGL there is no BAXHAND, so here it means the
    // lowest quality and stays there; ?forge= in the address still decides for itself
    const off = !/[?&]forge=/.test(location.search) && Forge.setting() === 'off';
    if (!off && !Forge.supported()) { this.why = 'This browser shows no 3D graphics (' + Forge.why + ').'; return false; }
    const gl = this.gl = cv.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' }); if (!gl) { this.why = 'This browser shows no 3D graphics (no WebGL 2).'; return false; }
    if (!gl.getExtension('EXT_color_buffer_float')) gl.getExtension('EXT_color_buffer_half_float');
    const K = this.K = Forge.kit(gl), src = this.src = SHADERS(K.HEAD); for (const k in src) K.prewarm('bh-' + k, src[k][0], src[k][1]);
    this.fixed = /[?&]flevel=(\d)/.exec(location.search); this.level = this.fixed ? Math.min(2, +this.fixed[1]) : off ? 2 : clamp(store.get('level', 0), 0, 2);
    cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.on = false; this.why = 'The graphics card dropped the picture. Reload the page.'; if (this.onstop) this.onstop(); });
    this.tune = Forge.ladder(this.LV.length, () => this.level, (l) => { if (this.fixed || off) return; this.level = l; store.set('level', l); this.size(); this.shadowMap(); }, () => {});
    this.cv = cv; this.noise = K.noise(); this.build(); this.size(); this.shadowMap(); this.on = true; return true;
  },
  prog(k) { return this.K.prog('bh-' + k, this.src[k][0], this.src[k][1]); },

  // ---------- geometry ----------
  mesh(m) {
    const gl = this.gl, vao = gl.createVertexArray(), vb = gl.createBuffer(), ib = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, m.v, gl.STATIC_DRAW);
    [[0, 3, 0], [1, 3, 3], [2, 3, 6], [3, 2, 9], [4, 3, 11]].forEach(([l, n, o]) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, VF * 4, o * 4); }); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.i, gl.STATIC_DRAW); gl.bindVertexArray(null); return { vao, n: m.n };
  },
  instances(mesh, parts, n, use) { const gl = this.gl; gl.bindVertexArray(mesh.vao); const bufs = parts.map((data, i) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data || n * 16, use[i]); gl.enableVertexAttribArray(5 + i); gl.vertexAttribPointer(5 + i, 4, gl.FLOAT, false, 16, 0); gl.vertexAttribDivisor(5 + i, 1); return b; }); gl.bindVertexArray(null); return bufs; },
  build() {
    const gl = this.gl, A = this.atlas = atlas(), t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, A.canvas); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); this.signTex = t;
    this.body = {}; this.rack = {}; for (const w of ORDER) { const g = new Geo(); MODEL[w].build(g); this.body[w] = this.mesh(g.done()); const r = new Geo(); RACKET[w].build(r, A); this.rack[w] = this.mesh(r.done()); }
    this.scene = this.mesh(scenery(A)); this.ump = this.mesh(umpire()); this.crate = {}; for (const k in KINDS) if (KINDS[k].weight) this.crate[k] = this.mesh(crateMesh(A, k)); this.chute = this.mesh(chuteMesh()); this.iceM = this.mesh(iceMesh()); this.bin = this.mesh(binMesh()); this.heap = this.mesh(heapMesh()); this.trash = {}; for (const k in TRASH) this.trash[k] = this.mesh(trashMesh(k)); this.ballM = {}; for (const k in BALLS) this.ballM[k] = this.mesh(ballMesh(k));
    // ground: flat where the game is, dunes around it
    const V = [], I = [], N = 84, f = (i) => { const u = i / N * 2 - 1; return u * 26 + u ** 5 * 120; }, H = (x, y) => { const d = smooth(17, 46, Math.max(Math.abs(x), Math.abs(y - 3))); return d * (Math.sin(x * 0.09 + y * 0.05) * 1.6 + Math.sin(y * 0.11 - x * 0.03 + 2) * 1.5 + 1.2) + smooth(60, 140, Math.hypot(x, y)) * 3; };
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) { const x = f(i), y = f(j) + 3, h = H(x, y), n = norm([H(x - 0.5, y) - H(x + 0.5, y), H(x, y - 0.5) - H(x, y + 0.5), 1]); V.push(x, y, h, ...n, 0, 0, 0, 0, 0, 0, 0, 0); if (i < N && j < N) { const o = j * (N + 1) + i; I.push(o, o + 1, o + N + 2, o, o + N + 2, o + N + 1); } } this.land = this.mesh({ v: new Float32Array(V), i: new Uint32Array(I), n: I.length });
    // the crowd, sorted into its four bodies
    const r = mulberry(5), all = seats(r); this.crowd = [0, 1, 2, 3].map((k) => { const s = all.filter((_, i) => (i * 7 + (i >> 3)) % 4 === k), a = new Float32Array(s.flat()), b = new Float32Array(s.flatMap(() => [...hex3(pick(CLOTH, r)), r()])), c = new Float32Array(s.length * 4); s.forEach((_, i) => { c[i * 4 + 2] = r() < 0.45 ? 1 : 0; }); const m = this.mesh(folk(k)); return { m, s, c, n: s.length, piv: [[0.24, 0.78], [0.34, 0.8], [0.19, 0.86], [0.29, 0.68]][k], buf: this.instances(m, [a, b, c], s.length, [gl.STATIC_DRAW, gl.STATIC_DRAW, gl.DYNAMIC_DRAW])[2] }; });
    const pg = new Geo(); pg.ball([0, 0, 0], 1, '#ffffff', { seg: 18, rows: 11 }); this.puff = this.mesh(pg.done()); this.puffA = new Float32Array(this.MAXP * 4); this.puffB = new Float32Array(this.MAXP * 4); this.puffBuf = this.instances(this.puff, [null, null], this.MAXP, [gl.DYNAMIC_DRAW, gl.DYNAMIC_DRAW]);
  },

  // ---------- targets ----------
  size() {
    const gl = this.gl, K = this.K, cap = Forge.testPx ? Forge.testPx * 1e6 : this.LV[this.level].px, d = Math.min((devicePixelRatio || 1) * (this.level ? 1 : 1.25), Math.sqrt(cap / (innerWidth * innerHeight))), w = Math.max(16, Math.round(innerWidth * d)), h = Math.max(16, Math.round(innerHeight * d)), dp = Math.min(devicePixelRatio || 1, Math.max(d, 1)); this.cv.width = Math.round(innerWidth * dp); this.cv.height = Math.round(innerHeight * dp);
    if (this.T) { for (const t of [this.T.c, this.T.g, this.T.i]) gl.deleteTexture(t); gl.deleteRenderbuffer(this.T.z); gl.deleteFramebuffer(this.T.f); gl.deleteFramebuffer(this.T.fi); }
    const T = this.T = { w, h }; T.c = K.mkTex(w, h, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE); T.g = K.mkTex(w, h, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, gl.NEAREST); T.i = K.mkTex(w, h, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE); T.f = K.fbo(T.c, T.g); T.z = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, T.z); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, T.z); T.fi = K.fbo(T.i);
  },
  shadowMap() {
    const gl = this.gl, S = Math.round(this.LV[this.level].sh * (Forge.testPx ? 0.5 : 1)); if (this.sm) { gl.deleteTexture(this.sm.t); gl.deleteFramebuffer(this.sm.f); }
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, S, S, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null); for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]) gl.texParameteri(gl.TEXTURE_2D, a, b);
    const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t, 0); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE); this.sm = { t, f, S };
  },
  sun: norm([-0.5, -0.42, 0.95]),

  // ---------- particles: balls that grow, fly and shrink away ----------
  spawn(p, v, r, life, col, { grow = 0, glow = 0, g = 0, drag = 2, to = null, smoke = false } = {}) { if (this.puffs.length >= this.MAXP) this.puffs.shift(); this.puffs.push({ p: p.slice(), v, r, life, t: 0, col: typeof col === 'string' ? hex3(col) : col, to: to && hex3(to), smoke, grow, glow, g, drag, s: Math.floor(Math.random() * 40) * 2 }); },
  burst(n, p, dir, spread, sp, r, life, cols, o) { for (let i = 0; i < n; i++) this.spawn(p, [dir[0] * sp + (Math.random() - 0.5) * spread, dir[1] * sp + (Math.random() - 0.5) * spread, dir[2] * sp + Math.random() * spread * 0.5], r * rand(0.6, 1.3), life * rand(0.7, 1.3), Array.isArray(cols) ? pick(cols) : cols, o); },
  stepPuffs(dt) {
    let n = 0; const cold = Game.chill > 0; for (const q of this.puffs) { if (q.smoke && cold) { this.puffs[n++] = q; continue; } q.t += dt; if (q.t >= q.life) continue; const f = Math.exp(-q.drag * dt); q.v[0] *= f; q.v[1] *= f; q.v[2] = q.v[2] * f - q.g * dt; for (let k = 0; k < 3; k++) q.p[k] += q.v[k] * dt; if (q.p[2] < 0.03) { q.p[2] = 0.03; q.v[2] *= -0.35; q.v[0] *= 0.6; q.v[1] *= 0.6; } this.puffs[n++] = q; } this.puffs.length = n;
    this.puffs.forEach((q, i) => { const u = q.t / q.life, r = q.r * (1 + q.grow * easeOut(u)) * Math.min(1, u * 9 + 0.3) * (1 - smooth(0.55, 1, u)), c = q.to ? mix3(q.col, q.to, smooth(0.15, 0.6, u)) : q.col; this.puffA.set([q.p[0], q.p[1], q.p[2], Math.max(0.001, r)], i * 4); this.puffB.set([c[0], c[1], c[2], q.s + (q.glow && u < q.glow ? 1 : 0)], i * 4); });
    if (n) { const gl = this.gl; gl.bindBuffer(gl.ARRAY_BUFFER, this.puffBuf[0]); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.puffA, 0, n * 4); gl.bindBuffer(gl.ARRAY_BUFFER, this.puffBuf[1]); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.puffB, 0, n * 4); }
  },

  // ---------- drawing ----------
  common(q, PV) { const K = this.K; K.use(q); if (K.cur.uPV) this.gl.uniformMatrix4fv(K.cur.uPV, false, PV); },
  light(cam) { const K = this.K, gl = this.gl; K.f3('uSun', this.sun); K.f3('uEye', cam.eye); if (K.cur.uView) gl.uniformMatrix4fv(K.cur.uView, false, cam.V); if (K.cur.uSM) gl.uniformMatrix4fv(K.cur.uSM, false, this.SPV); K.tex(0, 'uShadow', this.sm.t); K.f1('uDot', Math.max(2.6, 5.2 * this.T.h / 1080)); K.f1('uDark', cam.dark || 0); K.f1('uTime', this.t % 3600); K.tex(2, 'uSign', this.signTex); K.tex(1, 'uN', this.noise); },
  draw(m) { const gl = this.gl; gl.bindVertexArray(m.vao); gl.drawElements(gl.TRIANGLES, m.n, gl.UNSIGNED_INT, 0); },
  mat(m) { this.gl.uniformMatrix4fv(this.K.cur.uM, false, m); },
  eachRacket(list, fn) { for (const a of list) { fn(a, this.rack[a.who], a.rig.racket[0], 0); if (a.who === 'twins') fn(a, this.rack[a.who], a.rig.racket[1], 1); } },
  // what the balls look like now: squashed along their way
  ballMat(b) { const s = R_BALL * (b.kind === 'bomb' ? 1.25 + 0.12 * Math.sin(b.fuse * (b.fuse < 1.5 ? 40 : 14)) : 1.15), sp = len(b.v), k = b.dead ? 1 : 1 + clamp(sp - 12, 0, 22) * 0.022, d = sp > 1 ? norm(b.v) : [0, 1, 0]; if (b.kind === 'bomb' || b.held) return frame4([s, 0, 0], [0, s, 0], [0, 0, s], b.p); const m = along(b.p, add(b.p, d), [0, 0, 1]), a = b.age * 9, r = rot4(0, a, 0), z = mul4(frame4([m[0] * s / Math.sqrt(k), m[1] * s / Math.sqrt(k), m[2] * s / Math.sqrt(k)], [m[4] * s / Math.sqrt(k), m[5] * s / Math.sqrt(k), m[6] * s / Math.sqrt(k)], [m[8] * s * k, m[9] * s * k, m[10] * s * k], b.p), r); return z; },
  shadows(list, props) {
    const gl = this.gl, K = this.K, S = this.sm.S, V = lookMat(add([0, 3, 0], this.sun, 40), [0, 3, 0]), P = new Float32Array([1 / 19, 0, 0, 0, 0, 1 / 19, 0, 0, 0, 0, -1 / 40, 0, 0, 0, -1, 1]); this.SPV = mul4(P, V);
    K.bind(this.sm.f, S, S); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LEQUAL); gl.disable(gl.CULL_FACE); gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 3);
    this.common(this.prog('drigid'), this.SPV); this.mat(IDENT); this.draw(this.scene); this.mat(this.umpAt); this.draw(this.ump); this.eachRacket(list, (a, m, x) => { this.mat(x); this.draw(m); }); for (const [m, x] of props) { this.mat(x); this.draw(m); }
    this.common(this.prog('dskin'), this.SPV); for (const a of list) { gl.uniformMatrix4fv(K.cur.uB, false, a.rig.out); this.draw(this.body[a.who]); } gl.disable(gl.POLYGON_OFFSET_FILL);
  },
  // one picture into the rectangle r (pixels of the target); cam: eye, at, fov; world: false draws figures on a coloured ground only
  scenePass(r, cam, list, props, world, panel) {
    const gl = this.gl, K = this.K, T = this.T, asp = r.w / r.h, fov = cam.fov * DEG; cam.V = lookMat(cam.eye, cam.at); const PV = mul4(perspMat(fov, asp, 0.3, 400), cam.V); if (!panel) this.PV = PV;
    gl.bindFramebuffer(gl.FRAMEBUFFER, T.f); gl.viewport(r.x, r.y, r.w, r.h); gl.enable(gl.SCISSOR_TEST); gl.scissor(r.x, r.y, r.w, r.h); gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    const f = norm(sub(cam.at, cam.eye)), rt = norm(cross(f, [0, 0, 1])), up = cross(rt, f), th = Math.tan(fov / 2); K.use(this.prog('sky')); this.light(cam); K.f3('uF', f); K.f3('uR', rt.map((v) => v * th * asp)); K.f3('uU', up.map((v) => v * th)); K.f1('uMode', world ? 0 : 1); K.f3('uPanel', cam.color || [1, 0.8, 0.3]); K.tri();
    gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
    if (world) {
      this.common(this.prog('ground'), PV); this.light(cam); this.floor(); this.draw(this.land);
      this.common(this.prog('crowd'), PV); this.light(cam); K.f3('uTint', [1, 1, 1]); K.f1('uTime', this.crowdT % 3600); K.f1('uIce', this.frost); this.crowd.forEach((c, i) => { K.f2('uPiv', c.piv[0], c.piv[1]); K.f1('uWho', i * 3); K.f1('uId', 700); gl.bindVertexArray(c.m.vao); gl.drawElementsInstanced(gl.TRIANGLES, c.m.n, gl.UNSIGNED_INT, 0, c.n); });
    }
    this.common(this.prog('rigid'), PV); this.light(cam); K.f3('uTint', [1, 1, 1]); K.f1('uSoot', 0); K.f1('uIce', 0);
    if (world) { K.f1('uId', 300); this.mat(IDENT); this.draw(this.scene); K.f1('uId', 260); this.mat(this.umpAt); this.draw(this.ump); props.forEach(([m, x], i) => { K.f1('uId', 100 + i * 20); this.mat(x); this.draw(m); }); }
    this.eachRacket(list, (a, m, x, i) => { K.f1('uId', 20 + a.P.id * 40 + i * 20); K.f1('uSoot', a.P.soot * 0.8); K.f1('uIce', a.cold); this.mat(x); this.draw(m); });
    this.common(this.prog('skin'), PV); this.light(cam); K.f3('uTint', [1, 1, 1]);
    for (const a of list) { const M = a.rig.M; gl.uniformMatrix4fv(K.cur.uB, false, a.rig.out); K.f1('uId', 1660 + a.P.id * 95); K.f1('uSoot', a.P.soot); K.f1('uIce', a.cold); K.f3('uLidCol', hex3(M.skin)); K.f3('uLook', a.look); K.f4('uLid', a.lid, a.angry, a.lid * 0.35, a.eyes); this.draw(this.body[a.who]); }
    if (world && this.puffs.length) { this.common(this.prog('puff'), PV); this.light(cam); gl.bindVertexArray(this.puff.vao); gl.drawElementsInstanced(gl.TRIANGLES, this.puff.n, gl.UNSIGNED_INT, 0, this.puffs.length); }
    gl.disable(gl.DEPTH_TEST);
  },
  // ink and the way to the screen. r: where it is in the target; panel: { poly: [x bottom left, x top left, x bottom right, x top right] in shares of the rectangle, edge }
  print(r, panel) {
    const gl = this.gl, K = this.K, T = this.T, o = [r.x / T.w, r.y / T.h], s = [r.w / T.w, r.h / T.h], kx = this.cv.width / T.w, ky = this.cv.height / T.h;
    gl.bindFramebuffer(gl.FRAMEBUFFER, T.fi); gl.viewport(r.x, r.y, r.w, r.h); gl.scissor(r.x, r.y, r.w, r.h); K.use(this.prog('ink')); K.tex(0, 'uC', T.c); K.tex(1, 'uG', T.g); K.tex(2, 'uN', this.noise); K.f2('uPx', 1 / T.w, 1 / T.h); K.f2('uOff', ...o); K.f2('uScale', ...s); K.f1('uW', Math.max(0.6, 1.75 / 1080 * Math.min(T.h, T.w * 0.9, panel ? Math.max(r.h * 2.5, T.h * 0.42) : 1e9)));   // a small picture gets a finer pen
    K.f1('uFlash', panel ? 0 : this.flash); K.f1('uCorner', panel || this.bare ? 0 : 1); K.tri();
    const d = [r.x * kx, r.y * ky, r.w * kx, r.h * ky].map(Math.round); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(...d); gl.scissor(...d); K.use(this.prog('final')); K.tex(0, 'uC', T.i); K.f2('uPx', 1 / T.w, 1 / T.h); K.f2('uOff', ...o); K.f2('uScale', ...s); K.f2('uRect', d[2], d[3]); K.f1('uEdge', panel ? panel.edge * this.cv.height / 1080 : 0); if (panel) K.f4('uPoly', ...panel.poly); K.tri(); gl.disable(gl.SCISSOR_TEST);
  },
  floor() {
    const K = this.K, gl = this.gl, G = Game, set = (n, list, k = 4) => { if (!K.cur[n]) return; const a = new Float32Array(k * (n === 'uHole' || n === 'uGoo' ? 6 : 4)); list.slice(0, a.length / k).forEach((v, i) => a.set(v, i * k)); if (k === 4) gl.uniform4fv(K.cur[n], a); else gl.uniform3fv(K.cur[n], a); };
    const show = G.phase !== 'menu' && !this.bare; set('uHole', show ? G.craters.map((c) => [c.x, c.y, c.r * 0.8, c.x * 7]) : []); set('uGoo', show ? G.puddles.map((q) => [q.x, q.y, q.r, q.t]) : []);
    const rink = new Float32Array(8); if (show) G.players.forEach((P, i) => { const t = G.ice[i]; if (t > 0) { if (!this.rink[i]) this.rink[i] = P.p.slice(); rink.set([...this.rink[i], Math.min((ICE - t) * 34, t * 22), P.side], i * 4); } else this.rink[i] = null; }); if (K.cur.uRink) gl.uniform4fv(K.cur.uRink, rink);
    const marks = [], cols = [], under = []; if (show) for (const b of G.balls) { if (b.gone || b.held && !G.players[b.by].swing) continue; if (b.p[2] < 9) under.push([b.p[0], b.p[1], 0.2 + b.p[2] * 0.03, b.held ? 0 : clamp(0.85 - b.p[2] * 0.06, 0.35, 0.85)]); if (!b.dead && !b.held && !b.bounces) { const l = G.landing(b); if (l && l.length > 2) { marks.push([l[0], l[1], 0.42 + clamp(l[2] - b.wayAt, 0, 60) * 0.017, 0]); cols.push(b.by === 0 ? [1, 0.93, 0.35] : [1, 0.3, 0.22]); } } }
    set('uMark', marks); set('uMarkC', cols, 3); set('uBall', under);
  },

  // ---------- the crowd ----------
  cheerT: 0, booT: 0, crowdT: 0, frost: 0, rink: [null, null],
  crowdStep(dt) {
    // frozen solid: no arms, no smoke, and what hangs in the air stays there
    const cold = Game.chill > 0 && Game.phase !== 'menu'; this.frost = damp(this.frost, cold ? 1 : 0, cold ? 22 : 5, dt); if (cold) return; this.crowdT += dt;
    this.cheerT = Math.max(0, this.cheerT - dt); this.booT = Math.max(0, this.booT - dt); const gl = this.gl;
    this.crowd.forEach((c) => { for (let i = 0; i < c.n; i++) { const o = i * 4, r = (i * 0.618) % 1, ch = this.cheerT > 0 && r < 0.75 ? 1 : 0, bo = this.booT > 0 && r > 0.35 ? 1 : 0; c.c[o] = damp(c.c[o], ch, 7, dt); c.c[o + 1] = damp(c.c[o + 1], ch ? 0 : bo, 8, dt); if (c.c[o + 3] > 0) c.c[o + 3] = Math.max(0, c.c[o + 3] - dt * 0.35); if (c.c[o + 2] && Math.random() < dt * 0.15) { const s = c.s[i]; this.spawn([s[0] - Math.sin(s[3]) * 0.45, s[1] + Math.cos(s[3]) * 0.45, s[2] + 0.95], [rand(-0.05, 0.25), rand(-0.1, 0.1), rand(0.5, 0.8)], 0.13, rand(2.4, 4), '#efe6ea', { grow: 1.9, drag: 0.4, smoke: true }); } } gl.bindBuffer(gl.ARRAY_BUFFER, c.buf); gl.bufferSubData(gl.ARRAY_BUFFER, 0, c.c); });
  },
  // the spectator closest to a point: [crowd, index, place]
  nearest(p) { let best = null, bd = 1e9; this.crowd.forEach((c) => c.s.forEach((s, i) => { const d = Math.hypot(s[0] - p[0], s[1] - p[1], (s[2] + 0.6 - p[2]) * 0.5); if (d < bd) { bd = d; best = [c, i, s]; } })); return best; },
  // somebody whose bubble will be in the picture
  someone() { const all = []; for (const c of this.crowd) c.s.forEach((s) => { if (s[1] > 1 || Math.abs(s[0]) < 8) all.push(s); }); return pick(all); },

  // the camera behind the near player; wide enough that the whole court is in the picture
  playCam(dt) {
    const G = Game, a = innerWidth / innerHeight, b = G.balls.find((q) => !q.dead), me = G.players[0], x = me ? me.p[0] * 0.42 + (b ? b.p[0] * 0.18 : 0) : 0; this.cx = damp(this.cx || 0, x, 4, dt); this.cy = damp(this.cy || 0, me ? clamp(-11.5 - me.p[1], -3, 7) * 0.32 : 0, 3, dt);
    const need = 2 * Math.atan(Math.tan(15 * DEG) / a) / DEG, fov = Math.max(26.5, need), k = clamp((fov - 26.5) / 40, 0, 1); return { eye: [this.cx * 0.8, -30 - this.cy + k * 3, 13.2 + k * 4], at: [this.cx * 0.74, -2.1 - this.cy * 0.35, 0.2 - k * 1.5], fov };
  },
  render(dt, { list, cam, panels = [] }) {
    const gl = this.gl, G = Game, T = this.T; this.t += dt; this.shake = damp(this.shake, 0, 7, dt); this.flash = Math.max(0, this.flash - dt * 5); if (this.calm) this.shake = this.flash = 0; this.stepPuffs(dt); this.crowdStep(dt);
    this.umpAt = mul4(frame4([1, 0, 0], [0, 1, 0], [0, 0, 1], [-COURT.POST - 1.05, 0, 1.98]), rot4(Math.sin(this.t * 0.7) * 0.12)); const props = [];
    if (!this.bare) {
      for (const b of G.balls) if (!b.gone && !(b.held && G.phase !== 'serve')) props.push([this.ballM[b.kind] || this.ballM.normal, this.ballMat(b)]);
      for (const c of G.crates) { const w = Math.sin(c.t * 2 + c.id) * 0.12, m = rot4(w, 0, w, [c.x, 0, c.z]); props.push([this.crate[c.kind], m]); props.push([this.chute, m]); }
      for (const l of G.loogies) { const k = l.t / l.dur, p = [lerp(l.from[0], l.to[0], k), lerp(l.from[1], l.to[1], k), lerp(l.from[2], 0, k) + Math.sin(k * Math.PI) * 3.2]; this.spawn(p, [0, 0, 0], 0.3, 0.16, '#86e03f'); }
      this.mess(props, list);
    }
    this.shadows(list, props); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.disable(gl.SCISSOR_TEST); gl.clearColor(1, 0.955, 0.85, 1); gl.clear(gl.COLOR_BUFFER_BIT); const full = { x: 0, y: 0, w: T.w, h: T.h }; if (cam) { if (this.shake > 0.003) { const s = this.shake * 0.35; cam.eye = add(cam.eye, [Math.sin(this.t * 71) * s, 0, Math.cos(this.t * 83) * s]); cam.at = add(cam.at, [Math.sin(this.t * 63) * s, 0, Math.sin(this.t * 77) * s]); } this.scenePass(full, cam, list, props, true); this.print(full); }
    // rect of a panel: shares of the screen, from the top left
    for (const p of panels) { const [x, y, w, h] = p.rect, r = { x: Math.round(x * T.w), y: Math.round((1 - y - h) * T.h), w: Math.round(w * T.w), h: Math.round(h * T.h) }; r.x = clamp(r.x, 0, T.w - 2); r.y = clamp(r.y, 0, T.h - 2); r.w = Math.min(r.w, T.w - r.x); r.h = Math.min(r.h, T.h - r.y); if (r.w < 4 || r.h < 4) continue; this.scenePass(r, p.cam, p.list, props, !!p.world, true); this.print(r, p); }
    gl.bindVertexArray(null);
  },
  // the dirty tricks: the bin that tips over, what falls out, what sticks to somebody, ice round the feet
  mess(props, list) {
    const G = Game, T = this.trash, K = Object.keys(T), t = this.t;
    for (const d of G.dumps) { const P = G.players[d.on], k = d.t / d.dur, x = P.p[0], y = P.p[1], z = MODEL[P.who].top * MODEL[P.who].scale + 0.75 + 0.9 * (1 - easeOut(k * 3)), tip = smooth(0.15, 0.6, k) * 2.7; props.push([this.bin, mul4(rot4(0, 0, tip + Math.sin(t * 40) * 0.05 * k, [x - 0.7, y, z]), rot4(0, 0, 0, [0, 0, -0.5]))]);
      for (let i = 0; i < 10; i++) { const f = clamp((k - 0.42 - i * 0.025) / 0.36, 0, 1); if (f > 0) props.push([T[K[i % 5]], rot4(i * 2 + t * 6, t * (5 + i), i, [x + Math.sin(i * 2.4) * 0.42, y + Math.cos(i * 1.7) * 0.36, lerp(z - 0.3, 1.2, f * f)])]); } }
    for (const a of list) {
      const P = a.P, o = a.rig.out, M = a.rig.M; if (P.muck === undefined) continue; a.heap = P.muck > 0 ? (P.muck > MUCK - 1 ? 1 : a.heap || 0) : 0; if (P.state === 'frozen') { const g = Math.min(1, P.t * 14), s = 0.66 + M.wide * 0.5; props.push([this.iceM, frame4([s, 0, 0], [0, s, 0], [0, 0, g * s], [P.p[0], P.p[1], P.z])]); }
      if (P.muck > 0 && P.state !== 'air') { const on = (b, p, y_, p_, r_) => mul4(o.subarray(b * 16, b * 16 + 16), rot4(y_, p_, r_, p)), k = P.muck / MUCK, j = M.j, top = [M.neckAt[0][0], 0, M.top - 0.1]; props.push([T.peel, on(B.head, top, 0.4, 0, 0.15)]); if (k > 0.3) props.push([T.fish, on(B.chest, add(j.sh, [-0.1, 0.12, 0.12]), 0.3, -0.5, 0.7)]); if (k > 0.5) props.push([T.leaf, on(B.chest, [-j.sh[0] * 0.9, 0.05, j.sh[2] + 0.12], 0, 0.2, -0.4)]); if (k > 0.7) props.push([T.core, on(B.chest, [0.05, j.sh[1] + 0.3, j.sh[2] - 0.2], 0, 1.2, 0.4)]); }
    }
    for (const h of this.heaps) { const s = h.r * Math.min(1, h.t * 9), z = s * (1 - smooth(2.6, 4, h.t)); if (z > 0.02) { props.push([this.heap, frame4([s, 0, 0], [0, s, 0], [0, 0, z], [h.p[0], h.p[1], 0])]); props.push([T.can, rot4(h.a, 1.3, 0.4, [h.p[0] + Math.cos(h.a) * 0.85 * s, h.p[1] + Math.sin(h.a) * 0.85 * s, 0.12 * z])]); props.push([T.core, rot4(1, 1.4, h.a, [h.p[0] - Math.sin(h.a) * 0.9 * s, h.p[1] + Math.cos(h.a) * 0.7 * s, 0.1 * z])]); } } this.heaps = this.heaps.filter((h) => h.t < 4 && G.phase !== 'menu');
  },
  heaps: [],
  // from the world to the page, in CSS pixels; null behind the camera
  project(p) { if (!this.PV) return null; const m = this.PV, w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15]; if (w < 0.1) return null; return [((m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) / w * 0.5 + 0.5) * innerWidth, (0.5 - (m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / w * 0.5) * innerHeight, w]; }
};
