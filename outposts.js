// The same hull file is used in the hangar and under the tracked flight rig.
const fleetBase = new URL('specialized-ships/', document.baseURI);
const postBase = new URL('outposts/', document.baseURI);
const OUTPOST_SALVAGE = {
  small: {coins:12, materials:2},
  medium: {coins:18, materials:3},
  large: {coins:25, materials:4},
  fortress: {coins:35, materials:5}
};
async function artTable(base, name) {
  const response = await fetch(new URL(name + '.json', base));
  if (!response.ok) throw Error(name + ' HTTP ' + response.status);
  return response.json();
}
let fleetList = [];
async function setupFleet() {
  fleetList = (await artTable(fleetBase, 'specialized-ships')).ships;
  const select = byId('fleet-ship');
  fillSelect('fleet-ship', [['', 'Modular starter'], ...fleetList.map(s => [s.id, s.displayName])]);
  for (const option of select.options) {
    if (option.value && !progress.blueprintShips?.[option.value]) {
      option.disabled = true;
      option.textContent += option.value === 'celestial-sovereign' ? ' (recover five ships, then clear a fortress)' : ' (requires blueprint)';
    }
  }
  select.value = activeFleetShip()?.id || '';
  select.onchange = () => selectFleetShip(select.value);
}
async function selectFleetShip(id) {
  const select = byId('fleet-ship');
  if (select.disabled) return false;
  select.disabled = true;
  try {
    const selected = await changeProgress(save => {
      if (id && !save.blueprintShips?.[id]) return false;
      save.selectedFleetShip = id;
      return true;
    });
    if (!selected) return false;
    previewUpgrade = null;
    await showDraft();
    return true;
  } finally {
    select.value = activeFleetShip()?.id || '';
    select.disabled = false;
  }
}
function activeFleetShip() {
  return fleetList.find(s => s.id === progress.selectedFleetShip && progress.blueprintShips?.[s.id]);
}
async function authoredModel(base, path, signal) {
  const url = new URL(path, base);
  const response = await fetch(url, {signal});
  if (!response.ok) throw Error(path + ' HTTP ' + response.status);
  return shipLoader.parseAsync(await response.arrayBuffer(), new URL('.', url).href);
}
let outpostTables;
function readOutposts() {
  return outpostTables ??= Promise.all(['faction-outposts','outpost-loot-art','faction-soldiers','soldier-combat']
    .map(name => artTable(postBase, name))).catch(error => {outpostTables = null; throw error;});
}

class SurfaceOutpost {
  constructor(flight) {
    this.flight = flight;
    this.globe = flight.globe;
    this.group = new THREE.Group();
    this.guards = [];
    this.fallenGuards = [];
    this.interactions = [];
    this.blockers = [];
    this.decks = [];
    this.doors = [];
    this.modelAnimations = new Map();
    this.devices=[];
    this.nextScan=0;
    this.alerted=false;
    this.key = this.globe.theme.id + '/' + this.globe.code;
    this.requestedFaction = byId('survey-faction')?.value || '';
    if(this.requestedFaction)this.key += '/faction/' + this.requestedFaction;
  }
  chooseLayout(art) {
    const g = this.globe;
    // Preferred regions can be a named world family or a terrain type within one.
    const regions=new Set([g.theme.name]);
    const h=g.height(this.flight.normal);
    if(h>110)regions.add('Rocky highlands');
    if(h>160)regions.add('Frozen landscapes');
    if(g.theme.id==='DrownedKingdom')regions.add('Drowned Kingdom shore');
    if(g.theme.id==='AlienWilderness')regions.add('Crystal regions');
    const layouts=art.layouts.filter(l=>this.requestedFaction ? l.factionId===this.requestedFaction : l.terrain.preferredBiomes.some(b=>regions.has(b)));
    const storedLayout=progress.outpostLayouts?.[this.key];
    return art.layouts.find(l=>l.id===storedLayout) || layouts[g.seed%layouts.length];
  }
  async prepare() {
    const [art, loot, soldiers, combat] = await readOutposts();
    if (this.flight.closed) return;
    const g=this.globe;
    this.layout=this.chooseLayout(art);
    if(!this.layout)return;
    const legacySite=progress.outpostSites?.[this.key] && !progress.outpostVersions?.[this.key];
    if(!legacySite)this.layout=expandOutpost(this.layout,art.models,g.seed);
    this.art = art;
    this.loot = loot;
    this.faction = soldiers.factionRecords.find(f => f.factionId === this.layout.factionId);
    this.profile = soldiers.rigProfiles.find(p => p.id === this.faction.profileId);
    this.armor = combat.armorSets.find(set=>set.id===this.faction.armorSetId);
    this.recipes = combat.factionRoleRecipes.filter(r => r.factionId === this.faction.soldierFactionId);
    const radius = Math.max(...this.layout.boundsXZ.flat().map(Math.abs)) * 1.42 + 4;
    // Place each station on dry low-relief ground. Sample the full pad before grading.
    const north = SurveyGeography.northAt(this.flight.normal);
    const east = north.clone().cross(this.flight.normal);
    const stored = progress.outpostSites?.[this.key];
    for (let i=0; i<(stored?1:1200); i++) {
      const angle = i * 2.39996, distance = 75 + 5*i;
      const n = stored ? new THREE.Vector3().fromArray(stored) : this.flight.normal.clone()
        .addScaledVector(north, Math.cos(angle)*distance/g.radius)
        .addScaledVector(east, Math.sin(angle)*distance/g.radius).normalize();
      const center = g.sample(n);
      if (center.ground <= center.water + 1) continue;
      const q = SurveyGeography.frame(n, SurveyGeography.northAt(n));
      let valid = true;
      for (let j=0; j<16; j++) {
        const a=j*Math.PI/4, r=j<8?radius:radius*.5;
        const probe = new THREE.Vector3(Math.cos(a)*r,0,Math.sin(a)*r).applyQuaternion(q)
          .addScaledVector(n,g.radius).normalize();
        const s = g.sample(probe);
        if (s.ground <= s.water + 1 || Math.abs(s.ground-center.ground)>r*(i<220?.16:.65)) {valid=false;break;}
      }
      if (!valid) continue;
      this.site = {normal:n,height:center.ground,radius};
      g.outpostSite = this.site;
      this.group.position.copy(n).multiplyScalar(g.radius+center.ground+.32);
      this.group.quaternion.copy(q);
      if(!legacySite)this.group.rotateY(SurveyGeography.random(g.seed,16,12)*2*Math.PI);
      this.inverse = this.group.quaternion.clone().invert();
      this.flight.root.add(this.group);
      if (!stored) await changeProgress(save => {
        save.outpostVersions ??= {};save.outpostVersions[this.key]=2;
        save.outpostLayouts ??= {};
        save.outpostLayouts[this.key] ??= this.layout.id;
        save.outpostSites ??= {};
        save.outpostSites[this.key] ??= n.toArray();
        return true;
      });
      return;
    }
  }
  localPoint(normal) {
    return normal.clone().multiplyScalar(this.globe.radius+this.site.height)
      .sub(this.group.position).applyQuaternion(this.inverse);
  }
  approachNormal(item) {
    return new THREE.Vector3().fromArray(item.approachNode).applyQuaternion(this.group.quaternion)
      .add(this.group.position).normalize();
  }
  get finalObjectiveAvailable() {
    return this.layout?.size==='fortress' && !progress.finalVictory
      && this.loot.blueprints.every(b=>progress.blueprintShips?.[b.shipId]);
  }
  async loadScene() {
    this.loading = true;
    this.victoryRun=this.finalObjectiveAvailable;
    const list = [...this.art.models, ...this.loot.assets];
    for (const item of [...this.layout.instances, ...this.layout.securityPlacements]) {
      if (this.flight.closed) return;
      const row = list.find(r => r.id === item.assetId);
      const model = await authoredModel(postBase,row.glb);
      if (this.flight.closed) {releaseAssembly(model.scene);return;}
      const mesh = model.scene;
      mesh.position.fromArray(item.translation || item.positionM);
      mesh.rotation.y = item.yawRadians;
      this.group.add(mesh);
      if(item.translation){
        this.blockers.push(mesh);
        if(row.collision?.floorRectM)this.decks.push({item,collision:row.collision});
      }
      if(['security-sensor','security-sentinel','security-alarm-spire','security-shield-generator'].includes(item.assetId)){
        const origin=mesh.getObjectByName(item.assetId==='security-sentinel'?'FX_DISCHARGE':'SENSOR_ORIGIN') || mesh;
        const device={id:item.assetId,origin,model,mixer:new THREE.AnimationMixer(mesh),cooldown:0};
        this.devices.push(device);
        if(item.assetId==='security-shield-generator'){this.field=device;this.playDevice(device,'Hold');}
      }
      if(item.role?.includes('door')){
        const open=item.role==='door';
        const door={item,model,open};
        if(open)this.poseOpen(model);
        else for(const name of ['DOOR_LEFT','DOOR_RIGHT']){
          const panel=mesh.getObjectByName(name);
          if(panel)this.blockers.push(panel);
        }
        this.doors.push(door);
      }
      if(item.role==='projector')this.projector=model;
      if (item.approachNode && ['terminal','inner terminal','resource-chest','vault-objective'].includes(item.role)){
        if(['resource-chest','vault-objective'].includes(item.role) && progress.outpostClaims?.[this.key] && !this.victoryRun)this.poseOpen(model);
        this.interactions.push({item,model});
      }
    }
    for (const anchor of this.layout.spawnAnchors.filter(a=>a.role==='patrol').slice(0,2)) {
      if (this.flight.closed) return;
      await this.addGuard(anchor);
    }
    this.ready = true;
  }
  async addGuard(anchor, reinforcement=false) {
    const seed=SurveyGeography.hash(this.key+'/'+anchor.instanceId);
    const roles=this.layout.size==='fortress' && reinforcement?['elite_commander']:
      this.guards.length===0?['rifleman','heavy_guard']:['shield_guard','technician','scout','close_range_fighter','rifleman'];
    const optionsForRole=this.recipes.filter(r=>roles.includes(r.role));
    const recipe=optionsForRole[seed%optionsForRole.length] || this.recipes[0];
    const body=await authoredModel(postBase,recipe.anatomyPath);
    const allowed=new Set();
    const options=new Set();
    for (const [slot,group] of Object.entries(this.profile.anatomicalSlots)) {
      for (const part of group.options) for (const node of part.nodes) {
        options.add(node);
        if (recipe.bodySelections[slot]===part.id) allowed.add(node);
      }
    }
    body.scene.traverse(node=>{
      if(options.has(node.name)) node.visible=allowed.has(node.name);
      const color=this.faction.materialPaletteSRGB[node.material?.name];
      if(color) node.material.color.set(color);
    });
    const armor=(await authoredModel(postBase,recipe.armorPath)).scene;
    for(const part of this.armor.armorParts){
      if(!recipe.armorNodes.includes(part.node))continue;
      const piece=armor.getObjectByName(part.node), socket=body.scene.getObjectByName(part.socket);
      if(!piece || !socket)continue;
      socket.add(piece);
      new THREE.Matrix4().fromArray(part.localMatrixColMajor).decompose(piece.position,piece.quaternion,piece.scale);
    }
    // Detached armor pieces may share materials with the equipped pieces.
    armor.clear();
    const guns=recipe.verifiedProps;
    const prop=guns[seed%guns.length];
    let muzzle;
    if(prop) {
      const gun=(await authoredModel(gearBase,prop.legacy.path)).scene;
      const grip=gun.getObjectByName(prop.sourceGrip), hand=body.scene.getObjectByName(prop.mountSocket);
      if(grip && hand) {
        gun.updateMatrixWorld(true);
        grip.matrixWorld.clone().invert().decompose(gun.position,gun.quaternion,gun.scale);
        hand.add(gun);
        if(prop.muzzleNode)muzzle=gun.getObjectByName(prop.muzzleNode);
      } else releaseAssembly(gun);
    }
    if(this.flight.closed){releaseAssembly(body.scene);return;}
    const group=new THREE.Group();
    const point=new THREE.Vector3().fromArray(anchor.pointM).applyQuaternion(this.group.quaternion).add(this.group.position);
    const normal=point.clone().normalize();
    group.position.copy(point).addScaledVector(normal,.8);
    group.quaternion.copy(this.group.quaternion);
    body.scene.position.y=-.8;
    group.add(body.scene);
    this.flight.root.add(group);
    const mixer=new THREE.AnimationMixer(body.scene);
    const clips=(await authoredModel(postBase,recipe.animationPath));
    const held=clips.animations.find(c=>c.name===(prop?.actionClips[0] || 'GuardIdle'));
    if(this.flight.closed){releaseAssembly(group);releaseAssembly(clips.scene);return;}
    releaseAssembly(clips.scene);
    const walk=body.animations.find(c=>c.name==='Walk');
    const route=this.layout.routes.find(r=>r.purpose.startsWith('structural') &&
      r.points.some(p=>Math.hypot(p[0]-anchor.pointM[0],p[2]-anchor.pointM[2])<2));
    const waypoints=route?.points.map(p=>new THREE.Vector3().fromArray(p).applyQuaternion(this.group.quaternion).add(this.group.position));
    const idle=held || body.animations.find(c=>c.name==='Idle');
    if(idle)mixer.clipAction(idle).play();
    this.guards.push({soldier:true,role:recipe.role,combatClips:clips.animations,attackClip:prop?.actionClips.find(n=>/Fire|Sweep|Block/.test(n)),groundHP:GUARD_HITS,muzzle,weapon:prop?.id,group,model:body.scene,mixer,walk,idle,waypoints,waypoint:0,step:1,normal,home:normal.clone(),clearance:.8,
      key:this.key+'/'+anchor.instanceId,rig:{ecologicalRole:'hostile guardian'}});
  }
  removeGuard(actor) {
    actor.mixer.stopAllAction();
    releaseAssembly(actor.group);
    this.guards=this.guards.filter(a=>a!==actor);
    this.fallenGuards=this.fallenGuards.filter(a=>a!==actor);
  }
  defeatGuard(actor) {
    if(!this.playGuard(actor,'Defeat')){this.removeGuard(actor);return;}
    this.guards=this.guards.filter(a=>a!==actor);
    this.fallenGuards.push(actor);
  }
  update(dt) {
    if(!this.site) return;
    this.updateModelAnimations(dt);
    for(const actor of this.fallenGuards){
      actor.mixer.update(dt);
      actor.actionTime-=dt;
      if(actor.actionTime<=0)this.removeGuard(actor);
    }
    this.distance=this.site.normal.distanceTo(this.flight.normal)*this.globe.radius;
    if(this.distance<280 && !this.territoryAnnounced) {
      this.territoryAnnounced=true;
      recordTerritory(this);
    }
    this.group.visible=this.distance<280;
    if(this.group.visible && !this.loading)this.loadScene().catch(e=>{
      this.unavailable=true;
      console.warn('Outpost unavailable',e);
    });
    for(const guard of this.guards) {
      guard.group.visible=this.group.visible;
      if(this.distance>=85)continue;
      guard.hitRecovery=Math.max(0,(guard.hitRecovery || 0)-dt);
      if(guard.actionTime>0){guard.actionTime-=dt;guard.mixer.update(dt);continue;}
      const patrol=guard.waypoints && (!this.alerted || guard.normal.distanceTo(this.flight.normal)*this.globe.radius>12);
      if(patrol){
        const target=guard.waypoints[guard.waypoint].clone();
        target.addScaledVector(target.clone().normalize(),.8);
        const delta=target.sub(guard.group.position);
        if(delta.length()<.15){
          if(guard.waypoint===guard.waypoints.length-1)guard.step=-1;
          if(guard.waypoint===0)guard.step=1;
          guard.waypoint+=guard.step;
        }else{
          guard.group.position.addScaledVector(delta.clone().normalize(),Math.min(delta.length(),dt*(guard.role==='scout'?2.1:guard.role==='heavy_guard'?.9:1.4)));
          guard.normal.copy(guard.group.position).normalize();
          guard.home.copy(guard.normal);
          guard.group.quaternion.copy(SurveyGeography.frame(guard.normal,delta));
        }
      }else{
        const aim=this.flight.normal.clone().sub(guard.normal);
        if(aim.lengthSq()>1e-9){
          const meters=aim.length()*this.globe.radius;
          aim.normalize();
          guard.group.quaternion.copy(SurveyGeography.frame(guard.normal,aim));
          if(guard.role==='close_range_fighter' && this.flight.mode==='walk' && meters>1.5 && meters<12){
            const next=guard.normal.clone().addScaledVector(aim,dt*2/this.globe.radius).normalize();
            const deck=this.deckHeight(next);
            if(Number.isFinite(deck) && !this.blocksStep(guard.normal,next)){
              guard.normal.copy(next);guard.group.position.copy(next).multiplyScalar(this.globe.radius+deck+.8);
            }
          }
        }
      }
      const clip=patrol?guard.walk:guard.idle;
      if(clip && guard.clip!==clip){guard.mixer.stopAllAction();guard.mixer.clipAction(clip).play();guard.clip=clip;}
      guard.mixer.update(dt);
    }
    this.near=null;
    if(!this.ready || this.distance>this.site.radius+5 || this.flight.mode!=='walk')return;
    const point=this.localPoint(this.flight.normal);
    let reach=2.6;
    for(const interaction of this.interactions) {
      const [x,,z]=interaction.item.approachNode;
      const distance=Math.hypot(point.x-x,point.z-z);
      if(distance>=reach)continue;
      this.near=interaction;
      reach=distance;
    }
  }
  playGuard(guard,name){
    const clip=guard.combatClips.find(c=>c.name===name);
    if(!clip)return;
    guard.mixer.stopAllAction();guard.clip=null;
    guard.mixer.clipAction(clip).reset().setLoop(THREE.LoopOnce,1).play();
    guard.actionTime=clip.duration;
    if(name==='HitReaction')guard.hitRecovery=Math.min(.35,clip.duration);
    return clip.duration;
  }
  playDevice(device,name){
    const clip=device.model.animations.find(c=>c.name===name);
    if(!clip)return;
    device.mixer.stopAllAction();
    const action=device.mixer.clipAction(clip).reset().setLoop(THREE.LoopOnce,1);
    action.clampWhenFinished=true;action.play();
  }
  wallBetween(start,end){
    const root=this.flight.root;
    const a=root.localToWorld(start.clone()),b=root.localToWorld(end.clone());
    const length=a.distanceTo(b);
    if(length<.06)return false;
    const ray=new THREE.Raycaster(a,b.sub(a).normalize(),.03,length-.02);
    return ray.intersectObjects(this.blockers,true).length>0;
  }
  raiseAlarm(){
    if(this.unlocked || this.alerted)return;
    this.alerted=true;this.notice='Security alert';
    for(const device of this.devices)this.playDevice(device,'Alert');
    for(const guard of this.guards)this.playGuard(guard,'Alert');
    const spare=this.layout.spawnAnchors.filter(a=>a.role==='patrol').slice(2);
    if(!this.calledBackup && spare.length){
      this.calledBackup=true;
      this.backup=this.addGuard(spare[this.globe.seed%spare.length],true)
        .catch(e=>console.warn('Outpost reinforcement unavailable',e)).finally(()=>{this.backup=null;});
    }
  }
  securityTick(combat,eye,dt){
    if(!this.ready || this.distance>90)return;
    for(const d of this.devices)d.mixer.update(dt);
    if(this.unlocked || combat.time<this.nextScan)return;
    this.nextScan=combat.time+.3;
    for(const d of this.devices){
      if(d.id==='security-alarm-spire' || d===this.field)continue;
      const pos=combat.point(d.origin),range=eye.distanceTo(pos);
      if(range>25 || this.wallBetween(pos,eye))continue;
      this.raiseAlarm();
      if(d.id==='security-sentinel' && combat.time>=d.cooldown){
        this.playDevice(d,'Fire');d.cooldown=combat.time+3;
        combat.fireOutpostBolt(pos,eye,'xeno');
      }
    }
    if(!this.alerted && this.guards.some(g=>g.group.position.distanceTo(eye)<14 && !this.wallBetween(g.group.position,eye)))this.raiseAlarm();
  }
  deckHeight(normal){
    if(!this.ready || normal.distanceTo(this.site.normal)*this.globe.radius>this.site.radius)return -Infinity;
    const p=this.localPoint(normal);
    let highest=-Infinity;
    for(const {item,collision} of this.decks){
      const [lo,hi]=collision.floorRectM, [ox,oy,oz]=item.translation;
      const dx=p.x-ox,dz=p.z-oz,c=Math.cos(item.yawRadians),s=Math.sin(item.yawRadians);
      const x=c*dx-s*dz,z=s*dx+c*dz;
      if(x<lo[0] || x>hi[0] || z<lo[2] || z>hi[2])continue;
      const rise=(collision.riseBackM || 0)*(hi[2]-z)/Math.max(.01,hi[2]-lo[2]);
      highest=Math.max(highest,this.site.height+.32+oy+lo[1]+rise+(p.x*p.x+p.z*p.z)/(2*this.globe.radius));
    }
    return highest;
  }
  blocksStep(from,to){
    if(!this.ready || this.distance>this.site.radius+4)return false;
    const p=this.localPoint(from),q=this.localPoint(to);
    if(this.doors.some(({item,open})=>item.role==='secured vault doorway' && !open &&
      Math.hypot(q.x-item.positionM[0],q.z-item.positionM[2])<1.25))return true;
    const y=this.flight.floor(from)-this.site.height+.65;
    p.y=y;q.y=y;
    this.group.localToWorld(p);this.group.localToWorld(q);
    const length=p.distanceTo(q);
    if(length<.0001)return false;
    const ray=new THREE.Raycaster(p,q.sub(p).normalize(),0,length+.18);
    return ray.intersectObjects(this.blockers,true).length>0;
  }
  hasBlueprint(){
    // One stable roll per installation. A reload or a second visit gives the same result.
    const chance={small:0,medium:.04,large:.08,fortress:.16}[this.layout.size];
    return SurveyGeography.random(this.globe.seed,73,29)<chance;
  }
  fieldBlocks(actor){
    if(!this.field || this.unlocked)return false;
    const pos=this.flight.root.worldToLocal(this.field.origin.getWorldPosition(new THREE.Vector3()));
    if(pos.distanceTo(actor.group.position)>8)return false;
    this.playDevice(this.field,'Impact');this.notice='Defense field active. Disable security at the terminal.';
    return true;
  }
  get label() {
    if(!this.near)return '';
    if(this.vaultOpening)return 'Vault door opening';
    if(this.cacheOpening)return 'Opening salvage cache';
    if(this.near.item.role.includes('terminal'))return this.unlocked?'Security disabled':'Disable vault security';
    if(this.victoryRun && !progress.finalVictory)return 'Secure final fortress';
    if(progress.outpostClaims?.[this.key])return 'Salvage already recovered';
    return this.near.item.role==='resource-chest'?'Open resource case':'Search secured vault';
  }
  get vaultOpening() {
    return this.unlocked && this.doors.some(door=>door.item.role==='secured vault doorway' && !door.open);
  }
  poseOpen(model) {
    const clip=THREE.AnimationClip.findByName(model.animations,'Open');
    if(!clip)return;
    const mixer=new THREE.AnimationMixer(model.scene);
    this.playModelClip(mixer,clip);
    mixer.update(clip.duration);
  }
  playModelClip(mixer,clip) {
    const action=mixer.clipAction(clip).reset().setLoop(THREE.LoopOnce,1);
    action.clampWhenFinished=true;
    action.play();
    return action;
  }
  animateModel(model,names,done) {
    if(this.modelAnimations.has(model))return;
    const clips=names.map(name=>THREE.AnimationClip.findByName(model.animations,name)).filter(Boolean);
    if(!clips.length){done?.();return;}
    const mixer=new THREE.AnimationMixer(model.scene);
    const action=this.playModelClip(mixer,clips[0]);
    this.modelAnimations.set(model,{mixer,action,clips,index:0,left:clips[0].duration,done});
  }
  updateModelAnimations(dt) {
    for(const [model,animation] of this.modelAnimations){
      let remaining=dt;
      while(remaining>=0){
        const step=Math.min(animation.left,remaining);
        animation.mixer.update(step);
        animation.left-=step;
        remaining-=step;
        if(animation.left>1e-7)break;
        const next=animation.clips[++animation.index];
        if(!next){
          this.modelAnimations.delete(model);
          animation.done?.();
          break;
        }
        animation.action.stop();
        animation.action=this.playModelClip(animation.mixer,next);
        animation.left=next.duration;
      }
      model.scene.updateWorldMatrix(true,true);
    }
  }
  async reveal(shipId,container){
    const blueprint=this.loot.blueprints.find(b=>b.shipId===shipId);
    if(!blueprint || this.revealed)return;
    this.revealed=true;
    const item=this.loot.assets.find(a=>a.id===blueprint.assetId);
    const model=this.projector?await authoredModel(fleetBase,blueprint.authenticDisplay.path):
      await authoredModel(postBase,item.glb);
    if(this.flight.closed){releaseAssembly(model.scene);return;}
    if(this.projector){
      this.animateModel(this.projector,['Activate']);
      this.projector.scene.getObjectByName(blueprint.fit.mount).add(model.scene);
      model.scene.scale.setScalar(blueprint.fit.uniformScale);
      model.scene.position.fromArray(blueprint.fit.offsetAfterScalingM);
    }else container.scene.getObjectByName(item.mount)?.add(model.scene);
  }
  async interact() {
    if(!this.near || this.busy || this.cacheOpening)return;
    const {item,model}=this.near;
    if(item.role.includes('terminal')){
      if(this.unlocked)return;
      this.unlocked=true;this.alerted=false;
      for(const device of this.devices)this.playDevice(device,'Disable');
      this.notice=this.vaultOpening?'Vault door opening…':'Vault security disabled';
      for(const door of this.doors){
        if(door.open)continue;
        this.animateModel(door.model,['Unlock','Open'],()=>{
          door.open=true;
          if(!this.vaultOpening)this.notice='Vault entrance open';
        });
      }
      this.animateModel(model,['Unlock']);
      return;
    }
    if(item.role==='vault-objective' && !this.unlocked){this.notice='Use the security terminal first';return;}
    if(item.role==='vault-objective' && this.vaultOpening){this.notice='Wait for the vault door to open';return;}
    if(this.guards.length || this.backup){this.notice='Defeat the guards to access the container';return;}
    this.busy=true;
    try {
      const payout=OUTPOST_SALVAGE[this.layout.size];
      const salvage=await changeProgress(save=>{
        save.outpostClaims??={};
        // Eligibility is captured before the fight. Looting the fifth hull here cannot also win.
        if(this.victoryRun && item.role==='vault-objective' && !save.finalVictory &&
            this.loot.blueprints.every(b=>save.blueprintShips?.[b.shipId])){
          save.finalVictory={planet:this.key,fortress:this.layout.id};
          save.blueprintShips??={};
          save.blueprintShips['celestial-sovereign']=true;
          const coins=save.outpostClaims[this.key]?0:payout.coins;
          save.outpostClaims[this.key]??='fortress cleared';
          save.totalCoins+=coins;
          return {victory:true,coins};
        }
        if(save.outpostClaims[this.key])return false;
        let reward, count=0;
        if(item.role==='resource-chest' || !this.hasBlueprint() || this.loot.blueprints.every(b=>save.blueprintShips?.[b.shipId])){
          reward=Object.keys(resourceTypes).find(k=>resourceTypes[k][1].includes(this.globe.theme.name.replace(/^The /,''))) || 'ancientMineral';
          count=payout.materials;
          save.materials[reward]=(save.materials[reward]||0)+count;
          if(cargoRows(save).length>cargoLimits.slots)return false;
        }else{
          save.blueprintShips??={};
          const pool=this.loot.blueprints.filter(b=>b.shipId!=='celestial-sovereign' && !save.blueprintShips[b.shipId]);
          const blueprint=pool.find(b=>b.suggestedFactions.includes(this.faction.soldierFactionId)) || pool[this.globe.seed%pool.length];
          if(!blueprint)return false;
          reward=blueprint.shipId;
          save.blueprintShips[reward]=true;
        }
        save.outpostClaims[this.key]=reward;
        save.totalCoins+=payout.coins;
        return {reward,count,coins:payout.coins};
      });
      if(!salvage){this.notice=progress.outpostClaims?.[this.key]?'Salvage already recovered':'Check inventory space';return;}
      const {reward,count,coins,victory}=salvage;
      this.recovered=true;
      if(victory)this.victoryRun=false;
      if(this.flight.closed)return;
      const title=victory?'Celestial Sovereign unlocked':count?'+'+count+' '+resourceTypes[reward][0]
        :'Blueprint: '+(fleetList.find(hull=>hull.id===reward)?.displayName || reward);
      this.cacheOpening=true;
      this.notice='Opening salvage cache…';
      this.animateModel(model,['Unlock','Open'],()=>{
        this.cacheOpening=false;
        this.notice=title+(coins?' · +'+coins+' coins':'');
        notifySurvey(this.notice);
        playPickup();
        if(reward && !count)this.reveal(reward,model).catch(error=>console.warn('Salvage preview unavailable',error));
      });
    }catch(error){
      if(!this.recovered)this.notice='Salvage could not be saved. Try again.';
      console.warn('Outpost salvage unavailable',error);
    }finally{this.busy=false;}
  }
  clear(){
    for(const guard of [...this.guards,...this.fallenGuards])this.removeGuard(guard);
    for(const animation of this.modelAnimations.values())animation.mixer.stopAllAction();
    this.modelAnimations.clear();
    releaseAssembly(this.group);
  }
}

// Timings come from the authored clips. Gameplay reads the active phase on the current rush ship.
let fleetEffects;
async function useFleetAbility(){
  const owner=ship, hull=flightModel, id=hull?.userData.fleetId;
  if(!id || shipyardOpen || survey?.active || !owner?.health || owner.abilityBusy || owner.abilityCooldown>0)return;
  if(id==='rift-lance' && !(owner.slipstreamCharge>=1))return;
  owner.abilityBusy=true;
  let effect;
  try{
    const data=fleetEffects??=await artTable(postBase,'specialized-ship-integration');
    const plan=data.ships.find(s=>s.id===id).builtInAbilityArt;
    const asset=data.abilityEffects.find(a=>a.id===plan.effectIds[0]);
    effect=await authoredModel(postBase,asset.glb);
    if(owner!==ship || flightModel!==hull || survey?.active || !owner.health)return;
    const mount=plan.visualMounts[0];
    // Positions in this field are authored relative to SHIP_ROOT, including the scanner offset.
    const root=hull.getObjectByName('SHIP_ROOT') || hull;
    root.add(effect.scene);
    effect.scene.position.fromArray(mount.shipLocalPosition);
    effect.scene.quaternion.fromArray(mount.orientationQuaternion);
    effect.scene.scale.setScalar(mount.uniformScaleExample || mount.previewUniformScale || 1);
    if(id==='verdant-warden')world.scene.object3D.attach(effect.scene);
    if(id==='nebula-manta'){
      const contact=plan.effectIds[1], row=data.abilityEffects.find(a=>a.id===contact);
      const target=planets.filter(p=>p.mesh && !p.passed).sort((a,b)=>b.position.z-a.position.z)[0];
      if(target && row){
        const marker=await authoredModel(postBase,row.glb);
        if(owner===ship && flightModel===hull && !survey?.active && target.mesh?.parent){
          world.scene.object3D.add(marker.scene);marker.scene.position.copy(target.position);
          marker.scene.scale.setScalar(target.radius);
          effect.marker=marker.scene;
        }else releaseAssembly(marker.scene);
      }
    }
    if(owner!==ship || flightModel!==hull || survey?.active || !owner.health)return;
    const phases=plan.sequence.map(name=>effect.animations.find(c=>c.name===name)).filter(Boolean);
    if(!phases.length)throw Error(asset.id+' has no matching animation');
    owner.ability={name:asset.id,scene:effect.scene,marker:effect.marker,mixer:new THREE.AnimationMixer(effect.scene),phases,index:-1,left:0};
    if(id==='rift-lance')owner.slipstreamCharge=0;
    owner.abilityCooldown=2*phases.reduce((n,c)=>n+c.duration,0);
    effect=null;
  }catch(e){console.warn('Ship ability unavailable',e);}
  finally{if(effect){releaseAssembly(effect.marker);releaseAssembly(effect.scene);}owner.abilityBusy=false;}
}
function stopFleetAbility(owner){
  const ability=owner?.ability;
  if(!ability)return;
  ability.mixer.stopAllAction();
  releaseAssembly(ability.marker);releaseAssembly(ability.scene);
  owner.ability=null;
}
function tickFleetAbility(owner,dt){
  if(!owner)return;
  owner.abilityCooldown=Math.max(0,(owner.abilityCooldown || 0)-dt);
  const a=owner.ability;
  if(!a)return;
  if(survey?.active || !owner.health){stopFleetAbility(owner);return;}
  if(a.left<=0){
    a.index++;
    if(a.index>=a.phases.length){stopFleetAbility(owner);return;}
    const clip=a.phases[a.index];
    a.mixer.stopAllAction();
    const action=a.mixer.clipAction(clip);
    action.setLoop(THREE.LoopOnce,1);action.clampWhenFinished=true;action.play();
    a.left=clip.duration;
  }
  a.left-=dt;a.mixer.update(dt);
}
function fleetPhase(owner,name,phases){
  const a=owner?.ability;
  return a?.name===name && phases.includes(a.phases[a.index]?.name);
}
// Extend an approved floor plan at unused walkable sockets. Only straight, level
// hall-and-link assemblies are candidates. Core vault and terminal routes stay intact.
function expandOutpost(plan, models, seed){
  const layout=structuredClone(plan), byId=new Map(models.map(row=>[row.id,row]));
  const hall=models.find(m=>m.factionId===plan.factionId && m.role==='hall');
  const link=layout.instances.find(i=>i.assetId.endsWith('arch_link'));
  if(!hall || !link)return layout;
  const connector=byId.get(link.assetId);
  const transform=(point,position,yaw)=>new THREE.Vector3(...point)
    .applyAxisAngle(new THREE.Vector3(0,1,0),yaw).add(new THREE.Vector3(...position));
  function bounds(row){
    const box=byId.get(row.assetId).boundsM;
    const points=[];
    for(const x of [box.min[0],box.max[0]])for(const z of [box.min[2],box.max[2]])
      points.push(transform([x,0,z],row.translation,row.yawRadians));
    return new THREE.Box2().setFromPoints(points.map(p=>new THREE.Vector2(p.x,p.z)));
  }
  const occupied=layout.instances.map(i=>({id:i.id,box:bounds(i)}));
  const candidates=[];
  for(const host of layout.instances){
    const model=byId.get(host.assetId);
    if(!['yard','hall'].includes(model.role))continue;
    for(const [name,socket] of Object.entries(model.sockets)){
      if(!socket.roles.includes('player floor'))continue;
      if(layout.connections.some(c=>[c.a,c.b].some(e=>e.instanceId===host.id && e.socket===name)))continue;
      candidates.push({host,name,socket,order:SurveyGeography.hash(seed+'/'+host.id+'/'+name)});
    }
  }
  let count=0;
  for(const {host,name,socket} of candidates.sort((a,b)=>a.order-b.order)){
    const yaw=host.yawRadians+socket.yawRadians;
    const portal=transform(socket.position,host.translation,host.yawRadians);
    const linkOrigin=portal.clone().sub(transform(connector.sockets.sock_front.position,[0,0,0],yaw));
    const end=transform(connector.sockets.sock_back.position,linkOrigin.toArray(),yaw);
    const roomOrigin=end.clone().sub(transform(hall.sockets.sock_front.position,[0,0,0],yaw));
    const additions=[[connector,linkOrigin],[hall,roomOrigin]].map(([model,p],i)=>({
      id:'annex_'+count+'_'+i,assetId:model.id,translation:p.toArray(),yawRadians:yaw}));
    const boxes=additions.map(bounds);
    if(boxes.some((box,i)=>occupied.some(b=>(i!==0 || b.id!==host.id) && b.box.intersectsBox(box))))continue;
    layout.instances.push(...additions);
    layout.connections.push({a:{instanceId:host.id,socket:name},b:{instanceId:additions[0].id,socket:'sock_front'},positionM:portal.toArray()},
      {a:{instanceId:additions[0].id,socket:'sock_back'},b:{instanceId:additions[1].id,socket:'sock_front'},positionM:end.toArray()});
    layout.routes.push({id:'annex_route_'+count,purpose:'structural branch',points:[host.translation,portal.toArray(),end.toArray(),roomOrigin.toArray()]});
    layout.spawnAnchors.push({role:'patrol',pointM:roomOrigin.toArray(),instanceId:additions[1].id});
    boxes.forEach((box,i)=>{
      occupied.push({id:additions[i].id,box});
      for(const [j,axis] of ['x','y'].entries()){
        layout.boundsXZ[0][j]=Math.min(layout.boundsXZ[0][j],box.min[axis]);
        layout.boundsXZ[1][j]=Math.max(layout.boundsXZ[1][j],box.max[axis]);
      }
    });
    if(++count>=1+seed%3)break;
  }
  if(count && ['large','fortress'].includes(plan.size)){
    const annex=layout.instances.find(i=>i.id==='annex_0_1');
    const socket=hall.sockets.sock_external_trim;
    if(socket){
      const point=transform(socket.position,annex.translation,annex.yawRadians);
      layout.securityPlacements.push({assetId:'security-shield-generator',role:'defense field',onInstance:annex.id,
        positionM:point.toArray(),yawRadians:annex.yawRadians});
    }
  }
  return layout;
}
