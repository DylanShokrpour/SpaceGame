const fieldBase='assets/Planet-Parade-Hub-Mining-Assets/runtime/';
const fieldModels=new Map(),fieldSources=new Map();
const fieldReady=fetch(fieldBase+'planet-parade-assets.json').then(r=>r.json()).then(pack=>{
  for(const m of pack.models){
    m.url=fieldBase+m.glb;
    fieldModels.set(m.id,m);
    if(m.resourceId)fieldArt.collectibles[m.resourceId]=m;
  }
  const pick=fieldModels.get('pulsebore-pickaxe');
  Object.assign(fieldArt.pickaxe,{url:pick.url,icon:fieldBase+pick.inventoryIcon,clip:pick.animations[0].name,rotation:[0,Math.PI/2,0]});
  fieldArt.shop=fieldModels.get('uplink-outfitters');
  return pack;
}).catch(e=>{console.warn('Field artwork unavailable',e);return null;});

function fieldSource(model){
  if(!fieldSources.has(model.id))fieldSources.set(model.id,shipLoader.loadAsync(model.url));
  return fieldSources.get(model.id);
}
function tintMineral(root,palette){
  const clones=new Map();
  root.traverse(o=>{
    const m=o.material;
    if(!m || !['MineralFace','MineralGlow'].includes(m.name))return;
    if(!clones.has(m)){
      const copy=m.clone(),glow=m.name==='MineralGlow';
      copy.color.set(glow?palette.mineralGlow:palette.mineralFace);
      if(glow)copy.emissive.set(palette.glowEmissive);
      clones.set(m,copy);
    }
    o.material=clones.get(m);o.userData.oreTint=true;
  });
}
async function fitFieldPickup(node){
  const pack=await fieldReady;
  const {mesh,id,key}=node;
  if(!pack || !mesh.parent)return;
  const ore=id.startsWith('ore');
  const variant=Math.floor(wildlifeDraw(key,'ore-shape')*3)%3;
  const spec=ore?fieldModels.get(pack.ore.depositModelIds[variant]):fieldArt.collectibles[id];
  if(!spec){addResourceArt(mesh,id);return;}
  const asset=await fieldSource(spec);
  if(!mesh.parent || node.broken)return;
  const art=asset.scene.clone(true);
  mesh.scale.setScalar(1);mesh.material.visible=false;
  for(const child of mesh.children)child.visible=false;
  mesh.userData.art=art;mesh.add(art);
  art.rotation.y=wildlifeDraw(key,'rotation')*Math.PI*2;
  if(ore){
    node.palette=pack.ore.appearanceByWorld[id.slice(3)];
    node.fragment=fieldModels.get(pack.ore.fragmentModelIds[variant]);
    fieldSource(node.fragment).catch(console.warn);
    art.position.y=-.40;
    tintMineral(art,node.palette);
    art.traverse(o=>{if(/^Spall[123]/.test(o.name))o.visible=false;});
    node.mixer=new THREE.AnimationMixer(art);
    node.clips=asset.animations;
    node.bounds=new THREE.Box3(new THREE.Vector3().fromArray(spec.boundsMeters.min),new THREE.Vector3().fromArray(spec.boundsMeters.max)).expandByScalar(.09);
  }else{
    art.scale.setScalar(1.35);
    art.position.y=-spec.boundsMeters.size[1]*.675;
  }
}
function rockResponse(node,broken){
  const art=node.mesh.userData.art;
  if(!node.mixer)return;
  const clip=node.clips.find(c=>c.name===(broken?'MineBreak':'MineHit'));
  if(!clip)return;
  node.mixer.stopAllAction();
  if(broken)art.traverse(o=>{if(/^Spall[123]/.test(o.name))o.visible=true;});
  const action=node.mixer.clipAction(clip).reset().setLoop(THREE.LoopOnce,1);
  action.clampWhenFinished=true;action.play();
}
function breakMineral(node){
  node.broken=true;
  const mesh=node.mesh,art=mesh.userData.art;
  const drop=art?.getObjectByName('OreDrop');
  if(drop)node.drop=mesh.parent.worldToLocal(drop.getWorldPosition(new THREE.Vector3()));
  fragmentBurst(node);
  if(!node.mixer)return;
  rockResponse(node,true);
  mesh.userData.art=null;
  const parent=mesh.parent;
  parent.add(art);
  art.position.copy(mesh.position).addScaledVector(node.n,-.40);
  art.quaternion.premultiply(mesh.quaternion);
  const start=performance.now();
  function animate(){
    const elapsed=(performance.now()-start)/1000;
    node.mixer.setTime(Math.min(1,elapsed));
    if(elapsed<1)return requestAnimationFrame(animate);
    node.mixer.stopAllAction();art.removeFromParent();
    art.traverse(o=>{if(o.userData.oreTint)o.material.dispose();});
  }
  animate();
}
function sweepPick(h,dt){
  const tip=h.tool.getObjectByName('Mine_Hit');
  if(!tip)return;
  const p=tip.getWorldPosition(new THREE.Vector3()),last=h.lastTip;
  h.lastTip=p;
  const resources=groundCombat?.flight.resources,node=resources?.nearest;
  if(!node?.bounds || !last || p.distanceTo(last)<dt*.55)return;
  const art=node.mesh.userData.art;
  const start=art.worldToLocal(last),end=art.worldToLocal(p.clone());
  const ray=new THREE.Ray(start,end.clone().sub(start).normalize());
  const hit=ray.intersectBox(node.bounds,new THREE.Vector3());
  if(hit && start.distanceTo(hit)<=start.distanceTo(end))resources.harvest();
}

// The store has its own deck so all hangars can use it without moving their fixtures.
const storeX=240;
let storeBuild,storeVisit;
