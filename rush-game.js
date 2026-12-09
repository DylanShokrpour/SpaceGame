// AI-assisted course refactor: p5 owns Rush state, input and simulation timing.
// draw() calls one update; A-Frame/Three.js displays state and supplies animated
// GLB contact geometry. Survey gameplay keeps its existing independent coordinates.
// Shared ship/planets/coins bindings remain available to the survey and shipyard.
function rushDistanceSquared(a, b) {
  const dx = a.x - b.x, dy = a.y - b.y, dz = a.z - b.z;
  return dx * dx + dy * dy + dz * dz;
}
function rushDistance(a, b) { return sqrt(rushDistanceSquared(a, b)); }

// The only camera bridge required by normal rush movement.
function moveRushCamera(step) {
  world.camera.nudgePosition(step.x, step.y, step.z);
}

class RushGame {
  update(seconds) {
    updatePhenomena(seconds);
    if (!ship.health) return;
    if (survey?.active) {
      advanceSurvey(seconds);
      return;
    }
    tickFleetAbility(ship, seconds);
    ship.update(seconds);
    updateChase(seconds); // Chase flight/combat runs once, after normal ship movement.
    recycleStars();
    if (!ship.health) {
      stopChaseNow();
      byId('survey-hud').hidden = true;
      return;
    }
    // Chases keep flight and the HUD moving, but pause normal pickups,
    // planet mechanics/spawning and approach-to-surface advancement.
    if (chaseActive) return;
    updateCoins(seconds); // Bank a last-frame pickup before fatal contact.
    this.updatePlanets(seconds);
    if (ship.health > 0) advanceSurvey(seconds);
    else byId('survey-hud').hidden = true;
  }

  reset(directSurvey = false) {
    if (savingRun) return;
    stopChaseNow(); // Clear the old chase before replacing its ship and survey.
    stopFleetAbility(ship);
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

  updatePlanets(seconds) {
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
      if(flightModel?.userData.fleetId==='rift-lance' && planet.mesh && !planet.damagedShip){
        const gap=rushDistance(ship.position, planet.position)-planet.radius-SHIP_RADIUS;
        if(!planet.passed && gap>0 && gap<1.5)planet.nearMiss=true;
        if(planet.passed && planet.nearMiss){ship.slipstreamCharge=1;planet.nearMiss=false;}
      }
      if (planet.request.signal.aborted || (planet.passed && ship.position.z < planet.position.z - 12)) {
        planet.remove();
        planets.splice(i, 1);
      } else if (ship.cooldown === 0 && planet.touchesShip()) {
        planet.damagedShip = true;
        this.damageShip();
        if(!ship.health)break;
      }
    }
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
    this.frameStep = createVector(0, 0, 0);
    this.direction = createVector(0, 0);
  }

  get score() {
    return this.encounterScore
      + Math.floor(this.distance)
      + this.coinsCollected * COIN_SCORE_BONUS
      + (this.comboBonus || 0);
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
  update(seconds, direction = this.readInput()) {
    const step = (fleetPhase(this,"arc-dash",["Dash"])?2:1) * STEERING_SPEED * seconds * (1+.16*equipmentTier('maneuverability'));
    this.fieldTime = Math.max(0, this.fieldTime - seconds);
    if (!this.fieldTime) {
      this.fieldX = this.fieldY = 0;
      this.fieldSpeed = 1;
    }
    // Jack: soft edges. Pushing outward fades out over the last 1.5 m, so the edge feels like resistance, not a wall.
    const soft = (room) => Math.max(0, Math.min(1, room / 1.5));
    if (direction.x > 0) direction.x *= soft(FLIGHT_HALF_WIDTH - this.x);
    if (direction.x < 0) direction.x *= soft(this.x + FLIGHT_HALF_WIDTH);
    if (direction.y > 0) direction.y *= soft(FLIGHT_HALF_HEIGHT - this.y);
    if (direction.y < 0) direction.y *= soft(this.y + FLIGHT_HALF_HEIGHT);
    const pull=spaceEvent?.pull();
    const nextX = constrain(this.x + ((pull?.x || 0) + this.fieldX)*seconds + direction.x * step, -FLIGHT_HALF_WIDTH, FLIGHT_HALF_WIDTH);
    const nextY = constrain(this.y + ((pull?.y || 0) + this.fieldY)*seconds + direction.y * step, -FLIGHT_HALF_HEIGHT, FLIGHT_HALF_HEIGHT);
    const forwardStep = this.fieldSpeed * (fleetPhase(this,"slipstream-surge",["Surge","Sustain"])?1.5:1) * FORWARD_SPEED * seconds * (1+.12*equipmentTier('engine'));
    this.frameStep.set(nextX - this.x, nextY - this.y, -forwardStep);
    this.velocity.set(seconds ? this.frameStep.x / seconds : 0,
      seconds ? this.frameStep.y / seconds : 0, seconds ? -forwardStep / seconds : 0);
    this.position.add(this.frameStep);
    moveRushCamera(this.frameStep);
    this.x = nextX;
    this.y = nextY;
    this.distance += forwardStep;

    this.cooldown = Math.max(0, this.cooldown - seconds);
  }
}

