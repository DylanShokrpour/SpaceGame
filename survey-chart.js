const SURVEY_KEY='planet-parade-survey-v1';
let survey=null, surveyNumber=0, surveyDirect=false;
let chartTheme, chartCode;
let lastSurveyReadout='';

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
    };
  }).catch(console.warn);
  try {
    const saved=getItem(SURVEY_KEY);
    if(SurveyGeography.themes.some(t=>t.id===saved?.theme)) control.value=saved.theme;
    if(typeof saved?.code==='string'){
      byId('survey-seed').value=saved.code.slice(0,32);
      if(!saved.version) storeItem('survey-original-terrain',saved.code);
    }
  } catch {}
  byId('survey-ship').onclick=()=>playFromYard(true);
  byId('survey-action').onclick=()=>survey?.action();
  byId('survey-foot').onclick=()=>survey?.disembark();
  byId('survey-exit').onclick=()=>survey?.depart();
  world.camera.rightHand.addEventListener('abuttondown',()=>survey?.action());
  world.camera.rightHand.addEventListener('bbuttondown',()=>survey?.depart());
  world.camera.leftHand.addEventListener('ybuttondown',useFleetAbility);
  world.camera.leftHand.addEventListener('xbuttondown',()=>survey?.disembark());
}

function startSurveyChart(direct=false) {
  survey?.dispose();
  chartTheme=SurveyGeography.themes.findIndex(t=>t.id===byId('survey-world').value);
  chartCode=byId('survey-seed').value.trim() || 'Parade-01';
  byId('survey-seed').value=chartCode;
  try {storeItem(SURVEY_KEY,{version:2,theme:SurveyGeography.themes[chartTheme].id,code:chartCode});} catch {}
  surveyNumber=0;
  surveyDirect=direct;
  survey=new SurveyFlight(SurveyGeography.themes[chartTheme],chartCode,95);
  if(direct) survey.begin();
  surveyReadout();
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
  if(!survey.active && ship.distance>survey.encounterDistance+45) {
    survey.dispose();
    surveyNumber++;
    const themes=SurveyGeography.themes;
    const theme=themes[(chartTheme+surveyNumber)%themes.length];
    const cycle=Math.floor(surveyNumber/themes.length);
    const suffix=cycle?'-'+cycle:'';
    survey=new SurveyFlight(theme,chartCode.slice(0,32-suffix.length)+suffix,ship.distance+142);
  }
  surveyReadout();
}

const surveyIntroductions = {
  LushForest: 'A green world with dense forests. Look for Living Vines.',
  TropicalCoast: 'A world of islands and beaches. Look for Reef Pearls near shore.',
  BioluminescentForest: 'A forest lit by glowing life. Look for Lumen Spores.',
  VolcanicBadlands: 'A volcanic world with rocky terrain. Look for Ember Cores.',
  RomanticHaven: 'A world of flowering landscapes. Look for Petal Resin.',
  AlienWilderness: 'A world of strange terrain and life. Look for Ancient Minerals and Prism Crystals.',
  StorybookSweetlands: 'A colorful world with unusual plants. Look for Star Sap.',
  Stormlands: 'A stormy world. Look for Stormglass and check high ridges for Glacial Shards.',
  GardenAfterRain: 'A rain-soaked garden world. Look for Rainbloom Nectar.',
  DrownedKingdom: 'A submerged world with aquatic wildlife. Look for Tidal Glass.'
};

function surveyReadout() {
  const panel=byId('survey-hud'), visible=survey && !shipyardOpen && ship.health && (survey.active || survey.available);
  panel.hidden=!visible;
  if(!visible) return '';
  const mode=survey.mode, g=survey.globe;
  const heading={preparing:'Mapping rivers and lakes',orbit:'Survey world in range',entry:'Atmospheric approach',flight:'Surface flight',landing:'Landing',
    parked:'Landed',walk:'On foot',liftoff:'Taking off',departure:'Leaving atmosphere'}[mode];
    let readout = heading;
    let guide = '';

    if (mode === 'orbit') {
      readout += `\nWorld type: ${g.theme.name}`;
      readout += '\nPress E to explore, or keep flying.';
    } else if (mode === 'parked' || mode === 'walk') {
      guide = surveyIntroductions[g.theme.id] || '';
    }

  if(['flight','landing','parked','walk','liftoff'].includes(mode)) {
    const site=g.landmarks[0].normal;
    const distance=Math.round(survey.normal.angleTo(site)*g.radius);
    const north=SurveyGeography.northAt(survey.normal);
    const bearing=Math.atan2(site.dot(north.clone().cross(survey.normal)),site.dot(north));
    const direction=['N','NE','E','SE','S','SW','W','NW'][(Math.round(bearing*4/Math.PI)+8)%8];
    readout+=' · '+Math.round(survey.altitude)+' m above ground\n'+SurveyGeography.coordinates(survey.normal)+' · Landmark '+direction+' '+distance+' m';
    if (mode === 'walk') {
      const range = Math.round(survey.normal.angleTo(survey.parkNormal) * g.radius);
      const gatherRange = 4 + equipmentTier('cockpit-tech');
      readout += ` · Ship ${range} m`;
      readout += '\nTo board: return within about 13 m of your ship.';
      readout += '\nPress E when Board ship appears.';
      guide += '\n\nOn foot';
      guide += '\nW / S — Walk forward / backward';
      guide += '\nA / D or ← / → — Turn left / right';
      guide += '\nZ / X — Step left / right';
      guide += '\nVR — Left stick to move, right stick to snap turn';
      guide += '\nShift — Run';
      guide += '\n\nGather materials';
      guide += `\nGet within about ${gatherRange} m of a resource.`;
      guide += '\nWhen Gather appears, press E to collect it.';
      guide += '\nUse materials to craft ship upgrades and gear at the Shipyard.';
      guide += '\n\nDiscover wildlife';
      guide += '\nGet within 25 m, with less than 20 m of height difference.';
      guide += '\nNearby wildlife is recorded automatically in the Discovery Atlas.';
    } else if (mode === 'flight') {
      const landingTips = {
        TropicalCoast: 'Land near a beach to look for Reef Pearls.',
        VolcanicBadlands: 'Land on solid rock to look for Ember Cores.',
        Stormlands: 'Check high ridges for Glacial Shards.',
        AlienWilderness: 'Look for rocky outcrops to find Prism Crystals.'
      };

      readout += '\n' + (landingTips[g.theme.id]
        || 'Choose a landing spot. Different terrain can yield different materials.');

      guide += '\n\nSurface flight';
      guide += '\nW / S — Fly forward / backward';
      guide += '\nA / D or ← / → — Turn left / right';
      guide += '\nZ / X — Fly sideways';
      guide += '\nVR — Left stick to move, right stick to turn or change altitude';
      guide += '\nSpace — Climb';
      guide += '\nC — Descend';
      guide += '\nShift — Boost';
      guide += '\nE — Land to gather materials and discover wildlife on foot';
    } else if (mode === 'parked') {
      guide += '\n\nF — Get out to gather materials and discover wildlife';
      guide += '\nE — Take off';
    }
  }

  if (mode === 'walk') {
    let closestPredator = null;
    let closestDistance = 25;

    for (const animal of survey.wildlife.animals.values()) {
      if (!animal.model || !/predator/.test(animal.rig.ecologicalRole)
          || !animal.rig.animations.includes('Attack')) continue;

      const distance = animal.normal.distanceTo(survey.normal) * g.radius;
      if (distance < closestDistance) {
        closestPredator = animal;
        closestDistance = distance;
      }
    }

    if (closestPredator) {
      readout += `\nWarning: ${closestPredator.rig.displayName} nearby.`;
      readout += '\nIt can attack. Keep your distance; the Atlas records it automatically.';
    }
  }

  const harvest=mode==='walk' && survey.resources.nearest;
  const post=survey.outpost;
  let outpostContact = '';
  if (['flight','walk','parked'].includes(mode)) {
    outpostContact = 'No outpost detected near this approach';
  }
  if (outpostContact && post.distance != null) {
    const delta=post.site.normal,north=SurveyGeography.northAt(survey.normal);
    const bearing=Math.atan2(delta.dot(north.clone().cross(survey.normal)),delta.dot(north));
    const dir=['N','NE','E','SE','S','SW','W','NW'][(Math.round(bearing*4/Math.PI)+8)%8];
    outpostContact = 'Outpost ' + dir + ' ' + Math.round(post.distance) + ' m';
    readout+='\n'+post.layout.name+' '+dir+' '+Math.round(post.distance)+' m';
    if(post.alerted)readout+=" · Security alert";
    if(post.near && post.notice)readout+=' · '+post.notice;
  } else if (outpostContact) readout += '\n' + outpostContact;
  const label=post.near && mode==='walk'?post.label:harvest?'Gather '+resourceTypes[harvest.id][0]:{orbit:'Enter atmosphere',flight:'Land',parked:'Take off',walk:'Board ship'}[mode];
  const spoken=g.theme.name+' · '+heading+(label?' · A: '+label:'')+(outpostContact ? '\n' + outpostContact : '');
  const boardTooFar=!post.near && !harvest && mode==='walk' && survey.normal.distanceTo(survey.parkNormal)*g.radius>13;
  const key=[g.seed,mode,readout,label,surveyDirect,boardTooFar].join('|');
  if(lastSurveyReadout===key) return spoken;
  lastSurveyReadout=key;
  byId('survey-title').textContent=g.theme.name+' · '+g.code;
  byId('survey-readout').textContent=readout;
  byId('survey-guide-text').textContent = guide.trim();
  byId('survey-guide').hidden = !guide.trim();
  const action=byId('survey-action'), exit=byId('survey-exit');
  action.hidden=!label;
  if(label) action.textContent=label+' · E';
  action.disabled=boardTooFar;
  action.classList.toggle('gather-ready', Boolean(harvest) && !post.near);
  byId('survey-foot').hidden=mode!=='parked';
  exit.hidden=!survey.active || mode==='departure';
  exit.textContent=(surveyDirect?'Return to Shipyard':'Return to course')+' · Q';
  return spoken;
}
