import manifest from '../assets/density.json' with {type:'json'}
import {type World,type Prop,CHUNK,STEP,N} from './world.ts'
import {noise,random,hash,clamp} from './noise.ts'

export type DensityAsset=typeof manifest[number]
export type Dressing=Prop & {asset:DensityAsset,y:number,tiltX:number,tiltZ:number,radius:number}
const layers=['terrain_support','geology','canopy_or_plant_structure','composition_support','debris_or_wood','ground_cover']
// Typical companions in a populated habitat cell: ledges, talus, canopy,
// compositions, deadwood and understory. Patch noise leaves open clearings.
const profiles:Record<string,number[]>={
  lf:[1,3,4,0,3,10],dc:[3,5,3,0,0,5],fm:[3,6,2,3,0,5],
  sw:[1,2,4,1,4,12],tc:[2,4,4,0,3,9],vb:[3,7,2,0,2,5],
  bf:[2,3,4,2,0,11],'':[2,4,3,2,0,7]
}
const byWorld=new WeakMap<World,DensityAsset[][]>()
export function densityPools(w:World){
  let pools=byWorld.get(w)
  if(pools)return pools
  const candidates=manifest.filter(a=>a.biome===w.theme?.name)
  pools=layers.map((layer,k)=>candidates.filter(a=>a.layer===layer).sort((a,b)=>
    random(w.key,hash(a.id),k)-random(w.key,hash(b.id),k)))
  byWorld.set(w,pools);return pools
}

// Match the existing volcanic terrain material's warped fracture coordinates.
export function hotGround(w:World,x:number,z:number){
  if(w.theme?.prefix!=='vb')return false
  const h=w.ground(x,z),a=x+h*.31,b=z-h*.14
  const warp=(v:number)=>1.1*Math.abs(v*.13-Math.floor(v*.13)-.5)
  const X=a+warp(b),Z=b+warp(a)
  return .5+.5*Math.sin(x*.073+z*.052)*Math.cos(z*.09)>.54&&Math.min(Math.abs(Math.sin(X*.24+Z*.12)),Math.abs(Math.sin(-X*.13+Z*.20)))<.12
}

// Nearest water sample carries both distance and the local lake or river level.
const nearWater=new WeakMap<World,Int32Array>()
function nearest(w:World){
  const cached=nearWater.get(w);if(cached)return cached
  const map=new Int32Array(N*N).fill(-1)
  for(let i=0;i<map.length;i++)if(w.water[i])map[i]=i
  for(const step of [1,-1])for(let k=0;k<map.length;k++){
    const i=step===1?k:map.length-1-k,x=i%N,z=Math.floor(i/N)
    if(w.water[i])continue
    let best=map[i]<0?Infinity:(map[i]%N-x)**2+(Math.floor(map[i]/N)-z)**2
    for(const offset of [1,N,N-1,N+1]){
      const j=i-step*offset
      if(j<0||j>=map.length||Math.abs(j%N-x)>1||map[j]<0)continue
      const q=map[j],d=(q%N-x)**2+(Math.floor(q/N)-z)**2
      if(d<best){map[i]=q;best=d}
    }
  }
  nearWater.set(w,map);return map
}
const waterRules=new Map(manifest.map(a=>{
  const text=a.water.toLowerCase().replace(/[–—]/g,'-')
  const distance=text.match(/(\d+)-(\d+) m(?: from water| inland| along|;| from shore)/)
  const level=text.match(/(-[\d.]+)(?: to |-)([+\d.]+) m (relative to|above) water/)
  return [a,{distance:distance&&[+distance[1],+distance[2]],level:level&&[+level[1],+level[2]],
    shore:/bank|shore|waterline|margin|water edge|snowmelt/.test(text)&&
      !/no water or shore constraint|dry bank or damp soil|moist_ground_or_shore/.test(text),
    moist:/moist soil|moist_ground|wet ground/.test(text),
    shallow:/shallow|submerg|below waterline|slightly wet/.test(text),
    connector:/both connectors|connection sockets|crossing|boardwalk/i.test(text+' '+a.id)}]
}))
function habitat(a:DensityAsset,wet:number,depth:number,bank:number,above:number,moist:number){
  if(a.snap==='authored_hang_anchor')return false
  if(a.snap==='water_surface')return wet!==0&&depth<.9
  const rule=waterRules.get(a)!
  if(a.depth&&(depth<a.depth[0]||depth>a.depth[1]))return false
  if(wet&&!a.depth&&(!rule.shallow||depth>.55))return false
  if(rule.distance&&(bank<rule.distance[0]||bank>rule.distance[1]))return false
  if(rule.level&&(above<rule.level[0]||above>rule.level[1]))return false
  if(!rule.distance&&rule.shore&&bank>8)return false
  return !rule.moist||moist>=.37
}

export function densityTile(w:World,cx:number,cz:number,existing:Prop[]):Dressing[]{
  if(!w.theme)return []
  const prefix=w.theme.prefix,counts=profiles[prefix],pools=densityPools(w),water=nearest(w)
  const span=CHUNK*STEP,startX=cx*span,startZ=cz*span,cell=14
  const result:Dressing[]=[],landmarks=[w.spawn,w.door,w.bell,w.destination]
  const sites:{a:number,b:number,x:number,z:number,verge:boolean}[]=[]
  for(let b=Math.floor((startZ-12)/cell);b<=Math.floor((startZ+span+12)/cell);b++)
    for(let a=Math.floor((startX-12)/cell);a<=Math.floor((startX+span+12)/cell);a++){
      sites.push({a,b,x:(a+.22+.56*random(w.key+741,a,b,1))*cell,
        z:(b+.22+.56*random(w.key+741,a,b,2))*cell,verge:false})
    }
  const len=Math.hypot(w.door.x-w.spawn.x,w.door.z-w.spawn.z)||1
  const ux=(w.door.x-w.spawn.x)/len,uz=(w.door.z-w.spawn.z)/len
  for(let k=0;k<16;k++){
    const along=1+Math.floor(k/2)*5.2,side=(k%2?1:-1)*(5.2+3.4*random(w.key,k,711))
    const x=w.spawn.x+ux*along-uz*side,z=w.spawn.z+uz*along+ux*side
    if(x>=startX-12&&z>=startZ-12&&x<=startX+span+12&&z<=startZ+span+12)
      sites.unshift({a:k,b:-719,x,z,verge:true})
  }
  const ruins=new Set(w.theme.ruins.split(' ').map(id=>prefix?prefix+'_'+id:id))
  const canopies=new Set(w.theme.canopy.split(' ').map(id=>prefix?prefix+'_'+id:id))
  for(const {a,b,x:ax,z:az,verge} of sites){
    const r=(n:number)=>random(w.key+741,a,b,n)
    const patch=noise(w.key+230,ax/36,az/36),slope=w.slope[w.index(ax,az)]
    const downhill=Math.atan2(w.ground(ax,az-2)-w.ground(ax,az+2),w.ground(ax-2,az)-w.ground(ax+2,az))
    const exposure=w.geology.rockiness*.20+Math.min(.38,slope*.44)
    const stone=r(10)<(verge?.50:.20)+exposure+(prefix==='fm'||prefix==='vb'||prefix==='dc'?.27:0)
    const grove=verge||patch>-.45&&r(11)<.68+patch*.58-(w.geology.meadow?.24:0)
    // Find the wet edge once per habitat cell. Along-bank colonies keep
    // shoreline specialists from competing with inland species everywhere.
    const qi=water[w.index(ax,az)],wx=qi%N*STEP,wz=Math.floor(qi/N)*STEP
    const dist=Math.hypot(ax-wx,az-wz)
    const shore=qi>=0&&dist>1&&dist<12&&!w.water[w.index(ax,az)]
    let bankX=ax,bankZ=az
    if(shore){
      let wet=0,dry=1
      for(let n=0;n<5;n++){
        const u=(wet+dry)*.5
        if(w.water[w.index(wx+(ax-wx)*u,wz+(az-wz)*u)])wet=u;else dry=u
      }
      bankX=wx+(ax-wx)*dry;bankZ=wz+(az-wz)*dry
    }
    if(!stone&&!grove&&!shore)continue
    for(let pass=0;pass<layers.length;pass++){
      const rock=pass<2,canopy=pass===2,cover=pass===5,pool=pools[pass]
      if(!pool.length||(!shore&&(rock?!stone:!grove))||pass===3&&(verge||r(18)>.54))continue
      const count=pass===3?Math.min(1,counts[pass]):Math.ceil(counts[pass]*(.55+.45*r(20+pass)))
      for(let k=0;k<count;k++){
        const f=(n:number)=>r(100+pass*400+k*19+n)
        // Ledges share a contour. Rockfall spreads down its face; seedlings,
        // fallen branches and broad understory patches share the grove center.
        const offset=pass===0?k*3.4:pass===1?2.5+f(0)*5:canopy?1+k*1.9:1+f(0)*8
        const bearing=pass===0?downhill+Math.PI*.5*(k%2?1:-1):
          rock?downhill+(f(1)-.5)*2.4:f(1)*Math.PI*2
        let x=ax+Math.cos(bearing)*offset,z=az+Math.sin(bearing)*offset
        const bankSite=shore&&(k%2===0||cover)
        if(bankSite){
          const nx=(ax-wx)/dist,nz=(az-wz)/dist
          const inland=(f(6)*4-.7),along=(f(7)-.5)*9
          x=bankX+nx*inland-nz*along;z=bankZ+nz*inland+nx*along
        }
        if(pass===3){
          // One composition in the interior of its global cell also separates
          // structures on opposite sides of a streaming boundary.
          x=(a+.45+f(0)*.1)*cell;z=(b+.45+f(1)*.1)*cell
        }
        if(Math.floor(x/span)!==cx||Math.floor(z/span)!==cz)continue
        const idx=w.index(x,z),q=water[idx],ground=w.ground(x,z),wet=w.water[idx]
        if(wet===3||w.pathDistance(x,z)<2||(!rock&&hotGround(w,x,z)))continue
        const depth=wet?Math.max(0,w.surface[idx]-ground):0
        if(depth>1.05)continue
        const bank=q<0?Infinity:Math.max(0,Math.hypot(x-q%N*STEP,z-Math.floor(q/N)*STEP)-STEP*.5)
        const above=q<0?Infinity:ground-w.surface[q],grade=Math.atan(w.slope[idx])*180/Math.PI
        const first=Math.floor((cover&&k%3!==0?r(90+Math.floor(k/3)):f(2))*pool.length)
        const anchor=k===0&&(canopy||rock)&&!bankSite
        for(let retry=0;retry<pool.length;retry++){
          const asset=pool[(first+retry)%pool.length]
          if(bankSite&&retry<pool.length/2){const rule=waterRules.get(asset)!;if(!rule.shore&&!rule.distance&&!rule.level&&!asset.depth?.[1]&&asset.snap!=='water_surface')continue}
          if(anchor&&retry<pool.length/2&&asset.height<(canopy?2.8:1.1))continue
          if(grade>asset.slope||!habitat(asset,wet,depth,bank,above,w.moisture[idx]))continue
          if(canopy&&prefix==='fm'&&ground>95)continue
          const variation=anchor?.58+.42*f(3):f(3)
          const scale=asset.scale[0]+variation*(asset.scale[1]-asset.scale[0])
          const radius=Math.max(asset.width,asset.length)*scale*.5
          if(w.pathDistance(x,z)<1.8+radius||landmarks.some(p=>Math.hypot(x-p.x,z-p.z)<3+radius))continue
          const probes=[[x+radius*.76,z],[x-radius*.76,z],[x,z+radius*.76],[x,z-radius*.76]]
          if(probes.some(([X,Z])=>w.water[w.index(X,Z)]===3||(!wet&&w.water[w.index(X,Z)]&&!waterRules.get(asset)!.shallow&&!asset.depth?.[1])||(!rock&&hotGround(w,X,Z))))continue
          const dx=(w.ground(x+1,z)-w.ground(x-1,z))*.5,dz=(w.ground(x,z+1)-w.ground(x,z-1))*.5
          const angle=rock?Math.atan2(-dz,dx)+Math.PI*.5+(asset.length>asset.width?Math.PI*.5:0)+(f(4)-.5)*.52:f(4)*Math.PI*2
          if(waterRules.get(asset)!.connector){
            const yaw=angle+(asset.length>asset.width?Math.PI*.5:0),X=Math.cos(yaw)*radius,Z=-Math.sin(yaw)*radius
            if([1,-1].some(sign=>w.water[w.index(x+X*sign,z+Z*sign)]||Math.abs(w.ground(x+X*sign,z+Z*sign)-ground)>.20))continue
          }
          // Understory may sit under a crown or against a rock, while trunks
          // and built structures require separate footprints.
                    if(existing.some(p=>{
            const clearance=ruins.has(p.kind)?3.5*p.scale:canopies.has(p.kind)?(canopy?1.25:.32):.38
            return Math.hypot(p.x-x,p.z-z)<radius*(cover?.18:.38)+clearance
          }))continue
          if(result.some(p=>{
            const bothCanopy=canopy&&p.asset.layer===layers[2]
            const same=p.asset.layer===asset.layer
            const separation=bothCanopy?.45:pass===3||p.asset.layer===layers[3]?.74:same?.40:.23
            return Math.hypot(p.x-x,p.z-z)<(radius+p.radius)*separation
          }))continue
          const air=asset.snap==='ground_origin_preserve_air_offsets',floating=asset.snap==='water_surface'
          const flat=asset.height<Math.max(asset.width,asset.length)*.3
          const tilt=air||floating||canopy?0:flat?.96:rock?.62:.32
          const embed=rock&&!air?Math.min(asset.height*scale*.24,.06+Math.hypot(dx,dz)*radius*.26):0
          const y=floating?w.sample(w.surface,x,z)+.012:ground-embed
          result.push({kind:asset.id,x,z,y,angle,scale,asset,radius,
            tiltX:clamp(-Math.atan(dz)*tilt,-.65,.65),tiltZ:clamp(Math.atan(dx)*tilt,-.65,.65)})
          break
        }
      }
    }
  }
  return result
}
