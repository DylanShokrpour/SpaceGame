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
 await wait("typeof yardRoom!=='undefined' && !!yardRoom?.atlas?.screen");
 console.log('planetary upgrades',await ev(`(async()=>{
 const {art}=await readPlanetaryLibrary(), before=JSON.stringify(loadProgress());
 for(const [i,item] of art.equipment.entries()){
   await browsePlanetary(i===0?0:1);
   if(gearDisplay?.planetary?.item.id!==item.id)throw Error(item.id+' '+byId('planetary-status').textContent);
   playPlanetaryMotion();tickGearDisplay(.03);
 }
 if(before!==JSON.stringify(loadProgress()))throw Error('Preview wrote inventory');
 clearGearDisplay();
 for(const tier of [1,2]){
   const model=await assembleShip(atlasDesign(),{hullflower:{path:'hullflower',tier}},new AbortController().signal);
   bloomShipFlower(model);tickShipFlower(model,.05);
   if(!(flowerAnimations.get(model)?.remaining>0))throw Error('Missing flower animation');
   releaseAssembly(model);
 }
 return art.equipment.length;
 })()`));
 console.log('premium yards',await ev(`(async()=>{
 const d=await readYards(),stock=yardRoom,originalShip=JSON.stringify(savedStarter),mats={...loadProgress().materials};
 browseYard(1);await byId('yard-preview').decode();
 if(performance.getEntriesByType('resource').some(r=>r.name.includes('/premium-yards/') && r.name.endsWith('.glb')))throw Error('Browsing preloaded a premium model');
 const before=JSON.stringify(loadProgress());
 byId('yard-tour').click();
 while(yardBusy)await new Promise(r=>setTimeout(r,25));
 if(!tourHome || yardRoom.environment?.id!==yardIds[1] || !yardRoom.active)throw Error('Walk-in preview failed');
 startRoomLaunch(false);await playFromYard(true,true);await chooseYard(yardIds[1]);
 if(yardRoom.launching || !shipyardOpen || JSON.stringify(loadProgress())!==before)throw Error('Preview changed progress or launched');
 roomAction('yard-tour');
 if(tourHome || yardRoom!==stock || !stock.active)throw Error('Return from preview failed');
 await chooseYard('missing-yard');if(yardRoom!==stock)throw Error('Unknown room accepted');
 for(const e of d.environments){
   yardCard=yardIds.indexOf(e.id);
   const prior=JSON.stringify(loadProgress());await tourYard();
   if(!tourHome || yardRoom.environment?.id!==e.id)throw Error('Tour '+e.id);
   const [sx,sy,sz]=e.anchors.player_spawn.position;
   if(roomFloor(sx,sz,sy)==null)throw Error('Tour floor '+e.id);
   moveInRoom(sx+.08,sz,sy);startRoomLaunch(true);await playFromYard(false,true);
   if(yardRoom.launching || !shipyardOpen)throw Error('Launched during '+e.id+' preview');
   await tourYard();if(yardRoom!==stock || JSON.stringify(loadProgress())!==prior)throw Error('Tour mutation '+e.id);
   const resource=yardResource(e);if(!resource)throw Error(e.id+' inventory');
   await changeProgress(s=>{s.materials[resource]=49});
   await chooseYard(e.id);if(yardRoom!==stock || loadProgress().materials[resource]!==49)throw Error('Insufficient balance');
   await changeProgress(s=>{s.materials[resource]=50});
   await chooseYard(e.id);if(yardRoom.environment?.id!==e.id)throw Error('Switch '+e.id+' '+byId('yard-message').textContent);
   if(loadProgress().materials[resource]!==0 || !yardRoom.display || !Number.isFinite(yardRoom.scale))throw Error('Dock or debit '+e.id);
   const buttons=yardRoom.screens.filter(row=>row.owner.visible && row.spec.mesh.startsWith('SCREEN_ACTION_'));
   for(const row of buttons){
     const cap=row.button?.group,blue=row.mesh.material.color.clone();
     if(!cap || cap.children.filter(p=>p.userData.buttonPart).length<2 || row.label?.parent!==cap)throw Error('Incomplete physical button '+e.id+'/'+row.spec.mesh);
     pressRoomButton(row);tickRoomButtonPresses(.1);
     if(!row.mesh.material.color.equals(blue) || !row.mesh.material.depthTest)throw Error('Physical face became an overlay '+e.id);
   }
   tickRoomButtonPresses(.6);
   const [x,y,z]=e.anchors.player_spawn.position;if(roomFloor(x,z,y)==null)throw Error('Spawn blocked '+e.id);
   startRoomLaunch(false);if(!yardRoom.launching || yardRoom.direct)throw Error('Rush routing');cancelRoomLaunch();
   if(e===d.environments[0]){
     const home=yardRoom;yardCard=2;await tourYard();
     if(tourHome!==home || yardRoom.environment?.id!==yardIds[2])throw Error('Owned home tour');
     await tourYard();if(yardRoom!==home || !home.active || loadProgress().selectedYard!==e.id)throw Error('Owned home return');
   }
   await chooseYard('asterline');await chooseYard(e.id);if(yardRoom.environment?.id!==e.id || loadProgress().materials[resource]!==0)throw Error('Owned switch '+e.id);
   await chooseYard('asterline');
 }
 if(JSON.stringify(savedStarter)!==originalShip)throw Error('Ship changed');
 return d.environments.map(e=>e.name);
 })()`));
 console.log('equipment',await ev(`(async()=>{
 const data=await loadGear(),balance=loadProgress().totalCoins;
 if(loadProgress().groundSlots.right!==STARTER_SURVEY_WEAPON || !loadProgress().groundOwned[STARTER_SURVEY_WEAPON])
   throw Error('Starter carbine unavailable');
 await browseGround(0);
 if(!gearDisplay || gearDisplay.model.scene.getObjectByName('blade_end')==null)throw Error('Missing actual equipment preview');
 await craftGround();if(loadProgress().groundOwned?.[data.items[0].id])throw Error('Free craft');
 const combat=new GroundCombat({root:world.scene.object3D,wildlife:{animals:new Map()},outpost:{guards:[]}});
 for(const [i,item] of data.items.entries()){
   gearIndex=i;await browseGround(0);
   const recipe=gearRecipe(item),side=gearSlot(item);
   await changeProgress(s=>{s.materials[recipe.resource]=8;s.totalCoins=recipe.price;});
   await craftGround();await craftGround();
   const saved=loadProgress();
   const starter=item.id===STARTER_SURVEY_WEAPON;
   if(saved.groundSlots[side]!==item.id || saved.totalCoins!==(starter?recipe.price:0)
      || saved.materials[recipe.resource]!==(starter?8:0))throw Error('Invalid craft '+item.id);
   await combat.mount(side,item.id,false);
   const hand=combat.hands[side],grip=hand.model.scene.getObjectByName('grip_'+side);
   if(combat.point(grip).distanceTo(combat.point(hand.mount))>.001)throw Error('Misaligned grip '+item.id);
   if(item.category==='energy-emitter'){
     combat.nextAttack=0;combat.trigger(true);combat.trigger(false);
     if(!combat.shots.length || combat.shots.at(-1).pos.distanceTo(combat.point(combat.node(hand,'muzzle')))>.001)throw Error('Projectile origin');
   }
   if(item.category==='shield'){
     combat.block=false;combat.guard(true);
     const center=combat.point(combat.node(hand,'shield_center'));
     const normal=combat.point(combat.node(hand,'shield_normal')).sub(center).normalize();
     const front=center.clone().add(normal),back=center.clone().sub(normal);
     const block=combat.shieldHit(front,back);
     if(!block || combat.shieldHit(back,front))throw Error('Directional shield '+item.id);
     const reflected=combat.blockEffect(block);
     if(reflected!==(item.id==='reefguard-buckler'))throw Error('Deflection test '+item.id);
     combat.guard(false);
   }
   if(item.category==='sword'){
     const start=combat.point(combat.node(hand,'blade_start')),end=combat.point(combat.node(hand,'blade_end'));
     const group=new THREE.Group();group.position.copy(start).lerp(end,.65);
     const actor={key:'hostile',rig:{ecologicalRole:'predator'},group,model:true,clearance:.8,groundHP:20};
     combat.flight.wildlife.animals.set(actor.key,actor);
     combat.sword(hand,.016);if(actor.groundHP!==20)throw Error('Stationary sword dealt damage');
     combat.nextAttack=0;combat.startSwing(hand,false);combat.sword(hand,.016);
     const hp=actor.groundHP;combat.sword(hand,.016);
     if(hp>=20 || actor.groundHP!==hp)throw Error('Swing hit count '+item.id);
     combat.flight.wildlife.animals.clear();combat.swing=null;
   }
   for(const animation of item.animations)if(!gearClip(hand.model,animation.clip || animation.name))throw Error('Missing '+animation.clip);
 }
 for(const fx of data.effects){
   const model=await gearModel(fx);
   for(const clip of model.clips)gearClip(model,clip.name);
   removeWildlifeModel(model);
 }
 await previewMeteorBloom();
 if(!gearDisplay?.phases)throw Error('Meteor preview unavailable');
 for(const phase of data.enhancements[0].impactPhases){
   tickGearDisplay(.001);if(gearDisplay.clip!==phase.clip)throw Error('Meteor phase '+phase.clip);
   tickGearDisplay(phase.seconds);
 }
 combat.close();return [data.items.length,data.effects.length];
 })()`));
 await ev("chooseYard('lush-forest')");
 await send('Page.reload',{},s);
 await wait("typeof yardRoom!=='undefined' && yardRoom.environment?.id==='lush-forest' && !!yardRoom.atlas?.screen");
 console.log('cold premium',await ev(`(()=>{
 const paths=performance.getEntriesByType('resource').map(r=>r.name);
 if(paths.some(p=>p.includes('/asterline/') && p.endsWith('.glb')))throw Error('Cold premium loaded stock');
 const other=paths.filter(p=>p.includes('/premium-yards/environments/') && p.endsWith('.glb') && !p.includes('/lush-forest/'));
 if(other.length)throw Error('Wrong premium loaded');
 startRoomLaunch(false);tickRoom(60);return yardRoom.direct===false || !yardRoom.active;
 })()`));
 await wait("!shipyardOpen && survey?.mode==='orbit'");
 await ev(`(async()=>{
 noLoop();await survey.begin();survey.update(9);survey.action();for(let i=0;i<600 && survey.mode==='landing';i++)survey.update(.1);
 if(survey.mode!=='parked')throw Error('Landing');
 survey.disembark();updateGroundCombat(.01);
 for(let i=0;i<120 && !groundCombat.hands.right?.model;i++)await new Promise(r=>setTimeout(r,25));
 if(groundCombat.hands.right?.id!=='tideburst-cannon' || !groundCombat.hands.left?.model)throw Error('Saved loadout missing on foot');
 groundCombat.trigger(true);groundCombat.trigger(false);groundCombat.tick(.01);groundCombat.guard(true);
 if(!groundCombat.shots.length || !groundCombat.block)throw Error('On-foot trigger/guard');
 const data=await loadWildlifeCatalog(),rig=data.rigProfiles.find(r=>r.id==='biped-raptor');
 let site=false;
 for(let i=0;i<200 && !site;i++){
   const n=new THREE.Vector3().setFromSphericalCoords(1,Math.acos(1-(i+.5)/100),i*2.4);
   const f=SurveyGeography.northAt(n),home=n.clone().addScaledVector(f,4/survey.globe.radius).normalize();
   const sample=survey.globe.sample(home);
   if(sample.ground<sample.water+1 || !survey.wildlife.fitsSite(rig,home,1))continue;
   survey.normal.copy(n);survey.forward.copy(f);site=true;
 }
 if(!site)throw Error('Missing dry test site');
 // Spawn at the checked free site before streaming can place another actor there.
 const key=await groundTest.encounter(),actor=survey.wildlife.animals.get(key);
 if(!actor?.model || !groundCombat.targets().includes(actor))throw Error('Real hostile unavailable');
 const origin=actor.group.position.clone().addScaledVector(actor.normal,.4);
 groundCombat.shots=[{pos:origin,dir:actor.normal.clone().negate(),kind:'spore',charged:false,life:1}];
 groundCombat.projectiles(.03);
 if(!Number.isFinite(actor.groundHP) || !actor.slowUntil || groundCombat.shots.length)throw Error('Hostile impact');
 survey.board(true);updateGroundCombat(.01);if(groundCombat)throw Error('Boarding retained combat');
 })()`);
 await send('Page.reload',{},s);
 await wait("typeof yardRoom!=='undefined' && yardRoom.environment?.id==='lush-forest' && !!yardRoom.atlas?.screen");
 await ev("chooseYard('asterline')");await wait("!!yardRoom.atlas?.screen");
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>c.kill());
