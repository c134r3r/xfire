'use strict';
// Main-thread work per picture: median, 95th percentile and worst frame of a game in play.
//   node tools/collection-tests/frame-cost.js xfire.html                    without WebGL
//   node tools/collection-tests/frame-cost.js xfire.html '?forge=1&flevel=0&fpx=0.3' 8
//   PROF=1 ...  also lists the functions that took longest and who called the canvas
//   ROOT=/path/to/another/checkout ...  measures an older version for comparison
// cpu: processor time of all the page's threads per picture. The canvas draws later and
// elsewhere than it is called, so a smaller median alone can be work that only moved.
// The game's clock is stepped by exactly 1/60 s per picture, so slow software rendering
// does not add catch-up steps. A machine without a GPU says nothing about the GPU's share:
// long frames that only wait in readPixels / getProgramParameter are the software renderer.
const path=require('path'); const {chromium}=require('playwright');
const ROOT=process.env.ROOT||path.resolve(__dirname,'../..'), what=process.argv[2], q=process.argv[3]||'', secs=+(process.argv[4]||8);
const PLAY=require('./play'), {family,cpu}=require('./proc');
(async()=>{ const server=await chromium.launchServer({args:q.includes('forge=0')?[]:['--use-angle=swiftshader','--enable-unsafe-swiftshader','--ignore-gpu-blocklist']}); const b=await chromium.connect(server.wsEndpoint()), p=await b.newPage({viewport:{width:1280,height:720}});
 p.on('pageerror',e=>console.log('PAGEERR',what+q,(e.stack||e.message).split('\n').slice(0,3).join(' | ')));
 await p.addInitScript(()=>{ const r=window.requestAnimationFrame.bind(window); window.__c=[]; window.__per={}; let n=0,lt=0; window.requestAnimationFrame=f=>r(t=>{ if(t!==lt){lt=t;n++;} const a=performance.now(); f(n*1000/60); const d=performance.now()-a; window.__per[t]=(window.__per[t]||0)+d;}); });
 await p.goto('file://'+ROOT+'/'+what+q); await PLAY[what](p); await p.evaluate(()=>{window.__per={}});
 const cdp=await p.context().newCDPSession(p); if(process.env.PROF){await cdp.send('Profiler.enable');await cdp.send('Profiler.start');}
 const pids=family(server.process().pid), c0=cpu(pids), n0=await p.evaluate(()=>Object.keys(window.__per).length);
 await p.waitForTimeout(secs*1000);
 const c1=cpu(pids), n1=await p.evaluate(()=>Object.keys(window.__per).length);
 if(process.env.PROF){ const {profile}=await cdp.send('Profiler.stop'); const self={}; const dt=profile.timeDeltas; const by=new Map(profile.nodes.map(n=>[n.id,n])); profile.samples.forEach((id,i)=>{const n=by.get(id),k=n.callFrame.functionName+' '+n.callFrame.url.split('/').pop().split('?')[0]+':'+(n.callFrame.lineNumber+1); self[k]=(self[k]||0)+dt[i]/1000;}); const par={}; profile.nodes.forEach(n=>(n.children||[]).forEach(c=>par[c]=n)); const pp={}; profile.samples.forEach((id,i)=>{const n=by.get(id); if(/drawImage|texSubImage|getContext/.test(n.callFrame.functionName)){const a=par[id],b=a&&par[a.id]; const k=n.callFrame.functionName+' < '+(a?a.callFrame.functionName+':'+(a.callFrame.lineNumber+1):'')+' < '+(b?b.callFrame.functionName:''); pp[k]=(pp[k]||0)+dt[i]/1000;}}); console.log(Object.entries(pp).sort((a,b)=>b[1]-a[1]).slice(0,10).map(([k,v])=>'  >> '+v.toFixed(0)+' ms '+k).join('\n')); console.log(Object.entries(self).sort((a,b)=>b[1]-a[1]).slice(0,14).map(([k,v])=>'  '+v.toFixed(0)+' ms  '+k).join('\n')); }
 const v=await p.evaluate(()=>Object.values(window.__per)); if(process.env.PROF)console.log('  frames: '+v.map(x=>x.toFixed(0)).join(' ')); v.sort((a,b)=>a-b); const at=f=>v[Math.min(v.length-1,Math.floor(v.length*f))]||0;
 console.log(`${what}${q}`.padEnd(46),`frames ${v.length}`.padEnd(12),`median ${at(.5).toFixed(1)} ms  p95 ${at(.95).toFixed(1)}  max ${at(1).toFixed(1)}`.padEnd(48),`cpu ${((c1-c0)/Math.max(1,n1-n0)).toFixed(1)} ms`); await b.close(); await server.close(); })().catch(e=>{console.log(what,q,'ERR',e.message.split('\n')[0]);process.exit(1)});
