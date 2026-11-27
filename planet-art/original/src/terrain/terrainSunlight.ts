import {N,STEP,type World} from '../generation/world.ts'
import {smooth} from '../generation/noise.ts'

// Sweep the heightfield from the sunward edge. Each sample inherits the
// projected silhouette of its two upstream neighbours along the solar ray.
export function terrainSunlight(world:World,sun:{x:number,y:number,z:number}){
  const horizon=new Float32Array(N*N),visibility=new Float32Array(N*N)
  const acrossX=Math.abs(sun.x)>=Math.abs(sun.z)
  const major=acrossX?sun.x:sun.z,minor=acrossX?sun.z:sun.x
  const side=Math.sign(major),offset=minor/Math.abs(major),drop=STEP*sun.y/Math.abs(major)
  const index=(row:number,col:number)=>acrossX?col*N+row:row*N+col
  for(let step=0;step<N;step++){
    const row=side>0?N-1-step:step
    for(let col=0;col<N;col++){
      const i=index(row,col),height=world.height[i],from=col+offset
      let cover=height
      if(step&&from>=0&&from<=N-1){
        const left=Math.floor(from),right=Math.min(N-1,left+1)
        const a=horizon[index(row+side,left)],b=horizon[index(row+side,right)]
        cover=a+(b-a)*(from-left)-drop
      }
      horizon[i]=Math.max(height,cover)
      visibility[i]=1-.88*smooth(.45,3.4,cover-height)
    }
  }
  return visibility
}
