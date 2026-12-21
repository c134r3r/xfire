const ROOT=require('path').resolve(__dirname,'../..');
const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:1200,height:700}});
p.on('pageerror',e=>console.log('ERR',e.message));
await p.goto('file://'+ROOT+'/dustline.html');
await p.waitForFunction(()=>!document.getElementById('newBtn').disabled,{timeout:60000});console.log('loaded');
await p.click('#newBtn');await p.waitForTimeout(500);console.log('started');
for(let t=0;t<25;t++){
 await p.evaluate(()=>{const s=Camp.s;for(const a of s.armies.filter(x=>x.side===s.player&&!x.moved)){const cap=Camp.capital(s.ai);const o=MapGeo.adj[a.r].map(to=>({to,it:Camp.intent(a,to)})).filter(o=>o.it&&o.it.kind!=='battle'&&o.it.kind!=='merge');o.sort((x,y)=>MapGeo.dists[x.to][cap]-MapGeo.dists[y.to][cap]);if(o[0])Camp.doMove(a,o[0].to)}for(const k of ['inf','veh','art'])for(let i=0;i<20&&Camp.recruit(s.player,k);i++);});
 p.evaluate(()=>{endTurn()});
 for(let k=0;k<150;k++){await p.waitForTimeout(100);const st=await p.evaluate(()=>({m:game.mode,pr:!document.getElementById('battlePrompt').classList.contains('hidden')}));if(st.pr)await p.click('#bpAuto');if(st.m==='map'||st.m==='over')break;}
 const i=await p.evaluate(()=>({t:Camp.s.turn,m:game.mode,oil:Camp.s.oil,n:Camp.s.armies.length,own:Camp.s.regions.map(r=>(r.owner||'-')[0]).join('')}));console.log(JSON.stringify(i));if(i.m==='over')break;}
await b.close();})();
