const universeBase=new URL('./expanded-universe/',document.baseURI);
const universeTables=new Map();
function universeTable(file){
  if(!universeTables.has(file)){
    const request=fetch(new URL(file+'.json',universeBase)).then(r=>{
      if(!r.ok && r.status!==0)throw Error(file+' '+r.status);
      return r.json();
    }).catch(error=>{universeTables.delete(file);throw error;});
    universeTables.set(file,request);
  }
  return universeTables.get(file);
}

const eventTypes={
  meteors:'event-saffron-meteor-front', gravity:'event-ivory-rim-singularity',
  storm:'event-heliograph-ion-storm', crystals:'event-arclight-mineral-field',
  bloom:'event-empyreal-stellar-bloom', anomaly:'event-ibis-lock-anomaly'
};
const eventCooldown={minimum:470,variation:520};
let spaceEvent=null,nextPhenomenon=0,eventNumber=0,encounterSeed=0;
function resetPhenomena(){
  spaceEvent?.close();spaceEvent=null;eventNumber=0;
  encounterSeed=universeDev?37:crypto.getRandomValues(new Uint32Array(1))[0];
  nextPhenomenon=eventCooldown.minimum+eventCooldown.variation*wildlifeDraw(encounterSeed,'first');
}
function startPhenomenon(kind){
  if(!ship || shipyardOpen || survey?.active || !ship.health || spaceEvent || !Object.hasOwn(eventTypes,kind))return false;
  spaceEvent=new SpaceEvent(kind,++eventNumber);
  return true;
}
function updatePhenomena(dt,allowStart=true){
  if(spaceEvent && (survey?.active || !ship.health || shipyardOpen)){spaceEvent.close();spaceEvent=null;}
  if(survey?.active || !ship.health || shipyardOpen)return;
  if(allowStart && !spaceEvent && ship.distance>=nextPhenomenon){
    const roll=wildlifeDraw(encounterSeed+'/'+eventNumber,'encounter');
    startPhenomenon(Object.keys(eventTypes)[Math.floor(roll*6)]);
  }
  if(spaceEvent && spaceEvent.update(dt)){
    spaceEvent.close();spaceEvent=null;
    nextPhenomenon=ship.distance+eventCooldown.minimum+eventCooldown.variation*wildlifeDraw(encounterSeed,eventNumber);
  }
}
class SpaceEvent{
  constructor(kind,index){
    this.kind=kind;this.seed=encounterSeed+'/'+index+'/'+kind;
    this.root=new THREE.Group();this.mixers=[];this.cores=[];
    this.position=createVector(0,0,0);
    this.force=createVector(0,0,0);
    this.offset=createVector(0,0,0);
    this.step=createVector(0,0,0);
    this.contact=createVector(0,0,0);
    this.decoyPoint=new THREE.Vector3();
    this.resources=new Set();this.templates=new Map();
    this.ready=this.build().catch(error=>{console.warn('Space event unavailable',error);this.failed=true;});
  }
  async model(id,parent,scale){
    const def=this.table.assets.find(a=>a.id===id);
    if(!this.templates.has(id))this.templates.set(id,shipLoader.loadAsync(new URL(def.glb,universeBase).href));
    const asset=await this.templates.get(id);
    asset.scene.traverse(node=>{
      if(!node.isMesh)return;
      this.resources.add(node.geometry);
      for(const mat of [].concat(node.material)){
        this.resources.add(mat);
        for(const v of Object.values(mat))if(v?.isTexture)this.resources.add(v);
      }
    });
    if(this.closed){this.release();return;}
    const object=asset.scene.clone(true);object.scale.setScalar(scale);parent.add(object);
    const mixer=new THREE.AnimationMixer(object);
    for(const clip of asset.animations)if(def.animations.find(a=>a.name===clip.name)?.mode==='repeat')mixer.clipAction(clip).play();
    this.mixers.push(mixer);
    return object;
  }
  async build(){
    this.table=await universeTable('space-events');
    if(this.closed)return;
    const id=eventTypes[this.kind],def=this.table.assets.find(a=>a.id===id);
    this.label=def.displayName;
    if(this.kind==='meteors'){
      const variants=['event-meteor-brass-iron','event-meteor-cinder-glass','event-meteor-pale-pumice'];
      const count=4+Math.floor(wildlifeDraw(this.seed,'density')*4);
      for(let i=0;i<count;i++){
        const group=new THREE.Group(),side=wildlifeDraw(this.seed,i)>.5?1:-1;
        const speed=2+3*wildlifeDraw(i,this.seed);
        const scale=.25+.24*wildlifeDraw(this.seed,'size'+i);
        group.position.set(side*(10+i*.9),8*wildlifeDraw(this.seed,'height'+i)-4,-i*8);
        const velocity=createVector(-side*speed,.4*sin(i),.7);
        group.quaternion.setFromUnitVectors(new THREE.Vector3(0,0,-1),new THREE.Vector3(velocity.x,velocity.y,velocity.z).normalize());
        const core=await this.model(variants[i%3],group,scale);
        if(this.closed)return;
        const socket=core.getObjectByName('EMITTER_WAKE_ROOT') || core;
        await this.model('event-meteor-wake',socket,.8+.3*scale);
        if(this.closed)return;
        this.root.add(group);
        this.cores.push({group,position:createVector(group.position.x,group.position.y,group.position.z),velocity,radius:scale*this.table.assets.find(a=>a.id===variants[i%3]).localColliders[0].radiusMeters});
      }
    }else await this.model(id,this.root,this.kind==='gravity' ? .16 : .42);
    if(this.closed)return;
    this.position.set(launchPosition.x,launchPosition.y,ship.position.z-65);
    if(this.kind!=='meteors')this.position.x+=this.kind==='gravity'?7:10;
    this.root.position.copy(this.position);
    world.scene.object3D.add(this.root);
    if(this.kind==='crystals'){
      this.reward=new Coin(launchPosition.x+3,launchPosition.y,this.position.z);
      coins.push(this.reward);
    }
    notifySurvey(this.label+(this.kind==='meteors'?' · Watch for crossing meteor trails':this.kind==='gravity'?' · Steer away from the core':''));
    this.visible=true;
  }
  pull(){
    this.force.set(0,0,0);
    if(!this.visible || this.kind!=='gravity')return this.force;
    this.offset.set(this.position.x-ship.position.x,this.position.y-ship.position.y,
      this.position.z-ship.position.z);
    const strength=max(0,1-this.offset.mag()/35)**2*STEERING_SPEED*.42;
    return this.force.set(this.offset.x,this.offset.y,0).normalize().mult(strength);
  }
  update(dt){
    if(this.failed)return true;
    if(!this.visible)return false;
    if(!this.seen){this.seen=true;atlasRecord('special',this.kind,{name:this.label,type:this.kind});}
    if(this.reward?.collected && !this.rewardLogged){
      this.rewardLogged=true;
      changeProgress(save=>{
        const entry=save.atlas.special?.[this.kind];
        if(!entry)return false;
        entry.note='Crystal field coin collected';return true;
      }).catch(console.warn);
    }
    this.mixers.forEach(m=>m.update(dt));
    for(const core of this.cores){
      if(fleetPhase(ship,'symbiotic-decoy',['Hover','SporeRelease']) && !core.hit){
        // Read the authored decoy pose once, then steer using p5 vectors.
        ship.ability.scene.getWorldPosition(this.decoyPoint);
        const delta=this.offset.set(this.decoyPoint.x-core.position.x-this.position.x,
          this.decoyPoint.y-core.position.y-this.position.y,this.decoyPoint.z-core.position.z-this.position.z);
        if(delta.mag()<17){
          if(delta.mag()<core.radius+1){core.hit=true;core.group.visible=false;stopFleetAbility(ship);continue;}
          const speed=core.velocity.mag();
          core.velocity.lerp(delta.normalize().mult(speed),Math.min(1,dt*4));
        }
      }
      this.step.set(core.velocity.x,core.velocity.y,core.velocity.z).mult(dt);
      core.position.add(this.step);
      core.group.position.copy(core.position);
      const pos=this.contact.set(core.position.x,core.position.y,core.position.z).add(this.position);
      if(!core.hit && rushDistanceSquared(pos,ship.position)<sq(core.radius+SHIP_RADIUS) && !ship.cooldown){
        core.hit=true;damageRushShip();
      }
    }
    return ship.position.z<this.position.z-(this.kind==='meteors'?68:25);
  }
  release(){for(const resource of this.resources)resource.dispose();this.resources.clear();}
  close(){
    if(this.reward){
      this.reward.remove();const i=coins.indexOf(this.reward);if(i>=0)coins.splice(i,1);
    }
    this.closed=true;this.root.removeFromParent();this.mixers.forEach(m=>m.stopAllAction());this.release();
  }
}
