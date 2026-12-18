const premiumBase=new URL('./premium-yards/',document.baseURI);
let yardCatalog, stockYard, yardBusy=false, yardCard=0;
let tourHome=null;
const yardIds=['asterline'];
async function readYards(){
  if(yardCatalog)return yardCatalog;
  const response=await fetch(new URL('shipyard-environments.json',premiumBase));
  if(!response.ok)throw Error('Shipyard catalog: '+response.status);
  const data=await response.json();
  yardCatalog=data;
  yardIds.splice(1,Infinity,...data.environments.map(e=>e.id));
  return data;
}
function yardResource(e){
  const ids=Object.keys(resourceTypes).filter(id=>resourceTypes[id][0]===e.unlock.resourceName);
  return ids.length===1?ids[0]:null;
}
function yardOffer(index=yardCard){
  const e=yardCatalog?.environments.find(e=>e.id===yardIds[index]),s=loadProgress();
  if(!e)return {name:'Asterline',action:'Use Asterline',available:true};
  const id=yardResource(e),balance=s.materials[id] || 0,owned=s.ownedYards?.[e.id]===true;
  return {name:e.name,image:e.preview.image,action:owned?'Use shipyard':'Unlock - '+e.unlock.quantity+' '+e.unlock.resourceName,
    status:owned?'Owned':balance+' / '+e.unlock.quantity+' '+e.unlock.resourceName,available:owned || (!!id && balance>=e.unlock.quantity)};
}
function browseYard(step){
  const owned=yardIds.filter(id=>id==='asterline'||progress.ownedYards?.[id]);
  const current=owned.indexOf(yardIds[yardCard]);
  yardCard=yardIds.indexOf(owned[(Math.max(0,current)+step+owned.length)%owned.length]);
  refreshYardShop();
  const offer=yardOffer(),plane=yardRoom.shopPreview;
  if(!plane)return;
  const material=plane.material;
  material.map?.dispose();material.map=null;plane.visible=false;
  if(offer.image){
    const id=yardCard,room=yardRoom;
    new THREE.TextureLoader().load(new URL(offer.image,premiumBase).href,texture=>{
      if(room!==yardRoom || !room.active || id!==yardCard){texture.dispose();return;}
      texture.colorSpace=THREE.SRGBColorSpace;material.map?.dispose();material.map=texture;material.needsUpdate=true;plane.visible=true;
    });
  }
}
function terminalCommand(spec){
  if(spec.station!=='ship_terminal' || yardRoom.mode==='desk')return spec.command;
  const buttons=['generate-ship','reroll-paint','use-ship','open-upgrades','open-survey','launch-survey'];
  const page=yardRoom.mode==='survey'?['previous-destination','next-destination','select-destination','return-terminal','survey-now','launch-survey']:
    ['path-prev','path-next','variant-prev','variant-next','confirm-selected-upgrade','return-terminal'];
  return page[buttons.indexOf(spec.command)] || spec.command;
}
function refreshYardShop(){
  byId('yard-tour').disabled=yardBusy || !!tourHome || yardIds[yardCard]===(yardRoom.environment?.id || 'asterline');
  byId('yard-return').hidden=!tourHome;
  byId('yard-controls').hidden=!!tourHome;
  const o=yardOffer(),img=byId('yard-preview');
  byId('yard-name').textContent=o.name;byId('yard-price').textContent=o.status || 'Free';
  img.hidden=!o.image;if(o.image)img.src=new URL(o.image,premiumBase).href;else img.removeAttribute('src');
  byId('yard-equip').textContent=o.action;byId('yard-equip').disabled=yardBusy||!!tourHome||!o.available;
}
// Keep the home room available so a tour can end without downloading it again.
async function tourYard(){
  if(yardBusy || !yardRoom.active || yardRoom.launching || buying)return;
  if(tourHome){
    leaveRoom();
    yardRoom=tourHome;
    tourHome=null;
    enterRoom();
    refreshYardShop();
    return;
  }
  const id=yardIds[yardCard], home=yardRoom;
  if(id===(home.environment?.id || 'asterline'))return;
  yardBusy=true;
  refreshYardShop();
  let destination;
  try{
    const catalog=await readYards();
    const entry=catalog.environments.find(e=>e.id===id);
    destination=entry?await buildPremiumRoom(entry,catalog):await readyStockYard();
    if(!shipyardOpen || yardRoom!==home || !home.active)return;
    leaveRoom(true);
    tourHome=home;
    yardRoom=destination;
    enterRoom();
    destination=null;
    byId('yard-message').textContent='';
  }catch(error){
    if(tourHome){
      if(yardRoom.active){leaveRoom();destination=null;}
      yardRoom=tourHome;
      tourHome=null;
      enterRoom();
    }
    byId('yard-message').textContent='Preview unavailable: '+error.message;
  }finally{
    if(destination?.environment)disposePremiumRoom(destination);
    yardBusy=false;
    refreshYardShop();
  }
}
async function chooseYard(id,restore=false){
  if(tourHome || yardBusy || yardRoom.launching || (!restore && !yardRoom.active))return;
  const previous=yardRoom;let next;
  yardBusy=true;
  try{
    const catalog=await readYards(),e=catalog.environments.find(x=>x.id===id);
    if(!e && id!=='asterline')throw Error('Unknown shipyard');
    if(id===(previous.environment?.id || 'asterline'))return;
    const resource=e && yardResource(e);
    function eligible(save){return !e || save.ownedYards?.[id]===true || (!restore && resource && (save.materials[resource]||0)>=e.unlock.quantity);}
    if(!eligible(loadProgress()))return;
    next=e?await buildPremiumRoom(e,catalog):await readyStockYard();
    if(!shipyardOpen || previous.launching || previous!==yardRoom)return;
    leaveRoom();yardRoom=next;next=null;enterRoom();
      let purchased=false;
      const saved=await changeProgress(s=>{
      if(!eligible(s))return false;
      s.ownedYards??={};
        if(e && !s.ownedYards[id]){s.materials[resource]-=e.unlock.quantity;s.ownedYards[id]=true;purchased=true;}
      s.selectedYard=id;return true;
    });
    if(!saved)throw Error('Inventory changed while loading');
    syncOwnedYards(yardRoom);
    if(purchased)gameAudio?.purchase();
    shopControls();byId('yard-message').textContent='';
  }catch(error){if(yardRoom!==previous && yardRoom.environment){leaveRoom();yardRoom=await readyStockYard();enterRoom();}byId('yard-message').textContent='Shipyard unavailable: '+error.message;console.warn(error);}
  finally{if(next?.environment)disposePremiumRoom(next);yardBusy=false;refreshYardShop();renderRoomPanels();}
}

function disposePremiumRoom(r){
  r.root.removeFromParent();
  disposeRoomButtons(r);
  for(const row of r.screens)if(row.label){row.label.geometry.dispose();row.label.material.map.dispose();row.label.material.dispose();}
  for(const obj of r.shopMeshes || []){obj.geometry.dispose();obj.material.map?.dispose();obj.material.dispose();}
  for(const path of r.files)releaseWildlife(path);
}
function syncOwnedYards(room){
  if(!room.yardSelector)return;
  yardCard=yardIds.indexOf(room.environment?.id||'asterline');
  room.screens.find(r=>r.spec.command==='yard-tour').mesh.visible=!!tourHome;
  room.yardSelector.visible=!!tourHome || yardIds.some(id=>progress.ownedYards?.[id]);
  if(room.yardSelector.visible && !tourHome)browseYard(0);
}
function addYardSelector(room){
  // Three physical buttons beside spawn also work with the desktop pointer.
  const panel=new THREE.Group(),p=room.layout.playerSpawn.position;
  panel.position.set(p[0]+1.1,p[1]+1.14,p[2]-1.5);panel.rotation.y=-.45;
  room.root.add(panel);room.yardSelector=panel;panel.visible=false;
  const preview=new THREE.Mesh(new THREE.PlaneGeometry(.96,.59),new THREE.MeshBasicMaterial({toneMapped:false}));
  preview.position.y=.44;preview.visible=false;panel.add(preview);room.shopPreview=preview;room.shopMeshes=[preview];
  // Put the equipment stand on the opposite side of the spawn aisle.
  room.gearPanel=new THREE.Group();
  room.gearPanel.position.set(p[0]-1.1,p[1]+1.14,p[2]-1.5);room.gearPanel.rotation.y=.45;
  room.root.add(room.gearPanel);installCargo(room);
  // Empty mount retained for existing model loaders; previews move into the manifest.
  ['yard-prev','yard-use','yard-next','yard-tour'].forEach((command,i)=>{
    const w=i===1 || i===3?1.04:.19,h=.24;
    const mesh=new THREE.Mesh(new THREE.BoxGeometry(w,h,.02),new THREE.MeshStandardMaterial({color:0x172e48}));
    mesh.position.set(i===3?0:(i-1)*.64,i===3?-.27:0,0);panel.add(mesh);room.shopMeshes.push(mesh);
    room.screens.push({owner:panel,mesh,anchor:mesh,spec:{mesh:command,command,sizeMeters:[w,h],runtimeLayerOffsetMeters:.011}});
  });
}
async function buildPremiumRoom(e,catalog){
  const root=new THREE.Group(),r={environment:e,root,files:[],motion:new Map(),nodes:new Map(),screens:[],off:[],active:false};
  const shared=new Map(catalog.sharedAssets.map(a=>[a.assetId,a]));
  const rows=[{id:'architecture',glb:e.architecture},...e.uniqueAssets.map(a=>({...a,id:a.assetId})),
    ...e.sharedPlacements.map((p,i)=>({...p,id:p.id || p.role+'-'+i,glb:shared.get(p.assetId).glb}))];
  const assets=new Map();
  try{
    await Promise.all([...new Set(rows.map(o=>o.glb))].map(async file=>{
      const path=new URL(file,premiumBase).href;r.files.push(path);
      assets.set(file,await acquireWildlife(path));
    }));
    for(const row of rows){
      const a=assets.get(row.glb),g=a.scene.clone(true);
      if(row.position)g.position.fromArray(row.position);
      if(row.rotation?.length===4)g.quaternion.fromArray(row.rotation);else g.rotation.y=THREE.MathUtils.degToRad(row.yawDegrees||0);
      if(row.scale)g.scale.fromArray(row.scale);
      root.add(g);r.nodes.set(row.id,g);
      if(a.animations.length)r.motion.set(row.id,{mixer:new THREE.AnimationMixer(g),clips:a.animations,file:row.glb});
      if(row.role==='atlas_terminal'){g.visible=false;continue;} // Live Atlas occupies this pedestal.
      const controls=shared.get(row.assetId)?.surfaces || [];
      const actions=premiumActions(row.role,controls);
      for(const [i,s] of controls.entries()){
        const mesh=g.getObjectByName(s.mesh),anchor=g.getObjectByName(s.anchor);
        if(mesh && anchor)r.screens.push({owner:g,mesh,anchor,spec:{...s,command:actions[i],station:row.role}});
      }
    }
    const spawn=e.anchors.player_spawn,fit=e.shipFit;
    r.layout={playerSpawn:{position:spawn.position,standingEyeHeight:1.65},primaryAnchors:{ship:'architecture/'+(e.anchors.ship_spawn.node||'ship_spawn')},
      shipPolicy:{surfaceOffsetMeters:.015,recommendedMaxFootprintRadiusMeters:Infinity,allowedPreviewMaxWidthMeters:fit.clearWidthMeters,allowedPreviewMaxLengthMeters:fit.clearLengthMeters}};
    const lighting=e.lighting,key=lighting.key || lighting.keyLight || lighting.directional || {};
    const light=new THREE.DirectionalLight(key.color || lighting.preferredSingleKeyColor || 0xffffff,key.intensity || 1.5);
    light.position.fromArray(key.direction || [-1,1,1]);if(light.position.y<0)light.position.negate();
    root.add(light,new THREE.HemisphereLight(lighting.skyColor || lighting.hemisphere?.skyColor || lighting.ambientHex || 0xdceaff,
      lighting.ambientColor || lighting.hemisphere?.groundColor || lighting.ambientHex || 0x606779,lighting.hemisphere?.intensity || lighting.ambientIntensity || 1));
    addYardSelector(r);root.visible=false;world.scene.object3D.add(root);return r;
  }catch(error){disposePremiumRoom(r);throw error;}
}
function premiumActions(role,surfaces){
  let commands=['generate-ship','reroll-paint','use-ship','open-upgrades','open-survey','launch-survey'];
  if(role==='launch_terminal'||role==='destination_terminal')commands=['previous-destination','next-destination','select-destination','survey-now','use-ship','launch-survey'];
  if(role==='crafting_terminal'||role==='upgrade_terminal')commands=['path-prev','path-next','variant-prev','variant-next','confirm-selected-upgrade','close-upgrade-details'];
  if(role==='inventory_terminal')commands=['bag-title','bag-tab','use-ship','open-upgrades','open-survey','launch-survey'];
  let i=0;return surfaces.map(s=>s.mesh.startsWith('SCREEN_ACTION_')?commands[i++]:({'SCREEN_AUX_CRAFT':'confirm-selected-upgrade','SCREEN_AUX_ATLAS':'path-next','SCREEN_AUX_SHIPYARD':'variant-next'})[s.mesh]);
}
function premiumClip(r,opening){
  const anim=r.environment.animations.find(a=>!a.loop && (opening?/open/i:/close/i).test(a.clip));
  if(anim)for(const [id,m] of r.motion)if(m.file===anim.asset)return runYardClip(id,anim.clip);
  return .65;
}
function premiumFloor(room,x,z,level){
  let floor=-Infinity;
  for(const w of room.environment.collision.walkable){
    const c=w.center || w.position || [0,0,0],dx=x-c[0],dz=z-c[2],radius=Math.hypot(dx,dz);
    let inside=false,y=w.floorY ?? w.surfaceY ?? c[1];
    if(w.type==='disk'||w.type==='circle')inside=radius<=w.radius;
    else if(w.type==='box'){
      const half=w.halfExtents || w.size.map(v=>v/2);
      inside=Math.abs(dx)<=half[0] && Math.abs(dz)<=half[2];y=c[1]+half[1];
    }else if(w.type==='annularSector'){
      const angle=(Math.atan2(-dz,dx)+Math.PI*2)%(Math.PI*2);
      inside=radius>=w.rMin && radius<=w.rMax && angle>=w.blenderAngleStart && angle<=w.blenderAngleEnd;
    }else{
      const points=w.boundary || w.polygonXZ || w.vertices.map(v=>[v[0],v[2]]);
      for(let i=0,j=points.length-1;i<points.length;j=i++){
        const [ax,az]=points[i],[bx,bz]=points[j];
        if((az>z)!==(bz>z) && x<(bx-ax)*(z-az)/(bz-az)+ax)inside=!inside;
      }
      if(inside && w.verticesGLB && w.floorY==null){
        const [a,b]=w.verticesGLB;
        for(const end of w.verticesGLB.slice(2)){
          const n=new THREE.Vector3().fromArray(b).sub(new THREE.Vector3(...a)).cross(new THREE.Vector3(...end).sub(new THREE.Vector3(...a)));
          if(Math.abs(n.y)>.00001){y=a[1]-(n.x*(x-a[0])+n.z*(z-a[2]))/n.y;break;}
        }
      }
    }
    if(inside && y<=level+.36)floor=Math.max(floor,y);
  }
  if(!Number.isFinite(floor))return null;
  const ship=room.shipBox;
  if(ship && x>ship.min.x-.16 && x<ship.max.x+.16 && z>ship.min.z-.16 && z<ship.max.z+.16)return null;
  for(const b of room.environment.collision.blockers){
    if(b.type==='segment'){
      const ax=b.a[0],az=b.a[2],dx=b.b[0]-ax,dz=b.b[2]-az;
      const t=THREE.MathUtils.clamp(((x-ax)*dx+(z-az)*dz)/(dx*dx+dz*dz),0,1);
      if(Math.hypot(x-ax-t*dx,z-az-t*dz)<b.radius+.16 && floor<b.a[1]+b.height && floor+1.7>b.a[1])return null;
    }else{
      const [cx,cy,cz]=b.center,h=b.height ?? b.size[1];
      if(cy+h/2<=floor+.08 || cy-h/2>=floor+1.7)continue;
      if(b.type==='cylinder'){if(Math.hypot(x-cx,z-cz)<b.radius+.16)return null;continue;}
      const angle=THREE.MathUtils.degToRad(b.yawDegrees||0),cs=Math.cos(angle),sn=Math.sin(angle);
      if(Math.abs((x-cx)*cs-(z-cz)*sn)<b.size[0]/2+.16 && Math.abs((x-cx)*sn+(z-cz)*cs)<b.size[2]/2+.16)return null;
    }
  }
  return floor;
}

async function readyStockYard(){
  stockYard??=yardRoom;
  stockYard.loading??=loadYardRoom(stockYard).catch(error=>{stockYard.loading=null;throw error;});
  await stockYard.loading;return stockYard;
}
async function openSelectedYard(){
  stockYard??=yardRoom;
  let room=stockYard;
  try{
    const catalog=await readYards(),s=loadProgress();
    const e=catalog.environments.find(e=>e.id===s.selectedYard && s.ownedYards?.[e.id]===true);
    if(e)room=await buildPremiumRoom(e,catalog);
  }catch(error){byId('yard-message').textContent=error.message;}
  if(room===stockYard)await readyStockYard();
  if(!shipyardOpen){if(room.environment)disposePremiumRoom(room);return;}
  yardRoom=room;yardCard=yardIds.indexOf(room.environment?.id || 'asterline');
  enterRoom();refreshYardShop();
}
