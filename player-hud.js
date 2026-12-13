
document.addEventListener("DOMContentLoaded", () => {
  // Create a separate HUD panel
  const hud = document.createElement("div");
  hud.id = "player-hud";
  hud.hidden = true;

  hud.innerHTML = `
    <div class="hud-header">
      <strong>PLANET PARADE</strong>
      <span id="hud-status">FLIGHT ACTIVE</span>
    </div>

    <div class="hud-health-row">
      <span id="hud-health-label">SHIP HEALTH</span>
      <span id="hud-health-text">3 / 3</span>
    </div>
    <div class="hud-health-bar">
      <div id="hud-health-fill"></div>
    </div>

    <div class="hud-stats">
      <div><small>DISTANCE</small><b id="hud-distance">0 m</b></div>
      <div><small>SCORE</small><b id="hud-score">0</b></div>
      <div><small>COINS</small><b id="hud-coins">0</b></div>
      <div><small>BEST SCORE</small><b id="hud-best">0</b></div>
    </div>

    <div class="hud-footer">
      <span id="hud-shield"></span>
    </div>
  `;

  document.body.appendChild(hud);

  const el = (id) => document.getElementById(id);
  const flightStats=hud.querySelector('.hud-stats');
  const reticle=el('ground-reticle');
  let previousHealth = null;
  let previousMode = null;

  function updatePlayerHud() {
    const inShipyard =
      typeof shipyardOpen === "undefined" || shipyardOpen;

    const noShip = typeof ship === "undefined" || !ship;

    const gameOver = !el("game-over").hidden;

    // Only show the HUD during gameplay
    if (inShipyard || noShip || gameOver) {
      hud.hidden = true;
      reticle.hidden = true;
      previousHealth = null;
      previousMode = null;
      requestAnimationFrame(updatePlayerHud);
      return;
    }

    hud.hidden = false;
    const onFoot=survey?.mode==='walk';
    const mode=onFoot?'surface':'flight';
    const hp=onFoot?survey.playerHealth:ship.health;
    const maxHp=onFoot?SURVEY_SUIT_HEALTH:ship.maxHealth;
    if(previousMode!==mode){
      hud.dataset.mode=mode;
      el('hud-health-label').textContent=onFoot?'SUIT HEALTH':'SHIP HEALTH';
      flightStats.hidden=onFoot;
      hud.classList.remove('hud-hit');
      previousHealth=null;
    }
    reticle.hidden=!onFoot || gamePaused || !!warp || world.scene.is('vr-mode')
      || groundCombat?.hands.right?.item?.category!=='energy-emitter';
    const distance = Math.floor(ship.distance);
    const score = ship.score;
    const coins = ship.coinsCollected;

    el("hud-health-text").textContent = hp + " / " + maxHp;
    el("hud-health-fill").style.width =
      (hp / maxHp * 100) + "%";

    el("hud-distance").textContent = distance + " m";
    el("hud-score").textContent = score.toLocaleString();
    el("hud-coins").textContent = coins;

    if (typeof progress !== "undefined") {
      el("hud-best").textContent =
        Math.max(progress.highScore, score).toLocaleString();
    }
    el("hud-shield").textContent = !onFoot && ship.shieldCharges > 0 ? "SHIELD: " + ship.shieldCharges : "";

    // Red flash when the ship takes damage
    if (previousHealth !== null && hp < previousHealth) {
      hud.classList.remove("hud-hit");
      void hud.offsetWidth;
      hud.classList.add("hud-hit");
    }

    previousHealth = hp;
    previousMode = mode;

    el("hud-status").textContent =
      hp <= 1 ? "CRITICAL HEALTH" : onFoot ? "ON FOOT" : "FLIGHT ACTIVE";

    requestAnimationFrame(updatePlayerHud);
  }

  updatePlayerHud();
});

