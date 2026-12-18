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
 if(process.env.PLANET_SCREENSHOT_DIR){
   await ev("document.querySelector('dialog[open]')?.close();noLoop();drawBelt()");
   for(const name of ['hangar','shop']){
     if(name==='shop')await ev("(async()=>{await visitOutfitters();drawBelt();upgradeManifest.tick(.02)})()");
     await ev("world.scene.object3D.updateMatrixWorld(true);world.scene.renderer.render(world.scene.object3D,world.scene.camera)");
     await new Promise(r=>setTimeout(r,550));
     const shot=await send('Page.captureScreenshot',{format:'png'},s);
     fs.writeFileSync(path.join(process.env.PLANET_SCREENSHOT_DIR,name+'-field.png'),Buffer.from(shot.result.data,'base64'));
   }
   await ev('exitOutfitters()');
 }
 async function checkCargo(){
   noLoop();
   const assert=(ok,msg)=>{if(!ok)throw Error(msg);};
   const pack=await fieldReady;
   assert(pack.models.length===18,'manifest');
   for(const spec of pack.models){
     const asset=await fieldSource(spec);
     assert(asset.scene && spec.animations.every(a=>asset.animations.some(c=>c.name===a.name)),spec.id);
   }
   assert(yardRoom.chestArt.userData.action,'chest');
   document.querySelector('dialog[open]')?.close();
   assert(roomLabel({},'use-ship')==='Shop','shop label');
   await roomAction('use-ship');
   assert(storeVisit?.targets.size===11 && !upgradeManifest.opened,'store');
   const stock=JSON.stringify(progress.exchangeStock);
   assert(roomFloor(storeX,15,0)!=null && roomFloor(storeX,1,0)===null,'shop floor');
   assert(storeVisit.root.getObjectByName('display_ship').children.length,'ship preview');
   const engine=storeVisit.targets.get('store-engine'),recipe=craftRecipe(engine.path,engine.tier);
   await changeProgress(s=>{s.totalCoins=recipe.price;Object.assign(s.materials,recipe.materials);return true;});
   assert(!storeVisit.screens.some(r=>/^store-(module|tool|kit|paint|save|fleet|form|home)$/.test(r.spec.command)),'obsolete shop controls');
   await roomAction('store-engine');await roomAction('store-confirm');
   assert(progress.equippedUpgrades.engine?.partId===engine.partId,'install');
   await roomAction('store-armory');
   const mount=storeVisit.root.getObjectByName('display_ship');
   assert(mount.children[0].userData.command==='store-armory','gear preview');
   await roomAction('store-editor');
   assert(!storeVisit && upgradeManifest.opened && upgradeManifest.category==='ground','editor shortcut');
   upgradeManifest.close();
   await roomAction('use-ship');assert(stock===JSON.stringify(progress.exchangeStock),'rerolled on reopen');
   roomAction('store-return');
   const hand={vr:false};
   miningTool(hand,false);
   for(let i=0;i<120&&!hand.tool.userData.action;i++)await new Promise(resolve=>setTimeout(resolve,25));
   assert(hand.tool.getObjectByName('Mine_Hit')&&hand.tool.userData.action,'pickaxe');
   playFieldClip(hand.tool);tickMining(hand,.36);
   assert(hand.tool.userData.action.time>.35,'swing');
   releaseAssembly(hand.tool);
   const old=prepareCargo({materials:{livingVine:64*65},groundOwned:{},groundSlots:{}});
   assert(cargoRows(old).length===64 && old.chest.materials.livingVine===192,'migration');
   await loadGear();
   await changeProgress(s=>{s.materials={livingVine:65};return true;});
   assert(cargoRows(progress).map(r=>r.n).join()==='1,1,64,1','stack');
   document.querySelector('dialog[open]')?.close();openCargo();assert(document.querySelector('dialog.cargo').open,'inventory');document.querySelector('dialog.cargo').close();
   drawBelt();assert(belt.querySelectorAll('button').length===10,'ten slots');
   async function input(event){window.dispatchEvent(event);await changeProgress(()=>true);}
   await input(new KeyboardEvent('keydown',{code:'Digit0'}));assert(progress.activeSlot===9,'zero');
   await input(new KeyboardEvent('keydown',{code:'Digit2'}));assert(progress.groundSlots.right==='pickaxe','pickaxe quick');
   await input(new WheelEvent('wheel',{deltaY:20}));assert(progress.activeSlot===2,'wheel');
   world.camera.leftHand.dispatchEvent(new Event('gripdown'));await changeProgress(()=>true);
   assert(progress.activeSlot===1,'left grip');
   world.camera.rightHand.dispatchEvent(new Event('gripdown'));await changeProgress(()=>true);
   assert(progress.activeSlot===2,'right grip');
   await selectQuick(2);assert(!progress.groundSlots.right,'resource');
   openCargo();
   const grid=()=>document.querySelector('dialog[open] .pack-grid').querySelectorAll('.pack-cell');
   assert(grid().length===64,'full grid');
   grid()[2].click();grid()[25].click();await changeProgress(()=>true);
   assert(packSlots(loadProgress())[25]?.n===64,'swap');
   document.querySelector('dialog[open]').close();
   await selectQuick(0);
   const gun=cargoRows(progress).find(r=>r.id===STARTER_SURVEY_WEAPON);
   await changeProgress(s=>moveCargo(s,gun));
   assert(!loadProgress().groundSlots.right && loadProgress().chest.groundOwned[gun.id],'deposit');
   await changeProgress(s=>moveCargo(s,gun,true));
   await changeProgress(s=>useCargo(s,gun));
   assert(progress.groundSlots.right===gun.id,'weapon');
   await changeProgress(s=>useCargo(s,{id:'pickaxe',gear:true}));
   const f={normal:new THREE.Vector3(0,1,0),root:new THREE.Group(),mode:'walk',terrain:{ground:()=>2},floor:()=>2,outpost:{},
     globe:{theme:{},code:'test',radius:4000,seed:1,sample:()=>({ground:2,water:0})}};
   const res=new SurveyResources(f);
   for(const id in ores){
     f.globe.theme.id=id;
     for(let j=0;j<6;j++){f.normal.set(.1*j,1,0).normalize();res.scan();
       const ids=[...res.nodes.values()].map(n=>n.id);
       if(ids.includes(materialsByPlanet[id][0])&&ids.includes('ore'+id))break;
       assert(j<5,'spawn '+id);
     }
     res.nearest=[...res.nodes.values()].find(n=>n.id==='ore'+id);
     const node=res.nearest;
     await Promise.all([...res.nodes.values()].map(n=>n.ready));
     assert(node.mixer && node.fragment && node.mesh.userData.art.getObjectByName('OreDrop'),'deposit '+id);
     let tinted=false;
     node.mesh.userData.art.traverse(o=>{if(o.material?.name==='MineralFace' && o.material.color.getHexString()===node.palette.mineralFace.slice(1).toLowerCase())tinted=true;});
     assert(tinted,'tint '+id);
     assert([...res.nodes.values()].some(n=>n.id===materialsByPlanet[id][0] && n.mesh.userData.art),'pickup '+id);
     if(id==='LushForest'){
       await changeProgress(s=>useCargo(s,gun));
       await res.harvest();assert(!node.hits,'mined without pickaxe');
       await changeProgress(s=>useCargo(s,{id:'pickaxe',gear:true}));
     }
     for(let hit=0;hit<3;hit++){node.next=0;await res.harvest();}
     assert(progress.materials[node.id]===2 && progress.harvested[node.key],'mining '+id);
     res.clear();res.scan();assert(!res.nodes.has(node.key),'respawn');res.clear();
   }
   for(const theme of SurveyGeography.themes){
     const g=destinationGlobe(theme,'Parade-01');
     const local={globe:g,root:new THREE.Group(),terrain:{ground:n=>g.sample(n).ground},outpost:{deckHeight:()=>-Infinity},floor:SurveyFlight.prototype.floor};
     const sites=new SurveyResources(local),found=new Set();
     for(let i=0;i<80;i++){
       local.normal=g.spawn.clone().addScaledVector(SurveyGeography.northAt(g.spawn),i*.009).normalize();
       sites.scan();
       for(const n of sites.nodes.values())found.add(n.id);
       if(found.has('ore'+theme.id)&&found.has(materialsByPlanet[theme.id][0]))break;
     }
     sites.clear();assert(found.has('ore'+theme.id)&&found.has(materialsByPlanet[theme.id][0]),theme.id+' natural '+[...found]);
   }
   const previous=progress.materials;
   await changeProgress(s=>{s.materials={livingVine:62*64};return true;});
   res.scan();res.nearest=[...res.nodes.values()][0];
   const blocked=res.nearest;
   blocked.hits=2;await res.harvest();
   assert(res.nodes.has(blocked.key)&&!progress.harvested[blocked.key],'lost full-pack pickup');
   await changeProgress(s=>{s.materials=previous;return true;});
   const full=await changeProgress(s=>{s.materials.livingVine=64*64;return true;});
   assert(full===false && loadProgress().materials.livingVine===65,'capacity');
   await changeProgress(s=>moveCargo(s,gun));
   ship=new Spaceship();
   const flight=new SurveyFlight(SurveyGeography.themes[0],'PatrolTest',95);
   flight.outpost.requestedFaction='crimson_regime';
   const enemy=new OrbitalPatrol(flight);
   await enemy.spawn();
   assert(enemy.root && enemy.owner.hull==='aegis-bastion','fighter');
   enemy.tick(.05);assert(enemy.phase==='patrol','patrol');
   enemy.root.position.copy(ship.position);enemy.root.position.z-=18;
   enemy.reload=0;enemy.tick(.05);
   assert(enemy.phase==='pursuit'&&enemy.rounds.some(b=>b.hostile),'attack');
   ship.shieldCharges=1;ship.cooldown=0;
   function landShot(){
     enemy.reload=0;enemy.tick(.02);
     const shot=enemy.rounds.find(b=>b.hostile);
     shot.shape.setPosition(ship.position.x,ship.position.y,ship.position.z);
     enemy.tick(.01);
   }
   landShot();assert(!ship.shieldCharges,'shield');
   ship.cooldown=0;const hp=ship.health;landShot();assert(ship.health===hp-1,'hull');
   for(let i=0;i<3;i++){
     enemy.cool=0;enemy.fire();
     for(let j=0;j<35&&enemy.hp===3-i;j++)enemy.tick(.016);
     assert(enemy.hp===2-i,'bolt '+i);
     if(i===1)assert(enemy.phase==='retreat','retreat');
   }
   assert(!enemy.root,'destruction');enemy.close();flight.dispose();
   return flight.outpost.key;
 }
 const key=await ev('('+checkCargo.toString()+')()');
 console.log('Gameplay checks passed',key);
 await send('Page.reload',{ignoreCache:true},s);
 await wait("typeof yardRoom!=='undefined' && !!yardRoom?.active && gameReady");
 if(!await ev("progress.chest.groundOwned[STARTER_SURVEY_WEAPON] && !progress.groundOwned[STARTER_SURVEY_WEAPON] && progress.materials.oreLushForest===2 && progress.orbitOwners["+JSON.stringify(key)+"].faction==='crimson_regime'"))throw Error('reload');
 console.log('Chest, minerals and ownership reloaded');
 async function checkReturn(){
   const assert=(ok,msg)=>{if(!ok)throw Error(msg);};
   document.querySelector('dialog[open]')?.close();noLoop();
   const original=JSON.stringify(progress.exchangeStock);
   await roomAction('use-ship');
   assert(original===JSON.stringify(progress.exchangeStock),'shelf persistence');
   for(const cmd of ['store-armory','store-equipment']){
     const g=storeVisit.targets.get(cmd).gear,r=gearRecipe(g);
     await changeProgress(s=>{s.totalCoins=r.price;s.materials[r.resource]=r.count;return true;});
     await roomAction(cmd);await roomAction(cmd);
     assert(progress.groundSlots[gearSlot(g)]===g.id,'gear '+g.id);
     await selectQuick(packSlots(progress).findIndex(row=>row?.id===g.id));
     assert(progress.groundSlots[gearSlot(g)]===g.id,'hotbar '+g.id);
   }
   const yard=storeVisit.targets.get('store-traversal').yard;
   const resource=yardResource(yard);
   await changeProgress(s=>{s.materials[resource]=yard.unlock.quantity;return true;});
   await roomAction('store-traversal');await roomAction('store-traversal');
   assert(progress.ownedYards[yard.id]&&progress.materials[resource]===0,'yard');
   assert(upgradeManifest.launcher.textContent==='Pirate Battle','battle button');
   await pirateBattle();
   assert(chaseActive&&pirates.length===3&&!shipyardOpen,'battle start');
   ship.shieldCharges=100;
   let rocks=false;
   for(let i=0;i<300&&chaseActive;i++){
     if(i%6===0)battleTrigger=true;
     updateChase(.05);rocks ||= asteroids.length>0;
   }
   assert(rocks&&!chaseActive,'timed chase');

   for(let i=0;i<300&&!yardRoom.active;i++)await new Promise(resolve=>setTimeout(resolve,50));
   assert(yardRoom.active&&shipyardOpen,'return');
   await roomAction('use-ship');
   assert(storeVisit&&JSON.stringify(progress.exchangeStock)!==original,'rotation');
   return {yard:yard.id,newOffers:storeVisit.targets.size};
 }
 console.log('Return checks',await ev('('+checkReturn.toString()+')()'));
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>c.kill());
