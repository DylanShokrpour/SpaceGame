// AI-assisted planet loading and solid-body collision checks.
const planetLoader = new THREE.GLTFLoader();
const ZERO_CENTER = [0, 0, 0];

class Planet {
  constructor(model, x, y, z) {
    this.model = model;
    this.position = new THREE.Vector3(x, y, z);
    this.radius = random(2.2, 3.2);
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
      if (this.request.signal.aborted || ship.position.z - this.position.z < MIN_WARNING_DISTANCE) {
        this.remove();
        return;
      }
      const bounds = new THREE.Box3().setFromObject(this.mesh);
      const extent = Math.max(this.model.radius, ...bounds.min.toArray().map(Math.abs),
        ...bounds.max.toArray().map(Math.abs));
      this.scale = this.radius / extent;
      this.mesh.scale.setScalar(this.scale);
      this.mesh.position.copy(this.position);
      cacheFixedHazardTransforms(this.mesh, gltf.animations);
      world.scene.object3D.add(this.mesh);
      this.bodyGroups = this.bindBodyShapes();
      this.mixer = new THREE.AnimationMixer(this.mesh);
      if (gltf.animations.length) this.mixer.clipAction(gltf.animations[0]).play();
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

  update(seconds) {
    this.passed = ship.position.z < this.position.z - this.radius;
    if (this.mixer) this.mixer.update(seconds);
  }

  touchesShip() {
    if (!this.mesh || this.damagedShip) return false;
    const p = ship.position;
    const reach = this.radius + SHIP_RADIUS;
    if (Math.abs(p.z - this.position.z) > reach ||
        Math.abs(p.x - this.position.x) > reach ||
        Math.abs(p.y - this.position.y) > reach) return false;
    if (!this.model.body) {
      const contactDistance = this.model.radius * this.scale + SHIP_RADIUS;
      return p.distanceToSquared(this.position) <= contactDistance * contactDistance;
    }
    // Each authored volume uses its own node's coordinates, including animated nodes.
    for (const [node, shapes] of this.bodyGroups) {
      node.worldToLocal(this.localPoint.copy(p));
      node.getWorldScale(this.nodeScale);
      const radius = SHIP_RADIUS / Math.max(this.nodeScale.x, this.nodeScale.y, this.nodeScale.z);
      for (const shape of shapes) {
        if (touchesShape(this.localPoint, radius, shape)) return true;
      }
    }
    return false;
  }

  remove() {
    this.request.abort();
    if (!this.mesh) return;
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