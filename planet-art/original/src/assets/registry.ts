import * as T from 'three'
import {GLTFLoader,type GLTF} from 'three/addons/loaders/GLTFLoader.js'
import {clone} from 'three/addons/utils/SkeletonUtils.js'
export type Category='environment'|'architecture'|'nature'|'interior'|'dream'|'landmark'|'interactive'
export interface Asset {category:Category,url?:string,scale?:number,yaw?:number,radius:number,biomes?:number[]}
export const assets:Record<string,Asset>={
  door:{category:'interactive',radius:.32}, bell:{category:'landmark',radius:1},
  spire:{category:'environment',radius:2.4,biomes:[0,2,5,6]}
}
const loader=new GLTFLoader(),cache=new Map<string,Promise<GLTF>>()
// Use the glTF exporter's normal Y-up conversion. Yaw here is art direction only.
export async function model(id:string,fallback:()=>T.Object3D){
  const asset=assets[id]
  if(asset?.url){
    const url=asset.url
    try{
      if(!cache.has(url))cache.set(url,loader.loadAsync(url))
      const file=await cache.get(url)!,object=clone(file.scene)
      object.scale.setScalar(asset.scale??1);object.rotation.y=asset.yaw??0
      const mixer=new T.AnimationMixer(object)
      file.animations.forEach(clip=>mixer.clipAction(clip).play())
      return {object,mixer,shared:true}
    }catch{cache.delete(url)}
  }
  return {object:fallback(),mixer:null,shared:false}
}
