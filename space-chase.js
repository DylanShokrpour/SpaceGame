// space-chase.js - Jack
// Random pirate chase event during normal flight, inspired by the aerial chases in Split Fiction.
//   1. warning: "PIRATES INCOMING", the camera slowly pulls back to third person
//   2. chase: planets and coins disappear, the ship speeds up through an asteroid field
//      (shoot the rocks in your way or lose health), pirates catch up from behind,
//      fly beside the ship and fire glowing shots at it.
//      Hold Space to fire the same forward cannon used on the main course.
//   3. escape: the ship slows down, the camera eases back into the cockpit
// More materials collected on planets = more pirates next time.
// Shapes use Professor Kapp's aframep5 library (Box, Cone, Dodecahedron, ...) like in class.
// The starting structure of this file was workshopped with Claude on 11/27/2026.

// ---------- settings ----------
let CHASE_LENGTH = 23.5;        // whole event in seconds (warning + pirates arrive + chase + escape)
let WARNING_TIME = 2.5;         // seconds of warning: shots fly past from behind, no pirates yet
let ARRIVE_TIME = 1.5;          // seconds after the warning before the camera pulls back (pirates catching up)
let RAMP_TIME = 2;              // seconds to speed up / slow down
let CHASE_BOOST = 10;           // extra forward speed in the middle of the chase (m/s)
let MAX_PIRATES = 4;
let CHARGE_TIME = 0.95;           // pirate nose glows this long before each shot
let SHOT_SPEED = 32;            // pirate shot speed (m/s), as the player sees it (on top of the ship's own speed)
// Jack: the chase keeps its own laser (red bolts + red ring). Dylan's forward cannon (flight-cannon.js)
// uses FIRE_RATE and BOLT_SPEED below everywhere else.
let CHASE_FIRE_RATE = 0.12;     // seconds between two chase shots while SPACE is held down
let CHASE_BOLT_SPEED = 120;     // chase bolt speed (m/s), as the player sees it (on top of the ship's own speed)
const FIRE_RATE=.17, BOLT_SPEED=110;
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

// ---------- smoother start (Jack; workshopped with Claude on 12/17/2026) ----------
let FADE_TIME = 2.5;            // seconds for planets and coins to fade out at the start / back in at the end
let PREWARN_DISTANCE = 150;     // meters before a chase: the radar picks up an unknown signal
let AIM_RADIUS = 3;             // meters: the aiming circle straight in front of the ship
let PIRATE_LOCK_TIME = 12;      // seconds into the chase: from here on the red ring can also lock onto pirates
let BOUNTY_DELAY_MIN = 3;       // seconds after the pirates arrive: the bounty ship shows up at a random moment
let BOUNTY_DELAY_MAX = 6;       // between these two
let BOUNTY_COINS = 15;          // reward for shooting down the bounty ship
let BOUNTY_HEALTH = 14;
let WARNING_SHOT_SPEED = 150;   // m/s faster than the ship: warning shots fly past from behind
let BURST_SIZE = 3;             // warning shots from behind come in bursts of three
let FRONT_BURST_SIZE = 4;       // the ones from in front, aimed with a lead, come in fours

let spaceFade = 1;              // 1 = planets and coins fully shown, 0 = hidden
let spaceFadeTarget = 1;
let fadeMaterials = new Map();  // material -> its own transparent and opacity, to put back afterwards
let warningShots = [];
let warningShotTimer = 0;
let burstLeft = 0;              // shots still to come in this burst
let burstFrom = null;           // where this burst is fired from and aimed at (relative to the ship)
let alarmGlow = null;           // red light around the screen edges (DOM)
let alarmTime = 0;
let alarmUpdatedAt = 0;          // when the alarm was last updated (see clearStaleAlarm)
let prewarnShowing = false;
let cameraPulledBack = false;
let piratesToCome = 0;           // pirates waiting to arrive after the warning
let bountySpawned = false;
let bountyTime = 0;             // this chase's random arrival time of the bounty ship
let bountyCollectedUntil = 0;    // chaseTimer until which the banner says the bounty was collected
let chaseAudio = null;

// ---------- laser look (Jack; workshopped with Claude on 12/17/2026) ----------
// Lasers are light, not blocks: a white-hot core inside two soft glows, drawn with additive
// blending so they shine. Ours are red, the pirates' are green, like in Star Wars.
let LASER_RED = 0xff2a1a;
let LASER_GREEN = 0x3dff4a;
let laserParts = {};            // shared shapes and materials, made the first time they are needed

// one shared material per color and layer
function laserMaterial(color, layer) {
  let key = color + '/' + layer;
  if (!laserParts[key]) {
    let c = new THREE.Color(color);
    if (layer == 'core') {
      c.lerp(new THREE.Color(0xffffff), 0.7);       // the core is almost white
    }
    let opacity = { core: 1, glow: 0.55, haze: 0.16 }[layer];
    laserParts[key] = new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: opacity,
                                                    blending: THREE.AdditiveBlending, depthWrite: false });
  }
  return laserParts[key];
}

// one shared capsule per size (a capsule has round ends, so it looks soft)
function laserShape(radius, length) {
  let key = radius + 'x' + length;
  if (!laserParts[key]) {
    let capsule = new THREE.CapsuleGeometry(radius, length, 4, 10);
    capsule.rotateX(HALF_PI);                     // along z, like the flight direction
    laserParts[key] = capsule;
  }
  return laserParts[key];
}

// a laser bolt with the same little set of functions the old box shapes had
class LaserShape {
  // dx, dy, dz: the direction it should point (as the player sees it)
  constructor(x, y, z, dx, dy, dz, color, length) {
    this.group = new THREE.Group();
    this.group.add(new THREE.Mesh(laserShape(0.035, length), laserMaterial(color, 'core')));
    this.group.add(new THREE.Mesh(laserShape(0.1, length), laserMaterial(color, 'glow')));
    this.group.add(new THREE.Mesh(laserShape(0.24, length * 1.05), laserMaterial(color, 'haze')));
    this.color = color;
    this.group.position.set(x, y, z);
    this.group.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), new THREE.Vector3(dx, dy, dz).normalize());
    world.scene.object3D.add(this.group);
  }
  nudge(x, y, z) {
    this.group.position.x += x;
    this.group.position.y += y;
    this.group.position.z += z;
  }
  getX() { return this.group.position.x; }
  getY() { return this.group.position.y; }
  getZ() { return this.group.position.z; }
  remove() { this.group.removeFromParent(); }

  // Jack: Dylan's orbital patrol (orbital-patrol.js) recolors its enemy shots to the faction color,
  // so the laser needs setColor like the old box shapes had. r, g, b are 0-255.
  setColor(r, g, b) {
    let c = new THREE.Color();
    c.setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace);
    let hex = c.getHex();
    if (hex != this.color) {          // it is called every frame, so only swap when the color changes
      this.color = hex;
      this.group.children[0].material = laserMaterial(hex, 'core');
      this.group.children[1].material = laserMaterial(hex, 'glow');
      this.group.children[2].material = laserMaterial(hex, 'haze');
    }
  }
}

// ---------- pirate model ----------
// "Scrapwing Pirate Starfighter": AI-generated GLB (see the final documentation for the tool and prompt).
// Its nose points to +Z, so it is turned around to face the way the pirates fly (-Z).
let PIRATE_MODEL = 'assets/pirate-ship/pirate-ship.glb';
let PIRATE_WINGSPAN = 3.2;      // meters: the model is scaled to this width
let pirateTemplate = null;      // the loaded model, copied for every pirate
// the bounty ship: Dylan's Celestial Sovereign (already faces -Z), bigger than the pirates
let BOUNTY_MODEL = 'specialized-ships/ships/celestial-sovereign/celestial-sovereign.glb';
let BOUNTY_WINGSPAN = 5.5;
let bountyTemplate = null;

// load a ship model; turn = how far to spin it so its nose points the way the ships fly (-Z)
function loadShipModel(path, wingspan, turn, done) {
  new THREE.GLTFLoader().load(path, function (gltf) {
    let box = new THREE.Box3().setFromObject(gltf.scene);
    let size = box.getSize(new THREE.Vector3());
    done({ scene: gltf.scene, center: box.getCenter(new THREE.Vector3()), scale: wingspan / size.x, turn: turn });
  }, undefined, function (error) {
    console.warn('Ship model unavailable, using the box ship', path, error);
  });
}
loadShipModel(PIRATE_MODEL, PIRATE_WINGSPAN, Math.PI, function (t) { pirateTemplate = t; });   // its nose points +Z (Math.PI: p5 constants do not exist yet while this file loads)
loadShipModel(BOUNTY_MODEL, BOUNTY_WINGSPAN, 0, function (t) { bountyTemplate = t; });

// ---------- asteroid physics ----------
// Asteroid physics, rock shapes, explosions and pirate dodging were workshopped with Claude on 12/7/2026
// (rock sizes and the rules for what each rock does were designed by Jack).
let PHYSICS_DEBUG = false;      // true draws red outlines around every physics body
let ASTEROID_LIFETIME = 15;     // seconds; rocks knocked off to the side never get behind the ship
let BOLT_PUSH = 2;              // impulse from one bolt: sends pebbles flying, barely moves boulders
let SHIP_RAM = 3;               // impulse when the ship rams a rock (same idea: heavy rocks hardly move)
let PIRATE_MAX_SIDE = 6;      // pirates stay within this many meters left/right of the player
let PIRATE_MIN_AHEAD = 4;     // and at least this far ahead of the player (always on screen)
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
  cannon.clear(true);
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

  // the pirates arrive only after the warning (see updateChase)
  piratesToCome = pirateCount;
  bountySpawned = false;
  bountyCollectedUntil = 0;
  bountyTime = WARNING_TIME + random(BOUNTY_DELAY_MIN, BOUNTY_DELAY_MAX);

  // DOM banner
  makeChaseBanner();
  chaseBanner.show();
  // Survey readouts restore this attribute; p5 hide() would leave display:none.
  byId('survey-hud').hidden = true;
  fadeNormalSpace(0);

  // the camera stays in the cockpit during the warning, so the warning shots fly right past you;
  // it pulls back into third person when the pirates arrive (see updateChase)
  cameraPulledBack = false;
  warningShotTimer = 0.4;
  burstLeft = 0;
}

// escaped = true when the player survived
function endChase(escaped) {
  chaseActive = false;
  cannon.clear(true);
  for (let i = 0; i < asteroids.length; i++) {
    asteroids[i].remove();
  }
  for (let i = 0; i < explosions.length; i++) {
    explosions[i].remove();
  }
  explosions = [];
  for (let i = 0; i < pirates.length; i++) {
    pirates[i].remove();
  }
  for (let i = 0; i < shots.length; i++) {
    shots[i].shape.remove();
  }
  for (let i = 0; i < warningShots.length; i++) {
    warningShots[i].shape.remove();
  }
  warningShots = [];
  piratesToCome = 0;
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

  fadeNormalSpace(1);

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
// game over / shipyard: stop everything and put the camera back in the cockpit right away
function stopChaseNow() {
  cannon.clear();
  if (chaseActive == true) {
    endChase(false);
  }
  cameraTarget = 0;
  moveCamera(0 - cameraAmount);
  // game over or shipyard: show planets and coins again right away
  spaceFade = spaceFadeTarget = 1;
  applySpaceFade();
  showAlarm(0);
}

// the pirates close in from both sides: one comes up from behind and stays behind you,
// the others appear ahead and drop back into place in front of you (one pirate: from the front)
function spawnPirates(count) {
  let ahead = 0;
  for (let i = 0; i < count; i++) {
    let side = 1;
    if (i % 2 == 0) {
      side = -1;
    }
    let fromFront = count == 1 || i > 0;
    pirates.push(new Pirate(side, fromFront ? ahead : 0, fromFront));
    if (fromFront) {
      ahead += 1;
    }
  }
}

// DOM banner at the top of the screen
function makeChaseBanner() {
  if (chaseBanner) {
    return;
  }
  chaseBanner = createDiv('');
  chaseBanner.style('position', 'fixed');
  chaseBanner.style('top', '88px');    // Dylan: moved down to make room for the new HUD
  chaseBanner.style('width', '100%');
  chaseBanner.style('text-align', 'center');
  chaseBanner.style('color', 'rgb(255, 90, 90)');
  chaseBanner.style('font-size', '28px');
  chaseBanner.style('font-weight', 'bold');
  chaseBanner.style('pointer-events', 'none');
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
  updateSpaceFade(seconds);
  updatePrewarning(seconds);

  if (chaseActive == false) {
    checkForChase();
    if(!chaseActive)cannon.tick(seconds);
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
  // the warning is over: the pirates come in from behind and catch up
  if (chaseTimer >= WARNING_TIME && piratesToCome > 0) {
    spawnPirates(piratesToCome);
    piratesToCome = 0;
  }
  // at a random moment 3 to 6 seconds later the bounty ship climbs in from behind
  if (chaseTimer >= bountyTime && bountySpawned == false) {
    bountySpawned = true;
    pirates.push(new Pirate(random([-1, 1]), 0, false, true));
  }
  // once they have caught up, the camera pulls back into third person
  if (chaseTimer >= WARNING_TIME + ARRIVE_TIME && cameraPulledBack == false) {
    cameraPulledBack = true;
    cameraTarget = 1;
  }
  updateWarningShots(seconds);
  speedBoost(seconds);
  applyKnockback(seconds);
  updateShake(seconds);
  updateShooting(seconds);        // Jack: in the chase SPACE fires the red chase laser at the ringed target
  spawnAsteroids(seconds);
  updateTarget();
  updateChaseBolts(seconds);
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
  // Avoid overlapping an active wildlife encounter.
  if (patrol instanceof LeviathanEncounter && !patrol.closed) return;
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
    let timeLeft = Math.ceil(CHASE_LENGTH - RAMP_TIME - chaseTimer);   // until the pirates fall back
    let bountyShip = false;
    for (let p of pirates) {
      if (p.bounty) {
        bountyShip = true;
      }
    }
    let line = '<span style="font-size:16px; opacity:0.8">SPACE: fire</span>';
    if (chaseTimer < bountyCollectedUntil) {
      line = '<span style="font-size:20px; color:rgb(255,205,80)">BOUNTY COLLECTED +' + BOUNTY_COINS + ' coins</span>';
    } else if (bountyShip) {
      line = '<span style="font-size:18px; color:rgb(255,205,80)">BOUNTY SHIP: shoot the gold ship for ' + BOUNTY_COINS + ' coins</span>';
    }
    if (timeLeft > 0) {
      chaseBanner.html('PIRATES: ' + pirates.length + '   |   escape in ' + timeLeft + 's<br>' + line);
    } else {
      chaseBanner.html('ESCAPING...<br>' + line);
    }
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
  const extra = chaseForwardBonus() * seconds;
  world.camera.nudgePosition(0, 0, -extra);
  ship.distance += extra;
  ship.peakDistance=Math.max(ship.peakDistance,ship.distance);
  ship.position.z -= extra;
}

// current forward speed (used to aim pirate shots)
function shipSpeed() {
  return ship.forwardSpeed() + chaseForwardBonus();
}

function chaseForwardBonus() {
  const thrust = ship.pilot ? constrain(ship.forwardSpeed() / ship.cruiseSpeed(), 0, 1) : 1;
  return CHASE_BOOST * chaseStrength() * thrust;
}

function centerChaseCamera() {
  cameraTarget = 0;
  if (chaseActive) cameraPulledBack = true;
  shakeStrength = 0;
  if (world.scene.is('vr-mode')) {
    cameraAmount = shakeX = shakeY = 0;
    return;
  }
  moveCamera(-cameraAmount);
  updateShake(0);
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
  // only things inside the aiming circle straight ahead; of those, the one closest ahead.
  // Rocks always; pirates only in the second half of the chase (you have to steer toward them).
  // the bounty ship comes first: lock onto it whenever it is ahead and roughly in front of you
  for (let p of pirates) {
    if (p.bounty && !p.entering) {
      let ahead = ship.position.z - p.getZ();
      let offCenter = dist(ship.position.x, ship.position.y, p.getX(), p.getY());
      if (ahead > 3 && ahead < 90 && offCenter < AIM_RADIUS + BOUNTY_WINGSPAN / 2 + 2) {
        return p;
      }
    }
  }
  let candidates = asteroids;
  if (chaseTimer >= PIRATE_LOCK_TIME) {
    candidates = asteroids.slice();      // a copy, so the asteroids list itself is not changed
    for (let p of pirates) {
      if (p.entering == false) {
        candidates.push(p);
      }
    }
  }
  let best = null;
  let bestAhead = 90;        // ignore targets further than this
  for (let i = 0; i < candidates.length; i++) {
    let a = candidates[i];
    let ahead = ship.position.z - a.getZ();            // the ship flies toward -z
    if (ahead < 3) {
      continue;                                        // beside or behind the ship
    }
    let size = a instanceof Asteroid ? a.size : PIRATE_WINGSPAN / 2;
    let offCenter = dist(ship.position.x, ship.position.y, a.getX(), a.getY());
    if (offCenter > AIM_RADIUS + size) {
      continue;                                        // not in the aiming circle
    }
    if (ahead < bestAhead) {
      bestAhead = ahead;
      best = a;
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
  // hold SPACE to keep firing: one shot every CHASE_FIRE_RATE seconds
  if (spaceDown && shootCooldown <= 0) {
    shootCooldown = CHASE_FIRE_RATE;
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
      let travelTime = d / CHASE_BOLT_SPEED;
      aimX = currentTarget.getX();
      aimY = currentTarget.getY();
      // the bolt moves with the ship, so lead by how fast the target closes in on the ship
      // (a rock drifts toward you; a pirate flies along with you, so it hardly closes in)
      let closing = currentTarget instanceof Asteroid ? currentTarget.speed + shipSpeed() : 0;
      aimZ = currentTarget.getZ() + closing * travelTime;
    }
    bolts.push(new ChaseBolt(x, y, z, aimX, aimY, aimZ));
    playLaser(1);   // Star Wars style laser sound (see playLaser)
  }
}

// move bolts and check what they hit
// bolts are fast, so each frame is split into 4 small steps (otherwise a bolt
// could jump right over a small asteroid between two frames)
function updateChaseBolts(seconds) {   // Jack: renamed, flight-cannon.js has its own updateBolts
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
      b.remove();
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
      if(a.drift)a.drift.addScaledVector(b.velocity,BOLT_PUSH/(speed*a.mass));
      else a.shape.applyImpulse(b.vx / speed * BOLT_PUSH, b.vy / speed * BOLT_PUSH, b.vz / speed * BOLT_PUSH,
                           { x: b.getX(), y: b.getY(), z: b.getZ() });
      return true;
    }
  }
  for (let j = 0; j < pirates.length; j++) {
    let p = pirates[j];
    if (dist(b.getX(), b.getY(), b.getZ(), p.getX(), p.getY(), p.getZ()) < p.hitRadius()) {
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
    map: rockMap,                // null until the texture has loaded
    normalMap: rockNormalMap,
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
      if (p.bounty) {
        ship.coinsCollected += BOUNTY_COINS;   // the bounty
        bountyCollectedUntil = chaseTimer + 2.5;
        explosions.push(new Explosion(p.getX(), p.getY(), p.getZ(), 2.6, shipSpeed() * 0.85));
        shakeStrength = max(shakeStrength, 0.3);
      } else {
        ship.coinsCollected += 2;   // reward for taking a pirate down (shot or crashed)
        explosions.push(new Explosion(p.getX(), p.getY(), p.getZ(), 1.3, shipSpeed() * 0.85));
        shakeStrength = max(shakeStrength, 0.12);
      }
      p.remove();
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
      shots[i].shape.remove();
      shots.splice(i, 1);
    }
  }
}


// =====================================================
// classes
// =====================================================

// the player's blaster bolt in the chase: a short red laser that flies in a straight line
// (Jack: renamed from Bolt, because Dylan's flight-cannon.js has its own class Bolt)
class ChaseBolt {
  constructor(x, y, z, aimX, aimY, aimZ) {
    this.life = 1.2;
    let direction = createVector(aimX - x, aimY - y, aimZ - z);
    direction.setMag(CHASE_BOLT_SPEED);
    // fired from a moving ship, the bolt keeps the ship's forward speed too,
    // so it always pulls away at CHASE_BOLT_SPEED instead of looking slow next to the ship
    this.vx = direction.x;
    this.vy = direction.y;
    this.vz = direction.z - shipSpeed();
    // a red laser pointing the way the player sees it fly
    this.shape = new LaserShape(x, y, z, direction.x, direction.y, direction.z, LASER_RED, 1.6);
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

  // Dylan's cannon.clear() removes every bolt with remove()
  remove() {
    this.shape.remove();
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
  // fromFront: appears ahead and settles in front of the player; otherwise comes from behind and stays behind
  // bounty: the big bounty ship (comes from behind, overtakes you and stays ahead, worth BOUNTY_COINS)
  constructor(side, number, fromFront = true, bounty = false) {
    this.fromFront = fromFront;
    this.bounty = bounty;
    let template = bounty ? bountyTemplate : pirateTemplate;
    this.side = side;                 // -1 = left, 1 = right
    this.health = 3;
    this.flashTime = 0;
    this.fireTimer = ARRIVE_TIME + 1.2 + number * 0.48 + random(0, 0.35);   // made after the warning: first shot soon after arriving
    this.offsetX = side * random(5, 7);
    this.offsetY = random(-1.5, 1);   // pirates fly in a low band; the bounty ship flies above them
    this.offsetZ = -12 - number * 4;  // how far ahead of the player it settles
    if (!fromFront) {
      // it comes from behind and stays level with the player, off to the side:
      // further back it would be outside the third-person view (camera 7 m behind)
      this.offsetZ = -5;              // in front of the ship so the third-person camera sees it
      this.offsetX = side * random(4.5, 5.5);
    }
    if (bounty) {
      this.health = BOUNTY_HEALTH;
      this.offsetX = -side * 1;       // near the middle, high above the pirates' band so they never cover it
      this.offsetY = 5.5;
      this.offsetZ = -24;
    }
    this.lookAhead = random(3, 14);   // how early it notices a rock in its way: short-sighted pirates crash
    this.dodgeSpeed = random(1.5, 2.6);   // how quickly it slides out of the way
    this.pebbleHits = 0;
    this.rocksHit = [];               // rocks that already hit it

    // entrance: a fast curved fly-in, in coordinates relative to the player's ship (+z is behind).
    // From the front: dive in from above, out of view -> through the middle of the view ->
    // over the cockpit to behind the player -> swing up beside the player into place.
    // From behind: climb in from below and behind, out of view -> into place behind the player.
    let s = side;
    let path = fromFront ? [
      [s * 4, 22, -95], [s * 1.5, 4, -30], [s * 1, 2.2, 0], [s * 3, 1.5, 16],
      [this.offsetX, this.offsetY, 4], [this.offsetX, this.offsetY, this.offsetZ]
    ] : [
      [s * 3, -14, 45], [s * 5, -3, 18], [this.offsetX, this.offsetY, this.offsetZ]
    ];
    if (bounty) {
      // climbs in from below and behind, overtakes the player and takes the lead
      path = [[s * 3, -12, 45], [s * 6, -2, 12], [s * 4, 3, -8], [this.offsetX, this.offsetY, this.offsetZ]];
    }
    // the dive from above: a 5-shot volley that misses on both sides of the ship
    this.volleyLeft = fromFront ? 5 : 0;
    this.volleyTimer = 0;
    let points = [];
    for (let p of path) {
      points.push(new THREE.Vector3(p[0], p[1], p[2]));
    }
    this.path = new THREE.CatmullRomCurve3(points);
    this.entering = true;
    this.enterTime = 0;
    this.enterLength = bounty ? 3.5 : fromFront ? 3 : 2.2;   // seconds
    this.heading = new THREE.Vector3(0, 0, -1);
    this.flewBy = false;

    this.body = new AFrameP5.Box({
      x: ship.position.x + path[0][0],
      y: ship.position.y + path[0][1],
      z: ship.position.z + path[0][2],       // the start of its entrance path, out of view
      width: 1.4, height: 0.8, depth: 2.6,
      red: 60, green: 60, blue: 70,
      visible: template == null        // with the model loaded, these shapes only track position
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

    // the pirate model follows the (hidden) body; each pirate gets its own copy of the materials
    // so it can flash and glow on its own
    this.model = null;
    if (template) {
      let ship3d = template.scene.clone(true);
      ship3d.position.copy(template.center).multiplyScalar(-1);
      this.materials = [];
      this.glowMaterials = [];       // the red trim glows while it charges a shot
      // first collect every mesh (part) of the model
      let meshes = [];
      ship3d.traverse(function (node) {
        if (node.isMesh) {
          meshes.push(node);
        }
      });
      // then give each part its own copy of its material, so this pirate can flash alone
      for (let node of meshes) {
        let copy = node.material.clone();
        if (bounty && copy.color) {
          copy.color.lerp(new THREE.Color(0xffc640), 0.35);   // a gold tint marks the bounty ship
        }
        copy.userData.emissive = copy.emissive.clone();   // its own glow, to put back
        this.materials.push(copy);
        if (copy.name == 'red' || copy.name == 'redDark') {
          this.glowMaterials.push(copy);
        }
        node.material = copy;
      }
      let turn = new THREE.Group();
      turn.rotation.y = template.turn;   // nose toward -Z
      turn.scale.setScalar(template.scale);
      turn.add(ship3d);
      this.model = new THREE.Group();
      this.model.add(turn);
      world.scene.object3D.add(this.model);
      this.followBody();
    }
  }

  // fly along the entrance path; easing makes it slow at the ends and fastest through the middle
  enter(seconds) {
    this.enterTime += seconds;
    let t = min(this.enterTime / this.enterLength, 1);
    let eased = easeInOut(t);
    let p = this.path.getPointAt(eased);
    this.body.setPosition(ship.position.x + p.x, ship.position.y + p.y, ship.position.z + p.z);
    this.heading.copy(this.path.getTangentAt(eased));
    // diving in from above: fire a quick 5-shot volley that lands on both sides of the ship
    if (this.volleyLeft > 0 && eased > 0.12) {
      this.volleyTimer -= seconds;
      if (this.volleyTimer <= 0) {
        this.volleyTimer = 0.07;
        let side = this.volleyLeft % 2 == 0 ? 1 : -1;      // alternate left and right
        warningShots.push(new WarningShot({
          baseX: ship.position.x, baseY: ship.position.y,
          x: this.getX() - ship.position.x, y: this.getY() - ship.position.y, z: this.getZ() - ship.position.z,
          tx: side * random(3, 4.5), ty: random(-1, 1), tz: 25
        }));
        this.volleyLeft -= 1;
      }
    }
    // the moment it rushes past the cockpit
    if (this.fromFront && this.flewBy == false && p.z > -2) {
      this.flewBy = true;
      playFlyby();
    }
    if (t >= 1) {
      this.entering = false;
    }
  }

  // put the model where the body is, with the same wobble;
  // while entering it points along its path and banks into the turn
  followBody() {
    let body = this.body.tag.object3D;
    this.model.position.copy(body.position);
    if (this.entering) {
      this.model.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, -1), this.heading);
      this.model.rotateZ(-this.side * 0.5);
    } else {
      this.model.quaternion.copy(body.quaternion);
    }
  }

  // set the glow of some materials (null = back to their own glow)
  glow(materials, color) {
    for (let m of materials) {
      if (color) {
        m.emissive.setRGB(color[0], color[1], color[2]);
      } else {
        m.emissive.copy(m.userData.emissive);
      }
    }
  }

  remove() {
    world.remove(this.body);
    if (this.model) {
      this.model.removeFromParent();
      for (let m of this.materials) {
        m.dispose();
      }
    }
  }

  update(seconds) {
    if (this.entering) {
      this.enter(seconds);
    } else {
      // where the pirate wants to be: beside the player, a bit ahead
      // Dylan: pirates cut across the forward guns before peeling back to the flank
      let sweep = 0.6 + 0.52 * Math.cos(chaseTimer * 1.24 + this.offsetZ * 0.35);
      let targetX = ship.position.x + this.offsetX * sweep;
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

      // Jack (AI-assisted): keep every pirate inside the camera view. Before this, dodging a big
      // rock (or lagging behind when the player strafes) could push a pirate off the edge of the
      // screen, so the banner counted pirates the player could not see.
      let falling = chaseTimer > CHASE_LENGTH - RAMP_TIME;
      targetX = constrain(targetX, ship.position.x - PIRATE_MAX_SIDE, ship.position.x + PIRATE_MAX_SIDE);
      // two height bands: pirates low, the bounty ship high, so they never overlap on screen
      if (this.bounty) {
        targetY = constrain(targetY, ship.position.y + 4.5, ship.position.y + 6.5);
      } else {
        targetY = constrain(targetY, ship.position.y - 1.5, ship.position.y + 1.5);
      }
      if (falling == false) {
        targetZ = min(targetZ, ship.position.z - PIRATE_MIN_AHEAD);
      }

      // move a little toward the target every frame (smooth follow)
      let newX = lerp(this.getX(), targetX, sideSpeed * seconds);
      let newY = lerp(this.getY(), targetY, 1.15 * seconds);
      let newZ = lerp(this.getZ(), targetZ, 1.5 * seconds);
      // hard limit too, so a pirate can never lag far off screen
      let edge = PIRATE_MAX_SIDE + 2;
      newX = constrain(newX, ship.position.x - edge, ship.position.x + edge);
      if (falling == false) {
        newZ = min(newZ, ship.position.z - 1);
      }
      this.body.setPosition(newX, newY, newZ);
    }

    // small side-to-side wobble
    this.body.setRotation(0, 0, sin(frameCount * 0.05) * 10);
    if (this.model) {
      this.followBody();
    }

    this.fireTimer -= seconds;

    if (this.flashTime > 0) {
      this.flashTime -= seconds;
      if (this.flashTime <= 0) {
        this.body.setColor(60, 60, 70);
        if (this.model) {
          this.glow(this.materials, null);
        }
      }
    }

    // warning before a shot: the nose glows bright for CHARGE_TIME seconds
    let charging = this.fireTimer < CHARGE_TIME && this.fireTimer > 0;
    if (charging) {
      if (frameCount % 6 < 3) {
        this.nose.setColor(255, 255, 120);
      } else {
        this.nose.setColor(255, 80, 0);
      }
    } else {
      this.nose.setColor(150, 30, 30);
    }
    // on the model the red trim flickers hot while charging
    if (this.model && this.flashTime <= 0) {
      if (charging) {
        this.glow(this.glowMaterials, frameCount % 6 < 3 ? [1, 0.9, 0.3] : [1, 0.25, 0]);
      } else {
        this.glow(this.glowMaterials, null);
      }
    }
  }

  getX() { return this.body.getX(); }
  getY() { return this.body.getY(); }
  getZ() { return this.body.getZ(); }

  ringSize() { return this.bounty ? 3.6 : 2.2; }

  hitRadius() { return this.bounty ? 2.8 : 1.8; }

  // only once it is ahead of the player, so crashes happen where the player can see them
  isAheadOfPlayer() {
    return this.getZ() < ship.position.z;
  }

  // the closest rock (not a pebble) in its path within lookAhead meters, or null
  rockAhead() {
    if (this.entering || this.isAheadOfPlayer() == false) {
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
    if (this.bounty || this.entering || this.isAheadOfPlayer() == false) {   // the armored bounty ship shrugs rocks off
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
    if (this.model) {
      this.glow(this.materials, [1, 1, 1]);
    }
    this.flashTime = 0.08;
  }

  // only fire after catching up, and not while falling behind at the end
  readyToFire() {
    // in place: the front ones once they are ahead of the player, the one behind once it has caught up
    let caughtUp = this.fromFront ? this.getZ() < ship.position.z
                                  : abs(this.getZ() - (ship.position.z + this.offsetZ)) < 6;
    let notEnding = chaseTimer < CHASE_LENGTH - RAMP_TIME - 1;
    if (!this.entering && caughtUp && notEnding && this.fireTimer <= 0) {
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
    // the pirates fly along with the player, so the shot keeps the ship's forward speed too:
    // it is aimed at where the ship is now (plus the error), and always moves at SHOT_SPEED as the player sees it,
    // whether it comes from in front or from behind
    let aimZ = ship.position.z;

    let direction = createVector(aimX - x, aimY - y, aimZ - z);
    direction.setMag(SHOT_SPEED);
    this.vx = direction.x;
    this.vy = direction.y;
    this.vz = direction.z - shipSpeed();

    // a green laser, pointing the way the player sees it move
    this.shape = new LaserShape(x, y, z, direction.x, direction.y, direction.z, LASER_GREEN, 1.8);
    playLaser(0.8);
  }

  move(seconds) {
    this.shape.nudge(this.vx * seconds, this.vy * seconds, this.vz * seconds);
    this.life -= seconds;
  }

  hitsShip() {
    let d = dist(this.shape.getX(), this.shape.getY(), this.shape.getZ(),
                 ship.position.x, ship.position.y, ship.position.z);
    return d < 0.3 + SHIP_RADIUS + 0.2;
  }

  isGone() {
    return this.life <= 0 || this.shape.getZ() > ship.position.z + 30;   // far behind the ship
  }
}


// =====================================================
// smoother start and end (Jack; workshopped with Claude on 12/17/2026)
// =====================================================

// planets and coins fade out when a chase starts and fade back in when it ends.
// They have no collisions or pickups during a chase, so they must not stay on screen.
function fadeNormalSpace(target) {
  spaceFadeTarget = target;
  if (survey) {
    survey.root.visible = target == 1;
  }
}

function updateSpaceFade(seconds) {
  if (spaceFade == spaceFadeTarget) {
    return;
  }
  let step = seconds / FADE_TIME;
  if (spaceFade < spaceFadeTarget) {
    spaceFade = min(spaceFade + step, spaceFadeTarget);
  } else {
    spaceFade = max(spaceFade - step, spaceFadeTarget);
  }
  applySpaceFade();
}

// make every planet and coin material see-through by the fade amount
function applySpaceFade() {
  let things = [];
  for (let i = 0; i < planets.length; i++) {
    if (planets[i].mesh) {
      things.push(planets[i].mesh);
    }
  }
  for (let i = 0; i < coins.length; i++) {
    things.push(coins[i].mesh);
  }
  for (let thing of things) {
    thing.visible = spaceFade > 0;
    thing.traverse(function (node) {
      if (!node.isMesh) {
        return;
      }
      for (let m of [].concat(node.material)) {
        // remember each material's own settings the first time, so they can be put back exactly
        if (!fadeMaterials.has(m)) {
          fadeMaterials.set(m, { transparent: m.transparent, opacity: m.opacity });
        }
        let own = fadeMaterials.get(m);
        let transparent = spaceFade < 1 || own.transparent;
        if (m.transparent != transparent) {
          m.transparent = transparent;
          m.needsUpdate = true;    // three.js builds "opaque" into the shader, so it must be rebuilt
        }
        m.opacity = own.opacity * spaceFade;
      }
    });
  }
  if (spaceFade == 1) {
    fadeMaterials.clear();     // everything is back to its own settings
  }
}


// before a chase: the radar picks up a signal behind you and the cockpit glows red,
// faster and faster as the pirates get closer
function updatePrewarning(seconds) {
  let warning = 0;     // 0 = quiet, 1 = the pirates are here
  let left = 0;
  if (chaseActive == false && chaseRun == ship && !spaceEvent && ship.health > 0) {
    left = nextChaseDistance - ship.distance;
    if (left < PREWARN_DISTANCE) {
      warning = constrain(1 - left / PREWARN_DISTANCE, 0, 1);
    }
  }
  if (chaseActive && chaseTimer < WARNING_TIME) {
    warning = 1;
  }
  showAlarm(warning, seconds);

  // banner text before the chase (during the chase updateBanner takes over)
  if (chaseActive == false) {
    if (warning > 0) {
      makeChaseBanner();
      chaseBanner.html('UNKNOWN SIGNAL BEHIND YOU<br><span style="font-size:18px">' +
                       'Radar contact closing in · ' + max(0, round(left)) + ' m</span>');
      chaseBanner.style('opacity', String(0.5 + 0.5 * warning));
      chaseBanner.show();
      prewarnShowing = true;
    } else if (prewarnShowing) {
      chaseBanner.hide();
      prewarnShowing = false;
    }
  } else if (prewarnShowing) {
    chaseBanner.style('opacity', '1');
    prewarnShowing = false;
  }
}

// updateChase does not run on a planet or in the shipyard: clear the alarm and the radar text there
function clearStaleAlarm() {
  if (alarmGlow && performance.now() - alarmUpdatedAt > 200) {
    alarmGlow.style('opacity', '0');
    if (prewarnShowing) {
      chaseBanner.hide();
      prewarnShowing = false;
    }
  }
}

// red light pulsing around the screen edges, faster as the pirates get closer
function showAlarm(warning, seconds = 0) {
  alarmUpdatedAt = performance.now();
  if (!alarmGlow) {
    alarmGlow = createDiv('');
    alarmGlow.style('position', 'fixed');
    alarmGlow.style('inset', '0');
    alarmGlow.style('pointer-events', 'none');
    alarmGlow.style('z-index', '800');
    alarmGlow.style('background', 'radial-gradient(ellipse at center, rgba(255,0,0,0) 55%, rgba(255,30,30,0.65) 100%)');
  }
  if (warning <= 0) {
    alarmGlow.style('opacity', '0');
    return;
  }
  // pulses speed up from about one per 1.2 s to one per 0.35 s
  let period = lerp(1.2, 0.35, warning);
  alarmTime += seconds;
  let pulse = 0.5 + 0.5 * sin(alarmTime / period * TWO_PI);
  alarmGlow.style('opacity', String(warning * (0.25 + 0.6 * pulse)));
}


// warning shots: during the warning, shots from pirates behind and in front of you streak past the cockpit.
// They miss on purpose and fly on until they hit a rock.
function updateWarningShots(seconds) {
  if (chaseTimer < WARNING_TIME) {
    warningShotTimer -= seconds;
    if (warningShotTimer <= 0) {
      if (burstLeft == 0) {
        // a new burst, from behind or from in front (the pirates close in from both sides).
        // They cross the view at a steep angle and miss, to the left or right of the ship.
        let side = random([-1, 1]);
        let size = BURST_SIZE;
        if (random() < 0.4) {
          // from behind and above the other side: cuts down across the view, past you and on ahead
          burstFrom = {
            x: -side * random(6, 9), y: random(4, 7), z: random(30, 40),
            tx: side * random(3, 4.5), ty: random(-1, 0.5), tz: -50
          };
        } else {
          // from high up in front: comes down at you, aimed where you are steering (a lead),
          // and misses by only 2 to 3 m
          let travel = 100 / WARNING_SHOT_SPEED;          // about how long it takes to reach you
          let leadX = ship.velocity.x * travel * 0.8;
          let leadY = ship.velocity.y * travel * 0.8;
          burstFrom = {
            x: -side * random(3, 6), y: random(8, 14), z: -random(90, 110),
            tx: leadX + side * random(2, 3), ty: leadY + random(-0.8, 0.5), tz: 20
          };
          size = FRONT_BURST_SIZE;
        }
        // the burst's left/right and up/down are fixed in the world now, so if the player
        // steers away after the first shot, the next shots don't follow the ship
        burstFrom.baseX = ship.position.x;
        burstFrom.baseY = ship.position.y;
        burstLeft = size;
      }
      warningShots.push(new WarningShot(burstFrom));
      burstLeft -= 1;
      // quick shots, then a short pause before the next burst
      warningShotTimer = burstLeft > 0 ? 0.08 : random(0.3, 0.55);
    }
  }
  for (let i = warningShots.length - 1; i >= 0; i--) {
    let w = warningShots[i];
    let hit = false;
    for (let step = 0; step < 4 && hit == false; step++) {   // fast, so check in small steps like bolts
      w.move(seconds / 4);
      hit = w.hitRock();
    }
    if (hit || w.life <= 0) {
      w.shape.remove();
      warningShots.splice(i, 1);
    }
  }
}

class WarningShot {
  // aim: { x, y, z } where the gun is and { tx, ty, tz } a point on its line, both relative to the ship
  constructor(aim) {
    this.life = 1.5;
    // direction as the player sees it (relative to the ship), from behind to just past the cockpit
    let seen = createVector(aim.tx - aim.x, aim.ty - aim.y, aim.tz - aim.z);
    seen.setMag(WARNING_SHOT_SPEED);
    // add the ship's own forward speed, so the shot keeps that line while the ship flies on
    this.vx = seen.x;
    this.vy = seen.y;
    this.vz = seen.z - shipSpeed();
    // a green laser along the line the player sees
    this.shape = new LaserShape(aim.baseX + aim.x, aim.baseY + aim.y, ship.position.z + aim.z,
                                seen.x, seen.y, seen.z, LASER_GREEN, 1.8);
    playLaser(0.8);
  }

  move(seconds) {
    this.shape.nudge(this.vx * seconds, this.vy * seconds, this.vz * seconds);
    this.life -= seconds;
  }

  // a rock in the way gets knocked and chipped
  hitRock() {
    for (let a of asteroids) {
      if (dist(this.shape.getX(), this.shape.getY(), this.shape.getZ(), a.getX(), a.getY(), a.getZ()) < a.size + 0.3) {
        a.health -= 1;
        a.flash();
        a.shape.applyImpulse(0, 0, -BOLT_PUSH);
        if (explosions.length < 25) {
          explosions.push(new RockBurst(this.shape.getX(), this.shape.getY(), this.shape.getZ(), 0.6, a.color(), 3, 0.6));
        }
        return true;
      }
    }
    return false;
  }
}


// small sounds made with Web Audio (no sound files)
function chaseSound() {
  try {
    if (chaseAudio == null) {
      chaseAudio = new AudioContext();
    }
    return chaseAudio;
  } catch (error) {
    return null;
  }
}

// a Star Wars style laser "pew": a falling tone with a fast metallic ring on it.
// pitch 1 = our lasers, lower = the pirates'
function playLaser(pitch) {
  let audio = chaseSound();
  if (!audio) {
    return;
  }
  let now = audio.currentTime;
  let tone = audio.createOscillator();
  let ring = audio.createOscillator();
  let ringAmount = audio.createGain();
  let gain = audio.createGain();
  tone.type = 'sine';
  tone.frequency.setValueAtTime(1900 * pitch, now);
  tone.frequency.exponentialRampToValueAtTime(320 * pitch, now + 0.18);
  ring.type = 'square';
  ring.frequency.value = 95 * pitch;              // the ring that makes it sound like a laser
  ringAmount.gain.setValueAtTime(420 * pitch, now);
  ringAmount.gain.exponentialRampToValueAtTime(40, now + 0.18);
  ring.connect(ringAmount).connect(tone.frequency);
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(0.06, now + 0.008);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.22);
  tone.connect(gain).connect(audio.destination);
  tone.start(now);
  ring.start(now);
  tone.stop(now + 0.23);
  ring.stop(now + 0.23);
}

// a pirate rushing past the cockpit: a burst of noise that sweeps up and fades (Doppler-like whoosh)
function playFlyby() {
  let audio = chaseSound();
  if (!audio) {
    return;
  }
  let now = audio.currentTime;
  let length = 0.7;
  let buffer = audio.createBuffer(1, audio.sampleRate * length, audio.sampleRate);
  let data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) {
    data[i] = Math.random() * 2 - 1;
  }
  let noise = audio.createBufferSource();
  noise.buffer = buffer;
  let filter = audio.createBiquadFilter();
  filter.type = 'bandpass';
  filter.Q.value = 1.2;
  filter.frequency.setValueAtTime(400, now);
  filter.frequency.exponentialRampToValueAtTime(2200, now + 0.25);
  filter.frequency.exponentialRampToValueAtTime(300, now + length);
  let gain = audio.createGain();
  gain.gain.setValueAtTime(0.0001, now);
  gain.gain.exponentialRampToValueAtTime(0.35, now + 0.22);
  gain.gain.exponentialRampToValueAtTime(0.0001, now + length);
  noise.connect(filter).connect(gain).connect(audio.destination);
  noise.start(now);
}
