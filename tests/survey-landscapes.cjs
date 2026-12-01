// Compare physical terrain on an equal-area set of points using the game sampler.
const fs=require('node:fs'),vm=require('node:vm'),assert=require('node:assert/strict');
const path=require('node:path');
class Vector {
  constructor(x=0,y=0,z=0){Object.assign(this,{x,y,z});}
  clone(){return new Vector(this.x,this.y,this.z);}
  dot(p){return this.x*p.x+this.y*p.y+this.z*p.z;}
  addScaledVector(p,k){this.x+=p.x*k;this.y+=p.y*k;this.z+=p.z*k;return this;}
  normalize(){const d=Math.hypot(this.x,this.y,this.z);this.x/=d;this.y/=d;this.z/=d;return this;}
}
const context=vm.createContext({THREE:{Vector3:Vector},generatePlanetPalette:()=>({})});
const G=vm.runInContext(fs.readFileSync(path.join(__dirname,'../survey-geography.js'),'utf8')+'\nSurveyGeography',context);
const points=Array.from({length:2048},(_,i)=>{
 const y=(i+.5)/1024-1,r=Math.sqrt(1-y*y),a=i*2.3999632297;
 return new Vector(r*Math.cos(a),y,r*Math.sin(a));
});
function measure(g){
 const heights=points.map(n=>g.baseHeight(n)).sort((a,b)=>a-b);
 assert(heights.every(Number.isFinite));
 return [Math.round(100*heights.filter(h=>h<0).length/heights.length),Math.round(heights[1945])];
}
for(const theme of G.themes){
 const g=new G.Globe(theme,'Parade-01'), same=new G.Globe(theme,'Parade-01');
 assert.deepEqual(measure(g),measure(same));
 assert.notDeepEqual(measure(g),measure(new G.Globe(theme,'Parade-02')));
 console.log(theme.name,...measure(g));
}
// Hold the noise seed constant to isolate the effect of the words.
const g=new G.Globe(G.themes[0],'sample plains'),m=new G.Globe(G.themes[0],'sample mountains');
m.seed=g.seed;m.theme.relief=g.theme.relief;
assert(measure(m)[1]>measure(g)[1]+30);
const islands=new G.Globe(G.themes[0],'sample islands');islands.seed=g.seed;
assert(measure(islands)[0]>measure(g)[0]);
