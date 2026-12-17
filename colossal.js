// One opt-in actor per survey. Never borrow a different species' rig or motion.
class ColossalEncounter{
  constructor(flight,spec){
    this.flight=flight;this.spec=spec;this.age=0;this.retry=0;
    this.group=new THREE.Group();
    this.species={seed:'colossal/'+flight.globe.theme.id,giant:flight.globe.theme.id};
    this.rig={displayName:spec.name,family:spec.family,ecologicalRole:spec.behavior,generation:{sizeCategory:'colossal'}};
    this.habitat=spec.habitat;
  }
  surface(n){
    const f=this.flight,s=this.spec,g=f.globe;
    if(f.outpost.site && n.distanceTo(f.outpost.site.normal)*g.radius<f.outpost.site.radius+s.radius)return null;
    const h=f.terrain.ground(n),water=g.sample(n).water;
    if(s.medium==='air')return Math.max(h,water)+s.altitude;
    if(s.medium==='water')return water-h>s.depth+s.radius?water-s.depth:null;
    if(water>h)return null;
    const north=SurveyGeography.northAt(n),east=north.clone().cross(n);
    // Reject steep terrain across the whole footprint. Keep the spine aligned to gravity.
    for(const dir of [north,east])for(const side of [-1,1]){
      const p=n.clone().addScaledVector(dir,side*s.radius/g.radius).normalize();
      if(Math.abs(f.terrain.ground(p)-h)>s.maxStep)return null;
    }
    return h;
  }
  async spawn(){
    const f=this.flight,s=this.spec;
    this.retry=this.age+6;
    const axis=SurveyGeography.northAt(f.normal);
    for(let i=0;i<12;i++){
      const dir=axis.clone().applyAxisAngle(f.normal,i*Math.PI/6);
      const n=f.normal.clone().addScaledVector(dir,(70+s.radius)/f.globe.radius).normalize();
      if(this.surface(n)==null)continue;
      this.normal=n;this.forward=dir.cross(n).normalize();break;
    }
    if(!this.normal)return;
    this.loading=true;
    try{
      const model=await gearModel({id:this.species.seed,glb:new URL(s.url,document.baseURI).href});
      if(this.closed){removeWildlifeModel(model);return;}
      this.model=model;model.scene.scale.setScalar(s.scale);
      model.scene.position.fromArray(s.position||[0,0,0]);model.scene.rotation.y=s.yaw||0;
      this.group.add(model.scene);f.root.add(this.group);
      gearClip(model,s.clip,true);
    }catch(e){console.warn('Colossal model unavailable',e);this.retry=Infinity;}
    finally{this.loading=false;}
  }
  update(dt){
    this.age+=dt;
    if(!this.model){if(!this.loading && this.age>=this.retry)this.spawn();return;}
    const f=this.flight,g=f.globe,s=this.spec;
    const distance=f.normal.distanceTo(this.normal)*g.radius;
    if(distance>260){this.clear();this.normal=null;this.retry=this.age+5;return;}
    s.steer?.(this,dt);
    const next=this.normal.clone().addScaledVector(this.forward,dt*s.speed/g.radius).normalize();
    const height=this.surface(next);
    if(height==null || next.distanceTo(f.normal)*g.radius<s.radius+1){
      this.forward.applyAxisAngle(this.normal,dt*1.3);
    }else{
      this.normal=next;this.forward.projectOnPlane(next).normalize();
      this.height=THREE.MathUtils.damp(this.height??height,height,7,dt);
    }
    this.group.position.copy(this.normal).multiplyScalar(g.radius+(this.height??this.surface(this.normal)));
    this.group.quaternion.copy(SurveyGeography.frame(this.normal,this.forward));
    this.model.mixer.update(dt);
    s.placeFeet?.(this,dt);
    if(distance<s.radius+45)recordAnimal(this,g);
  }
  blocks(from,to,h){
    if(!this.model || Math.abs(h-this.height)>this.spec.radius+2)return false;
    const d=to.distanceTo(this.normal);
    return d*this.flight.globe.radius<this.spec.radius+.5 && d<from.distanceTo(this.normal);
  }
  clear(){
    removeWildlifeModel(this.model);this.model=null;this.group.removeFromParent();this.height=null;
  }
}
