import * as T from 'three'
import {random,clamp} from '../generation/noise.ts'
import type {World} from '../generation/world.ts'

type Palette={sun:string,fill:string,bounce:string,sky:string,haze:string,altitude:number,direct:number,ambient:number,fog:number,night:number,bloom:number}
const palette:Record<string,Palette>={
  lf:{sun:'#ffc079',fill:'#b9c4ff',bounce:'#cab496',sky:'#6279c1',haze:'#a99aa8',altitude:20,direct:3.65,ambient:1.20,fog:.0035,night:0,bloom:.13},
  dc:{sun:'#ffdcad',fill:'#a7c0ef',bounce:'#cf906d',sky:'#608fbf',haze:'#c29e89',altitude:29,direct:3.15,ambient:.91,fog:.0030,night:0,bloom:.09},
  fm:{sun:'#f7f5ff',fill:'#99b6ee',bounce:'#c2d7e8',sky:'#5d89b9',haze:'#98afca',altitude:32,direct:2.52,ambient:.98,fog:.0023,night:0,bloom:.065},
  sw:{sun:'#f8cf95',fill:'#a3b8c8',bounce:'#a59a70',sky:'#516f70',haze:'#7a8e83',altitude:24,direct:2.05,ambient:.88,fog:.0048,night:0,bloom:.09},
  tc:{sun:'#ffe5ae',fill:'#b0dafa',bounce:'#e3bf8a',sky:'#258cbe',haze:'#79b5c1',altitude:46,direct:2.92,ambient:1.11,fog:.0025,night:0,bloom:.095},
  vb:{sun:'#ffad7c',fill:'#a6a6cb',bounce:'#a26450',sky:'#674253',haze:'#895f62',altitude:22,direct:2.28,ambient:1.02,fog:.0038,night:.16,bloom:.16},
  bf:{sun:'#accbff',fill:'#8799c7',bounce:'#659d90',sky:'#19394d',haze:'#476e75',altitude:31,direct:1.65,ambient:.85,fog:.0044,night:.64,bloom:.23},
  '':{sun:'#ffdcf5',fill:'#a1b5ee',bounce:'#b397c5',sky:'#453a76',haze:'#8b80ad',altitude:22,direct:1.92,ambient:.93,fog:.0032,night:1,bloom:.17}
}

export function lightingFor(w:World){
  const p={...palette[w.theme?.prefix??'lf']},seed=w.seed.toLowerCase()
  const night=/\b(night|midnight|moonlit|moonlight)\b/.test(seed)
  const golden=/\b(dawn|dusk|sunset|sunrise|golden hour|twilight)\b/.test(seed)
  let elevation=p.altitude+8*(random(w.key,17,31)-.5)
  if(night){
    p.night=Math.max(p.night,.72);p.sun='#bbceff';p.direct*=.78;p.ambient*=.91
    p.sky=new T.Color(p.sky).lerp(new T.Color('#252b52'),.58).getStyle()
    p.haze=new T.Color(p.haze).lerp(new T.Color('#63648a'),.58).getStyle()
  }else if(golden){
    elevation=14+random(w.key,8,4)*5;p.sun='#ffbe85';p.haze=new T.Color(p.haze).lerp(new T.Color('#c3979a'),.44).getStyle()
  }else if(/\b(midday|noon)\b/.test(seed))elevation=57
  if(/\b(mist|misty|fog|foggy|hazy)\b/.test(seed))p.fog*=1.38
  if(/\b(overcast|stormy|cloudy)\b/.test(seed)){p.direct*=.68;p.ambient*=1.16;p.fog*=1.18}
  const bearing=Math.atan2(w.door.x-w.spawn.x,w.door.z-w.spawn.z)
  const side=random(w.key,3,18)<.5?-1:1
  const azimuth=bearing+side*(1.03+.56*random(w.key,5,41))
  const altitude=T.MathUtils.degToRad(elevation)
  const direction=new T.Vector3(Math.sin(azimuth)*Math.cos(altitude),Math.sin(altitude),Math.cos(azimuth)*Math.cos(altitude))
  return {...p,direct:p.direct*1.13,ambient:p.ambient*.89,fog:p.fog*.82,direction,exposure:clamp(.94+p.night*.06,.94,1)}
}

export function shadowRig(sun:T.DirectionalLight){
  const shadow=sun.shadow,span=53,texel=2*span/2048
  shadow.mapSize.set(2048,2048);shadow.radius=1.65;shadow.bias=-.00019;shadow.normalBias=.038
  Object.assign(shadow.camera,{left:-span,right:span,top:span,bottom:-span,near:1,far:245})
  shadow.camera.updateProjectionMatrix();sun.castShadow=true
  const center=new T.Vector3(),right=new T.Vector3(),up=new T.Vector3(),worldUp=new T.Vector3(0,1,0),look=new T.Vector3()
  return (camera:T.PerspectiveCamera,direction:T.Vector3)=>{
    camera.getWorldDirection(look);center.copy(camera.position)
    center.x+=look.x*17;center.z+=look.z*17
    right.crossVectors(worldUp,direction).normalize();up.crossVectors(direction,right)
    for(const axis of [right,up]){
      const d=center.dot(axis);center.addScaledVector(axis,Math.round(d/texel)*texel-d)
    }
    sun.target.position.copy(center);sun.position.copy(center).addScaledVector(direction,129)
  }
}

// Keep low mist attached to the terrain as the camera moves. Existing material
// hooks (vertex paint, foliage motion, water) still run before the fog adjustment.
export function atmosphere(material:T.Material,level:number,strength:number){
  const previous=material.onBeforeCompile.bind(material),key=material.customProgramCacheKey()
  material.customProgramCacheKey=()=>key+'-valley'
  material.onBeforeCompile=(s,r)=>{
    previous(s,r)
    s.uniforms.mistLevel={value:level};s.uniforms.mistAmount={value:strength}
    s.vertexShader='uniform float mistLevel,mistAmount;\n'+s.vertexShader.replace('#include <fog_vertex>',`#include <fog_vertex>
    #ifdef USE_FOG
      float worldY=cameraPosition.y+dot(viewMatrix[1].xyz,mvPosition.xyz);
      float distanceToEye=length(mvPosition.xyz);
      // Delay extinction over the first few metres. Low banks accumulate an
      // additional mist layer; hilltops keep the biome's clear-air density.
      float valley=1.-smoothstep(mistLevel,mistLevel+16.,mix(cameraPosition.y,worldY,.7));
      vFogDepth=max(0.,distanceToEye-12.)*(1.+mistAmount*valley);
    #endif`)
  }
}
