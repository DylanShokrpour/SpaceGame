// The lane runner keeps its own camera coordinates and score. During a survey the
// planet moves in a local eye frame, keeping headset tracking and cockpit scale intact.
const SURVEY_MOVEMENT = {
  flight: {speed:70, boost:240, acceleration:4.5, braking:9, turnRate:1.45},
  climbSpeed:45
};
const SURVEY_SUIT_HEALTH = 5;

class SurveyFlight {
  constructor(theme,code,encounterDistance) {
    this.globe=destinationGlobe(theme,code);
    this.terrain=new SurveyTerrain(this.globe);
    this.root=new THREE.Group();
    this.root.add(this.terrain.group);
    this.scene=world.scene.object3D;
    this.scene.add(this.root);
    this.art=new SurveyDressing(this.globe,this.root);
    this.wildlife=new SurveyWildlife(this);
    this.resources=new SurveyResources(this);
    this.outpost=new SurfaceOutpost(this);
    this.encounterDistance=encounterDistance;
    const orbitRadius=19;
    this.orbitScale=orbitRadius/this.globe.radius;
    // Reserve the whole lane before any GLBs load. Allow 20% for relief and
    // clouds. Animated parts can extend another five metres beyond the
    // initial model bounds, so leave that much again as an open gap.
    const trackEdge=RUSH_BOUNDS.drift+RUSH_BOUNDS.maxRadius*RUSH_BOUNDS.maxModelFit;
    const animationReach=5, clearGap=5;
    const offset=trackEdge+orbitRadius*1.2+animationReach+clearGap;
    this.orbitPosition=new THREE.Vector3(launchPosition.x+offset,launchPosition.y+8,launchPosition.z-encounterDistance);
    this.normal=this.globe.spawn.clone();
    this.forward=this.globe.forward.clone();
    this.orbitRotation=SurveyGeography.frame(this.normal,this.forward).invert()
      .premultiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(1.24,-.22,.03)));
    this.mode='orbit';
    this.altitude=42;
    this.playerHealth=SURVEY_SUIT_HEALTH;
    this.motion=new MovementControls();
    this.resetMotion();
    this.lighting=surveyLighting(this.globe);
    this.makeAtmosphere();
    this.orbitalPose();
    this.geographyReady=this.prepareGeography();
    this.orbitalArt=new SurveyOrbitalArt(this);
  }
  get active() {return this.mode!=='orbit';}
  get available() {
    const ahead=ship.position.z-this.orbitPosition.z;
    return ahead>-4 && ahead<165;
  }
  orbitalPose() {
    this.root.position.copy(this.orbitPosition);
    this.root.quaternion.copy(this.orbitRotation);
    this.root.scale.setScalar(this.orbitScale);
  }
  makeAtmosphere() {
    const profile=this.lighting, sky=new THREE.Color(profile.sky);
    this.shell=new THREE.Mesh(new THREE.SphereGeometry(this.globe.radius*1.043,48,32),
      new THREE.ShaderMaterial({side:THREE.BackSide,transparent:true,depthWrite:false,
        uniforms:{tint:{value:sky.clone()},opacity:{value:.54}},vertexShader:`
        varying float rim;
        void main(){vec4 p=modelViewMatrix*vec4(position,1.);rim=abs(dot(normalize(normalMatrix*normal),normalize(-p.xyz)));gl_Position=projectionMatrix*p;}`,
        fragmentShader:`
        uniform vec3 tint; uniform float opacity; varying float rim;
        void main(){gl_FragColor=vec4(tint, opacity*pow(1.-rim,3.));
        #include <colorspace_fragment>
        }`}));
    this.root.add(this.shell);
    this.sky=new THREE.Mesh(new THREE.SphereGeometry(500,32,20),new THREE.ShaderMaterial({
      side:THREE.BackSide,depthTest:false,depthWrite:false,
      // Stay in the opaque render queue between the panorama and terrain.
      // Fade the atmosphere over the active sky without covering foreground objects.
      blending:THREE.CustomBlending,blendSrc:THREE.SrcAlphaFactor,
      blendDst:THREE.OneMinusSrcAlphaFactor,blendSrcAlpha:THREE.OneFactor,
      uniforms:{starFrame:{value:new THREE.Matrix3()},night:{value:profile.night},haze:{value:new THREE.Color(profile.haze)},sunTint:{value:new THREE.Color(profile.sun)},sunDirection:{value:profile.direction.clone()},sky:{value:sky},air:{value:0},underwater:{value:0},water:{value:new THREE.Color(this.globe.palette.water)}},
      vertexShader:`varying vec3 direction;void main(){direction=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
      fragmentShader:`
        uniform vec3 sky,water,haze,sunTint,sunDirection;
        uniform float air,underwater,night;
        uniform mat3 starFrame;
        varying vec3 direction;
        void main(){
          vec3 d=normalize(direction);
          float gradient=smoothstep(-.07,.48,d.y);
          vec3 atmosphere=mix(mix(haze,sky,gradient),sky*.62,smoothstep(.28,.96,d.y));
          float sun=max(0.,dot(d,sunDirection));
          atmosphere+=sunTint*(.11*pow(sun,9.)+.33*pow(sun,52.)+.65*pow(sun,380.))*(1.-night*.66);
          vec3 starCell=floor((starFrame*d)*420.);
          float star=step(.997,fract(sin(dot(starCell,vec3(12.989,38.23,71.39)))*43758.5));
          atmosphere+=vec3(.58,.74,1.)*star*night*smoothstep(.02,.4,d.y)*.6;
          vec3 submerged=mix(water*.15,water*1.25,max(d.y,0.));
          gl_FragColor=vec4(mix(atmosphere,submerged,underwater),max(air,underwater));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }`
    }));
    this.sky.renderOrder=-1000;
    this.sky.visible=false;
    this.scene.add(this.sky);
  }
  async prepareWeather() {
    try {
      const cycle=this.weatherCycle;
      const {createWeather}=await import('./planet-art/weather/weather-module.js');
      if(this.closed || !this.active || this.weatherCycle!==cycle) return;
      this.weather=createWeather(THREE,{theme:this.globe.theme.id,seed:this.globe.seed,
        intensity:this.globe.landscape?.weather ?? 1,wind:[this.globe.landscape?.wind ?? 1,.28],
          palette:this.globe.palette,radius:75,height:45,surface:{root:this.root,radius:this.globe.radius,
          normal:this.normal.clone(),heightAt:n=>this.globe.height(n)}});
      this.scene.add(this.weather.group);
    } catch(error) { console.warn('Local weather unavailable',error); }
  }
  eye() {return world.camera.holder.object3D.position;}
  orbitalEye() {
    const point=this.eye().clone().sub(this.orbitPosition).applyQuaternion(this.orbitRotation.clone().invert())
      .divideScalar(this.orbitScale);
    return {normal:point.clone().normalize(),radius:point.length()};
  }
  prepareGeography() {
    return new Promise(resolve=>{
      this.finishGeography=resolve;
      const finish=grid=>{
        this.waterWorker?.terminate();
        this.waterWorker=null;
        if(this.closed) {resolve();return;}
        this.globe.prepareLanding(grid);
        const elapsed=this.terrain.water.uniforms.time.value;
        this.terrain.group.removeFromParent();
        this.terrain.dispose();
        this.terrain=new SurveyTerrain(this.globe);
        this.terrain.water.uniforms.time.value=elapsed;
        this.root.add(this.terrain.group);
        resolve();
      };
      try {
        this.waterWorker=new Worker('./survey-water-worker.js');
        this.waterWorker.onmessage=event=>finish(event.data);
        this.waterWorker.onerror=()=>finish();
        const {theme,seed,radius,landscape}=this.globe;
        this.waterWorker.postMessage({theme,seed,radius,landscape});
      } catch {finish();}
    });
  }
  applyOrbitalStyle(air,water,optics,colors) {
    const roll=SurveyGeography.random(this.globe.seed,14,3);
    const pick=range=>SurveyGeography.mix(range[0],range[1],roll);
    this.shell.scale.setScalar((1+pick(air.rimWidthOverRadius))/1.043);
    this.shell.material.uniforms.opacity.value=pick(air.rimOpacity);
    this.shell.material.uniforms.tint.value.set(air.rimSRGB).lerp(new THREE.Color(this.globe.palette.sky),.25);
    this.sky.material.uniforms.haze.value.lerp(new THREE.Color(air.horizonHazeSRGB),.32);
    this.sky.material.uniforms.sky.value.lerp(new THREE.Color(air.zenithSRGB),.24);
    this.densityCurve=optics.relativeDensityByAltitude01;
    this.groundFog=.0055+.0035*air.nearHazeStrength;
    const uniforms=this.terrain.water.uniforms;
    if(this.globe.theme.id!=='VolcanicBadlands'){
      uniforms.shallow.value.lerp(new THREE.Color(colors.WATER_SHALLOW || water.shallowSRGB),.48);
      uniforms.shelf.value.set(colors.WATER_SHELF || water.shelfSRGB).lerp(new THREE.Color(this.globe.palette.water),.23);
      uniforms.deep.value.lerp(new THREE.Color(colors.WATER_DEEP || water.deepSRGB),.56);
      uniforms.foam.value.lerp(new THREE.Color(colors.FOAM || water.foamSRGB),.40);
    }
  }
  async begin() {
    if(this.active || !ship.health) return;
    if(spaceEvent){spaceEvent.close();spaceEvent=null;nextPhenomenon=ship.distance+eventCooldown.minimum;}
    cannon.clear();
    this.mode='preparing';
    const eye=this.orbitalEye();
    const gaze=world.scene.camera.getWorldDirection(new THREE.Vector3()).applyQuaternion(this.orbitRotation.clone().invert());
    const point=eye.normal.clone().multiplyScalar(eye.radius);
    const target=new THREE.Ray(point,gaze).intersectSphere(new THREE.Sphere(new THREE.Vector3(),this.globe.radius),new THREE.Vector3());
    // When the pilot looks beside the globe, descend beneath the approaching ship.
    this.normal.copy(target?target.normalize():eye.normal);
    this.forward.copy(gaze).addScaledVector(this.normal,-gaze.dot(this.normal));
    if(this.forward.lengthSq()<.0001) this.forward.copy(SurveyGeography.northAt(this.normal));
    this.forward.normalize();
    centerCockpitView();
    await this.geographyReady;
    if(!this.closed && !this.outpost.site)try {await this.outpost.prepare();} catch(e){console.warn("Outpost site unavailable",e);}
    if(!this.closed && this.mode==='preparing') this.enterSurface();
  }
  enterSurface() {
    this.wildlife.planClearing();
    this.mode='entry';
    this.resetMotion();
    recordSurvey(this,'Surveyed');
    this.orbitalArt.ready.then(()=>this.orbitalArt.saveSites());
    this.elapsed=0;
    this.endRotation=SurveyGeography.frame(this.normal,this.forward).invert();
    this.orbitEye=this.orbitalEye();
    const h=this.globe.height(this.normal);
    this.surfaceRadius=this.globe.radius+(this.globe.theme.id==='DrownedKingdom'?h:Math.max(this.globe.sample(this.normal).water,h))+42;
    this.transitionArc=new THREE.Quaternion().setFromUnitVectors(this.orbitEye.normal,this.normal);
    this.oldFog=this.scene.fog;
    const p=this.lighting, renderer=world.scene.renderer;
    this.fog=new THREE.FogExp2(p.haze,p.fog);
    this.sky.material.uniforms.air.value=0;
    this.sky.material.uniforms.underwater.value=0;
    this.sky.visible=true;
    this.previousRender={tone:renderer.toneMapping,exposure:renderer.toneMappingExposure,
      shadows:renderer.shadowMap.enabled,type:renderer.shadowMap.type};
    renderer.toneMapping=THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure=p.exposure;
    renderer.shadowMap.enabled=true;
    renderer.shadowMap.type=THREE.PCFShadowMap;
    this.courseLights=[];
    this.scene.traverse(node=>{if(node.isLight) this.courseLights.push([node,node.intensity]);});
    this.light=new THREE.HemisphereLight(p.fill,p.bounce,p.ambient);
    this.sun=new THREE.DirectionalLight(p.sun,p.direct);
    this.sun.shadow.mapSize.set(2048,2048);
    Object.assign(this.sun.shadow.camera,{left:-53,right:53,top:53,bottom:-53,near:1,far:245});
    this.sun.shadow.camera.updateProjectionMatrix();
    this.sun.shadow.bias=-.00019;
    this.sun.shadow.normalBias=.038;
    this.scene.add(this.light,this.sun,this.sun.target);
    // Store the sun bearing in planet coordinates so turning the ship cannot rotate the sunlight.
    this.planetSun=p.direction.clone().applyQuaternion(SurveyGeography.frame(this.globe.spawn,this.globe.forward));
    this.terrain.water.uniforms.sunDir.value.copy(this.planetSun);
    this.weatherCycle=(this.weatherCycle || 0)+1;
    this.prepareWeather();
    this.transitionPose(0);
  }
  floor(normal) {
    const h=Math.max(this.terrain.ground(normal),this.outpost.deckHeight(normal));
    return this.globe.theme.id==='DrownedKingdom'?h:Math.max(this.globe.sample(normal).water,h);
  }
  waterlineHeight() {return this.floor(this.normal)+this.altitude;}
  transitionPose(t) {
    const {mix,smooth}=SurveyGeography;
    const eased=smooth(0,1,t);
    const orient=smooth(.04,.97,t);
    const arc=new THREE.Quaternion().identity().slerp(this.transitionArc,eased);
    const normal=this.orbitEye.normal.clone().applyQuaternion(arc);
    const spaceAltitude=this.orbitEye.radius-this.globe.radius;
    // Logarithmic approach spends time at both planetary and human scales.
    const localFloor=this.surfaceRadius-this.globe.radius;
    const altitude=(Math.exp(mix(Math.log(1+spaceAltitude),Math.log(1+Math.max(8,localFloor)),eased))-1)
      +Math.min(0,localFloor-8)*eased;
    const r=this.globe.radius+altitude;
    const scale=Math.exp(mix(Math.log(this.orbitScale),0,eased));
    this.root.quaternion.slerpQuaternions(this.orbitRotation,this.endRotation,orient);
    this.setCenter(normal,r,scale);
    this.visuals(normal,altitude,scale,t>0);
  }
  setCenter(normal,r,scale) {
    this.root.scale.setScalar(scale);
    this.root.position.copy(normal).applyQuaternion(this.root.quaternion)
      .multiplyScalar(-r*scale).add(this.eye());
  }
  visuals(normal,seaAltitude,scale,approach) {
    const heightFraction=SurveyGeography.clamp(seaAltitude/(this.globe.radius*.52));
    let air=1-SurveyGeography.smooth(150,this.globe.radius*.52,seaAltitude);
    if(this.densityCurve){
      for(let i=1;i<this.densityCurve.length;i++){
        const [height,density]=this.densityCurve[i], [prev,start]=this.densityCurve[i-1];
        if(heightFraction<=height){air=SurveyGeography.mix(start,density,(heightFraction-prev)/(height-prev));break;}
      }
    }
    const submerged=this.globe.theme.id==='DrownedKingdom' ? 1-SurveyGeography.smooth(-6,0,seaAltitude):0;
    // Steering rotates the terrain instead of the camera. Carry the distant
    // sky through that same rotation relative to the orbital entry frame.
    if(cosmicSky){
      cosmicSky.quaternion.copy(this.root.quaternion).multiply(this.orbitRotation.clone().invert());
      cosmicSky.updateMatrix();
      this.sky.material.uniforms.starFrame.value.setFromMatrix4(cosmicSky.matrix).transpose();
    }
    this.sky.position.copy(this.eye());
    this.sky.material.uniforms.air.value=air;
    this.sky.material.uniforms.underwater.value=submerged;
    this.shell.visible=air<.8;
    const p=this.lighting;
    this.light.intensity=p.ambient*air;
    this.sun.intensity=p.direct*air;
    for(const [light,intensity] of this.courseLights) light.intensity=intensity*(1-air);
    const direction=this.sky.material.uniforms.sunDirection.value.copy(this.planetSun).applyQuaternion(this.root.quaternion);
    this.sun.target.position.copy(this.eye());
    this.sun.position.copy(this.sun.target.position).addScaledVector(direction,129);
    this.sun.castShadow=scale>.65;
    if(air>.02) {
      this.scene.fog=this.fog;
      this.fog.color.copy(this.sky.material.uniforms.haze.value).lerp(this.sky.material.uniforms.water.value,submerged);
      // Near the ground, use a shorter atmospheric range for small scenery.
      const groundHaze=1-SurveyGeography.smooth(60,320,this.altitude);
      this.fog.density=SurveyGeography.mix(Math.max(p.fog,(this.groundFog??.009)*(this.globe.landscape?.fog ?? 1)*groundHaze),.019,submerged)*air/scale;
    } else this.scene.fog=this.oldFog;
    const crossing=this.mode==='entry' || this.mode==='departure';
    const clearance=crossing ? Math.max(0,seaAltitude-this.floor(normal)) : this.altitude;
    this.terrain.stream(normal,clearance,approach);
    this.art.stream(normal,clearance,approach);
    this.orbitalArt.stream(normal,seaAltitude);
    if(this.weather) {
      this.weather.group.visible=scale>.8 && clearance<95 && (this.weather.mode!=='bubbles' || submerged>.5);
      this.weather.group.position.copy(this.eye());
      this.weather.group.position.y-=clearance*scale;
    }
    starField.visible=air<.48;
    for(const planet of planets) if(planet.mesh) planet.mesh.visible=false;
    for(const coin of coins) coin.mesh.visible=false;
  }
  resumeCourse() {
    this.mode='orbit';
    this.fieldPlan=null;
    this.orbitalPose();
    this.sky.visible=false;
    cosmicSky?.quaternion.identity();
    this.shell.visible=true;
    this.scene.fog=this.oldFog;
    this.light?.removeFromParent();
    this.sun.target.removeFromParent();
    this.sun.shadow.dispose();
    this.sun.removeFromParent();
    for(const [light,intensity] of this.courseLights) light.intensity=intensity;
    const renderer=world.scene.renderer, previous=this.previousRender;
    renderer.toneMapping=previous.tone;
    renderer.toneMappingExposure=previous.exposure;
    renderer.shadowMap.enabled=previous.shadows;
    renderer.shadowMap.type=previous.type;
    this.weather?.group.removeFromParent();
    this.outpost.group.visible=false;
    for(const guard of this.outpost.guards)guard.group.visible=false;
    this.weather?.dispose();
    this.weather=null;
    starField.visible=true;
    for(const planet of planets) if(planet.mesh) planet.mesh.visible=true;
    for(const coin of coins) coin.mesh.visible=true;
    centerCockpitView();
  }
  depart() {
    if(this.mode==='preparing'){this.mode='orbit';return;}
    if(!this.active || this.mode==='departure') return;
    this.wildlife.clear();
    this.resources.clear();
    if(this.mode==='walk') this.board(true);
    else centerCockpitView();
    if(this.mode==='entry') {
      this.mode='departure';
      this.elapsed=7*(1-Math.min(1,this.elapsed/9));
      return;
    }
    this.mode='departure';
    this.elapsed=0;
    this.endRotation.copy(this.root.quaternion);
    this.surfaceRadius=this.globe.radius+this.waterlineHeight();
    this.transitionArc.setFromUnitVectors(this.orbitEye.normal,this.normal);
  }
  action() {
    if(!this.active) {if(this.available) this.begin();}
    else if(this.mode==='flight') this.mode='landing';
    else if(this.mode==='parked') {this.fieldPlan=null;this.mode='liftoff';}
    else if(this.mode==='walk' && this.outpost.near)this.outpost.interact().catch(console.warn);
    else if(this.mode==='walk' && this.fieldScanBusy)return;
    else if(fieldScanReady(this))completeFieldScan(this);
    else if(this.mode==='walk' && this.resources.nearest)this.resources.harvest();
    else if(this.mode==='walk') this.board(false);
  }
  disembark() {
    if(this.mode!=='parked') return;
    this.fieldPlan??=planFieldSurvey(this);
    this.parkNormal=this.normal.clone();
    this.parkForward=this.forward.clone();
    this.parked=new THREE.Group();
    this.parked.position.copy(this.normal).multiplyScalar(this.globe.radius+this.floor(this.normal)+1.85);
    this.parked.quaternion.copy(SurveyGeography.frame(this.normal,this.forward));
    this.root.add(this.parked);
    if(flightModel) placeShipSeat(this.parked,new THREE.Vector3(),shipSeatRotation());
    const right=this.forward.clone().cross(this.normal).normalize();
    this.move(right,7);
    this.altitude=1.7;
    this.mode='walk';
  }
  board(force) {
    if(this.mode!=='walk') return;
    if(!force && this.parkNormal.distanceTo(this.normal)*this.globe.radius>13) return;
    centerCockpitView();
    this.parked.removeFromParent();
    this.parked=null;
    this.normal.copy(this.parkNormal);
    this.forward.copy(this.parkForward);
    this.altitude=1.85;
    this.playerHealth=SURVEY_SUIT_HEALTH;
    this.mode='parked';
  }
  move(tangent,meters) {
    if(!meters)return true;
    const next=this.normal.clone().addScaledVector(tangent,meters/this.globe.radius).normalize();
    if(this.mode==='walk' && (this.outpost.blocksStep(this.normal,next) || this.wildlife.blocksStep(this.normal,next,this.floor(next))))return false;
    this.normal.copy(next);
    this.forward.addScaledVector(this.normal,-this.normal.dot(this.forward)).normalize();
    return true;
  }
  resetMotion() {
    this.motionMode=this.mode;
    this.motion.reset();
    this.verticalSpeed=0;
    this.walkHeight=null;
    this.pilot=advancedFlight && this.mode==='flight' ? new ShipFlightMotion(SURFACE_PILOT) : null;
  }

  steerShip(dt) {
    const pilot=this.pilot, input=readShipPilot(pilot);
    const yaw=pilot.turn(input,dt);
    this.forward.applyAxisAngle(this.normal,yaw);
    const frame=SurveyGeography.frame(this.normal,this.forward);
    if(pilot.braking)pilot.throttle=0; // Release the brake into a hover.
    const speed=pilot.throttle*SURFACE_PILOT.speed+Number(pilot.boosting)*SURFACE_PILOT.boostSpeed;
    pilot.thrust(input.strafe,speed).applyQuaternion(frame);
    const travel=pilot.integrate(dt);
    const previousNormal=this.normal.clone();
    const floor=this.floor(previousNormal);
    const vertical=travel.dot(previousNormal);
    travel.addScaledVector(previousNormal,-vertical);
    this.move(travel.clone().normalize(),travel.length());

    // Keep the inertial velocity tangent to the new local horizon as the
    // planet curves. Maintain altitude above sea level until terrain limits it.
    pilot.velocity.applyQuaternion(frame.setFromUnitVectors(previousNormal,this.normal));
    const altitude=floor+this.altitude+vertical-this.floor(this.normal);
    const {minClearance,maxClearance}=SURFACE_PILOT;
    this.altitude=THREE.MathUtils.clamp(altitude,minClearance,maxClearance);
    const radialSpeed=pilot.velocity.dot(this.normal);
    if((this.altitude===minClearance && radialSpeed<0) || (this.altitude===maxClearance && radialSpeed>0))
      pilot.velocity.addScaledVector(this.normal,-radialSpeed);
  }

  steer(dt) {
    if(this.motionMode!==this.mode)this.resetMotion();
    const walking=this.mode==='walk';
    if(!walking && this.mode!=='flight') return;
    if(this.pilot){this.steerShip(dt);return;}
    const tuning=walking ? WALK_MOVEMENT : SURVEY_MOVEMENT.flight;
    const {yaw,tilt}=this.motion.update(dt,tuning,walking && world.scene.is('vr-mode'));
    this.forward.applyAxisAngle(this.normal,yaw);

    // Flight follows the ship heading. On foot, movement still follows the player's view.
    const forward=this.forward.clone();
    if(walking){
      const look=world.scene.camera.getWorldDirection(new THREE.Vector3());
      if(Math.hypot(look.x,look.z)>.03){
        forward.multiplyScalar(-look.z).addScaledVector(this.forward.clone().cross(this.normal),look.x).normalize();
      }
    }
    const right=forward.clone().cross(this.normal);
    this.motion.step(dt,(ahead,side)=>{
      const offset=forward.clone().multiplyScalar(ahead).addScaledVector(right,side);
      const distance=offset.length();
      return this.move(offset.normalize(),distance);
    });
    if(!walking) {
      const climb=Number(keyIsDown('Space'))-Number(keyIsDown('KeyC'))-tilt;
      const vertical=SurveyGeography.clamp(climb,-1,1)*SURVEY_MOVEMENT.climbSpeed;
      this.verticalSpeed=THREE.MathUtils.damp(this.verticalSpeed,vertical,12,dt);
      if(Math.abs(this.verticalSpeed)<.01)this.verticalSpeed=0;
      const nextAltitude=this.altitude+this.verticalSpeed*dt;
      this.altitude=SurveyGeography.clamp(nextAltitude,3.5,1100);
      if(this.altitude!==nextAltitude)this.verticalSpeed=0;
    }
  }
  update(dt) {
    if(this.mode==='preparing') return;
    const water=this.terrain.water.uniforms;
    water.time.value+=dt;
    const wind=this.weather?.mode==='storm'?1.38:this.weather?.mode==='rain'?1.12:1;
    water.strength.value+=(wind-water.strength.value)*(1-Math.exp(-dt/14));
    this.art.art?.update?.(dt);
    if(!this.active) {
      const eye=this.orbitalEye();
      this.terrain.stream(eye.normal,10000,false);
      this.orbitalArt.stream(eye.normal,eye.radius-this.globe.radius);
      this.art.stream(this.normal,10000,false);
      return;
    }
    this.weather?.update(this.terrain.water.uniforms.time.value);
    if(this.mode==='entry' || this.mode==='departure') {
      this.elapsed+=dt;
      const inbound=this.mode==='entry', t=SurveyGeography.clamp(this.elapsed/(inbound?9:7));
      this.transitionPose(inbound?t:1-t);
      if(t>=1) {
        if(inbound) {this.mode='flight';this.altitude=42;}
        else {
          if(this.landedVisit)completeFlowerVisit(this.globe.theme.id+'/'+this.globe.code,ship);
          this.landedVisit=false;this.resumeCourse();
        }
      }
      return;
    }
    this.steer(dt);
    if(!this.lastAtlasNormal || this.normal.distanceTo(this.lastAtlasNormal)*this.globe.radius>65){
      recordSurvey(this,'Surveyed');this.lastAtlasNormal=this.normal.clone();
    }
    this.wildlife.update(dt);
    this.outpost.update(dt);
    if(this.mode==='walk' && this.fieldPlan?.kind==='outpost' && this.outpost.unavailable)
      this.fieldPlan=planFieldSurvey(this);
    this.resources.update(dt);
    if(this.mode==='walk' && this.normal.distanceTo(this.parkNormal)*this.globe.radius>=3)this.landedVisit=true;
    if(this.mode==='landing') {
      this.altitude=Math.max(1.85,this.altitude-dt*Math.max(4,this.altitude*.95));
      if(this.altitude<=1.85){this.mode='parked';recordSurvey(this,'Landed');}
    } else if(this.mode==='liftoff') {
      this.altitude=Math.min(30,this.altitude+dt*14);
      if(this.altitude>=30) this.mode='flight';
    }
    this.root.quaternion.copy(SurveyGeography.frame(this.normal,this.forward)).invert();
    let seaAltitude=this.waterlineHeight();
    if(this.mode==='walk'){
      this.walkHeight=easeWalkingHeight(this.walkHeight,seaAltitude,dt);
      seaAltitude=this.walkHeight;
    }
    this.setCenter(this.normal,this.globe.radius+seaAltitude,1);
    this.visuals(this.normal,seaAltitude,1,true);
    if(this.parked) this.parked.position.copy(this.parkNormal)
      .multiplyScalar(this.globe.radius+this.floor(this.parkNormal)+1.85);
  }
  dispose() {
    this.closed=true;
    this.outpost.clear();
    this.waterWorker?.terminate();
    if(this.mode==='preparing') this.mode='orbit';
    if(this.mode==='walk') this.board(true);
    if(this.active) this.resumeCourse();
    this.wildlife.clear();
    this.resources.clear();
    this.finishGeography?.();
    this.orbitalArt.dispose();
    this.art.dispose();
    this.root.removeFromParent();
    this.terrain.dispose();
    for(const mesh of [this.sky,this.shell]) {
      mesh.removeFromParent();
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
  }
}
