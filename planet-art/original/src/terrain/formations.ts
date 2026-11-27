import * as T from 'three'
import {CHUNK,STEP,type World,type Prop} from '../generation/world.ts'
import {ids} from '../generation/biomes.ts'
import {random,smooth} from '../generation/noise.ts'

// An asymmetrical, undercut bedrock slab fills the gap between the height
// field and the authored freestanding boulders and landmark-scale spires.
export function bedrock(w:World){
  const positions:number[]=[],colors:number[]=[],rings:T.Vector3[][]=[]
  const sides=7,base=new T.Color(w.theme?.rock??'#766e73')
  for(const [row,radius] of [.81,1.06,1,.73].entries()){
    const ring=[]
    for(let i=0;i<sides;i++){
      const a=2*Math.PI*i/sides,r=radius*(.83+.33*random(73,i,0))
      ring.push(new T.Vector3(Math.cos(a)*r*1.4+row*.075,[-2.85,-.23,.61,.82][row]+Math.sin(a)*.19+random(35,i,row)*.1,Math.sin(a)*r*.83))
    }
    rings.push(ring)
  }
  const face=(a:T.Vector3,b:T.Vector3,c:T.Vector3,light:number)=>{
    const pigment=base.clone().multiplyScalar(light)
    for(const v of [a,b,c]){positions.push(v.x,v.y,v.z);colors.push(pigment.r,pigment.g,pigment.b)}
  }
  for(let i=0;i<sides;i++){
    const j=(i+1)%sides
    for(let row=0;row<3;row++){
      const a=rings[row],b=rings[row+1],light=[.68,1.08,.89][row]+random(8,i,row)*.16
      face(a[i],b[i],a[j],light);face(a[j],b[i],b[j],light*.97)
    }
    face(rings[3][j],rings[3][i],new T.Vector3(.13,.86,0),1.15)
  }
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3));g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  g.setAttribute('glow',new T.Float32BufferAttribute(new Float32Array(colors.length),3));g.computeVertexNormals();g.computeBoundingBox();return g
}

export function formations(w:World,cx:number,cz:number):Prop[]{
  const span=CHUNK*STEP,cell=34,out:Prop[]=[]
  const stones=w.theme?ids(w.theme,w.theme.geology).filter(k=>!(/wall|log|kite/.test(k))):['rock']
  for(let b=Math.floor((cz*span-15)/cell);b<=Math.floor(((cz+1)*span+15)/cell);b++)
    for(let a=Math.floor((cx*span-15)/cell);a<=Math.floor(((cx+1)*span+15)/cell);a++){
      const r=(k:number)=>random(w.key+201,a,b,k)
      const x=(a+.12+.76*r(0))*cell,z=(b+.12+.76*r(1))*cell,i=w.index(x,z)
      const slope=w.slope[i],exposure=smooth(.25,1.4,slope)
      if(w.water[i]||r(2)>w.geology.rockiness*(.13+.82*exposure))continue
      const aspect=Math.atan2(w.ground(x,z-3)-w.ground(x,z+3),w.ground(x-3,z)-w.ground(x+3,z))
      const massif=2.1+3.4*r(3)+exposure*2.8
      for(let k=0;k<8;k++){
        const bearing=k<3?aspect+Math.PI/2:aspect+(r(10+k)-.5)*2.5
        const d=k===0?0:k<3?(k===1?1:-1)*massif*.9:3+r(20+k)*11
        const X=x+Math.cos(bearing)*d,Z=z+Math.sin(bearing)*d
        if(Math.floor(X/span)!==cx||Math.floor(Z/span)!==cz||w.water[w.index(X,Z)])continue
        const slab=k===0||(k<3&&exposure>.25)
        const scale=slab?massif/(1+k*.45):(.34+r(40+k)*.69)*(k===3?1.8:.76)
        const clearance=slab?scale*1.7+2:5+scale
        if(w.pathDistance(X,Z)<clearance||[w.spawn,w.door,w.bell,w.destination].some(p=>Math.hypot(X-p.x,Z-p.z)<clearance+2))continue
        if(slab){
          // Anchor the back of the buttress in the hill and its foot in dry
          // ground. Reject overhangs whose base would clear the valley floor.
          const reach=scale*.95
          const dx=Math.cos(aspect)*reach,dz=Math.sin(aspect)*reach
          const foot=w.ground(X+dx,Z+dz),top=w.ground(X,Z)
          if(top-foot>scale*2.45||[[-dx,-dz],[dx,dz],[dz,-dx],[-dz,dx]].some(([u,v])=>w.water[w.index(X+u,Z+v)]))continue
        }
        out.push({kind:slab?'bedrock':stones[Math.floor(r(60+k)*stones.length)],x:X,z:Z,scale,angle:slab?-aspect+Math.PI/2+r(80+k)*.32:r(80+k)*6.28})
      }
    }
  return out
}
