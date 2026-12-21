const ROOT=require('path').resolve(__dirname,'../..');
const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch({args:['--autoplay-policy=no-user-gesture-required']});const p=await b.newPage({viewport:{width:1280,height:720}});let bad=0;const ok=(n,c,x='')=>{console.log(c?'ok  ':'FAIL',n,x);if(!c)bad++;};p.on('pageerror',e=>ok('page error',false,e.message));
await p.goto('file://'+ROOT+'/dustline.html');await p.evaluate(()=>{localStorage.clear();localStorage.setItem('dustline.coachBattles','9');localStorage.setItem('dustline.coachMap','true')});await p.reload();await p.waitForFunction(()=>!document.getElementById('newBtn').disabled);
await p.click('#newBtn');await p.waitForTimeout(500);
// music: after the tab slept for 10 s, no burst and still in phase
const m=await p.evaluate(()=>{clearInterval(Music.timer);const ac=Snd.ac;const plays=[];const o=Music.play;Music.play=(s,t)=>plays.push([s,t-ac.currentTime]);Music.on=true;Snd.muted=false;Music.tick();plays.length=0;const n0=Music.next,s0=Music.step;Music.next-=10;Music.tick();const dur=plays.length>1?plays[1][1]-plays[0][1]:0;const r={state:ac.state,n:plays.length,min:Math.min(...plays.map(q=>q[1])),dur,phase:Math.abs(((Music.next-(n0-10))/dur)-(Music.step-s0))};Music.play=o;return r;});
ok('music catches up without a burst',m.n>0&&m.n<=Math.ceil(0.7/m.dur)+1&&m.min>-0.06,JSON.stringify(m));ok('music stays in phase',m.phase<0.01);
const start=(veh)=>p.evaluate((veh)=>{const s=Camp.s,a=s.armies.find(x=>x.side===s.player);a.inf=10;a.veh=veh;a.art=2;a.moved=false;promptBattle(a,{side:s.ai,r:RDEF.findIndex(d=>!d.river&&d.type==='waste'),inf:6,veh:2,art:1,id:99},null)},veh);
await start(5);await p.click('#bpFight');await p.waitForTimeout(700);
const rects=await p.evaluate(()=>JSON.parse(JSON.stringify(BattleView.cardRects)));
for(const t of ['veh','art','inf']){const r=rects[t];await p.mouse.click(r[0]+r[2]/2,r[1]+r[3]/2);const s=await p.evaluate(()=>[...Battle.selected]);ok('card click selects '+t,s.length===1&&s[0]===t,s);}
const mr=await p.evaluate(()=>{Battle.cam.x=0;Battle.cam.target=null;return BattleView.mapRect});await p.mouse.click(mr[0]+mr[2]*0.95,mr[1]+mr[3]/2);await p.waitForTimeout(900);const c=await p.evaluate(()=>[Battle.cam.x,FW-BattleView.viewW]);ok('minimap click moves camera, inside range',c[0]>c[1]*0.8&&c[0]<=c[1]+1,c);
await p.evaluate(()=>{Battle.centerOn('inf')});const t=await p.evaluate(()=>[Battle.cam.target,FW-BattleView.viewW]);ok('centerOn target in range',t[0]>=0&&t[0]<=t[1],t);
await p.evaluate(()=>{Battle.active=false;Battle.over=null;game.mode='map';pending=null;show('side',true)});
await start(0);await p.click('#bpFight');await p.waitForTimeout(700);
const r2=await p.evaluate(()=>JSON.parse(JSON.stringify(BattleView.cardRects)));ok('no card area for a missing arm',!r2.veh,Object.keys(r2));
// gantry warning on screen
await p.evaluate(()=>{Battle.active=false;Battle.over=null;pending=null;const s=Camp.s;game.mode='mini';Mini.start({kind:'convoy',fac:s.player,foe:s.ai,lives:3,title:'X',onEnd(){}});game.paused=true;Mini.msg=null;});
const px=async(f)=>{await p.evaluate(f);await p.waitForTimeout(150);return p.evaluate(()=>{const g=canvas.getContext('2d');const d=g.getImageData((innerWidth/2-120)*DPR,90*DPR,1,1).data;return [d[0],d[1],d[2]]});};
const yel=(d)=>d[0]>190&&d[1]>120&&d[2]<90;let d;
d=await px(()=>{Mini.p.dead=0;Mini.hazards=[{x:Mini.p.x+500,warn:0,kind:'gantry'}]});ok('gantry ahead: warning drawn',yel(d),d);
d=await px(()=>{Mini.hazards=[{x:Mini.p.x-200,warn:0,kind:'gantry'}]});ok('gantry passed: no warning',!yel(d),d);
d=await px(()=>{Mini.hazards=[{x:Mini.p.x+1500,warn:0,kind:'gantry'}]});ok('gantry far: no warning',!yel(d),d);
d=await px(()=>{Mini.hazards=[{x:Mini.p.x+500,warn:0,kind:'gantry'}];Mini.p.dead=1});ok('player down: no warning',!yel(d),d);
console.log(bad?'FAILED '+bad:'ALL OK');await b.close();})();
