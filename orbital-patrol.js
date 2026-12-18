// Only a layout ID and flight assignment survive between visits.
let patrol=null;
async function orbitalOwner(post){
  const key=post.key;
  if(progress.orbitOwners?.[key])return progress.orbitOwners[key];
  const [art,loot,soldiers]=await readOutposts();
  const plan=post.chooseLayout(art);
  if(!plan || post.flight.closed)return;
  const index=soldiers.factionRecords.findIndex(f=>f.factionId===plan.factionId);
  const faction=soldiers.factionRecords[index];
  if(!faction)return;
  const choices=loot.blueprints.filter(b=>b.shipId!=='celestial-sovereign');
  const hull=choices.find(b=>b.suggestedFactions.includes(faction.soldierFactionId)) || choices[index%choices.length];
  const owner={faction:plan.factionId,hull:hull.shipId,color:faction.materialPaletteSRGB.Anatomy_Crest,
    speed:13+index%5,reload:1.45+.23*(index%4),base:plan.id};
  return changeProgress(s=>{
    s.outpostLayouts??={};s.orbitOwners??={};
    if(s.outpostLayouts[key] && s.outpostLayouts[key]!==plan.id)return false;
    s.outpostLayouts[key]=plan.id;
    return s.orbitOwners[key]??=owner;
  });
}
class OrbitalPatrol{
  constructor(f){
    this.flight=f;this.hp=3;this.phase='loading';this.rounds=[];this.velocity=new THREE.Vector3();
    this.cool=0;this.reload=1.4;this.time=0;
  }
  async spawn(){
    const owner=this.owner=await orbitalOwner(this.flight.outpost);
    if(!owner || this.closed)return;
    const hull=fleetList.find(s=>s.id===owner.hull && s.id!=='celestial-sovereign');
    if(!hull)return;
    const {scene}=await authoredModel(fleetBase,hull.glb);
    if(this.closed){releaseAssembly(scene);return;}
    const box=new THREE.Box3().setFromObject(scene);
    scene.position.sub(box.getCenter(new THREE.Vector3()));
    scene.traverse(o=>{
      if(o.isMesh)for(const m of [].concat(o.material))m.color?.lerp(new THREE.Color(owner.color),.38);
    });
    this.root=new THREE.Group();this.root.add(scene);
    const size=box.getSize(new THREE.Vector3());
    this.root.scale.setScalar(5/Math.max(size.x,size.y,size.z));
    this.root.position.copy(this.flight.orbitPosition).add(new THREE.Vector3(-24,-5,0));
    world.scene.object3D.add(this.root);this.phase='patrol';
  }
  fire(){
    if(!this.root || this.cool>0 || this.closed || !this.hp || this.flight.active || gamePaused || warp || chaseActive)return;
    const p=ship.position,t=this.root.position;
    if(t.z>p.z || p.z-t.z>80)return;
    const aim=t.clone().addScaledVector(this.velocity,t.distanceTo(p)/BOLT_SPEED);
    this.rounds.push(new Bolt(p.x,p.y-.2,p.z-1,aim.x,aim.y,aim.z));
    this.cool=.24;gameAudio?.shoot();
  }
  hit(){
    if(!this.hp)return;
    this.hp--;
    this.phase=this.hp<=1?'retreat':'pursuit';
    if(!this.hp){releaseAssembly(this.root);this.root=null;notifySurvey('Patrol destroyed');}
    else notifySurvey('Patrol • '+this.hp+' hull');
  }
  tick(dt){
    this.cool-=dt;this.time+=dt;
    const p=ship.position;
    if(this.root){
      const t=this.root.position,d=t.distanceTo(p),goal=this.flight.orbitPosition.clone();
      if(this.phase==='patrol' && d<57){
        this.phase='pursuit';notifySurvey(this.owner.faction.replaceAll('_',' ')+' • Space / trigger to fire');
      }
      if(this.phase==='patrol')goal.add(new THREE.Vector3(-24*Math.cos(this.time*.2),-5,24*Math.sin(this.time*.2)));
      else if(this.phase==='retreat')goal.add(new THREE.Vector3(0,25,-40));
      else{
        goal.copy(p);goal.z-=14;goal.x+=Math.sin(this.time*1.2)*4;
        this.reload-=dt;
        if(this.reload<=0 && d<36){
          const shot=new PirateShot({getX:()=>t.x,getY:()=>t.y,getZ:()=>t.z});
          shot.hostile=true;this.rounds.push(shot);this.reload=this.owner.reload*1.75;
        }
      }
      // Scale saved faction stats at runtime so existing saves get the same balance.
      const pursuing=this.phase==='pursuit';
      const speed=this.owner.speed*(pursuing ? .8 : 1);
      const response=pursuing ? 2.2 : 4;
      const desired=goal.sub(t).clampLength(0,speed);
      this.velocity.lerp(desired,1-Math.exp(-response*dt));
      t.addScaledVector(this.velocity,dt);
      this.root.lookAt(t.clone().add(this.velocity));
      if(keyIsDown(32))this.fire();
    }
    for(let i=this.rounds.length-1;i>=0;i--){
      const b=this.rounds[i];
      for(let j=0;j<4&&!b.isGone();j++){
        b.move(dt/4);
        if(b.hostile){
          b.shape.setColor(...this.tint());
          if(b.hitsShip()){damageRushShip();b.life=0;}
        }else if(this.root && this.root.position.distanceTo(new THREE.Vector3(b.getX(),b.getY(),b.getZ()))<2.25){
          this.hit();b.life=0;
        }
      }
      if(b.isGone()){b.shape.remove();this.rounds.splice(i,1);} // Jack: shots are LaserShapes now, not aframep5 boxes
    }
  }
  tint(){
    return this.rgb??=new THREE.Color(this.owner.color).convertLinearToSRGB().toArray().map(v=>Math.round(v*255));
  }
  close(){
    this.closed=true;releaseAssembly(this.root);
    for(const b of this.rounds)b.shape.remove(); // Jack: LaserShape removes itself
    this.rounds=[];
  }
}
function orbitalTick(dt){
  const ready=!shipyardOpen && ship?.health && survey && !survey.active && !chaseActive && !spaceEvent &&
    Math.abs(ship.distance-survey.encounterDistance)<100;
  if(patrol && (!ready || patrol.flight!==survey)){patrol.close();patrol=null;}
  if(!ready)return;
  if(!patrol && !survey.patrolSent){
    survey.patrolSent=true;patrol=new OrbitalPatrol(survey);patrol.spawn().catch(console.warn);
  }
  patrol?.tick(dt);
}
