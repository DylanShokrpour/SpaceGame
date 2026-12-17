const fs=require('fs'),os=require('os'),path=require('path'),{pathToFileURL}=require('url'),{spawn}=require('child_process');
const c=spawn(process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',['--headless=new','--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader','--allow-file-access-from-files','--remote-debugging-pipe','--user-data-dir='+path.join(os.tmpdir(),'pp2-'+Date.now())],{stdio:['ignore','ignore','ignore','pipe','pipe']});
let buffer='',next=0,pending=new Map();
c.stdio[4].on('data',b=>{buffer+=b;let i;while((i=buffer.indexOf('\0'))>=0){let m=JSON.parse(buffer.slice(0,i));buffer=buffer.slice(i+1);if(pending.has(m.id)){pending.get(m.id)(m);pending.delete(m.id);}if(m.method==='Fetch.requestPaused')send('Fetch.failRequest',{requestId:m.params.requestId,errorReason:'Failed'},m.sessionId);if(m.method==='Runtime.consoleAPICalled' && ['warning','error'].includes(m.params.type))console.log('CONSOLE',m.params.args.map(a=>a.value||a.description).join(' ').slice(0,600));if(m.method==='Runtime.exceptionThrown')console.log('EXCEPTION',m.params.exceptionDetails.exception?.description);}});
function send(method,params={},sessionId){return new Promise(resolve=>{pending.set(++next,resolve);c.stdio[3].write(JSON.stringify({id:next,method,params,sessionId})+'\0');});}
(async()=>{
 const t=await send('Target.createTarget',{url:'about:blank'}),s=(await send('Target.attachToTarget',{targetId:t.result.targetId,flatten:true})).result.sessionId;
 async function ev(code){const m=(await send('Runtime.evaluate',{expression:code,awaitPromise:true,returnByValue:true},s)).result;if(m.exceptionDetails)throw Error(m.exceptionDetails.exception?.description||m.exceptionDetails.text);return m.result.value;}
 await send('Runtime.enable',{},s);const url=(process.env.PLANET_TEST_URL || pathToFileURL(path.resolve(__dirname,'../index.html')).href)+'?universeDev';
 await send('Emulation.setDeviceMetricsOverride',{width:1280,height:900,deviceScaleFactor:1,mobile:false},s);
 await send('Page.navigate',{url},s);
 async function wait(expr){for(let i=0;i<240;i++){try{if(await ev(expr))return;}catch(e){if(i===239)throw e;}await new Promise(r=>setTimeout(r,150));}console.log(await ev('[document.title,document.body.innerText.slice(0,400),typeof yardRoom,typeof yardRoom===\u0022object\u0022 && yardRoom?.active]'));throw Error(expr);}
 await wait("typeof yardRoom!=='undefined' && !!yardRoom?.atlas?.screen && document.getElementById('startup').hidden");



 async function checkManifest(){
   noLoop();
   const assert=(ok,why)=>{if(!ok)throw Error(why);};
   const m=upgradeManifest;
   await changeProgress(s=>{s.totalCoins=0;s.materials={};s.ownedUpgrades={};s.equippedUpgrades={};s.groundOwned={};s.groundSlots={};return true;});
   assert(!yardRoom.nodes.get('upgrade-hologram').visible,'Old upgrade wall is still visible');
   assert(!yardRoom.screens.some(r=>r.spec.command?.startsWith('gear-') || r.spec.command?.startsWith('planetary-')),'Old equipment stand still exists');
   const stable=JSON.stringify(loadProgress());await m.open('ship');
   assert(m.opened && m.root.visible && m.rows.length===23,'Ship catalog did not include all ship equipment');
   assert(!m.button('world') && m.button('ground').label==='Character gear','Obsolete category still present');
   assert(m.rows.filter(r=>r.kind==='world').every(r=>r.item.scope==='ship') && !m.rows.some(r=>r.id==='sugar-rush-boots' || r.id==='sweetstep-teleporter'),'Character gear leaked into ship upgrades');
   assert(JSON.stringify(loadProgress())===stable,'Browsing changed the save');
   assert(!m.offer().enabled,'Unfunded craft is enabled');
   assert(previewUpgrade?.path==='engine' && m.preview.children.length>1,'Ship variant preview missing');
   const recipe=craftRecipe(previewUpgrade.path,previewUpgrade.tier);
   await changeProgress(s=>{s.totalCoins=recipe.price;s.materials={...recipe.materials};return true;});
   m.tick(.03);assert(m.offer().enabled,'Funded ship craft disabled');
   await Promise.all([m.purchase(),m.purchase()]);
   let saved=loadProgress();
   assert(saved.totalCoins===0 && saved.equippedUpgrades.engine && saved.ownedUpgrades['engine/1'],'Ship upgrade did not save/charged twice');
   assert(m.offer().label==='Equipped' && !m.offer().enabled,'Installed ship item not shown');
   const afterShip=JSON.stringify(saved);await m.purchase();assert(JSON.stringify(loadProgress())===afterShip,'Equipped item charged again');
   await m.changeVariant(1);assert(m.offer().enabled && m.offer().label==='Equip','Owned tier variant needs another payment');
   await m.purchase();assert(loadProgress().totalCoins===0,'Owned tier variant cost coins');
   await m.selectCategory('ship','flourishing-hullflower');
   assert(m.rows.length===23 && m.selected().id==='flourishing-hullflower' && !m.offer().enabled,'World catalog or prerequisite gate');
   assert(m.offer().lines.join(' ').includes('preceding tier'),'Missing tier prerequisite explanation');
   await m.selectItem(m.rows.findIndex(r=>r.id==='living-hullflower'));
   assert(gearDisplay?.planetary?.item.id==='living-hullflower' && gearDisplay.wrapper.parent===m.preview,'World preview outside manifest');
   await changeProgress(s=>{s.totalCoins=20;s.materials.livingVine=3;return true;});m.tick(.03);
   assert(m.offer().enabled,'Hullflower not craftable');await m.purchase();
   assert(loadProgress().equippedUpgrades.hullflower.tier===1 && loadProgress().totalCoins===0,'Hullflower craft');
   await m.selectItem(m.rows.findIndex(r=>r.id==='thunderdrive-thrusters'));
   const previewSave=JSON.stringify(loadProgress());await m.purchase();
   assert(m.offer().label==='Preview only' && JSON.stringify(loadProgress())===previewSave,'Artwork preview became a fake purchase');
   await m.selectCategory('ground','sugar-rush-boots');
   assert(m.rows.length===10 && m.selected().id==='sugar-rush-boots' && m.selected().item.scope==='onFoot','Sugar Rush Boots are not character gear');
   assert(m.rows.some(r=>r.id==='sweetstep-teleporter') && m.rows.filter(r=>r.kind==='world').every(r=>r.item.scope==='onFoot'),'On-foot world equipment misclassified');
   assert(gearDisplay?.planetary?.item.id==='sugar-rush-boots' && gearDisplay.wrapper.parent===m.preview,'Boot preview did not load in character category');
   assert(m.offer().label==='Preview only','Boot preview invented a new recipe');
   await m.selectItem(m.rows.findIndex(r=>r.kind==='ground'));
   const ground=gearRecipe(m.selected().item),id=m.selected().id;
   assert(gearDisplay?.item.id===id && gearDisplay.wrapper.parent===m.preview,'Ground preview not embedded');
   await changeProgress(s=>{s.totalCoins=ground.price;s.materials[ground.resource]=ground.count;return true;});m.tick(.03);
   await Promise.all([m.purchase(),m.purchase()]);saved=loadProgress();
   assert(saved.groundOwned[id] && saved.groundSlots[gearSlot(m.selected().item)]===id && saved.totalCoins===0 && saved.materials[ground.resource]===0,'Ground purchase charged twice or failed to equip');
   const groundSave=JSON.stringify(saved);await m.purchase();assert(JSON.stringify(loadProgress())===groundSave,'Ground equipment charged twice');
   // Use actual ray intersections, including disabled buttons and panel backgrounds.
   function rayFor(mesh){m.root.updateMatrixWorld(true);const p=mesh.getWorldPosition(new THREE.Vector3());const n=new THREE.Vector3(0,0,1).applyQuaternion(mesh.getWorldQuaternion(new THREE.Quaternion()));return new THREE.Raycaster(p.clone().addScaledVector(n,.3),n.negate());}
   const action=m.button('action');assert(m.press(rayFor(action.mesh)),'Disabled button clicked through panel');
   assert(JSON.stringify(loadProgress())===groundSave,'Disabled ray purchase changed save');
   const row=m.button('handle'),original=row.mesh.material,z=row.mesh.position.z,scale=row.mesh.scale.clone();
   function countPixels(canvas,predicate){const d=canvas.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;let n=0;for(let i=0;i<d.length;i+=4)if(predicate(d[i],d[i+1],d[i+2]))n++;return n;}
   const whiteBefore=countPixels(row.canvas,(r,g,b)=>r>210 && g>210 && b>210);
   m.press(rayFor(row.mesh));tickButtonPresses(.12);
   assert(z-row.mesh.position.z>=.027 && row.mesh.scale.x<scale.x*.96,'Button press is too subtle');
   assert(countPixels(row.canvas,(r,g,b)=>r>200 && r>g*2 && r>b*1.5)>100,'Pressed neon edge is not red');
   assert(countPixels(row.canvas,(r,g,b)=>r>210 && g>210 && b>210)>=whiteBefore*.95,'Pressed lettering lost its white text');
   assert(!row.mesh.material.depthTest && row.mesh.renderOrder>m.face.renderOrder,'Pressed button can disappear behind panel');
   tickButtonPresses(.6);assert(row.mesh.position.z===z && row.mesh.material===original && row.mesh.scale.equals(scale),'Button did not recover');
   // The authored bevel, blue face, icon, hit surface and lettering share a cap.
   const roomButton=yardRoom.screens.find(r=>r.spec.command==='reroll-paint' && r.label);
   assert(roomButton?.button,'No physical room button to inspect');
   const cap=roomButton.button.group,rest=cap.position.clone(),labelPosition=roomButton.label.position.clone();
   const labelMaterial=roomButton.label.material,faceMaterial=roomButton.mesh.material;
   const parts=cap.children.filter(part=>part.userData.buttonPart);
   assert(parts.length>=2 && roomButton.button.trim.length>0,'Authored bevel/icon were not separated from the carrier');
   assert(roomButton.mesh.parent===cap && roomButton.label.parent===cap,'Face and lettering do not share the physical cap');
   const partPositions=parts.map(part=>part.position.clone()),labelDepth=labelMaterial.depthTest;
   const blue=faceMaterial.color.clone(),neighbor=yardRoom.screens.find(r=>r.spec.command==='generate-ship').button;
   const neighborColors=neighbor.trim.map(t=>t.material.color.clone());
   pressRoomButton(roomButton);tickButtonPresses(.15);world.scene.object3D.updateMatrixWorld(true);
   assert(Math.abs(rest.z-cap.position.z-.016)<.00001 && cap.scale.equals(new THREE.Vector3(1,1,1)),'Physical press did not travel along its surface normal');
   assert(roomButton.label.position.equals(labelPosition) && parts.every((p,i)=>p.position.equals(partPositions[i])),'Physical button parts moved independently');
   assert(roomButton.label.material===labelMaterial && labelMaterial.depthTest===labelDepth && faceMaterial.depthTest,'Physical button uses an overlay depth hack');
   assert(faceMaterial.color.equals(blue) && labelMaterial.color.getHex()===0xffffff,'Blue face or white lettering was tinted');
   assert(roomButton.button.trim.every(t=>t.material.color.getHex()===UI_PRESS_RED.getHex()),'Original neon trim did not turn red');
   assert(neighbor.trim.every((t,i)=>t.material.color.equals(neighborColors[i])),'Another button shared the pressed material');
   tickButtonPresses(.6);assert(cap.position.equals(rest) && roomButton.button.trim.every(t=>t.material.color.equals(t.color)),'Physical button did not restore');
   yardRoom.lastPress=0;
   const center=roomButton.anchor.getWorldPosition(new THREE.Vector3());
   const normal=new THREE.Vector3(0,0,1).applyQuaternion(roomButton.anchor.getWorldQuaternion(new THREE.Quaternion()));
   pressRoomRay(new THREE.Raycaster(center.clone().addScaledVector(normal,.5),normal.clone().negate()));
   assert(roomButtonPresses.has(roomButton.button) && roomButton.button.age===0,'Desktop/controller ray did not press physical button');
   tickButtonPresses(.6);
   const camera=world.scene.camera,rig=world.camera.holder.object3D,oldRig=rig.position.clone();
   const oldPosition=m.root.position.clone();rig.position.x+=2;world.scene.object3D.updateMatrixWorld(true);m.tick(.5);
   assert(m.root.position.x>oldPosition.x+1,'Manifest did not follow player');
   rig.position.copy(oldRig);world.scene.object3D.updateMatrixWorld(true);m.follow(1);
   const sceneIs=world.scene.is.bind(world.scene);world.scene.is=name=>name==='vr-mode' || sceneIs(name);
   const hand=world.camera.leftHand,other=world.camera.rightHand,oldHand=hand.object3D.position.clone();
   const gripPoint=row.mesh.getWorldPosition(new THREE.Vector3());hand.object3D.position.copy(hand.object3D.parent.worldToLocal(gripPoint));world.scene.object3D.updateMatrixWorld(true);
   hand.dispatchEvent(new Event('gripdown'));
   assert(m.heldBy===hand && m.root.parent===hand.object3D,'Grip event did not attach manifest');
   const held=m.root.getWorldPosition(new THREE.Vector3());hand.object3D.position.x+=.15;world.scene.object3D.updateMatrixWorld(true);
   assert(m.root.getWorldPosition(new THREE.Vector3()).distanceTo(held)>.1,'Held manifest did not move with controller');
   other.dispatchEvent(new Event('gripup'));assert(m.heldBy===hand,'Other hand stole release');
   hand.dispatchEvent(new Event('gripup'));assert(!m.heldBy && m.root.parent===world.scene.object3D,'Release did not restore following');
   hand.object3D.position.copy(oldHand);world.scene.is=sceneIs;
   await m.close();assert(!m.opened && !m.root.visible && !previewUpgrade && !gearDisplay,'Close leaked preview');
   await roomAction('use-ship');
   assert(storeVisit && !m.opened && !m.root.visible,'Shop must use physical displays');
   roomAction('store-return');
   const button=byId('upgrade-manifest-open');button.click();
   assert(button.classList.contains('ui-pressed'),'DOM button feedback absent');
   for(let i=0;i<750 && !chaseActive;i++)await new Promise(r=>setTimeout(r,20));
   assert(chaseActive && !m.opened,'Pirate Battle launcher '+JSON.stringify([battleOnly,shipyardOpen,yardRoom.active,m.opened,!!shownShip,byId('ship-status').textContent]));
   stopChaseNow();noLoop();
   assert(!m.opened && !shipyardOpen,'Launch did not leave manifest');await openShipyard();noLoop();
   assert(!m.opened && yardRoom.active,'Hub return reopened old UI');
   return {ship:true,shipItems:23,characterItems:10,scopeCategories:true,previewOnly:true,oneEconomy:true,noDoublePurchase:true,rayInput:true,buttonPress:true,follow:true,gripEvents:true,release:true,launch:true};
 }
 console.log(await ev('('+checkManifest.toString()+')()'));
 // Leave a clean visual of the real menu for review.
 await ev("(async()=>{await upgradeManifest.open('ship','living-hullflower');upgradeManifest.follow(1);})()");
 const shot=await send('Page.captureScreenshot',{format:'png'},s);
 if(process.env.PLANET_SCREENSHOT_DIR){fs.mkdirSync(process.env.PLANET_SCREENSHOT_DIR,{recursive:true});fs.writeFileSync(path.join(process.env.PLANET_SCREENSHOT_DIR,'upgrade-manifest.png'),Buffer.from(shot.result.data,'base64'));}
 await ev("(()=>{noLoop();pressUIButton(upgradeManifest.button('ship').mesh);tickButtonPresses(.16);})()");
 const pressed=await send('Page.captureScreenshot',{format:'png'},s);
 if(process.env.PLANET_SCREENSHOT_DIR)fs.writeFileSync(path.join(process.env.PLANET_SCREENSHOT_DIR,'upgrade-pressed.png'),Buffer.from(pressed.result.data,'base64'));
 await ev('tickButtonPresses(.7)');
 // Render the actual authored terminal, using A-Frame's existing renderer/camera.
 await ev(`(async()=>{
   await upgradeManifest.close();noLoop();world.scene.pause();world.scene.renderer.setAnimationLoop(null);
   const row=yardRoom.screens.find(r=>r.spec.command==='reroll-paint'),anchor=row.anchor;
   world.scene.object3D.updateMatrixWorld(true);
   const q=anchor.getWorldQuaternion(new THREE.Quaternion()),normal=new THREE.Vector3(0,0,1).applyQuaternion(q);
   const up=new THREE.Vector3(0,1,0).applyQuaternion(q),right=new THREE.Vector3(1,0,0).applyQuaternion(q);
   const center=anchor.getWorldPosition(new THREE.Vector3()).addScaledVector(up,-.055);
   const camera=world.scene.camera,position=center.clone().addScaledVector(normal,.88).addScaledVector(right,.16).addScaledVector(up,.18);
   camera.position.copy(camera.parent.worldToLocal(position));camera.up.copy(up);camera.lookAt(center);camera.updateMatrixWorld(true);
   world.scene.renderer.render(world.scene.object3D,camera);
 })()`);
 for(const state of ['idle','pressed']){
   if(state==='pressed')await ev("pressRoomButton(yardRoom.screens.find(r=>r.spec.command==='reroll-paint'));tickButtonPresses(.12);world.scene.object3D.updateMatrixWorld(true);world.scene.renderer.render(world.scene.object3D,world.scene.camera)");
   const shot=await send('Page.captureScreenshot',{format:'png'},s);
   if(process.env.PLANET_SCREENSHOT_DIR)fs.writeFileSync(path.join(process.env.PLANET_SCREENSHOT_DIR,'physical-button-'+state+'.png'),Buffer.from(shot.result.data,'base64'));
 }
 const saved=await ev('({coins:progress.totalCoins,upgrades:progress.equippedUpgrades,ground:progress.groundSlots})');
 await send('Page.reload',{ignoreCache:true},s);
 await wait("typeof upgradeManifest!=='undefined' && !!upgradeManifest && document.getElementById('startup').hidden");
 const reloaded=await ev('({coins:progress.totalCoins,upgrades:progress.equippedUpgrades,ground:progress.groundSlots})');
 if(JSON.stringify(saved)!==JSON.stringify(reloaded))throw Error('Purchases did not persist');
 console.log('Ownership persisted across reload');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>c.kill());
