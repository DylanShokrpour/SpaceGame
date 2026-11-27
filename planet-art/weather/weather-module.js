// Local landing-frame effects. The caller supplies its own Three.js instance.
// Values in the first three pigment columns follow Dreamscape's waterMaterial.
const THEMES = {
  LushForest:           ["#41d8bf", "#096686", "#e2f7ed", "#b8c4a0", "#e1eadb", "#b3e9bb", "haze"],
  TropicalCoast:        ["#39ebce", "#0865a2", "#f0fff8", "#b1d5d3", "#f3f1e4", "#7de8eb", "clear"],
  BioluminescentForest: ["#3cbeaf", "#153f54", "#a4dfc8", "#305858", "#799eaa", "#a1f9c6", "spores"],
  VolcanicBadlands:     ["#a78265", "#423d49", "#cfb6a0", "#986345", "#ab958f", "#ffc15a", "ash"],
  RomanticHaven:        ["#a7cad0", "#4e7594", "#fbe5db", "#dfb09e", "#fae5df", "#ffc9af", "haze"],
  AlienWilderness:      ["#bda3e8", "#464584", "#e6dbea", "#e5ac78", "#b4d2d2", "#a0efcc", "haze"],
  StorybookSweetlands:  ["#dfa7cf", "#95698e", "#fff0dc", "#ecc8ce", "#ffeadf", "#ffe793", "clear"],
  Stormlands:           ["#8de3ee", "#316895", "#ecf4f6", "#7a8091", "#a0acc3", "#c1ddff", "storm"],
  GardenAfterRain:      ["#41d8bf", "#096686", "#e2f7ed", "#aac5bc", "#e1e9df", "#d5f0bf", "mist"],
  DrownedKingdom:       ["#39ebce", "#0865a2", "#f0fff8", "#378c98", "#93bfc5", "#b1f9de", "bubbles"],
  DesertCanyon:         ["#8dbfa6", "#295c62", "#ece3c9", "#d9b293", "#ebd6ba", "#ffdc9a", "haze"],
  FrozenMountains:      ["#8de3ee", "#316895", "#ecf4f6", "#c9dee5", "#e1ecf1", "#c2f5fa", "mist"],
  SwampsWetlands:       ["#899464", "#394938", "#b5bd93", "#99a58c", "#b7c2ab", "#c6e698", "mist"]
};
const normalize = name => String(name ?? "").toLowerCase().replace(/[^a-z]/g, "");
const byName = new Map(Object.entries(THEMES).map(([name, row]) => [normalize(name), row]));
const aliases = {
  forest: "LushForest", lush: "LushForest", coast: "TropicalCoast", tropical: "TropicalCoast",
  ocean: "TropicalCoast", bioluminescent: "BioluminescentForest", fungal: "BioluminescentForest",
  volcanic: "VolcanicBadlands", volcano: "VolcanicBadlands", alien: "AlienWilderness",
  sweetlands: "StorybookSweetlands", romantic: "RomanticHaven", storm: "Stormlands",
  garden: "GardenAfterRain", drowned: "DrownedKingdom", desert: "DesertCanyon",
  frozen: "FrozenMountains", ice: "FrozenMountains", wetland: "SwampsWetlands", swamp: "SwampsWetlands"
};
for (const [alias, name] of Object.entries(aliases)) byName.set(alias, THEMES[name]);

export function weatherPalette(theme, overrides = {}) {
  const [water, deep, foam, haze, cloud, emissive, mode] =
    byName.get(normalize(theme?.id ?? theme?.name ?? theme)) ?? THEMES.LushForest;
  return {water, deep, foam, haze, cloud, emissive, lava: "#f35a24", mode, ...overrides};
}

function seeded(seed) {
  let state = 2166136261;
  for (const char of String(seed ?? 0)) state = Math.imul(state ^ char.charCodeAt(0), 16777619);
  return () => {
    state = (Math.imul(1664525, state) + 1013904223) >>> 0;
    return state / 4294967296;
  };
}

function tint(THREE, value) {
  if (Array.isArray(value)) return new THREE.Color().fromArray(value);
  return new THREE.Color(value);
}

function pigment(THREE, role, palette, overrides) {
  const c = name => tint(THREE, palette[name]);
  const light = color => color.lerp(new THREE.Color(1, 1, 1), .39);
  switch (role) {
    case "water": return c("water");
    case "shallow": return c("water").lerp(c("foam"), .26);
    case "deep": return overrides.water && !overrides.deep
      ? c("water").multiplyScalar(.32) : c("deep");
    case "foam": return c("foam");
    case "froth": return c("foam").lerp(c("water"), .36);
    case "lava": return c("lava");
    case "hot": return c("emissive");
    case "crust": return c("lava").multiplyScalar(.034).lerp(new THREE.Color(.013,.013,.021), .58);
    case "scoria": return c("lava").multiplyScalar(.11).lerp(new THREE.Color(.035,.022,.03), .48);
    case "cloud": return c("cloud");
    case "cloudlight": return light(c("cloud"));
    case "cloudshade": return c("cloud").lerp(c("haze"), .34).multiplyScalar(.65);
    case "stormlight": return c("cloud").lerp(c("haze"), .32);
    case "storm": return c("cloud").lerp(c("haze"), .55).multiplyScalar(.54);
    case "stormshade": return c("cloud").lerp(c("haze"), .69).multiplyScalar(.25);
    case "smokelight": return c("haze").lerp(new THREE.Color(.24,.19,.20), .6);
    case "smoke": return c("haze").lerp(new THREE.Color(.15,.13,.17), .72).multiplyScalar(.57);
    case "soot": return c("haze").lerp(new THREE.Color(.08,.075,.09), .79).multiplyScalar(.55);
    default: return null;
  }
}

/** Retint an instantiated GLB. Disposing restores its original shared materials. */
export function colorWeatherAsset(THREE, model, {theme, seed, palette: overrides = {}} = {}) {
  const palette = weatherPalette(theme, overrides);
  const clock = {value: 0}, phase = seeded(seed)() * 31;
  const copies = new Map(), restore = [];
  function copy(original) {
    if (!original || !original.name?.startsWith("WX_")) return original;
    if (copies.has(original)) return copies.get(original);
    const role = original.name.slice(3), color = pigment(THREE, role, palette, overrides);
    if (!color) return original;
    const mat = original.clone();
    mat.color.copy(color);
    if (mat.emissive && ["hot", "lava", "foam", "cloudlight"].includes(role)) mat.emissive.copy(color);
    if (["water", "shallow", "deep", "foam", "froth", "lava", "hot", "smoke"].includes(role)) {
      // Local-space flow stays attached to a rotating or translated planet.
      const molten = role === "lava" || role === "hot";
      const plume = role === "smoke";
      mat.customProgramCacheKey = () => "wx-v2-" + (plume ? "smoke" : molten ? "molten" : "water");
      mat.onBeforeCompile = shader => {
        shader.uniforms.wxClock = clock;
        shader.uniforms.wxPhase = {value: phase};
        const swell = plume
          ? "transformed.x += .043*max(position.y,0.)*sin(position.y*2.6-wxClock*.52+wxPhase);"
          : "";
        shader.vertexShader = "varying vec3 wxPosition; uniform float wxClock,wxPhase;\n" + shader.vertexShader.replace(
          "#include <begin_vertex>", "#include <begin_vertex>\n" + swell + "\nwxPosition = transformed;");
        const motion = plume ? "" : molten
          ? "float wxBand = sin(wxPosition.x*8.1+sin(wxPosition.z*5.2-wxClock*.7)+wxPhase); diffuseColor.rgb *= .95+.17*wxBand;"
          : `float flow=wxPosition.z-wxPosition.y;
             float a=fract(wxClock*.22+wxPhase);
             float b=fract(a+.5);
             float broad=sin(wxPosition.x*5.1+flow*2.6);
             float waveA=sin((flow-a*.9)*8.9+.64*sin(wxPosition.x*7.+flow*.8)+broad);
             float waveB=sin((flow-b*.9)*8.9+.64*sin(wxPosition.x*7.+flow*.8)+broad);
             float ripple=mix(waveA,waveB,abs(2.*a-1.));
             diffuseColor.rgb *= .95+.12*ripple;
             diffuseColor.rgb += .045*pow(max(0.,ripple),4.);`;
        shader.fragmentShader = "varying vec3 wxPosition; uniform float wxClock, wxPhase;\n" +
          shader.fragmentShader.replace("#include <color_fragment>", "#include <color_fragment>\n" + motion);
      };
    }
    copies.set(original,mat);
    return mat;
  }
  model.traverse(node => {
    if (!node.isMesh) return;
    const old = node.material;
    const next = Array.isArray(old) ? old.map(copy) : copy(old);
    if (old === next) return;
    restore.push([node, old, next]);
    node.material = next;
  });
  return {
    update(seconds) { clock.value = seconds; },
    dispose() {
      for (const [node, old, next] of restore) if (node.material === next) node.material = old;
      for (const mat of copies.values()) mat.dispose();
      restore.length = 0;
      copies.clear();
    }
  };
}

// Each instance is a camera-facing quad. The phase wraps when alpha reaches zero.
// Rain trails use projected local gravity so they bank with the landing frame.
const PARTICLES = {
  rain:   {count: 780, code: 0, color: "foam", opacity: .37},
  mist:   {count:  43, code: 1, color: "haze", opacity: .105},
  haze:   {count:  31, code: 1, color: "haze", opacity: .073},
  ash:    {count: 152, code: 2, color: "haze", opacity: .69},
  spores: {count: 125, code: 3, color: "emissive", opacity: .8},
  bubbles:{count: 103, code: 4, color: "foam", opacity: .55}
};

function particleField(THREE, kind, random, palette, settings) {
  const {radius, height, intensity, wind} = settings, def = PARTICLES[kind];
  const count = Math.ceil(def.count * intensity);
  const shape = new THREE.InstancedBufferGeometry();
  shape.setAttribute("position", new THREE.Float32BufferAttribute(
    [-1,-1,0, 1,-1,0, 1,1,0, -1,1,0], 3));
  shape.setIndex([0,1,2,0,2,3]);
  const data = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    const angle = random()*Math.PI*2, dist = Math.sqrt(random());
    data.set([Math.cos(angle)*dist, Math.sin(angle)*dist, random(), random()], i*4);
  }
  shape.setAttribute("wxSeed",new THREE.InstancedBufferAttribute(data,4));
  shape.instanceCount = count;
  const uniforms = {clock:{value:0}, radius:{value:radius}, height:{value:height},
    wind:{value:new THREE.Vector2(wind[0],wind[1])}, dye:{value:tint(THREE,palette[def.color])},
    alpha:{value:def.opacity}};
  const mat = new THREE.ShaderMaterial({
    transparent:true, depthWrite:false, uniforms, defines:{WX_KIND:def.code},
    vertexShader:`
      attribute vec4 wxSeed;
      uniform float clock,radius,height;
      uniform vec2 wind;
      varying vec2 shapeUV;
      varying float fade,variant;
      void main() {
        float phase=wxSeed.z, v=wxSeed.w;
        vec3 p=vec3(wxSeed.x*radius,0.,wxSeed.y*radius);
        vec2 size=vec2(1.);
        float pace=.10+.08*v;
        #if WX_KIND == 0
          pace=(10.+7.*v)/height;
        #elif WX_KIND == 1
          pace=.022+.011*v;
        #elif WX_KIND == 2
          pace=(.8+1.6*v)/height;
        #endif
        float age=fract(clock*pace+phase);
        float envelope=smoothstep(0.,.12,age)*(1.-smoothstep(.78,1.,age));
        #if WX_KIND == 0
          p.y=height*(1.-age);
          p.xz+=wind*age*height*.18;
          size=vec2(.011+.011*v,.21+.30*v);
        #elif WX_KIND == 1
          p.y=.6+height*(.014+.095*v+.045*age);
          p.xz+=wind*(age-.5)*radius*.30;
          size=vec2(radius*(.14+.13*v),height*(.035+.034*v));
        #elif WX_KIND == 2
          p.y=height*(1.-age);
          p.xz+=wind*age*height*.35+vec2(sin(age*5.+phase*17.),cos(age*5.))*1.1;
          size=vec2(.024+.04*v,.035+.05*v);
        #elif WX_KIND == 3
          p.y=.3+height*(.05+.32*age+.21*v);
          p.xz+=wind*age*1.8+vec2(sin(age*5.+phase*19.),cos(age*7.))*.55;
          size=vec2(.045+.083*v);
        #else
          p.y=.1+height*age;
          p.xz+=vec2(sin(phase*28.+age*9.),cos(age*7.+v))*(.35+.25*v);
          size=vec2(.07+.12*v)*(.55+.45*age);
        #endif
        vec4 mv=modelViewMatrix*vec4(p,1.);
        float unit=length(modelViewMatrix[0].xyz);
        #if WX_KIND == 0
          vec2 axis=(mat3(modelViewMatrix)*vec3(wind.x*.18,-1.,wind.y*.18)).xy;
          axis=normalize(axis+vec2(.00001,0.));
          mv.xy+=unit*(vec2(axis.y,-axis.x)*position.x*size.x+axis*position.y*size.y);
        #else
          mv.xy+=unit*size*position.xy;
        #endif
        shapeUV=position.xy;
        fade=envelope*(.65+.35*v);
        variant=v;
        gl_Position=projectionMatrix*mv;
      }`,
    fragmentShader:`
      uniform vec3 dye;
      uniform float alpha;
      varying vec2 shapeUV;
      varying float fade,variant;
      void main(){
        vec2 uv=shapeUV;
        float d=length(uv);
        #if WX_KIND == 0
          float mask=(1.-smoothstep(.08,1.,abs(uv.x)))*(1.-smoothstep(.0,1.,abs(uv.y)));
        #elif WX_KIND == 1
          float lobe=.06*sin(uv.x*13.+variant*9.)*cos(uv.y*8.);
          float mask=(1.-smoothstep(.05,1.,d+lobe))*.82;
        #elif WX_KIND == 2
          float mask=1.-smoothstep(.44,.93,abs(uv.x)+abs(uv.y)*.8);
        #elif WX_KIND == 3
          float mask=exp(-5.*d*d)*(1.-smoothstep(.72,1.,d));
        #else
          float rim=1.-smoothstep(.05,.22,abs(d-.72));
          float glint=1.-smoothstep(.03,.25,length(uv-vec2(-.39,.41)));
          float mask=max(rim*.61,glint);
        #endif
        gl_FragColor=vec4(dye,alpha*fade*mask);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`
  });
  const mesh = new THREE.Mesh(shape,mat);
  mesh.name="Weather "+kind;
  mesh.frustumCulled=false;
  mesh.renderOrder = kind === "haze" || kind === "mist" ? 2 : 3;
  return {mesh, update(time){uniforms.clock.value=time;},
    dispose(){shape.dispose();mat.dispose();}};
}

function stormBolt(THREE, random, palette, radius, height, intensity) {
  const points=[], ax=(random()-.5)*radius, az=(.5+random()*.28)*radius;
  let x=ax,z=az;
  for(let i=0;i<11;i++){
    const y=height*.95*(1-i/11), ny=y-height*.95/11;
    const nx=x+(random()-.48)*height*.13, nz=z+(random()-.51)*height*.10;
    points.push(x,y,z,nx,ny,nz);
    if(i%3===1){
      const bx=nx+(random()-.35)*height*.17, bz=nz-height*.06;
      points.push(nx,ny,nz,bx,ny-height*.07,bz,bx,ny-height*.07,bz,
                  bx+height*.05,ny-height*.13,bz-height*.04);
    }
    x=nx;z=nz;
  }
  const geo=new THREE.BufferGeometry();
  geo.setAttribute("position",new THREE.Float32BufferAttribute(points,3));
  const mat=new THREE.LineBasicMaterial({color:tint(THREE,palette.emissive),transparent:true,depthWrite:false});
  const mesh=new THREE.LineSegments(geo,mat);
  mesh.name="Storm lightning";
  const cycle=14+random()*9, phase=random()*cycle, angle=random()*Math.PI*2;
  return {mesh,update(time){
    const t=time+phase, age=t-Math.floor(t/cycle)*cycle;
    mesh.visible=age<.32;
    if(mesh.visible){
      mesh.rotation.y=angle+Math.floor(t/cycle)*2.39996;
      mat.opacity=Math.min(1,intensity)*(Math.exp(-age*19)+.53*Math.exp(-Math.abs(age-.14)*48));
    }
  },dispose(){geo.dispose();mat.dispose();}};
}

// A bank owns one glTF. Clones retain the shared geometry and instance-local
// palette. Surface anchors stay fixed as the avatar circles a curved world.
function weatherBank(THREE, group, {mode,seed,theme,palette,surface,radius,height,bankURL}) {
  const slug=mode==="bubbles" ? null : mode==="ash" ? "volcanic-plume" :
    mode==="storm" || mode==="rain" ? "storm-shelf" : "cumulus";
  if(!slug) return null;
  const plume=slug==="volcanic-plume";
  const controller=new AbortController(), owned=new Set(), anchors=[], random=seeded(String(seed)+"/"+slug);
  const bank=new THREE.Group();
  bank.name="Planet weather "+slug;
  const up=new THREE.Vector3(0,1,0);
  const attach=surface?.root && surface?.normal && surface.radius>0;
  let paint,loaded=false;
  async function load(){
    try{
      const url=bankURL?.(slug) ?? new URL("./models/"+slug+".glb",import.meta.url);
      const response=await fetch(url,{signal:controller.signal});
      if(!response.ok) throw Error("Weather model "+response.status);
      const bytes=await response.arrayBuffer();
      if(controller.signal.aborted) return false;
      const model=(await new THREE.GLTFLoader().parseAsync(bytes,"")).scene;
      model.traverse(ob=>{
        if(!ob.isMesh)return;
        owned.add(ob.geometry);
        for(const mat of [].concat(ob.material)) {
          owned.add(mat);
          for(const prop of Object.values(mat)) if(prop?.isTexture)owned.add(prop);
        }
      });
      if(controller.signal.aborted){for(const item of owned)item.dispose();owned.clear();return false;}
      paint=colorWeatherAsset(THREE,model,{theme,palette,seed});
      const basis=attach?surface.normal.clone().normalize():up;
      const east=new THREE.Vector3().crossVectors(Math.abs(basis.y)>.85?new THREE.Vector3(0,0,1):up,basis).normalize();
      const north=new THREE.Vector3().crossVectors(basis,east);
      const copies=plume?3:6, phase=random()*Math.PI*2;
      for(let i=0;i<copies;i++){
        const theta=phase+Math.PI*2*(i+random()*.44)/copies;
        const angle=east.clone().multiplyScalar(Math.cos(theta)).addScaledVector(north,Math.sin(theta));
        const distance=radius*(1.9+random()*2.6);
        const anchor=new THREE.Group(), ob=model.clone(true);
        anchor.add(ob);
        const altitude=plume?-.18:height*(1.9+random()*1.25);
        if(attach){
          const normal=basis.clone().addScaledVector(angle,distance/surface.radius).normalize();
          let ground=surface.heightAt?.(normal) ?? 0;
          if(plume && ground<0)continue;
          anchor.position.copy(normal).multiplyScalar(surface.radius+Math.max(0,ground)+altitude);
          anchor.quaternion.setFromUnitVectors(up,normal);
        }else{
          anchor.position.copy(angle).multiplyScalar(distance);
          anchor.position.y=altitude;
        }
        const scale=plume?(2.8+random()*4.2):(5.6+random()*9)*radius/32;
        anchor.scale.setScalar(scale);
        anchor.rotateY(random()*Math.PI*2);
        bank.add(anchor);
        anchors.push({ob,phase:random()*Math.PI*2});
      }
      (attach?surface.root:group).add(bank);
      loaded=true;
      return true;
    }catch(error){
      if(!controller.signal.aborted)console.warn("Weather bank could not load:",error);
      return false;
    }
  }
  const ready=load();
  return {ready,update(time){
    if(!loaded)return;
    paint.update(time);
    if(!plume)for(const {ob,phase} of anchors)ob.position.x=.28*Math.sin(time*.012+phase);
  },dispose(){
    controller.abort();
    bank.removeFromParent();bank.clear();
    paint?.dispose();
    for(const item of owned)item.dispose();
    owned.clear();anchors.length=0;loaded=false;
  }};
}

/** Time is absolute seconds. Radius and height are measured in local metres. */
export function createWeather(THREE, {
  theme, seed=0, palette:overrides={}, mode, intensity=1, radius=32, height=14, wind=[1,.28],
  surface, banks=true, bankURL
} = {}) {
  const palette=weatherPalette(theme,overrides);
  mode=mode ?? palette.mode;
  if (!["clear","storm",...Object.keys(PARTICLES)].includes(mode)) throw new Error("Unknown weather mode "+mode);
  const random=seeded(seed);
  const finite=(value,fallback)=>Number.isFinite(value)?value:fallback;
  const settings={radius:Math.max(.1,finite(radius,32)),height:Math.max(.1,finite(height,14)),
    intensity:Math.min(3,Math.max(0,finite(intensity,1))),
    wind:[finite(wind?.[0],1),finite(wind?.[1],.28)]};
  const group=new THREE.Group();
  group.name="Planet weather "+mode;
  const effects=[];
  if (settings.intensity>0) {
    const layers=mode==="storm"?["mist","rain"]:mode==="clear"?[]:[mode];
    for(const kind of layers) effects.push(particleField(THREE,kind,random,palette,settings));
    if(mode==="storm") effects.push(stormBolt(THREE,random,palette,settings.radius,settings.height,settings.intensity));
  }
  for(const effect of effects) group.add(effect.mesh);
  const bank=banks && settings.intensity>0 && weatherBank(THREE,group,
    {mode,theme,seed,palette:overrides,surface,bankURL,radius:settings.radius,height:settings.height});
  const update=seconds=>{
    const time=finite(seconds,0);
    for(const effect of effects) effect.update(time);
    bank?.update?.(time);
  };
  update(0);
  return {group,mode,update,ready:bank?.ready ?? Promise.resolve(false),dispose(){
    bank?.dispose?.();
    group.removeFromParent();
    for(const effect of effects){group.remove(effect.mesh);effect.dispose();}
    effects.length=0;
  }};
}
