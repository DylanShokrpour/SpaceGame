const GUARD_HITS = 3;

class GuardFeedback {
  constructor(root) {
    this.root=root;
    this.bursts=[];
    this.meters=new Map();
    this.billboard=new THREE.Quaternion();
    this.cameraRotation=new THREE.Quaternion();
  }

  hit(actor, point, blocked = false) {
    const color=blocked ? 0x71dfff : 0xffbd74;
    const ring=new THREE.Mesh(new THREE.RingGeometry(.12,.18,20),new THREE.MeshBasicMaterial({
      color,transparent:true,depthWrite:false
    }));
    const points=[];
    for(let i=0;i<8;i++){
      const angle=i*Math.PI/4;
      const x=Math.cos(angle),y=Math.sin(angle),reach=i%2 ? .37 : .48;
      points.push(new THREE.Vector3(.24*x,.24*y,0),new THREE.Vector3(reach*x,reach*y,0));
    }
    const sparks=new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(points),new THREE.LineBasicMaterial({
      color,transparent:true,depthWrite:false
    }));
    const group=new THREE.Group();
    group.add(ring,sparks);
    const eye=this.root.worldToLocal(world.scene.camera.getWorldPosition(new THREE.Vector3()));
    const towardPilot=eye.sub(point).normalize();
    group.position.copy(point).addScaledVector(towardPilot,Math.min(actor.clearance,.7));
    this.root.add(group);
    this.bursts.push({group,ring,sparks,age:0});

    let meter=this.meters.get(actor);
    if(actor.groundHP<=0){
      if(meter)this.removeMeter(actor,meter);
      return;
    }
    if(!meter){
      const panel=new THREE.Group();
      const plate=(width,height,shade)=>new THREE.Mesh(new THREE.PlaneGeometry(width,height),new THREE.MeshBasicMaterial({
        color:shade,depthWrite:false
      }));
      panel.add(plate(.84,.194,0x112235));
      const ticks=Array.from({length:GUARD_HITS},(_,i)=>{
        const segment=plate(.22,.102,0xffad70);
        segment.position.set((i-1)*.25,0,.005);
        panel.add(segment);
        return segment;
      });
      this.root.add(panel);
      meter={panel,ticks};
      this.meters.set(actor,meter);
    }
    meter.left=2.8;
    meter.ticks.forEach((tick,i)=>tick.material.color.setHex(i<actor.groundHP?0xffad70:0x536170));
  }

  update(dt) {
    if(!this.bursts.length && !this.meters.size)return;
    world.scene.camera.getWorldQuaternion(this.cameraRotation);
    this.root.getWorldQuaternion(this.billboard).invert().multiply(this.cameraRotation);
    this.bursts=this.bursts.filter(burst=>{
      burst.age+=dt;
      if(burst.age>=.25){this.release(burst.group);return false;}
      const t=burst.age/.25;
      burst.group.quaternion.copy(this.billboard);
      burst.group.scale.setScalar(.7+t*1.15);
      burst.ring.material.opacity=1-t;
      burst.sparks.material.opacity=1-t*t;
      return true;
    });
    for(const [actor,meter] of this.meters){
      meter.left-=dt;
      if(meter.left<=0 || actor.defeated || !actor.group.parent){this.removeMeter(actor,meter);continue;}
      meter.panel.position.copy(actor.group.position).addScaledVector(actor.normal,1.28);
      meter.panel.quaternion.copy(this.billboard);
    }
  }

  removeMeter(actor,meter) {
    this.release(meter.panel);
    this.meters.delete(actor);
  }

  release(group) {
    group.removeFromParent();
    for(const mesh of group.children){mesh.geometry.dispose();mesh.material.dispose();}
  }

  close() {
    for(const burst of this.bursts)this.release(burst.group);
    for(const [actor,meter] of this.meters)this.removeMeter(actor,meter);
    this.bursts=[];
  }
}
