let ecosystemProfiles;
function loadEcosystems(){
  return ecosystemProfiles??=universeTable('ecosystem-animations').then(table=>
    new Map(table.authoredGroups.ecosystem.assets.filter(a=>a.profileId).map(a=>[a.profileId,{...a,
      perchAsset:table.assets.find(p=>p.id===a.perch?.compatibleAssetId)}]))
  ).catch(e=>{console.warn('Ecosystem clips unavailable',e);return new Map();});
}

// Decisions run a few times per second. The wildlife mover still rejects
// unsuitable ground, water depth and clearance on every proposed path.
function chooseWildlifeActivity(actor,world){
  const radius=world.globe.radius,now=world.time;
  if(actor.nextDecision>now)return;
  actor.nextDecision=now+.45;
  const role=actor.rig.ecologicalRole,homeDistance=actor.normal.distanceTo(actor.home)*radius;
  let prey,threat,neighbor;
  let preyRange=13,threatRange=13,socialRange=8;
  for(const other of world.animals.values()){
    if(other===actor || !other.model || other.habitat!==actor.habitat)continue;
    const range=actor.normal.distanceTo(other.normal)*radius;
    if(/predator/.test(other.rig.ecologicalRole) && other.clearance>actor.clearance*.9){
      if(range<threatRange){threat=other;threatRange=range;}
    }else if(/predator/.test(role) && other.clearance<actor.clearance){
      if(range<preyRange){prey=other;preyRange=range;}
    }else if(range<socialRange){neighbor=other;socialRange=range;}
  }
  actor.target=null;
  if(homeDistance>18 || actor.activity==='return' && homeDistance>4)actor.activity='return';
  else if(threat){actor.activity='flee';actor.target=threat.normal;}
  else if(prey && !(actor.cooldownUntil>now)){
    if(actor.activity!=='chase')actor.chaseUntil=now+4;
    if(now<actor.chaseUntil){actor.activity='chase';actor.target=prey.normal;}
    else{actor.activity='return';actor.cooldownUntil=now+8;}
  }else if(actor.patch?.mesh.parent && (/grazer|herd|pollinator|herbivore|seed disperser/.test(role) || actor.rig.id==='rad-cathedralback')){
    actor.activity='graze';actor.target=actor.patch.n;
  }else if(Math.sin((now+actor.phase)*.23)<-.65)actor.activity='rest';
  else if(neighbor && /curious|social/.test(role)){actor.activity='investigate';actor.target=neighbor.normal;}
  else actor.activity=/territorial|guardian/.test(role)?'patrol':'wander';
  if(actor.activity==='return')actor.target=actor.home;
}

function ecosystemMotion(animal,world,eco,gait,idle){
  const dist=animal.target?animal.target.distanceTo(animal.normal)*world.globe.radius:Infinity;
  const clips=animal.model.clips;
  const compatible=(...names)=>names.find(n=>clips.some(c=>c.name===n));
  if(animal.activity==='flee')return compatible('Flee','Run','Bound','Jet',gait);
  if(animal.activity==='chase')return compatible('Run','FastFly',gait);
  if(animal.activity==='graze' && dist<2)return compatible('EcoBrowse','EcoFeed','Graze',idle);
  if(animal.activity==='investigate' && dist<3)return compatible('EcoInvestigate','Alert',idle);
  if(animal.activity==='rest'){
    if(!eco || animal.habitat==='open sky')return idle;
    if(!animal.restStart)animal.restStart=world.time;
    const settle=clips.find(c=>c.name==='EcoSettle');
    if(settle && world.time-animal.restStart<settle.duration)return settle.name;
    return compatible('EcoSleep',idle);
  }
  return gait;
}

// Only the Prism Skipper has a measured ventral berth. Place the matching
// wetland plant at the proposed spot and approach its authored contact height.
function updateWildlifePerch(world,animal,eco,dt,disturbed){
  if(!eco?.perchAsset || !animal.model.clips.some(c=>c.name==='EcoLand'))return null;
  const g=world.globe;
  if(!animal.perch && !animal.perchRequested && !disturbed && animal.activity==='rest'){
    const n=animal.normal.clone(),s=g.sample(n),clear=eco.perch.minRadialWingClearanceMeters*animal.scale;
    if(s.ground<s.water || s.ground-s.water>28 || !world.fitsSite(animal.rig,n,animal.scale))return null;
    const north=SurveyGeography.northAt(n);
    for(const axis of [north,north.clone().cross(n)]){
      if(Math.abs(g.height(n.clone().addScaledVector(axis,clear/g.radius).normalize())-s.ground)>clear*.12)return null;
    }
    animal.perchRequested=true;
    const path=new URL(eco.perchAsset.glb,universeBase).href;
    acquireWildlife(path).then(asset=>{
      if(world.animals.get(animal.key)!==animal){releaseWildlife(path);return;}
      const mesh=asset.scene.clone(true);mesh.scale.setScalar(animal.scale);
      mesh.quaternion.copy(SurveyGeography.frame(n,north));world.flight.root.add(mesh);
      animal.perch={mesh,path,n,phase:'free',elapsed:0};
    }).catch(error=>{releaseWildlife(path);console.warn('Skimmer cradle unavailable',error);});
  }
  const perch=animal.perch;
  if(!perch)return null;
  const floor=world.flight.terrain.ground(perch.n);
  perch.mesh.position.copy(perch.n).multiplyScalar(g.radius+floor);
  if(perch.phase==='free'){
    if(disturbed || animal.activity!=='rest' || animal.normal.distanceTo(perch.n)*g.radius>.6)return null;
    perch.phase='approach';perch.elapsed=0;
  }
  const datum=eco.perch.stagedActorTranslationGLTFMetersAtFixtureIdentity[1]*animal.scale;
  animal.normal.copy(perch.n);perch.elapsed+=dt;
  const duration=name=>animal.model.clips.find(c=>c.name===name).duration;
  if(perch.phase==='approach'){
    const t=Math.min(1,perch.elapsed/2);
    if(t===1){perch.phase='land';perch.elapsed=0;}
    return {clip:'Glide',height:5+(datum-5)*t};
  }
  if(perch.phase==='land' && perch.elapsed>=duration('EcoLand')){perch.phase='rest';perch.elapsed=0;}
  if(perch.phase==='rest' && (disturbed || perch.elapsed>4)){perch.phase='launch';perch.elapsed=0;}
  if(perch.phase==='launch' && perch.elapsed>=duration('EcoLaunch')){perch.phase='climb';perch.elapsed=0;}
  if(perch.phase==='climb'){
    const t=Math.min(1,perch.elapsed/2);
    if(t===1)perch.phase='free';
    return {clip:'Fly',height:datum+(5-datum)*t};
  }
  return {clip:{land:'EcoLand',rest:'EcoPerch',launch:'EcoLaunch'}[perch.phase],height:datum};
}
