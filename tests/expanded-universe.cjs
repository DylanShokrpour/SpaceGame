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
 console.log('modular wildlife',await ev(`(async()=>{
 const cat=await loadWildlifeCatalog(),fixture=${JSON.stringify(JSON.parse(fs.readFileSync(path.join(__dirname,"../wildlife/modular-worked-example.json"),"utf8")))};
 const base=fixture.record,rig=discoveryRig(cat,base),atlas=yardRoom.atlas;
 for(const path of [rig.glb,rig.distantVariant.glb,rig.glb]){
   const model=await prepareWildlife(await acquireWildlife(path),path,base,rig,cat);
   model.path=path;
   const selected=cat.selection.nodeSelection(rig.profile,base.parts,base);
   for(const [name,visible] of selected){if(model.scene.getObjectByName(name)?.visible!==visible)throw Error('wrong visibility '+name);}
   model.mixer.clipAction(model.clips.find(c=>c.name==='Walk')).play();model.mixer.update(.3);
   model.scene.traverseVisible(n=>{if(n.isSkinnedMesh && n.skeleton.bones.some(b=>!b))throw Error('missing bone');});
   removeWildlifeModel(model);
 }
 await atlas.previewSpecies({appearance:JSON.parse(JSON.stringify(base))},atlas.version);
 world.scene.renderer.render(world.scene.object3D,world.scene.camera);atlas.clearPreview();
 const actors=[];
 for(let index=0;actors.length<3 && index<64;index++){
   const species=wildlifeSpecies(cat,728,'forest floor',index,'luminous',false,'BioluminescentForest');
   if(species?.profileId!==rig.id)continue;
   const actor=await prepareWildlife(await acquireWildlife(rig.glb),rig.glb,species,rig,cat);
   actor.path=rig.glb;actor.scene.position.x=actors.length*2;world.scene.object3D.add(actor.scene);
   actor.mixer.clipAction(actor.clips.find(c=>c.name==='Walk')).play();actor.mixer.update(.2*(actors.length+1));
   actors.push({actor,species});
 }
 if(actors.length!==3 || new Set(actors.map(a=>JSON.stringify(a.species.parts))).size!==3)throw Error('Roster diversity');
 if(new Set(actors.map(a=>[...a.actor.skeletons.values()][0].bones[0])).size!==3)throw Error('Shared pose');
 world.scene.renderer.render(world.scene.object3D,world.scene.camera);
 const species=actors[0].species;
 atlasRecord('wildlife',species.seed,{name:'V3 regression',appearance:species,planet:'test'});
 sessionStorage.setItem('v3-regression',JSON.stringify(species));
 actors.forEach(({actor})=>removeWildlifeModel(actor));
 return [cat.modules.profiles.length,base.parts,base.layout];
 })()`));
 console.log('desk',await ev("({buttons:yardRoom.atlas.targets.length,name:yardRoom.atlas.desk.name})"));
 console.log('desktop ray',await ev(`(()=>{
 const desk=yardRoom.atlas,target=desk.targets.find(t=>t.userData.category==='wildlife');
 world.scene.object3D.updateMatrixWorld(true);
 const at=target.getWorldPosition(new THREE.Vector3());
 const normal=new THREE.Vector3(0,0,1).applyQuaternion(target.getWorldQuaternion(new THREE.Quaternion()));
 const ray=new THREE.Raycaster(at.clone().addScaledVector(normal,.35),normal.negate());
 pressRoomRay(ray);if(desk.category!=='wildlife')throw Error('Atlas hit target');return desk.category;
 })()`));
 await ev("noLoop();playFromYard(false,true)");
 console.log(await ev(`(async()=>{
 const out={events:[],mode:survey.mode};for(const kind of universeTest.events){
 if(!universeTest.start(kind))throw Error('start '+kind);
 const e=spaceEvent;await e.ready;if(!e.visible)throw Error('assets '+kind);
 e.update(.016);if(kind==='gravity'){const p=ship.position.copy(); ship.position.set(e.position.x+1,e.position.y+1,e.position.z+1);out.pull=e.pull().mag();ship.position.set(p.x,p.y,p.z);}
 if(kind==='meteors'){const p=ship.position.copy();ship.position.set(e.position.x,e.position.y,e.position.z).add(e.cores[0].position);e.update(0);out.hp=ship.health;ship.position.set(p.x,p.y,p.z);}
 if(kind==='crystals'){const count=ship.coinsCollected;e.reward.collect();e.update(.01);if(ship.coinsCollected!==count+1)throw Error('Crystal reward');}
 out.events.push([kind,e.root.children.length,e.mixers.length]);const p=ship.position.z;ship.position.z=e.root.position.z-90;updatePhenomena(.01);ship.position.z=p;if(spaceEvent)throw Error('cleanup');
 }
 universeTest.start('gravity');await spaceEvent.ready;await survey.begin();if(spaceEvent)throw Error('entry conflict');survey.update(9);out.surface=survey.mode;
 async function surfaceWildlife(flight){
   for(let i=0;i<220;i++){
     flight.update(.07);
     const loaded=[...flight.wildlife.animals.values()].filter(a=>a.model && a.group.position.length()>flight.globe.radius*.9);
     if(loaded.length)return loaded.map(a=>a.rig.id);
     await new Promise(resolve=>setTimeout(resolve,30));
   }
   throw Error('No natural wildlife on '+flight.globe.theme.id);
 }
 out.surfaceWildlife=await surfaceWildlife(survey);
 await recordSurvey(survey,'Landed');
 const other=new SurveyFlight(SurveyGeography.themes.find(t=>t.id==='VolcanicBadlands'),'Ember QA',90);
 await other.geographyReady;other.enterSurface();other.update(9);out.volcanicWildlife=await surfaceWildlife(other);await recordSurvey(other,'Surveyed');other.dispose();
 const eco=await loadEcosystems();out.eco=[...eco.keys()];const catalog=await fetch(wildlifeManifest).then(r=>r.json());
 for(const [id,profile] of eco){const rig=catalog.rigProfiles.find(r=>r.id===id);if(rig.skeletonId!==profile.skeletonId)throw Error(id);const asset=await shipLoader.loadAsync(new URL(profile.glb,universeBase).href);if(!profile.additionalClips.every(a=>asset.animations.some(c=>c.name===a.name)))throw Error('clips '+id);}
 const rig=catalog.rigProfiles.find(r=>r.id==='rad-tumblecus');
 const species=wildlifeSpecies(catalog,survey.globe.seed,'forest floor',1,'forest');
 if(species){const live=catalog.rigProfiles.find(r=>r.id===species.profileId);recordAnimal({rig:live,species,habitat:'forest floor',clearance:1},survey.globe);}
 const pose={normal:new THREE.Vector3(0,1,0),home:new THREE.Vector3(0,1,0),model:true,habitat:'forest floor',phase:0};
 const hunter={...pose,rig:{ecologicalRole:'predator'},clearance:2};const prey={...pose,rig:{ecologicalRole:'grazer'},clearance:1};const w={time:2,globe:{radius:5000},animals:new Map([[1,hunter],[2,prey]])};
 chooseWildlifeActivity(hunter,w);chooseWildlifeActivity(prey,w);out.behaviors=[hunter.activity,prey.activity];
 const tumble=eco.get('rad-tumblecus'),gltf=await shipLoader.loadAsync(new URL(tumble.glb,universeBase).href);
 const grazer={...prey,activity:'graze',target:prey.normal,model:{clips:gltf.animations},habitat:'forest floor'};
 out.feed=ecosystemMotion(grazer,w,tumble,'Walk','Idle');grazer.activity='rest';
 out.settle=ecosystemMotion(grazer,w,tumble,'Walk','Idle');w.time+=8;out.sleep=ecosystemMotion(grazer,w,tumble,'Walk','Idle');
 await recordLeviathan('celestial-whale');await recordRuin('ruin-empyrean-observatory','test world','test site',{fragment:'orrery-mural',solved:true});
 if(out.hp!==2 || out.pull>=STEERING_SPEED || out.behaviors.join('/')!=='chase/flee' || out.feed!=='EcoBrowse' || out.sleep!=='EcoSleep')throw Error(JSON.stringify(out));
 const stable=discoveryName(survey.globe.seed,survey.globe.theme.id);
 if(stable!==discoveryName(survey.globe.seed,survey.globe.theme.id))throw Error('Unstable name');
 await new Promise(r=>setTimeout(r,150));out.records=Object.fromEntries(Object.entries(loadProgress().atlas).map(([k,v])=>[k,Object.keys(v).length]));
 if(out.records.special!==6 || out.records.planet!==2 || out.records.wildlife!==2)throw Error('Record counts');
 return out;})()`));
 await send('Page.reload',{},s);await wait("typeof yardRoom!=='undefined' && !!yardRoom?.atlas?.screen");
 await ev(`(async()=>{
 const saved=JSON.parse(sessionStorage.getItem('v3-regression'));
 const row=Object.values(loadProgress().atlas.wildlife).find(r=>r.name==='V3 regression');
 if(JSON.stringify(row?.appearance)!==JSON.stringify(saved))throw Error('V3 save changed');
 await yardRoom.atlas.previewSpecies(row,yardRoom.atlas.version);
 yardRoom.atlas.clearPreview();
 })()`);
 await ev("yardRoom.atlas.press({object:yardRoom.atlas.targets.find(n=>n.userData.category==='wildlife')})");
 await wait("!!yardRoom.atlas.animal");await ev("yardRoom.atlas.press({object:yardRoom.atlas.targets.find(n=>n.userData.category==='cosmic')})");
 await wait("!!yardRoom.atlas.animal");await ev("yardRoom.atlas.press({object:yardRoom.atlas.targets.find(n=>n.userData.category==='planet')})");
 if(await ev('Object.keys(loadProgress().atlas.special).length')!==6)throw Error('Reload lost discoveries');
 console.log('reload',await ev("({events:Object.keys(loadProgress().atlas.special).length,planet:!!yardRoom.atlas.planet,seedNames:['x','y','z'].map(s=>discoveryName(s,'TropicalCoast'))})"));
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>c.kill());
