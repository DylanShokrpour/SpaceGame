// AI-assisted example for the first flight checkpoint, November 25, 2026.
const FORWARD_SPEED = 12; // meters per second
const STEERING_SPEED = 6;
const FLIGHT_HALF_WIDTH = 15;
const FLIGHT_HALF_HEIGHT = 9;
const STARFIELD_DEPTH = 90;
const SHIP_RADIUS = 0.35;
const MAX_HEALTH = 3;
const COIN_SCORE_BONUS = 25;
const STARTER_SURVEY_WEAPON = 'sporelight-carbine';
const universeDev=new URLSearchParams(location.search).has('universeDev');
const SAVE_KEY = 'planet-parade-progress-v1'+(universeDev?'-dev':'');
let progress = { totalCoins: 0, highScore: 0, bestDistance: 0,
  groundOwned: {[STARTER_SURVEY_WEAPON]:true}, groundSlots: {right:STARTER_SURVEY_WEAPON} };
let savingRun = false;
let recordMessage = '';
const FIRST_PLANET_DISTANCE = 55;
const LOOK_AHEAD = 138;
const MIN_WARNING_DISTANCE = 28;

let world;
let ship;
let rushGame;
let starField;
const starMatrix=new THREE.Matrix4();
let planets = [];
let recentModels = [];
const unavailableModels = new Set();
let nextPlanetDistance;
let launchPosition;
let lastHudText;
let lastVrHudText;
let vrPanel;
let vrCanvas;
let gameReady = false;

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
  try {
    world = new AFrameP5.World('space');
    world.enableWASD(false);
    world.hideCursor();
    world.setBackground(0, 0, 0);
    // Read the rig's starting position after A-Frame applies its position attribute.
    const rig = world.camera.holder;
    if (rig.hasLoaded) prepareRun();
    else rig.addEventListener('loaded', prepareRun, { once: true });
  } catch (error) {
    console.error('Starting A-Frame', error);
    setStartupState('Could not start the 3D scene: ' + error.message, true);
  }
}

async function prepareRun() {
  try {
    setStartupState('Preparing your ship and 3D hub…');
    launchPosition = world.camera.holder.object3D.position.clone();
    select('#restart').mousePressed(() => restartRun());
    progress = loadProgress();
    gameAudio = new GameAudio();
    prepareCoins();
    vrCanvas = createGraphics(768, 144);
    const material = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(vrCanvas.canvas),
      transparent: true, depthTest: false });
    vrPanel = new THREE.Mesh(new THREE.PlaneGeometry(1.28, 0.24), material);
    vrPanel.position.set(0, -0.48, -1.6);
    vrPanel.visible = false;
    world.camera.cameraEl.object3D.add(vrPanel);
    rushGame = new RushGame();
    world.scene.addEventListener('enter-vr', () => {
      rushGame.restoreBank();
      if (chaseActive) centerChaseCamera();
    });
    world.scene.addEventListener('exit-vr', () => {
      requestAnimationFrame(() => {
        if (!shipyardOpen && ship?.health && survey?.mode !== 'walk') centerCockpitView();
      });
    });
    prepareViewControls();
    const flightControls = byId('advanced-flight');
    flightControls.onchange = () => setAdvancedFlight(flightControls.checked);
    setAdvancedFlight(advancedFlight);
    feedback = new GameFeedback();
    upgradeManifest = new UpgradeManifest();
    changeProgress(()=>true).catch(console.warn); // Migrate achievement status, without retroactive rewards.
    createStars();
    prepareSurveyChart();
    groundInputs();setupBelt();
    byId('return-yard').onclick = openShipyard;
    gameReady = true;
    await openShipyard();
  } catch (error) {
    gameReady = false;
    console.error('Preparing the game', error);
    setStartupState('Could not prepare the game: ' + error.message, true);
  }
}

function draw() {
  if (!gameReady) return; // setup may still be waiting for A-Frame or assets.
  updateBoostView(Math.min(deltaTime / 1000, .05));
  drawBelt();
  if (updatePauseAndWarp()) {
    byId('survey-hud').hidden = true;
    byId('flight-notices').hidden = true;
    vrPanel.visible = false;
    return;
  }
  if(document.querySelector('dialog.cargo[open]'))return;
  orbitalTick(Math.min(deltaTime/1000,.05));
  gameAudio?.tick();
  tickButtonPresses(Math.min(deltaTime/1000,.05));
  upgradeManifest?.tick(Math.min(deltaTime/1000,.05));
  feedback?.tick(Math.min(deltaTime/1000,.05));
  tickShipFlower(flightModel,Math.min(deltaTime/1000,.08));
  updateGroundCombat(Math.min(deltaTime/1000,.05));
  if(shipyardOpen) stopChaseNow(); // Jack: clean up the pirate chase
  if(shipyardOpen){
    if(feedback?.dialog.open)yardRoom.walk?.reset();
    else tickRoom(Math.min(deltaTime/1000,.08));
    return;
  }
  if(!ship)return;
  vrPanel.visible = world.scene.is('vr-mode');
  if (ship.health === 0) {
    stopChaseNow();
    rushGame.restoreBank();
    return;
  }
  const seconds = min(deltaTime / 1000, 0.05);
  rushGame.update(seconds);
  updateEdgeGlow(); // Jack: red glow near the edge of the flight area
  if (!shipyardOpen) updateHud();
}

function keyPressed(event) {
  if (shipyardOpen || !ship || event?.repeat || document.querySelector('dialog.cargo[open]')) return;
  if (gamePaused || warp) return; // Jack: no game keys while paused or jumping (Esc: see pause-warp.js)
  if (ship.pilot && ship.health && (!survey?.active || survey.mode==='flight')
      && (event?.code === 'ArrowLeft' || event?.code === 'ArrowRight')) event.preventDefault();
  if (chaseActive) return; // Jack: no landing in the middle of a pirate chase
  if (key.toLowerCase() === 'p') testChase(); // Jack: P = start a pirate chase (testing)
  if (ship.health === 0) {
    if (key.toLowerCase() === 'r') restartRun();
    return;
  }

  if (!world.scene.is('vr-mode') && ['+', '=', '-'].includes(event?.key)
      && !event.metaKey && !event.ctrlKey) {
    const camera = world.camera.cameraEl;
    const currentFov = camera.getAttribute('camera').fov;
    const step = event.key === '-' ? 5 : -5;
    camera.setAttribute('camera', 'fov', Math.max(45, Math.min(100, currentFov + step)));
    return false;
  }

  if (key.toLowerCase() === 'v')useFleetAbility();
  if (key.toLowerCase() === 'e') survey?.action();
  if (key.toLowerCase() === 'f') survey?.disembark();
  if (key.toLowerCase() === 'q') survey?.depart();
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
    clean.groundOwned = {...data.groundOwned};
    clean.groundSlots = {...data.groundSlots};
    return prepareCargo({...data,...clean});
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
    const unlocked=unlockAchievements(progress);
    storeItem(SAVE_KEY, progress);
    showSavedFeedback([],unlocked);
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

  // Get the player's flight statistics
  const completedCombos = ship.completedCombos || 0;
  const comboPoints = ship.comboBonus || 0;
  const encounterPoints = ship.encounterScore || 0;
  const coinPoints = earned * COIN_SCORE_BONUS;


  // Display flight statistics
  byId("final-distance").textContent =
    meters.toLocaleString() + " m";

  byId("final-coins").textContent =
    earned.toLocaleString();

  byId("final-combos").textContent =
    completedCombos;


  // Display the score breakdown
  byId("distance-points").textContent =
    "+" + meters.toLocaleString();

  byId("coin-points").textContent =
    "+" + coinPoints.toLocaleString();

  byId("combo-points").textContent =
    "+" + comboPoints.toLocaleString();

  byId("encounter-points").textContent =
    "+" + encounterPoints.toLocaleString();


  // Display personal records
  byId("report-best-distance").textContent =
    "Best Distance: " +
    progress.bestDistance.toLocaleString() + " m";

  byId("report-best-score").textContent =
    "High Score: " +
    progress.highScore.toLocaleString();

  byId("report-balance").textContent =
    "Coin Balance: " +
    progress.totalCoins.toLocaleString();


  // Show a message when a record is broken
  byId("record-message").textContent = recordMessage;


  // Show the game over screen
  byId("game-over").hidden = false;
  byId("game-over").scrollTop = 0;

  animateFinalScore(score);

  updateHud();
}

// Animate the final score
let scoreAnimationId = null;

function animateFinalScore(finalScore) {

  const scoreDisplay = byId("final-score");

  const duration = 1200;
  const startTime = performance.now();

  // Stop the previous animation
  cancelAnimationFrame(scoreAnimationId);

  // Respect reduced motion settings
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {

    scoreDisplay.textContent = finalScore.toLocaleString();

    return;
  }

  scoreDisplay.textContent = "0";


  function updateScore(currentTime) {

    // Stop if the player has restarted
    if (byId("game-over").hidden) {
      return;
    }

    const elapsed = currentTime - startTime;

    const progress = Math.max(
      0,
      Math.min(elapsed / duration, 1)
    );

    // Slow down as the score approaches the final value
    const easedProgress = 1 - Math.pow(1 - progress, 3);

    const currentScore = Math.floor(
      finalScore * easedProgress
    );

    scoreDisplay.textContent = currentScore.toLocaleString();


    if (progress < 1) {

      scoreAnimationId = requestAnimationFrame(updateScore);

    } else {

      scoreDisplay.textContent = finalScore.toLocaleString();

    }

  }

  scoreAnimationId = requestAnimationFrame(updateScore);

}

function updateHud() {
  const onFoot=survey?.mode==='walk';
  const status=onFoot ? 'Suit health '+survey.playerHealth+'/'+SURVEY_SUIT_HEALTH
    : 'Ship health '+ship.health+'/'+ship.maxHealth+'   ·   '+floor(ship.distance)+' m'
      +'   ·   Score '+ship.score+'   ·   Coins '+ship.coinsCollected;
  let message = status;
  if (ship.health === 0) {
    message = 'Game over · ' + floor(ship.distance) + ' m · Score ' + ship.score + ' · Coins ' + ship.coinsCollected;
    message += '\nBalance ' + progress.totalCoins + ' · Best ' + progress.bestDistance + ' m · High score ' + progress.highScore;
    message += '\n' + (recordMessage ? recordMessage + ' · ' : '') + 'R to restart';
  } else if (!onFoot && ship.cooldown > 0) message += '   ·   Hit';
  const statusLength=message.length;
  const surveyMessage=surveyReadout();
  const pilot=survey?.active ? survey.mode==='flight' && survey.pilot : ship.pilot;
  if (ship.health && pilot) {
    const speed=survey?.active ? pilot.velocity.length() : chaseActive ? shipSpeed() : ship.forwardSpeed();
    const course=!survey?.active && (Math.abs(ship.x)>FLIGHT_HALF_WIDTH*(1-RUSH_PILOT.edgeZone)
      || Math.abs(ship.y)>FLIGHT_HALF_HEIGHT*(1-RUSH_PILOT.edgeZone));
    message+='\n'+pilotReadout(pilot,speed)+(course?' · Course assist':'');
  }
  if(flightModel?.userData.fleetId && !survey?.active && ship.health){
    message+='\n'+(ship.ability?.name || ('Ship ability · V / Y'+(ship.abilityCooldown>0?' · recharging':'')));
    if(flightModel.userData.fleetId==='rift-lance' && !ship.ability && !ship.slipstreamCharge)message+=' · Fly a near miss to charge';
    if (!(ship.distance < ship.radarLostUntil) && fleetPhase(ship,'deep-space-sonar',['Sweep'])){
      const ahead=planets.filter(p=>!p.passed && p.mesh).sort((a,b)=>b.position.z-a.position.z)[0];
      if(ahead)message+=' · Contact '+Math.round(rushDistance(ahead.position,ship.position))+' m';
    }
  }
  if (ship.health && !survey?.active && ship.distance < ship.encounterMessageUntil) message += '\n' + ship.encounterMessage;
  if(performance.now()<noticeUntil)message+='\n'+surveyNotice;
  const desktopNotes=message.slice(status.length).split('\n').map(line=>line.replace(/^[\s·]+/,'')).filter(Boolean);
  const showChase=chaseActive && ship.health>0;
  const noticePanel=byId('flight-notices');
  noticePanel.hidden=world.scene.is('vr-mode') || !ship.health || !showChase && !desktopNotes.length;
  byId('flight-chase-help').hidden=!showChase;
  if(!noticePanel.hidden && desktopNotes.join('\n')!==lastHudText){
    lastHudText=desktopNotes.join('\n');
    byId('flight-notice-list').replaceChildren(...desktopNotes.map(note=>{
      const row=document.createElement('li');
      row.textContent=note;
      return row;
    }));
  }
  const hudKey=surveyMessage+'\n'+message;
  if (!vrPanel.visible || hudKey === lastVrHudText) return;
  lastVrHudText = hudKey;
  vrCanvas.clear();
  vrCanvas.textAlign(CENTER, CENTER);
  if(surveyMessage){
    const lines=surveyMessage.split('\n');
    const notice=message.slice(statusLength).trim().replaceAll('\n',' · ');
    vrCanvas.noStroke();
    vrCanvas.fill(9,27,43,234);
    vrCanvas.rect(10,4,748,136,16);
    const line=(text,y,size,color)=>{
      if(!text)return;
      vrCanvas.fill(color);
      vrCanvas.textSize(size);
      const width=vrCanvas.textWidth(text);
      if(width>710)vrCanvas.textSize(size*710/width);
      vrCanvas.text(text,384,y);
    };
    line(message.slice(0,statusLength),22,19,'#d2e6f2');
    line(lines[0],46,25,'#bfffea');
    line(lines[1],69,20,'#f2f8fb');
    line(lines[2],91,18,'#b3e9dd');
    line(lines[3],110,17,'#d2e6f2');
    line(notice,129,16,'#ffdb9d');
  }else{
    vrCanvas.fill(255);
    vrCanvas.textSize(24);
    vrCanvas.text(message,384,72);
  }
  if(onFoot){
    vrCanvas.noStroke();
    vrCanvas.fill('#344454');
    vrCanvas.rect(264,8,240,4);
    vrCanvas.fill('#ffcd83');
    vrCanvas.rect(264,8,240*survey.playerHealth/SURVEY_SUIT_HEALTH,4);
  }
  vrPanel.material.map.needsUpdate = true;
}

// Draw behind the existing atmosphere and stars. Only the viewer's rotation
// enters the transform, so neither eye can approach the panorama.
let cosmicSky;
// Keep only the displayed sky and one incoming panorama. A delayed download
// cannot take over after a restart or a return to the hangar.
class RushSky {
  constructor(mesh,size){
    this.mesh=mesh;
    this.size=size;
    this.loader=new THREE.TextureLoader();
  }
  hide(){
    this.active=false;
    this.finishBlend();
    this.mesh.visible=false;
    this.pending?.texture.dispose();
    this.pending=null;
    this.failed=null;
  }
  request(name){
    if(this.pending?.name===name || this.failed===name)return;
    this.pending?.texture.dispose();
    const job=this.pending={name};
    const file=name.replaceAll(' ','-');
    const texture=job.texture=this.loader.load(
      './assets/Planet-Parade-'+file+'-'+this.size+'.webp',
      loaded=>{
        if(this.pending!==job){loaded.dispose();return;}
        job.ready=true;
        if(this.wanted===name)this.display(job);
      },undefined,error=>{
        if(this.pending!==job)return;
        this.failed=name;
        this.pending=null;
        texture.dispose();
        console.warn('Sky unavailable',name,error);
      });
    texture.colorSpace=THREE.SRGBColorSpace;
    texture.wrapS=THREE.RepeatWrapping;
    texture.wrapT=THREE.ClampToEdgeWrapping;
  }
  display(job){
    this.finishBlend();
    const u=this.mesh.material.uniforms,uniform=u.panorama;
    if(this.mesh.visible && uniform.value){
      u.departing.value=uniform.value;
      u.travel.value=0;
    }else uniform.value?.dispose();
    uniform.value=job.texture;
    this.mesh.name=job.name;
    this.mesh.visible=true;
    this.pending=null;
    this.failed=null;
  }
  finishBlend(){
    const u=this.mesh.material.uniforms;
    u.departing.value?.dispose();
    u.departing.value=null;
    u.travel.value=1;
  }
  update(distance,dt){
    if(!this.active)return;
    const u=this.mesh.material.uniforms;
    if(u.travel.value<1){
      u.travel.value+=dt/2.4;
      if(u.travel.value>=1)this.finishBlend();
    }
    const stage=rushStage(distance);
    this.wanted=rushWorld(stage).name;
    if(this.mesh.name!==this.wanted){
      this.request(this.wanted);
      if(this.pending?.ready && this.pending.name===this.wanted)this.display(this.pending);
    }else{
      this.mesh.visible=true;
      if(distance% DISTANCE_MILESTONE>=DISTANCE_MILESTONE*.8)this.request(rushWorld(stage+1).name);
    }
  }
}
let rushSky;
function updateRushSky(distance,dt=0){
  if(!shipyardOpen)rushSky?.update(distance,dt);
}
function showCosmicSky(visible,distance=0) {
  if (!cosmicSky && visible) {
    const scene = world.scene;
    const lightweight = scene.is('vr-mode') || AFRAME.utils.device.isMobile() ||
      AFRAME.utils.device.checkHeadsetConnected() || scene.renderer.capabilities.maxTextureSize < 4096;
    const size = lightweight ? 2048 : 4096;
    const material = new THREE.ShaderMaterial({
      uniforms: { panorama: {value:null},departing:{value:null},travel:{value:1} },
      side: THREE.BackSide, depthTest: false, depthWrite: false, toneMapped: false,
      vertexShader: `
        varying vec2 skyUV;
        varying vec3 course;
        void main() {
          skyUV = vec2(1.0 - uv.x, uv.y);
          vec3 direction = vec3(position.z, position.y, -position.x);
          course=direction;
          vec4 clip = projectionMatrix * vec4(mat3(modelViewMatrix) * direction, 1.0);
          gl_Position = clip.xyww;
        }`,
      fragmentShader: `
        uniform sampler2D panorama;
        uniform sampler2D departing;
        uniform float travel;
        varying vec3 course;
        varying vec2 skyUV;
        void main() {
          gl_FragColor = texture2D(panorama, skyUV);
          if(travel<1.0){
            // A soft front of starlight sweeps from the nose to the wake.
            vec3 d=normalize(course);
            float radius=acos(clamp(-d.z,-1.0,1.0))/3.14159265;
            float front=travel*1.5-.25-radius;
            float blend=smoothstep(-.24,.24,front);
            vec3 light=mix(vec3(.04,.19,.33),vec3(.29,.09,.38),radius);
            float streak=pow(abs(sin(atan(d.y,d.x)*87.0)),18.0);
            gl_FragColor.rgb=mix(texture2D(departing,skyUV).rgb,gl_FragColor.rgb,blend)
              +light*(.28+streak*.45)*sin(blend*3.14159265);
          }
          #include <colorspace_fragment>
        }`
    });
    cosmicSky = new THREE.Mesh(new THREE.SphereGeometry(1, 96, 64), material);
    cosmicSky.visible=false;
    rushSky=new RushSky(cosmicSky,size);
    cosmicSky.frustumCulled = false;
    cosmicSky.raycast = () => {};
    cosmicSky.renderOrder = -2000;
    scene.object3D.add(cosmicSky);
  }
  if(visible){
    rushSky.active=true;
    rushSky.update(distance);
  }
  else rushSky?.hide();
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
