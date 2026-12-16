// Combo settings
const COMBO_TIME_LIMIT = 5;
const MAX_COMBO = 5;
const COMBO_REWARD = 40;


// Create the combo display
document.addEventListener("DOMContentLoaded", () => {

  const comboDisplay = document.createElement("div");

  comboDisplay.id = "coin-combo-display";
  comboDisplay.hidden = true;

  comboDisplay.innerHTML = `

    <div class="combo-header">
      <span id="combo-title">COIN COMBO</span>
      <span id="combo-count">0 / 5</span>
    </div>

    <div id="combo-dots"></div>

    <div id="combo-timer-track">
      <div id="combo-timer"></div>
    </div>

    <div id="combo-bonus" hidden>
      +40 BONUS POINTS
    </div>

  `;

  document.getElementById("player-hud").appendChild(comboDisplay);


  // Create five empty coin circles
  const dots = document.getElementById("combo-dots");

  for (let i = 0; i < MAX_COMBO; i++) {

    const dot = document.createElement("div");

    dot.className = "combo-dot";

    dots.appendChild(dot);

  }


  const title = document.getElementById("combo-title");
  const count = document.getElementById("combo-count");
  const timer = document.getElementById("combo-timer");
  const timerTrack = document.getElementById("combo-timer-track");
  const bonus = document.getElementById("combo-bonus");


  // Update the visual display
  function updateComboDisplay() {

    requestAnimationFrame(updateComboDisplay);

    if (
      typeof ship === "undefined" ||
      !ship ||
      shipyardOpen ||
      ship.health <= 0 ||
      survey?.active ||
      chaseActive ||
      warp
    ) {

      comboDisplay.hidden = true;
      return;

    }


    const streak = ship.comboStreak || 0;
    const remaining = ship.comboRemaining || 0;
    const completed = ship.comboCelebration > 0;


    // Hide when there is no active combo
    if (streak === 0 && !completed) {

      comboDisplay.hidden = true;
      return;

    }

    comboDisplay.hidden = false;


    // Display the current combo progress
    let filledDots = streak;

    if (completed) {
      filledDots = MAX_COMBO;
    }

    for (let i = 0; i < MAX_COMBO; i++) {

      if (i < filledDots) {
        dots.children[i].classList.add("collected");
      } else {
        dots.children[i].classList.remove("collected");
      }

    }


    // Show the completed combo
    comboDisplay.classList.toggle("complete", completed);

    if (completed) {

      title.textContent = "COMBO COMPLETE!";
      count.textContent = "5 / 5";

      bonus.hidden = false;
      bonus.textContent = "+" + COMBO_REWARD + " BONUS POINTS";

      timerTrack.hidden = true;

    } else {

      title.textContent = "COIN COMBO";
      count.textContent = streak + " / " + MAX_COMBO;

      bonus.hidden = true;
      timerTrack.hidden = false;

      // Update the countdown bar
      const percent = remaining / COMBO_TIME_LIMIT * 100;

      timer.style.width = percent + "%";

      timer.classList.toggle("urgent", remaining < 1.5);

    }

  }

  updateComboDisplay();

});


// Called whenever the player collects a coin
function registerCoinCombo() {

  if (!ship) return;


  // Start a new combo if time runs out
  if (!ship.comboRemaining || ship.comboRemaining <= 0) {
    ship.comboStreak = 0;
  }


  // Add one coin and reset the timer
  ship.comboStreak = (ship.comboStreak || 0) + 1;

  ship.comboRemaining = COMBO_TIME_LIMIT;


  // Reward every five consecutive coins
  if (ship.comboStreak >= MAX_COMBO) {

    ship.comboBonus = (ship.comboBonus || 0) + COMBO_REWARD;

    ship.completedCombos = (ship.completedCombos || 0) + 1;

    // Show the completion message for 1.2 seconds
    ship.comboCelebration = 1.2;

    // Prepare for the next combo
    ship.comboStreak = 0;
    ship.comboRemaining = 0;

  }

}


// Update combo timing using game time
function updateCoinCombo(seconds) {

  if (!ship) return;


  // Countdown for the next coin
  if (ship.comboRemaining > 0) {

    ship.comboRemaining -= seconds;

    if (ship.comboRemaining <= 0) {

      ship.comboRemaining = 0;
      ship.comboStreak = 0;

    }

  }


  // Countdown for the completion animation
  if (ship.comboCelebration > 0) {

    ship.comboCelebration = Math.max(
      0,
      ship.comboCelebration - seconds
    );

  }

}