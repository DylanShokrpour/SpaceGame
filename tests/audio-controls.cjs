const fs=require('fs'),os=require('os'),path=require('path'),{pathToFileURL}=require('url'),{spawn}=require('child_process');
const c=spawn(process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',['--headless=new','--autoplay-policy=no-user-gesture-required','--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader','--allow-file-access-from-files','--remote-debugging-pipe','--user-data-dir='+path.join(os.tmpdir(),'pp2-'+Date.now())],{stdio:['ignore','ignore','ignore','pipe','pipe']});
let runtimeErrors=[];
let buffer='',next=0,pending=new Map();
c.stdio[4].on('data',b=>{buffer+=b;let i;while((i=buffer.indexOf('\0'))>=0){let m=JSON.parse(buffer.slice(0,i));buffer=buffer.slice(i+1);if(pending.has(m.id)){pending.get(m.id)(m);pending.delete(m.id);}if(m.method==='Runtime.consoleAPICalled' && ['warning','error'].includes(m.params.type))console.log('CONSOLE',m.params.args.map(a=>a.value||a.description).join(' ').slice(0,600));if(m.method==='Runtime.exceptionThrown'){runtimeErrors.push(m.params.exceptionDetails.exception?.description);console.log('EXCEPTION',runtimeErrors.at(-1));}}});
function send(method,params={},sessionId){return new Promise(resolve=>{pending.set(++next,resolve);c.stdio[3].write(JSON.stringify({id:next,method,params,sessionId})+'\0');});}
(async()=>{
 const t=await send('Target.createTarget',{url:'about:blank'}),s=(await send('Target.attachToTarget',{targetId:t.result.targetId,flatten:true})).result.sessionId;
 async function ev(code){const m=(await send('Runtime.evaluate',{expression:code,awaitPromise:true,returnByValue:true},s)).result;if(m.exceptionDetails)throw Error(m.exceptionDetails.exception?.description||m.exceptionDetails.text);return m.result.value;}
 await send('Runtime.enable',{},s);const url=(process.env.PLANET_TEST_URL || pathToFileURL(path.resolve(__dirname,'../index.html')).href)+'?universeDev';
 await send('Page.navigate',{url},s);
 async function wait(expr){for(let i=0;i<240;i++){try{if(await ev(expr))return;}catch(e){if(i===239)throw e;}await new Promise(r=>setTimeout(r,150));}console.log(await ev('[document.title,document.body.innerText.slice(0,400),typeof yardRoom,typeof yardRoom===\u0022object\u0022 && yardRoom?.active]'));throw Error(expr);}
 await wait("typeof yardRoom!=='undefined' && !!yardRoom?.atlas?.screen");




 async function checkAudioControls(){
   noLoop();
   const assert=(ok,why)=>{if(!ok)throw Error(why);};
   await gameAudio.unlock();
   assert(gameAudio.lobbyBuffer && gameAudio.clickBuffer,'New MP3s did not decode');
   gameAudio.tick();
   assert(gameAudio.current==='lobby' && gameAudio.lobbySource.loop && gameAudio.lobbySource.loopStart===0 && gameAudio.lobbySource.loopEnd===30,'Lobby must loop at 30 seconds');
   const lobbyLength=gameAudio.lobbyBuffer.duration;
   const keys=SurveyGeography.themes.map(t=>t.id);
   assert(keys.every(id=>worldMusic[id]) && new Set(keys.map(id=>worldMusic[id])).size===keys.length,'Each world needs a designated distinct track');
   await playFromYard(false,true);noLoop();const actualSurvey=survey;
   const tracks=[];
   // Audio selection fixtures must not be stepped by an already scheduled p5 frame.
   const simulationUpdate=rushGame.update;rushGame.update=()=>{};
   for(const theme of SurveyGeography.themes){
     survey={active:true,globe:{theme}};gameAudio.tick();
     if(gameAudio.playing)await gameAudio.playing;
     gameAudio.tick();if(gameAudio.playing)await gameAudio.playing;
     assert(gameAudio.music.readyState>=2 && !gameAudio.music.paused && !gameAudio.lobbySource,'World not playing: '+theme.id);
     assert(gameAudio.music.src.endsWith('/'+worldMusic[theme.id]+'.mp3'),'Wrong track '+theme.id);
     tracks.push([theme.id,worldMusic[theme.id],Math.round(gameAudio.music.duration)]);
   }
   const storm=await fetch('planet-art/original/public/music/neon.mp3');
   const stormBuffer=await gameAudio.context.decodeAudioData(await storm.arrayBuffer());
   let peak=0;for(const sample of stormBuffer.getChannelData(0))peak=Math.max(peak,Math.abs(sample));
   assert(stormBuffer.duration>30 && peak>.01,'Storm track is silent or not music');
   survey=actualSurvey;rushGame.update=simulationUpdate;await openShipyard();noLoop();gameAudio.tick();
   assert(gameAudio.lobbySource && gameAudio.music.paused,'Return to lobby overlaps world music');
   async function clickOnce(action){
     gameAudio.lastClick=-Infinity;const before=gameAudio.clickCount || 0;
     action();await new Promise(resolve=>setTimeout(resolve,40));
     assert(gameAudio.clickCount===before+1,'Button click did not sound once');
   }
   const button=document.createElement('button');button.textContent='Dynamic test';document.body.append(button);
   await clickOnce(()=>button.click());button.remove();
   const originalMode=yardRoom.mode;
   await clickOnce(()=>roomAction('open-survey'));
   await clickOnce(()=>{playUIClick();byId('yard-controls').click();});
   document.body.classList.remove('yard-menu');
   const selected=progress.selectedFleetShip,starter=JSON.stringify(getItem(STARTER_KEY));
   yardRoom.mode='desk';await clickOnce(()=>roomAction('use-ship'));
   assert(roomLabel({mesh:'SCREEN_ACTION_3',command:'use-ship'})==='Shop','3D label');
   assert(!byId('use-ship').disabled && byId('use-ship').textContent==='Shop','HTML label');
   assert(selected===progress.selectedFleetShip && starter===JSON.stringify(getItem(STARTER_KEY)),'Shop entry changed ship');
   while(enteringStore)await new Promise(resolve=>setTimeout(resolve,50));
   for(let visit=0;visit<2;visit++){
     if(visit)await visitOutfitters();
     gameAudio.tick();await gameAudio.playing;
     assert(gameAudio.current==='exchange' && gameAudio.music.src.endsWith('/echobrainz-casino-funk-584685.mp3') &&
       gameAudio.music.readyState>=2 && !gameAudio.music.paused && gameAudio.music.loop && !gameAudio.lobbySource,'Shop track');
     exitOutfitters();gameAudio.tick();
     assert(gameAudio.current==='lobby' && gameAudio.music.paused && gameAudio.lobbySource?.loop,'Shop exit music');
   }
   yardRoom.mode=originalMode;
   assert(!achievementList.some(a=>a.id==='first-animal'),'Animal achievement still present');
   feedback.queue=[];feedback.floatQueue=[];
   showSavedFeedback([{category:'wildlife',id:'quiet-test',name:'Quiet creature',amount:5}],[]);
   assert(!feedback.queue.length && !feedback.floatQueue.length,'Bestiary is still spamming');
   return {lobbySeconds:lobbyLength,loopEnd:gameAudio.lobbySource.loopEnd,clickSeconds:gameAudio.clickBuffer.duration,tracks,stormPeak:peak,htmlAnd3DClicks:true,noDuplicateClicks:true,shopEntry:true,quietBestiary:true};
 }
 console.log(await ev('('+checkAudioControls.toString()+')()'));
 async function checkHitSound(){
   await playFromYard(false,true);noLoop();await gameAudio.unlock();
   if(!gameAudio.hitBuffer || gameAudio.hitBuffer.duration<=0)throw Error('Hit recording did not decode');
   ship.shieldCharges=0;ship.cooldown=0;
   const hp=ship.health,count=gameAudio.hitCount || 0;
   const asteroid=new Asteroid('rock',ship.position.x,ship.position.y,ship.position.z);
   asteroids.push(asteroid);updateAsteroids(0);
   if(ship.health!==hp-1 || gameAudio.hitCount!==count+1 || !asteroid.hitShip)throw Error('Asteroid impact did not sound once');
   damageRushShip();
   if(gameAudio.hitCount!==count+1 || ship.health!==hp-1)throw Error('Cooldown repeated damage audio');
   ship.cooldown=0;ship.shieldCharges=1;
   damageRushShip();
   if(ship.health!==hp-1 || ship.shieldCharges!==0 || gameAudio.hitCount!==count+2)throw Error('Shield impact audio');
   return {duration:gameAudio.hitBuffer.duration,asteroid:true,shield:true,cooldown:true};
 }
 console.log('Hit sound',await ev('('+checkHitSound.toString()+')()'));

 if(runtimeErrors.length)throw Error('Unexpected browser errors: '+runtimeErrors.join('\n'));
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>c.kill());
