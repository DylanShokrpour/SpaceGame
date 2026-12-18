// Rush uses metres and seconds. Authored nodes stay local to each GLB.
// These optional contacts supplement the registry's permanent rock shapes.
const MOVING_PARTS = {
  74:/^Glass_shutter_/, 101:/^Cave shutter/, 102:/^Extending mountain tooth/,
  103:/^Sliding lower ward/, 104:/^Membrane /, 107:/^Sapphire tunnel blade/,
  108:/rogue lodestone/, 111:/^Aurora chord/, 113:/^Rockfall /,
  119:/^PlasmaChord_/, 134:/^Pendent_Ice_Lance_/, 135:/^Bridge_.*Crust_/,
  142:/^SeamRunner_/, 148:/^FaultRider_/
};
const INTRO_WORLDS = [1,2,4,5,6,7,11,15,16,30,36,19,20,23,25,27,31,37,49,51,62,64,71,73,84,85,88,101,112,121,125,130,147];
const rushId = model => Number(model.path.match(/(\d{3})-/)[1]);
function hazardRadius(id,distance) {
  const roll = random();
  const passage = id >= 101 || [4,11,45,75,80,82,83,86,87,88].includes(id);
  if (passage && distance > 300 && roll < rushDifficulty(distance).giant) return random(11.5,RUSH_BOUNDS.maxRadius);
  if (passage) return roll<.56 ? random(8,10.9) : random(5.8,8);
  if (roll < .28) return random(7.3,9.8);
  if (roll < .7) return random(5,7.3);
  if ([7,15,23,27,31,36,40,49,64,71,72,84].includes(id) && roll > .77) return random(2,3.3);
  return random(3.4,5);
}

// Count, lateral spacing, arch height, color and launch node.
const VOLLEYS = {
  27:[4,1.75,0,0xffbbec,/^Moth_flight_/],
  28:[1,0,0,0xe6dbff,/^Webspinners_roost/],
  36:[2,3,0,0xffa143,/^Cuckoo flight/],
  39:[2,3,0,0x58ddff,/^Drifting bell island/],
  78:[2,2,0,0xffcb92,/^Owlfox_patrol_/],
  96:[3,1.6,0,0xa8ec93,/^Hitchling_/],
  1:[3,1.85,2.1,0xff5722,/Lava crown/],
  2:[3,2,0,0xb6ff42,/AcidCurtain_/],
  3:[5,1.3,.5,0x92edff,/IceSplinter_/],
  14:[2,1.2,1,0xff9a62,/LowerJaw/],
  15:[4,1.6,2.8,0xffdf67,/Pop_/],
  16:[3,2,0,0xffbf27,/Scout_/],
  21:[2,.9,0,0xf959ff,/Eye_/],
  22:[2,2,-1.2,0xd8ab77,/Cargo_/],
  30:[2,2.5,0,0xffb9e7,/Fledgling_/],
  38:[2,2,0,0xfbeaff,/Ricochet moonpearl/],
  43:[3,1.5,1.1,0x47bfff,/Breaker .*lip volume/],
  44:[4,1.8,.4,0xee8753,/Rift ejectum/],
  48:[4,1.4,1.6,0xff9337,/InboundMeteor_/],
  50:[3,1.7,.7,0xffbe80,/CollapseShard_/],
  54:[4,1.45,1,0xfff5d4,/SaltPillar_/],
  66:[3,2,.2,0xb3a0e1,/MineralCloud_/],
  67:[5,1.4,0,0xff779c,/SpiralPetal_/],
  95:[2,2,0,0x58eaff,/Muzzle_/]
};
const BEAMS = {6:0x88eaff,9:0xffc550,52:0x47ffde,55:0xff589f,58:0x379cff,65:0xe486ff};
const FIELDS = {5:'magnet',7:'bubble',10:'cyclone',14:'mouth',18:'sneeze',19:'bounce',
  23:'beat',41:'wind',42:'lure',50:'sink',57:'whirlpool',60:'sand',62:'shock',63:'water'};
const HAZE = {8:0xd294ff,56:0x9ec45a,59:0xff9346};
const V3Rush = THREE.Vector3;

class RushAbility {
  constructor(planet,duration) {
    this.p = planet;
    this.id = planet.id;
    this.duration = duration;
    this.center = new V3Rush().copy(planet.position);
    this.previous = new V3Rush().copy(ship.position);
    this.volley = VOLLEYS[this.id];
    this.field = FIELDS[this.id];
    this.beam = BEAMS[this.id];
    this.shots = [];
    this.sources = [];
    this.nodes = [];
    this.trails = [];
    this.rings = [];
    this.elapsed = 0;
    this.sent = 0;
    this.mode = 'approach';
    planet.mesh.traverse(node => {
      const name = node.userData.name || node.name;
      if (this.volley?.[4].test(name)) this.sources.push(node);
      if (/^(Retina_|Guard_wing_|Owlfox_patrol|Orchid_throat|Glass_shutter_|Sun lance|Umbra |AegisDome_|Arm_.*__Contact_|Framed octahedral reflector|ObsidianHeliostat_)/.test(name)) {
        this.nodes.push(node);
        node.matrixAutoUpdate = true;
      }
    });
    // Invert the fixed scene wrapper once. Effects travel in world coordinates
    // but inherit chase, landing and cleanup visibility with their owner.
    this.fx = new THREE.Group();
    this.fx.scale.setScalar(1/planet.scale);
    this.fx.position.copy(this.center).multiplyScalar(-1/planet.scale);
    planet.mesh.add(this.fx);
    this.owned = new Set();
    this.charge = rushDifficulty(launchPosition.z-planet.position.z).charge;
    this.window = HUNTERS[this.id] ? 4.6 : 3.55 + planet.radius*.105;
    this.side = this.center.x < launchPosition.x ? -1 : 1;
  }

  mesh(geometry,color,opacity=1) {
    const material = new THREE.MeshBasicMaterial({color,transparent:true,opacity,depthWrite:false,toneMapped:false});
    this.owned.add(material);
    this.owned.add(geometry);
    const mesh = new THREE.Mesh(geometry,material);
    this.fx.add(mesh);
    return mesh;
  }

  ring(color) {
    return this.mesh(new THREE.TorusGeometry(1,.026,5,48),color,.8);
  }

  line(color) {
    return this.mesh(new THREE.CylinderGeometry(1,1,1,7),color);
  }

  segment(mesh,a,b,width) {
    const axis = new V3Rush().subVectors(b,a);
    mesh.position.lerpVectors(a,b,.5);
    mesh.scale.set(width,axis.length(),width);
    mesh.quaternion.setFromUnitVectors(new V3Rush(0,1,0),axis.normalize());
  }

  begin(eta) {
    const p = this.p;
    this.mode = 'warning';
    // At the plane of the ship, gates should be in their moving phase.
    const fraction = this.id === 101 ? .44 : this.id === 68 ? .52 : .55;
    const rate = Math.max(.8,Math.min(1.55,this.duration*.46/Math.max(eta,1)));
    p.mixer.timeScale = rate;
    p.mixer.setTime(Math.max(0,this.duration*fraction/rate-eta));
    this.lock = new V3Rush().copy(ship.position);
    this.lock.z = this.center.z + Math.min(14,eta*ship.forwardSpeed()*.42);
    if(this.id>=101 || [11,69,75].includes(this.id))this.passage=new PassageMotion(this);
    if(this.id===28 || this.id===39)this.tether=new Tether(this);
    if (LANE_PARTS[this.id]) this.lane = new LaneObstacle(this,LANE_PARTS[this.id]);
    if (this.volley) this.cue = this.origin(0);
    if (this.field) for(let i=0;i<4;i++) this.rings.push(this.ring(this.id===63 ? 0x559aff : 0x5affee));
    if (this.beam) {
      const count = this.id===6 ? 7 : this.id===9 || this.id===55 ? 2 : 1;
      for(let i=0;i<count;i++) this.trails.push(this.line(this.beam));
      this.feed=[this.line(this.beam),this.line(this.beam)];
    }
    if(this.volley){
      this.swarm = Array.from({length:5},()=>this.mesh(new THREE.OctahedronGeometry(.25),this.volley[3]));
    }
    if (this.id===17) for(let i=0;i<9;i++) this.trails.push(this.line(0xcd60c8));
    if (this.id===5 || this.id===14 || this.id===50) {
      this.debris = Array.from({length:7},()=>this.mesh(new THREE.DodecahedronGeometry(.18),0xe1c598));
    }
    if (HAZE[this.id]) {
      this.mist = Array.from({length:14},()=>this.mesh(new THREE.IcosahedronGeometry(1,0),HAZE[this.id],.16));
    }
    if (this.id===47) this.hot = this.line(0xff732e);
    this.markRoutes();
    if (this.id===100 || this.id===83) {
      ship.encounterMessage = this.id===100 ? '2 coins • Shield gate' : '2 coins • Open toll gate';
      ship.encounterMessageUntil = ship.distance + 18;
    }
  }

  markRoutes() {
    const e=this.p.encounter;
    const radius=this.p.model.radius*this.p.scale;
    // Extend the tiny authored scoring points into the space leading to the gate.
    for(const trigger of e.triggers) {
      const {effect,name}=trigger;
      if(effect==='signal' || effect==='coin' || effect==='sigil')continue;
      const gate=this.ring(effect==='brake' || effect==='toll' ? 0xffba54 : 0x69ffe1);
      gate.scale.setScalar(effect==='heal' ? 1.05 : .86);
      trigger.guide=gate;
      if(effect==='sequence' || effect==='shield' || effect==='toll'){
        const index=effect==='sequence' ? Number(name.match(/[123]/)[0])-1 : 2;
        gate.position.copy(this.center);
        gate.position.z+=4+(2-index)*5;
        gate.position.x-=this.side*(radius+1.13+(index===1 ? .7 : 0));
        gate.position.y+=index===1 ? .65 : 0;
        trigger.route=gate.position;
        if(this.id===87)gate.material.color.setHex(0xffd066);
        e.reach=Math.max(e.reach,16);
      }
    }
  }

  origin(index) {
    const source = this.id===95 && index===1 ? this.sources.find(node=>node.name.startsWith('PatrolMuzzle')) :
      this.sources[index % this.sources.length];
    const from = source ? source.getWorldPosition(new V3Rush()) : this.center.clone();
    if (from.distanceTo(this.center)<.3) from.y += this.p.radius*.65;
    from.z = Math.max(from.z,this.center.z + this.p.radius*.52);
    return from;
  }

  launch() {
    const [count,spacing,height,color] = this.volley;
    const i = this.sent++;
    const from = this.origin(i);
    const at = new V3Rush().copy(ship.position);
    const lane = (i-(count-1)/2)*spacing;
    const pursuit = !!HUNTERS[this.id];
    const radius = pursuit ? .72 : Math.min(.75,.36+.046*this.p.radius);
    let mesh;
    if (pursuit && this.sources.length) {
      mesh = flightCopy(this.sources[i%this.sources.length],radius*3.3,this.fx);
    } else {
      mesh = this.mesh(this.id===3 || this.id===54 ? new THREE.OctahedronGeometry(radius) :
        new THREE.IcosahedronGeometry(radius,1),color);
      if(this.id===3 || this.id===54) mesh.scale.y=1.7;
    }
    mesh.position.copy(from);
    const trail = this.line(color);
    trail.material.opacity=.55;
    const travel = Math.max(.72,(at.z-from.z)/(ship.forwardSpeed()+10));
    at.x += lane + (this.id===21 ? ship.velocity.x*.45 : 0);
    at.y += this.id===21 ? ship.velocity.y*.45 : this.id===44 ? lane*.5 : 0;
    at.z -= ship.forwardSpeed()*travel;
    const velocity = at.sub(from).divideScalar(travel);
    velocity.y += 4*height/travel;
    if (this.id===38) velocity.y=-Math.abs(velocity.y)-4;
    this.shots.push({mesh,trail,velocity,radius,pursuit,hunter:pursuit ? new Pursuit(this.id,mesh,i) : null,lane,age:0,gravity:8*height/(travel*travel)});
    if (!i) gameAudio?.shoot();
  }

  moveShots(dt,eta) {
    for(const shot of this.shots) {
      if(shot.done) continue;
      const {mesh,trail,velocity,radius,lane} = shot;
      const pos = mesh.position, prev = pos.clone();
      shot.age += dt;
      shot.hunter?.steer(shot,dt,eta);
      pos.addScaledVector(velocity,dt);
      pos.y -= shot.gravity*dt*dt*.5;
      velocity.y -= shot.gravity*dt;
      if (this.id===38) {
        const bound=FLIGHT_HALF_HEIGHT-radius;
        if(Math.abs(pos.y-launchPosition.y)>bound){
          const side=Math.sign(pos.y-launchPosition.y);
          pos.y=launchPosition.y+side*bound;
          velocity.y=-side*Math.abs(velocity.y);
          shot.bounced=true;
        }
      }
      if (this.id===67) {
        pos.x+=Math.sin(shot.age*6+lane)*dt*4;
        pos.y+=Math.cos(shot.age*6+lane)*dt*4;
      }
      this.segment(trail,pos,pos.clone().addScaledVector(velocity,-.12),radius*.28);
      const a = prev.sub(this.previous), b = pos.clone().sub(ship.position);
      const closest = new THREE.Line3(a,b).closestPointToPoint(new V3Rush(),true,new V3Rush());
      const blocked = this.id===95 && this.nodes.some(dome=>dome.name.startsWith('AegisDome') &&
        new THREE.Box3().setFromObject(dome).distanceToPoint(pos)<radius);
      if (!blocked && shot.age>.18 && closest.length()<SHIP_RADIUS+radius) {
        shot.hit=true;
        if(this.id===96 || this.id===28)ship.snaredUntil=ship.distance+17;
        else this.hit=true;
      }
      if (blocked || shot.hit || shot.age>4.8 || pos.z>ship.position.z+3) {
        shot.blocked=blocked;
        mesh.visible = trail.visible = false;
        shot.done = true;
      }
    }
  }

  beamAttack(eta) {
    const t = this.elapsed;
    const active = t>=this.charge && eta>.22;
    this.firing = active;
    const pivot = this.nodes[0];
    const angle = this.id===6 ? 0 : this.id===52 ? Math.PI/2 :
      this.id===58 ? t*1.7 : this.id===65 ? -.65+t*.65 :
      pivot ? pivot.rotation.y : .6;
    const axis = new V3Rush(Math.cos(angle),Math.sin(angle),0);
    const length = 4.5+this.p.radius*.45;
    const start = this.lock.clone().addScaledVector(axis,-length);
    const end = this.lock.clone().addScaledVector(axis,length);
    if(this.id===52) start.x=end.x=this.lock.x+1.8*Math.sin(t*2);
    if(this.trails.length===2){
      const normal=pivot.getWorldDirection(new V3Rush());
      normal.z=0;
      if(normal.lengthSq()<.001)normal.set(0,1,0);
      const incident=new V3Rush(1,this.id===9 ? -.55 : .72,0).normalize();
      start.copy(this.lock).addScaledVector(incident,-length);
      end.copy(this.lock).addScaledVector(incident.reflect(normal.normalize()),length);
    }
    for(const [i,tip] of [start,end].entries()){
      const socket=this.center.clone();
      socket.x+=(i?1:-1)*this.p.radius*.4;
      this.segment(this.feed[i],socket,tip,active ? .065 : .026);
      this.feed[i].material.opacity=.5;
      this.feed[i].visible=eta>.22 && ship.position.z>this.lock.z-1;
    }
    const points=[start];
    if(this.id===6) {
      for(let i=1;i<7;i++) {
        const point=start.clone().lerp(end,i/7);
        point.y+=Math.sin(57*i+Math.floor(t*14))*.33;
        points.push(point);
      }
    } else if(this.trails.length===2) {
      points.push(this.lock);
    }
    points.push(end);
    for(let i=0;i<this.trails.length;i++){
      const ray=this.trails[i], a=points[i], b=points[i+1];
      ray.visible = eta>.22 && ship.position.z > this.lock.z-1;
      ray.material.opacity=active ? 1 : .38+.22*Math.sin(t*24);
      const width = active ? (this.id===52 ? .48 : .2) : .055;
      this.segment(ray,a,b,width);
      if(active && ray.visible){
        const point=new THREE.Line3(a,b).closestPointToPoint(ship.position,true,new V3Rush());
        // Test the whole frame's forward travel for fast ships.
        const dz=constrain(point.z,ship.position.z,this.previous.z)-point.z;
        if(Math.hypot(ship.position.x-point.x,ship.position.y-point.y,dz)<SHIP_RADIUS+width)
          this.hit = true;
      }
    }
  }

  flow(eta) {
    const t=this.elapsed;
    const dx=this.center.x-ship.position.x, dy=this.center.y-ship.position.y;
    const r=Math.max(.2,Math.hypot(dx,dy));
    let inward=1, spin=0;
    switch(this.field) {
      case 'cyclone': inward=.45; spin=1;break;
      case 'whirlpool': inward=.65;spin=-.95;break;
      case 'sneeze': inward=t<1.55 ? .65 : -1.3;break;
      case 'bubble': inward=-Math.max(0,Math.sin(t*4));break;
      case 'bounce': inward=eta<1 ? -1.4 : 0;break;
      case 'beat': inward=-Math.max(0,Math.sin(t*9));break;
      case 'shock': inward=Math.abs(eta-1.1)<.28 ? -1.5 : 0;break;
      case 'sand': inward=Math.min(1.2,t*.55);break;
      case 'sink': inward=eta>.85 ? 1 : -.55;break;
      case 'lure': inward=eta>.65 ? .85 : 0;break;
      case 'mouth': inward=eta>1 ? 1.18 : 0;break;
    }
    for(let i=0;i<this.rings.length;i++){
      const ring=this.rings[i];
      const f=(i/4+t*(inward>=0 ? -.46 : .46)+10)%1;
      ring.position.copy(this.center);
      ring.position.z+=f*14;
      ring.position.x+=spin*Math.sin(t*3+f*5);
      ring.scale.setScalar(.75+f*(this.p.radius+2));
      ring.material.opacity=.55*Math.sin(f*Math.PI);
    }
    if(t<this.charge || eta<.12 || r>this.p.radius+10.5)return;
    let x=(dx*inward-dy*spin)/r,y=(dy*inward+dx*spin)/r;
    if(this.field==='wind'){x=Math.cos(t*2);y=Math.sin(t*2);}
    if(this.field==='water'){x=.35*this.side;y=-1;}
    if(this.field==='magnet')y*=.55;
    const power = Math.min(3.8,2.35+.22*this.p.radius)*Math.min(1,(t-this.charge)*3);
    ship.fieldX=x*power;
    ship.fieldY=y*power;
    ship.fieldSpeed=1;
    ship.fieldTime=.16;
  }

  sweep(eta) {
    let a=this.center.clone();
    a.z+=this.p.radius*.45;
    const t=this.elapsed;
    for(let i=0;i<9;i++){
      const b=a.clone();
      const bend=.9*Math.sin(t*3-i*.41);
      b.x-=this.side*.81;
      b.y+=bend;
      b.z+=.65;
      const limb=this.trails[i];
      limb.material.opacity=t<this.charge ? .28 : 1;
      this.segment(limb,a,b,.42-i*.029);
      const contact=new THREE.Line3(a,b).closestPointToPoint(ship.position,true,new V3Rush());
      if(t>=this.charge && contact.distanceTo(ship.position)<.77-i*.029){
        this.hit=true;
        ship.snaredUntil=ship.distance+6;
      }
      a=b;
    }
  }

  react(eta) {
    const p=this.p, e=p.encounter, t=this.elapsed;
    if(this.id===78 && !this.awake && (ship.steeringVelocity.mag()>4 || ship.forwardSpeed()>15)){
      this.awake=true;
      p.mixer.timeScale=1.6;
    }
    if(this.id===78 && !this.awake)p.mixer.timeScale=0;
    for(const trigger of e.triggers){
      if(!trigger.guide)continue;
      const guide=trigger.guide;
      if(!trigger.route)trigger.node.getWorldPosition(guide.position);
      guide.visible=!trigger.used && trigger.node.getWorldScale(e.size).length()>p.scale*.025;
    }
    if(this.id===87 && !this.scored && eta<=0) {
      this.scored=true;
      const gap=Math.hypot(ship.position.x-this.center.x,ship.position.y-this.center.y)-p.model.radius*p.scale-SHIP_RADIUS;
      ship.nearChain=gap>0 && gap<1.65 && !p.damagedShip ? (e.step+1) : 0;
      if(ship.nearChain){
        const bonus=10*Math.min(5,ship.nearChain);
        ship.encounterScore+=bonus;
        ship.encounterMessage='Close pass +'+bonus;
        ship.encounterMessageUntil=ship.distance+12;
      }
    }
    if(e.countdown>0 && (e.countdown-=this.dt)<=0){
      e.expired=true;
      for(const trigger of e.triggers)trigger.node.visible=false;
    }
    if(this.id===90){
      const moon=this.nodes.find(n=>n.name.startsWith('Umbra'));
      if(moon)this.shadow=moon.getWorldPosition(new V3Rush()).sub(this.center).normalize();
    }
    if(this.id===77 && !this.guard && t>this.charge)this.guard=ship.position.x>this.center.x ? 'R':'L';
    if(this.id===79)this.gaze=world.scene.camera.getWorldDirection(new V3Rush());
    for(const node of this.nodes) {
      if(this.id===21 && node.name.startsWith('Retina'))node.lookAt(new V3Rush().copy(ship.position));
      if(this.id===77 && this.guard)node.visible=node.name.endsWith(this.guard);
      if(this.id===79){
        const ray=node.getWorldPosition(new V3Rush()).sub(ship.position).normalize();
        node.userData.gazeScale ??= node.scale.clone();
        const looking=ray.dot(this.gaze)>.986;
        node.userData.fold=THREE.MathUtils.damp(node.userData.fold??1,looking ? .02:1,14,this.dt);
        node.scale.copy(node.userData.gazeScale).multiplyScalar(node.userData.fold);
        node.visible=node.userData.fold>.12;
      }
      if(this.id===74)node.visible=Math.sin(t*4)>.05;
      if(this.id===90 && this.shadow && node.name.startsWith('Sun')){
        node.visible=node.getWorldPosition(new V3Rush()).sub(this.center).normalize().dot(this.shadow)<.82;
      }
    }
    if(this.hot){
      const a=this.center.clone(),b=this.center.clone();
      a.z+=this.p.radius; b.copy(a);
      b.x+=5*Math.cos(t*2);
      b.y+=5*Math.sin(t*2);
      this.segment(this.hot,a,b,.55);
      if(new THREE.Line3(a,b).closestPointToPoint(ship.position,true,new V3Rush()).distanceTo(ship.position)<.9)this.hit=true;
    }
    this.mist?.forEach((cloud,i)=>{
      const angle=i*2.4+t*.6;
      cloud.position.copy(this.center);
      cloud.position.x+=Math.cos(angle)*(i%6+1);
      cloud.position.y+=Math.sin(angle)*(i%5+1);
      cloud.position.z+=i*1.2;
      cloud.visible=cloud.position.z<ship.position.z-1.6;
      cloud.scale.setScalar(this.id===59 ? .64 : 1.38);
    });
    this.debris?.forEach((rock,i)=>{
      const f=(t*.7+i/7)%1;
      rock.position.copy(this.center);
      rock.position.x+=Math.cos(i*2.4+t)*(1-f)*5;
      rock.position.y+=Math.sin(i*2.4+t)*(1-f)*5;
      rock.position.z+=(1-f)*11;
    });
  }

  ignore(part) {
    const name=part.name||part.node.name;
    if(this.id===66 && !this.sent)return true;
    if(this.field && ['push','pull'].includes(part.effect))return true;
    if(this.beam || this.id===63)return true;
    if(this.id===78 && !this.awake && name.startsWith('COL_patrol'))return true;
    if(this.id===77 && this.guard && name.startsWith('COL_wing'))return !name.endsWith(this.guard);
    if(this.id===79 && name.startsWith('COL_orchid')){
      const index=Number(name.split('_').pop());
      return this.nodes[index]?.visible===false;
    }
    if(this.id===74 || this.id===90){
      for(let obj=part.node;obj;obj=obj.parent)if(!obj.visible)return true;
    }
    return false;
  }

  update(dt) {
    this.dt=dt;
    this.hit=false;
    const ahead=ship.position.z-this.center.z, speed=ship.forwardSpeed();
    const eta=speed>0 ? ahead/speed : ahead>0 ? Infinity : 0;
    if(this.mode==='approach' && eta<=this.window && eta>0)this.begin(eta);
    this.p.mixer.update(dt);
    if(this.mode==='approach')return;
    this.elapsed+=dt;
    const t=this.elapsed;
    if(this.beam && this.mode==='warning' && t>=this.charge)gameAudio?.shoot();
    this.mode=t<this.charge ? 'warning' : eta>0 ? 'attack' : 'recovery';
    this.passage?.update();
    this.lane?.update(eta);
    if(this.swarm) this.swarm.forEach((spark,i)=>{
      spark.visible=t<this.charge && (this.id!==78 || this.awake);
      if(!spark.visible)return;
      spark.position.copy(this.cue);
      spark.position.x+=Math.cos(t*8+i*1.26)*.95;
      spark.position.y+=Math.sin(t*8+i*1.26)*.95;
    });
    if(this.field)this.flow(eta);
    if(this.beam)this.beamAttack(eta);
    if(this.id===17)this.sweep(eta);
    this.react(eta);
    if(this.volley){
      const delay=this.id===14 || this.id===50 ? 1.35 : this.charge;
      if((this.id!==78 || this.awake) && this.sent<this.volley[0] && t>=delay+this.sent*.19 && eta>1.04)this.launch();
      this.moveShots(dt,eta);
      this.tether?.update();
    }
    this.previous.copy(ship.position);
  }

  dispose() {
    this.fx.removeFromParent();
    for(const resource of this.owned)resource.dispose();
  }
}

