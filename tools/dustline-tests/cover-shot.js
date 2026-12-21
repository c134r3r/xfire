const ROOT=require('path').resolve(__dirname,'../..');
const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:1600,height:900},deviceScaleFactor:2});p.on('pageerror',e=>console.log('ERR',e.message));
await p.goto('file://'+ROOT+'/dustline.html');await p.evaluate(()=>{localStorage.clear();localStorage.setItem('dustline.coachBattles','9')});await p.reload();await p.waitForFunction(()=>!document.getElementById('newBtn').disabled);await p.click('#newBtn');await p.waitForTimeout(400);
await p.evaluate(()=>{const s=Camp.s,a=s.armies.find(x=>x.side===s.player);a.inf=14;a.veh=6;a.art=3;promptBattle(a,{side:s.ai,r:RDEF.findIndex(d=>d.river),inf:14,veh:6,art:3,id:99},null)});await p.click('#bpFight');await p.waitForTimeout(500);
for(let k=0;k<8;k++){await p.evaluate((k)=>{game.paused=true;BattleView.hud=()=>{};const B=Battle;if(!k){B.selectAll();B.orderGround(1010,320);B.selected.clear();}for(let i=0;i<60*(k?0.6:11);i++)B.update(1/60);B.selected.clear();B.fx=B.fx.filter(f=>f.k!=='target');B.shells.length=0;B.cam.x=CH_X-BattleView.viewW*0.72;game.time+=2;},k);await p.waitForTimeout(350);await p.screenshot({path:`${__dirname}/out/cover${k}.png`});}
await b.close();})();
