const ROOT=require('path').resolve(__dirname,'../..');
const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:1200,height:760}});
const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto('file://'+ROOT+'/dustline.html');await p.evaluate(()=>{localStorage.clear();localStorage.setItem('dustline.coachMap','true')});await p.reload();
await p.waitForFunction(()=>!document.getElementById('newBtn').disabled,{timeout:90000});
const r=await p.evaluate(()=>{
  const sig=(ch)=>ch.length+':'+Math.round(ch.reduce((s,c)=>s+c.pts[0][0]*7+c.pts[0][1]*13,0));
  beginCampaign(true);MapView.buildOwnership();const a=sig(MapView.borders);const seedA=Camp.s.seed;
  menu();beginCampaign(true);MapView.buildOwnership();
  const used=sig(MapView.borders);const seedB=Camp.s.seed;
  const saved=MapView.borders;MapView.buildBorders();const fresh=sig(MapView.borders);MapView.borders=saved;
  return {seedsDiffer:seedA!==seedB,firstCampaign:a,secondCampaignUsed:used,secondCampaignFresh:fresh,match:used===fresh};});
console.log(JSON.stringify(r),'ERR',errs.join('|'));await b.close();})();
