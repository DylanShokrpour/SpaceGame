// space-chase.js - Jack
// Random pirate chase event during normal flight, inspired by the aerial chases in Split Fiction.
//   1. warning: "PIRATES INCOMING", the camera slowly pulls back to third person
//   2. chase: planets and coins disappear, the ship speeds up through an asteroid field
//      (shoot the rocks in your way or lose health), pirates catch up from behind,
//      fly beside the ship and fire glowing shots at it.
//      The closest asteroid ahead gets a red ring.
//      Tap SPACE to fire a Star Wars style blaster bolt. Bolts aim at the ringed asteroid;
//      with no ring they fly straight ahead. Bolts hit any asteroid or pirate they touch.
//   3. escape: the ship slows down, the camera eases back into the cockpit
// More materials collected on planets = more pirates next time.
// Shapes use Professor Kapp's aframep5 library (Box, Cone, Dodecahedron, ...) like in class.
// The starting structure of this file was workshopped with Claude on 11/27/2026.

// ---------- settings ----------
let CHASE_LENGTH = 14;          // whole event in seconds (warning + chase + escape)
let WARNING_TIME = 2;           // seconds of "PIRATES INCOMING" before the chase
let RAMP_TIME = 2;              // seconds to speed up / slow down
let CHASE_BOOST = 10;           // extra forward speed in the middle of the chase (m/s)
let MAX_PIRATES = 4;
let CHARGE_TIME = 0.95;           // pirate nose glows this long before each shot
let SHOT_SPEED = 18;            // pirate shot speed (m/s)
let FIRE_RATE = 0.12;           // shortest time between two shots (tap SPACE for each shot)
let BOLT_SPEED = 80;            // blaster bolt speed (m/s)
let ASTEROID_MIN_DISTANCE = 55;  // how far ahead new asteroids appear (m)
let ASTEROID_MAX_DISTANCE = 75;
let FIRST_CHASE_MIN = 350;      // the first chase happens somewhere between these distances (m)
let FIRST_CHASE_MAX = 600;
let NEXT_CHASE_MIN = 700;       // distance between chases (m)
let NEXT_CHASE_MAX = 1100;

let THIRD_PERSON_BACK = 7;      // camera distance behind the ship (m)
let THIRD_PERSON_UP = 2;        // camera height above the ship (m)
let CAMERA_SPEED = 1.2;         // how fast the camera moves between views (1 = one second)

// ---------- state ----------
let chaseActive = false;
let chaseTimer = 0;
let chaseCargo = 0;             // materials collected since the last chase (adds pirates)
let nextChaseDistance = 0;
let chaseRun = null;            // which run the schedule belongs to

let bolts = [];                 // player blaster bolts
let spaceWasDown = false;       // to fire once per key press
let currentTarget = null;       // what the red ring is on
let targetRing;                 // the red ring
let asteroids = [];
let pirates = [];
let shots = [];                 // pirate shots

let shootCooldown = 0;
let asteroidTimer = 0;
let chaseBanner;                // DOM text at the top of the screen

let cameraAmount = 0;           // 0 = cockpit view, 1 = third person (what is applied now)
let cameraTarget = 0;           // where the camera is heading

// ---------- asteroid physics ----------
// Asteroid physics, rock shapes, explosions and pirate dodging were workshopped with Claude on 12/7/2026
// (rock sizes and the rules for what each rock does were designed by Jack).
let PHYSICS_DEBUG = false;      // true draws red outlines around every physics body
let ASTEROID_LIFETIME = 15;     // seconds; rocks knocked off to the side never get behind the ship
let BOLT_PUSH = 2;              // impulse from one bolt: sends pebbles flying, barely moves boulders
let SHIP_RAM = 3;               // impulse when the ship rams a rock (same idea: heavy rocks hardly move)
let PIRATE_RAM = 6;             // impulse when a pirate crashes into a rock
let PIRATE_ROCK_CHANCE = 0.35;  // chance of an extra rock on a pirate's path at each spawn
let PEBBLES_TO_KILL = 2;        // pebbles a pirate survives one of; bigger rocks destroy it at once

// rock surface: "Moon Meteor 02" by Poly Haven, CC0 (https://polyhaven.com/a/moon_meteor_02)
let ROCK_TEXTURE = 'textures/moon_meteor_02_diff_1k.jpg';
let ROCK_NORMALS = 'textures/moon_meteor_02_nor_gl_1k.jpg';
let rockMap = null;             // the textures once loaded (rocks still look rocky without them)
let rockNormalMap = null;
let chunkShapes = [];           // a few small rock shapes shared by every rock burst
let dustShape = null;
let boomShapes = null;          // shared shapes for pirate explosions

let physicsReady = false;
let knockX = 0;                 // ship thrown sideways after a hit (m/s), fades out
let knockY = 0;
let knockZ = 0;                 // ship pushed back after a hit (m/s), fades out
let shakeStrength = 0;          // camera shake, fades out
let shakeX = 0;                 // shake offset applied last frame (taken off again next frame)
let shakeY = 0;
let explosions = [];            // pirate explosions and rock bursts


// =====================================================
// start / stop
// =====================================================

function startChase(pirateCount) {
  if (chaseActive == true) {
    return;
  }
  chaseActive = true;
  chaseTimer = 0;

  // physics: no gravity in space
  if (!physicsReady && AFRAME.systems.physics) {
    world.setPhysics({ gravity: 0, debug: PHYSICS_DEBUG });
    physicsReady = true;
  }
  knockX = 0;
  knockY = 0;
  knockZ = 0;
  asteroidTimer = 0;

  // pirates start behind the ship and catch up during the warning
  for (let i = 0; i < pirateCount; i++) {
    let side = 1;
    if (i % 2 == 0) {
      side = -1;
    }
    pirates.push(new Pirate(side, i));
  }

  // DOM banner
  if (!chaseBanner) {
    chaseBanner = createDiv('');
    chaseBanner.style('position', 'fixed');
    chaseBanner.style('top', '60px');
    chaseBanner.style('width', '100%');
    chaseBanner.style('text-align', 'center');
    chaseBanner.style('color', 'rgb(255, 90, 90)');
    chaseBanner.style('font-size', '28px');
    chaseBanner.style('font-weight', 'bold');
    chaseBanner.style('pointer-events', 'none');
  }
  chaseBanner.show();
  // Survey readouts restore this attribute; p5 hide() would leave display:none.
  byId('survey-hud').hidden = true;
  showNormalSpace(false);

  cameraTarget = 1;
  // TODO: alarm sound
}

// escaped = true when the player survived
function endChase(escaped) {
  chaseActive = false;
  for (let i = 0; i < bolts.length; i++) {
    world.remove(bolts[i].shape);
  }
  for (let i = 0; i < asteroids.length; i++) {
    asteroids[i].remove();
  }
  for (let i = 0; i < explosions.length; i++) {
    explosions[i].remove();
  }
  explosions = [];
  for (let i = 0; i < pirates.length; i++) {
    world.remove(pirates[i].body);
  }
  for (let i = 0; i < shots.length; i++) {
    world.remove(shots[i].shape);
  }
  bolts = [];
  currentTarget = null;
  if (targetRing) {
    targetRing.hide();
  }
  asteroids = [];
  pirates = [];
  shots = [];
  chaseCargo = 0;
  knockX = 0;
  knockY = 0;
  knockZ = 0;
  shakeStrength = 0;
  updateShake(0);     // takes the last shake offset off the camera

  showNormalSpace(true);

  // planets and coins were paused, start spawning them again a little ahead
  if (nextPlanetDistance < ship.distance + 60) {
    nextPlanetDistance = ship.distance + 60;
  }
  nextChaseDistance = ship.distance + random(NEXT_CHASE_MIN, NEXT_CHASE_MAX);

  cameraTarget = 0;
  if (escaped == true) {
    if(battleOnly){
      battleOnly=false;
      moveCamera(-cameraAmount);
      queueMicrotask(async()=>{await finishRun();if(!shipyardOpen)await openShipyard();});
    }
    chaseBanner.html('ESCAPED!');
    setTimeout(hideChaseBanner, 2000);
    // the camera eases back in updateCamera()
  } else {
    // game over or shipyard: jump straight back to the cockpit
    moveCamera(0 - cameraAmount);
    hideChaseBanner();
  }
}

// hide / show planets, coins and the nearby survey planet during the chase
function showNormalSpace(visible) {
  for (let i = 0; i < planets.length; i++) {
    if (planets[i].mesh) {
      planets[i].mesh.visible = visible;
    }
  }
  for (let i = 0; i < coins.length; i++) {
    coins[i].mesh.visible = visible;
  }
  if (survey) {
    survey.root.visible = visible;
  }
}

// game over / shipyard: stop everything and put the camera back in the cockpit right away
function stopChaseNow() {
  if (chaseActive == true) {
    endChase(false);
  }
  cameraTarget = 0;
  moveCamera(0 - cameraAmount);
}

function hideChaseBanner() {
  if (chaseActive == false) {
    chaseBanner.hide();
  }
}


// =====================================================
// called every frame from draw() during normal flight
// =====================================================
function updateChase(seconds) {
  updateCamera(seconds);

  if (chaseActive == false) {
    checkForChase();
    return;
  }

  chaseTimer += seconds;
  if (chaseTimer > CHASE_LENGTH) {
    endChase(true);
    return;
  }

  // no other space event (meteors, black hole...) during the chase
  if (nextPhenomenon < ship.distance + 100) {
    nextPhenomenon = ship.distance + 100;
  }

  updateBanner();
  speedBoost(seconds);
  applyKnockback(seconds);
  updateShake(seconds);
  updateShooting(seconds);
  spawnAsteroids(seconds);
  updateTarget();
  updateBolts(seconds);
  updateAsteroids(seconds);
  updatePirates(seconds);
  updateShots(seconds);
  updateExplosions(seconds);
}

// testing: press P during normal space flight to start a chase right away
function testChase() {
  if (survey && survey.active) {
    return;   // not while flying around a planet
  }
  startChase(3);
}

// start a chase when the ship has flown far enough
function checkForChase() {
  // new run: plan the first chase
  if (chaseRun != ship) {
    chaseRun = ship;
    nextChaseDistance = random(FIRST_CHASE_MIN, FIRST_CHASE_MAX);
  }
  // wait if another space event is happening
  if (spaceEvent) {
    return;
  }
  if (ship.distance > nextChaseDistance) {
    startChase(min(1 + chaseCargo, MAX_PIRATES));
  }
}

function updateBanner() {
  if (chaseTimer < WARNING_TIME) {
    chaseBanner.html('WARNING: PIRATES INCOMING!<br><span style="font-size:18px">Press SPACE to shoot</span>');
  } else {
    let timeLeft = Math.ceil(CHASE_LENGTH - chaseTimer);
    chaseBanner.html('PIRATES: ' + pirates.length + '   |   escape in ' + timeLeft + 's' +
                     '<br><span style="font-size:16px; opacity:0.8">SPACE: fire</span>');
  }
}

// 0 at the start and end of the chase, 1 in the middle
function chaseStrength() {
  let rampUp = (chaseTimer - WARNING_TIME) / RAMP_TIME;
  let rampDown = (CHASE_LENGTH - chaseTimer) / RAMP_TIME;
  return constrain(min(rampUp, rampDown), 0, 1);
}

// speed up smoothly by moving the camera rig further forward
function speedBoost(seconds) {
  let extra = CHASE_BOOST * chaseStrength() * seconds;
  world.camera.nudgePosition(0, 0, -extra);
  ship.distance += extra;
  ship.peakDistance=Math.max(ship.peakDistance,ship.distance);
  ship.position.z -= extra;
}

// current forward speed (used to aim pirate shots)
function shipSpeed() {
  return ship.forwardSpeed() + CHASE_BOOST * chaseStrength();
}


// =====================================================
// third person camera
// The ship model is attached to the camera rig, so moving only the camera
// back and up lets the player see their own ship from behind.
// ship.position and the collisions do not change.
// =====================================================
function updateCamera(seconds) {
  let target = cameraTarget;
  // stay in the cockpit in a VR headset (third person can cause motion sickness)
  if (world.scene.is('vr-mode')) {
    target = 0;
  }
  let step = CAMERA_SPEED * seconds;
  let next = cameraAmount;
  if (cameraAmount < target) {
    next = min(cameraAmount + step, target);
  } else if (cameraAmount > target) {
    next = max(cameraAmount - step, target);
  }
  moveCamera(next - cameraAmount);
}

// move the camera by part of the full third person offset
function moveCamera(change) {
  if (change == 0) {
    return;
  }
  // ease in and out so the start and end of the move are soft
  let before = easeInOut(cameraAmount);
  cameraAmount = cameraAmount + change;
  let after = easeInOut(cameraAmount);
  let cam = world.camera.cameraEl.object3D;
  cam.position.z += (after - before) * THIRD_PERSON_BACK;
  cam.position.y += (after - before) * THIRD_PERSON_UP;
}

function easeInOut(t) {
  return t * t * (3 - 2 * t);
}


// =====================================================
// targeting + laser (SPACE)
// =====================================================

// closest asteroid in front of the ship, or null if there is none (pirates are aimed by hand)
function findTarget() {
  let best = null;
  let bestDistance = 90;     // ignore targets further than this
  for (let i = 0; i < asteroids.length; i++) {
    let a = asteroids[i];
    if (a.getZ() < ship.position.z - 3) {
      let d = dist(ship.position.x, ship.position.y, ship.position.z, a.getX(), a.getY(), a.getZ());
      if (d < bestDistance) {
        bestDistance = d;
        best = a;
      }
    }
  }
  return best;
}

// put the red ring on the closest asteroid
function updateTarget() {
  if (!targetRing) {
    targetRing = new AFrameP5.Ring({
      x: 0, y: 0, z: 0,
      radiusInner: 0.9, radiusOuter: 1,
      red: 255, green: 40, blue: 40,
      side: 'double'
    });
    world.add(targetRing);
  }

  currentTarget = findTarget();
  if (currentTarget == null) {
    targetRing.hide();
    return;
  }
  targetRing.show();
  targetRing.setPosition(currentTarget.getX(), currentTarget.getY(), currentTarget.getZ());
  let size = currentTarget.ringSize();
  // small pulse so it is easy to notice
  size = size * (1 + sin(frameCount * 0.3) * 0.08);
  targetRing.setScale(size, size, size);
  targetRing.lookAtUser();
}

function updateShooting(seconds) {
  shootCooldown -= seconds;
  let spaceDown = keyIsDown('Space') || battleTrigger;
  battleTrigger=false;
  // only fire on the moment SPACE goes down (tap to shoot, holding does nothing)
  if (spaceDown && spaceWasDown == false && shootCooldown <= 0) {
    shootCooldown = FIRE_RATE;
    // bolts leave from the left and right cannon, one after the other
    let side = 0.6;
    if (bolts.length % 2 == 0) {
      side = -0.6;
    }
    let x = ship.position.x + side;
    let y = ship.position.y - 0.3;
    let z = ship.position.z - 1.5;

    // aim: at the ringed asteroid (with a little lead), or straight ahead
    let aimX = x;
    let aimY = y;
    let aimZ = z - 60;
    if (currentTarget != null) {
      let d = dist(x, y, z, currentTarget.getX(), currentTarget.getY(), currentTarget.getZ());
      let travelTime = d / BOLT_SPEED;
      aimX = currentTarget.getX();
      aimY = currentTarget.getY();
      aimZ = currentTarget.getZ() + currentTarget.speed * travelTime;
    }
    bolts.push(new Bolt(x, y, z, aimX, aimY, aimZ));
    gameAudio?.shoot();
  }
  spaceWasDown = spaceDown;
}

// move bolts and check what they hit
// bolts are fast, so each frame is split into 4 small steps (otherwise a bolt
// could jump right over a small asteroid between two frames)
function updateBolts(seconds) {
  for (let i = bolts.length - 1; i >= 0; i--) {
    let b = bolts[i];
    let hit = false;
    for (let step = 0; step < 4; step++) {
      if (hit == false) {
        b.move(seconds / 4);
        hit = boltHits(b);
      }
    }
    if (hit == true || b.isGone()) {
      // TODO: small spark where it hit
      world.remove(b.shape);
      bolts.splice(i, 1);
    }
  }
}

// damage the first asteroid or pirate the bolt touches, true if it hit something
function boltHits(b) {
  for (let j = 0; j < asteroids.length; j++) {
    let a = asteroids[j];
    if (dist(b.getX(), b.getY(), b.getZ(), a.getX(), a.getY(), a.getZ()) < a.size + 0.3) {
      a.health -= 1;
      a.flash();
      // a few chips knocked off where the bolt hit
      if (explosions.length < 25) {
        explosions.push(new RockBurst(b.getX(), b.getY(), b.getZ(), 0.6, a.color(), 3, 0.6));
      }
      // push along the bolt's path at the spot it hit, so the rock also spins;
      // the same push sends a pebble flying but barely moves a boulder
      let speed = sqrt(b.vx * b.vx + b.vy * b.vy + b.vz * b.vz);
      a.shape.applyImpulse(b.vx / speed * BOLT_PUSH, b.vy / speed * BOLT_PUSH, b.vz / speed * BOLT_PUSH,
                           { x: b.getX(), y: b.getY(), z: b.getZ() });
      return true;
    }
  }
  for (let j = 0; j < pirates.length; j++) {
    let p = pirates[j];
    if (dist(b.getX(), b.getY(), b.getZ(), p.getX(), p.getY(), p.getZ()) < 1.8) {
      p.health -= 1;
      p.flash();
      return true;
    }
  }
  return false;
}


// =====================================================
// asteroids
// =====================================================
function spawnAsteroids(seconds) {
  // no new asteroids near the end, so the field clears before the escape
  if (chaseTimer > CHASE_LENGTH - RAMP_TIME) {
    return;
  }
  asteroidTimer -= seconds;
  if (asteroidTimer <= 0) {
    // most rocks are aimed at the player's lane, so they have to be shot or dodged
    let x = ship.position.x + random(-4, 4);
    let y = ship.position.y + random(-3, 3);
    x = constrain(x, launchPosition.x - FLIGHT_HALF_WIDTH, launchPosition.x + FLIGHT_HALF_WIDTH);
    y = constrain(y, launchPosition.y - FLIGHT_HALF_HEIGHT, launchPosition.y + FLIGHT_HALF_HEIGHT);
    let z = ship.position.z - random(ASTEROID_MIN_DISTANCE, ASTEROID_MAX_DISTANCE);   // far ahead, out of the way of the ship
    spawnRock(chooseRockType(), x, y, z);
    // an extra rock right on a pirate's path: it has to dodge it or crash (pebbles are too small to dodge)
    if (random() < PIRATE_ROCK_CHANCE) {
      let ahead = [];
      for (let p of pirates) {
        if (p.isAheadOfPlayer()) {
          ahead.push(p);
        }
      }
      if (ahead.length > 0) {
        let p = random(ahead);
        spawnRock(chooseRockType(), p.getX() + random(-1, 1), p.getY() + random(-1, 1), z - random(0, 10));
      }
    }
    // few during the warning, many during the chase
    if (chaseTimer < WARNING_TIME) {
      asteroidTimer = random(0.6, 1.0);
    } else {
      asteroidTimer = random(0.2, 0.4);
    }
  }
}

// load the rock textures once
function loadRockTextures() {
  let loader = new THREE.TextureLoader();
  loader.load(ROCK_TEXTURE, function (texture) {
    texture.colorSpace = THREE.SRGBColorSpace;
    rockMap = texture;
  }, undefined, function () {
    console.warn('Rock texture missing: ' + ROCK_TEXTURE);
  });
  loader.load(ROCK_NORMALS, function (texture) {
    rockNormalMap = texture;
  }, undefined, function () {
    console.warn('Rock normal map missing: ' + ROCK_NORMALS);
  });
}
loadRockTextures();

// a lumpy rock: a round shape whose points are pushed in and out by Perlin noise, then squashed.
// Every call gives a new shape, so no two rocks look the same.
function makeRockGeometry(detail) {
  let geometry = new THREE.IcosahedronGeometry(1, detail);
  let points = geometry.attributes.position;
  let seed = random(1000);
  let stretchX = random(0.75, 1.25);
  let stretchY = random(0.7, 1.1);
  let stretchZ = random(0.8, 1.3);
  let v = new THREE.Vector3();
  for (let i = 0; i < points.count; i++) {
    v.fromBufferAttribute(points, i);
    // the noise depends only on the point's position, so corners shared by faces move together
    let bump = 0.75 + 0.5 * noise(v.x * 1.5 + seed, v.y * 1.5 + seed, v.z * 1.5 + seed);
    v.multiplyScalar(bump);
    points.setXYZ(i, v.x * stretchX, v.y * stretchY, v.z * stretchZ);
  }
  geometry.computeVertexNormals();   // flat faces: a chiseled, rocky look
  return geometry;
}

function makeRockMaterial(red, green, blue) {
  return new THREE.MeshStandardMaterial({
    color: new THREE.Color(red / 255, green / 255, blue / 255),
    map: rockMap ?? null,
    normalMap: rockNormalMap ?? null,
    roughness: 1,
    metalness: 0,
    flatShading: true
  });
}

// 40% pebbles, 45% rocks, 15% boulders
function chooseRockType() {
  let type = 'rock';
  let r = random(100);
  if (r < 40) {
    type = 'pebble';
  } else if (r > 85) {
    type = 'boulder';
  }
  return type;
}

// add a rock unless it would start inside another one (physics would blast them apart)
function spawnRock(type, x, y, z) {
  let room = 1.5;
  if (type == 'boulder') {
    room = 4;
  }
  for (let i = 0; i < asteroids.length; i++) {
    let a = asteroids[i];
    if (dist(x, y, z, a.getX(), a.getY(), a.getZ()) < a.size + room) {
      return;
    }
  }
  asteroids.push(new Asteroid(type, x, y, z));
}

function updateAsteroids(seconds) {
  for (let i = asteroids.length - 1; i >= 0; i--) {
    let a = asteroids[i];
    a.update(seconds);

    // damage uses distance, not the physics callback: the ship jumps a long way in a slow frame
    if (a.hitShip == false && a.hitsShip()) {
      a.hitShip = true;   // one rock only hurts once
      rockHitsShip(a);
    }

    if (a.health <= 0) {
      breakRock(a);
    }
    if (a.health <= 0 || a.isGone()) {
      a.remove();   // also takes it out of the physics simulation
      asteroids.splice(i, 1);
    }
  }
}

// a rock shot to pieces: chunks of the same rock and dust.
// A boulder also splits into three real (physics) rocks that keep flying at you.
function breakRock(a) {
  let chunks = 6;
  if (a.type == 'rock') {
    chunks = 10;
  } else if (a.type == 'boulder') {
    chunks = 16;
  }
  explosions.push(new RockBurst(a.getX(), a.getY(), a.getZ(), a.size, a.color(), chunks, 1.6));
  if (a.type == 'boulder') {
    for (let k = 0; k < 3; k++) {
      let dir = p5.Vector.random3D();
      let piece = new Asteroid('rock',
        a.getX() + dir.x * a.size * 0.5, a.getY() + dir.y * a.size * 0.5, a.getZ() + dir.z * a.size * 0.5,
        a.size * 0.35);
      if(piece.drift)piece.drift.set(dir.x*3,dir.y*3,a.speed+dir.z*3);
      else piece.shape.setVelocity(dir.x * 3, dir.y * 3, a.speed + dir.z * 3);
      asteroids.push(piece);
    }
    shakeStrength = max(shakeStrength, 0.12);
  }
}

// what a rock does to the ship depends on its kind (see the Asteroid constructor)
function rockHitsShip(a) {
  if (a.damage == true) {
    damageRushShip();
  }
  if (a.knock > 0) {
    // throw the ship away from the rock, and push it back: a big rock stops you for a moment
    let dx = ship.position.x - a.getX();
    let dy = ship.position.y - a.getY();
    let d = sqrt(dx * dx + dy * dy);
    if (d < 0.01) {
      dx = random([-1, 1]);
      dy = 0;
      d = 1;
    }
    knockX = dx / d * a.knock;
    knockY = dy / d * a.knock;
    knockZ = a.pushBack;
  }
  shakeStrength = max(shakeStrength, a.shake);
  // the ship rams the rock: the same push sends a pebble flying and hardly moves a boulder
  a.pushAwayFrom(ship.position.x, ship.position.y, ship.position.z, SHIP_RAM);
}

// slide the ship (and the camera with it) while the knockback fades out
function applyKnockback(seconds) {
  if (knockX == 0 && knockY == 0 && knockZ == 0) {
    return;
  }
  let nextX = constrain(ship.x + knockX * seconds, -FLIGHT_HALF_WIDTH, FLIGHT_HALF_WIDTH);
  let nextY = constrain(ship.y + knockY * seconds, -FLIGHT_HALF_HEIGHT, FLIGHT_HALF_HEIGHT);
  let dx = nextX - ship.x;
  let dy = nextY - ship.y;
  let dz = knockZ * seconds;      // +z is backwards: the ship loses a little ground
  ship.x = nextX;
  ship.y = nextY;
  ship.position.x += dx;
  ship.position.y += dy;
  ship.position.z += dz;
  ship.distance -= dz;
  world.camera.nudgePosition(dx, dy, dz);
  knockX = lerp(knockX, 0, 4 * seconds);
  knockY = lerp(knockY, 0, 4 * seconds);
  knockZ = lerp(knockZ, 0, 3 * seconds);
  if (abs(knockX) < 0.1 && abs(knockY) < 0.1 && abs(knockZ) < 0.1) {
    knockX = 0;
    knockY = 0;
    knockZ = 0;
  }
}

// shake the camera a little; last frame's offset is taken off first so the camera never drifts
function updateShake(seconds) {
  let cam = world.camera.cameraEl.object3D;
  cam.position.x -= shakeX;
  cam.position.y -= shakeY;
  shakeX = 0;
  shakeY = 0;
  // no shaking in a headset (motion sickness)
  if (shakeStrength < 0.005 || world.scene.is('vr-mode')) {
    shakeStrength = 0;
    return;
  }
  shakeX = random(-1, 1) * shakeStrength;
  shakeY = random(-1, 1) * shakeStrength;
  cam.position.x += shakeX;
  cam.position.y += shakeY;
  shakeStrength = lerp(shakeStrength, 0, 6 * seconds);
}

function updateExplosions(seconds) {
  for (let i = explosions.length - 1; i >= 0; i--) {
    explosions[i].update(seconds);
    if (explosions[i].isDone()) {
      explosions[i].remove();
      explosions.splice(i, 1);
    }
  }
}


// =====================================================
// pirates and their shots
// =====================================================
function updatePirates(seconds) {
  for (let i = pirates.length - 1; i >= 0; i--) {
    let p = pirates[i];
    p.update(seconds);

    if (p.readyToFire()) {
      shots.push(new PirateShot(p));
    }

    // flying into a rock or boulder destroys a pirate at once; pebbles take two hits
    let rock = p.touchingRock();
    if (rock != null) {
      p.rocksHit.push(rock);    // each rock only counts once
      rock.pushAwayFrom(p.getX(), p.getY(), p.getZ(), PIRATE_RAM);
      if (rock.type == 'pebble') {
        p.pebbleHits += 1;
        p.flash();
        explosions.push(new RockBurst(rock.getX(), rock.getY(), rock.getZ(), 0.5, rock.color(), 4, 0.6));
        if (p.pebbleHits >= PEBBLES_TO_KILL) {
          p.health = 0;
        }
      } else {
        p.health = 0;
      }
    }

    if (p.health <= 0) {
      recordEnemyDefeat();
      ship.coinsCollected += 2;   // reward for taking a pirate down (shot or crashed)
      // TODO: explosion sound
      explosions.push(new Explosion(p.getX(), p.getY(), p.getZ(), 1.3, shipSpeed() * 0.85));
      shakeStrength = max(shakeStrength, 0.12);
      world.remove(p.body);
      pirates.splice(i, 1);
    }
  }
}

function updateShots(seconds) {
  for (let i = shots.length - 1; i >= 0; i--) {
    shots[i].move(seconds);
    if (shots[i].hitsShip()) {
      damageRushShip();
      shots[i].life = 0;
    }
    if (shots[i].isGone()) {
      world.remove(shots[i].shape);
      shots.splice(i, 1);
    }
  }
}


// =====================================================
// classes
// =====================================================

// the player's blaster bolt: a short glowing streak that flies in a straight line
class Bolt {
  constructor(x, y, z, aimX, aimY, aimZ) {
    this.life = 1.2;
    let direction = createVector(aimX - x, aimY - y, aimZ - z);
    direction.setMag(BOLT_SPEED);
    this.vx = direction.x;
    this.vy = direction.y;
    this.vz = direction.z;
    // angles that turn the box's long side (z) along the flight direction
    let turnY = degrees(atan2(this.vx, this.vz));
    let turnX = -degrees(atan2(this.vy, sqrt(this.vx * this.vx + this.vz * this.vz)));
    this.shape = new AFrameP5.Box({
      x: x, y: y, z: z,
      rotationX: turnX, rotationY: turnY,
      width: 0.07, height: 0.07, depth: 1.6,
      red: 255, green: 230, blue: 230
    });
    let glow = new AFrameP5.Box({
      x: 0, y: 0, z: 0,
      width: 0.25, height: 0.25, depth: 1.8,
      red: 255, green: 40, blue: 40,
      opacity: 0.45, transparent: true
    });
    this.shape.addChild(glow);
    world.add(this.shape);
  }

  move(seconds) {
    this.shape.nudge(this.vx * seconds, this.vy * seconds, this.vz * seconds);
    this.life -= seconds;
  }

  getX() { return this.shape.getX(); }
  getY() { return this.shape.getY(); }
  getZ() { return this.shape.getZ(); }

  isGone() {
    return this.life <= 0;
  }
}


// rock that drifts toward the ship; physics moves and turns it after the first push
class Asteroid {
  // size is optional: the pieces of a broken boulder pass their own
  constructor(type, x, y, z, size) {
    this.type = type;
    this.speed = random(2, 6);
    this.hitShip = false;
    this.age = 0;
    this.flashTime = 0;

    // knock: how fast it throws the ship sideways (m/s), pushBack: how hard it stops the ship,
    // shake: camera shake. The color tints the rock texture.
    if (type == 'pebble') {
      this.size = random(0.3, 0.5);
      this.health = 1;
      this.mass = 0.2;
      this.damage = false;
      this.knock = 0;
      this.pushBack = 0;
      this.shake = 0.04;
      this.red = 205; this.green = 195; this.blue = 180;     // pale: harmless
    } else if (type == 'rock') {
      this.size = random(0.8, 1.2);
      this.health = 3;
      this.mass = 3;
      this.damage = true;
      this.knock = 4;
      this.pushBack = 3;
      this.shake = 0.15;
      this.red = 150; this.green = 130; this.blue = 115;
    } else {
      this.size = random(2.5, 4);
      this.health = 6;
      this.mass = 60;
      this.damage = true;
      this.knock = 12;
      this.pushBack = 10;
      this.shake = 0.45;
      this.red = 115; this.green = 80; this.blue = 75;       // dark and reddish: dangerous
    }
    if (size != undefined) {
      this.size = size;
    }

    // the physics body: an invisible 12-sided shape with a sphere collider
    this.shape = new AFrameP5.Dodecahedron({
      x: x, y: y, z: z,
      radius: this.size,
      visible: false,
      physics: physicsReady?'dynamic':undefined,
      shape: 'sphere',      // a sphere collider is cheaper than the 12-sided shape
      mass: this.mass
    });
    world.add(this.shape);
    this.shape.owner = this;              // lets a collideFunction find this Asteroid later
    if(!physicsReady)this.drift=new THREE.Vector3(0,0,this.speed);
    else this.shape.setVelocity(0, 0, this.speed);
    // a small push to one side of the center sets it tumbling
    if(physicsReady)this.shape.applyImpulse(0, random(-0.3, 0.3) * this.mass, 0, { x: x + this.size * 0.7, y: y, z: z });

    // what you see: a lumpy textured rock (a Three.js mesh) that follows the body
    let detail = 3;
    if (type == 'pebble') {
      detail = 2;
    }
    this.material = makeRockMaterial(this.red, this.green, this.blue);
    this.model = new THREE.Mesh(makeRockGeometry(detail), this.material);
    this.model.scale.setScalar(this.size);
    world.scene.object3D.add(this.model);
    this.followBody();
  }

  // put the rock where physics moved the (invisible) body
  followBody() {
    let body = this.shape.tag.object3D;
    this.model.position.copy(body.position);
    this.model.quaternion.copy(body.quaternion);
  }

  update(seconds) {
    this.age += seconds;
    // The course physics CDN can be unavailable offline. Keep distance hits and drift.
    if(this.drift){
      this.shape.nudge(this.drift.x*seconds,this.drift.y*seconds,this.drift.z*seconds);
      this.shape.tag.object3D.rotateX(.45*seconds);
    }
    this.followBody();
    if (this.flashTime > 0) {
      this.flashTime -= seconds;
      if (this.flashTime <= 0) {
        this.material.emissive.setRGB(0, 0, 0);
      }
    }
  }

  getX() { return this.shape.getX(); }
  getY() { return this.shape.getY(); }
  getZ() { return this.shape.getZ(); }

  color() { return [this.red, this.green, this.blue]; }

  ringSize() { return this.size + 0.5; }

  // glow hot for a moment when hit by the laser
  flash() {
    this.material.emissive.setRGB(0.9, 0.45, 0.2);
    this.flashTime = 0.06;
  }

  // push it away from a point; the same impulse moves a light rock much more than a heavy one
  pushAwayFrom(x, y, z, impulse) {
    let dx = this.getX() - x;
    let dy = this.getY() - y;
    let dz = this.getZ() - z;
    let d = max(sqrt(dx * dx + dy * dy + dz * dz), 0.01);
    if(this.drift)this.drift.addScaledVector(new THREE.Vector3(dx,dy,dz),impulse/(d*this.mass));
    else this.shape.applyImpulse(dx / d * impulse, dy / d * impulse, dz / d * impulse);
  }

  hitsShip() {
    let d = dist(this.getX(), this.getY(), this.getZ(),
                 ship.position.x, ship.position.y, ship.position.z);
    // a little forgiving: the hit area is smaller than the rock
    return d < this.size * 0.8 + SHIP_RADIUS;
  }

  isGone() {
    let behindShip = this.getZ() > ship.position.z + 10;   // the ship flies toward -z
    let tooOld = this.age > ASTEROID_LIFETIME;            // knocked off to the side, never passes us
    return behindShip || tooOld;
  }

  remove() {
    world.remove(this.shape);
    this.model.removeFromParent();
    this.model.geometry.dispose();   // every rock has its own shape, so free it
    this.material.dispose();
  }
}


// a rock breaking apart: tumbling chunks of the same rock and a slow cloud of dust.
// Only for show, no physics. Also used for the few chips knocked off by each hit.
class RockBurst {
  constructor(x, y, z, size, color, count, life) {
    this.life = 0;
    this.maxLife = life;
    this.chunks = [];
    this.dust = [];
    // a few shared chunk shapes and one dust shape, made the first time they are needed
    if (chunkShapes.length == 0) {
      for (let i = 0; i < 4; i++) {
        chunkShapes.push(makeRockGeometry(1));
      }
      dustShape = new THREE.IcosahedronGeometry(1, 1);
    }
    this.material = makeRockMaterial(color[0], color[1], color[2]);
    for (let i = 0; i < count; i++) {
      let mesh = new THREE.Mesh(random(chunkShapes), this.material);
      let s = size * random(0.12, 0.32);
      mesh.scale.setScalar(s);
      mesh.position.set(x + random(-0.4, 0.4) * size, y + random(-0.4, 0.4) * size, z + random(-0.4, 0.4) * size);
      mesh.rotation.set(random(TWO_PI), random(TWO_PI), random(TWO_PI));
      world.scene.object3D.add(mesh);
      // heavy chunks: slow, tumbling, no flash
      let v = p5.Vector.random3D().mult(random(1.5, 4.5));
      this.chunks.push({ mesh: mesh, s: s, vx: v.x, vy: v.y, vz: v.z, spinX: random(-4, 4), spinY: random(-4, 4) });
    }
    let puffs = max(2, floor(count / 3));
    for (let i = 0; i < puffs; i++) {
      let material = new THREE.MeshBasicMaterial({ color: 0x8a7f74, transparent: true, opacity: 0.35, depthWrite: false });
      let mesh = new THREE.Mesh(dustShape, material);
      let s = size * random(0.4, 0.8);
      mesh.scale.setScalar(s);
      mesh.position.set(x + random(-0.3, 0.3) * size, y + random(-0.3, 0.3) * size, z + random(-0.3, 0.3) * size);
      world.scene.object3D.add(mesh);
      let v = p5.Vector.random3D().mult(random(0.3, 1));
      this.dust.push({ mesh: mesh, s: s, vx: v.x, vy: v.y, vz: v.z });
    }
  }

  update(seconds) {
    this.life += seconds;
    let t = min(this.life / this.maxLife, 1);   // 0 -> 1 over its life
    for (let c of this.chunks) {
      c.mesh.position.x += c.vx * seconds;
      c.mesh.position.y += c.vy * seconds;
      c.mesh.position.z += c.vz * seconds;
      c.mesh.rotation.x += c.spinX * seconds;
      c.mesh.rotation.y += c.spinY * seconds;
      // full size most of the time, shrinking away only at the end
      let fade = 1;
      if (t > 0.7) {
        fade = (1 - t) / 0.3;
      }
      c.mesh.scale.setScalar(c.s * max(fade, 0.01));
    }
    for (let d of this.dust) {
      d.mesh.position.x += d.vx * seconds;
      d.mesh.position.y += d.vy * seconds;
      d.mesh.position.z += d.vz * seconds;
      d.mesh.scale.setScalar(d.s * (1 + t * 2.5));     // the cloud spreads...
      d.mesh.material.opacity = 0.35 * (1 - t);         // ...and thins out
    }
  }

  isDone() {
    return this.life >= this.maxLife;
  }

  remove() {
    for (let c of this.chunks) {
      c.mesh.removeFromParent();
    }
    for (let d of this.dust) {
      d.mesh.removeFromParent();
      d.mesh.material.dispose();
    }
    this.material.dispose();
  }
}


// a pirate blowing up: a white-hot core, a fireball, a shock ring, hull pieces, sparks and smoke.
// Nothing here has physics. The whole blast keeps flying forward at `carry` m/s, a bit slower than
// the chase, so it stays in view and slowly drifts back past the player.
class Explosion {
  constructor(x, y, z, size, carry) {
    this.life = 0;
    this.maxLife = 1.6;
    this.size = size;
    this.carry = carry;
    this.materials = [];
    if (boomShapes == null) {
      boomShapes = {
        ball: new THREE.IcosahedronGeometry(1, 2),
        box: new THREE.BoxGeometry(1, 1, 1),
        ring: new THREE.RingGeometry(0.85, 1, 40)     // flat ring facing the player
      };
    }
    this.root = new THREE.Group();
    this.root.position.set(x, y, z);
    world.scene.object3D.add(this.root);

    this.core = this.addMesh(boomShapes.ball, this.glow(0xfff4d0, 1));
    this.fire = this.addMesh(boomShapes.ball, this.glow(0xff7a1a, 0.9));
    this.ring = this.addMesh(boomShapes.ring, this.glow(0xffc060, 0.8));

    // hull pieces: the pirate's own colors
    this.debris = [];
    let hull = [this.solid(0x3c3c46), this.solid(0x961e1e), this.solid(0x222228)];
    for (let i = 0; i < 14; i++) {
      let mesh = this.addMesh(boomShapes.box, random(hull));
      let s = size * random(0.15, 0.4);
      mesh.scale.set(s, s * random(0.3, 1), s * random(0.5, 1.5));
      this.debris.push({ mesh: mesh, s: mesh.scale.clone(), v: p5.Vector.random3D().mult(random(4, 10)),
                         spinX: random(-8, 8), spinY: random(-8, 8) });
    }
    // sparks: small, fast and bright
    this.sparks = [];
    let sparkGlow = this.glow(0xffe080, 1);
    for (let i = 0; i < 12; i++) {
      let mesh = this.addMesh(boomShapes.box, sparkGlow);
      mesh.scale.setScalar(size * 0.08);
      this.sparks.push({ mesh: mesh, v: p5.Vector.random3D().mult(random(10, 18)) });
    }
    // smoke: dark puffs that swell and thin out after the fire
    this.smoke = [];
    for (let i = 0; i < 5; i++) {
      let material = new THREE.MeshBasicMaterial({ color: 0x2b2826, transparent: true, opacity: 0, depthWrite: false });
      this.materials.push(material);
      let mesh = this.addMesh(boomShapes.ball, material);
      mesh.position.set(random(-0.5, 0.5) * size, random(-0.5, 0.5) * size, random(-0.5, 0.5) * size);
      this.smoke.push({ mesh: mesh, v: p5.Vector.random3D().mult(random(0.5, 1.5)) });
    }
    this.update(0);
  }

  // glowing material: colors add up, so overlapping fire looks hotter
  glow(color, opacity) {
    let material = new THREE.MeshBasicMaterial({ color: color, transparent: true, opacity: opacity,
                                                 blending: THREE.AdditiveBlending, depthWrite: false });
    this.materials.push(material);
    return material;
  }

  solid(color) {
    let material = new THREE.MeshBasicMaterial({ color: color });
    this.materials.push(material);
    return material;
  }

  addMesh(shape, material) {
    let mesh = new THREE.Mesh(shape, material);
    this.root.add(mesh);
    return mesh;
  }

  update(seconds) {
    this.life += seconds;
    let t = this.life;
    let size = this.size;
    this.root.position.z -= this.carry * seconds;

    // core: flashes up quickly, gone in a third of a second
    this.core.scale.setScalar(size * 0.7 * (1 + 3 * min(t / 0.25, 1)));
    this.core.material.opacity = max(1 - t / 0.35, 0);
    // fireball: grows for half a second, fades out
    this.fire.scale.setScalar(size * (1 + 2.5 * min(t / 0.6, 1)));
    this.fire.material.opacity = max(0.9 * (1 - t / 0.8), 0);
    // shock ring: races outward
    this.ring.scale.setScalar(size * (0.5 + 7 * min(t / 0.5, 1)));
    this.ring.material.opacity = max(0.8 * (1 - t / 0.5), 0);

    for (let d of this.debris) {
      d.mesh.position.x += d.v.x * seconds;
      d.mesh.position.y += d.v.y * seconds;
      d.mesh.position.z += d.v.z * seconds;
      d.mesh.rotation.x += d.spinX * seconds;
      d.mesh.rotation.y += d.spinY * seconds;
      let fade = 1;
      if (t > 1.1) {
        fade = max((this.maxLife - t) / (this.maxLife - 1.1), 0.01);
      }
      d.mesh.scale.copy(d.s).multiplyScalar(fade);
    }
    for (let s of this.sparks) {
      s.mesh.position.x += s.v.x * seconds;
      s.mesh.position.y += s.v.y * seconds;
      s.mesh.position.z += s.v.z * seconds;
    }
    this.sparks[0].mesh.material.opacity = max(1 - t / 0.5, 0);   // all sparks share one material
    for (let s of this.smoke) {
      s.mesh.position.x += s.v.x * seconds;
      s.mesh.position.y += s.v.y * seconds;
      s.mesh.position.z += s.v.z * seconds;
      s.mesh.scale.setScalar(size * (0.6 + 1.5 * t));
      // smoke rises in after the flash, then thins out
      s.mesh.material.opacity = 0.55 * min(t / 0.25, 1) * max(1 - t / this.maxLife, 0);
    }
  }

  isDone() {
    return this.life >= this.maxLife;
  }

  remove() {
    this.root.removeFromParent();
    for (let material of this.materials) {
      material.dispose();
    }
  }
}


// pirate ship built from basic shapes
// starts behind the player, catches up and flies beside the player
class Pirate {
  constructor(side, number) {
    this.side = side;                 // -1 = left, 1 = right
    this.health = 3;
    this.flashTime = 0;
    this.fireTimer = WARNING_TIME + 1.2 + number * 0.48 + random(0, 0.35);
    this.offsetX = side * random(5, 7);
    this.offsetY = random(-2, 3);
    this.offsetZ = -12 - number * 4;  // how far ahead of the player it settles
    this.lookAhead = random(3, 14);   // how early it notices a rock in its way: short-sighted pirates crash
    this.dodgeSpeed = random(1.5, 2.6);   // how quickly it slides out of the way
    this.pebbleHits = 0;
    this.rocksHit = [];               // rocks that already hit it

    this.body = new AFrameP5.Box({
      x: ship.position.x + this.offsetX,
      y: ship.position.y + this.offsetY,
      z: ship.position.z + 25,        // behind the camera at first
      width: 1.4, height: 0.8, depth: 2.6,
      red: 60, green: 60, blue: 70
    });
    this.nose = new AFrameP5.Cone({
      x: 0, y: 0, z: -1.6,
      radiusBottom: 0.4, radiusTop: 0, height: 1,
      rotationX: -90,
      red: 150, green: 30, blue: 30
    });
    let leftWing = new AFrameP5.Box({
      x: -1, y: 0, z: 0.4,
      width: 0.9, height: 0.25, depth: 1.2,
      red: 150, green: 30, blue: 30
    });
    let rightWing = new AFrameP5.Box({
      x: 1, y: 0, z: 0.4,
      width: 0.9, height: 0.25, depth: 1.2,
      red: 150, green: 30, blue: 30
    });
    let engine = new AFrameP5.Sphere({
      x: 0, y: 0, z: 1.3,
      radius: 0.25,
      red: 255, green: 120, blue: 0
    });
    this.body.addChild(this.nose);
    this.body.addChild(leftWing);
    this.body.addChild(rightWing);
    this.body.addChild(engine);
    world.add(this.body);
    // TODO: swap for a pirate ship model
  }

  update(seconds) {
    // where the pirate wants to be: beside the player, a bit ahead
    let targetX = ship.position.x + this.offsetX;
    let targetY = ship.position.y + this.offsetY;
    let targetZ = ship.position.z + this.offsetZ;

    // at the end of the chase the pirates fall behind
    if (chaseTimer > CHASE_LENGTH - RAMP_TIME) {
      targetZ = ship.position.z + 40;
    }

    // dodge: slide to the nearer side of a rock in the way, far enough to clear it
    let sideSpeed = 1.15;
    let rock = this.rockAhead();
    if (rock != null) {
      let side = 1;
      if (this.getX() < rock.getX()) {
        side = -1;
      }
      targetX = rock.getX() + side * (rock.size + 2);
      sideSpeed = this.dodgeSpeed;
    }

    // move a little toward the target every frame (smooth follow)
    let newX = lerp(this.getX(), targetX, sideSpeed * seconds);
    let newY = lerp(this.getY(), targetY, 1.15 * seconds);
    let newZ = lerp(this.getZ(), targetZ, 1.5 * seconds);
    this.body.setPosition(newX, newY, newZ);

    // small side-to-side wobble
    this.body.setRotation(0, 0, sin(frameCount * 0.05) * 10);

    this.fireTimer -= seconds;

    if (this.flashTime > 0) {
      this.flashTime -= seconds;
      if (this.flashTime <= 0) {
        this.body.setColor(60, 60, 70);
      }
    }

    // warning before a shot: the nose glows bright for CHARGE_TIME seconds
    if (this.fireTimer < CHARGE_TIME && this.fireTimer > 0) {
      if (frameCount % 6 < 3) {
        this.nose.setColor(255, 255, 120);
      } else {
        this.nose.setColor(255, 80, 0);
      }
    } else {
      this.nose.setColor(150, 30, 30);
    }
  }

  getX() { return this.body.getX(); }
  getY() { return this.body.getY(); }
  getZ() { return this.body.getZ(); }

  ringSize() { return 2.2; }

  // only once it is ahead of the player, so crashes happen where the player can see them
  isAheadOfPlayer() {
    return this.getZ() < ship.position.z;
  }

  // the closest rock (not a pebble) in its path within lookAhead meters, or null
  rockAhead() {
    if (this.isAheadOfPlayer() == false) {
      return null;
    }
    let best = null;
    let bestAhead = this.lookAhead;
    for (let a of asteroids) {
      let ahead = this.getZ() - a.getZ();      // pirates fly toward -z, like the player
      let side = dist(this.getX(), this.getY(), a.getX(), a.getY());
      if (a.type != 'pebble' && ahead > -1 && ahead < bestAhead && side < a.size + 1.8) {
        bestAhead = ahead;
        best = a;
      }
    }
    return best;
  }

  // a rock it is touching that has not hit it before, or null
  touchingRock() {
    if (this.isAheadOfPlayer() == false) {
      return null;
    }
    for (let a of asteroids) {
      let d = dist(this.getX(), this.getY(), this.getZ(), a.getX(), a.getY(), a.getZ());
      if (this.rocksHit.includes(a) == false && d < a.size * 0.9 + 1) {
        return a;
      }
    }
    return null;
  }

  // turn white for a moment when hit by the laser
  flash() {
    this.body.setColor(255, 255, 255);
    this.flashTime = 0.08;
  }

  // only fire after catching up, and not while falling behind at the end
  readyToFire() {
    let caughtUp = this.getZ() < ship.position.z;
    let notEnding = chaseTimer < CHASE_LENGTH - RAMP_TIME - 1;
    if (caughtUp && notEnding && this.fireTimer <= 0) {
      this.fireTimer = random(3.1, 4.3);
      return true;
    }
    return false;
  }
}


// pirate attack: a glowing shot aimed at where the ship is going to be
// it comes in at an angle from the side, so it cuts across the flight path
class PirateShot {
  constructor(pirate) {
    this.life = 3;
    let x = pirate.getX();
    let y = pirate.getY();
    let z = pirate.getZ();

    // aim a little ahead of the ship, because the ship keeps flying forward
    let distance = dist(x, y, z, ship.position.x, ship.position.y, ship.position.z);
    let travelTime = distance / SHOT_SPEED;
    // Pick one error at launch. Longer shots spread farther and never home in.
    const angle = random(TWO_PI);
    const error = Math.sqrt(random()) * Math.min(3.6, 1.15 + distance * 0.09);
    let aimX = ship.position.x + Math.cos(angle) * error;
    let aimY = ship.position.y + Math.sin(angle) * error;
    let aimZ = ship.position.z - shipSpeed() * travelTime * 0.8;

    // direction from the pirate to the aim point, with length SHOT_SPEED
    let direction = createVector(aimX - x, aimY - y, aimZ - z);
    direction.setMag(SHOT_SPEED);
    this.vx = direction.x;
    this.vy = direction.y;
    this.vz = direction.z;

    this.shape = new AFrameP5.Sphere({
      x: x, y: y, z: z,
      radius: 0.3,
      red: 255, green: 60, blue: 30
    });
    world.add(this.shape);
    // TODO: pirate shot sound
  }

  move(seconds) {
    this.shape.nudge(this.vx * seconds, this.vy * seconds, this.vz * seconds);
    this.life -= seconds;
    // flicker so it looks hot
    if (frameCount % 4 < 2) {
      this.shape.setColor(255, 200, 80);
    } else {
      this.shape.setColor(255, 60, 30);
    }
  }

  hitsShip() {
    let d = dist(this.shape.getX(), this.shape.getY(), this.shape.getZ(),
                 ship.position.x, ship.position.y, ship.position.z);
    return d < 0.3 + SHIP_RADIUS + 0.2;
  }

  isGone() {
    return this.life <= 0 || this.shape.getZ() > ship.position.z + 10;
  }
}
