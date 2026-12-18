// Hangar editor for owned items. The exchange handles purchases.
let upgradeManifest;
const buttonPresses = new Map();
const UI_PRESS_SECONDS = .7;
const UI_PRESS_RED = new THREE.Color('#ff4667');

function pressUIButton(mesh, followsParent = false) {
  if (!mesh?.material || Array.isArray(mesh.material)) return;
  let press = buttonPresses.get(mesh);
  if (!press) {
    const original = mesh.material;
    mesh.material = original.clone(); // Never tint a material shared by other buttons.
    press = {original, position:mesh.position.clone(), scale:mesh.scale.clone(), order:mesh.renderOrder, followsParent, age:0};
    // Flat manifest buttons have their own canvas faces. Physical terminal
    // buttons use pressRoomButton instead and keep normal 3D depth testing.
    mesh.material.depthTest = false; mesh.material.depthWrite = false;
    mesh.renderOrder = 100 + (mesh.userData.uiLabel ? 1 : 0);
    buttonPresses.set(mesh, press);
  }
  press.age = 0;
  mesh.traverse(child => {if(child!==mesh && child.userData.uiLabel)pressUIButton(child,true);});
}

function tickButtonPresses(dt) {
  tickRoomButtonPresses(dt);
  for (const [mesh, press] of buttonPresses) {
    press.age += dt;
    // Quick push, a readable held state, then a smooth spring back.
    const release = Math.max(0,Math.min(1,(press.age-.34)/(UI_PRESS_SECONDS-.34)));
    const amount = press.age < .08 ? press.age/.08 : 1-release*release*(3-2*release);
    mesh.position.copy(press.position);
    mesh.scale.copy(press.scale);
    if(!press.followsParent){
      mesh.position.z -= .028 * amount;
      mesh.position.y -= .004 * amount;
      mesh.scale.x *= 1-.045*amount;mesh.scale.y *= 1-.045*amount;
    }
    if(mesh.userData.paintPressed)mesh.userData.paintPressed(amount);
    else if(!mesh.userData.uiLabel){
      if(mesh.material.color)mesh.material.color.copy(press.original.color).lerp(UI_PRESS_RED,amount*.85);
      if(mesh.material.emissive)mesh.material.emissive.copy(press.original.emissive).lerp(UI_PRESS_RED,amount*.55);
    }
    if (press.age >= UI_PRESS_SECONDS) {
      mesh.position.copy(press.position);mesh.scale.copy(press.scale);mesh.renderOrder=press.order;
      mesh.material.dispose(); mesh.material = press.original;
      mesh.userData.paintPressed?.(0);
      buttonPresses.delete(mesh);
    }
  }
}

function visibleUIObject(object) {
  for (let node = object; node; node = node.parent) if (!node.visible) return false;
  return true;
}

const manifestCategories = {ground:'Player loadout', ship:'Ship customization'};

class UpgradeManifest {
  constructor() {
    this.category = 'ground'; this.index = 0; this.page = 0; this.rows = [];
    this.opened = false; this.busy = false; this.version = 0; this.notice = '';
    this.offset = new THREE.Vector3(0, -.06, -1.05);
    this.rotation = new THREE.Quaternion();
    this.root = new THREE.Group(); this.root.name = 'upgrade-manifest'; this.root.visible = false;
    world.scene.object3D.add(this.root);
    this.canvas = createGraphics(1280, 900); this.canvas.pixelDensity(1);
    this.texture = new THREE.CanvasTexture(this.canvas.canvas); this.texture.colorSpace = THREE.SRGBColorSpace;
    const material = new THREE.MeshBasicMaterial({map:this.texture, toneMapped:false});
    this.face = new THREE.Mesh(new THREE.PlaneGeometry(1.15, .8086), material);
    this.root.add(this.face);
    this.preview = new THREE.Group(); this.preview.position.set(.21, .075, .131); this.preview.scale.setScalar(.4);
    this.root.add(this.preview);
    this.preview.add(new THREE.HemisphereLight(0xe8fbff, 0x657494, 2));
    this.buttons = [];
    this.addButton('close', 'Close', 1135, 26, 110, 48, () => this.close());
    for (const [i, [key, label]] of Object.entries(manifestCategories).entries()) {
      this.addButton(key, label, 28 + i * 615, 108, 602, 57, () => this.selectCategory(key));
    }
    for (let i = 0; i < 5; i++) this.addButton('item'+i, '', 28, 195+i*102, 480, 88, () => this.selectItem(this.page*5+i));
    this.addButton('previous', '< Previous', 28, 725, 180, 50, () => this.turnPage(-1));
    this.addButton('next', 'Next >', 328, 725, 180, 50, () => this.turnPage(1));
    this.addButton('survey','Survey a planet',844,26,265,48,()=>{this.close();roomMode('survey',false);});
    this.addButton('action','Equip',530,720,715,62,()=>this.apply());
    this.addButton('handle', 'GRIP TO HOLD  /  RELEASE TO FOLLOW', 340, 831, 600, 42, () => {});
    this.launcher = createButton('Pirate Battle').id('upgrade-manifest-open').elt;
    byId('hangar-tools').insertBefore(this.launcher, byId('yard-controls'));
    this.launcher.onclick = pirateBattle;
    this.storeButton=createButton('Return to hangar').id('visit-outfitters').elt;
    this.storeButton.hidden=true;this.launcher.after(this.storeButton);
    this.storeButton.onclick=()=>storeVisit?exitOutfitters():visitOutfitters();
    window.addEventListener('keydown', event => {
      if (this.opened && event.key === 'Escape') {event.preventDefault(); this.close();}
    });
    this.render();
  }
  addButton(id, label, x, y, w, h, action) {
    const canvas = document.createElement('canvas'); canvas.width = Math.round(w*1.4); canvas.height = Math.round(h*1.4);
    const texture = new THREE.CanvasTexture(canvas); texture.colorSpace = THREE.SRGBColorSpace;
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w/1280*1.15, h/1280*1.15, .008),
      new THREE.MeshBasicMaterial({map:texture, color:0xffffff, toneMapped:false}));
    mesh.position.set((x+w/2-640)/1280*1.15, (450-y-h/2)/1280*1.15, .012);
    mesh.userData.uiButton = id; this.root.add(mesh);
    const row = {id,label,x,y,w,h,action,mesh,canvas,texture,enabled:true}; this.buttons.push(row);
    mesh.userData.paintPressed = amount => this.paintButton(row,amount);
    return row;
  }
  paintButton(button, amount = 0) {
    const c=button.canvas.getContext('2d'),w=button.canvas.width,h=button.canvas.height;
    c.clearRect(0,0,w,h);
    c.fillStyle=amount>.05?'#592134':button.selected?'#245b70':button.id==='action' && button.enabled?'#23584c':'#172e43';
    c.fillRect(0,0,w,h);
    c.save();
    c.strokeStyle=amount>.05?'#ff4667':button.selected?'#8ff4df':button.enabled?'#4a889f':'#324557';
    c.shadowColor='#ff4667';c.shadowBlur=amount*14;c.lineWidth=amount>.05?5:3;c.strokeRect(2,2,w-4,h-4);
    c.restore();
    // Only the background and neon edge change color; labels remain readable.
    c.fillStyle=button.enabled || amount>.05?'#ecfaff':'#778c9d';c.textAlign='center';c.textBaseline='middle';
    let size=Math.min(h*.40,34);c.font='600 '+size+'px sans-serif';
    size*=Math.min(1,(w-25)/Math.max(1,c.measureText(button.label).width));c.font='600 '+size+'px sans-serif';
    if(button.detail){
      c.textAlign='left';c.fillText(button.label,27,h*.36,w-54);
      c.font='600 26px sans-serif';c.fillStyle=button.selected?'#9affed':'#94c9db';
      c.fillText(button.detail,28,h*.72,w-56);
    }else c.fillText(button.label,w/2,h/2);
    button.texture.needsUpdate=true;
  }
  button(id) {return this.buttons.find(row => row.id === id);}
  async open(category='ground') {
    if(this.opened || !shipyardOpen || !yardRoom.active || yardRoom.launching || tourHome || storeVisit || yardBusy || buying)return;
    this.opened=this.root.visible=true;
    document.body.classList.remove('yard-menu');resetRoomWalk();roomMode('desk');
    this.offset.set(0,0,-1.05);this.rotation.identity();this.follow(1);
    await this.selectCategory(category);
  }
  clearPreview(){
    this.request?.abort();
    if(this.gear)removeWildlifeModel(this.gear);
    if(this.assembly)releaseAssembly(this.assembly);
    this.gear=this.assembly=null;
    this.preview.clear();
  }
  close(){
    if(!this.opened || this.busy)return;
    this.release();this.opened=this.root.visible=false;this.version++;
    this.clearPreview();resetRoomWalk();renderRoomPanels();
  }
  async selectCategory(category){
    if(this.busy)return;
    this.category=category;this.notice='';this.rows=[];this.index=this.page=0;
    this.clearPreview();this.loading=true;this.render();
    const token=++this.version;
    try{
      if(category==='ground'){
        await loadGear();
        if(token!==this.version)return;
        const ids=[...new Set([...Object.keys(progress.groundOwned),...Object.keys(progress.chest.groundOwned)])];
        this.rows=ids.filter(id=>progress.groundOwned[id]||progress.chest.groundOwned[id])
          .map(id=>({kind:'ground',id,name:slotName({id,gear:true})}));
      }else{
        const modules=Object.values(progress.ownedUpgrades).flatMap(group=>Object.values(group.designs||{}));
        this.rows=[{kind:'fleet',name:'Modular starter',id:''},
          ...fleetList.filter(s=>progress.blueprintShips?.[s.id]).map(item=>({kind:'fleet',name:item.displayName,id:item.id,item})),
          ...modules.sort((a,b)=>a.path.localeCompare(b.path)||b.tier-a.tier).map(item=>({
            kind:'part',id:item.partId,item,name:partsById.get(item.partId)?.displayName||
              (item.path==='hullflower'?(item.tier===1?'Living Hullflower':'Flourishing Hullflower'):item.partId)
          }))];
      }
      const initial=category==='ship'?activeFleetShip()?.id||'':progress.groundSlots.right;
      this.loading=false;
      if(this.rows.length)await this.selectItem(Math.max(0,this.rows.findIndex(r=>r.id===initial)));
      else this.render();
    }catch(error){if(token===this.version){this.loading=false;this.notice=error.message;this.render();}}
  }
  selected(){return this.rows[this.index];}
  location(row){
    if(progress.chest.groundOwned[row.id])return 'Chest';
    const i=packSlots(progress).findIndex(slot=>slot?.id===row.id);
    return i<0?'Unavailable':i<10?'Hotbar '+((i+1)%10):'Pack '+(i+1);
  }
  equipped(row){
    if(row.kind==='fleet')return row.id===(activeFleetShip()?.id||'');
    if(row.kind==='part')return progress.equippedUpgrades[row.item.path]?.partId===row.id;
    return Object.values(progress.groundSlots).includes(row.id);
  }
  fitsDraft(item){
    const {hull,cabin}=designParts(),part=partsById.get(item.partId);
    return item.path==='hullflower'||!!part&&fits(part,hull.id,cabin.id);
  }
  async selectItem(index){
    if(this.busy||!this.rows[index])return;
    const token=++this.version,row=this.rows[index];
    this.clearPreview();this.index=index;this.page=Math.floor(index/5);
    this.loading=true;this.notice='';this.render();
    this.request=new AbortController();
    const signal=this.request.signal;
    try{
      let model;
      if(row.kind==='ground'){
        const data=gearData.items.find(g=>g.id===row.id)||
          {id:row.id,glb:new URL(fieldArt.pickaxe.url,document.baseURI).href};
        const gear=await gearModel(data);
        if(signal.aborted){removeWildlifeModel(gear);return;}
        this.gear=gear;model=gear.scene;
      }else{
        const equipment={...progress.equippedUpgrades};
        if(row.kind==='part' && this.fitsDraft(row.item))equipment[row.item.path]=row.item;
        model=row.kind==='fleet'&&row.id?(await authoredModel(fleetBase,row.item.glb,signal)).scene:
          await assembleShip(draft,equipment,signal);
        if(signal.aborted){releaseAssembly(model);return;}
        this.assembly=model;
      }
      const holder=new THREE.Group();holder.add(model);
      holder.rotation.set(row.kind==='ground' ? .12 : .36,-.55,0);
      const box=new THREE.Box3().setFromObject(holder),size=box.getSize(new THREE.Vector3());
      holder.position.sub(box.getCenter(new THREE.Vector3()));
      this.preview.scale.setScalar(Math.min(.42/Math.max(.001,size.x),.16/Math.max(.001,size.y),.236/Math.max(.001,size.z)));
      this.preview.add(holder);
    }catch(error){if(token===this.version)this.notice='Preview unavailable. '+error.message;}
    finally{if(token===this.version){this.loading=false;this.render();}}
  }
  turnPage(step){return this.selectItem((this.page+step)*5);}
  offer(row=this.selected()){
    if(!row)return {lines:['Find equipment in the shop.'],label:'No items',enabled:false};
    const worn=this.equipped(row);
    if(row.kind==='ground'){
      const stored=progress.chest.groundOwned[row.id],left=gearRecipeSide(row.id)==='left';
      const ability=groundRecipes[row.id]?.ability||'Mine mineral deposits on foot';
      return {label:stored?'Retrieve and equip':worn?'Unequip':left?'Equip shield':'Equip on hotbar',enabled:true,
        lines:[this.location(row)+'   /   '+(left?'Left hand':'Right hand')+'   /   '+(worn?'Equipped':'Owned'),ability,
          stored?'Requires one free pack slot.':'Slots 1–10 are the hotbar. Press I in the hub to move items.']};
    }
    const changed=JSON.stringify(draft)!==JSON.stringify(savedStarter);
    if(row.kind==='fleet'&&!row.id&&worn&&changed)return {
      label:'Save ship design',enabled:!!shownShip,lines:[draft.name,'Save this hull and paint for your next flight.']};
    if(row.kind==='fleet')return {label:worn?'Active ship':'Use this ship',enabled:!worn,
      lines:[row.item?.identity||'Mount one owned part per system.',row.id?'Fixed hull. Use the modular starter to fit parts.':'Choose a part in the list to preview it on this ship.']};
    const item=row.item,compatible=this.fitsDraft(item);
    const lines=[pathLabels[item.path]+'   /   Tier '+item.tier+'   /   '+(worn?'Installed on starter':'Owned'),craftRecipe(item.path,item.tier).effect];
    if(activeFleetShip())return {label:'Switch to modular starter',enabled:true,lines:[...lines,'Fleet ships use fixed equipment.']};
    if(!compatible&&!worn)return {label:'Incompatible',enabled:false,lines:[...lines,'Requires a different hull or cockpit.']};
    const current=progress.equippedUpgrades[item.path];
    lines.push(worn?'Removing keeps this part in your collection.':current?'Replaces '+(this.rows.find(r=>r.id===current.partId)?.name||pathLabels[item.path]):'Slot available');
    return {label:(changed?'Save design + ':'')+(worn?'Remove part':'Install part'),enabled:true,lines};
  }
  async apply(){
    const row=this.selected();
    if(this.busy||this.loading||!this.offer().enabled)return;
    this.busy=true;this.render();
    let result,note;
    try{
      if(row.kind==='ground'){
        result=await changeProgress(s=>{
          const stack={gear:true,id:row.id,n:1};
          if(s.chest.groundOwned[row.id]&&!moveCargo(s,stack,true))return false;
          if(!s.groundOwned[row.id])return false;
          const side=gearRecipeSide(row.id);
          if(side==='left' && s.groundSlots.left!==row.id){
            s.groundSlots.left=row.id;return true;
          }
          return useCargo(s,stack);
        });
        note=result?row.name+' • '+this.location(row):'Pack full. Deposit a stack in the hub chest first.';
      }else if(row.kind==='fleet'&&!row.id&&!activeFleetShip()){
        saveStarter();note='Ship design saved.';
      }else if(row.kind==='fleet'||activeFleetShip()){
        result=await selectFleetShip(row.kind==='fleet'?row.id:'');
        note=result?'Active ship saved.':'Ship unavailable.';
      }else{
        result=await changeProgress(s=>{
          const item=row.item,owned=s.ownedUpgrades[item.path+'/'+item.tier]?.designs?.[row.id];
          if(!owned||s.selectedFleetShip)return false;
          if(s.equippedUpgrades[item.path]?.partId===row.id)delete s.equippedUpgrades[item.path];
          else if(this.fitsDraft(owned))craftEquipment(s,owned);
          else return false;
          return true;
        });
        if(result){saveStarter();previewUpgrade=null;await showDraft();}
        note=result?row.name+(this.equipped(row)?' installed.':' removed.'):'Could not change this part.';
      }
      shopControls();renderRoomPanels();
    }catch(error){note=error.message;}
    finally{this.busy=false;this.notice=note;this.render();}
  }
  follow(amount) {
    if (this.heldBy) return;
    const camera = world.scene.camera, q = camera.getWorldQuaternion(new THREE.Quaternion());
    if(!world.scene.is('vr-mode')){
      // Fit the panel inside the viewport even at narrow aspect ratios.
      const halfHeight=Math.tan(THREE.MathUtils.degToRad(camera.fov/2));
      this.offset.set(0,0,-.49);
      this.root.scale.setScalar(.49*halfHeight*Math.min(1.86,1.51*camera.aspect));
    }else {
      if(this.root.scale.x!==1)this.offset.set(0,0,-1.05);
      this.root.scale.setScalar(1);
    }
    const point = camera.getWorldPosition(new THREE.Vector3()).add(this.offset.clone().applyQuaternion(q));
    this.root.position.lerp(point, amount); this.root.quaternion.slerp(q.multiply(this.rotation), amount);
    this.root.updateMatrixWorld(true);
  }
  grab(hand) {
    if (!this.opened || this.heldBy || !world.scene.is('vr-mode')) return false;
    const handle = this.button('handle').mesh, ray = hand.components.raycaster?.raycaster;
    const point = this.root.worldToLocal(hand.object3D.getWorldPosition(new THREE.Vector3()));
    const near = Math.abs(point.z)<.16 && Math.abs(point.x)<.4 && Math.abs(point.y+.36)<.14;
    if (!near && !ray?.intersectObject(handle,false).some(hit => hit.distance<2)) return false;
    hand.object3D.attach(this.root); this.heldBy = hand; return true;
  }
  release(hand) {
    if (!this.heldBy || (hand && hand !== this.heldBy)) return;
    world.scene.object3D.attach(this.root); this.heldBy = null;
    const camera = world.scene.camera, q = camera.getWorldQuaternion(new THREE.Quaternion());
    this.offset.copy(this.root.position).sub(camera.getWorldPosition(new THREE.Vector3())).applyQuaternion(q.clone().invert());
    const length = this.offset.length(); if (length>1.6 || length<.45) this.offset.setLength(Math.max(.45,Math.min(1.6,length)));
    this.rotation.copy(q.invert()).multiply(this.root.quaternion);
  }
  hit(ray) {
    if (!this.opened) return null;
    this.root.updateMatrixWorld(true);
    return ray.intersectObjects([this.face,...this.buttons.filter(row=>row.mesh.visible).map(row=>row.mesh)],false)[0] || null;
  }
  press(ray) {
    const hit = this.hit(ray); if (!hit) return false;
    const row = this.buttons.find(row=>row.mesh===hit.object);
    if (row?.enabled) {pressUIButton(row.mesh); playUIClick(); Promise.resolve(row.action()).catch(error=>{this.notice=error.message;this.render();});}
    return true; // A blocked button or panel background must not click the room behind it.
  }
  tick(dt) {
    this.launcher.disabled = this.opened || !yardRoom.active || !!tourHome || yardRoom.launching;
    this.launcher.hidden = world.scene.is('vr-mode') || !!storeVisit;
    this.storeButton.hidden=!storeVisit || world.scene.is('vr-mode');
    this.storeButton.disabled=this.launcher.disabled || yardBusy || !!storeVisit?.busy;
    if (!this.opened) return;
    if (!shipyardOpen || !yardRoom.active || yardRoom.launching || tourHome) {this.close(); return;}
    this.follow(1-Math.exp(-dt*10));
  }
  render(){
    const c=this.canvas.drawingContext,ground=this.category==='ground',row=this.selected(),offer=this.offer();
    const text=(s,x,y,size=24,color='#ecfaff',width=660)=>{
      c.fillStyle=color;c.font='600 '+size+'px sans-serif';c.textAlign='left';c.fillText(s,x,y,width);
    };
    const bg=c.createLinearGradient(0,0,1280,900);
    bg.addColorStop(0,'#122d46');bg.addColorStop(1,'#060f21');
    c.fillStyle=bg;c.fillRect(0,0,1280,900);
    c.strokeStyle='#52bfc9';c.lineWidth=3;c.strokeRect(2,2,1276,896);
    text('HANGAR   /   LOADOUT EDITOR',30,48,29,'#82f3e1');
    text(ground?packSlots(progress).filter(Boolean).length+' / 64 slots   •   '+this.rows.length+' owned items':
      'Flying   /   '+(activeFleetShip()?.displayName||draft?.name||'Modular starter'),30,84,22,'#ffd481');
    const field=c.createRadialGradient(890,355,8,890,355,370);
    field.addColorStop(0,'#235372');field.addColorStop(1,'#0b1c32');
    c.fillStyle=field;c.fillRect(530,194,715,510);
    c.strokeStyle='#356780';c.lineWidth=1;
    for(let i=0;i<3;i++){c.beginPath();c.ellipse(887,440,115+i*68,20+i*9,0,0,Math.PI*2);c.stroke();}
    c.fillStyle='#0e2338';c.fillRect(530,489,715,215);
    text(this.loading?'Loading preview…':row?.name||'Empty loadout',553,236,28);
    let y=533;
    for(const line of offer.lines){
      let current='';
      for(const word of line.split(' ')){
        if(c.measureText(current+word).width>648){text(current,553,y,22,'#bad6e6');current='';y+=29;}
        current+=word+' ';
      }
      text(current,553,y,22,y===533?'#7ff4db':'#c6dce7');y+=34;
    }
    text(this.notice||'Changes save automatically.',30,815,21,'#ffd481',1210);
    text((this.page+1)+' / '+Math.max(1,Math.ceil(this.rows.length/5)),231,757,22);
    const held=world.scene.is('vr-mode');
    const hand=side=>progress.groundSlots[side]?slotName({id:progress.groundSlots[side],gear:true}):'Empty';
    if(!held)text(ground?'Right   /   '+hand('right')+'       Left   /   '+hand('left'):'Preview a part, then install it to save your choice.',30,866,22,'#8fb7ce',1190);
    for(const b of this.buttons){
      b.mesh.visible=true;b.enabled=!this.busy&&!this.loading;b.selected=b.id===this.category;
      if(b.id==='close')b.enabled=!this.busy;
      if(b.id==='handle')b.mesh.visible=held;
      if(b.id.startsWith('item')){
        const i=this.page*5+Number(b.id.slice(4)),entry=this.rows[i];
        b.mesh.visible=!!entry;b.selected=i===this.index;
        if(entry){
          b.label=entry.name;
          b.detail=entry.kind==='ground'?this.location(entry):entry.kind==='fleet'?'Ship':pathLabels[entry.item.path]+'   /   T'+entry.item.tier;
          if(this.equipped(entry))b.detail+='   •   '+(ground?'Equipped':entry.kind==='fleet'?'Active':'Installed');
        }
      }
      if(b.id==='previous')b.enabled&&=this.page>0;
      if(b.id==='next')b.enabled&&=(this.page+1)*5<this.rows.length;
      if(b.id==='action'){b.label=this.busy?'Saving…':this.loading?'Loading…':offer.label;b.enabled&&=offer.enabled;}
      this.paintButton(b,buttonPresses.has(b.mesh)?1:0);
    }
    this.texture.needsUpdate=true;
  }
}
