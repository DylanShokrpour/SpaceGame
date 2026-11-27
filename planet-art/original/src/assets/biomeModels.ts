import * as T from 'three'
import {GLTFLoader} from 'three/addons/loaders/GLTFLoader.js'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
import catalog from './catalog.json' with {type:'json'}
import {ids,type Theme} from '../generation/biomes.ts'

export const catalogEntries:Record<string,{path:string;name:string;category:string;maxSlope:unknown}>=catalog
export async function readModel(id:string,source?:string){
  const path=source??catalogEntries[id].path
  return new GLTFLoader().loadAsync(import.meta.env.BASE_URL+path)
}
export function paintedMaterial(){
  const material=new T.MeshStandardMaterial({vertexColors:true,roughness:.86,side:T.DoubleSide})
  material.onBeforeCompile=s=>{
    s.vertexShader='attribute vec3 glow; varying vec3 paintGlow;\n'+s.vertexShader.replace('#include <begin_vertex>','#include <begin_vertex>\npaintGlow=glow;')
    s.fragmentShader='varying vec3 paintGlow;\n'+s.fragmentShader.replace('#include <emissivemap_fragment>','#include <emissivemap_fragment>\ntotalEmissiveRadiance+=paintGlow;')
    s.fragmentShader=s.fragmentShader.replace('#include <lights_fragment_end>',`#include <lights_fragment_end>
      #if NUM_DIR_LIGHTS > 0
        float leaf=smoothstep(.005,.065,diffuseColor.g-max(diffuseColor.r,diffuseColor.b)*.82);
        float edge=pow(clamp(1.-abs(dot(normal,normalize(vViewPosition))),0.,1.),2.);
        float back=max(0.,-dot(normal,directionalLights[0].direction));
        reflectedLight.indirectDiffuse+=diffuseColor.rgb*directionalLights[0].color*leaf*(.035+.12*edge)*back;
      #endif`)
  }
  return material
}
// These packs use painted geometry. Flatten static mesh transforms once to
// instance the full exported silhouette and its material colors in one draw.
export async function bake(id:string,source?:string){
  const file=await readModel(id,source),parts:T.BufferGeometry[]=[],materials=new Set<T.Material>()
  file.scene.updateMatrixWorld(true)
  file.scene.traverse(o=>{
    if(!(o instanceof T.Mesh))return
    const m=o.material as T.MeshStandardMaterial,g=o.geometry.clone().applyMatrix4(o.matrixWorld)
    materials.add(m)
    if(!g.attributes.normal)g.computeVertexNormals()
    const paint=g.attributes.color,n=g.attributes.position.count
    const rgb=new Float32Array(n*3),glow=new Float32Array(n*3),c=new T.Color(),em=m.emissive.clone().multiplyScalar(m.emissiveIntensity)
    for(let i=0;i<n;i++){
      c.copy(m.color)
      if(paint){c.r*=paint.getX(i);c.g*=paint.getY(i);c.b*=paint.getZ(i)}
      c.toArray(rgb,i*3);em.toArray(glow,i*3)
    }
    for(const a of Object.keys(g.attributes))if(a!=='normal'&&a!=='position')g.deleteAttribute(a)
    g.setAttribute('color',new T.BufferAttribute(rgb,3));g.setAttribute('glow',new T.BufferAttribute(glow,3))
    if(!g.index)g.setIndex(Array.from({length:n},(_,i)=>i))
    parts.push(g);o.geometry.dispose()
  })
  const result=mergeGeometries(parts)!
  parts.forEach(g=>g.dispose());materials.forEach(m=>m.dispose())
  result.computeBoundingBox();result.computeBoundingSphere();return result
}
// Retain CPU geometry for recently visited kits. Landscape disposal releases
// its GPU buffers; Three uploads them again if a later dream reuses the kit.
const densityCache=new Map<string,Promise<T.BufferGeometry>>()
function cachedDensity(id:string){
  let item=densityCache.get(id)
  if(item)densityCache.delete(id)
  else item=bake(id).catch(error=>{densityCache.delete(id);throw error})
  densityCache.set(id,item)
  if(densityCache.size>52)densityCache.delete(densityCache.keys().next().value!)
  return item
}
export async function loadCollection(t:Theme,density:string[]=[]){
  const groups=[t.canopy,t.groundcover,t.geology,t.banks,t.shallows,t.ruins,t.gate,t.beacon]
  const names=[...new Set([...groups.flatMap(s=>ids(t,s)),...density])],result=new Map<string,T.BufferGeometry>()
  // Limit simultaneous decode allocations for the larger painted meshes.
  for(let i=0;i<names.length;i+=3){
    await Promise.all(names.slice(i,i+3).map(async id=>{result.set(id,await (id.startsWith('ds3_')?cachedDensity(id):bake(id)))}))
  }
  if(t.prefix==='sw'){
    const tree=result.get('sw_cypress_twist')!,moss=await bake('sw_hanging_spanish_moss')
    const positions=tree.attributes.position,anchor=new T.Vector3(0,4,0)
    for(let i=0;i<positions.count;i++){
      const y=positions.getY(i)
      if(y>3.5&&y<4.8&&positions.getX(i)>anchor.x)anchor.fromBufferAttribute(positions,i)
    }
    moss.translate(anchor.x,anchor.y,anchor.z)
    const dressed=mergeGeometries([tree,moss])!
    dressed.computeBoundingBox();dressed.computeBoundingSphere()
    result.set('sw_cypress_twist',dressed);tree.dispose();moss.dispose()
  }
  return result
}

