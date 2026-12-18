// AI-assisted shared coin artwork and flight paths.
const COIN_RADIUS = 0.28;
const PICKUP_RADIUS = COIN_RADIUS + SHIP_RADIUS;
const coins = [];
let coinTemplate;
let pickupAudio;
let lastChime = -1;

function prepareCoins() {
  const gold = new THREE.MeshStandardMaterial({ color: 0xffbc28, emissive: 0x724000, flatShading: true });
  const rim = new THREE.MeshBasicMaterial({ color: 0xffdf73 });
  coinTemplate = new THREE.Group();
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(COIN_RADIUS, COIN_RADIUS, 0.08, 12), gold);
  disc.rotation.x = Math.PI / 2;
  coinTemplate.add(disc);
  const ring = new THREE.TorusGeometry(0.22, 0.018, 4, 12);
  for (const z of [-0.045, 0.045]) {
    const edge = new THREE.Mesh(ring, rim);
    edge.position.z = z;
    coinTemplate.add(edge);
  }
  // Browsers enable audio after the first user gesture.
  window.addEventListener('pointerdown', enablePickupAudio);
  window.addEventListener('keydown', enablePickupAudio);
}

function enablePickupAudio() {
  if (!window.AudioContext) return;
  if (!pickupAudio) pickupAudio = new AudioContext();
  if (pickupAudio.state === 'suspended') pickupAudio.resume().catch(() => {});
}

function playPickup() {
  if (!pickupAudio || pickupAudio.state !== 'running') return;
  const now = pickupAudio.currentTime;
  if (now - lastChime < 0.1) return;
  lastChime = now;
  const tone = pickupAudio.createOscillator();
  const volume = pickupAudio.createGain();
  tone.frequency.setValueAtTime(740, now);
  tone.frequency.exponentialRampToValueAtTime(1110, now + 0.07);
  volume.gain.setValueAtTime(0.06, now);
  volume.gain.exponentialRampToValueAtTime(0.001, now + 0.10);
  tone.connect(volume).connect(pickupAudio.destination);
  tone.start(now);
  tone.stop(now + 0.10);
}

class Coin {
  constructor(x, y, z) {
    this.mesh = coinTemplate.clone(); // Mesh clones share the template's geometry and materials.
    this.position = createVector(x, y, z);
    this.mesh.position.set(x, y, z);
    this.radius = PICKUP_RADIUS + 0.6 + 0.35 * equipmentTier('cockpit-tech');
    this.collected = false;
    world.scene.object3D.add(this.mesh);
  }

  update(seconds) {
    this.mesh.rotation.y += seconds * 1.8;
    this.mesh.position.copy(this.position); // Visual follows gameplay state.
    const point = this.position;
    if (Math.abs(ship.position.z - point.z) <= this.radius &&
        rushDistanceSquared(ship.position, point) <= this.radius * this.radius) this.collect();
  }

  collect() {
    if (this.collected) return;
    this.collected = true;
    ship.coinsCollected++;
    registerCoinCombo();
    playPickup();
    this.remove();
  }

  remove() {
    this.mesh.removeFromParent();
  }
}

function spawnCoinRoutes(planet) {
  // Both trails fit in a 12-meter stretch. Neighboring planets are at least 22 meters apart.
  const center = planet.position;
  const side = center.x >= launchPosition.x ? 1 : -1;
  // Leave a trail past the actual silhouette, instead of always rewarding the wall.
  const safeX = launchPosition.x + constrain(center.x-launchPosition.x-side*(planet.radius+2),
    -FLIGHT_HALF_WIDTH+.6, FLIGHT_HALF_WIDTH-.6);
  if (canReachTrail(safeX, center.y, center.z + 4)) {
    for (let i = -1; i <= 1; i++) coins.push(new Coin(safeX, center.y, center.z - i * 4));
  }

  // Skim the solid core of round worlds. For moving compound shapes, skirt the outer extent.
  const bodyWidth = planet.model.body ? planet.radius : planet.scale * planet.model.radius;
  const closeX = center.x + side * (bodyWidth + SHIP_RADIUS + COIN_RADIUS + 0.1);
  if (Math.abs(closeX-launchPosition.x)>FLIGHT_HALF_WIDTH-.4 || !canReachTrail(closeX, center.y, center.z + 6)) return;
  const bonus = random() < 0.2;
  const count = bonus ? 7 : 5;
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const y = center.y + (bonus ? Math.sin(t * Math.PI) * 1.25 : 0);
    coins.push(new Coin(closeX, y, center.z + 6 - 12 * t));
  }
}

function canReachTrail(x, y, firstZ) {
  const distanceAhead=ship.position.z-firstZ;
  if(distanceAhead<=0)return false;
  const secondsAhead=distanceAhead/ship.forwardSpeed(ship.distance+distanceAhead);
  const steeringDistance = Math.hypot(x - ship.position.x, y - ship.position.y);
  return steeringDistance <= secondsAhead * STEERING_SPEED;
}

function updateCoins(seconds) {
  updateCoinCombo(seconds);
  for (let i = coins.length - 1; i >= 0; i--) {
    const coin = coins[i];
    coin.update(seconds);
    if (coin.collected || ship.position.z < coin.position.z - coin.radius) {
      coin.remove();
      coins.splice(i, 1);
    }
  }
}
