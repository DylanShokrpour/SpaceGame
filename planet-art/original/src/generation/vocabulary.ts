import {associations,qualities} from './associations.ts'
import {scenery,conditions} from './sceneWords.ts'
/** Everyday names players use for places, objects and activities in each world. */
const places:Record<string,string>={
  'Lush Forest':'woods|forrest|rainforest|jungle|grove|pine trees|oak trees|pine forest|redwoods|wildflowers|hiking trail|grassy hills|rolling hills|countryside|wooded valley|woodlands|treehouse|forest trail|nature walk|lush greenery',
  'Desert & Canyon':'oasis|mesa|badlands canyon|sand dunes|sandstorm|sahara|dusty canyon|red rocks|sand sea|scorching sand|rock arches|sand hills|barren sands',
  'Frozen Mountains':'winter|wintertime|blizzard|snowstorm|snowflakes|iceberg|icebergs|tundra|arctic|antarctica|skiing|ski slopes|snowboarding|wintry|snowdrifts|ice field|icy summit|frozen lake',
  'Swamps & Wetlands':'bayou|mangroves|mangrove|peat bog|muddy water|bogland|reed beds|marshland|cattails|lily pads|mudflats|floodplain|swampland',
  'Tropical Coast':'seaside|beaches|seashore|sea breeze|ocean|sandy island|tropical island|island paradise|palm trees|surfing|surf beach|vacation beach|sandbar|tide pools|seashells|beachfront|sandy shores',
  'Volcanic Badlands':'eruption|erupting|molten rock|volcanoes|lava lake|scorched earth|flames|hellscape|hell|ash fields|obsidian|crater lake of lava|fire and brimstone',
  'Bioluminescent Forest':'glowworms|glow in the dark forest|glowing woods|glowing trees|glowing mushrooms|fairy forest|enchanted woods|enchanted forest|glowing jungle|firefly forest|neon mushrooms|glow in the dark plants',
  'Celestial Dreamscape':'galaxy|galaxies|starlight|constellations|starry sky|among the stars|nebula|nebulae|moonlight|outer cosmos|dreamland|astral plane|otherworldly sky|celestial stars',
  RainboundCity:'metropolis|downtown|rainy streets|rain slick streets|city blocks|skyscrapers|apartment blocks|alleyways|bus stop|wet pavement|rainy town|urban streets|streetlights|rainy night',
  NeonRush:'cyber city|future city|futuristic metropolis|holograms|neon lights|nightclub|arcade|rave|electric city|laser lights|flying cars|high tech city|synth pop|cyber cityscape',
  ClockworkFoundry:'machine|machines|machinery|mechanics|mechanism|workshop|industrial|assembly line|steam engine|gearbox|gears|cogs|brass pipes|smokestacks|metalworks|robots',
  EndlessHallways:'maze|labyrinth|empty halls|endless doors|fluorescent lights|empty classroom|school hallway|office building|empty mall|abandoned office|liminal space|endless school hallway|maze of doors',
  GardenAfterRain:'greenhouse|botanical garden|flower garden|flower beds|wildflower garden|tulips|daisies|sunflowers|daffodils|vegetable patch|picnic garden|blooming flowers|herb garden',
  DrownedKingdom:'under the sea|under the ocean|under water|sea floor|seafloor|ocean floor|ocean depths|deep ocean|shipwreck|shipwrecks|scuba diving|coral reef|coral reefs|kelp forest|lost atlantis|sea palace|bottom of the sea',
  KingdomBeyondGate:'fairytale castle|fortress|drawbridge|battlements|royal palace|royalty|princess|king and queen|knight|kingdom gates|walled village|middle ages|royal court|storybook castle',
  SeaOfClouds:'sky kingdom|cloud city|floating town|floating island|islands in the sky|above the clouds|cloud tops|walking on clouds|sky bridges|airships|sky village|flying islands|cloud islands',
  HouseOfMemories:'family home|old home|grandmas house|grandma s house|grandparents house|old photographs|family photos|old bedroom|home movies|where i grew up|family memories|my old room',
  OrbitalFrontier:'spacecraft|rocket ship|space shuttle|astronauts|space colony|space base|lunar base|mission control|spaceport|space travel|in orbit|starship|satellite station',
  Stormlands:'storm|stormy|thunder|hurricane|gale|gales|squall|heavy winds|dark storm clouds|howling winds|thunderclouds|violent weather|electrical storm|thunder and lightning',
  OvergrownAfterworld:'post apocalyptic|post apocalypse|end of the world|ghost town|ruined streets|abandoned buildings|nature took over|wasteland|fallen civilization|derelict city|collapsed city|vines on buildings|zombie apocalypse',
  MidnightCarnival:'fairground|the fair|fairgrounds|funfair|theme park|roller coaster|rollercoaster|carousel|merry go round|big top|carnival rides|circus tent|cotton candy stand|bumper cars|county fair',
  GiantsBedroom:'toybox|toy box|dollhouse|toy soldiers|teddy bear|building blocks|toy train|oversized furniture|giant furniture|tiny in my room|giants bedroom|giant s bedroom|toy chest',
  CrystalDepths:'cavern|grotto|stalactites|stalagmites|gemstones|amethyst|geode|geodes|crystal mine|deep underground|underground tunnels|gem mine|crystal cave|gem caves',
  StorybookSweetlands:'sweets|sweet tooth|sugary treats|dessert|desserts|sugar|sugary|gumdrops|gummy bears|marshmallows|cupcakes|cookies|ice cream|chocolate river|candyfloss|cotton candy|sugarplum|candy land|bakery',
  RomanticHaven:'date night|valentine|valentines|candlelit dinner|rose petals|rose garden|sweethearts|love story|lovers|wedding|anniversary|romance|proposal by the canal',
  FestivalWonderland:'street party|party|fireworks|lanterns|lantern parade|street fair|confetti|fiesta|block party|celebrate|festivities|holiday lights|new years eve|new year s eve|dance party',
  AbstractMinimalistCanvas:'minimalism|minimal|simple world|black and white|grayscale|greyscale|line art|ink drawing|geometric shapes|abstract art|monochromatic|pencil sketch|paper geometry|world of shapes',
  AncientCivilizations:'ancient ruins|archaeology|archaeological dig|pharaoh|pharaohs|acropolis|colosseum|antiquity|ancient temples|ancient rome|ancient greece|hieroglyphs|sphinx|greek temple|roman forum|mayan temple',
  GothicNightmare:'horror|horror movie|ghosts|ghost stories|crypt|crypts|tombstones|spooky mansion|dark cathedral|gargoyles|haunted mansion|haunted house|vampires|graveyards|spooky castle',
  PrimevalWilderness:'dinosaurs|dino|dinos|t rex|triceratops|raptors|cretaceous|mesozoic|stone age|prehistoric jungle|ancient ferns|giant ferns|lost world of dinosaurs',
  AlienWilderness:'aliens|alien planet|ufos|alien jungle|foreign planet|alien life|unearthly plants|alien flora|distant planet|strange planet|alien landscape'
}

const moods:Record<string,string>={
  RainboundCity:'sad|upset|hurt|downhearted|down|heartbreak|sadness|unhappy|depressed|depression|lonely|loneliness|alone|heartbroken|heartache|melancholy|melancholic|blue|feeling down|down in the dumps|downcast|miserable|sorrow|sorrowful|grieving|grief|gloomy|tearful|crying|dejected|disappointed|discouraged|bummed out|feeling low|having a bad day',
  Stormlands:'mad|angry|agitated|hostile|temper|bad temper|anger|furious|fury|livid|enraged|rage|raging|irritated|irritable|frustrated|frustration|annoyed|annoying|aggravated|fed up|pissed|pissed off|seeing red|boiling mad|fuming|seething|outraged|resentful|grumpy|in a bad mood|lost my temper',
  MidnightCarnival:'fun|enjoyable|enjoyment|having fun|funny|play|playful|playfulness|amusing|amusement|entertaining|entertainment|silly|goofy|wacky|zany|hilarious|laugh|laughing|laughter|thrill|thrills|thrilling|adrenaline|have a blast|good time|bored|boring|boredom|make me laugh|cheer me up',
  FestivalWonderland:'joy|joyful|joyous|overjoyed|celebratory|festive|jolly|merry|cheerful|cheery|ecstatic|delighted|elated|jubilant|euphoric|upbeat|lively|in high spirits|over the moon|good vibes|feel good',
  NeonRush:'excited|exciting|excitement|energetic|energized|energised|energy|hyped|hype|pumped|pumped up|amped|amped up|hyper|fast paced|high energy|electric|exhilarating|buzzing|restless',
  EndlessHallways:'anxious|anxiety|nervous|uneasy|unsettling|unsettled|tense|tension|worried|worry|overwhelmed|stressed|stressful|claustrophobic|panic|panicked|disoriented|lost|trapped|on edge|scared|nightmare',
  GothicNightmare:'spooky|fright|disturbing|creepy|eerie|sinister|scary|terrifying|horrifying|frightening|fear|afraid|terrified|frightened|chilling|menacing|macabre|dread|dreadful|give me chills',
  RomanticHaven:'romantic|beloved|adore|in love|love|loving|affection|affectionate|tender|passionate|lovestruck|lovey dovey|butterflies in my stomach|falling in love',
  GardenAfterRain:'happy|nice|pretty|beautiful|pleasant|tired|sleepy|exhausted|burned out|burnt out|need a break|happiness|content|contented|calm|calming|calm down|peace|peaceful|peacefulness|quiet|tranquil|tranquility|tranquillity|serene|serenity|relaxed|chilled|relax|relaxing|relaxation|chill|chill out|mellow|soft|gentle|soothing|comforting|comfortable|cozy|cosy|hopeful|optimistic|safe|unwind|take it easy|at ease|recharge|restful',
  HouseOfMemories:'nostalgic|remembering home|my childhood|nostalgia|homesick|homesickness|sentimental|wistful|reminiscing|bittersweet|miss my family|miss home|good old days',
  'Celestial Dreamscape':'wonder|wonderstruck|awe|awestruck|ethereal|whimsical|dreamlike|weightless|enchanted|mystical|mysterious',
  KingdomBeyondGate:'adventure|explore|exploration|curious|curiosity|adventurous|heroic|brave|epic|quest|questing|courageous'
}

function compile(...groups:Record<string,string>[]){
  const terms=new Map<string,string>()
  let longest=1
  for(const group of groups)for(const [world,list] of Object.entries(group)){
    for(const term of list.split('|')){
      terms.set(term.trim(),world)
      longest=Math.max(longest,term.split(' ').length)
    }
  }
  return {terms,longest}
}

const dictionaries={places:compile(places,scenery,associations),moods:compile(moods),conditions:compile(conditions,qualities)}

export function exactConcept(text:string){
  const subject=text.replace(/^(?:please )?(?:(?:i am|i m|im|i feel|feeling|somewhere|someplace|something|a place that is|a world that is|a place|a world) )?(?:really |very |so |super |a |an |the )*/,'')
    .replace(/ (?:world|place|landscape|please)$/,'')
  for(const {terms} of Object.values(dictionaries)){
    const world=terms.get(text)??terms.get(subject)
    if(world)return world
  }
}

// Back off to a dictionary headword only if the player's actual spelling has no entry.
function headwords(word:string){
  const variants:string[]=[]
  if(word.endsWith('ies'))variants.push(word.slice(0,-3)+'y')
  if(word.endsWith('es'))variants.push(word.slice(0,-2))
  if(word.endsWith('s'))variants.push(word.slice(0,-1))
  const suffix=word.endsWith('ing')?'ing':word.endsWith('ed')?'ed':''
  if(suffix&&word.length>suffix.length+2){
    const stem=word.slice(0,-suffix.length)
    variants.push(stem,stem+'e')
    if(stem.at(-1)===stem.at(-2))variants.push(stem.slice(0,-1))
  }
  return variants
}

const broadNouns=new Set('world city town street village home room water field land river forest tree trees building house space rock sky plant flower sand ruins'.split(' '))

export function vocabularyMatch(text:string,kind:keyof typeof dictionaries){
  const {terms,longest}=dictionaries[kind]
  const words=text.match(/[a-z0-9]+/g)??[]
  const scores=new Map<string,number>(),seen=new Set<string>()
  let best='',bestScore=0
  for(let i=0;i<words.length;i++){
    for(let n=Math.min(longest,words.length-i);n>0;n--){
      let phrase=words.slice(i,i+n).join(' ')
      let world=terms.get(phrase)
      const exact=Boolean(world)
      if(!world&&n===1){
        for(const headword of headwords(phrase)){
          world=terms.get(headword)
          if(world){phrase=headword;break}
        }
      }
      if(!world)continue
      if(!seen.has(phrase)){
        seen.add(phrase)
        const score=(scores.get(world)??0)+(n>1?n+1:broadNouns.has(phrase)?.55:exact?1:.85)
        scores.set(world,score)
        if(score>bestScore){best=world;bestScore=score}
      }
      i+=n-1
      break
    }
  }
  return {world:best,score:bestScore}
}

export function requestedWords(input:string){
  const normalized=input.toLowerCase().replace(/[’']/g,"'").replace(/[-_]/g,' ').replace(/\bover the moon\b/g,'overjoyed')
  // In “I'm sad but take me to a beach”, the destination describes the dream.
  const clauses=normalized.replace(/\banything but\b/g,'except').split(/\b(?:but|instead|just|rather|and full of|and filled with)\b|[,;.!?]/)
  const positive=clauses.map(s=>s.replace(/\bnot only\b/g,'').replace(/\b(?:don't want|dont want|do not want|anything but|without|avoid|except|no|not|never)\b.*$/,''))
  const text=positive.join(' ').replace(/'/g,' ').replace(/\s+/g,' ').trim()
  if(Object.values(dictionaries).some(({terms})=>terms.has(text)))return text
  const requests=text.split(/\b(?:take me to|send me to|give me|i want|i would like|i d like|make it)\b/)
  return requests.at(-1)?.trim()||text
}
