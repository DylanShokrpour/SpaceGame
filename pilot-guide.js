// Get the guide elements
const pilotGuide = document.getElementById("pilot-guide");
const guideToggle = document.getElementById("guide-toggle");
const guidePanel = document.getElementById("guide-panel");
const guideClose = document.getElementById("guide-close");

const guideTabs = document.querySelectorAll(".guide-tab");
const guidePages = document.querySelectorAll(".guide-page");
const guideKeys = document.querySelectorAll(".control-row kbd");


// Open and close the guide
function openPilotGuide() {
  guidePanel.hidden = false;
  guideToggle.setAttribute("aria-expanded", "true");
}

function closePilotGuide() {
  guidePanel.hidden = true;
  guideToggle.setAttribute("aria-expanded", "false");

  resetGuideKeys();
}


// Toggle the guide button
guideToggle.addEventListener("click", function() {

  if (guidePanel.hidden) {
    openPilotGuide();
  } else {
    closePilotGuide();
  }

});


// Close button
guideClose.addEventListener("click", function() {
  closePilotGuide();
  guideToggle.focus();
});


// Switch between guide pages
function switchGuidePage(pageName) {

  // Hide all pages
  for (let i = 0; i < guidePages.length; i++) {
    guidePages[i].hidden = true;
  }

  // Update the selected tab
  for (let i = 0; i < guideTabs.length; i++) {

    if (guideTabs[i].dataset.page === pageName) {
      guideTabs[i].classList.add("active");
      guideTabs[i].setAttribute("aria-pressed", "true");
    } else {
      guideTabs[i].classList.remove("active");
      guideTabs[i].setAttribute("aria-pressed", "false");
    }

  }

  // Show the selected page
  document.getElementById("guide-" + pageName).hidden = false;

  guidePanel.scrollTop = 0;
}


// Add click events to each tab
for (let i = 0; i < guideTabs.length; i++) {

  guideTabs[i].addEventListener("click", function() {

    let pageName = guideTabs[i].dataset.page;
    switchGuidePage(pageName);

  });

}


// Highlight a key when the player presses it
function updateGuideKey(event, pressed) {

  if (guidePanel.hidden) {
    return;
  }

  let key = event.code;

  if (key === "ShiftLeft" || key === "ShiftRight") {
    key = "Shift";
  }

  for (let i = 0; i < guideKeys.length; i++) {

    if (guideKeys[i].dataset.key === key) {
      guideKeys[i].classList.toggle("pressed", pressed);
    }

  }
}


// Keyboard interaction
window.addEventListener("keydown", function(event) {

  if (event.key === "Escape" && !guidePanel.hidden) {
    closePilotGuide();
    guideToggle.focus();
    return;
  }

  updateGuideKey(event, true);

});


window.addEventListener("keyup", function(event) {
  updateGuideKey(event, false);
});


// Reset highlighted keys
function resetGuideKeys() {

  for (let i = 0; i < guideKeys.length; i++) {
    guideKeys[i].classList.remove("pressed");
  }

}


// Reset keys when leaving the browser window
window.addEventListener("blur", resetGuideKeys);


// Close the guide when clicking outside
document.addEventListener("pointerdown", function(event) {

  if (!guidePanel.hidden && !pilotGuide.contains(event.target)) {
    closePilotGuide();
  }

});