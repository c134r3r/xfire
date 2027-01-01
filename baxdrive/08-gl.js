'use strict';
// ============================================================
// BAXDrive - the picture: BAXHAND's printed comic (flat colours, one shadow tone, dots where
// light turns, ink where groups meet), taken for a drive. Differences: a world far bigger than
// the shadow map, which therefore travels with the player, haze in the distance, scenery in
// blocks that are only drawn when they are in sight, and a road that knows its own paint.
// Steps: shadows, scene (colour + normal, distance, group), ink, smoothing.
// ============================================================
const GL_COMMON = `
uniform vec3 uSun,uEye; uniform mat4 uView,uSM; uniform highp sampler2DShadow uShadow; uniform float uDot,uFog,uDark; uniform vec3 uShade,uLit,uHaze,uFogR,uAmb; uniform vec4 uLamp[10]; uniform vec3 uLampC[10];
layout(location=0) out vec4 oC; layout(location=1) out vec4 oG;
float dots(float p){ vec2 f=fract(mat2(.7071,.7071,-.7071,.7071)*gl_FragCoord.xy/p)-.5; return length(f)*1.4142; }
float sunlit(vec3 p, vec3 n){ vec4 q=uSM*vec4(p+n*.07,1.); vec3 c=q.xyz*.5+.5; float e=max(abs(q.x),abs(q.y)); if(e>.98||c.z>1.) return 1.; c.z-=.0016; float s=0.; vec2 t=1./vec2(textureSize(uShadow,0)); for(int i=0;i<4;i++) s+=texture(uShadow,vec3(c.xy+(vec2(float(i&1),float(i>>1))-.5)*t*1.3,c.z)); return mix(s*.25,1.,smoothstep(.85,.98,e)); }
float gFill=.7;
vec3 toon(vec3 a, vec3 n, float s, float soft){ float v=clamp((dot(n,uSun)+.12)/soft,0.,1.)*s, d=dots(uDot); float k=smoothstep(d-.16,d+.16,v*1.36-.16); return a*mix(uDark>.5?uShade:mix(uShade,vec3(.84,.56,.56),clamp(.15-n.z,0.,1.)*gFill),uLit,k); }
// where there is no sun: what the lamps reach, in two steps with a dotted edge
vec3 night(vec3 c, vec3 p){ if(uDark<.5) return c; vec3 l=vec3(0.); float j=(dots(uDot)-.5)*.2; for(int i=0;i<10;i++){ float r=uLamp[i].w; if(r<=0.) continue; float k=1.-length((p-uLamp[i].xyz)*vec3(1.,1.,.8))/r+j; l=max(l,uLampC[i]*(step(.0,k)*.42+step(.36,k)*.58)); } return c*(uAmb+l*(1.25-uAmb*.6)); }
void out_(vec3 c, vec3 n, vec3 p, float id){ float d=length(p-uEye); if(id!=3.) c=night(c,p); c=mix(c,uHaze,smoothstep(uFogR.x,uFogR.y,d)*uFogR.z*uFog); oC=vec4(c,1.); vec3 m=mat3(uView)*n; oG=vec4(m.xy,-(uView*vec4(p,1.)).z,id); }
`;
const GL_BODY = `
in vec3 vP,vN,vR,vRN,vC; flat in float vM,vG; uniform vec3 uLook,uLidCol; uniform vec4 uLid; uniform float uId,uSoot,uMod,uHot; uniform sampler2D uSign; uniform float uTime;
float hash(vec3 p){ return fract(sin(dot(p,vec3(12.99,78.23,37.72)))*43758.55); }
void main(){
  vec3 n=normalize(vN), a=vC, e=normalize(uEye-vP); int m=int(vM+.5); float s=sunlit(vP,n), id=uId+mod(vG,uMod);
  if(m==3){ vec4 t=texture(uSign,vC.xy); if(t.a<.5) discard; a=t.rgb/t.a; }
  if(m==5){ vec2 q=vec2(atan(vR.x,vR.y)*4.,vR.z*7.5); q.x+=floor(q.y)*.5; vec2 f=fract(q)-.5; a=mix(a,vec3(1.,.97,.9),step(length(f*vec2(.9,1.)),.25)); }
  if(m==6) a=mix(a,vec3(.93,.25,.2),step(.5,fract(vR.z*9.)));
  // a wall of windows: metres along and up, a seed. Far away they melt together
  if(m==9){ vec2 q=vC.xy/vec2(2.7,3.3), f=fract(q), w=fwidth(q); float no=floor(vC.z+.5); vec3 c=vec3(floor(q),no); float h=hash(c), k=hash(vec3(c.y,c.z,3.)), sd=hash(vec3(no,1.,2.)), bl=smoothstep(.55,.25,max(w.x,w.y)); a=sd<.33?vec3(.30,.24,.52):sd<.66?vec3(.22,.28,.50):vec3(.40,.25,.50); if(vC.y<40.5) a*=.8;
    float in_=step(.2,f.x)*step(f.x,.8)*step(.24,f.y)*step(f.y,.8); bool lit=h>.60||k>.93; vec3 g=h>.93?vec3(1.,.42,.80):h>.84?vec3(.40,.94,1.):vec3(1.,.82,.45); if(h>.985) g*=.6+.4*step(0.,sin(uTime*9.+h*400.)); if(in_>.5&&lit&&bl>.4){ float d=length(vP-uEye); oC=vec4(mix(g*(f.y>.72?.72:1.),uHaze,smoothstep(uFogR.x,uFogR.y,d)*uFogR.z*.7*uFog),1.); vec3 n2=mat3(uView)*n; oG=vec4(n2.xy,-(uView*vec4(vP,1.)).z,id); return; } if(in_>.5) a*=mix(1.,.62,bl); if(lit) a=mix(a,g,.34*(1.-bl)); }
  if(m==8){ vec4 t=texture(uSign,vC.xy); a=t.rgb/max(t.a,.01); float d=length(vP-uEye); oC=vec4(mix(a,uHaze,smoothstep(uFogR.x,uFogR.y,d)*uFogR.z*.6*uFog),1.); oG=vec4(0.,0.,-(uView*vec4(vP,1.)).z,id); return; }
  if(m==4||m==7){ oC=vec4(a*mix(1.,.3,uSoot),1.); oG=vec4(0.,0.,-(uView*vec4(vP,1.)).z,m==7?-1.:id); return; }
  a=mix(a,vec3(.12,.09,.1),uSoot*(m==2?0.:.8)); vec3 c=toon(a,n,s,.5);
  if(m==2){ vec3 d=normalize(vRN); float side=vC.r*2.-1.; c=vec3(1.,.985,.95)*mix(vec3(.72,.66,.86),vec3(1.),smoothstep(-.3,.15,dot(n,uSun)));
    vec3 l=normalize(vec3(uLook.x*.75,max(.62,uLook.y),uLook.z*.75)); vec3 x=normalize(cross(l,vec3(0.,0.,1.))), z=cross(x,l); vec2 q=vec2(dot(d,x),dot(d,z));
    if(uLid.w<.5){ if(dot(d,l)>.86) c=vec3(.13,.08,.11); if(length(q-vec2(-.17,.2))<.13&&dot(d,l)>.5) c=vec3(1.); } else { vec2 r=vec2(d.x,d.z); if(d.y>.25&&(abs(r.x-r.y)<.2||abs(r.x+r.y)<.2)&&length(r)<.75) c=vec3(.13,.08,.11); }
    if(uLid.w<.5){ float t=d.z+d.x*side*uLid.y; if(t>1.-uLid.x*1.9||-d.z>1.-uLid.z*1.6){ c=toon(mix(uLidCol,vec3(.12,.09,.1),uSoot*.8),n,s,.5)*.93; id+=45.; } } }
  if(m==1){ vec3 h=normalize(uSun+e); c=mix(c,vec3(1.),smoothstep(.95,.965,dot(n,h))*.85*(1.-uSoot)*s); vec3 r=reflect(-e,n); c=mix(c,mix(vec3(1.,.93,.75),vec3(.62,.93,.95),step(.3,r.z)),step(.06,r.z)*step(.55,1.-abs(dot(n,e)))*.32*(1.-uSoot)); }
  float rim=1.-max(0.,dot(n,e)), edge=smoothstep(.60,.68,rim)*step(.05,dot(n,uSun))*s*(1.-uSoot); c=mix(c,min(vec3(1.),c*1.22+vec3(.20,.15,.05)),edge*.8); c=mix(c,vec3(1.,.42,.1),uHot*.45);
  out_(c,n,vP,id);
}`;
const GL_SHADERS = (H) => {
  const ATT = `layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec3 aC; layout(location=3) in vec2 aM; layout(location=4) in vec3 aB; uniform mat4 uPV;\n`, VAR = `out vec3 vP,vN,vR,vRN,vC; flat out float vM,vG;\n`, L = H + GL_COMMON;
  const SKIN = H + ATT + VAR + `uniform mat4 uB[${NB}]; void main(){ mat4 a=uB[int(aB.x+.5)], b=uB[int(aB.y+.5)]; vec4 p=mix(a*vec4(aP,1.),b*vec4(aP,1.),aB.z); vP=p.xyz; vN=mix(mat3(a)*aN,mat3(b)*aN,aB.z); vR=aP; vRN=aN; vC=aC; vM=aM.x; vG=aM.y; gl_Position=uPV*vec4(vP,1.); }`;
  const RIGID = H + ATT + VAR + `uniform mat4 uM; void main(){ vec4 p=uM*vec4(aP,1.); vP=p.xyz; vN=mat3(uM)*aN; vR=aP; vRN=aN; vC=aC; vM=aM.x; vG=aM.y; gl_Position=uPV*p; }`;
  const CROWD = H + ATT + VAR + `layout(location=5) in vec4 iA; layout(location=6) in vec4 iB; uniform float uTime,uWho,uJoy; uniform vec2 uPiv;
  void main(){ int b=int(aB.x+.5); vec3 p=aP,n=aN; float ph=iB.w*6.283, t=uTime, joy=uJoy*step(.25,fract(iB.w*7.3)); if(b==1||b==2){ float s=b==1?1.:-1., up=joy*(2.5+sin(t*11.+ph)*.35)+(b==1?0.:.12*sin(t*1.3+ph)); vec3 o=vec3(uPiv.x*s,0.,uPiv.y); p-=o; float c=cos(up*s),q=sin(up*s); p.xz=vec2(c*p.x+q*p.z,-q*p.x+c*p.z); n.xz=vec2(c*n.x+q*n.z,-q*n.x+c*n.z); p+=o; }
    if(b>=3){ if(b==4&&iB.w<.55) p=vec3(0.,0.,.5); p.x+=sin(t*1.7+ph)*.12*(p.z-.7); } p.z*=1.+.02*sin(t*2.4+ph); p.z+=abs(sin(t*7.+ph))*joy*.35; float c=cos(iA.w),s=sin(iA.w); mat2 r=mat2(c,s,-s,c); p*=1.25; p.xy=r*p.xy; n.xy=r*n.xy; vP=p+iA.xyz; vN=n; vR=aP; vRN=aN; vec3 col=aC; if(b<=2) col*=iB.rgb; else if(col.r==col.g&&col.g==col.b&&col.r<.99&&col.r>.5) col=mix(iB.gbr,iB.rgb,.5)*.9; vC=col; vM=aM.x; vG=aM.y+float(gl_InstanceID%16)*14.+uWho; gl_Position=uPV*vec4(vP,1.); }`;
  const PUFF = H + `layout(location=0) in vec3 aP; layout(location=5) in vec4 iA; layout(location=6) in vec4 iB; uniform mat4 uPV; out vec3 vP,vN; flat out vec4 vC; flat out float vI; void main(){ float s=float(gl_InstanceID)*1.7+floor(iB.w*.5)*3.; float l=iA.w*(1.+.17*sin(aP.x*5.+s)*sin(aP.y*4.+s*1.3)*step(.12,iA.w)+.1*sin(aP.z*7.+s)); vN=aP; vP=iA.xyz+aP*l; vC=iB; vI=float(gl_InstanceID%240); gl_Position=uPV*vec4(vP,1.); }`;
  const PUFF_FS = L + `in vec3 vP,vN; flat in vec4 vC; flat in float vI; void main(){ vec3 n=normalize(vN); float g=mod(vC.w,2.); vec3 c=g>.5?vC.rgb:night(toon(vC.rgb,n,1.,.8),vP); vec3 e=normalize(uEye-vP); if(g>.5) c=mix(c,min(vec3(1.),c*1.1+vec3(.25,.3,.12)),step(.8,dot(n,e))); oC=vec4(c,1.); oG=vec4((mat3(uView)*n).xy,-(uView*vec4(vP,1.)).z,1800.+vI); }`;
  const GROUND_VS = H + `layout(location=0) in vec3 aP; layout(location=1) in vec3 aN; layout(location=2) in vec3 aC; uniform mat4 uPV; out vec3 vP,vN,vC; void main(){ vP=aP; vN=aN; vC=aC; gl_Position=uPV*vec4(aP,1.); }`;
  const GROUND = L + `in vec3 vP,vN,vC; uniform sampler2D uN; uniform vec4 uHole[6],uGoo[6],uPad[4]; uniform float uTime,uLen,uWorld; uniform vec4 uCross;
  vec2 h2(vec2 p){ return fract(sin(vec2(dot(p,vec2(127.1,311.7)),dot(p,vec2(269.5,183.3))))*43758.5453); }
  // salt breaks into plates: how far it is to the next crack
  float crack(vec2 p){ vec2 i=floor(p), f=fract(p); float a=9., b=9.; for(int y=-1;y<=1;y++) for(int x=-1;x<=1;x++){ vec2 g=vec2(float(x),float(y)); float d=length(g+.15+.7*h2(i+g)-f); if(d<a){ b=a; a=d; } else if(d<b) b=d; } return b-a; }
  void main(){
    gFill=0.; vec2 p=vP.xy; vec3 n=normalize(vN); float far=length(vP-uEye), aa=clamp(far*.0016,.012,.12); vec4 t1=texture(uN,p*.013), t2=texture(uN,p*.071); float ns=t2.g, id=1.; bool own=false;
    // sand: two tones and what the wind draws
    vec3 a=mix(vec3(1.,.79,.42),vec3(.98,.69,.33),step(.52,t1.g+(ns-.5)*.3)); float rip=sin(p.y*2.1+sin(p.x*.31+t1.g*9.)*1.9+t1.g*14.); a=mix(a,vec3(.90,.55,.27),smoothstep(.86,.95,rip)*smoothstep(.45,.6,t1.r+ns*.3)*(1.-smoothstep(60.,130.,far))); a=mix(a,vec3(.84,.47,.30),smoothstep(.80,.68,n.z)); float road=0.;
    if(uWorld==1.){ a=mix(vec3(.50,.37,.34),vec3(.42,.31,.31),step(.5,t1.g+(ns-.5)*.5)); a=mix(a,vec3(.20,.16,.21),smoothstep(.62,.66,texture(uN,p*.19).g)*(1.-smoothstep(40.,80.,far))); }
    if(uWorld==2.){ vec2 q=abs(fract(p/2.4)-.5); a=mix(vec3(.36,.33,.56),vec3(.32,.29,.51),step(.5,fract(floor(p.x/2.4)*.5+floor(p.y/2.4)*.5))); a=mix(a,vec3(.21,.18,.36),step(.47,max(q.x,q.y))*(1.-smoothstep(35.,70.,far))); }
    if(uWorld==3.){ a=mix(vec3(.99,.96,.91),vec3(.91,.92,.93),step(.52,t1.g+(ns-.5)*.3)); if(far<110.){ float c=crack(p*.27); a=mix(a,vec3(.62,.72,.80),(1.-smoothstep(.035,.05+far*.0012,c))*(1.-smoothstep(60.,110.,far))); } float w=t1.r+(ns-.5)*.12; if(w>.615&&n.z>.985){ a=w>.63?vec3(.45,.83,.86):vec3(.99,.99,.96); if(w>.655) a=vec3(.35,.74,.82); if(w>.63&&fract(p.y*.35+sin(p.x*.4+uTime*.8)*.4)<.05) a=vec3(.86,.98,.98); } a=mix(a,vec3(.90,.76,.70),smoothstep(.80,.66,n.z)); }
    if(vC.z>.5){ float l=vC.x, q=abs(l), s=vC.y, ed=1.+(ns-.5)*.10+(t1.g-.5)*.10; if(q<ed){ road=1.;
        vec3 r=mix(vec3(.80,.43,.27),vec3(.74,.38,.25),step(.5,texture(uN,vec2(l*.35,s*.021)).g)); r=mix(r,vec3(.62,.31,.24),smoothstep(.045,.0,min(abs(q-.33+.05*sin(s*.05)),abs(q-.56+.05*sin(s*.05))))*smoothstep(.35,.6,texture(uN,vec2(l,s*.03)).g+.12)); r=mix(r,vec3(.94,.58,.34),smoothstep(.62,.7,ns)*.5);
        float lm=l*vC.z, wet=0.; vec3 kA=vec3(1.,.95,.86), kB=vec3(.95,.28,.18);
        if(uWorld==1.){ r=mix(vec3(.60,.44,.37),vec3(.53,.39,.34),step(.5,texture(uN,vec2(l*.35,s*.021)).g)); r=mix(r,vec3(.30,.23,.27),smoothstep(.60,.66,ns)*.8); if(abs(lm)<1.75&&fract(s/1.5)<.34) r=vec3(.47,.31,.22)*(.92+.16*step(.5,fract(s/3.))); if(abs(abs(lm)-1.08)<.10){ r=vec3(.80,.78,.86); id=2.; } kA=vec3(1.,.82,.22); kB=vec3(.20,.15,.19); }
        if(uWorld==2.){ r=mix(vec3(.27,.25,.45),vec3(.23,.21,.40),step(.5,texture(uN,vec2(l*.4,s*.02)).g)); float w=texture(uN,vec2(lm,s)*.021).r+(ns-.5)*.1; if(w>.60){ wet=1.; r=w>.615?mix(vec3(.34,.42,.72),vec3(.62,.34,.74),step(.5,fract(s*.035+t1.g))):vec3(.66,.70,.98); if(w>.63&&fract(lm*.45+sin(s*.35+uTime*2.)*.3)<.09) r=vec3(.80,.90,1.); } }
        if(uWorld==3.){ r=mix(vec3(.55,.69,.75),vec3(.49,.64,.72),step(.5,texture(uN,vec2(l*.35,s*.021)).g)); r=mix(r,vec3(.40,.54,.64),smoothstep(.045,.0,min(abs(q-.33+.05*sin(s*.05)),abs(q-.56+.05*sin(s*.05))))*smoothstep(.35,.6,texture(uN,vec2(l,s*.03)).g+.12)); r=mix(r,vec3(.90,.92,.90),smoothstep(.62,.7,ns)*.55); }
        // kerbs, worn; the middle line, more worn
        float k=step(.93,q); if(uCross.w>0.){ vec2 j=abs(p-uCross.xy); if(j.x<vC.z&&j.y<30.&&abs(s-uCross.z)>45.||abs(s-uCross.z)<45.&&abs(j.y-uCross.w)<vC.z) k=0.; } vec3 kerb=mix(kA,kB,step(.5,fract(uWorld==1.?(s+lm*1.4)*.36:s*.25))); if(uWorld==2.){ if(k>.5){ own=true; r=q>.985?vec3(.12,.09,.22):l>0.?vec3(.27,.94,1.):vec3(1.,.31,.82); } else if(q<.02&&fract(s/9.)<.5){ own=true; r=vec3(1.,.90,.50); } } else { r=mix(r,kerb,k*smoothstep(.22,.32,t2.g+.05)); r=mix(r,vec3(1.,.93,.80),step(q,.018)*step(.5,fract(s/9.))*smoothstep(.42,.5,t2.g+.1)*(uWorld==1.?0.:.85)); }
        float g=min(s,uLen-s); if(s<3.2){ r=mix(vec3(.13,.08,.11),vec3(1.,.96,.88),step(.5,fract(floor(s/1.07)*.5+floor(l*8.)*.5))); id=2.; }
        // hot spots: arrows that run
        for(int i=0;i<4;i++){ vec4 h=uPad[i]; if(h.z<=0.) continue; vec2 d=vec2(s-h.x,l*h.w-h.y); if(abs(d.x)<3.6&&abs(d.y)<2.5){ float v=fract((d.x-abs(d.y)*.8)*.33-uTime*2.2); r=mix(vec3(1.,.30,.12),vec3(1.,.92,.35),step(.5,v)); id=3.; if(abs(d.x)>3.4||abs(d.y)>2.3) r=vec3(.13,.08,.11); } }
        a=r; } }
    float s=sunlit(vP,vec3(0.,0.,1.)); if(uWorld==0.||uWorld==3.){ float cs=texture(uN,p*.0036+vec2(uTime*.0032,uTime*.0012)).g*.7+texture(uN,p*.011+vec2(uTime*.004,0.)).g*.3; s*=1.-.6*smoothstep(.585,.635,cs)*(1.-.75*road); } vec3 c=toon(a,n,s,.35); if(id==3.) c=a; if(own){ c=a; id=3.; }
    for(int i=0;i<6;i++){ vec4 h=uHole[i]; if(h.z<=0.) continue; vec2 d=p-h.xy; float r=length(d)/h.z, an=atan(d.y,d.x), z=1.+.13*sin(an*5.+h.w)+.07*sin(an*11.+h.w*2.); if(r<z*1.6) c=mix(c,vec3(.30,.17,.17),(1.-smoothstep(z*.6,z*1.6,r+(dots(uDot)-.5)*.5))*.85); }
    for(int i=0;i<6;i++){ vec4 h=uGoo[i]; if(h.z<=0.) continue; vec2 d=p-h.xy; if(dot(d,d)>h.z*h.z*3.) continue; float an=atan(d.y,d.x), g=min(1.,h.w*5.), z=(1.+.12*sin(an*3.+h.x*9.+uTime)+.1*sin(an*7.-uTime*.7))*g, r=length(d)/h.z; if(r<z){ id=4.; c=vec3(.52,.88,.25)*mix(uShade,vec3(1.),s); if(length(d-vec2(-.35,.4)*h.z)<.2*h.z*g||length(d-vec2(.3,-.25)*h.z)<.1*h.z*g) c=vec3(.93,1.,.75); if(r>z*.86) c*=.72; } }
    out_(c,n,vP,id);
  }`;
  const SKY = L + `in vec2 v; uniform vec3 uR,uU,uF,uPanel; uniform float uMode,uTime,uWorld; uniform sampler2D uN;
  float ridge(float a,float n,float k){ float x=(a/6.2831853+1.)*n; float i=floor(x), f=fract(x); float h1=fract(sin(mod(i,n)*91.7+k)*437.5), h2=fract(sin(mod(i+1.,n)*91.7+k)*437.5); return mix(h1,h2,smoothstep(.42,.58,f)); }
  void main(){ vec2 p=v*2.-1.; vec3 c;
    if(uMode>.5){ float a=atan(p.y+.25,p.x*1.1), r=length(p-vec2(0.,-.25)); c=uPanel; float ray=step(.5,fract(a*2.8648+uTime*.06)); c=mix(c,c*1.13+.05,ray); float d=dots(uDot*2.1); c=mix(c,c*.72,step(d,.95-(p.y*.5+.5)*1.35)); oC=vec4(c,1.); oG=vec4(0.,0.,300.,-2.); return; }
    vec3 d=normalize(uF+uR*p.x+uU*p.y); float az=atan(d.x,d.y), el=d.z/length(d.xy); float q=dots(uDot*1.7);
    if(uWorld==1.){ oC=vec4(uHaze,1.); oG=vec4(0.,0.,900.,-2.); return; }
    if(uWorld==2.){ // night over the city: haze from below, a moon with a dent, three rows of towers
      float g=el*1.5; c=mix(vec3(.98,.38,.66),vec3(.50,.22,.66),step(q*.35+.02,g)); c=mix(c,vec3(.25,.13,.46),step(q*.4+.22,g)); c=mix(c,vec3(.11,.08,.27),step(q*.5+.48,g));
      vec2 mo=vec2(az+.62,el-.44); float r=length(mo); if(r<.15){ c=vec3(1.,.93,.80); if(length(mo-vec2(.05,.03))<.028||length(mo-vec2(-.06,-.045))<.04||length(mo-vec2(-.035,.075))<.018) c=vec3(.93,.76,.80); if(length(mo-vec2(.035,-.02))>.135) c*=vec3(.86,.72,.90); } else if(r<.154) c=vec3(.16,.08,.26); else if(r<.24) c=mix(c,vec3(1.,.72,.86),step(q,.55-(r-.15)*5.)*.45);
      vec2 sp=vec2(az*38.197,el*40.); vec2 si=floor(sp); float sh=fract(sin(dot(si,vec2(12.9,78.2)))*4375.5); if(sh>.965&&el>.3&&length(fract(sp)-.5)<.09+.05*sin(uTime*2.+sh*90.)) c=vec3(1.,.95,.85);
      for(int i=0;i<3;i++){ float n=i==0?96.:i==1?72.:52., x=(az/6.2831853+1.)*n, id=mod(floor(x),n), h=fract(sin(id*91.7+float(i)*7.)*437.5), top=(i==0?.10:i==1?.055:.02)+h*h*(i==0?.30:i==1?.24:.17), fx=fract(x); if(el<top&&fx>.03&&fx<.97){ c=i==0?vec3(.46,.21,.60):i==1?vec3(.31,.15,.48):vec3(.19,.11,.36); vec2 wi=vec2(floor(fx*7.),floor(el*(i==0?150.:110.))); float wh=fract(sin(dot(wi,vec2(27.1,61.7))+id*3.1)*4375.5); vec2 wf=vec2(fract(fx*7.),fract(el*(i==0?150.:110.))); if(wh>.70&&wf.x>.25&&wf.x<.8&&wf.y>.25&&wf.y<.75&&el<top-.012) c=wh>.95?vec3(1.,.42,.80):wh>.88?vec3(.42,.92,1.):vec3(1.,.80,.46); if(el>top-.004) c*=.6; } }
      oC=vec4(c,1.); oG=vec4(0.,0.,900.,-2.); return; }
    vec3 top=vec3(.10,.62,.74), mid=vec3(.42,.83,.80), low=vec3(1.,.90,.63); if(uWorld==3.){ top=vec3(.24,.55,.86); mid=vec3(.58,.84,.95); low=vec3(1.,.94,.84); } float g=el*2.1; c=mix(low,mid,step(q*.5+.02,g*1.5-.1)); c=mix(c,top,step(q*.6+.1,g*.8-.25));
    vec2 su=vec2(az+.75,el-.33); float sr=length(su), sa=atan(su.y,su.x); if(sr>.105) c=mix(c,vec3(1.,.96,.76),step(.5,fract(sa*2.546+uTime*.012))*step(sr,.34+.05*sin(sa*8.))*.55); if(sr<.105) c=vec3(1.,.93,.52); if(abs(sr-.105)<.0035) c=vec3(.95,.55,.25);
    // the angle jumps behind the camera's back; its slope is taken from the opposite angle there, or a line shows
    float ao=atan(-d.x,-d.y), ax=dFdx(az), ay=dFdy(az), bx=dFdx(ao), by=dFdy(ao); vec2 gx=vec2(abs(bx)<abs(ax)?bx:ax,dFdx(el)), gy=vec2(abs(by)<abs(ay)?by:ay,dFdy(el)), k1=vec2(.31831,1.65), k2=vec2(.95493,4.4);
    float cl=textureGrad(uN,vec2(az*.31831+uTime*.0005,el*1.65)+.2,gx*k1,gy*k1).g*.65+textureGrad(uN,vec2(az*.95493+uTime*.0016,el*4.4),gx*k2,gy*k2).g*.35, band=smoothstep(.12,.2,el)*smoothstep(.55,.33,el), cv=cl*band; if(cv>.545) c=mix(vec3(1.),vec3(.80,.90,.93),step(cv,.565+q*.03)); else if(cv>.535) c=vec3(.13,.30,.38);
    float h3=.05+.13*ridge(az,20.,1.)*smoothstep(-.2,.3,ridge(az,8.,4.)), h2=.025+.10*ridge(az,28.,2.); float px=.0018; vec3 ink=vec3(.24,.12,.22); if(uWorld==3.){ h3*=.62; h2*=.5; } if(el<h3){ c=mix(uWorld==3.?vec3(.62,.66,.84):vec3(.80,.46,.62),uWorld==3.?vec3(.72,.77,.90):vec3(.95,.62,.60),step(.5,fract(el*38.+.1*sin(az*20.)))); if(el>h3-px*1.6) c=ink*1.7; }
    if(uWorld!=3.){ float tx=fract(az*5.0930), ti=mod(floor(az*5.0930)+64.,32.), th=fract(sin(ti*17.3)*91.), tw=th>.62?.03+.12*th:0.; if(abs(tx-.5)<.045*(1.2-el*4.)&&el<tw) c=ink*1.4; if(th>.8&&length(vec2((tx-.5)/5.093,el-tw))<.012) c=ink*1.4; }
    if(el<h2){ c=mix(uWorld==3.?vec3(.90,.74,.70):vec3(.93,.52,.34),uWorld==3.?vec3(.97,.84,.76):vec3(.99,.65,.38),step(.5,fract(el*55.+.12*sin(az*27.)))); if(el>h2-px*2.) c=ink; } if(el<.004) c=uHaze; oC=vec4(c,1.); oG=vec4(0.,0.,900.,-2.); }`;
  const QUAD = H + `out vec2 v; void main(){ v=vec2((gl_VertexID<<1)&2,gl_VertexID&2); gl_Position=vec4(v*2.-1.,0.,1.); }`;
  const INKFS = H + `in vec2 v; out vec4 o; uniform sampler2D uC,uG; uniform vec2 uPx,uOff,uScale; uniform float uW,uFlash,uPix,uCorner,uFast; uniform sampler2D uN;
  void main(){ vec2 uv=uOff+v*uScale; vec4 g=texture(uG,uv); float e=0., nd=g.z; vec2 lo=uOff+uPx, hi=uOff+uScale-uPx; float room=g.z*uPix, w=uW*mix(1.35,.7,smoothstep(8.,60.,g.z))*mix(1.,.5,smoothstep(.009,.026,room)), fine=1.-smoothstep(.007,.021,room);   // fine: how much room there is for lines inside a figure
    for(int i=0;i<8;i++){ float a=float(i)*.7854; vec4 h=texture(uG,clamp(uv+vec2(cos(a),sin(a))*uPx*w,lo,hi)); if(h.w==-1.||g.w==-1.) continue; nd=min(nd,h.z); float d=abs(h.z-g.z), k=0.; if(abs(h.w-g.w)>.25) k=mix(fine,1.,smoothstep(.012,.05,d/min(h.z,g.z))); else if(g.w>-1.5){ bool gr=g.w<4.5; k=smoothstep(gr?.13:.03,gr?.22:.05,d/min(h.z,g.z)); if(!gr){ vec3 a1=vec3(g.xy,sqrt(max(0.,1.-dot(g.xy,g.xy)))), b1=vec3(h.xy,sqrt(max(0.,1.-dot(h.xy,h.xy)))); k=max(k,(1.-smoothstep(.35,.62,dot(a1,b1)))*fine); } } e+=k; }
    e=clamp(e*.42,0.,1.)*mix(1.,.28,smoothstep(45.,190.,nd));
    vec2 m=uPx*vec2(.9,-.6)*step(2.,uW*1.6)+(v-.5)*dot(v-.5,v-.5)*.022*uFast; vec3 c=vec3(texture(uC,clamp(uv+m,lo,hi)).r,texture(uC,uv).g,texture(uC,clamp(uv-m,lo,hi)).b); float pap=texture(uN,gl_FragCoord.xy/vec2(311.,287.)).a; c*=.975+.03*pap; if(uCorner>0.){ vec2 k=(v-.5)*vec2(1.5,1.25); float h=dot(k,k)-.50, pd=max(4.,uW*3.4); vec2 df=fract(mat2(.7071,.7071,-.7071,.7071)*gl_FragCoord.xy/pd)-.5; if(h>0.) c*=mix(vec3(1.),vec3(.70,.56,.74),uCorner*(1.-smoothstep(-.16,.16,length(df)*1.4142-h*1.5))); } c=mix(c,vec3(1.,.97,.86),uFlash); o=vec4(mix(c,vec3(.125,.075,.11),e),dot(c,vec3(.3,.6,.1))*(1.-e)); }`;
  const FINAL = H + `in vec2 v; out vec4 o; uniform sampler2D uC; uniform vec2 uPx,uOff,uScale,uRect; uniform vec4 uPoly; uniform float uEdge;
  void main(){ vec2 uv=uOff+v*uScale; float M=texture(uC,uv).a, a=texture(uC,uv+uPx*vec2(-.5,-.5)).a, b=texture(uC,uv+uPx*vec2(.5,-.5)).a, c=texture(uC,uv+uPx*vec2(-.5,.5)).a, d=texture(uC,uv+uPx*vec2(.5,.5)).a; vec2 g=vec2(-((a+b)-(c+d)),(a+c)-(b+d)); float r=max((a+b+c+d)*.03,.008); g=clamp(g/(min(abs(g.x),abs(g.y))+r),-6.,6.)*uPx;
    vec3 A=.5*(texture(uC,uv+g*(-.1667)).rgb+texture(uC,uv+g*.1667).rgb), Bb=A*.5+.25*(texture(uC,uv-g*.5).rgb+texture(uC,uv+g*.5).rgb); float lb=dot(Bb,vec3(.3,.6,.1)), lo=min(M,min(min(a,b),min(c,d))), hi=max(M,max(max(a,b),max(c,d))); vec3 col=hi-lo<.06?texture(uC,uv).rgb:(lb<lo-.02||lb>hi+.02?A:Bb);
    if(uEdge>0.){ vec2 q=v*uRect; float x0=mix(uPoly.x,uPoly.y,v.y)*uRect.x, x1=mix(uPoly.z,uPoly.w,v.y)*uRect.x, dd=min(min(q.x-x0,x1-q.x),min(q.y,uRect.y-q.y)); if(dd<0.) discard; if(dd<uEdge*1.6) col=vec3(1.,.965,.88); if(dd<uEdge*.55||(dd>uEdge*1.6&&dd<uEdge*2.15)) col=vec3(.125,.075,.11); } o=vec4(col,1.); }`;
  // black rubber on the road
  const MARK = H + `layout(location=0) in vec4 aP; uniform mat4 uPV; out vec3 vP; flat out float vA; void main(){ vP=aP.xyz; vA=aP.w; gl_Position=uPV*vec4(aP.xyz,1.); gl_Position.z-=.0006*gl_Position.w; }`, MARK_FS = L + `in vec3 vP; flat in float vA; void main(){ if(dots(uDot*.9)>vA) discard; out_(vec3(.36,.19,.20),vec3(0.,0.,1.),vP,1.); }`;
  const DEPTH = H + `void main(){}`;
  return { skin: [SKIN, L + GL_BODY], rigid: [RIGID, L + GL_BODY], crowd: [CROWD, L + GL_BODY], puff: [PUFF, PUFF_FS], ground: [GROUND_VS, GROUND], sky: [QUAD, SKY], ink: [QUAD, INKFS], final: [QUAD, FINAL], mark: [MARK, MARK_FS],
    dskin: [H + ATT + `uniform mat4 uB[${NB}]; void main(){ gl_Position=uPV*mix(uB[int(aB.x+.5)]*vec4(aP,1.),uB[int(aB.y+.5)]*vec4(aP,1.),aB.z); }`, DEPTH], drigid: [H + ATT + `uniform mat4 uM; void main(){ gl_Position=uPV*uM*vec4(aP,1.); }`, DEPTH] };
};

const View = {
  on: false, why: '', gl: null, t: 0, LV: [{ px: 2.3e6, sh: 2048 }, { px: 1.3e6, sh: 1536 }, { px: 0.75e6, sh: 1024 }], level: 0, puffs: [], shake: 0, flash: 0, joy: 0, calm: matchMedia('(prefers-reduced-motion: reduce)').matches, MAXP: 460, MARKS: 700,
  init(cv) {
    const off = !/[?&]forge=/.test(location.search) && Forge.setting() === 'off'; if (!off && !Forge.supported()) { this.why = 'This browser shows no 3D graphics (' + Forge.why + ').'; return false; }
    const gl = this.gl = cv.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, powerPreference: 'high-performance' }); if (!gl) { this.why = 'This browser shows no 3D graphics (no WebGL 2).'; return false; } if (!gl.getExtension('EXT_color_buffer_float')) gl.getExtension('EXT_color_buffer_half_float');
    const K = this.K = Forge.kit(gl), src = this.src = GL_SHADERS(K.HEAD); for (const k in src) K.prewarm('bf-' + k, src[k][0], src[k][1]);
    this.fixed = /[?&]flevel=(\d)/.exec(location.search); this.level = this.fixed ? Math.min(2, +this.fixed[1]) : off ? 2 : clamp(store.get('level', matchMedia('(pointer: coarse)').matches ? 1 : 0), 0, 2);
    cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this.on = false; this.why = 'The graphics card dropped the picture. Reload the page.'; if (this.onstop) this.onstop(); });
    this.tune = Forge.ladder(this.LV.length, () => this.level, (l) => { if (this.fixed || off) return; this.level = l; store.set('level', l); this.size(); this.shadowMap(); }, () => {});
    this.cv = cv; this.noise = K.noise(); this.build(); this.size(); this.shadowMap(); this.on = true; return true;
  },
  prog(k) { return this.K.prog('bf-' + k, this.src[k][0], this.src[k][1]); },

  // ---------- geometry ----------
  mesh(m) { const gl = this.gl, vao = gl.createVertexArray(), vb = gl.createBuffer(), ib = gl.createBuffer(); gl.bindVertexArray(vao); gl.bindBuffer(gl.ARRAY_BUFFER, vb); gl.bufferData(gl.ARRAY_BUFFER, m.v, gl.STATIC_DRAW); [[0, 3, 0], [1, 3, 3], [2, 3, 6], [3, 2, 9], [4, 3, 11]].forEach(([l, n, o]) => { gl.enableVertexAttribArray(l); gl.vertexAttribPointer(l, n, gl.FLOAT, false, VF * 4, o * 4); }); gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, ib); gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, m.i, gl.STATIC_DRAW); gl.bindVertexArray(null); return { vao, n: m.n, b: [vb, ib] }; },
  drop(m) { const gl = this.gl; gl.deleteVertexArray(m.vao); for (const b of m.b) gl.deleteBuffer(b); },
  instances(mesh, parts, n, use) { const gl = this.gl; gl.bindVertexArray(mesh.vao); const bufs = parts.map((data, i) => { const b = gl.createBuffer(); gl.bindBuffer(gl.ARRAY_BUFFER, b); gl.bufferData(gl.ARRAY_BUFFER, data || n * 16, use[i]); gl.enableVertexAttribArray(5 + i); gl.vertexAttribPointer(5 + i, 4, gl.FLOAT, false, 16, 0); gl.vertexAttribDivisor(5 + i, 1); return b; }); gl.bindVertexArray(null); return bufs; },
  build() {
    const gl = this.gl, A = this.letters();
    this.car = {}; for (const w of FIELD) { const k = DRIVERS[w].car, m = carMesh(k, A.car[k]), g = new Geo(); MODEL[w].build(g); this.car[w] = { body: this.mesh(m), out: m.out, roof: m.roof, wheels: m.wheels, tyre: [this.mesh(wheelMesh(k, 0)), this.mesh(wheelMesh(k, 1))], driver: this.mesh(g.done()), seat: CARS[k].seat }; }
    this.barrel = this.mesh(barrelMesh()); this.crate = this.mesh(crateBox(A)); this.bin = this.mesh(binMesh()); this.bottle = this.mesh(bottleMesh()); this.ballM = this.mesh(ballMesh('normal')); this.bombM = this.mesh(ballMesh('bomb')); this.junk = ['fish', 'peel', 'can', 'core'].map((k) => this.mesh(trashMesh(k)));
    const pg = new Geo(); pg.ball([0, 0, 0], 1, '#ffffff', { seg: 14, rows: 9 }); this.puff = this.mesh(pg.done()); this.puffA = new Float32Array(this.MAXP * 4); this.puffB = new Float32Array(this.MAXP * 4); this.puffBuf = this.instances(this.puff, [null, null], this.MAXP, [gl.DYNAMIC_DRAW, gl.DYNAMIC_DRAW]);
    this.markV = gl.createVertexArray(); this.markB = gl.createBuffer(); gl.bindVertexArray(this.markV); gl.bindBuffer(gl.ARRAY_BUFFER, this.markB); gl.bufferData(gl.ARRAY_BUFFER, this.MARKS * 6 * 16, gl.DYNAMIC_DRAW); gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 4, gl.FLOAT, false, 16, 0); gl.bindVertexArray(null); this.markN = 0; this.markAt = {}; this.scene(A);
  },
  // everything that is lettered, as a texture
  letters() { const gl = this.gl, A = this.atlas = pictures(), t = gl.createTexture(); if (this.signTex) gl.deleteTexture(this.signTex); gl.bindTexture(gl.TEXTURE_2D, t); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, A.canvas); gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false); gl.generateMipmap(gl.TEXTURE_2D); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR); const an = gl.getExtension('EXT_texture_filter_anisotropic'); if (an) gl.texParameterf(gl.TEXTURE_2D, an.TEXTURE_MAX_ANISOTROPY_EXT, 8); this.signTex = t; A.canvas.width = A.canvas.height = 1; return A; },
  // the chosen track: road, land, scenery in blocks of 90 m, the stands. Called again when it changes
  scene(A) {
    const gl = this.gl; if (!A) A = this.letters(); if (this.blocks) { for (const b of [...this.blocks, this.land, this.road, ...this.crowd.map((c) => c.m)]) if (b) this.drop(b); }
    const T = Road.T; this.world = TRACKS.indexOf(T); this.sun = norm(T.look.sun); this.markN = 0; this.markAt = {}; this.puffs.length = 0;
    const cells = new Map(), cell = (x, y) => { const k = Math.floor(x / 90) + ',' + Math.floor(y / 90); if (!cells.has(k)) cells.set(k, new Geo()); return cells.get(k); }; for (const e of Props.list) if (e.k !== 'barrel') Shapes[e.k](cell(e.x, e.y), e, A); const places = stands(cell(-10, 5), A);
    const block = (m, bare) => { const lo = [1e9, 1e9, 1e9], hi = [-1e9, -1e9, -1e9]; for (let i = 0; i < m.v.length; i += VF) for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], m.v[i + k]); hi[k] = Math.max(hi[k], m.v[i + k]); } return { ...this.mesh(m), bare, c: lo.map((v, k) => (v + hi[k]) / 2), r: len(sub(hi, lo)) / 2 }; };
    this.blocks = [...cells.values()].map((g) => block(g.done())); if (T.id === 'coal') for (const m of caveMeshes()) this.blocks.push(block(m, true));
    this.land = T.id === 'coal' ? null : this.mesh(landMesh()); this.road = this.mesh(roadMesh()); this.barrels = Props.list.filter((e) => e.k === 'barrel').map((e) => ({ e, o: Props.solids.find((q) => q.prop === e) }));
    const r = mulberry(9); this.crowd = [0, 1, 2, 3].map((k) => { const s = places.filter((_, i) => (i * 7 + (i >> 3)) % 4 === k), m = this.mesh(folk(k)); m.b.push(...this.instances(m, [new Float32Array(s.flat()), new Float32Array(s.flatMap(() => [...hex3(pick(CLOTH, r)), r()]))], s.length, [gl.STATIC_DRAW, gl.STATIC_DRAW])); return { m, n: s.length, s, piv: [[0.24, 0.78], [0.34, 0.8], [0.19, 0.86], [0.29, 0.68]][k] }; });
  },
  // the ten lamps that matter most from here: those ahead come first, those far away go out slowly
  lamps(cam) {
    const K = this.K, gl = this.gl, L = Road.T.look, on = L.dark && !cam.panel; K.f1('uDark', on ? 1 : 0); K.f3('uShade', L.shade); K.f3('uLit', L.lit); K.f3('uHaze', L.haze); K.f3('uFogR', L.fog); K.f3('uAmb', L.dark || [1, 1, 1]); K.f1('uWorld', cam.panel ? 0 : this.world); if (cam.panel) { const d = TRACKS[0].look; K.f3('uShade', d.shade); K.f3('uLit', d.lit); } if (!on || !K.cur.uLamp) return;
    if (cam.lit !== this.t || !this.lampV) { cam.lit = this.t; const f = norm(sub(cam.at, cam.eye)), c = add(cam.eye, f, 26), l = []; for (const a of Props.lamps) { const d = Math.hypot(a.x - c[0], a.y - c[1]); if (d < 100) l.push([d, a, 1 - smooth(74, 100, d)]); } l.sort((a, b) => a[0] - b[0]); const V = this.lampV = new Float32Array(40), C = this.lampC = new Float32Array(30); let n = 0;
      const m = Race.me(); if (m && !Race.demo) { V.set([m.p[0] + Math.cos(m.yaw) * 9, m.p[1] + Math.sin(m.yaw) * 9, m.p[2] + 1, 11], 0); C.set([0.95, 0.9, 0.7], 0); n = 1; } for (const [, a, k] of l.slice(0, 10 - n)) { V.set([a.x, a.y, a.z, a.r * k], n * 4); C.set(a.c, n * 3); n++; } }
    gl.uniform4fv(K.cur.uLamp, this.lampV); gl.uniform3fv(K.cur.uLampC, this.lampC);
  },
  // rubber: a piece from the last place of a wheel to this one
  mark(key, p, side, dark) { if (p[2] > Road.UP / 2) { this.markAt[key] = null; return; } const o = this.markAt[key]; this.markAt[key] = p; if (!o) return; const d = Math.hypot(p[0] - o[0], p[1] - o[1]); if (d < 0.25) { this.markAt[key] = o; return; } if (d > 4) return; const w = 0.15, sx = side[0] * w, sy = side[1] * w, z = 0.05, a = [o[0] - sx, o[1] - sy, o[2] + z, dark], b = [o[0] + sx, o[1] + sy, o[2] + z, dark], c = [p[0] - sx, p[1] - sy, p[2] + z, dark], e = [p[0] + sx, p[1] + sy, p[2] + z, dark], gl = this.gl; gl.bindBuffer(gl.ARRAY_BUFFER, this.markB); gl.bufferSubData(gl.ARRAY_BUFFER, this.markN % this.MARKS * 96, new Float32Array([...a, ...b, ...e, ...a, ...e, ...c])); this.markN++; },

  // ---------- targets ----------
  size() {
    const gl = this.gl, K = this.K, cap = Forge.testPx ? Forge.testPx * 1e6 : this.LV[this.level].px, d = Math.min((devicePixelRatio || 1) * (this.level ? 1 : 1.25), Math.sqrt(cap / (innerWidth * innerHeight))), w = Math.max(16, Math.round(innerWidth * d)), h = Math.max(16, Math.round(innerHeight * d)), dp = Math.min(devicePixelRatio || 1, Math.max(d, 1)); this.cv.width = Math.round(innerWidth * dp); this.cv.height = Math.round(innerHeight * dp);
    if (this.T) { for (const t of [this.T.c, this.T.g, this.T.i]) gl.deleteTexture(t); gl.deleteRenderbuffer(this.T.z); gl.deleteFramebuffer(this.T.f); gl.deleteFramebuffer(this.T.fi); }
    const T = this.T = { w, h }; T.c = K.mkTex(w, h, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE); T.g = K.mkTex(w, h, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT, gl.NEAREST); T.i = K.mkTex(w, h, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE); T.f = K.fbo(T.c, T.g); T.z = gl.createRenderbuffer(); gl.bindRenderbuffer(gl.RENDERBUFFER, T.z); gl.renderbufferStorage(gl.RENDERBUFFER, gl.DEPTH_COMPONENT24, w, h); gl.framebufferRenderbuffer(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.RENDERBUFFER, T.z); T.fi = K.fbo(T.i);
  },
  shadowMap() {
    const gl = this.gl, S = Math.round(this.LV[this.level].sh * (Forge.testPx ? 0.6 : 1)); if (this.sm) { gl.deleteTexture(this.sm.t); gl.deleteFramebuffer(this.sm.f); }
    const t = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, t); gl.texImage2D(gl.TEXTURE_2D, 0, gl.DEPTH_COMPONENT24, S, S, 0, gl.DEPTH_COMPONENT, gl.UNSIGNED_INT, null); for (const [a, b] of [[gl.TEXTURE_MIN_FILTER, gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR], [gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_COMPARE_MODE, gl.COMPARE_REF_TO_TEXTURE], [gl.TEXTURE_COMPARE_FUNC, gl.LEQUAL]]) gl.texParameteri(gl.TEXTURE_2D, a, b);
    const f = gl.createFramebuffer(); gl.bindFramebuffer(gl.FRAMEBUFFER, f); gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.DEPTH_ATTACHMENT, gl.TEXTURE_2D, t, 0); gl.drawBuffers([gl.NONE]); gl.readBuffer(gl.NONE); this.sm = { t, f, S };
  },
  sun: [0, 0, 1], world: 0,

  // ---------- particles: balls that grow, fly and shrink away ----------
  spawn(at, v, r, life, col, { grow = 0, glow = 0, g = 0, drag = 2, to = null } = {}) { const p = Road.world(at); if (this.puffs.length >= this.MAXP) this.puffs.shift(); this.puffs.push({ p: p.slice(), v, r, life, t: 0, col: typeof col === 'string' ? hex3(col) : col, to: to && hex3(to), grow, glow, g, drag, z: p[2] - 3, s: Math.floor(Math.random() * 40) * 2 }); },
  burst(n, p, dir, spread, sp, r, life, cols, o) { for (let i = 0; i < n; i++) this.spawn(p, [dir[0] * sp + (Math.random() - 0.5) * spread, dir[1] * sp + (Math.random() - 0.5) * spread, dir[2] * sp + Math.random() * spread * 0.5], r * rand(0.6, 1.3), life * rand(0.7, 1.3), Array.isArray(cols) ? pick(cols) : cols, o); },
  stepPuffs(dt) {
    let n = 0; for (const q of this.puffs) { q.t += dt; if (q.t >= q.life) continue; const f = Math.exp(-q.drag * dt); q.v[0] *= f; q.v[1] *= f; q.v[2] = q.v[2] * f - q.g * dt; for (let k = 0; k < 3; k++) q.p[k] += q.v[k] * dt; this.puffs[n++] = q; } this.puffs.length = n;
    this.puffs.forEach((q, i) => { const u = q.t / q.life, r = q.r * (1 + q.grow * easeOut(u)) * Math.min(1, u * 9 + 0.3) * (1 - smooth(0.55, 1, u)), c = q.to ? mix3(q.col, q.to, smooth(0.15, 0.6, u)) : q.col; this.puffA.set([q.p[0], q.p[1], q.p[2], Math.max(0.001, r)], i * 4); this.puffB.set([c[0], c[1], c[2], q.s + (q.glow && u < q.glow ? 1 : 0)], i * 4); });
    if (n) { const gl = this.gl; gl.bindBuffer(gl.ARRAY_BUFFER, this.puffBuf[0]); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.puffA, 0, n * 4); gl.bindBuffer(gl.ARRAY_BUFFER, this.puffBuf[1]); gl.bufferSubData(gl.ARRAY_BUFFER, 0, this.puffB, 0, n * 4); }
  },

  // ---------- drawing ----------
  common(q, PV) { this.K.use(q); if (this.K.cur.uPV) this.gl.uniformMatrix4fv(this.K.cur.uPV, false, PV); },
  light(cam) { const K = this.K, gl = this.gl; K.f3('uSun', this.sun); K.f3('uEye', cam.eye); if (K.cur.uView) gl.uniformMatrix4fv(K.cur.uView, false, cam.V); if (K.cur.uSM) gl.uniformMatrix4fv(K.cur.uSM, false, this.SPV); K.tex(0, 'uShadow', this.sm.t); K.f1('uDot', Math.max(2.6, 5.2 * this.T.h / 1080)); K.f1('uFog', cam.panel ? 0 : 1); K.f1('uTime', this.t % 3600); K.f1('uMod', 1e5); K.f1('uSoot', 0); K.f1('uHot', 0); K.tex(2, 'uSign', this.signTex); K.tex(1, 'uN', this.noise); this.lamps(cam); },
  draw(m) { const gl = this.gl; gl.bindVertexArray(m.vao); gl.drawElements(gl.TRIANGLES, m.n, gl.UNSIGNED_INT, 0); },
  mat(m) { this.gl.uniformMatrix4fv(this.K.cur.uM, false, m); },
  // what of the scenery can be seen: in front of the camera or inside the cone, not too far
  seen(cam, far) { const f = norm(sub(cam.at, cam.eye)), c = Math.cos(Math.min(1.5, cam.half + 0.12)), s = Math.sin(Math.min(1.5, cam.half + 0.12)); return this.blocks.filter((b) => { const d = sub(b.c, cam.eye), z = dot(d, f), l = Math.sqrt(Math.max(0, dot(d, d) - z * z)); return z > -b.r && z < far + b.r && l * c - z * s < b.r; }); },
  shadows(at, dolls, props) {
    const gl = this.gl, K = this.K, S = this.sm.S, W = 46, px = 2 * W / S, V0 = lookMat(add(at, this.sun, 90), at), c = at4(V0, [0, 0, 0]), V = V0.slice(); V[12] += Math.round(c[0] / px) * px - c[0]; V[13] += Math.round(c[1] / px) * px - c[1]; this.SPV = mul4(new Float32Array([1 / W, 0, 0, 0, 0, 1 / W, 0, 0, 0, 0, -1 / 90, 0, 0, 0, -1, 1]), V);
    K.bind(this.sm.f, S, S); gl.enable(gl.DEPTH_TEST); gl.depthMask(true); gl.depthFunc(gl.LEQUAL); gl.disable(gl.CULL_FACE); gl.clear(gl.DEPTH_BUFFER_BIT); gl.enable(gl.POLYGON_OFFSET_FILL); gl.polygonOffset(1.5, 3);
    this.common(this.prog('drigid'), this.SPV); if (!this.bare) { this.mat(IDENT); for (const b of this.blocks) if (!b.bare && Math.hypot(b.c[0] - at[0], b.c[1] - at[1]) < b.r + W * 1.3) this.draw(b); } for (const d of dolls) for (const [m, x] of d.parts) { this.mat(x); this.draw(m); } for (const [m, x] of props) { this.mat(x); this.draw(m); }
    this.common(this.prog('dskin'), this.SPV); for (const d of dolls) { gl.uniformMatrix4fv(K.cur.uB, false, d.bones); this.draw(d.driver); } gl.disable(gl.POLYGON_OFFSET_FILL);
  },
  // one picture into the rectangle r. dolls: cars with their drivers (Doll.look); panel: figures on a coloured ground
  scenePass(r, cam, dolls, props, panel) {
    const gl = this.gl, K = this.K, T = this.T, asp = r.w / r.h, fov = cam.fov * DEG; cam.panel = panel; cam.V = lookMat(cam.eye, cam.at, cam.up); cam.half = Math.atan(Math.tan(fov / 2) * Math.hypot(1, asp)); const PV = mul4(perspMat(fov, asp, 0.4, 2200), cam.V); if (!panel) { this.PV = PV; this.fov = cam.fov; }
    gl.bindFramebuffer(gl.FRAMEBUFFER, T.f); gl.viewport(r.x, r.y, r.w, r.h); gl.enable(gl.SCISSOR_TEST); gl.scissor(r.x, r.y, r.w, r.h); gl.depthMask(true); gl.clear(gl.DEPTH_BUFFER_BIT); gl.disable(gl.DEPTH_TEST); gl.disable(gl.BLEND);
    const f = norm(sub(cam.at, cam.eye)), rt = norm(cross(f, cam.up || [0, 0, 1])), up = cross(rt, f), th = Math.tan(fov / 2); K.use(this.prog('sky')); this.light(cam); K.f3('uF', f); K.f3('uR', rt.map((v) => v * th * asp)); K.f3('uU', up.map((v) => v * th)); K.f1('uMode', panel ? 1 : 0); K.f3('uPanel', cam.color || [1, 0.8, 0.3]); K.tri(); gl.enable(gl.DEPTH_TEST); gl.depthFunc(gl.LEQUAL);
    if (!panel) {
      this.common(this.prog('ground'), PV); this.light(cam); this.floor(); if (this.land) this.draw(this.land); this.draw(this.road);
      if (this.markN) { this.common(this.prog('mark'), PV); this.light(cam); gl.bindVertexArray(this.markV); gl.drawArrays(gl.TRIANGLES, 0, Math.min(this.markN, this.MARKS) * 6); }
      if (Math.hypot(cam.eye[0] - 0, cam.eye[1] - 5) < 190) { this.common(this.prog('crowd'), PV); this.light(cam); K.f1('uId', 700); K.f1('uJoy', this.joy); this.crowd.forEach((c, i) => { K.f2('uPiv', ...c.piv); K.f1('uWho', i * 3); gl.bindVertexArray(c.m.vao); gl.drawElementsInstanced(gl.TRIANGLES, c.m.n, gl.UNSIGNED_INT, 0, c.n); }); }
    }
    this.common(this.prog('rigid'), PV); this.light(cam); if (!panel) { K.f1('uId', 10); K.f1('uMod', 600); this.mat(IDENT); for (const b of this.seen(cam, 620)) this.draw(b); props.forEach(([m, x], i) => { K.f1('uId', 1400 + (i % 20) * 18); this.mat(x); this.draw(m); }); }
    for (const d of dolls) { K.f1('uSoot', d.soot * 0.8); K.f1('uHot', d.hot); d.parts.forEach(([m, x], i) => { K.f1('uId', 950 + d.id * 110 + (i ? 60 + i * 10 : 0)); this.mat(x); this.draw(m); }); }
    this.common(this.prog('skin'), PV); this.light(cam); for (const d of dolls) { gl.uniformMatrix4fv(K.cur.uB, false, d.bones); K.f1('uId', 1760 - 95 * (d.id % 4) - 95); K.f1('uSoot', d.soot); K.f3('uLidCol', hex3(MODEL[d.who].skin)); K.f3('uLook', d.look); K.f4('uLid', d.lid, d.angry, d.lid * 0.35, d.dizzy ? 1 : 0); this.draw(d.driver); }
    if (!panel && this.puffs.length) { this.common(this.prog('puff'), PV); this.light(cam); gl.bindVertexArray(this.puff.vao); gl.drawElementsInstanced(gl.TRIANGLES, this.puff.n, gl.UNSIGNED_INT, 0, this.puffs.length); } gl.disable(gl.DEPTH_TEST);
  },
  floor() { const K = this.K, gl = this.gl, set = (n, list, k) => { if (!K.cur[n]) return; const a = new Float32Array(4 * k); list.slice(0, k).forEach((v, i) => a.set(v, i * 4)); gl.uniform4fv(K.cur[n], a); }; set('uHole', Race.holes.map((h) => [h.x, h.y, h.r * Math.min(1, (14 - h.t) * 0.5), h.x * 7]), 6); set('uGoo', Race.goo.filter((g) => g.z < Road.UP / 2).map((g) => [g.x, g.y, g.r * Math.min(1, g.left * 2), g.t]), 6); set('uPad', PADS.map((p) => [p.s, p.lat, 1, Road.w[p.s]]), 4); K.f1('uLen', Road.L); if (K.cur.uCross) { const O = Road.loop; gl.uniform4fv(K.cur.uCross, O ? [O.E[0] - O.e, O.E[1] + O.D / 2, O.cross, O.D / 2] : [0, 0, 0, 0]); } },
  print(r, panel) {
    const gl = this.gl, K = this.K, T = this.T, o = [r.x / T.w, r.y / T.h], s = [r.w / T.w, r.h / T.h], kx = this.cv.width / T.w, ky = this.cv.height / T.h; gl.bindFramebuffer(gl.FRAMEBUFFER, T.fi); gl.viewport(r.x, r.y, r.w, r.h); gl.scissor(r.x, r.y, r.w, r.h); K.use(this.prog('ink')); K.tex(0, 'uC', T.c); K.tex(1, 'uG', T.g); K.tex(2, 'uN', this.noise); K.f2('uPx', 1 / T.w, 1 / T.h); K.f2('uOff', ...o); K.f2('uScale', ...s); K.f1('uW', Math.max(0.6, 1.75 / 1080 * Math.min(T.h, T.w * 0.9, panel ? Math.max(r.h * 2.5, T.h * 0.42) : 1e9)));   // a small picture gets a finer pen
    K.f1('uFlash', panel ? 0 : this.flash); K.f1('uCorner', panel || this.bare ? 0 : 1); K.f1('uFast', panel || this.calm ? 0 : Comic.lines); K.f1('uPix', 2 * Math.tan((panel ? panel.cam.fov : this.fov) * DEG / 2) / r.h); K.tri();
    const d = [r.x * kx, r.y * ky, r.w * kx, r.h * ky].map(Math.round); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.viewport(...d); gl.scissor(...d); K.use(this.prog('final')); K.tex(0, 'uC', T.i); K.f2('uPx', 1 / T.w, 1 / T.h); K.f2('uOff', ...o); K.f2('uScale', ...s); K.f2('uRect', d[2], d[3]); K.f1('uEdge', panel ? panel.edge * this.cv.height / 1080 : 0); if (panel) K.f4('uPoly', ...panel.poly); K.tri(); gl.disable(gl.SCISSOR_TEST);
  },
  props(dt) {
    const t = this.t, o = [], flat = (x, y, z, a, s) => rot4(a, 0, 0, [x, y, z], s);
    for (const k of Race.crates) if (k.off <= 0) o.push([this.crate, rot4(t * 1.2 + k.id, 0.18, 0, [k.x, k.y, k.z + 1.5 + Math.sin(t * 2.4 + k.id) * 0.16], 1)]);
    for (const b of this.barrels) { if (b.o.off > 0) { if (b.fly) { b.fly.t += dt; const f = b.fly; f.v[2] -= 24 * dt; f.p = add(f.p, f.v, dt); if (f.t < 2.4) o.push([this.barrel, rot4(f.t * 3, f.t * 9, 0, f.p)]); } } else { b.fly = null; o.push([this.barrel, flat(b.e.x, b.e.y, b.e.z, 0, 1)]); } }
    for (const b of Race.balls) o.push([this.ballM, rot4(b.t * 9, b.t * 13, 0, Road.world(b.p), 0.62)]); for (const g of Race.goo) if (g.left > 0.3) { const p = [g.x + 0.6, g.y - 0.4, g.z + 0.22], m = Road.turn(p), q = rot4(g.x, 1.2, 0, p, 2.4); o.push([this.junk[(g.x * 7 & 3)], m ? mul4(m, q) : q]); if (m) o.push([this.ballM, mul4(m, mul4(rot4(0, 0, 0, [g.x, g.y, g.z + 0.1]), frame4([2, 0, 0], [0, 2, 0], [0, 0, 0.3], [0, 0, 0])))]); }
    for (const q of Race.bombs) { const c = q.on, h = [c.p[0], c.p[1], c.p[2] + this.car[c.who].roof + 2.3], k = q.fly > 0 ? 1 - q.fly / 0.7 : 1, p = mix3(Road.world(q.from), Road.world(h), k); p[2] += Math.sin(k * Math.PI) * 7; o.push([this.bombM, rot4(t * 2, 0, 0, p, 0.5 + 0.09 * Math.sin(q.fuse * (q.fuse < 1.5 ? 40 : 14)))]); } return o;
  },
  // cam: the race; panels: [{ rect, poly, edge, cam, dolls }]
  render(dt, { cam, dolls = [], panels = [], at }) {
    const gl = this.gl, T = this.T; this.t += dt; this.shake = damp(this.shake, 0, 7, dt); this.flash = Math.max(0, this.flash - dt * 5); this.joy = damp(this.joy, 0, 0.7, dt); if (this.calm) this.shake = this.flash = 0; this.stepPuffs(dt); const props = this.bare ? [] : this.props(dt); gl.bindFramebuffer(gl.FRAMEBUFFER, null); gl.disable(gl.SCISSOR_TEST); gl.clearColor(1, 0.955, 0.85, 1); gl.clear(gl.COLOR_BUFFER_BIT);
    if (cam) { this.shadows(at || cam.at, dolls, props); if (this.shake > 0.003) { const s = this.shake * 0.5; cam.eye = add(cam.eye, [Math.sin(this.t * 71) * s, 0, Math.cos(this.t * 83) * s]); cam.at = add(cam.at, [Math.sin(this.t * 63) * s, 0, Math.sin(this.t * 77) * s]); } const full = { x: 0, y: 0, w: T.w, h: T.h }; this.scenePass(full, cam, dolls, props, false); this.print(full); }
    for (const p of panels) { const [x, y, w, h] = p.rect, r = { x: Math.round(x * T.w), y: Math.round((1 - y - h) * T.h), w: Math.round(w * T.w), h: Math.round(h * T.h) }; r.x = clamp(r.x, 0, T.w - 2); r.y = clamp(r.y, 0, T.h - 2); r.w = Math.min(r.w, T.w - r.x); r.h = Math.min(r.h, T.h - r.y); if (r.w < 4 || r.h < 4) continue; const was = this.bare; this.bare = true; this.shadows(p.cam.at, p.dolls, []); this.bare = was; this.scenePass(r, p.cam, p.dolls, [], true); this.print(r, p); }
    gl.bindVertexArray(null);
  },
  // a place of the world on the screen, in CSS pixels; null behind the camera
  project(p) { p = Road.world(p); const m = this.PV; if (!m) return null; const w = m[3] * p[0] + m[7] * p[1] + m[11] * p[2] + m[15]; if (w < 0.5) return null; return [((m[0] * p[0] + m[4] * p[1] + m[8] * p[2] + m[12]) / w * 0.5 + 0.5) * innerWidth, (0.5 - (m[1] * p[0] + m[5] * p[1] + m[9] * p[2] + m[13]) / w * 0.5) * innerHeight, w]; }
};
