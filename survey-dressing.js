// Asset coordinates are chart coordinates. Rendering a different LOD never rolls
// another site, and a cell always regenerates the same vegetation when revisited.
class SurveyDressing {
  constructor(globe,root) {
    this.globe=globe;
    this.root=root;
    this.cells=new Map();
    this.planting=[];
    this.sites=globe.landmarks.map((site,i)=>({site,authored:i%2===1,lod:'',slot:null}));
    this.tuftMesh=this.grassGeometry();
    this.leafMesh=this.leafGeometry();
    this.flowerMesh=this.grassGeometry(true);
    this.tuftMaterial=new THREE.MeshLambertMaterial({vertexColors:true,side:THREE.DoubleSide});
    this.tuftMaterial.onBeforeCompile=shader=>{
      shader.vertexShader=shader.vertexShader.replace('#include <begin_vertex>',`
        #include <begin_vertex>
        #ifdef USE_INSTANCING
          float meters=length((modelViewMatrix*instanceMatrix*vec4(0.,0.,0.,1.)).xyz);
          transformed*=1.-smoothstep(30.,59.,meters);
        #endif`);
    };
    this.distant=new Map();
    this.crownShape=this.distantTree(globe.theme.id==='BioluminescentForest');
    this.crownPaint=new THREE.MeshLambertMaterial({vertexColors:true,flatShading:true});
    this.closed=false;
    this.ready=this.load();
  }
  distantTree(fungus) {
    // One small colored mesh per silhouette includes the trunk and canopy.
    const vertices=[],colors=[];
    const part=(shape,color,x,y,z,sx,sy,sz)=>{
      const triangles=shape.index?shape.toNonIndexed():shape;
      const pos=triangles.attributes.position;
      const tint=new THREE.Color(color);
      for(let i=0;i<pos.count;i++){
        vertices.push(x+pos.getX(i)*sx,y+pos.getY(i)*sy,z+pos.getZ(i)*sz);
        colors.push(tint.r,tint.g,tint.b);
      }
      triangles.dispose();
      if(triangles!==shape) shape.dispose();
    };
    const palette=this.globe.palette;
    part(new THREE.CylinderGeometry(.10,.17,1.3,5),palette.bark,0,-.35,0,1,1,1);
    const crown=fungus?palette.secondary:palette.foliage;
    part(new THREE.IcosahedronGeometry(1,0),crown,0,.38,0,.91,fungus?.16:.56,.85);
    part(new THREE.IcosahedronGeometry(1,0),crown,-.37,.12,.12,.57,fungus?.14:.38,.58);
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(vertices,3));
    geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    geometry.computeVertexNormals();
    return geometry;
  }
  async load() {
    try {
      await PlanetArt.load();
      if(this.closed) return;
      this.art=PlanetArt.forWorld(this.globe.theme.id,this.globe.seed,this.globe.palette);
      this.plants={};
      for(const habitat of ['ground','shore','submerged']) this.plants[habitat]=this.art.groundPlants(habitat);
    } catch(error) {
      console.warn('Surface scenery unavailable',error);
    }
  }
  leafGeometry() {
    // A low carpet of broad leaves fills the spaces between authored plant clusters.
    const points=[],colors=[],shade=new THREE.Color(this.globe.palette.moss);
    const light=shade.clone().lerp(new THREE.Color(this.globe.palette.ground),.35).multiplyScalar(1.35);
    for(let i=0;i<12;i++){
      const angle=i*2.4,x=Math.cos(angle),z=Math.sin(angle),length=.45+.10*(i%5);
      const root=[0,.035,0],tip=[x*length,.13+(i%3)*.08,z*length];
      const ridge=[x*.36,.25,z*.36];
      const left=[x*.36-z*.14,.13,z*.36+x*.14],right=[x*.36+z*.14,.13,z*.36-x*.14];
      points.push(...root,...left,...ridge,...left,...tip,...ridge,...root,...ridge,...right,...ridge,...tip,...right);
      for(const color of [shade,shade,light,shade,light,light,shade,light,shade,light,light,shade])
        colors.push(color.r,color.g,color.b);
    }
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
    geometry.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    geometry.computeVertexNormals();
    return geometry;
  }
  grassGeometry(bloom=false) {
    const p=[], colors=[];
    const root=new THREE.Color(this.globe.palette.grass).multiplyScalar(.45);
    const tip=new THREE.Color(this.globe.palette.grass).lerp(new THREE.Color(this.globe.palette.flower),.10);
    for(let i=0;i<8;i++) {
      const angle=i*2.4, x=Math.cos(angle), z=Math.sin(angle), h=.45+.07*(i%5);
      const a=[x*.08-z*.046,0,z*.08+x*.046], b=[x*.08+z*.046,0,z*.08-x*.046];
      const mid=[x*.21,h*.68,z*.21], end=[x*.41,h,z*.41];
      p.push(...a,...b,...mid,...b,...end,...mid);
      for(const color of [root,root,tip,root,tip,tip]) colors.push(color.r,color.g,color.b);
    }
    if(bloom){
      const petal=new THREE.Color(this.globe.palette.flower);
      for(let stem=0;stem<3;stem++){
        const x=.24*Math.cos(stem*2.4),z=.24*Math.sin(stem*2.4),h=.42+.09*stem;
        p.push(x-.014,0,z,x+.014,0,z,x,h,z);
        for(const c of [root,root,tip]) colors.push(c.r,c.g,c.b);
        for(let k=0;k<5;k++){
          const a=k*1.2566,b=a+.98;
          p.push(x,h,z,x+.11*Math.cos(a),h+.045,z+.11*Math.sin(a),x+.11*Math.cos(b),h+.045,z+.11*Math.sin(b));
          for(let j=0;j<3;j++)colors.push(petal.r,petal.g,petal.b);
        }
      }
    }
    const g=new THREE.BufferGeometry();
    g.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
    g.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    g.computeVertexNormals();
    return g;
  }
  place(parent,options) {
    return Promise.resolve(this.art.place(parent,options)).catch(error=>{
      if(!this.closed && parent.parent) console.warn('Surface model unavailable',error);
    });
  }
  release(group) {
    if(!group) return;
    this.art?.release(group);
    group.removeFromParent();
  }
  landmarks(normal,altitude,active) {
    for(const item of this.sites) {
      const site=item.site;
      const range=Math.hypot(normal.distanceTo(site.normal)*this.globe.radius,altitude);
      const lod=active && range>700?'hidden':active && range<(item.lod==='near'?460:380)?'near':'orbit';
      if(lod==='hidden'){this.release(item.slot);item.slot=null;item.lod=lod;continue;}
      if(item.lod===lod) continue;
      item.lod=lod;
      const old=item.slot, slot=new THREE.Group();
      item.slot=slot;
      this.root.add(slot);
      const position=site.normal.clone().multiplyScalar(this.globe.radius+this.globe.height(site.normal)-1);
      this.place(slot,{kind:'landmark',seed:site.seed,position,height:site.height,normal:site.normal,lod,authored:item.authored})
        .then(()=>this.release(old));
    }
  }
  buildCell(face,ix,iy,n) {
    const g=this.globe, group=new THREE.Group();
    this.root.add(group);
    const cellSeed=SurveyGeography.hash(g.seed+'/'+face+'/'+ix+'/'+iy);
    const draw=(i,ch)=>SurveyGeography.random(cellSeed,i,ch);
    const count=128;
    const obstacles=[],foodPatches=[],slopeAt=surveySlopeSampler(g);
    const forest=['LushForest','BioluminescentForest','GardenAfterRain','RomanticHaven'].includes(g.theme.id);
    const alien=g.theme.id==='AlienWilderness';
    const sparse=['VolcanicBadlands','DrownedKingdom'].includes(g.theme.id);
    const volcanic=g.theme.id==='VolcanicBadlands';
    // Cube-face cells cover more land near the face center. Scale planting
    // by real surface area so the same biome has comparable spacing everywhere.
    const u=(ix+.5)*2/count-1,v=(iy+.5)*2/count-1;
    const area=(2*g.radius/count)**2/(1+u*u+v*v)**1.5;
    const spacing=sparse?1.8:forest||alien?1.32:1.48;
    const turf=Math.min(2400,Math.ceil(area*(g.landscape ? g.landscape.cover*(.65+.52*g.woodland(SurveyGeography.onFace(face,u,v))) : 1)/(spacing*spacing)));
    const flowers=new THREE.InstancedMesh(this.flowerMesh,this.tuftMaterial,Math.ceil(turf/5));
    const leaves=new THREE.InstancedMesh(this.leafMesh,this.tuftMaterial,turf);
    let blooming=0,leafCount=0;
    const tufts=new THREE.InstancedMesh(this.tuftMesh,this.tuftMaterial,turf);
    const dummy=new THREE.Object3D(), up=new THREE.Vector3(0,1,0), jobs=[];
    let visible=0;
    // Related plants share a patch. Its canopy, understory, wood and stones
    // each have their own slots, so small plants cannot displace the canopy.
    const layers=forest ? ['canopy','canopy','understory','understory','understory','wood','rock','understory']
      : alien ? ['canopy','understory','canopy','understory','rock','understory','understory']
      : volcanic ? ['rock','understory','rock','understory','rock','canopy']
      : ['understory','rock','canopy','understory','understory'];
    const patchArea=forest||alien?140:sparse?225:190;
    const patches=Math.min(34,Math.max(12,Math.ceil(area/patchArea)));
    const patchSide=Math.ceil(Math.sqrt(patches));
    for(let i=0;i<patches;i++){
      const row=Math.floor(i/patchSide);
      const columns=Math.min(patchSide,patches-row*patchSide);
      const center=SurveyGeography.onFace(face,-1+(ix+(i%patchSide+draw(i,1))/columns)*2/count,
        -1+(iy+(row+draw(i,2))/Math.ceil(patches/patchSide))*2/count);
      const north=SurveyGeography.northAt(center),east=north.clone().cross(center);
      const cover=SurveyGeography.noise(g.seed+29,center.x*100,center.y*100,center.z*100);
      const region=g.sample(center);
      const altitude=region.ground-region.water;
      const moisture=SurveyGeography.clamp(.55+cover*.55+Math.exp(-Math.max(0,region.bank)/28)*.32);
      const exposure=SurveyGeography.smooth(70,240,altitude);
      const members=Math.max(2,Math.round(layers.length*(.40+.42*g.woodland(center)+.5*moisture-.40*exposure)));
      for(let j=0;j<members;j++){
        const id=i*16+j;
        let layer=layers[j%layers.length];
        if(exposure>.45 && draw(id,37)<exposure*.7) layer='rock';
        else if(moisture>.72 && layer==='wood' && draw(id,38)<.5) layer='understory';
        n.copy(center).addScaledVector(north,(draw(id,22)-.5)*18/g.radius)
          .addScaledVector(east,(draw(id,23)-.5)*18/g.radius).normalize();
        if(g.outpostSite && n.distanceTo(g.outpostSite.normal)*g.radius<g.outpostSite.radius)continue;
        const sample=g.sample(n), depth=sample.water-sample.ground;
        if(depth>.6 && g.theme.id!=='DrownedKingdom') continue;
        const upDot=slopeAt(n);
        if(draw(id,74)>=SurveyGeography.smooth(cliffBareUp,cliffStartUp,upDot))continue;
        const slopeDegrees=Math.acos(upDot)*180/Math.PI;
        const habitat=depth>.4?'submerged':sample.bank<5 || Math.abs(depth)<1.2?'shore':'ground';
        // Keep the touchdown spot open while leaving canopy on either side.
        if(layer==='canopy' && n.distanceTo(g.spawn)*g.radius<8) continue;
        if(g.roamingGround && (layer==='canopy' || layer==='rock') &&
          n.distanceTo(g.roamingGround.normal)*g.radius<g.roamingGround.radius+3)continue;
        const kind=layer==='rock'?'rock':'vegetation';
        if(layer==='understory' && foodPatches.length<36)foodPatches.push({n:n.clone(),mesh:group});
        if(layer==='canopy' || layer==='rock')obstacles.push({normal:n.clone(),radius:layer==='canopy'?3:1.5});
        jobs.push(this.place(group,{kind,layer,seed:SurveyGeography.hash(cellSeed+'/'+id),
          position:n.clone().multiplyScalar(g.radius+sample.ground-.06),normal:n.clone(),height:5,habitat,slopeDegrees}));
      }
    }

    // Stream the dense grass in short batches so crossing a cell leaves time for input.
    let cursor=0;
    this.planting.push(()=>{
      if(!group.parent) return true;
      const stop=Math.min(cursor+96,turf);
      for(let i=cursor;i<stop;i++){
        // Jitter a grid to avoid clumps separated by large bare gaps.
        const side=Math.ceil(Math.sqrt(turf));
        SurveyGeography.onFace(face,-1+(ix+(i%side+draw(i,1))/side)*2/count,
          -1+(iy+(Math.floor(i/side)+draw(i,2))/side)*2/count,n);
        if(g.outpostSite && n.distanceTo(g.outpostSite.normal)*g.radius<g.outpostSite.radius)continue;
        const sample=g.sample(n);
        const depth=sample.water-sample.ground;
        const habitat=depth>.3?'submerged':sample.bank<5 || Math.abs(depth)<1.2?'shore':'ground';
        if(volcanic && depth>0) continue;
        const upDot=slopeAt(n);
        if(draw(i,75)>=SurveyGeography.smooth(cliffBareUp,cliffStartUp,upDot))continue;
        // Authored patches contain many individual leaves, stems and blooms.
        if(i%Math.max(5,Math.ceil(turf/140))===0 && this.plants[habitat].length){
          const pool=this.plants[habitat],plant=pool[Math.floor(draw(i,31)*pool.length)];
          const slope=Math.acos(upDot)*180/Math.PI;
          if(slope<=(plant.placement.maxSlopeDegrees??90)){
            jobs.push(this.place(group,{kind:'vegetation',plant,seed:SurveyGeography.hash(cellSeed+'/cover/'+i),
              normal:n.clone(),position:n.clone().multiplyScalar(g.radius+sample.ground-.045)}));
            continue;
          }
        }
        if(depth>.3) continue;
        dummy.position.copy(n).multiplyScalar(g.radius+sample.ground-.06);
        dummy.quaternion.setFromUnitVectors(up,n);
        dummy.rotateY(draw(i,4)*Math.PI*2);
        dummy.scale.setScalar(.45+draw(i,5)*.85);
        dummy.updateMatrix();
        if(!sparse && blooming<flowers.instanceMatrix.count && i%3===0 && SurveyGeography.noise(g.seed+45,n.x*330,n.y*330,n.z*330)>-.18)
          flowers.setMatrixAt(blooming++,dummy.matrix);
        else if(draw(i,51)<.55) leaves.setMatrixAt(leafCount++,dummy.matrix);
        else tufts.setMatrixAt(visible++,dummy.matrix);
      }
      cursor=stop;
      if(cursor<turf) return false;
      Promise.all(jobs).then(()=>{if(!this.closed && group.parent) this.art.batchStatic(group);});
      tufts.count=visible;
      if(visible) {tufts.computeBoundingSphere();group.add(tufts);}
      leaves.count=leafCount;
      if(leafCount){leaves.computeBoundingSphere();group.add(leaves);}
      flowers.count=blooming;
      if(blooming){flowers.computeBoundingSphere();group.add(flowers);}
      return true;
    });
    return {group,tufts,flowers,leaves,obstacles,foodPatches};
  }
  // Outside the detailed cells, show cheap crown silhouettes at the same patch centers.
  farCanopy(face,x,y) {
    const g=this.globe, seed=SurveyGeography.hash(g.seed+'/'+face+'/'+x+'/'+y);
    const mesh=new THREE.InstancedMesh(this.crownShape,this.crownPaint,32);
    const dummy=new THREE.Object3D(),up=new THREE.Vector3(0,1,0);
    const slopeAt=surveySlopeSampler(g);
    let count=0;
    for(let i=0;i<16;i++){
      const u=-1+(x+SurveyGeography.random(seed,i,1))/64;
      const v=-1+(y+SurveyGeography.random(seed,i,2))/64;
      const center=SurveyGeography.onFace(face,u,v);
      const north=SurveyGeography.northAt(center), east=north.clone().cross(center);
      for(let j=0;j<2;j++){
        const id=i*10+j;
        const n=center.clone().addScaledVector(north,(SurveyGeography.random(seed,id,22)-.5)*18/g.radius)
          .addScaledVector(east,(SurveyGeography.random(seed,id,23)-.5)*18/g.radius).normalize();
        if(g.outpostSite && n.distanceTo(g.outpostSite.normal)*g.radius<g.outpostSite.radius)continue;
        const sample=g.sample(n);
        if(sample.water>sample.ground || sample.ground>170) continue;
        if(SurveyGeography.random(seed,id,74)>=SurveyGeography.smooth(cliffBareUp,cliffStartUp,slopeAt(n)))continue;
        const size=2+SurveyGeography.random(seed,id,31)*2.5;
        dummy.position.copy(n).multiplyScalar(g.radius+sample.ground+size);
        dummy.quaternion.setFromUnitVectors(up,n);
        dummy.scale.set(size*1.2,size*.83,size);
        dummy.updateMatrix();mesh.setMatrixAt(count++,dummy.matrix);
      }
    }
    mesh.count=count;mesh.computeBoundingSphere();this.root.add(mesh);
    return mesh;
  }
  stream(normal,altitude,active) {
    if(!this.art) return;
    const deadline=performance.now()+2;
    while(this.planting.length && performance.now()<deadline){
      if(this.planting[0]()) this.planting.shift();
    }
    this.landmarks(normal,altitude,active);
    const [f0,u0,v0]=SurveyGeography.chart(normal);
    const zone=active && altitude<340 ? [f0,Math.floor((u0+1)*64),Math.floor((v0+1)*64)].join('/') : 'orbit';
    if(this.streamComplete && zone===this.lastZone) return;
    this.lastZone=zone;
    const wanted=new Map(), far=new Map(), p=new THREE.Vector3();
    if(active && altitude<340) {
      const [face,u,v]=SurveyGeography.chart(normal), count=128;
      const cx=Math.min(count-1,Math.floor((u+1)*.5*count)),cy=Math.min(count-1,Math.floor((v+1)*.5*count));
      // Sampling beyond a face edge and converting back also streams its neighbors.
      const wooded=['LushForest','BioluminescentForest','RomanticHaven','GardenAfterRain'].includes(this.globe.theme.id);
      const radius=wooded?4:2;
      for(let j=-radius;j<=radius;j++) for(let i=-radius;i<=radius;i++) {
        SurveyGeography.onFace(face,-1+(cx+i+.5)*2/count,-1+(cy+j+.5)*2/count,p);
        const [f,a,b]=SurveyGeography.chart(p);
        const x=Math.min(count-1,Math.floor((a+1)*.5*count)),y=Math.min(count-1,Math.floor((b+1)*.5*count));
        const cells=Math.max(Math.abs(i),Math.abs(j))<=1?wanted:far;
        cells.set([f,x,y].join('/'),[f,x,y,normal.distanceToSquared(p)]);
      }
    }
    for(const [key,cell] of this.cells) {
      if(wanted.has(key)) continue;
      this.release(cell.group);
      cell.tufts.dispose();cell.flowers.dispose();cell.leaves.dispose();
      this.cells.delete(key);
    }
    for(const [key,mesh] of this.distant){
      if(far.has(key) && !wanted.has(key)) continue;
      mesh.removeFromParent();mesh.dispose();this.distant.delete(key);
    }
    const farCells=[...far].filter(([key])=>!this.distant.has(key) && !wanted.has(key));
    farCells.sort((a,b)=>a[1][3]-b[1][3]);
    for(const [key,[f,x,y]] of farCells.slice(0,1)) this.distant.set(key,this.farCanopy(f,x,y));
    const next=[...wanted].filter(([key])=>!this.cells.has(key)).sort((a,b)=>a[1][3]-b[1][3])[0];
    this.streamComplete=!next && !farCells.length;
    if(next) {
      const [f,x,y]=next[1];
      this.cells.set(next[0],this.buildCell(f,x,y,p));
    }
  }
  dispose() {
    this.closed=true;
    this.planting.length=0;
    for(const cell of this.cells.values()) {this.release(cell.group);cell.tufts.dispose();cell.flowers.dispose();cell.leaves.dispose();}
    for(const item of this.sites) this.release(item.slot);
    this.cells.clear();
    this.art?.dispose();
    for(const mesh of this.distant.values()){mesh.removeFromParent();mesh.dispose();}
    this.distant.clear();this.crownShape.dispose();this.crownPaint.dispose();
    this.leafMesh.dispose();this.flowerMesh.dispose();this.tuftMesh.dispose();
    this.tuftMaterial.dispose();
  }
}
