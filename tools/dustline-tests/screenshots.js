const ROOT=require('path').resolve(__dirname,'../..');
// Pictures of every screen for a look by eye.
//   node screenshots.js [outdir] [width] [height] [survivors|evolved]
const {chromium}=require('playwright');
const SIDE=process.argv[5]||'survivors';require('fs').mkdirSync(process.argv[2]||__dirname+'/out',{recursive:true});
const out=process.argv[2]||__dirname+'/out';const VW=+process.argv[3]||1440,VH=+process.argv[4]||900;
(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:VW,height:VH},deviceScaleFactor:1});
const errs=[];p.on('pageerror',e=>errs.push(e.message));p.on('requestfailed',r=>errs.push('REQ '+r.url().slice(0,120)));
const S=async n=>{await p.screenshot({path:`${out}/${n}.png`});};
await p.goto('file://'+ROOT+'/dustline.html');await p.evaluate(()=>{localStorage.clear();localStorage.setItem('dustline.coachBattles','9')});await p.reload();
await p.waitForFunction(()=>!document.getElementById('newBtn').disabled,{timeout:90000});await p.waitForTimeout(500);
await p.click(`label.${SIDE}`);await p.waitForTimeout(200);await S('1menu');
await p.click('#newBtn');await p.waitForTimeout(1200);await S('2map');
await p.evaluate(()=>{localStorage.setItem('dustline.coachMap','true');const s=Camp.s;game.selArmy=s.armies.find(x=>x.side===s.player);refreshSide()});await p.waitForTimeout(400);await S('3mapsel');
await p.evaluate(()=>{const s=Camp.s;const a=s.armies.find(x=>x.side===s.player);a.inf=12;a.veh=5;a.art=2;promptBattle(a,{side:s.ai,r:RDEF.findIndex(d=>d.river),inf:12,veh:4,art:2,id:99},null)});await p.waitForTimeout(400);await S('4bprompt');
await p.click('#bpFight');await p.waitForTimeout(1500);
await p.evaluate(()=>{game.paused=true;const B=Battle;B.selectAll();B.orderGround(900,320);for(let i=0;i<60*9;i++)B.update(1/60);B.cam.x=450;game.time+=9;});await p.waitForTimeout(700);await S('5battle');
await p.evaluate(()=>{setPaused(true)});await p.waitForTimeout(300);await S('6pause');
await p.evaluate(()=>{setPaused(false);Battle.active=false;Battle.over=null;game.mode='map';pending=null;show('side',true);const s=Camp.s;const pipe=[...Camp.pipeRegions(s.ai)];const a=s.armies.find(x=>x.side===s.player);a.r=MapGeo.adj[pipe[pipe.length-1]].find(r=>!Camp.armyAt(r));a.moved=false;game.selArmy=a;refreshSide()});await p.waitForTimeout(300);await S('7raidbtn');
await p.evaluate(()=>promptRaid());await p.waitForTimeout(300);await S('8miniprompt');
await p.click('#mpGo');await p.waitForTimeout(300);
await p.evaluate(()=>{game.paused=true;Mini.msg=null;Mini.enemies.forEach((e,i)=>{if(i<2)e.cool=9});const c=Mini.cars[2];Mini.p.x=c.x+70;Mini.p.y=c.top;Mini.p.inv=99;for(let i=0;i<40;i++)Mini.update(1/60);Mini.hazards=[{x:Mini.p.x+260,warn:0,kind:'gantry'}];Mini.p.inv=0;Mini.cam=Mini.p.x-300;});await p.waitForTimeout(300);await S('9convoy');
await p.evaluate(()=>{Mini.p.x=Mini.goal.x-150;Mini.p.y=Mini.cars[6].top;Mini.cam=Mini.p.x-340;Mini.hazards=[]});await p.waitForTimeout(300);await S('9convoycab');
await p.evaluate(()=>{const s=Camp.s;Mini.start({kind:'bunker',fac:s.player,foe:s.ai,lives:5,title:'KILN RIDGE',onEnd(){}});Mini.msg=null;Mini.p.x=640;Mini.p.inv=0;Mini.cam=480});await p.waitForTimeout(300);await S('10bunker');
await p.evaluate(()=>{Mini.p.x=2115;Mini.cam=1600;Mini.plant=0.9});await p.waitForTimeout(300);await S('10bunkercore');
await p.evaluate(()=>{game.paused=false;Mini.active=false;game.mode='map';Camp.s.over={winner:Camp.s.player};checkOver()});await p.waitForTimeout(1400);await S('11end');
console.log('ERR',errs.join('\n'));await b.close();})();
