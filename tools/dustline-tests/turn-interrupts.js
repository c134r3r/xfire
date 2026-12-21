const ROOT=require('path').resolve(__dirname,'../..');
const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:1200,height:760}});
const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto('file://'+ROOT+'/dustline.html');await p.evaluate(()=>{localStorage.clear();localStorage.setItem('dustline.coachBattles','9')});await p.reload();
await p.waitForFunction(()=>!document.getElementById('newBtn').disabled,{timeout:90000});
await p.click('#newBtn');await p.waitForTimeout(400);
const out={};
// A: lost split attack leaves a ghost
out.A=await p.evaluate(()=>{const s=Camp.s;const a=s.armies.find(x=>x.side===s.player);const nb=MapGeo.adj[a.r][0];
  s.armies=s.armies.filter(x=>x===a||x.r!==nb);const e=Camp.addArmy(s.ai,nb,9,3,1);
  const mover=Camp.splitOff(a);Camp.applyBattle(mover,e,{inf:1,veh:0,art:0},{inf:5,veh:2,art:1},s.ai);
  const n=s.armies.filter(x=>x.r===a.r).length;return n;});
// B: merge overflow leaves a ghost
out.B=await p.evaluate(()=>{const s=Camp.s;s.armies=s.armies.filter(x=>x.side===s.player);const a=s.armies[0];a.inf=10;a.moved=false;const nb=MapGeo.adj[a.r][0];
  s.armies=s.armies.filter(x=>x===a);s.regions[nb].owner=s.player;const b=Camp.addArmy(s.player,nb,14,0,0);
  const m=Camp.splitOff(a);game.selArmy=a;Camp.doMove(m,nb);return s.armies.filter(x=>x.r===a.r).length;});
// reload state fresh for C
await p.reload();await p.waitForFunction(()=>!document.getElementById('newBtn').disabled,{timeout:90000});
await p.evaluate(()=>{localStorage.clear()});await p.reload();await p.waitForFunction(()=>!document.getElementById('newBtn').disabled,{timeout:90000});
await p.click('#newBtn');await p.waitForTimeout(300);
// C: quit during AI turn
out.C=await p.evaluate(async()=>{endTurn();await new Promise(r=>setTimeout(r,200));const m1=game.mode;setPaused(true);document.getElementById('quitBtn').click();
  await new Promise(r=>setTimeout(r,6000));return {during:m1,after:game.mode,phaseVisible:!document.getElementById('phase').classList.contains('hidden'),menuShown:!document.getElementById('menuScreen').classList.contains('hidden'),sideShown:!document.getElementById('side').classList.contains('hidden')};});
await p.click('#newBtn').catch(()=>{});await p.waitForTimeout(300);
if(await p.evaluate(()=>game.mode)!=='map'){await p.evaluate(()=>{localStorage.removeItem('dustline.save');document.getElementById('newBtn').click()});await p.waitForTimeout(300);}
// D: battle end then quit within 2.6 s
out.D=await p.evaluate(async()=>{const s=Camp.s;const a=s.armies.find(x=>x.side===s.player);const r=RDEF.findIndex(d=>d.river);
  promptBattle(a,{side:s.ai,r,inf:2,veh:0,art:0,id:99},null);document.getElementById('bpFight').click();await new Promise(r=>setTimeout(r,300));
  Battle.finish('L','won');await new Promise(r=>setTimeout(r,200));setPaused(true);document.getElementById('quitBtn').click();await new Promise(r=>setTimeout(r,3500));return {mode:game.mode};});
// E: coach popping over the minigame on mouse move
await p.evaluate(()=>{localStorage.removeItem('dustline.save');localStorage.removeItem('dustline.coachMap');document.getElementById('newBtn').click()});await p.waitForTimeout(300);
out.E=await p.evaluate(async()=>{const s=Camp.s;const a=s.armies.find(x=>x.side===s.player);document.getElementById('coach').classList.add('hidden');Mini.start({kind:'convoy',fac:s.player,foe:s.ai,lives:3,title:'x',onEnd(){}});game.mode='mini';return 1;});
await p.mouse.move(300,300);await p.mouse.move(420,380);await p.waitForTimeout(200);
out.E=await p.evaluate(()=>({coachVisible:!document.getElementById('coach').classList.contains('hidden')}));
console.log(JSON.stringify(out));console.log('ERR',errs.join(' | '));await b.close();})();
