// AI-assisted course refactor: p5 owns Rush state, input and simulation timing.
// draw() calls one update; A-Frame/Three.js displays state and supplies animated
// GLB contact geometry. Survey gameplay keeps its existing independent coordinates.
// Shared ship/planets/coins bindings remain available to the survey and shipyard.
const RUSH_STEERING = {acceleration:15, braking:28, softEdge:1.5, bankAngle:8*Math.PI/180, bankResponse:11};
const RUSH_BANK_AXIS = new THREE.Vector3(0,0,1);
const DISTANCE_MILESTONE = 1000;
// The route loops visually. Keep the final challenge in endless flight.
const RUSH_WORLDS = [
  {name:'Cosmic Sky',      pace:1,    gap:54, seconds:4.1, spread:6.3, giant:.08, gentle:.70, charge:1.05},
  {name:'Ember Rift',      pace:1.06, gap:49, seconds:3.7, spread:5.9, giant:.12, gentle:.50, charge:.98},
  {name:'Cobalt Starfall', pace:1.12, gap:44, seconds:3.2, spread:5.5, giant:.16, gentle:.30, charge:.91},
  {name:'Gilded Cradle',   pace:1.18, gap:39, seconds:2.8, spread:5.1, giant:.20, gentle:.15, charge:.84},
  {name:'Obsidian Eclipse',pace:1.24, gap:35, seconds:2.4, spread:4.7, giant:.24, gentle:0,   charge:.77}
];
function rushStage(distance){
  return Math.floor(Math.max(0,distance)/DISTANCE_MILESTONE);
}
function rushDifficulty(distance){
  return RUSH_WORLDS[Math.min(rushStage(distance),RUSH_WORLDS.length-1)];
}
function rushWorld(stage){
  return RUSH_WORLDS[stage%RUSH_WORLDS.length];
}

function rushCruiseSpeed(distance) {
  return FORWARD_SPEED*rushDifficulty(distance).pace;
}

function rushWarningDistance(distance) {
  const speed = ship?.pilot ? ship.approachSpeed(distance) : rushCruiseSpeed(distance);
  return MIN_WARNING_DISTANCE * speed / FORWARD_SPEED;
}

function steerRushAxis(position,velocity,input,drift,maxSpeed,limit,seconds) {
  const direction = Math.sign(input);
  const room = limit - direction * position;
  const target = input * maxSpeed * constrain(room / RUSH_STEERING.softEdge, 0, 1);
  const braking = velocity * target < 0 || Math.abs(target) < Math.abs(velocity);
  const response = braking ? RUSH_STEERING.braking : RUSH_STEERING.acceleration;
  const ease = 1 - Math.exp(-response * seconds);
  const speed = velocity + (target - velocity) * ease;
  // Integrate the easing curve so small and large time steps cover the same distance.
  const travel = (drift + target) * seconds + (velocity - target) * ease / response;
  let next = constrain(position + travel, -limit, limit);
  if (direction * travel > 0 && limit - direction * next < .005) next = direction * limit;
  const stopped = next === Math.sign(speed) * limit || Math.abs(speed) < .001;
  return {position:next, velocity:stopped ? 0 : speed};
}

function rushDistanceSquared(a, b) {
  const dx = a.x - b.x, dy = a.y - b.y, dz = a.z - b.z;
  return dx * dx + dy * dy + dz * dz;
}
function rushDistance(a, b) { return sqrt(rushDistanceSquared(a, b)); }

function rushShipDistanceSquared(point) {
  const {position, frameStep, pilot} = ship;
  if (!pilot) return rushDistanceSquared(position, point);
  const x=position.x-point.x, y=position.y-point.y, z=position.z-point.z;
  const lengthSquared=frameStep.magSq();
  if (!lengthSquared) return x*x+y*y+z*z;
  // A fast ship can cross a small pickup between render frames.
  const back=constrain((x*frameStep.x+y*frameStep.y+z*frameStep.z)/lengthSquared,0,1);
  const dx=x-frameStep.x*back, dy=y-frameStep.y*back, dz=z-frameStep.z*back;
  return dx*dx+dy*dy+dz*dz;
}

// Move the rig by the step computed by the p5 simulation.
function moveRushCamera(step) {
  world.camera.nudgePosition(step.x, step.y, step.z);
}

class RushGame {
  update(seconds) {
    updatePhenomena(seconds, !this.crossing && !(patrol instanceof LeviathanEncounter && !patrol.closed));
    if (!ship.health) return;
    if (survey?.active) {
      updateRushSky(Math.max(ship.distance,ship.peakDistance),seconds);
      if(survey.mode !== 'flight') this.restoreBank();
      this.setCrossingVisible(false);
      advanceSurvey(seconds);
      if(survey?.mode === 'flight' && survey.pilot) this.updateBank(seconds, survey.pilot);
      else this.restoreBank();
      return;
    }
    tickFleetAbility(ship, seconds);
    ship.update(seconds);
    updateChase(seconds); // Chase flight/combat runs once, after normal ship movement.
    updateRushSky(Math.max(ship.distance,ship.peakDistance),seconds);
    recycleStars();
    if (!ship.health) {
      stopChaseNow();
      this.restoreBank();
      this.clearCrossing();
      byId('survey-hud').hidden = true;
      return;
    }
    this.updateBank(seconds, ship.pilot);
    // Chases keep flight and the HUD moving, but pause normal pickups,
    // planet mechanics/spawning and approach-to-surface advancement.
    if (chaseActive) {
      this.clearCrossing();
      return;
    }
    updateCoins(seconds); // Bank a last-frame pickup before fatal contact.
    this.updatePlanets(seconds);
    if (ship.health > 0 && this.crossing) {
      this.setCrossingVisible(true);
      this.crossing.update(seconds);
      if (ship.distance > this.crossing.lastDistance + 10) this.clearCrossing();
    }
    if (ship.health > 0) advanceSurvey(seconds);
    else {
      this.clearCrossing();
      byId('survey-hud').hidden = true;
    }
  }

  reset(directSurvey = false) {
    if (savingRun) return;
    this.restoreBank();
    this.clearCrossing();
    stopChaseNow(); // Clear the old chase before replacing its ship and survey.
    stopFleetAbility(ship);
    resetPhenomena();
    if (ship) {
      world.camera.nudgePosition(-ship.x, -ship.y, ship.distance);
      recycleStars(true);
    }
    this.clearPlanets();
    recentModels = [];
    this.deck = new EncounterDeck();
    this.nextCrossingDistance = RUSH_CROSSING.firstDistance;
    this.crossingSide = random([-1, 1]);
    ship = new Spaceship();
    nextPlanetDistance = ship.pilot ? Math.max(FIRST_PLANET_DISTANCE, rushWarningDistance(0) + 20) : FIRST_PLANET_DISTANCE;
    if(!shipyardOpen)updateRushSky(0);
    startSurveyChart(directSurvey);
    recordMessage = '';
    document.getElementById('game-over').hidden = true;
    updateHud();
  }

  updateBank(seconds, pilot) {
    const vr = world.scene.is('vr-mode');
    if (!flightModel || (vr && !pilot)) {
      this.restoreBank();
      return;
    }
    if (this.bankModel !== flightModel) {
      this.restoreBank();
      const seat = flightModel.getObjectByName('SEAT_CAMERA_ANCHOR');
      if (!seat || !flightModel.parent) return;
      this.bankModel = flightModel;
      this.bankCenter = flightModel.parent.worldToLocal(seat.getWorldPosition(new THREE.Vector3()));
      this.bankPosition = flightModel.position.clone();
      this.bankRotation = flightModel.quaternion.clone();
      this.bankQuaternion = new THREE.Quaternion();
      this.bankFrame = new THREE.Quaternion();
      this.bankEuler = new THREE.Euler(0, 0, 0, 'YXZ');
      this.bankAngle = 0;
    }
    if (pilot) {
      const scale = vr ? .35 : 1;
      const {x,y,z} = pilot.angles;
      // Keep the nose below the sightline. Only the cockpit gets this smaller
      // pitch cue; thrust still follows the pilot's full flight angle.
      const pitchLimit = THREE.MathUtils.degToRad(vr ? 2 : 4);
      const cockpitPitch = THREE.MathUtils.clamp(x * scale * .18, -pitchLimit, pitchLimit);
      this.bankQuaternion.setFromEuler(this.bankEuler.set(cockpitPitch, y * scale, z * scale));
      const rigRotation=flightModel.parent.quaternion;
      this.bankQuaternion.premultiply(this.bankFrame.copy(rigRotation).invert()).multiply(rigRotation);
    } else {
      const target = -constrain(ship.steeringVelocity.x / STEERING_SPEED, -1, 1) * RUSH_STEERING.bankAngle;
      this.bankAngle = THREE.MathUtils.damp(this.bankAngle,target,RUSH_STEERING.bankResponse,seconds);
      if (Math.abs(this.bankAngle) < .0001) this.bankAngle = 0;
      this.bankQuaternion.setFromAxisAngle(RUSH_BANK_AXIS,this.bankAngle);
    }
    // Pivot the model around the seat without rotating the tracked camera.
    flightModel.position.copy(this.bankPosition).sub(this.bankCenter).applyQuaternion(this.bankQuaternion).add(this.bankCenter);
    flightModel.quaternion.copy(this.bankRotation).premultiply(this.bankQuaternion);
  }

  restoreBank() {
    if (!this.bankModel) return;
    this.bankModel.position.copy(this.bankPosition);
    this.bankModel.quaternion.copy(this.bankRotation);
    this.bankModel = null;
  }

  setCrossingVisible(visible) {
    if (!this.crossing || this.crossing.root.visible === visible) return;
    this.crossing.root.visible = visible;
    for (const coin of this.crossing.trail) coin.mesh.visible = visible;
  }

  clearPlanets() {
    for (const planet of planets) planet.remove();
    for (const coin of coins) coin.remove();
    coins.length = 0;
    planets = [];
  }

  clearCrossing() {
    this.crossing?.remove();
    this.crossing = null;
  }

  updatePlanets(seconds) {
    // Leave time to download upcoming planets even at upgraded boost speeds.
    const ahead = ship.pilot ? Math.max(LOOK_AHEAD, rushWarningDistance(ship.distance) + 55) : LOOK_AHEAD;
    while (nextPlanetDistance <= ship.distance + ahead) {
      let clearance = 0;
      if (!this.crossing && !spaceEvent && nextPlanetDistance >= this.nextCrossingDistance
          && nextPlanetDistance >= ship.distance + rushWarningDistance(Math.max(ship.peakDistance,ship.distance)) + RUSH_CROSSING.spacing / 4) {
        this.crossing = new RushCrossing(nextPlanetDistance, this.crossingSide);
        this.crossingSide *= -1;
        nextPlanetDistance = this.crossing.lastDistance;
        this.nextCrossingDistance = nextPlanetDistance + RUSH_CROSSING.repeatGap;
        nextPlanetDistance+=24;
        continue;
      } else {
        clearance = this.spawnPlanet(nextPlanetDistance) || 0;
      }
      // Schedule by track position, including planets loaded ahead of the pilot.
      let gap=Math.max(clearance,rushDifficulty(nextPlanetDistance).gap);
      if(!this.crossing && !spaceEvent && nextPlanetDistance+gap>=this.nextCrossingDistance){
        gap=Math.max(26,(planets.at(-1)?.radius||0)*3.2);
        this.nextCrossingDistance=nextPlanetDistance+gap;
      }
      nextPlanetDistance+=gap;
    }
    for (let i = planets.length - 1; i >= 0; i--) {
      const planet = planets[i];
      planet.update(seconds);
      if(flightModel?.userData.fleetId==='rift-lance' && planet.mesh && !planet.damagedShip){
        const gap=rushDistance(ship.position, planet.position)-planet.radius-SHIP_RADIUS;
        if(!planet.passed && gap>0 && gap<1.5)planet.nearMiss=true;
        if(planet.passed && planet.nearMiss){ship.slipstreamCharge=1;planet.nearMiss=false;}
      }
      if (planet.request.signal.aborted || (planet.passed && ship.position.z < planet.position.z - Math.max(12, planet.radius * 2.5))) {
        planet.remove();
        planets.splice(i, 1);
      } else if (ship.cooldown === 0 && planet.touchesShip()) {
        planet.damagedShip = true;
        this.damageShip();
        if(!ship.health)break;
      }
    }
  }

  spawnPlanet(distance) {
    let choices = PLANET_MODELS.filter(model => !unavailableModels.has(model) && !recentModels.includes(model));
    if (!choices.length) choices = PLANET_MODELS.filter(model => !unavailableModels.has(model));
    if (!choices.length) return;
    const model = this.deck.pick(choices,distance);
    recentModels.push(model);
    if (recentModels.length > 8) recentModels.shift();
    const planet = this.deck.place(model,distance);
    planets.push(planet);
    const tier=rushDifficulty(distance);
    const safeSeconds=tier.seconds+(planet.radius>9 ? .9 : 0);
    return Math.max(planet.radius*tier.spread,ship.approachSpeed(distance)*safeSeconds);
  }

  damageShip(){
    if(ship.cooldown || !ship.health)return;
    if(fleetPhase(ship,'fortress-protocol',['Fortify']) || fleetPhase(ship,'celestial-nova',['Protect']))return;
    if(fleetPhase(ship,'symbiotic-decoy',['Hover','SporeRelease'])){stopFleetAbility(ship);return;}
    if(ship.shieldCharges>0)ship.shieldCharges--;
    else ship.health--;
    gameAudio?.hit();
    ship.cooldown=1.2+.35*equipmentTier('stability');
    if(!ship.health){spaceEvent?.close();spaceEvent=null;finishRun();}
  }

}

// Existing UI, encounter and survey entry points delegate to the same run owner.
function restartRun(directSurvey = false) { rushGame.reset(directSurvey); }
function updatePlanets(seconds) { rushGame.updatePlanets(seconds); }
function damageRushShip() { rushGame.damageShip(); }

class Spaceship {
  constructor() {
    this.distance = 0;
    this.peakDistance = 0;
    this.coinsCollected = 0;
    this.encounterScore = 0;
    this.fieldTime = 0;
    this.fieldSpeed = 1;
    this.fieldX = 0;
    this.fieldY = 0;
    this.awarded = false;
    this.x = 0;
    this.y = 0;
    this.maxHealth = MAX_HEALTH;
    this.maxHealth += equipmentTier('hull');
    this.shieldCharges = equipmentTier('shield');
    this.health = this.maxHealth;
    this.cooldown = 0;
    this.position = createVector(launchPosition.x, launchPosition.y, launchPosition.z);
    this.velocity = createVector(0, 0, 0);
    this.steeringVelocity = createVector(0, 0);
    this.frameStep = createVector(0, 0, 0);
    this.direction = createVector(0, 0);
    this.pilot = advancedFlight ? new ShipFlightMotion(RUSH_PILOT, this.cruiseSpeed()) : null;
  }

  get score() {
    return this.encounterScore
      + Math.floor(this.distance)
      + this.coinsCollected * COIN_SCORE_BONUS
      + (this.comboBonus || 0);
  }

  cruiseSpeed(distance=this.distance) {
    const boost=fleetPhase(this,'slipstream-surge',['Surge','Sustain'])?1.5:1;
    return rushCruiseSpeed(Math.max(distance,this.peakDistance)) * this.fieldSpeed * boost * (1+.12*equipmentTier('engine'));
  }

  forwardSpeed(distance) {
    return this.pilot && distance === undefined ? -this.pilot.velocity.z : this.cruiseSpeed(distance);
  }

  approachSpeed(distance) {
    const cruise = this.cruiseSpeed(distance);
    // Leave time to react even if the player boosts after the contact appears.
    return this.pilot ? cruise * (RUSH_PILOT.maxCruise + RUSH_PILOT.boost) : cruise;
  }

  readInput() {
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
    return direction;
  }

  // Integrate authoritative p5 state; the A-Frame camera follows the resulting step.
  update(seconds, direction) {
    const steeringSpeed = (this.distance < this.snaredUntil ? 0.5 : 1) * (fleetPhase(this,"arc-dash",["Dash"])?2:1) * STEERING_SPEED * (1+.16*equipmentTier('maneuverability'));
    this.fieldTime = Math.max(0, this.fieldTime - seconds);
    if (!this.fieldTime) {
      this.fieldX = this.fieldY = 0;
      this.fieldSpeed = 1;
    }
    const pull=spaceEvent?.pull();
    const driftX=(pull?.x || 0)+this.fieldX, driftY=(pull?.y || 0)+this.fieldY;
    if(this.pilot && !direction) {
      this.pilotStep(seconds, steeringSpeed, driftX, driftY);
    } else {
      this.standardStep(seconds, direction || this.readInput(), steeringSpeed, driftX, driftY);
    }
    this.velocity.set(seconds ? this.frameStep.x / seconds : 0,
      seconds ? this.frameStep.y / seconds : 0, seconds ? this.frameStep.z / seconds : 0);
    this.position.add(this.frameStep);
    moveRushCamera(this.frameStep);
    this.x += this.frameStep.x;
    this.y += this.frameStep.y;
    this.distance -= this.frameStep.z;
    this.peakDistance=Math.max(this.distance,this.peakDistance);
    this.cooldown = Math.max(0, this.cooldown - seconds);
  }

  standardStep(seconds, direction, steeringSpeed, driftX, driftY) {
    const x = steerRushAxis(this.x,this.steeringVelocity.x,direction.x,driftX,steeringSpeed,FLIGHT_HALF_WIDTH,seconds);
    const y = steerRushAxis(this.y,this.steeringVelocity.y,direction.y,driftY,steeringSpeed,FLIGHT_HALF_HEIGHT,seconds);
    this.steeringVelocity.set(x.velocity,y.velocity);
    const speed=this.cruiseSpeed();
    const paceDistance=Math.max(this.distance,this.peakDistance);
    const nextMilestone=(rushStage(paceDistance)+1)*DISTANCE_MILESTONE;
    const toMilestone=nextMilestone-this.distance;
    const timeToMilestone=toMilestone/speed;
    const forwardStep=seconds<=timeToMilestone ? speed*seconds
      : toMilestone+this.cruiseSpeed(nextMilestone)*(seconds-timeToMilestone);
    this.frameStep.set(x.position - this.x, y.position - this.y, -forwardStep);
  }

  pilotStep(seconds, steeringSpeed, driftX, driftY) {
    const pilot = this.pilot;
    const input = readShipPilot(pilot);
    pilot.turn(input, seconds);
    const cruise = this.cruiseSpeed();
    const multiplier = pilot.braking ? 0 : pilot.throttle * RUSH_PILOT.maxCruise + Number(pilot.boosting) * RUSH_PILOT.boost;
    const speed = cruise * multiplier;
    const target = pilot.thrust(input.strafe, speed);
    if(pilot.braking) target.set(0, 0, -speed);
    const agility = steeringSpeed / STEERING_SPEED;
    target.x = rushCourseVelocity(this.x, target.x * agility + driftX, FLIGHT_HALF_WIDTH);
    target.y = rushCourseVelocity(this.y, target.y * agility + driftY, FLIGHT_HALF_HEIGHT);
    // The route never reverses. Strafe and attitude changes still work at idle.
    target.z = speed ? Math.min(0, target.z) : 0;
    const travel = pilot.integrate(seconds);
    const {clamp} = THREE.MathUtils;
    const x = clamp(this.x + travel.x, -FLIGHT_HALF_WIDTH, FLIGHT_HALF_WIDTH);
    const y = clamp(this.y + travel.y, -FLIGHT_HALF_HEIGHT, FLIGHT_HALF_HEIGHT);
    if(x === Math.sign(pilot.velocity.x) * FLIGHT_HALF_WIDTH) pilot.velocity.x = 0;
    if(y === Math.sign(pilot.velocity.y) * FLIGHT_HALF_HEIGHT) pilot.velocity.y = 0;
    this.steeringVelocity.set(pilot.velocity.x, pilot.velocity.y);
    this.frameStep.set(x - this.x, y - this.y, travel.z);
  }
}

