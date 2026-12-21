const ROOT=require('path').resolve(__dirname,'../..');
const {chromium}=require('playwright');
const SEEDS=+process.argv[2]||3, TURNS=+process.argv[3]||25;
(async()=>{const b=await chromium.launch();
let bad=0;
for(let run=0;run<SEEDS;run++){
const p=await b.newPage({viewport:{width:1200,height:760},deviceScaleFactor:1});
const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto('file://'+ROOT+'/dustline.html');await p.evaluate(()=>{localStorage.clear();localStorage.setItem('dustline.coachMap','true');localStorage.setItem('dustline.coachBattles','9')});await p.reload();
await p.waitForFunction(()=>!document.getElementById('newBtn').disabled,{timeout:90000});
await p.click('#newBtn');await p.waitForTimeout(300);
const res=await p.evaluate(async(TURNS)=>{
  const probs=[];const note=(m)=>{if(probs.length<12)probs.push(`T${Camp.s.turn} ${m}`)};
  const inv=(ctx)=>{const s=Camp.s;const seen=new Map();
    for(const a of s.armies){
      if(seen.has(a.r))note(`${ctx}: two armies in ${RDEF[a.r].name} (${seen.get(a.r).side}/${a.side})`);seen.set(a.r,a);
      for(const t of TYPES){if(!Number.isInteger(a[t])||a[t]<0||a[t]>ARMY_MAX[t])note(`${ctx}: bad ${t}=${a[t]} side ${a.side}`)}
      if(armySize(a)===0)note(`${ctx}: empty army`);
      if(a._skip!==undefined)note(`${ctx}: _skip leaked`);
    }
    for(const k of ['survivors','evolved'])if(!Number.isFinite(s.oil[k])||s.oil[k]<0)note(`${ctx}: oil ${k}=${s.oil[k]}`);
    if(JSON.stringify(s).includes('null,null'))note(`${ctx}: save json oddity`);
  };
  const clickBtn=(id)=>document.getElementById(id).click();
  const settle=async()=>{let g=0;while((game.mode==='prompt'||game.mode==='battle'||game.mode==='mini')&&g++<200){
      if(game.mode==='prompt'){const mini=!document.getElementById('miniPrompt').classList.contains('hidden');
        const r=Math.random();
        if(mini)clickBtn(r<0.25?'mpCancel':'mpAuto');else clickBtn(r<0.15?'bpCancel':'bpAuto');}
      await new Promise(r=>setTimeout(r,20));}};
  const pick=(a)=>a[(Math.random()*a.length)|0];
  for(let turn=0;turn<TURNS&&!Camp.s.over;turn++){
    for(let n=0;n<8;n++){
      const mine=Camp.s.armies.filter(a=>a.side===Camp.s.player&&!a.moved&&armySize(a)>0);
      if(!mine.length)break;const a=pick(mine);
      game.selArmy=a;
      // raid sometimes
      if(Camp.raidTarget(a)>=0&&Math.random()<0.5){promptRaid();await settle();inv('raid');continue;}
      const to=pick(MapGeo.adj[a.r]);
      clickRegion(to,Math.random()<0.5);await settle();game.selArmy=null;inv('move');
      if(game.mode==='over')break;
    }
    for(const t of TYPES)if(Math.random()<0.7)document.querySelector(`.rbtn[data-type=${t}]`).click();
    inv('recruit');
    if(Camp.s.over)break;
    const p=endTurn();let g=0;while(game.mode!=='map'&&game.mode!=='over'&&g++<1500){if(game.mode==='prompt'){clickBtn('bpAuto')}await new Promise(r=>setTimeout(r,15));}
    await p;inv('endturn');
  }
  return {turn:Camp.s.turn,over:Camp.s.over,probs,mode:game.mode,armies:Camp.s.armies.length};
},TURNS);
console.log(run,JSON.stringify(res),errs.join('|'));
if(res.probs.length||errs.length)bad++;
await p.close();}
console.log('BAD RUNS',bad);await b.close();})();
