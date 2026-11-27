// Waves use planet-local metres and seconds. A direction has three components so
// the phase stays continuous at cube-face edges and the longitude seam.
function surveyWaves(globe){
  const key=SurveyGeography.hash(globe.seed+'/ocean-v1');
  const rand=i=>SurveyGeography.random(key,i,17);
  const bias={Stormlands:.25,TropicalCoast:-.08,DrownedKingdom:.10};
  const energy=THREE.MathUtils.clamp(rand(1)+(bias[globe.theme.id] || 0),0,1);
  const state=Math.min(3,Math.floor(energy*4));
  const height=.14+2.45*energy**1.65;
  const length=19+45*energy+rand(3)*12;
  const heading=rand(4)*Math.PI*2;
  const waves=[1,.59,.34].map((scale,i)=>{
    const angle=heading+[0,.83,-.61][i]+rand(7+i)*.32;
    const direction=new THREE.Vector3(Math.cos(angle),rand(11+i)*1.8-.9,Math.sin(angle)).normalize();
    const frequency=2*Math.PI/(length*scale);
    return new THREE.Vector4(direction.x*frequency,direction.y*frequency,direction.z*frequency,
      Math.sqrt(9.81*frequency)*(.79+.43*rand(15+i)));
  });
  return {waves,height,state,fetch:surveyFetchGrid(globe.rivers?.grid),chop:.06+.23*rand(20),ripple:.22+.47*energy+.14*rand(21),foam:.25+.64*energy};
}

// Approximate wind shelter using the drainage grid. A bay surrounded by land
// has less open water in the eight surrounding directions than an offshore site.
function surveyFetchGrid(grid){
  if(!grid) return null;
  const {raw,rows,width}=grid,values=new Uint8Array(raw.length);
  for(let y=0;y<rows;y++) for(let x=0;x<width;x++){
    let open=0;
    for(let j=-1;j<=1;j++) for(let i=-1;i<=1;i++){
      if(!i && !j) continue;
      const col=(x+i*2+width)%width,row=Math.max(0,Math.min(rows-1,y+j*2));
      if(raw[row*width+col]<0)open++;
    }
    values[y*width+x]=open;
  }
  return {values,rows,width};
}
function surveyExposure(grid,n){
  if(!grid)return 1;
  const x=(Math.atan2(n.x,n.z)/(2*Math.PI)+1)*grid.width;
  const y=THREE.MathUtils.clamp((Math.asin(THREE.MathUtils.clamp(n.y,-1,1))/Math.PI+.5)*grid.rows-.5,0,grid.rows-1);
  const at=(i,j)=>grid.values[Math.min(grid.rows-1,Math.floor(y)+j)*grid.width+(Math.floor(x)+i)%grid.width];
  const fx=x%1,fy=y%1;
  return .24+.76*THREE.MathUtils.lerp(THREE.MathUtils.lerp(at(0,0),at(1,0),fx),THREE.MathUtils.lerp(at(0,1),at(1,1),fx),fy)/8;
}

function surveyWaterEnvelope(sample,lava){
  const depth=sample.water-sample.ground;
  const shore=SurveyGeography.smooth(0,1.8,depth);
  const open=SurveyGeography.smooth(2,17,depth);
  let bodyScale=1;
  if(sample.water>0) bodyScale=(sample.flow || sample.rapid) ? .018 : .065;
  return shore*(.12+.88*open)*bodyScale*(lava?.06:1);
}

// The CPU query uses the same three phases, weights and crest shape as the vertex shader.
function surveyWaterHeight(globe,profile,normal,time,strength=1){
  const sample=globe.sample(normal);
  if(sample.ground>=sample.water) return null;
  let sum=0;
  const radius=globe.radius+sample.water;
  profile.waves.forEach((w,i)=>{
    const phase=radius*(normal.x*w.x+normal.y*w.y+normal.z*w.z)-w.w*time;
    sum+=[.62,.27,.11][i]*(Math.sin(phase)-profile.chop*Math.cos(2*phase));
  });
  const exposure=sample.water===0?surveyExposure(profile.fetch,normal):1;
  return sample.water+sum*profile.height*strength*exposure*surveyWaterEnvelope(sample,globe.theme.id==='VolcanicBadlands');
}

function surveyWaterMaterial(globe,profile){
  const color=hex=>new THREE.Color(hex),pigment=color(globe.palette.water);
  const theme=globe.theme.id, lighting=surveyLighting(globe);
  const shallow=color('#39ebce').lerp(pigment,.26),deep=color('#0865a2').lerp(pigment,.13);
  if(theme==='AlienWilderness'){
    shallow.copy(color(globe.palette.secondary)).lerp(pigment,.36);
    deep.copy(color(globe.palette.ground)).lerp(pigment,.38).multiplyScalar(.42);
  }else if(theme==='Stormlands'){
    shallow.lerp(color('#617d91'),.65);deep.lerp(color('#233c56'),.75);
  }else if(theme!=='TropicalCoast'){
    shallow.lerp(pigment,.40);deep.lerp(pigment.clone().multiplyScalar(.37),.45);
  }
  // Dreamscape sampled the nearby landscape for reflections. On the globe the
  // drainage grid already contains the uncarved terrain elevation in metres.
  const grid=globe.rivers?.grid;
  const elevations=grid?grid.raw:new Float32Array([0]);
  const bytes=new Uint8Array(elevations.length*4);
  elevations.forEach((h,i)=>{
    const packed=Math.round(THREE.MathUtils.clamp(h+512,0,2047)*31);
    bytes[i*4]=packed>>8;bytes[i*4+1]=packed&255;bytes[i*4+3]=255;
  });
  const terrainMap=new THREE.DataTexture(bytes,grid?.width || 1,grid?.rows || 1);
  terrainMap.wrapS=THREE.RepeatWrapping;terrainMap.minFilter=terrainMap.magFilter=THREE.LinearFilter;
  terrainMap.needsUpdate=true;
  const material=new THREE.ShaderMaterial({transparent:true,depthWrite:true,side:THREE.DoubleSide,fog:true,
    uniforms:THREE.UniformsUtils.merge([THREE.UniformsLib.fog,{
      time:{value:0}, wave:{value:profile.waves},amplitude:{value:profile.height},strength:{value:1},
      chop:{value:profile.chop},ripple:{value:profile.ripple},foamAmount:{value:profile.foam},
      shelf:{value:shallow.clone().lerp(deep,.48)},shallow:{value:shallow},deep:{value:deep},foam:{value:color(globe.palette.foam)},
      terrainMap:{value:null},gridWidth:{value:grid?.width || 1},radius:{value:globe.radius},
      shoreTint:{value:color(globe.palette.ground)},skyTint:{value:lighting.sky},horizon:{value:lighting.haze},sunTint:{value:lighting.sun},
      sunDir:{value:lighting.direction.clone().applyQuaternion(SurveyGeography.frame(globe.spawn,globe.forward))},
      lava:{value:theme==='VolcanicBadlands'?1:0}
    }]),
    vertexShader:`
      #include <fog_pars_vertex>
      uniform float time,amplitude,strength,chop;
      uniform vec4 wave[3];
      attribute float waterDepth,rapid,streamDistance,waveMask;
      varying vec3 site,viewPoint,slope;
      varying float depth,cascade,current;
      void main(){
        site=position; depth=waterDepth; cascade=rapid; current=streamDistance;
        float shift=0.; slope=vec3(0.);
        for(int i=0;i<3;i++){
          float phase=dot(site,wave[i].xyz)-time*wave[i].w;
          float weight=(i==0?.62:i==1?.27:.11)*amplitude*waveMask*strength;
          shift+=weight*(sin(phase)-chop*cos(2.*phase));
          slope+=weight*(cos(phase)+2.*chop*sin(2.*phase))*wave[i].xyz;
        }
        vec4 mvPosition=modelViewMatrix*vec4(site+normalize(site)*shift,1.);
        viewPoint=mvPosition.xyz;
        gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader:`
      #include <fog_pars_fragment>
      uniform mat3 normalMatrix;
      uniform sampler2D terrainMap;
      uniform float gridWidth,radius;
      uniform vec3 shoreTint;
      uniform float time,ripple,foamAmount,lava;
      uniform vec3 shelf,shallow,deep,skyTint,foam,sunTint,sunDir,horizon;
      varying vec3 site,viewPoint,slope;
      varying float depth,cascade,current;
      float hash(vec2 p){
        vec3 a=fract(p.xyx*vec3(.1031,.1030,.0973));a+=dot(a,a.yzx+33.33);return fract((a.x+a.y)*a.z);
      }
      // Dreamscape's value field returns both pigment variation and analytic slopes.
      vec3 field(vec2 p){
        vec2 i=floor(p),f=fract(p),u=f*f*(3.-2.*f),du=6.*f*(1.-f);
        float a=hash(i),b=hash(i+vec2(1,0)),c=hash(i+vec2(0,1)),d=hash(i+1.);
        float k=a-b-c+d;
        return vec3(a+(b-a)*u.x+(c-a)*u.y+k*u.x*u.y,du*vec2(b-a+k*u.y,c-a+k*u.x));
      }
      void main(){
        vec3 up=normalize(site);
        const vec3 U=vec3(.80,.0,.60),V=vec3(-.36,.80,.48);
        vec2 p=vec2(dot(site,U),dot(site,V));
        vec3 broad=field(p*.095+time*vec2(-.06,.035));
        vec2 uv=p*vec2(.37,.68)+broad.yz*.36+time*vec2(.16,-.20);
        vec3 rip=field(uv);
        float detail=1.-smoothstep(.18,1.1,max(fwidth(uv.x),fwidth(uv.y)));
        // A second projection takes over where the first plane is edge-on.
        // This keeps round ripples from stretching into stripes near its equator.
        const vec3 B=vec3(-.48,-.60,.64);
        float blend=1.-smoothstep(.16,.65,abs(dot(up,B)));
        vec2 q=vec2(dot(site,B),dot(site,V));
        vec2 uv2=q*vec2(.47,.58)+broad.z*.63+time*vec2(-.15,.20);
        vec3 second=field(uv2);
        vec2 uv3=vec2(dot(site,B),dot(site,U))*.55+broad.y*.63+time*vec2(.18,.12);
        vec3 third=field(uv3);
        float sideMix=smoothstep(-.24,.24,abs(dot(up,V))-abs(dot(up,U)));
        float detail2=1.-smoothstep(.18,1.1,max(fwidth(uv2.x),fwidth(uv2.y)));
        float detail3=1.-smoothstep(.18,1.1,max(fwidth(uv3.x),fwidth(uv3.y)));
        vec3 gradient=mix(detail*(U*rip.y*.23+V*rip.z*.28),
          mix(detail2*(B*second.y*.23+V*second.z*.28),detail3*(B*third.y*.23+U*third.z*.28),sideMix),blend);
        vec3 grad=slope+ripple*gradient;
        rip=mix(rip,mix(second,third,sideMix),blend); detail=mix(detail,mix(detail2,detail3,sideMix),blend);
        vec3 normal=normalize(normalMatrix*normalize(up-grad+up*dot(up,grad)));
        vec3 eye=normalize(-viewPoint),sun=normalize(normalMatrix*sunDir);
        float dye=1.-exp(-max(0.,depth)*.37);
        vec3 body=mix(shallow,deep,smoothstep(.04,.94,dye))*(.92+.12*broad.x);
        // At orbital pixel footprints the continental shelf reads over tens of
        // metres of depth. Keep the original optical response at playing distance.
        float orbital=smoothstep(2.,20.,length(fwidth(site)));
        vec3 offshore=mix(shallow,shelf,smoothstep(0.,21.,depth));
        offshore=mix(offshore,deep,smoothstep(17.,85.,depth));
        float daylight=dot(up,normalize(sunDir));
        body=mix(body,offshore*(.48+.65*smoothstep(-.42,.82,daylight)),orbital);
        float arc=abs(rip.x+.24*broad.x-.60);
        body+=shallow*(1.-smoothstep(.015,.065+fwidth(arc),arc))*exp(-depth*.72)*detail*.28;
        float facing=abs(dot(eye,normal)),fresnel=.065+.46*pow(1.-facing,3.);
        vec3 reflectRay=reflect(-eye,normal);
        vec3 reflected=mix(horizon*.72,skyTint,smoothstep(0.,.72,dot(reflectRay,normalize(normalMatrix*up))));
        // Rotate the view-space reflection back into the local planet frame.
        vec3 ray=normalize(reflectRay*normalMatrix);
        float shade=0.;
        if(gridWidth>1. && detail>.01){
          for(int i=0;i<3;i++){
            vec3 probe=site+ray*(8.*pow(3.,float(i)));
            vec3 dir=normalize(probe);
            vec2 mapUV=vec2(atan(dir.x,dir.z)/6.283185+.5/gridWidth,asin(clamp(dir.y,-1.,1.))/3.14159+.5);
            vec2 packedHeight=texture2D(terrainMap,mapUV).rg*255.;
            float land=dot(packedHeight,vec2(256.,1.))/31.-512.;
            shade=max(shade,smoothstep(1.,9.,land-(length(probe)-radius)));
          }
        }
        reflected=mix(reflected,shoreTint*.37,shade*.66*detail);
        float spec=max(0.,dot(normal,normalize(eye+sun)));
        vec3 water=mix(body,reflected,fresnel)+sunTint*(.12*pow(spec,22.)+.65*pow(spec,150.)*detail*smoothstep(.24,.78,rip.x));
        float glint=1.-smoothstep(.018,.095+fwidth(rip.x),abs(rip.x-.61));
        float broken=smoothstep(.48,.76,field(p*1.42+vec2(.26,-.32)*time+broad.yz).x);
        water+=mix(shallow,foam,.48)*glint*broken*smoothstep(.35,.70,broad.x)*detail*.25;
        float fringe=(1.-smoothstep(.04,.66+.22*sin(time*.8+broad.x*6.),depth))*smoothstep(.23,.73,rip.x);
        float caps=smoothstep(.69,.91,rip.x)*smoothstep(.63,.86,broad.x)*foamAmount*.38;
        water=mix(water,foam,detail*clamp(fringe*.8+caps,0.,.9));
        if(current>0. && cascade<.9){
          float drift=field(vec2(current*.31-time*.62,broad.x*2.+rip.x*.61)).x;
          water=mix(water,mix(shallow,foam,.34),detail*smoothstep(0.,3.,current)*smoothstep(.52,.87,drift)*.25);
        }
        // Falling reaches use vertical advection and foamy lanes down the drop.
        if(cascade>.01){
          float slide=length(site)+time*4.;
          float strand=field(p*1.22+vec2(.07,-.12)*slide+broad.yz*.36).x;
          float silk=field(vec2(dot(p,vec2(3.7,-2.9))+strand*1.3,slide*.32)).x;
          water=mix(water,mix(shallow,foam,.22+.72*smoothstep(.27,.83,strand*.6+silk*.4)),cascade);
        }
        if(lava>.5) water=mix(vec3(.55,.048,.003),vec3(1.,.39,.012),smoothstep(.29,.76,rip.x+.22*cascade));
        float alpha=mix(.56,.99,dye);alpha=mix(alpha,.98,max(fresnel,cascade));
        gl_FragColor=vec4(water,(lava>.5?1.:alpha)*smoothstep(0.,.13,depth));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`
  });
  material.uniforms.terrainMap.value=terrainMap;
  material.addEventListener('dispose',()=>terrainMap.dispose());
  return material;
}
