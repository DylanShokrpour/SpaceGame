// AI-assisted planet loading and solid-body collision checks.
const planetLoader = new THREE.GLTFLoader();
const ZERO_CENTER = [0, 0, 0];

class Planet {
  constructor(model, x, y, z, radius) {
    this.model = model;
    this.position = createVector(x, y, z);
    this.id = rushId(model);
    this.radius = radius ?? hazardRadius(this.id, launchPosition.z - z);
    this.hp=this.maxHp=Math.ceil(this.radius*.82)+Math.min(4,rushStage(launchPosition.z-z))+2;
    this.damagedShip = false;
    this.passed = false;
    this.request = new AbortController();
    this.localPoint = new THREE.Vector3();
    this.nodeScale = new THREE.Vector3();
    this.load();
  }

  async load() {
    try {
      const response = await fetch(this.model.path, { signal: this.request.signal });
      if (!response.ok) throw new Error('HTTP ' + response.status);
      // These GLBs contain their own materials. Normal HTTP caching can reuse the bytes.
      const gltf = await planetLoader.parseAsync(await response.arrayBuffer(), '');
      this.mesh = gltf.scene;
      // A delayed download should never drop an obstacle right in front of the pilot.
      if (this.request.signal.aborted || ship.position.z - this.position.z < rushWarningDistance(Math.max(ship.distance,ship.peakDistance))) {
        this.remove();
        return;
      }
      const bounds = new THREE.Box3().setFromObject(this.mesh);
      const extent = Math.max(this.model.radius, ...bounds.min.toArray().map(Math.abs),
        ...bounds.max.toArray().map(Math.abs));
      // Cap compensation for far-off satellites. A long ornament should not
      // shrink a whole world, and a small core must still leave room to pass.
      const fit = this.model.body ? 1 : Math.min(RUSH_BOUNDS.maxModelFit,extent*.85/this.model.radius);
      this.scale = this.radius * fit / extent;
      this.mesh.scale.setScalar(this.scale);
      this.mesh.position.copy(this.position);
      this.mesh.visible = !chaseActive && !survey?.active;
      cacheFixedHazardTransforms(this.mesh, gltf.animations);
      world.scene.object3D.add(this.mesh);
      this.bodyGroups = this.bindBodyShapes();
      this.encounter = new RushEncounter(this);
      this.mixer = new THREE.AnimationMixer(this.mesh);
      if (gltf.animations.length) this.mixer.clipAction(gltf.animations[0]).play();
      this.ability = new RushAbility(this, gltf.animations[0]?.duration || 1);
      if (ship.health > 0) spawnCoinRoutes(this);
    } catch (error) {
      if (!this.request.signal.aborted) {
        console.warn('Skipping planet:', this.model.path, error);
        unavailableModels.add(this.model);
        this.remove();
      }
    }
  }

  bindBodyShapes() {
    if (!this.model.body) return [];
    const nodes = new Map();
    this.mesh.traverse(node => nodes.set(node.userData.name || node.name, node));
    const groups = new Map();
    for (const shape of this.model.body) {
      const node = nodes.get(shape.node);
      if (!node) throw new Error('Missing collision reference: ' + shape.node);
      if (!groups.has(node)) groups.set(node, []);
      groups.get(node).push(shape);
    }
    return groups;
  }

  shellMeshes(){
    const result=[];
    this.mesh.updateMatrixWorld(true);
    const visit=node=>{
      if(!node.visible || node===this.ability.fx || node===this.healthBar)return;
      if(node.isMesh && !/^COL_|^TRIGGER_/i.test(node.name) &&
        node.material.visible!==false && !(node.material.opacity<.3))result.push(node);
      for(const child of node.children)visit(child);
    };
    visit(this.mesh);
    return result;
  }
  takeShot(){
    this.hp--;
    if(!this.hp)return;
    if(!this.healthBar){
      const bar=this.healthBar=new THREE.Group();
      const strip=color=>new THREE.Mesh(new THREE.PlaneGeometry(1,1),
        new THREE.MeshBasicMaterial({color,toneMapped:false,side:THREE.DoubleSide}));
      const back=strip(0x101a33);
      back.scale.set(1.06,1.7,1);
      this.fill=strip(0x58f9ec);
      this.fill.position.z=.02;
      bar.add(back,this.fill);
      const width=Math.max(3,this.radius*.95);
      bar.scale.set(width/this.scale,width*.055/this.scale,1/this.scale);
      bar.position.set(0,this.radius*1.12/this.scale,0);
      this.mesh.add(bar);
      this.pigments=new Map();
      for(const mesh of this.shellMeshes())for(const m of [].concat(mesh.material)){
        if(m.emissive && !this.pigments.has(m))this.pigments.set(m,m.emissive.clone());
      }
    }
    this.healthBar.visible=true;
    const fraction=this.hp/this.maxHp;
    this.fill.scale.x=fraction;
    this.fill.position.x=(fraction-1)/2;
    this.fill.material.color.set(fraction>.33?0x58f9ec:0xff714a);
    this.hitTime=0;
    for(const m of this.pigments.keys())m.emissive.setHex(0x933519);
  }

  update(seconds) {
    this.passed = ship.position.z < this.position.z - this.radius;
    if (!this.ability) return;
    if(this.healthBar?.visible){
      this.hitTime+=seconds;
      if(this.hitTime<.16)for(const [m,base] of this.pigments)
        m.emissive.setHex(0x933519).lerp(base,Math.min(1,this.hitTime/.09));
      if(this.hitTime>1.6)this.healthBar.visible=false;
    }
    this.encounter.hit = false;
    this.ability.update(seconds);
    if (this.encounter.near(ship)) this.encounter.update(ship);
  }

  touchesShip() {
    if (!this.mesh || this.damagedShip) return false;
    if (this.ability?.hit) return true;
    const p = ship.position;
    const reach = this.encounter.reach;
    if (Math.abs(p.z - this.position.z) > reach ||
        Math.abs(p.x - this.position.x) > reach ||
        Math.abs(p.y - this.position.y) > reach) return false;
    if (this.encounter.hit) return true;
    if (this.id===82 && this.encounter.step>0) {
      const start=this.encounter.triggers.find(t=>t.name==='TunnelEntry').node.getWorldPosition(this.localPoint);
      const end=this.encounter.triggers.find(t=>t.name==='PassageReward').node.getWorldPosition(this.nodeScale);
      const axis=new THREE.Line3(start,end);
      if(axis.closestPointToPoint(p,true,new THREE.Vector3()).distanceTo(p)<1.1)return false;
    }
    if (!this.model.body) {
      if (this.encounter.hasBody) return false;
      const contactDistance = this.model.radius * this.scale + SHIP_RADIUS;
      return rushDistanceSquared(p, this.position) <= contactDistance * contactDistance;
    }
    // Each authored volume uses its own node's coordinates, including animated nodes.
    for (const [node, shapes] of this.bodyGroups) {
      node.worldToLocal(this.localPoint.copy(p));
      node.getWorldScale(this.nodeScale);
      const scale = Math.max(Math.abs(this.nodeScale.x), Math.abs(this.nodeScale.y), Math.abs(this.nodeScale.z));
      if (scale < this.scale * 0.01) continue;
      const radius = SHIP_RADIUS / scale;
      for (const shape of shapes) {
        if (touchesShape(this.localPoint, radius, shape)) return true;
      }
    }
    return false;
  }

  remove() {
    this.request.abort();
    if (!this.mesh) return;
    this.ability?.dispose();
    this.ability = null;
    this.mixer?.stopAllAction();
    this.mesh.removeFromParent();
    const materials = new Set();
    this.mesh.traverse(node => {
      if (!node.isMesh) return;
      node.geometry.dispose();
      for (const material of [].concat(node.material)) materials.add(material);
    });
    for (const material of materials) material.dispose();
    this.mesh = null;
    this.mixer = null;
    this.bodyGroups = null;
    this.encounter = null;
  }
}

function touchesShape(point, radius, shape) {
  const [cx, cy, cz] = shape.center || ZERO_CENTER;
  let x = point.x - cx;
  let y = point.y - cy;
  let z = point.z - cz;
  if (shape.type === 'convex') {
    // Inside the hull when the ship is on the inner side of every face plane.
    for (const [nx, ny, nz, offset] of shape.planes) {
      if (nx * point.x + ny * point.y + nz * point.z > offset + radius) return false;
    }
    return true;
  }
  if (shape.type === 'box') {
    x = Math.max(0, Math.abs(x) - shape.half[0]);
    y = Math.max(0, Math.abs(y) - shape.half[1]);
    z = Math.max(0, Math.abs(z) - shape.half[2]);
  } else if (shape.type === 'capsule') {
    // Find the nearest point on the capsule's center line.
    const [ax, ay, az] = shape.start;
    const dx = shape.end[0] - ax;
    const dy = shape.end[1] - ay;
    const dz = shape.end[2] - az;
    const lengthSquared = dx * dx + dy * dy + dz * dz;
    x = point.x - ax;
    y = point.y - ay;
    z = point.z - az;
    const t = lengthSquared ? constrain((x * dx + y * dy + z * dz) / lengthSquared, 0, 1) : 0;
    x -= t * dx;
    y -= t * dy;
    z -= t * dz;
  }
  const reach = radius + (shape.radius || 0);
  return x * x + y * y + z * z <= reach * reach;
}

// Fixed decorations can reuse their local matrix while still following a moving parent.
function cacheFixedHazardTransforms(root, clips) {
  const moving = new Set([root]);
  for (const clip of clips) {
    for (const track of clip.tracks) {
      const binding = THREE.PropertyBinding.parseTrackName(track.name);
      const node = THREE.PropertyBinding.findNode(root, binding.nodeName);
      if (!node || binding.objectName) return;
      moving.add(node);
    }
  }
  root.traverse(node => {
    if (moving.has(node) || node.isBone || !node.matrixAutoUpdate) return;
    node.updateMatrix();
    node.matrixAutoUpdate = false;
  });
}
// Names below refer to the animated parts in the shipped GLBs. Decorative clouds,
// warning lights and ghost copies are deliberately absent from the contact list.
const RUSH_PARTS = {
  damage: /^(Pyroclast_|AcidCurtain_|IceSplinter_|Gearwheel|CounterGate_|ArcBarrier_|ReflectedSweep_|UpperJaw|LowerJaw|Spine_|Debris_|Piece_|Pop_|Scout_|Arm_.*Ribbon|Folio_|Ray_|Cargo_|Tongue_strike|Canopy_|Monolith_|Moth_flight_|Fledgling_|Balloon_|Solid_line_|Flipper_|Turtle_head|Boom_coil_|Cuckoo flight|Swinging gondola|Ricochet moonpearl|Curtain ribbon|Spring jester|Serrated trap lobe|Barrel wave|Rift ejectum|Belt .*asteroid|CrownFire_|InboundMeteor_|CollapseShard_|ReefGate_|ChargedCurtain_|ChainBurst_|SaltFragment_|SaltPillar_|ReflectedFlash_|PlasmaLance_|MapleSail_|CrystalBouquet_|SurgeRibbon_|Satellite_|SpectralRay_|SpiralPetal_|BoreDoor_|TollLeaf_|Membrane_|Striped lane blocker|Sun lance|GreedMace_|TunerRock_|Hitchling_)/,
  push: /^(PushBubble_|Gust_|Bumper_|Beat_|Steering bubble|Air stream|PressureFront_)/,
  pull: /^(InductionField_|Vortex_|GyreSpiral_|SuctionFunnel_)/,
  slow: /^(Solar mirages|SporeVeil_|Web_strand_|Trail_|DriftingResin_|FenGasCloud_|MineralCloud_)/
};

function rushTrigger(name) {
  if (/^(IntakeCoin_|FortuneCoin_|GreedCoin_)/.test(name)) return 'coin';
  if (/^HealingRing_/.test(name)) return 'heal';
  if (/^PickupSocket_/.test(name)) return 'sigil';
  if (name === 'TollPaymentSocket') return 'toll';
  if (/^(TunnelEntry|TunnelMidline|PassageReward)$/.test(name)) return 'passage';
  if (/^Relay [123].*pass center|^Streak [123].*scoring center/.test(name)) return 'sequence';
  if (/^Blue boost.*field axis/.test(name)) return 'boost';
  if (/^Orange brake.*field axis/.test(name)) return 'brake';
  if (name === 'COL_WishGate') return 'shield';
  if (name === 'COL_FastSwitch' || name === 'COL_SlowSwitch') return 'tune';
  if (name === 'RadarInterferenceField') return 'signal';
  return null;
}

class RushEncounter {
  constructor(planet) {
    this.planet = planet;
    this.reach = planet.radius * 4 + SHIP_RADIUS;
    this.contacts = [];
    this.triggers = [];
    this.step = 0;
    this.point = new THREE.Vector3();
    this.size = new THREE.Vector3();
    this.triangle = new THREE.Triangle();
    this.closest = new THREE.Vector3();
    const extra = MOVING_PARTS[planet.id];
    if (planet.model.body && !extra) return;
    const selected = new Set();
    planet.mesh.traverse(node => {
      const name = node.userData.name || node.name;
      if (planet.model.body && !extra.test(name)) return;
      const data = node.userData;
      const type = data.shape || data.collisionShape;
      if (planet.id === 74 && name.startsWith('COL_phase')) return;
      if (planet.id === 17 && /^Arm_.*__Contact_/.test(name) ||
          planet.id === 43 && /^Breaker .*lip volume/.test(name)) {
        this.contacts.push({node, name, shape:{type:'sphere',radius:.105}, effect:'damage'});
      }
      if (name.startsWith('COL_') && ['sphere','box','capsule'].includes(type)) {
        const shape = {type, radius: data.localRadius ?? data.radius, half: data.half,
          start: data.startYUp || data.start, end: data.endYUp || data.end};
        this.contacts.push({node, shape, effect: 'damage', graceUntilExit: data.graceUntilExit});
        if (name === 'COL_MainBody') this.hasBody = true;
      }
      if (/^Spine_.*__Tip$/.test(name)) {
        this.contacts.push({node, shape:{type:'sphere', radius:0.045}, effect:'damage'});
      }
      if (name === 'WanderCore') {
        this.hasBody = true;
        this.contacts.push({node, shape: {type:'sphere', radius:planet.model.radius}, effect:'damage'});
      }
      const effect = rushTrigger(name);
      if (effect) this.triggers.push({node, name, effect});
      for (const [response, pattern] of Object.entries(RUSH_PARTS)) {
        if (!pattern.test(name) && !(response === 'damage' && extra?.test(name))) continue;
        if (planet.id === 68 && response === 'pull' || planet.id === 17 || planet.id === 43) continue;
        node.traverse(part => {
          if (!part.isMesh || selected.has(part)) return;
          selected.add(part);
          if (!part.geometry.boundingBox) part.geometry.computeBoundingBox();
          this.contacts.push({node:part, effect:response, name, graceUntilExit:planet.id===74});
        });
      }
    });
  }

  near(pilot) {
    return Math.abs(pilot.position.z - this.planet.position.z) < this.reach;
  }

  update(pilot) {
    if (!this.triggers.length && !this.contacts.length) return;
    for (const trigger of this.triggers) {
      if (trigger.used || this.expired) continue;
      trigger.node.getWorldScale(this.size);
      if (this.size.length() < this.planet.scale * 0.025) continue;
      if(trigger.route)this.point.copy(trigger.route);
      else trigger.node.getWorldPosition(this.point);
      const radius = trigger.route ? .98 : trigger.effect === 'heal' ? 1.1 :
        SHIP_RADIUS + this.planet.scale * (trigger.effect === 'signal' ? 2 : .29);
      if (this.point.distanceToSquared(pilot.position) <= radius * radius) {
        this.activate(trigger, pilot);
      }
    }
    for (const part of this.contacts) {
      if (this.paid && part.name?.startsWith('TollLeaf_')) continue;
      if (part.name === 'Membrane_' + this.sigil) continue;
      if (this.planet.ability?.ignore(part)) {
        if(this.planet.id===74)part.inactive=true;
        continue;
      }
      const overlaps = this.touches(part, pilot.position);
      if (part.graceUntilExit) {
        // A shutter that reappears around the pilot is safe until they leave it.
        if (part.inactive && overlaps) part.grace = true;
        if (!overlaps) part.grace = false;
        part.inactive = this.size.length() < this.planet.scale * 0.025;
        if (part.grace) continue;
      }
      if (!overlaps) continue;
      if (this.planet.id === 96 || this.planet.id === 35) pilot.snaredUntil = pilot.distance + 12;
      else if (part.effect === 'damage' || this.planet.id === 29 || this.planet.id === 66) this.hit = true;
      else this.applyField(part.effect, pilot, part.node);
    }
  }

  touches(part, position) {
    const node = part.node;
    node.getWorldScale(this.size);
    const sx = Math.abs(this.size.x), sy = Math.abs(this.size.y), sz = Math.abs(this.size.z);
    if (Math.max(sx, sy, sz) < this.planet.scale * 0.015 || Math.min(sx,sy,sz) < 1e-7) return false;
    node.worldToLocal(this.point.copy(position));
    if (part.shape) return touchesShape(this.point, SHIP_RADIUS / Math.max(sx,sy,sz), part.shape);
    const geometry = node.geometry;
    if (geometry.boundingBox.distanceToPoint(this.point) > SHIP_RADIUS / Math.min(sx,sy,sz)) return false;
    // Test triangles in world units so a stretched ribbon or an open hoop retains its shape.
    const vertices = geometry.attributes.position, index = geometry.index;
    const count = index ? index.count : vertices.count;
    const tri = this.triangle;
    for (let i = 0; i < count; i += 3) {
      tri.a.fromBufferAttribute(vertices,index ? index.getX(i) : i).applyMatrix4(node.matrixWorld);
      tri.b.fromBufferAttribute(vertices,index ? index.getX(i+1) : i+1).applyMatrix4(node.matrixWorld);
      tri.c.fromBufferAttribute(vertices,index ? index.getX(i+2) : i+2).applyMatrix4(node.matrixWorld);
      tri.closestPointToPoint(position,this.closest);
      if (this.closest.distanceToSquared(position) <= SHIP_RADIUS * SHIP_RADIUS) return true;
    }
    return false;
  }

  applyField(effect, pilot, node) {
    pilot.fieldTime = 0.55;
    pilot.fieldSpeed = effect === 'boost' ? 1.35 : ['brake','slow'].includes(effect) ? 0.7 : 1;
    pilot.fieldX = pilot.fieldY = 0;
    if (effect !== 'push' && effect !== 'pull') return;
    node.getWorldPosition(this.point);
    const dx = pilot.position.x - this.point.x, dy = pilot.position.y - this.point.y;
    const strength = (effect === 'push' ? 2 : -2) / Math.max(0.1,Math.hypot(dx,dy));
    pilot.fieldX = dx * strength;
    pilot.fieldY = dy * strength;
  }

  activate(trigger, pilot) {
    const {effect, name, node} = trigger;
    if (effect === 'coin') { pilot.coinsCollected++; node.visible = false; playPickup(); }
    if (effect === 'heal') pilot.health = Math.min(pilot.maxHealth, pilot.health + 1);
    if (effect === 'shield') {
      if (pilot.coinsCollected < 2) return;
      pilot.coinsCollected -= 2;
      pilot.shieldCharges++;
      this.planet.damagedShip = true;
    }
    if (effect === 'coin' && this.planet.id === 97) this.countdown ??= 1.4;
    if (effect === 'coin' && this.planet.id === 98) this.planet.mixer.timeScale = Math.min(2.3,this.planet.mixer.timeScale+.4);
    if (effect === 'tune') this.planet.mixer.timeScale = name === 'COL_FastSwitch' ? 1.5 : 0.65;
    if (effect === 'boost' || effect === 'brake') this.applyField(effect,pilot,node);
    if (effect === 'sigil') {
      this.sigil = name.split('_')[1];
      this.planet.mesh.traverse(part => {
        const id = part.userData.name || part.name;
        if (id.startsWith('Membrane_')) part.visible = id !== 'Membrane_' + this.sigil;
      });
    }
    if (effect === 'signal') pilot.radarLostUntil = pilot.distance + 8;
    if (effect === 'toll') {
      if (pilot.coinsCollected < 2) {
        pilot.encounterMessage = 'Toll requires 2 run coins';
        pilot.encounterMessageUntil = pilot.distance + 8;
        return;
      }
      pilot.coinsCollected -= 2;
      this.paid = true;
      this.planet.mesh.traverse(part => {
        if ((part.userData.name || part.name).startsWith('TollLeaf_')) part.visible = false;
      });
    }
    if (effect === 'sequence' || effect === 'passage') {
      const order = effect === 'passage' ? ['TunnelEntry','TunnelMidline','PassageReward'].indexOf(name)+1 : Number(name.match(/[123]/)[0]);
      if (order !== this.step + 1) return;
      this.step = order;
      if (order === 3 && effect === 'passage') pilot.coinsCollected += 3;
      if (effect === 'sequence') pilot.encounterScore += order * 5;
    }
    const messages = {
      toll: 'Toll paid | Gate open', boost: 'Boost lane', brake: 'Brake lane',
      heal: 'Healing ring', shield: 'Shield charge gained', signal: 'Radar offline'
    };
    const message = messages[effect] || (effect === 'sigil' && this.sigil + ' gate open') ||
      (effect === 'sequence' && 'Relay ' + this.step + '/3');
    if (message) {
      pilot.encounterMessage = message;
      pilot.encounterMessageUntil = pilot.distance + 8;
    }
    trigger.used = true;
  }
}
