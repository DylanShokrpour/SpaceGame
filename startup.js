// A small loading screen, independent of p5, so script failures stay visible.
let startupFailure = '';
function setStartupState(message, failed = false) {
  const screen = document.getElementById('startup');
  if (!screen) return;
  screen.hidden = false;
  screen.dataset.failed = String(failed);
  document.getElementById('startup-message').textContent = message;
  document.getElementById('startup-retry').hidden = !failed;
}

function finishStartup() {
  document.getElementById('startup').hidden = true;
}

window.addEventListener('error', event => {
  const screen = document.getElementById('startup');
  if (screen?.hidden) return;
  const file = event.target?.tagName === 'SCRIPT' ? event.target.src.split('/').pop() : '';
  startupFailure = file ? 'Could not load ' + file + '. Please reload.' :
    'Startup stopped: ' + (event.message || 'an unexpected error occurred') + '. Please reload.';
  setStartupState(startupFailure, true);
}, true);

window.addEventListener('DOMContentLoaded', () => {
  document.getElementById('startup-retry').onclick = () => location.reload();
  if (startupFailure) setStartupState(startupFailure, true);
  // Includes dynamic DOM buttons and keyboard clicks, alongside 3D press feedback.
  document.addEventListener('click', event => {
    const button = event.target.closest?.('button');
    if (!button || button.disabled) return;
    button.classList.add('ui-pressed');
    clearTimeout(button.pressTimer);
    button.pressTimer = setTimeout(() => button.classList.remove('ui-pressed'), 700);
  }, true);
});
