/** Pure reference selectors only; import from your own game after review.
 * Does not spawn, animate, drive movement, overwrite a V2 save, or create meshes.
 */
const enc=new TextEncoder();
const sort=(a,b)=>a<b?-1:a>b?1:0;
const orders=o=>Object.keys(o??{}).sort(sort);
export const version='pp-wildlife-modular-v3';
export function seedFraction(seed,label) {
  let h=0x811c9dc5;
  for(const byte of enc.encode(JSON.stringify([String(seed),label]))) h=Math.imul(h^byte,16777619)>>>0;
  return h/4294967296;
}
export function partRowKey(profile,parts) {
  return JSON.stringify(orders(profile.slots).map(slot=>[slot,parts?.[slot]??null]));
}
function matches(parts,{slot,id}={}){return parts[slot]===id;}
function rulesPass(profile,parts) {
  const c=profile.compatibility??{};
  return (c.requires??[]).every(r=>!matches(parts,r.when)||r.anyOf?.some(p=>matches(parts,p))) &&
    (c.excludes??[]).every(r=>!r.allOf?.every(p=>matches(parts,p)));
}
const allowlists=new WeakMap(), rowCache=new WeakMap();
function allowKeys(profile){
  if(!allowlists.has(profile)) allowlists.set(profile,new Set((profile.testedConfigurations??[]).map(r=>partRowKey(profile,r.parts??r))));
  return allowlists.get(profile);
}
export function validParts(profile,parts) {
  if(!parts||Array.isArray(parts)||typeof parts!=='object')return false;
  const ids=orders(profile.slots);
  if(Object.keys(parts).length!==ids.length||ids.some(slot=>!profile.slots[slot].options.some(o=>o.id===parts[slot]))||!rulesPass(profile,parts))return false;
  if(profile.compatibility?.mode==='cartesian-verified')return true;
  if(profile.compatibility?.mode==='tested-only')return allowKeys(profile).has(partRowKey(profile,parts));
  return false;
}
function deriveRows(profile) {
  const slots=orders(profile.slots);
  if(profile.compatibility?.mode==='tested-only') {
    const out=new Map();
    for(const r of profile.testedConfigurations??[]){const parts=r.parts??r, key=partRowKey(profile,parts);if(validParts(profile,parts))out.set(key,Object.fromEntries(slots.map(s=>[s,parts[s]])));}
    return Array.from(out.entries()).sort(([a],[b])=>sort(a,b)).map(([,r])=>r);
  }
  if(profile.compatibility?.mode!=='cartesian-verified')return [];
  let rows=[{}];
  for(const slot of slots) rows=rows.flatMap(row=>profile.slots[slot].options.map(x=>x.id).sort(sort).map(id=>({...row,[slot]:id})));
  return rows.filter(row=>validParts(profile,row));
}
export function legalRows(profile) {
  if(!rowCache.has(profile))rowCache.set(profile, Object.freeze(deriveRows(profile).map(row=>Object.freeze(row))));
  return rowCache.get(profile);
}
export function selectParts(profile,speciesSeed) {
  const rows=legalRows(profile);
  if(!rows.length)throw new Error('No verified rows for '+profile.profileId);
  return rows[Math.floor(seedFraction(speciesSeed,profile.profileId+'|anatomy')*rows.length)];
}
export function nodeSelection(profile,parts,appearance={}) {
  if(!validParts(profile,parts))throw new Error('Unverified anatomy for '+profile.profileId);
  const nodes=new Map();
  for(const slot of orders(profile.slots)) for(const opt of profile.slots[slot].options) {
    for(const node of opt.nodes) {
      if(nodes.has(node))throw new Error('Duplicate selector ownership: '+node);
      nodes.set(node,opt.id===parts[slot]);
    }
  }
  const physical=selectedPhysicalLayer(profile,parts,appearance);
  for(const layer of profile.regionOptions??[]) {
    if(nodes.has(layer.node))throw new Error('Duplicate region/selector ownership: '+layer.node);
    nodes.set(layer.node,layer===physical);
  }
  return nodes;
}
export function selectedPhysicalLayer(profile,parts,appearance={}) {
  const themes={'volcanic-badlands':'volcanic','tropical-coast':'coastal','bioluminescent-forest':'luminous'};
  const theme=themes[appearance.region]??appearance.region;
  const eligible=(profile.regionOptions??[]).filter(x=>x.bodyFitted&&x.requiresTorso===parts?.torso&&x.regionTheme===theme&&x.regionLayout===appearance.layout);
  if(eligible.length>1) throw new Error('Ambiguous fitted treatment selector');
  return eligible[0]??null;
}
export function anatomyRecord(profile,speciesSeed,appearance={},forcedParts) {
  const parts=forcedParts??selectParts(profile,speciesSeed);
  if(!validParts(profile,parts))throw new Error('Cannot save unverified part IDs');
  const region=appearance.region??null, layout=appearance.layout??null,
    palette=appearance.palette??null, accessory=appearance.accessory??null,
    uniformScale=appearance.uniformScale??1;
  if(!Number.isFinite(uniformScale)||uniformScale<=0)throw new TypeError('uniformScale must be positive');
  return {format:version,profileId:profile.profileId,skeletonId:profile.skeletonId,
    speciesSeed:String(speciesSeed),parts:Object.fromEntries(orders(profile.slots).map(s=>[s,parts[s]])),
    partIds:Object.fromEntries(orders(profile.slots).map(s=>[s,profile.slots[s].options.find(o=>o.id===parts[s]).partId??profile.profileId+'/'+s+'/'+parts[s]])),
    region,layout,palette,accessory,uniformScale};
}
export function resolveSavedAnatomy(modules,record) {
  if(record?.format!==version)return {kind:'legacy',record};
  const profile=modules.profiles?.find(p=>p.profileId===record.profileId&&p.skeletonId===record.skeletonId);
  if(!profile||!validParts(profile,record.parts)||!Number.isFinite(record.uniformScale)||record.uniformScale<=0)
    return {kind:'unavailable',record}; // never reroll or overwrite a discovery
  if(record.partIds&&orders(profile.slots).some(s=>record.partIds[s] !== (profile.slots[s].options.find(o=>o.id===record.parts[s]).partId??profile.profileId+'/'+s+'/'+record.parts[s])))return {kind:'unavailable',record};
  return {kind:'modular',profile,record,nodes:nodeSelection(profile,record.parts,record),fittedFissures:Boolean(selectedPhysicalLayer(profile,record.parts,record)?.fittedFissures)};
}
/** Call on EACH independent clone (e.g. SkeletonUtils.clone) before making visible. */
export function applySelectedNodes(scene,nodes) {
  const found=new Map();
  scene.traverse(obj=>{if(nodes.has(obj.name)){
    if(found.has(obj.name))throw new Error('Duplicate glTF node '+obj.name);
    found.set(obj.name,obj);
  }});
  if(found.size!==nodes.size)throw new Error('Model/selector mismatch: '+[...nodes.keys()].filter(n=>!found.has(n)).join(', '));
  for(const [name,visible] of nodes) found.get(name).visible=visible;
}
