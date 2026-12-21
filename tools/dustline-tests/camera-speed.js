const ROOT=require('path').resolve(__dirname,'../..');
const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:640,height:400}});
const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto('file://'+ROOT+'/dustline.html');await p.evaluate(()=>{localStorage.clear();localStorage.setItem('dustline.coachMap','true');localStorage.setItem('dustline.coachBattles','9')});await p.reload();
await p.waitForFunction(()=>!document.getElementById('newBtn').disabled,{timeout:90000});
await p.click('#newBtn');await p.waitForTimeout(300);
const r=await p.evaluate(()=>{const s=Camp.s;const a=s.armies.find(x=>x.side===s.player);promptBattle(a,{side:s.ai,r:0,inf:3,veh:0,art:0,id:99},null);document.getElementById('bpFight').click();
  game.paused=true; // freeze simulation, drive draws by hand
  const res={};
  for(const hz of [30,60,144]){Battle.cam.x=0;Battle.cam.target=null;BattleView.camT=null;Battle.keys={d:true};Battle.mouse.in=false;
    let t=100;const n=Math.round(hz*0.25);BattleView.draw(ctx,W,H,t);Battle.cam.x=0;
    for(let i=0;i<n;i++){t+=1/hz;BattleView.draw(ctx,W,H,t);}
    res[hz]=Math.round(Battle.cam.x);}
  return {res,viewW:BattleView.viewW};});
console.log(JSON.stringify(r),'ERR',errs.join('|'));await b.close();})();
