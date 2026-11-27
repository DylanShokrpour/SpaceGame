import {clamp,hash,noise,random,smooth} from './noise.ts'
import {drain} from './drainage.ts'
import {type Theme} from './biomes.ts'
import {themedProps} from './placement.ts'
import {geologicalHeight,reliefProfile} from './geology.ts'
export const STEP=3, N=321, SIZE=(N-1)*STEP, CHUNK=16
export const biomeNames=['Grassland','Forest','Dry plains','Wetlands','Coast','Rocky highlands','Mountain']
export type Spot={x:number,z:number}
export type Prop=Spot & {kind:string,scale:number,angle:number}
export class World {
  seed:string; key:number; sea:number
  height=new Float32Array(N*N); surface=new Float32Array(N*N)
  moisture=new Float32Array(N*N); temperature=new Float32Array(N*N)
  water=new Uint8Array(N*N); slope=new Float32Array(N*N)
  drainage:ReturnType<typeof drain>; upstream=new Int32Array(N*N).fill(-1)
  spawn:Spot; door:Spot; bell:Spot; destination:Spot
  rules:{hue:number,islands:boolean,period:number,moon:number}
  theme?:Theme
  geology:ReturnType<typeof reliefProfile>
  district?:Spot
  constructor(seed:string,sea=0,theme?:Theme,arrivalRadius=0,variation=seed){
    this.theme=theme
    this.geology=reliefProfile(seed,theme?.prefix)
    this.seed=seed;this.key=hash(variation);this.sea=sea
    const r=(i:number)=>random(this.key,i,0)
    const angle=r(2)*Math.PI, cs=Math.cos(angle),sn=Math.sin(angle)
    this.rules={hue:r(1),islands:r(3)>.28,period:65+55*r(4),moon:r(5)}
    const rain=new Float32Array(N*N)
    for(let z=0;z<N;z++)for(let x=0;x<N;x++){
      const i=z*N+x, X=x*STEP-SIZE/2,Z=z*STEP-SIZE/2
      const f=(k:number,a:number,b:number)=>noise(this.key+k,a+2.37,b+6.17)
      const warp=f(1,X/210,Z/210),base=f(2,X/300,Z/300)
      const u=(X*cs+Z*sn)/220+warp*.68,v=(-X*sn+Z*cs)/350
      const range=smooth(.95,.12,Math.abs(u-.62*Math.sin(v*3+.8)))
      const ridge=1-Math.abs(f(3,u*2.7,v*2.6))
      const hills=f(4,X/94,Z/94)*10+f(5,X/33,Z/33)*2
      const shelf=smooth(.19,.28,f(7,X/177,Z/177))
      const valley=1-smooth(.02,.25,Math.abs(f(11,X/240,Z/240)))
      const shore=smooth(.62,1.02,Math.hypot(X/465,Z/490)+base*.24)
      const h=17+base*16+hills*(.38+.62*smooth(-.4,.4,base))+shelf*16+
        range*(23+ridge*ridge*62+f(8,X/25,Z/25)*4)-valley*12-shore*78
      let shaped=h
      if(theme){
        const relief=theme.relief*(/towering|high mountains|large peaks|steep|dramatic elevation/i.test(seed)?1.32:1)
        shaped=12+(h-12)*relief
        if(theme.prefix==='dc')shaped+=shelf*9
        if(theme.prefix==='vb'){
          const cone=Math.hypot(X-90*cs,Z-90*sn)/150
          shaped+=Math.max(0,1-cone)*67-26*(1-smooth(.05,.24,cone))
        }
        if(theme.prefix==='sw')shaped=shaped*.48-3.5+warp*2
        if(theme.prefix==='tc')shaped=shaped*.78-3
      }
      this.height[i]=geologicalHeight(this.key,X,Z,shaped,range,shore,warp,angle,this.geology,theme?.prefix)
      rain[i]=.25+smooth(-.6,.55,f(10,X/200,Z/200))*.95
      rain[i]*=theme?.rain??1
      this.moisture[i]=clamp(rain[i]*.75+base*.12)
      this.temperature[i]=clamp(.68+f(14,X/250,Z/250)*.23-h*.004+(r(7)-.5)*.15)
    }
    if(arrivalRadius){
      // Find a broad lowland site. Grade its streets to the surrounding
      // land before carving streams so the town does not dam a valley.
      let best=Infinity
      for(let z=85;z<N-85;z+=9)for(let x=85;x<N-85;x+=9){
        const h=this.height[z*N+x]
        if(h<sea+6)continue
        let error=0
        for(let b=-24;b<=24;b+=8)for(let a=-24;a<=24;a+=8)
          error+=Math.abs(this.height[(z+b)*N+x+a]-h)
        if(error<best){best=error;this.district={x:x*STEP,z:z*STEP}}
      }
      if(this.district){
        const {x,z}=this.district,h=this.height[this.index(x,z)]
        const sx=Math.max(-.055,Math.min(.055,(this.height[this.index(x+60,z)]-this.height[this.index(x-60,z)])/120))
        const sz=Math.max(-.055,Math.min(.055,(this.height[this.index(x,z+60)]-this.height[this.index(x,z-60)])/120))
        for(let j=0;j<N;j++)for(let i=0;i<N;i++){
          const dx=i*STEP-x,dz=j*STEP-z,d=Math.max(Math.abs(dx),Math.abs(dz))
          if(d>arrivalRadius+48)continue
          const weight=1-smooth(arrivalRadius,arrivalRadius+48,d)
          this.height[j*N+i]+=(h+dx*sx+dz*sz-this.height[j*N+i])*weight
        }
      }
    }
    this.drainage=drain(this.height,rain,N,sea)
    this.carve()
    for(let z=0;z<N;z++)for(let x=0;x<N;x++){
      const i=z*N+x
      this.slope[i]=Math.hypot(this.height[z*N+Math.min(N-1,x+1)]-this.height[z*N+Math.max(0,x-1)],this.height[Math.min(N-1,z+1)*N+x]-this.height[Math.max(0,z-1)*N+x])/(2*STEP)
    }
    this.spawn=this.safeSpot(SIZE*.5,SIZE*.53,28)
    if(theme?.prefix==='tc'||theme?.prefix==='sw'){
      let best=Infinity
      for(let i=0;i<N*N;i+=3){
        const h=this.height[i],x=(i%N)*STEP,z=Math.floor(i/N)*STEP
        if(this.water[i]||this.slope[i]>.23||h<sea+2)continue
        const cost=Math.abs(h-sea-3)*9+Math.hypot(x-SIZE*.5,z-SIZE*.5)*.03
        if(cost<best){best=cost;this.spawn={x,z}}
      }
      this.spawn=this.safeSpot(this.spawn.x,this.spawn.z,3)
    }
    this.door=this.safeSpot(this.spawn.x+7,this.spawn.z-15,4,[this.spawn])
    if(theme){
      // Choose a walkable sightline: the entrance, its two planted edges and
      // the gate should share a grade. Search the actual carved surface.
      const origin=this.spawn
      let best=-Infinity
      for(const radius of [84,192]){
        if(Number.isFinite(best))break
        for(let dz=-radius;dz<=radius;dz+=12)for(let dx=-radius;dx<=radius;dx+=12){
          if(radius>84&&Math.max(Math.abs(dx),Math.abs(dz))<=84)continue
          const x=origin.x+dx,z=origin.z+dz
          if(x<36||z<36||x>SIZE-36||z>SIZE-36)continue
          for(let direction=0;direction<12;direction++){
            const angle=direction*Math.PI/6+r(12)*.35,fx=Math.cos(angle),fz=Math.sin(angle),base=this.ground(x,z)
            let score=20-Math.hypot(dx,dz)*.018
            for(const d of [0,1.5,3,4.5,6,7.5,9,10.5,12,13.5,15,16.5,18,19.5,21,22.5,24,34,48]){
              const X=x+fx*d,Z=z+fz*d,k=this.index(X,Z),rise=this.height[k]-base
              if(this.water[k]&&d<25||this.slope[k]>.46&&d<25||this.height[k]<sea+1.4&&d<25){score=-Infinity;break}
              score-=Math.max(0,Math.abs(rise)-d*.095)*.8
              if(d===9||d===18)for(const side of [-7,7]){
                const q=this.index(X-fz*side,Z+fx*side)
                score-=this.slope[q]+(this.water[q]?2:0)
              }
            }
            if(!Number.isFinite(score))continue
            if(theme.prefix==='tc'||theme.prefix==='sw'){
              let nearest=64
              for(const side of [-1,1])for(let d=9;d<=54;d+=9){
                const water=this.water[this.index(x+fx*20-fz*d*side,z+fz*20+fx*d*side)]
                if(theme.prefix==='tc'?water===1:water!==0)nearest=Math.min(nearest,d)
              }
              score-=nearest*.22
            }
            if(theme.prefix==='fm'||theme.prefix==='dc'){
              let skyline=0
              for(const dist of [72,110,160,210])for(const offset of [-.35,0,.35]){
                const height=this.ground(x+(fx-fz*offset)*dist,z+(fz+fx*offset)*dist)
                skyline=Math.max(skyline,(height-base)/dist)
              }
              score+=Math.min(.75,skyline)*(theme.prefix==='fm'?30:13)
            }
            if(score>best){best=score;this.spawn={x,z};this.door={x:x+fx*24,z:z+fz*24}}
          }
        }
      }
    }
    this.bell=this.safeSpot(this.spawn.x-6,this.spawn.z-8,4,[this.spawn,this.door])
    if(Math.hypot(this.door.x-this.bell.x,this.door.z-this.bell.z)<5)
      this.bell=this.safeSpot(this.spawn.x-14,this.spawn.z+9,5)
    this.destination=this.safeSpot(SIZE*(.19+.55*r(8)),SIZE*.26,22)
  }
  private carve(){
    const {level,parent,flow}=this.drainage, base=this.height.slice()
    for(let i=0;i<base.length;i++){
      this.surface[i]=base[i]-.35
      if(level[i]>base[i]+.015){
        this.surface[i]=level[i];this.water[i]=level[i]===this.sea?1:2
      }
    }
    for(let i=0;i<base.length;i++){
      const j=parent[i]
      if(j<0||flow[i]<70||level[i]<=this.sea)continue
      const prev=this.upstream[j]
      if(prev<0||flow[prev]<flow[i])this.upstream[j]=i
      const x=i%N,z=Math.floor(i/N),dx=j%N-x,dz=Math.floor(j/N)-z
      const radius=Math.min(3.6,.92+Math.sqrt(flow[i]/190)*.33)
      const reach=Math.ceil(radius+1)
      for(let b=Math.max(0,z-reach);b<=Math.min(N-1,z+reach);b++)for(let a=Math.max(0,x-reach);a<=Math.min(N-1,x+reach);a++){
        const t=clamp(((a-x)*dx+(b-z)*dz)/(dx*dx+dz*dz))
        const dist=Math.hypot(a-x-t*dx,b-z-t*dz),k=b*N+a
        if(dist>=radius)continue
        const w=1-smooth(.18,1,dist/radius),line=level[i]+(level[j]-level[i])*t
        this.height[k]=Math.min(this.height[k],base[k]+(Math.max(-2.6,Math.min(0,line-base[k])))*w-w*(.85+radius*.34))
        if(this.water[k]===1||this.water[k]===2)continue
        if(line-.26>this.height[k]&&dist<radius*.86){
          this.surface[k]=this.water[k]?Math.min(this.surface[k],line-.26):line-.26
          this.water[k]=3
        }
        this.moisture[k]=Math.max(this.moisture[k],.72+w*.26)
      }
    }
    // A carved sill can sit below the spill plane of its own depression.
    // Carry that plane through the connected bed, stopping at the outlet grade.
    const flooded:number[]=[]
    for(let i=0;i<base.length;i++)if(this.water[i]===1||this.water[i]===2)flooded.push(i)
    for(let k=0;k<flooded.length;k++){
      const i=flooded[k],h=this.surface[i]
      for(const j of [i-N,i-1,i+1,i+N]){
        if(j<0||j>=base.length||Math.abs(i%N-j%N)>1||this.water[j]===1||this.water[j]===2)continue
        if(level[j]!==h||this.height[j]>=h)continue
        this.water[j]=this.water[i];this.surface[j]=h;flooded.push(j)
      }
    }
    // Protect dry basin rims from neighboring channel carving. A shoreline
    // can then intersect the actual terrain at the horizontal spill elevation.
    for(const i of flooded){
      const x=i%N,z=Math.floor(i/N)
      for(let b=Math.max(0,z-1);b<=Math.min(N-1,z+1);b++)
        for(let a=Math.max(0,x-1);a<=Math.min(N-1,x+1);a++){
          const j=b*N+a
          if(!this.water[j])this.height[j]=Math.max(this.height[j],this.surface[i])
        }
    }
    // Backwater at a mouth reaches upstream until the original grade rises
    // above the pool. Process each parent chain from its outlet only once.
    const settled=new Uint8Array(base.length)
    for(let i=0;i<base.length;i++){
      if(this.water[i]!==3||flow[i]<70||settled[i])continue
      const chain:number[]=[]
      let j=i
      while(j>=0&&this.water[j]===3&&!settled[j]){
        chain.push(j);settled[j]=1;j=parent[j]
      }
      while(chain.length){
        const k=chain.pop()!,out=parent[k]
        if(out>=0&&this.water[out])this.surface[k]=Math.max(this.surface[k],this.surface[out])
      }
    }
    for(let i=0;i<base.length;i++)if(!this.water[i])this.surface[i]=this.height[i]-.4
  }
  index(x:number,z:number){return Math.round(clamp(z/STEP,0,N-1))*N+Math.round(clamp(x/STEP,0,N-1))}
  riverDiagonal(i:number){
    // Keep diagonal drainage links on a terrain edge, including one-cell headwaters.
    const j=i+N+1,{parent,flow}=this.drainage
    return (parent[i]===j&&flow[i]>=70&&this.water[i]===3)||
      (parent[j]===i&&flow[j]>=70&&this.water[j]===3)
  }
  sample(field:Float32Array,x:number,z:number){
    const a=clamp(x/STEP,0,N-1),b=clamp(z/STEP,0,N-1),ix=Math.min(N-2,Math.floor(a)),iz=Math.min(N-2,Math.floor(b))
    const i=iz*N+ix,u=a-ix,v=b-iz
    if(this.riverDiagonal(i))return u<v?
      field[i]+u*(field[i+N+1]-field[i+N])+v*(field[i+N]-field[i]):
      field[i]+u*(field[i+1]-field[i])+v*(field[i+N+1]-field[i+1])
    return u+v<=1?field[i]+u*(field[i+1]-field[i])+v*(field[i+N]-field[i]):
      field[i+N+1]+(1-u)*(field[i+N]-field[i+N+1])+(1-v)*(field[i+1]-field[i+N+1])
  }
  ground(x:number,z:number){return this.sample(this.height,x,z)}
  biome(i:number){
    const h=this.height[i],s=this.slope[i],m=this.moisture[i]
    if(h>68||this.temperature[i]<.23)return 6
    if(s>.78||h>53)return 5
    if(h<this.sea+4.5)return 4
    if(m>.81&&s<.28)return 3
    if(m>.56)return 1
    return m<.36?2:0
  }
  safeSpot(x:number,z:number,spacing:number,avoid:Spot[]=[]):Spot{
    let best={x:SIZE/2,z:SIZE/2},score=Infinity
    for(let ring=0;ring<=N;ring++){
      for(let b=-ring;b<=ring;b++)for(let a=-ring;a<=ring;a++){
        if(Math.max(Math.abs(a),Math.abs(b))!==ring)continue
        const X=x+a*spacing,Z=z+b*spacing
        if(X<8||Z<8||X>SIZE-8||Z>SIZE-8)continue
        if(avoid.some(p=>Math.hypot(X-p.x,Z-p.z)<6))continue
        const i=this.index(X,Z)
        if(this.water[i]||this.height[i]<this.sea+2||this.slope[i]>.48)continue
        if([[2,0],[-2,0],[0,2],[0,-2]].some(([dx,dz])=>this.water[this.index(X+dx,Z+dz)]||Math.abs(this.ground(X+dx,Z+dz)-this.ground(X,Z))>1))continue
        const cost=Math.hypot(X-x,Z-z)+this.slope[i]*9
        if(cost<score){score=cost;best={x:X,z:Z}}
      }
      if(Number.isFinite(score))return best
    }
    throw Error('No walkable spawn found')
  }
  pathDistance(x:number,z:number){
    const dx=this.door.x-this.spawn.x,dz=this.door.z-this.spawn.z,len=Math.hypot(dx,dz)||1
    const along=((x-this.spawn.x)*dx+(z-this.spawn.z)*dz)/len
    const side=((x-this.spawn.x)*dz-(z-this.spawn.z)*dx)/len
    return Math.abs(side-4*Math.sin(along/28)*smooth(len,len+24,Math.abs(along)))
  }
  props(cx:number,cz:number):Prop[]{
    if(this.theme)return themedProps(this,cx,cz)
    const result:Prop[]=[]
    for(let b=0;b<10;b++)for(let a=0;a<10;a++){
      const gx=cx*10+a,gz=cz*10+b,r=(k:number)=>random(this.key,gx,gz,k)
      const x=(gx+.25+r(1)*.5)*CHUNK*STEP/10,z=(gz+.25+r(2)*.5)*CHUNK*STEP/10
      const i=this.index(x,z),biome=this.biome(i),p=r(3)
      if(this.water[i]||this.slope[i]>1.6||[this.spawn,this.door,this.bell,this.destination].some(s=>Math.hypot(s.x-x,s.z-z)<4.5))continue
      let kind=''
      if(biome===1&&p<.37)kind=r(9)<.54?'pine':'tree'
      else if((biome===5||biome===6)&&p<.27)kind='rock'
      else if(biome===3&&p<.55)kind='reeds'
      else if(p<.08)kind='rock'
      else if(p<.13)kind='shrub'
      else if(p<.17)kind=biome===1?'mushroom': 'flowers'
      else if(p<.19&&biome===1)kind='log'
      else if(p<.4&&biome!==6)kind='grass'
      if(kind)result.push({x,z,kind,angle:r(4)*Math.PI*2,scale:.65+r(5)*.95})
    }
    return result
  }
}
