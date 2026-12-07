const fs=require('fs'),os=require('os'),path=require('path'),{pathToFileURL}=require('url'),{spawn}=require('child_process');
const c=spawn(process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',['--headless=new','--autoplay-policy=no-user-gesture-required','--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader','--allow-file-access-from-files','--remote-debugging-pipe','--user-data-dir='+path.join(os.tmpdir(),'pp2-'+Date.now())],{stdio:['ignore','ignore','ignore','pipe','pipe']});
let buffer='',next=0,pending=new Map();
c.stdio[4].on('data',b=>{buffer+=b;let i;while((i=buffer.indexOf('\0'))>=0){let m=JSON.parse(buffer.slice(0,i));buffer=buffer.slice(i+1);if(pending.has(m.id)){pending.get(m.id)(m);pending.delete(m.id);}if(m.method==='Runtime.consoleAPICalled' && ['warning','error'].includes(m.params.type))console.log('CONSOLE',m.params.args.map(a=>a.value||a.description).join(' ').slice(0,600));if(m.method==='Runtime.exceptionThrown')console.log('EXCEPTION',m.params.exceptionDetails.exception?.description);}});
function send(method,params={},sessionId){return new Promise(resolve=>{pending.set(++next,resolve);c.stdio[3].write(JSON.stringify({id:next,method,params,sessionId})+'\0');});}
(async()=>{
 const t=await send('Target.createTarget',{url:'about:blank'}),s=(await send('Target.attachToTarget',{targetId:t.result.targetId,flatten:true})).result.sessionId;
 async function ev(code){const m=(await send('Runtime.evaluate',{expression:code,awaitPromise:true,returnByValue:true},s)).result;if(m.exceptionDetails)throw Error(m.exceptionDetails.exception?.description||m.exceptionDetails.text);return m.result.value;}
 await send('Runtime.enable',{},s);const url=(process.env.PLANET_TEST_URL || pathToFileURL(path.resolve(__dirname,'../../NYU-PlanetParade-Upload/PlanetParade/index.html')).href)+'?universeDev';
 await send('Page.navigate',{url},s);
 async function wait(expr){for(let i=0;i<240;i++){try{if(await ev(expr))return;}catch(e){if(i===239)throw e;}await new Promise(r=>setTimeout(r,150));}console.log(await ev('[document.title,document.body.innerText.slice(0,400),typeof yardRoom,typeof yardRoom===\u0022object\u0022 && yardRoom?.active]'));throw Error(expr);}
 await wait("typeof yardRoom!=='undefined' && !!yardRoom?.atlas?.screen");

 async function checkEncounters(){
   const counts = {models:0, registry:0, animatedContacts:0, triggers:0};
   const onlyCore=[];
   const seen=new Set();
   for(const def of PLANET_MODELS){
     const response=await fetch(def.path);
     const asset=await planetLoader.parseAsync(await response.arrayBuffer(),'');
     const planet=Object.create(Planet.prototype);
     Object.assign(planet,{mesh:asset.scene, model:def, scale:1, radius:3, position:new THREE.Vector3()});
     const groups=planet.bindBodyShapes();
     const encounter=new RushEncounter(planet);
     if(groups.size) counts.registry++;
     else if(!encounter.contacts.length && !encounter.triggers.length)onlyCore.push(def.path);
     counts.animatedContacts+=encounter.contacts.length;
     counts.triggers+=encounter.triggers.length;
     const pilot={position:new THREE.Vector3(),health:1,maxHealth:3,shieldCharges:0,coinsCollected:8,encounterScore:0};
     for(const t of encounter.triggers){
       seen.add(t.effect);
       if(t.effect==='tune')planet.mixer={timeScale:1};
       encounter.activate(t,pilot);
       if(t.effect==='toll' && (pilot.coinsCollected!==6 || !encounter.paid))throw Error('toll');
       if(t.effect==='boost' && !(pilot.fieldSpeed>1))throw Error('boost');
       if(t.effect==='heal' && pilot.health<2)throw Error('heal');
     }
     if(def.path.includes('mirage-mesa') && (!encounter.hasBody || encounter.contacts.length!==1))throw Error('mirage');
     if(def.path.includes('mount-meltdown')){
       const mixer=new THREE.AnimationMixer(asset.scene);
       mixer.clipAction(asset.animations[0]).play();
       let rock;
       for(let t=0;t<7 && !rock;t+=0.1){
         mixer.setTime(t);
         rock=encounter.contacts.find(c=>c.node.getWorldScale(new THREE.Vector3()).length()>0.12);
       }
       if(!rock)throw Error('no active pyroclast');
       const vertex=rock.node.geometry.attributes.position;
       rock.node.updateWorldMatrix(true,false);
       const point=new THREE.Vector3().fromBufferAttribute(vertex,0).applyMatrix4(rock.node.matrixWorld);
       if(!encounter.touches(rock,point) || encounter.touches(rock,point.addScalar(100)))throw Error('rock contact');
     }
     asset.scene.traverse(n=>{if(n.isMesh){n.geometry.dispose();for(const m of [].concat(n.material))m.dispose();}});
     counts.models++;
   }
   if(counts.models!==150 || onlyCore.length)throw Error('Unbound planet: '+onlyCore.join(','));
   return {counts,onlyCore,triggerTypes:[...seen]};
 }
 console.log(JSON.stringify(await ev('('+checkEncounters.toString()+')()')));
 async function checkFlight(){
   await playFromYard(false,true);
   noLoop();
   await gameAudio.unlock();
   if(!gameAudio.hitBuffer)throw Error('Impact sound unavailable');
   if(shipyardOpen || survey.active)throw Error('Expected rush');
   const model=PLANET_MODELS.find(p=>p.path.endsWith('/tollstone.glb'));
   const obstacle=new Planet(model,ship.position.x,ship.position.y,ship.position.z-65);
   for(let i=0;!obstacle.encounter && i<100;i++)await new Promise(r=>setTimeout(r,50));
   if(!obstacle.encounter)throw Error('Model did not reach rush');
   planets.push(obstacle);
   const toll=obstacle.encounter.triggers.find(t=>t.effect==='toll');
   const tollPoint=toll.node.getWorldPosition(new THREE.Vector3());
   ship.position.set(tollPoint.x,tollPoint.y,tollPoint.z);
   ship.coinsCollected=1;
   obstacle.update(0);
   if(obstacle.encounter.paid || ship.coinsCollected!==1)throw Error('Unaffordable toll');
   ship.coinsCollected=5;
   obstacle.update(0);
   obstacle.update(0);
   if(!obstacle.encounter.paid || ship.coinsCollected!==3)throw Error('Repeated toll');
   ship.position.set(obstacle.position.x,obstacle.position.y,obstacle.position.z);
   const health=ship.health,hitCount=gameAudio.hitCount || 0;
   updatePlanets(0);
   if(ship.health!==health-1 || !obstacle.damagedShip)throw Error('Rush damage');
   if(gameAudio.hitCount!==hitCount+1)throw Error('Small planet collision did not play impact sound');
   updatePlanets(0);
   if(gameAudio.hitCount!==hitCount+1)throw Error('Small planet collision repeated impact sound');
   if(gameAudio.music.volume>=gameAudio.volume || !Number.isFinite(gameAudio.hitGain))throw Error('Impact gain/music ducking');
   gameAudio.duckUntil=0;gameAudio.tick();
   if(gameAudio.music.volume!==gameAudio.volume)throw Error('Music did not restore after impact');
   restartRun();
   if(ship.coinsCollected || ship.fieldTime || obstacle.mesh || ship.health!==ship.maxHealth)throw Error('Restart');
   return 'Rush launch, denied toll, single payment, small-planet damage/audio and restart passed';
 }
 console.log(await ev('('+checkFlight.toString()+')()'));
 async function checkP5Simulation(){
   noLoop();restartRun();
   if(!(ship.position instanceof p5.Vector) || !(ship.velocity instanceof p5.Vector))throw Error('Ship is not p5 state');
   const equipment=progress.equippedUpgrades;
   progress.equippedUpgrades={};
   const straight=createVector(0,0,0);
   for(let i=0;i<20;i++)ship.update(.05,straight);
   const first=ship.position.copy(), firstDistance=ship.distance;
   restartRun();
   for(let i=0;i<40;i++)ship.update(.025,straight);
   if(rushDistance(first,ship.position)>1e-8 || Math.abs(firstDistance-12)>1e-8)throw Error('Frame-rate dependent integration');
   const right=createVector(1,0,0),position=ship.position,step=ship.frameStep;
   for(let i=0;i<100;i++)ship.update(.05,right);
   if(ship.x!==FLIGHT_HALF_WIDTH || ship.position!==position || ship.frameStep!==step)throw Error('Bounds or scratch reuse');
   const coin=new Coin(ship.position.x,ship.position.y,ship.position.z);
   if(!(coin.position instanceof p5.Vector))throw Error('Coin is not p5 state');
   coin.mesh.position.set(999,999,999);
   const before=ship.coinsCollected;
   coin.update(0);
   if(!coin.collected || ship.coinsCollected!==before+1 || ship.score!==Math.floor(ship.distance)+(before+1)*COIN_SCORE_BONUS)throw Error('Pickup used visual state or score failed');
   restartRun();
   universeTest.start('gravity');await spaceEvent.ready;
   const event=spaceEvent;
   ship.position.set(event.position.x+2,event.position.y,event.position.z);
   const force=event.pull().copy();
   event.root.position.set(999,999,999);
   if(!(event.position instanceof p5.Vector) || rushDistance(force,event.pull())>1e-8 || force.x>=0)throw Error('Gravity used visual state');
   event.close();spaceEvent=null;
   progress.equippedUpgrades=equipment;restartRun();
   return 'p5 state, frame-rate equivalence, bounds, scratch reuse, visual-independent pickup/gravity, scoring and reset passed';
 }
 console.log(await ev('('+checkP5Simulation.toString()+')()'));

})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>c.kill());
