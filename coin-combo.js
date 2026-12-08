const COMBO_TIME_LIMIT = 5000;
const MAX_COMBO = 5;

document.addEventListener("DOMContentLoaded", () => {
  const comboDisplay = document.createElement("div");
  comboDisplay.id = "coin-combo-display";
  comboDisplay.hidden = true;

  comboDisplay.innerHTML = `
    <div id="combo-count">COMBO x1</div>
    <div id="combo-bonus">+0 BONUS POINTS</div>
    <div id="combo-timer"></div>
  `;

  document.getElementById("player-hud").appendChild(comboDisplay);

  function updateComboDisplay() {
    const currentShip =
      typeof ship === "undefined" ? null : ship;

    const inYard =
      typeof shipyardOpen === "undefined" || shipyardOpen;

    const gameOver =
      !document.getElementById("game-over").hidden;

    if (!currentShip || inYard || gameOver ||
        !currentShip.health) {
      comboDisplay.hidden = true;
      requestAnimationFrame(updateComboDisplay);
      return;
    }

    const lastTime = currentShip.lastComboAt || 0;
    const remaining =
      COMBO_TIME_LIMIT - (performance.now() - lastTime);

    if ((currentShip.comboStreak || 0) < MAX_COMBO || remaining <= 0) {
      comboDisplay.hidden = true;
    } else {
      comboDisplay.hidden = false;

      document.getElementById("combo-count").textContent =
        "COMBO x" + Math.min(currentShip.comboStreak, MAX_COMBO);

      document.getElementById("combo-bonus").textContent =
        "+" + (currentShip.lastComboBonus || 0) +
        " BONUS POINTS";

      document.getElementById("combo-timer").style.width =
        (remaining / COMBO_TIME_LIMIT * 100) + "%";
    }

    requestAnimationFrame(updateComboDisplay);
  }

  updateComboDisplay();
});

// Called whenever the player collects a coin
function registerCoinCombo() {
  if (!ship) return;

  const now = performance.now();
  if (!ship.lastComboAt || now - ship.lastComboAt > COMBO_TIME_LIMIT) {
    ship.comboStreak = 0;
    ship.lastComboBonus = 0;
  }

  ship.comboStreak += 1;
  ship.lastComboAt = now;

  if (ship.comboStreak === MAX_COMBO) {
    ship.lastComboBonus = 40;
    ship.comboBonus = (ship.comboBonus || 0) + ship.lastComboBonus;
  }
}

