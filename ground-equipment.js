// Dot's manifest supplies model paths, animation names, grip nodes and recipe materials.
const gearBase=new URL('./ground-equipment/',document.baseURI);
// Prototype coin prices follow the existing 15-25 coin ship recipes.
const groundRecipes={
  'cinder-cleaver':{coins:25,ability:'Molten impact'},
  'thornweaver-blade':{coins:20,ability:'Vine snare'},
  'stormglass-saber':{coins:25,ability:'Chain spark'},
  'sporelight-carbine':{coins:20,ability:'Luminous mark'},
  'xeno-displacer':{coins:25,ability:'Spatial push'},
  'tideburst-cannon':{coins:25,ability:'Tidal burst'},
  'reefguard-buckler':{coins:15,ability:'Perfect block'},
  'taffy-bulwark':{coins:20,ability:'Expanding barrier'}
};
let gearNotice="";
let gearData, gearLoading, gearIndex=0, gearDisplay, gearRequest=0;
function loadGear(){
  return gearLoading??=fetch(new URL('ground-equipment-art.json',gearBase)).then(r=>{
    if(!r.ok)throw Error('Equipment catalog '+r.status);
    return r.json();
  }).then(data=>gearData=data).catch(error=>{gearLoading=null;throw error;});
}
function gearSlot(item){return item.category==='shield'?'left':'right';}
function gearRecipe(item){
  const resource=Object.keys(resourceTypes).find(id=>resourceTypes[id][0]===item.crafting.resourceName);
  return {resource,count:item.crafting.quantity,price:groundRecipes[item.id].coins};
}
function gearLabel(){
  const item=gearData?.items[gearIndex];
  if(!item || !gearDisplay || gearDisplay.planetary)return 'Ground equipment';
  if(gearDisplay.phases)return 'Meteor Bloom - preview only';
  if(gearNotice)return item.name+'\n'+gearNotice;
  const recipe=gearRecipe(item),slot=gearSlot(item);
  if(progress.groundSlots?.[slot]===item.id)return item.name+'\n'+groundRecipes[item.id].ability+' - Equipped';
  if(progress.groundOwned?.[item.id])return item.name+'\nEquip';
  if(FREE_LOADOUT)return item.name+' - Free to equip';
  return item.name+' - '+groundRecipes[item.id].ability+'\n'+recipe.price+' coins + '+recipe.count+' '+item.crafting.resourceName;
}
async function craftGround(){
  const item=gearData?.items[gearIndex];
  if(gearDisplay?.item!==item || !item || tourHome || yardBusy || !yardRoom.active || yardRoom.launching)return;
  return purchaseGear(item);
}
async function purchaseGear(item){
  const {resource,count,price}=gearRecipe(item);
  const result=await changeProgress(save=>{
    save.groundOwned??={};save.groundSlots??={};
    if(!save.groundOwned[item.id]){
      if(save.chest.groundOwned[item.id])return false;
      if(!FREE_LOADOUT){
        if(!resource || save.totalCoins<price || (save.materials[resource]||0)<count)return false;
        save.totalCoins-=price;save.materials[resource]-=count;
      }
      save.groundOwned[item.id]=true;
    }
    if(cargoRows(save).length>cargoLimits.slots)return false;
    return selectPack(save,packSlots(save).findIndex(r=>r?.id===item.id));
  });
  if(result)gameAudio?.purchase();
  gearNotice=result?'Equipped':progress.chest.groundOwned[item.id]?'Retrieve from storage':'Check inventory space, coins and materials';
  byId('gear-status').textContent=result?'Equipped '+item.name:'More coins or materials needed';
  shopControls();if(yardRoom.active)renderRoomPanels();return result;
}
async function gearModel(row){
  const path=new URL(row.glb,gearBase).href;
  try{
    const asset=await acquireWildlife(path);
    // Reuse the existing skeleton-safe scene copier with the original materials.
    const model=wildlifeModel(asset,{seed:row.id},{materialRegions:[]},{},1,true);
    model.path=path;return model;
  }catch(error){releaseWildlife(path);throw error;}
}
function gearClip(model,name,loop=false){
  if(!model)return 0;
  const clip=model.clips.find(c=>c.name===name);
  if(!clip)return 0;
  model.mixer.stopAllAction();
  const action=model.mixer.clipAction(clip).reset();
  action.setLoop(loop?THREE.LoopRepeat:THREE.LoopOnce,loop?Infinity:1);
  action.clampWhenFinished=!loop;action.play();return clip.duration;
}
function clearGearDisplay(){
  gearRequest++;gearNotice="";byId('gear-craft').disabled=true;
  if(gearDisplay){gearDisplay.wrapper.removeFromParent();for(const model of (gearDisplay.models || [gearDisplay.model]).slice().reverse())removeWildlifeModel(model);gearDisplay=null;}
}
async function browseGround(step=0){
  if(!yardRoom.active || yardRoom.launching || tourHome || yardBusy)return;
  clearGearDisplay();
  const request=gearRequest, room=yardRoom;
  try{
    const data=await loadGear();
    if(request!==gearRequest)return;
    gearIndex=(gearIndex+step+data.items.length)%data.items.length;
    const item=data.items[gearIndex];
    byId('gear-status').textContent=gearLabel();
    renderRoomPanels();
    const model=await gearModel(item);
    if(request!==gearRequest || room!==yardRoom){removeWildlifeModel(model);return;}
    const wrapper=new THREE.Group(),bounds=new THREE.Box3().setFromObject(model.scene);
    model.scene.position.sub(bounds.getCenter(new THREE.Vector3()));
    wrapper.scale.setScalar(.52/Math.max(...bounds.getSize(new THREE.Vector3()).toArray()));
    wrapper.position.set(0,.57,.13);wrapper.add(model.scene);
    room.gearPanel.add(wrapper);
    gearDisplay={wrapper,model,item};byId('gear-craft').disabled=false;gearClip(model,'Idle',true);
    byId('gear-status').textContent=gearLabel();renderRoomPanels();
    document.body.classList.remove('yard-menu');
  }catch(error){byId('gear-status').textContent='Equipment preview unavailable: '+error.message;}
}
function equipmentCommand(command){
  if(command==='gear-craft'){if(gearDisplay?.item)craftGround();else browseGround();return;}
  browseGround(command==='gear-prev'?-1:1);
}
// The enhancement can be inspected independently while its parent cannon is unavailable.
async function previewMeteorBloom(){
  if(!yardRoom.active || yardBusy || tourHome || yardRoom.launching)return;
  clearGearDisplay();
  const token=gearRequest;
  try{
    const data=await loadGear(),phases=data.enhancements[0].impactPhases;
    const row=data.effects.find(e=>e.id===phases[0].assetId), model=await gearModel(row);
    if(token!==gearRequest){removeWildlifeModel(model);return;}
    const wrapper=new THREE.Group();wrapper.add(model.scene);
    wrapper.scale.setScalar(.23);wrapper.position.set(0,.25,.12);
    model.scene.traverse(n=>{if(n.isSkinnedMesh)n.frustumCulled=false;});
    yardRoom.gearPanel.add(wrapper);gearDisplay={wrapper,model,phases,index:0,remaining:0};
    byId('gear-status').textContent='Meteor Bloom - Magma Lobber enhancement preview';renderRoomPanels();
    document.body.classList.remove('yard-menu');
  }catch(error){byId('gear-status').textContent='Meteor Bloom unavailable: '+error.message;}
}
function tickGearDisplay(dt){
  const display=gearDisplay;
  if(display.phases && display.remaining<=.0001){
    const phase=display.phases[display.index];
    display.clip=phase.clip;display.remaining=phase.seconds;
    gearClip(display.model,phase.clip,phase.loop);
    display.index=(display.index+1)%display.phases.length;
  }
  display.wrapper.rotation.y+=dt*.7;
  for(const model of display.models || [display.model])model.mixer.update(dt);
  if(display.phases)display.remaining-=dt;
}
if(new URLSearchParams(location.search).has('universeDev')){
  window.groundTest={
    async equip(id){
      const data=await loadGear(),item=data.items.find(i=>i.id===id);
      if(!item)throw Error('Unknown ground item');
      // The existing universeDev flag selects a separate developer save.
      await changeProgress(s=>{s.groundOwned??={};s.groundSlots??={};
        s.groundOwned[id]=true;s.groundSlots[gearSlot(item)]=id;});
    },
    async encounter(){
      const combat=groundCombat;if(!combat)throw Error('Land and explore on foot first');
      const w=combat.flight.wildlife,data=await loadWildlifeCatalog();
      w.catalog??=data;
      if(!combat.active)return;
      const key='ground-equipment-test';
      if(w.animals.has(key))w.remove(w.animals.get(key));
      const rig=data.rigProfiles.find(r=>r.id==='biped-raptor');
      const habitat=rig.habitats[0],scale=1;
      const home=combat.flight.normal.clone().addScaledVector(combat.flight.forward,4/w.globe.radius).normalize();
      const rigCatalog={rigProfiles:[rig]};
      const species=wildlifeSpecies({...data,...rigCatalog},w.globe.seed,habitat,0,'forest');
      if(!species || !w.fitsSite(rig,home,scale))throw Error('Choose open dry ground for this creature');
      const group=new THREE.Group();group.position.copy(home).multiplyScalar(w.globe.radius+w.flight.floor(home));
      w.flight.root.add(group);
      const actor={key,home,normal:home.clone(),species,rig,group,scale,clearance:.8,habitat,heading:0,phase:0,testEncounter:true};
      w.animals.set(key,actor);await w.detail(actor,rig.glb);
      return key;
    },
    clip(name){if(gearDisplay)return gearClip(gearDisplay.model,name);},
    meteor:previewMeteorBloom
  };
}
