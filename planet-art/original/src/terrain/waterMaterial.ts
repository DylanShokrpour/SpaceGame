import * as T from 'three'
import {World,N,SIZE,STEP,CHUNK} from '../generation/world.ts'
import {ids} from '../generation/biomes.ts'
import {clamp} from '../generation/noise.ts'

// Shallow pigment, deep pigment, foam, absorption per metre, wind strength.
const pigments:Record<string,[string,string,string,number,number]>={
  lf:['#41d8bf','#096686','#e2f7ed',.46,.7],
  dc:['#8dbfa6','#295c62','#ece3c9',.40,.85],
  fm:['#8de3ee','#316895','#ecf4f6',.30,.52],
  sw:['#899464','#394938','#b5bd93',.95,.34],
  tc:['#39ebce','#0865a2','#f0fff8',.34,1.12],
  vb:['#a78265','#423d49','#cfb6a0',.66,.87],
  bf:['#3cbeaf','#153f54','#a4dfc8',.52,.46],
  '':['#bda3e8','#464584','#e6dbea',.32,.65]
}

function surroundings(w:World,models:Map<string,T.BufferGeometry>){
  // Static height and canopy silhouettes for inexpensive reflection sampling.
  // The second channel marks the waterline around actual large placed stones.
  const bytes=new Uint8Array(N*N*4)
  let min=Infinity,max=-Infinity
  for(const h of w.height){min=Math.min(min,h);max=Math.max(max,h)}
  max+=35
  const encode=(h:number)=>Math.round(clamp((h-min)/(max-min))*255)
  for(let i=0;i<w.height.length;i++)bytes[i*4]=encode(w.height[i])
  if(w.theme){
    const rocks=new Set(ids(w.theme,w.theme.geology+' '+w.theme.banks))
    const trees=new Set(ids(w.theme,w.theme.canopy))
    for(let z=0;z<(N-1)/CHUNK;z++)for(let x=0;x<(N-1)/CHUNK;x++)for(const p of w.props(x,z)){
      if(!rocks.has(p.kind)&&!trees.has(p.kind))continue
      const box=models.get(p.kind)?.boundingBox
      if(!box)continue
      const rad=clamp((box.max.x-box.min.x+box.max.z-box.min.z)*.22*p.scale,.65,8)
      const ground=w.ground(p.x,p.z),top=ground+box.max.y*p.scale
      const extent=Math.ceil((rad+2)/STEP),cx=Math.round(p.x/STEP),cz=Math.round(p.z/STEP)
      for(let b=Math.max(0,cz-extent);b<=Math.min(N-1,cz+extent);b++)for(let a=Math.max(0,cx-extent);a<=Math.min(N-1,cx+extent);a++){
        const k=b*N+a,d=Math.hypot(p.x-a*STEP,p.z-b*STEP)
        if(d<rad){
          bytes[k*4]=Math.max(bytes[k*4],encode(top-(top-ground)*.45*d/rad))
          bytes[k*4+2]=trees.has(p.kind)?255:100
        }
        if(rocks.has(p.kind)&&Math.abs(ground-w.surface[k])<2.2&&w.water[k])
          bytes[k*4+1]=Math.max(bytes[k*4+1],255*clamp(1-Math.abs(d-rad*.74)/2.8))
      }
    }
  }
  const {parent,flow}=w.drainage
  for(let i=0;i<parent.length;i++){
    const j=parent[i],prev=w.upstream[i]
    if(w.water[i]!==3||j<0||!w.water[j]||flow[i]<70)continue
    const run=STEP*Math.hypot(j%N-i%N,Math.floor(j/N)-Math.floor(i/N))
    if(w.surface[i]-w.surface[j]<Math.max(2.4,run*.84))continue
    if(prev>=0&&w.surface[prev]-w.surface[i]>2.4)continue
    bytes[i*4+3]=255
  }
  const tex=new T.DataTexture(bytes,N,N);tex.minFilter=tex.magFilter=T.LinearFilter;tex.needsUpdate=true
  return {tex,min,range:max-min}
}

// Each texel identifies the closest existing plunge point. Store its offset
// instead of a sampled ring pattern so small expanding circles remain round.
function impactMap(w:World,spray:number[]){
  const bytes=new Uint8Array(N*N*4),nearest=new Float32Array(N*N).fill(Infinity)
  for(let s=0;s<spray.length;s+=5){
    const cx=Math.round(spray[s]/STEP),cz=Math.round(spray[s+2]/STEP),y=spray[s+1]
    for(let z=Math.max(0,cz-3);z<=Math.min(N-1,cz+3);z++)for(let x=Math.max(0,cx-3);x<=Math.min(N-1,cx+3);x++){
      const i=z*N+x,d=(cx-x)**2+(cz-z)**2
      if(!w.water[i]||Math.abs(w.surface[i]-y)>1.2||d>=nearest[i])continue
      nearest[i]=d;bytes.set([cx-x+128,cz-z+128,Math.round(spray[s+3]*255),Math.round(spray[s+4]*110)],4*i)
    }
  }
  const tex=new T.DataTexture(bytes,N,N);tex.needsUpdate=true;return tex
}

export function waterMaterial(w:World,models:Map<string,T.BufferGeometry>,clock:{value:number},spray:number[]=[]){
  const theme=w.theme, [shallow,deep,foam,absorb,wind]=pigments[theme?.prefix??'lf']
  const weather=/\b(stormy|storm|windy|rough seas)\b/i.test(w.seed)?1.4:
    /\b(still|calm|glassy|tranquil)\b/i.test(w.seed)?.62:1
  const env=surroundings(w,models),impacts=impactMap(w,spray)
  const uniforms={...T.UniformsUtils.clone(T.UniformsLib.lights),...T.UniformsUtils.clone(T.UniformsLib.fog),clock,
    shallow:{value:new T.Color(shallow)},deep:{value:new T.Color(deep)},foamTint:{value:new T.Color(foam)},
    skyTint:{value:new T.Color(theme?.sky??'#8eb5c4')},shoreTint:{value:new T.Color(theme?.ground??'#647b66')},
    sunTint:{value:new T.Color(theme?.sun??'#ffe4be')},sunDir:{value:new T.Vector3(50,72,-35).normalize()},
    horizon:{value:new T.Color(theme?.fog??'#b6b6ad')},lightLevel:{value:1},absorption:{value:absorb},wind:{value:wind*weather},
    impactTex:{value:impacts},fluidStyle:{value:theme?.prefix==='vb'?1:theme?.prefix==='bf'?2:theme?.prefix===''?3:0},
    clarity:{value:theme?.prefix==='sw'?.23:theme?.prefix==='fm'?.73:1},
    environment:{value:env.tex},heightRange:{value:new T.Vector2(env.min,env.range)},island:{value:SIZE},
    seedOffset:{value:new T.Vector2((w.key%739)*.31,(w.key%547)*.23)}}
  const material=new T.ShaderMaterial({uniforms,lights:true,fog:true,transparent:true,depthTest:true,depthWrite:true,side:T.FrontSide,
    vertexShader:`
      #include <common>
      #include <shadowmap_pars_vertex>
      #include <fog_pars_vertex>
      uniform float clock,fluidStyle,wind,island;
      uniform vec2 seedOffset;
      attribute vec4 hydro; attribute vec3 current;
      varying vec4 water; varying vec3 velocity; varying vec3 point;
      void main(){
        point=(modelMatrix*vec4(position,1.)).xyz;
        water=hydro; velocity=current;
        vec2 p=point.xz+seedOffset;
        float channel=smoothstep(2.,3.,hydro.z);
        float edge=smoothstep(0.,1.6,hydro.y)*smoothstep(0.,.45,hydro.x);
        vec2 border=min(point.xz,island-point.xz);
        edge*=smoothstep(0.,9.,min(border.x,border.y))*(1.-clamp(hydro.w,0.,1.));
        if(fluidStyle==1.&&hydro.z>1.5){
          point.y+=edge*.046*sin(dot(p,vec2(.11,.08))-clock*.48)*cos(p.y*.12+clock*.32);
        }else{
          float phase=dot(p,vec2(.21,.13))-clock*.84;
          // Local current affects fragment flow. World-space swells stay in
          // phase across channel bends and shared tile boundaries.
          point.y+=edge*wind*(.042+.023*channel)*(.68*sin(phase)+.32*sin(dot(p,vec2(-.12,.25))-clock*1.08));
        }
        vec4 mvPosition=viewMatrix*vec4(point,1.);
        vec4 worldPosition=vec4(point,1.);
        vec3 transformedNormal=mat3(viewMatrix)*vec3(0.,1.,0.);
        #include <shadowmap_vertex>
        gl_Position=projectionMatrix*mvPosition;
        #include <fog_vertex>
      }`,
    fragmentShader:`
      #include <common>
      #include <bsdfs>
      #include <lights_pars_begin>
      #include <shadowmap_pars_fragment>
      #include <shadowmask_pars_fragment>
      #include <fog_pars_fragment>
      varying vec4 water; varying vec3 velocity; varying vec3 point;
      uniform float clock,absorption,wind,lightLevel,island;
      uniform vec3 shallow,deep,foamTint,skyTint,shoreTint,sunTint,sunDir,horizon;
      uniform vec2 heightRange,seedOffset;
      uniform sampler2D environment,impactTex;
      uniform float fluidStyle,clarity;
      float hash(vec2 p){
        vec3 a=fract(p.xyx*vec3(.1031,.1030,.0973));a+=dot(a,a.yzx+33.33);
        return fract((a.x+a.y)*a.z);
      }
      // Value and analytic derivatives, so highlights follow the moving surface.
      vec3 field(vec2 p){
        vec2 i=floor(p),f=fract(p),u=f*f*(3.-2.*f),du=6.*f*(1.-f);
        float a=hash(i),b=hash(i+vec2(1,0)),c=hash(i+vec2(0,1)),d=hash(i+1.);
        float k=a-b-c+d;
        return vec3(a+(b-a)*u.x+(c-a)*u.y+k*u.x*u.y,du*vec2(b-a+k*u.y,c-a+k*u.x));
      }
      vec2 mapUV(vec2 p){return (p/island*${N-1}.+.5)/${N}.;}
      vec3 reflectWorld(vec3 ray,vec2 normal){
        vec3 reflection=mix(horizon,skyTint,smoothstep(-.02,.68,ray.y));
        float shade=0.;
        for(int i=0;i<4;i++){
          float reach=4.*pow(2.8,float(i));
          vec2 probe=point.xz+ray.xz*reach+normal*reach*.15;
          vec4 land=texture2D(environment,mapUV(probe));
          float above=heightRange.x+land.r*heightRange.y-point.y-max(.025,ray.y)*reach;
          float inside=step(0.,min(probe.x,probe.y))*step(max(probe.x,probe.y),island);
          shade=max(shade,smoothstep(-1.,2.5,above)*inside*(.67+.25*land.b));
        }
        vec3 shore=mix(shoreTint*.52,skyTint*.48,.24);
        return mix(reflection,shore,shade);
      }
      void main(){
        float depth=max(0.,water.x),bank=max(0.,water.y),river=smoothstep(2.,3.,water.z);
        float ocean=1.-smoothstep(1.,2.,water.z),rapid=water.w;
        vec2 p=point.xz+seedOffset;
        vec2 dir=mix(vec2(.88,.47),velocity.xy,river);
        dir=normalize(dir+vec2(.0001));
        float speed=mix((.12+ocean*.33)*wind,max(.22,velocity.z),river);
        if(fluidStyle==1.&&water.z>1.5){
          // Broad convection stays in motion even on a pool with zero current.
          // For a fall the vertical coordinate advects down the existing face.
          vec3 surface=cross(dFdx(point),dFdy(point));
          float fall=river*(1.-smoothstep(.28,.91,abs(surface.y)/max(length(surface),1.e-10)));
          vec2 drift=p*.21;
          drift+=fall*point.y*vec2(.14,.09);
          vec2 circulating=vec2(field(p*.073+clock*vec2(-.058,.038)).x,
                                field(p*.081+clock*vec2(.046,.053)+17.).x);
          drift+=circulating*2.25;
          float phase=fract(clock*.11);
          vec2 travel=mix(vec2(.23,-.16),dir*(.30+.39*speed),river)*(1.-fall)
                     -fall*vec2(.56,.36);
          vec2 a=drift-travel*phase/.11,b=drift-travel*fract(phase+.5)/.11;
          float blend=abs(2.*phase-1.);
          float plate=mix(field(a).x,field(b).x,blend);
          float fold=mix(field(a*2.25+circulating).x,field(b*2.25+circulating).x,blend);
          float fissure=abs(plate+.19*fold-.58);
          float seam=1.-smoothstep(.022,.115+min(.045,fwidth(fissure)),fissure);
          float margin=1.-smoothstep(.15,1.9,bank+.48*(fold-.5));
          float hot=seam*(1.-.82*margin);
          float rim=(1.-smoothstep(.09,.41,abs(bank-.95-.37*plate)))*smoothstep(.43,.69,fold);
          vec3 crust=mix(vec3(.044,.012,.015),vec3(.41,.047,.009),smoothstep(.15,.82,plate));
          vec3 molten=mix(crust,vec3(.065,.025,.024),margin*.89)
            +vec3(2.35,.34,.018)*(hot+rim*.56)+vec3(1.05,.67,.055)*pow(hot,4.);
          gl_FragColor=vec4(molten,.99*smoothstep(0.,.065,depth));
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
          return;
        }
        // Two overlapping advection phases keep currents continuous around bends.
        float t=clock*.18;
        vec2 p0=p-dir*fract(t)*speed/.18,p1=p-dir*fract(t+.5)*speed/.18;
        float blend=abs(fract(t)*2.-1.);
        float scale=mix(.43,.24,ocean);
        scale=mix(scale,.91,river);
        vec3 broad=field(p*.105+vec2(-clock*.037,clock*.018));
        // World-space axes keep noise phases coherent when the channel turns.
        vec3 w0=field(p0*scale+vec2(.8,-.5)*broad.x);
        vec3 w1=field(p1*scale+vec2(.8,-.5)*broad.x);
        vec3 rip=mix(w0,w1,blend);
        vec3 fine=mix(field(p0*1.19+broad.yz*.43),field(p1*1.19+broad.yz*.43),blend);
        float detail=1.-smoothstep(36.,145.,distance(point,cameraPosition));
        vec2 swell=vec2(.042,.026)*cos(dot(p,vec2(.21,.13))-clock*.84)
                 +vec2(-.018,.037)*cos(dot(p,vec2(-.12,.25))-clock*1.08);
        vec2 grad=(swell+ broad.yz*.063+rip.yz*.105+fine.yz*.045*detail)*wind;
        vec3 crossFace=cross(dFdx(point)*16.,dFdy(point)*16.);
        vec3 face=dot(crossFace,crossFace)>1.e-15?normalize(crossFace):vec3(0.,1.,0.);
        vec3 normal=normalize(face+vec3(-grad.x,0.,-grad.y));
        vec3 eye=normalize(cameraPosition-point);
        float fresnel=.08+.64*pow(1.-clamp(dot(eye,normal),0.,1.),3.);
        float dye=1.-exp(-depth*absorption*1.28);
        float shadow=getShadowMask();
        vec3 body=mix(shallow,deep,smoothstep(.04,.94,dye));
        float bankShelf=(1.-smoothstep(.05,2.8,bank))*exp(-depth*.32);
        body=mix(body,mix(shallow,foamTint,.20),bankShelf*(.22+.41*clarity));
        float shallows=exp(-depth*.72)*clarity;
        // Thin sunlit caustic arcs break up as the two moving fields diverge.
        float arc=abs(rip.x+.34*fine.x-.66);
        float filigree=(1.-smoothstep(.018,.067+fwidth(arc),arc))*smoothstep(.28,.72,broad.x);
        body*=.90+.15*broad.x+.08*rip.x;
        body+=shallow*filigree*shallows*shadow*.46*detail;
        vec3 reflected=reflectWorld(reflect(-eye,normal),grad);
        // Short wind-ripple highlights break across the broader moving normals.
        // Fade the fine field before its projected wavelength is sub-pixel.
        vec2 windUV=vec2(dot(p,vec2(.86,.51)),dot(p,vec2(-.51,.86)));
        vec2 capUV=windUV*vec2(1.25,4.7)+vec2(.31,-.57)*clock+1.45*rip.x;
        vec3 capillary=field(capUV);
        float resolved=1.-smoothstep(.16,.78,max(fwidth(capUV.x),fwidth(capUV.y)));
        vec3 microNormal=normalize(normal+vec3(capillary.y*.09,0.,capillary.z*.12)*wind*resolved);
        float spec=clamp(dot(microNormal,normalize(eye+sunDir)),0.,1.);
        float spark=pow(spec,170.)*smoothstep(.39,.78,fine.x)*detail;
        vec3 col=mix(body*lightLevel,reflected,fresnel)+sunTint*(.16*pow(spec,22.)+1.65*spark)*shadow;
        float fleck=1.-smoothstep(.016,.094+fwidth(capillary.x),abs(capillary.x-.63));
        float surfaceLight=fleck*smoothstep(.45,.8,fine.x)*detail*resolved*clarity;
        col+=mix(shallow,foamTint,.52)*surfaceLight*(.19+.32*shadow);
        vec2 axis=vec2(dot(p,dir),dot(p,vec2(-dir.y,dir.x)));
        float wave=field(axis*vec2(.78,.25)-vec2(clock*speed*.67,0.)+broad.yz*.28).x;
        float caps=smoothstep(.72,.89,wave)*smoothstep(.54,.8,rip.x)*(.15+.33*ocean)*clarity;
        float wash=.20+ocean*.46+.20*sin(clock*.9+broad.x*6.)+.29*fine.x;
        float edge=bank-wash;
        float shore=(1.-smoothstep(-.12,.19,edge))*(.18+.82*smoothstep(.34,.68,rip.x));
        shore+=.75*(1.-smoothstep(.025,.16,abs(edge-.35*rip.y)))*smoothstep(.3,.68,fine.x);
        vec4 contact=texture2D(environment,mapUV(point.xz));
        float rock=contact.g;
        float wake=rock*(.5+.5*cos(rock*16.-clock*2.7+fine.x*1.5))*smoothstep(.33,.68,rip.x);
        vec2 cell=floor(point.xz/${STEP}.+.5);
        vec4 toe=texture2D(impactTex,mapUV(cell*${STEP}.));
        vec2 fromToe=point.xz-(cell+floor(toe.rg*255.+.5)-128.)*${STEP}.;
        float dist=length(fromToe),energy=toe.a;
        float radius=1.6+energy*6.;
        float ring=abs(fract(dist*.70-clock*.70+toe.b+.13*rip.x)-.5);
        float arcs=smoothstep(.26,.71,field(fromToe*.88+vec2(clock*.17,-clock*.12)).x);
        float rings=(1.-smoothstep(.02,.12+fwidth(dist)*.32,ring))*(1.-smoothstep(.5,radius,dist))*arcs;
        float boil=(1.-smoothstep(.2,1.1+energy*1.3,dist))*(.45+.55*fine.x);
        float impact=step(.01,energy)*(rings*.57+boil)*smoothstep(.3,.85,face.y);
        // Downward travel uses height as the longitudinal coordinate. The two
        // scales have different speeds, with quieter translucent lanes between.
        float fall=river*smoothstep(.13,.75,1.-face.y);
        float curtain=0.,threads=0.,ribbons=0.,streamA=0.,silk=0.;
        if(fall>.001){
          curtain=field(p*.65+vec2(.08,-.11)*(point.y+clock*(2.8+speed))).x;
          vec2 strandUV=p*1.6+vec2(.19,.08)*(point.y+clock*(4.+speed))+curtain*.73;
          threads=field(strandUV).x;
          float flecks=field(vec2(curtain*5.+threads*1.6,point.y*1.25+clock*(4.6+speed))).x;
          ribbons=smoothstep(.30,.80,curtain*.51+threads*.49);
          streamA=field(vec2(dot(p,vec2(3.7,-2.9))+curtain*1.8,point.y*.55+clock*(2.9+speed))).x;
          float streamB=field(vec2(dot(p,vec2(2.1,4.6))+threads,point.y*.91+clock*(3.7+speed))).x;
          silk=smoothstep(.40,.78,streamA*.64+streamB*.36);
          vec3 falls=mix(deep*.82,shallow,.35+.5*threads);
          falls=mix(falls,foamTint,.10+.30*ribbons+.42*silk+.15*smoothstep(.60,.84,flecks));
          col=mix(col,falls*lightLevel,fall);
        }
        float crest=river*(1.-fall)*max(rapid*.40,contact.a)*smoothstep(.24,.76,rip.x+.16*capillary.x);
        float foam=clamp((shore*(.28+.48*clarity)+wake*.57+impact+caps+crest)*detail,0.,.94);
        col=mix(col,foamTint*lightLevel,foam);
        if(fluidStyle==2.)col+=vec3(.06,.47,.33)*smoothstep(.65,.89,fine.x)*fresnel*detail;
        if(fluidStyle==3.)col+=vec3(.21,.065,.31)*smoothstep(.48,.87,broad.x)*(.22+fresnel);
        col*=mix(vec3(.62,.76,.90),vec3(1.),shadow);
        float alpha=mix(.32,.96,dye);alpha=mix(alpha,.97,max(foam,fresnel*.78));
        alpha=mix(alpha,.48+.46*ribbons,fall);
        float fringe=smoothstep(0.,mix(.12,.33+.15*threads,fall),depth);
        fringe*=mix(1.,smoothstep(0.,.12+.34*silk,bank),fall);
        gl_FragColor=vec4(col,alpha*fringe);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`})
  return {material,uniforms,dispose(){impacts.dispose();env.tex.dispose();material.dispose()}}
}
