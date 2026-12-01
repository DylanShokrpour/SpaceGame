
document.addEventListener("DOMContentLoaded", () => {
  const help = document.createElement("div");
  help.id = "game-instructions";
  help.hidden = true;

  help.innerHTML = `
    <div class="help-panel">
      <h2>HOW TO PLAY</h2>
      <p>Fly through space, avoid planets, and collect coins!</p>

      <h3>CONTROLS</h3>
      <p>W / A / S / D — Move your spaceship</p>
      <p>H — Open or close instructions</p>

      <h3>GAMEPLAY</h3>
      <p>Avoid planets and other hazards to protect your ship.</p>
      <p>Collect coins and travel farther to increase your score.</p>
      <p>If your health reaches zero, the game ends.</p>
      <p>Try to beat your high score!</p>

      <button id="close-instructions">GOT IT!</button>
    </div>
  `;

  document.body.appendChild(help);

  function toggleHelp() {
    help.hidden = !help.hidden;
  }

  document.addEventListener("keydown", (event) => {
    if (event.key.toLowerCase() === "h" && !event.repeat) {
      toggleHelp();
    }
  });

  document.getElementById("close-instructions")
    .addEventListener("click", () => {
      help.hidden = true;
    });
});
