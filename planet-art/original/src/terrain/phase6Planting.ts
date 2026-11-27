import * as T from 'three'
import {bake,paintedMaterial} from '../assets/biomeModels.ts'
import {noise,random} from '../generation/noise.ts'
import type {World} from '../generation/world.ts'
import type {Realm} from '../generation/realms.ts'
import {path6,type Asset} from './phase6.ts'

export class Planting{
  group=new T.Group()
  private shapes=new Map<Asset,T.BufferGeometry>()
  private material=paintedMaterial()
  private tiles=new Map<string,{group:T.Group,near:boolean}>()
  private bands:Asset[][]=[[],[],[]]
  constructor(private w:World,private realm:Realm,private ox:number,private oz:number,
    private suitable:(x:number,z:number,radius:number)=>boolean,private nearStructure:(x:number,z:number)=>boolean,private ground:(x:number,z:number)=>number){}
  async load(rows:Asset[]){
    const layers=[[],[],[]] as Asset[][]
    for(const a of rows){
      if(a.sockets||a.kind==='vine'&&this.realm.form!=='islands'||/wall.mount|wall.face|vertical masonry|ceiling/.test(a.site))continue
      layers[a.height>=3&&/tree|canopy|conifer|palm|cherry|crown/.test(a.kind)?2:a.height>=.85?1:0].push(a)
    }
    for(const [i,list] of layers.entries()){
      const rank=list.map((a,k)=>({a,r:random(this.w.key,k,i,683)})).sort((a,b)=>a.r-b.r)
      const pick=rank.map(v=>v.a)
      await Promise.all(pick.map(async a=>{this.shapes.set(a,await bake(a.id,path6(a)))}))
      this.bands[i]=pick
    }
  }
  private readyCell=''
  stream(px:number,pz:number,budget:number){
    const i=Math.round((px-this.ox)/27),j=Math.round((pz-this.oz)/27)
    const cell=i+','+j
    if(this.readyCell===cell)return
    this.readyCell=''
    const todo=[]
    for(let dz=-3;dz<=3;dz++)for(let dx=-3;dx<=3;dx++){
      const x=i+dx,z=j+dz,key=x+','+z,near=dx*dx+dz*dz<=3,prior=this.tiles.get(key)
      if(!prior||near!==prior.near)todo.push({x,z,key,near,d:dx*dx+dz*dz})
    }
    for(const t of todo.sort((a,b)=>a.d-b.d).slice(0,budget)){
      this.drop(t.key)
      const group=this.tile(t.x,t.z,t.near)
      this.group.add(group);this.tiles.set(t.key,{group,near:t.near})
    }
    if(todo.length<=budget)this.readyCell=cell
    for(const key of this.tiles.keys()){const [x,z]=key.split(',').map(Number);if(Math.abs(x-i)>4||Math.abs(z-j)>4)this.drop(key)}
  }
  private tile(i:number,j:number,near:boolean){
    const out=new T.Group(),instances=new Map<Asset,T.Matrix4[]>(),obj=new T.Object3D()
    const X=this.ox+i*27,Z=this.oz+j*27,r=(n:number)=>random(this.w.key,i,j,n)
    const town=['plaza','city'].includes(this.realm.form),island=this.realm.form==='islands'
    const lush=['garden','wild','islands','submerged'].includes(this.realm.form)
    const region=noise(this.w.key+92,X/56,Z/56)
    const fair=this.realm.form==='plaza'
    const patches=fair?12:lush?(region<-.48?3:8):4
    for(let patch=0;patch<patches;patch++){
      const k=patch*5000
      // Lay the fair gardens in the four lots between the paths.
      const cx=X+(fair?(patch%2?1:-1)*(7+r(k+1)*4):(r(k+1)-.5)*24)
      const cz=Z+(fair?(patch%4<2?1:-1)*(7+r(k+2)*4):(r(k+2)-.5)*24)
      const shelter=noise(this.w.key+92,cx/56,cz/56)
      const builtEdge=town&&this.nearStructure(cx,cz)
      if(town&&!fair&&!builtEdge&&r(k+9)>.52)continue
      const amount=fair?(near?24:9):near?(lush?30:17):(lush?13:7)
      for(let n=0;n<amount;n++){
        const key=k+15+n*11,angle=r(key)*Math.PI*2,d=Math.sqrt(r(key+1))*(lush?8:4.8)
        const x=cx+d*Math.cos(angle),z=cz+d*Math.sin(angle),at=this.w.index(x,z)
        if(x<1||z<1||x>959||z>959)continue
        if(!island&&(this.realm.form!=='submerged'&&this.w.water[at]||this.w.slope[at]>.82))continue
        const band=n===0&&patch%2===0&&shelter>-.4?2:n%4===1?1:0,pool=this.bands[band]
        const rad=band===2?.55:.28
        if(town&&(Math.abs(x-X-27*Math.round((x-X)/27))<4.25+rad||Math.abs(z-Z-27*Math.round((z-Z)/27))<4.25+rad))continue
        if(!this.suitable(x,z,rad)||!island&&this.w.pathDistance(x,z)<1.8)continue
        const shore=!island&&[[6,0],[-6,0],[0,6],[0,-6]].some(([dx,dz])=>this.w.water[this.w.index(x+dx,z+dz)])
        const start=Math.floor(r(key+2)*pool.length)
        let a:Asset|undefined
        for(let m=0;m<pool.length;m++){
          const candidate=pool[(start+m)%pool.length],site=candidate.site
          if(/shore|waterline|stream edge|water margin/.test(site)&&!shore&&this.realm.form!=='submerged')continue
          if(/ruin base|ruin perimeter|foot of wall|foundation edge/.test(site)&&!builtEdge&&!this.nearStructure(x,z))continue
          if(/shaded|forest floor|woodland understory/.test(site)&&shelter<-.15||/sunny|clearing|sunlit/.test(site)&&shelter>.38)continue
          if(this.realm.form!=='submerged'&&!island&&this.ground(x,z)<this.w.sample(this.w.surface,x,z)-.02)continue
          if(/jardiniere|planter|bowl/.test(candidate.id)&&[[1,0],[-1,0],[0,1],[0,-1]].some(([dx,dz])=>this.w.water[this.w.index(x+dx,z+dz)]))continue
          if(/underside|underhang|rim add-on|side outcrop|pendant cliff/.test(site)&&(!island||[[3,0],[-3,0],[0,3],[0,-3]].every(([dx,dz])=>this.suitable(x+dx,z+dz,0))))continue
          a=candidate;break
        }
        if(!a)continue
        const below=/underside|underhang/.test(a.site)
        const [lo,hi]=a.scale
        obj.scale.setScalar(lo+(hi-lo)*r(key+3));obj.rotation.y=angle
        obj.position.set(x,this.ground(x,z)-(below?5:0),z);obj.updateMatrix()
        if(!instances.has(a))instances.set(a,[])
        instances.get(a)!.push(obj.matrix.clone())
      }
    }
    for(const [a,items] of instances){
      const mesh=new T.InstancedMesh(this.shapes.get(a)!,this.material,items.length)
      mesh.name=a.id;items.forEach((m,i)=>mesh.setMatrixAt(i,m));mesh.castShadow=a.height>1.3;mesh.receiveShadow=true;out.add(mesh)
    }
    return out
  }
  private drop(key:string){const t=this.tiles.get(key);if(!t)return;t.group.removeFromParent();t.group.traverse(o=>{if(o instanceof T.InstancedMesh)o.dispose()});this.tiles.delete(key)}
  dispose(){for(const k of this.tiles.keys())this.drop(k);this.shapes.forEach(g=>g.dispose());this.material.dispose()}
}
