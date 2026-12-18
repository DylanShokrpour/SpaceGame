// The same moving shot is used in Rush and Pirate Battle. World units are metres.
class Bolt {
  constructor(x,y,z,tx,ty,tz){
    this.life=1.28;
    const v=new THREE.Vector3(tx-x,ty-y,tz-z).setLength(BOLT_SPEED);
    this.vx=v.x;this.vy=v.y;this.vz=v.z;
    this.velocity=v;
    this.root=new THREE.Group();
    this.root.position.set(x,y,z);
    this.root.lookAt(tx,ty,tz);
    for(const [r,length,color,opacity] of [[.066,2.8,0xffffff,1],[.15,3.4,0x53faff,.59],[.26,4,0x186eff,.21]]){
      const beam=new THREE.Mesh(new THREE.CylinderGeometry(r,r*.22,length,7),
        new THREE.MeshBasicMaterial({color,transparent:true,opacity,blending:THREE.AdditiveBlending,depthWrite:false,toneMapped:false}));
      beam.rotation.x=Math.PI/2;
      beam.position.z=-length*.5;
      this.root.add(beam);
    }
    world.scene.object3D.add(this.root);
    this.root.scale.z=.06;
  }
  getX(){return this.root.position.x;}
  getY(){return this.root.position.y;}
  getZ(){return this.root.position.z;}
  move(dt){
    this.life-=dt;
    this.root.position.addScaledVector(this.velocity,dt);
    this.root.scale.z=Math.min(1,this.root.scale.z+dt*26);
  }
  isGone(){return this.life<=0;}
  remove(){releaseAssembly(this.root);}
}

// Freeze the visible GLB pose, then sort its actual triangles into eight chunks.
// Baking positions and pigments lets the original mixer and materials be released.
class PlanetBreak {
  constructor(planet){
    this.root=new THREE.Group();
    this.root.position.copy(planet.position);
    this.life=1.55;
    // Transform each vertex once. Shards share these two GPU buffers and
    // keep separate index lists, even on the most detailed passage models.
    const meshes=planet.shellMeshes();
    const count=meshes.reduce((n,m)=>n+m.geometry.attributes.position.count,0);
    const positions=new THREE.BufferAttribute(new Float32Array(count*3),3);
    const pigments=new THREE.BufferAttribute(new Float32Array(count*3),3);
    const bins=Array.from({length:8},()=>[]);
    const point=new THREE.Vector3(),color=new THREE.Color(),tint=new THREE.Color();
    let offset=0;
    for(const mesh of meshes){
      const geo=mesh.geometry,index=geo.index,colors=geo.attributes.color;
      const mat=Array.isArray(mesh.material)?mesh.material[0]:mesh.material;
      if(!mat?.color || mat.opacity<.3)continue;
      const vertices=geo.attributes.position.count;
      for(let j=0;j<vertices;j++){
        mesh.getVertexPosition(j,point);
        point.applyMatrix4(mesh.matrixWorld).sub(this.root.position);
        positions.setXYZ(offset+j,point.x,point.y,point.z);
        color.copy(mat.color);
        if(colors)color.multiply(tint.fromBufferAttribute(colors,j));
        if(mat.emissive)color.add(mat.emissive);
        pigments.setXYZ(offset+j,color.r,color.g,color.b);
      }
      const length=index?index.count:vertices;
      for(let j=0;j+2<length;j+=3){
        const a=offset+(index?index.getX(j):j);
        const b=offset+(index?index.getX(j+1):j+1);
        const c=offset+(index?index.getX(j+2):j+2);
        const x=positions.getX(a)+positions.getX(b)+positions.getX(c);
        const y=positions.getY(a)+positions.getY(b)+positions.getY(c);
        const z=positions.getZ(a)+positions.getZ(b)+positions.getZ(c);
        bins[(x>0?1:0)+(y>0?2:0)+(z>0?4:0)].push(a,b,c);
      }
      offset+=vertices;
    }
    this.shell=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.85,side:THREE.DoubleSide,flatShading:true});
    this.core=new THREE.MeshStandardMaterial({color:0x521e35,emissive:0xff4816,emissiveIntensity:1.4,flatShading:true});
    bins.forEach((indices,i)=>{
      if(!indices.length)return;
      const dir=new THREE.Vector3(i&1?1:-1,i&2?1:-1,i&4?1:-1).normalize();
      const geo=new THREE.BufferGeometry();
      geo.setAttribute('position',positions);
      geo.setAttribute('color',pigments);
      geo.setIndex(indices);
      geo.boundingSphere=new THREE.Sphere(new THREE.Vector3(),planet.radius*3);
      const chunk=new THREE.Group();
      chunk.position.copy(dir).multiplyScalar(planet.radius*.36);
      const shell=new THREE.Mesh(geo,this.shell);
      shell.position.copy(chunk.position).negate();
      chunk.add(shell);
      chunk.add(new THREE.Mesh(new THREE.DodecahedronGeometry(planet.radius*.32),this.core));
      chunk.userData.velocity=dir.multiplyScalar(planet.radius*(1.3+Math.random()));
      this.root.add(chunk);
    });
    world.scene.object3D.add(this.root);
  }
  update(dt){
    this.life-=dt;
    for(const c of this.root.children){
      c.position.addScaledVector(c.userData.velocity,dt);
      c.rotation.x+=dt*c.userData.velocity.y*.13;
      c.rotation.y+=dt*c.userData.velocity.x*.11;
      c.scale.setScalar(THREE.MathUtils.smoothstep(this.life,0,1));
    }
    this.core.emissiveIntensity=Math.max(0,this.life-.5)*1.6;
  }
  remove(){releaseAssembly(this.root);}
}


class CannonFlash {
  constructor(position,scale){
    this.life=.22;
    this.root=new THREE.Group();
    this.root.position.copy(position);
    const material=new THREE.MeshBasicMaterial({color:0x68f6ff,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false});
    const burst=new THREE.Mesh(new THREE.IcosahedronGeometry(.48),material);
    this.root.add(burst);
    const ring=new THREE.Mesh(new THREE.TorusGeometry(1,.042,5,24),material);
    this.root.add(ring);
    this.scale=scale;
    this.root.scale.setScalar(.05);
    world.scene.object3D.add(this.root);
  }
  update(dt){
    this.life-=dt;
    this.root.scale.setScalar(this.scale*(1-this.life/.22));
    this.root.children[0].material.opacity=Math.max(0,this.life/.22);
  }
  remove(){releaseAssembly(this.root);}
}

const CANNON_HEAT={capacity:10,delay:.3,coolPerSecond:3.5,lockSeconds:4};

class FlightCannon {
  constructor(){
    this.effects=[];
    this.side=1;
    this.ray=new THREE.Raycaster();
    this.resetHeat();
  }
  resetHeat(){
    this.heat=0;
    this.coolDelay=0;
    this.locked=false;
    this.releaseNeeded=false;
  }
  get heatFraction(){return this.heat/CANNON_HEAT.capacity;}
  get heatColor(){
    if(this.locked)return '#ff7864';
    return this.heatFraction>=.7?'#ffca63':'#65e6ff';
  }
  get heatLabel(){
    if(this.locked)return 'OVERHEATED  '+(this.heatFraction*CANNON_HEAT.lockSeconds).toFixed(1)+'s';
    if(this.releaseNeeded)return 'RELEASE TO REARM';
    return this.heatFraction>=.7?'HIGH HEAT':'CANNON';
  }
  clear(keepHeat=false){
    for(const b of bolts)b.remove();
    bolts.length=0;
    for(const effect of this.effects)effect.remove();
    this.effects.length=0;
    if(!keepHeat){
      this.resetHeat();
      shootCooldown=0;
      battleTrigger=false;
    }
    if(shakeX || shakeY){shakeStrength=0;updateShake(0);}
  }
  fire(){
    if(this.locked || this.releaseNeeded || shootCooldown>0)return;
    shootCooldown=FIRE_RATE;
    this.coolDelay=CANNON_HEAT.delay;
    this.heat=Math.min(CANNON_HEAT.capacity,this.heat+1);
    if(this.heat>=CANNON_HEAT.capacity){
      this.locked=true;
      this.releaseNeeded=true;
    }
    const p=ship.position;
    const muzzle=new THREE.Vector3(p.x+.68*this.side,p.y-.26,p.z-1.8);
    this.side*=-1;
    const aim=new THREE.Vector3(p.x,p.y,p.z-42);
    // Only nudge toward a ship already near the forward sightline.
    let closest=.15;
    const assist=(x,y,z)=>{
      const range=p.z-z,angle=Math.hypot(x-p.x,y-p.y)/range;
      if(range>4 && range<65 && angle<closest){closest=angle;aim.set(x,y,z);}
    };
    if(chaseActive){
      for(const enemy of pirates)assist(enemy.getX(),enemy.getY(),enemy.getZ());
    }else if(patrol instanceof OrbitalPatrol && patrol.root){
      const q=patrol.root.position;assist(q.x,q.y,q.z);
    }
    bolts.push(new Bolt(muzzle.x,muzzle.y,muzzle.z,aim.x,aim.y,aim.z));
    this.effects.push(new CannonFlash(muzzle,.32));
    if(!world.scene.is('vr-mode'))shakeStrength=Math.max(shakeStrength,.016);
    gameAudio?.shoot();
  }
  impact(b,dt){
    const ray=this.ray;
    ray.ray.origin.copy(b.root.position);
    ray.ray.direction.copy(b.velocity).normalize();
    ray.far=dt*BOLT_SPEED+.08;
    let victim=null,at;
    const test=(actor,meshes)=>{
      const hit=ray.intersectObjects(meshes,false)[0];
      if(hit && hit.distance<ray.far){at=hit.point;ray.far=hit.distance;victim=actor;}
    };
    for(const p of planets){
      if(!p.mesh?.visible || p.passed || Math.abs(p.position.z-b.getZ())>p.radius*2+ray.far)continue;
      test(p,p.shellMeshes());
    }
    for(const rock of rushGame.crossing?.rocks||[]){
      if(rock.mesh.visible)test(rock,[rock.mesh]);
    }
    if(patrol instanceof OrbitalPatrol && patrol.root){
      const hull=[];
      patrol.root.traverseVisible(o=>{if(o.isMesh)hull.push(o);});
      test(patrol,hull);
    }
    if(!victim)return false;
    b.root.position.copy(at);
    if(victim===patrol)patrol.hit();
    else if(victim instanceof Planet){
      victim.takeShot();
      if(victim.hp===0){
        this.effects.push(new PlanetBreak(victim));
        victim.remove();
        planets.splice(planets.indexOf(victim),1);
        ship.encounterScore+=50;
      }
    }else if(--victim.hp<=0){
      victim.mesh.visible=false;
      this.effects.push(new CannonFlash(at,2.6));
    }
    return true;
  }
  tick(dt){
    updateShake(dt);
    shootCooldown-=dt;
    const firing=keyIsDown('Space') || battleTrigger;
    if(!firing)this.releaseNeeded=false;
    // An overheat requires a full cooldown. Releasing early rewards short bursts.
    if(this.locked){
      this.heat=Math.max(0,this.heat-dt*CANNON_HEAT.capacity/CANNON_HEAT.lockSeconds);
      if(this.heat<1e-6){this.heat=0;this.locked=false;}
    }else if(firing)this.fire();
    else {
      const cooling=Math.max(0,dt-this.coolDelay);
      this.coolDelay=Math.max(0,this.coolDelay-dt);
      this.heat=Math.max(0,this.heat-cooling*CANNON_HEAT.coolPerSecond);
    }
    updateBolts(dt);
    for(let i=this.effects.length-1;i>=0;i--){
      const effect=this.effects[i];effect.update(dt);
      if(effect.life<=0){effect.remove();this.effects.splice(i,1);}
    }
  }
}
const cannon=new FlightCannon();

function updateBolts(seconds){
  for(let i=bolts.length-1;i>=0;i--){
    const b=bolts[i];
    let hit=false;
    if(chaseActive){
      const steps=Math.max(1,Math.ceil(seconds*BOLT_SPEED/.38));
      for(let j=0;j<steps&&!hit;j++){b.move(seconds/steps);hit=boltHits(b);}
    }else{
      hit=cannon.impact(b,seconds);
      if(!hit)b.move(seconds);
    }
    if(hit)cannon.effects.push(new CannonFlash(b.root.position,1.55));
    if(hit || b.isGone()){b.remove();bolts.splice(i,1);}
  }
}
