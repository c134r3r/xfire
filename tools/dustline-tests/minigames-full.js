const ROOT=require('path').resolve(__dirname,'../..');
const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:1440,height:860},deviceScaleFactor:2});
const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto('file://'+ROOT+'/dustline.html');await p.evaluate(()=>{localStorage.clear();localStorage.setItem('dustline.coachMap','true')});await p.reload();
await p.waitForFunction(()=>!document.getElementById('newBtn').disabled,{timeout:60000});
const t0=Date.now();await p.click('#newBtn');await p.waitForTimeout(800);console.log('newgame ms',Date.now()-t0, 'chains',await p.evaluate(()=>MapView.borders.length));
await p.screenshot({path:__dirname+'/out/m9.png'});
// raid: put a player army next to an AI pipeline
const raid=await p.evaluate(()=>{const s=Camp.s;const pipe=[...Camp.pipeRegions(s.ai)];const a=s.armies.find(x=>x.side===s.player);
 const nb=MapGeo.adj[pipe[pipe.length-1]].find(r=>!Camp.armyAt(r))??pipe[0]; a.r=nb; a.moved=false; game.selArmy=a; refreshSide(); return [pipe, nb, Camp.raidTarget(a), !document.getElementById('raidBtn').classList.contains('hidden')]});
console.log('raid',JSON.stringify(raid));
await p.click('#raidBtn');await p.waitForTimeout(300);await p.screenshot({path:__dirname+'/out/mp.png'});
await p.click('#mpGo');await p.waitForTimeout(500);
await p.keyboard.down('KeyD');await p.keyboard.down('KeyF');
for(let i=0;i<6;i++){await p.keyboard.press('KeyW');await p.waitForTimeout(500);}
await p.screenshot({path:__dirname+'/out/c1.png'});
await p.keyboard.up('KeyD');await p.keyboard.up('KeyF');
const st=await p.evaluate(()=>({x:Mini.p.x,lives:Mini.lives,oil:Mini.oil,mode:game.mode}));console.log('convoy',JSON.stringify(st));
// force finish
await p.evaluate(()=>Mini.finish(true,'CONVOY STOPPED'));await p.waitForFunction(()=>game.mode==='map',{timeout:20000});
console.log('after raid',await p.evaluate(()=>[game.mode,Camp.s.log[0].msg,Camp.s.oil[Camp.s.player]]));
// storm
await p.evaluate(()=>{const s=Camp.s;const t=RDEF.findIndex((d,i)=>d.type==='town'&&!Camp.armyAt(i));s.regions[t].owner=s.ai;MapView.ownKey='';const nb=MapGeo.adj[t].find(r=>!Camp.armyAt(r));const a=s.armies.find(x=>x.side===s.player);a.r=nb;a.moved=false;a.inf=6;game.selArmy=a;clickRegion(t,false)});
await p.waitForTimeout(300);await p.screenshot({path:__dirname+'/out/mp2.png'});
await p.click('#mpGo');await p.waitForTimeout(400);
await p.keyboard.down('KeyD');await p.keyboard.down('KeyF');
for(let i=0;i<5;i++){await p.keyboard.press('KeyW');await p.waitForTimeout(450);}
await p.screenshot({path:__dirname+'/out/k1.png'});
await p.keyboard.up('KeyD');await p.keyboard.up('KeyF');
await p.evaluate(()=>{Mini.p.dead=0;Mini.p.inv=9;Mini.p.x=2105;Mini.p.y=Mini.road;Mini.p.vy=0;Mini.cam=1700;Mini.bullets=[];Mini.enemies.forEach(e=>e.alive=false)});
await p.keyboard.down('KeyE');await p.waitForTimeout(900);await p.screenshot({path:__dirname+'/out/k2.png'});await p.waitForTimeout(6000);await p.keyboard.up('KeyE');
await p.waitForTimeout(8000);
console.log('mini',await p.evaluate(()=>[Mini.done,Mini.doneT,Mini.active,Mini.ended,Mini.res,Mini.plant,game.paused]));console.log('after storm',await p.evaluate(()=>[game.mode,Camp.s.log.slice(0,2).map(l=>l.msg)]));
await p.screenshot({path:__dirname+'/out/m10.png'});
console.log('ERR',errs.join('\n'));await b.close();})();
