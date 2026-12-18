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
 async function flights(){
  document.querySelector('dialog[open]')?.close();
  noLoop();await playFromYard(false,true);noLoop();
  randomSeed(140);
  const rows={};
  const V=THREE.Vector3;
  async function ready(p){
    for(let j=0;!p.ability&&!p.request.signal.aborted&&j<1200;j++)await new Promise(r=>setTimeout(r,5));
    if(!p.ability)throw Error('Load '+p.id);
  }
  restartRun();
  nextPlanetDistance=Infinity;
  for(const id of new Set([1,5,6,14,16,17,21,30,57,68,70,85,101,...PLANET_MODELS.map(rushId)])){
    const model=PLANET_MODELS.find(m=>rushId(m)===id);
    ship=new Spaceship();
    ship.shieldCharges=0;
    const p=new Planet(model,launchPosition.x+2,launchPosition.y,launchPosition.z-60);
    planets.push(p);await ready(p);
    const a=p.ability,e=p.encounter;
    const row=rows[id]={radius:p.radius,parts:e.contacts.length,triggers:e.triggers.length,source:a.sources.length,body:!!model.body};
    const base=new Map();
    for(let frame=0;frame<160;frame++){
      ship.update(1/30,createVector(0,0));
      rushGame.updatePlanets(1/30);
      if(a.mode==='approach')continue;
      if(!row.start)row.start=+(ship.position.z-p.position.z).toFixed(2);
      if(a.hit)row.impact=true;
      if(a.lane)row.lane=a.lane.parts.filter(part=>part.contacts.length).length;
      if(a.passage)row.drift=Math.max(row.drift||0,a.passage.origin.distanceTo(a.center));
      if(a.warning)throw Error('Unexpected generic warning');
      if(a.firing)row.beam=true;
      if(a.mode==='warning'&&a.hit)row.early=true;
      if(ship.fieldTime)row.field=Math.max(row.field||0,Math.hypot(ship.fieldX,ship.fieldY));
      if(a.shots.some(s=>s.hit))row.shotHit=true;
      // Isolate a single free projectile, then restore its flight state.
      const testShot=a.shots.find(s=>!s.done&&!s.pursuit&&s.age>.55);
      if([15,22,38,44,95].includes(id) && testShot && !row.direct){
        const pos=ship.position.copy(),prior=a.previous.clone(),all=a.shots,hit=a.hit;
        a.shots=[testShot];
        const v=testShot.mesh.position.clone(),speed=testShot.velocity.clone();
        a.previous.copy(v);
        ship.position.set(v.x,v.y,v.z);
        a.hit=false;a.moveShots(.001,1);
        row.direct=!!testShot.hit;
        testShot.hit=false;testShot.done=false;testShot.mesh.visible=testShot.trail.visible=true;
        testShot.age-=.001;testShot.mesh.position.copy(v);testShot.velocity.copy(speed);
        ship.position.set(pos);a.previous.copy(prior);a.shots=all;a.hit=hit;
      }
      if(a.shots.some(s=>s.mesh.position.distanceTo(a.center)>6))row.departed=true;
      if(a.shots.length && a.shots[0].pursuit && !row.turn && a.shots[0].age>.4){
        const shot=a.shots[0],x=ship.position.x,v=shot.velocity.clone(),pos=shot.mesh.position.clone();
        ship.position.x=x+4;a.moveShots(.03,2);const right=shot.velocity.x;
        shot.velocity.copy(v);shot.mesh.position.copy(pos);shot.age-=.03;
        ship.position.x=x-4;a.moveShots(.03,2);row.turn=right>shot.velocity.x;
        ship.position.x=x;
      }
      if(a.shots.some(s=>s.bounced))row.bounce=true;
      if(a.mist?.some(m=>m.visible&&m.position.z-p.position.z>9))row.veil=true;
      if(frame%6)continue;
      const parts=e.contacts.map(c=>[c.node,c.shape,c]);
      for(const [node,shapes] of p.bodyGroups)parts.push([node,shapes[0],null]);
      for(const [node,shape,c] of parts){
        if(row.moved)break;
        const v=shape ? new V().fromArray(shape.start||shape.center||[0,0,0]) : new V().fromBufferAttribute(node.geometry.attributes.position,0);
        node.localToWorld(v);
        // Remove the shared drift before checking the part's own motion.
        const local=node.matrixWorld.clone();
        local.elements[12]-=p.position.x;
        local.elements[13]-=p.position.y;
        if(!base.has(node))base.set(node,local);
        if(!local.elements.some((x,i)=>Math.abs(x-base.get(node).elements[i])>.0001))continue;
        if(c){if(!a.ignore(c)&&e.touches(c,v))row.moved=c.name||node.name;}
        else {
          const old=ship.position.copy(),d=p.damagedShip;
          ship.position.set(v.x,v.y,v.z);p.damagedShip=false;
          if(p.touchesShip())row.moved=node.name;
          ship.position.set(old);p.damagedShip=d;
        }
      }
    }
    row.shots=a.sent;row.hp=ship.health;row.x=ship.x;row.y=ship.y;
    if(e.triggers.length){
      row.activations=[];
      const order=t=>['TunnelEntry','TunnelMidline','PassageReward'].indexOf(t.name);
      e.step=0;e.expired=false;ship.coinsCollected=5;ship.encounterScore=0;
      for(const t of e.triggers)t.used=false;
      for(const t of [...e.triggers].sort((a,b)=>order(a)-order(b)||a.name.localeCompare(b.name))){
        for(let j=0;j<12&&!t.used;j++){
          p.mixer.setTime(j*a.duration/12);
          const v=t.route||t.node.getWorldPosition(new V());
          ship.position.set(v.x,v.y,v.z);ship.health=2;e.update(ship);
          if(ship.health===3)row.heal=true;
        }
        if(t.used)row.activations.push(t.effect);
        if(id===80 && e.sigil)row.match=e.contacts.some(c=>c.name==='Membrane_'+e.sigil);
        if(id===81)row.radar=ship.radarLostUntil>ship.distance;
        if(id===88)(row.speeds??=[]).push(ship.fieldSpeed);
        if(id===83)row.paid=!!e.paid;
      }
      row.coins=ship.coinsCollected;row.score=ship.encounterScore;row.shield=ship.shieldCharges;
    }
    // Revisit the same world point across clip phases. A turning matrix by
    // itself is insufficient evidence that a passage changes.
    if(row.moved && !a.volley && !a.field && !a.beam){
      const sample=[],saved=ship.position.copy();
      p.damagedShip=false;a.hit=false;
      const parts=e.contacts.map(c=>[c.node,c.shape,c]);
      for(const [node,shapes] of p.bodyGroups)parts.push([node,shapes[0],null]);
      const relevant=parts.filter(([node,shape,c])=>(c?.name||node.name)===row.moved);
      function blocked(v){
        ship.position.set(v.x,v.y,v.z);
        e.hit=false;
        for(const [node,shape,c] of relevant)if(c&&!a.ignore(c)&&e.touches(c,v))return true;
        return !relevant[0][2] && p.touchesShip();
      }
      for(let k=0;k<12&&!row.change;k++){
        p.mixer.setTime(k*a.duration/(12*p.mixer.timeScale));
        for(const s of sample)if(blocked(s.v)!==s.hit){row.change=true;break;}
        if(k>3)continue;
        for(const [node,shape] of relevant.slice(0,2)){
          const anchors=shape ? [shape,p.bodyGroups.get?.(node)?.at(-1)||shape] : [null,null];
          for(const [index,anchor] of anchors.entries()){
          const point=anchor?new V().fromArray(anchor.end||anchor.start||anchor.center||[0,0,0]):new V().fromBufferAttribute(node.geometry.attributes.position,index*Math.floor(node.geometry.attributes.position.count*.45));
          node.localToWorld(point);
          const normal=point.clone().sub(p.position).normalize();
          for(const dir of [normal,new V(0,1,0),new V(1,0,0),new V(0,0,1)]){
          for(const offset of [-.55,.3,.66,1.1]){
            const v=point.clone().addScaledVector(dir,offset);
            sample.push({v,hit:blocked(v)});
          }
          }
          }
        }
      }
      ship.position.set(saved);
    }
    if((p.model.body || [4,29,68,74].includes(id)) && !row.change){
      // Sample the player's sphere throughout the lane, including rotating tips.
      const old=ship.position.copy(), first=[];
      p.damagedShip=false;a.hit=false;e.hit=false;
      for(let k=0;k<10&&!row.change;k++){
        p.mixer.setTime(k*a.duration/(10*p.mixer.timeScale));
        let index=0;
        for(let x=-9;x<=9&&!row.change;x++)for(let y=-8;y<=8&&!row.change;y++)for(let z=-6;z<=6;z+=2){
          const v=a.center.clone().addScaledVector(new V(x,y,z),p.radius/7);
          ship.position.set(v.x,v.y,v.z);
          const hit=p.bodyGroups.size?p.touchesShip():e.contacts.some(c=>e.touches(c,v));
          if(k && first[index]!==hit)row.change=true;
          first[index++]=hit;
        }
      }
      ship.position.set(old);
    }
    if(id===68 || id===70){
      const proxy=e.contacts.find(c=>c.node.name===(id===68?'COL_Transit_0':'COL_CalendarStone_0'));
      const samples=[];
      for(let k=0;k<24;k++){
        p.mixer.setTime(k*a.duration/(24*p.mixer.timeScale));
        const v=proxy.node.getWorldPosition(new V());
        samples.push({v,hit:e.touches(proxy,v)});
      }
      if(id===68)row.transit=samples[8].hit&&!samples[10].hit&&samples[12].hit&&samples[8].v.distanceTo(samples[12].v)>1;
      if(id===70)row.freeze=samples.slice(9,16).every(s=>s.hit&&s.v.distanceTo(samples[9].v)<.01)&&samples[18].v.distanceTo(samples[9].v)>.1;
    }
    if(id===21){
      ship.position.set(p.position.x-5,p.position.y,p.position.z+10);
      a.react(1);
      const left=a.nodes[0].quaternion.clone();
      ship.position.x+=10;a.react(1);
      row.aim=left.angleTo(a.nodes[0].quaternion)>.1;
    }
    if(id===73)row.decoySafe=e.contacts.every(c=>c.node.name==='COL_MainBody')&&e.hasBody;
    if(id===74){
      a.elapsed=.35;a.react(1);const open=e.contacts.some(c=>!a.ignore(c));
      a.elapsed=1.1;a.react(1);row.phase=open&&e.contacts.every(c=>a.ignore(c));
    }
    if(id===87){
      a.scored=false;
      ship.position.set(p.position.x+p.model.radius*p.scale+1,p.position.y,p.position.z);
      p.damagedShip=false;
      a.react(0);row.skim=ship.encounterScore>30;
    }
    if(id===90){
      const seen=new Set();
      for(let k=0;k<16;k++){
        p.mixer.setTime(k*a.duration/(16*p.mixer.timeScale));
        a.react(1);
        for(const node of a.nodes)if(node.name.startsWith('Sun'))seen.add(node.visible);
      }
      row.shadow=seen.size===2;
    }
    if(id===78){
      ship.steeringVelocity.x=5;
      a.react(1);
      row.awake=a.awake && p.mixer.timeScale>1;
    }
    if(id===17){
      a.elapsed=1.2;
      a.sweep(1);
      const v=a.trails[6].position;
      ship.position.set(v.x,v.y,v.z);a.hit=false;
      a.sweep(1);row.grab=a.hit&&ship.snaredUntil>ship.distance;
    }
    if(id===52){
      a.elapsed=1.5;
      ship.position.set(a.lock.x+1.8*Math.sin(3),a.lock.y,a.lock.z);
      a.previous.copy(ship.position);
      a.hit=false;a.beamAttack(1);
      row.activeHit=a.hit;
    }
    if(id===6){
      ship.position.set(a.lock.x,a.lock.y,a.lock.z);
      a.previous.copy(ship.position);
      a.hit=false;a.elapsed=.3;a.beamAttack(1);
      row.safeWarning=!a.hit;
      a.elapsed=1.25;a.beamAttack(1);row.activeHit=a.hit;
      a.hit=false;a.beamAttack(-.2);row.safeRecovery=!a.hit;
    }
    if(id===77){
      const guard=a.guard;
      ship.position.x=p.position.x+4;
      a.guard=null;a.react(1);
      row.flips=guard==='L'&&a.guard==='R';
    }
    if(id===79){
      const flower=a.nodes[0].getWorldPosition(new V());
      ship.position.set(flower.x,flower.y,flower.z+10);
      for(let i=0;i<12;i++)a.react(1);const hidden=!a.nodes[0].visible;
      ship.position.x+=8;a.react(1);
      row.gaze=hidden&&a.nodes[0].visible;
    }
    if([8,28,35,47,49,56,96].includes(id)){
      for(const c of e.contacts){
        const v=c.node.localToWorld(new V().fromBufferAttribute(c.node.geometry.attributes.position,0));
        ship.position.set(v.x,v.y,v.z);ship.fieldSpeed=1;ship.snaredUntil=0;
        e.update(ship);
        if(ship.snaredUntil>ship.distance || ship.fieldSpeed<1){row.penalty=true;break;}
      }
    }
    if(id===97){
      e.countdown=.01;a.react(1);row.expired=e.expired;
    }
    if(id===98 || id===99)row.rate=p.mixer.timeScale;
    if(id===95)row.blocks=a.shots.some(s=>s.blocked);
    if(id===101){
      row.halo=[];
      for(let j=0;j<24;j++){
        p.mixer.timeScale=1;p.mixer.setTime(j*.25);
        ship.position.set(p.position);p.damagedShip=false;e.hit=false;e.update(ship);
        row.halo.push(p.touchesShip());
      }
    }
    world.camera.nudgePosition(-ship.x,-ship.y,ship.distance);
    ship.x=ship.y=ship.distance=0;
    p.remove();planets.length=0;
    for(const c of coins)c.remove();coins.length=0;
  }
  return rows;
 }
 const rows=await ev('('+flights.toString()+')()');
 fs.writeFileSync(path.join(__dirname,'rush-results.json'),JSON.stringify(rows));
 console.log('Flight sample',Object.keys(rows).length);
 async function dodge(){
  const result=[];
  for(const n of [1,6,16,101,104,111,119,134,135,142,148,150]){
    restartRun();nextPlanetDistance=Infinity;
    const planet=new Planet(PLANET_MODELS.find(m=>rushId(m)===n),launchPosition.x,launchPosition.y,launchPosition.z-75);
    if(n>=101)planet.radius=14.5;
    planets.push(planet);
    for(let i=0;!planet.ability&&i<1000;i++)await new Promise(r=>setTimeout(r,5));
    const a=planet.ability;
    ship.peakDistance=4500;
    let peak=0;
    while(ship.distance<94 && ship.health){
      const direction=a.elapsed>.95 ? createVector(-1,1):createVector(0,0);
      ship.update(.04,direction);
      rushGame.updatePlanets(.04);
      peak=Math.max(peak,ship.forwardSpeed());
    }
    result.push({n,damaged:planet.damagedShip,peak,shots:a.sent});
  }
  return result;
 }
 const evasion=await ev('('+dodge.toString()+')()');
 console.log('Evasion',evasion.filter(v=>v.damaged).map(v=>v.n));
 fs.writeFileSync(path.join(__dirname,'rush-dodge.json'),JSON.stringify(evasion));
 async function normal(){
  const log=[];
  randomSeed(902);
  for(let j=0;j<32;j++){
    restartRun();
    rushGame.update(1/30);
    const first=planets[0];
    for(let i=0;!first.ability&&i<1000;i++)await new Promise(r=>setTimeout(r,5));
    if(!first.ability)throw Error('No opening encounter');
    const a=first.ability, row={id:first.id};
    log.push(row);
    while(ship.distance<63 && ship.health && !survey.active){
      rushGame.update(1/30);
      if(a.mode==='warning')row.warning=true;
      if(a.mode==='attack')row.attack=true;
      if(a.firing)row.beam=true;
      if(a.sent)row.shots=a.sent;
      if(a.hit)row.specialHit=true;
      if(ship.fieldTime>0)row.field=true;
    }
    row.health=ship.health;
  }
  return log;
 }
 const natural=await ev('('+normal.toString()+')()');
 console.log('Random',natural.length,'warnings',natural.filter(v=>v.warning).length,'attacks',natural.filter(v=>v.attack).length);
 fs.writeFileSync(path.join(__dirname,'rush-normal.json'),JSON.stringify(natural));
 const check=require('assert');
 check(evasion.every(v=>!v.damaged));
 check(Object.keys(rows).length===150);
 for(const [id,row] of Object.entries(rows)){
   if(row.lane!=null)check(row.lane>0,'missing authored lane part '+id);
   check(row.start>25 && !row.early,'warning '+id);
   check(row.change || row.shots || row.field || row.beam || row.activations?.length || row.decoySafe || row.awake,'effect '+id);
 }
 check(rows[77].flips && rows[79].gaze && rows[74].phase && rows[90].shadow);
 check(rows[83].coins===3 && rows[86].score===30 && rows[87].skim && rows[97].expired && rows[100].shield===1);
 check(rows[1].shotHit && rows[1].departed && rows[1].hp<3);
 check(rows[6].safeWarning && rows[6].activeHit && rows[6].safeRecovery);
 check(rows[16].turn && rows[30].turn && rows[17].grab);
 check(rows[5].field>2 && rows[57].field>2 && rows[14].shots===2);
 check(rows[85].heal && rows[101].halo.includes(true) && rows[101].halo.includes(false));
 check(natural.every(v=>v.warning && v.attack));
 check(natural.some(v=>[16,27,30,36].includes(v.id)));
 console.log('Opening hunters',natural.filter(v=>[16,27,30,36].includes(v.id)).length);
 async function edge(){
  document.querySelector('dialog[open]')?.close();noLoop();await playFromYard(false,true);noLoop();
  randomSeed(456);restartRun();nextPlanetDistance=Infinity;
  const log=[];
  for(const m of PLANET_MODELS){
    ship=new Spaceship();
    const p=new Planet(m,launchPosition.x+2,launchPosition.y,launchPosition.z-60);
    planets.push(p);
    for(let i=0;!p.ability&&i<1000;i++)await new Promise(r=>setTimeout(r,5));
    const a=p.ability, row={id:p.id};
    log.push(row);
    ship.x=-7.4;ship.position.x=launchPosition.x-7.4;
    for(let i=0;i<160;i++){
      ship.update(1/30,createVector(0,0));rushGame.updatePlanets(1/30);
      if(ship.fieldTime>0 || ship.snaredUntil>ship.distance)row.force=true;
      if(a.hit)row.special=true;
    }
    row.hit=p.damagedShip;row.offset=ship.x+7.4;
    world.camera.nudgePosition(-ship.x,-ship.y,ship.distance);
    p.remove();planets.length=0;for(const c of coins)c.remove();coins.length=0;
  }
  return {damaged:log.filter(x=>x.hit).length,forced:log.filter(x=>x.force).length,affected:log.filter(x=>x.hit||x.force).length,special:log.filter(x=>x.special).map(x=>x.id),lateral:log.filter(x=>Math.abs(x.offset)>.2).length};
}
 const edgeLog=await ev('('+edge.toString()+')()');
 console.log('Original outer lane',edgeLog);
 check(edgeLog.affected>20 && edgeLog.lateral>0);
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>c.kill());
