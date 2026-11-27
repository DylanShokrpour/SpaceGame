import * as T from 'three'
import {CHUNK,N,STEP,World} from '../generation/world.ts'
import {clamp,smooth,random} from '../generation/noise.ts'

type Vertex={x:number,y:number,z:number,depth:number,bank:number,type:number,rapid:number,dx:number,dz:number,speed:number}
const distance=(a:number,b:number)=>STEP*Math.hypot(a%N-b%N,Math.floor(a/N)-Math.floor(b/N))

function mix(a:Vertex,b:Vertex,t:number):Vertex{
  const lerp=(x:number,y:number)=>x+(y-x)*t
  return {x:lerp(a.x,b.x),y:lerp(a.y,b.y),z:lerp(a.z,b.z),depth:lerp(a.depth,b.depth),
    bank:lerp(a.bank,b.bank),type:lerp(a.type,b.type),rapid:lerp(a.rapid,b.rapid),dx:lerp(a.dx,b.dx),dz:lerp(a.dz,b.dz),
    speed:lerp(a.speed,b.speed)}
}

export class WaterGeometry {
  w:World
  private owner=new Int32Array(N*N).fill(-1)
  private impact=new Float32Array(N*N)
  spray:number[]=[]

  constructor(w:World){
    this.w=w
    const {parent,flow}=w.drainage,nearest=new Float32Array(N*N).fill(Infinity)
    const grade=(i:number,j:number)=>(w.surface[i]-w.surface[j])/distance(i,j)
    for(let i=0;i<parent.length;i++){
      const j=parent[i]
      if(j<0||flow[i]<70||w.water[i]!==3||!w.water[j])continue
      const x=i%N,z=Math.floor(i/N)
      for(let b=Math.max(0,z-4);b<=Math.min(N-1,z+4);b++)for(let a=Math.max(0,x-4);a<=Math.min(N-1,x+4);a++){
        const k=b*N+a,d=(a-x)**2+(b-z)**2
        if(w.water[k]===3&&d<nearest[k]){nearest[k]=d;this.owner[k]=i}
      }
      // Only the last steep reach produces spray. Its toe belongs to the
      // receiving surface itself, including at confluences and lake inlets.
      if(grade(i,j)<=.95||w.surface[i]-w.surface[j]<3)continue
      const next=parent[j]
      if(w.water[j]===3&&next>=0&&grade(j,next)>.6)continue
      if(this.impact[j]||w.theme?.prefix==='vb')continue
      this.impact[j]=1
      this.spray.push(j%N*STEP,w.surface[j],Math.floor(j/N)*STEP,random(w.key,i,j,68),clamp(grade(i,j),.5,1.8))
    }
  }
  needsFineTerrain(cx:number,cz:number){
    const w=this.w,start=cz*CHUNK*N+cx*CHUNK,first=w.water[start]
    for(let b=0;b<=CHUNK;b++)for(let a=0;a<=CHUNK;a++){
      const i=start+b*N+a
      if(w.water[i]!==first||first===3||(first===2&&w.surface[i]!==w.surface[start]))return true
    }
    return false
  }
  private shoreDistance(i:number){
    const w=this.w,x=i%N,z=Math.floor(i/N),depth=w.surface[i]-w.height[i]
    let bank=2*STEP
    for(let b=Math.max(0,z-1);b<=Math.min(N-1,z+1);b++)
      for(let a=Math.max(0,x-1);a<=Math.min(N-1,x+1);a++){
        const j=b*N+a
        if(w.water[j])continue
        const t=this.shoreFraction(i,j,depth)
        bank=Math.min(bank,distance(i,j)*t)
      }
    return bank
  }
  private shoreFraction(wet:number,dry:number,depth:number){
    const w=this.w,rise=w.height[dry]-w.surface[wet]
    return depth/(depth+(rise>=0?rise:w.height[dry]-w.surface[dry]))
  }
  private corner(i:number):Vertex{
    const w=this.w,source=this.owner[i],x=i%N*STEP,z=Math.floor(i/N)*STEP
    const v={x,y:w.surface[i],z,depth:w.surface[i]-w.height[i],bank:this.shoreDistance(i),type:w.water[i],rapid:this.impact[i],
      dx:0,dz:0,speed:0}
    if(source<0)return v
    const j=w.drainage.parent[source],sx=source%N*STEP,sz=Math.floor(source/N)*STEP,len=distance(source,j)
    v.dx=(j%N*STEP-sx)/len;v.dz=(Math.floor(j/N)*STEP-sz)/len
    const slope=Math.max(0,(w.surface[source]-w.surface[j])/len)
    v.rapid=Math.max(v.rapid,smooth(.24,1.15,slope))
    v.speed=.48+Math.min(.7,Math.sqrt(w.drainage.flow[source])*.012)+Math.min(2.8,slope*1.8)
    return v
  }
  tile(cx:number,cz:number,stride:number){
    const w=this.w,p:number[]=[],hydro:number[]=[],current:number[]=[],indices:number[]=[]
    const vertices:Vertex[]=[],nodes=new Map<number,number>(),cuts=new Map<number,number>()
    const emit=(v:Vertex)=>{
      const id=vertices.length;vertices.push(v);p.push(v.x,v.y,v.z)
      hydro.push(v.depth,v.bank,v.type,v.rapid);current.push(v.dx,v.dz,v.speed)
      return id
    }
    const corner=(i:number)=>{
      let id=nodes.get(i)
      if(id===undefined){id=emit(this.corner(i));nodes.set(i,id)}
      return id
    }
    const cut=(wet:number,dry:number)=>{
      const key=wet*N*N+dry,known=cuts.get(key)
      if(known!==undefined)return known
      const v=vertices[corner(wet)]
      // A descending dry bank ends the carved footprint. Intersect that edge
      // using the signed dry depth instead of inventing a positive bank height.
      const t=this.shoreFraction(wet,dry,v.depth)
      const id=emit({...v,x:v.x+(dry%N*STEP-v.x)*t,z:v.z+(Math.floor(dry/N)*STEP-v.z)*t,
        y:w.height[wet]+(w.height[dry]-w.height[wet])*t,depth:0,bank:0})
      cuts.set(key,id);return id
    }
    const bends=new Map<number,number[]>()
    const edge=(a:number,b:number)=>{
      const A=vertices[a],B=vertices[b],drop=A.y-B.y,dx=B.x-A.x,dz=B.z-A.z,len=Math.hypot(dx,dz)
      if(!A.depth||!B.depth||Math.abs(drop)<2||Math.abs(drop)<len*.72)return []
      const high=drop>0?A:B
      if(high.type!==3||(high.dx*dx+high.dz*dz)*Math.sign(drop)<len*.45)return []
      const lo=Math.min(a,b),hi=Math.max(a,b),key=lo*65536+hi
      let pair=bends.get(key)
      if(!pair){
        pair=[]
        // Canonical high-to-low evaluation also matches between tile builders.
        const low=drop>0?B:A
        for(const t of [1/3,2/3]){
          const v=mix(high,low,t),lift=Math.min(Math.abs(drop)*.82,high.depth+low.depth)*t*(1-t)
          v.y+=lift;v.depth+=lift;pair.push(emit(v))
        }
        if(vertices[lo]!==high)pair.reverse()
        bends.set(key,pair)
      }
      return a===lo?pair:[pair[1],pair[0]]
    }
    const triangle=(a:number,b:number,c:number)=>{
      // Test with GPU precision. At a level sill two contour cuts can round
      // to the same corner even though they came from different terrain edges.
      const A=vertices[a],B=vertices[b],C=vertices[c],f=Math.fround
      if((f(B.z)-f(A.z))*(f(C.x)-f(A.x))>(f(B.x)-f(A.x))*(f(C.z)-f(A.z)))indices.push(a,b,c)
    }
    const face=(a:number,b:number,c:number)=>{
      if(!w.water[a]&&!w.water[b]&&!w.water[c])return
      const grid=[a,b,c],poly:number[]=[]
      for(let k=0;k<3;k++){
        const i=grid[k],j=grid[(k+1)%3]
        if(w.water[i])poly.push(corner(i))
        if(Boolean(w.water[i])!==Boolean(w.water[j]))poly.push(w.water[i]?cut(i,j):cut(j,i))
      }
      const loop:number[]=[]
      for(let k=0;k<poly.length;k++){
        const i=poly[k];loop.push(i,...edge(i,poly[(k+1)%poly.length]))
      }
      if(loop.length===poly.length&&poly.length===3){
        triangle(poly[0],poly[1],poly[2])
      }else{
        let center=vertices[loop[0]]
        for(let k=1;k<loop.length;k++)center=mix(center,vertices[loop[k]],1/(k+1))
        const mid=emit(center)
        for(let k=0;k<loop.length;k++)triangle(mid,loop[k],loop[(k+1)%loop.length])
      }
    }
    for(let b=0;b<CHUNK;b+=stride)for(let a=0;a<CHUNK;a+=stride){
      const i=(cz*CHUNK+b)*N+cx*CHUNK+a,r=i+stride,s=i+stride*N,d=s+stride
      if(stride===1&&w.riverDiagonal(i)){face(i,s,d);face(i,d,r)}
      else if(stride>1&&w.water[i]&&(a===0||b===0||a+stride===CHUNK||b+stride===CHUNK)){
        const rim=[i]
        if(!a)for(let k=1;k<stride;k++)rim.push(i+k*N)
        rim.push(s)
        if(b+stride===CHUNK)for(let k=1;k<stride;k++)rim.push(s+k)
        rim.push(d)
        if(a+stride===CHUNK)for(let k=1;k<stride;k++)rim.push(d-k*N)
        rim.push(r)
        if(!b)for(let k=1;k<stride;k++)rim.push(r-k)
        const mid=i+(N+1)*stride/2
        for(let k=0;k<rim.length;k++)face(mid,rim[k],rim[(k+1)%rim.length])
      }else{face(i,s,r);face(r,s,d)}
    }
    if(!indices.length)return
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(p,3))
    g.setAttribute('hydro',new T.Float32BufferAttribute(hydro,4))
    g.setAttribute('current',new T.Float32BufferAttribute(current,3))
    g.setIndex(indices);return g
  }
}
export function oceanRim(size:number,sea:number){
  const p:number[]=[],indices:number[]=[]
  const inner=[[0,0],[0,size],[size,size],[size,0]],outer=inner.map(([x,z])=>[x*7-size*3,z*7-size*3])
  for(const loop of [inner,outer])for(const [x,z] of loop)p.push(x,sea,z)
  for(let i=0;i<4;i++){const j=(i+1)%4;indices.push(i,4+j,j,i,4+i,4+j)}
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(p,3))
  g.setAttribute('hydro',new T.Float32BufferAttribute(Array.from({length:8},()=>[45,1000,1,0]).flat(),4))
  g.setAttribute('current',new T.Float32BufferAttribute(new Float32Array(24),3))
  g.setIndex(indices);return g
}
