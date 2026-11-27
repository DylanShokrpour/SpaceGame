import * as T from 'three'
import {World,SIZE,type Spot} from '../generation/world.ts'
import {Landscape} from '../terrain/landscape.ts'
import {Landmarks} from '../dreams/landmarks.ts'
import {clamp} from '../generation/noise.ts'
type Surface=Pick<Landscape,'blocked'|'stream'>&{stepHeight?:number;ground?:(x:number,z:number)=>number;waterLevel?:(x:number,z:number)=>number}
export class Controller {
  keys=new Set<string>();yaw=0;pitch=0;velocity=0;grounded=true;active=false;speed=1
  camera:T.PerspectiveCamera; w:World;land:Surface;dream:Landmarks
  constructor(camera:T.PerspectiveCamera,w:World,land:Surface,dream:Landmarks){
    this.camera=camera;this.w=w;this.land=land;this.dream=dream
    this.teleport(w.spawn)
    this.yaw=Math.atan2(w.spawn.x-w.door.x,w.spawn.z-w.door.z);this.look(0,0)
  }
  private floor(x:number,z:number){return this.land.ground?.(x,z)??this.w.ground(x,z)}
  teleport(s:Spot){this.land.stream(s.x,s.z,1);this.camera.position.set(s.x,this.floor(s.x,s.z)+1.72,s.z);this.velocity=0;this.grounded=true}
  look(dx:number,dy:number){this.yaw-=dx*.002*this.speed;this.pitch=clamp(this.pitch-dy*.002*this.speed,-1.52,1.52);this.camera.rotation.set(this.pitch,this.yaw,0,'YXZ')}
  jump(){if(this.grounded){this.velocity=7;this.grounded=false}}
  update(dt:number){
    const p=this.camera.position
    const a=Number(this.keys.has('KeyD'))-Number(this.keys.has('KeyA'))
    const b=Number(this.keys.has('KeyW'))-Number(this.keys.has('KeyS'))
    const water=(x:number,z:number)=>this.land.waterLevel?.(x,z)??this.w.sample(this.w.surface,x,z)
    const depth=water(p.x,p.z)-this.floor(p.x,p.z)
    const scale=(this.keys.has('ShiftLeft')||this.keys.has('ShiftRight')?12:6.6)*dt/Math.max(1,Math.hypot(a,b))*(depth>.7?.59:1)
    const dx=(a*Math.cos(this.yaw)-b*Math.sin(this.yaw))*scale,dz=(-a*Math.sin(this.yaw)-b*Math.cos(this.yaw))*scale
    const move=(x:number,z:number)=>{
      if(x<2||z<2||x>SIZE-2||z>SIZE-2||this.land.blocked(x,z)||this.dream.blocks.some(o=>Math.hypot(x-o.x,z-o.z)<o.r+.32))return
      const h=this.floor(x,z),rise=h-this.floor(p.x,p.z)
      if(rise>Math.max(this.land.stepHeight??0,Math.hypot(x-p.x,z-p.z)*1.12+.001) && h>p.y-1.69)return
      p.x=x;p.z=z
    }
    if(dx)move(p.x+dx,p.z)
    if(dz)move(p.x,p.z+dz)
    const floor=Math.max(this.floor(p.x,p.z)+1.72,water(p.x,p.z)+.65)
    this.velocity-=21*dt;p.y+=this.velocity*dt
    if(p.y<=floor){p.y=floor;this.velocity=0;this.grounded=true}else this.grounded=false
  }
}
