const tracks:Record<string,string>={
  lf:'ForestJungly',dc:'Desert',fm:'snow',sw:'murky',tc:'Tropical',vb:'lava',bf:'magical','':'magical',
  RainboundCity:'Sad',NeonRush:'neon',ClockworkFoundry:'lava',EndlessHallways:'murky',
  GardenAfterRain:'happy',DrownedKingdom:'murky',KingdomBeyondGate:'grass',SeaOfClouds:'magical',
  HouseOfMemories:'Sad',OrbitalFrontier:'neon',Stormlands:'electricWorld',OvergrownAfterworld:'Sad',
  MidnightCarnival:'carnival',GiantsBedroom:'8Bit',CrystalDepths:'magical',StorybookSweetlands:'happy',
  RomanticHaven:'romantic',FestivalWonderland:'happy',AbstractMinimalistCanvas:'calm',
  AncientCivilizations:'Desert',GothicNightmare:'murky',PrimevalWilderness:'ForestJungly',AlienWilderness:'magical'
}
export const runtimeMusicFiles=[...new Set([...Object.values(tracks),'MainMenu','loud_thunder'])].map(name=>name+'.mp3')

export function soundtrack(){
  let thunder:HTMLAudioElement|undefined
  const stopThunder=()=>{if(thunder)thunder.pause()}
  const audio=new Audio()
  audio.loop=true;audio.volume=.45;audio.preload='none'
  let current='',enabled=true
  try{enabled=localStorage.getItem('dreamscape-music')!=='off'}catch{}
  const play=()=>{if(enabled&&current&&!document.hidden&&audio.paused)void audio.play().catch(()=>{})}
  const choose=(name:string)=>{
    if(name!==current){stopThunder();current=name;audio.src='./music/'+name+'.mp3'}
    play()
  }
  // Browsers may defer playback until an interaction.
  for(const event of ['pointerdown','keydown','click'])document.addEventListener(event,play)
  document.addEventListener('visibilitychange',()=>{if(document.hidden){audio.pause();stopThunder()}else play()})
  return {
    menu:()=>choose('MainMenu'),
    world:(id:string)=>choose(tracks[id]??'calm'),
    stopThunder,
    thunder(volume:number){
      if(!enabled||current!=='electricWorld'||document.hidden)return
      thunder??=new Audio('./music/loud_thunder.mp3')
      thunder.currentTime=0;thunder.volume=volume
      void thunder.play().catch(()=>{})
    },
    get enabled(){return enabled},
    toggle(value:boolean){enabled=value;try{localStorage.setItem('dreamscape-music',value?'on':'off')}catch{};if(value)play();else {audio.pause();stopThunder()}}
  }
}
