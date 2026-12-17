// Combat positions use planet-local metres. The survey rotates the planet beneath the camera.
class GroundCombat {
  constructor(flight){
    this.flight=flight;this.root=flight.root;this.time=0;this.nextAttack=0;
    this.incoming=[];this.hands={};this.effects=[];this.shots=[];this.active=true;this.energy=1;this.spark=0;
    this.guardFeedback=new GuardFeedback(this.root);
  }
  point(node){return this.root.worldToLocal(node.getWorldPosition(new THREE.Vector3()));}
  aim(node){
    const origin=this.point(node);
    return this.root.worldToLocal(node.localToWorld(new THREE.Vector3(0,0,1))).sub(origin).normalize();
  }
  async mount(side,id,vr){
    if(side==='right'){this.swing=null;this.charge=null;}
    else {this.block=false;this.shieldPhase=null;}
    const previous=this.hands[side];if(previous?.model)this.releaseHand(previous);
    const hand={id,vr};this.hands[side]=hand;
    if(!id)return;
    try{
      const data=await loadGear(),item=data.items.find(i=>i.id===id);
      if(!item || gearSlot(item)!==side)return;
      const model=await gearModel(item);
      if(!this.active || this.hands[side]!==hand){removeWildlifeModel(model);return;}
      const grip=model.scene.getObjectByName('grip_'+side);
      if(!grip){removeWildlifeModel(model);throw Error('Missing grip for '+id);}
      const mount=new THREE.Group();
      grip.updateWorldMatrix(true,false);
      model.scene.applyMatrix4(grip.matrixWorld.clone().invert());
      mount.rotation.y=Math.PI;
      if(!vr)mount.position.set(side==='right'?.25:-.27,-.28,-.48);
      const parent=vr?world.camera[side+'Hand'].object3D:world.camera.cameraEl.object3D;
      mount.add(model.scene);parent.add(mount);
      Object.assign(hand,{model,item,mount});gearClip(model,'Idle',true);
    }catch(error){console.warn('Ground equipment unavailable',error);}
  }
  releaseHand(h){h.mount.removeFromParent();removeWildlifeModel(h.model);}
  node(h,name){return h.model.scene.getObjectByName(name);}
  targets(){return [...this.flight.outpost.guards,...this.flight.wildlife.animals.values()].filter(a=>a.model && /predator|hostile|guardian|mechanical protector/i.test(a.rig.ecologicalRole) && !/peaceful/i.test(a.rig.ecologicalRole));}
  hit(actor,damage,point=actor.group.position){
    if(actor.defeated)return;
    if(actor.soldier){
      const post=this.flight.outpost;
      post.raiseAlarm();
      if(post.fieldBlocks(actor)){this.guardFeedback.hit(actor,point,true);return;}
      if(actor.role==='shield_guard' && post.alerted && actor.shieldReady!==false){
        post.playGuard(actor,'ShieldBlock');
        this.guardFeedback.hit(actor,point,true);
        actor.shieldReady=false;
        return;
      }
      actor.groundHP=Math.max(0,(actor.groundHP ?? GUARD_HITS)-1);
      this.guardFeedback.hit(actor,point);
      if(actor.groundHP>0){post.playGuard(actor,'HitReaction');return;}
      actor.defeated=true;
      recordEnemyDefeat();
      post.defeatGuard(actor);
      notifySurvey('Guard defeated · '+post.guards.length+' remaining');
      return;
    }
    actor.hitUntil=this.flight.wildlife.time+.32;
    actor.groundHP=(actor.groundHP??(3+Math.ceil(actor.clearance)))-damage;
    if(actor.groundHP<=0){
      actor.defeated=true;recordEnemyDefeat();
      this.flight.wildlife.defeated??=new Set();this.flight.wildlife.defeated.add(actor.key);
      this.flight.wildlife.remove(actor);
      notifySurvey((actor.rig.displayName || 'Hostile wildlife')+' defeated');
    }
  }
  push(actor,direction,meters){
    if(actor.soldier || actor.rig?.generation?.encounter==='landmark')return;
    const n=actor.normal.clone().addScaledVector(direction,meters/((1+actor.clearance)*this.flight.globe.radius)).normalize();
    if(this.flight.wildlife.fitsSite(actor.rig,n,actor.scale))actor.normal.copy(n);
  }
  async effect(id,position,life=.6,follow=null,endpoint=null){
    let data=gearData;
    if(!data){
      try{data=await loadGear();}catch(error){console.warn('Equipment effects unavailable',error);return;}
    }
    if(!this.active)return;
    const row=data.effects.find(e=>e.id===id);if(!row || this.effects.length>=30)return;
    const effect={life,position:position.clone(),follow,endpoint};this.effects.push(effect);
    try{
      const model=await gearModel(row);
      if(!this.active || !this.effects.includes(effect)){removeWildlifeModel(model);return;}
      effect.model=model;this.root.add(model.scene);model.scene.position.copy(effect.position);
      gearClip(model,model.clips[0]?.name,true);
    }catch(error){console.warn('Ground effect unavailable',id,error);}
  }
  strike(h,actor,charged,point){
    this.flight.combatUsed=true;
    const id=h.id;
    if(id==='thornweaver-blade' && charged){
      if(actor.rig.generation?.encounter!=='landmark')actor.slowUntil=this.flight.wildlife.time+3/(1+actor.clearance*.3);
      this.effect('fx-thorn-vine-span',point,.55,this.node(h,'blade_end'),actor.group);
      this.effect('fx-thorn-snare',point,1,actor.group);gearClip(h.model,'VineRelease');
    }
    if(id==='stormglass-saber' && ++this.spark>=3){
      this.spark=0;gearClip(h.model,'Discharge');
      const other=this.targets().find(a=>a!==actor && (!a.soldier || !this.swing?.hits.has(a.key)) && a.group.position.distanceTo(point)<6);
      if(other){
        if(!(other.staticReady>this.flight.wildlife.time)){
          other.slowUntil=this.flight.wildlife.time+.45;other.staticReady=this.flight.wildlife.time+3;
        }
        if(other.soldier)this.swing?.hits.add(other.key);
        this.effect('fx-storm-chain-span',point,.35,null,other.group);this.effect('fx-storm-static-crown',other.group.position,.6,other.group);this.hit(other,2);}
    }
    this.effect('fx-'+({'cinder-cleaver':'cinder','thornweaver-blade':'thorn','stormglass-saber':'storm'}[id])+'-contact',point);
    this.hit(actor,id==='cinder-cleaver'?3:2,point);
  }
  startSwing(h,charged){
    if(this.time<this.nextAttack)return;
    this.swing={end:this.time+.25,hits:new Set(),charged};
    this.nextAttack=this.time+({'cinder-cleaver':.85,'thornweaver-blade':.6,'stormglass-saber':.38}[h.id]);
    if(h.id==='stormglass-saber')this.effect('fx-storm-swing-ribbon',this.point(this.node(h,'blade_end')),.25);
  }
  sword(h,dt){
    if(!h.vr)h.mount.rotation.x=this.swing?-.9*Math.sin(Math.PI*(this.swing.end-this.time)/.25):0;
    const a=this.point(this.node(h,'blade_start')),b=this.point(this.node(h,'blade_end'));
    if(h.vr){
      // Measure the tracked hand relative to the rig so walking cannot swing a stationary sword.
      const tip=world.camera.holder.object3D.worldToLocal(this.node(h,'blade_end').getWorldPosition(new THREE.Vector3()));
      const speed=h.trackedTip?tip.distanceTo(h.trackedTip)/Math.max(.001,dt):0;
      if(speed<.65)h.swingReady=true;
      if(h.swingReady && speed>2 && !this.swing){
        this.startSwing(h,this.charge!=null && this.time-this.charge>.5);
        h.swingReady=false;
      }
      h.trackedTip=tip;
    }
    const swing=this.swing;
    if(swing?.charged && h.id==='thornweaver-blade')b.addScaledVector(b.clone().sub(a).normalize(),.8);
    if(swing){
      const motion=Math.max(b.distanceTo(h.tip||b),a.distanceTo(h.base||a));
      const steps=Math.max(1,Math.min(16,Math.ceil(motion/.15)));
      for(let i=1;i<=steps;i++){
        const segment=new THREE.Line3((h.base||a).clone().lerp(a,i/steps),(h.tip||b).clone().lerp(b,i/steps));
        for(const actor of this.targets()){
          if(swing.hits.has(actor.key))continue;
          const point=segment.closestPointToPoint(actor.group.position,true,new THREE.Vector3());
          if(point.distanceTo(actor.group.position)>Math.max(.35,actor.clearance)+.08)continue;
          swing.hits.add(actor.key);this.strike(h,actor,swing.charged,point);
        }
      }
      if(swing.charged && h.id==='cinder-cleaver'){
        const ground=b.clone().normalize(),radius=this.flight.globe.radius+this.flight.floor(ground);
        const descending=!h.vr || b.length()<(h.tip||b).length();
        if(descending && b.length()-radius<(h.vr?1:2.6)){
          ground.multiplyScalar(radius);swing.charged=false;
          this.effect('fx-cinder-molten-impact',ground,1);gearClip(h.model,'MoltenImpact');
          for(const actor of this.targets()){
            if(actor.group.position.distanceTo(ground)>=3 || actor.soldier && swing.hits.has(actor.key))continue;
            if(actor.soldier)swing.hits.add(actor.key);
            this.hit(actor,2);
          }
        }
      }
      if(this.time>=swing.end)this.swing=null;
    }
    h.base=a;h.tip=b;
  }
  trigger(down){
    const h=this.hands.right;if(!h?.model)return;
    if(down){if(this.time>=this.nextAttack && this.charge==null){this.charge=this.time;gearClip(h.model,'Charge');}return;}
    if(this.charge==null)return;
    const charged=this.time-this.charge>.48;this.charge=null;
    if(h.item.category==='sword'){if(!h.vr)this.startSwing(h,charged);return;}
    if(this.time<this.nextAttack)return;
    const muzzle=this.node(h,'muzzle'),pos=this.point(muzzle);
    const camera=world.scene.camera;
    const dir=h.vr ? this.aim(muzzle) : this.root.worldToLocal(camera.getWorldPosition(new THREE.Vector3())
      .addScaledVector(camera.getWorldDirection(new THREE.Vector3()),12)).sub(pos).normalize();
    const kind=h.id.split('-')[0].replace('sporelight','spore').replace('tideburst','tide');
    const shot={pos,dir,kind,charged,life:1.8};this.shots.push(shot);
    this.flight.combatUsed=true;
    this.effect('fx-'+kind+'-bolt',pos,shot.life,shot);
    if(kind!=='tide')this.effect(kind==='xeno'?'fx-xeno-fold':'fx-spore-muzzle',pos,.3);
    this.nextAttack=this.time+(kind==='tide'?.75:.36);gearClip(h.model,'Fire');
  }
  projectiles(dt){
    for(const shot of this.shots){
      const {pos,dir,kind,charged}=shot,from=pos.clone();
      pos.addScaledVector(dir,dt*22);shot.life-=dt;
      const line=new THREE.Line3(from,pos);
      let target=null,best=Infinity;
      for(const a of this.targets()){
        const t=line.closestPointToPointParameter(a.group.position,true);
        if(t<best && line.at(t,new THREE.Vector3()).distanceTo(a.group.position)<Math.max(.35,a.clearance)){best=t;target=a;}
      }
      if(target)line.at(best,pos);
      if(this.flight.outpost.wallBetween(from,pos)){shot.life=0;continue;}
      if(!target && pos.length()>this.flight.globe.radius+this.flight.floor(pos.clone().normalize()))continue;
      this.effect('fx-'+kind+'-impact',pos);shot.life=0;
      if(kind==='tide'){
        if(charged)this.effect('fx-tide-wide-splash',pos,1);
        for(const a of this.targets())if(a.group.position.distanceTo(pos)<(charged?4:2) && !this.flight.outpost.wallBetween(pos,a.group.position)){
          this.push(a,dir,2);this.hit(a,2);
        }
      }else if(target){
        if(kind==='xeno'){this.effect('fx-xeno-afterimage',pos);this.push(target,dir,charged?5:3);}
        else {this.effect('fx-spore-mark',pos,2,target.group);target.slowUntil=this.flight.wildlife.time+.6;}
        this.hit(target,charged?3:2,pos);
      }
    }
    this.shots=this.shots.filter(s=>s.life>0);
  }
  guard(down){
    const h=this.hands.left;if(!h?.model || this.block===down || this.recover>this.time)return;
    this.block=down;this.raised=this.time;
    if(!h.vr)h.mount.position.set(down?-.08:-.27,down?-.08:-.28,-.48);
    const taffy=h.id==='taffy-bulwark';
    this.shieldPhase=down && taffy?'BarrierHold':'Idle';
    this.phaseAt=this.time+gearClip(h.model,taffy?(down?'Expand':'Collapse'):(down?'Activate':'Recharge'));
  }
  fireOutpostBolt(pos,target,kind){
    const bolt={pos,dir:target.clone().sub(pos).normalize(),kind,life:4,outpost:true};
    this.incoming.push(bolt);this.effect('fx-'+kind+'-bolt',pos,4,bolt);
  }
  guardianBolts(dt){
    const eye=this.point(world.scene.camera);
    const post=this.flight.outpost;
    post.securityTick(this,eye,dt);
    for(const actor of this.targets()){
      if(!/guardian|mechanical protector/i.test(actor.rig.ecologicalRole) || actor.fireAt>this.time || actor.soldier && actor.hitRecovery>0)continue;
      const pos=actor.muzzle?this.point(actor.muzzle):actor.group.position.clone().addScaledVector(actor.normal,Math.min(actor.clearance,1.5));
      const delta=eye.clone().sub(pos),range=delta.length();
      if(actor.soldier){
        if(range>15 || post.wallBetween(pos,eye))continue;
        if(!actor.muzzle){
          if(actor.role==='technician' && post.alerted && !post.unlocked && range>3){
            post.playGuard(actor,'OperateDefense');actor.fireAt=this.time+6;
            for(const d of post.devices)d.cooldown=Math.min(d.cooldown,this.time+1);
          }else if(range<2.2){
            post.playGuard(actor,actor.attackClip || 'Alert');actor.fireAt=this.time+2;
            this.receiveAttack(actor);
          }
          continue;
        }
        if(range<1)continue;
        actor.fireAt=this.time+(actor.role==='elite_commander'?2:4);
        post.playGuard(actor,actor.attackClip);
        const kind=actor.weapon==='sporelight-carbine'?'spore':actor.weapon==='tideburst-cannon'?'tide':'xeno';
        this.fireOutpostBolt(pos,eye,kind);continue;
      }
      if(range<2 || range>10 || actor.normal.distanceTo(actor.home)*this.flight.globe.radius>14)continue;
      actor.fireAt=this.time+4;
      const kind=actor.weapon==='sporelight-carbine'?'spore':actor.weapon==='tideburst-cannon'?'tide':'xeno';
      const bolt={pos,dir:delta.normalize(),kind,life:2};this.incoming.push(bolt);
      this.effect('fx-'+kind+'-bolt',pos,2,bolt);
    }
    for(const bolt of this.incoming){
      const from=bolt.pos.clone();
      bolt.pos.addScaledVector(bolt.dir,dt*7);bolt.life-=dt;
      if(bolt.outpost && post.wallBetween(from,bolt.pos)){bolt.life=0;continue;}
      const guard=this.shieldHit(from,bolt.pos);
      if(guard){
        const perfect=this.blockEffect(guard);
        if(perfect){
          const reflected={pos:guard.hit.clone(),dir:bolt.dir.clone().reflect(guard.normal),kind:'xeno',charged:false,life:1.5};
          this.shots.push(reflected);this.effect('fx-xeno-bolt',reflected.pos,1.5,reflected);
        }
        bolt.life=0;continue;
      }
      if(new THREE.Line3(from,bolt.pos).closestPointToPoint(eye,true,new THREE.Vector3()).distanceTo(eye)<.24){
        this.takeHit();bolt.life=0;
      }else if(bolt.pos.length()<this.flight.globe.radius+this.flight.floor(bolt.pos.clone().normalize()))bolt.life=0;
    }
    this.incoming=this.incoming.filter(b=>b.life>0);
  }
  receiveAttack(actor){
    const guard=this.shieldHit(actor.group.position,this.point(world.scene.camera));
    if(guard){this.blockEffect(guard);return;}
    this.takeHit();
  }
  takeHit(){
    if(this.flight.mode!=='walk' || !ship.health || this.hurtUntil>this.time)return;
    this.hurtUntil=this.time+1.25;
    this.flight.playerHealth--;
    if(this.flight.playerHealth<=0){
      this.flight.board(true);
      notifySurvey('Suit health depleted. Recovered aboard your ship.');
    }
  }
  shieldHit(from,to){
    const h=this.hands.left;if(!this.block || !h?.model)return false;
    const center=this.point(this.node(h,'shield_center')),normal=this.point(this.node(h,'shield_normal')).sub(center).normalize();
    const line=new THREE.Line3(from,to);
    if(normal.dot(from.clone().sub(center))<=0)return false;
    const hit=new THREE.Plane().setFromNormalAndCoplanarPoint(normal,center).intersectLine(line,new THREE.Vector3());
    if(!hit || hit.distanceTo(center)>(h.id==='taffy-bulwark'?.52:.35))return false;
    return {hit,normal};
  }
  blockEffect({hit,normal}){
    const h=this.hands.left;
    if(h.id==='reefguard-buckler'){
      const perfect=this.time-this.raised<.35;
      gearClip(h.model,perfect?'PerfectDeflection':'Impact');this.effect(perfect?'fx-reef-perfect':'fx-reef-impact',hit);
      if(perfect)this.effect('fx-reef-deflect-span',hit,.25);
      this.shieldPhase='Recharge';this.phaseAt=this.time+.4;
      return perfect;
    }else this.energy=Math.max(0,this.energy-.2);
    return false;
  }
  tick(dt){
    this.time+=dt;
    const vr=world.scene.is('vr-mode');
    for(const side of ['left','right']){
      const id=progress.groundSlots?.[side],h=this.hands[side];
      if(h?.id!==id || h?.vr!==vr){this.mount(side,id,vr);continue;}
      h?.model?.mixer.update(dt);
    }
    const right=this.hands.right,left=this.hands.left;
    if(right?.model && right.item.category==='sword')this.sword(right,dt);
    if(left?.model && this.shieldPhase && this.time>=this.phaseAt){
      const phase=this.shieldPhase;
      const next={Deplete:'CollapseDepleted',CollapseDepleted:'Recharge',Recharge:'Idle'};
      this.shieldPhase=next[phase];
      this.phaseAt=this.time+gearClip(left.model,phase,phase==='Idle'||phase==='BarrierHold');
      if(phase==='Recharge' && left.id==='taffy-bulwark'){this.recover=this.phaseAt;this.energy=1;}
      if(phase==='Recharge' && left.id==='reefguard-buckler'){
        this.effect('fx-reef-recharge',this.point(this.node(left,'shield_center')),.6,this.node(left,'shield_center'));
      }
    }
    if(left?.id==='taffy-bulwark'){
      this.energy=THREE.MathUtils.clamp(this.energy+dt*(this.block?-.22:.12),0,1);
      if(this.block && this.energy===0){
        this.block=false;this.recover=this.time+5;this.shieldPhase='Deplete';this.phaseAt=this.time;
        const center=this.point(this.node(left,'shield_center'));this.effect('fx-taffy-pulse',center);
        for(const a of this.targets())if(a.group.position.distanceTo(center)<3)this.push(a,a.group.position.clone().sub(center).normalize(),3);
      }
    }
    this.guardianBolts(dt);
    if(this.flight.mode!=='walk')return;
    this.projectiles(dt);
    this.guardFeedback.update(dt);
    for(const e of this.effects){
      e.life-=dt;
      if(e.follow?.life<=0 || e.follow?.isObject3D && !e.follow.parent)e.life=0;
      if(e.life<=0){if(e.model)removeWildlifeModel(e.model);continue;}
      if(e.model){
        const mesh=e.model.scene;
        mesh.position.copy(e.follow?.isObject3D?this.point(e.follow):e.follow?.pos || e.position);
        if(e.endpoint?.parent){
          const span=this.point(e.endpoint).sub(mesh.position);
          mesh.scale.z=span.length();
          if(mesh.scale.z>.001)mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0,0,1),span.normalize());
        }
        e.model.mixer.update(dt);
      }
    }
    this.effects=this.effects.filter(e=>e.life>0);
  }
  close(){
    this.active=false;
    this.guardFeedback.close();
    for(const h of Object.values(this.hands))if(h.model)this.releaseHand(h);
    for(const e of this.effects)if(e.model)removeWildlifeModel(e.model);
    this.effects=[];
  }
}
let groundCombat;
function updateGroundCombat(dt){
  const walking=!shipyardOpen && ship?.health>0 && survey?.mode==='walk';
  if(groundCombat && (!walking || survey!==groundCombat.flight)){groundCombat.close();groundCombat=null;}
  if(walking){
    groundCombat??=new GroundCombat(survey);
    groundCombat.tick(dt);
    if(survey.mode!=='walk'){groundCombat.close();groundCombat=null;}
  }
}
function groundInputs(){
  const right=world.camera.rightHand,left=world.camera.leftHand;
  const active=()=>groundCombat?.flight===survey && survey?.mode==='walk' && !gamePaused && !warp && !shipyardOpen ? groundCombat : null;
  const releaseAttack=()=>{
    const combat=active();
    if(combat)combat.trigger(false);
    else if(groundCombat)groundCombat.charge=null;
  };
  right.addEventListener('triggerdown',()=>active()?.trigger(true));
  right.addEventListener('triggerup',releaseAttack);
  left.addEventListener('triggerdown',()=>active()?.guard(true));
  left.addEventListener('triggerup',()=>groundCombat?.guard(false));
  world.scene.canvas.addEventListener('pointerdown',e=>{
    if(world.scene.is('vr-mode'))return;
    if(e.button===0)active()?.trigger(true);
    if(e.button===2)active()?.guard(true);
  });
  window.addEventListener('pointerup',e=>{
    if(e.button===0)releaseAttack();
    if(e.button===2)groundCombat?.guard(false);
  });
  window.addEventListener('blur',()=>{if(groundCombat){groundCombat.charge=null;groundCombat.guard(false);}});
  world.scene.canvas.addEventListener('contextmenu',e=>{if(groundCombat)e.preventDefault();});
  async function cycle(side){
    const combat=active();
    if(!combat)return;
    const data=await loadGear(),owned=data.items.filter(i=>gearSlot(i)===side && progress.groundOwned?.[i.id]);
    if(active()!==combat || !owned.length)return;
    const index=owned.findIndex(i=>i.id===progress.groundSlots?.[side]);
    const item=owned[(index+1)%owned.length];
    await changeProgress(s=>{if(!s.groundOwned?.[item.id])return false;s.groundSlots??={};s.groundSlots[side]=item.id;});
    notifySurvey(item.name);
  }
  right.addEventListener('gripdown',()=>cycle('right'));left.addEventListener('gripdown',()=>cycle('left'));
  window.addEventListener('keydown',e=>{
    if(e.code==='Space'){
      const combat=active();
      if(!combat || world.scene.is('vr-mode') || e.target?.closest?.('button,input,select,textarea,summary,[contenteditable]'))return;
      e.preventDefault();
      if(!e.repeat && combat.charge==null){combat.trigger(true);combat.trigger(false);}
      return;
    }
    if(!e.repeat && (e.code==='Digit1'||e.code==='Digit2'))cycle(e.code==='Digit1'?'right':'left');
  });
}
