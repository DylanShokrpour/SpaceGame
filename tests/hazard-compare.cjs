const fs=require('fs'),os=require('os'),path=require('path'),{pathToFileURL}=require('url'),{spawn}=require('child_process');
const c=spawn(process.env.CHROME_PATH || 'C:/Program Files/Google/Chrome/Application/chrome.exe',['--headless=new','--no-sandbox','--use-angle=swiftshader','--enable-unsafe-swiftshader','--allow-file-access-from-files','--remote-debugging-pipe','--user-data-dir='+path.join(os.tmpdir(),'pp2-'+Date.now())],{stdio:['ignore','ignore','ignore','pipe','pipe']});
let buffer='',next=0,pending=new Map();
c.stdio[4].on('data',b=>{buffer+=b;let i;while((i=buffer.indexOf('\0'))>=0){let m=JSON.parse(buffer.slice(0,i));buffer=buffer.slice(i+1);if(pending.has(m.id)){pending.get(m.id)(m);pending.delete(m.id);}if(m.method==='Runtime.consoleAPICalled' && ['warning','error'].includes(m.params.type))console.log('CONSOLE',m.params.args.map(a=>a.value||a.description).join(' ').slice(0,600));if(m.method==='Runtime.exceptionThrown')console.log('EXCEPTION',m.params.exceptionDetails.exception?.description);}});
function send(method,params={},sessionId){return new Promise(resolve=>{pending.set(++next,resolve);c.stdio[3].write(JSON.stringify({id:next,method,params,sessionId})+'\0');});}
(async()=>{
 const t=await send('Target.createTarget',{url:'about:blank'}),s=(await send('Target.attachToTarget',{targetId:t.result.targetId,flatten:true})).result.sessionId;
 async function ev(code){const m=(await send('Runtime.evaluate',{expression:code,awaitPromise:true,returnByValue:true},s)).result;if(m.exceptionDetails)throw Error(m.exceptionDetails.exception?.description||m.exceptionDetails.text);return m.result.value;}
 await send('Runtime.enable',{},s);const url=(process.env.PLANET_TEST_URL || pathToFileURL(path.resolve(__dirname,'../../NYU-PlanetParade-Upload/PlanetParade/index.html')).href)+'?universeDev';
 await send('Page.navigate',{url},s);
 async function wait(expr){for(let i=0;i<240;i++){try{if(await ev(expr))return;}catch(e){if(i===239)throw e;}await new Promise(r=>setTimeout(r,150));}console.log(await ev('[document.title,document.body.innerText.slice(0,400),typeof yardRoom,typeof yardRoom===\u0022object\u0022 && yardRoom?.active]'));throw Error(expr);}
 await wait("typeof yardRoom!=='undefined' && !!yardRoom?.atlas?.screen");
 async function renderPair(name,source){
  const def=PLANET_MODELS.find(p=>p.path.endsWith('/'+name+'.glb'));
  const renderer=world.scene.renderer, old=renderer.getRenderTarget(), target=new THREE.WebGLRenderTarget(256,256);
  const versions=[], colorBytes=[], fixedNodes=[];
  try {
   for(const path of [source+def.path,def.path]){
    const model=await planetLoader.parseAsync(await (await fetch(path)).arrayBuffer(),'');
    if(path===def.path)cacheFixedHazardTransforms(model.scene,model.animations);
    let fixed=0;
    model.scene.traverse(node=>{if(!node.matrixAutoUpdate)fixed++;});
    fixedNodes.push(fixed);
    const buffers=new Set();
    model.scene.traverse(node=>{
     const color=node.geometry?.getAttribute("color");
     if(color)buffers.add(color.isInterleavedBufferAttribute ? color.data.array : color.array);
    });
    colorBytes.push([...buffers].reduce((sum,array)=>sum+array.byteLength,0));
    const scene=new THREE.Scene(), light=new THREE.DirectionalLight(0xffffff,2);
    scene.background=new THREE.Color(0x182632);light.position.set(4,5,2);
    scene.add(model.scene,light,new THREE.HemisphereLight(0xffffff,0x888888,2));
    const bounds=new THREE.Box3().setFromObject(model.scene).getBoundingSphere(new THREE.Sphere());
    const camera=new THREE.PerspectiveCamera(36,1,bounds.radius*.01,bounds.radius*10);
    camera.position.copy(bounds.center).addScaledVector(new THREE.Vector3(1,.4,2).normalize(),bounds.radius*3.2);
    camera.lookAt(bounds.center);
    const mixer=new THREE.AnimationMixer(model.scene);mixer.clipAction(model.animations[0]).play();
    const groups=Planet.prototype.bindBodyShapes.call({model:def,mesh:model.scene});
    const frames=[];
    for(const t of [0,.37,.73]){
     mixer.setTime(model.animations[0].duration*t);
     renderer.setRenderTarget(target);renderer.render(scene,camera);
     const pixels=new Uint8Array(256*256*4);
     renderer.readRenderTargetPixels(target,0,0,256,256,pixels);
     frames.push({pixels,nodes:JSON.stringify([...groups.keys()].map(n=>n.matrixWorld.toArray()))});
    }
    versions.push(frames);
   }
  }finally{renderer.setRenderTarget(old);target.dispose();}
  let worst=0;
  for(let t=0;t<3;t++){
   const [a,b]=versions.map(frames=>frames[t]);let changed=0,visible=0;
   if(a.nodes!==b.nodes)throw Error(name+' collision transform');
   for(let i=0;i<a.pixels.length;i+=4){
    if([0,1,2].some(k=>a.pixels[i+k]!==a.pixels[k]))visible++;
    if([0,1,2].some(k=>Math.abs(a.pixels[i+k]-b.pixels[i+k])>8))changed++;
   }
   if(visible<1000 || changed/visible>.03)throw Error(name+' '+changed+'/'+visible);
   worst=Math.max(worst,changed/visible);
  }
  return {name,worst,colorBytes,fixedNodes};
 }
 const source=pathToFileURL(path.resolve(__dirname,'..')+path.sep).href;
 for(const name of ['shywood','snapdragon','mirage-mesa','braided-vines'])
  console.log(await ev('('+renderPair.toString()+')('+JSON.stringify(name)+','+JSON.stringify(source)+')'));
})().catch(e=>{console.error(e);process.exitCode=1;}).finally(()=>c.kill());
