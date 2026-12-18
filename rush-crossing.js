const RUSH_CROSSING = {
  firstDistance: 100,
  repeatGap: 175,
  rockCount: 3,
  spacing: 10,
  radius: 1.65,
  sweepDistance: 42,
  trailWidth: 1.25,
  bonusPoints: 100
};

class RushCrossing {
  boulder(radius,i){
    const geometry=makeRockGeometry(2);
    const points=geometry.attributes.position;
    const colors=[],c=new THREE.Color(),v=new THREE.Vector3();
    // Angular fractures share their edge positions even on non-indexed faces.
    const seed=random(6);
    for(let j=0;j<points.count;j++){
      v.fromBufferAttribute(points,j);
      v.multiplyScalar(1+.18*Math.sin(7*v.x+seed)*Math.cos(6*v.y-4*v.z));
      points.setXYZ(j,v.x,Math.min(.69,v.y),v.z);
      if(j%3===0){
        c.setHex([0x505880,0x696172,0x455b74][i]).multiplyScalar(random(.55,1.7));
        if(random()<.09)c.setHex([0x96f1ff,0xffb559,0xc4a6ff][i]);
      }
      colors.push(c.r,c.g,c.b);
    }
    geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    geometry.center();geometry.computeVertexNormals();geometry.computeBoundingSphere();
    const mat=new THREE.MeshStandardMaterial({vertexColors:true,flatShading:true,roughness:.72,metalness:.22});
    const mesh=new THREE.Mesh(geometry,mat);
    mesh.scale.setScalar(radius/geometry.boundingSphere.radius);
    return mesh;
  }
  constructor(startDistance,side){
    const {rockCount,spacing,radius,trailWidth}=RUSH_CROSSING;
    const variety=Math.min(4,rushStage(startDistance))/4;
    this.root=new THREE.Group();
    this.trail=[];
    this.rewarded=false;
    let distance=startDistance;
    const tilt=random(-1,1)*variety;
    this.rocks=Array.from({length:rockCount},(_,i)=>{
      if(i)distance+=spacing+random(-2,2)*variety;
      const direction=random()<variety*.4?random([-1,1]):i%2===0?side:-side;
      const size=radius+random(-.25,.35)*variety;
      const mesh=this.boulder(size,i);
      mesh.rotation.set(i,i*.7,direction*.3);
      const position=createVector(launchPosition.x,launchPosition.y,launchPosition.z-distance);
      this.root.add(mesh);
      const angle=.26+tilt+random(-1,1)*variety;
      return {distance,direction,mesh,position,hit:false,hp:2,size,angle};
    });
    this.lastDistance=distance;
    // Curve a traversable coin path through the opening, regardless of rock order.
    const path=d=>-side*trailWidth*Math.cos(Math.PI*(d-startDistance)/(distance-startDistance));
    for(const rock of this.rocks)rock.lane=path(rock.distance);
    for(let i=-1;i<=9;i++){
      const d=startDistance+(distance-startDistance)*i/8;
      const coin=new Coin(launchPosition.x+path(d),launchPosition.y,launchPosition.z-d);
      this.trail.push(coin);coins.push(coin);
    }
    world.scene.object3D.add(this.root);
  }

  update(seconds) {

    for (const rock of this.rocks) {
      if(!rock.mesh.visible)continue;
      const contact=(rock.size+SHIP_RADIUS)**2;
      // Use forward distance so the sweep and its opening stay in sync at upgraded speeds.
      const approach = (rock.distance - ship.distance) / RUSH_CROSSING.sweepDistance;
      const offset=rock.direction*(rock.size+1.15-6*constrain(approach,-.45,1));
      rock.position.x=launchPosition.x+rock.lane+Math.cos(rock.angle)*offset;
      rock.position.y=launchPosition.y+Math.sin(rock.angle)*offset;
      rock.mesh.position.copy(rock.position);
      rock.mesh.rotation.x += seconds * .35;
      rock.mesh.rotation.z += rock.direction * seconds * .25;
      if (!rock.hit && rushDistanceSquared(ship.position, rock.position) <= contact) {
        rock.hit = true;
        damageRushShip();
        if (!ship.health) return;
      }
    }
    if (!this.rewarded && this.trail.every(coin => coin.collected) && !this.rocks.some(rock => rock.hit)) {
      this.rewarded = true;
      ship.encounterScore += RUSH_CROSSING.bonusPoints;
      notifySurvey('Clean asteroid crossing · +' + RUSH_CROSSING.bonusPoints + ' points');
    }
  }

  remove() {
    this.root.removeFromParent();
    for(const rock of this.rocks){rock.mesh.geometry.dispose();rock.mesh.material.dispose();}
    for (const coin of this.trail) {
      const index = coins.indexOf(coin);
      if (index === -1) continue;
      coin.remove();
      coins.splice(index, 1);
    }
  }
}
