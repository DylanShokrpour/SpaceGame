// Dot's manifest defines artwork and fit measurements. Gameplay recipes live in exploration.js.
const planetaryBase=new URL('./planetary-upgrades-v1/',document.baseURI);
let planetaryLibrary,planetaryIndex=0;
const flowerAnimations=new WeakMap();

function readPlanetaryLibrary(){
  async function read(file){
    const response=await fetch(new URL(file,planetaryBase));
    if(!response.ok)throw Error(file+' (HTTP '+response.status+')');
    return response.json();
  }
  return planetaryLibrary??=Promise.all([read('planetary-upgrades-art.json'),read('mount-compatibility.json')])
    .then(([art,fits])=>({art,fits})).catch(error=>{planetaryLibrary=null;throw error;});
}
function exactStarter(design){
  const ids=[...design.components].sort().join('/');
  return catalog.examples.find(e=>[...e.components].sort().join('/')===ids)?.id;
}
function placeAdapter(root,adapter,spec){
  adapter.position.fromArray(spec.shipLocalPosition);
  adapter.quaternion.fromArray(spec.rotation);
  adapter.scale.setScalar(spec.uniformScale);
  root.add(adapter);
}
function placeMeasured(root,module,row){
  module.applyMatrix4(new THREE.Matrix4().fromArray(row.finalModuleRootShipLocalMatrixColMajor));
  root.add(module);
}

// Use the authored flower on the measured starter configuration. Older builds keep their original fit.
async function fitShipFlower(root,design,equipment,signal){
  const tier=equipment.hullflower.tier,id=tier===2?'flourishing-hullflower':'living-hullflower';
  if(Object.keys(equipment).some(key=>key!=='hullflower'))return false;
  const fixture=exactStarter(design);
  if(!fixture)return false;
  const {fits}=await readPlanetaryLibrary();
  const row=fits.mountRows.find(r=>r.upgradeId===id && r.fixture.shipId===fixture);
  if(!row)return false;
  const adapter=await shipLoader.loadAsync(new URL(row.adapter.path,planetaryBase).href);
  placeAdapter(root,adapter.scene,row.adapter);signal.throwIfAborted();
  const asset=await shipLoader.loadAsync(new URL(row.asset.path,planetaryBase).href);
  placeMeasured(root,asset.scene,row);signal.throwIfAborted();
  flowerAnimations.set(root,{model:{scene:asset.scene,clips:asset.animations,mixer:new THREE.AnimationMixer(asset.scene)},remaining:0});
  return true;
}
async function bloomShipFlower(root){
  const flower=flowerAnimations.get(root);
  if(!flower)return;
  flower.remaining=gearClip(flower.model,'Bloom');
  const request=flower.pulseRequest=(flower.pulseRequest || 0)+1;
  try{
    const {art}=await readPlanetaryLibrary(),fx=art.sharedEffects.find(e=>e.id==='hullflower-heal-pulse');
    const pulse=await gearModel({id:fx.id,glb:new URL(fx.model.glb,planetaryBase).href});
    if(flowerAnimations.get(root)!==flower || request!==flower.pulseRequest){removeWildlifeModel(pulse);return;}
    if(flower.pulse)removeWildlifeModel(flower.pulse);
    flower.model.scene.getObjectByName('FX_HEAL_PULSE').add(pulse.scene);
    flower.pulse=pulse;flower.pulseTime=gearClip(pulse,'Pulse');
  }catch(error){console.warn('Hullflower pulse unavailable',error);}
}
function releaseShipFlower(root){
  const flower=flowerAnimations.get(root);
  if(!flower)return;
  flowerAnimations.delete(root);flower.model.mixer.stopAllAction();
  if(flower.pulse)removeWildlifeModel(flower.pulse);
}
function tickShipFlower(root,dt){
  const flower=flowerAnimations.get(root);
  if(!flower)return;
  if(flower.pulse){
    flower.pulse.mixer.update(dt);flower.pulseTime-=dt;
    if(flower.pulseTime<=0){removeWildlifeModel(flower.pulse);flower.pulse=null;}
  }
  if(flower.remaining<=0)return;
  flower.model.mixer.update(dt);flower.remaining-=dt;
  if(flower.remaining<=0)flower.model.mixer.stopAllAction();
}
async function browsePlanetary(step=0,alternateHost=false){
  if(!yardRoom.active || yardRoom.launching || tourHome || yardBusy)return;
  const previous=gearDisplay?.planetary;
  clearGearDisplay();
  const token=gearRequest,models=[],wrapper=new THREE.Group(),assembly=new THREE.Group();
  async function load(path,base=planetaryBase){
    const model=await gearModel({id:path,glb:new URL(path,base).href});
    models.push(model);
    if(token!==gearRequest)throw Error('Preview changed');
    return model;
  }
  try{
    const {art,fits}=await readPlanetaryLibrary();
    if(token!==gearRequest)return;
    planetaryIndex=(planetaryIndex+step+art.equipment.length)%art.equipment.length;
    const item=art.equipment[planetaryIndex];
    const subRows=fits.hybridSubassemblyRows.filter(r=>item.verifiedSubassemblyFitIds.includes(r.id));
    const bases=subRows.length?[...new Set(subRows.map(r=>r.base))]:item.models.map(m=>m.glb);
    // Only these two reference ships are installed and verified by file hash.
    const hosts=fits.mountRows.filter(r=>r.asset.path===bases[0] && ['atlas-courier','ember-dart'].includes(r.fixture.shipId));
    const hostIndex=alternateHost && hosts.length?((previous?.hostIndex??-1)+1)%hosts.length:0;
    const row=hosts[hostIndex];
    const equipmentModels=[];
    let host;
    if(row){
      const fixture=catalog.examples.find(e=>e.id===row.fixture.shipId);
      host=(await load(fixture.assets.glb,catalogURL)).scene;
      assembly.add(host);
      await prepareHost(row);
      if(item.id==='tidal-jetstream'){
        const thrust=fits.mountRows.find(r=>r.fixture.shipId===row.fixture.shipId && r.upgradeId==='thunderdrive-thrusters');
        await prepareHost(thrust);
        const engine=await load(thrust.asset.path);placeMeasured(host,engine.scene,thrust);
        equipmentModels.push(engine);
      }
    }
    async function prepareHost(fit){
      for(const removal of fit.removeOnlyNamedArtChildren){
        const slot=host.getObjectByName(removal.slot);
        const child=slot?.getObjectByName(THREE.PropertyBinding.sanitizeNodeName(removal.child));
        if(!child)throw Error('Missing measured replacement '+removal.child);
        child.visible=false;
      }
      if(fit.adapter)placeAdapter(host,(await load(fit.adapter.path)).scene,fit.adapter);
    }
    for(const [index,path] of bases.entries()){
      const base=await load(path);equipmentModels.push(base);
      if(host)placeMeasured(host,base.scene,row);
      else {assembly.add(base.scene);if(bases.length>1)base.scene.position.x+=(index-.5)*.35;}
      for(const fit of subRows.filter(r=>r.base===path)){
        const child=await load(fit.child),socket=base.scene.getObjectByName(fit.receiver);
        equipmentModels.push(child);
        const anchor=child.scene.getObjectByName(fit.sourceAnchor);
        if(!socket || !anchor)throw Error('Missing hybrid anchor '+fit.id);
        anchor.updateWorldMatrix(true,false);
        child.scene.applyMatrix4(anchor.matrixWorld.clone().invert());
        socket.add(child.scene);
        gearClip(child,'Idle',true);
      }
      gearClip(base,'Idle',true);
    }
    const bounds=new THREE.Box3().setFromObject(assembly);
    assembly.position.sub(bounds.getCenter(new THREE.Vector3()));
    wrapper.add(assembly);wrapper.scale.setScalar(.85/Math.max(...bounds.getSize(new THREE.Vector3()).toArray()));
    wrapper.position.set(0,.55,.12);yardRoom.gearPanel.add(wrapper);
    gearDisplay={wrapper,models,model:models[0],planetary:{item,hostIndex,host:row?.fixture.shipId,equipmentModels,clipIndex:-1}};
    byId('planetary-status').textContent=planetaryLabel();
    renderRoomPanels();document.body.classList.remove('yard-menu');
  }catch(error){
    for(const model of models.reverse())removeWildlifeModel(model);
    if(token===gearRequest){byId('planetary-status').textContent='Preview unavailable: '+error.message;console.warn(error);}
  }
}
function planetaryLabel(){
  const preview=gearDisplay?.planetary;
  if(!preview)return 'Planetary upgrades';
  return preview.item.displayName+'\n'+(preview.host || 'Equipment display')+' - '+(preview.item.id.endsWith('hullflower')?'Hullflower crafting in Upgrades':'Preview only');
}

function playPlanetaryMotion(){
  const preview=gearDisplay?.planetary;
  if(!preview || tourHome)return;
  const names=[...new Set(preview.equipmentModels.flatMap(m=>m.clips.map(c=>c.name)))];
  if(!names.length)return;
  preview.clipIndex=(preview.clipIndex+1)%names.length;
  preview.clip=names[preview.clipIndex];
  for(const model of preview.equipmentModels)gearClip(model,preview.clip);
  byId('planetary-status').textContent=planetaryLabel()+' - '+preview.clip;
  renderRoomPanels();
}
