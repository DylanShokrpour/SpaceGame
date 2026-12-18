const SURVEY_KEY='planet-parade-survey-v1';
let survey=null, surveyNumber=0, surveyDirect=false;
let rushDestinations;
let surveyPreviewCode;
let lastSurveyReadout='';

function surveyCode(){
  return byId('survey-seed').value.trim() || surveyPreviewCode;
}

// Roll once in the hangar so the hologram and the landing use the same world.
function rollSurveyDestination(){
  const control=byId('survey-world'),input=byId('survey-seed');
  const choices=SurveyGeography.themes.filter(t=>t.id!==control.value);
  if(!byId('survey-faction').value)control.value=random(choices).id;
  surveyPreviewCode='Survey-'+freshSeed().toString(16).padStart(8,'0');
  input.value='';
  input.placeholder=surveyPreviewCode;
  if(yardRoom?.mode==='survey')yardRoom.choice=control.selectedIndex;
  updateDestinationMaterials();
}

// Deal all ten biomes before reshuffling. Keep Rush separate from saved surveys.
class RushDestinations {
  constructor(){
    this.seed=freshSeed().toString(16).padStart(8,'0');
    this.remaining=[];
    this.number=0;
    try {this.previous=getItem('planet-parade-last-rush-opener');} catch {}
  }
  next(){
    if(!this.remaining.length){
      this.remaining=shuffle(SurveyGeography.themes.slice());
      if(this.remaining.length>1 && this.remaining[0].id===this.previous){
        const i=1+Math.floor(random(this.remaining.length-1));
        [this.remaining[0],this.remaining[i]]=[this.remaining[i],this.remaining[0]];
      }
    }
    const theme=this.remaining.shift();
    if(!this.number && !battleOnly){
      try {storeItem('planet-parade-last-rush-opener',theme.id);} catch {}
    }
    this.previous=theme.id;
    this.number++;
    return {theme,code:'Rush-'+this.seed+'-'+this.number};
  }
}

function destinationGlobe(theme,code) {
  const record=progress?.atlas?.planet?.[theme.id+'/'+code];
  const original=record?.terrainProfile==='original relief' || getItem('survey-original-terrain')===code;
  const legacy=!!record && !record.terrainProfile?.startsWith('regional v1');
  return new SurveyGeography.Globe(theme,code,original,legacy);
}

function prepareSurveyChart() {
  const control=byId('survey-world');
  control.replaceChildren(...SurveyGeography.themes.map(theme=>new Option(theme.name,theme.id)));
  readOutposts().then(([art])=>{
    const picker=byId('survey-faction');
    const ids=[...new Set(art.layouts.map(l=>l.factionId))];
    picker.replaceChildren(new Option('Natural encounters',''),...ids.map(id=>new Option(id.split('_').map(w=>w[0].toUpperCase()+w.slice(1)).join(' '),id)));
    picker.onchange=()=>{
      const plan=art.layouts.find(l=>l.factionId===picker.value);
      const theme=plan && SurveyGeography.themes.find(t=>plan.terrain.preferredBiomes.includes(t.name));
      if(theme)control.value=theme.id;
      if(yardRoom?.mode==='survey')yardRoom.choice=control.selectedIndex;
      updateDestinationMaterials();
    };
  }).catch(console.warn);
  const recall=byId('survey-recall');
  try {
    const saved=getItem(SURVEY_KEY);
    if(typeof saved?.code==='string' && !saved.version)storeItem('survey-original-terrain',saved.code);
    control.value=saved?.theme || '';
    recall.disabled=!saved?.code;
  } catch {}
  byId('survey-random').onclick=()=>{
    byId('survey-faction').value='';
    rollSurveyDestination();
  };
  recall.onclick=()=>{
    const saved=getItem(SURVEY_KEY);
    if(!saved?.code)return;
    byId('survey-faction').value='';
    control.value=saved.theme;
    byId('survey-seed').value=saved.code.slice(0,32);
    if(yardRoom?.mode==='survey')yardRoom.choice=control.selectedIndex;
    updateDestinationMaterials();
  };
  control.addEventListener('change',updateDestinationMaterials);
  updateDestinationMaterials();
  byId('survey-ship').onclick=()=>playFromYard(true);
  const act=()=>{if(surveyControlsAvailable()) survey.action();};
  const walk=()=>{if(surveyControlsAvailable()) survey.disembark();};
  const depart=()=>{if(surveyControlsAvailable()) survey.depart();};
  byId('survey-action').onclick=act;
  byId('survey-pack').onclick=openCargo;
  byId('survey-foot').onclick=walk;
  byId('survey-exit').onclick=depart;
  world.camera.rightHand.addEventListener('abuttondown',act);
  world.camera.rightHand.addEventListener('triggerdown',()=>{if(!shipyardOpen && !survey?.active && !gamePaused && !warp)battleTrigger=true;});
  world.camera.rightHand.addEventListener('triggerup',()=>battleTrigger=false);
  window.addEventListener('blur',()=>battleTrigger=false);
  world.camera.rightHand.addEventListener('bbuttondown',depart);
  world.camera.leftHand.addEventListener('ybuttondown',useFleetAbility);
  world.camera.leftHand.addEventListener('xbuttondown',walk);
}

function surveyControlsAvailable() {
  return survey && !shipyardOpen && ship?.health > 0 && !chaseActive && !gamePaused && !warp
    && (survey.active || survey.available);
}

function startSurveyChart(direct=false) {
  survey?.dispose();
  surveyNumber=0;
  surveyDirect=direct;
  if(direct){
    const theme=SurveyGeography.themes.find(t=>t.id===byId('survey-world').value);
    const code=surveyCode();
    try {storeItem(SURVEY_KEY,{version:2,theme:theme.id,code});} catch {}
    byId('survey-recall').disabled=false;
    survey=new SurveyFlight(theme,code,95);
    survey.begin();
  }else{
    rushDestinations=new RushDestinations();
    const {theme,code}=rushDestinations.next();
    survey=new SurveyFlight(theme,code,95);
  }
}

function advanceSurvey(seconds) {
  if(!survey) return;
  const wasActive=survey.active;
  survey.update(seconds);
  if(wasActive && !survey.active && surveyDirect) {
    survey.dispose();
    survey=null;
    surveyDirect=false;
    openShipyard();
    return;
  }
  if(!surveyDirect && !survey.active && ship.distance>survey.encounterDistance+45) {
    survey.dispose();
    surveyNumber++;
    const {theme,code}=rushDestinations.next();
    survey=new SurveyFlight(theme,code,ship.distance+142);
  }
}

const surveyIntroductions = {
  LushForest: ['livingVine', 'A green world with dense forests. Look for Living Vines.'],
  TropicalCoast: ['reefPearl', 'A world of islands and beaches. Look for Reef Pearls near shore.'],
  BioluminescentForest: ['lumenSpore', 'A forest lit by glowing life. Look for Lumen Spores.'],
  VolcanicBadlands: ['emberCore', 'A volcanic world with rocky terrain. Look for Ember Cores.'],
  RomanticHaven: ['petalResin', 'A world of flowering landscapes. Look for Petal Resin.'],
  AlienWilderness: ['ancientMineral', 'A world of strange terrain and life. Look for Ancient Minerals and Prism Crystals.'],
  StorybookSweetlands: ['starSap', 'A colorful world with unusual plants. Look for Star Sap.'],
  Stormlands: ['stormglass', 'A stormy world. Look for Stormglass and check high ridges for Glacial Shards.'],
  GardenAfterRain: ['rainNectar', 'A rain-soaked garden world. Look for Rainbloom Nectar.'],
  DrownedKingdom: ['tidalGlass', 'A submerged world with aquatic wildlife. Look for Tidal Glass.']
};

function surveyMaterials(theme) {
  const ids=[...(materialsByPlanet[theme] || [])];
  if(ores[theme])ids.push('ore'+theme);
  return ids.map(id=>[resourceTypes[id][0],progress.materials?.[id] || 0]);
}

function paintSurveyMaterials(list, materials) {
  const key=JSON.stringify(materials);
  if(list.dataset.key===key)return;
  list.dataset.key=key;
  list.replaceChildren(...materials.map(([name,count])=>{
    const row=document.createElement('li'),label=document.createElement('span'),stock=document.createElement('span');
    label.textContent=name;
    stock.textContent=count+' owned';
    row.append(label,stock);
    return row;
  }));
}

function updateDestinationMaterials() {
  paintSurveyMaterials(byId('survey-destination-materials'),surveyMaterials(byId('survey-world').value));
}

const surveyLandingTips = {
  TropicalCoast: 'Land near a beach to look for Reef Pearls.',
  VolcanicBadlands: 'Land on solid rock to look for Ember Cores.',
  Stormlands: 'Check high ridges for Glacial Shards.',
  AlienWilderness: 'Look for rocky outcrops to find Prism Crystals.'
};

function paintSurveyGuide(mode, introduction, material) {
  const gatherRange=4+equipmentTier('cockpit-tech');
  const key=[mode,introduction,material,gatherRange,advancedFlight].join('|');
  const guide=byId('survey-guide-text');
  if(guide.dataset.key===key)return;
  guide.dataset.key=key;

  const content=[];
  if(introduction)content.push([null,[introduction]]);
  if(mode==='walk')content.push(
    ['Movement',['W / S to walk forward or back','A / D or arrow keys to turn','Z / X to sidestep','Hold Shift while moving to sprint',
      'VR: Move with the left stick and press it in while moving to sprint. Turn with the right stick.']],
    ['Defense',['Click or tap Space to attack. Hold right-click to block with an equipped shield.',
      'VR: Right trigger to fire, swing equipped blades, and left trigger to block.',
      'Board your ship to restore suit health.']],
    ['Gather materials',[`Get within about ${gatherRange} m of a deposit.`,'Press E or VR A when Gather appears.',
      'Use materials for ship upgrades and gear in the Shipyard.']],
    ['Discover wildlife',['Get within 25 m and within 20 m of the animal’s height.',
      'New wildlife entries are recorded in the Discovery Atlas and earn coins.',
      'You can fight hostile creatures or keep your distance.']],
    ['Return to the ship',['Follow the ship waypoint. Within about 13 m, press E or VR A when Board ship appears.']]
  );
  if(mode==='flight' && advancedFlight)content.push(['Advanced Flight',[
    'W / S to pitch up or down, A / D to yaw, Left / Right arrows to roll',
    'Z / X to strafe, R / C to raise or lower throttle',
    'Tap Shift to boost. Hold B to brake into a hover.',
    'Press T to center the cockpit view',
    'Press E to land'
  ]]);
  else if(mode==='flight')content.push(['Surface flight',['W / S for forward or reverse thrust','A / D or arrow keys to turn',
    'Z / X to fly sideways','Space to climb, C to descend','Shift to boost',
    'VR: Left stick to move, right stick to turn or change altitude','E or VR A to land']]);
  if(mode==='parked')content.push(['After landing',[
    'Look for '+(resourceTypes[material]?.[0] || 'crafting materials')+' as you explore.',
    'F or VR X to explore on foot', 'E or VR A to take off'
  ]]);

  const sections=content.map(([title,lines])=>{
    if(!title){
      const paragraph=document.createElement('p');
      paragraph.textContent=lines[0];
      return paragraph;
    }
    const section=document.createElement('section');
    const heading=document.createElement('h3'),list=document.createElement('ul');
    heading.textContent=title;
    for(const text of lines){
      const entry=document.createElement('li');
      entry.textContent=text;
      list.append(entry);
    }
    section.append(heading,list);
    return section;
  });
  guide.replaceChildren(...sections);
  byId('survey-guide').hidden=!sections.length;
}

function surveyReadout() {
  const panel=byId('survey-hud'),visible=surveyControlsAvailable(),vr=world.scene.is('vr-mode');
  panel.hidden=!visible || vr;
  if(!visible)return '';
  const mode=survey.mode,g=survey.globe;
  const materials=surveyMaterials(g.theme.id);
  const materialsText=materials.map(([name,count])=>name+'  '+count+' owned').join('   ·   ');
  if(vr && mode==='orbit')return ['Press A to survey '+g.theme.name,'',materialsText].join('\n');
  const heading={preparing:'Mapping rivers and lakes',entry:'Atmospheric approach',flight:'Surface flight',landing:'Landing',
    parked:'Landed',walk:'On foot',liftoff:'Taking off',departure:'Leaving atmosphere'}[mode] || '';
  const [material,introduction='']=surveyIntroductions[g.theme.id] || [];
  const onFoot=mode==='walk',parked=mode==='parked',objective=onFoot || parked ? fieldObjective(survey) : '';
  byId('survey-pack').hidden=!onFoot;
  const post=survey.outpost,scan=fieldScanReady(survey),harvest=onFoot && survey.resources.nearest;
  const savingScan=onFoot && survey.fieldScanBusy && !post.near;
  const boardTooFar=onFoot && !post.near && !scan && !harvest && survey.normal.distanceTo(survey.parkNormal)*g.radius>13;
  const exitLabel=surveyDirect?'Return to Shipyard':'Return to course';
  const showExit=survey.active && mode!=='departure';
  let label={orbit:'Survey planet',flight:'Land',parked:'Take off',walk:'Board ship'}[mode];
  if(onFoot){
    if(post.near)label=post.label;
    else if(savingScan)label='Saving scan';
    else if(scan)label='Scan site';
    else if(harvest)label=(harvest.id.startsWith('ore')?'Mine • pickaxe '+(harvest.hits||0)+'/3 ':'Gather ')+resourceTypes[harvest.id][0];
  }

  const metrics=[];
  if(['flight','landing','parked','walk','liftoff'].includes(mode)){
    metrics.push(['Coordinates',SurveyGeography.coordinates(survey.normal)],['World seed',g.code]);
    if(g.landmarks[0]){
      const landmark=surfaceWaypoint(survey,g.landmarks[0].normal,'Landmark');
      metrics.push(['Landmark',landmark.direction+' '+Math.round(landmark.distance)+' m']);
    }
    if(onFoot)metrics.push(['Ship distance',Math.round(survey.normal.angleTo(survey.parkNormal)*g.radius)+' m']);
    else metrics.unshift(['Altitude',Math.round(survey.altitude)+' m above ground']);
  }
  let outpostContact='';
  if(['flight','walk','parked'].includes(mode)){
    if(post.site && post.distance!=null){
      const point=surfaceWaypoint(survey,post.site.normal,'Outpost');
      outpostContact=point.label;
      metrics.push(['Outpost',post.layout.name+' · '+point.direction+' '+Math.round(point.distance)+' m']);
    } else metrics.push(['Outpost','No signal near this approach']);
  }
  const hint=onFoot && !survey.combatUsed ? 'Click or tap Space to attack. Use the reticle with a carbine.'
    : mode==='flight' ? surveyLandingTips[g.theme.id] || 'Choose a landing spot. Terrain affects which materials you can find.' : '';
  let warning=onFoot && post.near && !post.recovered ? post.notice || '' : '';
  if(onFoot && !warning){
    let closest=25;
    for(const animal of survey.wildlife.animals.values()){
      if(!animal.model || !/predator/.test(animal.rig.ecologicalRole) || !animal.rig.animations.includes('Attack'))continue;
      const distance=animal.normal.distanceTo(survey.normal)*g.radius;
      if(distance<closest){
        closest=distance;
        warning=animal.rig.displayName+' nearby. Keep your distance or defend yourself.';
      }
    }
    if(!warning && post.alerted)warning='Outpost security alert';
  }

  if(vr){
    const stage=objective || g.theme.name+' · '+heading;
    const actions=[parked?'X: Exit ship':'',label && !boardTooFar && !savingScan?'A: '+label:'',onFoot?'Hold left stick in: Sprint':'',
      showExit?'B: '+exitLabel:''].filter(Boolean).join(' · ');
    const pilotHint=mode==='flight' && advancedFlight
      ? 'Right stick: Aim · Left stick: Throttle / strafe · Left trigger: Brake' : '';
    const extra=warning || pilotHint || (onFoot && !survey.combatUsed?'Right trigger: Fire · Swing equipped blades':'') || (objective?'':outpostContact);
    return [stage,actions,materialsText,extra].join('\n');
  }
  paintSurveyMaterials(byId('survey-materials'),materials);
  paintSurveyGuide(mode,parked || onFoot ? introduction : '',material);
  const key=JSON.stringify([g.theme.name,heading,objective,hint,warning,metrics,label,showExit,exitLabel,boardTooFar,savingScan]);
  if(lastSurveyReadout===key)return '';
  lastSurveyReadout=key;
  byId('survey-title').textContent=g.theme.name;
  const phase=byId('survey-phase'),objectiveLine=byId('survey-objective'),hintLine=byId('survey-hint'),warningLine=byId('survey-warning');
  phase.textContent=heading;phase.hidden=!heading;
  objectiveLine.textContent=objective;objectiveLine.hidden=!objective;
  hintLine.textContent=hint;hintLine.hidden=!hint;
  warningLine.textContent=warning;warningLine.hidden=!warning;
  byId('survey-details').hidden=!metrics.length;
  byId('survey-readout').replaceChildren(...metrics.flatMap(([name,value])=>{
    const term=document.createElement('dt'),description=document.createElement('dd');
    term.textContent=name;description.textContent=value;
    return [term,description];
  }));
  const action=byId('survey-action'),foot=byId('survey-foot'),exit=byId('survey-exit');
  const ready=!boardTooFar && !savingScan;
  action.hidden=!label || boardTooFar;
  action.textContent=label || '';
  action.dataset.shortcut=ready?'E':'';
  action.disabled=!ready;
  action.classList.toggle('survey-primary',!parked);
  action.classList.toggle('gather-ready',Boolean(harvest) && !post.near && !scan && !savingScan);
  foot.hidden=!parked;
  exit.hidden=!showExit;
  exit.textContent=exitLabel;
  byId('survey-buttons').hidden=action.hidden && foot.hidden && exit.hidden;
  return '';
}
