// AI-assisted shipyard UI. A draft, an upgrade preview and the saved starter are separate.
const STARTER_KEY = 'planet-parade-starter-v1';
const pathLabels = { engine: 'Engine', stability: 'Stability · wings', maneuverability: 'Maneuverability',
  hull: 'Hull armor', shield: 'Shield', cargo: 'Cargo', 'cockpit-tech': 'Cockpit technology' };
pathLabels.hullflower = 'Living Hullflower';
const byId = id => document.getElementById(id);
let shipyardOpen = true;
let draft, savedStarter, previewUpgrade, shownShip, flightModel, assemblyRequest;
let buying = false;

function designParts(design=draft) {
  const selected = design.components.map(id => partsById.get(id));
  return { hull: selected.find(p => p.category === 'hull'), cabin: selected.find(p => p.category === 'cockpit-shell') };
}

function canMountUpgrade(item,design=draft){
  if(activeFleetShip() || !design)return false;
  if(item.path==='hullflower')return true;
  const part=partsById.get(item.partId),{hull,cabin}=designParts(design);
  return !!part && fits(part,hull.id,cabin.id);
}

function fillSelect(id, entries) {
  byId(id).replaceChildren(...entries.map(([value, text]) => new Option(text, value)));
}

function listVariants() {
  const path = byId('upgrade-path').value;
  if(path==='hullflower'){
    fillSelect('upgrade-variant',[['hullflower-1','Living Hullflower'],['hullflower-2','Flourishing Hullflower']]);
    return;
  }
  const tiers = catalog.upgradePaths[path].tiers;
  const { hull, cabin } = designParts();
  const choices = [];
  for (const [tier, definition] of Object.entries(tiers)) {
    for (const id of definition.visualVariantIds) {
      const part = partsById.get(id);
      if (fits(part, hull.id, cabin.id)) choices.push([id, 'Tier ' + tier + ' · ' + part.displayName]);
    }
  }
  fillSelect('upgrade-variant', choices);
}

// The 3D hub owns the ship preview and uses A-Frame's existing renderer.
function toggleYardSettings(open = !document.body.classList.contains('yard-menu')) {
  if(open)updateDestinationMaterials();
  document.body.classList.toggle('yard-menu', open);
  byId('yard-controls').setAttribute('aria-expanded', String(open));
  if (open) byId('close-yard-controls').focus();
  else byId('yard-controls').focus();
}

function shopControls() {
  updateDestinationMaterials();
  for(const id of ['reroll','paint','preview-upgrade','upgrade-path','upgrade-variant'])byId(id).disabled=!!activeFleetShip();
  const candidate = previewUpgrade;
  const owned=candidate && progress.ownedUpgrades[candidate.path+'/'+candidate.tier];
  const draftChanged=JSON.stringify(draft)!==JSON.stringify(savedStarter);
  const installed=candidate && progress.equippedUpgrades[candidate.path]?.partId===candidate.partId;
  const button=byId('buy-upgrade');
  button.hidden=!candidate;
  const problem=candidate?craftProblem(progress,candidate):'';
  const install=candidate && canMountUpgrade(candidate) && canMountUpgrade(candidate,savedStarter);
  const collected=owned?.designs?.[candidate?.partId];
  button.textContent=installed?'Equipped':!install?(collected?'In Loadout Editor':'Add to collection'):
    collected?'Equip':FREE_LOADOUT?'Install free':'Craft and equip';
  button.disabled=buying || installed || (!install && !!collected) || !!problem;
  let note='Choose equipment to preview';
  if(candidate){
    const recipe=craftRecipe(candidate.path,candidate.tier);
    const costs=Object.entries(recipe.materials).map(([id,n])=>resourceTypes[id][0]+' '+(progress.materials[id]||0)+'/'+n);
    note=recipe.effect+'\n'+(owned?'Owned':FREE_LOADOUT?'Free to install':recipe.price+' coins + '+costs.join(', '));
    if(!owned && !FREE_LOADOUT)for(const [id,n] of Object.entries(recipe.materials)){
      if((progress.materials[id] || 0)<n)note+='\n'+resourceTypes[id][0]+' - '+resourceTypes[id][1];
    }
    if(candidate.path==='hullflower')note+='\nVisits toward healing: '+progress.flowerSteps;
    if(problem)note+='\n'+problem;
  }
  byId('upgrade-note').textContent=note;
  const launchLabel = yardCommands['launch-survey'];
  byId('play-ship').textContent = draftChanged ? launchLabel + ' (saved ship)' : launchLabel;
  byId('yard-balance').textContent = progress.totalCoins + ' coins'+(progress.finalVictory?' · Final victory':'');
  byId('yard-inventory').textContent=Object.entries(progress.materials||{}).filter(([,n])=>n>0).map(([id,n])=>resourceTypes[id][0]+' '+n).join(', ') || 'No materials collected';
  byId('use-ship').disabled = buying;
  byId('use-ship').textContent = 'Shop';
  byId('cancel-upgrade').disabled = !candidate || buying;
}

async function showDraft() {
  assemblyRequest?.abort();
  const request = assemblyRequest = new AbortController();
  yardRoom.display?.removeFromParent();yardRoom.part?.removeFromParent();
  releaseAssembly(shownShip);
  shownShip = null;
  shopControls();
  byId('ship-title').textContent = draft.name;
  byId('ship-status').textContent = 'Fitting modules…';
  byId('play-ship').disabled = true;
  byId('survey-ship').disabled = true;
  try {
    const equipment = { ...progress.equippedUpgrades };
    if (previewUpgrade && canMountUpgrade(previewUpgrade)) equipment[previewUpgrade.path] = previewUpgrade;
    const special=activeFleetShip();
    let model;
    if(special){
      try {model=(await authoredModel(fleetBase,special.glb,request.signal)).scene;}
      catch(error){
        if(request.signal.aborted)throw error;
        console.warn('Using starter while fleet hull is unavailable',error);
      }
    }
    const usingFleet=!!model;
    if(usingFleet)model.userData.fleetId=special.id;
    model ??= await assembleShip(draft, equipment, request.signal);
    if (request.signal.aborted) { releaseAssembly(model); return; }
    shownShip = model;
    model.userData.previewBounds = new THREE.Box3().setFromObject(model);
    dockShip();
    byId('ship-title').textContent=usingFleet?special.displayName:draft.name;
    byId('ship-status').textContent = special ? (usingFleet?special.identity:'Fleet hull unavailable. Flying saved starter.') : catalog.paintPatterns[draft.paintPattern].label + ' · ' + draft.palette;
  } catch (error) {
    if (request.signal.aborted) return;
    byId('ship-status').textContent = 'Ship unavailable: ' + error.message + '. Play opens basic flight.';
  }
  shopControls();
  byId('play-ship').disabled = false;
  byId('survey-ship').disabled = false;
}

function selectUpgrade() {
  if(activeFleetShip())return;
  const id=byId('upgrade-variant').value;
  const part=byId('upgrade-path').value==='hullflower'?{id,tier:Number(id.slice(-1)),upgradePath:'hullflower'}:partsById.get(id);
  if (!part) return;
  const tierKey = part.upgradePath + '/' + part.tier;
  const previous = progress.ownedUpgrades?.[tierKey]?.designs?.[part.id];
  previewUpgrade = { path: part.upgradePath, tier: part.tier, partId: part.id, seed: previous?.seed ?? freshSeed(),
    palette: draft.palette, paintPattern: draft.paintPattern };
  return showDraft();
}

async function buyUpgrade() {
  if (buying || !previewUpgrade) return;
  const item = { ...previewUpgrade };
  if (!craftPaths[item.path]) return;
  const part=partsById.get(item.partId);
  if(item.path==='hullflower'){
    if(![1,2].includes(item.tier) || item.partId!=='hullflower-'+item.tier)return;
  }else if(!part || part.upgradePath!==item.path || part.tier!==item.tier)return;
  // Buying never commits an unrelated paint or hull preview.
  const install=canMountUpgrade(item) && canMountUpgrade(item,savedStarter);
  buying = true;
  byId('shipyard').inert = true;
  try {
    const saved=await changeProgress(s=>{
      craftEquipment(s,item,install);
      return true;
    });
    if(!saved)return;
    gameAudio?.purchase();
    previewUpgrade = null;
    await showDraft();
    return install?'Installed':'Added to Loadout Editor';
  } catch (error) { byId('ship-status').textContent = error.message; }
  finally { buying = false; byId('shipyard').inert = false; shopControls(); }
}

function saveStarter() {
  storeItem(STARTER_KEY, draft);
  savedStarter = structuredClone(draft);
}

// Hide only the transparent cockpit panes during flight.
function clearFlightGlass(model) {
  model.traverse(node => {
    if (!node.isMesh) return;
    for (const material of [].concat(node.material)) {
      if (!material.transparent || !/^GLASS(?:__|$)/.test(material.name)) continue;
      material.opacity = 0;
      material.depthWrite = false;
    }
  });
}

async function playFromYard(directSurvey = false, doorsReady = false) {
  if(tourHome || yardBusy || byId('fleet-ship').disabled)return;
  if(yardRoom.active && !doorsReady){startRoomLaunch(directSurvey);return;}
  if (!world || !launchPosition || buying) return;
  byId('shipyard').inert = true;
  try {
    if (savedStarter && (previewUpgrade || JSON.stringify(draft) !== JSON.stringify(savedStarter))) {
      previewUpgrade = null;
      draft = structuredClone(savedStarter);
      await showDraft();
    }
    leaveRoom();
    if (shownShip) {
      flightModel = shownShip;
      clearFlightGlass(flightModel);
      shownShip = null;
      flightModel.removeFromParent();
      const seat = flightModel.getObjectByName('SEAT_CAMERA_ANCHOR');
      const offset = seat.getWorldPosition(new THREE.Vector3());
      // Offset the craft around the neutral eye point. The camera keeps its tracked pose.
      const rig=world.camera.holder.object3D;
      const eye=world.scene.camera.getWorldPosition(new THREE.Vector3());
      flightModel.position.copy(rig.worldToLocal(eye)).sub(offset);
      world.camera.holder.object3D.add(flightModel);
    }
    assemblyRequest?.abort();
    shipyardOpen = false;
    starField.visible=true;
    showCosmicSky(true);
    byId('shipyard').hidden = true;
    restartRun(directSurvey);
  } catch (error) { byId('ship-status').textContent = error.message; }
  finally { byId('shipyard').inert = false; }
}

async function openShipyard() {
  rollSurveyDestination();
  if(!shipyardOpen && ship)await refreshStock();
  battleOnly=false;
  stopFleetAbility(ship);
  resetPhenomena();
  shipyardOpen = true;
  survey?.dispose();
  survey=null;
  starField.visible=false;
  showCosmicSky(false);
  byId('survey-hud').hidden = true;
  rushGame?.restoreBank();
  rushGame?.clearCrossing();
  rushGame?.clearPlanets();
  releaseAssembly(flightModel);
  flightModel = null;
  byId('shipyard').hidden = false; // Only displayed when the Settings panel is opened.
  document.body.classList.remove('yard-menu', 'hub-fallback');
  setStartupState('Loading your 3D hub…');
  byId('yard-controls').setAttribute('aria-expanded', 'false');
  byId('yard-controls').onclick = () => toggleYardSettings();
  byId('close-yard-controls').onclick = () => toggleYardSettings(false);
  byId('settings-upgrades').onclick = visitOutfitters;
  byId('shipyard').onkeydown = event => {
    if (event.key === 'Escape' && yardRoom.active) toggleYardSettings(false);
  };
  byId('flight-notices').hidden = true;
  byId('game-over').hidden = true;
  byId('play-ship').disabled = true;
  byId('survey-ship').disabled = true;
  byId('play-ship').onclick = () => playFromYard(false);
  try {
    if (!catalog) await readShipCatalog();
    savedStarter = getItem(STARTER_KEY) || atlasDesign();
    draft = structuredClone(savedStarter);
    previewUpgrade = null;
    fillSelect('upgrade-path', Object.entries(pathLabels));
    listVariants();
    byId('upgrade-path').onchange = () => { listVariants(); selectUpgrade(); };
    byId('upgrade-variant').onchange = selectUpgrade;
    byId('preview-upgrade').onclick = selectUpgrade;
    byId('cancel-upgrade').onclick = () => { previewUpgrade = null; showDraft(); };
    byId('buy-upgrade').onclick = buyUpgrade;
    byId('reroll').onclick = () => { draft = rollStarter(); previewUpgrade = null; listVariants(); showDraft(); };
    byId('paint').onclick = () => {
      const seed = freshSeed();
      draft = paintDesign({ ...draft, paintSeed: seed }, cosmeticPicker(seed));
      previewUpgrade = null;
      showDraft();
    };
    byId('use-ship').onclick = ()=>{document.body.classList.remove('yard-menu');visitOutfitters();};
    try { await setupFleet(); } catch(error) { console.warn("Fleet unavailable",error); }
    await showDraft();
    try {
      await openSelectedYard();
      byId('yard-back').onclick=()=>browseYard(-1);byId('yard-forward').onclick=()=>browseYard(1);
      byId('gear-prev').onclick=()=>browseGround(-1);
      byId('gear-next').onclick=()=>browseGround(1);
      byId('meteor-inspect').onclick=previewMeteorBloom;
      byId('planetary-prev').onclick=()=>browsePlanetary(-1);
      byId('planetary-next').onclick=()=>browsePlanetary(1);
      byId('planetary-inspect').onclick=()=>browsePlanetary();
      byId('planetary-motion').onclick=playPlanetaryMotion;
      byId('planetary-host').onclick=()=>browsePlanetary(0,true);
      byId('gear-show').onclick=()=>browseGround();
      byId('gear-craft').onclick=craftGround;
      byId('yard-tour').onclick=tourYard;
      byId('yard-return').onclick=tourYard;
      byId('yard-equip').onclick=()=>chooseYard(yardIds[yardCard]);
      byId('cancel-launch').onclick=cancelRoomLaunch;
    }catch(error){console.warn('Asterline room unavailable',error);byId('ship-status').textContent='Hangar unavailable: '+error.message;}
  } catch (error) {
    console.error('Opening the shipyard', error);
    byId('ship-status').textContent = 'Shipyard unavailable: ' + error.message + '. Basic flight is available.';
    byId('play-ship').disabled = false;
    byId('survey-ship').disabled = false;
  }
  if (!yardRoom.active) {
    document.body.classList.add('hub-fallback', 'yard-menu');
    byId('close-yard-controls').hidden = true;
    byId('yard-controls').hidden = true;
  } else {
    byId('close-yard-controls').hidden = false;
    byId('yard-controls').hidden = false;
  }
  finishStartup();
}
