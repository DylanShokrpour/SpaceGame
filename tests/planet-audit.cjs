const fs=require('fs'),os=require('os'),path=require('path'),{pathToFileURL}=require('url'),{spawn}=require('child_process');
const c=spawn(process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',['--headless=new','--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader','--allow-file-access-from-files','--remote-debugging-pipe','--user-data-dir='+path.join(os.tmpdir(),'pp2-'+Date.now())],{stdio:['ignore','ignore','ignore','pipe','pipe']});
let buffer='',next=0,pending=new Map();
c.stdio[4].on('data',b=>{buffer+=b;let i;while((i=buffer.indexOf('\0'))>=0){let m=JSON.parse(buffer.slice(0,i));buffer=buffer.slice(i+1);if(pending.has(m.id)){pending.get(m.id)(m);pending.delete(m.id);}if(m.method==='Fetch.requestPaused')send('Fetch.failRequest',{requestId:m.params.requestId,errorReason:'Failed'},m.sessionId);if(m.method==='Runtime.consoleAPICalled' && ['warning','error'].includes(m.params.type))console.log('CONSOLE',m.params.args.map(a=>a.value||a.description).join(' ').slice(0,600));if(m.method==='Runtime.exceptionThrown')console.log('EXCEPTION',m.params.exceptionDetails.exception?.description);}});
function send(method,params={},sessionId){return new Promise(resolve=>{pending.set(++next,resolve);c.stdio[3].write(JSON.stringify({id:next,method,params,sessionId})+'\0');});}
(async()=>{
 const t=await send('Target.createTarget',{url:'about:blank'}),s=(await send('Target.attachToTarget',{targetId:t.result.targetId,flatten:true})).result.sessionId;
 async function ev(code){const m=(await send('Runtime.evaluate',{expression:code,awaitPromise:true,returnByValue:true},s)).result;if(m.exceptionDetails)throw Error(m.exceptionDetails.exception?.description||m.exceptionDetails.text);return m.result.value;}
 await send('Runtime.enable',{},s);const url=(process.env.PLANET_TEST_URL || pathToFileURL(path.resolve(__dirname,'../index.html')).href)+'?universeDev';
 await send('Emulation.setDeviceMetricsOverride',{width:1280,height:900,deviceScaleFactor:1,mobile:false},s);
 await send('Page.navigate',{url},s);
 async function wait(expr){for(let i=0;i<240;i++){try{if(await ev(expr))return;}catch(e){if(i===239)throw e;}await new Promise(r=>setTimeout(r,150));}console.log(await ev('[document.title,document.body.innerText.slice(0,400),typeof yardRoom,typeof yardRoom===\u0022object\u0022 && yardRoom?.active]'));throw Error(expr);}
 await wait("typeof yardRoom!=='undefined' && !!yardRoom?.atlas?.screen && yardRoom.stands?.every(s=>s.model) && document.getElementById('startup').hidden");
 async function audit(){
  document.querySelector('dialog[open]')?.close();
  noLoop(); await playFromYard(false,true); noLoop();
  const targets=[1,5,6,14,16,21,30,57,68,101,70,85];
  const id=p=>Number(p.model.path.split('/')[1].slice(0,3));
  async function ready(p){
   for(let i=0;!p.encounter && !p.request.signal.aborted && i<1000;i++)await new Promise(r=>setTimeout(r,5));
   if(!p.encounter)throw Error(p.model.path);
  }
  const rows={},V=THREE.Vector3;
  randomSeed(419);
  for(const n of new Set([...targets,...PLANET_MODELS.map(model=>id({model}))])){
   restartRun(); nextPlanetDistance=Infinity;
   const p=new Planet(PLANET_MODELS.find(model=>id({model})===n),ship.position.x,ship.position.y,ship.position.z-65);
   planets.push(p);await ready(p);
   const e=p.encounter,parts=[...e.contacts];
   for(const [node,shapes] of p.bodyGroups)for(const shape of shapes)parts.push({node,shape,effect:'body'});
   const clip=p.mixer._actions[0]?._clip;
   const row=rows[n]={file:p.model.path.split('/').pop(),period:clip?.duration,parts:parts.length,triggers:e.triggers.length,chosen:[],hit:[],moving:[],effects:[],core:!p.model.body&&!e.hasBody};
   function note(a,v){if(!a.includes(v))a.push(v)}
   const names=new Map();
   for(const part of parts){
    const name=part.name||part.node.userData.name||part.node.name;
    names.set(part,name);note(row.chosen,part.effect);
   }
   const base=new Map(),done=new Set();
   function probe(v){
    ship.position.set(v.x,v.y,v.z);
    ship.fieldTime=ship.cooldown=ship.shieldCharges=0;ship.health=ship.maxHealth-1;p.damagedShip=false;
    rushGame.updatePlanets(0);
   }
   const sample=targets.includes(n);
   if(sample){row.trace=[];row.center=[];}
   for(let i=0;i<(sample?48:12);i++){
    p.mixer.setTime((clip?.duration||1)*i/(sample?48:12));
    p.mesh.updateMatrixWorld(true);
    if(sample){
     let mask='';
     for(let j=-6;j<=6;j++){
      probe(new V().copy(p.position).add(new V(0,0,j*p.radius/5)));mask+=p.damagedShip?'X':'.';
     }
     row.center.push(mask);
    }
    for(const part of parts){
     const {node,shape,effect}=part;
     const local=new V();
     if(shape)local.fromArray(shape.center||shape.start||[0,0,0]);
     else local.fromBufferAttribute(node.geometry.attributes.position,0);
     const v=node.localToWorld(local),m=node.matrixWorld;
     if(!base.has(part))base.set(part,m.clone());
     const moved=m.elements.some((x,j)=>Math.abs(x-base.get(part).elements[j])>.0001);
     if(done.has(part)||(!moved&&i))continue;
     if(effect!=='body'&&!e.touches(part,v))continue;
     probe(v);
     if(['damage','body'].includes(effect)?p.damagedShip:ship.fieldTime>0){
      note(row.hit,effect);
      if(!row.example)row.example=names.get(part);
      if(moved){note(row.moving,effect);done.add(part);row.motion??=names.get(part)}
      if(ship.fieldTime&&!row.delta){
       ship.x=ship.y=0;ship.steeringVelocity.set(0,0);
       ship.update(.05,createVector(0,0));row.delta=[ship.x,ship.y,ship.fieldSpeed];
      }
     }
    }
    if(sample && i%4===0){
     const trace={};
     p.mesh.traverse(o=>{
      if(/^(Pyroclast_|Scout_|Fledgling_|ArcBarrier_|InductionField_|GyreSpiral_|HealingRing_|COL_|Debris_|.*(Asteroid|Bolt|Calendar|Stone|Shutter|Spit|Pupil|Eye))/i.test(o.name)&&Object.keys(trace).length<6){
       trace[o.name]=[...o.getWorldPosition(new V()).sub(p.position).toArray(),o.getWorldScale(new V()).length()].map(x=>+x.toFixed(3));
      }
     });row.trace.push(trace);
    }
   }
   if([1,6,14,16,21,30,68,70,74,85,101].includes(n)){
    row.detail=[];
    for(let k=0;k<24;k++){
     p.mixer.setTime(clip.duration*k/24);p.mesh.updateMatrixWorld(true);
     const out={};
     if(n===85){
      for(const t of e.triggers)t.used=false;
      probe(e.triggers[0].node.getWorldPosition(new V()));
      out.heal=ship.health===ship.maxHealth;
      if(out.heal){row.healed=true;note(row.effects,'heal')}
     }else if(n===101){
      const shutter=p.mesh.getObjectByName('Cave_shutter_0');
      const verts=shutter.geometry.attributes.position;
      let best=Infinity,target;
      for(let j=0;j<verts.count;j++){
       const v=shutter.localToWorld(new V().fromBufferAttribute(verts,j));
       const d=v.distanceTo(p.position);
       if(d<best){best=d;target=v}
      }
      probe(target);out.r=+best.toFixed(3);out.hit=p.damagedShip;
     }else{
      const tests=n===68?['COL_Transit_0','COL_Transit_1']:n===70?['COL_CalendarStone_0']:n===74?['COL_phase_0_0']:[row.example];
      for(const name of tests){
       const t=parts.find(t=>(t.name||t.node.userData.name||t.node.name)===name);
       if(!t)continue;
       const v=t.node.localToWorld(t.shape?new V():new V().fromBufferAttribute(t.node.geometry.attributes.position,0));
       probe(v);
       out[name]=[+v.distanceTo(p.position).toFixed(3),e.touches(t,v),p.damagedShip,ship.health];
      }
     }
     row.detail.push(out);
    }
   }
   if(e.triggers.length){
    for(const t of e.triggers)t.used=false;
    e.step=0;ship.coinsCollected=4;ship.encounterScore=0;
    p.mixer.setTime(0);
    const order=t=>['TunnelEntry','TunnelMidline','PassageReward'].indexOf(t.name);
    for(const t of [...e.triggers].sort((a,b)=>order(a)-order(b)||a.name.localeCompare(b.name))){
     const coinsBefore=ship.coinsCollected,score=ship.encounterScore;
     probe(t.node.getWorldPosition(new V()));
     if(t.used)note(row.effects,t.effect);
     if(ship.health===ship.maxHealth)row.healed=true;
     if(ship.shieldCharges)row.shield=true;
     if(ship.coinsCollected>coinsBefore)row.coins=true;
     if(ship.encounterScore>score)row.score=true;
    }
   }
  }
  return rows;
 }
 const rows=process.env.FLIGHTS_ONLY?{}:await ev('('+audit.toString()+')()');
 const save=data=>fs.writeFileSync(process.argv[2]||'planet-results.json',JSON.stringify(data));
 save({rows}); console.log(Object.keys(rows).length,'controlled probes');
 async function randomFlights(extra){
  const wanted=new Set([1,5,6,14,16,21,30,57,68,101,70,85]),log=[];
  if(extra){wanted.clear();wanted.add(6);}
  randomSeed(extra?91276:20261217);
  for(let run=1;run<=360 && wanted.size;run++){
   restartRun();
   const seen=new Map();
   for(let frame=0;frame<450 && ship.health && ship.distance<111 && !survey.active;frame++){
    rushGame.update(1/30);
    for(const p of planets){
     if(!seen.has(p)){
      const n=Number(p.model.path.split('/')[1].slice(0,3));
      const item={run,n,near:0};
      log.push(item);seen.set(p,item);
      for(let j=0;!p.encounter && !p.request.signal.aborted && j<500;j++)await new Promise(r=>setTimeout(r,5));
     }
     const item=seen.get(p);
     if(!p.encounter||!p.encounter.near(ship))continue;
     item.near++;
     if(p.encounter.hit)item.partHit=true;
     item.damage=p.damagedShip;
     if(p.encounter.contacts.some(t=>t.effect!=='damage'&&p.encounter.touches(t,ship.position)))item.field=true;
     if(p.encounter.triggers.some(t=>t.used))item.trigger=true;
     if(p.passed){item.passed=true;wanted.delete(item.n)}
    }
   }
   for(const item of seen.values())item.end=[Math.round(ship.distance),!!survey.active,!!chaseActive];
  }
  return log;
 }
 if(process.env.PROBE_ONLY)return;
 const flights=await ev('('+randomFlights.toString()+')('+!!process.env.EXTRA_FLIGHTS+')');
 save({rows,flights});console.log(flights.length,'random spawns');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>c.kill());
