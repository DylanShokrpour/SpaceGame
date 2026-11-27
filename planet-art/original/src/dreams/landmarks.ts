import * as T from 'three'
import {World,SIZE,type Spot} from '../generation/world.ts'
import {random} from '../generation/noise.ts'
import {paintedMaterial} from '../assets/biomeModels.ts'
import {ids} from '../generation/biomes.ts'
import {model,assets} from '../assets/registry.ts'
type Action={at:Spot,label:string,run:()=>void}
export class Landmarks {
  group=new T.Group();actions:Action[]=[];blocks:{x:number,z:number,r:number}[]=[]
  orbit=new T.Group();floating:T.Object3D[]=[];mixers:T.AnimationMixer[]=[];shared:T.Object3D[]=[]
  awake=false;w:World
  constructor(w:World){this.w=w}
  async build(jump:(s:Spot)=>void,collection?:Map<string,T.BufferGeometry>){
    const w=this.w
    if(w.theme&&collection){
      const t=w.theme,material=paintedMaterial()
      const place=(id:string,at:Spot,height:number,parent=this.group)=>{
        const geo=collection.get(id)!,bounds=geo.boundingBox!,size=bounds.getSize(new T.Vector3())
        const factor=Math.min(height/Math.max(.1,size.y),9/Math.max(.1,size.x,size.z))
        const item=new T.Mesh(geo,material)
        item.userData.borrowed=true;item.scale.setScalar(factor);item.castShadow=true;item.receiveShadow=true
        if(parent===this.group)item.position.set(at.x,w.ground(at.x,at.z)-bounds.min.y*factor,at.z)
        else item.position.y=-bounds.min.y*factor
        parent.add(item);return size.x*factor
      }
      const width=place(ids(t,t.gate)[0],w.door,5.2)
      const yaw=Math.atan2(w.spawn.x-w.door.x,w.spawn.z-w.door.z)
      this.group.children.at(-1)!.rotation.y=yaw
      for(const sign of [-1,1])this.blocks.push({x:w.door.x+Math.cos(yaw)*sign*width*.43,z:w.door.z-Math.sin(yaw)*sign*width*.43,r:.35})
      this.orbit.position.set(w.bell.x,w.ground(w.bell.x,w.bell.z),w.bell.z)
      this.group.add(this.orbit);place(ids(t,t.beacon)[0],w.bell,2.5,this.orbit)
      this.blocks.push({...w.bell,r:.55})
      this.actions=[{at:w.door,label:'Cross the threshold',run:()=>jump(w.destination)},
        {at:w.bell,label:'Awaken the landmark',run:()=>{this.awake=!this.awake}}]
      if(!t.prefix){
        const at=w.safeSpot(w.door.x+24,w.door.z-24,4)
        place('env_lodestar_island_01',at,12)
        const island=this.group.children.at(-1)!;island.position.y+=10
        island.userData.base=island.position.y;this.floating.push(island)
        place('bedroom_tidechamber',w.safeSpot(at.x-12,at.z+9,4),5)
      }
      return
    }
    const basalt=new T.MeshStandardMaterial({color:'#444452',roughness:.74})
    const gold=new T.MeshStandardMaterial({color:'#d4ac7b',metalness:.42,roughness:.44})
    const light=new T.MeshStandardMaterial({color:'#ffe2aa',emissive:'#edbe79',emissiveIntensity:.75})
    const stone=new T.MeshStandardMaterial({color:'#968796',flatShading:true})
    const mesh=(g:T.BufferGeometry,m:T.Material,x=0,y=0,z=0)=>{
      const o=new T.Mesh(g,m);o.position.set(x,y,z);o.castShadow=true;o.receiveShadow=true;return o
    }
    const box=(x:number,y:number,z:number)=>new T.BoxGeometry(x,y,z)
    const attach=async(id:string,at:Spot,f:()=>T.Object3D)=>{
      const result=await model(id,f),anchor=new T.Group();anchor.add(result.object)
      anchor.position.set(at.x,w.ground(at.x,at.z),at.z);this.group.add(anchor)
      if(result.mixer)this.mixers.push(result.mixer)
      if(result.shared)this.shared.push(result.object)
    }
    await attach('door',w.door,()=>{
      const g=new T.Group()
      for(const side of [-1,1]){
        g.add(mesh(box(.48,4.7,.62),basalt,side*1.32,2.35),mesh(box(.055,4.4,.66),gold,side*1.08,2.2))
      }
      g.add(mesh(box(3.13,.46,.66),basalt,0,4.65),mesh(box(2.68,.08,.7),gold,0,4.38))
      const veil=new T.MeshBasicMaterial({color:'#ecc4a0',transparent:true,opacity:.19,side:T.DoubleSide,depthWrite:false})
      g.add(mesh(new T.PlaneGeometry(2.15,4.35),veil,0,2.17))
      g.add(mesh(new T.TorusGeometry(.31,.04,8,36),light,0,3.5,.12))
      return g
    })
    for(const side of [-1,1])this.blocks.push({x:w.door.x+1.32*side,z:w.door.z,r:assets.door.radius})
    await attach('bell',w.bell,()=>{
      const g=new T.Group()
      g.add(mesh(new T.CylinderGeometry(.85,1.25,.65,6),basalt,0,.32),mesh(new T.CylinderGeometry(.48,.73,1.3,6),basalt,0,1.12))
      this.orbit.position.y=2.75
      for(let i=0;i<3;i++){const o=mesh(new T.TorusGeometry(.95-i*.17,.052,8,64),i===2?light:gold);o.rotation.set(i*.74,i*.62,0);this.orbit.add(o)}
      this.orbit.add(mesh(new T.OctahedronGeometry(.32),light));g.add(this.orbit);return g
    })
    this.blocks.push({...w.bell,r:assets.bell.radius})
    this.actions=[{at:w.bell,label:'Sound the orrery',run:()=>{this.awake=!this.awake}},
      {at:w.door,label:'Cross the threshold',run:()=>jump(w.destination)}]
    // Fragmented observatories stand in lake basins. Their foundations extend
    // to the lake bed while the arches share the basin's spill elevation.
    for(let z=105;z<SIZE;z+=195)for(let x=40;x<SIZE;x+=195){
      const X=x+random(w.key,x,z,61)*12,Z=z+random(w.key,x,z,62)*8,i=w.index(X,Z)
      if(w.water[i]!==2)continue
      const level=w.surface[i],count=3+Math.floor(random(w.key,x,z,63)*3)
      const arch=new T.Shape()
      arch.moveTo(-3.8,0);arch.lineTo(-3.8,8.8);arch.lineTo(3.8,8.8);arch.lineTo(3.8,0)
      arch.lineTo(2.7,0);arch.lineTo(2.7,4.7);arch.absarc(0,4.7,2.7,0,Math.PI,false)
      arch.lineTo(-2.7,0);arch.closePath()
      const archGeo=new T.ExtrudeGeometry(arch,{depth:1.6,bevelEnabled:true,bevelSegments:1,steps:1,bevelSize:.12,bevelThickness:.12,curveSegments:12})
      for(let k=0;k<count;k++){
        const px=X+(k-count/2)*7.6,pz=Z-k*1.2
        this.group.add(mesh(archGeo,stone,px,level-1,pz),mesh(box(7.65,.35,2.1),gold,px,level+7.95,pz+.8))
        for(const side of [-1,1]){
          const xx=px+side*3.25,base=w.ground(xx,pz),height=Math.max(.5,level-base)
          this.group.add(mesh(box(1.25,height+1,1.8),basalt,xx,level-height/2-.5,pz+.8))
          this.blocks.push({x:xx,z:pz+.8,r:.9})
        }
      }
      const dial=mesh(new T.TorusGeometry(6.2,.16,8,90),gold,X,level+16,Z)
      dial.rotation.y=.36;this.group.add(dial)
      const inner=mesh(new T.TorusGeometry(5.65,.08,8,90),light,X,level+16,Z)
      inner.rotation.set(.55,.7,.28);this.group.add(inner)
    }
    for(let z=55;z<SIZE;z+=95)for(let x=55;x<SIZE;x+=95){
      const r=(k:number)=>random(w.key,x,z,k)
      const X=x+(r(1)-.5)*52,Z=z+(r(2)-.5)*52,i=w.index(X,Z)
      if(w.water[i]||r(3)>.62||[w.spawn,w.bell,w.door,w.destination].some(s=>Math.hypot(X-s.x,Z-s.z)<15))continue
      const g=new T.Group(),h=w.ground(X,Z);g.position.set(X,h,Z)
      if(w.rules.islands&&r(4)<.48){
        const island=mesh(new T.ConeGeometry(4+r(5)*6,9,6).rotateZ(Math.PI),stone,0,19+r(6)*14)
        island.scale.x=1.5;island.userData.base=island.position.y;this.floating.push(island);g.add(island)
      }else if(r(5)<.45){
        const ring=mesh(new T.TorusGeometry(5+r(7)*5,.52,5,56),gold,0,13+r(8)*6)
        ring.rotation.set(.22,r(9)*Math.PI,.28);g.add(ring)
      }else if(assets.spire.biomes!.includes(w.biome(i))){
        const h=9+r(5)*15
        g.add(mesh(new T.ConeGeometry(2.4,h,5),basalt,0,h/2),mesh(new T.OctahedronGeometry(.9),light,0,h+1.8))
        this.blocks.push({x:X,z:Z,r:2.4})
      }
      this.group.add(g)
    }
  }
  nearby(x:number,z:number){return this.actions.find(a=>Math.hypot(a.at.x-x,a.at.z-z)<4.5)}
  update(t:number,dt:number){
    if(this.w.theme)this.orbit.rotation.y=this.awake?t*.45:0
    else this.orbit.rotation.set(t*.19,t*(this.awake?.95:.29),t*.11)
    this.orbit.scale.setScalar(this.awake?1.4:1)
    this.floating.forEach((o,i)=>{o.position.y=o.userData.base+Math.sin(t*.3+i)*.85})
    this.mixers.forEach(m=>m.update(dt))
  }
  dispose(){
    this.shared.forEach(o=>o.removeFromParent());this.mixers.forEach(m=>m.stopAllAction())
    const materials=new Set<T.Material>()
    this.group.traverse(o=>{if(o instanceof T.Mesh){if(!o.userData.borrowed)o.geometry.dispose();materials.add(o.material)}})
    materials.forEach(m=>m.dispose());this.group.clear()
  }
}
