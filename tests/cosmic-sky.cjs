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
 await wait("typeof yardRoom!=='undefined' && !!yardRoom?.atlas?.screen && yardRoom.stands?.every(s=>s.model) && document.getElementById('startup').hidden");
 async function checkSky(){
  noLoop();
  document.querySelector('dialog[open]')?.close();
  await playFromYard(false,true);
  for(let i=0;i<200&&!cosmicSky?.visible;i++)await new Promise(resolve=>setTimeout(resolve,25));
  if(!cosmicSky?.visible || cosmicSky.parent!==world.scene.object3D)throw Error('Sky unavailable');
  const tex=cosmicSky.material.uniforms.panorama.value;
  if(tex.image.width!==tex.image.height*2||tex.colorSpace!==THREE.SRGBColorSpace)throw Error('Sky texture');
  const canvas=document.createElement('canvas');
  const ctx=canvas.getContext('2d',{willReadFrequently:true});
  canvas.width=tex.image.width;canvas.height=tex.image.height;
  ctx.drawImage(tex.image,0,0);
  const edge=x=>ctx.getImageData(x,0,1,canvas.height).data;
  const left=edge(0),right=edge(canvas.width-1);
  let contrast=0;
  for(let i=0;i<left.length;i++)contrast+=Math.abs(left[i]-right[i]);
  if(contrast/(3*canvas.height)>5)throw Error('Visible longitude seam');
  const renderer=new THREE.WebGLRenderer({preserveDrawingBuffer:true});
  renderer.setSize(1200,675);
  const view=new THREE.Scene(),cam=new THREE.PerspectiveCamera(84,1200/675,.1,500);
  view.add(cosmicSky.clone());
  function render(){
    renderer.render(view,cam);
    return renderer.domElement.toDataURL('image/jpeg',.94);
  }
  const image=render();
  cam.position.set(500,70,-4000);
  if(image!==render())throw Error('Sky moved');
  cam.rotation.y=Math.PI;
  if(image===render())throw Error('Sky missing or locked to view');
  cam.rotation.x=Math.PI/2;
  const top=render();
  cam.rotation.x=-Math.PI/2;
  if(top===render())throw Error('Missing polar views');
  renderer.dispose();
  randomSeed(209);
  const pirate=new Pirate(1,0);
  let hits=0;
  for(let i=0;i<60;i++){
    const shot=new PirateShot({getX:()=>ship.position.x+6,getY:()=>ship.position.y,getZ:()=>ship.position.z-12});
    const z=ship.position.z;
    for(let j=0;j<100;j++){
      shot.move(1/60);ship.position.z-=shipSpeed()/60;
      if(shot.hitsShip()){hits++;break;}
    }
    ship.position.z=z;world.remove(shot.shape);
  }
  if(hits===60 || hits===0)throw Error('Shot spread '+hits);
  pirate.body.setPosition(ship.position.x+6,ship.position.y,ship.position.z-10);
  pirate.fireTimer=0;
  if(!pirate.readyToFire()||pirate.fireTimer<3.1||pirate.fireTimer>4.3)throw Error('Reload');
  world.remove(pirate.body);
  await openShipyard();
  if(cosmicSky.visible)throw Error('Sky in hub');
  return {image,hits,size:tex.image.width};
 }
 const {image,hits,size}=await ev('('+checkSky.toString()+')()');
 if(process.argv[2])fs.writeFileSync(process.argv[2],Buffer.from(image.split(',')[1],'base64'));
 console.log({hits,outOf:60,size});
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>c.kill());
