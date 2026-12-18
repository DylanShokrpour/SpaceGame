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
  const selected=v.targets.get(v.selected);
  if(cmd==='store-editor')return 'Loadout Editor';
  if(cmd==='store-confirm')return v.message||'Choose a display';
  if(cmd==='store-status'){
    const balance='Balance: '+progress.totalCoins+' coins';
    return selected?selected.name+'   /   '+balance+'\n'+offerText(selected)
      :'Imperial Exchange   /   '+balance+'\nSelect an item on a pedestal to preview it';
  }
  return '';
}
async function buildOutfitters(){
  const spec=await fetch(exchangeURL).then(r=>r.json());
  const root=(await shipLoader.loadAsync(new URL(spec.replacementAsset,exchangeURL).href)).scene;
  root.position.set(storeX,0,0);
  const screens=[];
  function sign(parent,command,w,h,x=0,y=0,z=0,angle=0){
    const color=command==='store-status'?0x291425:command==='store-confirm'?0x006256:0x621925;
    const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,.022),new THREE.MeshBasicMaterial({color}));
    mesh.position.set(x,y,z);mesh.rotation.y=angle;parent.add(mesh);
    const trim=new THREE.Mesh(new THREE.BoxGeometry(w+.035,h+.035,.016),new THREE.MeshBasicMaterial({color:0xe8b652}));
    trim.position.z=-.012;mesh.add(trim);
    screens.push({owner:root,mesh,anchor:mesh,spec:{mesh:command,command,sizeMeters:[w,h],runtimeLayerOffsetMeters:.014}});
  }
  for(const s of spec.stations)sign(root.getObjectByName(s.promptAnchor),'store-'+s.id,2.05,.64);
  const center=root.getObjectByName(spec.centralStage.promptAnchor);
  sign(center,'store-status',3.1,.48,0,.1,.12);
  sign(center,'store-confirm',3.1,.24,0,-.305,.12);
  sign(center,'store-editor',1.51,.21,-.795,-.58,.12);
  sign(center,'store-return',1.51,.21,.795,-.58,.12);
  sign(root.getObjectByName(spec.returnToHangar.anchor),'store-return',2.1,.4,0,.3,.4,Math.PI);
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
  const v=storeVisit,selected=v.targets.get(v.selected);
  const mount=v.root.getObjectByName(v.spec.centralStage.displayAnchor);
  mount.clear();
  mount.rotation.y=0;
  // Borrow the loaded display's meshes and materials. Only the shelf owns them.
  if(selected && (selected.gear || selected.yard || !shownShip || activeFleetShip())){
    const item=selected.holder.clone(true);
    item.rotation.y=0;
    item.position.y=1.95;
    if(selected.gear?.category==='sword')item.rotation.z=-.65;
    item.scale.multiplyScalar(selected.yard?1.95:1.85);
    mount.add(item);
    return;
  }
  if(!shownShip)return;
  const model=shownShip.clone(true),box=new THREE.Box3().setFromObject(model),size=box.getSize(new THREE.Vector3());
  const center=box.getCenter(new THREE.Vector3());center.y=box.min.y;
  model.position.sub(center);
  const fit=new THREE.Group();fit.add(model);fit.scale.setScalar(Math.min(1,6.8/Math.hypot(size.x,size.z)));
  mount.add(fit);
}
function tickExchange(dt){
  for(const a of storeVisit.targets.values())if(!a.yard)a.holder.rotation.y+=dt*.58;
  const selected=storeVisit.targets.get(storeVisit.selected);
  const mount=storeVisit.root.getObjectByName(storeVisit.spec.centralStage.displayAnchor);
  if(!selected?.yard)mount.rotation.y+=dt*(selected?.gear ? .55 : .22);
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
    rig.position.set(storeX+x,y,z);room.floor=y;resetRoomWalk();
    const [lookX,,lookZ]=store.spec.shopSpawn.lookDirection || [0,0,-1];
    faceRoomSpawn(Math.atan2(-lookX,-lookZ));
    upgradeManifest.storeButton.textContent='Return to hangar';
    storeVisit.screens.find(r=>r.spec.command==='store-confirm').mesh.visible=false;
    displayShip();store.root.updateMatrixWorld(true);renderRoomPanels();exchangeFade();
  }catch(e){storeBuild=null;console.warn('Exchange unavailable',e);notifySurvey('Shop unavailable');}
  finally{enteringStore=false;}
}
function exitOutfitters(){
  if(!storeVisit)return;
  const {room,position,rotation,floor,root,screens}=storeVisit;
  root.getObjectByName(storeVisit.spec.centralStage.displayAnchor).clear();
  storeVisit=null;root.removeFromParent();
  room.screens=room.screens.filter(r=>!screens.includes(r));
  const rig=world.camera.holder.object3D;
  rig.position.copy(position);rig.quaternion.copy(rotation);room.floor=floor;resetRoomWalk();
  centerViewHeading(rigHeading(),true);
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
async function exchangeAction(cmd){
  const v=storeVisit;
  if(!v||v.busy||yardBusy||cmd==='store-status')return;
  if(cmd==='store-editor'){
    const category=v.targets.get(v.selected)?.path?'ship':'ground';
    exitOutfitters();
    return upgradeManifest.open(category);
  }
  if(cmd==='store-confirm')cmd=v.selected;
  const a=v.targets.get(cmd);
  if(!a)return;
  v.busy=true;
  try{
    if(v.selected!==cmd){
      v.selected=cmd;v.message=FREE_LOADOUT?'Equip':'Confirm purchase';
      if((a.gear||a.yard)&&previewUpgrade){previewUpgrade=null;await showDraft();}
      if(a.gear){
        if(progress.groundOwned[a.gear.id])v.message='Equip';
        if(progress.chest.groundOwned[a.gear.id])v.message='Retrieve from hangar chest';
      }else if(a.yard){
        v.message=yardOffer(yardIds.indexOf(a.yard.id)).available?'Confirm and use':'More materials needed';
      }else{
        previewUpgrade=stageDesign(a);await showDraft();
        v.message=craftProblem(progress,a)||byId('buy-upgrade').textContent;
      }
    }else if(a.yard){
      if(yardOffer(yardIds.indexOf(a.yard.id)).available)await chooseYard(a.yard.id);
    }else if(a.gear){
      const equipped=await purchaseGear(a.gear);
      v.message=equipped?'Hotbar '+((progress.activeSlot+1)%10)+' / I for full pack':gearNotice;
    }else if(previewUpgrade?.partId===a.partId && !byId('buy-upgrade').disabled){
      v.message=await buyUpgrade()||'Check requirements';
    }
  }catch(e){v.message=e.message;console.warn(e);}
  finally{
    v.busy=false;
    if(storeVisit===v){
      v.screens.find(r=>r.spec.command==='store-confirm').mesh.visible=true;
      displayShip();renderRoomPanels();
    }
  }
}

