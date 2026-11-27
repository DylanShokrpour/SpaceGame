// Capture both views with the game geometry, lighting profile and vegetation loader.
async function compareSurveys(){
  const renderer=new THREE.WebGLRenderer({antialias:true});
  renderer.setSize(440,268);
  renderer.toneMapping=THREE.ACESFilmicToneMapping;
  let completed=0;
  for(const [themeId,count] of [['LushForest',6],['AlienWilderness',2]]){
    const theme=SurveyGeography.themes.find(t=>t.id===themeId),seen=new Set();
    for(let i=1;seen.size<count;i++){
      const code='Parade-'+String(i).padStart(2,'0');
      const palette=generatePlanetPalette(SurveyGeography.hash(themeId+'/'+code),theme);
      if(seen.has(palette.name) || (themeId==='AlienWilderness' && !['Amethyst','Coral'].includes(palette.name))) continue;
      seen.add(palette.name);
      document.querySelector('output').textContent='Rendering '+theme.name+' · '+code;
      await new Promise(requestAnimationFrame);
      const globe=new SurveyGeography.Globe(theme,code);
      globe.prepareLanding();
      const scene=new THREE.Scene(),terrain=new SurveyTerrain(globe);
      scene.add(terrain.group);
      const art=new SurveyDressing(globe,scene);
      await art.ready;
      if(!art.art) throw Error('Surface model catalogue unavailable');
      const camera=new THREE.PerspectiveCamera(56,440/268,.15,globe.radius*6);
      // Find a walkable inland viewpoint near touchdown so the camera can see the forest.
      const n=globe.spawn.clone(),east=globe.forward.clone().cross(n);
      let best=Infinity;
      for(let k=0;k<96;k++){
        const trial=globe.spawn.clone().addScaledVector(east,(SurveyGeography.random(globe.seed,k,7)-.5)*360/globe.radius)
          .addScaledVector(globe.forward,(SurveyGeography.random(globe.seed,k,9)-.5)*360/globe.radius).normalize();
        const sample=globe.sample(trial),dry=sample.ground-sample.water;
        if(dry<3) continue;
        const score=Math.abs(dry-14)*.16+Math.abs(globe.height(trial.clone().addScaledVector(east,8/globe.radius).normalize())-sample.ground)
          +Math.abs(globe.height(trial.clone().addScaledVector(globe.forward,10/globe.radius).normalize())-sample.ground);
        if(score<best){best=score;n.copy(trial);}
      }
      const p=surveyLighting(globe);
      const sky=new THREE.HemisphereLight(p.fill,p.bounce,p.ambient);
      sky.position.copy(n);
      const sun=new THREE.DirectionalLight(p.sun,p.direct);
      sun.position.copy(p.direction).applyQuaternion(SurveyGeography.frame(n,globe.forward));
      scene.add(sky,sun);
      renderer.toneMappingExposure=p.exposure;
      const row=document.createElement('section'),title=document.createElement('h2'),note=document.createElement('p');
      title.textContent=theme.name+' · '+code;
      note.textContent=palette.name+' · '+globe.profile+' · '+globe.landmarks.length+' landmarks';
      const views=document.createElement('div');views.className='views';
      row.append(title,note,views);document.querySelector('main').append(row);
      function photo(label){
        renderer.render(scene,camera);
        const img=new Image();img.alt=title.textContent+', '+label;
        img.src=renderer.domElement.toDataURL();views.append(img);
      }
      for(let j=0;j<7;j++) terrain.stream(n,globe.radius*2,false);
      scene.background=new THREE.Color('#091421');
      camera.up.copy(globe.forward);camera.position.copy(n).multiplyScalar(globe.radius*2.6);camera.lookAt(0,0,0);
      photo('orbit');
      for(let j=0;j<180 && (!terrain.settled || !terrain.lastActive);j++) terrain.stream(n,4,true);
      for(const meters of [0,30,65]){
      const at=n.clone().addScaledVector(globe.forward,meters/globe.radius).normalize();
      const [face,u,v]=SurveyGeography.chart(at);
      const key=[face,Math.floor((u+1)*64),Math.floor((v+1)*64)].join('/');
      if(art.cells.has(key)) continue;
      const cell=art.buildCell(face,Math.min(127,Math.floor((u+1)*64)),Math.min(127,Math.floor((v+1)*64)),new THREE.Vector3());
      art.cells.set(key,cell);
      }
      while(art.planting.length){if(art.planting[0]()) art.planting.shift();}
      await Promise.all([...art.art.templates.values()].map(entry=>entry.ready));
      await new Promise(resolve=>setTimeout(resolve,0));
      scene.background=new THREE.Color(p.haze);scene.fog=new THREE.FogExp2(p.haze,p.fog);
      camera.up.copy(n);
      // Check the foreground before taking a picture inside a large trunk or canopy.
      scene.updateMatrixWorld(true);
      const props=[...art.cells.values()].map(c=>c.group);
      const ray=new THREE.Raycaster();ray.far=12;
      let clear=false;
      for(const height of [4,7,11]){
        camera.position.copy(n).multiplyScalar(globe.radius+Math.max(terrain.ground(n),globe.sample(n).water)+height);
        for(const angle of [0,.65,-.65,1.4,-1.4,Math.PI]){
          const heading=globe.forward.clone().applyAxisAngle(n,angle).addScaledVector(n,-.10).normalize();
          camera.lookAt(camera.position.clone().add(heading));
          ray.set(camera.position,heading);
          if(!ray.intersectObjects(props,true).length){clear=true;break;}
        }
        if(clear) break;
      }
      photo('landing site');
      art.dispose();terrain.dispose();renderer.renderLists.dispose();
      completed++;
    }
  }
  renderer.dispose();document.querySelector('output').textContent=completed+' planets rendered.';
}
if(new URLSearchParams(location.search).has('render')) compareSurveys().catch(error=>{document.querySelector('output').textContent=error.message;console.error(error);});
