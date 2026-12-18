const fs=require('fs'),os=require('os'),path=require('path'),{pathToFileURL}=require('url'),{spawn}=require('child_process');
const c=spawn(process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',['--headless=new','--autoplay-policy=no-user-gesture-required','--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader','--allow-file-access-from-files','--remote-debugging-pipe','--user-data-dir='+path.join(os.tmpdir(),'pp2-'+Date.now())],{stdio:['ignore','ignore','ignore','pipe','pipe']});
let buffer='',next=0,pending=new Map();
c.stdio[4].on('data',b=>{buffer+=b;let i;while((i=buffer.indexOf('\0'))>=0){let m=JSON.parse(buffer.slice(0,i));buffer=buffer.slice(i+1);if(pending.has(m.id)){pending.get(m.id)(m);pending.delete(m.id);}if(m.method==='Runtime.consoleAPICalled' && ['warning','error'].includes(m.params.type))console.log('CONSOLE',m.params.args.map(a=>a.value||a.description).join(' ').slice(0,600));if(m.method==='Runtime.exceptionThrown')console.log('EXCEPTION',m.params.exceptionDetails.exception?.description);}});
function send(method,params={},sessionId){return new Promise(resolve=>{pending.set(++next,resolve);c.stdio[3].write(JSON.stringify({id:next,method,params,sessionId})+'\0');});}
(async()=>{
 const t=await send('Target.createTarget',{url:'about:blank'}),s=(await send('Target.attachToTarget',{targetId:t.result.targetId,flatten:true})).result.sessionId;
 async function ev(code){const m=(await send('Runtime.evaluate',{expression:code,awaitPromise:true,returnByValue:true},s)).result;if(m.exceptionDetails)throw Error(m.exceptionDetails.exception?.description||m.exceptionDetails.text);return m.result.value;}
 await send('Runtime.enable',{},s);const url=(process.env.PLANET_TEST_URL || pathToFileURL(path.resolve(__dirname,'../index.html')).href)+'?universeDev';
 await send('Page.navigate',{url},s);
 async function wait(expr){for(let i=0;i<240;i++){try{if(await ev(expr))return;}catch(e){if(i===239)throw e;}await new Promise(r=>setTimeout(r,150));}console.log(await ev('[document.title,document.body.innerText.slice(0,400),typeof yardRoom,typeof yardRoom===\u0022object\u0022 && yardRoom?.active]'));throw Error(expr);}
 await wait("typeof yardRoom!=='undefined' && !!yardRoom?.atlas?.screen");



 async function checkFeedback(){
   noLoop();
   function assert(ok,why){if(!ok)throw Error(why);}
   await changeProgress(save=>{save.totalCoins=0;save.atlas={};save.discoveryRewards={};save.achievements={};return true;});
   const planetData={name:'The Sapphire Expanse',theme:'TropicalCoast',climate:'Coastal',ocean:55,status:'Surveyed',seed:'ui-first',palette:{name:'Coastal'},biomes:[],resources:[],landmarks:[]};
   const before=progress.totalCoins;
   await Promise.all([atlasRecord('planet','TropicalCoast/ui-first',planetData),atlasRecord('planet','TropicalCoast/ui-first',planetData)]);
   assert(progress.totalCoins===before+20,'Concurrent duplicate planet rewarded twice');
   assert(progress.achievements['first-planet'],'Planet achievement');
   const g={theme:{id:'LushForest'},code:'ui-wildlife'};
   const animal={species:{seed:'ui-alien'},rig:{displayName:'Lantern Skipper',family:'hover',ecologicalRole:'peaceful',generation:{}},habitat:'forest',clearance:1};
   recordAnimal(animal,g);await changeProgress(()=>true);
   recordAnimal({...animal,recorded:false},g);await changeProgress(()=>true);
   assert(progress.totalCoins===25 && !progress.achievements['first-animal'],'Animal uniqueness');
   assert(!feedback.queue.some(n=>n.type==='animal' || n.title==='New bestiary entry'),'Animal notification spam');
   await atlasRecord('special','ui-special',{name:'A stellar encounter'});
   assert(progress.totalCoins===35,'Other discovery reward');
   const savedStore=Storage.prototype.setItem,wallet=progress.totalCoins,queued=feedback.queue.length;
   Storage.prototype.setItem=()=>{throw Error('Test storage failure');};
   try{await changeProgress(save=>{save.atlas.planet.failed={name:'Failed'};return true;});}catch{}
   finally{Storage.prototype.setItem=savedStore;}
   assert(progress.totalCoins===wallet && feedback.queue.length===queued && !loadProgress().atlas.planet.failed,'Failed save leaked reward or announcement '+JSON.stringify({wallet,coins:progress.totalCoins,queued,queue:feedback.queue.length,failed:loadProgress().atlas.planet.failed}));
   feedback.queue=[];feedback.current=null;
   announce({title:'New planet discovered',name:'The Sapphire Expanse',detail:'Tropical Coast',sound:false});
   announce({title:'Second',name:'Queued',sound:false});
   feedback.tick(.1);const firstOpacity=Number(feedback.card.style.opacity);feedback.tick(.3);
   assert(Number(feedback.card.style.opacity)>firstOpacity && feedback.current.name==='The Sapphire Expanse','Entry animation');
   feedback.tick(3.5);assert(Number(feedback.card.style.opacity)<1,'Exit animation');
   feedback.tick(.3);feedback.tick(.05);assert(feedback.current.name==='Queued','Queue order');
   feedback.floatQueue=[];feedback.floats.forEach(f=>f.element.remove());feedback.floats=[];feedback.nextFloat=0;
   feedback.float('+20 Coins');feedback.tick(.1);
   assert(feedback.floats.length===1,'Floating reward missing');
   feedback.tick(2.2);assert(feedback.floats.length===0 && byId('reward-floats').children.length===0,'Floating reward cleanup');
   await playFromYard(false,true);noLoop();
   const skies=['Cosmic Sky','Ember Rift','Cobalt Starfall','Gilded Cradle','Obsidian Eclipse','Cosmic Sky'];
   for(const [i,name] of skies.entries()){
     const at=i*1000;
     updateRushSky(at);
     for(let j=0;j<500 && cosmicSky.name!==name;j++)await new Promise(r=>setTimeout(r,10));
     assert(cosmicSky.visible && cosmicSky.name===name,'Sky at '+at);
     if(i>0 && i<5){
       assert(rushCruiseSpeed(at)>rushCruiseSpeed(at-1),'Cruise speed at '+at);
       assert(rushDifficulty(at).gap<rushDifficulty(at-1).gap,'Planet spacing at '+at);
     }
   }
   assert(rushDifficulty(5000)===rushDifficulty(4999),'Endless difficulty');
   ship.distance=999;feedback.tick(.05);assert(feedback.target===1000 && feedback.fraction>.99,'Initial milestone progress');
   assert(byId('flight-progress-bar').max===1000 && feedback.worldName===skies[0],'World HUD');
   ship.distance=1000;feedback.tick(.05);assert(feedback.target===2000 && feedback.fraction===0,'Next milestone');
   const milestones=feedback.queue.filter(n=>n.type==='milestone').length;
   feedback.tick(.05);assert(feedback.queue.filter(n=>n.type==='milestone').length===milestones,'Repeated milestone');
   ship.distance=1000;feedback.tick(.05);await changeProgress(()=>true);
   assert(progress.achievements['distance-1000'],'Distance achievement');
   const theme=SurveyGeography.themes.find(t=>t.id==='LushForest');
   survey.dispose();survey=new SurveyFlight(theme,'UI-feedback-test',95);
   await survey.begin();survey.update(9);await recordSurvey(survey,'Surveyed');
   const planetWallet=progress.totalCoins;await recordSurvey(survey,'Landed');await recordSurvey(survey,'Landed');
   assert(progress.totalCoins===planetWallet,'Revisit planet rewarded twice');
   survey.mode='parked';survey.disembark();
   const original=survey.parkNormal.clone();
   const parked=survey.parked.position.clone().normalize();
   survey.normal.copy(parked).addScaledVector(SurveyGeography.northAt(parked),50/survey.globe.radius).normalize();
   const point=shipWaypoint(survey);assert(Math.abs(point.distance-50)<.1,'Actual parked ship distance');
   survey.parkNormal.negate();assert(Math.abs(shipWaypoint(survey).distance-point.distance)<.001,'Waypoint used stale parkNormal');survey.parkNormal.copy(original);
   survey.forward.negate();const reverse=shipWaypoint(survey);assert(Math.abs(Math.abs(reverse.turn-point.turn)-Math.PI)<.01,'Waypoint direction');survey.forward.negate();
   feedback.tick(.05);assert(!byId('ship-waypoint').hidden,'Ground waypoint hidden');
   survey.board(true);feedback.tick(.05);assert(byId('ship-waypoint').hidden,'Boarding left waypoint');
   const [art]=await readOutposts(),layout=art.layouts.find(l=>l.size==='fortress');
   await recordTerritory({layout,key:'ui-territory',globe:survey.globe});
   assert(feedback.queue.some(n=>n.type==='faction' && n.name===layout.name.split(' / ')[0] && n.detail.includes('Extreme')),'Faction name/threat');
   await recordEnemyDefeat();assert(progress.achievements.enemy && progress.achievements.territory,'Enemy/territory achievements');
   const is=world.scene.is.bind(world.scene);
   world.scene.is=name=>name==='vr-mode' || is(name);
   feedback.tick(.05);assert(feedback.root.hidden && feedback.vrPanel.visible,'VR presentation');
   assert(feedback.vrCanvas.width===1024 && feedback.vrTexture.version>0,'VR texture not painted');world.scene.is=is;
   await feedback.unlockAudio();
   const sound=feedback.sounds.achievement,victory=feedback.sounds.victory;
   assert(feedback.audioReady && sound.buffer.duration>0 && victory.buffer.duration>0,'Provided recordings failed to decode');
   assert(sound.buffer!==victory.buffer,'Achievement and victory share a recording');
   assert(Math.abs(sound.peak*sound.gain-.8)<.001 && Math.abs(victory.peak*victory.gain-.8)<.001,'Normalization headroom');
   feedback.lastSound=-Infinity;feedback.playSound();const played=feedback.lastSound;
   assert(feedback.activeSound.buffer===sound.buffer && feedback.lastSoundKind==='achievement','Achievement used victory audio');
   feedback.clock++;feedback.playSound();assert(feedback.lastSound===played,'Audio cooldown');
   feedback.playSound('victory');
   assert(feedback.activeSound.buffer===victory.buffer && feedback.lastSoundKind==='victory','Victory used achievement audio or was suppressed');
   const victorySource=feedback.activeSound;feedback.clock++;feedback.playSound('victory');
   assert(feedback.activeSound===victorySource,'Repeated victory bypassed cooldown');
   await openShipyard();feedback.tick(.05);feedback.button.click();
   assert(feedback.dialog.open && byId('achievement-list').children.length===achievementList.length,'Achievements menu');
   feedback.dialog.close();
   return {wallet:progress.totalCoins,achievements:Object.keys(progress.achievements).length,audio:{achievementDuration:sound.buffer.duration,victoryDuration:victory.buffer.duration,peak:sound.peak,gain:sound.gain,headroom:.8,separateRecordings:true},queue:true,rewardOnce:true,floats:true,milestones:true,waypoint:true,vrTexture:true};
 }
 console.log(await ev('('+checkFeedback.toString()+')()'));
 await send('Emulation.setDeviceMetricsOverride',{width:1280,height:900,deviceScaleFactor:1,mobile:false},s);
 await ev(`(()=>{noLoop();feedback.queue=[];feedback.current=null;announce({type:'discovery',title:'New planet discovered',name:'The Sapphire Expanse',detail:'Tropical Coast · +20 coins',sound:false});feedback.tick(.4);})()`);
 const shot=await send('Page.captureScreenshot',{format:'png'},s);
 if(process.env.PLANET_SCREENSHOT_DIR){fs.mkdirSync(process.env.PLANET_SCREENSHOT_DIR,{recursive:true});fs.writeFileSync(path.join(process.env.PLANET_SCREENSHOT_DIR,'planet-feedback.png'),Buffer.from(shot.result.data,'base64'));}
 await ev('feedback.button.click()');
 const page=await send('Page.captureScreenshot',{format:'png'},s);
 if(process.env.PLANET_SCREENSHOT_DIR)fs.writeFileSync(path.join(process.env.PLANET_SCREENSHOT_DIR,'planet-achievements.png'),Buffer.from(page.result.data,'base64'));
 const saved=await ev('({coins:progress.totalCoins,achievements:Object.keys(progress.achievements).sort()})');
 await send('Page.reload',{ignoreCache:true},s);
 await wait("typeof feedback!=='undefined' && !!feedback && typeof yardRoom!=='undefined' && !!yardRoom?.atlas?.screen");
 const reloaded=await ev('({coins:progress.totalCoins,achievements:Object.keys(progress.achievements).sort(),receipt:progress.discoveryRewards.planet["TropicalCoast/ui-first"]})');
 if(saved.coins!==reloaded.coins || JSON.stringify(saved.achievements)!==JSON.stringify(reloaded.achievements) || reloaded.receipt!==20)throw Error('Save/reload persistence');
 console.log('Reload persistence passed',reloaded);
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>c.kill());
