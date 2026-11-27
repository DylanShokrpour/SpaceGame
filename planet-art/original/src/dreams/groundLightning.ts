import * as T from 'three'
import {random} from '../generation/noise.ts'

// Reuse the same geometry for every segment of every strike.
export class GroundLightning{
  readonly group=new T.Group()
  private readonly material=new T.MeshBasicMaterial({color:new T.Color(1.8,3.1,4),transparent:true,depthWrite:false})
  private readonly bolts=new T.InstancedMesh(new T.CylinderGeometry(.68,1,1,5),this.material,64)
  private readonly glow=new T.PointLight(0x8ddaff,0,55,2)
  private readonly impact=new T.Mesh(new T.RingGeometry(.76,1,32),new T.MeshBasicMaterial({
    color:0x97e9ff,side:T.DoubleSide,transparent:true,depthWrite:false,blending:T.AdditiveBlending
  }))
  constructor(){
    this.group.name='Storm ground strike'
    this.group.visible=false
    this.bolts.frustumCulled=false
    this.group.add(this.bolts,this.glow,this.impact)
  }
  strike(x:number,z:number,ground:(x:number,z:number)=>number,seed:number,index:number){
    const y=ground(x,z)
    this.group.position.set(x,y,z)
    this.group.visible=true
    this.glow.position.set(0,2,0)
    this.impact.position.set(0,.14,0)
    const normal=new T.Vector3(ground(x-.5,z)-ground(x+.5,z),1,ground(x,z-.5)-ground(x,z+.5)).normalize()
    this.impact.quaternion.setFromUnitVectors(new T.Vector3(0,0,1),normal)
    let sample=0,count=0
    const rand=()=>random(seed,index,sample++)
    const up=new T.Vector3(0,1,0),segment=new T.Object3D(),axis=new T.Vector3()
    const connect=(a:T.Vector3,b:T.Vector3,r:number)=>{
      axis.subVectors(b,a)
      segment.position.copy(a).lerp(b,.5)
      segment.scale.set(r,axis.length()+r*.4,r)
      segment.quaternion.setFromUnitVectors(up,axis.normalize());segment.updateMatrix()
      this.bolts.setMatrixAt(count++,segment.matrix)
    }
    let tip=new T.Vector3(0,-.08,0)
    for(let i=0;i<14;i++){
      const next=tip.clone().add(new T.Vector3((rand()-.48)*4,3+rand()*2,(rand()-.5)*3))
      connect(tip,next,.18+i*.008)
      if(i%3===1){
        let fork=next
        const dx=(rand()<.5?-1:1)*(1+rand()*1.7),dz=(rand()-.5)*2
        for(let j=0;j<3;j++){
          const end=fork.clone().add(new T.Vector3(dx+rand()-.5,-1-rand()*1.7,dz+rand()-.5))
          connect(fork,end,.13-j*.03);fork=end
        }
      }
      tip=next
    }
    for(let i=0;i<10;i++){
      const angle=rand()*Math.PI*2,r=.8+rand()*2
      connect(new T.Vector3(0,.12,0),new T.Vector3(Math.cos(angle)*r,.4+rand()*1.7,Math.sin(angle)*r),.075)
    }
    this.bolts.count=count;this.bolts.instanceMatrix.needsUpdate=true
  }
  update(age:number,flash:number){
    this.group.visible=age<.72
    if(!this.group.visible)return
    this.bolts.visible=age<.27
    this.material.opacity=Math.exp(-age*9)
    this.glow.intensity=165*flash
    this.impact.scale.setScalar(.5+age*7)
    this.impact.material.opacity=.78*Math.exp(-age*5)
  }
}
