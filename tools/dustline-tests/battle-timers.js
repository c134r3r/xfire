const ROOT=require('path').resolve(__dirname,'../..');
const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:640,height:400}});
const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto('file://'+ROOT+'/dustline.html');await p.evaluate(()=>{localStorage.clear();localStorage.setItem('dustline.coachMap','true');localStorage.setItem('dustline.coachBattles','9')});await p.reload();
await p.waitForFunction(()=>!document.getElementById('newBtn').disabled,{timeout:90000});
await p.click('#newBtn');await p.waitForTimeout(300);
const r=await p.evaluate(async()=>{const s=Camp.s;const a=s.armies.find(x=>x.side===s.player);promptBattle(a,{side:s.ai,r:0,inf:6,veh:0,art:2,id:99},null);document.getElementById('bpFight').click();
  game.paused=true;const B=Battle;B.units.filter(u=>u.side==='L'&&u.type==='art').forEach(u=>{u.cd=0});
  const tgt=B.units.find(u=>u.side==='R');B.units.filter(u=>u.side==='L'&&u.type==='art').forEach((u,i)=>{u.x=tgt.x-700;u.y=tgt.y});
  B.fireArt(tgt.x,tgt.y);const out={};
  out.timersQueued=B.timers.length;out.shellsNow=B.shells.length;
  await new Promise(r=>setTimeout(r,500)); out.shellsAfterWallClockWhilePaused=B.shells.length;
  for(let i=0;i<20;i++)B.update(1/60); out.shellsAfter20Ticks=B.shells.length;out.timersLeft=B.timers.length;
  // battle end then quit before the 2.6 s hand-over: no callback
  let called=0;B.info.onEnd=()=>{called++};B.finish('L','won');for(let i=0;i<60;i++)B.update(1/60);const mid=called;for(let i=0;i<120;i++)B.update(1/60);
  out.onEndAfter1s=mid;out.onEndAfter3s=called;
  return out;});
console.log(JSON.stringify(r),'ERR',errs.join('|'));await b.close();})();
