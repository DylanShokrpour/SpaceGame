// The course globe, coastline, landing coordinates and collision surface all use this sampler.
const SurveyGeography = (() => {
  const themes = [
    // Source world ID, chart title, lowland, summit, shore, water, sky, foliage, flower, relief, sea bias.
    ['LushForest','Lush Forest','#486435','#666b5c','#b99e67','#248d9c','#6279a8','#47784c','#eccb65',1.00,0.02],
    ['TropicalCoast','Tropical Coast','#91b971','#97a486','#ffe3a3','#28adaf','#8ed4de','#44985b','#fa777d',0.68,-0.15],
    ['BioluminescentForest','Bioluminescent Forest','#173531','#344751','#465953','#168b89','#19394d','#216d69','#5cffe1',0.82,0.03],
    ['VolcanicBadlands','Volcanic Badlands','#6a4540','#302e39','#a26042','#fa551c','#aa7566','#6b4935','#ffba46',1.55,0.10],
    ['RomanticHaven','Romantic Haven','#b6a487','#957d8c','#edcbad','#5c9aa5','#d5acb9','#779361','#f59eab',0.72,0.05],
    ['AlienWilderness','Alien Wilderness','#c06a36','#a44e2e','#efa45a','#677fa9','#b5acb7','#a6669f','#73eacb',1.40,0.06],
    ['StorybookSweetlands','Storybook Sweetlands','#cc9994','#c0889b','#f3ceab','#85bfc4','#d4b8dc','#a1c795','#f9a7c9',0.84,0.04],
    ['Stormlands','Stormlands','#798558','#5f6674','#b1aa8d','#416773','#8694a7','#667a50','#bcc1eb',1.45,-0.02],
    ['GardenAfterRain','Garden After Rain','#92aa6b','#8b9484','#d6bd89','#649c95','#a6c8bf','#688d4f','#eab0cc',0.71,0.05],
    ['DrownedKingdom','Drowned Kingdom','#669788','#768c87','#d5c9a1','#187e94','#75b6c1','#528f83','#ed9b8e',0.88,-0.17]
  ].map(([id,name,ground,stone,sand,water,sky,foliage,flower,relief,sea]) =>
    ({id,name,ground,stone,sand,water,sky,foliage,flower,relief,sea}));

  const clamp = (v,a=0,b=1) => Math.min(b,Math.max(a,v));
  const mix = (a,b,t) => a + (b-a)*t;
  function smooth(a,b,x) {
    const t = clamp((x-a)/(b-a));
    return t*t*(3-2*t);
  }
  function hash(text) {
    let value = 2166136261;
    for (const c of String(text)) value = Math.imul(value ^ c.charCodeAt(0),16777619);
    return value >>> 0;
  }
  // Extend the source pack's lattice hash to three axes. Sampling the unit sphere
  // keeps both poles and all twelve cube edges continuous.
  function random(seed,x,y,z=0) {
    let h = seed ^ Math.imul(x,374761393) ^ Math.imul(y,668265263) ^ Math.imul(z,1442695041);
    h = Math.imul(h ^ (h>>>16),0x21f0aaad);
    h = Math.imul(h ^ (h>>>15),0x735a2d97);
    return ((h ^ (h>>>15)) >>> 0) / 4294967296;
  }
  function noise(seed,x,y,z) {
    const i = Math.floor(x), j = Math.floor(y), k = Math.floor(z);
    const a = smooth(0,1,x-i), b = smooth(0,1,y-j), c = smooth(0,1,z-k);
    const lower = mix(mix(random(seed,i,j,k), random(seed,i+1,j,k),a),
      mix(random(seed,i,j+1,k), random(seed,i+1,j+1,k),a),b);
    const upper = mix(mix(random(seed,i,j,k+1), random(seed,i+1,j,k+1),a),
      mix(random(seed,i,j+1,k+1), random(seed,i+1,j+1,k+1),a),b);
    return 2*mix(lower,upper,c)-1;
  }
  function onFace(face,u,v,out = new THREE.Vector3()) {
    switch (face) {
      case 0: out.set(u,v,1); break;
      case 1: out.set(-u,v,-1); break;
      case 2: out.set(1,v,-u); break;
      case 3: out.set(-1,v,u); break;
      case 4: out.set(u,1,-v); break;
      case 5: out.set(u,-1,v); break;
    }
    return out.normalize();
  }
  function chart(p) {
    const x=Math.abs(p.x), y=Math.abs(p.y), z=Math.abs(p.z);
    if (z>=x && z>=y) return p.z>=0 ? [0,p.x/z,p.y/z] : [1,-p.x/z,p.y/z];
    if (x>=y) return p.x>=0 ? [2,-p.z/x,p.y/x] : [3,p.z/x,p.y/x];
    return p.y>=0 ? [4,p.x/y,-p.z/y] : [5,p.x/y,p.z/y];
  }
  function northAt(normal) {
    const pole = Math.abs(normal.y)>.98 ? new THREE.Vector3(0,0,1) : new THREE.Vector3(0,1,0);
    return pole.addScaledVector(normal,-pole.dot(normal)).normalize();
  }
  function frame(normal,forward) {
    const right = new THREE.Vector3().crossVectors(forward,normal).normalize();
    const back = new THREE.Vector3().crossVectors(right,normal);
    return new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(right,normal,back));
  }
  function coordinates(normal) {
    const lat = Math.asin(clamp(normal.y,-1,1))*180/Math.PI;
    const lon = Math.atan2(normal.x,normal.z)*180/Math.PI;
    return Math.abs(lat).toFixed(2)+'°'+(lat<0?'S':'N')+'  '+Math.abs(lon).toFixed(2)+'°'+(lon<0?'W':'E');
  }
  // Columns: continent frequency, island detail, ridge width, terraces,
  // runoff, channel width, forest patch frequency and ground-cover density.
  const landscapes = {
    LushForest:           [2.4,.19,.55,.18,1.25,1.12,9,1.12],
    TropicalCoast:        [4.1,.48,.30,.10,1.05,.82,17,.92],
    BioluminescentForest: [3.2,.28,.42,.24,1.32,.90,7,1.20],
    VolcanicBadlands:     [2.5,.22,.26,1.0,.57,.70,18,.78],
    RomanticHaven:        [1.9,.13,.64,.06,1.08,1.38,8,.98],
    AlienWilderness:      [3.8,.39,.23,.70,.72,.92,21,.88],
    StorybookSweetlands:  [3.3,.25,.62,.84,.93,.88,13,1.08],
    Stormlands:           [2.8,.30,.29,.36,1.52,1.25,15,.83],
    GardenAfterRain:      [2.0,.18,.72,.08,1.72,1.38,10,1.20],
    DrownedKingdom:       [4.4,.52,.38,.54,1.16,1.48,18,.82]
  };
  function landscapeFor(id,seed,code) {
    const [scale,islands,belt,terraces,rain,width,patches,cover]=landscapes[id];
    const vary=(slot,spread)=>1+(random(seed,slot,917)*2-1)*spread;
    const p={scale:scale*vary(1,.36), islands:islands*vary(2,.28),
      belt:belt*vary(3,.30), terraces:terraces*vary(4,.20),
      rain:rain*vary(5,.32), width:width*vary(6,.25), patches:patches*vary(7,.32),
      cover:cover*vary(8,.22), sea:0, peaks:vary(9,.40),
      weather:vary(10,.38), wind:vary(11,.60), fog:vary(12,.38), night:null,
      animals:Math.round(clamp(rain*vary(13,.35),.5,1)*8)};
    // Optional words in the survey seed steer the same shared geography.
    const words=new Set(code.toLowerCase().split(/[^a-z]+/));
    if(words.has('islands')) {p.scale=5.4;p.islands=.54;p.sea=-.13;}
    if(words.has('mountains')) {p.peaks=1.65;p.belt=.38;}
    if(words.has('plains')) {p.peaks=.20;p.terraces=.03;}
    if(words.has('terraces')) p.terraces=1.35;
    if(words.has('wetlands')) {p.rain=1.85;p.width=1.55;p.peaks*=.65;}
    if(words.has('dry')) {p.rain=.43;p.width=.68;}
    if(words.has('groves')) {p.patches=8;p.cover=1.18;}
    if(words.has('clearings')) {p.patches=6;p.cover=.76;}
    if(words.has('misty')) p.fog=1.65;
    if(words.has('windy')) p.wind=1.85;
    if(words.has('calm')) {p.wind=.35;p.weather=.45;}
    if(words.has('night')) p.night=.88;
    if(words.has('day')) p.night=0;
    if(words.has('teeming')) p.animals=8;
    if(words.has('quiet')) p.animals=3;
    return p;
  }
  class Globe {
    constructor(theme,code,preserveTerrain=false,legacy=false) {
      this.theme=theme;
      this.code=code;
      this.seed=hash(theme.id+'/'+code);
      this.radius=4200+Math.round(random(this.seed,1,0)*1600);
      this.palette=generatePlanetPalette(this.seed,theme);
      // A separate geography key keeps palette edits independent of terrain and drainage.
      const profiles=[['rolling hills',.70],['mountain belts',1.22],['broken uplands',.94]];
      const profile=profiles[hash('geology/'+this.seed)%profiles.length];
      this.profile=code==='Parade-01' || preserveTerrain ? 'original relief' : profile[0];
      this.theme={...theme,relief:theme.relief*(code==='Parade-01' || preserveTerrain ? 1 : profile[1])};
      if(!preserveTerrain && !legacy) {
        this.landscape=landscapeFor(theme.id,this.seed,code);
        this.profile='regional v1 / '+profile[0];
        this.theme.relief=theme.relief*profile[1];
      }
      const siteCount=3+hash('landmarks/'+this.seed)%5;
      this.landmarks=Array.from({length:siteCount},(_,i)=>this.makeLandmark(i));
      const site=this.landmarks[0];
      this.forward=northAt(site.normal);
      // Arrive south of the major site. Its silhouette stays ahead of the cockpit.
      this.spawn=site.normal.clone().addScaledVector(this.forward,-350/this.radius).normalize();
      this.forward.addScaledVector(this.spawn,-this.forward.dot(this.spawn)).normalize();
    }
    sample(n) {
      const base=this.baseHeight(n);
      const sample=this.rivers ? this.rivers.sample(n,base) : {ground:base,water:0,bank:Infinity,flow:0};
      const clearing=this.roamingGround;
      if(clearing){
        const d=n.distanceTo(clearing.normal)*this.radius;
        if(d<clearing.radius+22){
          const weight=1-smooth(clearing.radius,clearing.radius+22,d);
          sample.ground=mix(sample.ground,clearing.height,weight);
          sample.ashDepth=clearing.ash*weight;
        }
      }
      const site=this.outpostSite;
      if(site){
        const distance=n.distanceTo(site.normal)*this.radius;
        if(distance<site.radius+16)sample.ground=mix(site.height,sample.ground,smooth(site.radius,site.radius+16,distance));
      }
      return sample;
    }
    height(n) { return this.sample(n).ground; }
    prepareLanding(grid) {
      if(this.rivers) return;
      this.rivers=new SurveyRivers(this,grid);
    }
    woodland(n) {
      // This regional field drives both canopy coloring and the local vegetation budget.
      const freq=this.landscape?.patches ?? 12;
      const noiseValue=noise(this.seed+29,n.x*freq,n.y*freq,n.z*freq);
      return smooth(-.38,.46,noiseValue);
    }
    baseHeight(n) {
      const k=this.seed, x=n.x, y=n.y, z=n.z;
      const p=this.landscape, scale=p?.scale ?? 2.7;
      const broad=noise(k,x*scale+3,y*scale-2,z*scale);
      const shelf=noise(k+1,x*7.4,y*7.4,z*7.4);
      const detail=p?.islands ?? .25;
      const coast=(1-detail)*broad+detail*shelf+this.theme.sea+(p?.sea ?? 0);
      const belt=smooth(-.08,.55,coast);
      const fold=1-Math.abs(noise(k+2,x*11+1.7*shelf,y*11,z*11));
      const fissure=Math.abs(noise(k+3,x*20,y*20,z*20));
      const hills=noise(k+4,x*44,y*44,z*44);
      const stone=noise(k+5,x*137,y*137,z*137);
      const gully=(1-smooth(.02,.22,fissure))*belt;
      // Warped mountain belts and tilted rock benches follow Dreamscape's geology.
      // Keep valleys open even where the adjacent ridges rise sharply.
      const warp=noise(k+61,x*13,y*13,z*13);
      const range=1-smooth(.05,p?.belt ?? .48,Math.abs(noise(k+63,x*9+warp*.7,y*9,z*9)));
      const spur=1-Math.abs(noise(k+64,x*51,y*51+warp,z*51));
      const ridge=range*(.36+.64*fold)*smooth(-.12,.27,coast);
      const uplift=this.theme.relief*(p?.peaks ?? 1)*ridge*(190+155*spur**3);
      const elevation=coast*220+uplift+this.theme.relief*(belt*(105*fold**3+19*hills)-32*gully)+5.5*hills+2*stone;
      const beds=(elevation-12*warp)/24, fraction=beds-Math.floor(beds);
      return elevation+ridge*(p ? 58*p.terraces : 17)*(smooth(.31,.66,fraction)-fraction);
    }
    makeLandmark(index) {
      const k=this.seed+index*32719;
      let best, bestScore=Infinity;
      for(let i=0;i<100;i++) {
        const lat=random(k,i,41)*1.8-.9, lon=random(k,i,67)*Math.PI*2;
        const n=new THREE.Vector3(Math.cos(lat)*Math.sin(lon),Math.sin(lat),Math.cos(lat)*Math.cos(lon));
        const approach=n.clone().addScaledVector(northAt(n),-350/this.radius).normalize();
        const h=this.height(n), a=this.height(approach);
        const submerged=this.theme.id==='DrownedKingdom';
        const score=submerged ? Math.abs(h+28)+Math.abs(a+23)+Math.max(0,h+6)*20 :
          Math.abs(h-(index===0?28:20+random(k,3,19)*150))+Math.abs(a-23)+Math.max(0,10-h)*20+Math.max(0,8-a)*20;
        if(score<bestScore) {best=n;bestScore=score;}
      }
      return {normal:best, seed:hash(this.seed+'/site/'+index),height:125+random(k,15,7)*70};
    }
  }
  return {themes,Globe,hash,random,noise,clamp,mix,smooth,onFace,chart,northAt,frame,coordinates};
})();
