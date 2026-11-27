import {noise,smooth} from './noise.ts'

export function reliefProfile(text:string,prefix?:string){
  const meadow=/meadow|prairie|smooth plains|(?:smooth|peaceful|rolling)(?: peaceful)? hills/i.test(text)
  const rugged=/jagged|harsh|rugged|broken peaks|towering|fractured|cliffs?/i.test(text)
  const strength:Record<string,number>={fm:1.15,dc:.95,vb:1.1,lf:.64,bf:.57,sw:.12,tc:.38,'':.73}
  return {meadow,rockiness:meadow?.13:(strength[prefix??'lf']??.7)*(rugged?1.32:1)}
}

// Strike follows the mountain belt. Bent faults cut benches across its flanks,
// while intersecting narrow ridges break the skyline into individual summits.
export function geologicalHeight(key:number,x:number,z:number,h:number,range:number,shore:number,
  warp:number,angle:number,profile:ReturnType<typeof reliefProfile>,prefix?:string){
  if(profile.meadow)return h-(h-10)*.74*smooth(5,15,h)
  const strike=x*Math.cos(angle)+z*Math.sin(angle),along=z*Math.cos(angle)-x*Math.sin(angle)
  const bend=noise(key+61,strike/82,along/105)
  const fold=strike+warp*54+bend*12
  const crest=1-Math.abs(noise(key+63,fold/62,along/116))
  const spur=1-Math.abs(noise(key+64,(fold+along*.45)/35,along/63))
  // Tilted bedding planes cross the original relief. Different fault blocks
  // expose different beds, leaving broad caps above narrow escarpments.
  const block=noise(key+68,(fold+along*.19)/66,along/91)
  const joint=noise(key+69,(fold-along*.27)/29,along/54)
  const fault=smooth(-.10,.09,block+.16*joint)
  const datum=9*bend+along*.028+7*joint
  const thickness=22+6*bend
  const level=(h-datum)/thickness
  const fraction=level-Math.floor(level)
  const bench=thickness*(smooth(.34,.58,fraction)-fraction)
  const cleft=(1-smooth(.0,.19,Math.abs(joint)))*smooth(.02,.42,block)
  const belt=smooth(.08,.73,range)*(1-shore)
  const peaks=18*crest**4+11*spur**4+bench+37*fault-21*cleft
  if(prefix==='dc'){
    const wall=Math.abs(fold-58*Math.sin(along/103))
    const terraces=44*smooth(25,36,wall)+16*smooth(47,56,wall)
    const floor=16+along*.035+4*bend
    const upland=smooth(22,68,wall)
    const canyon=floor+profile.rockiness*terraces+upland*(Math.max(0,h-18)*.61+range*peaks*.89)
    return canyon*(1-shore)+h*shore
  }
  return h+profile.rockiness*belt*(peaks-9)
}
