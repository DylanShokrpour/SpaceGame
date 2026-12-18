// p5 draw selects music; Web Audio loops only the first 30 seconds of the lobby.
const worldMusic = {
  LushForest:'ForestJungly', TropicalCoast:'Tropical',
  BioluminescentForest:'magical', VolcanicBadlands:'lava',
  RomanticHaven:'romantic', AlienWilderness:'electricWorld',
  StorybookSweetlands:'happy', Stormlands:'neon',
  GardenAfterRain:'calm', DrownedKingdom:'murky'
};
let gameAudio;
function playUIClick() { gameAudio?.click(); }

class GameAudio {
  constructor() {
    this.music=new Audio();this.music.loop=true;this.music.preload='none';
    this.enabled=false;this.current='';this.volume=.3;this.muted=false;this.lastClick=-Infinity;
    try {
      const saved=JSON.parse(localStorage.getItem('planet-parade-music'));
      if(Number.isFinite(saved?.volume))this.volume=Math.max(0,Math.min(1,saved.volume));
      this.muted=!!saved?.muted;
    } catch {}
    const bar=createDiv('').id('music-controls').elt;
    bar.innerHTML='<button type="button">Mute music</button> <label>Music <input aria-label="Music volume" type="range" min="0" max="100"></label>';
    bar.style.cssText='position:fixed;bottom:12px;right:12px;z-index:1000;background:#142138;color:white;padding:8px;border-radius:8px;font:14px sans-serif';
    this.button=bar.querySelector('button');this.slider=bar.querySelector('input');
    this.button.onclick = (event) => {
      this.muted = !this.muted;
      this.settings();
      this.tick();
      // Release focus after a mouse click
      if (event.detail > 0) {
        this.button.blur();
      }
    };
    this.slider.oninput=()=>{this.volume=Number(this.slider.value)/100;this.settings();};
    this.settings();
    const unlock=()=>{this.unlock().catch(error=>console.warn('Game audio unavailable',error));};
    window.addEventListener('pointerdown',unlock);window.addEventListener('keydown',unlock);
    document.addEventListener('visibilitychange',()=>this.tick());
    // Delegation includes buttons added later and keyboard activation.
    document.addEventListener('click',event=>{
      const control=event.target.closest?.('button,[role="button"],summary,select,input[type="button"],input[type="submit"]');
      if(control && !control.disabled && control.getAttribute('aria-disabled')!=='true')playUIClick();
    },true);
    this.music.addEventListener('error',()=>console.warn('Music failed to load',this.music.currentSrc));
  }
  settings() {
    this.music.volume=this.volume;this.music.muted=this.muted;
    if(this.lobbyGain)this.lobbyGain.gain.value=this.muted?0:this.volume;
    this.button.textContent=this.muted?'Unmute music':'Mute music';
    this.button.setAttribute('aria-pressed',String(this.muted));this.slider.value=this.volume*100;
    try{localStorage.setItem('planet-parade-music',JSON.stringify({volume:this.volume,muted:this.muted}));}catch{}
  }
  async unlock() {
    this.enabled=true;
    if(window.AudioContext) {
      this.context ??= new AudioContext();
      await this.context.resume();
      this.loading ??= this.loadShortSounds();
      await this.loading;
    }
    this.tick();
  }
  async loadShortSounds() {
    // Independent requests: the longer lobby recording cannot delay impact audio.
    await Promise.all([['hit','hit.wav'],['click','click.mp3'],['lobby','lobby.mp3']].map(async ([name,file])=>{
      try {
        const response=await fetch(`./audio/${file}`);
        if(!response.ok)throw Error(name+' HTTP '+response.status);
        const buffer=await this.context.decodeAudioData(await response.arrayBuffer());
        this[name+'Buffer']=buffer;
        if(name==='hit') {
          let peak=0;
          for(let c=0;c<buffer.numberOfChannels;c++)for(const sample of buffer.getChannelData(c))peak=Math.max(peak,Math.abs(sample));
          this.hitGain=peak ? .85/peak : 1;
        }
      } catch(error){console.warn('Could not load '+name+' audio',error);}
    }));
  }
  stopLobby() {
    if(!this.lobbySource)return;
    this.lobbySource.stop();this.lobbySource.disconnect();this.lobbyGain.disconnect();
    this.lobbySource=null;this.lobbyGain=null;
  }
  startLobby() {
    if(this.lobbySource || !this.lobbyBuffer || this.context.state!=='running')return;
    const source=this.context.createBufferSource(),gain=this.context.createGain();
    source.buffer=this.lobbyBuffer;source.loop=true;source.loopStart=0;
    source.loopEnd=Math.min(30,this.lobbyBuffer.duration);
    gain.gain.value=this.muted?0:this.volume;
    source.connect(gain).connect(this.context.destination);source.start();
    this.lobbySource=source;this.lobbyGain=gain;
  }
  // A separate two-strike coin sound, independent of pickup and click cooldowns.
  async purchase(){
    try{
      if(!window.AudioContext)return;
      const ctx=this.context??=new AudioContext();
      if(ctx.state!=='running')await ctx.resume();
      const start=ctx.currentTime+.035;
      for(const [delay,hz] of [[0,988],[.105,1480]]){
        const at=start+delay;
        for(const [ratio,level] of [[1,.19],[2.4,.045]]){
          const tone=ctx.createOscillator(),gain=ctx.createGain();
          tone.frequency.value=hz*ratio;
          gain.gain.setValueAtTime(0,at);
          gain.gain.linearRampToValueAtTime(level,at+.006);
          gain.gain.exponentialRampToValueAtTime(.0001,at+.32);
          tone.connect(gain).connect(ctx.destination);
          tone.onended=()=>{tone.disconnect();gain.disconnect();};
          tone.start(at);tone.stop(at+.33);
        }
      }
    }catch(error){console.warn('Purchase sound unavailable',error);}
  }
  async click() {
    const now=performance.now();
    // An in-world panel can forward to an HTML button: count that as one click.
    if(now-this.lastClick<80)return;
    this.lastClick=now;
    try {
      await this.unlock();
      if(!this.clickBuffer || this.context.state!=='running' || document.hidden)return;
      const source=this.context.createBufferSource(),gain=this.context.createGain();
      source.buffer=this.clickBuffer;gain.gain.value=.5;
      source.connect(gain).connect(this.context.destination);source.start();
      source.onended=()=>{source.disconnect();gain.disconnect();};
      this.clickCount=(this.clickCount || 0)+1;
    } catch(error){console.warn('UI click unavailable',error);}
  }

  async weapon(kind,charged=false){
    if(!window.AudioContext)return;
    try{
      const ctx=this.context??=new AudioContext();
      if(ctx.state!=='running')await ctx.resume();
      const now=ctx.currentTime+.012;
      const voice=(source,level,duration,peak=.009,filter=null)=>{
        const gain=ctx.createGain();
        gain.gain.setValueAtTime(0,now);
        gain.gain.linearRampToValueAtTime(level,now+peak);
        gain.gain.exponentialRampToValueAtTime(.0001,now+duration);
        (filter?source.connect(filter):source).connect(gain).connect(ctx.destination);
        source.onended=()=>{source.disconnect();filter?.disconnect();gain.disconnect();};
        source.start(now);source.stop(now+duration);
      };
      const tone=(from,to,level,duration,type='sine')=>{
        const osc=ctx.createOscillator();osc.type=type;
        osc.frequency.setValueAtTime(from,now);
        osc.frequency.exponentialRampToValueAtTime(to,now+duration*.72);
        voice(osc,level,duration);
      };
      if(!this.weaponNoise){
        this.weaponNoise=ctx.createBuffer(1,Math.ceil(ctx.sampleRate*.45),ctx.sampleRate);
        const samples=this.weaponNoise.getChannelData(0);
        for(let i=0;i<samples.length;i++)samples[i]=Math.random()*2-1;
      }
      const noise=ctx.createBufferSource(),filter=ctx.createBiquadFilter();
      noise.buffer=this.weaponNoise;filter.type='bandpass';filter.Q.value=.85;
      const swing=kind==='slash'||kind==='swing';
      filter.frequency.setValueAtTime(swing?550:4400,now);
      if(swing)filter.frequency.exponentialRampToValueAtTime(kind==='slash'?3400:1650,now+.085);
      filter.frequency.exponentialRampToValueAtTime(310,now+(swing?.24:.12));
      voice(noise,swing?.85:.58,swing?.38:.23,swing?.085:.005,filter);
      if(swing){
        tone(330,75,.09,.23);
        if(kind==='slash')tone(1750,870,.042,.28,'triangle');
      }else if(kind==='contact'){
        tone(1800,1350,.12,.24);tone(355,80,.18,.14);
      }else if(kind==='shield'){
        tone(210,820,.13,.28,'triangle');
      }else{
        const pitch={spore:1190,xeno:1650,tide:690}[kind];
        tone(pitch,pitch*.13,.38,charged?.43:.31,'triangle');
        tone(charged?225:168,55,.35,kind==='tide'?.43:.31);
        tone(pitch*.54,115,.16,.18,'sawtooth');
      }
    }catch(error){console.warn('Weapon audio unavailable',error);}
  }

  // Generate a short sci-fi shooting sound
  shoot() {

    if (
      !this.context ||
      this.context.state !== "running" ||
      document.hidden
    ) {
      return;
    }

    const now = this.context.currentTime;

    // Create the sound
    const tone = this.context.createOscillator();
    const gain = this.context.createGain();

    tone.type = "triangle";

    // Quickly lower the pitch
    tone.frequency.setValueAtTime(950, now);

    tone.frequency.exponentialRampToValueAtTime(
      180,
      now + 0.12
    );

    // Fade in and out
    gain.gain.setValueAtTime(0.001, now);

    gain.gain.linearRampToValueAtTime(
      0.045,
      now + 0.008
    );

    gain.gain.exponentialRampToValueAtTime(
      0.001,
      now + 0.14
    );

    // Play independently from the background music
    tone.connect(gain);
    gain.connect(this.context.destination);

    tone.start(now);
    tone.stop(now + 0.15);

    tone.onended = () => {
      tone.disconnect();
      gain.disconnect();
    };

  }
  // Called only when the shared ship-damage handler accepts an impact.
  // Play impact sound over the background music
  hit() {

    if (
      !this.hitBuffer ||
      this.context.state !== "running" ||
      document.hidden
    ) {
      return;
    }

    const source = this.context.createBufferSource();
    const gain = this.context.createGain();

    source.buffer = this.hitBuffer;

    // Softer impact sound
    gain.gain.value = this.hitGain * 0.5;

    // Keep music steady during pirate chases
    if (!chaseActive) {
      this.duckUntil = performance.now() + 200;
      this.music.volume = this.volume * 0.85;
    }

    source.connect(gain);
    gain.connect(this.context.destination);

    source.start();

    source.onended = () => {
      source.disconnect();
      gain.disconnect();
    };

    this.hitCount = (this.hitCount || 0) + 1;
  }
  tick() {
    const level = !chaseActive && performance.now() < (this.duckUntil || 0) ? this.volume * 0.85 : this.volume;
    if(this.music.volume!==level)this.music.volume=level;
    const theme=typeof survey!=='undefined' && survey?.active ? survey.globe.theme.id : '';
    const key=shipyardOpen?(storeVisit?'exchange':'lobby'):worldMusic[theme] || 'space';
    if(this.current!==key) {
      this.stopLobby();this.music.pause();this.current=key;
      if(key==='exchange')this.music.src='echobrainz-casino-funk-584685.mp3';
      else if(key!=='lobby')this.music.src=key==='space'?'Space.mp3':`planet-art/original/public/music/${key}.mp3`;
    }
    if(!this.enabled || document.hidden || window.gamePaused) {this.stopLobby();this.music.pause();return;}
    if(key==='lobby') {this.music.pause();this.startLobby();}
    else if(this.music.paused && !this.playing) {
      this.playing=this.music.play().catch(()=>{}).finally(()=>{this.playing=null;});
    }
  }
}
