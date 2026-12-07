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
let CHARGE_TIME = 0.6;           // pirate nose glows this long before each shot
let SHOT_SPEED = 22;            // pirate shot speed (m/s)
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


// =====================================================
// start / stop
// =====================================================

function startChase(pirateCount) {
  if (chaseActive == true) {
    return;
  }
  chaseActive = true;
  chaseTimer = 0;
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
    world.remove(asteroids[i].shape);
  }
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

  showNormalSpace(true);

  // planets and coins were paused, start spawning them again a little ahead
  if (nextPlanetDistance < ship.distance + 60) {
    nextPlanetDistance = ship.distance + 60;
  }
  nextChaseDistance = ship.distance + random(NEXT_CHASE_MIN, NEXT_CHASE_MAX);

  cameraTarget = 0;
  if (escaped == true) {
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
  updateShooting(seconds);
  spawnAsteroids(seconds);
  updateTarget();
  updateBolts(seconds);
  updateAsteroids(seconds);
  updatePirates(seconds);
  updateShots(seconds);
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
    chaseBanner.html('WARNING: PIRATES INCOMING!');
  } else {
    let timeLeft = Math.ceil(CHASE_LENGTH - chaseTimer);
    chaseBanner.html('PIRATES: ' + pirates.length + '   |   escape in ' + timeLeft + 's');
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
  ship.position.z -= extra;
}

// current forward speed (used to aim pirate shots)
function shipSpeed() {
  return FORWARD_SPEED + CHASE_BOOST * chaseStrength();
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
  let spaceDown = keyIsDown('Space');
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
    // TODO: blaster sound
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
    let z = ship.position.z - random(ASTEROID_MIN_DISTANCE, ASTEROID_MAX_DISTANCE);   // they grow in from the distance
    asteroids.push(new Asteroid(x, y, z));
    // few during the warning, many during the chase
    if (chaseTimer < WARNING_TIME) {
      asteroidTimer = random(0.6, 1.0);
    } else {
      asteroidTimer = random(0.25, 0.5);
    }
  }
}

function updateAsteroids(seconds) {
  for (let i = asteroids.length - 1; i >= 0; i--) {
    let a = asteroids[i];
    a.move(seconds);

    if (a.hitsShip()) {
      damageRushShip();
      a.health = 0;
    }

    if (a.health <= 0 || a.isGone()) {
      // TODO: explosion sound + pieces
      world.remove(a.shape);
      asteroids.splice(i, 1);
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

    if (p.health <= 0) {
      recordEnemyDefeat();
      ship.coinsCollected += 2;   // reward for taking a pirate down
      // TODO: explosion sound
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


// rock that drifts toward the ship and spins
class Asteroid {
  constructor(x, y, z) {
    this.speed = random(1, 5);
    this.size = random(0.6, 1.4);
    this.health = 3;   // three hits to destroy
    this.grow = 0;                    // 0 -> 1, the rock grows in instead of popping up
    this.spinX = random(-60, 60);
    this.spinY = random(-60, 60);
    this.flashTime = 0;
    this.red = random(90, 130);
    this.green = random(80, 100);
    this.blue = random(70, 90);
    // TODO: swap for a meteor model (event-meteor GLBs in expanded-universe/)
    this.shape = new AFrameP5.Dodecahedron({
      x: x, y: y, z: z,
      radius: this.size,
      scaleX: 0.01, scaleY: 0.01, scaleZ: 0.01,
      red: this.red, green: this.green, blue: this.blue
    });
    world.add(this.shape);
  }

  move(seconds) {
    this.shape.nudge(0, 0, this.speed * seconds);
    this.shape.spinX(this.spinX * seconds);
    this.shape.spinY(this.spinY * seconds);
    if (this.flashTime > 0) {
      this.flashTime -= seconds;
      if (this.flashTime <= 0) {
        this.shape.setColor(this.red, this.green, this.blue);
      }
    }
    if (this.grow < 1) {
      this.grow = min(this.grow + seconds * 3, 1);
      this.shape.setScale(this.grow, this.grow, this.grow);
    }
  }

  getX() { return this.shape.getX(); }
  getY() { return this.shape.getY(); }
  getZ() { return this.shape.getZ(); }

  ringSize() { return this.size + 0.5; }

  // turn white for a moment when hit by the laser
  flash() {
    this.shape.setColor(255, 255, 255);
    this.flashTime = 0.08;
  }

  hitsShip() {
    let d = dist(this.getX(), this.getY(), this.getZ(),
                 ship.position.x, ship.position.y, ship.position.z);
    // a little forgiving: the hit area is smaller than the rock
    return d < this.size * 0.8 + SHIP_RADIUS;
  }

  isGone() {
    // already behind the camera
    return this.getZ() > ship.position.z + 10;
  }
}


// pirate ship built from basic shapes
// starts behind the player, catches up and flies beside the player
class Pirate {
  constructor(side, number) {
    this.side = side;                 // -1 = left, 1 = right
    this.health = 3;
    this.flashTime = 0;
    this.fireTimer = WARNING_TIME + random(0.5, 1.5);
    this.offsetX = side * random(5, 7);
    this.offsetY = random(-2, 3);
    this.offsetZ = -12 - number * 4;  // how far ahead of the player it settles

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

    // move a little toward the target every frame (smooth follow)
    let newX = lerp(this.getX(), targetX, 2 * seconds);
    let newY = lerp(this.getY(), targetY, 2 * seconds);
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
      this.fireTimer = random(1.5, 2.5);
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
    let aimX = ship.position.x;
    let aimY = ship.position.y;
    let aimZ = ship.position.z - shipSpeed() * travelTime;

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
