import * as T from 'three'
import {densityPools,type Dressing} from '../generation/density.ts'
import {type World,type Prop} from '../generation/world.ts'
import {ids} from '../generation/biomes.ts'
import {random} from '../generation/noise.ts'

export function hangSporeDrapes(w:World,models:Map<string,T.BufferGeometry>,base:Prop[],placed:Dressing[]){
  if(w.theme?.prefix!=='bf')return
  const asset=densityPools(w).flat().find(a=>a.snap==='authored_hang_anchor')
  if(!asset)return
  const canopy=ids(w.theme,w.theme.canopy)
  for(const tree of base.filter(p=>canopy.includes(p.kind))){
    if(random(w.key,Math.floor(tree.x),Math.floor(tree.z),53)>.29)continue
    const pos=models.get(tree.kind)?.attributes.position
    if(!pos)continue
    let reach=.5,vertex=-1
    for(let i=0;i<pos.count;i++){
      const h=pos.getY(i)*tree.scale,r=Math.hypot(pos.getX(i),pos.getZ(i))*tree.scale
      if(h>=2.65&&h<=4&&r>reach){reach=r;vertex=i}
    }
    if(vertex<0)continue
    const u=pos.getX(vertex)*tree.scale,v=pos.getZ(vertex)*tree.scale
    const x=tree.x+u*Math.cos(tree.angle)+v*Math.sin(tree.angle),z=tree.z-u*Math.sin(tree.angle)+v*Math.cos(tree.angle)
    const y=w.ground(tree.x,tree.z)-.07+pos.getY(vertex)*tree.scale
    if(w.water[w.index(x,z)]||w.pathDistance(x,z)<4||y-w.ground(x,z)<2.4)continue
    placed.push({x,z,y,kind:asset.id,asset,angle:tree.angle,scale:1,radius:asset.width*.5,tiltX:0,tiltZ:0})
  }
}

// Cluster vertices in model space once. Distant instances keep the painted
// silhouette, normals and emission while sub-pixel triangles collapse.
function distantGeometry(source:T.BufferGeometry){
  const {position,normal,color,glow}=source.attributes,index=source.index!
  if(!index||!color||!glow||index.count<1000)return source
  source.computeBoundingBox()
  const box=source.boundingBox!,size=box.getSize(new T.Vector3()),step=Math.max(size.x,size.y,size.z)/19
  if(!step)return source
  const cells=new Map<number,number>(),remap=new Uint32Array(position.count)
  const samples:number[]=[],coords:number[]=[],normals:number[]=[],colors:number[]=[],emission:number[]=[]
  for(let i=0;i<position.count;i++){
    const x=position.getX(i),y=position.getY(i),z=position.getZ(i)
    const nx=normal.getX(i),ny=normal.getY(i),nz=normal.getZ(i)
    const ax=Math.abs(nx),ay=Math.abs(ny),az=Math.abs(nz)
    const facing=ax>=ay&&ax>=az?(nx<0?0:1):ay>=az?(ny<0?2:3):(nz<0?4:5)
    const key=32768*facing+Math.floor((x-box.min.x)/step)+32*Math.floor((y-box.min.y)/step)+1024*Math.floor((z-box.min.z)/step)
    let j=cells.get(key)
    if(j===undefined){
      j=samples.length;cells.set(key,j);samples.push(0)
      for(const values of [coords,normals,colors,emission])values.push(0,0,0)
    }
    remap[i]=j;samples[j]++
    for(let axis=0;axis<3;axis++){
      const k=3*j+axis
      coords[k]+=position.getComponent(i,axis);normals[k]+=normal.getComponent(i,axis)
      colors[k]+=color.getComponent(i,axis);emission[k]+=glow.getComponent(i,axis)
    }
  }
  const faces:number[]=[],seen=new Set<number>(),n=samples.length
  for(let i=0;i<index.count;i+=3){
    const a=remap[index.getX(i)],b=remap[index.getX(i+1)],c=remap[index.getX(i+2)]
    if(a===b||b===c||a===c)continue
    const key=a<=b&&a<=c?(a*n+b)*n+c:b<=c?(b*n+c)*n+a:(c*n+a)*n+b
    if(!seen.has(key)){seen.add(key);faces.push(a,b,c)}
  }
  if(!faces.length||faces.length>index.count*.72)return source
  for(let i=0;i<n;i++){
    const k=i*3
    if(Math.hypot(normals[k],normals[k+1],normals[k+2])<1e-8)normals[k+1]=1
    const length=Math.hypot(normals[k],normals[k+1],normals[k+2])||1
    for(let axis=k;axis<k+3;axis++){
      coords[axis]/=samples[i];normals[axis]/=length;colors[axis]/=samples[i];emission[axis]/=samples[i]
    }
  }
  const g=new T.BufferGeometry()
  for(const [name,values] of Object.entries({position:coords,normal:normals,color:colors,glow:emission}))
    g.setAttribute(name,new T.Float32BufferAttribute(values,3))
  g.setIndex(faces);g.computeBoundingSphere();return g
}

export class DensityInstances{
  group=new T.Group()
  tiles=new Map<string,Dressing[]>()
  batches=new Map<string,T.InstancedMesh>()
  models:Map<string,T.BufferGeometry>
  material:T.Material
  private distant=new Map<string,T.BufferGeometry>()
  private aspect=0
  private direction=new T.Vector3()
  private frustum=new T.Frustum()
  private sphere=new T.Sphere()
  lastX=Infinity;lastZ=Infinity;dirty=true
  constructor(models:Map<string,T.BufferGeometry>,material:T.Material){this.models=models;this.material=material}
  set(key:string,items:Dressing[]){this.tiles.set(key,items);this.dirty=true}
  remove(key:string){this.tiles.delete(key);this.dirty=true}
  update(x:number,z:number,camera?:T.PerspectiveCamera){
    const look=camera?.getWorldDirection(new T.Vector3())
    if(!this.dirty&&Math.hypot(x-this.lastX,z-this.lastZ)<1.5&&(!look||look.dot(this.direction)>.999&&camera?.aspect===this.aspect))return
    this.dirty=false;this.lastX=x;this.lastZ=z
    if(camera&&look){
      this.aspect=camera.aspect;this.direction.copy(look)
      this.frustum.setFromProjectionMatrix(new T.Matrix4().multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse))
    }
    const visible:{p:Dressing,d:number,score:number}[]=[]
    for(const items of this.tiles.values())for(const p of items){
      const d=Math.hypot(x-p.x,z-p.z),height=p.asset.height*p.scale,extent=Math.max(p.radius,height*.5)
      if(d>Math.min(153,25+extent*36))continue
      this.sphere.center.set(p.x,p.y+height*.48,p.z);this.sphere.radius=p.radius+height+4
      if(camera&&!this.frustum.intersectsSphere(this.sphere)&&!(height>1.5&&d<18+height*2.5))continue
      visible.push({p,d,score:d/(1+Math.sqrt(extent)*.8)})
    }
    visible.sort((a,b)=>a.score-b.score)
    const lists=new Map<string,{geo:T.BufferGeometry,items:Dressing[]}>()
    let triangles=0
    for(const {p,d} of visible){
      const source=this.models.get(p.kind)
      if(!source)continue
      let geo=source
      if(d>12+Math.max(p.radius,p.asset.height*p.scale)*3){
        if(!this.distant.has(p.kind))this.distant.set(p.kind,distantGeometry(source))
        geo=this.distant.get(p.kind)!
      }
      const cost=(geo.index?.count??geo.attributes.position.count)/3
      if(triangles+cost>520000)continue
      triangles+=cost
      const key=geo===source?p.kind:p.kind+'_lod'
      let list=lists.get(key)
      if(!list){list={geo,items:[]};lists.set(key,list)}
      list.items.push(p)
    }
    for(const [kind,batch] of this.batches)batch.visible=lists.has(kind)
    const pose=new T.Object3D()
    for(const [key,{geo,items}] of lists){
      let mesh=this.batches.get(key)
      if(!mesh||mesh.instanceMatrix.count<items.length){
        if(mesh){mesh.removeFromParent();mesh.dispose()}
        mesh=new T.InstancedMesh(geo,this.material,2**Math.ceil(Math.log2(Math.max(4,items.length))))
        mesh.name=items[0].kind;mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);this.batches.set(key,mesh);this.group.add(mesh)
      }
      const asset=items[0].asset
      mesh.castShadow=asset.height>1.35&&asset.layer!=='ground_cover'
      mesh.receiveShadow=true;mesh.visible=true;mesh.count=items.length
      items.forEach((p,i)=>{
        pose.position.set(p.x,p.y,p.z);pose.rotation.set(p.tiltX,p.angle,p.tiltZ,'ZXY')
        pose.scale.setScalar(p.scale);pose.updateMatrix();mesh.setMatrixAt(i,pose.matrix)
      })
      mesh.instanceMatrix.needsUpdate=true;mesh.computeBoundingSphere()
    }
  }
  dispose(){
    for(const mesh of this.batches.values())mesh.dispose()
    for(const [id,g] of this.distant)if(g!==this.models.get(id))g.dispose()
    this.group.removeFromParent();this.tiles.clear();this.batches.clear();this.distant.clear()
  }
}
