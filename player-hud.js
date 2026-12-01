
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
      <span>SHIP HEALTH</span>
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
      <span id="hud-difficulty">DIFFICULTY: EASY</span>
      <span id="hud-shield"></span>
    </div>
  `;

  document.body.appendChild(hud);

  const el = (id) => document.getElementById(id);
  let previousHealth = null;

  function updatePlayerHud() {
    const inShipyard =
      typeof shipyardOpen === "undefined" || shipyardOpen;

    const noShip = typeof ship === "undefined" || !ship;

    const gameOver = !el("game-over").hidden;

    // Only show the HUD during gameplay
    if (inShipyard || noShip || gameOver) {
      hud.hidden = true;
      previousHealth = null;
      requestAnimationFrame(updatePlayerHud);
      return;
    }

    hud.hidden = false;

    const hp = ship.health;
    const maxHp = ship.maxHealth;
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

    // Difficulty increases with distance
    const difficulty =
      distance < 600 ? "EASY" :
      distance < 1200 ? "MEDIUM" : "HARD";

    el("hud-difficulty").textContent =
      "DIFFICULTY: " + difficulty;

    el("hud-shield").textContent =
      ship.shieldCharges > 0
        ? "SHIELD: " + ship.shieldCharges
        : "";

    // Red flash when the ship takes damage
    if (previousHealth !== null && hp < previousHealth) {
      hud.classList.remove("hud-hit");
      void hud.offsetWidth;
      hud.classList.add("hud-hit");
    }

    previousHealth = hp;

    el("hud-status").textContent =
      hp <= 1 ? "CRITICAL HEALTH" : "FLIGHT ACTIVE";

    requestAnimationFrame(updatePlayerHud);
  }

  updatePlayerHud();
});
