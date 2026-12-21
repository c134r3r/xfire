const ROOT=require('path').resolve(__dirname,'../..');
const {chromium}=require('playwright');
(async()=>{const b=await chromium.launch();const p=await b.newPage({viewport:{width:1200,height:760}});
const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto('file://'+ROOT+'/dustline.html');await p.evaluate(()=>{localStorage.clear();localStorage.setItem('dustline.coachMap','true')});await p.reload();
await p.waitForFunction(()=>!document.getElementById('newBtn').disabled,{timeout:90000});
const r=await p.evaluate(()=>{
  const out=[];
  for(let trial=0;trial<2;trial++)for(let ci=1;ci<7;ci++){
    Mini.start({kind:'convoy',fac:'survivors',foe:'evolved',lives:3,title:'t',onEnd(){}});game.mode='mini';
    Mini.enemies.forEach(e=>e.alive=false);Mini.nextGantry=999;
    const c=Mini.cars[ci],P=Mini.p;P.x=c.x+120;P.y=c.top;P.vy=0;P.vx=0;P.inv=0;P.ground=true;
    Mini.update(0.016); // settle onto the car
    Mini.hazards=[{x:P.x,warn:0,kind:'gantry'}];
    Mini.keys=trial?{KeyS:true}:{};
    Mini.update(0.001);
    out.push({trial:trial?'duck':'stand',car:ci,top:Math.round(c.top),lives:Mini.lives});
  }
  return out;});
console.log(JSON.stringify(r.map(x=>`${x.trial}@${x.car}(top ${x.top}) lives ${x.lives}`)));
const stand=r.filter(x=>x.trial==='stand').every(x=>x.lives===2), duck=r.filter(x=>x.trial==='duck').every(x=>x.lives===3);
console.log('stand dies:',stand,'duck survives:',duck,'ERR',errs.join('|'));await b.close();})();
