const atlasCategories=['planet','wildlife','ancient','resource','cosmic','special'];
function atlasRecord(category,id,data){
  if(progress.atlas?.[category]?.[id])return Promise.resolve(false);
  return changeProgress(save=>{
    const records=save.atlas[category]??={};
    if(records[id])return false;
    records[id]={...data,id,firstSeen:new Date().toISOString()};
    return true;
  }).catch(error=>console.warn('Discovery save unavailable',error));
}
function discoveryName(seed,theme){
  const first='Amber Azure Cobalt Copper Echo Ember Fallow Glass Golden Indigo Ivory Jade Lunar Opal Pearl Quiet Rose Saffron Sapphire Silver Solar Umber Velvet Verdant Violet Whispering Winter'.split(' ');
  let last='Arbor Basin Bloom Crown Drift Expanse Gate Garden Hollow Lantern Meridian Mirror Reach Ribbon Spire Vale Veil Verge'.split(' ');
  if(/Coast|Drowned/.test(theme))last.push('Tide','Lagoon','Current','Reef','Shoal');
  if(/Volcanic/.test(theme))last.push('Caldera','Cinder','Furnace','Crater','Pyre');
  const a=wildlifePick(first,seed,'name-first'),b=wildlifePick(last,seed,'name-last');
  return wildlifeDraw(seed,'pattern')<.2?'The '+a+' '+b:a+' '+b;
}
function recordSurvey(flight,status,scanCoordinates){
  const g=flight.globe,id=g.theme.id+'/'+g.code;
  const s=g.sample(flight.normal);
  const habitat=s.water>s.ground?(s.water-s.ground>10?'deep ocean':'shallow water'):
    s.ground>165?'mountain cliffs':s.ground<6?'coastline':g.theme.name;
  return changeProgress(save=>{
    const planets=save.atlas.planet??={};
    let record=planets[id];
    if(!record){
      const grid=g.rivers.grid;
      let wet=0,area=0;
      // A longitude cell covers less ground near either pole.
      for(let y=0;y<grid.rows;y++){
        const weight=Math.cos(Math.PI*((y+.5)/grid.rows-.5));
        area+=weight*grid.width;
        for(let x=0;x<grid.width;x++)if(grid.raw[y*grid.width+x]<0)wet+=weight;
      }
      record=planets[id]={id,name:discoveryName(g.seed,g.theme.id),seed:g.code,theme:g.theme.id,terrainProfile:g.profile,
        climate:flight.weather?.mode || yardRoom?.weather?.(g.theme)?.mode || g.theme.name,palette:g.palette,ocean:Math.round(100*wet/area),
        firstSeen:new Date().toISOString(),biomes:[],landmarks:[],resources:[]};
    }
    const site=g.landmarks.find(l=>l.normal.distanceTo(flight.normal)*g.radius<120);
    const newSite=site && !record.landmarks.includes(site.seed);
    if(scanCoordinates && record.fieldScan)return false;
    if(!scanCoordinates && record.biomes.includes(habitat) && !newSite && (record.status===status || record.status==='Landed'))return false;
    if(!record.biomes.includes(habitat))record.biomes.push(habitat);
    if(newSite)record.landmarks.push(site.seed);
    if(record.status!=='Landed')record.status=status;
    if(scanCoordinates){
      record.fieldScan={coordinates:scanCoordinates,habitat};
      save.totalCoins+=FIELD_SURVEY.scanReward;
    }
    return true;
  }).catch(error=>console.warn('Planet record unavailable',error));
}


function recordAnimal(animal, g) {
  if (animal.recorded) return;
  animal.recorded = true;

  const { species, rig } = animal;
  const name = discoveryName(species.seed, '') + ' ' + rig.displayName;

  atlasRecord('wildlife', species.seed, {
    name,
    family: rig.family,
    habitat: animal.habitat,
    behavior: rig.ecologicalRole,
    appearance: species,
    size: animal.landmark ? 'colossal' : rig.generation?.sizeCategory
      || (animal.clearance > 3 ? 'large' : animal.clearance < 0.6 ? 'small' : 'medium'),
    planet: g.theme.id + '/' + g.code
  }).then(added => {
    if (added === true) {
      notifySurvey(`New wildlife discovered: ${name} · Added to Discovery Atlas`);
    }
  });
}

// Encounter producers call these only after a real sighting or puzzle interaction.
// The asset catalogue supplies identity; visiting the desk never unlocks an entry.
async function recordLeviathan(id){
  const table=await universeTable('cosmic-leviathans');
  const asset=table.authoredGroups.leviathans.assets.find(a=>a.id===id);
  if(asset)return atlasRecord('cosmic',id,{name:asset.displayName,type:asset.behaviorClass || asset.behavior,
    note:asset.description,model:asset.farGlb || asset.glb});
}
async function recordRuin(id,planet,site,discovery={}){
  const table=await universeTable('ancient-ruins');
  const asset=table.authoredGroups.ruins.assets.find(a=>a.id===id);
  if(!asset)return false;
  const key=[planet,site,id].join('/');
  return changeProgress(save=>{
    const entries=save.atlas.ancient??={};
    const row=entries[key]??={id:key,name:asset.displayName,type:asset.loreTheme,planet,site,
      fragments:[],artifacts:[],solved:false};
    if(asset.loreReferences.includes(discovery.fragment) && !row.fragments.includes(discovery.fragment))
      row.fragments.push(discovery.fragment);
    if(asset.artifactReferences.includes(discovery.artifact) && !row.artifacts.includes(discovery.artifact))
      row.artifacts.push(discovery.artifact);
    if(discovery.solved)row.solved=true;
    return true;
  });
}

// The desk is part of the hangar. Its screen and controls follow the actual GLB anchors.
class DiscoveryDesk{
  constructor(room){
    this.root=new THREE.Group();this.root.position.set(-1.1,0,8.1);room.root.add(this.root);
    this.targets=[];this.category='planet';this.page=0;this.version=0;
    this.open().catch(e=>console.warn('Atlas desk unavailable',e));
  }
  async open(){
    const table=await universeTable('galactic-atlas');
    const desk=table.authoredGroups.atlas.assets.find(a=>a.id==='atlas-asterline-discovery-desk');
    const path=new URL(desk.glb,universeBase).href;
    const asset=await acquireWildlife(path);
    if(this.closed){releaseWildlife(path);return;}
    this.path=path;this.desk=asset.scene.clone(true);this.root.add(this.desk);
    this.canvas=document.createElement('canvas');this.canvas.width=1024;this.canvas.height=448;
    this.texture=new THREE.CanvasTexture(this.canvas);this.texture.colorSpace=THREE.SRGBColorSpace;
    const [w,h]=desk.screens[0].sizeMeters;
    this.screen=new THREE.Mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshBasicMaterial({map:this.texture,toneMapped:false}));
    this.desk.getObjectByName(desk.screens[0].anchor).add(this.screen);this.screen.position.z=.003;
    this.targets.push(this.screen);
    for(const [category,anchor] of Object.entries(desk.ui.categories)){
      const target=new THREE.Mesh(new THREE.BoxGeometry(.119,.09,.035),new THREE.MeshBasicMaterial({visible:false}));
      target.userData.category=category;this.desk.getObjectByName(anchor).add(target);this.targets.push(target);
    }
    this.show();
  }
  press(hit){
    if(hit.object===this.screen){
      const point=this.screen.worldToLocal(hit.point.clone());
      const {width,height}=this.screen.geometry.parameters;
      if(point.x>width*.235 && point.y>height*.328){
        this.category=this.category==='achievements'?'planet':'achievements';
        this.page=0;
      }else this.page+=point.x<0?-1:1;
    }else{this.category=hit.object.userData.category;this.page=0;}
    this.show();
  }
  clearPreview(){
    this.planet?.dispose();this.planet=null;
    if(this.animal){this.animal.scene.removeFromParent();removeWildlifeModel(this.animal);this.animal=null;}
  }
  show(){
    const version=++this.version;this.clearPreview();
    const save=loadProgress(),rows=Object.values(save.atlas[this.category] || {});
    const ctx=this.canvas.getContext('2d');
    ctx.fillStyle='#0c1d30';ctx.fillRect(0,0,1024,448);
    const line=(text,y,size,color,x=32,width=960)=>{ctx.font=size+'px sans-serif';ctx.fillStyle=color;ctx.fillText(text,x,y,width);};
    const locker=this.category==='achievements';
    ctx.fillStyle='#32566c';ctx.fillRect(753,12,255,65);
    line(locker?'Back to Atlas':'Achievements',55,30,'#e1faff',774,214);
    if(locker){
      const count=achievementList.length;
      this.page=(this.page%count+count)%count;
      const item=achievementList[this.page],unlocked=!!save.achievements?.[item.id];
      const total=achievementList.filter(row=>save.achievements?.[row.id]).length;
      line('ACHIEVEMENTS',60,42,'#a3edff');
      line(`${total} / ${count} unlocked · Record ${this.page+1} / ${count}`,134,32,'#ffcf86');
      line(item.name,228,51,'white');
      line(achievementDescription(item),289,26,'#c1dde6');
      line(unlocked?'Unlocked':`${Math.min(item.goal,item.value(save))} / ${item.goal} complete`,348,33,'#a3edff');
      line('← Previous achievement                         Next achievement →',420,30,'#90e5ed');
      this.texture.needsUpdate=true;
      return;
    }
    if(this.category==='resource'){
      for(const [id,count] of Object.entries(save.materials)){
        if(count>0 && resourceTypes[id] && !rows.some(r=>r.id===id))
          rows.push({id,name:resourceTypes[id][0],note:'In inventory'});
      }
    }
    this.page=rows.length?(this.page%rows.length+rows.length)%rows.length:0;
    const row=rows[this.page];
    line('GALACTIC DISCOVERY ATLAS',60,42,'#a3edff',32,690);
    line('Planet    Wildlife    Ancient    Resource    Cosmic    Special',111,30,'#bfd2dd');
    line(this.category.toUpperCase()+'   '+(rows.length?(this.page+1)+' / '+rows.length:'0'),174,32,'#ffcf86');
    line(row?.name || 'Undiscovered',245,51,'white');
    if(row){
      const family=SurveyGeography.themes.find(t=>t.id===row.theme)?.name;
      const details=row.theme?[family+' � '+row.climate+' � '+row.ocean+'% ocean   �   '+row.status,
        row.seed+'   �   '+row.palette.name+'   �   '+row.biomes.join(', '),[row.fieldScan && 'Field scan: '+row.fieldScan.coordinates,
          ...row.resources.map(id=>resourceTypes[id]?.[0] || id),row.landmarks.length+' landmarks'].filter(Boolean).join(' � ')]:
        this.category==='ancient'?[row.type+' � '+(row.solved?'Solved':'Explored'),row.planet+' � '+row.site,
          [...row.fragments,...row.artifacts].join(', ')]:this.category==='wildlife'?[row.family+' � '+row.size+' � '+row.habitat,
          row.planet,row.behavior]:[row.type,row.planet,row.note];
      details.forEach((t,i)=>{if(t)line(t,287+i*33,26,'#c1dde6');});
      if(this.category==='planet'){
        const theme=SurveyGeography.themes.find(t=>t.id===row.theme);
        const g=new SurveyGeography.Globe(theme,row.seed,row.terrainProfile==='original relief',!row.terrainProfile?.startsWith('regional v1'));
        this.planet=new SurveyTerrain(g);this.planet.group.scale.setScalar(.28/g.radius);
        this.desk.getObjectByName('ANCHOR_ATLAS_PLANET_PREVIEW').add(this.planet.group);
      }else if(this.category==='cosmic' && row.model)this.previewCosmic(row,version).catch(e=>console.warn('Atlas preview',e));
      else if(this.category==='wildlife')this.previewSpecies(row,version).catch(error=>{
        if(version!==this.version)return;
        line('Wildlife preview unavailable',383,22,'#ffcf86');
        this.texture.needsUpdate=true;
        console.warn('Atlas preview',error);
      });
    }
    line('� Previous record                                      Next record �',420,30,'#90e5ed');
    this.texture.needsUpdate=true;
  }
  async previewSpecies(row,version){
    if(row.appearance?.giant){
      const spec=fieldArt.giants[row.appearance.giant];
      if(spec)return this.previewCosmic({model:new URL(spec.url,document.baseURI).href,clip:spec.idle||spec.clip},version);
      return;
    }
    const catalog=await loadWildlifeCatalog();
    const species=row.appearance,rig=discoveryRig(catalog,species);
    if(!rig)throw Error("Unavailable saved wildlife "+species.profileId);
    const asset=await acquireWildlife(rig.glb);
    if(version!==this.version){releaseWildlife(rig.glb);return;}
    let model;
    try{model=await prepareWildlife(asset,rig.glb,species,rig,catalog);}catch(error){releaseWildlife(rig.glb);throw error;}
    if(version!==this.version){model.path=rig.glb;removeWildlifeModel(model);return;}
    this.mountActor(model,rig.glb,rig.animations[0]);
  }
  async previewCosmic(row,version){
    const path=new URL(row.model,universeBase).href;
    const asset=await acquireWildlife(path);
    if(version!==this.version){releaseWildlife(path);return;}
    const model=wildlifeModel(asset,{parts:{}},{materialRegions:[]},{},1);
    this.mountActor(model,path,row.clip||'Idle');
  }
  mountActor(model,path,idle){
    model.path=path;this.animal=model;
    const box=new THREE.Box3();
    model.scene.updateMatrixWorld(true);
    model.scene.traverseVisible(node=>{if(node.isMesh){node.geometry.computeBoundingBox();box.union(node.geometry.boundingBox.clone().applyMatrix4(node.matrixWorld));}});
    const size=box.getSize(new THREE.Vector3());
    const scale=Math.min(.55/size.x,.52/size.y,.37/size.z);
    model.scene.scale.setScalar(scale);model.scene.position.y=-box.min.y*scale;
    this.desk.getObjectByName('ANCHOR_ATLAS_SPECIES_PREVIEW').add(model.scene);
    const clip=model.clips.find(c=>c.name===idle);if(clip)model.mixer.clipAction(clip).play();
  }
  tick(dt){if(this.planet)this.planet.group.rotation.y+=dt*.12;this.animal?.mixer.update(dt);}
  close(){
    this.closed=true;this.version++;this.clearPreview();this.root.removeFromParent();
    for(const target of this.targets){target.geometry.dispose();target.material.dispose();}
    this.texture?.dispose();if(this.path)releaseWildlife(this.path);
  }
}
// Optional console controls use a separate progress slot in ?universeDev mode.
if(new URLSearchParams(location.search).has('universeDev')){
  window.universeTest={
    events:Object.keys(eventTypes),start:startPhenomenon,
    stop(){spaceEvent?.close();spaceEvent=null;nextPhenomenon=ship.distance+eventCooldown.minimum;},
    pull(){return spaceEvent?.pull().toArray();},name:discoveryName,
    records(){return loadProgress().atlas;},
    planet(){if(survey?.globe.rivers)return recordSurvey(survey,'Surveyed');},
    discover(animal){recordAnimal(animal,survey.globe);},
    animals(){return [...survey.wildlife.animals.values()];},
    activity(actor,state,target){
      actor.activity=state;actor.target=target?.normal || null;actor.nextDecision=survey.wildlife.time+6;
    },
    async sampleRecord(category,id){
      if(category==='ancient')return recordRuin(id,'Developer fixture','Test location');
      if(category==='cosmic')return recordLeviathan(id);
    }
  };
}
