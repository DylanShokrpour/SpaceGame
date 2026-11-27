import * as T from 'three'
import {worldIds,createSurface} from './surface.ts'
import {Controller} from './player/controller.ts'
import {makeSky} from './dreams/sky.ts'
import {lightingFor} from './dreams/lighting.ts'
import {RealmLandscape} from './terrain/realmLandscape.ts'
import {GroundLightning} from './dreams/groundLightning.ts'
import {random} from './generation/noise.ts'
async function preview(){
  const query=new URLSearchParams(location.search)
  const id=query.get('world')??worldIds[0], seed=query.get('seed')??'landing-1'
  const select=document.querySelector('select')!
  for(const key of worldIds)select.add(new Option(key,key,false,key===id))
  document.querySelector('input')!.value=seed
  const {world,land,realm,landmarks,models}=await createSurface(id,seed)
  const camera=new T.PerspectiveCamera(65,1,.1,1600)
  const player=new Controller(camera,world,land,landmarks)
  if(models)await landmarks.build(s=>player.teleport(s),models)
  const scene=new T.Scene(),renderer=new T.WebGLRenderer({antialias:true}),sky=makeSky()
  const light=lightingFor(world),sun=new T.DirectionalLight(light.sun,light.direct)
  sun.position.copy(light.direction).multiplyScalar(100)
  const hemi=new T.HemisphereLight(light.fill,light.bounce,realm?1.42:light.ambient)
  scene.add(sun,hemi,land.group,landmarks.group,sky.mesh)
  const u=sky.uniforms
  u.zenith.value.set(realm?.sky??light.sky);u.horizonColor.value.set(realm?.haze??light.haze)
  u.sun.value.copy(light.direction);u.night.value=realm?.id?0.05:light.night
  u.submerged.value=Number(id==='DrownedKingdom');u.planet.value=Number(id==='AlienWilderness')
  u.weather.value=id==='Stormlands'?2:id==='GardenAfterRain'?1:0
  scene.fog=new T.FogExp2(u.horizonColor.value,id==='DrownedKingdom'?.019:light.fog)
  renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=light.exposure
  document.body.append(renderer.domElement)
  const resize=()=>{renderer.setSize(innerWidth,innerHeight);camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix()}
  resize();addEventListener('resize',resize)
  renderer.domElement.onclick=()=>void renderer.domElement.requestPointerLock()
  onmousemove=e=>{if(document.pointerLockElement)player.look(e.movementX,e.movementY)}
  onkeydown=e=>{if(document.pointerLockElement){player.keys.add(e.code);if(e.code==='Space')player.jump()}}
  onkeyup=e=>player.keys.delete(e.code);onblur=()=>player.keys.clear()
  const terrain=land instanceof RealmLandscape?land.terrain:land
  const bolt=id==='Stormlands'?new GroundLightning():undefined
  if(bolt)scene.add(bolt.group)
  let previous=performance.now(),time=0,strike=0,next=2,age=Infinity
  land.stream(world.spawn.x,world.spawn.z,9,camera)
  document.querySelector('#status')!.textContent='Click terrain to walk · WASD · Space to jump'
  renderer.setAnimationLoop(now=>{
    const dt=Math.min(.05,(now-previous)/1000);previous=now;time+=dt
    player.update(dt);const {x,z}=camera.position;land.stream(x,z,3,camera)
    if(land instanceof RealmLandscape)land.update(time,dt)
    if(terrain){terrain.time.value=time;terrain.waterStyle.uniforms.horizon.value.copy(u.horizonColor.value);terrain.waterStyle.uniforms.skyTint.value.copy(u.zenith.value)}
    if(bolt && land instanceof RealmLandscape){
      age+=dt
      if(time>=next){strike++;bolt.strike(x+random(world.key,strike,4)*40-20,z-24,land.ground,world.key,strike);age=0;next=time+4+random(world.key,strike,9)*4}
      u.flash.value=Math.exp(-age*5);bolt.update(age,u.flash.value)
    }
    landmarks.update(time,dt);u.clock.value=time;sky.mesh.position.copy(camera.position);renderer.render(scene,camera)
  })
}
preview().catch(e=>{document.querySelector('#status')!.textContent=String(e);console.error(e)})
