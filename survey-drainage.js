// Priority flood from the coast. Each visited cell drains to an earlier cell,
// including through depressions whose spill elevation becomes their lake level.
function surveyDrain(raw,rain,width,rows){
  const level=raw.slice(), parent=new Int32Array(raw.length).fill(-2)
  const flow=rain.slice(), order=[], heap=[]
  function push(i){
    let k=heap.length
    heap.push(i)
    while(k>0){
      const p=(k-1)>>1
      if(level[heap[p]]<=level[i]) break
      heap[k]=heap[p]; k=p
    }
    heap[k]=i
  }
  function pop(){
    const first=heap[0], last=heap.pop()
    if(heap.length){
      let k=0
      while(k*2+1<heap.length){
        let c=k*2+1
        if(c+1<heap.length && level[heap[c+1]]<level[heap[c]]) c++
        if(level[last]<=level[heap[c]]) break
        heap[k]=heap[c]; k=c
      }
      heap[k]=last
    }
    return first
  }
  for(let i=0;i<raw.length;i++){
    
    if(raw[i]<=0){
      parent[i]=-1;level[i]=0;push(i)
    }
  }
  while(heap.length){
    const i=pop(),x=i%width,z=Math.floor(i/width)
    order.push(i)
    for(let dz=-1;dz<=1;dz++)for(let dx=-1;dx<=1;dx++){
      const a=(x+dx+width)%width,b=z+dz,j=b*width+a
      if(b<0||b>=rows||parent[j]!==-2) continue
      parent[j]=i;level[j]=Math.max(raw[j],level[i]);push(j)
    }
  }
  for(let k=order.length-1;k>=0;k--){
    const i=order[k]
    if(parent[i]>=0) flow[parent[i]]+=flow[i]
  }
  return {level,parent,flow}
}


// Drain once over the globe. A spatial index lets every terrain tile query the same
// river segments, including on opposite sides of a cube face or longitude seam.
class SurveyRivers {
  // This numerical pass is shared by the worker and the synchronous fallback.
  static grid(globe) {
    const rows=144,width=rows*2,count=rows*width;
    const raw=new Float32Array(count), rain=new Float32Array(count);
    const xyz=new Float32Array(count*3), n={x:0,y:0,z:0};
    for(let i=0;i<count;i++){
      const lat=((Math.floor(i/width)+.5)/rows-.5)*Math.PI, lon=(i%width)/width*Math.PI*2;
      n.x=Math.cos(lat)*Math.sin(lon); n.y=Math.sin(lat); n.z=Math.cos(lat)*Math.cos(lon);
      raw[i]=globe.baseHeight(n);
      rain[i]=(globe.landscape?.rain ?? 1)*Math.cos(lat)*(.85+.45*SurveyGeography.noise(globe.seed+8,n.x*9,n.y*9,n.z*9));
      xyz.set([n.x*globe.radius,n.y*globe.radius,n.z*globe.radius],i*3);
    }
    return {rows,width,raw,xyz,...surveyDrain(raw,rain,width,rows)};
  }
  constructor(globe,grid=SurveyRivers.grid(globe)) {
    const {raw,xyz,level,parent,flow,rows,width}=grid,count=raw.length;
    this.grid=grid;
    this.bins=new Map();
    this.radius=globe.radius;
    this.cell=100;
    this.reaches=[];
    for(let i=0;i<count;i++){
      const j=parent[i];
      if(j<0 || level[i]<=0) continue;
      const lake=level[i]-raw[i]>1.2;
      if(!lake && flow[i]<26) continue;
      const a=new THREE.Vector3().fromArray(xyz,3*i), b=new THREE.Vector3().fromArray(xyz,3*j), delta=b.clone().sub(a);
      const widthM=lake ? Math.min(55,18+level[i]-raw[i]) : Math.min(46,(globe.landscape?.width ?? 1)*Math.min(30,3+.82*Math.sqrt(flow[i])));
      const side=a.clone().cross(delta).normalize();
      const bend=lake?0:widthM*(SurveyGeography.random(globe.seed,i,32)-.5)*1.9;
      const reach={a,b,delta,side,bend,length2:delta.lengthSq(),start:level[i],end:level[j],width:widthM,lake};
      // A high-flow reach crossing a ledge spills into a plunge pool below.
      const drop=reach.start-reach.end;
      reach.fall=!lake && flow[i]>=55 && drop>8 && drop/Math.sqrt(reach.length2)>.19;
      this.reaches.push(reach);
      if(lake) continue; // Flooded basins use their spill plane and actual terrain contour.
      const pad=widthM*2+Math.abs(bend)+8;
      const lo=a.clone().min(b).addScalar(-pad).divideScalar(this.cell).floor();
      const hi=a.clone().max(b).addScalar(pad).divideScalar(this.cell).floor();
      for(let x=lo.x;x<=hi.x;x++) for(let y=lo.y;y<=hi.y;y++) for(let z=lo.z;z<=hi.z;z++){
        const key=[x,y,z].join('/');
        if(!this.bins.has(key)) this.bins.set(key,[]);
        this.bins.get(key).push(reach);
      }
    }
  }
  sample(n,base) {
    const r=this.radius, x=n.x*r,y=n.y*r,z=n.z*r;
    const key=[x,y,z].map(v=>Math.floor(v/this.cell)).join('/');
    let ground=base,water=0,bank=Infinity,flow=0,rapid=0;
    const {rows,width,raw,level}=this.grid;
    const lon=(Math.atan2(n.x,n.z)/(2*Math.PI)+1)*width;
    const lat=Math.max(0,Math.min(rows-1,(Math.asin(Math.max(-1,Math.min(1,n.y)))/Math.PI+.5)*rows-.5));
    const col=Math.floor(lon),row=Math.floor(lat);
    let spill=0,coverage=0,strongest=0;
    for(let j=0;j<2;j++) for(let i=0;i<2;i++){
      const id=Math.min(rows-1,row+j)*width+(col+i)%width;
      const weight=(i?lon-col:1-(lon-col))*(j?lat-row:1-(lat-row));
      if(weight<=0 || level[id]<=0 || raw[id]>=level[id]-.1) continue;
      // Don't interpolate the spill elevations of different basins.
      if(!spill || weight>strongest){spill=level[id];strongest=weight;}
    }
    if(spill){
      for(let j=0;j<2;j++) for(let i=0;i<2;i++){
        const id=Math.min(rows-1,row+j)*width+(col+i)%width;
        if(level[id]===spill && raw[id]<spill-.1)
          coverage+=(i?lon-col:1-(lon-col))*(j?lat-row:1-(lat-row));
      }
      // Grade the bed into a dry rim; the lake itself stays horizontal.
      // Where the drainage grid meets finer relief, close the basin with a
      // narrow dry sill. Both sides taper into the original terrain.
      const rim=SurveyGeography.smooth(.03,.13,coverage)*(1-SurveyGeography.smooth(.26,.43,coverage));
      ground=base+rim*Math.max(0,spill+1-base);
      if(coverage>=.20) water=spill;
      bank=Math.abs(ground-spill)*3;
    }
    let bankFloor=-Infinity,channelBed=Infinity;
    for(const s of this.bins.get(key)||[]){
      const dx=x-s.a.x,dy=y-s.a.y,dz=z-s.a.z,d=s.delta;
      const t=Math.max(0,Math.min(1,(dx*d.x+dy*d.y+dz*d.z)/s.length2));
      // Bend between drainage nodes. The offset vanishes at each confluence.
      const bend=s.bend*Math.sin(Math.PI*t)*Math.sin(2*Math.PI*t);
      const distance=Math.hypot(dx-t*d.x-bend*s.side.x,dy-t*d.y-bend*s.side.y,dz-t*d.z-bend*s.side.z);
      const q=distance/s.width;
      if(q>=2) continue;
      const progress=s.fall ? .32*t+.68*SurveyGeography.smooth(.54,.64,t):t;
      const surface=SurveyGeography.mix(s.start,s.end,progress);
      const plunge=s.fall?SurveyGeography.smooth(.50,.58,t)*(1-SurveyGeography.smooth(.66,.87,t)):0;
      const depth=Math.min(5,s.width*.18)+plunge*2;
      const bed=surface-depth*(1-q*q);
      // A channel has a downhill grade along its length and level water
      // across its width. Shape the banks in the terrain itself.
      if(q<1){
        if(surface>water || (surface===water && bed<ground)){
          water=surface;channelBed=bed;flow=t*Math.sqrt(s.length2);
          rapid=plunge*(1-SurveyGeography.smooth(.5,1,q));
        }
      } else {
        const join=SurveyGeography.smooth(1.24,1.9,q);
        const shoulder=surface+.6+Math.min(2,depth*(q*q-1));
        bankFloor=Math.max(bankFloor,SurveyGeography.mix(shoulder,base,join));
      }
      bank=Math.min(bank,Math.abs(distance-s.width));
    }
    if(Number.isFinite(channelBed)) ground=channelBed;
    else if(ground>=water) ground=Math.max(ground,bankFloor);
    return {ground,water,bank,flow,rapid};
  }
}
