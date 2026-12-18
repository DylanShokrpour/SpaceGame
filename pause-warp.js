// pause-warp.js - Jack
// ESC pause menu, "Return to base" with a Star Wars style jump to lightspeed, and edge warnings.
// Workshopped with Claude on 12/9/2026 (the design and rules are Jack's).
//
// Return to base = cash out the run: coins, materials, score and records are saved
// exactly like at game over (finishRun), then the ship jumps to lightspeed and lands in the shipyard.
//   - not during a pirate chase (shake them off first)
//   - on foot: board the ship first
//   - landed or in the atmosphere: the ship flies back to space first, then jumps

// ---------- settings ----------
let WARP_CHARGE = 0.4;       // seconds: stars start to stretch
let WARP_JUMP = 1.0;         // seconds: full lightspeed
let WARP_FLASH = 0.4;        // seconds: screen fills with white
let WARP_STREAKS = 220;      // how many light streaks
let EDGE_WARNING = 2;        // meters from the edge of the flight area where the red glow starts

// Esc anywhere on the page opens or closes the pause menu.
// A direct listener is more reliable than p5's keyPressed for Esc.
document.addEventListener('keydown', function (event) {
  if (event.key !== 'Escape' || event.repeat) {
    return;
  }
  if (gamePaused || (!shipyardOpen && ship && ship.health > 0 && !warp)) {
    togglePause();
    event.preventDefault();
  }
});

// ---------- state ----------
let gamePaused = false;
let pauseMenu = null;        // DOM elements, made the first time they are needed
let pauseButton = null;
let pauseMessage = null;
let edgeGlow = null;
let returningHome = false;   // waiting for the ship to leave a planet before the jump
let warp = null;             // the jump while it plays: { time, streaks, flash, fov }


// =====================================================
// called first thing in draw(): true = the game is paused or jumping, skip the rest of the frame
// =====================================================
function updatePauseAndWarp() {
  makePauseElements();
  clearStaleAlarm();   // space-chase.js: no red alarm left on screen on a planet or in the shipyard
  updateWantedBoard(min(deltaTime / 1000, 0.05));   // wanted-board.js: the bounty board in the shipyard
  let flying = !shipyardOpen && ship && ship.health > 0;
  pauseButton.style('display', flying && !warp ? 'block' : 'none');
  if (warp) {
    updateWarp(min(deltaTime / 1000, 0.05));
    return true;
  }
  if (gamePaused) {
    return true;
  }
  // waiting to leave the planet: once the survey is over we are back in space, so jump
  if (returningHome) {
    if (!flying) {
      returningHome = false;
    } else if (!survey?.active) {
      returningHome = false;
      startWarp();
    }
  }
  return false;
}

function togglePause() {
  if (gamePaused) {
    resumeGame();
  } else {
    pauseGame();
  }
}

function pauseGame() {
  if (shipyardOpen || !ship || ship.health <= 0 || warp) {
    return;
  }
  gamePaused = true;
  window.gamePaused = true;           // music.js checks this
  window.refreshMusic?.();
  pauseMessage.html('');
  pauseMenu.addClass('open');
}

function resumeGame() {
  gamePaused = false;
  window.gamePaused = false;
  window.refreshMusic?.();
  pauseMenu.removeClass('open');
}

// "Return to base" in the pause menu
function returnToBase() {
  if (chaseActive) {
    pauseMessage.html('Shake off the pirates first!');
    return;
  }
  if (survey?.active) {
    if (survey.mode === 'walk') {
      pauseMessage.html('Board your ship first: walk back to it and press E.');
      return;
    }
    // landed or in the atmosphere: fly back up to space, then jump (see updatePauseAndWarp)
    survey.depart();
    returningHome = true;
    resumeGame();
    notifySurvey('Returning to base: leaving the planet...');
    return;
  }
  resumeGame();
  startWarp();
}



// =====================================================
// jump to lightspeed
// =====================================================
function startWarp() {
  boostFovOffset = 0;
  let streaks = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.04, 0.04, 1),
    new THREE.MeshBasicMaterial({ color: 0xcfe4ff, transparent: true, opacity: 0.9,
                                  blending: THREE.AdditiveBlending, depthWrite: false }),
    WARP_STREAKS);
  streaks.frustumCulled = false;
  // a tunnel of streaks around the camera: random angle, 3 to 18 m out, spread far ahead
  let spots = [];
  for (let i = 0; i < WARP_STREAKS; i++) {
    let angle = random(TWO_PI);
    let r = random(3, 18);
    spots.push({ x: cos(angle) * r, y: sin(angle) * r, z: random(-200, -5) });
  }
  // the streaks ride with the camera rig, so they stay around the player
  world.camera.holder.object3D.add(streaks);

  let flash = createDiv('');
  flash.style('position', 'fixed');
  flash.style('inset', '0');
  flash.style('background', 'white');
  flash.style('opacity', '0');
  flash.style('pointer-events', 'none');
  flash.style('z-index', '2000');

  let camera = world.camera.cameraEl;
  warp = { time: 0, streaks: streaks, spots: spots, flash: flash,
           fov: camera.getAttribute('camera').fov, done: false };
  playWhoosh();
}

function updateWarp(seconds) {
  // after the jump, wait quietly for the shipyard to load (don't touch the camera again)
  if (warp.done) {
    return;
  }
  warp.time += seconds;
  let t = warp.time;
  let total = WARP_CHARGE + WARP_JUMP + WARP_FLASH;

  // 0 -> 1 over the charge, then 0 -> 1 over the jump
  let charge = constrain(t / WARP_CHARGE, 0, 1);
  let jump = constrain((t - WARP_CHARGE) / WARP_JUMP, 0, 1);
  let length = 0.3 + 2 * charge + 40 * jump * jump;   // streaks stretch into long lines
  let speed = 20 + 40 * charge + 300 * jump;           // and rush past faster and faster

  let m = new THREE.Matrix4();
  for (let i = 0; i < WARP_STREAKS; i++) {
    let s = warp.spots[i];
    s.z += speed * seconds;
    if (s.z > 5) {
      s.z -= 205;            // passed the camera: send it back to the far end
    }
    m.makeScale(1, 1, length).setPosition(s.x, s.y, s.z);
    warp.streaks.setMatrixAt(i, m);
  }
  warp.streaks.instanceMatrix.needsUpdate = true;

  // the view widens as the ship takes off (not in a headset: VR sets its own view)
  if (!world.scene.is('vr-mode')) {
    world.camera.cameraEl.setAttribute('camera', 'fov', warp.fov + 35 * jump * jump);
  }
  // white flash at the end
  warp.flash.style('opacity', String(constrain((t - WARP_CHARGE - WARP_JUMP) / WARP_FLASH, 0, 1)));

  if (t >= total && !warp.done) {
    warp.done = true;
    arriveAtBase();
  }
}

// the screen is white: save the run, swap to the shipyard, then fade the white away
async function arriveAtBase() {
  let w = warp;
  w.streaks.removeFromParent();
  w.streaks.geometry.dispose();
  w.streaks.material.dispose();
  world.camera.cameraEl.setAttribute('camera', 'fov', w.fov);
  stopChaseNow();
  await finishRun();          // same saving as game over: coins, materials, score, records
  await openShipyard();       // also hides the game over screen
  world.camera.cameraEl.setAttribute('camera', 'fov', w.fov);   // and once more, in case anything changed it meanwhile
  warp = null;
  w.flash.style('transition', 'opacity 0.8s');
  w.flash.style('opacity', '0');
  setTimeout(() => w.flash.remove(), 900);
}

// a rising "whoosh": noise through a filter that sweeps up (Web Audio, no sound file needed)
function playWhoosh() {
  try {
    let audio = playWhoosh.context ??= new AudioContext();
    let length = WARP_CHARGE + WARP_JUMP + WARP_FLASH;
    let buffer = audio.createBuffer(1, audio.sampleRate * length, audio.sampleRate);
    let data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    let noise = audio.createBufferSource();
    noise.buffer = buffer;
    let filter = audio.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.setValueAtTime(200, audio.currentTime);
    filter.frequency.exponentialRampToValueAtTime(3000, audio.currentTime + length * 0.8);
    let gain = audio.createGain();
    gain.gain.setValueAtTime(0.0001, audio.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.5, audio.currentTime + length * 0.7);
    gain.gain.exponentialRampToValueAtTime(0.0001, audio.currentTime + length);
    noise.connect(filter).connect(gain).connect(audio.destination);
    noise.start();
  } catch (error) {
    console.warn('Warp sound unavailable', error);
  }
}


// =====================================================
// Red edge glow for Advanced Flight and pirate chases.
// =====================================================
function updateEdgeGlow() {
  makePauseElements();
  const show = (chaseActive || ship?.pilot) && !shipyardOpen && ship?.health > 0 && !survey?.active && !world.scene.is('vr-mode');
  const width = ship?.pilot ? FLIGHT_HALF_WIDTH * RUSH_PILOT.edgeZone : EDGE_WARNING;
  const height = ship?.pilot ? FLIGHT_HALF_HEIGHT * RUSH_PILOT.edgeZone : EDGE_WARNING;
  const near = (edge, margin) => show ? constrain(1 - edge / margin, 0, 1) : 0;
  edgeGlow.left.style('opacity', String(near((ship?.x ?? 0) + FLIGHT_HALF_WIDTH, width)));
  edgeGlow.right.style('opacity', String(near(FLIGHT_HALF_WIDTH - (ship?.x ?? 0), width)));
  edgeGlow.bottom.style('opacity', String(near((ship?.y ?? 0) + FLIGHT_HALF_HEIGHT, height)));
  edgeGlow.top.style('opacity', String(near(FLIGHT_HALF_HEIGHT - (ship?.y ?? 0), height)));
}


// =====================================================
// DOM: pause button, pause menu, edge glow (p5 createDiv / createButton)
// =====================================================
function makePauseElements() {
  if (pauseMenu) {
    return;
  }
  // looks like the planet panel on the left (styles in pause-warp.css)
  pauseButton = createButton('Pause');
  pauseButton.addClass('pp-button');
  pauseButton.id('pause-button');
  pauseButton.elt.setAttribute('aria-keyshortcuts','Escape');
  pauseButton.mousePressed(togglePause);

  pauseMenu = createDiv('');
  pauseMenu.id('pause-menu');
  let panel = createDiv('').parent(pauseMenu);
  panel.addClass('pp-panel');
  createElement('strong', 'Paused').parent(panel);
  let resume = createButton('Resume · Esc').parent(panel);
  resume.addClass('pp-button');
  resume.mousePressed(resumeGame);
  let center = createButton('Center view · T').parent(panel);
  center.addClass('pp-button');
  center.elt.setAttribute('aria-keyshortcuts','T');
  center.mousePressed(() => { recenterView(); resumeGame(); });
  let home = createButton('Return to base').parent(panel);
  home.addClass('pp-button');
  home.mousePressed(returnToBase);
  createP('Your coins, materials and score are saved.').parent(panel);
  pauseMessage = createP('').parent(panel);
  pauseMessage.addClass('pp-warning');

  edgeGlow = {};
  let sides = { left: 'to right', right: 'to left', top: 'to bottom', bottom: 'to top' };
  for (let side in sides) {
    let glow = createDiv('');
    glow.style('position', 'fixed');
    glow.style('pointer-events', 'none');
    glow.style('opacity', '0');
    glow.style('z-index', '900');
    glow.style('background', 'linear-gradient(' + sides[side] + ', rgba(255, 40, 40, 0.55), rgba(255, 40, 40, 0))');
    if (side == 'left' || side == 'right') {
      glow.style('top', '0');
      glow.style('bottom', '0');
      glow.style('width', '18vw');
    } else {
      glow.style('left', '0');
      glow.style('right', '0');
      glow.style('height', '18vh');
    }
    glow.style(side, '0');
    edgeGlow[side] = glow;
  }
}
