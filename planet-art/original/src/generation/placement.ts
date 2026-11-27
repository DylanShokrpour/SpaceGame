import {type World, type Prop, CHUNK, STEP} from './world.ts'
import {ids} from './biomes.ts'
import {noise,random} from './noise.ts'
import catalog from '../assets/catalog.json' with {type:'json'}
const metadata:Record<string,{maxSlope:unknown}>=catalog
function fitsSlope(id:string,slope:number){
  const limit=metadata[id]?.maxSlope
  return typeof limit!=='number'||slope<=Math.tan(limit*Math.PI/180)
}
export function themedProps(w:World,cx:number,cz:number):Prop[]{
  const t=w.theme!, result:Prop[]=[],n=7, span=CHUNK*STEP
  for(let b=0;b<n;b++)for(let a=0;a<n;a++){
    const gx=cx*n+a,gz=cz*n+b,r=(k:number)=>random(w.key,gx,gz,k)
    const x=(gx+.12+.76*r(0))*span/n,z=(gz+.12+.76*r(1))*span/n
    const i=w.index(x,z),slope=w.slope[i],h=w.height[i],depth=w.surface[i]-h
    const patch=noise(w.key+23,x/61,z/61)
    // Soil collects on protected benches immediately below a taller face.
    const shelf=slope<.50&&!w.water[i]&&[[12,0],[-12,0],[0,12],[0,-12]].some(([dx,dz])=>w.ground(x+dx,z+dz)>h+9)
    const density=t.density*(.72+patch*1.15+(shelf?.46:0))
    if(r(2)>density||[w.spawn,w.door,w.bell,w.destination].some(p=>Math.hypot(x-p.x,z-p.z)<5.3))continue
    const route=w.pathDistance(x,z),p=r(3)
    if(route<2.3)continue
    const wet=w.water[i]!==0,shore=h<w.sea+5||w.moisture[i]>.83
    let list=t.groundcover
    if(wet){if(depth>2.4||r(4)>.36||!t.shallows)continue;list=t.shallows}
    else if(slope>.78){if(slope>1.55||p>.37)continue;list=t.geology}
    else if(p<.026&&route>8&&slope<.25)list=t.ruins
    else if(shore&&p<.3)list=t.banks
    else if(p<(w.geology.meadow?.14:.43+patch*.25+(shelf?.18:0))&&route>4.3&&slope<.52)list=t.canopy
    else if(!w.geology.meadow&&p<.58)list=t.geology
    const pool=ids(t,list),kind=pool[Math.floor(r(5)*pool.length)]
    if(!kind||!fitsSlope(kind,slope))continue
    const scale=(list===t.ruins?.8:1)*(list===t.canopy?.69+r(6)*.82:.74+r(6)*.57)
    result.push({x,z,kind,scale,angle:r(7)*Math.PI*2})
  }
  // Frame the trail with the same exported plants and stone families used
  // across the island. Reserve the central strip for the player.
  const dx=w.door.x-w.spawn.x,dz=w.door.z-w.spawn.z,length=Math.hypot(dx,dz)||1
  const fx=dx/length,fz=dz/length
  const canopy=ids(t,t.canopy),small=ids(t,t.groundcover),stones=ids(t,t.geology)
  const groups=[canopy,small,stones]
  for(let k=0;k<24;k++){
    const rand=(c:number)=>random(w.key,k,901,c)
    const side=k%2===0?-1:1,along=6+Math.floor(k/2)*2.15+rand(1)*2
    const lane=k%6<2?6.8+rand(2)*2:3.7+rand(2)*5
    const x=w.spawn.x+fx*along-fz*side*lane,z=w.spawn.z+fz*along+fx*side*lane
    if(Math.floor(x/span)!==cx||Math.floor(z/span)!==cz)continue
    const i=w.index(x,z)
    if(w.water[i]||w.slope[i]>.65||Math.hypot(x-w.bell.x,z-w.bell.z)<2.6)continue
    const family=k%6<2?0:k%6<5?1:2,pool=groups[family],kind=pool[Math.floor(rand(3)*pool.length)]
    if(!fitsSlope(kind,w.slope[i]))continue
    const clearance=family===0?3:1.3
    for(let j=result.length-1;j>=0;j--)if(Math.hypot(result[j].x-x,result[j].z-z)<clearance)result.splice(j,1)
    result.push({x,z,kind,scale:(family===0?1.2:1)*(.9+rand(4)*.24),angle:rand(5)*Math.PI*2})
  }
  return result
}

