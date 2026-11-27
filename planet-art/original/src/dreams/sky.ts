import * as T from 'three'
export function makeSky(){
  const uniforms={flash:{value:0},bearing:{value:0},weather:{value:0},fair:{value:0},submerged:{value:0},tint:{value:new T.Color('#ffe3b8')},planet:{value:0},zenith:{value:new T.Color('#557b90')},horizonColor:{value:new T.Color('#cab7ad')},night:{value:.4},sun:{value:new T.Vector3(.42,.23,-.88).normalize()},shift:{value:0},clock:{value:0}}
  const mat=new T.ShaderMaterial({side:T.BackSide,depthWrite:false,fog:false,uniforms,
    vertexShader:`varying vec3 dir;
      void main(){dir=position;vec4 p=projectionMatrix*modelViewMatrix*vec4(position,1.);gl_Position=p.xyww;}`,
    fragmentShader:`varying vec3 dir;uniform vec3 sun,zenith,horizonColor,tint;uniform float flash,bearing,weather,fair,planet,submerged;uniform float night;uniform float shift;uniform float clock;
    float hash(vec2 p){return fract(sin(dot(p,vec2(127.1,311.7)))*43758.5453);}
    float noise2(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(hash(i),hash(i+vec2(1,0)),f.x),mix(hash(i+vec2(0,1)),hash(i+1.),f.x),f.y);}
    void main(){
      vec3 d=normalize(dir);
      if(submerged>.5){
        // The refracted sky occupies a roughly 97-degree cone overhead (Snell's window).
        vec2 q=d.xz*7.+cameraPosition.xz*.012;
        float t=clock*.22;
        vec2 drift=vec2(noise2(q*.7+vec2(t*.17,0.)),noise2(q*.81-vec2(0.,t*.21)))-.5;
        vec3 ray=normalize(d+vec3(drift.x*.09,0.,drift.y*.09));
        float windowLight=smoothstep(.60,.78,ray.y);
        float upLight=smoothstep(-.2,.98,ray.y);
        vec3 deep=mix(horizonColor*.68,vec3(.009,.105,.14),smoothstep(.0,.58,d.y));
        vec3 refracted=normalize(vec3(sun.x*.63,.92,sun.z*.63));
        float beam=clamp(dot(ray,refracted),0.,1.);
        float broken=noise2(q*2.+drift*2.+vec2(t*.09,-t*.19));
        float shafts=noise2(ray.xz*12.+drift*.6+vec2(t*.06,0.));
        vec3 water=mix(deep,vec3(.14,.48,.53),windowLight*(.67+.26*broken));
        water+=vec3(.19,.46,.45)*pow(beam,17.)*(.3+.7*shafts)*upLight;
        float folds=sin(dot(q,vec2(2.3,1.1))+2.8*noise2(q*1.3+drift+t*.13)+t*.4)+.65*cos(q.y*3.7-q.x+3.*broken-t*.32);
        float lace=1.-smoothstep(.025,.17+fwidth(folds),abs(folds));
        water+=vec3(.08,.14,.13)*lace*windowLight*(.3+.7*beam);
        water+=vec3(.7,.84,.74)*pow(beam,120.)*(.45+.55*broken);
        gl_FragColor=vec4(water,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        return;
      }
      vec3 horizon=horizonColor*(1.-.13*shift);
      vec3 sky=mix(horizon,zenith,smoothstep(-.07,.48,d.y));
      sky=mix(sky,zenith*.62,smoothstep(.28,.96,d.y));
      vec2 cloud=d.xz/max(.08,d.y+.15)*1.3+clock*.001;
      float bands=noise2(cloud)*.6+noise2(cloud*2.8)*.29+noise2(cloud*8.)*.11;
      float wisps=smoothstep(.51,.78,bands)*(1.-smoothstep(.18,.7,d.y));
      sky=mix(sky,mix(zenith,horizon,.7)*1.24,wisps*.26);
      vec3 right=normalize(cross(sun,vec3(0.,1.,0.))),up=cross(right,sun);
      vec2 uv=vec2(dot(d,right),dot(d,up));float dist=length(uv);
            float alignment=max(0.,dot(d,sun));
      sky+=tint*(.11*pow(alignment,9.)+.33*pow(alignment,52.)+.65*pow(alignment,380.))*(1.-night*.66);
      if(planet<.5)sky+=mix(tint,vec3(1.),.50)*4.*smoothstep(.99965,.99983,alignment);
      if(dot(d,sun)>0. && planet>.5){
        sky+=vec3(.34,.19,.075)*exp(-dist*6.);
        float planet=1.-smoothstep(.081,.082,dist);
        float pat=noise2(uv*90.)*.07+sin(uv.y*290.+noise2(uv*40.)*3.)*.025;
        sky=mix(sky,vec3(.99,.73,.48)+pat-vec3(.18)*smoothstep(-.025,.08,uv.x),planet);
        vec2 tilt=mat2(.94,-.342,.342,.94)*uv;
        float ring=length(tilt*vec2(1.,4.7));
        float rings=smoothstep(.108,.111,ring)*(1.-smoothstep(.15,.154,ring));
        rings*=.54+.34*sin(ring*1700.);
        if(tilt.y<0.||planet<.5)sky=mix(sky,vec3(.96,.80,.64),rings*.85);
      }
      if(weather>.5){
        vec2 wind=vec2(clock*.009,clock*.002);
        vec2 uvCloud=d.xz/max(.13,d.y+.24)*2.1;
        float folds=.60*noise2(uvCloud+wind)+.28*noise2(uvCloud*2.15+wind)+.12*noise2(uvCloud*4.8+wind);
        if(weather<1.5){
          // A clearing rain shower, with the rainbow opposite the sun.
          float bank=smoothstep(.47,.72,folds)*smoothstep(-.06,.13,d.y);
          sky=mix(sky,mix(horizon,vec3(.82,.88,.88),.56),bank*.64);
          float arc=dot(d,-sun);
          vec3 bow=exp(-pow(abs(vec3(arc)-vec3(.742,.752,.762))*103.,vec3(2.)));
          sky+=bow*.19*smoothstep(.005,.08,d.y);
        }else if(weather<2.5){
          float shelf=smoothstep(.29,.58,folds+d.y*.18)*smoothstep(-.09,.15,d.y);
          sky=mix(sky,vec3(.034,.045,.075)+vec3(.12,.13,.15)*folds,shelf*.91);
          sky+=vec3(.33,.29,.24)*smoothstep(.40,.54,folds)*(1.-smoothstep(.55,.68,folds))*exp(-9.*abs(d.y-.12));
          float distanceToStrike=1.-dot(d.xz,vec2(cos(bearing),sin(bearing)));
          sky+=flash*vec3(.27,.48,.83)*(.28+exp(-4.*distanceToStrike));
        }else{
          float towers=smoothstep(.39,.69,folds-abs(d.y-.085)*.91);
          sky=mix(sky,mix(vec3(.40,.53,.68),vec3(.99,.88,.70),smoothstep(.38,.65,folds)),towers*.91);
        }
      }
      vec2 stars=vec2(atan(d.z,d.x),asin(d.y))*340.;
      float spark=step(.984,hash(floor(stars)))*(1.-smoothstep(.04,.35,length(fract(stars)-.5)));
      sky+=spark*night*smoothstep(.16,.65,d.y)*.8;
      if(fair>.5 && d.y>.07){
        // Stagger small gold and coral firework bursts around the horizon.
        vec2 polar=vec2(atan(d.z,d.x)*1.90986,asin(d.y)*1.90986);
        float sector=floor(polar.x),seed=hash(vec2(sector,8.));
        float age=fract(clock*.14+seed);
        vec2 p=vec2(fract(polar.x)-.5,polar.y-.39-seed*.47);
        p.y+=age*age*.10;
        float radius=length(p),ray=atan(p.y,p.x);
        float tips=smoothstep(.70,.98,cos(ray*(10.+floor(seed*5.))));
        float ring=1.-smoothstep(.003,.021,abs(radius-age*.23));
        sky+=mix(vec3(1.,.29,.23),vec3(1.,.77,.28),seed)*ring*tips*sin(age*3.14159)*.95;
      }
      // Mark unobstructed sky for the reduced-resolution scattering pass.
      gl_FragColor=vec4(sky,0.);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`})
  const mesh=new T.Mesh(new T.SphereGeometry(1,32,18),mat);mesh.frustumCulled=false;mesh.renderOrder=-10
  return {mesh,uniforms}
}
