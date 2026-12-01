// AI-assisted example for the first flight checkpoint, November 25, 2026.
const FORWARD_SPEED = 12; // meters per second
const STEERING_SPEED = 6;
const FLIGHT_HALF_WIDTH = 8;
const FLIGHT_HALF_HEIGHT = 5;
const STARFIELD_DEPTH = 90;
const SHIP_RADIUS = 0.35;
const MAX_HEALTH = 3;
const COIN_SCORE_BONUS = 25;
const universeDev=new URLSearchParams(location.search).has('universeDev');
const SAVE_KEY = 'planet-parade-progress-v1'+(universeDev?'-dev':'');
let progress = { totalCoins: 0, highScore: 0, bestDistance: 0 };
let savingRun = false;
let recordMessage = '';
const FIRST_PLANET_DISTANCE = 55;
const LOOK_AHEAD = 105;
const MIN_WARNING_DISTANCE = 28;
const START_GAP = 48; // meters between planet centers
const MIN_GAP = 22;
const FULL_DIFFICULTY_DISTANCE = 1800;

let world;
let ship;
let starField;
const starMatrix=new THREE.Matrix4();
let distanceDisplay;
let planets = [];
let recentModels = [];
const unavailableModels = new Set();
let nextPlanetDistance;
let launchPosition;
let lastHudText;
let lastVrHudText;
let vrPanel;
let vrCanvas;

function setup() {
  noCanvas(); // A-Frame draws the scene. p5 runs the flight logic.
  const scene = document.getElementById('space');
  // A-Frame must finish loading its geometry system before we add shapes.
  if (scene.hasLoaded) {
    startFlight();
  } else {
    scene.addEventListener('loaded', startFlight, { once: true });
  }
}

function startFlight() {
  world = new AFrameP5.World('space');
  world.enableWASD(false);
  world.hideCursor();
  world.setBackground(0, 0, 0);
  // Read the rig's starting position after A-Frame applies its position attribute.
  const rig = world.camera.holder;
  if (rig.hasLoaded) prepareRun();
  else rig.addEventListener('loaded', prepareRun, { once: true });
}

function prepareRun() {
  launchPosition = world.camera.holder.object3D.position.clone();
  distanceDisplay = select('#distance');
  select('#restart').mousePressed(() => restartRun());
  progress = loadProgress();
  prepareCoins();
  vrCanvas = createGraphics(768, 144);
  const material = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(vrCanvas.canvas),
    transparent: true, depthTest: false });
  vrPanel = new THREE.Mesh(new THREE.PlaneGeometry(1.28, 0.24), material);
  vrPanel.position.set(0, -0.48, -1.6);
  vrPanel.visible = false;
  world.camera.cameraEl.object3D.add(vrPanel);
  createStars();
  prepareSurveyChart();
  groundInputs();
  byId('return-yard').onclick = openShipyard;
  openShipyard();
}

function draw() {
  tickShipFlower(flightModel,Math.min(deltaTime/1000,.08));
  updateGroundCombat(Math.min(deltaTime/1000,.05));
  if(shipyardOpen) stopChaseNow(); // Jack: clean up the pirate chase
  if(shipyardOpen){tickRoom(Math.min(deltaTime/1000,.08));return;}
  if(!ship)return;
  vrPanel.visible = world.scene.is('vr-mode');
  if (ship.health === 0) { stopChaseNow(); return; } // Jack: clean up the pirate chase on game over
  const seconds = min(deltaTime / 1000, 0.05);
  updatePhenomena(seconds);
  if (!ship.health)return;
  if (survey?.active) {
    advanceSurvey(seconds);
    if (!shipyardOpen) updateHud();
    return;
  }
  ship.update(seconds);
  updateChase(seconds); // Jack: random pirate chase event
  if (chaseActive) { recycleStars(); updateHud(); return; } // Jack: planets and coins pause during the chase
  recycleStars();
  updateCoins(seconds); // A pickup on the last frame counts before we bank the run.
  updatePlanets(seconds);
  if (ship.health > 0) advanceSurvey(seconds);
  else byId('survey-hud').hidden = true;
  updateHud();
}

function restartRun(directSurvey = false) {
  if (savingRun) return;
  resetPhenomena();
  if (ship) {
    world.camera.nudgePosition(-ship.x, -ship.y, ship.distance);
    recycleStars(true);
  }
  for (const planet of planets) planet.remove();
  for (const coin of coins) coin.remove();
  coins.length = 0;
  planets = [];
  recentModels = [];
  nextPlanetDistance = FIRST_PLANET_DISTANCE;
  ship = new Spaceship();
  startSurveyChart(directSurvey);
  recordMessage = '';
  document.getElementById('game-over').hidden = true;
  updateHud();
}

function keyPressed(event) {
  if (shipyardOpen || !ship || event?.repeat) return;
  if (chaseActive) return; // Jack: no landing in the middle of a pirate chase
  if (key.toLowerCase() === 'p') testChase(); // Jack: P = start a pirate chase (testing)
  if (ship.health === 0) {
    if (key.toLowerCase() === 'r') restartRun();
    return;
  }
  if (key.toLowerCase() === 'e') survey?.action();
  if (key.toLowerCase() === 'f') survey?.disembark();
  if (key.toLowerCase() === 'q') survey?.depart();
}

function updatePlanets(seconds) {
  while (nextPlanetDistance <= ship.distance + LOOK_AHEAD) {
    let choices = PLANET_MODELS.filter(model => !unavailableModels.has(model) && !recentModels.includes(model));
    if (!choices.length) choices = PLANET_MODELS.filter(model => !unavailableModels.has(model));
    if (choices.length) {
      const model = random(choices);
      recentModels.push(model);
      if (recentModels.length > 8) recentModels.shift();
      // Centers stay within four meters of the middle. Either outer edge stays clear.
      planets.push(new Planet(model, launchPosition.x + random(-4, 4),
        launchPosition.y + random(-2.8, 2.8), launchPosition.z - nextPlanetDistance));
    }
    const difficulty = constrain(ship.distance / FULL_DIFFICULTY_DISTANCE, 0, 1);
    nextPlanetDistance += lerp(START_GAP, MIN_GAP, difficulty);
  }
  for (let i = planets.length - 1; i >= 0; i--) {
    const planet = planets[i];
    planet.update(seconds);
    if (planet.request.signal.aborted || (planet.passed && ship.position.z < planet.position.z - 12)) {
      planet.remove();
      planets.splice(i, 1);
    } else if (ship.cooldown === 0 && planet.touchesShip()) {
      planet.damagedShip = true;
      damageRushShip();
      if(!ship.health)break;
    }
  }
}

function damageRushShip(){
  if(ship.cooldown || !ship.health)return;
  if(ship.shieldCharges>0)ship.shieldCharges--;
  else ship.health--;
  ship.cooldown=1.2+.35*equipmentTier('stability');
  if(!ship.health){spaceEvent?.close();spaceEvent=null;finishRun();}
}

function loadProgress() {
  try {
    const data = getItem(SAVE_KEY) || {};
    const clean = {};
    for (const field of ['totalCoins', 'highScore', 'bestDistance']) {
      clean[field] = Number.isSafeInteger(data[field]) && data[field] >= 0 ? data[field] : 0;
    }
    clean.atlas = data.atlas || {};
    clean.materials = data.materials || {};
    clean.harvested = data.harvested || {};
    clean.flowerVisits = data.flowerVisits || [];
    clean.flowerSteps = Number(data.flowerSteps) || 0;
    clean.ownedUpgrades = data.ownedUpgrades || {};
    clean.equippedUpgrades = data.equippedUpgrades || {};
    return {...data,...clean};
  } catch {
    return { ...progress };
  }
}

async function finishRun() {
  if (ship.awarded) return;
  ship.awarded = true;
  savingRun = true;
  const meters = floor(ship.distance);
  const earned = ship.coinsCollected;
  const score = ship.score;
  const bank = () => {
    const saved = loadProgress();
    const records = [];
    if (meters > saved.bestDistance) records.push('distance');
    if (score > saved.highScore) records.push('score');
    recordMessage = records.length ? 'New personal best in ' + records.join(' and ') + '!' : '';
    progress = { ...saved, totalCoins: saved.totalCoins + earned, highScore: Math.max(saved.highScore, score),
      bestDistance: Math.max(saved.bestDistance, meters) };
    storeItem(SAVE_KEY, progress);
  };
  select('#save-status').html('');
  try {
    // Two game tabs can finish together. Read and update the shared balance in turn.
    if (navigator.locks) await navigator.locks.request(SAVE_KEY, bank);
    else bank();
  } catch {
    select('#save-status').html('Browser storage is unavailable. This result could not be saved.');
  }
  savingRun = false;
  select('#final-distance').html(meters + ' m');
  select('#final-score').html('Score ' + score);
  select('#final-coins').html('Coins earned ' + earned + ' · Balance ' + progress.totalCoins);
  select('#records').html('Best distance ' + progress.bestDistance + ' m · High score ' + progress.highScore);
  select('#record-message').html(recordMessage);
  document.getElementById('game-over').hidden = false;
  updateHud();
}

function updateHud() {
  let message = 'Health ' + ship.health + '/' + ship.maxHealth + '   ·   ' + floor(ship.distance) + ' m';
  message += '   ·   Score ' + ship.score + '   ·   Coins ' + ship.coinsCollected;
  if (ship.health === 0) {
    message = 'Game over · ' + floor(ship.distance) + ' m · Score ' + ship.score + ' · Coins ' + ship.coinsCollected;
    message += '\nBalance ' + progress.totalCoins + ' · Best ' + progress.bestDistance + ' m · High score ' + progress.highScore;
    message += '\n' + (recordMessage ? recordMessage + ' · ' : '') + 'R to restart';
  } else if (ship.cooldown > 0) message += '   ·   Hit';
  if (world.scene.is('vr-mode') && ship.health > 0 && survey && (survey.active || survey.available)) {
    message += '\n' + surveyReadout();
    if (survey.active) message += ' · B: depart';
    if (survey.mode === 'parked') message += ' · X: walk';
  }
  if(performance.now()<noticeUntil)message+='\n'+surveyNotice;
  if (message !== lastHudText) {
    lastHudText = message;
    distanceDisplay.html(ship.health ? message : '');
  }
  if (!vrPanel.visible || message === lastVrHudText) return;
  lastVrHudText = message;
  vrCanvas.clear();
  vrCanvas.fill(255);
  vrCanvas.textSize(24);
  vrCanvas.textAlign(CENTER, CENTER);
  vrCanvas.text(message, 384, 72);
  vrPanel.material.map.needsUpdate = true;
}

class Spaceship {
  constructor() {
    this.distance = 0;
    this.coinsCollected = 0;
    this.awarded = false;
    this.x = 0;
    this.y = 0;
    this.maxHealth = MAX_HEALTH;
    this.maxHealth += equipmentTier('hull');
    this.shieldCharges = equipmentTier('shield');
    this.health = this.maxHealth;
    this.cooldown = 0;
    this.position = launchPosition.clone();
    this.direction = createVector(0, 0);
  }

  
  get score() {
    return Math.floor(this.distance)
      + this.coinsCollected * COIN_SCORE_BONUS
      + (this.comboBonus || 0); // Shuangran: add coin combo bonus
  }


  update(seconds) {
    const direction = this.direction.set(0, 0);
    if (keyIsDown('KeyW')) direction.y += 1;
    if (keyIsDown('KeyS')) direction.y -= 1;
    if (keyIsDown('KeyA')) direction.x -= 1;
    if (keyIsDown('KeyD')) direction.x += 1;

    if(world.scene.is('vr-mode')){
      const stick=world.getControllerLeftThumbstickRawData() || {};
      if(Math.abs(stick.x)>.15)direction.x+=stick.x;
      if(Math.abs(stick.y)>.15)direction.y-=stick.y;
    }
    // Preserve the strength of a partial stick tilt and cap diagonal speed.
    direction.limit(1);
    const step = STEERING_SPEED * seconds * (1+.16*equipmentTier('maneuverability'));
    const pull=spaceEvent?.pull();
    const nextX = constrain(this.x + (pull?.x || 0)*seconds + direction.x * step, -FLIGHT_HALF_WIDTH, FLIGHT_HALF_WIDTH);
    const nextY = constrain(this.y + (pull?.y || 0)*seconds + direction.y * step, -FLIGHT_HALF_HEIGHT, FLIGHT_HALF_HEIGHT);
    const forwardStep = FORWARD_SPEED * seconds * (1+.12*equipmentTier('engine'));
    world.camera.nudgePosition(nextX - this.x, nextY - this.y, -forwardStep);
    this.x = nextX;
    this.y = nextY;
    this.distance += forwardStep;
    this.position.set(launchPosition.x + nextX, launchPosition.y + nextY, launchPosition.z - this.distance);
    this.cooldown = Math.max(0, this.cooldown - seconds);
  }
}

function createStars() {
  const startZ=world.camera.holder.object3D.position.z;
  starField=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial(),160);
  // All stars share a shape. Each instance keeps its own size, position and shade.
  for(let i=0;i<starField.count;i++){
    const brightness=random(155,255)/255, size=random(.035,.10);
    starMatrix.makeScale(size,size,size).setPosition(random(-26,26),random(-19,19),startZ-random(STARFIELD_DEPTH));
    starField.setMatrixAt(i,starMatrix);
    starField.setColorAt(i,new THREE.Color().setRGB(brightness,brightness,brightness,THREE.SRGBColorSpace));
  }
  starField.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  starField.frustumCulled=false; // Stars recycle around the pilot as the course advances.
  world.scene.object3D.add(starField);
}

function recycleStars(reset=false) {
  const shipZ=world.camera.holder.object3D.position.z;
  const transforms=starField.instanceMatrix;
  let changed=false;
  for(let i=0;i<starField.count;i++){
    // Three stores the Z translation at index 14 of each 16-number matrix.
    const z=i*16+14;
    if(reset || transforms.array[z]>shipZ+12){
      transforms.array[z]=reset ? launchPosition.z-random(STARFIELD_DEPTH) : transforms.array[z]-STARFIELD_DEPTH;
      changed=true;
    }
  }
  if(changed)transforms.needsUpdate=true;
}
