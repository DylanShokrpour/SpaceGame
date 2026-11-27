const SURVEY_KEY='planet-parade-survey-v1';
let survey=null, surveyNumber=0, surveyDirect=false;
let chartTheme, chartCode;
let lastSurveyReadout='';

function prepareSurveyChart() {
  const control=byId('survey-world');
  control.replaceChildren(...SurveyGeography.themes.map(theme=>new Option(theme.name,theme.id)));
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

function surveyReadout() {
  const panel=byId('survey-hud'), visible=survey && !shipyardOpen && ship.health && (survey.active || survey.available);
  panel.hidden=!visible;
  if(!visible) return '';
  const mode=survey.mode, g=survey.globe;
  const heading={preparing:'Mapping rivers and lakes',orbit:'Survey world in range',entry:'Atmospheric approach',flight:'Surface flight',landing:'Landing',
    parked:'Landed',walk:'On foot',liftoff:'Taking off',departure:'Leaving atmosphere'}[mode];
  let readout=heading;
  if(['flight','landing','parked','walk','liftoff'].includes(mode)) {
    const site=g.landmarks[0].normal;
    const distance=Math.round(survey.normal.angleTo(site)*g.radius);
    const north=SurveyGeography.northAt(survey.normal);
    const bearing=Math.atan2(site.dot(north.clone().cross(survey.normal)),site.dot(north));
    const direction=['N','NE','E','SE','S','SW','W','NW'][(Math.round(bearing*4/Math.PI)+8)%8];
    readout+=' · '+Math.round(survey.altitude)+' m above ground\n'+SurveyGeography.coordinates(survey.normal)+' · Landmark '+direction+' '+distance+' m';
    if(mode==='walk') {
      const range=Math.round(survey.normal.angleTo(survey.parkNormal)*g.radius);
      readout+=' · Ship '+range+' m\nWASD move · ← → turn · Shift run';
    } else if(mode==='flight') readout+='\nWASD fly · ← → turn · Space / C climb / descend · Shift boost';
  }
  const harvest=mode==='walk' && survey.resources.nearest;
  const label=harvest?'Gather '+resourceTypes[harvest.id][0]:{orbit:'Enter atmosphere',flight:'Land',parked:'Take off',walk:'Board ship'}[mode];
  const spoken=g.theme.name+' · '+heading+(label?' · A: '+label:'');
  const boardTooFar=!harvest && mode==='walk' && survey.normal.distanceTo(survey.parkNormal)*g.radius>13;
  const key=[g.seed,mode,readout,label,surveyDirect,boardTooFar].join('|');
  if(lastSurveyReadout===key) return spoken;
  lastSurveyReadout=key;
  byId('survey-title').textContent=g.theme.name+' · '+g.code;
  byId('survey-readout').textContent=readout;
  const action=byId('survey-action'), exit=byId('survey-exit');
  action.hidden=!label;
  if(label) action.textContent=label+' · E';
  action.disabled=boardTooFar;
  byId('survey-foot').hidden=mode!=='parked';
  exit.hidden=!survey.active || mode==='departure';
  exit.textContent=(surveyDirect?'Return to Shipyard':'Return to course')+' · Q';
  return spoken;
}
