import * as T from 'three'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import {paintedMaterial} from '../assets/biomeModels.ts'
import {ids} from '../generation/biomes.ts'
import {World,N,STEP,CHUNK,SIZE} from '../generation/world.ts'
import {WaterGeometry,oceanRim} from './waterGeometry.ts'
import {waterMaterial} from './waterMaterial.ts'
import {terrainSunlight} from './terrainSunlight.ts'
import {lightingFor} from '../dreams/lighting.ts'
import {fallSpray} from './fallSpray.ts'
import {bedrock,formations} from './formations.ts'
import {GroundFoliage} from './groundFoliage.ts'
import {densityTile,hotGround} from '../generation/density.ts'
import {DensityInstances,hangSporeDrapes} from './densityInstances.ts'
import {smooth,random,noise} from '../generation/noise.ts'
const color=(s:string)=>new T.Color(s)
const grass=color('#90a17d'), forest=color('#597e72'), dry=color('#beaa84'), sand=color('#d5bda0'), wet=color('#688d83'), stone=color('#887f91'), peak=color('#e7ddd8')
const tmp=new T.Color(), cachedColors=new Map<string,T.Color>()
function themeColor(hex:string){if(!cachedColors.has(hex))cachedColors.set(hex,color(hex));return cachedColors.get(hex)!}
function tint(w:World,i:number){
  const h=w.height[i],m=w.moisture[i],s=w.slope[i]
  if(w.theme){
    const t=w.theme,x=i%N*STEP,z=Math.floor(i/N)*STEP
    const coast=1-smooth(w.sea+2,w.sea+(t.prefix==='tc'?14:5),h)
    const path=(1-smooth(1.5,3.8,w.pathDistance(x,z)))*(1-smooth(.28,.65,s))
    const patch=noise(w.key+18,x/11,z/11)
    return tmp.set(t.ground).offsetHSL(.012*patch,.05*patch,.033*patch).lerp(themeColor(t.rock),smooth(.25,.91,s))
      .lerp(themeColor(t.sand),Math.max(coast,path*.69)).multiplyScalar(.94+.08*m+.05*random(w.key,i,0))
  }
  return tmp.copy(dry).lerp(grass,smooth(.24,.56,m)).lerp(forest,smooth(.46,.8,m))
    .lerp(wet,smooth(.73,.95,m)*(1-smooth(.18,.5,s)))
    .lerp(sand,1-smooth(w.sea+1,w.sea+7,h)).lerp(stone,Math.max(smooth(.35,.94,s),smooth(45,70,h)))
    .lerp(peak,smooth(66,96,h)*(1-smooth(.6,1.7,s)))
    .multiplyScalar(.94+.1*random(w.key,i%N,Math.floor(i/N),19))
}
function geometry(pos:number[],colors:number[],indices?:number[],normals?:number[]){
  const g=new T.BufferGeometry()
  g.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  if(indices)g.setIndex(indices)
  if(normals)g.setAttribute('normal',new T.Float32BufferAttribute(normals,3))
  else g.computeVertexNormals()
  return g
}
type Part=[T.BufferGeometry,string,number,number,number,number?,number?,number?]
function prototype(parts:Part[]){
  const all=parts.map(([source,c,x,y,z,sx=1,sy=1,sz=1])=>{
    const g=source.index?source.toNonIndexed():source
    if(g!==source)source.dispose()
    g.deleteAttribute('uv');g.scale(sx,sy,sz);g.translate(x,y,z)
    const colors=new Float32Array(g.attributes.position.count*3),rgb=color(c)
    for(let k=0;k<colors.length;k+=3)rgb.toArray(colors,k)
    g.setAttribute('color',new T.BufferAttribute(colors,3));return g
  })
  const merged=mergeGeometries(all)!
  all.forEach(g=>g.dispose());return merged
}
function shapes(){
  const cone=(r:number,h:number,n=7)=>new T.ConeGeometry(r,h,n)
  const ball=(r:number)=>new T.IcosahedronGeometry(r,0)
  const trunk=():Part=>[new T.CylinderGeometry(.15,.28,3.5,6),'#56494b',0,1.75,0]
  return new Map<string,T.BufferGeometry>([
    ['pine',prototype([trunk(),[cone(1.75,4),'#315951',0,3.2,0],[cone(1.35,3.7),'#41695f',0,4.6,0],[cone(.95,3),'#52776c',0,5.9,0]])],
    ['tree',prototype([trunk(),[ball(2),'#657c70',0,3.8,0,1,.88,1],[ball(1.45),'#819384',1,4.35,.4],[ball(1.2),'#546e64',-.9,3.15,0]])],
    ['rock',prototype([[ball(1),'#89828e',0,.5,0,1.25,1,1]])],
    ['shrub',prototype([[ball(.85),'#6f816e',0,.52,0,1,.83,1]])],
    ['mushroom',prototype([[cone(.13,.6),'#dfc3a6',0,.3,0],[cone(.46,.33),'#c78883',0,.66,0]])],
    ['log',prototype([[new T.CylinderGeometry(.28,.36,2.7,7).rotateZ(Math.PI/2),'#78665a',0,.26,0]])],
    ...['grass','flowers','reeds'].map((k):[string,T.BufferGeometry]=>{
      const parts:Part[]=[]
      for(let i=0;i<5;i++){
        const x=Math.sin(i*2.4)*.35,z=Math.cos(i*2.4)*.35,h=(k==='reeds'?1.65:.57)*(.8+i*.08)
        parts.push([cone(.11,h,3),'#758967',x,h*.46,z])
        if(k==='flowers')parts.push([ball(.1),'#f4c69f',x,h,z])
      }
      return [k,prototype(parts)]
    })
  ])
}
export class Landscape {
  group=new T.Group();tiles=new Map<string,T.Group>(); far=new Map<string,T.Mesh>()
  land=new T.MeshStandardMaterial({vertexColors:true,roughness:1})
  plants=new T.MeshStandardMaterial({vertexColors:true,flatShading:true,roughness:.94})
  models:Map<string,T.BufferGeometry>; time={value:0}; waterStyle:ReturnType<typeof waterMaterial>
  solids=new Map<string,{x:number,z:number,r:number}[]>()
  w:World
  sunlight:Float32Array
  foliage:GroundFoliage
  density:DensityInstances
  cover=new Map<string,T.Group>()
  realmGroundCover=false
  private terrainOnly:boolean
  constructor(w:World,collection?:Map<string,T.BufferGeometry>,terrainOnly=false,submerged=false){
    this.terrainOnly=terrainOnly
    this.sunlight=terrainSunlight(w,lightingFor(w).direction)
    this.w=w;this.models=new Map(collection??shapes())
    this.models.set('bedrock',bedrock(w));this.foliage=new GroundFoliage(w,this.time)
    if(collection){this.plants.dispose();this.plants=paintedMaterial()}
    this.density=new DensityInstances(this.models,this.plants);this.group.add(this.density.group)
    this.land.onBeforeCompile=s=>{
      s.uniforms.snowCover={value:/snow|wintry/i.test(w.seed)&&w.theme?.prefix!=='fm'?1:0}
      s.uniforms.rockStyle={value:w.theme?.prefix==='vb'?2:w.theme?.prefix==='dc'?1:0}
      s.uniforms.bedTint={value:new T.Color(({fm:'#647889',vb:'#39343c',lf:'#85877c',dc:'#cf8964',bf:'#54695e',sw:'#656454',tc:'#aaa990','':'#776e99'} as Record<string,string>)[w.theme?.prefix??'lf'])}
      s.vertexShader='attribute float solarVisibility; varying float terrainLight; attribute float wetBank; varying float damp; varying vec3 terrainPoint; varying vec3 terrainNormal;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\nterrainLight=solarVisibility;terrainPoint=position;terrainNormal=normal;damp=wetBank;')
      s.fragmentShader=`float pigmentHash(vec3 p){
        p=fract(p*.1031);p+=dot(p,p.yzx+33.33);return fract((p.x+p.y)*p.z);
      }
      float mineral(vec3 p){
        vec3 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
        vec4 a=vec4(pigmentHash(i),pigmentHash(i+vec3(1,0,0)),pigmentHash(i+vec3(0,1,0)),pigmentHash(i+vec3(1,1,0)));
        i.z+=1.;
        vec4 b=vec4(pigmentHash(i),pigmentHash(i+vec3(1,0,0)),pigmentHash(i+vec3(0,1,0)),pigmentHash(i+vec3(1,1,0)));
        vec4 layers=mix(a,b,f.z);return mix(mix(layers.x,layers.y,f.x),mix(layers.z,layers.w,f.x),f.y);
      }
      uniform float snowCover; varying float terrainLight; varying float damp; uniform vec3 bedTint; uniform float rockStyle; varying vec3 terrainPoint; varying vec3 terrainNormal;\n`+s.fragmentShader.replace('#include <color_fragment>',`#include <color_fragment>
        diffuseColor.rgb*=mix(vec3(1.),vec3(.64,.73,.78),smoothstep(.18,.92,damp));
        vec3 q=terrainPoint;
        vec3 face=normalize(terrainNormal);
        float exposure=1.-smoothstep(.57,.92,face.y);
        float block=mineral(q*.043);
        vec3 bedding=vec3(q.x*.025,q.y*.11+q.z*.009+block*.8,q.z*.031);
        float vein=mineral(bedding);
        float fracture=mineral(q*vec3(.16,.044,.14)+block);
        float crack=(1.-smoothstep(.008,.055,abs(fracture-.51)))*smoothstep(.38,.66,block);
        vec3 stone=bedTint*(.74+.38*block+.21*vein-.18*crack);
        if(rockStyle==1.)stone*=mix(vec3(1.),vec3(1.14,.81,.64),smoothstep(.45,.72,vein));
        diffuseColor.rgb=mix(diffuseColor.rgb,stone,exposure*.95);
        diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.72,.84,.9),snowCover*smoothstep(.48,.87,face.y)*(.72+.20*block));
        if(rockStyle==2.){
          vec2 fault=q.xz+vec2(q.y*.31,-q.y*.14);
          fault+=1.1*abs(fract(fault.yx*.13)-.5);
          float joint=min(abs(sin(dot(fault,vec2(.24,.12)))),abs(sin(dot(fault,vec2(-.13,.20)))));
          float field=.5+.5*sin(q.x*.073+q.z*.052)*cos(q.z*.09);
          float heat=smoothstep(.54,.74,field);
          totalEmissiveRadiance+=heat*(vec3(2.35,.37,.026)*(1.-smoothstep(.018,.08,joint))+vec3(.19,.031,.005)*(1.-smoothstep(.06,.20,joint)));
        }
      `).replace('#include <lights_fragment_end>',`#include <lights_fragment_end>
        reflectedLight.directDiffuse*=terrainLight;
        reflectedLight.directSpecular*=terrainLight;`)
    }
    const water=new WaterGeometry(w)
    this.waterStyle=waterMaterial(w,this.models,this.time,water.spray)
    const addWater=(g:T.BufferGeometry)=>{
      if(submerged){g.dispose();return}
      const mesh=new T.Mesh(g,this.waterStyle.material);mesh.renderOrder=1;mesh.receiveShadow=true;this.group.add(mesh)
    }
    for(let z=0;z<(N-1)/CHUNK;z++)for(let x=0;x<(N-1)/CHUNK;x++){
      let relief=0
      for(let dz=2;dz<CHUNK;dz+=4)for(let dx=2;dx<CHUNK;dx+=4)
        relief=Math.max(relief,w.slope[(z*CHUNK+dz)*N+x*CHUNK+dx])
      const stride=water.needsFineTerrain(x,z)?1:relief>1.15?2:4
      const m=this.terrain(x,z,stride);this.far.set(x+','+z,m);this.group.add(m)
      const surface=water.tile(x,z,stride);if(surface)addWater(surface)
    }
    addWater(oceanRim(SIZE,w.sea))
    if(!submerged&&water.spray.length)this.group.add(fallSpray(water.spray,this.time,this.waterStyle.uniforms.sunTint))
  }
  terrain(cx:number,cz:number,stride:number){
    const {w}=this,p:number[]=[],c:number[]=[],idx:number[]=[],norm:number[]=[]
    const ids=new Map<number,number>(),damp:number[]=[],illumination:number[]=[]
    const vertex=(a:number,b:number)=>{
      const key=b*(CHUNK+1)+a,existing=ids.get(key)
      if(existing!==undefined)return existing
      const id=p.length/3;ids.set(key,id)
      const x=cx*CHUNK+a,z=cz*CHUNK+b,i=z*N+x
      let wet=w.water[i]?1:0
      if(!wet)for(const j of [i-N,i+N,i-1,i+1]){
        if(j>=0&&j<N*N&&Math.abs(i%N-j%N)<=1&&w.water[j])wet=Math.max(wet,.54*(1-smooth(0,.85,Math.abs(w.height[i]-w.surface[j]))))
      }
      illumination.push(this.sunlight[i]);damp.push(wet)
      p.push(x*STEP,w.height[i],z*STEP);tint(w,i).toArray(c,c.length)
      const n=new T.Vector3(w.height[z*N+Math.max(x-1,0)]-w.height[z*N+Math.min(N-1,x+1)],2*STEP,w.height[Math.max(0,z-1)*N+x]-w.height[Math.min(N-1,z+1)*N+x]).normalize()
      norm.push(n.x,n.y,n.z)
      return id
    }
    for(let b=0;b<CHUNK;b+=stride)for(let a=0;a<CHUNK;a+=stride){
      const A=vertex(a,b),B=vertex(a+stride,b),C=vertex(a,b+stride),D=vertex(a+stride,b+stride)
      if(stride===1&&w.riverDiagonal((cz*CHUNK+b)*N+cx*CHUNK+a)){idx.push(A,C,D,A,D,B);continue}
      if(stride===1||(a>0&&b>0&&a+stride<CHUNK&&b+stride<CHUNK)){idx.push(A,C,B,B,C,D);continue}
      const edge=[A]
      if(a===0)for(let d=1;d<stride;d++)edge.push(vertex(a,b+d))
      edge.push(C)
      if(b+stride===CHUNK)for(let d=1;d<stride;d++)edge.push(vertex(a+d,b+stride))
      edge.push(D)
      if(a+stride===CHUNK)for(let d=1;d<stride;d++)edge.push(vertex(a+stride,b+stride-d))
      edge.push(B)
      if(b===0)for(let d=1;d<stride;d++)edge.push(vertex(a+stride-d,b))
      const mid=vertex(a+stride/2,b+stride/2)
      for(let k=0;k<edge.length;k++)idx.push(mid,edge[k],edge[(k+1)%edge.length])
    }
    const mesh=new T.Mesh(geometry(p,c,idx,norm),this.land);mesh.geometry.setAttribute('solarVisibility',new T.Float32BufferAttribute(illumination,1));mesh.geometry.setAttribute('wetBank',new T.Float32BufferAttribute(damp,1));mesh.receiveShadow=true;return mesh
  }
  load(cx:number,cz:number){
    const key=cx+','+cz,g=new T.Group();const terrain=this.terrain(cx,cz,1);terrain.castShadow=true;g.add(terrain)
    if(this.terrainOnly){this.tiles.set(key,g);this.group.add(g);this.far.get(key)!.visible=false;return}
    const base=this.w.props(cx,cz),solid:{x:number,z:number,r:number}[]=[]
    const dressing=densityTile(this.w,cx,cz,base).filter(p=>this.models.has(p.kind))
    hangSporeDrapes(this.w,this.models,base,dressing)
    this.density.set(key,dressing)
    const props=base.concat(formations(this.w,cx,cz).filter(p=>!dressing.some(d=>(d.asset.layer==='terrain_support'||d.asset.layer==='geology'&&d.asset.height*d.scale>1)&&Math.hypot(d.x-p.x,d.z-p.z)<d.radius+p.scale)))
    for(const p of dressing){
      if(/none|noncollision|no character collision/i.test(p.asset.solid)||p.asset.solid==='[]'||p.asset.snap!=='see_ground_anchor_and_habitat_notes')continue
      const tree=p.asset.layer==='canopy_or_plant_structure'
      if((tree||p.asset.layer==='geology'||p.asset.layer==='terrain_support')&&p.asset.height*p.scale>1.1)
        solid.push({x:p.x,z:p.z,r:Math.min(p.asset.width,p.asset.length)*p.scale*(tree?.095:.32)})
    }
    for(const [kind,model] of this.models){
      if(kind.startsWith('ds3_'))continue
      const list=props.filter(p=>p.kind===kind&&!(this.w.theme?.prefix==='vb'&&/bracken|lichen|grass/.test(kind)&&hotGround(this.w,p.x,p.z)))
      if(!list.length)continue
      const inst=new T.InstancedMesh(model,this.plants,list.length),obj=new T.Object3D()
      list.forEach((p,i)=>{
        const idx=this.w.index(p.x,p.z),float=/duckweed|lilies|floe/.test(kind)
        obj.position.set(p.x,float?this.w.surface[idx]+.04:this.w.ground(p.x,p.z)-.07,p.z);obj.rotation.y=p.angle;obj.scale.setScalar(p.scale);obj.updateMatrix();inst.setMatrixAt(i,obj.matrix)
        if(kind==='bedrock')solid.push({x:p.x,z:p.z,r:p.scale*.96})
        if(this.w.theme&&model.boundingBox){
          const t=this.w.theme,canopy=ids(t,t.canopy).includes(kind),stone=ids(t,t.geology).includes(kind)
          if(canopy||stone){const size=model.boundingBox.getSize(new T.Vector3());solid.push({x:p.x,z:p.z,r:Math.min(2.2,Math.min(size.x,size.z)*(canopy?.09:.33))*p.scale})}
        }
        if(['tree','pine','rock','log'].includes(kind))solid.push({x:p.x,z:p.z,r:(kind==='rock'?1.12:kind==='log'?1.25:.28)*p.scale})
      })
      const theme=this.w.theme
      inst.castShadow=kind==='bedrock'||(theme?ids(theme,[theme.canopy,theme.geology,theme.ruins].join(' ')).includes(kind):['tree','pine','rock'].includes(kind))
      inst.receiveShadow=true;g.add(inst)
    }
    this.solids.set(key,solid);this.tiles.set(key,g);this.group.add(g);this.far.get(key)!.visible=false
  }
  private settledX=Infinity
  private settledZ=Infinity
  stream(x:number,z:number,budget=3,camera?:T.PerspectiveCamera){
    if(this.settledX===x&&this.settledZ===z){
      this.density.update(camera?.position.x??x,camera?.position.z??z,camera)
      return
    }
    this.settledX=Infinity;this.settledZ=Infinity
    const cx=Math.floor(x/(CHUNK*STEP)),cz=Math.floor(z/(CHUNK*STEP)),need:{a:number,b:number,d:number}[]=[]
    for(let b=cz-3;b<=cz+3;b++)for(let a=cx-3;a<=cx+3;a++){
      const key=a+','+b
      if(this.far.has(key)&&!this.tiles.has(key))need.push({a,b,d:(a-cx)**2+(b-cz)**2})
    }
    need.sort((a,b)=>a.d-b.d).slice(0,budget).forEach(t=>this.load(t.a,t.b))
    let built=0
    const span=CHUNK*STEP
    for(const key of this.tiles.keys()){
      const [a,b]=key.split(',').map(Number),d=Math.hypot((a+.5)*span-x,(b+.5)*span-z)
      const grass=this.cover.get(key)
      if(grass&&d>125){this.drop(grass);this.cover.delete(key)}
      else if((!this.terrainOnly||this.realmGroundCover)&&!grass&&d<112&&built<budget){const tile=this.foliage.tile(a,b);this.cover.set(key,tile);this.group.add(tile);built++}
    }
    for(const [key,g] of this.tiles){
      const [a,b]=key.split(',').map(Number)
      if(Math.abs(a-cx)>4||Math.abs(b-cz)>4){this.drop(g);this.tiles.delete(key);this.solids.delete(key);this.density.remove(key);this.far.get(key)!.visible=true}
    }
    if(need.length<=budget&&built<budget){this.settledX=x;this.settledZ=z}
    this.density.update(camera?.position.x??x,camera?.position.z??z,camera)
  }
  blocked(x:number,z:number){
    for(const list of this.solids.values())for(const p of list)if((x-p.x)**2+(z-p.z)**2<(p.r+.32)**2)return true
    return false
  }
  drop(g:T.Group){
    for(const m of g.children as T.Mesh[]){if(m instanceof T.InstancedMesh)m.dispose();else m.geometry.dispose()}
    g.removeFromParent()
  }
  dispose(){
    this.density.dispose()
    this.cover.forEach(g=>this.drop(g));this.cover.clear();this.foliage.dispose()
    this.tiles.forEach(g=>this.drop(g))
    this.group.traverse(o=>{if(o instanceof T.Mesh||o instanceof T.Points){o.geometry.dispose();if(o.material!==this.land&&o.material!==this.waterStyle.material)o.material.dispose()}})
    this.models.forEach(g=>g.dispose());this.plants.dispose();this.land.dispose();this.waterStyle.dispose();this.group.clear()
  }
}
