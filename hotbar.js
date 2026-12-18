// Positions reference stacks derived from the existing recipe and equipment balances.
function packSlots(save){
  const seen={},rows=new Map();
  for(const row of cargoRows(save)){
    const id=row.id;
    seen[id]=(seen[id]||0)+1;
    row.key=id+'#'+seen[id];rows.set(row.key,row);
  }
  const slots=Array.from({length:cargoLimits.slots},(_,i)=>{
    const key=save.slotOrder?.[i],row=rows.get(key);
    rows.delete(key);return row||null;
  });
  for(const row of rows.values()){
    const i=slots.indexOf(null);if(i>=0)slots[i]=row;
  }
  return slots;
}
function syncPack(s){
  const slots=packSlots(s);
  s.slotOrder=slots.map(r=>r?.key||null);
  if(!Number.isInteger(s.activeSlot))s.activeSlot=Math.max(0,slots.findIndex(r=>r?.id===s.groundSlots.right));
}
function selectPack(s,i){
  if(i<0||i>=cargoLimits.slots)return false;
  const row=packSlots(s)[i];
  if(i>=10){
    syncPack(s);
    let dest=s.slotOrder.slice(0,10).indexOf(null);
    if(dest<0)dest=s.activeSlot%10;
    [s.slotOrder[dest],s.slotOrder[i]]=[s.slotOrder[i],s.slotOrder[dest]];
    i=dest;
  }
  s.activeSlot=i;
  if(!row?.gear){delete s.groundSlots.right;return true;}
  const side=gearRecipeSide(row.id);
  s.groundSlots[side]=row.id;
  if(side==='left')delete s.groundSlots.right;
  return true;
}
function swapPack(s,a,b){
  if(a<0||b<0||a>=cargoLimits.slots||b>=cargoLimits.slots)return false;
  syncPack(s);
  const order=s.slotOrder;
  [order[a],order[b]]=[order[b],order[a]];
  if(s.activeSlot===a||s.activeSlot===b)selectPack(s,s.activeSlot);
  return true;
}
function selectQuick(i){return changeProgress(s=>selectPack(s,i));}
function packActive(){return gameReady&&!upgradeManifest?.opened&&!gamePaused&&!warp&&!document.querySelector('dialog[open]') &&
  (shipyardOpen?yardRoom?.active&&!storeVisit&&!yardRoom.launching&&!tourHome&&!document.body.classList.contains('yard-menu'):survey?.mode==='walk');}
let belt,vrBelt,beltKey='',wheelTime=0;
function stepQuick(step){
  if(packActive())return changeProgress(s=>selectPack(s,((s.activeSlot<10?s.activeSlot:0)+step+10)%10));
}
function slotIcon(row){
  const category=gearData?.items.find(i=>i.id===row.id)?.category;
  return row.id==='pickaxe'?'⛏':category==='shield'?'🛡':category==='sword'?'⚔':row.gear?'🔫':row.id.startsWith('ore')?'◆':
    ({livingVine:'🌿',emberCore:'🔥',reefPearl:'🦪',lumenSpore:'🍄',starSap:'★',rainNectar:'💧',stormglass:'ϟ',ancientMineral:'⬢',petalResin:'🌸',tidalGlass:'🌊'})[row.id]||'✦';
}
function slotName(row){
  if(!row)return 'Empty';
  if(row.id==='pickaxe')return 'Pulsebore pickaxe';
  return resourceTypes[row.id]?.[0]||gearData?.items.find(i=>i.id===row.id)?.name||row.id;
}
const equipmentIcons=new Map();
function equipmentIcon(id){
  if(equipmentIcons.has(id))return equipmentIcons.get(id);
  const item=gearData?.items.find(i=>i.id===id);
  if(!item)return null;
  const canvas=document.createElement('canvas');canvas.width=canvas.height=80;
  const c=canvas.getContext('2d');c.scale(2,2);
  const colors=['#ff8748','#7dff99','#91adff','#61facc','#cc89ff','#68bbfd','#50e5ed','#ff9acb'];
  const tint=colors[gearData.items.indexOf(item)]||'#80ffff';
  function shape(d,fill){c.fillStyle=fill;c.fill(new Path2D(d));}
  if(item.category==='sword'){
    shape('M4 34L29 9 37 3 34 13 9 37Z','#ebfaff');
    shape('M11 27L37 3 31 15 15 30Z',tint);
    shape('M4 20L20 36 24 33 8 16Z','#ffcf7f');
  }else if(item.category==='shield'){
    shape('M20 2L36 8 34 25 20 38 6 25 4 8Z','#fff1cd');
    shape('M20 6L32 11 30 23 20 33 10 23 8 11Z',tint);
    shape('M20 10L25 19 20 27 15 19Z','#143f64');
  }else{
    c.translate(20,20);c.rotate(-.52);c.translate(-20,-20);
    shape('M2 14H12V10H27V14H39V20H24L21 24H14L12 32H6L8 22H2Z','#def6ff');
    shape('M4 15H27V21H4ZM15 8H24V11H15ZM33 13H37V21H33Z',tint);
    shape('M9 16H20V19H9ZM15 21H21L18 26H15Z','#0a2644');
  }
  equipmentIcons.set(id,canvas);return canvas;
}
function slotButton(row,i,active){
  const b=document.createElement('button');
  b.className='pack-cell'+(active?' chosen':'');b.type='button';
  b.title=slotName(row);b.setAttribute('aria-label','Slot '+(i+1)+' '+b.title);
  if(i<10){const n=document.createElement('small');n.textContent=(i+1)%10;b.append(n);}
  if(row){
    const icon=document.createElement('span');icon.textContent=slotIcon(row);
    const art=row.gear&&equipmentIcon(row.id);
    if(art){const img=new Image();img.src=art.toDataURL();icon.replaceChildren(img);}
    if(resourceTypes[row.id])icon.style.color='#'+resourceTypes[row.id][2].toString(16).padStart(6,'0');
    if(row.id==='pickaxe'&&fieldArt.pickaxe.icon){
      const img=new Image();img.src=fieldArt.pickaxe.icon;icon.replaceChildren(img);
    }
    b.append(icon);
    const count=document.createElement('b');count.textContent=row.gear?Object.values(progress.groundSlots).includes(row.id)?'✓':'':row.n;b.append(count);
  }
  return b;
}
function setupBelt(){
  belt=document.createElement('div');belt.id='quick-pack';belt.hidden=true;document.body.append(belt);
  const canvas=document.createElement('canvas');canvas.width=1000;canvas.height=125;
  const map=new THREE.CanvasTexture(canvas);map.colorSpace=THREE.SRGBColorSpace;
  vrBelt=new THREE.Mesh(new THREE.PlaneGeometry(1.12,.14),new THREE.MeshBasicMaterial({map,transparent:true,depthTest:false,depthWrite:false}));
  vrBelt.position.set(0,-.73,-1.6);vrBelt.renderOrder=990;vrBelt.visible=false;
  world.camera.cameraEl.object3D.add(vrBelt);
  loadGear().then(()=>beltKey='').catch(console.warn);
  window.addEventListener('keydown',e=>{
    if(!packActive()||e.repeat||e.altKey||e.ctrlKey||e.metaKey||!/^Digit\d$/.test(e.code)||e.target.closest?.('input,textarea,select'))return;
    e.preventDefault();selectQuick((Number(e.code.at(-1))+9)%10);
  });
  window.addEventListener('wheel',e=>{
    if(!packActive()||e.ctrlKey||!e.deltaY||e.target.closest?.('input,textarea,select'))return;
    e.preventDefault();if(performance.now()<wheelTime)return;
    wheelTime=performance.now()+110;stepQuick(Math.sign(e.deltaY));
  },{passive:false});
  for(const side of ['left','right'])world.camera[side+'Hand'].addEventListener('gripdown',()=>stepQuick(side==='left'?-1:1));
}
function drawBelt(){
  const vr=world.scene.is('vr-mode'),on=packActive();
  belt.hidden=!on||vr;vrBelt.visible=on&&vr;
  if(!on || beltKey===progress)return;
  beltKey=progress;
  const slots=packSlots(progress),map=vrBelt.material.map,c=map.image.getContext('2d');
  c.clearRect(0,0,1000,125);c.textAlign='center';
  const label=document.createElement('div');label.textContent=slotName(slots[progress.activeSlot]);
  belt.replaceChildren(label);
  for(let i=0;i<10;i++){
    const row=slots[i],selected=progress.activeSlot===i;
    const b=slotButton(row,i,selected);b.onclick=()=>{b.blur();selectQuick(i);};belt.append(b);
    c.fillStyle=selected?'#195369':'#09182ce6';c.fillRect(i*100,30,96,90);
    c.strokeStyle=selected?'#ffce66':'#5490ad';c.lineWidth=4;c.strokeRect(i*100+2,32,92,86);
    c.fillStyle='#fff';c.font='40px sans-serif';const art=row?.gear&&equipmentIcon(row.id);
    if(art)c.drawImage(art,i*100+17,44,62,62);
    else if(row)c.fillText(slotIcon(row),i*100+48,86);
    c.font='20px sans-serif';c.fillText((i+1)%10,i*100+15,55);
    if(row&&!row.gear)c.fillText(row.n,i*100+75,111);
  }
  c.fillText(label.textContent,500,23);map.needsUpdate=true;
}
function inventoryGrid(panel,hub){
  let selected=-1;
  function paint(note=''){
    const slots=packSlots(progress),row=slots[selected];
    panel.replaceChildren();
    const actions=document.createElement('div');actions.className='pack-actions';
    function action(label,fn){
      const b=document.createElement('button');b.textContent=label;b.onclick=fn;actions.append(b);
    }
    const title=document.createElement('strong');title.textContent='Inventory   '+slots.filter(Boolean).length+' / '+slots.length;
    actions.append(title);action('Close',()=>panel.close());panel.append(actions);
    const help=document.createElement('p');help.textContent=note||(row?slotName(row)+' • Choose a destination or an action':'Select an item, then a slot to move or swap it.');panel.append(help);
    async function commit(fn){
      const ok=await changeProgress(fn);selected=-1;paint(ok?'':'Inventory full or unavailable');
      if(hub){cargoIndex=0;renderRoomPanels();}
    }
    if(row){
      if(row.gear)action(Object.values(progress.groundSlots).includes(row.id)?'Remove':'Equip',()=>commit(s=>{
        if(Object.values(s.groundSlots).includes(row.id))return useCargo(s,row);
        return selectPack(s,selected);
      }));
      if(hub)action('Deposit',()=>commit(s=>moveCargo(s,row)));
      if(hub&&row.id.startsWith('ore'))action('Sell one · 3 coins',()=>commit(s=>useCargo(s,row)));
    }
    const grid=document.createElement('div');grid.className='pack-grid';panel.append(grid);
    slots.forEach((r,i)=>{
      if(i===10){const divider=document.createElement('hr');grid.append(divider);}
      const b=slotButton(r,i,selected===i);
      b.onclick=()=>{
        if(selected===i)selected=-1;
        else if(selected>=0)return commit(s=>swapPack(s,selected,i));
        else if(r)selected=i;
        paint();
      };grid.append(b);
    });
    if(hub){
      const h=document.createElement('p');h.textContent='Hub storage • Select a stack to retrieve it';panel.append(h);
      const chest=document.createElement('div');chest.className='pack-grid';panel.append(chest);
      for(const r of cargoRows(progress.chest)){
        const b=slotButton(r,99,false);b.onclick=()=>commit(s=>moveCargo(s,r,true));chest.append(b);
      }
    }
  }
  paint();
}
