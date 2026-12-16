const RUSH_CROSSING = {
  firstDistance: 100,
  repeatGap: 175,
  rockCount: 3,
  spacing: 22,
  radius: 1.65,
  sweepDistance: 42,
  trailWidth: 2.8,
  bonusPoints: 100
};

class RushCrossing {
  constructor(startDistance, side) {
    const {rockCount, spacing:baseSpacing, radius, trailWidth} = RUSH_CROSSING;
    const endAtBasePace=startDistance+(rockCount-1)*baseSpacing;
    const spacing=baseSpacing*rushCruiseSpeed(endAtBasePace)/FORWARD_SPEED;
    this.lastDistance = startDistance + (rockCount - 1) * spacing;
    this.root = new THREE.Group();
    this.geometry = makeRockGeometry(2);
    this.geometry.computeBoundingSphere();
    const {center, radius: bound} = this.geometry.boundingSphere;
    this.geometry.translate(-center.x, -center.y, -center.z);
    this.material = makeRockMaterial(185, 143, 125);
    this.material.emissive.setHex(0x33221a);
    this.trail = [];
    this.rewarded = false;
    this.rocks = Array.from({length: rockCount}, (_, i) => {
      const distance = startDistance + i * spacing;
      const direction = i % 2 === 0 ? side : -side;
      const mesh = new THREE.Mesh(this.geometry, this.material);
      mesh.scale.setScalar(radius / bound);
      mesh.rotation.set(i, i * .7, direction * .3);
      const position = createVector(launchPosition.x, launchPosition.y + direction * .45, launchPosition.z - distance);
      this.root.add(mesh);
      return {distance, direction, mesh, position, hit: false};
    });
    // The trail curves behind each rock at its crossing point. The outer lanes are open.
    const samplesPerRock = 4;
    for (let i = -1; i <= (rockCount - 1) * samplesPerRock + 1; i++) {
      const phase = i / samplesPerRock;
      const bend = -side * Math.cos(Math.PI * phase);
      const coin = new Coin(launchPosition.x + trailWidth * bend, launchPosition.y + .8 * bend,
        launchPosition.z - startDistance - phase * spacing);
      this.trail.push(coin);
      coins.push(coin);
    }
    world.scene.object3D.add(this.root);
  }

  update(seconds) {
    const contact = (RUSH_CROSSING.radius + SHIP_RADIUS) ** 2;
    for (const rock of this.rocks) {
      // Use forward distance so the sweep and its opening stay in sync at upgraded speeds.
      const approach = (rock.distance - ship.distance) / RUSH_CROSSING.sweepDistance;
      const offset = .85 - 6 * constrain(approach, -.45, 1);
      rock.position.x = launchPosition.x + rock.direction * offset;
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
    this.geometry.dispose();
    this.material.dispose();
    for (const coin of this.trail) {
      const index = coins.indexOf(coin);
      if (index === -1) continue;
      coin.remove();
      coins.splice(index, 1);
    }
  }
}
