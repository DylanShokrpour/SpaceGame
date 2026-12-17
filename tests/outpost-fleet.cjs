const fs=require('fs'),os=require('os'),path=require('path'),{pathToFileURL}=require('url'),{spawn}=require('child_process');
const c=spawn(process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',['--headless=new','--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader','--allow-file-access-from-files','--remote-debugging-pipe','--user-data-dir='+path.join(os.tmpdir(),'pp2-'+Date.now())],{stdio:['ignore','ignore','ignore','pipe','pipe']});
let buffer='',next=0,pending=new Map();
c.stdio[4].on('data',b=>{buffer+=b;let i;while((i=buffer.indexOf('\0'))>=0){let m=JSON.parse(buffer.slice(0,i));buffer=buffer.slice(i+1);if(pending.has(m.id)){pending.get(m.id)(m);pending.delete(m.id);}if(m.method==='Runtime.consoleAPICalled' && ['warning','error'].includes(m.params.type))console.log('CONSOLE',m.params.args.map(a=>a.value||a.description).join(' ').slice(0,600));if(m.method==='Runtime.exceptionThrown')console.log('EXCEPTION',m.params.exceptionDetails.exception?.description);}});
function send(method,params={},sessionId){return new Promise(resolve=>{pending.set(++next,resolve);c.stdio[3].write(JSON.stringify({id:next,method,params,sessionId})+'\0');});}
(async()=>{
 const t=await send('Target.createTarget',{url:'about:blank'}),s=(await send('Target.attachToTarget',{targetId:t.result.targetId,flatten:true})).result.sessionId;
 async function ev(code){const m=(await send('Runtime.evaluate',{expression:code,awaitPromise:true,returnByValue:true},s)).result;if(m.exceptionDetails)throw Error(m.exceptionDetails.exception?.description||m.exceptionDetails.text);return m.result.value;}
 await send('Runtime.enable',{},s);const url=(process.env.PLANET_TEST_URL || pathToFileURL(path.resolve(__dirname,'../index.html')).href)+'?universeDev';
 await send('Page.navigate',{url},s);
 async function wait(expr){for(let i=0;i<240;i++){try{if(await ev(expr))return;}catch(e){if(i===239)throw e;}await new Promise(r=>setTimeout(r,150));}console.log(await ev('[document.title,document.body.innerText.slice(0,400),typeof yardRoom,typeof yardRoom===\u0022object\u0022 && yardRoom?.active]'));throw Error(expr);}
 await wait("!!window.world || typeof yardRoom!=='undefined' && yardRoom.active");
 await wait("fleetList.length===6 && !!shownShip");
 console.log(await ev(`(async()=>{
   for(const row of fleetList){
     const glb=await authoredModel(fleetBase,row.glb);
     if(!glb.scene.getObjectByName('SEAT_CAMERA_ANCHOR'))throw Error(row.id);
     releaseAssembly(glb.scene);
   }
   const [art]=await readOutposts();
   let extended=0;
   for(const template of art.layouts)for(const seed of [15,22,37]){
     const layout=expandOutpost(template,art.models,seed);
     if(layout.instances.length>template.instances.length)extended++;
     for(const c of layout.connections.slice(template.connections.length)){
       const points=[c.a,c.b].map(edge=>{
         const i=layout.instances.find(i=>i.id===edge.instanceId);
         const socket=art.models.find(m=>m.id===i.assetId).sockets[edge.socket];
         return new THREE.Vector3(...socket.position).applyAxisAngle(new THREE.Vector3(0,1,0),i.yawRadians).add(new THREE.Vector3(...i.translation));
       });
       if(points[0].distanceTo(points[1])>.00015)throw Error('Disconnected annex');
     }
   }
   if(!extended)throw Error('No procedural branches');
   const theme=SurveyGeography.themes.find(t=>t.id==='Stormlands');
   let flight,post;
   for(let i=0;i<1000;i++){
     const seed=SurveyGeography.hash(theme.id+'/Outpost-check-'+i);
     if(SurveyGeography.random(seed,73,29)>=.04)continue;
     flight=new SurveyFlight(theme,'Outpost-check-'+i,95);
     await flight.geographyReady;post=flight.outpost;await post.prepare();
     if(post.site && post.layout.size!=='small' && post.faction.factionId==='crimson_regime')break;
     flight.dispose();
   }
   if(!post.site || post.layout.size==='small')throw Error('No vault site found');
   await post.loadScene();
   if(!post.guards.length)throw Error('Guards missing');
   const count=post.guards.length;
   const terminal=post.interactions.find(x=>x.item.role==='terminal');
   const vault=post.interactions.find(x=>x.item.role==='vault-objective');
   if(!terminal || !vault)throw Error('Incomplete security setup');
   post.near=vault;await post.interact();
   if(progress.outpostClaims?.[post.key])throw Error('Locked vault paid out');
   post.raiseAlarm();await post.backup;
   if(!post.alerted || post.guards.length<=count)throw Error('No backup');
   post.near=terminal;await post.interact();
   const door=post.doors.find(d=>d.item.role==='secured vault doorway');
   const leaf=door.model.scene.getObjectByName('DOOR_LEFT'),closed=leaf.position.clone();
   if(!post.vaultOpening || door.open)throw Error('Vault door skipped its animation');
   post.updateModelAnimations(.75);
   if(leaf.position.distanceTo(closed)<.001 || door.open)throw Error('Vault door did not move during opening');
   post.updateModelAnimations(3);
   if(!door.open || post.vaultOpening)throw Error('Vault door stayed locked after opening');
   const firstCombat=new GroundCombat(flight);
   for(const guard of [...post.guards]){
     firstCombat.hit(guard,99);firstCombat.hit(guard,99);
     if(guard.defeated || guard.groundHP!==1)throw Error('Guard fell before the third hit');
     firstCombat.hit(guard,99);
     if(!guard.defeated || post.guards.includes(guard))throw Error('Guard survived the third hit');
   }
   firstCombat.close();
   post.near=vault;await post.interact();await post.interact();
   if(!post.cacheOpening)throw Error('Salvage lid skipped its animation');
   post.updateModelAnimations(3);
   const id=loadProgress().outpostClaims[post.key];
   if(!id || id==='celestial-sovereign' || Object.keys(loadProgress().blueprintShips).length!==1)throw Error('Invalid reward');
   await setupFleet();byId('fleet-ship').value=id;await byId('fleet-ship').onchange();
   if(activeFleetShip()?.id!==id || !shownShip.getObjectByName('SEAT_CAMERA_ANCHOR'))throw Error('Hull equip failed');
   flight.dispose();await playFromYard(false,true);
   if(!flightModel || shipyardOpen || survey.active)throw Error('Rush launch failed');
   await useFleetAbility();
   if(ship.ability?.name!=='fortress-protocol')throw Error('Ability failed to load');
   for(let i=0;i<900 && !fleetPhase(ship,'fortress-protocol',['Fortify']);i++)tickFleetAbility(ship,1/60);
   if(!fleetPhase(ship,'fortress-protocol',['Fortify']))throw Error('Fortify phase missing');
   const health=ship.health;damageRushShip();if(ship.health!==health)throw Error('Fortify failed');
   const activated=[];
   for(const id of ['rift-lance','nebula-manta','verdant-warden','stormbreaker-harrier']){
     // Grant only in this test profile to exercise each hull through the hangar.
     await changeProgress(save=>{save.blueprintShips[id]=true;return true;});
     await openShipyard();
     byId('fleet-ship').value=id;
     await byId('fleet-ship').onchange();
     await playFromYard(false,true);
     if(flightModel?.userData.fleetId!==id || shipyardOpen || survey.active)throw Error('Launch failed '+id);
     if(id==='rift-lance'){
       await useFleetAbility();if(ship.ability)throw Error('Uncharged surge');
       const near={mesh:true,position:ship.position.copy(),radius:2,passed:false,request:{signal:{}},
         update:()=>{},touchesShip:()=>false,remove:()=>{}};
       near.position.x+=2+SHIP_RADIUS+.6;
       planets.push(near);updatePlanets(0);near.passed=true;updatePlanets(0);
       planets.splice(planets.indexOf(near),1);
       if(ship.slipstreamCharge!==1)throw Error('Near miss did not charge Rift Lance');
     }
     await useFleetAbility();
     const phases=ship.ability?.phases.map(c=>c.name);
     const plan=fleetEffects.ships.find(s=>s.id===id).builtInAbilityArt;
     if(JSON.stringify(phases)!==JSON.stringify(plan.sequence))throw Error('Incomplete animation '+id);
     for(let i=0;i<1500 && ship.ability;i++)tickFleetAbility(ship,1/60);
     if(ship.ability)throw Error('Ability did not finish '+id);
     activated.push(plan.ability);
   }
   let fortressFlight,fort;
   for(let i=0;i<1000;i++){
     const code='Fortress-check-'+i,seed=SurveyGeography.hash(theme.id+'/'+code);
     if(seed%4!==3)continue;
     fortressFlight=new SurveyFlight(theme,code,95);await fortressFlight.geographyReady;
     fort=fortressFlight.outpost;await fort.prepare();
     if(fort.site && fort.layout.size==='fortress')break;
     fortressFlight.dispose();
   }
   await fort.loadScene();
   if(!fort.victoryRun)throw Error('Final fortress eligibility');
   const sentinel=fort.devices.find(d=>d.id==='security-sentinel');
   const combat=new GroundCombat(fortressFlight);
   const pos=combat.point(sentinel.origin),target=pos.clone().addScaledVector(fort.site.normal,6);
   fort.distance=0;combat.effect=()=>{};
   fort.securityTick(combat,target,.1);await fort.backup;
   if(!combat.incoming.length)throw Error('Sentinel did not fire');
   fort.near=fort.interactions.find(i=>i.item.role==='terminal');await fort.interact();
   fort.updateModelAnimations(3);
   const fired=combat.incoming.length;combat.time+=6;fort.securityTick(combat,target,.1);
   if(combat.incoming.length!==fired)throw Error('Disabled turret fired');
   fort.near=fort.interactions.find(i=>i.item.role==='vault-objective');
   await fort.interact();if(loadProgress().finalVictory)throw Error('Premature victory');
   for(const guard of [...fort.guards])for(let hit=0;hit<3;hit++)combat.hit(guard,99);
   await fort.interact();await fort.interact();
   if(!loadProgress().finalVictory || !loadProgress().blueprintShips['celestial-sovereign'])throw Error('Victory reward missing');
   combat.close();fortressFlight.dispose();await openShipyard();
   byId('fleet-ship').value='celestial-sovereign';await byId('fleet-ship').onchange();
   await playFromYard(false,true);await useFleetAbility();
   if(ship.ability?.name!=='celestial-nova')throw Error('Victory ship failed to fly');
   return {extended,security:true,victory:true,ships:fleetList.length,layout:post.layout.name,guards:count,owned:id,rush:true,fortify:true,activated};
 })()`));
 await send('Page.reload',{ignoreCache:true},s);
 await wait("!!yardRoom?.active && !!shownShip && activeFleetShip()?.id==='celestial-sovereign'");
 const persisted=await ev("({victory:!!loadProgress().finalVictory,owned:Object.keys(loadProgress().blueprintShips).length,hull:shownShip.userData.fleetId})");
 if(!persisted.victory || persisted.owned!==6 || persisted.hull!=='celestial-sovereign')throw Error('Victory save failed to reload');
 console.log('reloaded',persisted);
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>c.kill());
