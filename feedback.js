// Shared discovery feedback. p5 draw() advances the queue and HUD; no second loop.
const discoveryCoins = {planet:20, wildlife:5, ancient:10, resource:10, cosmic:10, special:10};
const achievementList = [
  {id:'first-planet', name:'First Contact', description:'Discover your first planet.', goal:1, value:s=>Object.keys(s.atlas?.planet || {}).length},
  {id:'world-types', name:'Across the Spectrum', description:'Discover three different world types.', goal:3, value:s=>new Set(Object.values(s.atlas?.planet || {}).map(p=>p.theme)).size},
  {id:'distance-1000', name:'Finding Your Wings', description:'Travel 1,000 m in one flight.', goal:1000, value:s=>Math.max(s.bestDistance || 0,s.feedbackStats?.distance || 0)},
  {id:'distance-5000', name:'Long Haul', description:'Travel 5,000 m in one flight.', goal:5000, value:s=>Math.max(s.bestDistance || 0,s.feedbackStats?.distance || 0)},
  {id:'field-researcher', name:'Field Researcher', description:'Complete field scans on 3 distinct planets.', goal:3, coins:20,
    value:s=>Object.values(s.atlas?.planet || {}).filter(p=>p.fieldScan).length},
  {id:'coins', name:'A Healthy Reserve', description:'Build a banked balance of 100 coins.', goal:100, value:s=>s.totalCoins || 0},
  {id:'enemy', name:'Standing Your Ground', description:'Defeat a hostile creature, guard, or pirate.', goal:1, value:s=>s.feedbackStats?.defeated || 0},
  {id:'territory', name:'Beyond the Border', description:'Locate a faction outpost on a planet.', goal:1, value:s=>Object.keys(s.territories || {}).length},
  {id:'first-salvage', name:'First Salvage', description:'Recover a crate or vault cache at an outpost.', goal:1,
    value:s=>Object.keys(s.outpostClaims || {}).length},
  {id:'salvage-specialist', name:'Salvage Specialist', description:'Recover salvage at 5 distinct outposts.', goal:5,
    value:s=>Object.keys(s.outpostClaims || {}).length}
];

// Snapshot before an edit, then reward only genuinely new entries in that edit.
// Existing saves are a baseline: old entries do not receive retroactive rewards.
function discoverySnapshot(save) {
  return new Set(Object.entries(save.atlas || {}).flatMap(([category,rows])=>
    Object.keys(rows || {}).map(id=>JSON.stringify([category,id]))));
}
function rewardNewDiscoveries(save, before) {
  const events=[];
  for(const [category,amount] of Object.entries(discoveryCoins)) {
    for(const [id,row] of Object.entries(save.atlas?.[category] || {})) {
      if(before.has(JSON.stringify([category,id])))continue;
      const receipts=(save.discoveryRewards ??= {})[category] ??= {};
      if(Object.hasOwn(receipts,id))continue;
      receipts[id]=amount;
      save.totalCoins+=amount;
      events.push({category,id,name:row.name || id,theme:row.theme,amount});
    }
  }
  return events;
}
function unlockAchievements(save) {
  const unlocked=[];
  save.achievements ??= {};
  for(const item of achievementList) {
    if(!save.achievements[item.id] && item.value(save)>=item.goal) {
      save.achievements[item.id]={unlockedAt:new Date().toISOString()};
      if(item.coins)save.totalCoins+=item.coins;
      unlocked.push(item);
    }
  }
  return unlocked;
}
function achievementDescription(item){
  return item.description+(item.coins?' Reward: '+item.coins+' coins.':'');
}
function showSavedFeedback(discoveries, achievements) {
  for(const row of discoveries) {
    if(row.category==='wildlife')continue; // Keep the bestiary/reward, without repeated popups.
    const title=row.category==='planet'?'New planet discovered':'New Atlas entry';
    announce({type:'discovery',title,name:row.name,
      detail:[SurveyGeography.themes.find(t=>t.id===row.theme)?.name || row.theme,`+${row.amount} coins`].filter(Boolean).join(' · ')});
    feedback?.float(`+${row.amount} Coins`);
  }
  for(const item of achievements) {
    announce({type:'achievement',title:'Achievement unlocked',name:item.name,detail:achievementDescription(item)});
    feedback?.float(item.coins?'+'+item.coins+' Coins':'Achievement Unlocked!');
  }
  feedback?.renderAchievements();
}
function recordEnemyDefeat() {
  return changeProgress(save=>{
    save.feedbackStats ??= {};
    save.feedbackStats.defeated=(save.feedbackStats.defeated || 0)+1;
    return true;
  }).catch(error=>console.warn('Enemy progress unavailable',error));
}
function recordTerritory(post) {
  const name=post.layout.name.split(' / ')[0];
  const threat={small:'Low',medium:'Moderate',large:'High',fortress:'Extreme'}[post.layout.size] || 'Unknown';
  // This is a sighting, not a reward for clearing the compound.
  announce({type:'faction',title:'Faction territory',name,detail:`${post.layout.size} outpost · ${threat} threat`});
  return changeProgress(save=>{
    const visits=save.territories ??= {};
    if(visits[post.key])return false;
    visits[post.key]={faction:post.layout.factionId,name,threat,planet:post.globe.theme.id+'/'+post.globe.code};
    return true;
  }).catch(error=>console.warn('Territory record unavailable',error));
}

// Great-circle distance and heading use the actual parked group's planet-local
// position, rather than a guessed landing coordinate or a screen-space offset.
function shipWaypoint(flight) {
  if(flight?.mode!=='walk' || !flight.parked)return null;
  return surfaceWaypoint(flight,flight.parked.position.clone().normalize(),'Ship');
}

function surfaceWaypoint(flight,target,label) {
  const normal=flight.normal;
  const distance=normal.angleTo(target)*flight.globe.radius;
  const north=SurveyGeography.northAt(normal), east=north.clone().cross(normal);
  const bearing=Math.atan2(target.dot(east),target.dot(north));
  const direction=['N','NE','E','SE','S','SW','W','NW'][(Math.round(bearing*4/Math.PI)+8)%8];
  const forward=flight.forward.clone();
  // Respect where the player is looking on desktop and in a tracked headset.
  const look=new THREE.Vector3(0,0,-1).applyQuaternion(world.camera.cameraEl.object3D.quaternion);
  const right=forward.clone().cross(normal).normalize();
  forward.multiplyScalar(-look.z).addScaledVector(right,look.x).normalize();
  const heading=Math.atan2(forward.dot(east),forward.dot(north));
  const turn=Math.atan2(Math.sin(bearing-heading),Math.cos(bearing-heading));
  return {distance,direction,turn,label:`${label} · ${direction} · ${Math.round(distance)} m`};
}

// Public entry point for future features: announce({type,title,name,detail}).
let feedback;
function announce(message) { feedback?.enqueue(message); }

class GameFeedback {
  constructor() {
    this.queue=[];this.current=null;this.age=0;this.floats=[];this.floatQueue=[];this.nextFloat=0;this.clock=0;this.lastSound=-Infinity;
    this.maxDistance=0;this.milestoneRun=null;this.audioReady=false;
    this.reduced=matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.root=createDiv('').id('feedback-layer').elt;
    this.root.innerHTML='<div id="flight-progress" hidden><div><span id="flight-meters"></span><span id="flight-target"></span></div><progress id="flight-progress-bar" max="'+DISTANCE_MILESTONE+'" value="0" aria-label="Distance to next milestone"></progress></div><article id="announcement" hidden role="status" aria-live="polite"><span id="announcement-icon" aria-hidden="true"></span><div><p id="announcement-title"></p><h2 id="announcement-name"></h2><p id="announcement-detail"></p></div></article><div id="reward-floats" aria-hidden="true"></div><div id="ship-waypoint" hidden><span aria-hidden="true">🚀</span><span id="ship-waypoint-arrow" aria-hidden="true">↑</span><span id="ship-waypoint-label"></span></div>';
    byId('flight-progress').insertAdjacentHTML('beforeend',
      '<div id="cannon-heat"><strong></strong><span><i></i></span></div>');
    this.heatPanel=byId('cannon-heat');
    this.card=byId('announcement');
    this.button=createButton('Achievements').id('achievements-open').elt;
    byId('hangar-tools').append(this.button);
    this.dialog=document.createElement('dialog');this.dialog.id='achievements-dialog';
    this.dialog.innerHTML='<header><div><p>FLIGHT LOG</p><h2>Achievements</h2></div><button type="button" id="achievements-close" aria-label="Close achievements">Close</button></header><p id="achievement-count"></p><div id="achievement-list"></div>';
    document.body.append(this.dialog);
    this.button.onclick=()=>{if(shipyardOpen){this.renderAchievements();this.dialog.showModal();}};
    byId('achievements-close').onclick=()=>this.dialog.close();
    this.dialog.addEventListener('close',()=>this.button.focus());
    this.dialog.addEventListener('keydown',event=>event.stopPropagation());
    this.dialog.addEventListener('pointerdown',event=>event.stopPropagation());
    this.volume=createSlider(0,100,80,1).elt;this.volume.setAttribute('aria-label','Announcement sound volume');
    const soundLabel=document.createElement('label');soundLabel.id='announcement-volume';soundLabel.textContent='Alerts ';soundLabel.append(this.volume);
    byId('hangar-tools').append(soundLabel);
    try{this.volume.value=localStorage.getItem('planet-parade-alert-volume') ?? 80;}catch{}
    this.volume.oninput=()=>{try{localStorage.setItem('planet-parade-alert-volume',this.volume.value);}catch{}};
    const unlock=()=>this.unlockAudio();
    window.addEventListener('pointerdown',unlock);window.addEventListener('keydown',unlock);
    this.vrCanvas=createGraphics(1024,320);this.vrCanvas.pixelDensity(1);
    this.vrTexture=new THREE.CanvasTexture(this.vrCanvas.canvas);
    this.vrPanel=new THREE.Mesh(new THREE.PlaneGeometry(1.12,.35),new THREE.MeshBasicMaterial({map:this.vrTexture,transparent:true,depthTest:false,depthWrite:false}));
    this.vrPanel.position.set(0,.32,-1.7);this.vrPanel.renderOrder=1001;this.vrPanel.visible=false;
    world.camera.cameraEl.object3D.add(this.vrPanel);
  }
  async unlockAudio() {
    if(!window.AudioContext)return;
    this.audio ??= new AudioContext();
    await this.audio.resume().catch(()=>{});
    // Cache each recording separately. The new upload was also named victory.mp3,
    // but is stored as achievement.mp3 so it cannot replace the actual victory cue.
    this.sounds ??= {};
    this.audioLoading ??= Promise.all(['achievement','victory'].map(async kind=>{
      try {
        const response=await fetch(`./audio/${kind}.mp3`);
        if(!response.ok)throw Error(kind+' sound HTTP '+response.status);
        const buffer=await this.audio.decodeAudioData(await response.arrayBuffer());
        let peak=0;
        for(let channel=0;channel<buffer.numberOfChannels;channel++) {
          for(const sample of buffer.getChannelData(channel))peak=Math.max(peak,Math.abs(sample));
        }
        this.sounds[kind]={buffer,gain:peak ? .8/peak : 1,peak};
      } catch(error){console.warn('Announcement sound unavailable',error);}
    }));
    await this.audioLoading;
    this.audioReady=!!this.sounds.achievement;
  }
  playSound(kind='achievement') {
    const sound=this.sounds?.[kind];
    const last=kind==='victory' ? (this.lastVictorySound ?? -Infinity) : this.lastSound;
    if(!sound || this.audio.state!=='running' || this.clock-last<8 || Number(this.volume.value)===0 || document.hidden)return;
    this.lastSound=this.clock;this.lastSoundKind=kind;
    if(kind==='victory')this.lastVictorySound=this.clock;
    // A victory is never silenced by a recently queued discovery. Stop the older
    // source if needed so the two different recordings cannot overlap.
    if(this.activeSound){try{this.activeSound.stop();}catch{}}
    const source=this.audio.createBufferSource(),gain=this.audio.createGain();
    this.activeSound=source;source.buffer=sound.buffer;
    const seconds=Math.min(5,sound.buffer.duration),now=this.audio.currentTime;
    // Reduce announcement volume
    const level = sound.gain * Number(this.volume.value) / 100 * 0.5;
    gain.gain.setValueAtTime(level,now);
    gain.gain.setValueAtTime(level,now+Math.max(0,seconds-.25));
    gain.gain.linearRampToValueAtTime(0,now+seconds);
    source.connect(gain).connect(this.audio.destination);source.start();source.stop(now+seconds);
    source.onended=()=>{
      source.disconnect();gain.disconnect();
      if(this.activeSound===source)this.activeSound=null;
    };
  }
  enqueue(message) {
    this.queue.push({type:'discovery',title:'Discovery',name:'',detail:'',...message});
  }
  float(text) { this.floatQueue.push(text); }
  renderAchievements() {
    const list=byId('achievement-list');list.replaceChildren();
    let count=0;
    for(const item of achievementList) {
      const unlocked=!!progress.achievements?.[item.id];if(unlocked)count++;
      const row=document.createElement('article');row.className=unlocked?'achievement unlocked':'achievement';
      const title=document.createElement('h3');title.textContent=(unlocked?'✦ ':'◇ ')+item.name;
      const description=document.createElement('p');description.textContent=achievementDescription(item);
      const status=document.createElement('small');
      status.textContent=unlocked?'Unlocked':`Locked · ${Math.min(item.goal,item.value(progress))} / ${item.goal}`;
      const meter=document.createElement('progress');meter.max=item.goal;meter.value=unlocked?item.goal:item.value(progress);meter.setAttribute('aria-label',item.name);
      row.append(title,description,status,meter);list.append(row);
    }
    byId('achievement-count').textContent=`${count} / ${achievementList.length} unlocked · Saved on this browser`;
  }
  tick(dt) {
    if(document.hidden)return;
    this.clock+=dt;
    const vr=world.scene.is('vr-mode');this.root.hidden=vr;this.button.hidden=vr;
    this.button.disabled=!shipyardOpen;
    if((vr || !shipyardOpen) && this.dialog.open)this.dialog.close();
    if(!this.current && this.queue.length) {
      this.current=this.queue.shift();this.age=0;
      const row=this.current;
      this.card.dataset.type=row.type;this.card.hidden=false;
      byId('announcement-title').textContent=row.title;
      byId('announcement-name').textContent=row.name;
      byId('announcement-detail').textContent=row.detail;
      byId('announcement-icon').textContent={animal:'❋',faction:'⚑',achievement:'✦',victory:'✦',milestone:'➤',discovery:'◈'}[row.type] || '◈';
      if(row.sound!==false)this.playSound(row.type==='victory'?'victory':'achievement');
    }
    this.age+=dt;
    const fade=this.current?Math.max(0,Math.min(1,this.age/.35,(4.1-this.age)/.45)):0;
    this.card.style.opacity=fade;
    this.card.style.transform=`translateY(${this.reduced?0:(1-fade)*-18}px)`;
    if(this.current && this.age>=4.1){this.current=null;this.card.hidden=true;}
    if(this.floatQueue.length && this.clock>=this.nextFloat) {
      const text=this.floatQueue.shift(),element=document.createElement('span');
      element.textContent=text;byId('reward-floats').append(element);
      this.floats.push({text,element,age:0});this.nextFloat=this.clock+.8;
    }
    let previousFloatY=-Infinity;
    this.floats=this.floats.filter(row=>{
      row.age+=dt;
      if(row.age>=2.2){row.element.remove();return false;}
      row.element.style.opacity=row.age<0?0:Math.min(1,row.age/.15,Math.max(0,(2.2-row.age)/.7));
      const y=Math.max(this.reduced?0:-Math.max(0,row.age)*32,previousFloatY+28);
      previousFloatY=y;
      row.element.style.transform=`translateY(${y}px)`;
      return true;
    });
    const flying=!!ship && ship.health>0 && !shipyardOpen && !survey?.active;
    this.flightProgress=flying;
    if(flying) {
      if(this.milestoneRun!==ship){this.milestoneRun=ship;this.maxDistance=0;}
      const reached=rushStage(Math.max(ship.distance,ship.peakDistance));
      if(reached>this.maxDistance) {
        for(let i=this.maxDistance+1;i<=reached;i++){
          const distance=i*DISTANCE_MILESTONE;
          announce({type:'milestone',title:'World '+(i%RUSH_WORLDS.length+1)+' · '+distance.toLocaleString()+' m',name:rushWorld(i).name,
            detail:(i>=RUSH_WORLDS.length?'Maximum difficulty':'Faster flight · Denser hazards')+' · '+rushCruiseSpeed(distance).toFixed(2)+' m/s'});
        }
        this.maxDistance=reached;
        const distance=ship.distance;
        changeProgress(save=>{save.feedbackStats ??= {};save.feedbackStats.distance=Math.max(save.feedbackStats.distance || 0,distance);return true;}).catch(console.warn);
      }
      this.worldName=rushWorld(reached).name;
      this.target=(reached+1)*DISTANCE_MILESTONE;
      this.distance=Math.floor(ship.distance);
      this.fraction=Math.max(0,1-(this.target-ship.distance)/DISTANCE_MILESTONE);
      byId('flight-meters').textContent=`${this.worldName} · ${this.distance.toLocaleString()} m`;
      byId('flight-target').textContent=`Next: ${this.target.toLocaleString()} m`;
      byId('flight-progress-bar').value=this.fraction*DISTANCE_MILESTONE;
      this.heatPanel.style.color=cannon.heatColor;
      this.heatPanel.firstElementChild.textContent=cannon.heatLabel;
      this.heatPanel.querySelector('i').style.width=(100*cannon.heatFraction)+'%';
    }
    byId('flight-progress').hidden=!flying;
    this.waypoint=!shipyardOpen && ship?.health>0 ? shipWaypoint(survey) : null;
    byId('ship-waypoint').hidden=!this.waypoint;
    if(this.waypoint) {
      byId('ship-waypoint-label').textContent=this.waypoint.label;
      byId('ship-waypoint-arrow').style.transform=`rotate(${this.waypoint.turn}rad)`;
    }
    this.vrPanel.visible=vr && !!(this.current || this.floats.length || flying || this.waypoint);
    if(this.vrPanel.visible)this.paintVR(fade);
  }
  paintVR(fade) {
    const g=this.vrCanvas;g.clear();g.noStroke();g.textAlign(LEFT,TOP);
    if(this.flightProgress) {
      g.fill(9,22,39,220);g.rect(80,0,864,45,12);
      g.fill('#daeaff');g.textSize(22);g.text(`${this.worldName}    ${this.distance} m    →    Next: ${this.target} m`,100,6);
      g.fill('#66e3cd');g.rect(100,36,824*this.fraction,4);
      g.fill(cannon.heatColor);g.textSize(18);g.text(cannon.heatLabel,582,8);
      g.fill('#3b4858');g.rect(770,14,154,10,3);
      g.fill(cannon.heatColor);g.rect(770,14,154*cannon.heatFraction,10,3);
    }
    if(this.current) {
      g.fill(9,22,39,230*fade);g.rect(80,58,864,140,16);
      g.fill(120,235,210,255*fade);g.textSize(20);g.text(this.current.title.toUpperCase(),104,70);
      g.fill(245,250,255,255*fade);g.textSize(30);g.text(this.current.name,104,99,816,45);
      g.textSize(20);g.text(this.current.detail,104,146,816,48);
    }
    if(this.waypoint) {
      g.fill('#c5fff0');
      // A tiny rocket silhouette also works on headset fonts without emoji.
      g.triangle(94,205,86,220,102,220);g.rect(89,218,10,12,2);
      g.triangle(89,222,83,233,89,230);g.triangle(99,222,105,233,99,230);
      const turn=this.waypoint.turn;
      const arrow=Math.abs(turn)>2.35?'↓':turn>.3?'→':turn<-.3?'←':'↑';
      g.textSize(24);g.text(`${this.waypoint.label}  ${arrow}`,120,208);
    }
    this.floats.filter(row=>row.age>=0).slice(-2).forEach((row,i)=>{
      g.fill(255,225,148,255*Math.min(1,Math.max(0,(2.2-row.age)/.7)));g.textSize(22);g.text(row.text,100,252+i*30-Math.min(row.age,.5)*8);
    });
    this.vrTexture.needsUpdate=true;
  }
}
