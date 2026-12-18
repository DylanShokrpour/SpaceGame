// Compose a flight from the planet's own geometry and optional active hazards.
// A pursuit profile specifies the formation's speed, sway and time before diving.
const HUNTERS = {
  16:[4.3, .55, 2.65], 27:[3.7, 1.6, 2.55], 28:[3.2, .25, 2.45],
  30:[4, 1.15, 2.4], 36:[4.7, .5, 2.15], 39:[2.7, .8, 2.85],
  78:[4.4, 1.4, 2.35], 96:[4.6, .3, 2.6]
};

// Each obstacle borrows its own visible part. The corresponding mesh, rather
// than a box spanning the entire formation, determines what the pilot hits.
const LANE_PARTS = {
  4:['gears',/Gearwheel/,2,4.5], 12:['snap',/^BloomHead_/,2,3.4],
  13:['spines',/^Spine_/,5,3.1], 20:['fold',/^Folio_/,3,4.4],
  24:['strike',/^Tongue_strike/,1,7], 25:['fold',/^Canopy_/,2,5],
  26:['fall',/^Monolith_/,5,4.3], 29:['paint',/^Trail_/,6,3.2],
  31:['rise',/^Balloon_/,5,3], 32:['draw',/^Solid_line_/,5,4],
  33:['snap',/^Flipper_/,2,5], 34:['strike',/^Boom_coil_/,2,5.4],
  37:['swing',/^Swinging gondola/,3,3.5], 40:['rise',/^Spring jester/,2,4],
  45:['orbit',/^Belt .*asteroid/,6,2.6], 46:['rise',/^CrownFire_/,4,5.2],
  51:['snap',/^ReefGate_/,2,5.1], 53:['burst',/^ChainBurst_/,5,3.2],
  61:['spines',/^CrystalBouquet_/,3,4.5], 64:['orbit',/^Satellite_/,3,3.1],
  71:['reverse',/^ReturnShuttle_/,3,3], 72:['cross',/^HoloCourier_/,3,3.8],
  76:['rise',/^Growth_cluster_/,3,4], 89:['cross',/^Striped lane blocker/,2,5.6],
  91:['herd',/^HerdOre_/,5,2.3], 92:['snap',/^RetractingLine_/,2,5],
  94:['switch',/^OreFreight_/,4,2.6]
};

// Survey worlds must clear the full track even when a giant drifts toward them.
const RUSH_BOUNDS = { drift: 12, maxRadius: 14.5, maxModelFit: 1.45 };

class EncounterDeck {
  constructor() {
    this.queue=[];
    this.last='';
    this.lastGiant=-Infinity;
  }

  family(id) {
    if(HUNTERS[id])return 'hunt';
    if(BEAMS[id] || [47,90,111,119].includes(id))return 'beam';
    if(FIELDS[id])return 'field';
    if(VOLLEYS[id])return 'volley';
    if([80,82,83,84,85,86,87,88,97,98,99,100].includes(id))return 'reward';
    if(LANE_PARTS[id] || [17,35,77,79,81].includes(id))return 'trap';
    if(id>=101)return 'passage';
    return 'drift';
  }

  pick(choices,distance) {
    if(!this.queue.length){
      const draw=shuffle(['passage','trap','volley','field','beam','reward','drift','hunt','passage','trap']);
      // One guaranteed hunter among the first two planets, even on short runs.
      if(!this.last){
        draw.splice(draw.indexOf('hunt'),1);
        draw.splice(random()<.5 ? 0 : 1,0,'hunt');
      }
      this.queue=draw;
    }
    const index=this.queue.findIndex(family=>family!==this.last);
    const family=this.queue.splice(Math.max(0,index),1)[0];
    let pool=choices.filter(m=>this.family(rushId(m))===family);
    const tier=rushDifficulty(distance);
    if(distance<240 || random()<tier.gentle){
      const gentle=pool.filter(m=>INTRO_WORLDS.includes(rushId(m)));
      if(gentle.length)pool=gentle;
    }else{
      const harder=pool.filter(m=>!INTRO_WORLDS.includes(rushId(m)));
      if(harder.length && random()<.8)pool=harder;
    }
    const model=random(pool.length ? pool : choices);
    this.last=this.family(rushId(model));
    return model;
  }

  place(model,distance) {
    const id=rushId(model);
    const route=id>=101;
    let radius=hazardRadius(id,distance);
    if(radius>11){
      if(distance-this.lastGiant<240)radius=9;
      else this.lastGiant=distance;
    }
    // Commit to the lane at spawn. There is always room on the opposite side.
    const x=constrain(ship.x+random(-1,1)*(route?2:4),-10,10);
    const y=constrain(ship.y+random(-2,2),-6,6);
    const offset=radius>11 ? (x<0?-1:1)*Math.max(4,Math.abs(x)) : x;
    return new Planet(model,launchPosition.x+offset,launchPosition.y+y,
      launchPosition.z-distance,radius);
  }
}

class Pursuit {
  constructor(id,mesh,index) {
    this.id=id;
    this.index=index;
    this.wings=[];
    mesh.traverse(node=>{
      if(/Wing_|wing |Operculum|Spinner_leg/i.test(node.name)){
        node.matrixAutoUpdate=true;
        this.wings.push([node,node.quaternion.clone(),this.wings.length%2?1:-1]);
      }
    });
  }

  steer(shot,dt,eta) {
    const {mesh,age,lane,velocity}=shot;
    const [speed,sway,dive]=HUNTERS[this.id];
    const phase=age*4+this.index*Math.PI;
    for(const [wing,rest,side] of this.wings){
      wing.quaternion.copy(rest);
      wing.rotateZ(Math.sin(age*16)*side*.48);
    }
    if(age<dive && eta>.08){
      const target=new THREE.Vector3().copy(ship.position);
      const spread=constrain(1-age/dive,0,1);
      target.x+=lane*spread*1.8;
      target.y+=Math.sin(phase)*sway*spread;
      if(this.id===36)target.y+=4*spread;
      if(this.id===27)target.x+=Math.sin(phase)*2*spread;
      if(this.id===39)target.y+=1.5;
      target.z-=4+spread*10;
      const desired=target.sub(mesh.position).multiplyScalar(3.7);
      const lateral=Math.hypot(desired.x,desired.y);
      if(lateral>speed){desired.x*=speed/lateral;desired.y*=speed/lateral;}
      desired.z=constrain(desired.z,-18,16);
      velocity.lerp(desired,1-Math.exp(-5*dt));
    } else velocity.z=7;
    if(this.id!==39)mesh.lookAt(mesh.position.clone().add(velocity));
    else mesh.rotation.y=age*2;
  }
}

// Copy geometry and materials by reference. The source GLB owns their lifetime.
function flightCopy(source,size,parent) {
  const copy=source.clone(true);
  copy.matrixAutoUpdate=true;
  copy.visible=true;
  copy.position.set(0,0,0);
  copy.quaternion.identity();
  copy.scale.setScalar(1);
  const box=new THREE.Box3().setFromObject(copy);
  copy.position.sub(box.getCenter(new THREE.Vector3()));
  const group=new THREE.Group();
  group.add(copy);
  group.scale.setScalar(size/Math.max(.01,...box.getSize(new THREE.Vector3()).toArray()));
  parent.add(group);
  return group;
}

class LaneObstacle {
  constructor(owner,profile) {
    this.owner=owner;
    const [pattern,match,count,size]=profile;
    this.pattern=pattern;
    this.parts=[];
    const sources=[];
    owner.p.mesh.traverse(node=>{
      if(!match.test(node.userData.name||node.name))return;
      let hasMesh=false;
      node.traverse(child=>{if(child.isMesh)hasMesh=true;});
      if(hasMesh || owner.id===13)sources.push(node);
    });
    for(let i=0;i<count && sources.length;i++){
      const source=sources[i%sources.length];
      // The puffer exports tip sockets on a single morph mesh. Extend a
      // separate quill from each tip rather than copying the entire shell.
      const group=owner.id===13 ?
        owner.mesh(new THREE.ConeGeometry(.46,size,6),0xffce88) :
        flightCopy(source,size*constrain(owner.p.radius/6,.8,1.4),owner.fx);
      const contacts=[];
      group.traverse(node=>{
        if(!node.isMesh)return;
        if(!node.geometry.boundingBox)node.geometry.computeBoundingBox();
        contacts.push({node});
      });
      this.parts.push({group,contacts,from:source.getWorldPosition(new THREE.Vector3()),size:group.scale.x});
    }
  }

  update(eta) {
    const a=this.owner,t=a.elapsed, count=this.parts.length;
    for(const [i,part] of this.parts.entries()){
      const {group,from,contacts,size}=part;
      const pos=group.position;
      const lane=i-(count-1)/2, side=i%2?1:-1;
      const phase=t*1.65+i*Math.PI*2/count;
      const pulse=.5+.5*Math.sin(phase);
      const reach=THREE.MathUtils.smoothstep(t,0,1.45);
      pos.copy(a.lock);
      pos.z+=lane*1.35;
      group.rotation.set(0,0,0);
      let scale=1;
      switch(this.pattern){
        case 'gears': pos.x+=side*(2.6+1.6*Math.cos(t*2));group.rotation.z=side*t*2;break;
        case 'snap': pos.y+=side*(.6+3*Math.abs(Math.cos(t*2)));group.rotation.z=side*Math.sin(t*2);break;
        case 'spines': pos.x+=lane*2;pos.y+=side*1.7;group.rotation.z=side*.6;scale=.45+.7*pulse;break;
        case 'fold': pos.x+=lane*3;group.rotation.y=Math.sin(phase)*1.5;break;
        case 'strike': pos.x+=lane*3;group.rotation.z=Math.sin(phase)*.85;scale=.35+.85*Math.abs(Math.sin(2*t));break;
        case 'fall': pos.x+=lane*2;pos.y+=3-3*reach;group.rotation.z=-THREE.MathUtils.smoothstep(t,.4+i*.25,1.45+i*.25)*1.55;break;
        case 'paint': pos.x+=lane*1.75;pos.y+=Math.sin(phase)*2;group.rotation.z=phase;break;
        case 'draw': pos.x+=lane*2;pos.y+=Math.sin(i)*2;scale=THREE.MathUtils.smoothstep(t,i*.25,i*.25+.55);break;
        case 'rise': pos.x+=lane*2.7;pos.y+=Math.sin(phase)*3.6;break;
        case 'swing': pos.x+=Math.sin(phase)*4.5;pos.y+=2-Math.cos(phase)*2.4;break;
        case 'orbit': pos.x+=Math.cos(phase)*4.4;pos.y+=Math.sin(phase)*3;break;
        case 'burst': pos.x+=lane*2;scale=.25+pulse;break;
        case 'reverse': pos.x+=Math.sin(t*2)*5;pos.y+=lane*2;break;
        case 'cross': pos.x+=side*Math.cos(t*2)*5;pos.y+=lane*2.2;break;
        case 'herd': pos.x+=lane*1.6+Math.sin(t*2)*3;pos.y+=Math.cos(phase)*1.3;break;
        case 'switch': pos.x+=side*Math.sin(t*2)*3;pos.y+=lane*1.6;break;
      }
      pos.lerp(from,1-reach);
      group.scale.setScalar(size*scale*(.12+.88*reach));
      group.visible=pos.z<ship.position.z+4;
      if(!group.visible || t<a.charge || Math.abs(pos.z-ship.position.z)>6)continue;
      for(const contact of contacts){
        if(a.p.encounter.touches(contact,ship.position)){
          a.hit=true;
          if(a.id===24)ship.snaredUntil=ship.distance+9;
          break;
        }
      }
    }
  }
}


// Move the entire structure, including the authored local collision volumes.
// The target is the pilot's lane at warning time. It cannot follow a late dodge.
class PassageMotion {
  constructor(a) {
    this.a=a;
    this.origin=a.center.clone();
    this.delta=a.lock.clone().sub(this.origin);
    this.delta.z=0;
    this.delta.clampLength(0,6);
    this.side=a.side;
  }

  update() {
    const a=this.a, p=a.p, t=a.elapsed;
    const ease=THREE.MathUtils.smoothstep(t,0,2.7);
    const range=Math.min(p.radius*.46,4.5);
    const drift=a.center.copy(this.origin).addScaledVector(this.delta,ease);
    if([11,105,106,108,123,128,131,137,140,142,148,150].includes(a.id)){
      drift.x+=Math.sin(t*1.38)*range*ease;
      drift.y+=Math.sin(t*2.76)*range*.42*ease;
    }else if([69,75,102,109,112,115,116,120,122,129,136,139,143,144,145].includes(a.id)){
      drift.x+=this.side*Math.sin(t*1.05)*range*ease;
    }else if([103,107,113,114,118,121,125,127,130,133,134,141,146,147].includes(a.id)){
      drift.y+=Math.sin(t*1.22)*range*.8*ease;
    }
    drift.x=constrain(drift.x,launchPosition.x-RUSH_BOUNDS.drift,launchPosition.x+RUSH_BOUNDS.drift);
    drift.y=constrain(drift.y,launchPosition.y-7,launchPosition.y+7);
    if(p.radius>11)drift.x=launchPosition.x+this.side*Math.max(4,this.side*(drift.x-launchPosition.x));
    p.position.set(drift.x,drift.y,drift.z);
    p.mesh.position.copy(drift);
    a.fx.position.copy(drift).multiplyScalar(-1/p.scale);
    if(a.id<101 || this.scored)return;
    const depth=ship.position.z-drift.z;
    if(Math.abs(depth)<1 && Math.hypot(ship.position.x-drift.x,ship.position.y-drift.y)<p.radius*.48)
      this.entered=true;
    if(this.entered && depth < -p.radius-SHIP_RADIUS && !p.damagedShip){
      this.scored=true;
      const points=p.radius>11 ? 75 : 35;
      ship.encounterScore+=points;
      ship.encounterMessage='Threaded the gap +'+points;
      ship.encounterMessageUntil=ship.distance+16;
    }
  }
}

// Spider silk and jellyfish arcs use the same endpoints for art and collision.
class Tether {
  constructor(owner) {
    this.a=owner;
    this.web=owner.id===28;
    this.strands=Array.from({length:this.web?4:1},()=>owner.line(this.web?0xf3efff:0x53dcff));
  }
  update() {
    const a=this.a;
    const [leader,other]=a.shots;
    this.strands.forEach((mesh,i)=>{
      mesh.visible=!!leader && !leader.done && (this.web || (!!other && !other.done));
      if(!mesh.visible)return;
      const end=leader.mesh.position;
      const start=this.web ? a.center.clone() : other.mesh.position;
      if(this.web){
        start.x+=Math.cos(i*Math.PI/2)*a.p.radius;
        start.y+=Math.sin(i*Math.PI/2)*a.p.radius;
        start.z+=a.p.radius*.4;
      }
      const live=leader.age>.7 && (this.web || Math.sin(leader.age*6)>0);
      a.segment(mesh,start,end,live ? .11 : .036);
      mesh.material.opacity=live?1:.35;
      if(!live)return;
      const near=new THREE.Line3(start,end).closestPointToPoint(ship.position,true,new THREE.Vector3());
      if(near.distanceTo(ship.position)<SHIP_RADIUS+.11){
        if(this.web)ship.snaredUntil=ship.distance+12;
        else a.hit=true;
      }
    });
  }
}
