/** Optional Codex reference. Standard materials; no app implementation or library dependency.
 * Pass your version of THREE and a fresh SkeletonUtils.clone() of the complete creature.
 * Select/hide actual body parts FROM THE MANIFEST before painting and before playing animation.
 */
const preserved=['PUPIL','EYES','EYE','MOUTH','TEETH','CLAW','HORN'];
const exposed=['SKIN_PRIMARY','SKIN_SECONDARY','SHELL','ARMOR','SCALE','FEATHER','FUR','MEMBRANE','MARKING','BELLY','MECHANICAL'];
const nativeEmission=['BIOLUMINESCENT','EMISSIVE'];
const adaptation=['REGION_HOT_CORE','REGION_EMISSION','REGION_MARKING'];
const volcano='volcanic-badlands';
const f=x=>Math.max(0,Math.min(1,x));
const srgb=x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4;
const display=x=>x<=.0031308?x*12.92:1.055*x**(1/2.4)-.055;
const rgb=c=>[1,3,5].map(i=>srgb(parseInt(c.slice(i,i+2),16)/255));
const lerp=(a,b,t)=>a+(b-a)*t;
const roles=[...preserved,...exposed,...nativeEmission,...adaptation].sort((a,b)=>b.length-a.length);
export function regionalRole(name=''){
 return roles.find(x=>name===x || (name.startsWith(x)&&/^[_ .:-]/.test(name[x.length]||'')))??null;
}
export function stableU01(...parts){
 let h=2166136261;
 const key=JSON.stringify(parts);
 for(let i=0;i<key.length;i++){h^=key.charCodeAt(i);h=Math.imul(h,16777619);}
 h^=h>>>16;h=Math.imul(h,2246822519);h^=h>>>13;h=Math.imul(h,3266489917);h^=h>>>16;
 return (h>>>0)/4294967296;
}
export function selectRegionalSettings(catalog,theme,{planetSeed,speciesSeed,override={}}){
 const recipe=catalog.recipes[theme];
 if(!recipe)return null;
 const h=(...keys)=>stableU01(planetSeed,speciesSeed,theme,...keys);
 const sel=(xs,key)=>xs[Math.min(xs.length-1,Math.floor(h(key)*xs.length))];
 const layout=override.layout??sel(recipe.layouts.map(x=>x.id),'layout');
 if(!recipe.layouts.some(x=>x.id===layout))throw Error('Unknown region layout '+layout);
 const resolve=(role)=>{
  const c=override[role]??sel(recipe.paletteSRGB[role],role);
  if(typeof c!=='string'||!/^#[0-9a-f]{6}$/i.test(c))throw Error('Invalid sRGB '+role);
  return c;
 };
 const ev=override.emissionIntensity??lerp(...recipe.emissionIntensityRange,h('emission-intensity'));
 const fixed=theme==='tropical-coast'?'tide-bands':theme==='bioluminescent-forest'?'lumen-channels':null;
 return {
  version:catalog.version,theme,layout,fittedLayout:Object.hasOwn(override,'fittedLayout')?override.fittedLayout:((theme===volcano)?(h('fitted')<.5?'fissure-ash':'fissure-mantle'):fixed),
  body:resolve('body'),secondary:resolve('secondary'),mark:resolve('mark'),emission:resolve('emission'),
  markingStrength:f(override.markingStrength??(.67+.30*h('mark-opacity'))), secondaryStrength:f(override.secondaryStrength??(.58+.29*h('secondary-opacity'))),
  emissionIntensity:Math.max(0,Math.min(ev,recipe.emissionIntensityRange[1])), roughness:f(override.roughness??lerp(...recipe.roughnessRange,h('roughness'))),
  flipU:override.flipU??(h('asymmetry')<.5),offsetU:override.offsetU??((h('offset-U')-.5)*.084),offsetV:override.offsetV??((h('offset-V')-.5)*.032),
 };
}
// maskPixels may be 3 or 4 channels, top row first. An alpha channel is ignored.
export function composeRegionalPixels(maskPixels,width,height,appearance,role){
 if(![3*width*height,4*width*height].includes(maskPixels.length))throw Error('Bad regional mask byte count');
 const step=maskPixels.length/(width*height);
 const albedo=new Uint8Array(width*height*4),emissive=new Uint8Array(width*height*4);
 const b=rgb(appearance.body),s=rgb(appearance.secondary),m=rgb(appearance.mark),core=rgb(appearance.emission);
 const hot=appearance.theme===volcano;
 const needsMask=!hot||role==='SHELL'||role==='ARMOR';
 const smooth=(t)=>{const x=f(t);return x*x*(3-2*x)};
 const w=role==='SKIN_SECONDARY'?.58:role==='BELLY'?.56:role==='MEMBRANE'?.35:.18;
 const markMul=role==='BELLY'?.25:role==='MECHANICAL'?.48:1;
 for(let i=0,p=0;i<maskPixels.length;i+=step,p+=4){
  // Mix linear pigment; texture pixels store sRGB exactly once. Emission is linear density.
  const red=needsMask?maskPixels[i]/255:0;
  const green=maskPixels[i+1]/255;
  const blue=needsMask?maskPixels[i+2]/255:0;
  const blend=f(w+(.82-w)*green*appearance.secondaryStrength),mark=f(red*markMul*appearance.markingStrength);
  const ignition=hot?smooth((blue-.14)/.58)*.75:0;
  for(let j=0;j<3;j++){
   const under=lerp(b[j],s[j],blend);const painted=lerp(lerp(under,m[j],mark),core[j],ignition);
   albedo[p+j]=Math.round(255*f(display(painted)));
   emissive[p+j]=Math.round(255*f(blue));
  }
  albedo[p+3]=emissive[p+3]=255;
 }
 return {albedo,emissive,width,height};
}
const active=o=>{for(;o;o=o.parent)if(!o.visible)return false;return true;};
const adapted=o=>{for(;o;o=o.parent)if(o.userData?.regionTheme&&o.userData?.regionLayout)return o;return null;};
const anatomy=o=>{for(;o;o=o.parent)if(['torso','trunk','mantle','body','dorsal-shell'].includes(o.userData?.creatureSlot))return o;return null;};
const fittedFrom=(root,torso,theme,want)=>{
 const rows=[];
 root.traverse(o=>{if(o.userData?.regionTheme&&o.userData.regionLayout)rows.push(o);});
 const key=theme===volcano?'volcanic':theme==='tropical-coast'?'coastal':theme==='bioluminescent-forest'?'luminous':theme;
 let candidates=rows.filter(o=>o.userData.requiresTorso===torso&&[key,theme].includes(o.userData.regionTheme)&&o.userData.bodyFitted===true);
 if(!torso)candidates=[];
 const desired=candidates.find(o=>o.userData.regionLayout===want);
 // If the saved fitted choice is missing or null, fail closed to regular paint.
 const picked=desired?.userData.regionLayout??null;
 const visible=new Set(candidates.filter(a=>a.userData.regionLayout===picked));
 const all=rows.map(o=>[o,o.visible]);
 rows.forEach(o=>o.visible=visible.has(o));
 const any=[...visible];
 return {visibleNodes:any.map(o=>o.name),fittedFissures:any.some(o=>o.userData.fittedFissures===true),
  bodyFitted:any.length>0,
  picked,restore:()=>all.forEach(([o,v])=>o.visible=v)};
};
export function bindProjection(THREE,root,bodyMeshNames=[]){
 root.updateMatrixWorld(true);const rootInverse=root.matrixWorld.clone().invert();
 const full=[],wanted=[],usedNames=new Set();
 root.traverse(o=>{
  if(!o.isMesh||!active(o)||adapted(o))return;
  const pos=o.geometry?.getAttribute('position');
  if(!pos?.count)return;
  full.push(o);
  let match=false;
  for(let n=o;n;n=n.parent){if(bodyMeshNames.includes(n.name)){match=true;usedNames.add(n.name);break;}}
  if(match || (!bodyMeshNames.length&&anatomy(o)))wanted.push(o);
 });
 if(bodyMeshNames.length&&!wanted.length)throw Error('No requested body mesh nodes found for bind-space projection');
 const selected=wanted.length?wanted:full;
 const box=new THREE.Box3(),point=new THREE.Vector3();
 for(const o of selected){
  const world=rootInverse.clone().multiply(o.matrixWorld),pa=o.geometry.getAttribute('position');
  for(let i=0;i<pa.count;i++)box.expandByPoint(point.fromBufferAttribute(pa,i).applyMatrix4(world));
 }
 if(box.isEmpty())throw Error('No selected rest-body projection geometry');
 return {min:box.min.toArray(),max:box.max.toArray(),plane:'dorsalXZ',sampledBodyMeshes:selected.map(o=>o.name)};
}
function dataTexture(THREE,pixels,width,height,color){
 const t=new THREE.DataTexture(pixels,width,height,THREE.RGBAFormat);
 t.colorSpace=color?THREE.SRGBColorSpace:THREE.NoColorSpace;
 t.wrapS=t.wrapT=THREE.ClampToEdgeWrapping;t.magFilter=THREE.LinearFilter;
 t.minFilter=THREE.LinearMipmapLinearFilter;t.generateMipmaps=true;t.flipY=false;t.needsUpdate=true;
 return t;
}
export function installRegionalMaterials(THREE,root,pigment,decodedMask,{selectedTorso,bindFrame,bodyMeshNames=[],layoutTag,allowOriginalTextureOverride=false}={}){
 if(!pigment)return {applied:false,dispose:()=>{}};
 const adorned=fittedFrom(root,selectedTorso,pigment.theme,(layoutTag===undefined?pigment.fittedLayout:layoutTag));
 const proj=bindFrame??bindProjection(THREE,root,bodyMeshNames);
 root.updateMatrixWorld(true);const inv=root.matrixWorld.clone().invert();
 const reap=[],mapSet=new Map(),remember=[];
 const fit=adorned.fittedFissures;
 const tcol=new THREE.Color();
 const isFlat=(m)=>!m.map||allowOriginalTextureOverride;
 let changedCount=0;
 const glow=(role)=>pigment.emissionIntensity>0&&(!(pigment.theme===volcano)||role==='SHELL'||role==='ARMOR');
 try {
 root.traverse(o=>{
  if(!o.isMesh||!active(o))return;
  const at=adapted(o);
  const attachedPart=anatomy(o);
  const attachedID=attachedPart?.userData?.creatureVariant;
  const noMask=adorned.bodyFitted&&(
   attachedID===selectedTorso||bodyMeshNames.some(name=>{for(let n=o;n;n=n.parent)if(n.name===name)return true;return false;})
  );
  const beforeMat=o.material,beforeGeo=o.geometry;
  const apply=(src)=>{
   if(!src?.isMeshStandardMaterial)return src;
   const role=regionalRole(src.name);
   if(!role||preserved.includes(role))return src;
   if(at){
    if(!adaptation.includes(role))return src;
    const m=src.clone();reap.push(m);
    const warm=rgb(pigment.mark),hot=rgb(pigment.emission);
    const base=role==='REGION_MARKING'?warm:role==='REGION_HOT_CORE'?hot:warm.map((c,i)=>lerp(c,hot[i],.41));
    m.color.setRGB(...base);
    m.emissive?.setRGB(...base);m.emissiveIntensity=role==='REGION_MARKING'?0:role==='REGION_HOT_CORE'?pigment.emissionIntensity:pigment.emissionIntensity*.63;
    changedCount++;
    return m;
   }
   if(nativeEmission.includes(role)){
    if(pigment.emissionIntensity<=0)return src; // native markings retained on scenes that do not add more glow
    const m=src.clone();reap.push(m);m.emissive.setRGB(...rgb(pigment.emission));m.emissiveIntensity=pigment.emissionIntensity*.46;
    changedCount++;
    return m;
   }
   if(!exposed.includes(role)||!isFlat(src))return src;
   const m=src.clone();reap.push(m);m.roughness=pigment.roughness;
   const raw=rgb(role==='SKIN_SECONDARY'||role==='BELLY'?pigment.secondary:pigment.body);
   if(noMask){
    // Fitted physical adaptation owns all torso mark/glow. Never add a second shader fissure.
    m.color.setRGB(...raw);changedCount++;return m;
   }
   let map=mapSet.get(role);
   if(!map){
    const {albedo,emissive,width,height}=composeRegionalPixels(decodedMask.pixels,decodedMask.width,decodedMask.height,pigment,role);
    map={map:dataTexture(THREE,albedo,width,height,true),emissive:glow(role)?dataTexture(THREE,emissive,width,height,false):null};
    reap.push(map.map);if(map.emissive)reap.push(map.emissive);mapSet.set(role,map);
   }
   m.color.setRGB(1,1,1);m.map=map.map;m.vertexColors=false;
   if(glow(role)){
    m.emissive.setRGB(...rgb(pigment.emission));m.emissiveMap=map.emissive;m.emissiveIntensity=pigment.emissionIntensity;
   }
   changedCount++;
   return m;
  };
  const prev=Array.isArray(beforeMat)?beforeMat:[beforeMat];
  const mats=prev.map(apply);
  if(mats.every((m,i)=>m===prev[i]))return;
  remember.push({o,m:beforeMat,g:beforeGeo});
  o.material=Array.isArray(beforeMat)?mats:mats[0];
  if(!at&&!noMask&&mats.some((m,i)=>m!==prev[i]&&m.map&&m.map!==prev[i]?.map)){
   const src=beforeGeo.getAttribute('position');
   const g=beforeGeo.clone(),p=new THREE.Vector3(),world=inv.clone().multiply(o.matrixWorld),uv=new Float32Array(src.count*2);
   const plane=proj.plane==='flankZY'?[2,1]:[0,2];
   for(let i=0;i<src.count;i++){
    const q=p.fromBufferAttribute(src,i).applyMatrix4(world).toArray();
    const normalized=j=>(q[j]-proj.min[j])/Math.max(.001,proj.max[j]-proj.min[j]);
    const a=normalized(plane[0]),b=normalized(plane[1]);
    uv[2*i]=f((pigment.flipU?1-a:a)+pigment.offsetU);
    uv[2*i+1]=f(b+pigment.offsetV);
   }
   g.setAttribute('uv',new THREE.BufferAttribute(uv,2));o.geometry=g;reap.push(g);
  }
 });
 }catch(e){
  for(const {o,m,g} of remember){o.material=m;o.geometry=g;}
  for(const a of reap)a.dispose();adorned.restore();throw e;
 }
 return {applied:true,bindFrame:proj,visibleRegionNodes:adorned.visibleNodes,actualFittedLayout:adorned.picked,changedMaterials:changedCount,
  disableExistingCrackEffectFor:fit?[selectedTorso]:[],
  dispose:()=>{for(const {o,m,g} of remember){o.material=m;o.geometry=g;}for(const a of reap)a.dispose();adorned.restore();}};
}
export async function loadMaskPNG(url){
 const r=await fetch(url);
 if(!r.ok)throw Error('Regional mask '+r.status+' '+url);
 const image=await createImageBitmap(await r.blob(),{colorSpaceConversion:'none'});
 const c=typeof OffscreenCanvas==='undefined'?Object.assign(document.createElement('canvas'),{width:image.width,height:image.height}):new OffscreenCanvas(image.width,image.height);
 const ctx=c.getContext('2d',{willReadFrequently:true});
 ctx.drawImage(image,0,0);const p=ctx.getImageData(0,0,image.width,image.height);image.close();
 return {width:p.width,height:p.height,pixels:p.data};
}
