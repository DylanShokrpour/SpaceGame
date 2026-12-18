// One shop presentation. Existing recipe functions and changeProgress own the economy.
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

const manifestCategories = {fleet:'Active ship', ship:'Ship upgrades', ground:'Character gear'};

class UpgradeManifest {
  constructor() {
    this.category = 'ship'; this.index = 0; this.page = 0; this.rows = [];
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
    this.preview = new THREE.Group(); this.preview.position.set(.285, .125, .045); this.preview.scale.setScalar(.4);
    this.root.add(this.preview);
    this.preview.add(new THREE.HemisphereLight(0xe8fbff, 0x657494, 2));
    this.buttons = [];
    this.addButton('close', 'Close', 1135, 26, 110, 48, () => this.close());
    for (const [i, [key, label]] of Object.entries(manifestCategories).entries()) {
      this.addButton(key, label, 28 + i * 408, 108, 400, 57, () => this.selectCategory(key));
    }
    for (let i = 0; i < 5; i++) this.addButton('item'+i, '', 28, 195+i*102, 480, 88, () => this.selectItem(this.page*5+i));
    this.addButton('previous', '< Previous', 28, 725, 180, 50, () => this.turnPage(-1));
    this.addButton('next', 'Next >', 328, 725, 180, 50, () => this.turnPage(1));
    this.addButton('variant-prev', '< Variant', 550, 388, 185, 48, () => this.changeVariant(-1));
    this.addButton('variant-next', 'Variant >', 1030, 388, 185, 48, () => this.changeVariant(1));
    this.addButton('motion', 'Play animation', 776, 388, 212, 48, () => {playPlanetaryMotion(); this.render();});
    this.addButton('action', 'Select an item', 550, 720, 665, 62, () => this.purchase());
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
    c.fillText(button.label,w/2,h/2);button.texture.needsUpdate=true;
  }
  button(id) {return this.buttons.find(row => row.id === id);}
  async open(category = this.category, path) {
    if (!shipyardOpen || !yardRoom.active || yardRoom.launching || tourHome || yardBusy || buying) return;
    this.opened = true; this.root.visible = true; this.notice = '';
    document.body.classList.remove('yard-menu'); roomMode('desk');
    this.offset.set(0, -.06, -1.05); this.rotation.identity(); this.follow(1);
    await this.selectCategory(category, path);
  }
  async close() {
    if (!this.opened || this.busy) return;
    this.release(); this.opened = false; this.root.visible = false; this.version++;
    this.preview.clear(); clearGearDisplay();
    // Discard inspection only; installed equipment is already stored by the normal shop.
    if (previewUpgrade && !buying) {previewUpgrade = null; await showDraft();}
  }
  async selectCategory(category, path) {
    if (this.busy) return;
    this.category = category; this.page = 0; this.index = 0; this.notice = '';
    const token = ++this.version;
    this.loading = true; this.rows = []; this.render();
    try {
      if (category === 'fleet') {
        this.rows = [{id:'',name:'Modular starter',kind:'fleet'},
          ...fleetList.map(ship => ({id:ship.id,name:ship.displayName,kind:'fleet',item:ship}))];
        this.index = this.rows.findIndex(row => row.id === (activeFleetShip()?.id || ''));
      } else {
        const {art} = await readPlanetaryLibrary(); if (token !== this.version) return;
        // Location supplies an item's theme; scope decides who equips it.
        // Keep the existing asset index so previews and recipes use the same records.
        const themed = art.equipment.map((item, i) => ({id:item.id,name:item.displayName,kind:'world',item,sourceIndex:i,
          path:item.id.endsWith('hullflower')?'hullflower':null,tier:item.id==='flourishing-hullflower'?2:1}));
        if (category === 'ship') {
          const modular = Object.keys(craftPaths).filter(key => key !== 'hullflower').map(key => ({id:key,name:pathLabels[key],kind:'ship',path:key}));
          this.rows = [...modular, ...themed.filter(row => row.item.scope === 'ship')];
        } else if (category === 'ground') {
          const data = await loadGear(); if (token !== this.version) return;
          const ground = data.items.map((item, i) => ({id:item.id,name:item.name,kind:'ground',item,sourceIndex:i}));
          this.rows = [...ground, ...themed.filter(row => row.item.scope === 'onFoot')];
        }
      }
      if (path) this.index = Math.max(0, this.rows.findIndex(row => row.path === path || row.id === path));
      this.page = Math.floor(this.index/5); this.loading = false;
      await this.selectItem(this.index);
    } catch (error) {this.loading = false; this.notice = error.message; this.render();}
  }
  selected() {return this.rows[this.index];}
  async selectItem(index) {
    if (this.busy || !this.rows[index]) return;
    this.index = index; this.page = Math.floor(index/5); this.notice = ''; this.loading = true;
    const token = ++this.version, row = this.selected();
    this.preview.clear(); clearGearDisplay();
    // Lighting belongs to the preview holder, and is restored after clearing old art.
    this.preview.add(new THREE.HemisphereLight(0xe8fbff, 0x657494, 2));
    this.render();
    try {
      if (row.path && !activeFleetShip()) {
        byId('upgrade-path').value = row.path; listVariants();
        if (row.path === 'hullflower') byId('upgrade-variant').value = 'hullflower-'+row.tier;
        await selectUpgrade();
        if (token !== this.version || !this.opened) return;
      } else if (previewUpgrade) {
        previewUpgrade = null; await showDraft();
        if (token !== this.version || !this.opened) return;
      }
      if (row.kind === 'ground') {gearIndex = row.sourceIndex; await browseGround();}
      else if (row.kind === 'world') {planetaryIndex = row.sourceIndex; await browsePlanetary();}
      else if (row.kind === 'ship') this.previewShipPart();
      if (token !== this.version || !this.opened) return;
      if (gearDisplay) {
        // Same preview object and lifetime as before; only its display location changes.
        gearDisplay.wrapper.position.set(0, -.05, 0); this.preview.add(gearDisplay.wrapper);
      }
      this.fitPreview();
    } catch (error) {if (token === this.version) this.notice = 'Preview unavailable: '+error.message;}
    finally {if (token === this.version) {this.loading = false; this.render();}}
  }
  previewShipPart() {
    const id = previewUpgrade?.partId; let source;
    shownShip?.traverse(node => {if (node.userData.moduleId === id) source = node;});
    if (!source) return;
    const model = source.clone(true); model.position.set(0,0,0); model.quaternion.identity();
    const box = new THREE.Box3().setFromObject(model), size = box.getSize(new THREE.Vector3());
    model.position.sub(box.getCenter(new THREE.Vector3()));
    const holder = new THREE.Group(); holder.add(model); holder.scale.setScalar(.7/Math.max(size.x,size.y,size.z,.001));
    this.preview.add(holder);
  }
  fitPreview() {
    // Keep tall weapons and entire reference ships inside the same preview window.
    this.preview.scale.setScalar(1);this.root.updateMatrixWorld(true);
    const box = new THREE.Box3(), inverse = this.preview.matrixWorld.clone().invert();
    this.preview.traverseVisible(node => {
      if (!node.isMesh) return;
      node.geometry.computeBoundingBox();
      box.union(node.geometry.boundingBox.clone().applyMatrix4(new THREE.Matrix4().multiplyMatrices(inverse,node.matrixWorld)));
    });
    if (box.isEmpty()) return;
    const size = box.getSize(new THREE.Vector3());
    this.preview.scale.setScalar(Math.min(.4,.43/Math.max(size.x,.001),.10/Math.max(size.y,.001),.18/Math.max(size.z,.001)));
  }
  async changeVariant(step) {
    if (this.loading || this.busy || this.selected()?.kind !== 'ship' || activeFleetShip()) return;
    const select = byId('upgrade-variant'); if (!select.length) return;
    select.selectedIndex = (select.selectedIndex+step+select.length)%select.length;
    const token = ++this.version;
    this.loading = true; this.preview.clear(); this.render();
    try {
      await selectUpgrade();
      if (token !== this.version || !this.opened) return;
      this.preview.add(new THREE.HemisphereLight(0xe8fbff,0x657494,2)); this.previewShipPart(); this.fitPreview();
    } finally {if(token === this.version) {this.loading = false; this.render();}}
  }
  turnPage(step) {
    if (this.busy || this.loading) return;
    this.page = Math.max(0, Math.min(Math.ceil(this.rows.length/5)-1, this.page+step));
    this.selectItem(this.page*5);
  }
  offer(row = this.selected()) {
    if (!row) return {label:'Select an item',lines:[],enabled:false};
    if (row.kind === 'fleet') {
      const detail = row.item?.identity || 'Fits modular ship upgrades.';
      if (row.id === (activeFleetShip()?.id || '')) {
        return {label:'Active ship',lines:[detail,'Ready for your next flight.'],enabled:false};
      }
      if (row.id && !progress.blueprintShips?.[row.id]) {
        const requirement = row.id === 'celestial-sovereign'
          ? 'Recover five ships, then clear a fortress.'
          : 'Recover this ship’s blueprint from a faction vault.';
        return {label:'Blueprint required',lines:[detail,requirement],enabled:false};
      }
      return {label:'Make active',lines:[detail,'Select this ship for your next flight.'],enabled:true};
    }
    if (row.path) {
      const candidate = previewUpgrade;
      if (activeFleetShip()) return {label:'Modular starter required',lines:['These modules fit the modular starter ship.','Choose Modular starter under Active ship to install ship upgrades.'],enabled:false};
      const note = byId('upgrade-note').textContent;
      return {label:byId('buy-upgrade').textContent,lines:[...(row.kind==='ship'?[byId('upgrade-variant').selectedOptions[0]?.textContent || '']:[]),...note.split('\n')],
        enabled:!!candidate && !byId('buy-upgrade').disabled};
    }
    if (row.kind === 'ground') {
      const item = row.item, recipe = gearRecipe(item), owned = progress.groundOwned?.[item.id];
      if(progress.chest?.groundOwned[item.id])return {label:'In storage',lines:['Retrieve this item from the hub chest.'],enabled:false};
      if(!owned && !gearFits(progress,recipe))
        return {label:'Inventory full',lines:['Store a stack in the hub chest first.'],enabled:false};
      const equipped = progress.groundSlots?.[gearSlot(item)] === item.id;
      const balance = progress.materials[recipe.resource] || 0;
      return {label:equipped?'Equipped':owned?'Equip':'Craft and equip',
        lines:[groundRecipes[item.id].ability,owned?'Owned':FREE_LOADOUT?'Free to equip':recipe.price+' coins  +  '+item.crafting.resourceName+' '+balance+'/'+recipe.count,
          owned?'':resourceTypes[recipe.resource]?.[1] || '',equipped?'Ready for ground exploration':''],
        enabled:!equipped && !!gearDisplay?.item && (owned || FREE_LOADOUT || (progress.totalCoins>=recipe.price && balance>=recipe.count))};
    }
    return {label:'Preview only',lines:[(row.item.worlds || []).join(' / '),
      'Artwork and animation preview.','Crafting and gameplay are not available yet.'],enabled:false};
  }
  async purchase() {
    if (!this.opened || this.loading || this.busy || !this.offer().enabled) return;
    const row = this.selected(); this.busy = true; this.render();
    try {
      if (row.path) {await buyUpgrade(); this.notice = byId('ship-status').textContent;}
      else if (row.kind === 'ground') {await craftGround(); this.notice = gearNotice;}
      else if (row.kind === 'fleet') {
        const selected = await selectFleetShip(row.id);
        if (!selected) this.notice = 'Ship selection unavailable.';
      }
    } catch (error) {this.notice = error.message;}
    finally {
      this.busy = false;
      if (this.opened) {const notice = this.notice; await this.selectItem(this.index); this.notice = notice; this.render();}
    }
  }
  follow(amount) {
    if (this.heldBy) return;
    const camera = world.scene.camera, q = camera.getWorldQuaternion(new THREE.Quaternion());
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
    this.launcher.disabled = !yardRoom.active || !!tourHome || yardRoom.launching;
    this.launcher.hidden = world.scene.is('vr-mode') || !!storeVisit;
    this.storeButton.hidden=!storeVisit || world.scene.is('vr-mode');
    this.storeButton.disabled=this.launcher.disabled || yardBusy || !!storeVisit?.busy;
    if (!this.opened) return;
    if (!shipyardOpen || !yardRoom.active || yardRoom.launching || tourHome) {this.close(); return;}
    this.follow(1-Math.exp(-dt*10));
    const key = [progress.totalCoins,JSON.stringify(progress.materials),JSON.stringify(progress.equippedUpgrades),JSON.stringify(progress.groundSlots),buying,gearNotice].join('|');
    if (key!==this.key) {this.key=key;if(!this.loading && !buying)shopControls();this.render();}
  }
  render() {
    const ctx=this.canvas.drawingContext;
    ctx.fillStyle='#091827'; ctx.fillRect(0,0,1280,900);
    ctx.strokeStyle='#61cfce'; ctx.lineWidth=3; ctx.strokeRect(3,3,1274,894);
    ctx.fillStyle='#112b40';ctx.fillRect(530,183,715,510);
    const text=(s,x,y,size=24,color='#e6f7ff')=>{ctx.fillStyle=color;ctx.font='600 '+size+'px sans-serif';ctx.textAlign='left';ctx.fillText(s,x,y);};
    text('SHIP & GEAR',28,53,32);text(progress.totalCoins+' coins',28,87,21,'#f6d288');
    const row=this.selected(),offer=this.offer(row);
    text(this.loading?'Loading item…':row?.name || 'Choose a category',550,220,27);
    text(this.selected()?.kind==='world'?(row.item.worlds || []).join(' / '):'',550,252,20,'#91c5cf');
    let y=row?.kind==='fleet'?275:477;
    for(const line of offer.lines.filter(Boolean)) {
      const words=line.split(' '); let current='';
      ctx.font='500 23px sans-serif';
      for(const word of words){
        if(ctx.measureText(current+word).width>650){text(current,550,y,23,'#c0d8e5');y+=29;current='';}
        current+=word+' ';
      }
      if(current){text(current,550,y,23,'#c0d8e5');y+=29;}
      if(y>674)break;
    }
    text((this.notice || (this.heldBy?'Release grip to keep following.':'Desktop: click controls. VR: point + trigger; grip the bottom handle.')).slice(0,103),28,810,19,'#9bc5d4');
    text((this.page+1)+' / '+Math.max(1,Math.ceil(this.rows.length/5)),233,757,22);
    for(const button of this.buttons) {
      button.mesh.visible=true;button.enabled=true;
      if(button.id==='close')button.enabled=!this.busy;
      let selected=button.id===this.category;
      if(button.id.startsWith('item')) {
        const i=this.page*5+Number(button.id.slice(4)),entry=this.rows[i];
        button.mesh.visible=!!entry;button.label=entry?.name || '';selected=i===this.index;
        button.enabled=!this.loading && !this.busy;
      }
      if(button.id==='previous')button.enabled=this.page>0 && !this.loading && !this.busy;
      if(button.id==='next')button.enabled=(this.page+1)*5<this.rows.length && !this.loading && !this.busy;
      if(button.id.startsWith('variant-')){button.mesh.visible=row?.kind==='ship';button.enabled=!this.loading && !this.busy && !activeFleetShip();}
      if(button.id==='motion'){button.mesh.visible=row?.kind==='world';button.enabled=!!gearDisplay?.planetary && !this.loading && !this.busy;}
      if(button.id==='action'){button.label=this.busy?'Saving…':this.loading?'Loading…':offer.label;button.enabled=offer.enabled && !this.loading && !this.busy;}
      if(Object.hasOwn(manifestCategories,button.id))button.enabled=!this.busy && !this.loading;
      button.selected=selected;
      this.paintButton(button,buttonPresses.has(button.mesh)?1:0);
    }
    this.texture.needsUpdate=true;
  }
}
