const FIELD_SURVEY = {outpostRange: 280, scanDistance: 42, scanRange: 9, scanReward: 10};

function fieldScanRecord(flight) {
  const {theme,code} = flight.globe;
  return progress.atlas?.planet?.[theme.id+'/'+code]?.fieldScan;
}

function planFieldSurvey(flight) {
  const post=flight.outpost;
  const outpostDistance=post.site ? flight.normal.angleTo(post.site.normal)*flight.globe.radius : Infinity;
  if (outpostDistance<=FIELD_SURVEY.outpostRange && !post.unavailable && !post.recovered
      && (!progress.outpostClaims?.[post.key] || post.finalObjectiveAvailable)) {
    return {kind:'outpost'};
  }
  return {kind:'scan', normal:flight.normal.clone()
    .addScaledVector(flight.forward,FIELD_SURVEY.scanDistance/flight.globe.radius).normalize()};
}

function fieldScanReady(flight) {
  const plan=flight.fieldPlan;
  return flight.mode==='walk' && plan?.kind==='scan' && !flight.fieldScanBusy && !fieldScanRecord(flight)
    && flight.normal.angleTo(plan.normal)*flight.globe.radius<=FIELD_SURVEY.scanRange;
}

async function completeFieldScan(flight) {
  if(!fieldScanReady(flight))return;
  flight.fieldScanBusy=true;
  try {
    const saved=await recordSurvey(flight,'Landed',SurveyGeography.coordinates(flight.normal));
    if(survey!==flight || shipyardOpen)return;
    if(saved)notifySurvey('Field scan recorded in the Atlas · +'+FIELD_SURVEY.scanReward+' coins');
    else if(!fieldScanRecord(flight))notifySurvey('Scan could not be saved. Try again.');
  } finally {flight.fieldScanBusy=false;}
}

function fieldDirection(flight, target, label) {
  const {distance,direction,turn}=surfaceWaypoint(flight,target,label);
  const arrow=Math.abs(turn)>2.35?'↓':turn>.3?'→':turn<-.3?'←':'↑';
  return `${label} ${arrow} ${direction} · ${Math.round(distance)} m`;
}

function outpostObjective(flight) {
  const post=flight.outpost;
  if(post.cacheOpening)return 'Opening salvage cache…';
  if(post.recovered || progress.outpostClaims?.[post.key] && !post.finalObjectiveAvailable) {
    return 'Outpost secured. Return to your ship.';
  }
  if(!post.ready || post.distance>post.site.radius+5) {
    return fieldDirection(flight,post.site.normal,'Approach outpost for salvage');
  }
  const terminal=post.interactions.find(({item})=>item.role==='terminal');
  const cache=post.interactions.find(({item})=>item.role==='vault-objective')
    || post.interactions.find(({item})=>item.role==='resource-chest');
  if(terminal && !post.unlocked) {
    return fieldDirection(flight,post.approachNormal(terminal.item),'Disable security');
  }
  if(post.vaultOpening)return 'Vault door opening…';
  if(post.guards.length) {
    const closest=post.guards.reduce((a,b)=>a.normal.distanceToSquared(flight.normal)<=b.normal.distanceToSquared(flight.normal)?a:b);
    return fieldDirection(flight,closest.normal,`Clear guards (${post.guards.length} left)`);
  }
  if(post.backup) return 'Hold position. Reinforcements incoming.';
  return cache ? fieldDirection(flight,post.approachNormal(cache.item),'Open the salvage cache') : 'Explore the outpost.';
}

function fieldObjective(flight) {
  const plan=flight.outpost.unavailable ? planFieldSurvey(flight) : flight.fieldPlan || planFieldSurvey(flight);
  if(plan.kind==='outpost') return outpostObjective(flight);
  if(fieldScanRecord(flight)) return 'Scan complete. Explore or return to your ship.';
  if(flight.mode==='parked') return 'Exit the ship for a field scan · +'+FIELD_SURVEY.scanReward+' coins';
  if(flight.fieldScanBusy) return 'Saving your field scan…';
  if(fieldScanReady(flight)) return 'Scan this site for the Atlas · +'+FIELD_SURVEY.scanReward+' coins';
  return fieldDirection(flight,plan.normal,'Reach the field scan site');
}
