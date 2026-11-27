import type {Theme} from './biomes.ts'
import {interpret,themes} from './biomes.ts'
import {exactConcept,requestedWords,vocabularyMatch} from './vocabulary.ts'
import {hash} from './noise.ts'

type Form='city'|'halls'|'factory'|'cave'|'islands'|'garden'|'wild'|'submerged'|'plaza'|'abstract'|'bedroom'
export interface Realm {id:string;name:string;example:string;match:RegExp;form:Form;base:number;ground:string;sky:string;haze:string}
function realm(id:string,name:string,example:string,match:RegExp,form:Form,base:number,ground:string,sky:string,haze:string):Realm{
  return {id,name,example,match,form,base,ground,sky,haze}
}
export const realms=[
  realm('RainboundCity','The Rainbound City','A quiet rainy city with glowing apartment windows',/rainy city|rainbound|city in the rain|rain.soaked|urban|apartment|city streets|\bcity\b/gi,'city',0,'#455563','#425778','#718192'),
  realm('NeonRush','Neon Rush','An energetic futuristic city of neon trains',/cyberpunk|futuristic city|neon|synthwave/gi,'city',6,'#292743','#252346','#584272'),
  realm('ClockworkFoundry','The Clockwork Foundry','A mechanical foundry with gears and copper furnaces',/clockwork|mechanical|factory|foundry|gears?|steampunk|robot factory/gi,'factory',5,'#514239','#5e4c44','#78635c'),
  realm('EndlessHallways','The Endless Hallways','Endless hallways of an empty school',/backrooms|liminal|hallways?|corridors?|empty school|empty office|hotel/gi,'halls',0,'#999581','#7b8276','#9a9d87'),
  realm('GardenAfterRain','The Garden After the Rain','A cultivated garden of flowers after the rain',/garden|flowerbed|orchard|cottagecore/gi,'garden',0,'#769557','#81acc4','#aac5bc'),
  realm('DrownedKingdom','The Drowned Kingdom','An underwater kingdom of coral and sunken temples',/underwater|beneath the ocean|atlantis|submerged|deep sea|sunken|drowned kingdom/gi,'submerged',4,'#667f72','#105d78','#378c98'),
  realm('KingdomBeyondGate','The Kingdom Beyond the Gate','A medieval kingdom with a castle and market',/medieval|castle|knights?|kingdom|dragons?/gi,'city',0,'#918474','#859bc5','#b6b0a4'),
  realm('SeaOfClouds','The Sea of Clouds','Floating islands above a sea of clouds',/floating islands?|sea of clouds|sky islands?|castle in the sky|cloud kingdom/gi,'islands',4,'#819353','#75acf0','#d3e6ee'),
  realm('HouseOfMemories','The House of Memories','My childhood home with a familiar kitchen',/childhood|memories|my old house|nostalgi|kitchen|homesick|childhood home/gi,'halls',0,'#a08068','#9a8795','#bc9e91'),
  realm('OrbitalFrontier','The Orbital Frontier','An orbital space station overlooking a planet',/space station|spaceship|orbital|outer space|astronaut|airlock/gi,'halls',7,'#526172','#17192f','#444660'),
  realm('Stormlands','The Stormlands','Windswept moors beneath a thunderstorm',/stormlands|thunderstorm|lightning|tornado|windswept|tempest/gi,'wild',2,'#626c50','#404963','#7a8091'),
  realm('OvergrownAfterworld','The Overgrown Afterworld','An abandoned city reclaimed by roots',/apocalyp|ruined city|abandoned city|reclaimed|overgrown city|afterworld/gi,'city',0,'#6a7060','#788d9a','#98a89b'),
  realm('MidnightCarnival','The Midnight Carnival','A midnight carnival with an illuminated wheel',/carnival|amusement park|ferris|circus|clowns?/gi,'plaza',6,'#65704c','#243575','#ae6988'),
  realm('GiantsBedroom',"The Giant’s Bedroom",'I am tiny in a giant bedroom surrounded by toys',/giant.{0,6}bedroom|tiny in|shrunk|oversized toys|toy world/gi,'bedroom',0,'#af9068','#a1a2b5','#bda897'),
  realm('CrystalDepths','The Crystal Depths','Underground crystal caverns and mining tunnels',/underground|caverns?|caves?|crystal depths|mining tunnels/gi,'cave',6,'#49405c','#231e37','#56506b'),
  realm('StorybookSweetlands','The Storybook Sweetlands','Candy villages and gingerbread houses',/candy|sweetlands|gingerbread|confection|chocolate|lollipop/gi,'garden',4,'#c29889','#bca6e1','#ecc8ce'),
  realm('RomanticHaven','Romantic Haven','A romantic canal town with rose gardens',/romantic haven|canal town|honeymoon|lovers.{0,3}bridge/gi,'garden',0,'#b89786','#be8ca9','#dfb09e'),
  realm('FestivalWonderland','Festival Wonderland','A lantern festival with glowing market stalls',/festival|celebration|birthday|holiday market|parade|christmas|halloween/gi,'plaza',0,'#809451','#4787b3','#ffd09a'),
  realm('AbstractMinimalistCanvas','Abstract / Minimalist Canvas','A minimalist monochrome world of folded geometry',/abstract|minimalist|monochrome|black and white|geometric world|\bsimple world\b/gi,'abstract',7,'#acaeb1','#a5aabb','#c4c6ca'),
  realm('AncientCivilizations','Ancient Civilizations','An ancient Egyptian city of monuments',/ancient egypt|egyptian|ancient gree|ancient rom|greek|\broman\b|classical ruins|pyramids?|lost civilization/gi,'city',1,'#ba9767','#83a1ba','#cebaa2'),
  realm('GothicNightmare','Gothic Nightmare','A gothic cathedral surrounded by a haunted graveyard',/gothic|graveyard|vampire|haunted|cemetery|cathedral/gi,'city',6,'#4f4853','#403b58','#756477'),
  realm('PrimevalWilderness','Primeval Wilderness','A prehistoric river valley full of dinosaurs',/prehistoric|dinosaurs?|primeval|jurassic|fossils?/gi,'wild',0,'#667849','#739c91','#a8b49a'),
  realm('AlienWilderness','Alien Wilderness','An alien planet with unfamiliar wildlife',/alien|extraterrestrial|another planet|exoplanet/gi,'wild',7,'#c06a36','#537c94','#e5ac78')
]
export function usesInkStyle(description:string, realm?:Realm){
  return realm?.form==='abstract'||/black.and.white|monochrome|outlined/i.test(requestedWords(description))
}

export function chooseDream(description:string):{theme:Theme,realm?:Realm}{
  const text=requestedWords(description),lower=text,original=interpret(text)
  const established=themes.find(t=>lower.startsWith(t.name.toLowerCase())||lower.startsWith(t.example.toLowerCase()))
  if(established)return {theme:established}
  const named=realms.find(r=>lower.includes(r.name.toLowerCase())||lower.startsWith(r.example.toLowerCase()))
  const concept=exactConcept(text)
  if(!named&&concept){
    const theme=themes.find(t=>t.name===concept)
    if(theme)return {theme}
    const realm=realms.find(r=>r.id===concept)
    if(realm)return {theme:themes[realm.base],realm}
  }
  let chosen=named,best=0
  if(!chosen){
    for(const r of realms){
      const hits=text.match(r.match)??[]
      const score=hits.reduce((n,h)=>n+(h.toLowerCase()==='city'||h.toLowerCase()==='kingdom'?1:3),0)
      if(score>best){chosen=r;best=score}
    }
    const place=vocabularyMatch(text,'places')
    const explicitTheme=themes.find(t=>t.name===place.world)
    if(explicitTheme&&(!chosen||place.score*3>=best))return {theme:explicitTheme}
    const explicitRealm=realms.find(r=>r.id===place.world)
    if(explicitRealm&&(!chosen||place.score*3>=best))chosen=explicitRealm
    if(/underwater|beneath the ocean/i.test(text))chosen=realms[5]
    if(chosen?.id==='AbstractMinimalistCanvas'&&!/abstract|canvas|geometry|geometric/i.test(text)&&themes.some(t=>text.match(t.words)))chosen=undefined
    if(!chosen&&!themes.some(t=>text.match(t.words))){
      const mood=vocabularyMatch(text,'moods').world||vocabularyMatch(text,'conditions').world
      if(mood){
        const moodTheme=themes.find(t=>t.name===mood)
        if(moodTheme)return {theme:moodTheme}
        chosen=realms.find(r=>r.id===mood)
      }
      else if(/\b(?:not|no|without|avoid|except|anything but|never|don.t want)\b/i.test(description)){
        const garden=realms.find(r=>r.id==='GardenAfterRain')!
        if(description.toLowerCase().match(garden.match)||vocabularyMatch(description.toLowerCase(),'moods').world===garden.id)return {theme:themes[0]}
        chosen=garden
      }
      else {const index=hash(text)%(themes.length+realms.length);if(index>=themes.length)chosen=realms[index-themes.length]}
    }
  }
  return chosen?{theme:themes[chosen.base],realm:chosen}:{theme:original}
}
