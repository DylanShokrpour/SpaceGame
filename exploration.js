// Prototype recipe tuning. Ownership, equipment, harvested sites and wallet share one save.
const resourceTypes = {
  livingVine:['Living Vines','Lush Forest',0x62dd65,'vine'],
  emberCore:['Ember Cores','Volcanic Badlands',0xff691c,'stone'],
  reefPearl:['Reef Pearls','Tropical Coast shores',0xffcfde,'pearl'],
  lumenSpore:['Lumen Spores','Bioluminescent Forest',0x55ffeb,'pearl'],
  prismCrystal:['Prism Crystals','Alien Wilderness outcrops',0xc15bff,'stone'],
  stormglass:['Stormglass','Stormlands',0x68bfff,'stone'],
  glacialShard:['Glacial Shards','cold high ridges',0xabf2ff,'stone'],
  ancientMineral:['Ancient Minerals','Alien Wilderness',0xf6ac4f,'stone'],
  rainNectar:['Rainbloom Nectar','Garden After Rain',0xffb051,'pearl'],
  petalResin:['Petal Resin','Romantic Haven',0xff7aaa,'pearl'],
  starSap:['Star Sap','Storybook Sweetlands',0xffdd50,'pearl'],
  tidalGlass:['Tidal Glass','Drowned Kingdom',0x43eac5,'stone']
};
const materialsByPlanet = {
  LushForest:['livingVine'],
  TropicalCoast:['reefPearl'],
  BioluminescentForest:['lumenSpore'],
  VolcanicBadlands:['emberCore'],
  RomanticHaven:['petalResin'],
  AlienWilderness:['ancientMineral','prismCrystal'],
  StorybookSweetlands:['starSap'],
  Stormlands:['stormglass','glacialShard'],
  GardenAfterRain:['rainNectar'],
  DrownedKingdom:['tidalGlass']
};
const craftPaths = {
  engine:[20,{emberCore:1,ancientMineral:1}],
  stability:[15,{livingVine:1,ancientMineral:1}],
  maneuverability:[18,{stormglass:1,emberCore:1}],
  hull:[20,{ancientMineral:2,prismCrystal:1}],
  shield:[25,{prismCrystal:1,lumenSpore:2}],
  cargo:[15,{ancientMineral:1,livingVine:2}],
  'cockpit-tech':[18,{stormglass:1,tidalGlass:1}],
  hullflower:[20,{livingVine:3}]
};
function equipmentTier(path){return progress.equippedUpgrades?.[path]?.tier || 0;}
function craftRecipe(path,tier){
  const [base,ingredients]=craftPaths[path];
  const materials={};
  for(const [id,amount] of Object.entries(ingredients)) materials[id]=amount*tier;
  if(path==='hullflower' && tier===2) materials.livingVine=10;
  const effects={
    engine:'Forward speed +'+(12*tier)+'%', stability:'Impact protection lasts '+(1.2+.35*tier).toFixed(2)+' s',
    maneuverability:'Steering speed +'+(16*tier)+'%', hull:'Maximum hull health +'+tier,
    shield:'Absorb '+tier+' impacts per run', cargo:'Gather '+(1+tier)+' materials per deposit',
    'cockpit-tech':'Coin detection +'+(.35*tier).toFixed(2)+' m, harvest reach +'+tier+' m'
  };
  return {price:base*tier,materials,effect:effects[path] || (tier===2?'Restore 1 HP per distinct landing visit':'Restore 1 HP every 2 distinct landing visits')};
}
// Temporary playtest switch. Owned items still use the normal save and slots.
const FREE_LOADOUT=true;
function craftProblem(save,item){
  const {path,tier}=item;
  if(save.ownedUpgrades[path+'/'+tier]) return '';
  if(tier>1 && !save.ownedUpgrades[path+'/'+(tier-1)]) return 'Craft the preceding tier first';
  const recipe=craftRecipe(path,tier);
  if(FREE_LOADOUT)return '';
  if(save.totalCoins<recipe.price) return 'More coins required';
  for(const [id,count] of Object.entries(recipe.materials))
    if((save.materials[id] || 0)<count) return 'Gather '+resourceTypes[id][0]+' in '+resourceTypes[id][1];
  return '';
}
// Re-read inside the lock, then commit the complete transaction in one write.
async function changeProgress(edit){
  const commit=()=>{
    const saved=loadProgress();
    const before=discoverySnapshot(saved);
    const previousShips=new Set(Object.keys(saved.blueprintShips || {}));
    const won=!!saved.finalVictory;
    const result=edit(saved);
    if(result===false || cargoRows(saved).length>cargoLimits.slots) return false;
    syncPack(saved);
    const discoveries=rewardNewDiscoveries(saved,before);
    const achievements=unlockAchievements(saved);
    storeItem(SAVE_KEY,saved);
    progress=saved;
    // Only display feedback after the whole transaction has saved successfully.
    showSavedFeedback(discoveries,achievements);
    for(const id of Object.keys(saved.blueprintShips || {}))if(!previousShips.has(id)) {
      announce({type:'achievement',title:'Ship blueprint recovered',name:fleetList.find(s=>s.id===id)?.displayName || id.replaceAll('-',' '),detail:'Available in your shipyard'});
    }
    if(!won && saved.finalVictory)announce({type:'victory',title:'Final victory',name:'Celestial Sovereign unlocked',detail:'Your fleet is complete.'});
    return result;
  };
  return navigator.locks ? navigator.locks.request(SAVE_KEY,commit) : commit();
}
function craftEquipment(saved,item,install=true){
  const error=craftProblem(saved,item);
  if(error) throw Error(error);
  const key=item.path+'/'+item.tier;
  if(!saved.ownedUpgrades[key]){
    const recipe=craftRecipe(item.path,item.tier);
    if(!FREE_LOADOUT){
      saved.totalCoins-=recipe.price;
      for(const [id,count] of Object.entries(recipe.materials)) saved.materials[id]-=count;
    }
    saved.ownedUpgrades[key]={designs:{}};
  }
  saved.ownedUpgrades[key].designs[item.partId]=item;
  if(install)saved.equippedUpgrades[item.path]=item;
}
let surveyNotice='',noticeUntil=0;
function notifySurvey(text){surveyNotice=text;noticeUntil=performance.now()+4500;}
async function completeFlowerVisit(planet,vessel){
  try{
    const heal=await changeProgress(saved=>{
      const tier=saved.equippedUpgrades.hullflower?.tier;
      if(!tier || saved.flowerVisits.includes(planet)) return false;
      saved.flowerVisits.push(planet);
      saved.flowerSteps++;
      if(saved.flowerSteps<(tier===2?1:2)) return 'progress';
      saved.flowerSteps=0;
      return 'heal';
    });
    if(heal==='heal' && vessel===ship && vessel.health>0 && vessel.health<vessel.maxHealth){
      vessel.health++;bloomShipFlower(flightModel);notifySurvey('Living Hullflower restored 1 HP');
    }
  }catch(e){notifySurvey('Visit could not be saved');}
}
function resourceForSite(globe,n,s,draw){
  const h=s.ground-s.water,theme=globe.theme.id;
  const [primary,secondary]=materialsByPlanet[theme] || [];
  if(h < -1 && theme!=='DrownedKingdom') return null;
  if(theme==='VolcanicBadlands') return h>1?primary:null;
  if(theme==='Stormlands' && h>180) return secondary;
  if(theme==='AlienWilderness') {
    const outcrop=SurveyGeography.noise(globe.seed+29,n.x*100,n.y*100,n.z*100);
    return (h>40 || outcrop>.15) && draw<.5 ? secondary : primary;
  }
  if(theme==='TropicalCoast') return h<24 || s.bank<18?primary:null;
  if(h>180 || (theme==='DrownedKingdom' && h>16)) return null;
  return primary;
}
const resourceArtwork={
  livingVine:'planet-art/nocturne/DreamscapeAssets/GLB/Nature/hanging_veil_vines.glb',
  emberCore:'planet-art/original/public/assets/models/VolcanicBadlands/vb_ember_spall.glb',
  prismCrystal:'planet-art/geology/dreamscape/ds4_crystal_amethyst_geode_half.glb'
};
const resourceTemplates=new Map();
function addResourceArt(marker,id){
  const ore=id.startsWith('ore');
  const url=ore?fieldArt.ore.url:fieldArt.collectibles[id]?.url || resourceArtwork[id];
  if(!url)return;
  if(!resourceTemplates.has(id))resourceTemplates.set(id,shipLoader.loadAsync(url).then(asset=>{
    const box=new THREE.Box3().setFromObject(asset.scene);
    const size=box.getSize(new THREE.Vector3()),center=box.getCenter(new THREE.Vector3());
    const template=new THREE.Group();asset.scene.position.sub(center);template.add(asset.scene);
    template.scale.setScalar(1.25/Math.max(size.x,size.y,size.z));
    return template;
  }).catch(error=>{console.warn('Resource model unavailable',url,error);return null;}));
  resourceTemplates.get(id).then(template=>{
    if(!template || !marker.parent)return;
    const spec=ore?fieldArt.ore:fieldArt.collectibles[id];
    marker.userData.art=template.clone(true);
    if(spec){
      marker.scale.setScalar(1);
      marker.userData.art.position.fromArray(spec.position||[0,0,0]);
      marker.userData.art.rotation.fromArray(spec.rotation||[0,0,0]);
      marker.userData.art.scale.multiplyScalar(spec.scale||1);
    }
    if(ore){
      marker.children.forEach(c=>c.visible=false);
      marker.userData.art.traverse(o=>{
        if(o.material && fieldArt.ore.mineral.test(o.material.name)){
          o.material=o.material.clone();o.material.color.setHex(resourceTypes[id][2]);
          o.userData.oreTint=true;
        }
      });
    }
    marker.add(marker.userData.art);
    marker.material.visible=false;
  });
}
function resourceMesh(id){
  const [, ,color,shape]=resourceTypes[id];
  const geo=shape==='vine'?new THREE.TorusKnotGeometry(.29,.065,24,4):shape==='pearl'?
    new THREE.IcosahedronGeometry(.26,1):new THREE.OctahedronGeometry(.36);
  const mesh=new THREE.Mesh(geo,new THREE.MeshStandardMaterial({color,emissive:color,emissiveIntensity:.32,flatShading:true}));
  if(shape==='stone')mesh.scale.set(.8,1.7,.85);
  const gatherMarker = new THREE.Mesh(
    new THREE.OctahedronGeometry(0.18),
    new THREE.MeshBasicMaterial({ color: 0xffdc65 })
  );
  gatherMarker.position.y = 1.1 / mesh.scale.y;
  mesh.add(gatherMarker);
  return mesh;
}
class SurveyResources {
  constructor(flight){this.flight=flight;this.nodes=new Map();this.timer=0;this.nearest=null;}
  scan(){
    const f=this.flight,g=f.globe,[face,u,v]=SurveyGeography.chart(f.normal),count=768;
    const cell=x=>Math.min(count-1,Math.floor((x+1)*count/2));
    const coord=(i,k)=>(i+k)*2/count-1;
    const wanted=new Set();
    for(let y=-2;y<=2;y++)for(let x=-2;x<=2;x++){
      const mid=SurveyGeography.onFace(face,coord(cell(u)+x,.5),coord(cell(v)+y,.5));
      const [side,a,b]=SurveyGeography.chart(mid),i=cell(a),j=cell(b);
      const key=[g.theme.id,g.code,side,i,j].join('/');
      if(progress.harvested[key] || wildlifeDraw(key,'density')>.48)continue;
      wanted.add(key);
      const existing=this.nodes.get(key);
      if(existing){
        existing.mesh.position.setLength(g.radius+f.terrain.ground(existing.n)+.40);
        continue;
      }
      const n=SurveyGeography.onFace(side,coord(i,.15+.7*wildlifeDraw(key,'x')),coord(j,.15+.7*wildlifeDraw(key,'y')));
      const sample=g.sample(n),id=oreSite(f,n,key)?'ore'+g.theme.id:resourceForSite(g,n,sample,wildlifeDraw(key,'kind'));
      if(!id)continue;
      const mesh=id.startsWith('ore')?oreRock(id):resourceMesh(id);
      mesh.position.copy(n).multiplyScalar(g.radius+f.terrain.ground(n)+.40);
      mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0,1,0),n);
      f.root.add(mesh);
      const node={key,id,n,mesh};this.nodes.set(key,node);
      node.ready=fitFieldPickup(node).catch(console.warn);
    }
    for(const [key,node] of this.nodes)if(!wanted.has(key))this.remove(node);
  }
  update(dt){
    if(this.flight.mode!=='walk'){if(this.nodes.size)this.clear();return;}
    this.timer-=dt;
    if(this.timer<=0){this.scan();this.timer=.45;}
    this.nearest=null;
    let range=4+equipmentTier('cockpit-tech');
    const floor=this.flight.floor(this.flight.normal);
    for(const node of this.nodes.values()){
      node.mixer?.update(dt);
      const lateral=node.n.distanceTo(this.flight.normal)*this.flight.globe.radius;
      const height=node.mesh.position.length()-this.flight.globe.radius-floor;
      const distance=Math.hypot(lateral,height);
      if(distance<range){range=distance;this.nearest=node;}
    }
  }
  async harvest(contact=false){
    const node=this.nearest;
    if(!node || this.busy)return;
    const mining=node.id.startsWith('ore');
    const hand=groundCombat?.hands.right;
    if(mining && !contact && hand?.tool?.userData.action && !hand.vr && progress.groundSlots.right==='pickaxe'){
      if(hand.contact || hand.tool.userData.action.isRunning() || performance.now()<hand.nextSwing)return;
      const spec=fieldModels.get('pulsebore-pickaxe').animationGuidance[0];
      hand.nextSwing=performance.now()+spec.durationSeconds*1000;
      hand.contact={resources:this,node,time:spec.suggestedImpactCueSeconds};
      playFieldClip(hand.tool);gameAudio?.weapon('swing');return;
    }
    if(mining && !strikeOre(node))return;
    this.busy=true;
    try{
      const gained=await changeProgress(saved=>{
        if(saved.harvested[node.key])return false;
        saved.harvested[node.key]=true;
        const id=this.flight.globe.theme.id+'/'+this.flight.globe.code;
        const records=saved.atlas.resource??={};
        records[node.id]??={id:node.id,name:resourceTypes[node.id][0],planet:id};
        const planet=saved.atlas.planet?.[id];
        if(planet && !planet.resources.includes(node.id))planet.resources.push(node.id);
        const yieldCount=mining?2:1+(saved.equippedUpgrades.cargo?.tier || 0);
        saved.materials[node.id]=(saved.materials[node.id]||0)+yieldCount;
        return yieldCount;
      });
      if(!gained && !progress.harvested[node.key]){notifySurvey('Inventory full • deposit items at the hub');return;}
      if(gained && mining && node.mesh.parent)breakMineral(node);
      if(gained){this.flight.landedVisit=true;chaseCargo++;playPickup();notifySurvey('+'+gained+' '+resourceTypes[node.id][0]);}
      this.remove(node);
    }catch(e){notifySurvey('Collection could not be saved');}
    finally{this.busy=false;}
  }
  remove(node){if(!this.nodes.delete(node.key))return;node.mesh.userData.art?.traverse(o=>{if(o.userData.oreTint)o.material.dispose();});node.mesh.userData.art?.removeFromParent();releaseAssembly(node.mesh);if(this.nearest===node)this.nearest=null;}
  clear(){for(const n of this.nodes.values())this.remove(n);this.timer=0;this.nearest=null;}
}
// A small socket-mounted botanical prototype until an authored Hullflower module is available.
function hullflowerModel(tier,palette){
  const root=new THREE.Group();
  const petals=new THREE.MeshStandardMaterial({color:tier===2?0xff64bc:0xffb446,emissive:0x772942,emissiveIntensity:.45});
  for(let i=0;i<5+tier;i++){
    const angle=i*2*Math.PI/(5+tier);
    const petal=new THREE.Mesh(new THREE.IcosahedronGeometry(.19,1),petals);
    petal.position.set(Math.sin(angle)*.18,.26,Math.cos(angle)*.18);
    petal.scale.set(.64,.42,1.4);petal.rotation.y=angle;root.add(petal);
  }
  const stem=new THREE.Mesh(new THREE.CylinderGeometry(.05,.08,.25,7),new THREE.MeshStandardMaterial({color:palette.secondary || '#448147'}));
  stem.position.y=.12;root.add(stem);root.userData.moduleId='hullflower-'+tier;return root;
}
