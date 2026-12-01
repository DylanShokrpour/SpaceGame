// AI-assisted shipyard UI. A draft, an upgrade preview and the saved starter are separate.
const STARTER_KEY = 'planet-parade-starter-v1';
const pathLabels = { engine: 'Engine', stability: 'Stability · wings', maneuverability: 'Maneuverability',
  hull: 'Hull armor', shield: 'Shield', cargo: 'Cargo', 'cockpit-tech': 'Cockpit technology' };
pathLabels.hullflower = 'Living Hullflower';
const byId = id => document.getElementById(id);
let shipyardOpen = true;
let draft, savedStarter, previewUpgrade, shownShip, flightModel, assemblyRequest;
let previewScene, previewCamera, viewer;
let cockpitView = false, yaw = 0.62, pitch = 0.27, buying = false;

function designParts() {
  const selected = draft.components.map(id => partsById.get(id));
  return { hull: selected.find(p => p.category === 'hull'), cabin: selected.find(p => p.category === 'cockpit-shell') };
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

function renderViewer() {
  if (!viewer || !shownShip || !shipyardOpen) return;
  const canvas = viewer.domElement;
  const width = canvas.clientWidth, height = canvas.clientHeight;
  if (!width || !height) return;
  viewer.setSize(width, height, false);
  previewCamera.aspect = width / height;
  previewCamera.updateProjectionMatrix();
  shownShip.rotation.set(0, 0, 0);
  if (cockpitView) {
    const seat = shownShip.getObjectByName('SEAT_CAMERA_ANCHOR');
    seat.getWorldPosition(previewCamera.position);
    seat.getWorldQuaternion(previewCamera.quaternion);
    previewCamera.rotateY(yaw);
    previewCamera.rotateX(pitch);
  } else {
    const bounds = shownShip.userData.previewBounds;
    const center = bounds.getCenter(new THREE.Vector3());
    const radius = bounds.getSize(new THREE.Vector3()).length() / 2;
    const distance = radius * 1.06 / Math.sin(Math.min(previewCamera.fov * Math.PI / 360,
      Math.atan(Math.tan(previewCamera.fov * Math.PI / 360) * previewCamera.aspect)));
    previewCamera.position.set(Math.sin(yaw)*Math.cos(pitch), Math.sin(pitch), -Math.cos(yaw)*Math.cos(pitch));
    previewCamera.position.multiplyScalar(distance).add(center);
    previewCamera.lookAt(center);
  }
  viewer.render(previewScene, previewCamera);
}

function setupViewer() {
  const canvas = byId('ship-view');
  viewer = new THREE.WebGLRenderer({ canvas, antialias: true });
  viewer.setPixelRatio(Math.min(devicePixelRatio, 2));
  previewScene = new THREE.Scene();
  previewScene.background = new THREE.Color(0x101b29);
  previewScene.add(new THREE.HemisphereLight(0xf1faff, 0x7590a6, 2));
  const light = new THREE.DirectionalLight(0xffebcf, 2.5);
  light.position.set(4,7,-4);
  previewScene.add(light);
  previewCamera = new THREE.PerspectiveCamera(48, 1, 0.025, 150);
  let last;
  canvas.onpointerdown = e => { canvas.setPointerCapture(e.pointerId); last = [e.clientX,e.clientY]; };
  canvas.onpointermove = e => {
    if (!last) return;
    yaw += (last[0] - e.clientX) * 0.009;
    pitch = Math.max(-1.15, Math.min(1.15, pitch + (e.clientY-last[1])*0.008));
    last = [e.clientX,e.clientY];
    renderViewer();
  };
  canvas.onlostpointercapture = () => { last = null; };
  new ResizeObserver(renderViewer).observe(canvas);
}

function shopControls() {
  for(const id of ['reroll','paint','preview-upgrade','upgrade-path','upgrade-variant'])byId(id).disabled=!!activeFleetShip();
  const candidate = previewUpgrade;
  const owned=candidate && progress.ownedUpgrades[candidate.path+'/'+candidate.tier];
  const draftChanged=JSON.stringify(draft)!==JSON.stringify(savedStarter);
  const installed=candidate && progress.equippedUpgrades[candidate.path]?.partId===candidate.partId;
  const button=byId('buy-upgrade');
  button.hidden=!candidate;
  const problem=candidate?craftProblem(progress,candidate):'';
  button.textContent=installed?'Equipped':owned?'Equip':'Craft and equip';
  button.disabled=buying || !shownShip || installed || draftChanged || !!problem;
  let note='Choose equipment to preview';
  if(candidate){
    const recipe=craftRecipe(candidate.path,candidate.tier);
    const costs=Object.entries(recipe.materials).map(([id,n])=>resourceTypes[id][0]+' '+(progress.materials[id]||0)+'/'+n);
    note=recipe.effect+'\n'+(owned?'Owned':recipe.price+' coins + '+costs.join(', '));
    if(!owned)for(const [id,n] of Object.entries(recipe.materials)){
      if((progress.materials[id] || 0)<n)note+='\n'+resourceTypes[id][0]+' - '+resourceTypes[id][1];
    }
    if(candidate.path==='hullflower')note+='\nVisits toward healing: '+progress.flowerSteps;
    if(problem || draftChanged)note+='\n'+(draftChanged?'Save this ship first':problem);
  }
  byId('upgrade-note').textContent=note;
  byId('play-ship').textContent = draftChanged ? 'Mini-planet rush (saved ship)' : 'Mini-planet rush';
  byId('yard-balance').textContent = progress.totalCoins + ' coins'+(progress.finalVictory?' · Final victory':'');
  byId('yard-inventory').textContent=Object.entries(progress.materials||{}).filter(([,n])=>n>0).map(([id,n])=>resourceTypes[id][0]+' '+n).join(', ') || 'No materials collected';
  byId('use-ship').disabled = !shownShip || !!candidate || buying;
  byId('cancel-upgrade').disabled = !candidate || buying;
}

async function showDraft() {
  assemblyRequest?.abort();
  const request = assemblyRequest = new AbortController();
  yardRoom.display?.removeFromParent();yardRoom.part?.removeFromParent();
  releaseAssembly(shownShip);
  shownShip = null;
  viewer?.clear();
  shopControls();
  byId('ship-title').textContent = draft.name;
  byId('ship-status').textContent = 'Fitting modules…';
  byId('play-ship').disabled = true;
  byId('survey-ship').disabled = true;
  try {
    const equipment = { ...progress.equippedUpgrades };
    if (previewUpgrade) equipment[previewUpgrade.path] = previewUpgrade;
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
    previewScene.add(model);
    dockShip();
    renderViewer();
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
  showDraft();
}

async function buyUpgrade() {
  if (buying || !shownShip || !previewUpgrade) return;
  const item = { ...previewUpgrade };
  if (!craftPaths[item.path]) return;
  if (JSON.stringify(draft) !== JSON.stringify(savedStarter)) return;
  const part=partsById.get(item.partId),{hull,cabin}=designParts();
  if(item.path==='hullflower'){
    if(![1,2].includes(item.tier) || item.partId!=='hullflower-'+item.tier)return;
  }else if(!part || part.upgradePath!==item.path || part.tier!==item.tier || !fits(part,hull.id,cabin.id))return;
  buying = true;
  byId('shipyard').inert = true;
  try {
    await changeProgress(saved=>craftEquipment(saved,item));
    previewUpgrade = null;
    await showDraft();
  } catch (error) { byId('ship-status').textContent = error.message; }
  finally { buying = false; byId('shipyard').inert = false; shopControls(); }
}

function saveStarter() {
  storeItem(STARTER_KEY, draft);
  savedStarter = structuredClone(draft);
}

async function playFromYard(directSurvey = false, doorsReady = false) {
  if(tourHome || yardBusy)return;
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
    byId('shipyard').hidden = true;
    byId('distance').hidden = false;
    restartRun(directSurvey);
  } catch (error) { byId('ship-status').textContent = error.message; }
  finally { byId('shipyard').inert = false; }
}

async function openShipyard() {
  stopFleetAbility(ship);
  resetPhenomena();
  shipyardOpen = true;
  byId('survey-hud').hidden = true;
  releaseAssembly(flightModel);
  flightModel = null;
  byId('shipyard').hidden = false;
  byId('distance').hidden = true;
  byId('game-over').hidden = true;
  byId('play-ship').disabled = true;
  byId('survey-ship').disabled = true;
  byId('play-ship').onclick = () => playFromYard(false);
  try {
    if (!catalog) await readShipCatalog();
    if (!viewer) setupViewer();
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
    byId('use-ship').onclick = () => {
      try { saveStarter(); shopControls(); byId('ship-status').textContent = 'Ship saved'; }
      catch (error) { byId('ship-status').textContent = error.message; }
    };
    byId('camera-view').onclick = () => {
      cockpitView = !cockpitView; yaw = cockpitView ? 0 : 0.62; pitch = cockpitView ? 0 : 0.27;
      byId('camera-view').textContent = cockpitView ? 'Exterior view' : 'Cockpit view';
      renderViewer();
    };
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
      byId('yard-controls').onclick=()=>{document.body.classList.toggle('yard-menu');renderViewer();};
      byId('cancel-launch').onclick=cancelRoomLaunch;
    }catch(error){console.warn('Asterline room unavailable',error);byId('ship-status').textContent='Hangar unavailable: '+error.message;}
  } catch (error) {
    byId('ship-status').textContent = 'Shipyard unavailable: ' + error.message + '. Basic flight is available.';
    byId('play-ship').disabled = false;
    byId('survey-ship').disabled = false;
  }
}
