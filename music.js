// HTML audio streams the original music; playback begins with a player gesture.
(() => {
  const tracks = {LushForest:'ForestJungly', TropicalCoast:'Tropical',
    BioluminescentForest:'magical', VolcanicBadlands:'lava', RomanticHaven:'romantic',
    AlienWilderness:'electricWorld', StorybookSweetlands:'happy', Stormlands:'loud_thunder',
    GardenAfterRain:'ForestJungly', DrownedKingdom:'murky'};
  const audio = new Audio();
  audio.loop = true;
  audio.preload = 'none';
  let enabled = false, current = '', volume = .3, muted = false;
  try {
    const saved = JSON.parse(localStorage.getItem('planet-parade-music'));
    if(saved && Number.isFinite(saved.volume))volume=Math.max(0,Math.min(1,saved.volume));
    muted=!!saved?.muted;
  } catch {}
  const bar = document.createElement('div');
  bar.id = 'music-controls';
  bar.style.cssText='position:fixed;bottom:12px;right:12px;z-index:1000;background:#142138;color:white;padding:8px;border-radius:8px;font:14px sans-serif';
  bar.innerHTML='<button type="button">Mute music</button> <label>Music <input aria-label="Music volume" type="range" min="0" max="100"></label>';
  document.body.append(bar);
  const button=bar.querySelector('button'), slider=bar.querySelector('input');
  function settings(){
    audio.volume=volume; audio.muted=muted;
    button.textContent=muted?'Unmute music':'Mute music';
    button.setAttribute('aria-pressed',String(muted)); slider.value=volume*100;
    try {localStorage.setItem('planet-parade-music',JSON.stringify({volume,muted}));} catch {}
  }
  button.onclick=()=>{muted=!muted;settings();tick();};
  slider.oninput=()=>{volume=Number(slider.value)/100;settings();};
  function tick(){
    const theme=typeof survey!=='undefined' && survey?.active ? survey.globe.theme.id : '';
    const track=tracks[theme];
    const src=track?'planet-art/original/public/music/'+track+'.mp3':'Space.mp3';
    if(src!==current){current=src;audio.src=src;}
    if(!enabled || document.hidden || window.gamePaused){audio.pause();return;} // Jack: also quiet while paused
    if(audio.paused)audio.play().catch(()=>{});
  }
  function unlock(){enabled=true;tick();}
  window.addEventListener('pointerdown',unlock);
  window.addEventListener('keydown',unlock);
  document.addEventListener('visibilitychange',tick);
  settings();setInterval(tick,1000);
  window.refreshMusic=tick; // Jack: lets the pause menu stop and restart the music at once
})();
