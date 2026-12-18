// Ground ownership and recipe balances are the inventory. Stacks are a view.
const cargoLimits={slots:64,stack:64};
const fieldArt={
  pickaxe:{url:'',position:[0,0,0],rotation:[0,0,0],scale:1,clip:'Swing'},
  chest:{url:'outposts/models/security/loot-blueprint-casket.glb',clip:'Open',scale:.71,position:[0,-.66,-.18]},shop:{url:''},ore:{url:'',mineral:/crystal|mineral/i},
  fragments:{},collectibles:{},giants:{}
};
const ores={
  LushForest:['Moss jade',0x78fc58],TropicalCoast:['Lagoon opal',0x29fdd8],
  BioluminescentForest:['Glow quartz',0x44ddff],VolcanicBadlands:['Pyrite firestone',0xff5320],
  RomanticHaven:['Rose garnet',0xfc68bb],AlienWilderness:['Void agate',0xc26aff],
  StorybookSweetlands:['Candy beryl',0xffda38],Stormlands:['Arc cobalt',0x5566ff],
  GardenAfterRain:['Dew emerald',0x21dc92],DrownedKingdom:['Abyss sapphire',0x126cff]
};
for(const [theme,[name,color]] of Object.entries(ores))
  resourceTypes['ore'+theme]=[name,theme,color,'ore'];

function cargoRows(bag){
  const rows=[];
  for(const [id,owned] of Object.entries(bag.groundOwned))if(owned)rows.push({id,n:1,gear:true});
  for(const [id,count] of Object.entries(bag.materials))
    for(let n=count;n>0;n-=cargoLimits.stack)rows.push({id,n:Math.min(n,cargoLimits.stack)});
  return rows;
}
function moveCargo(save,row,withdraw=false){
  const {id,n,gear}=row;
  const from=withdraw?save.chest:save,to=withdraw?save:save.chest;
  if(gear){
    if(!from.groundOwned[id] || to.groundOwned[id])return false;
    delete from.groundOwned[id];to.groundOwned[id]=true;
    for(const side of ['left','right'])if(save.groundSlots[side]===id)delete save.groundSlots[side];
  }else{
    if(!(from.materials[id]>=n))return false;
    from.materials[id]-=n;to.materials[id]=(to.materials[id]||0)+n;
  }
  // changeProgress discards the draft on failure.
  return cargoRows(save).length<=cargoLimits.slots;
}
function prepareCargo(s){
  s.chest??={materials:{},groundOwned:{}};
  if(!s.cargoVersion){
    s.groundOwned[STARTER_SURVEY_WEAPON]=true;
    s.groundOwned.pickaxe=true;
    s.groundSlots.right ||= STARTER_SURVEY_WEAPON;
    for(const row of cargoRows(s).slice(cargoLimits.slots))moveCargo(s,row);
    s.cargoVersion=1;
  }
  syncPack(s);return s;
}
function gearRecipeSide(id){
  const item=gearData?.items.find(i=>i.id===id);
  return item?gearSlot(item):'right';
}
function gearFits(s,recipe){
  const stock=s.materials[recipe.resource]||0;
  return cargoRows(s).length<cargoLimits.slots ||
    Math.ceil(stock/cargoLimits.stack)>Math.ceil((stock-recipe.count)/cargoLimits.stack);
}
function useCargo(s,row){
  const {id}=row;
  if(row.gear){
    if(!s.groundOwned[id])return false;
    const side=gearRecipeSide(id);
    if(s.groundSlots[side]===id)delete s.groundSlots[side];
    else return selectPack(s,packSlots(s).findIndex(r=>r?.id===id));
  }else if(id.startsWith('ore') && s.materials[id]>0 && yardRoom.active){
    s.materials[id]--;s.totalCoins+=3;
  }else return false;
  return true;
}
function itemTitle(row){
  const id=row.id;
  const name=resourceTypes[id]?.[0] || gearData?.items.find(i=>i.id===id)?.name || id;
  const icon=id==='pickaxe'?'⛏':row.gear?'⚔':id.startsWith('ore')?'◆':'✦';
  return icon+' '+name+' ×'+row.n+(Object.values(progress.groundSlots).includes(id)?' • worn':'');
}
let cargoIndex=0,chestSide=false,cargoMessage='';
function chestRows(){return chestSide?cargoRows(progress.chest):packSlots(progress).filter(Boolean);}
function chestLabel(cmd){
  const rows=chestRows(),row=rows[cargoIndex];
  if(cmd==='bag-open')return 'Storage  ·  I';
  if(cmd==='bag-pin')return 'Assign to slot '+((progress.activeSlot+1)%10);
  return {
    'bag-title':(chestSide?'Storage':'Pack')+'  '+(rows.length?cargoIndex+1:0)+' / '+rows.length+'\n'+(row?itemTitle(row):'Empty')+'\n'+(cargoMessage||'I • Inventory'),
    'bag-prev':'‹','bag-next':'›','bag-tab':chestSide?'Pack':'Chest',
    'bag-move':chestSide?'Retrieve':'Deposit','bag-use':chestSide?'—':row?.gear?'Equip / off':row?.id.startsWith('ore')?'Sell 1 • 3c':'Material',

  }[cmd];
}
async function chestAction(cmd){
  const rows=chestRows(),row=rows[cargoIndex],withdraw=chestSide;
  cargoMessage='';
  if(cmd==='bag-open'||cmd==='bag-title'&&!world.scene.is('vr-mode')){
    playFieldClip(yardRoom.chestArt);if(!world.scene.is('vr-mode'))openCargo();return;
  }
  if(cmd==='bag-pin' && row && !withdraw){
    await changeProgress(s=>swapPack(s,packSlots(s).findIndex(r=>r?.key===row.key),s.activeSlot%10));
  }
  if(cmd==='bag-tab'){chestSide=!chestSide;cargoIndex=0;}
  if(cmd==='bag-next'||cmd==='bag-prev')cargoIndex=(cargoIndex+(cmd==='bag-next'?1:-1)+rows.length)%(rows.length||1);
  if(cmd==='bag-title')playFieldClip(yardRoom.chestArt);
  if(row && (cmd==='bag-move'||cmd==='bag-use'&&!withdraw)){
    const ok=await changeProgress(s=>cmd==='bag-move'?moveCargo(s,row,withdraw):useCargo(s,row));
    cargoMessage=ok?'Saved':'No space or unavailable';
    if(ok)playFieldClip(yardRoom.chestArt);
    cargoIndex=0;
  }
  renderRoomPanels();
}
function playFieldClip(group){
  const a=group?.userData.action;
  if(a)a.reset().setLoop(THREE.LoopOnce,1).play();
}
async function attachFieldArt(group,spec,fallback){
  if(!spec?.url)return;
  try{
    const asset=await shipLoader.loadAsync(spec.url),m=asset.scene;
    if(!group.parent){releaseAssembly(m);return;}
    if(spec.grip){
      const grip=m.getObjectByName(spec.grip);
      if(grip){grip.updateWorldMatrix(true,false);m.applyMatrix4(grip.matrixWorld.clone().invert());}
    }
    const pivot=new THREE.Group();pivot.add(m);
    pivot.position.fromArray(spec.position||[0,0,0]);pivot.rotation.fromArray(spec.rotation||[0,0,0]);
    pivot.scale.setScalar(spec.scale||1);group.add(pivot);
    if(fallback)fallback.visible=false;
    const clip=asset.animations.find(c=>c.name===spec.clip);
    if(clip){
      const mixer=new THREE.AnimationMixer(m);
      group.userData.action=mixer.clipAction(clip);
    }
  }catch(e){console.warn(spec.url,e);}
}
function installCargo(room){
  const stand=room.chestArt=new THREE.Group();
  room.gearPanel.add(stand);stand.position.fromArray(fieldArt.chest.anchor||[0,-.48,0]);
  const box=new THREE.Mesh(new THREE.BoxGeometry(1.06,.64,.43),new THREE.MeshStandardMaterial({color:0x12344b}));
  stand.add(box);room.shopMeshes.push(box);
  attachFieldArt(stand,fieldArt.chest,box);

  const controls=room.storagePanel=new THREE.Group();stand.add(controls);
  controls.visible=world.scene.is('vr-mode');
  function button(id,x,y,w,h){
    const command='bag-'+id;
    const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,.022),new THREE.MeshBasicMaterial({color:id==='title'?0x102039:0x10676e}));
    mesh.position.set(x,y,.27);const owner=id==='open'?stand:controls;owner.add(mesh);room.shopMeshes.push(mesh);
    room.screens.push({owner,mesh,anchor:mesh,spec:{mesh:command,command,sizeMeters:[w,h],runtimeLayerOffsetMeters:.012}});
  }
  room.stands=[];button('open',0,.41,.72,.15);
  button('title',0,.15,.74,.28);button('prev',-.45,.15,.12,.28);button('next',.45,.15,.12,.28);
  ['tab','move','use'].forEach((id,i)=>button(id,(i-1)*.34,-.084,.325,.15));
  button('pin',0,-.244,1,.135);
}
function openCargo(){
  if(!gameReady || gamePaused || warp || upgradeManifest?.opened || document.querySelector('dialog[open]'))return;
  const hub=yardRoom.active && !yardRoom.launching;
  if(!hub && survey?.mode!=='walk')return;
  yardRoom.walk?.reset();
  const panel=document.createElement('dialog');
  panel.className='cargo';panel.style.cssText='background:#081931;color:white;border:1px solid #53dfca;border-radius:16px;width:min(700px,85vw);max-height:75vh;font:16px system-ui';
  document.body.append(panel);
  panel.onclose=()=>panel.remove();
  panel.addEventListener('click',e=>e.stopPropagation());
  panel.onkeydown=e=>{e.stopPropagation();if(e.code==='KeyI'&&!e.repeat)panel.close();};
  document.exitPointerLock?.();inventoryGrid(panel,hub);panel.showModal();
}
window.addEventListener('keydown',e=>{
  if(e.code==='KeyI'&&!e.repeat&&!e.target.closest?.('input,textarea,select'))openCargo();
});
function miningTool(hand,vr){
  const mount=hand.tool=new THREE.Group(),fallback=new THREE.Group();
  mount.add(fallback);
  for(const [w,h,y,color] of [[.026,.49,.09,0x264557],[.32,.06,.33,0x50ffe2]]){
    const part=new THREE.Mesh(new THREE.BoxGeometry(w,h,.04),new THREE.MeshStandardMaterial({color}));
    part.position.y=y;fallback.add(part);
  }
  if(!vr){
    mount.scale.setScalar(.72);
    mount.position.set(.32,-.38,-.59);
    mount.rotation.set(-.26,-.24,-.15);
  }
  (vr?world.camera.rightHand:world.camera.cameraEl).object3D.add(mount);
  fieldReady.then(()=>{if(mount.parent)attachFieldArt(mount,fieldArt.pickaxe,fallback);});
}
function tickMining(h,dt){
  if(!h?.tool)return;
  h.tool.userData.action?.getMixer().update(dt);
  if(h.vr){sweepPick(h,dt);return;}
  if(h.tool.userData.action){
    const action=h.tool.userData.action;
    const t=action.isRunning()?action.time:0;
    // The GLB handles wrist rotation. Guide the grip in toward the reticle
    // at impact, then ease it back out of the player's line of sight.
    const arc=(a,b)=>THREE.MathUtils.smoothstep(t,a,b);
    const wind=arc(0,.2)-arc(.2,.36);
    const hit=arc(.2,.365)-arc(.4,.79);
    h.tool.position.set(.32+.035*wind-.17*hit,-.38+.075*wind+.14*hit,-.59+.06*wind-.19*hit);
    h.tool.rotation.set(-.26+.26*hit,-.24+.45*hit,-.15+.21*hit);
    if(h.contact && h.tool.userData.action.time>=h.contact.time){
      const {resources,node}=h.contact;h.contact=null;
      if(node===resources.nearest && progress.groundSlots.right==='pickaxe')resources.harvest(true);
    }
    return;
  }
  const phase=Math.min(1,(performance.now()-(h.strike??-1000))/340);
  h.tool.rotation.x=-.35-1.65*Math.sin(phase*Math.PI);
}
function oreRock(id){
  const rock=new THREE.Mesh(new THREE.DodecahedronGeometry(.73),new THREE.MeshStandardMaterial({color:0x485061,flatShading:true}));
  for(let i=-1;i<=1;i++){
    const shard=new THREE.Mesh(new THREE.OctahedronGeometry(.24),new THREE.MeshStandardMaterial({color:resourceTypes[id][2],emissive:resourceTypes[id][2],emissiveIntensity:.5}));
    shard.position.set(i*.32,.56,.15);shard.scale.y=2.3;shard.rotation.z=-i*.46;rock.add(shard);
  }
  return rock;
}
function strikeOre(node){
  if(progress.groundSlots.right!=='pickaxe'){notifySurvey('Equip pickaxe • I or right grip');return false;}
  const now=performance.now();
  if(now<(node.next||0))return false;
  node.next=now+450;
  const hand=groundCombat?.hands.right;
  if(hand?.tool)hand.strike=now;
  node.hits=Math.min(3,(node.hits||0)+1);
  if(!node.mixer)node.mesh.scale.y=1-.11*node.hits;
  else if(node.hits<3)rockResponse(node,false);
  gameAudio?.hit();
  notifySurvey(resourceTypes[node.id][0]+' • '+node.hits+'/3');
  return node.hits===3;
}
function oreSite(f,n,key){
  const g=f.globe;
  if(!ores[g.theme.id] || wildlifeDraw(key,'ore')>.26)return false;
  const sample=g.sample(n),h=sample.ground;
  if(g.theme.id!=='DrownedKingdom' && sample.water>h+.1 || f.outpost.site && f.outpost.site.normal.distanceTo(n)*g.radius<f.outpost.site.radius+2)return false;
  const north=SurveyGeography.northAt(n),east=north.clone().cross(n);
  for(const axis of [north,east])for(const sign of [-1,1]){
    const test=n.clone().addScaledVector(axis,sign*1.3/g.radius).normalize();
    if(Math.abs(g.sample(test).ground-h)>.85)return false;
  }
  return true;
}

function fragmentBurst(node){
  const group=new THREE.Group();
  group.position.copy(node.mesh.position);group.quaternion.copy(node.mesh.quaternion);
  node.mesh.parent.add(group);
  const shard=new THREE.Mesh(new THREE.OctahedronGeometry(.21),new THREE.MeshBasicMaterial({color:resourceTypes[node.id][2]}));
  shard.scale.y=1.75;group.add(shard);
  if(node.fragment)fieldSource(node.fragment).then(asset=>{
    if(!group.parent)return;
    const art=asset.scene.clone(true);
    art.traverse(o=>{if(o.isMesh){o.geometry=o.geometry.clone();o.material=o.material.clone();}});
    tintMineral(art,node.palette);group.add(art);shard.visible=false;
  }).catch(console.warn);
  const start=performance.now();
  function rise(){
    const t=(performance.now()-start)/650;
    if(t>=1){releaseAssembly(group);return;}
    group.position.copy(node.drop||node.mesh.position).addScaledVector(node.n,t);
    group.rotation.y+=.09;group.scale.setScalar(1-t*t);
    requestAnimationFrame(rise);
  }
  rise();
}
