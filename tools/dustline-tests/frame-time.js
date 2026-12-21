const ROOT=require('path').resolve(__dirname,'../..');
const {chromium}=require('playwright');const root=ROOT,D=+process.argv[2]||2;
(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:1440,height:900},deviceScaleFactor:D});p.on('pageerror',e=>console.log('ERR',e.message));
await p.goto('file://'+root+'/dustline.html');await p.evaluate(()=>{localStorage.clear();localStorage.setItem('dustline.coachBattles','9');localStorage.setItem('dustline.coachMap','true')});await p.reload();await p.waitForFunction(()=>!document.getElementById('newBtn').disabled,{timeout:60000});
const m=async(n)=>{const r=await p.evaluate(()=>new Promise(res=>{let k=0,t0;const f=(t)=>{if(!k++)t0=t;if(k>5&&t-t0>3500||k>80)res((t-t0)/(k-1));else requestAnimationFrame(f)};requestAnimationFrame(f)}));console.log(n,r.toFixed(1),'ms/frame');};
await p.click('#newBtn');await p.waitForTimeout(1500);await m('map');
await p.evaluate(()=>{const s=Camp.s,a=s.armies.find(x=>x.side===s.player);a.inf=14;a.veh=6;a.art=3;promptBattle(a,{side:s.ai,r:RDEF.findIndex(d=>d.river),inf:14,veh:6,art:3,id:99},null)});await p.click('#bpFight');await p.waitForTimeout(1200);await m('battle');
for(const k of ['convoy','bunker']){await p.evaluate((k)=>{Battle.active=false;Battle.over=null;pending=null;const s=Camp.s;game.mode='mini';Mini.start({kind:k,fac:s.player,foe:s.ai,lives:3,title:'X',onEnd(){}})},k);await p.waitForTimeout(800);await m(k);}
await b.close();})();
