// =========================
// Shipyard Tutorial
// =========================

const welcomeBriefing =
  document.getElementById("welcome-briefing");

const rushBriefing =
  document.getElementById("rush-briefing");

const shipTerminalHint =
  document.getElementById("ship-terminal-hint");

const tourArrow =
  document.getElementById("ship-terminal-arrow");

const tourStorageKey = "planet-parade-tour-seen-v1";

let tourStep = 0;
let tourActive = false;
let tourSeen = false;
let rushBriefingSeen = true;


// Check whether the player has visited before
try {

  tourSeen =
    localStorage.getItem(tourStorageKey) === "yes";

} catch {

  tourSeen = false;

}


// =========================
// Tutorial content
// =========================

const tourSteps = [

  {
    title: "SHIP TERMINAL",

    description:
      "This is where your flights begin. Walk toward the highlighted terminal using W and S. Turn with A and D, or drag to look around. Open Loadout Editor to equip items, switch ships and install owned parts.",

    target: "ship"
  },

  {
    title: "GALACTIC DISCOVERY ATLAS",

    description:
      "Every journey leaves something behind. The Atlas keeps a record of the planets, wildlife, and resources you discover. Visit the blue screen to browse your collection and check your achievements.",

    target: "atlas"
  },

  {
    title: "SURVEY DESTINATION",

    description:
      "Curious about a particular planet? Use the floating display to browse different worlds. Choose Set course to select a destination, then choose Survey a planet in the Loadout Editor to launch a survey.",

    target: "survey"
  },

  {
    title: "IMPERIAL EXCHANGE",

    description:
      "Choose Shop on the terminal. Each pedestal offers one item. Play and return for new stock, including shipyard environments.",

    target: "yard"
  },

  {
    title: "PIRATE BATTLE",

    description:
      "Start a pirate chase directly. Hold Space or the right trigger to fire. Survive the chase to return to the hangar.",

    target: "gear"
  },

  {
    title: "READY FOR TAKEOFF",

    description:
      "You're ready for your first flight. Return to the Ship Terminal and select Launch Rush to dodge planets and collect coins, or open Loadout Editor to equip gear, install ship parts or start a survey.",

    target: "ship"
  }

];


// =========================
// Welcome screen
// =========================

function showWelcomeBriefing() {

  if (tourSeen || welcomeBriefing.open) {
    return;
  }

  tourSeen = true;

  // Remember the first visit
  try {

    localStorage.setItem(tourStorageKey, "yes");

  } catch {

    // Keep the current session working
  }

  welcomeBriefing.showModal();

}


// Start or skip the tutorial
welcomeBriefing.addEventListener("close", function() {

  if (welcomeBriefing.returnValue === "enter") {

    rushBriefingSeen = false;

    startShipyardTour();

  } else {

    endShipyardTour();

  }

});


// =========================
// Tutorial navigation
// =========================

function startShipyardTour() {

  tourStep = 0;
  tourActive = true;

  shipTerminalHint.hidden = false;

  displayTourStep();

}


function displayTourStep() {

  const step = tourSteps[tourStep];

  const current = String(tourStep + 1).padStart(2, "0");

  const total = String(tourSteps.length).padStart(2, "0");


  document.getElementById("tour-progress").textContent =
    current + " / " + total;

  document.getElementById("tour-title").textContent =
    step.title;

  document.getElementById("tour-description").textContent =
    step.description;


  // Disable Back on the first page
  document.getElementById("tour-back").disabled =
    tourStep === 0;


  // Change the last button to Finish
  if (tourStep === tourSteps.length - 1) {

    document.getElementById("tour-next").textContent =
      "Finish";

  } else {

    document.getElementById("tour-next").textContent =
      "Next →";

  }


  // Animate each new instruction
  const content = document.getElementById("tour-content");

  content.classList.remove("tour-step-animation");

  void content.offsetWidth;

  content.classList.add("tour-step-animation");


  // Highlight the Pirate Battle button
  const gearButton =
    document.getElementById("upgrade-manifest-open");

  if (gearButton) {

    gearButton.classList.toggle(
      "tour-highlight",
      step.target === "gear"
    );

  }

}


function endShipyardTour() {

  tourActive = false;

  shipTerminalHint.hidden = true;
  tourArrow.hidden = true;

  const gearButton =
    document.getElementById("upgrade-manifest-open");

  if (gearButton) {

    gearButton.classList.remove("tour-highlight");

  }

}


// Next step
document.getElementById("tour-next")
  .addEventListener("click", function() {

    if (tourStep < tourSteps.length - 1) {

      tourStep++;

      displayTourStep();

    } else {

      endShipyardTour();

    }

  });


// Previous step
document.getElementById("tour-back")
  .addEventListener("click", function() {

    if (tourStep > 0) {

      tourStep--;

      displayTourStep();

    }

  });


// Skip tutorial
document.getElementById("tour-skip")
  .addEventListener("click", function() {

    rushBriefingSeen = true;

    endShipyardTour();

  });


// Replay tutorial from the Pilot's Guide
document.getElementById("replay-tour")
  .addEventListener("click", function() {

    closePilotGuide();

    startShipyardTour();

  });


// =========================
// First flight instructions
// =========================

rushBriefing.addEventListener("close", function() {

  if (rushBriefing.returnValue !== "launch") {
    return;
  }

  rushBriefingSeen = true;

  endShipyardTour();

  playFromYard(false);

});