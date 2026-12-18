/* AI-assisted Asterline room. Layout coordinates are already in glTF metres. */
let yardRoom={root:new THREE.Group(),nodes:new Map(),motion:new Map(),screens:[],off:[],active:false};
const kitURL=new URL('./asterline/',document.baseURI);
const roomButtonPresses=new Set();
const HANGAR_MOVEMENT = {...WALK_MOVEMENT, speed:2.4, boost:4.2, vrSprintSpeed:3.6};

// Authored terminals bake their bevels and icons into a shared carrier mesh.
// Separate only the triangles inside each button's anchor bounds, once at load.
// This keeps the original artwork while letting the entire cap move as one piece.
function buttonGeometryPart(source,indices){
  const geometry=new THREE.BufferGeometry(),vertices=[...new Set(indices)],remap=new Map(vertices.map((v,i)=>[v,i]));
  for(const [name,attribute] of Object.entries(source.attributes)){
    const array=attribute.isInterleavedBufferAttribute?attribute.data.array:attribute.array;
    const values=new array.constructor(vertices.length*attribute.itemSize);
    const stride=attribute.isInterleavedBufferAttribute?attribute.data.stride:attribute.itemSize;
    const offset=attribute.isInterleavedBufferAttribute?attribute.offset:0;
    vertices.forEach((v,i)=>{for(let c=0;c<attribute.itemSize;c++)values[i*attribute.itemSize+c]=array[v*stride+offset+c];});
    geometry.setAttribute(name,new THREE.BufferAttribute(values,attribute.itemSize,attribute.normalized));
  }
  geometry.setIndex(indices.map(i=>remap.get(i)));geometry.computeBoundingBox();geometry.computeBoundingSphere();
  return geometry;
}
function prepareRoomButton(row){
  if(row.button || !row.spec.command)return row.button;
  // The small yard-selector boxes already have their own complete geometry.
  if(row.anchor===row.mesh){row.button={group:row.mesh,rest:row.mesh.position.clone(),trim:[],age:0};return row.button;}
  if(!row.spec.mesh.startsWith('SCREEN_ACTION_'))return null;
  const cap=new THREE.Group();cap.name='Button cap '+row.spec.mesh;cap.userData.physicalButton=true;
  row.anchor.add(cap);row.owner.updateWorldMatrix(true,true);
  const inverse=new THREE.Matrix4().copy(row.anchor.matrixWorld).invert(),parts=[];
  const [w,h]=row.spec.sizeMeters,point=new THREE.Vector3();
  row.owner.traverse(mesh=>{
    if(!mesh.isMesh || mesh.isSkinnedMesh || mesh.userData.buttonPart || mesh.name.startsWith('SCREEN_') || mesh.userData.uiLabel || Array.isArray(mesh.material))return;
    const geometry=mesh.geometry,position=geometry.attributes.position;
    if(!position || Object.keys(geometry.morphAttributes).length)return;
    const matrix=new THREE.Matrix4().multiplyMatrices(inverse,mesh.matrixWorld),inside=[];
    for(let i=0;i<position.count;i++){
      point.fromBufferAttribute(position,i).applyMatrix4(matrix);
      inside.push(Math.abs(point.x)<=w/2+.018 && Math.abs(point.y)<=h/2+.018 && point.z>=-.02 && point.z<=.018);
    }
    const selected=[],remaining=[],count=geometry.index?.count ?? position.count;
    for(let i=0;i<count;i+=3){
      const triangle=[0,1,2].map(k=>geometry.index?geometry.index.getX(i+k):i+k);
      (triangle.every(v=>inside[v])?selected:remaining).push(...triangle);
    }
    if(selected.length)parts.push({mesh,geometry,matrix,selected,remaining});
  });
  const button={group:cap,trim:[],age:0};
  for(const {mesh,geometry,matrix,selected,remaining} of parts){
    const part=new THREE.Mesh(buttonGeometryPart(geometry,selected),mesh.material);
    part.name=mesh.name+' button';part.userData.buttonPart=true;part.userData.buttonGeometry=true;
    part.applyMatrix4(matrix);cap.add(part);
    // Only the existing neon trim/icon changes color. The blue face stays blue.
    if(/PHOSPHOR|TRACE|EMISSIVE/i.test(mesh.material.name)){
      part.material=mesh.material.clone();part.userData.buttonMaterial=true;
      button.trim.push({material:part.material,color:part.material.color.clone(),emissive:part.material.emissive?.clone()});
    }
    if(remaining.length){
      mesh.geometry=buttonGeometryPart(geometry,remaining);
      if(mesh.userData.buttonGeometry)geometry.dispose();
      mesh.userData.buttonGeometry=true;
    }else mesh.visible=false;
  }
  cap.attach(row.mesh);if(row.label)cap.attach(row.label);
  // Start a little proud of the housing; the pressed face never sinks below it.
  cap.position.z=.018;button.rest=cap.position.clone();row.button=button;
  return button;
}
function pressRoomButton(row){
  const button=prepareRoomButton(row);if(!button)return;
  button.age=0;roomButtonPresses.add(button);
}
function tickRoomButtonPresses(dt){
  for(const button of roomButtonPresses){
    button.age+=dt;
    const release=THREE.MathUtils.clamp((button.age-.18)/.32,0,1);
    const amount=button.age<.07?button.age/.07:1-release*release*(3-2*release);
    button.group.position.copy(button.rest);button.group.position.z-=.016*amount;
    for(const trim of button.trim){
      trim.material.color.copy(trim.color).lerp(UI_PRESS_RED,amount);
      if(trim.emissive)trim.material.emissive.copy(trim.emissive).lerp(UI_PRESS_RED,amount);
    }
    if(button.age>=.5)roomButtonPresses.delete(button);
  }
}
function disposeRoomButtons(room){
  for(const row of room.screens)if(row.button)roomButtonPresses.delete(row.button);
  room.root.traverse(mesh=>{
    if(mesh.userData.buttonGeometry)mesh.geometry.dispose();
    if(mesh.userData.buttonMaterial)mesh.material.dispose();
  });
}
async function kitJSON(name){
  const r=await fetch(new URL(name,kitURL));if(!r.ok)throw Error(name+' '+r.status);return r.json();
}
function yardNode(path,room=yardRoom){
  const [id,name]=path.split('/');
  const node=room.nodes.get(id)?.getObjectByName(name);
  if(!node)throw Error('Missing '+path);return node;
}
// Only immutable, untextured architecture is combined. Glass, controls, shoes
// and animated mechanisms keep independent transforms and materials.
function batchRoomScenery(layout,room){
  const buckets=new Map(),signatures=new Map();
  for(const o of layout.objects){
    if(o.scope!=='default'||o.animations.length||!o.visible||o.assetId.startsWith('ui-'))continue;
    room.nodes.get(o.id).traverse(mesh=>{
      if(!mesh.isMesh||!mesh.visible||mesh.isInstancedMesh||mesh.material.transparent||Array.isArray(mesh.material))return;
      const mat=mesh.material;
      if(Object.values(mat).some(v=>v?.isTexture)||mat.vertexColors)return;
      if(!signatures.has(mat)){
        const {metadata,uuid,name,userData,...properties}=mat.toJSON();
        signatures.set(mat,JSON.stringify(properties));
      }
      const sector=Math.floor(o.position[2]/10);
      const key=sector+'/'+signatures.get(mat);
      if(!buckets.has(key))buckets.set(key,[]);buckets.get(key).push(mesh);
    });
  }
  for(const meshes of buckets.values()){
    if(meshes.length<2)continue;
    const positions=[],normals=[],indices=[];
    for(const mesh of meshes){
      const geometry=mesh.geometry.clone().applyMatrix4(mesh.matrixWorld);
      const offset=positions.length/3,pos=geometry.attributes.position,n=geometry.attributes.normal;
      for(let i=0;i<pos.count;i++){positions.push(pos.getX(i),pos.getY(i),pos.getZ(i));normals.push(n.getX(i),n.getY(i),n.getZ(i));}
      for(let i=0;i<(geometry.index?.count || pos.count);i++)indices.push(offset+(geometry.index?geometry.index.getX(i):i));
      geometry.dispose();mesh.visible=false;
    }
    const merged=new THREE.BufferGeometry();merged.setIndex(indices);
    merged.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    merged.setAttribute('normal',new THREE.Float32BufferAttribute(normals,3));merged.computeBoundingSphere();
    room.root.add(new THREE.Mesh(merged,meshes[0].material));
  }
}
async function loadYardRoom(room){

  const [layout,pack]=await Promise.all(['shipyard-scene.json','shipyard-assets.json'].map(kitJSON));
  const assets=new Map(pack.assets.map(a=>[a.id,a])), files=new Map();
  room.layout=layout;
  const rows=layout.objects.filter(o=>o.scope==='default');
  await Promise.all([...new Set(rows.map(o=>assets.get(o.assetId).glb))].map(async p=>{
    files.set(p,await shipLoader.loadAsync(new URL(p,kitURL).href));
  }));
  for(const row of rows){
    const model=files.get(assets.get(row.assetId).glb),g=new THREE.Group();
    g.name=row.id;g.position.fromArray(row.position);g.quaternion.fromArray(row.rotation);
    g.scale.fromArray(row.scale);g.visible=row.visible;g.add(model.scene.clone(true));room.root.add(g);
    room.nodes.set(row.id,g);
    if(model.animations.length)room.motion.set(row.id,{mixer:new THREE.AnimationMixer(g.children[0]),clips:model.animations});
  }
  room.root.updateMatrixWorld(true);
  for(const batch of layout.renderPlan.staticInstanceGroups){
    const groups=new Map();
    for(const id of batch.instances)room.nodes.get(id)?.traverse(m=>{
      if(!m.isMesh || m.material.transparent || Array.isArray(m.material))return;
      const key=m.geometry.uuid+m.material.uuid;
      if(!groups.has(key))groups.set(key,[]);groups.get(key).push(m);
    });
    for(const meshes of groups.values()){
      if(meshes.length<2)continue;
      const first=meshes[0],batchMesh=new THREE.InstancedMesh(first.geometry,first.material,meshes.length);
      meshes.forEach((m,i)=>{batchMesh.setMatrixAt(i,m.matrixWorld);m.visible=false;});
      batchMesh.computeBoundingSphere();room.root.add(batchMesh);
    }
  }
  batchRoomScenery(layout,room);
  for(const spec of layout.interaction){
    const screen = spec.assetInstance === 'main-terminal' ? {...spec, station: 'ship_terminal'} : spec;
    room.screens.push({spec:screen,mesh:yardNode(spec.id,room),anchor:yardNode(spec.anchor,room),owner:room.nodes.get(spec.assetInstance)});
  }
  for(const path of ['survey-hologram/PIVOT_DESTINATION_FALLBACK','upgrade-hologram/PIVOT_UPGRADE_FALLBACK'])yardNode(path,room).visible=false;
  room.root.add(new THREE.HemisphereLight(0xdceaff,layout.lighting.ambient.color,1.65));
  for(const f of layout.lighting.fixtures){
    const light=new THREE.SpotLight(f.color,f.intensity*13,42,f.angleDegrees*Math.PI/360,.65,1);
    light.position.fromArray(f.position);light.target.position.fromArray(f.target);room.root.add(light,light.target);
  }
  room.boxes=layout.collisions.map(b=>({...b,at:new THREE.Vector3(...b.center),inv:new THREE.Quaternion(...b.rotation).invert()}));
  addYardSelector(room);
  room.root.visible=false;world.scene.object3D.add(room.root);
  import('./planet-art/weather/weather-module.js').then(m=>room.weather=m.weatherPalette).catch(()=>{});
}
function runYardClip(id,name,loop=false){
  const m=yardRoom.motion.get(id),clip=m?.clips.find(c=>c.name===name);if(!clip)return 0;
  const action=m.mixer.clipAction(clip);action.reset().setLoop(loop?THREE.LoopRepeat:THREE.LoopOnce,loop?Infinity:1);
  action.clampWhenFinished=!loop;action.play();return clip.duration;
}
function dockShip(){
  const r=yardRoom;r.display?.removeFromParent();r.part?.removeFromParent();r.display=null;r.part=null;r.shipBox=null;
  if(!r.active || !shownShip)return;
  const bounds=shownShip.userData.previewBounds, size=bounds.getSize(new THREE.Vector3()),policy=r.layout.shipPolicy;
  const radius=Math.hypot(Math.max(-bounds.min.x,bounds.max.x),Math.max(-bounds.min.z,bounds.max.z));
  const scale=Math.min(1,policy.recommendedMaxFootprintRadiusMeters/radius,policy.allowedPreviewMaxWidthMeters/size.x,policy.allowedPreviewMaxLengthMeters/size.z,(r.environment?.shipFit.clearHeightMeters ?? Infinity)/size.y);
  const display=new THREE.Group(),model=shownShip.clone(true);
  model.position.y-=bounds.min.y;display.add(model);display.scale.setScalar(scale);display.position.y=policy.surfaceOffsetMeters;
  yardNode(r.layout.primaryAnchors.ship).add(display);r.display=display;r.scale=scale;
  r.shipBox=new THREE.Box3().setFromObject(display);
  for(const [id,g] of r.nodes)if(id.startsWith('shoe-'))g.visible=radius*scale<=policy.removeChocksAboveRadiusMeters;
  if(previewUpgrade && !r.environment){
    let source;shownShip.traverse(n=>{if(n.userData.moduleId===previewUpgrade.partId)source=n;});
    if(source){
      const part=source.clone(true);part.position.set(0,0,0);part.quaternion.identity();
      const box=new THREE.Box3().setFromObject(part);part.position.sub(box.getCenter(new THREE.Vector3()));
      r.part=new THREE.Group();r.part.add(part);r.part.scale.setScalar(.53/Math.max(...box.getSize(new THREE.Vector3()).toArray()));
      yardNode('upgrade-hologram/ANCHOR_UPGRADE_COMPONENT').add(r.part);
    }
  }
}
function roomTheme(){return SurveyGeography.themes[yardRoom.mode==='survey'?yardRoom.choice:byId('survey-world').selectedIndex];}
const yardCommands={'generate-ship':'Generate ship','reroll-paint':'Reroll paint','use-ship':'Shop','open-upgrades':'Pirate Battle','open-survey':'Loadout Editor','launch-survey':'Launch Rush','previous-destination':'Previous','next-destination':'Next','select-destination':'Set course','close-upgrade-details':'Cancel'};
function isFlightControlsScreen(spec) {
  return spec.station==='ship_terminal' && spec.mesh==='SCREEN_TERMINAL_HEADER'
    && yardRoom.mode==='desk' && !yardRoom.launching && !tourHome;
}
function roomLabel(spec,command=terminalCommand(spec)){
  if(command==='store-return')return 'Return to hangar';
  if(command?.startsWith('store-'))return exchangeLabel(command);
  if(command?.startsWith('bag-'))return chestLabel(command);
  const {mesh}=spec,r=yardRoom,p=partsById.get(previewUpgrade?.partId),theme=roomTheme();
  if(command==='use-ship')return 'Shop';
  if(command==='planetary-motion')return gearDisplay?.planetary?.clip || 'Play animation';
  if(command==='planetary-prev')return '<';
  if(command==='planetary-next')return '>';
  if(command==='planetary-inspect')return tourHome?'Preview only':planetaryLabel();
  if(command==='gear-prev')return '<';
  if(command==='gear-next')return '>';
  if(command==='gear-craft')return tourHome?'Preview only':gearLabel();
  if(command==='yard-tour')return tourHome?'Return to my yard':'Preview yard';
  if(tourHome && (command==='launch-survey' || command==='survey-now'))return 'Preview only';
  if(tourHome && command==='yard-use')return yardRoom.environment?.name || 'Asterline';
  if(command==='yard-prev')return '<';
  if(command==='yard-next')return '>';
  if(command==='yard-use'){const o=yardOffer();return o.name+'\n'+(yardBusy?'Loading...':o.action)+(o.status?' · '+o.status:'');}
  if(command==='return-terminal')return 'Back';
  if(command==='survey-now')return 'Launch Survey';
  if(r.mode==='survey' && spec.station==='ship_terminal' && mesh.endsWith('_HEADER'))return theme.name;
  if(isFlightControlsScreen(spec)){
    const mode=advancedFlight ? 'Advanced' : 'Standard';
    const status=draft.name+'  ·  '+byId('yard-balance').textContent+(r.scale<1?'  ·  display scaled':'');
    return status+'\nFlight controls  ‹ '+mode+' ›';
  }
  if(r.environment){
    if(command==='path-prev'||command==='path-next')return (command.endsWith('prev')?'< ':'> ')+pathLabels[byId('upgrade-path').value];
    if(command==='variant-prev'||command==='variant-next')return (command.endsWith('prev')?'< ':'> ')+(byId('upgrade-variant').selectedOptions[0]?.textContent || 'Assembly');
    if(!command && /HEADER|TITLE/.test(mesh) && ['upgrade_terminal','crafting_terminal'].includes(spec.station))
      return pathLabels[byId('upgrade-path').value]+'  '+byId('upgrade-note').textContent;
    if(!command && /HEADER|TITLE/.test(mesh))return spec.station==='inventory_terminal'?byId('yard-inventory').textContent:spec.station==='ship_terminal'?draft.name:roomTheme().name;
    if(mesh==='SCREEN_TERMINAL_CANVAS')return '';
  }
  if(command==='launch-survey' && r.launching)return 'Cancel launch';
  if(command==='confirm-selected-upgrade')return r.mode==='survey'?'Set course':byId('buy-upgrade').hidden?'Preview only':byId('buy-upgrade').textContent;
  if(command?.startsWith('inspect-'))return pathLabels[command.slice(8)];
  if(command)return yardCommands[command];
  if(mesh.endsWith('_HEADER'))return draft.name+'  ·  '+byId('yard-balance').textContent+(r.scale<1?'  ·  display scaled':'');
  if(mesh==='SCREEN_NEAR_UPGRADE_TITLE')return r.mode==='survey'?'Survey destination':'<  '+pathLabels[byId('upgrade-path').value]+'  >';
  if(mesh==='SCREEN_NEAR_UPGRADE_DETAILS')return r.mode==='survey'?'<  '+theme.name+'  >':'<  '+(p?.displayName || (previewUpgrade?.path==='hullflower'?'Hullflower '+previewUpgrade.tier:'Choose path'))+'  >\n'+byId('upgrade-note').textContent;
  if(mesh==='SCREEN_SURVEY_TITLE')return 'Survey destination';
  if(mesh==='SCREEN_SURVEY_DETAILS')return [theme.name,surveyCode(),r.weather?.(theme).mode].filter(Boolean).join('\n');
  if(mesh==='SCREEN_UPGRADE_TITLE')return 'Upgrades';
  if(mesh.endsWith('_COMPONENT_NAME'))return p?.displayName || (previewUpgrade?.path==='hullflower'?'Hullflower '+previewUpgrade.tier:'Choose an upgrade path');
  if(mesh.endsWith('_STATS'))return previewUpgrade?byId('upgrade-note').textContent:'';
  if(mesh.endsWith('_FOOTER') && performance.now()<noticeUntil)return surveyNotice;
  if(mesh.endsWith('_FOOTER'))return byId('yard-balance').textContent+'\n'+byId('yard-inventory').textContent;
  return '';
}
function renderRoomPanels(){
  const r=yardRoom,theme=roomTheme(),code=surveyCode();
  if(!r.environment && r.planetKey!==theme.id+'/'+code){
    r.outside?.removeFromParent();r.planet?.dispose();
    const globe=destinationGlobe(theme,code);
    r.planet=new SurveyTerrain(globe);r.planet.group.scale.setScalar(.34/globe.radius);
    yardNode(r.layout.primaryAnchors.surveyPlanet).add(r.planet.group);
    const vista=r.layout.objects.find(o=>o.id==='distant-planet-view');
    r.outside=r.planet.group.clone(true);r.outside.scale.fromArray(vista.scale).multiplyScalar(1/globe.radius);
    r.outside.position.fromArray(vista.position);r.root.add(r.outside);r.planetKey=theme.id+'/'+code;
  }
  for(const row of r.screens){
    if(!row.owner.visible)continue;
    prepareRoomButton(row);
    const command=terminalCommand(row.spec),text=roomLabel(row.spec,command);
    const isLaunch=!tourHome && !r.launching && command===(r.mode==='survey'?'survey-now':'launch-survey');
    if(row.text===text && row.isLaunch===isLaunch)continue;
    row.text=text;row.isLaunch=isLaunch;
    if(!text){if(row.label)row.label.visible=false;continue;}
    const [w,h]=row.spec.sizeMeters;
    if(!row.label){
      const c=document.createElement('canvas');c.width=512;c.height=Math.max(40,Math.round(512*h/w));
      row.ctx=c.getContext('2d');const texture=new THREE.CanvasTexture(c);texture.colorSpace=THREE.SRGBColorSpace;
      row.label=new THREE.Mesh(new THREE.PlaneGeometry(w,h),new THREE.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false,toneMapped:false}));
      row.label.position.z=row.spec.runtimeLayerOffsetMeters+.0007;row.label.renderOrder=5;
      (row.button?.group || row.anchor).add(row.label);
      row.label.userData.uiLabel=true;
    }
    row.label.visible=true;
    const ctx=row.ctx,{width,height}=ctx.canvas,[l,t,rr,b]=row.spec.labelSafeNormalized || [.04,.05,.96,.95],lines=text.split('\n');
    ctx.clearRect(0,0,width,height);let px=Math.min(120,height*(b-t)*.74/lines.length);
    ctx.font='bold '+px+'px sans-serif';px*=Math.min(1,width*(rr-l)/Math.max(...lines.map(v=>ctx.measureText(v).width)));
    ctx.font='bold '+px+'px sans-serif';ctx.fillStyle=isLaunch ? '#ffe09a' : '#efffff';ctx.textAlign='center';ctx.textBaseline='middle';
    lines.forEach((s,i)=>ctx.fillText(s,width*(l+rr)/2,height*.5+(i-(lines.length-1)/2)*px*1.1));
    row.label.material.map.needsUpdate=true;
  }
}
function roomMode(mode, showNearPanel = true){
  if(mode==='upgrade'){visitOutfitters();return;}
  yardRoom.mode=mode;
  const nearPanel=yardRoom.nodes.get('near-upgrade-panel');
  if(nearPanel)nearPanel.visible=mode!=='desk' && showNearPanel;
  if(mode==='survey')yardRoom.choice=byId('survey-world').selectedIndex;
  if(nearPanel?.visible)runYardClip('near-upgrade-panel','Upgrade_Details_Appear');
}
function cycleRoomChoice(step){
  if(yardRoom.mode==='survey'){
    const count=SurveyGeography.themes.length;yardRoom.choice=(yardRoom.choice+count+step)%count;
  }else{
    const sel=byId('upgrade-variant');if(!sel.length)return;
    sel.selectedIndex=(sel.selectedIndex+step+sel.length)%sel.length;selectUpgrade();
  }
}
function roomAction(cmd,step){
  const r=yardRoom;
  if(!r.active || buying || r.departing || yardBusy)return;
  if(cmd==='store-return')return !storeVisit?.busy && exitOutfitters();
  if(cmd.startsWith('store-'))return exchangeAction(cmd);
  if(cmd.startsWith('bag-'))return chestAction(cmd);
  if(cmd==='yard-tour'){tourYard();return;}
  if(tourHome)return;
  playUIClick();
  if(cmd==='open-upgrades')return pirateBattle();
  if(cmd==='use-ship'||cmd.startsWith('inspect-')||cmd.startsWith('gear-')||cmd.startsWith('planetary-')||cmd.startsWith('path-')||cmd.startsWith('variant-')||cmd==='confirm-selected-upgrade'&&r.mode!=='survey')return visitOutfitters();
  if(cmd==='yard-prev'||cmd==='yard-next'){browseYard(cmd==='yard-prev'?-1:1);renderRoomPanels();return;}
  if(cmd==='yard-use')return chooseYard(yardIds[yardCard]);
  if(cmd==='return-terminal'){roomMode('desk');renderRoomPanels();return;}
  if(cmd==='survey-now'){
    const launch=byId('survey-ship');
    if(r.launching || launch.disabled)return;
    if(r.mode==='survey')byId('survey-world').selectedIndex=r.choice;
    launch.click();return;
  }
  if(cmd.startsWith('path-')||cmd.startsWith('variant-')){roomMode('upgrade');roomAction(cmd.startsWith('path-')?'near-path':'near-choice',cmd.endsWith('prev')?-1:1);return;}
  if(r.launching){if(cmd==='launch-survey')cancelRoomLaunch();return;}
  if(cmd==='flight-controls'){setAdvancedFlight(!advancedFlight);renderRoomPanels();return;}
  const buttons={'generate-ship':'reroll','reroll-paint':'paint','use-ship':'use-ship','launch-survey':'play-ship'};
  runYardClip('main-terminal','Terminal_Confirm');
  if(buttons[cmd])byId(buttons[cmd]).click();
  else if(cmd==='open-upgrades'){roomMode('upgrade');selectUpgrade();}
  else if(cmd==='open-survey')return upgradeManifest.open();
  else if(cmd.startsWith('inspect-')){byId('upgrade-path').value=cmd.slice(8);listVariants();roomMode('upgrade');selectUpgrade();}
  else if(cmd==='near-path'){
    const select=byId('upgrade-path');select.selectedIndex=(select.selectedIndex+select.length+step)%select.length;
    listVariants();selectUpgrade();
  }else if(cmd==='near-choice')cycleRoomChoice(step);
  else if(cmd==='next-destination'||cmd==='previous-destination'){
    if(r.mode!=='survey')roomMode('survey');cycleRoomChoice(cmd==='next-destination'?1:-1);
  }else if(cmd==='select-destination'||(cmd==='confirm-selected-upgrade'&&r.mode==='survey')){
    if(r.mode==='survey')byId('survey-world').selectedIndex=r.choice;roomMode('desk');
  }else if(cmd==='close-upgrade-details'){if(r.mode==='upgrade')byId('cancel-upgrade').click();roomMode('desk');}
  else if(cmd==='confirm-selected-upgrade'&&!byId('buy-upgrade').hidden)byId('buy-upgrade').click();
  renderRoomPanels();
}
function roomFloor(x,z,level){
  if(storeVisit)return shopFloor(x-storeX,z);
  if(yardRoom.environment)return premiumFloor(yardRoom,x,z,level);
  if(level<1 && Math.abs(x+1.1)<.9 && Math.abs(z-8.1)<.6)return null;
  const r=yardRoom,rect=r.layout.walkableAreas.filter(a=>a.type==='rect'&&x>=a.min[0]&&x<=a.max[0]&&z>=a.min[2]&&z<=a.max[2]&&a.min[1]<=level+.36);
  if(!rect.length)return null;
  let floor=Math.max(...rect.map(a=>a.min[1]));
  const v=new THREE.Vector3();
  function inside(b,pad){v.set(x,b.at.y,z).sub(b.at).applyQuaternion(b.inv);return Math.abs(v.x)<b.size[0]*.5+pad&&Math.abs(v.z)<b.size[2]*.5+pad;}
  for(const b of r.boxes)if(b.walkable && inside(b,0)){
    const top=b.at.y+b.size[1]*.5;if(top<=level+.36)floor=Math.max(top,floor);
  }
  const box=r.shipBox;if(box&&x>box.min.x-.18&&x<box.max.x+.18&&z>box.min.z-.18&&z<box.max.z+.18)return null;
  for(const b of r.boxes){
    if(b.walkable || !r.nodes.get(b.assetInstance)?.visible || (b.state==='closed'&&r.doorOpen))continue;
    if(b.at.y+b.size[1]*.5>floor+.08&&b.at.y-b.size[1]*.5<floor+1.7&&inside(b,.16))return null;
  }
  return floor;
}
function yardHeight(){world.camera.holder.object3D.position.y=yardRoom.viewFloor+(world.scene.is('vr-mode')?0:yardRoom.layout.playerSpawn.standingEyeHeight-yardRoom.eyeOffset);}
function moveInRoom(x,z,level){
  const floor=roomFloor(x,z,level);if(floor===null)return false;
  const rig=world.camera.holder.object3D,eye=world.scene.camera.getWorldPosition(new THREE.Vector3());
  rig.position.x+=x-eye.x;rig.position.z+=z-eye.z;yardRoom.floor=floor;
  return true;
}
function resetRoomWalk(){
  yardRoom.walk.reset();
  yardRoom.viewFloor=yardRoom.floor;
  yardHeight();
}
function teleportInRoom(x,z,level){
  if(moveInRoom(x,z,level))resetRoomWalk();
}
function walkInRoom(seconds){
  const r=yardRoom,rig=world.camera.holder.object3D,camera=world.scene.camera;
  const {yaw}=r.walk.update(seconds,HANGAR_MOVEMENT,world.scene.is('vr-mode'));
  const eye=camera.getWorldPosition(new THREE.Vector3());
  if(yaw){
    // A room-scale headset may be offset from the rig's origin. Turn around the player.
    rig.rotateY(yaw);
    const turnedEye=camera.getWorldPosition(new THREE.Vector3());
    rig.position.x+=eye.x-turnedEye.x;rig.position.z+=eye.z-turnedEye.z;
  }
  const forward=camera.getWorldDirection(new THREE.Vector3());
  forward.y=0;
  if(forward.lengthSq()<.001)forward.set(0,0,-1).applyQuaternion(rig.quaternion);
  forward.normalize();
  const right=new THREE.Vector3(-forward.z,0,forward.x);
  r.walk.step(seconds,(ahead,side)=>moveInRoom(
    eye.x+forward.x*ahead+right.x*side,eye.z+forward.z*ahead+right.z*side,r.floor
  ));
  r.viewFloor=easeWalkingHeight(r.viewFloor,r.floor,seconds);
  yardHeight();
}
function pressRoomRay(ray){
  if(!yardRoom.active)return;
  if(upgradeManifest?.opened){upgradeManifest.press(ray);return;}
  const rows=(storeVisit?.screens||yardRoom.screens).filter(r=>visibleUIObject(r.owner)&&(r.spec.command||isFlightControlsScreen(r.spec)||(r.spec.mesh==='SCREEN_NEAR_UPGRADE_DETAILS'||(r.spec.mesh==='SCREEN_NEAR_UPGRADE_TITLE'&&yardRoom.mode==='upgrade'))));
  const hit=ray.intersectObjects(rows.map(r=>r.mesh),true)[0];
  if(storeVisit){
    const models=[...storeVisit.targets.values()].map(a=>a.holder);
    const item=ray.intersectObjects(models,true)[0];
    if(item && (!hit||item.distance<hit.distance)){
      let obj=item.object;
      while(obj && !obj.userData.command)obj=obj.parent;
      if(obj && performance.now()-(yardRoom.lastPress||0)>300){
        yardRoom.lastPress=performance.now();playUIClick();roomAction(obj.userData.command);
      }
      return;
    }
  }
  const atlasHit=!storeVisit && !tourHome && ray.intersectObjects(yardRoom.atlas?.targets || [],false)[0];
  if(atlasHit && (!hit || atlasHit.distance<hit.distance)){
    if(performance.now()-(yardRoom.lastPress || 0)>250){yardRoom.lastPress=performance.now();pressUIButton(atlasHit.object);playUIClick();yardRoom.atlas.press(atlasHit);}
    return;
  }
  if(hit){
    const row=rows.find(r=>r.mesh.getObjectById(hit.object.id));
    if(performance.now()-(yardRoom.lastPress || 0)<300)return;
    yardRoom.lastPress=performance.now();
    pressRoomButton(row);
    const command=isFlightControlsScreen(row.spec) ? 'flight-controls' : terminalCommand(row.spec);
    roomAction(command || (row.spec.mesh.endsWith('_TITLE')?'near-path':'near-choice'),row.anchor.worldToLocal(hit.point.clone()).x<0?-1:1);return;
  }
  if(!world.scene.is('vr-mode')||yardRoom.launching||ray.ray.direction.y>=-.1)return;
  if(storeVisit||yardRoom.environment){
    // Intersect the controller ray with the actual deck, including ramp heights.
    const point=new THREE.Vector3();
    for(let distance=.15;distance<=12;distance+=.1){
      ray.ray.at(distance,point);
      const floor=roomFloor(point.x,point.z,point.y);
      if(floor!==null && Math.abs(point.y-floor)<.11){teleportInRoom(point.x,point.z,floor);return;}
    }
    return;
  }
  for(const level of [2.2,yardRoom.floor,0]){
    const point=ray.ray.intersectPlane(new THREE.Plane(new THREE.Vector3(0,1,0),-level),new THREE.Vector3());
    if(!point || point.distanceTo(ray.ray.origin)>12)continue;
    const floor=roomFloor(point.x,point.z,level);
    if(floor!==null&&Math.abs(floor-level)<.36){teleportInRoom(point.x,point.z,level);return;}
  }
}
function hangarRecords(room){
  if(room.environment)return;
  const header=room.layout.collisions.find(c=>c.role==='portalHeader' && c.assetInstance===room.layout.launchPolicy?.doorAssetInstance);
  if(!header)return;
  const distance=Math.max(progress.bestDistance,progress.feedbackStats?.distance||0);
  const rank=Math.min(rushStage(distance),RUSH_WORLDS.length-1);
  const sky=rushWorld(rank);
  if(!room.records){
    const canvas=document.createElement('canvas');
    canvas.width=1536;canvas.height=256;
    const texture=new THREE.CanvasTexture(canvas);
    texture.colorSpace=THREE.SRGBColorSpace;
    const width=header.size[0]*.96;
    const panel=new THREE.Mesh(new THREE.PlaneGeometry(width,width/6),
      new THREE.MeshBasicMaterial({map:texture,toneMapped:false}));
    panel.position.fromArray(header.center);
    panel.position.y+=header.size[1]/2+width/12;
    panel.position.z+=header.size[2]/2+.18;
    room.root.add(panel);
    room.records={texture,canvas};
  }
  const {texture,canvas}=room.records,c=canvas.getContext('2d');
  const paint=image=>{
    if(room.records.image!==image)return;
    c.fillStyle='#071329';c.fillRect(0,0,1536,256);
    if(image?.naturalWidth){c.globalAlpha=.56;c.drawImage(image,0,-256,1536,768);c.globalAlpha=1;}
    c.strokeStyle='#58e7ed';c.lineWidth=6;c.strokeRect(4,4,1528,248);
    c.fillStyle='#62c2d8';c.fillRect(562,40,3,176);
    c.textAlign='center';
    for(const [x,label,value,width] of [[282,'BEST SCORE',progress.highScore.toLocaleString(),495],
      [1050,'FURTHEST WORLD   /   0'+(rank+1)+' OF 05',sky.name,870]]){
      c.font='bold 48px sans-serif';c.fillStyle='#8af5ff';c.fillText(label,x,76);
      c.font='bold 103px sans-serif';c.fillStyle=x===282?'#ffe08d':'#ffffff';c.fillText(value,x,193,width);
    }
    texture.needsUpdate=true;
  };
  const image=room.records.image=new Image();
  paint(image);
  image.onload=()=>paint(image);
  image.src='./assets/Planet-Parade-'+sky.name.replaceAll(' ','-')+'-2048.webp';
}
function enterRoom(){
  const r=yardRoom;if(r.active)return;
  // Keep the last flight outside the windows. On reload use the furthest world.
  const best=Math.max(progress.bestDistance,progress.feedbackStats?.distance||0);
  const vista=ship?Math.max(ship.distance,ship.peakDistance):
    Math.min(best,(RUSH_WORLDS.length-1)*DISTANCE_MILESTONE);
  showCosmicSky(!r.environment,vista);
  r.active=true;r.floor=r.layout.playerSpawn.position[1];r.root.visible=true;r.doorOpen=false;r.launching=false;roomMode('desk');
  const rig=world.camera.holder.object3D;r.previous=rig.position.clone();r.eyeOffset=world.camera.cameraEl.object3D.position.y;
  r.previousRotation=rig.quaternion.clone();
  const spawn=r.environment?.anchors.player_spawn;
  const facing=spawn?.viewForwardGLTF || r.layout.playerSpawn.defaultLook;
  const heading=facing ? Math.atan2(-facing[0],-facing[2]) : THREE.MathUtils.degToRad(spawn?.yawDegrees || 0);
  r.atlas=new DiscoveryDesk(r);
  hangarRecords(r);
  syncOwnedYards(r);

  // Retire duplicate upgrade displays; every entrance opens the same manifest.
  if(r.nodes.has('upgrade-hologram'))r.nodes.get('upgrade-hologram').visible=false;
  for(const row of r.screens)if(['upgrade_terminal','crafting_terminal'].includes(row.spec.station))row.owner.visible=false;
  if(r.environment){
    const anchor=r.nodes.get('architecture').getObjectByName('atlas_terminal');
    anchor.add(r.atlas.root);r.atlas.root.position.set(0,0,0);
    for(const a of r.environment.animations.filter(a=>a.loop))for(const [id,m] of r.motion)if(m.file===a.asset)runYardClip(id,a.clip,true);
  }
  r.walk=new MovementControls();
  rig.position.fromArray(r.layout.playerSpawn.position);resetRoomWalk();
  faceRoomSpawn(heading);
  function listen(el,event,fn){el.addEventListener(event,fn);r.off.push(()=>el.removeEventListener(event,fn));}
  listen(world.scene,'enter-vr',resetRoomWalk);listen(world.scene,'exit-vr',resetRoomWalk);
  for(const hand of [world.camera.leftHand,world.camera.rightHand]){
    listen(hand,'triggerdown',()=>{const ray=hand.components.raycaster?.raycaster;if(ray)pressRoomRay(ray);});
    listen(hand,'gripdown',()=>upgradeManifest?.grab(hand));
    listen(hand,'gripup',()=>upgradeManifest?.release(hand));
    listen(hand,'controllerdisconnected',()=>upgradeManifest?.release(hand));
  }
  listen(world.scene,'exit-vr',()=>upgradeManifest?.release());
  const canvas=world.scene.canvas;let down;
  listen(canvas,'pointerdown',e=>{down=[e.clientX,e.clientY];});
  listen(canvas,'pointerup',e=>{
    if(!down||Math.hypot(e.clientX-down[0],e.clientY-down[1])>5)return;
    const b=canvas.getBoundingClientRect(),ray=new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(2*(e.clientX-b.left)/b.width-1,1-2*(e.clientY-b.top)/b.height),world.scene.camera);pressRoomRay(ray);
  });
  for(const [id,m] of r.motion){
    const idle=m.clips.find(c=>['idle','CrownOrbit','StandardSway','Survey_Orbit'].includes(c.name));
    if(idle){runYardClip(id,idle.name,true);m.mixer.update(id.length%5*.24);}
  }
  vrPanel.visible=false;document.body.classList.add('in-hangar');dockShip();renderRoomPanels();
  if (!world.scene.is('vr-mode')) showWelcomeBriefing();
}
function leaveRoom(keepRoom=false){
  exitOutfitters();
  endShipyardTour();
  rushBriefingSeen = true;
  upgradeManifest?.close();
  clearGearDisplay();
  const r=yardRoom;if(!r.active)return;
  for(const fn of r.off.splice(0))fn();for(const m of r.motion.values())m.mixer.stopAllAction();

  r.atlas?.close();r.atlas=null;
  r.active=false;r.root.visible=false;r.launching=false;r.doorOpen=false;dockShip();
  r.outside?.removeFromParent();r.outside=null;r.planet?.dispose();r.planet=null;r.planetKey='';
  world.camera.holder.object3D.position.copy(r.previous);world.camera.holder.object3D.quaternion.copy(r.previousRotation);document.body.classList.remove('in-hangar','yard-menu');
  byId('cancel-launch').hidden=true;
  if(r.environment && !keepRoom){disposePremiumRoom(r);yardRoom=stockYard;}
}
function startRoomLaunch(direct){
  const r=yardRoom;if(tourHome||yardBusy||r.launching||buying||byId(direct?'survey-ship':'play-ship').disabled)return;
  exitOutfitters();
    // Show flight instructions on the first guided flight
  if (!direct && !rushBriefingSeen && !world.scene.is('vr-mode')) {

    if (!rushBriefing.open) {

      rushBriefing.returnValue = "";

      tourArrow.hidden = true;
      shipTerminalHint.hidden = true;

      rushBriefing.showModal();

    }

    return;
  }

  endShipyardTour();

  rushBriefingSeen = true;

  upgradeManifest?.close();
  r.walk.reset();
  const p=r.layout.launchPolicy;r.direct=direct;r.launching=true;byId('shipyard').inert=true;roomMode('desk');
  if(r.environment){r.remaining=premiumClip(r,true);byId('cancel-launch').hidden=false;return;}
  r.motion.get(p.doorAssetInstance).mixer.stopAllAction();
  runYardClip(p.doorAssetInstance,p.readyClip);
  for(const id of r.nodes.keys())if(id.startsWith('shoe-'))runYardClip(id,'CaptureRelease');
  r.remaining=runYardClip(p.doorAssetInstance,p.openClip);byId('cancel-launch').hidden=false;renderRoomPanels();
}
function cancelRoomLaunch(){
  const r=yardRoom;if(!r.launching||r.departing)return;
  r.launching=false;r.doorOpen=false;byId('shipyard').inert=false;const p=r.layout.launchPolicy;
  if(r.environment){premiumClip(r,false);byId('cancel-launch').hidden=true;return;}
  r.motion.get(p.doorAssetInstance).mixer.stopAllAction();runYardClip(p.doorAssetInstance,p.closeClip);runYardClip(p.doorAssetInstance,p.standbyClip);
  for(const id of r.nodes.keys())if(id.startsWith('shoe-')){r.motion.get(id).mixer.stopAllAction();runYardClip(id,'CaptureEngage');}
  byId('cancel-launch').hidden=true;
  if(r.environment && !r.active){disposePremiumRoom(r);yardRoom=stockYard;}
}

// Find the 3D object for each tutorial step
function getTourTarget(room, target) {

  if (target === "ship") {

    const terminal = room.screens.find(
      row => row.spec.station === "ship_terminal"
    );

    return terminal?.anchor;

  }


  if (target === "atlas") {

    return room.atlas?.screen || room.atlas?.root;

  }


  if (target === "survey") {

    const surveyPanel = room.screens.find(
      row =>
        row.spec.mesh === "SCREEN_SURVEY_TITLE" ||
        row.spec.station === "destination_terminal" ||
        row.spec.station === "launch_terminal"
    );

    return surveyPanel?.anchor;

  }


  if (target === "yard") {

    const yardPanel = room.screens.find(
      row => row.spec.command === "use-ship"
    );

    return yardPanel?.anchor;

  }

  return null;

}


// Update tutorial arrow position
function updateShipTerminalArrow(room) {

  if (
    !tourActive ||
    room.launching ||
    welcomeBriefing.open ||
    rushBriefing.open ||
    world.scene.is("vr-mode")
  ) {

    tourArrow.hidden = true;
    shipTerminalHint.hidden = true;

    return;
  }


  // Temporarily hide instructions behind other menus
  if (
    document.body.classList.contains("yard-menu") ||
    upgradeManifest?.opened ||
    !guidePanel.hidden ||
    feedback?.dialog.open
  ) {

    tourArrow.hidden = true;
    shipTerminalHint.hidden = true;

    return;
  }


  shipTerminalHint.hidden = false;

  const step = tourSteps[tourStep];


  // Pirate Battle is a screen button
  if (step.target === "gear") {

    const gearButton =
      document.getElementById("upgrade-manifest-open");

    if (!gearButton) {

      tourArrow.hidden = true;
      return;

    }

    const bounds = gearButton.getBoundingClientRect();

    tourArrow.style.left =
      bounds.left + bounds.width / 2 + "px";

    tourArrow.style.top =
      bounds.bottom + 55 + "px";

    tourArrow.style.setProperty("--arrow-angle", "-90deg");

    tourArrow.hidden = false;

    return;

  }


  // Find the current 3D station
  const station = getTourTarget(room, step.target);

  if (!station) {

    tourArrow.hidden = true;
    return;

  }


  const camera = world.scene.camera;

  const target = station.getWorldPosition(
    new THREE.Vector3()
  );


  // Adjust arrow height for each station
  if (step.target === "ship") {

    target.y += 0.8;

  } else if (step.target === "atlas") {

    target.y += room.atlas?.screen ? 0.55 : 1.8;

  } else if (step.target === "survey") {

    target.y += 0.45;

  } else if (step.target === "yard") {

    target.y += 0.95;

  }


  // Convert 3D position to screen coordinates
  const relative = camera.worldToLocal(target.clone());

  const projected = target.project(camera);

  const canvas =
    world.scene.canvas.getBoundingClientRect();

  const margin = 55;


  const onScreen =
    relative.z < 0 &&
    Math.abs(projected.x) < 0.88 &&
    Math.abs(projected.y) < 0.82;


  let x;
  let y;
  let angle;


  if (onScreen) {

    x = canvas.left +
      (projected.x + 1) * canvas.width / 2;

    y = canvas.top +
      (1 - projected.y) * canvas.height / 2;

    angle = 90;

  } else {

    // Point toward the station when it is off screen
    const direction = Math.atan2(
      relative.x,
      -relative.z
    );

    if (relative.z < 0 && Math.abs(projected.x) < 0.88) {

      x = canvas.left + canvas.width / 2;

      if (projected.y > 0) {

        y = canvas.top + margin;
        angle = -90;

      } else {

        y = canvas.bottom - margin;
        angle = 90;

      }

    } else if (direction >= 0) {

      x = canvas.right - margin;
      y = canvas.top + canvas.height / 2;
      angle = 0;

    } else {

      x = canvas.left + margin;
      y = canvas.top + canvas.height / 2;
      angle = 180;

    }

  }


  tourArrow.style.left = x + "px";
  tourArrow.style.top = y + "px";

  tourArrow.style.setProperty(
    "--arrow-angle",
    angle + "deg"
  );

  tourArrow.hidden = false;

}

function tickRoom(dt){
  const r=yardRoom;if(!r.active)return;
  if(r.storagePanel)r.storagePanel.visible=world.scene.is('vr-mode');
  r.chestArt?.userData.action?.getMixer().update(dt);
  r.atlas?.tick(dt);
  if(gearDisplay)tickGearDisplay(dt);
  for(const [id,m] of r.motion)if(r.nodes.get(id).visible)m.mixer.update(dt);
  if(r.launching){
    r.remaining-=dt;
    if(r.remaining<=0&&!r.departing){
      r.doorOpen=true;r.departing=true;playFromYard(r.direct,true).finally(()=>{r.departing=false;if(r.active)cancelRoomLaunch();});
    }
    return;
  }
  if(upgradeManifest?.opened || document.body.classList.contains('yard-menu'))r.walk.reset();
  else {
    // Limit movement per step on slow frames when checking the floor and blockers.
    const steps=Math.ceil(dt/.04);
    for(let i=0;i<steps;i++)walkInRoom(dt/steps);
  }

  if(storeVisit)tickExchange(dt);else updateShipTerminalArrow(r);

  if(r.part)r.part.rotation.y+=dt*.55;
  r.refresh=(r.refresh||0)-dt;if(r.refresh<=0){renderRoomPanels();r.refresh=.25;}
}
