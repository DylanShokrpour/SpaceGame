// Dot's GLBs are measured in metres. All positions below stay in the planet's
// local frame, so moving the origin for VR entry also moves every landmark.
const orbitalManifestURL=new URL('./planet-art/orbital/orbital-planet-art.json',document.baseURI);
let orbitalCatalogue;

async function readOrbitalJSON(path) {
  const response=await fetch(new URL(path,orbitalManifestURL));
  if(!response.ok && response.status!==0) throw Error(response.url+' '+response.status);
  return response.json();
}

async function loadOrbitalCatalogue() {
  const manifest=await readOrbitalJSON(orbitalManifestURL);
  const [styles,optics]=await Promise.all([readOrbitalJSON(manifest.materialPresets),readOrbitalJSON(manifest.weatherOptics)]);
  return {primary:manifest.assets.filter(a=>a.detail==='near'),styles,optics};
}

function orbitalColors(recipe,globe) {
  const colors={...recipe.colorsSRGB};
  if(globe.seed%2) Object.assign(colors,recipe.seededAlternative?.overridesSRGB);
  const p=globe.palette;
  const pigments={ROCK_BASE:p.stone,ROCK_DARK:p.stone,ROCK_LIGHT:p.stone,
    VEGETATION:p.foliage,VEGETATION_LIGHT:p.secondary,VEGETATION_DARK:p.foliage,
    SOIL:p.soil,SAND:p.sand,WOOD:p.bark,CRYSTAL:p.crystal,BLOSSOM:p.flower,BIOLUMINESCENT:p.emissive};
  for(const [role,hex] of Object.entries(pigments)){
    const shade=role.endsWith('_DARK') ? .48 : role.endsWith('_LIGHT') ? 1.35 : 1;
    colors[role]=new THREE.Color(hex).multiplyScalar(shade).lerp(new THREE.Color(colors[role]),.25);
  }
  return colors;
}

function fitsOrbitalRegion(asset,site,globe,n) {
  const id=asset.id, mode=asset.placement.mode, h=site.ground-site.water;
  if(mode==='submerged') return h < -asset.dimensionsMeters[1]*1.6 && h>-28;
  if(mode==='shoreline') return !id.includes('foam') && Math.abs(h)<3;
  if(mode!=='terrain' || h<3) return false;
  if(id.startsWith('volcano-')) return globe.theme.id==='VolcanicBadlands' && h>100;
  if(id.startsWith('ice-')) return globe.theme.id==='Stormlands' && h>200;
  if(id.startsWith('geo-') || id.startsWith('crystal-')) return h>85;
  if(id.startsWith('forest-')) return h<160 && globe.woodland(n)>.48;
  if(id.startsWith('alien-') || id.startsWith('glow-')) return h<110;
  return false;
}

function orbitalMount(g,asset,n,scale,yaw,site) {
  const north=SurveyGeography.northAt(n), east=north.clone().cross(n);
  const groundAt=(axis,d)=>g.height(n.clone().addScaledVector(axis,d/g.radius).normalize());
  const slopeN=(groundAt(north,4)-groundAt(north,-4))/8;
  const slopeE=(groundAt(east,4)-groundAt(east,-4))/8;
  if(Math.hypot(slopeN,slopeE)>Math.tan((asset.placement.slopeMaxDegrees??34)*Math.PI/180)) return null;
  if(asset.placement.contactProfile==='cliff_back'){
    const uphill=north.clone().multiplyScalar(slopeN).addScaledVector(east,slopeE).normalize();
    const span=asset.dimensionsMeters[2]*scale*.5;
    if(groundAt(uphill,span)<=site.water || groundAt(uphill,-span)>=site.water) return null;
  }
  const up=n.clone().addScaledVector(north,-slopeN).addScaledVector(east,-slopeE).normalize();
  let forward=north.clone().applyAxisAngle(n,yaw);
  if(asset.placement.mode==='shoreline' || asset.id.startsWith('geo-')){
    // GLB +Z faces downhill toward the sea or valley; -Z points uphill.
    if(Math.hypot(slopeN,slopeE)>.01) forward=north.clone().multiplyScalar(slopeN).addScaledVector(east,slopeE);
  }
  forward.addScaledVector(up,-forward.dot(up)).normalize();
  const rotation=SurveyGeography.frame(up,forward);
  const anchors=asset.attachmentAnchors;
  const anchor=anchors[asset.placement.primaryAnchor]?.position || [0,0,0];
  const base=new THREE.Vector3().fromArray(anchor);
  const position=n.clone().multiplyScalar(g.radius+site.ground);
  const supports=Object.entries(anchors).filter(([key])=>/PIER|SUPPORT|FOOT/.test(key)).map(([,v])=>v.position);
  if(!supports.length){
    const outline=asset.terrainBlending.contactOutlineXZ;
    if(outline) for(let i=0;i<outline.length;i+=Math.max(1,Math.floor(outline.length/8))) supports.push([outline[i][0],0,outline[i][1]]);
    else {
      const [w,,d]=asset.dimensionsMeters;
      supports.push([w*.36,0,0],[-w*.36,0,0],[0,0,d*.36],[0,0,-d*.36]);
    }
  }
  let low=0,high=0;
  for(const point of supports){
    const foot=new THREE.Vector3().fromArray(point).sub(base).multiplyScalar(scale).applyQuaternion(rotation).add(position);
    const radius=foot.length(), error=g.radius+g.height(foot.normalize())-radius;
    low=Math.min(low,error);high=Math.max(high,error);
  }
  const overlap=Math.max(.25, -asset.boundsMeters.min[1]*scale);
  if(high-low>overlap+Math.min(2,asset.dimensionsMeters[1]*scale*.12)) return null;
  position.addScaledVector(n,low).sub(base.multiplyScalar(scale).applyQuaternion(rotation));
  return {position,rotation};
}

class SurveyOrbitalArt {
  constructor(flight) {
    this.flight=flight;
    this.globe=flight.globe;
    this.group=new THREE.Group();
    flight.root.add(this.group);
    this.records=[];
    this.cloudDrift=new THREE.Matrix4();
    this.models=new Map();
    this.ready=this.initialize().catch(error=>console.warn('Orbital art unavailable',error));
  }
  async initialize(){
    orbitalCatalogue??=loadOrbitalCatalogue().catch(error=>{orbitalCatalogue=null;throw error;});
    const [{primary,styles,optics}]=await Promise.all([orbitalCatalogue,this.flight.geographyReady]);
    if(this.closed) return;
    const g=this.globe;
    const recipe=styles.worlds.find(w=>w.worldType.replace(/^The /,'')===g.theme.name) ||
      styles.futureFamilies.find(w=>w.id===g.theme.orbitalStyle);
    if(!recipe) return;
    const atmosphere=styles.atmosphereProfiles[recipe.atmosphere];
    const opticsProfile=optics.profiles[recipe.atmosphere];
    this.colors=orbitalColors(recipe,g);
    this.flight.applyOrbitalStyle(atmosphere,styles.waterProfiles[recipe.water],opticsProfile,this.colors);
    const choices=primary.filter(a=>a.worldTypes.includes(recipe.worldType) || g.theme.orbitalAssetIds?.includes(a.id));
    // Keep the last explored world's exact placements across page reloads.
    // Other charted worlds are reconstructed from their geography seed.
    if(this.restoreSites(choices)) return;
    const clouds=choices.filter(a=>opticsProfile.suggestedAssetIds.includes(a.id) && a.placement.mode==='air');
    const roll=(i,channel)=>SurveyGeography.random(g.seed,i,channel);
    const range=(limits,t)=>SurveyGeography.mix(limits[0],limits[1],t);
    const vents=choices.filter(a=>a.placement.socket==='EMITTER_VENT_1');
    const count=Math.round(520*range(atmosphere.projectedCloudCoverageFraction,roll(0,9)));
    // Uniform sphere sampling uses uniform latitude sine, avoiding pole clusters.
    let sliceStart=performance.now();
    for(let i=0;i<count+Math.round(g.radius/8);i++){
      if(performance.now()-sliceStart>4){
        await new Promise(resolve=>setTimeout(resolve,0));
        if(this.closed) return;
        sliceStart=performance.now();
      }
      const y=2*roll(i,17)-1, lon=roll(i,4)*Math.PI*2, circle=Math.sqrt(1-y*y);
      const n=new THREE.Vector3(circle*Math.sin(lon),y,circle*Math.cos(lon));
      const site=g.sample(n), air=i<count;
      const eligible=air?clouds:choices.filter(a=>fitsOrbitalRegion(a,site,g,n));
      if(!eligible.length) continue;
      const asset=eligible[Math.floor(roll(i,8)*eligible.length)];
      const p=asset.placement, yaw=roll(i,11)*Math.PI*2;
      let scale,mount;
      if(air){
        scale=g.radius*range(p.largestHorizontalWidthRadiusRange,roll(i,15))/Math.max(asset.dimensionsMeters[0],asset.dimensionsMeters[2]);
        const rotation=SurveyGeography.frame(n,SurveyGeography.northAt(n).applyAxisAngle(n,yaw));
        let terrainTop=Math.max(site.water,site.ground);
        for(const [x,z] of [[-.45,0],[.45,0],[0,-.45],[0,.45]]){
          const edge=new THREE.Vector3(x*asset.dimensionsMeters[0],0,z*asset.dimensionsMeters[2])
            .applyQuaternion(rotation).multiplyScalar(scale/g.radius).add(n).normalize();
          const sample=g.sample(edge);
          terrainTop=Math.max(terrainTop,sample.water,sample.ground);
        }
        const clearance=terrainTop+asset.dimensionsMeters[1]*scale*.6;
        const height=Math.max(clearance,g.radius*range(p.altitudeCenterRadiusRange,roll(i,20)));
        const position=n.clone().multiplyScalar(g.radius+height);
        const anchor=asset.attachmentAnchors[p.primaryAnchor]?.position;
        if(anchor) position.sub(new THREE.Vector3().fromArray(anchor).multiplyScalar(scale).applyQuaternion(rotation));
        mount={position,rotation};
      }else{
        scale=range(p.recommendedUniformScale || p.suggestedUniformScale || p.uniformScaleRange || [.82,1.2],roll(i,15));
        mount=orbitalMount(g,asset,n,scale,yaw,site);
        if(!mount) continue;
      }
      const record={planetSeed:g.seed,siteId:i,nearAssetId:asset.id,normal:n,elevation:site.ground,
        paintSeed:g.seed,yaw,scale,...mount,asset,width:Math.max(...asset.dimensionsMeters)*scale};
      this.records.push(record);
      if(asset.id.startsWith('volcano-') && vents.length && asset.attachmentAnchors.EMITTER_VENT_1){
        const plume=vents[Math.floor(roll(i,45)*vents.length)];
        const position=new THREE.Vector3().fromArray(asset.attachmentAnchors.EMITTER_VENT_1.position)
          .multiplyScalar(scale).applyQuaternion(mount.rotation).add(mount.position);
        this.records.push({...record,asset:plume,nearAssetId:plume.id,siteId:i+'-vent',position,
          width:Math.max(...plume.dimensionsMeters)*scale});
      }
      if(asset.id.startsWith('forest-')){
        // A wooded patch has neighboring crowns. Keep gaps wherever the biome
        // changes, the bank floods, or the next footprint fails the support test.
        const north=SurveyGeography.northAt(n),east=north.clone().cross(n);
        for(let j=1;j<=8;j++){
          const angle=roll(i,50+j)*Math.PI*2, spread=record.width*(.8+j*.26);
          const neighbor=n.clone().addScaledVector(north,Math.cos(angle)*spread/g.radius)
            .addScaledVector(east,Math.sin(angle)*spread/g.radius).normalize();
          const sample=g.sample(neighbor);
          if(!fitsOrbitalRegion(asset,sample,g,neighbor)) continue;
          const turn=yaw+angle, fit=orbitalMount(g,asset,neighbor,scale,turn,sample);
          if(fit) this.records.push({...record,...fit,siteId:i+'-canopy-'+j,normal:neighbor,elevation:sample.ground,yaw:turn});
        }
      }
    }
    // Stable, serializable addresses live on the same definition as the terrain.
    // Rebuilding from the saved planet seed reproduces them without storing meshes.
    g.orbitalSites=this.records.map(r=>({planetSeed:r.planetSeed,siteId:r.siteId,assetId:r.nearAssetId,
      direction:r.normal.toArray(),elevation:r.elevation,rotation:r.rotation.toArray(),
      position:r.position.toArray(),scale:r.scale,yaw:r.yaw,paintSeed:r.paintSeed}));
  }
  saveSites(){
    if(this.closed || !this.globe.orbitalSites) return;
    try {
      const g=this.globe;
      localStorage.setItem('planet-parade-orbital-sites-v1',JSON.stringify({
        seed:g.seed,profile:g.profile,sites:g.orbitalSites}));
    } catch { /* Storage may be full. The chart seed still reproduces the sites. */ }
  }
  restoreSites(choices){
    const g=this.globe;
    try {
      const saved=JSON.parse(localStorage.getItem('planet-parade-orbital-sites-v1'));
      if(saved?.seed!==g.seed || saved.profile!==g.profile || !Array.isArray(saved.sites)) return false;
      const byId=new Map(choices.map(asset=>[asset.id,asset]));
      const restored=saved.sites.map(site=>{
        const asset=byId.get(site.assetId);
        if(!asset || !Number.isFinite(site.scale) || site.scale<=0 ||
          ![site.direction,site.position,site.rotation].every((v,i)=>
            Array.isArray(v) && v.length===(i===2?4:3) && v.every(Number.isFinite))) throw Error('Invalid site');
        return {...site,nearAssetId:asset.id,asset,width:Math.max(...asset.dimensionsMeters)*site.scale,
          position:new THREE.Vector3().fromArray(site.position),normal:new THREE.Vector3().fromArray(site.direction),
          rotation:new THREE.Quaternion().fromArray(site.rotation)};
      });
      this.records=restored;
      g.orbitalSites=saved.sites;
      return true;
    } catch {return false;}
  }
  // One batch per visible model variant; repeated cloud patches share draw calls.
  requestModel(path,asset){
    const batch={parts:[],sites:[],loaded:false};
    this.models.set(path,batch);
    const capacity=this.records.filter(r=>r.asset===asset).length;
    new THREE.GLTFLoader().load(new URL(path,orbitalManifestURL).href,gltf=>{
      const geometries=new Set(),materials=new Set(),textures=new Set();
      gltf.scene.updateMatrixWorld(true);
      gltf.scene.traverse(node=>{
        if(!node.isMesh) return;
        geometries.add(node.geometry);
        const tint=material=>{
          if(materials.has(material)) return;
          materials.add(material);
          for(const value of Object.values(material)) if(value?.isTexture) textures.add(value);
          const slot=asset.materials.find(s=>s.name===material.name), color=this.colors[slot?.paletteKey];
          // Each loaded template belongs to this planet only. Its instances share the result.
          if(!slot?.safeToTint || !color || !material.color) return;
          material.color.set(color).multiplyScalar(slot.toneMultiplierLinear??1);
          const peak=Math.max(...slot.emissiveFactorLinear);
          if(peak>0 && material.emissive){
            material.emissive.set(color);
            material.emissive.multiplyScalar(peak/Math.max(.0001,material.emissive.r,material.emissive.g,material.emissive.b));
          }
        };
        for(const material of [].concat(node.material)) tint(material);
        const mesh=new THREE.InstancedMesh(node.geometry,node.material,capacity);
        mesh.count=0;
        // One conservative sphere covers every planet-local instance in this batch.
        mesh.boundingSphere=new THREE.Sphere(new THREE.Vector3(),this.globe.radius*1.8);
        batch.parts.push({mesh,local:node.matrixWorld.clone()});
      });
      batch.release=()=>{
        for(const {mesh} of batch.parts){mesh.removeFromParent();mesh.dispose();}
        for(const resource of [...geometries,...materials,...textures]) resource.dispose();
      };
      if(this.closed){batch.release();return;}
      for(const {mesh} of batch.parts) this.group.add(mesh);
      batch.loaded=true;
      this.lastEye=null;
    },undefined,err=>{console.warn('Orbital model unavailable: '+path,err);});
    return batch;
  }
  stream(n,altitude){
    if(!this.globe.orbitalSites || this.closed) return;
    const eye=n.clone().multiplyScalar(this.globe.radius+altitude);
    const time=this.flight.terrain.water.uniforms.time.value;
    const weatherStep=Math.floor(time*3);
    if(this.lastEye && this.weatherStep===weatherStep && eye.distanceTo(this.lastEye)<Math.max(.8,altitude*.004)) return;
    this.weatherStep=weatherStep;
    this.lastEye=eye;
    for(const batch of this.models.values()) batch.sites.length=0;
    const position=new THREE.Vector3(),scale=new THREE.Vector3();
    for(const r of this.records){
      const distance=eye.distanceTo(r.position), size=r.width/Math.max(1,distance);
      if(n.dot(r.normal)<this.globe.radius/Math.max(this.globe.radius,eye.length())-.18 || size<.0012) continue;
      const far=r.asset.distantVariants[0];
      const useFar=far && size<(r.path===r.asset.glb? .065:.09);
      const path=useFar?far.glb:r.asset.glb;
      let batch=this.models.get(path) || this.requestModel(path,r.asset);
      // Keep the previous representation until its replacement is resident.
      if(batch.loaded) r.path=path;
      else batch=this.models.get(r.path);
      if(batch?.loaded){
        position.copy(r.position);
        if(r.asset.placement.mode!=='air'){
          // The coarse globe approximates the true relief. Keep the feet on the
          // currently displayed triangle while it refines to the recorded elevation.
          position.addScaledVector(r.normal,this.flight.terrain.ground(r.normal)-r.elevation);
        }
        const matrix=r.renderMatrix??=new THREE.Matrix4();
        matrix.compose(position,r.rotation,scale.setScalar(r.scale));
        if(r.asset.placement.mode==='air'){
          const angle=.004*Math.sin(time*.037+r.yaw);
          matrix.premultiply(this.cloudDrift.makeRotationY(angle));
        }
        batch.sites.push(matrix);
      }
    }
    const instance=new THREE.Matrix4();
    for(const batch of this.models.values()) for(const {mesh,local} of batch.parts){
      mesh.count=batch.sites.length;mesh.visible=mesh.count>0;
      for(let i=0;i<mesh.count;i++) mesh.setMatrixAt(i,instance.multiplyMatrices(batch.sites[i],local));
      mesh.instanceMatrix.needsUpdate=true;
    }
  }
  dispose(){
    this.closed=true;
    this.group.removeFromParent();
    for(const batch of this.models.values()) batch.release?.();
    this.models.clear();
  }
}

