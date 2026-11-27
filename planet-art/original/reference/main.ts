import {random} from './generation/noise.ts'
import {GroundLightning} from './dreams/groundLightning.ts'
import {requestedWords} from './generation/vocabulary.ts'
import {soundtrack} from './soundtrack'
import {composer} from './dreamComposer'
import * as T from 'three'
import './style.css'
import './title.css'
import {titleMenu} from './titleMenu'
import {World,SIZE,biomeNames} from './generation/world.ts'
import {Landscape} from './terrain/landscape.ts'
import {Landmarks} from './dreams/landmarks.ts'
import {chooseDream,realms,usesInkStyle} from './generation/realms.ts'
import {RealmLandscape} from './terrain/realmLandscape.ts'
import {themes} from './generation/biomes.ts'
import {loadCollection} from './assets/biomeModels.ts'
import {densityPools} from './generation/density.ts'
import {lightingFor,shadowRig,atmosphere} from './dreams/lighting.ts'
import {lightFinish} from './dreams/lightFinish.ts'
import {makeSky} from './dreams/sky.ts'
import {Controller} from './player/controller.ts'
const el=<E extends HTMLElement=HTMLElement>(id:string)=>document.getElementById(id) as E
const canvas=el<HTMLCanvasElement>('view'),panel=el<HTMLDialogElement>('panel'),body=el('panelBody')
const veil=el('transition'),prompt=el('prompt')
function transition(on:boolean,msg='Forming the landscape…'){veil.textContent=msg;veil.classList.toggle('visible',on)}
function fail(e:unknown){console.error(e);transition(true,'Could not display the dream. '+(e instanceof Error?e.message:String(e)))}
async function start(){
  const renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'})
  renderer.setPixelRatio(Math.min(devicePixelRatio,1.6))
  renderer.toneMapping=T.ACESFilmicToneMapping;renderer.toneMappingExposure=1.1
  const scene=new T.Scene(),camera=new T.PerspectiveCamera(64,1,.12,2300)
  const fog=new T.FogExp2('#c5aaa5',.004);scene.fog=fog
  const sky=makeSky();scene.add(sky.mesh)
  const sun=new T.DirectionalLight('#ffdcab',2.25);const ambient=new T.HemisphereLight('#ece4db','#7f8e89',1.8);scene.add(sun,sun.target,ambient)
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFShadowMap;sun.castShadow=true
  const aimShadow=shadowRig(sun),finish=lightFinish(renderer)
  let lighting:ReturnType<typeof lightingFor>,lastShadow=-Infinity
  sun.shadow.autoUpdate=false
  function resize(){renderer.setSize(innerWidth,innerHeight,false);camera.aspect=innerWidth/innerHeight;camera.updateProjectionMatrix()}
  resize();addEventListener('resize',resize)
  let world:World,land:Landscape|RealmLandscape,dream:Landmarks,player:Controller
  let mode:'menu'|'playing'|'paused'|'loading'='loading',time=0,last=0,drag=false,busy=false
  const frame=()=>new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()))
  const randomSeed=()=>Array.from(crypto.getRandomValues(new Uint32Array(2)),n=>n.toString(36)).join('-')
  const slides=titleMenu(),music=soundtrack()
  let strikeIn=0,strikeAge=Infinity,strikeNumber=0,thunderDelay=0
  let lightning:GroundLightning|undefined
  const viewDirection=new T.Vector3()
  const reducedMotion=matchMedia('(prefers-reduced-motion: reduce)')
  let replaySeed='',inkStyle=false
  function fresh(description:string,variation=randomSeed()){
    return generate('dream-v1:'+JSON.stringify([description,variation]))
  }
  function showMenu(){
    panel.close()
    mode='menu'
    el('hud').hidden=true
    slides.show();music.menu()
    transition(false)
  }
  function play(){
    panel.close();last=performance.now();mode='playing';player.active=true;el('hud').hidden=false;el('menu').hidden=true
    canvas.focus()
    if(!document.pointerLockElement)try{const lock=canvas.requestPointerLock?.();if(lock)lock.catch(()=>{})}catch{}
  }
  async function generate(token:string){
    let seed=token
    if(token.startsWith('dream-v1:')){
      try{
        const pair=JSON.parse(token.slice(9))
        if(Array.isArray(pair)&&pair.length===2&&pair.every(s=>typeof s==='string')){
          seed=pair[0]
        }
      }catch{/* Legacy custom seeds can contain arbitrary text. */}
    }
    if(busy)return
    slides.hide();busy=true;mode='loading';panel.close();el('hud').hidden=true;transition(true)
    if(document.pointerLockElement)document.exitPointerLock()
    try{
      await frame();await frame()
      if(land){land.group.removeFromParent();dream.group.removeFromParent();land.dispose();dream.dispose()}
      replaySeed=token
      const {theme,realm}=chooseDream(seed)
      inkStyle=usesInkStyle(seed,realm)
      const nativeTerrain=realm&&RealmLandscape.usesTerrain(realm)
      const terrainTheme=nativeTerrain?{...theme,...(realm.id==='AlienWilderness'?{rock:'#a44e2e',sand:'#efa45a'}:{}),ground:realm.ground,relief:realm.form==='garden'?.55:theme.relief}:theme
      world=new World(seed,0,terrainTheme,nativeTerrain&&['city','plaza'].includes(realm.form)?70:0,token);await frame()
      const collection=realm?undefined:await loadCollection(theme,densityPools(world).flat().map(a=>a.id))
      land=realm?await RealmLandscape.create(world,realm):new Landscape(world,collection);dream=new Landmarks(world)
      lighting=lightingFor(world);lastShadow=-Infinity
      if(realm){
        lighting.sky=realm.sky;lighting.haze=realm.haze
        lighting.fog=realm.form==='submerged'?.019:realm.form==='cave'?.013:.005
        lighting.ambient=['halls','bedroom','cave','factory'].includes(realm.form)?2.35:1.42
        if(realm.form==='plaza'){lighting.sun='#ffdb9e';lighting.fill='#c0cfff';lighting.bounce='#b59a79';lighting.direct=2.6;lighting.ambient=1.8}
        if(realm.form==='submerged'){lighting.fill='#92e4e8';lighting.sun='#d6fff3'}
        lighting.night=/Neon|Gothic|Orbital|Carnival|Crystal/.test(realm.id)?.82:.05
      }
      const atmosphereWords=requestedWords(seed)
      if(/sad|lonely|unhappy|depressed|melanchol/i.test(atmosphereWords)){
        lighting.sun='#ccd6ed';lighting.direct*=.64;lighting.haze=new T.Color(lighting.haze).lerp(new T.Color('#71809b'),.54).getStyle()
      }else if(/romantic|in love/i.test(atmosphereWords)){lighting.sun='#ffc39e';lighting.haze=new T.Color(lighting.haze).lerp(new T.Color('#ce98b2'),.45).getStyle()}
      else if(/nightmare|threatening/i.test(atmosphereWords)){lighting.direct*=.73;lighting.haze='#65556a'}
      renderer.toneMappingExposure=lighting.exposure
      sun.color.set(lighting.sun);sun.intensity=lighting.direct
      ambient.color.set(lighting.fill);ambient.groundColor.set(lighting.bounce);ambient.intensity=lighting.ambient
      const skyLight=sky.uniforms
      skyLight.weather.value=realm?.id==='GardenAfterRain'?1:realm?.id==='Stormlands'?2:realm?.id==='SeaOfClouds'?3:0
      if(lightning)lightning.group.removeFromParent()
      if(realm?.id==='Stormlands'){
        lightning??=new GroundLightning()
        lightning.group.visible=false;scene.add(lightning.group)
      }
      strikeAge=Infinity;strikeIn=1.8;strikeNumber=0;skyLight.flash.value=0
      skyLight.fair.value=Number(realm?.form==='plaza')
      skyLight.submerged.value=Number(realm?.form==='submerged')
      skyLight.zenith.value.set(lighting.sky);skyLight.horizonColor.value.set(lighting.haze)
      skyLight.tint.value.copy(sun.color);skyLight.sun.value.copy(lighting.direction)
      skyLight.night.value=lighting.night;skyLight.planet.value=realm?Number(/Orbital|Alien/.test(realm.id)):Number(theme.prefix==='')
      fog.density=lighting.fog;warm.set(lighting.haze);cool.copy(warm).lerp(skyLight.zenith.value,.25)
      const cross=(s:{x:number,z:number})=>{player.teleport(s);transition(true,'Crossing the threshold.');setTimeout(()=>transition(false),300)}
      if(land instanceof Landscape){
        await dream.build(cross,collection)
        const materials=new Set<T.Material>([land.land,land.plants,land.foliage.material,land.waterStyle.material])
        dream.group.traverse(o=>{if(o instanceof T.Mesh&&!Array.isArray(o.material))materials.add(o.material)})
        for(const mat of materials)atmosphere(mat,theme.prefix==='sw'?world.sea+2:world.ground(world.spawn.x,world.spawn.z)-3,theme.prefix==='sw'?.70:.16)
      }else{
        dream.actions=[{at:world.door,label:'Cross the threshold',run:()=>cross(world.destination)},
          {at:world.bell,label:'Awaken the landmark',run:()=>{dream.awake=!dream.awake}}]
      }
      scene.add(land.group,dream.group);player=new Controller(camera,world,land,dream);time=0
      land.stream(world.spawn.x,world.spawn.z,9,camera);play();music.world(realm?.id??theme.prefix)
      await frame();transition(false)
    }catch(e){fail(e)}finally{busy=false}
  }
  function dialog(html:string){body.innerHTML=html;if(!panel.open)panel.showModal()}
  function pause(){
    if(mode!=='playing')return
    music.stopThunder();mode='paused';player.active=false;player.keys.clear();drag=false
    if(document.pointerLockElement)document.exitPointerLock()
    el('hud').hidden=true
    dialog(`<section class="pause-dream"><div class="pause-orbit" aria-hidden="true">&#10023;</div><h2>Dream paused</h2>
      <p id="where"></p><button class="dream-submit" id="resume">Resume dream <span aria-hidden="true">&#10022;</span></button>
      <div class="pause-tools"><button id="copy">Copy dream seed</button><button id="regen">Regenerate dream</button><button id="help">Controls</button><button id="back">Return to main menu</button></div></section>`)
    el('where').textContent=land instanceof RealmLandscape?land.realm.name:world.theme?.name??biomeNames[world.biome(world.index(camera.position.x,camera.position.z))]
    el('copy').onclick=async()=>{try{await navigator.clipboard.writeText(replaySeed);el('copy').textContent='Seed copied'}catch{window.prompt('Copy this dream seed',replaySeed)}}
    el('resume').onclick=play;el('regen').onclick=()=>fresh(randomDream());el('help').onclick=controls
    el('back').onclick=showMenu
  }
  function controls(){
    dialog('<h2>Controls</h2><dl><dt>Move</dt><dd>W A S D</dd><dt>Look around</dt><dd>Mouse or drag</dd><dt>Sprint</dt><dd>Shift</dd><dt>Jump</dt><dd>Space</dd><dt>Interact</dt><dd>E</dd><dt>Pause</dt><dd>Escape</dd></dl>')
  }
  function close(){panel.close();if(mode==='paused'){mode='playing';pause()}}
  el('closePanel').onclick=()=>{if(el('resume')&&mode==='paused')play();else close()}
  panel.addEventListener('cancel',e=>{e.preventDefault();el('closePanel').click()})
  const randomDream=()=>{const choices=[...themes,...realms],bits=crypto.getRandomValues(new Uint32Array(2));const choice=choices[bits[0]%choices.length];return choice.name+' '+['at dawn','at noon','at dusk','on a misty morning'][bits[1]%4]}
  el('enter').onclick=()=>fresh(randomDream());el('controls').onclick=controls
  el('describe').onclick=()=>{dialog('');composer(body,fresh)}
  el('custom').onclick=()=>{
    dialog('<h2>Enter custom seed</h2><form id="seedForm"><label for="seed">Dream seed</label><input id="seed" maxlength="4096" autocomplete="off" required placeholder="e.g. silver tide"><button class="primary">Enter Dream ↗</button></form>')
    el<HTMLInputElement>('seed').focus()
    el('seedForm').onsubmit=e=>{e.preventDefault();const seed=el<HTMLInputElement>('seed').value.trim();if(seed)generate(seed)}
  }
  el('explore').onclick=()=>{
    dialog('<h2>Explore worlds</h2><div class="examples"></div>')
    const list=body.querySelector('.examples')!
    for(const world of [...themes,...realms]){
      const button=document.createElement('button')
      button.textContent=world.name
      button.onclick=()=>fresh(world.example)
      list.append(button)
    }
  }
  el('settings').onclick=()=>{
    dialog('<h2>Title screen settings</h2><label class="setting"><input type="checkbox" id="musicEnabled">Play music</label>')
    const sound=el<HTMLInputElement>('musicEnabled');sound.checked=music.enabled;sound.onchange=()=>music.toggle(sound.checked)
    for(const key of ['rotation','motion'] as const){
      const label=document.createElement('label'),input=document.createElement('input')
      label.className='setting';input.type='checkbox';input.checked=slides.options[key]
      input.onchange=()=>slides.change(key,input.checked)
      label.append(input,key==='rotation'?'Rotate world scenery':'Animate portals and scenery')
      body.append(label)
    }
  }
  let entering=false
  for(const id of ['enter','describe','custom']){
    const button=el<HTMLButtonElement>(id),action=button.onclick!
    button.onclick=e=>{
      if(entering)return
      entering=true;button.classList.add('entering')
      setTimeout(()=>{
        entering=false;button.classList.remove('entering');action.call(button,e)
      },slides.options.motion?180:0)
    }
  }
  el('pauseBtn').onclick=pause
  addEventListener('keydown',e=>{
    if(mode!=='playing')return
    player.keys.add(e.code)
    if(e.code==='Space'){e.preventDefault();if(!e.repeat)player.jump()}
    if(e.code==='Escape'){e.preventDefault();pause()}
    if(e.code==='KeyE'&&!e.repeat)dream.nearby(camera.position.x,camera.position.z)?.run()
  })
  addEventListener('keyup',e=>player?.keys.delete(e.code))
  addEventListener('blur',()=>{if(mode==='playing')pause()})
  document.addEventListener('pointerlockchange',()=>{if(!document.pointerLockElement&&mode==='playing')pause()})
  canvas.onpointerdown=()=>{if(mode==='playing'){drag=true;if(!document.pointerLockElement)try{canvas.requestPointerLock()?.catch(()=>{})}catch{}}}
  addEventListener('pointerup',()=>{drag=false})
  addEventListener('mousemove',e=>{if(mode==='playing'&&(document.pointerLockElement||drag))player.look(e.movementX,e.movementY)})
  const warm=new T.Color('#cbb1a5'),cool=new T.Color('#aea9bb')
  function tick(now:number){
    requestAnimationFrame(tick)
    const elapsed=Math.max(0,(now-last)/1000);last=now
    const dt=Math.min(.055,elapsed)
    if(!land||mode==='loading'||mode==='menu'||mode==='paused'||document.hidden)return
    {
      time+=dt
      if(mode==='playing'){
        player.update(dt);land.stream(camera.position.x,camera.position.z,3,camera)
        const action=dream.nearby(camera.position.x,camera.position.z)
        prompt.hidden=!action;if(action)prompt.textContent='E  ·  '+action.label
      }else land.stream(camera.position.x+12,camera.position.z-30,2,camera)
      const phase=(.5-.5*Math.cos(time*Math.PI*2/world.rules.period))*.44+world.rules.hue*.25+(dream.awake?.24:0)
      sky.uniforms.shift.value=phase;sky.uniforms.clock.value=time;fog.color.copy(warm).lerp(cool,phase);sky.uniforms.horizonColor.value.copy(fog.color)
      if(sky.uniforms.weather.value===2&&land instanceof RealmLandscape){
        const previous=strikeAge
        strikeAge+=elapsed;strikeIn-=elapsed
        if(strikeIn<=0){
          const variation=random(world.key,++strikeNumber,19)
          camera.getWorldDirection(viewDirection)
          sky.uniforms.bearing.value=Math.atan2(viewDirection.z,viewDirection.x)+(variation-.5)*1.12
          const bearing=sky.uniforms.bearing.value
          const distance=16+random(world.key,strikeNumber,71)*23
          const x=camera.position.x+Math.cos(bearing)*distance,z=camera.position.z+Math.sin(bearing)*distance
          lightning!.strike(x,z,land.ground,world.key,strikeNumber)
          strikeAge=0;thunderDelay=.12+distance*.008;strikeIn=4+random(world.key,strikeNumber,39)*4
        }
        if(previous<thunderDelay&&strikeAge>=thunderDelay)music.thunder(.82-thunderDelay*.18)
        const flash=Math.exp(-strikeAge*(reducedMotion.matches?3:5))*(reducedMotion.matches?.24:1)
        sky.uniforms.flash.value=flash
        lightning!.update(strikeAge,flash)
        sun.intensity=lighting.direct*(1+1.25*flash)
        ambient.intensity=lighting.ambient*(1+.7*flash)
      }
      if(land instanceof RealmLandscape)land.update(time,dt)
      const terrain=land instanceof RealmLandscape?land.terrain:land
      if(terrain){
      const waterLight=terrain.waterStyle.uniforms
      waterLight.horizon.value.copy(fog.color);waterLight.skyTint.value.copy(sky.uniforms.zenith.value)
      waterLight.sunDir.value.copy(lighting.direction);waterLight.sunTint.value.copy(sun.color);waterLight.lightLevel.value=(.63+sun.intensity*.15)*(1-phase*.12)
      terrain.time.value=time
      }
      dream.update(time,dt)
    }
    // Static terrain and instanced groves share a cached depth map between updates.
    if(now-lastShadow>=75||lastShadow===-Infinity){
      aimShadow(camera,lighting.direction);sun.shadow.needsUpdate=true;lastShadow=now
    }
    sky.mesh.position.copy(camera.position);finish(scene,camera,lighting.bloom,sun,lighting.direction,inkStyle,sky.uniforms.flash.value)
  }
  requestAnimationFrame(tick);showMenu()
}
start().catch(fail)
