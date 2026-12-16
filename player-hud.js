document.addEventListener("DOMContentLoaded", () => {

  // Create the player HUD
  const hud = document.createElement("div");
  hud.id = "player-hud";
  hud.hidden = true;

  hud.innerHTML = `

    <div class="hud-header">
      <span id="hud-health-label">SHIP HEALTH</span>
      <span id="hud-health-text">3 / 3</span>
    </div>

    <div id="hud-health-bar"></div>

    <div class="hud-status-row">
      <span id="hud-status">FLIGHT ACTIVE</span>
      <span id="hud-shield"></span>
    </div>

    <div class="hud-stats">

      <div class="hud-score-section">
        <small>SCORE</small>
        <b id="hud-score">0</b>
      </div>

      <div class="hud-coin-section">
        <small>COINS</small>
        <b id="hud-coins">0</b>
      </div>

      <div class="hud-record">
        <span>BEST SCORE</span>
        <span id="hud-best">0</span>
      </div>

      <div class="hud-record" id="hud-distance-row">
        <span>DISTANCE</span>
        <span id="hud-distance">0 m</span>
      </div>

    </div>
  `;

  document.body.appendChild(hud);

  const el = (id) => document.getElementById(id);

  const flightStats = hud.querySelector(".hud-stats");
  const reticle = el("ground-reticle");
  const healthBar = el("hud-health-bar");

  let previousHealth = null;
  let previousMode = null;
  let previousCoins = null;
  let previousShield = null;
  let previousShip = null;


  // Create one segment for each health point
  function updateHealthBar(hp, maxHp) {

    if (healthBar.children.length !== maxHp) {

      healthBar.innerHTML = "";

      for (let i = 0; i < maxHp; i++) {

        const segment = document.createElement("div");

        segment.className = "health-segment";

        healthBar.appendChild(segment);
      }
    }

    // Fill or empty each health segment
    for (let i = 0; i < maxHp; i++) {

      let segment = healthBar.children[i];

      if (i < hp) {
        segment.classList.add("filled");
      } else {
        segment.classList.remove("filled");
      }

    }
  }


  // Restart a visual animation
  function playHudAnimation(element, animationName) {

    element.classList.remove(animationName);

    void element.offsetWidth;

    element.classList.add(animationName);

  }


  function updatePlayerHud() {

    const inShipyard =
      typeof shipyardOpen === "undefined" || shipyardOpen;

    const noShip =
      typeof ship === "undefined" || !ship;

    const gameOver = !el("game-over").hidden;


    // Hide HUD outside gameplay
    if (inShipyard || noShip || gameOver) {

      hud.hidden = true;
      reticle.hidden = true;

      previousHealth = null;
      previousMode = null;
      previousCoins = null;
      previousShield = null;
      previousShip = null;

      requestAnimationFrame(updatePlayerHud);
      return;
    }

    hud.hidden = false;


    // Switch between ship and suit health
    const onFoot = survey?.mode === "walk";

    const mode = onFoot ? "surface" : "flight";

    const hp = onFoot
      ? survey.playerHealth
      : ship.health;

    const maxHp = onFoot
      ? SURVEY_SUIT_HEALTH
      : ship.maxHealth;


    if (previousMode !== mode || previousShip !== ship) {

      hud.dataset.mode = mode;

      el("hud-health-label").textContent =
        onFoot ? "SUIT HEALTH" : "SHIP HEALTH";

      flightStats.hidden = onFoot;

      hud.classList.remove("hud-hit", "shield-hit");

      previousHealth = null;
      previousCoins = null;
      previousShield = null;
    }


    // Keep the existing ground reticle behavior
    reticle.hidden =
      !onFoot ||
      gamePaused ||
      !!warp ||
      world.scene.is("vr-mode") ||
      groundCombat?.hands.right?.item?.category !== "energy-emitter";


    // Update health
    el("hud-health-text").textContent = hp + " / " + maxHp;

    updateHealthBar(hp, maxHp);


    // Low health warning
    hud.classList.toggle("critical", hp <= 1);

    if (hp <= 1) {
      el("hud-status").textContent = "CRITICAL HEALTH";
    } else if (onFoot) {
      el("hud-status").textContent = "ON FOOT";
    } else {
      el("hud-status").textContent = "FLIGHT ACTIVE";
    }


    // Update flight statistics
    const distance = Math.floor(ship.distance);
    const score = ship.score;
    const coins = ship.coinsCollected;

    el("hud-score").textContent = score.toLocaleString();
    el("hud-coins").textContent = coins;
    el("hud-distance").textContent = distance + " m";


    // Avoid showing the distance twice
    const progressBar = el("flight-progress");

    el("hud-distance-row").hidden =
      progressBar && !progressBar.hidden;


    // Display the best score
    if (typeof progress !== "undefined") {

      el("hud-best").textContent =
        Math.max(progress.highScore, score).toLocaleString();

    }


    // Display shield charges
    if (!onFoot && ship.shieldCharges > 0) {

      el("hud-shield").textContent =
        "SHIELD × " + ship.shieldCharges;

    } else {

      el("hud-shield").textContent = "";

    }


    // Red flash when taking damage
    if (previousHealth !== null && hp < previousHealth) {

      hud.classList.remove("shield-hit");

      playHudAnimation(hud, "hud-hit");

    }


    // Blue flash when a shield absorbs damage
    if (
      !onFoot &&
      previousShield !== null &&
      ship.shieldCharges < previousShield
    ) {

      hud.classList.remove("hud-hit");

      playHudAnimation(hud, "shield-hit");

    }


    // Highlight coins when collecting them
    if (previousCoins !== null && coins > previousCoins) {

      playHudAnimation(el("hud-coins"), "coin-pulse");

    }


    previousHealth = hp;
    previousMode = mode;
    previousCoins = coins;
    previousShield = ship.shieldCharges;
    previousShip = ship;

    requestAnimationFrame(updatePlayerHud);

  }

  updatePlayerHud();

});