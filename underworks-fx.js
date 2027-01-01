// ============================================================
// UNDERWORKS stage: everything behind and under the figures, on the GPU.
//
// Each parallax layer and the tile map are relief pictures: a height field at art
// resolution (one texel = one art pixel) from which normals, occlusion and key-light
// shadows are baked once per section. In play the layers are lit live, so a blast
// throws light on the machinery behind it and platforms throw shadows through the haze.
//
// Uses Forge (shared/forge.js). Without it UNDERWORKS draws the way it did before.
// ============================================================
(function () {
'use strict';
const VW = 480, VH = 270, MARGIN = 14;

// ---------------- GLSL: height pictures ----------------
// output: height, material, emission, shade (0 = nothing here)
const PRIM = `
in vec2 v; out vec4 o; uniform vec2 uSize; uniform int uKind,uLayer; uniform float uSeed;
vec4 S=vec4(-99.,0.,0.,0.);
void put(float h,float m,float e){ if(h>S.x) S=vec4(h,m,e,1.); }
void rodY(vec2 p,float x,float r,float z,float m){ float d=abs(p.x-x); if(d<r) put(z+sqrt(r*r-d*d),m,0.); }
void rodX(vec2 p,float y,float r,float z,float m){ float d=abs(p.y-y); if(d<r) put(z+sqrt(r*r-d*d),m,0.); }
void slab(vec2 p,vec2 c,vec2 b,float z,float bev,float m){ vec2 q=b-abs(p-c); float d=min(q.x,q.y); if(d>0.) put(z+min(d,bev),m,0.); }
void disc(vec2 p,vec2 c,float r,float z,float bev,float m){ float d=r-length(p-c); if(d>0.) put(z+min(d,bev),m,0.); }
void torus(vec2 p,vec2 c,float R,float r,float z,float m,float e){ float d=abs(length(p-c)-R); if(d<r) put(z+sqrt(r*r-d*d),m,e); }
void seg(vec2 p,vec2 a,vec2 b,float r,float z,float m){ vec2 d=b-a; float t=clamp(dot(p-a,d)/dot(d,d),0.,1.); float q=length(p-a-d*t); if(q<r) put(z+sqrt(r*r-q*q),m,0.); }
void lamp(vec2 p,vec2 c,vec2 b,float z,float e){ vec2 q=b-abs(p-c); if(min(q.x,q.y)>0.) put(z,8.,e); }
float h1f(float a,float b){ return h1(ivec2(int(floor(a+.5)),int(floor(b+.5)))); }
`;

// halls full of machinery. kinds: 0 works, 1 warden core, 2 acid works, 3 reactor, 4 lift shaft
const FS_HALL = PRIM + `
void wall(vec2 p){
  vec2 g=vec2(48.,40.); vec2 i=floor(p/g); vec2 q=p-(i+.5)*g; float a=h1f(i.x,i.y);
  vec2 b=g*.5-abs(q); float d=min(b.x,b.y); put(min(d,2.)+a*1.5,a>.7?1.:0.,0.);
  if(a>.55&&a<.72){ if(abs(q.x)<15.&&abs(q.y)<11.) S.x-=2.5+2.5*step(.5,fract(q.y*.2)); }
  if(a<.1) torus(p,(i+.5)*g,9.,2.,2.,2.,0.);
  vec2 bo=abs(q)-g*.5+4.; if(length(bo)<1.1) S.x+=1.3;
}
void flangeX(vec2 p,float y,float r,float z,float m,float stepx,float off){ rodX(p,y,r,z,m); float l=abs(mod(p.x+off,stepx)-stepx*.5); if(l<3.5){ rodX(p,y,r+3.,z,m); if(l<.8) S.x-=1.5; } }
void flangeY(vec2 p,float x,float r,float z,float m,float stepy,float off){ rodY(p,x,r,z,m); float l=abs(mod(p.y+off,stepy)-stepy*.5); if(l<3.5){ rodY(p,x,r+3.,z,m); if(l<.8) S.x-=1.5; } }
void hangLamp(vec2 p,vec2 c){ seg(p,vec2(c.x,-20.),c,.8,14.,0.); float d=p.y-c.y; if(d>0.&&d<7.&&abs(p.x-c.x)<3.+d*1.1) put(16.+d*.3,1.,0.); lamp(p,c+vec2(0.,8.),vec2(8.,1.6),17.,1.); }
void ladder(vec2 p,float x,float y0,float y1,float z){ if(p.y>y0&&p.y<y1){ rodY(p,x-4.,1.,z,0.); rodY(p,x+4.,1.,z,0.); if(abs(p.x-x)<4.) { float l=abs(mod(p.y,7.)-3.5); if(l<.8) put(z,0.,0.); } } }
void main(){
  vec2 p=v*uSize; bool acid=uKind==2||uKind==3;
  if(uKind==4){
    // the shaft scrolls upwards: everything repeats downwards
    if(uLayer==0){ wall(p); float l=abs(mod(p.y,160.)-80.); if(l<9.) slab(p,vec2(p.x,floor(p.y/160.)*160.+80.),vec2(9.,9.),6.,3.,1.);
      float c=floor(p.y/160.); vec2 q=vec2(p.x,p.y-c*160.); lamp(q,vec2(120.,30.),vec2(16.,4.),2.,.7); lamp(q,vec2(390.,110.),vec2(16.,4.),2.,.7); flangeY(p,250.,13.,6.,2.,90.,0.); flangeY(p,284.,7.,6.,1.,120.,40.); }
    if(uLayer==1){ for(int k=0;k<2;k++){ float x=k==0?96.:408.; slab(p,vec2(x-30.,p.y),vec2(6.,9.),10.,2.,0.); slab(p,vec2(x+30.,p.y),vec2(6.,9.),10.,2.,0.);
        float c=floor(p.y/60.); vec2 q=vec2(p.x-x,p.y-c*60.); seg(q,vec2(-28.,0.),vec2(28.,60.),2.2,7.,0.); seg(q,vec2(28.,0.),vec2(-28.,60.),2.2,7.,0.); slab(q,vec2(0.,0.),vec2(34.,4.),12.,2.,1.); disc(q,vec2(-30.,0.),7.,14.,2.,1.); disc(q,vec2(30.,0.),7.,14.,2.,1.); }
      ladder(p,240.,-1.,1e5,6.); }
    if(uLayer==2){ for(int k=0;k<2;k++){ float x=k==0?20.:470.; rodY(p,x,9.,20.,0.); float c=floor(p.y/190.); vec2 q=vec2(p.x-x,p.y-c*190.); slab(q,vec2(0.,95.),vec2(17.,11.),24.,3.,1.); lamp(q,vec2(k==0?12.:-12.,95.),vec2(3.,6.),30.,1.); } }
    o=S; return;
  }
  if(uLayer==0){
    wall(p);
    float r=floor(p.x/120.); slab(p,vec2(r*120.+60.,p.y),vec2(7.,8.),7.,2.,0.);
    // furnace doors or tank windows
    float cx=floor(p.x/360.); vec2 q=vec2(p.x-cx*360.-(uKind==1||uKind==3?320.:150.),p.y-178.); float w=44.,top=q.y+18.; float d=top<0.?length(vec2(q.x,top))-w:abs(q.x)-w; if(q.y>52.) d=max(d,q.y-52.);
    if(d<5.&&q.y<57.){ put(10.+min(5.-d,2.),1.,0.); }
    if(d<0.){ float e=pow(smoothstep(-74.,56.,q.y),1.6)*.95+.05; S=vec4(-6.,8.,e*(.6+.6*fbm(p*.05)),1.); float b=abs(mod(q.x+7.,14.)-7.); if(b<1.8) S=vec4(-2.+sqrt(3.3-b*b),0.,0.,1.); if(abs(q.y+4.)<2.||abs(q.y-26.)<2.) S=vec4(1.,0.,0.,1.); }
    // the great fan
    vec2 f=vec2(p.x-cx*360.-(uKind==1||uKind==3?60.:310.),p.y-88.); float fr=length(f); if(fr<42.){ float a=atan(f.y,f.x)+fr*.012; float bl=sin(a*5.+h1f(cx,5.)*6.); S=vec4(fr<9.?6.+min(9.-fr,3.):bl>.0?-4.+bl*4.:-14.,bl>0.||fr<9.?1.:0.,0.,1.); if(bl<=0.&&fr>9.) S=vec4(-14.,8.,.12*(1.-fr/60.),1.); } torus(f,vec2(0.),44.,5.,6.,1.,0.);
    flangeX(p,38.,10.,10.,2.,120.,20.); flangeX(p,58.,5.,9.,1.,90.,0.); flangeX(p,246.,12.,12.,2.,160.,60.);
    if(uKind==1){ // reactor tower
      float x=172.; rodY(p,x,58.,8.,0.); float l=abs(mod(p.y,22.)-11.); if(abs(p.x-x)<61.){ if(l<3.) rodY(p,x,61.,8.,1.); if(l>8.5&&abs(p.x-x)<56.) { S.y=8.; S.z=.95; S.x-=4.; } } flangeY(p,x-76.,8.,14.,2.,70.,0.); flangeY(p,x+76.,8.,14.,2.,70.,30.); }
    if(uKind==3){ // reactor ring
      vec2 c=vec2(240.,128.); float R=length(p-c); if(R<84.){ float n=fbm(p*.04+7.); S=vec4(-20.+R*.05,8.,clamp(.16+.85*exp(-R*R/1500.)+.25*exp(-pow((R-52.)/7.,2.))*n*1.6,0.,1.),1.); }
      torus(p,c,96.,14.,10.,0.,0.); torus(p,c,81.,3.,14.,8.,1.); torus(p,c,112.,3.5,10.,2.,0.);
      for(int k=0;k<8;k++){ float a=float(k)*.785+.39; vec2 u=vec2(cos(a),sin(a)), m=c+u*98.; vec2 l=vec2(dot(p-m,u),dot(p-m,vec2(-u.y,u.x))); slab(l,vec2(0.),vec2(19.,11.),20.,3.,1.); lamp(l,vec2(6.,0.),vec2(2.,5.),25.,.9); } }
  }
  if(uLayer==1){
    float i=floor(p.x/240.), a=h1f(i,3.); vec2 q=vec2(p.x-i*240.,p.y);
    // twin columns with gussets
    for(int k=0;k<2;k++){ float x=k==0?26.:44.; slab(q,vec2(x,q.y),vec2(5.,9.),8.,1.5,0.); slab(q,vec2(x,q.y),vec2(2.,9.),12.,1.,0.); } float l=abs(mod(p.y,34.)-17.); if(l<4.&&q.x>18.&&q.x<52.) slab(q,vec2(35.,q.y),vec2(17.,9.),10.5,1.5,1.);
    if(!acid){
      // catwalk
      if(a>.18){ slab(q,vec2(120.,152.),vec2(121.,3.),16.,1.5,2.); float z=abs(mod(p.x,24.)-12.); if(p.y>155.&&p.y<170.){ float t=(p.y-155.)/15.; if(abs(z-t*12.)<1.6) put(12.,0.,0.); } slab(q,vec2(120.,171.),vec2(121.,2.),14.,1.,0.);
        rodX(p,130.,1.2,15.,1.); rodX(p,140.,.9,15.,1.); if(p.y>130.&&p.y<150.&&abs(mod(p.x,30.)-15.)<1.) put(16.,1.,0.); }
      flangeY(q,96.+a*40.,7.,6.,2.,64.,a*50.); flangeY(q,170.+a*30.,4.,6.,1.,80.,20.); torus(q,vec2(96.+a*40.,196.),8.,1.6,18.,3.,0.); 
      if(a>.4) hangLamp(q,vec2(206.,70.+a*20.));
      if(a<.55){ slab(q,vec2(188.,238.),vec2(34.,34.),12.,4.,0.); slab(q,vec2(188.,222.),vec2(24.,10.),16.,1.,1.); lamp(q,vec2(176.,219.),vec2(5.,3.),18.,.8); lamp(q,vec2(192.,219.),vec2(3.,3.),18.,.5); for(int k=0;k<3;k++) rodY(q,170.+float(k)*18.,3.,17.,2.); }
    } else {
      // pressure tanks
      float r=38., x=146., top=108.+a*26.; float dx=abs(q.x-x); if(dx<r){ float dome=top+(1.-sqrt(max(0.,1.-dx*dx/(r*r))))*22.; if(p.y>dome){ float ed=min(p.y-dome,8.); put(10.+sqrt(r*r-dx*dx)*.75+ed*.6-8.*.6,2.,0.); float bnd=abs(mod(p.y-top,46.)-34.); if(bnd<2.5&&p.y>top+20.) S.x+=2.; } }
      lamp(q,vec2(x-14.,top+74.),vec2(3.,40.),46.,.9); slab(q,vec2(x-14.,top+74.),vec2(5.,43.),43.,1.,0.); ladder(q,x+18.,top+10.,400.,46.);
      flangeX(p,84.,8.,8.,1.,110.,30.); seg(q,vec2(x,84.),vec2(x,top+4.),6.,10.,1.); flangeY(q,214.,6.,8.,3.,70.,a*40.); torus(q,vec2(214.,160.),9.,1.8,18.,2.,0.);
      if(a>.5) hangLamp(q,vec2(76.,58.+a*30.));
    }
  }
  if(uLayer==2){
    float i=floor(p.x/520.), a=h1f(i,9.); vec2 q=vec2(p.x-i*520.-a*120.,p.y);
    slab(q,vec2(60.,q.y),vec2(17.,9.),20.,3.,0.); slab(q,vec2(60.,q.y),vec2(8.,9.),16.,1.,0.); float l=abs(mod(p.y+20.,58.)-29.); if(l<6.) { slab(q,vec2(60.,q.y),vec2(22.,9.),25.,2.,1.); if(length(vec2(abs(q.x-60.)-16.,l))<2.2) S.x+=2.; }
    if(p.y>188.&&p.y<206.&&abs(q.x-60.)<17.) S.y=fract((q.x+p.y)*.07)>.5?4.:5.;
    // hanging cables
    float j=floor(p.x/170.); for(int k=0;k<3;k++){ float u=(p.x-j*170.)/170.; float sag=(18.+h1f(j,float(k))*44.); float y=8.+float(k)*3.+sag*4.*u*(1.-u); float dd=abs(p.y-y)/sqrt(1.+pow(sag*4.*(1.-2.*u)/170.,2.)); if(dd<1.4) put(12.+sqrt(2.-dd*dd),0.,0.); }
    slab(p,vec2(p.x,5.),vec2(9.,7.),18.,2.,1.);
  }
  o=S;
}`;

// rock. kinds: 0 shaft, 1 magma tunnel, 2 ice cavern, 3 cryo hall
const FS_CAVE = PRIM + `
float pillar(vec2 p,float x,float r,float s){ float b=pow(abs(p.y-140.)/140.,2.2); float w=r*(.35+1.3*b)+(fbm(vec2(p.y*.035,s*7.))-.5)*r*.9; float d=abs(p.x-x-(fbm(vec2(p.y*.02,s))-.5)*14.); return w-d; }
void main(){
  vec2 p=v*uSize, s=p+uSeed*77.; bool ice=uKind>1; float rm=ice?5.:4.;
  if(uLayer==0){
    vec2 wq=vec2(fbm(s*.013),fbm(s*.013+40.))*2.2; vec3 wo=wor(s*(ice?.016:.024)+wq);
    float h=26.*fbm(s*.009)+12.*rfbm(s*vec2(.018,.03))+wo.z*9.*smoothstep(.0,.12,wo.y-wo.x)+5.*fbm(s*.09);
    put(h,wo.z>.6?rm:4.,0.);
    if(uKind==1){ float cr=rfbm(s*.0075+3.); float n=fbm(s*.03); float w=.945-n*.03; if(cr>w) S=vec4(h-10.,8.,clamp((cr-w)*22.,.25,1.),1.); // molten seams
      float i=floor(p.x/420.), x=i*420.+210.+(h1f(i,4.)-.5)*180.+sin(p.y*.02+i)*7.; float ww=7.+4.*fbm(vec2(p.x*.1,p.y*.02)); if(abs(p.x-x)<ww+2.) S=abs(p.x-x)<ww?vec4(h-4.,8.,.55+.5*fbm(vec2(p.x*.35,p.y*.03)),1.):vec4(h+4.,4.,0.,1.); }
    if(uKind==0){ float cr=rfbm(s*.011+3.); if(cr>.955) S=vec4(h-5.,7.,.35,1.); // ore
      float i=floor(p.y/230.); vec2 q=vec2(p.x-(h1f(i,2.)>.5?90.:390.),p.y-i*230.-110.); lamp(q,vec2(0.),vec2(3.,4.),60.,1.); slab(q,vec2(0.,-6.),vec2(6.,2.),58.,1.,0.); }
    if(ice){ // a crevasse lets the light of the glacier in
      float i=floor(p.x/300.), x=i*300.+150.+(h1f(i,8.)-.5)*90.+(fbm(vec2(p.y*.022,i*3.))-.5)*70.; float ww=(9.+20.*fbm(vec2(p.y*.03,i+9.)))*smoothstep(250.,60.,p.y); float d=ww-abs(p.x-x); if(d>0.) S=vec4(h-22.,8.,clamp(.12+d*.05,0.,.8)*(.6+.6*fbm(p*.06)),1.); }
  }
  if(uLayer==1){
    float w=uKind==0?150.:130.; float i=floor(p.x/w); for(int k=-1;k<=1;k++){ float j=i+float(k), a=h1f(j,6.); float d=pillar(uKind==0?vec2(p.x,mod(p.y+a*300.,280.)):p,(j+.5)*w+(a-.5)*50.,9.+a*13.,j*3.1);
      if(d>0.){ vec3 wo=wor(s*vec2(.05,.03)+a*20.); put(8.+a*12.+sqrt(d)*3.2+wo.z*4.+fbm(s*.12)*3.,ice?5.:4.,0.); } }
    if(ice){ // crystal clusters on the floor
      float j=floor(p.x/86.), a=h1f(j,12.); for(int k=0;k<4;k++){ float b=h1f(j*7.+float(k),3.); vec2 r=vec2(j*86.+43.+(b-.5)*46.,282.); float an=(b-.5)*1.1; vec2 d=vec2(sin(an),-cos(an)); vec2 l=vec2(dot(p-r,vec2(-d.y,d.x)),dot(p-r,d)); float L=(50.+a*80.)*(.5+b*.6), hw=5.+b*6.; float q=min(hw-abs(l.x),(L-l.y)*.45); if(l.y>0.&&q>0.) put(26.+(l.x<hw*.2?q*1.2:q*.35)+b*4.,7.,.04+.14*smoothstep(L,0.,l.y)*a); } }
    if(uKind==3){ // cryo cylinders with sleepers
      float j=floor(p.x/220.); vec2 q=vec2(p.x-j*220.-110.,p.y); float dx=abs(q.x); if(dx<27.&&p.y>70.&&p.y<232.){ float z=sqrt(27.*27.-dx*dx); S=vec4(30.+z,8.,.2+.25*smoothstep(230.,80.,p.y)+.35*smoothstep(3.,0.,abs(q.x+15.)),1.); float bd=length(vec2(q.x*1.25,p.y-128.)); float body=min(bd-8.,max(abs(q.x)-(9.-abs(p.y-165.)*.06),abs(p.y-168.)-30.)); if(body<0.) S.z*=.3; }
      slab(q,vec2(0.,64.),vec2(34.,9.),44.,3.,0.); slab(q,vec2(0.,240.),vec2(34.,11.),44.,3.,0.); if(dx<32.&&dx>26.&&p.y>70.&&p.y<232.&&abs(mod(p.y,54.)-27.)<3.) put(52.,1.,0.); if(dx<3.&&p.y<58.) put(44.,0.,0.); lamp(q,vec2(22.,64.),vec2(3.,2.),50.,1.); }
    if(uKind==0){ // timber props and cable of the old mine
      float j=floor(p.y/170.); vec2 q=vec2(p.x,p.y-j*170.); slab(q,vec2(240.,96.),vec2(300.,5.),22.,2.,2.); seg(q,vec2(60.,140.),vec2(110.,98.),3.5,20.,2.); seg(q,vec2(420.,140.),vec2(370.,98.),3.5,20.,2.); rodY(q,72.,4.,18.,2.); rodY(q,408.,4.,18.,2.); rodY(q,240.,1.2,26.,0.); }
  }
  if(uLayer==2&&uKind!=0){
    float i=floor(p.x/52.); for(int k=-1;k<=1;k++){ float j=i+float(k), a=h1f(j,21.), b=h1f(j,22.); float x=(j+.5)*52.+(a-.5)*30.; float L=(18.+a*a*74.), hw=(7.+b*11.); float t=p.y/L; float d=hw*(1.-t)*(1.+.25*sin(p.y*.3+a*9.))-abs(p.x-x-sin(p.y*.05+a*5.)*3.); if(p.y<L&&d>0.) put(14.+sqrt(d)*3.+fbm(s*.15)*3.,ice?5.:4.,0.);
      float L2=10.+b*b*46.; float y=284.-p.y; d=(hw*1.3)*(1.-y/L2)-abs(p.x-x-20.); if(y<L2&&d>0.) put(14.+sqrt(d)*3.+fbm(s*.15)*3.,ice?5.:4.,0.); }
    float cl=16.+8.*fbm(vec2(p.x*.02,3.)); if(p.y<cl) put(16.+min(cl-p.y,6.)+fbm(s*.1)*5.,4.,0.);
  }
  o=S;
}`;

// the surface: ruined city, dunes, wrecks (the sky has its own program)
const FS_RUIN = PRIM + `
void tower(vec2 p,float cell,float row,float base,float z,float hmin,float hmax){
  float i=floor(p.x/cell); for(int k=-1;k<=1;k++){ float j=i+float(k), a=h1f(j,row), b=h1f(j,row+7.), c=h1f(j,row+13.); if(c<.12) continue;
    float w=cell*(.3+.32*b), x=(j+.5)*cell+(a-.5)*cell*.4, h=mix(hmin,hmax,a*a); float lean=(c>.9?(b-.5)*.35:0.); vec2 q=vec2(p.x-x-lean*(base-p.y),base-p.y);
    float set=q.y>h*.66&&b>.4?.62:1.; float br=(fbm(vec2(q.x*.21+a*30.,row))-.35)*26.+step(.5,fract(q.x*.08+a))*7.*b; float top=h-br; if(abs(q.x)<w*set&&q.y<top&&q.y>-60.){
      float e=min(w*set-abs(q.x),top-q.y); put(z+a*6.+min(e,3.)*.9,b>.55?0.:3.,0.);
      vec2 g=vec2(7.,9.); vec2 u=vec2(q.x+w*2.,q.y); vec2 wi=floor(u/g), f=u-wi*g; if(e>4.&&f.x>1.5&&f.x<5.5&&f.y>2.&&f.y<7.){ float r=h1f(wi.x+j*31.,wi.y+row*17.); if(r<.18) S.w=0.; else S.x-=3.; if(r>.985) S=vec4(S.x,8.,.8,1.); }
      if(mod(q.y,27.)<2.&&e>1.) S.x+=1.4; }
    if(b>.7){ seg(p,vec2(x+w*.3,base-h+8.),vec2(x+w*.3+(a-.5)*6.,base-h-24.-20.*c),.9,z,0.); } }
}
float dune(float x,float a,float b){ return a+sin(x*.011+b)*13.+sin(x*.027+b*2.)*5.+(fbm(vec2(x*.02,b*9.))-.5)*22.; }
void main(){
  vec2 p=v*uSize, s=p+uSeed*31.;
  if(uLayer==1){ tower(p,64.,1.,226.,0.,70.,176.); tower(p,46.,2.,226.,14.,30.,112.); float d=p.y-dune(p.x,212.,2.); if(d>0.) put(40.+min(d,20.)*.5+fbm(s*vec2(.03,.12))*5.,6.,0.); }
  if(uLayer==2){
    float i=floor(p.x/430.), a=h1f(i,3.); vec2 q=vec2(p.x-i*430.-120.-a*110.,p.y-dune(i*430.+120.+a*110.,226.,5.)); float t=(a-.5)*.3; q=mat2(cos(t),-sin(t),sin(t),cos(t))*q; if(a>.5) q.x=-q.x;
    // a burnt-out tank, half buried
    slab(q,vec2(0.,-6.),vec2(38.,9.),20.,3.,0.); if(abs(q.x)+max(0.,(-q.y-12.)*1.6)<36.) slab(q,vec2(0.,-17.),vec2(36.,6.),22.,3.,1.); slab(q,vec2(-3.,-28.),vec2(17.,6.),26.,4.,1.); seg(q,vec2(10.,-28.),vec2(52.,-36.),2.2,27.,1.); disc(q,vec2(-9.,-34.),5.,28.,1.5,0.); for(int k=0;k<6;k++) disc(q,vec2(-29.+float(k)*11.5,-3.),5.4,27.,2.,0.);
    // power line
    float j=floor(p.x/310.); for(int k=0;k<2;k++){ float x=(j+float(k))*310.+40., y0=dune(x,226.,5.); seg(p,vec2(x,y0),vec2(x+5.,y0-112.),2.4,12.,2.); seg(p,vec2(x-13.,y0-98.),vec2(x+21.,y0-102.),1.7,13.,2.); }
    float u=(p.x-j*310.-40.)/310.; float ya=dune(j*310.+40.,226.,5.)-101., yb=dune(j*310.+350.,226.,5.)-101.; if(h1f(j,41.)>.3) for(int k=0;k<2;k++){ float y=mix(ya,yb,u)+(30.+float(k)*9.)*4.*u*(1.-u); if(u>0.&&u<1.&&abs(p.y-y)<.8) put(11.,0.,0.); }
    float d=p.y-dune(p.x,226.,5.); if(d>0.) put(34.+min(d,16.)*.7+3.*sin((p.x*.5+p.y*2.6+8.*fbm(s*.02))*.5)*smoothstep(0.,14.,d)+fbm(s*.1)*3.,6.,0.);
  }
  o=S;
}`;

const FS_SKY = `
in vec2 v; layout(location=0) out vec4 oA; layout(location=1) out vec4 oB; uniform vec2 uSize; uniform float uSeed;
void main(){ vec2 p=v*uSize; float y=p.y/uSize.y;
  vec3 c=mix(vec3(.075,.045,.13),vec3(.30,.09,.16),smoothstep(0.,.42,y)); c=mix(c,vec3(.86,.33,.13),smoothstep(.3,.72,y)); c=mix(c,vec3(1.,.66,.30),smoothstep(.62,.86,y));
  float st=h1(ivec2(p)); if(st>.9975) c+=vec3(.9,.85,1.)*(1.-smoothstep(.1,.4,y))*(.3+.7*h1(ivec2(p)+7));
  // the broken planet
  vec2 q=(p-vec2(352.,92.))/64.; float r=length(q); float sunk=0.;
  if(r<1.){ vec3 n=vec3(q,sqrt(1.-r*r)); vec2 u=n.xy/(.55+n.z)*2.2; float m=fbm(u*2.3+3.), k=rfbm(u*1.5+m*.8); vec3 wo=wor(u*2.6+m);
    vec3 pc=mix(vec3(.34,.13,.10),vec3(.86,.44,.26),m); pc*=.75+.5*fbm(u*7.); pc*=1.-.35*smoothstep(.16,.02,wo.x)*step(.5,wo.z);
    float dl=max(dot(n,normalize(vec3(-.80,.30,.30))),0.); vec3 pl=pc*(.10+1.25*smoothstep(0.,.75,dl)); float fis=smoothstep(.86,.97,k); pl+=vec3(1.,.36,.08)*fis*(1.5-dl)*1.6; pl=pl*1.35;
    pl+=vec3(1.,.5,.3)*pow(1.-n.z,3.)*.35*dl; c=mix(pl,c,.10+.5*smoothstep(.55,.95,y)); }
  c+=vec3(1.,.40,.18)*.20*exp(-max(r-1.,0.)*5.)*step(1.,r)*smoothstep(1.2,-.6,q.x*.9-q.y*.3);
  // ring debris
  { vec2 d=mat2(.93,.36,-.36,.93)*q; float e=length(d*vec2(1.,5.2)); float ring=smoothstep(.10,.0,abs(e-1.72))*.7+smoothstep(.05,.0,abs(e-1.46))*.5; ring*=step(r,1.)*step(d.y,0.)>0.?0.:1.; c+=vec3(.9,.55,.38)*ring*(.35+.65*vn(vec2(atan(d.y*5.2,d.x)*26.,e*9.)))*.55; }
  // smoke banks lit from below
  float cl=fbm(vec2(p.x*.0042,p.y*.021)+fbm(p*.008)*1.4), c2=fbm(vec2(p.x*.0042,p.y*.021+.12)+fbm(p*.008)*1.4); float a=smoothstep(.46,.72,cl)*smoothstep(0.,.25,y)*smoothstep(.95,.55,y);
  c=mix(c,mix(vec3(.16,.07,.12),vec3(1.,.46,.20),clamp((cl-c2)*5.+.30,0.,1.)*(.35+y)),a*.72);
  oA=vec4(sqrt(clamp(c,0.,1.)),1.); oB=vec4(.5,.5,.5,0.); }`;

// the tile map. themes: 0 steel, 1 rock, 2 sand, 3 ice, 4 steel with slime
const FS_TILES = PRIM + `
uniform sampler2D uCell,uSdf; uniform ivec2 uN; uniform int uWrap;
int tc(ivec2 c){ if(uWrap>0) c.x=((c.x%uN.x)+uN.x)%uN.x; else if(c.x<0||c.x>=uN.x) return 1; if(c.y<0) return texelFetch(uCell,ivec2(c.x,0),0).r>.002&&texelFetch(uCell,ivec2(c.x,0),0).r<.006?1:0; if(c.y>=uN.y) c.y=uN.y-1; return int(texelFetch(uCell,c,0).r*255.+.5); }
bool so(ivec2 c){ int t=tc(c); return t==1||t==9||t==5||t==6||t==7; }
void main(){
  vec2 p=v*uSize; ivec2 c=ivec2(floor(p/16.)); vec2 l=p-vec2(c)*16.; int t=tc(c); float d=texture(uSdf,v).r; vec2 s=p+uSeed*53.; bool steel=uKind==0||uKind==4; float X=floor(p.x);
  bool solid=t==1||t==9; float ty=99.; if(solid){ if(!so(c-ivec2(0,1))) ty=l.y; else if(!so(c-ivec2(0,2))) ty=l.y+16.; }
  float by=99.; if(solid&&!so(c+ivec2(0,1))) by=16.-l.y;
  if(solid){
    float deep=mix(1.,.16,smoothstep(6.,40.,d));
    if(steel){
      vec2 b=floor(p/32.); float a=h1f(b.x,b.y); vec2 g=a<.34?vec2(32.):a<.6?vec2(32.,16.):a<.8?vec2(16.,32.):vec2(16.); vec2 i=floor(p/g), q=p-(i+.5)*g; vec2 e=g*.5-abs(q); float pd=min(e.x,e.y), r=h1f(i.x*3.+g.x,i.y*5.+g.y);
      float h=10.+min(pd,1.5)*1.6+r*1.6; float m=r>.72?1.:0.;
      if(length(abs(q)-g*.5+3.5)<1.) h+=1.6;
      if(r<.16&&g.x>16.){ if(abs(q.x)<10.&&abs(q.y)<g.y*.5-4.5) h-=2.+2.*step(.5,fract(p.y*.25)); }
      else if(r<.28&&g.y>16.){ float k=length(q); if(k<9.) h+=k>6.5?1.5:-2.5; }
      else if(r>.55&&r<.66){ if(abs(abs(q.x)-abs(q.y)*g.x/g.y)<1.6&&pd>2.) h+=2.; }
      S=vec4(h,m,0.,deep); if(h1f(float(c.x)*7.,float(c.y)*3.+1.)<.035&&ty>10.&&abs(l.x-8.)<1.&&abs(l.y-8.)<1.) S=vec4(h,8.,.9,1.);
      if(d<1.5) S.x-=2.;
      if(ty<5.){ S=vec4(17.-max(0.,ty-3.)*2.,2.,0.,1.); if(ty<1.) S.x=16.; if(abs(mod(p.x,16.)-8.)<.6&&ty>1.) S.x-=3.; float hz=h1f(floor(p.x/64.),float(c.y)); if(hz<.3&&ty>=1.&&ty<4.) S.y=fract((p.x+ty)*.125)>.5?4.:5.; }
      if(by<3.) S=vec4(13.-by*.4,2.,0.,.9);
      if(uKind==4&&ty<16.){ float dr=vn(vec2(X*.21,float(c.y)*3.)); float len=1.5+dr*dr*15.*step(.35,vn(vec2(X*.045,float(c.y)+9.))); if(ty<len) S=vec4(19.+min(len-ty,2.),7.,.12,1.); }
    } else {
      vec2 wq=vec2(fbm(s*.06),fbm(s*.06+30.))*.9; bool ic=uKind==3; vec3 wo=wor(s*vec2(ic?.052:.062,ic?.052:.088)+wq); float jt=smoothstep(.03,.16,wo.y-wo.x);
      float h=6.+7.*sqrt(clamp(d/9.,0.,1.))+(wo.z-.5)*6.*jt-3.*(1.-jt)+3.*fbm(s*.16); float m=wo.z>.62?1.:0.;
      if(ic){ vec3 w2=wor(s*.11+4.); h=8.+6.*sqrt(clamp(d/9.,0.,1.))+(w2.z-.5)*3.+dot(fract(s*.052+wq)-.5,vec2(cos(wo.z*20.),sin(wo.z*20.)))*9.; m=wo.z>.5?1.:0.; }
      if(uKind==2) h+=1.6*sin(s.y*.55+fbm(s*.03)*9.);
      S=vec4(h,m,0.,deep);
      if(uKind==1&&h1f(floor(s.x*.35),floor(s.y*.35))>.9988&&d>5.) S=vec4(h+2.,8.,.3,1.);
      if(t==9){ float g=fbm(s*.05+wo.z); S=vec4(15.+(wo.z-.5)*2.5*jt,7.,.07+.10*smoothstep(.55,.75,g),max(deep,.8)); if(ty<2.) S=vec4(17.,6.,.05,1.); }
      else { float cap=(uKind==1?1.5:3.)+3.5*vn(vec2(X*.19,float(c.y)*7.))+(ic?2.:0.); if(ty<cap) S=vec4(16.-ty*.5+(uKind==2?sin(X*.6)*.6:0.)+fbm(s*.3)*1.5,2.,0.,1.); }
      if(by<3.) S.x-=3.-by;
    }
  } else if(t==2){
    bool L=tc(c-ivec2(1,0))!=2, R=tc(c+ivec2(1,0))!=2;
    if(l.y<5.){ float h=16.; if(steel||uKind==3){ if(l.y>1.&&l.y<4.&&mod(X,4.)>1.) h=11.; } else { h-=step(abs(l.x-8.),.6)*3.; h+=vn(vec2(p.x*.2,p.y*1.4))*1.5; } S=vec4(h,3.,0.,1.); if((L&&l.x<2.)||(R&&l.x>14.)) S=vec4(18.,4.,0.,1.); if(uKind==3&&l.y<1.+2.*vn(vec2(X*.3,2.))) S=vec4(18.,2.,0.,1.); }
    else if((L&&abs(l.x-(l.y-4.))<1.2&&l.x<9.)||(R&&abs(16.-l.x-(l.y-4.))<1.2&&l.x>7.)) S=vec4(8.,0.,0.,.8);
  } else if(t==0){
    // what grows on floors and hangs from ceilings
    if(uKind==3&&so(c-ivec2(0,1))&&tc(c-ivec2(0,1))!=5){ float i=floor(X/4.), a=h1f(i,float(c.y)+5.); if(a>.45){ float L=(a-.45)*24., w=1.9*(1.-l.y/L); if(l.y<L&&abs(X-i*4.-1.5)<w+.2) S=vec4(10.+w,7.,.16,1.); } }
    if(uKind==1&&so(c-ivec2(0,1))){ float i=floor(X/7.), a=h1f(i,float(c.y)+5.); if(a>.55){ float L=(a-.55)*20., w=3.2*(1.-l.y/L); if(l.y<L&&abs(X-i*7.-3.)<w) S=vec4(8.+w,1.,0.,.9); } }
    if(uKind==2&&so(c+ivec2(0,1))){ float i=floor(X/3.), a=h1f(i,float(c.y)+8.); float g=vn(vec2(p.x*.03,4.)); if(g>.55&&a>.4){ float L=(a-.3)*11.; float sw=(16.-l.y)*(.3*(a-.7)); if(16.-l.y<L&&abs(X-i*3.-1.-sw)<.6) S=vec4(8.,3.,0.,1.); } if(a>.985&&length(vec2(X-i*3.-1.,16.-l.y))<2.6) S=vec4(11.,1.,0.,1.); }
    if(uKind==4&&so(c-ivec2(0,1))){ float a=h1f(X,float(c.y)+5.); if(a>.86&&l.y<(a-.86)*80.) S=vec4(9.,7.,.1,1.); }
    if(steel&&so(c-ivec2(0,1))&&!so(c+ivec2(0,1))&&h1f(floor(p.x/48.),float(c.y))>.5&&l.y<5.){ float q=abs(l.y-2.5); S=vec4(4.+sqrt(max(0.,6.3-q*q)),3.,0.,.8); if(mod(X,24.)<2.) S.x+=1.5; }
  }
  o=S;
}`;

// height picture -> albedo, normal, emission, shade
const FS_RELIEF = `
in vec2 v; layout(location=0) out vec4 oA; layout(location=1) out vec4 oB; uniform sampler2D uH; uniform vec2 uSize; uniform vec3 uC[10]; uniform vec3 uKey; uniform vec4 uMix; uniform float uSeed;
float h0; vec2 px;
float HH(vec2 d){ vec4 t=textureLod(uH,v+d*px,0.); return t.w>0.?t.r:h0-3.5; }
float HF(vec2 d){ vec4 t=textureLod(uH,v+d*px,0.); return t.w>0.?t.r:-40.; }
void main(){ px=1./uSize; vec4 c=textureLod(uH,v,0.); if(c.w<=0.){ oA=vec4(0.); oB=vec4(.5,.5,0.,0.); return; }
  vec2 p=v*uSize, s=p+uSeed*17.; h0=c.r; int m=int(c.g+.5);
  float a=HH(vec2(1,0)), b=HH(vec2(-1,0)), d=HH(vec2(0,1)), e=HH(vec2(0,-1));
  vec3 N=normalize(vec3(clamp(b-a,-6.,6.),clamp(e-d,-6.,6.),2.4)); float cv=h0-(a+b+d+e)*.25;
  float ao=0.; for(int i=0;i<8;i++){ float an=float(i)*.785+.3; vec2 u=vec2(cos(an),sin(an)); ao+=clamp((HF(u*2.)-h0)*.4-.15,0.,1.)+clamp((HF(u*6.)-h0)/6.-.1,0.,1.)+clamp((HF(u*15.)-h0)/15.-.08,0.,1.); } ao=1./(1.+ao*.17);
  float sh=1.; vec2 kd=normalize(uKey.xy+vec2(1e-4)); float rise=uKey.z/max(.05,length(uKey.xy)); for(int i=1;i<22;i++){ float t=float(i)*1.7; sh=min(sh,1.-clamp((HF(kd*t)-h0-rise*t-.6)*.5,0.,1.)); }
  vec3 al=uC[m]; float n=fbm(s*.21), n2=fbm(s*.045+9.); al*=.68+.42*n+.3*(n2-.3);
  if(m<5&&c.z<=0.){ float ru=smoothstep(.5,.7,fbm(vec2(s.x*.10,s.y*.032))+.12*(n-.5)); al=mix(al,uC[9]*(.6+.8*n),ru*uMix.x); al*=1.-.3*uMix.x*smoothstep(.55,.8,vn(vec2(s.x*.5,s.y*.04))); }
  al=mix(al,al*1.8+.035,clamp(cv*.45,0.,1.)*uMix.y); al*=1.-clamp(-cv*.22,0.,.55);
  vec3 g=sqrt(clamp(al,0.,1.)); float di=(h1(ivec2(p))-.5)*.7; g=floor(g*uMix.z+.5+di)/uMix.z;
  oA=vec4(g,1.); oB=vec4(N.xy*.5+.5,clamp(c.z,0.,1.),clamp(ao*mix(.42,1.,sh)*c.w,0.,1.)); }`;

// ---------------- GLSL: live picture ----------------
const STAGE = `
uniform sampler2D uA0,uB0,uA1,uB1,uA2,uB2,uTA,uTB,uCell,uFore;
uniform vec4 uP0,uP1,uP2,uTl,uFo; uniform vec2 uCam; uniform vec3 uAT,uAB,uKeyC,uKeyD,uHz0,uHz1,uTAmb,uLq0,uLq1,uLq2; uniform vec4 uFg,uSt; uniform vec4 uGap[4]; uniform vec2 uCn; uniform float uSpeed,uTilesOn;
// uFg: haze on the three layers, emission. uSt: light on the layers, sun shafts, front, mist
float N(vec2 p){ return texture(uNoi,p).g; }
vec3 lay(sampler2D A,sampler2D B,vec2 u,vec3 amb,vec3 L,vec3 ld,float k,out float al){
  vec4 a=texture(A,u); al=a.a; if(a.a<.004) return vec3(0.); vec4 b=texture(B,u); vec3 c=a.rgb/a.a; c*=c; vec2 q=b.xy*2.-1.; q.x*=mod(floor(u.x),2.)>.5?-1.:1.; vec3 n=vec3(q,sqrt(max(.03,1.-dot(q,q))));
  float kl=max(dot(n,uKeyD),0.), pl=max(dot(n,normalize(vec3(ld.xy,ld.z+.4))),0.);
  return c*(amb*b.a+uKeyC*kl*b.a+L*k*(.25+1.1*pl)*(.4+.6*b.a))+c*b.z*uFg.w; }
vec3 liquid(vec2 p,float top,vec3 bg,vec3 L){
  vec2 q=floor(p)+.5; float wv=sin(uT*4.8+q.x*.18)*1.2+sin(uT*3.-q.x*.07)*1.1+2.5; float d=q.y-top-wv; if(d<0.) return bg;
  vec2 f=vec2(q.x*.011+uT*.02,q.y*.026-uT*.012); float n=N(f+N(f*1.7+uT*.01)*.25), n2=N(f*3.1-uT*.03);
  float hot=smoothstep(.36,.72,n)*.8+n2*.35-d*.012; vec3 c=mix(uLq0,uLq1,clamp(hot*1.3,0.,1.)); c=mix(c,uLq2,smoothstep(.72,1.05,hot)); c=mix(c,uLq2,smoothstep(2.4,.4,d)); c+=uLq2*.5*step(d,1.);
  float bb=fract(sin(dot(vec2(floor(q.x/3.),floor(uT*2.+q.x*.13)),vec2(12.9898,78.233)))*43758.5); c+=uLq2*step(.985,bb)*smoothstep(9.,2.,d); return c*(1.35-.3*smoothstep(0.,60.,d))+L*.12*uLq1; }
vec3 stage(vec2 w,vec3 L,vec3 ld){
  vec2 s=w-uCam; float y=clamp(s.y/270.,0.,1.); vec3 amb=mix(uAT,uAB,y), hz=mix(uHz0,uHz1,y); float a;
  float mist=N(vec2((s.x+uCam.x*.3)*.0011+uT*.006,s.y*.0032+uT*.002))*.65+N(vec2((s.x+uCam.x*.45)*.0027-uT*.009,s.y*.007))*.35; mist=smoothstep(.3,.75,mist);
  vec2 u0=(s+uP0.xy)*uP0.zw; vec3 c=lay(uA0,uB0,u0,amb,L,ld,uSt.x*.45,a); c=mix(c,hz*(.7+.6*mist),uFg.x*(.55+.45*y));
  if(uSt.y>0.){ // sun shafts falling through the smoke
    float r=(s.x+s.y*.62+uCam.x*.12)*.0042; float b=N(vec2(r,.31+uT*.004))*N(vec2(r*2.3+.4,.7-uT*.006)); c+=uKeyC*uSt.y*smoothstep(.24,.5,b)*(1.-y*.7)*.2; }
  vec3 m=lay(uA1,uB1,(s+uP1.xy)*uP1.zw,amb,L,ld,uSt.x*.75,a); c=mix(c,mix(m,hz*(.6+.6*mist),uFg.y*(.6+.4*y)),a);
  c+=hz*mist*uSt.w*(.3+y);
#ifndef LITE
  if(uSpeed>0.){ vec3 q=vec3(0.); float qa=0.; for(int i=0;i<4;i++){ float b; vec3 e=lay(uA2,uB2,(s+uP2.xy+vec2(uSpeed*(float(i)-1.5),0.))*uP2.zw,amb,L,ld,uSt.x,b); q+=e*b; qa+=b; } a=qa*.25; m=qa>0.?q/qa:vec3(0.); } else
#endif
  m=lay(uA2,uB2,(s+uP2.xy)*uP2.zw,amb,L,ld,uSt.x,a); c=mix(c,mix(m,hz*.8,uFg.z),a);
  if(uTilesOn>0.){
    vec2 tw=w+uTl.xy; vec2 u=tw*uTl.zw; vec2 ts=vec2(textureSize(uTA,0)); vec2 cs=tw/16.; bool gap=false; for(int i=0;i<4;i++) if(w.x>=uGap[i].x&&w.x<uGap[i].y&&w.y>uGap[i].z){ gap=true; c=liquid(tw,uGap[i].z,c*.4,L); }
    if(!gap&&(uCn.x<0.||(cs.x>=0.&&cs.x<uCn.x))&&cs.y>=-1.){
      float n=abs(uCn.x); ivec2 ci=ivec2(int(mod(floor(cs.x),n)),int(clamp(floor(cs.y),0.,uCn.y-1.))); if(int(texelFetch(uCell,ci,0).r*255.+.5)==4){ int k=0; for(;k<12&&ci.y-k>0;k++) if(int(texelFetch(uCell,ci-ivec2(0,k+1),0).r*255.+.5)!=4) break; c=liquid(tw,float(ci.y-k)*16.,c,L); }
      vec2 su=sharp(u,ts); m=lay(uTA,uTB,su,uTAmb,L,ld,1.,a); c=mix(c,m,a); } }
  return c; }
vec3 front(vec3 c,vec2 w,vec3 L){ if(uSt.z<=0.) return c; vec2 s=w-uCam; vec2 u=(s+uFo.xy)*uFo.zw, e=uFo.zw*1.5; float a=texture(uFore,u).a*.34+(texture(uFore,u+e).a+texture(uFore,u-e).a+texture(uFore,u+vec2(e.x,-e.y)).a+texture(uFore,u+vec2(-e.x,e.y)).a)*.165; vec3 hz=mix(uHz0,uHz1,clamp(s.y/270.,0.,1.)); return mix(c,hz*.05+L*.03,a*.95); }
`;

// ---------------- looks ----------------
const lin = (h) => { const n = parseInt(h.slice(1), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255].map(v => (v / 255) ** 2); };
const pal = (...c) => c.map(lin).flat();
// colours: 0 body, 1 second body, 2 painted, 3 bare/plank, 4 stone or stripe light, 5 ice or stripe dark, 6 loose, 7 slime/crystal, 8 glow, 9 rust
const LOOK = {
  works: { fs: 'hall', kind: 0, col: pal('#4b5054', '#6a5f56', '#7c4a34', '#8a8378', '#e0a62c', '#1c1a1b', '#8a6a4a', '#88aa44', '#ff9a3c', '#6d3318'),
    top: [.10, .15, .20], bot: [.24, .13, .09], key: [.35, .75, .55], keyC: [.55, .24, .09], hz0: [.012, .022, .032], hz1: [.12, .042, .016], fog: [.46, .40, .06, 1.25], st: [1, 0, 1, .16],
    tile: [.10, .105, .13], spr: [.62, .60, .62], lamp: ['#ffb060', '#ff5a3c', '#7fd8ff'], fogK: .10, exp: 1.08, sat: 1.05, mix: [.6, .8, 26, 0] },
  core: { fs: 'hall', kind: 1, col: pal('#465457', '#566a66', '#3f6b5c', '#8a9a92', '#e0b43c', '#14201c', '#6a7470', '#88ffaa', '#7dffb0', '#5a3a22'),
    top: [.10, .15, .17], bot: [.10, .22, .17], key: [-.3, .5, .7], keyC: [.12, .42, .26], hz0: [.012, .028, .030], hz1: [.022, .10, .062], fog: [.44, .36, .06, .85], st: [1, 0, 1, .16],
    tile: [.15, .18, .18], spr: [.62, .68, .66], lamp: ['#7dffb0', '#ffb060'], fogK: .10, exp: 1.08, sat: 1.05, mix: [.4, .8, 26, 0] },
  toxic: { fs: 'hall', kind: 2, col: pal('#4a5150', '#5b5a4c', '#8a7a34', '#7f8a76', '#e6c23a', '#17190f', '#6a6a50', '#a8f04a', '#c8ff5a', '#5a3a1c'),
    top: [.13, .11, .22], bot: [.15, .23, .08], key: [-.35, .7, .55], keyC: [.24, .44, .07], hz0: [.024, .018, .046], hz1: [.050, .105, .020], fog: [.46, .34, .06, .72], st: [1, 0, 1, .2],
    tile: [.17, .18, .16], spr: [.64, .68, .60], lamp: ['#ffb060', '#c8ff5a', '#b07aff'], fogK: .11, exp: 1.08, sat: 1.06, mix: [.55, .8, 26, 0] },
  reactor: { fs: 'hall', kind: 3, col: pal('#49504a', '#5b5a4c', '#6b7a34', '#7f8a76', '#e6c23a', '#17190f', '#6a6a50', '#a8f04a', '#d8ff70', '#5a3a1c'),
    top: [.13, .13, .20], bot: [.18, .25, .09], key: [.1, .1, .95], keyC: [.22, .34, .06], hz0: [.026, .026, .044], hz1: [.060, .115, .024], fog: [.34, .34, .06, .80], st: [1, 0, 1, .2],
    tile: [.17, .18, .16], spr: [.64, .68, .60], lamp: ['#d8ff70', '#b07aff', '#ffb060'], fogK: .11, exp: 1.08, sat: 1.06, mix: [.5, .8, 26, 0] },
  lift: { fs: 'hall', kind: 4, col: pal('#3c4a56', '#51606a', '#5a6670', '#8a969e', '#e6b23a', '#14181c', '#c8dae4', '#9fdcff', '#ffc070', '#4a3426'),
    top: [.10, .16, .25], bot: [.10, .16, .25], key: [-.3, -.6, .7], keyC: [.16, .26, .42], hz0: [.014, .028, .052], hz1: [.020, .040, .070], fog: [.48, .30, .05, 1.3], st: [1, 0, 1, .16],
    tile: [.16, .20, .26], spr: [.62, .68, .76], lamp: ['#ffc070', '#7fd8ff'], fogK: .10, exp: 1.08, sat: 1.04, mix: [.35, .9, 26, 0] },
  shaft: { fs: 'cave', kind: 0, col: pal('#4a4038', '#5a4c42', '#7a5432', '#9a7a52', '#5e4c44', '#6a5a52', '#8a7464', '#ff9a50', '#ffb050', '#5a2a18'),
    top: [.12, .11, .19], bot: [.12, .10, .18], key: [-.5, -.45, .7], keyC: [.17, .12, .16], hz0: [.020, .016, .036], hz1: [.030, .018, .032], fog: [.48, .26, .06, 1.5], st: [1.1, 0, 0, .22],
    tile: [.16, .15, .20], spr: [.64, .60, .64], lamp: ['#ffb050'], fogK: .14, exp: 1.1, sat: 1.05, mix: [.15, .7, 26, 0] },
  magma: { fs: 'cave', kind: 1, col: pal('#4a3a36', '#5c443c', '#7a5432', '#8a6a52', '#5a3c34', '#6a4a40', '#6a4a3a', '#ff9a50', '#ff7a24', '#6a2a14'),
    top: [.10, .07, .13], bot: [.34, .13, .05], key: [.1, .85, .45], keyC: [.95, .30, .07], hz0: [.030, .012, .026], hz1: [.30, .075, .016], fog: [.40, .28, .06, 1.9], st: [1, 0, 0, .26],
    tile: [.17, .13, .15], spr: [.68, .56, .54], lamp: ['#ff7a24'], fogK: .10, exp: 1.06, sat: 1.05, mix: [.2, .7, 26, 0] },
  ice: { fs: 'cave', kind: 2, col: pal('#3e5468', '#506a80', '#cfe6f4', '#7a94a8', '#3c5268', '#5c86a8', '#e8f6ff', '#8fd8ff', '#9fe8ff', '#54402e'),
    top: [.12, .20, .34], bot: [.09, .13, .26], key: [-.35, -.65, .65], keyC: [.24, .42, .62], hz0: [.030, .070, .125], hz1: [.030, .046, .100], fog: [.42, .26, .06, .75], st: [1.1, 0, 1, .2],
    tile: [.20, .26, .36], spr: [.66, .72, .82], lamp: ['#ffb868', '#7fe0ff'], fogK: .10, exp: 1.06, sat: 1.05, mix: [.0, .9, 28, 0] },
  icecore: { fs: 'cave', kind: 3, col: pal('#46586a', '#566c80', '#cfe6f4', '#7a94a8', '#34485c', '#50789a', '#e8f6ff', '#8fd8ff', '#8fecff', '#54402e'),
    top: [.10, .18, .32], bot: [.09, .15, .28], key: [-.2, -.5, .8], keyC: [.20, .38, .56], hz0: [.022, .060, .110], hz1: [.026, .066, .120], fog: [.46, .24, .06, .62], st: [1.1, 0, 1, .2],
    tile: [.20, .26, .36], spr: [.66, .72, .82], lamp: ['#7fe0ff', '#ffb868'], fogK: .10, exp: 1.06, sat: 1.05, mix: [.1, .9, 28, 0] },
  surface: { fs: 'ruin', kind: 0, sky: true, col: pal('#5a4644', '#76584a', '#6a4a36', '#6e5450', '#c8a060', '#241a18', '#b87a48', '#b87a48', '#ffb060', '#6a3018'),
    top: [.26, .17, .26], bot: [.46, .24, .17], key: [-.66, -.36, .45], keyC: [1.15, .52, .22], hz0: [.16, .05, .06], hz1: [.62, .23, .085], fog: [0, .50, .10, 1.05], st: [.9, 1, 1, .10],
    tile: [.42, .30, .30], spr: [.92, .78, .74], lamp: ['#ffb060'], fogK: .03, exp: 1.04, sat: 1.04, mix: [.25, .7, 28, 0] }
};
const BY_BACK = { sand: 'surface', rock: 'shaft', metal: 'works', core: 'core', magma: 'magma', ice: 'ice', icecore: 'icecore', liftshaft: 'lift', toxic: 'toxic', reactor: 'reactor' };
const TILE_COL = {
  sand: [2, pal('#7a5236', '#925f3c', '#e0a868', '#8a7048', '#c8a060', '#241a18', '#e0a868', '#e0a868', '#ffb060', '#6a3018'), [.1, .6, 24, 0]],
  rock: [1, pal('#50433c', '#66554a', '#8c7564', '#8a6a48', '#6a5a50', '#3a302c', '#8c7564', '#ff9a50', '#ffa040', '#5a2a18'), [.1, .7, 24, 0]],
  metal: [0, pal('#4c4e52', '#60585a', '#8d8478', '#857a6c', '#e6ac2c', '#1a1819', '#8a6a4a', '#88aa44', '#ff6a3c', '#74381c'), [.6, .8, 24, 0]],
  core: [0, pal('#48565a', '#586a68', '#92a69c', '#7c8a84', '#e0b43c', '#14201c', '#6a7470', '#88ffaa', '#7dffb0', '#5e4026'), [.4, .8, 24, 0]],
  ice: [3, pal('#3f5a74', '#54789a', '#e4f4ff', '#7f98ac', '#a8c0d0', '#2a3c4e', '#f0faff', '#8ed4f6', '#9fe8ff', '#54402e'), [.0, .7, 26, 0]],
  toxic: [4, pal('#4a4e4a', '#5c5a4e', '#8e9678', '#7a7a60', '#e6c23a', '#17190f', '#6a6a50', '#9be83c', '#c8ff5a', '#6a4420'), [.55, .8, 24, 0]]
};
const LIQ = {
  magma: [lin('#8a1c04').map(v => v * .9), lin('#ff5a10').map(v => v * 1.5), [2.6, 1.15, .26]],
  cryo: [lin('#082a4a'), lin('#1f78b8').map(v => v * .8), [.30, .95, 1.35]],
  acid: [lin('#1c4a06'), lin('#5ac814').map(v => v * 1.1), [.75, 1.45, .22]]
};

// ---------------- instance ----------------
const FX = window.UnderFX = { on: false };
let F = null, h = null, gl = null, anchor, src, sctx, ov, octx, K = 2, look = null, lay = [], tiles = null, foreTex = null, cellTex = null, blank = null, ovUsed = false;
const st = { cam: [0, 0], gaps: new Float32Array(16), dist: 0, speed: 0, view: [0, 0, 1] };

FX.init = function (canvas) {
  if (!window.Forge) return false;
  anchor = canvas;
  src = document.createElement('canvas'); K = 2; src.width = (VW + 32) * K; src.height = (VH + 32) * K; sctx = src.getContext('2d');
  F = Forge.create({ source: src, anchor: canvas, layer: true, pixelated: true, name: 'underworks', z: 1, maxPixels: 2.2e6, lightDiv: 4, shadows: 12,
    stage: { key: 'uw', glsl: STAGE, bind } });
  if (!F) return false;
  h = F.helpers; gl = F.gl;
  blank = h.mkTex(1, 1, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.NEAREST, null, new Uint8Array(4));
  ov = document.createElement('canvas'); Object.assign(ov.style, { position: 'fixed', pointerEvents: 'none', zIndex: 2 }); canvas.parentNode.insertBefore(ov, F.canvas.nextSibling); octx = ov.getContext('2d');
  F.onstop = () => { FX.on = false; if (ov) ov.remove(); if (FX.onstop) FX.onstop(); };
  FX.on = true; FX.F = F;
  try { F.warm(); for (const k of ['cave', 'hall', 'ruin', 'sky', 'tiles', 'relief']) F.prewarm('uw-' + k, h.QUAD_VS, prgm(k)); }
  catch (e) { console.warn(e); F.stop(e.message); return false; }
  return true;
};
function prgm(k) { return h.HEAD + h.NOISE + { cave: FS_CAVE, hall: FS_HALL, ruin: FS_RUIN, sky: FS_SKY, tiles: FS_TILES, relief: FS_RELIEF }[k]; }
const use = (k) => h.use(F.prog('uw-' + k, h.QUAD_VS, prgm(k)));

FX.resize = function () {
  if (!F || F.dead) return;
  F.resize(VW, VH);
  const r = anchor.getBoundingClientRect(), dpr = Math.min(2.5, window.devicePixelRatio || 1);
  ov.width = Math.round(r.width * dpr); ov.height = Math.round(r.height * dpr); Object.assign(ov.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px', height: r.height + 'px' });
};

const free = (...t) => t.forEach(x => x && gl.deleteTexture(x));
function relief(w, hgt, fill, col, key, mix, seed, linear) {
  w = Math.min(w, gl.getParameter(gl.MAX_TEXTURE_SIZE)); gl.disable(gl.BLEND);
  const hm = h.hdr(w, hgt); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.NEAREST); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.NEAREST);
  const hf = h.fbo(hm); h.bind(hf, w, hgt); fill(w, hgt); h.tri();
  const A = h.mkTex(w, hgt, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, null, gl.MIRRORED_REPEAT), B = h.mkTex(w, hgt, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, null, gl.MIRRORED_REPEAT), f = h.fbo(A, B);
  h.bind(f, w, hgt); use('relief'); h.tex(0, 'uH', hm); h.f2('uSize', w, hgt); gl.uniform3fv(h.cur.uC, new Float32Array(col)); h.f3('uKey', key); h.f4('uMix', ...mix); h.f1('uSeed', seed); h.tri();
  gl.deleteFramebuffer(hf); gl.deleteFramebuffer(f); gl.deleteTexture(hm);
  return { A, B, w, h: hgt };
}

const FACT = [.1, .28, .55];
const tintOf = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16) / 255);
// back: name of the backdrop, L: level or null, opt: {range:[x,y], wrap}
FX.section = function (back, L, opt = {}) {
  if (!FX.on) return;
  try { build(back, L, opt); } catch (e) { console.warn(e); F.stop(e.message); }
};
function build(back, L, opt) {
  const name = BY_BACK[back] || 'works', k = look = LOOK[name], seed = 1 + name.length;
  for (const l of lay) free(l.A, l.B); if (tiles) free(tiles.A, tiles.B); free(foreTex, cellTex); tiles = foreTex = cellTex = null;
  F.reset(); F.noOccluder();
  const rx = opt.range ? opt.range[0] : Math.max(0, L.pw - VW), ry = opt.range ? opt.range[1] : Math.max(0, L.ph - VH), kn = Math.hypot(...k.key), key = k.key.map(v => v / kn);
  k.keyN = key;
  lay = FACT.map((f, i) => {
    const w = Math.min(4096, Math.ceil(VW + rx * f + MARGIN * 2)), hh = Math.min(4096, Math.ceil(VH + ry * f + MARGIN * 2));
    if (k.sky && i === 0) {
      const w2 = w * 2, h2 = hh * 2, A = h.mkTex(w2, h2, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, null, gl.MIRRORED_REPEAT), B = h.mkTex(w2, h2, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, null, gl.MIRRORED_REPEAT), fb = h.fbo(A, B);
      gl.disable(gl.BLEND); h.bind(fb, w2, h2); use('sky'); h.f2('uSize', w, hh); h.f1('uSeed', seed); h.tri(); gl.deleteFramebuffer(fb); return { A, B, w, h: hh, f: .03 };
    }
    const r = relief(w, hh, (a, b) => { use(k.fs); h.f2('uSize', a, b); h.i1('uKind', k.kind); h.i1('uLayer', i); h.f1('uSeed', seed); }, k.col, key, k.mix, seed + i);
    r.f = f; return r;
  });
  if (L) bakeTiles(L, !!opt.wrap, seed, key);
  if (opt.fore) { gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, false); foreTex = gl.createTexture(); gl.bindTexture(gl.TEXTURE_2D, foreTex); gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, opt.fore); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE); foreTex.w = opt.fore.width; foreTex.h = opt.fore.height; }
  st.liq = LIQ[opt.liquid || 'magma'];
  const dust = { surface: [.50, .27, .13], ice: [.60, .72, .82], icecore: [.60, .72, .82], lift: [.5, .6, .7] }[name] || [.17, .145, .125];
  F.fx.dustColor = dust; F.fx.smokeColor = name === 'ice' || name === 'icecore' ? [.10, .115, .14] : [.05, .044, .042]; F.fx.debrisColor = [.10, .085, .07];
  F.tones = { dark: [.05, .044, .042], dust, frost: [.62, .76, .86], toxic: [.20, .42, .07] };
  Object.assign(F.look, { amb: k.spr, partAmb: k.spr.map(v => v * .75), fog: [k.fogK, k.fogK, k.fogK], relief: 1.6, rim: 1.1, keep: .8, gain: 1, unitH: 26, srcStep: K, bloom: .75, threshold: .8, exposure: k.exp, saturation: k.sat * 1.04, contrast: .22, vignette: .62, grain: .026, aberration: .12, cloud: 0,
    sharp: .1, streak: .42, streakTint: tintOf(k.lamp[0]), shaft: k.sky ? .07 : .035, shaftTint: k.keyC.map((v) => v / Math.max(...k.keyC)), shade: [.92, .98, 1.12], light: [1.05, 1, .94], wind: name === 'surface' ? [-9, 0] : [0, 0], sunScreen: [k.keyN[0], k.keyN[1]], ringSquash: 1 });
}
function bakeTiles(L, wrap, seed, key) {
  const n = L.w * L.h, cells = new Uint8Array(n * 4); for (let i = 0; i < n; i++) cells[i * 4] = L.tiles[i];
  cellTex = h.mkTex(L.w, L.h, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE, gl.NEAREST, null, cells);
  // signed distance on a grid of 4 px, extended so the map edge counts as solid
  const q = 4, P = 2, gw = (L.w + P * 2) * q, gh = (L.h + P * 2) * q, ins = new Uint8Array(gw * gh), so = (x, y) => { if (wrap) x = (x + L.w) % L.w; if (x < 0 || x >= L.w) return 1; const c = L.tiles[Math.max(0, Math.min(L.h - 1, y)) * L.w + x]; return y < 0 && c !== 1 ? 0 : c === 1 || c === 9 || (c >= 5 && c <= 7) ? 1 : 0; };
  for (let y = 0; y < gh; y++) for (let x = 0; x < gw; x++) ins[y * gw + x] = so((x >> 2) - P, (y >> 2) - P);
  const sd = Forge.sdf(ins, gw, gh), out = new Float32Array(L.w * q * L.h * q * 4); for (let y = 0; y < L.h * q; y++) for (let x = 0; x < L.w * q; x++) out[(y * L.w * q + x) * 4] = sd[(y + P * q) * gw + x + P * q] * q;
  const sdf = h.mkTex(L.w * q, L.h * q, gl.RGBA16F, gl.RGBA, gl.FLOAT, gl.LINEAR, null, out);
  const tc = TILE_COL[L.themeName] || TILE_COL.metal;
  tiles = relief(L.pw, L.ph, (a, b) => { use('tiles'); h.f2('uSize', a, b); h.i1('uKind', tc[0]); h.i1('uLayer', 0); h.f1('uSeed', seed); h.tex(0, 'uCell', cellTex); h.tex(1, 'uSdf', sdf); gl.uniform2i(h.cur.uN, L.w, L.h); h.i1('uWrap', wrap ? 1 : 0); }, tc[1], key, tc[2], seed);
  tiles.L = L; tiles.wrap = wrap; free(sdf);
  if (!wrap) FX.solids(L); else { gl.bindTexture(gl.TEXTURE_2D, tiles.A); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); gl.bindTexture(gl.TEXTURE_2D, tiles.B); gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.REPEAT); }
}
// the map changed for good (floor frozen or molten): bake its picture again
FX.retile = function (L) { if (!FX.on) return; free(cellTex); if (tiles) free(tiles.A, tiles.B); tiles = cellTex = null; bakeTiles(L, false, 1, look.keyN); };
// tiles that stop light; call again when the map changes
FX.solids = function (L) {
  if (!FX.on || !L) return;
  const n = L.w * L.h, W4 = L.w * 4, e = new Uint8Array(n * 16); // 4 x 4 cells a tile
  for (let y = 0; y < L.h; y++) for (let x = 0; x < L.w; x++) { const t = L.tiles[y * L.w + x], s = t === 1 || t === 9 || (t >= 5 && t <= 7) ? 255 : 0; for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) e[(y * 4 + j) * W4 + x * 4 + i] = t === 2 ? (j === 0 ? 150 : 0) : s; }
  F.occluder(e, W4, L.h * 4, 0, 0, L.pw, L.ph, 200, 7);
  if (cellTex && tiles && tiles.L === L) { const c = new Uint8Array(n * 4); for (let i = 0; i < n; i++) c[i * 4] = L.tiles[i]; gl.activeTexture(gl.TEXTURE0); gl.bindTexture(gl.TEXTURE_2D, cellTex); gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, L.w, L.h, gl.RGBA, gl.UNSIGNED_BYTE, c); }
};

function bind(_, q) {
  const k = look; if (!k || !lay.length) return;
  for (let i = 0; i < 3; i++) { const l = lay[i]; q.tex(4 + i * 2, 'uA' + i, l.A); q.tex(5 + i * 2, 'uB' + i, l.B); q.f4('uP' + i, st.scroll[0] * l.f + MARGIN, st.scroll[1] * l.f + MARGIN, 1 / l.w, 1 / l.h); }
  q.tex(10, 'uTA', tiles ? tiles.A : blank); q.tex(11, 'uTB', tiles ? tiles.B : blank); q.tex(12, 'uCell', cellTex || blank); q.tex(13, 'uFore', foreTex || blank);
  q.f1('uTilesOn', tiles ? 1 : 0); q.f4('uTl', st.dist, st.down, tiles ? 1 / tiles.w : 1, tiles ? 1 / tiles.h : 1); q.f2('uCn', tiles ? (tiles.wrap ? -tiles.L.w : tiles.L.w) : 1, tiles ? tiles.L.h : 1);
  q.f4('uFo', foreTex ? st.scroll[0] * 1.35 : 0, 0, foreTex ? 1 / foreTex.w : 1, foreTex ? 1 / foreTex.h : 1);
  q.f2('uCam', st.cam[0], st.cam[1]); q.f3('uAT', k.top); q.f3('uAB', k.bot); q.f3('uKeyC', k.keyC); q.f3('uKeyD', k.keyN); q.f3('uHz0', k.hz0); q.f3('uHz1', k.hz1); q.f3('uTAmb', k.tile);
  q.f3('uLq0', st.liq[0]); q.f3('uLq1', st.liq[1]); q.f3('uLq2', st.liq[2]); q.f4('uFg', ...k.fog); q.f4('uSt', k.st[0], k.st[1], foreTex ? k.st[2] : 0, k.st[3]); q.f1('uSpeed', st.speed);
  if (h.cur.uGap) gl.uniform4fv(h.cur.uGap, st.gaps);
}

// Start a frame. camX/camY: top left of the view in the world (fractions allowed), zoom around the centre.
// Returns a 2D context whose units are world pixels.
FX.begin = function (camX, camY, scrollX, scrollY, zoom, shakeX, shakeY, o = {}) {
  const x = camX + shakeX, y = camY + shakeY; st.cam = [camX, camY]; st.scroll = [scrollX + shakeX * .3, scrollY + shakeY * .3]; st.dist = o.dist || 0; st.down = o.down || 0; st.speed = o.speed || 0;
  st.gaps.fill(-1e6); (o.gaps || []).slice(0, 4).forEach((g, i) => st.gaps.set(g, i * 4));
  F.setCamera(zoom, 0, 0, zoom, -(x * zoom) - (zoom - 1) * VW / 2, -(y * zoom) - (zoom - 1) * VH / 2, 0, -zoom);
  const ox = Math.floor(x) - 16, oy = Math.floor(y) - 16; F.look.srcRect = [ox, oy, VW + 32, VH + 32];
  sctx.setTransform(1, 0, 0, 1, 0, 0); sctx.globalAlpha = 1; sctx.globalCompositeOperation = 'source-over'; sctx.clearRect(0, 0, src.width, src.height);
  sctx.setTransform(K, 0, 0, K, -ox * K, -oy * K); sctx.imageSmoothingEnabled = false;
  if (ovUsed) { octx.setTransform(1, 0, 0, 1, 0, 0); octx.clearRect(0, 0, ov.width, ov.height); ovUsed = false; }
  return sctx;
};
// the sharp layer on top, for text and bars; units are view pixels
FX.overlay = function () { ovUsed = true; octx.setTransform(ov.width / VW, 0, 0, ov.height / VH, 0, 0); octx.globalAlpha = 1; octx.globalCompositeOperation = 'source-over'; return octx; };
FX.end = function (dt) { return F.render(dt); };
FX.sub = () => K;
FX.lampColors = (theme) => LOOK[BY_BACK[{ sand: 'sand', rock: 'rock', metal: 'metal', core: 'core', ice: 'ice', toxic: 'toxic' }[theme]] || 'works'].lamp;
FX.lookOf = () => look;
FX.show = function (on) { if (!F || F.dead) return; F.canvas.style.display = ov.style.display = on ? '' : 'none'; };
})();
