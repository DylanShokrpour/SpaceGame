const exchangeURL=new URL('assets/Planet-Parade-Imperial-Exchange/imperial-exchange.json',document.baseURI);
let battleOnly=false,battleTrigger=false,enteringStore=false;
async function pirateBattle(){
  if(!shipyardOpen||!yardRoom.active||yardRoom.launching||yardBusy||buying||storeVisit||battleOnly)return;
  battleOnly=true;battleTrigger=false;
  if(!shownShip)await showDraft();
  if(!shownShip || !yardRoom.active){battleOnly=false;return;}
  await playFromYard(false,true);
  if(shipyardOpen){battleOnly=false;return;}
  testChase();
}

// Save the draw, never merchandise balances. Return from gameplay is the only rotation.
async function refreshStock(){
  await changeProgress(s=>{s.exchangeSeed=freshSeed();delete s.exchangeStock;return true;});
}
function makeStock(s,gear,art){
  const pick=cosmeticPicker(s.exchangeSeed??=freshSeed());
  const stock={},parts=designParts();
  for(const [id,path] of Object.entries({engine:'engine',stability:'stability',maneuver:'maneuverability',hull:'hull',defense:'shield',cargo:'cargo',cockpit:'cockpit-tech'})){
    const pool=catalog.parts.filter(p=>p.upgradePath===path && fits(p,parts.hull.id,parts.cabin.id) &&
      (p.tier===1||s.ownedUpgrades[path+'/'+(p.tier-1)]));
    if(pool.length)stock[id]={kind:'part',id:pick(pool).id};
  }
  const guns=gear.items.filter(i=>i.category!=='shield' && i.id!==STARTER_SURVEY_WEAPON);
  stock.armory={kind:'gear',id:pick(guns).id};
  stock.equipment={kind:'gear',id:pick(gear.items.filter(i=>i.category==='shield')).id};
  const special=[...guns.filter(i=>i.id!==stock.armory.id).map(i=>({kind:'gear',id:i.id})),
    ...art.equipment.filter(i=>i.id.endsWith('hullflower') && (i.id==='living-hullflower'||s.ownedUpgrades['hullflower/1'])).map(i=>({kind:'flower',id:i.id}))];
  stock.featured=pick(special);
  const locked=yardIds.slice(1).filter(id=>!s.ownedYards?.[id]);
  stock.traversal={kind:'yard',id:pick(locked.length?locked:yardIds.slice(1))};
  return stock;
}
function article(ref,art){
  const id=ref.id;
  if(ref.kind==='yard'){
    const e=yardCatalog.environments.find(e=>e.id===id);
    return {name:e.name,yard:e,url:new URL(e.preview.image,premiumBase)};
  }
  if(ref.kind==='gear'){
    const item=gearData.items.find(i=>i.id===id);
    return {name:item.name,gear:item,url:new URL(item.glb,gearBase)};
  }
  const flower=ref.kind==='flower';
  const p=flower?art.equipment.find(i=>i.id===id):partsById.get(id);
  const tier=flower?(id==='living-hullflower'?1:2):p.tier;
  return {name:p.displayName,path:flower?'hullflower':p.upgradePath,tier,partId:flower?'hullflower-'+tier:id,
    url:flower?new URL(p.models[0].glb,planetaryBase):new URL(p.glb,catalogURL)};
}
function offerText(a){
  if(a.yard){
    const e=a.yard,u=e.unlock;
    return 'Shipyard environment\n'+(progress.ownedYards?.[e.id]?'Owned • Use yard':
      (progress.materials[yardResource(e)]||0)+' / '+u.quantity+' '+u.resourceName);
  }
  if(a.gear){
    const g=a.gear,r=gearRecipe(g);
    return groundRecipes[g.id].ability+'\n'+(progress.chest.groundOwned[g.id]?'In storage':progress.groundOwned[g.id]?'Owned • Equip':
      FREE_LOADOUT?'Free to equip':r.price+' coins + '+r.count+' '+g.crafting.resourceName);
  }
  const r=craftRecipe(a.path,a.tier);
  return r.effect+'\n'+(progress.ownedUpgrades[a.path+'/'+a.tier]?'Owned • Install':FREE_LOADOUT?'Free to equip':r.price+' coins + '+Object.entries(r.materials).map(([id,n])=>n+' '+resourceTypes[id][0]).join(', '));
}
function exchangeLabel(cmd){
  const v=storeVisit;if(!v)return '';
  const a=v.targets.get(cmd);
  if(a)return a.name+'\n'+offerText(a)+'\n'+(v.selected===cmd?v.message:'Inspect');
  const labels={'store-save':'Save design','store-paint':'Paint','store-form':'Generate','store-fleet':'Owned ships','store-home':'Owned yards','store-tool':'Pickaxe','store-kit':'Owned gear','store-module':'Owned parts'};
  if(cmd==='store-status')return (activeFleetShip()?.displayName||draft.name)+'   /   '+progress.totalCoins+' coins\n'+(v.status||'Customize your ship');
  return labels[cmd]||'';
}
async function buildOutfitters(){
  const spec=await fetch(exchangeURL).then(r=>r.json());
  const root=(await shipLoader.loadAsync(new URL(spec.replacementAsset,exchangeURL).href)).scene;
  root.position.set(storeX,0,0);
  const screens=[];
  function sign(parent,command,w,h,x=0,y=0,z=0,angle=0){
    const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,.022),new THREE.MeshBasicMaterial({color:command==='store-status'?0x291425:0x621925}));
    mesh.position.set(x,y,z);mesh.rotation.y=angle;parent.add(mesh);
    const trim=new THREE.Mesh(new THREE.BoxGeometry(w+.035,h+.035,.016),new THREE.MeshBasicMaterial({color:0xe8b652}));
    trim.position.z=-.012;mesh.add(trim);
    screens.push({owner:root,mesh,anchor:mesh,spec:{mesh:command,command,sizeMeters:[w,h],runtimeLayerOffsetMeters:.014}});
  }
  for(const s of spec.stations)sign(root.getObjectByName(s.promptAnchor),'store-'+s.id,2.05,.64);
  const center=root.getObjectByName(spec.centralStage.promptAnchor);
  sign(center,'store-status',3.16,.4,0,.19,.12);
  ['form','paint','save','fleet','module','kit','tool','home'].forEach((name,i)=>
    sign(center,'store-'+name,.77,.23,(i%4-1.5)*.8,-.16-.27*Math.floor(i/4),.12));
  sign(root.getObjectByName(spec.returnToHangar.anchor),'store-return',2.1,.4,0,.3,.4,Math.PI);
  sign(center,'store-return',1.45,.21,0,-.7,.12);
  return {root,screens,spec,targets:new Map(),models:[]};
}
async function loadStock(store){
  const [gear,{art}]=await Promise.all([loadGear(),readPlanetaryLibrary(),readYards()]);
  if(!progress.exchangeStock)await changeProgress(s=>{s.exchangeStock??=makeStock(s,gear,art);return true;});
  if(store.stock===progress.exchangeSeed)return;
  for(const model of store.models)releaseAssembly(model);
  store.models=[];store.targets.clear();
  await Promise.all(store.spec.stations.map(async station=>{
    const a=article(progress.exchangeStock[station.id],art);
    store.targets.set('store-'+station.id,a);
    const holder=new THREE.Group();store.models.push(holder);
    store.root.getObjectByName(station.modelAnchor).add(holder);
    holder.position.y=.91;
    if(a.yard){
      const map=await new THREE.TextureLoader().loadAsync(a.url.href);
      map.colorSpace=THREE.SRGBColorSpace;
      holder.add(new THREE.Mesh(new THREE.PlaneGeometry(2.25,1.3),new THREE.MeshBasicMaterial({map,side:THREE.DoubleSide})));
    }else{
      const scene=(await shipLoader.loadAsync(a.url.href)).scene;
      const box=new THREE.Box3().setFromObject(scene);
      scene.position.sub(box.getCenter(new THREE.Vector3()));
      holder.add(scene);holder.scale.setScalar(1.55/Math.max(...box.getSize(new THREE.Vector3()).toArray()));
    }
    a.holder=holder;holder.userData.command='store-'+station.id;
  }));
  store.stock=progress.exchangeSeed;
}
function displayShip(){
  if(!storeVisit||!shownShip)return;
  const mount=storeVisit.root.getObjectByName('display_ship');
  mount.clear();
  if(storeVisit.gearPreview){mount.add(storeVisit.gearHolder);return;}
  const model=shownShip.clone(true),box=new THREE.Box3().setFromObject(model),size=box.getSize(new THREE.Vector3());
  const center=box.getCenter(new THREE.Vector3());center.y=box.min.y;
  model.position.sub(center);
  const fit=new THREE.Group();fit.add(model);fit.scale.setScalar(Math.min(1,6.8/Math.hypot(size.x,size.z)));
  mount.add(fit);
}
function tickExchange(dt){
  for(const a of storeVisit.targets.values())if(!a.yard)a.holder.rotation.y+=dt*.58;
  storeVisit.root.getObjectByName('display_ship').rotation.y+=dt*.15;
}
function exchangeFade(){
  document.body.classList.remove('exchange-fade');
  void document.body.offsetWidth;document.body.classList.add('exchange-fade');
}
async function visitOutfitters(){
  const room=yardRoom;
  if(storeVisit||enteringStore||!room.active||room.launching||tourHome)return;
  enteringStore=true;
  try{
    const store=await (storeBuild??=buildOutfitters());
    await loadStock(store);
    if(!room.active||room!==yardRoom||room.launching)return;
    const rig=world.camera.holder.object3D;
    storeVisit={...store,room,position:rig.position.clone(),rotation:rig.quaternion.clone(),floor:room.floor};
    room.screens.push(...store.screens);world.scene.object3D.add(store.root);
    const [x,y,z]=store.spec.shopSpawn.localPosition;
    rig.quaternion.identity();rig.position.set(storeX+x,y,z);room.floor=y;resetRoomWalk();
    upgradeManifest.storeButton.textContent='Return to hangar';
    displayShip();store.root.updateMatrixWorld(true);renderRoomPanels();exchangeFade();
  }catch(e){storeBuild=null;console.warn('Exchange unavailable',e);notifySurvey('Shop unavailable');}
  finally{enteringStore=false;}
}
function exitOutfitters(){
  if(!storeVisit)return;
  const {room,position,rotation,floor,root,screens}=storeVisit;
  if(storeVisit.gearPreview)removeWildlifeModel(storeVisit.gearPreview);
  storeVisit=null;root.removeFromParent();
  room.screens=room.screens.filter(r=>!screens.includes(r));
  const rig=world.camera.holder.object3D;
  rig.position.copy(position);rig.quaternion.copy(rotation);room.floor=floor;resetRoomWalk();
  exchangeFade();
  if(previewUpgrade){previewUpgrade=null;showDraft();}
}
function shopFloor(x,z){
  const nav=storeVisit.spec.navigation,b=nav.outerMainFloor;
  if(x<b.xMin+.36||x>b.xMax-.36||z<b.zMin+.36||z>b.zMax-.36)return null;
  for(const p of nav.circularProxies)if(Math.hypot(x-p.centerXZ[0],z-p.centerXZ[1])<p.radius+.32)return null;
  for(const p of nav.perimeterProxies)if(Math.abs(x-p.centerXZ[0])<p.halfSizeXZ[0]+.32&&Math.abs(z-p.centerXZ[1])<p.halfSizeXZ[1]+.32)return null;
  const {recommendedStairRamp:r,rearLanding:l}=nav.upperArchitecture;
  if(z<=l.zMax&&x>=l.xMin&&x<=l.xMax)return yardRoom.floor>1.65?l.topY:null;
  if(z<r.bottomZ&&r.centerX.some(c=>Math.abs(x-c)<r.width/2)){
    const h=r.topY*(r.bottomZ-z)/(r.bottomZ-r.topZ);
    return Math.abs(h-yardRoom.floor)<.4?h:null;
  }
  return yardRoom.floor>.45?null:b.topY;
}

function stageDesign(a){
  return {path:a.path,tier:a.tier,partId:a.partId,seed:progress.ownedUpgrades[a.path+'/'+a.tier]?.designs?.[a.partId]?.seed??freshSeed(),palette:draft.palette,paintPattern:draft.paintPattern};
}
async function stageControls(v,cmd){
  previewUpgrade=null;v.selected=null;
  if(cmd==='store-home'){
    const ids=['asterline',...yardIds.filter(id=>progress.ownedYards?.[id])];
    const next=ids[(ids.indexOf(yardRoom.environment?.id||'asterline')+1)%ids.length];
    if(ids.length===1){v.status='Only Asterline owned';return;}
    await chooseYard(next);return;
  }
  if(cmd==='store-fleet'){
    const ids=['',...fleetList.filter(s=>progress.blueprintShips?.[s.id]).map(s=>s.id)];
    await selectFleetShip(ids[(ids.indexOf(activeFleetShip()?.id||'')+1)%ids.length]);
    v.status=ids.length===1?'Recover fleet blueprints from outposts':'Active ship changed';return;
  }
  if(cmd==='store-tool'||cmd==='store-kit'){
    const ids=Object.keys(progress.groundOwned).filter(id=>progress.groundOwned[id]);
    if(cmd==='store-kit')v.kit=((v.kit??-1)+1)%ids.length;
    const id=cmd==='store-tool'?'pickaxe':ids[v.kit];
    if(!id||!progress.groundOwned[id]){v.status='Retrieve from hub storage';return;}
    await changeProgress(s=>selectPack(s,packSlots(s).findIndex(r=>r?.id===id)));
    const item=gearData.items.find(i=>i.id===id)||{id,glb:new URL(fieldArt.pickaxe.url,document.baseURI).href};
    const model=await gearModel(item);
    if(v!==storeVisit){removeWildlifeModel(model);return;}
    v.gearPreview=model;
    const bounds=new THREE.Box3().setFromObject(model.scene);
    model.scene.position.sub(bounds.getCenter(new THREE.Vector3()));
    const holder=new THREE.Group();holder.position.y=1.3;
    holder.scale.setScalar(2.2/Math.max(...bounds.getSize(new THREE.Vector3()).toArray()));
    holder.add(model.scene);v.gearHolder=holder;
    v.status=slotName({id,gear:true,n:1})+' equipped';return;
  }
  if(activeFleetShip()){v.status='Select the modular starter first';return;}
  if(cmd==='store-form')draft=rollStarter();
  if(cmd==='store-paint'){
    const seed=freshSeed();draft=paintDesign({...draft,paintSeed:seed},cosmeticPicker(seed));
  }
  if(cmd==='store-module'){
    const {hull,cabin}=designParts();
    const owned=Object.values(progress.ownedUpgrades).flatMap(o=>Object.values(o.designs||{}))
      .filter(a=>a.path==='hullflower'||partsById.has(a.partId)&&fits(partsById.get(a.partId),hull.id,cabin.id));
    if(!owned.length){v.status='No compatible owned modules';return;}
    v.module=((v.module??-1)+1)%owned.length;previewUpgrade=owned[v.module];
  }
  await showDraft();
  if(!shownShip){v.status='Assembly unavailable';return;}
  if(cmd==='store-save'){
    saveStarter();shopControls();v.status='Design saved';
  }else v.status=previewUpgrade?'Preview • '+pathLabels[previewUpgrade.path]+' • Save to install':'Preview • Save design to keep';
}
async function exchangeAction(cmd){
  const v=storeVisit;
  if(!v||v.busy||yardBusy||cmd==='store-status')return;
  v.busy=true;
  if(v.gearPreview){removeWildlifeModel(v.gearPreview);v.gearPreview=null;v.gearHolder=null;}
  try{
    const a=v.targets.get(cmd);
    if(!a){
      if(cmd==='store-save'&&v.ownedPreview){
        await changeProgress(s=>{if(!s.ownedUpgrades[v.ownedPreview.path+'/'+v.ownedPreview.tier])return false;craftEquipment(s,v.ownedPreview);return true;});
      }
      await stageControls(v,cmd);
      v.ownedPreview=cmd==='store-module'?previewUpgrade:null;
    }else if(v.selected!==cmd){
      v.ownedPreview=null;
      v.selected=cmd;v.message='Confirm purchase';
      if((a.gear||a.yard)&&previewUpgrade){previewUpgrade=null;await showDraft();}
      if(a.gear){
        if(progress.groundOwned[a.gear.id])v.message='Equip';
        if(progress.chest.groundOwned[a.gear.id])v.message='Retrieve from storage';
      }else if(a.yard){
        yardCard=yardIds.indexOf(a.yard.id);
        v.message=yardOffer().available?'Confirm and use':'More materials needed';
      }else{
        const {hull,cabin}=designParts();
        if(activeFleetShip() || a.path!=='hullflower'&&!fits(partsById.get(a.partId),hull.id,cabin.id)){
          v.selected=null;v.status='Requires compatible starter';notifySurvey(v.status);return;
        }
        previewUpgrade=stageDesign(a);await showDraft();
        v.message=craftProblem(progress,a)||byId('buy-upgrade').textContent;
        if(JSON.stringify(draft)!==JSON.stringify(savedStarter))v.message='Save design first';
      }
    }else if(a.yard){
      if(yardOffer().available)await chooseYard(a.yard.id);
    }else if(a.gear){
      await purchaseGear(a.gear);v.message=gearNotice;
    }else if(previewUpgrade?.partId===a.partId && !byId('buy-upgrade').disabled){
      await buyUpgrade();v.message=previewUpgrade?'Check requirements':'Installed';
    }
  }catch(e){v.message=v.status=e.message;console.warn(e);}
  finally{
    v.busy=false;
    if(storeVisit===v){displayShip();renderRoomPanels();}
  }
}

