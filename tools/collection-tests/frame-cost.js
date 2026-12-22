'use strict';
// Main-thread work per picture: median, 95th percentile and worst frame of a game in play.
//   node tools/collection-tests/frame-cost.js xfire.html                    without WebGL
//   node tools/collection-tests/frame-cost.js xfire.html '?forge=1&flevel=0&fpx=0.3' 8
//   PROF=1 ...  also lists the functions that took longest and who called the canvas
//   ROOT=/path/to/another/checkout ...  measures an older version for comparison
// The game's clock is stepped by exactly 1/60 s per picture, so slow software rendering
// does not add catch-up steps. A machine without a GPU says nothing about the GPU's share:
// long frames that only wait in readPixels / getProgramParameter are the software renderer.
const path=require('path'); const {chromium}=require('playwright');
const ROOT=process.env.ROOT||path.resolve(__dirname,'../..'), what=process.argv[2], q=process.argv[3]||'', secs=+(process.argv[4]||8);
const PLAY={ 
 'dustline.html':async p=>{ await p.evaluate(()=>{localStorage.clear();localStorage.setItem('dustline.coachBattles','9');localStorage.setItem('dustline.coachMap','true')}); await p.reload(); await p.waitForFunction(()=>!document.getElementById('newBtn').disabled,null,{timeout:50000}); await p.waitForTimeout(2500); await p.click('#newBtn'); await p.waitForTimeout(1500);
  await p.evaluate(()=>{const s=Camp.s,a=s.armies.find(x=>x.side===s.player);a.inf=14;a.veh=6;a.art=3;promptBattle(a,{side:s.ai,r:RDEF.findIndex(d=>!!d.river),inf:14,veh:6,art:3,id:99},null)}); await p.waitForTimeout(600); p.evaluate(()=>setTimeout(()=>document.getElementById('bpFight').click(),300)); },

 'ironclad.html':async p=>{ await p.waitForTimeout(4500); await p.click('#startBtn'); await p.waitForTimeout(5000); },
 'underworks.html':async p=>{ await p.waitForTimeout(800); await p.evaluate(()=>{startGame(0);state='play';document.body.classList.remove('intro');beginLevel(0,2);S.P.inv=1e6;}); await p.waitForTimeout(1500); await p.keyboard.down('d'); await p.keyboard.down('j'); },
 'longshot.html':async p=>{ await p.waitForTimeout(2500); await p.evaluate(()=>{__longshot.UI.lock=()=>{};}); await p.click('#startBtn'); await p.evaluate(()=>{const {Game,Horde}=__longshot; Game.wave=8; Game.populate(8); for(const m of Horde.list)m.wake=m.t+1;}); await p.waitForTimeout(2500); },
 'warhead.html':async p=>{ await p.waitForTimeout(1000); await p.click('#startBtn'); await p.waitForTimeout(2500); await p.keyboard.down('Space'); await p.waitForTimeout(700); await p.keyboard.up('Space'); },
 'xfire.html':async p=>{ await p.waitForFunction(()=>window.__xfireBooted&&getComputedStyle(document.getElementById('goButton')).display!=='none',null,{timeout:40000}); await p.click('#goButton'); await p.waitForTimeout(200); await p.evaluate(()=>{gameSettings.mapSize='small';document.getElementById('newGameBtn').click();}); await p.waitForFunction(()=>game.status==='PLAYING'&&!(typeof BattleFX!=='undefined'&&BattleFX.loading),null,{timeout:60000}); await p.evaluate(()=>{ if(!window.updateAI)return; const c=nearestWalkable(6,16,8)||{x:8,y:16}; const k=Object.keys(UNIT_TYPES).filter(k=>UNIT_TYPES[k].damage); for(let i=0;i<30;i++){spawnUnit(k[i%k.length],i&1,c.x+(i&1?6:0)+(i%5),c.y+(i/5|0));} centerCameraOn(c.x+4,c.y); }); }
};
(async()=>{ const b=await chromium.launch({args:q.includes('forge=0')?[]:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']}); const p=await b.newPage({viewport:{width:1280,height:720}});
 p.on('pageerror',e=>console.log('PAGEERR',what+q,(e.stack||e.message).split('\n').slice(0,3).join(' | ')));
 await p.addInitScript(()=>{ const r=window.requestAnimationFrame.bind(window); window.__c=[]; window.__per={}; let n=0,lt=0; window.requestAnimationFrame=f=>r(t=>{ if(t!==lt){lt=t;n++;} const a=performance.now(); f(n*1000/60); const d=performance.now()-a; window.__per[t]=(window.__per[t]||0)+d;}); });
 await p.goto('file://'+ROOT+'/'+what+q); await PLAY[what](p); await p.evaluate(()=>{window.__per={}});
 const cdp=await p.context().newCDPSession(p); if(process.env.PROF){await cdp.send('Profiler.enable');await cdp.send('Profiler.start');}
 await p.waitForTimeout(secs*1000);
 if(process.env.PROF){ const {profile}=await cdp.send('Profiler.stop'); const self={}; const dt=profile.timeDeltas; const by=new Map(profile.nodes.map(n=>[n.id,n])); profile.samples.forEach((id,i)=>{const n=by.get(id),k=n.callFrame.functionName+' '+n.callFrame.url.split('/').pop().split('?')[0]+':'+(n.callFrame.lineNumber+1); self[k]=(self[k]||0)+dt[i]/1000;}); const par={}; profile.nodes.forEach(n=>(n.children||[]).forEach(c=>par[c]=n)); const pp={}; profile.samples.forEach((id,i)=>{const n=by.get(id); if(/drawImage|texSubImage|getContext/.test(n.callFrame.functionName)){const a=par[id],b=a&&par[a.id]; const k=n.callFrame.functionName+' < '+(a?a.callFrame.functionName+':'+(a.callFrame.lineNumber+1):'')+' < '+(b?b.callFrame.functionName:''); pp[k]=(pp[k]||0)+dt[i]/1000;}}); console.log(Object.entries(pp).sort((a,b)=>b[1]-a[1]).slice(0,10).map(([k,v])=>'  >> '+v.toFixed(0)+' ms '+k).join('\n')); console.log(Object.entries(self).sort((a,b)=>b[1]-a[1]).slice(0,14).map(([k,v])=>'  '+v.toFixed(0)+' ms  '+k).join('\n')); }
 const v=await p.evaluate(()=>Object.values(window.__per)); if(process.env.PROF)console.log('  frames: '+v.map(x=>x.toFixed(0)).join(' ')); v.sort((a,b)=>a-b); const at=f=>v[Math.min(v.length-1,Math.floor(v.length*f))]||0;
 console.log(`${what}${q}`.padEnd(46),`frames ${v.length}`.padEnd(12),`median ${at(.5).toFixed(1)} ms  p95 ${at(.95).toFixed(1)}  max ${at(1).toFixed(1)}`); await b.close(); })().catch(e=>{console.log(what,q,'ERR',e.message.split('\n')[0]);process.exit(1)});
