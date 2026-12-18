// Piloting uses a +X right, +Y up, -Z forward frame in both flight modes.
const RUSH_PILOT = {
  throttle: 1 / 1.75, pitchLimit: .42, yawLimit: .32, rollLimit: .46, turnRate: 1.5,
  response: 4.2, brakeResponse: 8, strafeSpeed: 6.8,
  maxCruise: 1.75, boost: 1.25, edgeZone: .26, edgeReturn: 5
};
const SURFACE_PILOT = {
  throttle: 0, pitchLimit: .64, yawLimit: 0, rollLimit: .6, turnRate: 1.65,
  response: 2.9, brakeResponse: 7, strafeSpeed: 28,
  speed: 105, boostSpeed: 85, minClearance: 3.5, maxClearance: 1100
};
const PILOT_BOOST_SECONDS = 2;
const PILOT_BOOST_RECOVERY = 2.4;

// Apply a temporary lens change without changing the player's A-Frame FOV
// setting. Manual zoom and warp both read that setting as their baseline.
let boostFovOffset = 0;
function updateBoostView(seconds) {
  if (warp) return;
  const pilot = survey?.active ? (survey.mode === 'flight' && survey.pilot) : ship?.pilot;
  const flying = pilot && ship?.health > 0 && !shipyardOpen && !world.scene.is('vr-mode');
  const active = flying && pilot.boosting;
  if (!active && !boostFovOffset) return;
  boostFovOffset = flying
    ? THREE.MathUtils.damp(boostFovOffset, active ? 15 : 0, active ? 12 : 8, seconds)
    : 0;
  if (!active && boostFovOffset < .02) boostFovOffset = 0;
  const camera = world.scene.camera;
  camera.fov = world.camera.cameraEl.getAttribute('camera').fov + boostFovOffset;
  camera.updateProjectionMatrix();
}

const ADVANCED_FLIGHT_KEY = 'planet-parade-advanced-flight-v1';
let advancedFlight = false;
let requestedBoostPilot = null;
try { advancedFlight = localStorage.getItem(ADVANCED_FLIGHT_KEY) === 'yes'; } catch {}

function setAdvancedFlight(enabled) {
  advancedFlight = enabled;
  try { localStorage.setItem(ADVANCED_FLIGHT_KEY, enabled ? 'yes' : 'no'); } catch {}
  document.getElementById('advanced-flight').checked = enabled;
  document.getElementById('briefing-standard-controls').hidden = enabled;
  document.getElementById('briefing-advanced-controls').hidden = !enabled;
}

function requestPilotBoost() {
  if (shipyardOpen || !ship?.health || gamePaused || warp || document.querySelector('dialog[open]')) return;
  const pilot = survey?.active ? survey.mode === 'flight' && survey.pilot : ship.pilot;
  if (pilot?.boostCharge === 1 && !pilot.boosting) requestedBoostPilot = pilot;
}

function readShipPilot(pilot) {
  const {clamp} = THREE.MathUtils;
  const keys = (positive, negative) => Number(keyIsDown(positive)) - Number(keyIsDown(negative));
  const axis = (value = 0) => Math.sign(value) * clamp((Math.abs(value) - .15) / .85, 0, 1);
  const vr = world.scene.is('vr-mode');
  const left = vr ? world.getControllerLeftThumbstickRawData() || {} : {};
  const right = vr ? world.getControllerRightThumbstickRawData() || {} : {};
  const rolling = vr && world.isControllerLeftGripDown();
  const boost = requestedBoostPilot === pilot;
  requestedBoostPilot = null;
  return {
    pitch: clamp(keys('KeyW', 'KeyS') - axis(right.y), -1, 1),
    yaw: clamp(keys('KeyA', 'KeyD') - (rolling ? 0 : axis(right.x)), -1, 1),
    roll: clamp(keys('ArrowLeft', 'ArrowRight') - (rolling ? axis(right.x) : 0), -1, 1),
    strafe: clamp(keys('KeyX', 'KeyZ') + axis(left.x), -1, 1),
    throttle: clamp(keys('KeyR', 'KeyC') - axis(left.y), -1, 1),
    boost,
    brake: keyIsDown('KeyB') || (vr && world.isControllerLeftTriggerDown())
  };
}

class ShipFlightMotion {
  constructor(tuning, speed = 0) {
    this.tuning = tuning;
    this.throttle = tuning.throttle;
    this.velocity = new THREE.Vector3(0, 0, -speed);
    this.target = new THREE.Vector3();
    this.travel = new THREE.Vector3();
    this.angles = new THREE.Euler(0, 0, 0, 'YXZ');
    this.attitude = new THREE.Quaternion();
    this.angularSpeed = new THREE.Vector3();
    this.boostCharge = 1;
    this.boosting = false;
    this.braking = false;
  }

  turn(input, seconds) {
    const {clamp, damp} = THREE.MathUtils;
    const {pitchLimit, yawLimit, rollLimit, turnRate} = this.tuning;
    this.braking = input.brake;
    this.boosting = !this.braking && (input.boost && this.boostCharge === 1 || this.boosting && this.boostCharge > 0);
    if (this.boosting) this.boostCharge = Math.max(0, this.boostCharge - seconds / PILOT_BOOST_SECONDS);
    else this.boostCharge = Math.min(1, this.boostCharge + seconds / PILOT_BOOST_RECOVERY);
    this.throttle = clamp(this.throttle + input.throttle * seconds * .65, 0, 1);

    // Steer toward a bank/pitch angle, with bounded angular acceleration and
    // a neutral attitude when released. Survey yaw is a continuous heading turn.
    this.angularSpeed.x = damp(this.angularSpeed.x, (input.pitch * pitchLimit - this.angles.x) * 5, 8, seconds);
    this.angularSpeed.y = damp(this.angularSpeed.y, yawLimit
      ? (input.yaw * yawLimit - this.angles.y) * 5 : input.yaw * turnRate, 8, seconds);
    this.angularSpeed.z = damp(this.angularSpeed.z, (input.roll * rollLimit - this.angles.z) * 5, 8, seconds);
    this.angles.set(
      clamp(this.angles.x + this.angularSpeed.x * seconds, -pitchLimit, pitchLimit),
      clamp(this.angles.y + this.angularSpeed.y * seconds, -yawLimit, yawLimit),
      clamp(this.angles.z + this.angularSpeed.z * seconds, -rollLimit, rollLimit)
    );
    this.attitude.setFromEuler(this.angles);
    return this.angularSpeed.y * seconds;
  }

  thrust(strafe, speed) {
    return this.target.set(this.braking ? 0 : strafe * this.tuning.strafeSpeed, 0, -speed)
      .applyQuaternion(this.attitude);
  }

  integrate(seconds) {
    const response = this.braking ? this.tuning.brakeResponse : this.boosting ? 7 : this.tuning.response;
    const blend = -Math.expm1(-response * seconds);
    // Integrate the easing curve as well as the velocity so coasting is
    // consistent across browser and headset frame rates.
    this.travel.copy(this.velocity).sub(this.target).multiplyScalar(blend / response)
      .addScaledVector(this.target, seconds);
    this.velocity.lerp(this.target, blend);
    if (this.target.z === 0 && Math.abs(this.velocity.z) < .02) this.velocity.z = 0;
    return this.travel;
  }
}

function rushCourseVelocity(position, velocity, limit) {
  const direction = Math.sign(position);
  const zone = RUSH_PILOT.edgeZone;
  const deep = THREE.MathUtils.clamp((Math.abs(position) / limit - 1 + zone) / zone, 0, 1);
  const assist = deep * deep * (3 - 2 * deep);
  const outward = Math.max(0, velocity * direction);
  return velocity - direction * assist * (outward + RUSH_PILOT.edgeReturn);
}

function pilotReadout(motion, speed) {
  const charge = Math.round(motion.boostCharge * 100);
  const action = motion.braking ? ' · Air brake' : motion.boosting ? ' · BOOST ' + charge + '%'
    : motion.boostCharge < 1 ? ' · Boost recharging ' + charge + '%' : ' · Boost ready';
  return Math.round(speed) + ' m/s · ' + Math.round(motion.throttle * 100) + '% throttle' + action;
}
