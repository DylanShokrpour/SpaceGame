// Survey wildlife uses its own deterministic draws, independent of the flight course.
const wildlifeManifest = new URL('./wildlife/procedural-creatures.json', document.baseURI);
const WILDLIFE_STEERING = {turnRate:3.4, leashStart:9, leashEnd:5};
let wildlifeCatalog;
function wildlifeDraw(seed, label) {
  return SurveyGeography.random(SurveyGeography.hash(seed + '/' + label), 1, 0);
}
function wildlifePick(items, seed, label) {
  return items[Math.floor(wildlifeDraw(seed, label) * items.length)];
}

// Regional pigments affect writable material regions only. The GLB supplies the marking shape.
const wildlifeRegions={
  volcanic:['embershell','#332931','#ff5014'], storm:['indigo-mint','#26304f','#48dfff'],
  forest:['pistachio-orchid','#435943','#e9a8d8'], coastal:['tidal-jade','#21596a','#52ffe2'],
  luminous:['indigo-mint','#282243','#7fffe7'], crystal:['iris-frost','#543d6c','#df8fff'],
  frozen:['iris-frost','#acd3de','#6edfff'], desert:['sunlit-flint','#96724e','#f5b64c']
};
function wildlifeRegion(theme,habitat,height){
  if(theme==='VolcanicBadlands')return 'volcanic';
  if(theme==='Stormlands' && height>180)return 'frozen';
  if(/coast|ocean|water/.test(habitat))return 'coastal';
  if(theme==='AlienWilderness')return height>40?'crystal':'desert';
  if(theme==='Stormlands')return 'storm';
  if(theme==='BioluminescentForest')return 'luminous';
  return 'forest';
}
function wildlifeSpecies(catalog,planet,habitat,index,region,landmark=false,theme){
  const medium=habitat==='open sky'?'air':/deep ocean|shallow water/.test(habitat)?'water':'ground';
  const candidates=catalog.rigProfiles.filter(r=>{
    const space=r.generation?.placementMedium || (r.family==='aquatic'?'water':r.family==='flying'||r.id==='mech-oculus'?'air':'ground');
    // A volcanic scarab uses the same walking rig and the usual dry-ground fit checks.
    const magmaScarab=region==='volcanic' && habitat==='volcanic terrain' && r.id==='crawl-prism-scarab';
    return (r.habitats.includes(habitat) || magmaScarab) && medium===space && (r.generation?.encounter==='landmark')===landmark;
  }).sort((a,b)=>SurveyGeography.hash(planet+habitat+a.id)-SurveyGeography.hash(planet+habitat+b.id));
  if(!candidates.length)return null;
  const rig=candidates[index%candidates.length];
  const seed=[planet,habitat,region,rig.id,index].join('/');
  // Cycle through legal looks before repeating one for this rig and habitat.
  const visit=Math.floor(index/candidates.length);
  let choice=SurveyGeography.hash([planet,habitat,region,rig.id].join('/'))+visit;
  const modular=catalog.byLineage?.get(rig.id);
  if(modular && theme){
    const [min,max]=rig.parameterRanges.uniformScale;
    return modularSpecies(catalog,modular,planet,theme,seed+'/v3',choice,min+(max-min)*wildlifeDraw(seed,'scale'));
  }
  const legal=rig.allowedCombinations || rig.authoredCombinations;
  const combo=legal?.length ? legal[choice%legal.length] : null;
  const parts = combo ? {...(combo.parts || combo)} : {};
  if (!combo) for (const [slot, variants] of Object.entries(rig.slots)) {
    const options=Object.keys(variants).sort();
    parts[slot]=options[choice%options.length];
    choice=Math.floor(choice/options.length);
  }
  const [min, max] = rig.parameterRanges.uniformScale;
  return {seed, profileId:rig.id, parts, region,paletteId:wildlifeRegions[region]?.[0] || wildlifePick(Object.keys(catalog.palettesSRGB),seed,'palette'),
    scale:min + (max-min)*wildlifeDraw(seed, 'scale')};
}

// Reuse model downloads while the file is in use. Every animal owns its pose.
const wildlifeTemplates = new Map();
function acquireWildlife(path) {
  let entry = wildlifeTemplates.get(path);
  if (!entry) {
    entry = {users:0, ready:shipLoader.loadAsync(new URL(path, wildlifeManifest).href)};
    wildlifeTemplates.set(path, entry);
  }
  entry.users++;
  return entry.ready;
}
function releaseWildlife(path) {
  const entry = wildlifeTemplates.get(path);
  if (--entry.users) return;
  wildlifeTemplates.delete(path);
  for(const ready of entry.appearances?.values() || [])ready.then(template=>template.dispose(),()=>{});
  entry.ready.then(asset => {
    const resources = new Set();
    asset.scene.traverse(n => {
      if (!n.isMesh) return;
      resources.add(n.geometry);
      for (const m of [].concat(n.material)) {
        resources.add(m);
        for (const value of Object.values(m)) if (value?.isTexture) resources.add(value);
      }
      if (n.skeleton) resources.add(n.skeleton);
    });
    resources.forEach(r => r.dispose());
  }, () => {});
}

// Rotate each authored color by the same amount to preserve the palette's relationships.
// Existing Atlas records also have a seed, so their regional colors are reproducible.
function wildlifePigments(species, palette) {
  const colors={};
  const shift=wildlifeDraw(species.seed,'body hue');
  const hue={},color=new THREE.Color();
  for(const [role,hex] of Object.entries(palette)){
    color.set(hex).getHSL(hue,THREE.SRGBColorSpace);
    let h=hue.h+shift,s=hue.s,l=hue.l;
    if(species.region==='volcanic'){
      const hot=['HORN','SCALE','EMISSIVE','BIOLUMINESCENT','CRYSTAL'].includes(role);
      h=hot ? .015+.085*shift : h;
      s=hot ? .98 : s*.8;
      l=hot ? .55 : l*.58;
    }
    colors[role]='#'+color.setHSL(h,s,l,THREE.SRGBColorSpace).getHexString();
  }
  return colors;
}

// Sample in the mesh's rest coordinates so the fissures follow animated skin.
function magmaMarkings(material,seed){
  const phase=wildlifeDraw(seed,'fissures')*6.28;
  material.onBeforeCompile=shader=>{
    shader.uniforms.magmaPhase={value:phase};
    shader.vertexShader='varying vec3 magmaPoint;\n'+shader.vertexShader.replace('#include <begin_vertex>',
      '#include <begin_vertex>\nmagmaPoint=position;');
    shader.fragmentShader='uniform float magmaPhase; varying vec3 magmaPoint;\n'+shader.fragmentShader.replace('#include <emissivemap_fragment>',
      `#include <emissivemap_fragment>
       vec3 p=magmaPoint;
       float vein=abs(sin(dot(p,vec3(5.,3.,4.))+magmaPhase+1.3*sin(5.*p.y+3.*p.z)+.32*sin(13.*p.x)));
       totalEmissiveRadiance+=vec3(1.6,.21,.009)*(1.-smoothstep(.025,.12,vein));`);
  };
  material.customProgramCacheKey=()=> 'wildlife-magma';
}

function wildlifeModel(asset, species, rig, palette, accent, selected=false) {
  const pigments=wildlifePigments(species,palette);
  const scene = asset.scene.clone(true), originals = [], copies = [];
  asset.scene.traverse(n => originals.push(n));
  scene.traverse(n => copies.push(n));
  const nodes = new Map(originals.map((n,i) => [n,copies[i]]));
  const paints = new Map(), skeletons = new Map();
  function paint(material) {
    const region = rig.materialRegions.find(r => r.name === material.name);
    if (region?.policy !== 'species-palette' || !palette[region.role]) return material;
    if (!paints.has(material)) {
      const copy = material.clone();
      const luminous=copy.emissive && (region.emissiveLinear?.some(v=>v>0) || /^(EMISSIVE|BIOLUMINESCENT)$/.test(region.role));
      const pigment=pigments[region.role];
      copy.color.set(pigment).multiplyScalar(region.toneMultiplierLinear ?? 1);
      if(luminous)copy.emissive.set(pigment).multiplyScalar(.7*accent);
      if(species.region==='volcanic' && /^(SHELL|ARMOR|SKIN_PRIMARY)$/.test(region.role))magmaMarkings(copy,species.seed);
      paints.set(material, copy);
    }
    return paints.get(material);
  }
  for (const [source, node] of nodes) {
    const {creatureSlot, creatureVariant} = node.userData;
    if (!selected && creatureSlot) node.visible = species.parts[creatureSlot] === creatureVariant;
    if (!node.isMesh) continue;
    node.material = Array.isArray(source.material) ? source.material.map(paint) : paint(source.material);
    if (!node.isSkinnedMesh) continue;
    if (!skeletons.has(source.skeleton)) {
      const skeleton = source.skeleton.clone();
      skeleton.bones = source.skeleton.bones.map(b => nodes.get(b));
      skeletons.set(source.skeleton, skeleton);
    }
    node.bind(skeletons.get(source.skeleton), source.bindMatrix);
  }
  return {scene, mixer:new THREE.AnimationMixer(scene), clips:asset.animations, paints, skeletons};
}

function removeWildlifeModel(model) {
  if (!model) return;
  model.mixer.stopAllAction();
  model.mixer.uncacheRoot(model.scene);
  model.scene.removeFromParent();
  model.paints.forEach(m => m.dispose());
  model.skeletons.forEach(s => s.dispose());
  releaseWildlife(model.path);
}

class SurveyWildlife {
  constructor(flight) {
    this.flight = flight;
    this.globe = flight.globe;
    this.animals = new Map();
    const giant=fieldArt.giants[this.globe.theme.id];
    if(giant?.url)this.giant=new ColossalEncounter(flight,giant);
    this.rosterKey='planet-parade-species-v2/'+this.globe.theme.id+'/'+this.globe.code;
    try{this.roster=getItem(this.rosterKey) || {};}catch{this.roster={};}
    this.nextScan = 0;
    this.loadingModels=0;
    this.time = 0;
    loadEcosystems().then(profiles=>this.ecosystems=profiles);
  }
  habitat(sample, key) {
    const theme = this.globe.theme.id;
    const depth = sample.water - sample.ground;
    if (depth > 3 && theme !== 'VolcanicBadlands') return depth > 10 ? 'deep ocean' : 'shallow water';
    if (wildlifeDraw(key,'air') < .17) return 'open sky';
    if (depth >= 0) return null;
    if (theme === 'VolcanicBadlands') return 'volcanic terrain';
    if (sample.ground > 165) return 'mountain cliffs';
    if (sample.ground < 6) return 'coastline';
    if (theme.includes('Forest') || theme === 'GardenAfterRain')
      return wildlifePick(['forest floor','dense vegetation'],key,'cover');
    return 'open grassland';
  }
  // Probe the footprint in metres on the same sphere used by terrain and decoration.
  fitsSite(rig,n,scale){
    const g=this.globe, rule=rig.generation || {},size=(rule.minClearanceDiameterMeters || 1.2)*scale/2;
    if(rule.requireVerifiedClearance && this.flight.outpost.site){
      const site=this.flight.outpost.site;
      if(site.normal.distanceTo(n)*g.radius<size+site.radius)return false;
    }
    const north=SurveyGeography.northAt(n),east=north.clone().cross(n);
    const center=g.sample(n);
    const depth=center.water-center.ground;
    if(rule.placementMedium==='ground' && depth>(rule.maxAllowedShallowsMeters || 0))return false;
    if(rule.minSubstrateDepthMeters && this.ashDepth(center)<rule.minSubstrateDepthMeters)return false;
    if(rule.requiredWaterDepthMeters && depth<rule.requiredWaterDepthMeters*scale)return false;
    for(const axis of [north,east])for(const sign of [-1,1]){
      const probe=n.clone().addScaledVector(axis,sign*size/g.radius).normalize(),s=g.sample(probe);
      if(rule.minSubstrateDepthMeters && this.ashDepth(s)<rule.minSubstrateDepthMeters)return false;
      if(rule.requiredWaterDepthMeters && s.water-s.ground<rule.requiredWaterDepthMeters*scale)return false;
      if(rule.placementMedium==='ground' && s.water-s.ground>(rule.maxAllowedShallowsMeters || 0))return false;
      if(rule.placementMedium!=='air' && Math.abs(s.ground-center.ground)>size*Math.tan((rule.maxSlopeDegrees ?? 32)*Math.PI/180))return false;
      // Reserved ground excludes rocks and canopy even in cells still loading.
      const reserved=this.clearing && probe.distanceTo(this.clearing.normal)*g.radius<this.clearing.radius;
      if(rule.requireVerifiedClearance && !reserved){
        const [f,u,v]=SurveyGeography.chart(probe);
        if(!this.flight.art.cells.has([f,Math.min(127,Math.floor((u+1)*64)),Math.min(127,Math.floor((v+1)*64))].join('/')))return false;
      }
    }
    // Deep swimmers cruise above seabed dressing. Shallow reefs still require a clear footprint.
    const aboveSeabed=rule.placementMedium==='water' && depth>size+12;
    if(!aboveSeabed)for(const cell of this.flight.art.cells.values())for(const o of cell.obstacles)
      if(o.normal.distanceToSquared(n)<((size+o.radius)/g.radius)**2)return false;
    if(g.landmarks.some(site=>site.normal.distanceTo(n)*g.radius<size+site.height*.6))return false;
    return true;
  }
  // Reserve one walking area before near terrain and trees stream in. Prefer
  // a gentle site in view, away from water, the touchdown spot and outposts.
  planClearing(){
    const f=this.flight,g=this.globe;
    if(g.roamingGround || this.giant)return;
    const volcanic=g.theme.id==='VolcanicBadlands';
    const radius=volcanic?49:27;
    const north=SurveyGeography.northAt(f.normal);
    let best=Infinity;
    for(let i=0;i<32;i++){
      const angle=(i%2?1:-1)*Math.ceil(i/2)*Math.PI/16;
      const dir=f.forward.clone().applyAxisAngle(f.normal,angle);
      const n=f.normal.clone().addScaledVector(dir,(radius+33)/g.radius).normalize();
      const site=g.outpostSite;
      if(site && site.normal.distanceTo(n)*g.radius<site.radius+radius+40)continue;
      if(g.landmarks.some(s=>s.normal.distanceTo(n)*g.radius<radius+s.height))continue;
      const center=g.sample(n);
      if(center.ground<center.water+3)continue;
      let relief=0;
      for(let j=0;j<8;j++){
        const edge=n.clone().addScaledVector(north.clone().applyAxisAngle(n,j*Math.PI/4),radius/g.radius).normalize();
        const s=g.sample(edge);
        if(s.ground<s.water+2 || center.ground<s.water+2){relief=Infinity;break;}
        relief=Math.max(relief,Math.abs(s.ground-center.ground));
      }
      const score=relief+Math.abs(angle)*6;
      if(relief>radius*.65 || score>=best)continue;
      best=score;
      this.clearing={normal:n,radius,height:center.ground,ash:volcanic?8:0};
    }
    g.roamingGround=this.clearing;
  }
  ashDepth(sample){
    return sample.ashDepth || 0;
  }
  roamingSite(player){
    if(this.giant)return;
    const g=this.globe,key=g.seed+'/encounter/roamer';
    const current=this.animals.get(key);
    if(current && current.normal.distanceTo(player)*g.radius<125)return current;
    if(current)this.remove(current);
    if(this.defeated?.has(key))return;
    if(this.time<(this.nextSearch||0))return;
    this.nextSearch=this.time+1.8;
    const north=SurveyGeography.northAt(player);
    // Search nearby streamed terrain instead of requiring a single distant landmark.
    const start=this.time*.62;
    for(let i=0;i<32;i++){
      const dir=north.clone().applyAxisAngle(player,start+i*2.4);
      const reserved=i===0 && this.clearing && this.clearing.normal.distanceTo(player)*g.radius<105;
      const home=reserved?this.clearing.normal:player.clone().addScaledVector(dir,(32+i%5*10)/g.radius).normalize();
      const s=g.sample(home),dry=s.ground>s.water;
      if(!dry && (g.theme.id==='VolcanicBadlands' || s.water-s.ground<10))continue;
      const habitat=!dry?'deep ocean':g.theme.id==='VolcanicBadlands'?
        (this.ashDepth(s)>=6 && i%3!==2?'deep volcanic ash':'basalt valleys'):
        /Forest|Garden/.test(g.theme.id)?'forest floor':'open grassland';
      const region=wildlifeRegion(g.theme.id,habitat,s.ground);
      this.roamingSpecies??=new Map();
      const variant=habitat+'/'+region+'/'+(i%2);
      if(!this.roamingSpecies.has(variant))
        this.roamingSpecies.set(variant,wildlifeSpecies(this.catalog,g.seed,habitat,i%2,region,true,g.theme.id));
      const species=this.roamingSpecies.get(variant);
      if(!species)continue;
      const rig=discoveryRig(this.catalog,species);
      if(!rig || rig.generation.minClearanceDiameterMeters*species.scale/2+6>home.distanceTo(player)*g.radius)continue;
      if(this.fitsSite(rig,home,species.scale))return {key,home,habitat,species,landmark:true};
    }
  }
  scan(player) {
    const {chart,onFace} = SurveyGeography;
    const [face,u,v] = chart(player), count = 256;
    const cell = x => Math.max(0,Math.min(count-1,Math.floor((x+1)*count/2)));
    const coord = (i,offset) => (i+offset)*2/count-1;
    const sites = new Map();
    for (let y=-2;y<=2;y++) for (let x=-2;x<=2;x++) {
      const [f,a,b] = chart(onFace(face,coord(cell(u)+x,.5),coord(cell(v)+y,.5)));
      const i=cell(a), j=cell(b), key=[this.globe.seed,f,i,j].join('/');
      const home=onFace(f,coord(i,.15+.7*wildlifeDraw(key,'x')),coord(j,.15+.7*wildlifeDraw(key,'y')));
      const distance=home.distanceTo(player)*this.globe.radius;
      if (distance<70) sites.set(key,{home,key,distance});
    }
    // A blocked site costs no population slot. Try the next clearing within range.
    const nearest=[...sites.values()].sort((a,b)=>a.distance-b.distance);
    const roamer=this.roamingSite(player);
    if(roamer)nearest.unshift(roamer);
    for (const [key,animal] of this.animals) {
      if (!animal.testEncounter && !nearest.some(s=>s.key===key)) this.remove(animal);
    }
    let ordinaryCount=[...this.animals.keys()].filter(key=>!key.includes('/encounter/')).length;
    for (const {home,key,landmark=false} of nearest) {
      if (this.defeated?.has(key) || this.animals.has(key)) continue;
      if(!landmark && ordinaryCount>=(this.globe.landscape?.animals ?? 8))continue;
      const sample=this.globe.sample(home);
      sample.ground=this.flight.terrain.ground(home);
      const habitat=landmark?roamer.habitat:this.habitat(sample,key);
      if (!habitat) continue;
      const region=wildlifeRegion(this.globe.theme.id,habitat,sample.ground);
      const index=Math.floor(wildlifeDraw(key,'species')*32);
      const rosterId=[region,habitat,index,landmark].join('/');
      const species=landmark?roamer.species:this.roster[rosterId] || wildlifeSpecies(this.catalog,this.globe.seed,habitat,index,region,false,this.globe.theme.id);
      if (!species) continue;
      const rig=discoveryRig(this.catalog,species);
      if(!rig)continue;
      const group=new THREE.Group();
      const scale=landmark?species.scale:species.scale*(.965+.07*wildlifeDraw(key,'size'));
      if(!this.fitsSite(rig,home,scale))continue;
      if(!landmark && !this.roster[rosterId]){
        this.roster[rosterId]=species;
        try{storeItem(this.rosterKey,this.roster);}catch{ /* Seed still reproduces this session. */ }
      }
      group.scale.setScalar(scale);
      this.flight.root.add(group);
      const bounds=rig.collision[0];
      const radii=rig.profile?.collision?.bodyRadiiGLTFByTorso?.[species.parts.torso] || bounds.radiiGLTF || bounds.radiiXYZMeters || bounds.radiiGLTFMeters;
      const clearance=scale*(radii ? Math.max(...radii) : (bounds.radius || Math.max(...(bounds.halfExtents || (bounds.dimensionsGltfMeters || [1]).map(d=>d/2)))));
      this.animals.set(key,{key,home,normal:home.clone(),species,rig,group,scale,clearance,habitat,landmark,
        heading:wildlifeDraw(key,'heading')*Math.PI*2,phase:wildlifeDraw(key,'phase')*25});
      if(!landmark)ordinaryCount++;
    }
  }
  async detail(animal,path) {
    animal.pending=path;
    this.loadingModels++;
    try {
      const asset=await acquireWildlife(path);
      if (this.animals.get(animal.key)!==animal) {releaseWildlife(path);return;}
      const old=animal.model;
      const model=animal.rig.profile
        ? await prepareWildlife(asset,path,animal.species,animal.rig,this.catalog,this.ecosystems?.get(animal.rig.id))
        : wildlifeModel(asset,animal.species,animal.rig,this.catalog.palettesSRGB[animal.species.paletteId],
            .92+.16*wildlifeDraw(animal.key,'accent'));
      model.path=path;
      if(this.animals.get(animal.key)!==animal){removeWildlifeModel(model);return;}
      const previousClip=old?.action?.getClip();
      const matchingClip=previousClip && THREE.AnimationClip.findByName(model.clips,previousClip.name);
      if (matchingClip) {
        const clip=matchingClip;
        model.action=model.mixer.clipAction(clip).setLoop(old.action.loop,old.action.repetitions).play();
        model.action.clampWhenFinished=old.action.clampWhenFinished;
        model.action.time=previousClip.duration>0?old.action.time/previousClip.duration*clip.duration:0;
      } else {
        const idle=THREE.AnimationClip.findByName(model.clips,animal.rig.animations[0]) || model.clips[0];
        if(idle)model.action=model.mixer.clipAction(idle).play();
      }
      model.mixer.update(0);
      if(animal.landmark){
        animal.arrival??=this.time;
        fadeCreature(model,old?.fadeAmount??0);
      }
      animal.group.add(model.scene);
      animal.model=model;
      removeWildlifeModel(old);
      if(animal.landmark && !old && !this.announced){
        this.announced=true;
        notifySurvey(fieldDirection(this.flight,animal.normal,animal.rig.displayName));
      }
    } catch (error) {
      releaseWildlife(path);
      animal.failed=path;
      console.warn('Wildlife model unavailable',path,error);
    } finally {animal.pending=null;this.loadingModels--;}
  }
  blocksStep(from,to,footHeight){
    if(this.giant?.blocks(from,to,footHeight))return true;
    for(const animal of this.animals.values()){
      if(!animal.model)continue;
      const position=animal.group.position;
      const feet=footHeight+this.globe.radius;
      if(Math.abs(position.length()-feet)>animal.clearance+1.4)continue;
      const next=to.distanceTo(animal.normal)*this.globe.radius;
      if(next<animal.clearance+.25 && next<from.distanceTo(animal.normal)*this.globe.radius)return true;
    }
    return false;
  }
  pose(animal, direction, height, dt, turn) {
    const {group,normal}=animal;
    const first=animal.poseHeight===undefined;
    animal.poseHeight=first ? height : THREE.MathUtils.damp(animal.poseHeight,height,14,dt);
    group.position.copy(normal).multiplyScalar(this.globe.radius+animal.poseHeight);
    if((first || turn) && direction.lengthSq()>.9){
      const up=animal.up || normal, target=SurveyGeography.frame(up,direction);
      if(first)group.quaternion.copy(target);
      else group.quaternion.slerp(target,1-Math.exp(-9*dt));
    }
  }
  steer(animal, desired, dt) {
    const {normal}=animal;
    const heading=animal.travelHeading ??=desired.clone();
    heading.projectOnPlane(normal).normalize();
    if(!heading.lengthSq())return heading.copy(desired);
    const angle=Math.atan2(normal.dot(new THREE.Vector3().crossVectors(heading,desired)),heading.dot(desired));
    const limit=WILDLIFE_STEERING.turnRate*dt;
    return heading.applyAxisAngle(normal,THREE.MathUtils.clamp(angle,-limit,limit)).normalize();
  }
  move(animal,dt,player) {
    const {normal,home,group,rig,model}=animal;
    const radius=this.globe.radius, distance=normal.distanceTo(player)*radius;
    const far=distance>(model?.path===rig.distantVariant?.glb ? 25 : 34);
    const eco=this.ecosystems?.get(rig.id);
    const near=!rig.profile && eco && eco.skeletonId===rig.skeletonId ? new URL(eco.glb,universeBase).href : rig.glb;
    const usingBerth=animal.perch && animal.perch.phase!=='free';
    const path=far && !usingBerth && rig.distantVariant ? rig.distantVariant.glb : animal.failed===near?rig.glb:near;
    if (this.loadingModels<2 && !animal.pending && model?.path!==path && animal.failed!==path) this.detail(animal,path);
    if (!model) return;
    if(animal.landmark){
      const ease=THREE.MathUtils.smoothstep;
      fadeCreature(model,ease(this.time-animal.arrival,0,1.45)*
        (1-ease(distance,92,122))*(1-ease(this.flight.altitude,55,74)));
    }
    const north=SurveyGeography.northAt(normal), t=this.time+animal.phase;
    let desired=north.clone().applyAxisAngle(normal,animal.heading+.32*Math.sin(t*.23));
    let goal=null,arrival=0;
    // Grazers visit plant patches. Guardians patrol deposits inside their territory.
    if(this.time>=(animal.forageCheck || 0)){
      animal.forageCheck=this.time+1;
      animal.patch=null;
      if(/grazer|herd|pollinator|seed disperser/.test(rig.ecologicalRole) || rig.id==='rad-cathedralback'){
        let nearest=12;
        for(const cell of this.flight.art.cells.values())for(const patch of cell.foodPatches){
          const range=patch.n.distanceTo(normal)*radius;
          if(range<nearest){nearest=range;animal.patch=patch;}
        }
      }
      for(const node of this.flight.resources.nodes.values()){
        const botanical=resourceTypes[node.id][3]!=='stone';
        if((botanical?/grazer|herd|pollinator|peaceful/:/guardian|territorial/).test(rig.ecologicalRole) &&
           node.n.distanceTo(home)*radius<9){animal.patch=node;break;}
      }
    }
    if(animal.patch?.mesh.parent && animal.patch.n.distanceTo(normal)*radius>1.8){
      goal=animal.patch.n;
      arrival=1.8;
    }
    chooseWildlifeActivity(animal,this);
    if(animal.target){
      if(animal.activity==='flee'){
        goal=null;
        desired=normal.clone().sub(animal.target);
      }else{
        goal=animal.target;
        arrival={chase:animal.clearance+.35,graze:1.7,investigate:2.65}[animal.activity] || 0;
      }
    }
    const verticalGap=Math.abs(group.position.length()-radius-this.eyeHeight);
    const close=Math.hypot(distance,verticalGap)<7+animal.clearance+(animal.reacting ? .9 : 0) && this.flight.altitude<8;
    animal.reacting=close;
    const shy=/peaceful|herd|pollinator/.test(rig.ecologicalRole);
    const hunter=/predator/.test(rig.ecologicalRole);
    const wary=close && !shy && !hunter;
    const inTerritory=player.distanceTo(home)*radius<12;
    const homeRange=normal.distanceTo(home)*radius;
    // Turn back toward the interior before resuming the patrol, so the boundary
    // cannot send an animal in opposite directions on consecutive frames.
    animal.returningHome=homeRange>(animal.landmark?3:1)*(animal.returningHome?WILDLIFE_STEERING.leashEnd:WILDLIFE_STEERING.leashStart);
    if(close && shy){
      goal=null;
      desired=normal.clone().sub(player);
    }else if(animal.returningHome){
      goal=home;
      arrival=0;
    }else if(close && hunter && inTerritory){
      goal=player;
      arrival=animal.clearance+.45;
    }
    if(goal)desired=goal.clone().sub(normal);
    desired.projectOnPlane(normal).normalize();
    const idle=rig.animations[0];
    const hop=rig.motionProfile?.hop;
    const gait=hop && !rig.locomotionSpeedsMps.Hop ? 'Walk' : rig.generation?.primaryLocomotion || rig.animations.find(c=>rig.locomotionSpeedsMps[c]>0);
    if(distance<(animal.landmark?85:25) && Math.abs(group.position.length()-radius-this.eyeHeight)<(animal.landmark?65:20))recordAnimal(animal,this.globe);
    let clipName=wary || (!close && Math.sin(t*.35)<-.65) ? idle : gait;
    if (close && shy) clipName=['Flee','Run','Bound','Jet'].find(c=>rig.animations.includes(c)) || gait;
    const attack=close && hunter && inTerritory && this.flight.mode==='walk'
      && Math.hypot(distance,verticalGap)<animal.clearance+1.9 && THREE.AnimationClip.findByName(model.clips,'Attack');
    if(attack && t>(animal.attackReady || 0)){
      animal.attackEnd=t+attack.duration;animal.attackReady=t+attack.duration+3;
      if(groundCombat?.flight===this.flight)groundCombat.receiveAttack(animal);
      notifySurvey('Territorial wildlife nearby');
    }
    if(wary && rig.animations.includes('Alert'))clipName='Alert';
    if(!close)clipName=ecosystemMotion(animal,this,eco,gait,idle);
    if(animal.activity!=='rest' && animal.restStart){
      animal.restStart=0;
      const rise=model.clips.find(c=>c.name==='EcoRise');
      if(rise)animal.riseUntil=this.time+rise.duration;
    }
    if(animal.riseUntil>this.time && !close && model.clips.some(c=>c.name==='EcoRise'))clipName='EcoRise';
    if(t<animal.attackEnd)clipName='Attack';
    // Spring Kernel's baked lift provides the arc. Translate only during the airborne phase.
    let speed=(rig.locomotionSpeedsMps[clipName] || 0)*animal.scale;
    const hopClip=hop?.airborneNormalized && !rig.locomotionSpeedsMps.Hop && THREE.AnimationClip.findByName(model.clips,hop.clip);
    if(hopClip?.duration>0){
      const duration=hopClip.duration;
      if(close && shy && t>(animal.hopReady || 0)){
        animal.hopStart=t;animal.hopReady=t+duration+2;
      }
      const phase=(t-animal.hopStart)/duration;
      if(phase>=0 && phase<1){
        clipName=hop.clip;
        const [start,end]=hop.airborneNormalized;
        speed=phase>=start && phase<end ? rig.locomotionSpeedsMps.Flee*animal.scale : 0;
      }
    }
    if(animal.slowUntil>this.time)speed*=.15;
    const berth=updateWildlifePerch(this,animal,eco,dt,close || far);
    if(berth){clipName=berth.clip;speed=0;}
    const remaining=goal ? Math.max(0,normal.distanceTo(goal)*radius-arrival) : Infinity;
    const wantsMove=speed>0 && remaining>.01 && desired.lengthSq()>.9;
    const direction=wantsMove ? this.steer(animal,desired,dt) : desired;
    const alignment=wantsMove ? THREE.MathUtils.clamp(desired.dot(direction),0,1) : 0;
    const meters=Math.min(speed*dt,remaining)*alignment;
    const next=meters>0 ? normal.clone().addScaledVector(direction,meters/radius).normalize() : normal;
    const surface=this.globe.sample(next), ground=this.flight.terrain.ground(next);
    const wet=surface.water-ground, air=animal.habitat==='open sky', swim=rig.family==='aquatic';
    if(this.time>=(animal.checkAt || 0)){
      animal.checkAt=this.time+.4;
      const ahead=normal.clone().addScaledVector(direction,Math.max(.35,speed*.5)/radius).normalize();
      animal.blocked=!this.fitsSite(rig,ahead,animal.scale);
      if(!air && !swim){
        const east=north.clone().cross(normal);
        const run=Math.max(.4,animal.clearance);
        const rise=axis=>this.flight.terrain.ground(normal.clone().addScaledVector(axis,run/radius).normalize())-this.flight.terrain.ground(normal);
        animal.up=normal.clone().addScaledVector(north,-rise(north)/run).addScaledVector(east,-rise(east)/run).normalize();
      }
      if(animal.blocked && wantsMove)animal.heading+=1.8;
    }
    const unsuitableWater=!air && (swim ? wet<Math.max(2*animal.clearance+1,rig.generation?.requiredWaterDepthMeters || 0)
      : wet>(rig.generation?.maxAllowedShallowsMeters || 0));
    const canMove=wantsMove && !animal.blocked && !unsuitableWater;
    const moving=canMove && meters>0;
    if(speed>0 && !canMove && clipName!==hopClip?.name){
      clipName=idle;
    }
    if(moving)normal.copy(next);
    const floor=moving || next===normal ? ground : this.flight.terrain.ground(normal);
    let height=floor;
    if(air || swim){
      const water=moving || next===normal ? surface.water : this.globe.sample(normal).water;
      height=air ? Math.max(floor,water)+5+.45*Math.sin(t*.6) : water-Math.min((water-floor)*.5,1.8+animal.clearance);
    }
    if(berth){
      animal.poseHeight=floor+berth.height;
      group.quaternion.copy(animal.perch.mesh.quaternion);
      group.position.copy(normal).multiplyScalar(radius+animal.poseHeight);
      group.position.addScaledVector(new THREE.Vector3(0,0,1).applyQuaternion(group.quaternion),
        eco.perch.stagedActorTranslationGLTFMetersAtFixtureIdentity[2]*animal.scale);
    }else {
      const facePlayer=wary || t<animal.attackEnd;
      const facing=facePlayer ? player.clone().sub(normal).projectOnPlane(normal).normalize() : direction;
      this.pose(animal,facing,height,dt,canMove || facePlayer);
    }
    if(animal.hitUntil>this.time){
      const reaction=model.clips.find(c=>/^(hit|flinch|recoil|hurt)$/i.test(c.name));
      if(reaction)clipName=reaction.name;
    }
    if (model.action?.getClip().name!==clipName) {
      const clip=THREE.AnimationClip.findByName(model.clips,clipName);
      if (clip) {
        const previous=model.action;
        model.action=model.mixer.clipAction(clip).reset().play();
        if(previous)model.action.crossFadeFrom(previous,.22,false);
        if(eco?.additionalClips.find(c=>c.name===clipName)?.loop===false || clipName==='Attack' || clipName==='Alert' || rig.clipPlayback?.oneShot?.includes(clipName)){
          model.action.setLoop(THREE.LoopOnce,1);model.action.clampWhenFinished=true;
        }else if(clip.duration>0)model.action.time=animal.phase%clip.duration;
      }
    }
    // The cheaper distant mesh still needs a pose every frame, especially in VR.
    model.mixer.update(dt);
  }
  update(dt) {
    this.time+=dt;
    if (this.flight.altitude>75) {this.clear();return;}
    this.giant?.update(dt);
    if (!this.catalog) {
      if (!this.loading && this.time>=this.nextScan) {
        this.loading=true;
        loadWildlifeCatalog().then(c=>this.catalog=c).catch(e=>{this.loading=false;this.nextScan=this.time+5;console.warn('Wildlife unavailable',e);});
      }
      return;
    }
    if (this.time>=this.nextScan) {this.scan(this.flight.normal);this.nextScan=this.time+.65;}
    this.eyeHeight=this.flight.waterlineHeight();
    for (const animal of this.animals.values()) this.move(animal,dt,this.flight.normal);
  }
  remove(animal) {
    this.animals.delete(animal.key);
    if(animal.perch){animal.perch.mesh.removeFromParent();releaseWildlife(animal.perch.path);}
    animal.group.removeFromParent();
    removeWildlifeModel(animal.model);
  }
  clear() {
    if(this.giant){this.giant.closed=true;this.giant.clear();this.giant=new ColossalEncounter(this.flight,this.giant.spec);}
    for (const animal of this.animals.values()) this.remove(animal);
    this.nextScan=0;
  }
}
