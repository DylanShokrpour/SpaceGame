// Dot's selectors validate complete part maps. Profiles are keyed by lineage for spawning,
// but saved records also include a format and skeleton so legacy animals keep their rigs.
async function loadWildlifeCatalog(){
  if(!wildlifeCatalog)wildlifeCatalog=(async()=>{
    async function json(path){
      const response=await fetch(new URL(path,wildlifeManifest));
      if(!response.ok)throw Error(response.url+' '+response.status);
      return response.json();
    }
    const [catalog,modules,regions,selection,paint]=await Promise.all([
      json('procedural-creatures.json'),json('modular-wildlife.json'),json('regions/regional-adaptations.json'),
      import('./wildlife/integration/modular-selection.js'),import('./wildlife/integration/regional-material-reference.js')
    ]);
    Object.assign(catalog,{modules,regions,selection,paint,byLineage:new Map(),byProfile:new Map()});
    for(const profile of modules.profiles){
      const parent=catalog.rigProfiles.find(r=>r.id===profile.legacyProfileId);
      if(!parent)continue;
      const rig={...parent,id:profile.profileId,profile,skeletonId:profile.skeletonId,glb:profile.near,
        distantVariant:{glb:profile.far},animations:profile.animations,locomotionSpeedsMps:profile.locomotion};
      catalog.byLineage.set(parent.id,rig);
      catalog.byProfile.set(rig.id,rig);
    }
    return catalog;
  })().catch(error=>{wildlifeCatalog=null;throw error;});
  return wildlifeCatalog;
}

function discoveryRig(catalog,species){
  if(species.format)return catalog.byProfile?.get(species.profileId);
  return catalog.rigProfiles.find(r=>r.id===species.profileId);
}

function modularSpecies(catalog,rig,planet,theme,seed,choice,scale){
  const profile=rig.profile;
  const rows=catalog.selection.legalRows(profile);
  if(!rows.length)return null;
  const parts=rows[choice%rows.length];
  const themeId=Object.keys(catalog.regions.recipes).find(id=>
    id.replace(/-/g,'')===theme.toLowerCase().replace(/^the/,''));
  if(!themeId)throw Error('Unknown wildlife region '+theme);
  const palette=catalog.paint.selectRegionalSettings(catalog.regions,themeId,{planetSeed:planet,speciesSeed:seed});
  const light=catalog.modules.rigidAccessories.find(a=>a.compatibleProfiles.includes(rig.id));
  const accessory=light && wildlifeDraw(seed,'accessory')<.5 ? light.id : null;
  const layer=profile.regionOptions?.find(o=>o.requiresTorso===parts.torso && o.regionLayout===palette.fittedLayout);
  const record=catalog.selection.anatomyRecord(profile,seed,{region:themeId,layout:layer?.regionLayout??null,
    palette,accessory,uniformScale:scale},parts);
  return {...record,seed,scale};
}

const wildlifeMasks=new Map();
function wildlifeMask(catalog,palette){
  const layout=catalog.regions.recipes[palette.theme]?.layouts.find(x=>x.id===palette.layout);
  if(!layout)throw Error('Unknown wildlife marking '+palette.layout);
  if(!wildlifeMasks.has(layout.mask)){
    const promise=(async()=>{
      const image=new Image();
      image.src=new URL(layout.mask,wildlifeManifest).href;
      await image.decode();
      // A small numeric mask keeps per-species texture generation affordable on entry.
      const canvas=document.createElement('canvas');canvas.width=canvas.height=128;
      const ctx=canvas.getContext('2d');ctx.drawImage(image,0,0,128,128);
      return {pixels:ctx.getImageData(0,0,128,128).data,width:128,height:128};
    })().catch(error=>{wildlifeMasks.delete(layout.mask);throw error;});
    wildlifeMasks.set(layout.mask,promise);
  }
  return wildlifeMasks.get(layout.mask);
}

// Share the painted bind-pose geometry among individuals of the same species and LOD.
// wildlifeModel gives each individual its own bones and mixer.
async function prepareWildlife(asset,path,species,rig,catalog,eco){
  if(!rig.profile)return wildlifeModel(asset,species,rig,catalog.palettesSRGB[species.paletteId],1);
  const entry=wildlifeTemplates.get(path);
  entry.appearances??=new Map();
  const key=JSON.stringify([species,eco?.glb]);
  if(!entry.appearances.has(key)){
    const ready=(async()=>{
      const saved=catalog.selection.resolveSavedAnatomy(catalog.modules,species);
      if(saved.kind!=='modular')throw Error('Unavailable saved wildlife anatomy '+rig.id);
      const template=wildlifeModel(asset,species,{materialRegions:[]},{},1,true);
      const root=template.scene;
      function select(scene){catalog.selection.applySelectedNodes(scene,saved.nodes);}
      let frame,decoration,lantern;
      try{
        select(root);
        if(path!==rig.glb){
          try{
            const near=await acquireWildlife(rig.glb);
            const rest=near.scene.clone(true);select(rest);
            frame=catalog.paint.bindProjection(THREE,rest);
          }finally{releaseWildlife(rig.glb);}
        }
        const mask=await wildlifeMask(catalog,species.palette);
        decoration=catalog.paint.installRegionalMaterials(THREE,root,species.palette,mask,{
          selectedTorso:species.parts.torso,bindFrame:frame,layoutTag:species.layout});
        if(species.accessory){
          const part=catalog.modules.rigidAccessories.find(a=>a.id===species.accessory && a.compatibleProfiles.includes(rig.id));
          const socket=part && root.getObjectByName(part.socket);
          if(!socket)throw Error('Unavailable wildlife accessory '+species.accessory);
          lantern=part.glb;socket.add((await acquireWildlife(lantern)).scene.clone(true));
        }
        let clips=asset.animations;
        if(eco && path===rig.glb && eco.skeletonId===rig.skeletonId){
          const donorPath=new URL(eco.glb,universeBase).href;
          try{
            const donor=await acquireWildlife(donorPath);
            clips=clips.concat(donor.animations.filter(c=>eco.additionalClips.some(x=>x.name===c.name)));
          }finally{releaseWildlife(donorPath);}
        }
        return {scene:root,animations:clips,dispose(){
          decoration.dispose();
          template.skeletons.forEach(s=>s.dispose());
          if(lantern)releaseWildlife(lantern);
        }};
      }catch(error){
        template.skeletons.forEach(s=>s.dispose());
        decoration?.dispose();
        if(lantern)releaseWildlife(lantern);
        throw error;
      }
    })();
    entry.appearances.set(key,ready);
    ready.catch(()=>entry.appearances.delete(key));
  }
  return wildlifeModel(await entry.appearances.get(key),species,{materialRegions:[]},{},1,true);
}
