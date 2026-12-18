// Fade only the individual actor. Materials can be shared by multiple GLB
// instances, and the wildlife loader owns disposal of per-actor paints.
function fadeCreature(model,amount){
  if(!model.fadeMaterials){
    const owned=model.fadeMaterials=new Map();
    function isolate(source){
      if(!owned.has(source)){
        const copy=source.clone();
        copy.onBeforeCompile=source.onBeforeCompile;
        copy.customProgramCacheKey=source.customProgramCacheKey;
        owned.set(source,copy);
        model.paints.set(copy,copy);
      }
      return owned.get(source);
    }
    model.scene.traverse(o=>{
      if(o.isMesh)o.material=Array.isArray(o.material)?o.material.map(isolate):isolate(o.material);
    });
  }
  if(amount===model.fadeAmount)return;
  model.fadeAmount=amount;
  model.scene.visible=amount>0;
  for(const [base,m] of model.fadeMaterials){
    const transparent=base.transparent || amount<1;
    if(m.transparent!==transparent){m.transparent=transparent;m.needsUpdate=true;}
    m.opacity=base.opacity*amount;
    m.depthWrite=amount<1?false:base.depthWrite;
  }
}

// One visitor takes the orbital encounter slot. Its pose is relative to the
// moving flight lane, so boosting does not shorten the dodge warning.
class LeviathanEncounter {
  constructor(flight,hostile,cycle){
    this.flight=flight;
    this.hostile=hostile;
    this.cycle=cycle;
    this.time=0;
    this.aim=new THREE.Vector3();
  }
  async spawn(){
    const table=await universeTable('cosmic-leviathans');
    if(this.closed)return;
    const pool=table.authoredGroups.leviathans.assets.filter(a=>(a.behaviorClass==='hostile')===this.hostile);
    const index=Math.floor(wildlifeDraw(encounterSeed,this.hostile?'hunters':'visitors')*pool.length);
    const a=this.asset=pool[(index+this.cycle)%pool.length];
    const model=await gearModel({id:a.id,glb:new URL(a.glb,universeBase).href});
    if(this.closed){removeWildlifeModel(model);return;}
    this.model=model;
    this.root=new THREE.Group();
    this.root.visible=false;
    this.root.add(model.scene);
    const scale= (this.hostile?35:50)/Math.max(...a.dimensionsMeters);
    this.root.scale.setScalar(scale);
    // Keep the mouth at the steering point, with the long tail above the course.
    if(this.hostile){
      model.scene.position.fromArray(a.anchors.SOCKET_attack_origin.bindPosition).negate();
      this.root.rotation.set(.48,Math.PI,0);
    }else this.root.rotation.y=-1.16;
    world.scene.object3D.add(this.root);
    this.aim.copy(ship.position);
    this.play(a.id==='nebula-ray'?'Soar':'Travel',true);
  }
  play(name,loop=false,duration){
    const length=gearClip(this.model,name,loop);
    this.model.mixer.timeScale=duration && length ? length/duration : 1;
  }
  tick(dt){
    if(!this.model || this.closed)return;
    const t=this.time+=dt,p=ship.position,pos=this.root.position;
    const ease=THREE.MathUtils.smoothstep;
    this.root.visible=true;
    const end=this.hostile?8:11;
    const entry=1-ease(t,0,1.85);
    const departure=ease(t,end-2.6,end);
    const horizon=1-ease(ship.distance-this.flight.encounterDistance,14,43);
    fadeCreature(this.model,ease(t,0,1.25)*(1-ease(t,end-1.65,end))*horizon);
    if(!this.hostile){
      pos.set(launchPosition.x-68+12*t-90*entry+100*departure,
        launchPosition.y+34+4*Math.sin(t)+44*departure,p.z-88+5*t-65*entry+86*departure);
    }else{
      if(t<3.2){
        this.aim.lerp(p,1-Math.exp(-3*dt));
        if(t>=1.4 && !this.warned){
          this.warned=true;
          this.play('Threat',false,1.8);
          notifySurvey(this.asset.displayName+' tracking you • Wait for the charge');
        }
      }else if(!this.locked){
        this.locked=true;
        this.play(this.asset.id==='iron-maw'?'Charge':'Lunge',false,2);
        notifySurvey('Charge locked • Dodge sideways now!');
      }
      const approach=ease(t,0,3.2),strike=ease(t,3.2,5.2),exit=ease(t,5.2,8);
      pos.set(this.aim.x-38*(1-approach)-128*exit-62*entry,
        this.aim.y+32-20*approach-12*strike+84*exit+35*entry,p.z-92+55*approach+33*strike-58*exit-112*entry);
      this.root.rotation.y=Math.PI+.95*entry+1.65*exit;
      if(t>=5.2 && !this.resolved){
        this.resolved=true;
        this.play('Retreat',false,2.8);
        // Only the locked bite lane at the instant of contact can hit.
        if(horizon>.8 && Math.hypot(this.aim.x-p.x,this.aim.y-p.y)<2.3)damageRushShip();
      }
    }
    this.model.mixer.update(dt);
    if(!this.seen && t>.8){
      this.seen=true;
      recordLeviathan(this.asset.id).catch(console.warn);
      if(!this.hostile)notifySurvey(this.asset.displayName+' overhead');
    }
    if(t>end || !horizon)this.close();
  }
  close(){
    this.closed=true;
    this.root?.removeFromParent();
    removeWildlifeModel(this.model);
    this.model=null;
  }
}
