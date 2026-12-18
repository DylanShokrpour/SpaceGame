const fs=require('fs'),os=require('os'),path=require('path'),{pathToFileURL}=require('url'),{spawn}=require('child_process');
const c=spawn(process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',['--headless=new','--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader','--allow-file-access-from-files','--remote-debugging-pipe','--user-data-dir='+path.join(os.tmpdir(),'pp2-'+Date.now())],{stdio:['ignore','ignore','ignore','pipe','pipe']});
let buffer='',next=0,pending=new Map();
c.stdio[4].on('data',b=>{buffer+=b;let i;while((i=buffer.indexOf('\0'))>=0){let m=JSON.parse(buffer.slice(0,i));buffer=buffer.slice(i+1);if(pending.has(m.id)){pending.get(m.id)(m);pending.delete(m.id);}if(m.method==='Fetch.requestPaused')send('Fetch.failRequest',{requestId:m.params.requestId,errorReason:'Failed'},m.sessionId);if(m.method==='Runtime.consoleAPICalled' && ['warning','error'].includes(m.params.type))console.log('CONSOLE',m.params.args.map(a=>a.value||a.description).join(' ').slice(0,600));if(m.method==='Runtime.exceptionThrown')console.log('EXCEPTION',m.params.exceptionDetails.exception?.description);}});
function send(method,params={},sessionId){return new Promise(resolve=>{pending.set(++next,resolve);c.stdio[3].write(JSON.stringify({id:next,method,params,sessionId})+'\0');});}
(async()=>{
 const t=await send('Target.createTarget',{url:'about:blank'}),s=(await send('Target.attachToTarget',{targetId:t.result.targetId,flatten:true})).result.sessionId;
 async function ev(code){const m=(await send('Runtime.evaluate',{expression:code,awaitPromise:true,returnByValue:true},s)).result;if(m.exceptionDetails)throw Error(m.exceptionDetails.exception?.description||m.exceptionDetails.text);return m.result.value;}
 await send('Runtime.enable',{},s);const url=(process.env.PLANET_TEST_URL || pathToFileURL(path.resolve(__dirname,'../index.html')).href)+'?universeDev';
 await send('Page.navigate',{url},s);
 async function wait(expr){for(let i=0;i<240;i++){try{if(await ev(expr))return;}catch(e){if(i===239)throw e;}await new Promise(r=>setTimeout(r,150));}console.log(await ev('[document.title,document.body.innerText.slice(0,400),typeof yardRoom,typeof yardRoom===\u0022object\u0022 && yardRoom?.active]'));throw Error(expr);}
 await wait("typeof yardRoom!=='undefined' && !!yardRoom?.atlas?.screen");


 async function checkHubStartup(){
   const assert=(ok,why)=>{if(!ok)throw Error(why);};
   assert(gameReady && gameAudio instanceof GameAudio && yardRoom.active,'Core initialization did not complete');
   assert(byId('startup').hidden && getComputedStyle(byId('shipyard')).display==='none','Old menu or loading screen obstructs the hub');
   assert(!byId('ship-view') && !byId('camera-view'),'Obsolete preview UI still exists');
   assert(document.querySelectorAll('canvas[data-engine]').length===1,'Hub should use only the A-Frame renderer');
   assert(yardRoom.records?.texture.image.width>0,'Front gate record display missing');
   assert([...document.scripts].filter(s=>s.src).every(s=>new URL(s.src).searchParams.has('v')),'Scripts must bypass the old cached release');
   byId('yard-controls').click();
   assert(getComputedStyle(byId('shipyard')).display!=='none' && byId('yard-controls').getAttribute('aria-expanded')==='true','Settings do not open');
   assert(byId('survey-world').options.length===10 && byId('upgrade-path').options.length>0,'Settings lost their game bindings');
   byId('shipyard').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape'}));
   assert(getComputedStyle(byId('shipyard')).display==='none','Escape did not close Settings');
   byId('yard-controls').click();byId('close-yard-controls').click();
   assert(getComputedStyle(byId('shipyard')).display==='none' && yardRoom.active,'Back button did not return to the hub');
   return {startup:true,oneRenderer:true,versionedScripts:true,settings:true};
 }
 console.log('Hub startup',await ev('('+checkHubStartup.toString()+')()'));

 async function checkMergedFlow(){
   noLoop();await playFromYard(false,true);noLoop();
   function frame(expected){
     const calls={phenomena:0,chase:0,stars:0,coins:0,planets:0,survey:0,hud:0,ship:0};
     const old={updatePhenomena,updateChase,recycleStars,updateCoins,advanceSurvey,updateHud,
       planets:rushGame.updatePlanets,ship:ship.update};
     const wrap=(key,fn)=>function(...args){calls[key]++;return fn.apply(this,args);};
     updatePhenomena=wrap('phenomena',old.updatePhenomena);updateChase=wrap('chase',old.updateChase);
     recycleStars=wrap('stars',old.recycleStars);updateCoins=wrap('coins',old.updateCoins);
     advanceSurvey=wrap('survey',old.advanceSurvey);updateHud=wrap('hud',old.updateHud);
     rushGame.updatePlanets=wrap('planets',old.planets);ship.update=wrap('ship',old.ship);
     try{draw();}finally{
       updatePhenomena=old.updatePhenomena;updateChase=old.updateChase;recycleStars=old.recycleStars;
       updateCoins=old.updateCoins;advanceSurvey=old.advanceSurvey;updateHud=old.updateHud;
       rushGame.updatePlanets=old.planets;ship.update=old.ship;
     }
     for(const [key,value] of Object.entries(expected))if(calls[key]!==value)throw Error(key+' calls: '+JSON.stringify(calls));
     return calls;
   }
   nextPhenomenon=1e9;chaseRun=ship;nextChaseDistance=1e9;
   const normal=frame({phenomena:1,chase:1,ship:1,stars:1,coins:1,planets:1,survey:1,hud:1});
   const rocks=rushGame.crossing?.rocks;
   if(rocks?.length!==3 || rocks[2].distance-rocks[0].distance>24)throw Error('Crossing spacing');
   rushGame.clearPlanets();
   const hazard=new Planet(PLANET_MODELS[0],ship.position.x,ship.position.y,ship.position.z-55,6);
   planets.push(hazard);
   for(let i=0;i<600 && !hazard.ability;i++)await new Promise(r=>setTimeout(r,10));
   if(!hazard.ability)throw Error('Hazard did not load');
   // With draw paused, refresh the crossing transforms before raycasting.
   rushGame.crossing.root.updateMatrixWorld(true);
   battleTrigger=true;
   for(let i=0;i<100 && hazard.hp;i++)cannon.tick(1/30);
   battleTrigger=false;
   const debris=cannon.effects.find(e=>e instanceof PlanetBreak);
   if(hazard.hp || planets.includes(hazard) || !(debris?.root.children.length>1))throw Error('Planet breakup failed');
   cannon.clear();
   function testHeat(){
     battleTrigger=true;
     for(let i=0;i<120 && !cannon.locked;i++)cannon.tick(1/60);
     feedback.tick(.01);
     if(!cannon.locked || cannon.heat!==10 || !byId('cannon-heat').textContent.includes('OVERHEATED'))throw Error('No heat lockout');
     for(let i=0;i<180;i++)cannon.tick(1/60);
     if(!cannon.locked || bolts.length)throw Error('Fired during cooldown');
     for(let i=0;i<90;i++)cannon.tick(1/60);
     if(cannon.locked || !cannon.releaseNeeded || bolts.length)throw Error('Held trigger bypassed rearm');
     battleTrigger=false;cannon.tick(.02);
     battleTrigger=true;cannon.tick(.02);
     if(cannon.heat!==1 || bolts.length!==1)throw Error('Cannon did not rearm');
     battleTrigger=false;
     for(let i=0;i<60;i++)cannon.tick(1/60);
     if(cannon.heat!==0)throw Error('Short burst did not cool');
     cannon.clear();
   }
   testHeat();
   const coin=new Coin(ship.position.x,ship.position.y,ship.position.z);coins.push(coin);
   // The coin under the ship can be collected on the first frame after escape.
   const ahead=new Coin(ship.position.x,ship.position.y,ship.position.z-30);coins.push(ahead);
   startChase(1);
   const pursuit=frame({phenomena:1,chase:1,ship:1,stars:1,coins:0,planets:0,survey:0,hud:1});
   updateSpaceFade(FADE_TIME);
   if(coin.collected || coin.mesh.visible)throw Error('Normal coin did not pause/hide');
   chaseTimer=WARNING_TIME;updateChase(.01);
   testHeat();
   const rock=new Asteroid('rock',ship.position.x,ship.position.y,ship.position.z-8);asteroids.push(rock);
   const bolt=new Bolt(rock.getX(),rock.getY(),rock.getZ(),rock.getX(),rock.getY(),rock.getZ()-10);
   bolts.push(bolt);const rockHP=rock.health;updateBolts(0);
   if(rock.health!==rockHP-1)throw Error('Player blaster did not damage asteroid');
   const enemy=pirates[0],enemyHP=enemy.health;
   bolts.push(new Bolt(enemy.getX(),enemy.getY(),enemy.getZ(),enemy.getX(),enemy.getY(),enemy.getZ()-10));
   updateBolts(0);
   if(enemy.health!==enemyHP-1)throw Error('Player blaster did not damage pirate');
   const shot=new PirateShot(enemy);shot.shape.group.position.copy(ship.position);shots.push(shot);
   const health=ship.health;ship.cooldown=0;updateShots(0);
   if(ship.health!==health-1)throw Error('Pirate shot did not damage ship');
   chaseTimer=CHASE_LENGTH+1;
   frame({chase:1,ship:1,stars:1,coins:1,planets:1,survey:1,hud:1});
   updateSpaceFade(FADE_TIME);
   if(chaseActive || !ahead.mesh.visible)throw Error('Escape did not resume normal space');
   await survey.begin();survey.update(9);
   const distance=ship.distance;
   const surface=frame({phenomena:1,chase:0,ship:0,stars:0,coins:0,planets:0,survey:1,hud:1});
   if(ship.distance!==distance || !survey.active)throw Error('Flight advanced during survey');
   if(getComputedStyle(byId('survey-hud')).display==='none')throw Error('Survey HUD stayed hidden after chase');
   await openShipyard();draw();await playFromYard(false,true);noLoop();
   startChase(1);draw();restartRun();
   if(chaseActive || pirates.length || shots.length || bolts.length || asteroids.length || cameraAmount!==0 || ship.health!==ship.maxHealth)throw Error('Restart left chase state');
   startChase(1);draw();await openShipyard();draw();
   if(chaseActive || pirates.length || cameraAmount!==0 || !shipyardOpen)throw Error('Shipyard left chase state');
   await playFromYard(false,true);noLoop();startChase(1);ship.health=0;draw();
   if(chaseActive || pirates.length || cameraAmount!==0)throw Error('Game over left chase state');
   ship.health=ship.maxHealth;restartRun();
   return {normal,pursuit,surface,combat:true,escape:true,restart:true,shipyard:true,gameOver:true};
 }
 console.log(await ev('('+checkMergedFlow.toString()+')()'));
 // A missing p5 script fails before the body exists: preserve that error until DOM readiness.
 await send('Page.navigate',{url:'about:blank'},s);
 await wait("location.href==='about:blank'");
 await send('Fetch.enable',{patterns:[{urlPattern:'*vendor/p5.min.js*',requestStage:'Request'}]},s);
 await send('Page.navigate',{url},s);
 await wait("document.getElementById('startup')?.dataset.failed==='true' && !document.getElementById('startup-retry').hidden");
 const failed=await ev("({message:byId('startup-message').textContent,oldMenuHidden:getComputedStyle(byId('shipyard')).display==='none'})");
 if(!failed.message.includes('p5.min.js') || !failed.oldMenuHidden)throw Error('Missing script did not show a usable loading error: '+JSON.stringify(failed));
 console.log('Missing-script recovery UI',failed);
 await send('Fetch.disable',{},s);
 await send('Page.navigate',{url},s);
 await wait("typeof yardRoom!=='undefined' && !!yardRoom?.atlas?.screen && document.getElementById('startup').hidden");
 console.log('Reload recovered the 3D hub');
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>c.kill());
