// A small wrapping pigment tile. Marks inherit the soil color from the terrain.
function surveyGroundTexture(globe){
  const canvas=document.createElement('canvas');
  canvas.width=canvas.height=128;
  const ctx=canvas.getContext('2d'),size=canvas.width;
  const theme=globe.theme.id;
  const beach=['TropicalCoast','DrownedKingdom'].includes(theme);
  const stone=['VolcanicBadlands','Stormlands','AlienWilderness'].includes(theme);
  const spores=theme==='BioluminescentForest';
  const widthRatio=beach ? 0.70 : stone ? 0.48 : 0.24;
  let draw=0;
  const random=()=>SurveyGeography.random(globe.seed,++draw,81);
  ctx.fillStyle='#808080';ctx.fillRect(0,0,size,size);
  for(let i=0;i<440;i++){
    const x=random()*size,y=random()*size,angle=random()*Math.PI*2;
    const large=i<55;
    const length=large ? 5+random()*9 : 1+random()*(beach?1.6:4);
    const width=length*widthRatio;
    const shade=Math.round(large?110+random()*38:55+random()*150);
    ctx.fillStyle='rgb('+shade+','+shade+','+shade+')';
    // Wrap marks crossing an edge so repeating the tile never cuts a shape in half.
    for(const dx of [0,x<size/2?size:-size])for(const dy of [0,y<size/2?size:-size]){
      if(x+dx < -length || x+dx>size+length || y+dy < -length || y+dy>size+length)continue;
      ctx.save();ctx.translate(x+dx,y+dy);ctx.rotate(angle);
      ctx.beginPath();ctx.moveTo(-length,0);ctx.lineTo(-.25*length,width);
      ctx.lineTo(length,stone ? .45*width : 0);ctx.lineTo(.1*length,-width);ctx.fill();
      if(spores && !large && i%5===0){
        ctx.fillStyle='#c2c2c2';ctx.fillRect(0,0,1.5,1.5);
      }
      ctx.restore();
    }
  }
  const texture=new THREE.CanvasTexture(canvas);
  texture.wrapS=texture.wrapT=THREE.RepeatWrapping;
  texture.colorSpace=THREE.NoColorSpace;
  return texture;
}

// Cosine of the angle between a rock face and the planet's local up direction.
const cliffStartUp=Math.cos(35*Math.PI/180);
const cliffBareUp=Math.cos(52*Math.PI/180);

// Sample the same triangle diagonal and vertex grid as the finest streamed tile.
// A planting cell reuses normals for the many blades rooted on the same facet.
function surveySlopeSampler(globe){
  const normals=new Map(),grid=SurveyTerrain.divisions*2**SurveyTerrain.maxLevel;
  return function(normal){
    const [face,u,v]=SurveyGeography.chart(normal);
    const x=(u+1)*grid/2,y=(v+1)*grid/2;
    const i=Math.min(grid-1,Math.floor(x)),j=Math.min(grid-1,Math.floor(y));
    const upper=x-i+y-j>1,key=((face*grid+j)*grid+i)*2+Number(upper);
    let plane=normals.get(key);
    if(!plane){
      const point=(a,b)=>{
        const n=SurveyGeography.onFace(face,2*a/grid-1,2*b/grid-1);
        return n.multiplyScalar(globe.radius+globe.height(n));
      };
      const a=upper?point(i+1,j+1):point(i,j);
      plane=point(i+1,j).sub(a).cross(point(i,j+1).sub(a)).normalize();
      normals.set(key,plane);
    }
    return Math.min(1,Math.abs(plane.dot(normal)));
  };
}

// Cube-sphere quadtree. Children replace their parent together, and edge skirts
// cover the gap between adjacent tiles of different resolutions.
class SurveyTerrain {
  static divisions = 12;
  static maxLevel = 8;

  constructor(globe) {
    this.globe=globe;
    this.group=new THREE.Group();
    this.surface=new THREE.MeshStandardMaterial({vertexColors:true, roughness:1, flatShading:true});
    // Each triangle gets one subtle pigment from its corner. Keep most of the
    // interpolated color so neighboring meadow, rock and shore still blend.
    this.orbitLight={value:1};
    this.groundTexture=surveyGroundTexture(globe);
    this.surface.onBeforeCompile=shader=>{
      shader.uniforms.groundTexture={value:this.groundTexture};
      shader.uniforms.cliffColor={value:new THREE.Color(globe.palette.cliff || globe.palette.stone)};
      shader.uniforms.orbitLight=this.orbitLight;
      shader.uniforms.planetSun={value:surveyLighting(globe).direction.clone()
        .applyQuaternion(SurveyGeography.frame(globe.spawn,globe.forward))};
      shader.vertexShader='flat out vec3 facetPigment; varying vec3 radial; varying vec3 groundMeters;\n'+shader.vertexShader;
      shader.vertexShader=shader.vertexShader.replace('#include <color_vertex>',`
        #include <color_vertex>
        radial=normalize(position);
        groundMeters=position;
        float grain=fract(dot(floor(position*2.),vec3(.143,.317,.259)));
        facetPigment=color*(.84+.32*grain);
      `);
      shader.fragmentShader='flat in vec3 facetPigment; varying vec3 radial; varying vec3 groundMeters; uniform vec3 cliffColor; uniform sampler2D groundTexture; uniform float orbitLight; uniform vec3 planetSun;\n'+shader.fragmentShader;
      shader.fragmentShader=shader.fragmentShader.replace('#include <color_fragment>',
        `diffuseColor.rgb*=mix(vColor.rgb,facetPigment,.47);
         vec3 rockNormal=normalize(cross(dFdx(groundMeters),dFdy(groundMeters)));
         float up=abs(dot(rockNormal,normalize(radial)));
         float rock=1.-smoothstep(${cliffBareUp.toFixed(6)},${cliffStartUp.toFixed(6)},up);
         diffuseColor.rgb=mix(diffuseColor.rgb,cliffColor,rock);
         diffuseColor.rgb*=mix(1.,.32+.79*smoothstep(-.48,.78,dot(normalize(radial),planetSun)),orbitLight);
         // Blend three projections around the sphere, using the same meter scale on every tile.
         if(orbitLight<.99){
           vec3 weights=mix(abs(normalize(radial)),abs(rockNormal),rock);
           weights=pow(weights,vec3(4.));
           weights/=dot(weights,vec3(1.));
           vec3 uv=groundMeters/3.7;
           float pigment=dot(weights,vec3(texture2D(groundTexture,uv.yz).r,
             texture2D(groundTexture,uv.zx).r,texture2D(groundTexture,uv.xy).r));
           // Broken strata follow elevation, so the bands wrap around a bluff.
           float bed=length(groundMeters)*3.2+sin(dot(groundMeters,vec3(.23,.17,.29)))+2.*pigment;
           float strata=sin(bed)*(1.-smoothstep(.4,2.,fwidth(bed)));
           float detail=mix((pigment-.502)*1.75,(pigment-.502)*.8+.17*strata,rock);
           diffuseColor.rgb*=1.+detail*(1.-orbitLight);
         }`);
    };
    this.colors={frost:new THREE.Color(0xb8d9e8)};
    for (const [key,hex] of Object.entries(globe.palette)) {
      if(key!=='name') this.colors[key]=new THREE.Color(hex);
    }
    this.waves=surveyWaves(globe);
    this.water=surveyWaterMaterial(globe,this.waves);
    this.oceanBorders=new Map();
    this.tiles=Array.from({length:6},(_,face)=>this.tile(face,0,0,0));
  }
  waterHeight(normal,time=this.water.uniforms.time.value){
    return surveyWaterHeight(this.globe,this.waves,normal,time,this.water.uniforms.strength.value);
  }
  sampleVertex(n,c){
    const g=this.globe,sample=g.sample(n),h=sample.ground;
    const lush=SurveyGeography.noise(g.seed+213,n.x*31,n.y*31,n.z*31);
    const mottling=SurveyGeography.noise(g.seed+391,n.x*380,n.y*380,n.z*380);
    const patch=.35*lush+.65*mottling;
    c.copy(this.colors.ground).lerp(this.colors.meadow,SurveyGeography.smooth(-.42,.46,patch));
    c.lerp(this.colors.soil,.83*SurveyGeography.smooth(.02,.64,-patch));
    c.lerp(this.colors.foliage,.49*g.woodland(n)*(1-SurveyGeography.smooth(70,180,h)));
    c.lerp(this.colors.stone,.88*SurveyGeography.smooth(95,285,h+lush*42));
    c.lerp(this.colors.sand,1-SurveyGeography.smooth(.5,6,h-sample.water));
    if(g.theme.id==='Stormlands')
      c.lerp(this.colors.frost,.82*SurveyGeography.smooth(160,205,h-sample.water));
    return {ground:h,water:sample.water,flow:sample.flow,rapid:sample.rapid || 0,r:c.r,g:c.g,b:c.b};
  }
  tile(face,x,y,level,shared) {
    const samples=[];
    const count=2**level, step=2/count;
    const u=-1+x*step, v=-1+y*step;
    const grid=SurveyTerrain.divisions, points=[], colors=[], indices=[], levels=[], currents=[], rapids=[];
    const n=new THREE.Vector3(), c=new THREE.Color(), g=this.globe;
    let wet=false;
    for(let j=0;j<=grid;j++) for(let i=0;i<=grid;i++) {
      SurveyGeography.onFace(face,u+step*i/grid,v+step*j/grid,n);
      // Four siblings share a (2*grid+1)-wide grid. Even coordinates already
      // exist on the parent; adjacent children also meet on the same edge.
      const key=(grid*(y%2)+j)*(2*grid+1)+grid*(x%2)+i;
      let vertex=shared?.[key];
      if(!vertex){
        vertex=this.sampleVertex(n,c);
        if(shared)shared[key]=vertex;
      }
      samples.push(vertex);
      const {ground:h,water,flow,rapid,r,g:green,b}=vertex;
      levels.push(water);currents.push(flow);rapids.push(rapid);
      points.push(n.x*(g.radius+h),n.y*(g.radius+h),n.z*(g.radius+h));
      colors.push(r,green,b);
      if(h<=water)wet=true;
      if(i<grid && j<grid) {
        const a=j*(grid+1)+i, b=a+1, d=a+grid+1;
        indices.push(a,b,d,b,d+1,d);
      }
    }
    const border=[];
    for(let i=0;i<grid;i++) border.push(i);
    for(let j=0;j<grid;j++) border.push(j*(grid+1)+grid);
    for(let i=grid;i>0;i--) border.push(grid*(grid+1)+i);
    for(let j=grid;j>0;j--) border.push(j*(grid+1));
    const start=points.length/3, skirt=Math.max(2,step*g.radius*.055);
    for(let i=0;i<border.length;i++) {
      const a=border[i], b=border[(i+1)%border.length];
      levels.push(levels[a]); currents.push(currents[a]); rapids.push(rapids[a]);
      n.fromArray(points,a*3).setLength(n.length()-skirt);
      points.push(n.x,n.y,n.z);
      colors.push(...colors.slice(a*3,a*3+3));
      indices.push(a,start+i,b,b,start+i,start+(i+1)%border.length);
    }
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(points,3));
    geo.setAttribute('color',new THREE.Float32BufferAttribute(colors,3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    const mesh=new THREE.Mesh(geo,this.surface);
    mesh.receiveShadow=true;
    mesh.castShadow=level>=4;
    let sea=null;
    if(wet) {
      // Terrain skirts hide terrain LOD gaps. Projecting those skirts onto water
      // creates a bright sawtooth at each tile border, so use only surface triangles.
      sea=new THREE.Mesh(this.waterGeometry(points,levels,currents,rapids,indices,grid),this.water);
      // Record the four open-water edges once. Adjacent levels then share
      // the coarser edge vertices, including their animated wave heights.
      const corners=sea.geometry.userData.corners;
      const rows=[i=>i*(grid+1),i=>i*(grid+1)+grid,i=>i,i=>grid*(grid+1)+i];
      const probes=[[-.001,.5],[1.001,.5],[.5,-.001],[.5,1.001]];
      const attributes=sea.geometry.attributes;
      const borders=rows.map((row,edge)=>{
        const vertex=Array.from({length:grid+1},(_,i)=>corners.get(row(i)));
        const originals=vertex.map((id,i)=>id===undefined || levels[row(i)]!==0 ? null :
          [attributes.position.getX(id),attributes.position.getY(id),attributes.position.getZ(id),
           attributes.waveMask.getX(id),attributes.waterDepth.getX(id)]);
        const [a,b]=probes[edge];
        return {vertex,originals,level,step:1,probe:SurveyGeography.onFace(face,u+a*step,v+b*step)};
      });
      this.oceanBorders.set(sea,borders);
      delete sea.geometry.userData.corners;
    }
    this.group.add(mesh);
    if(sea) this.group.add(sea);
    return {face,x,y,level,mesh,sea,samples,normal:SurveyGeography.onFace(face,u+step*.5,v+step*.5),
      span:g.radius*step,children:null};
  }
  waterGeometry(points,levels,currents,rapids,indices,grid) {
    const positions=[],depths=[],masks=[],flow=[],foam=[],faces=[];
    const radius=this.globe.radius;
    const corners=new Map(), shore=new Map();
    const heights=levels.map((_,i)=>Math.hypot(points[3*i],points[3*i+1],points[3*i+2])-radius);
    const emit=(point,height,depth,current,rapid)=>{
      point.normalize();
      const exposure=height===0 && depth>0?surveyExposure(this.waves.fetch,point):1;
      point.multiplyScalar(radius+height);
      positions.push(point.x,point.y,point.z);
      masks.push(exposure*surveyWaterEnvelope({water:height,ground:height-depth,flow:current,rapid},this.globe.theme.id==='VolcanicBadlands'));
      depths.push(depth);flow.push(current);foam.push(rapid);
      return depths.length-1;
    };
    const corner=i=>{
      if(!corners.has(i)) corners.set(i,emit(new THREE.Vector3().fromArray(points,3*i),levels[i],
        levels[i]-heights[i],currents[i],rapids[i]));
      return corners.get(i);
    };
    const cut=(wet,dry)=>{
      const key=wet+'/'+dry;
      if(!shore.has(key)){
        const head=levels[wet], bed=heights[wet], rise=heights[dry]-bed;
        const start=new THREE.Vector3().fromArray(points,3*wet);
        const end=new THREE.Vector3().fromArray(points,3*dry);
        let t=THREE.MathUtils.clamp((head-bed)/Math.max(rise,.00001),0,1);
        // Different spill planes can meet inside one coarse triangle. Find the
        // last wet point in this basin instead of ramping to its neighbor's level.
        if(levels[dry]!==head && (heights[dry]<head || levels[dry]>heights[dry])){
          let lo=0,hi=1;
          const probe=new THREE.Vector3();
          for(let j=0;j<7;j++){
            const mid=(lo+hi)*.5;
            const sample=this.globe.sample(probe.copy(start).lerp(end,mid).normalize());
            if(sample.water===head && sample.ground<head)lo=mid;
            else hi=mid;
          }
          t=(lo+hi)*.5;
        }
        const point=start.lerp(end,t);
        shore.set(key,emit(point,head,0,currents[wet],rapids[wet]));
      }
      return shore.get(key);
    };
    // Clip each terrain triangle at the shoreline, as in Dreamscape.
    // Dry vertices never contribute their default sea-level height to a lake.
    for(let k=0;k<grid*grid*6;k+=3){
      const a0=indices[k],a1=indices[k+1],a2=indices[k+2];
      if(levels[a0]>heights[a0] && levels[a1]>heights[a1] && levels[a2]>heights[a2] &&
          ((levels[a0]===levels[a1] && levels[a0]===levels[a2]) || currents[a0] || currents[a1] || currents[a2])){
        faces.push(corner(a0),corner(a1),corner(a2));
        continue;
      }
      const tri=[a0,a1,a2];
      const wet=tri.filter(i=>levels[i]>heights[i]);
      if(!wet.length)continue;
      // Flat oceans and separate lakes never share a sloped water triangle.
      // Connected river and cascade samples keep their downstream grade.
      const heads=wet.every(i=>!currents[i] && !rapids[i]) ? [...new Set(wet.map(i=>levels[i]))] : [null];
      for(const head of heads){
        const polygon=[];
        const inside=i=>levels[i]>heights[i] && (head===null || levels[i]===head);
        for(let edge=0;edge<3;edge++){
          const a=tri[edge],b=tri[(edge+1)%3],wetA=inside(a),wetB=inside(b);
          if(wetA)polygon.push(corner(a));
          if(wetA!==wetB)polygon.push(wetA?cut(a,b):cut(b,a));
        }
        for(let j=1;j+1<polygon.length;j++)faces.push(polygon[0],polygon[j],polygon[j+1]);
      }
    }
    const geometry=new THREE.BufferGeometry();
    geometry.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));
    geometry.setAttribute('waveMask',new THREE.Float32BufferAttribute(masks,1));
    geometry.setAttribute('waterDepth',new THREE.Float32BufferAttribute(depths,1));
    geometry.setAttribute('streamDistance',new THREE.Float32BufferAttribute(flow,1));
    geometry.setAttribute('rapid',new THREE.Float32BufferAttribute(foam,1));
    geometry.userData.corners=corners;
    geometry.setIndex(faces);
    return geometry;
  }
  show(tile,visible) {
    tile.mesh.visible=visible;
    if(tile.sea) tile.sea.visible=visible;
  }
  drop(tile) {
    if(tile.children) for(const child of tile.children) this.drop(child);
    tile.mesh.removeFromParent();
    this.oceanBorders.delete(tile.sea);
    tile.sea?.removeFromParent();
    tile.sea?.geometry.dispose();
    tile.mesh.geometry.dispose();
  }
  stitchOceans(){
    for(const [mesh,borders] of this.oceanBorders){
      if(!mesh.visible) continue;
      for(const border of borders){
        const [face,u,v]=SurveyGeography.chart(border.probe);
        let neighbor=this.tiles[face];
        while(neighbor.children){
          const scale=2**neighbor.level;
          const col=Math.min(2*scale-1,Math.floor((u+1)*scale))%2;
          const row=Math.min(2*scale-1,Math.floor((v+1)*scale))%2;
          neighbor=neighbor.children[row*2+col];
        }
        const step=2**Math.max(0,border.level-neighbor.level);
        if(step===border.step) continue;
        border.step=step;
        const attr=mesh.geometry.attributes;
        for(let i=1;i<border.vertex.length-1;i++){
          if(!border.originals[i]) continue;
          const nearest=step*Math.round(i/step);
          const xyz=border.originals[nearest] || border.originals[i],id=border.vertex[i];
          attr.position.setXYZ(id,xyz[0],xyz[1],xyz[2]);
          attr.waveMask.setX(id,xyz[3]);attr.waterDepth.setX(id,xyz[4]);
        }
        for(const name of ['position','waveMask','waterDepth'])attr[name].needsUpdate=true;
      }
    }
  }
  stream(normal,altitude,active) {
    this.orbitLight.value=SurveyGeography.smooth(180,this.globe.radius*.5,altitude);
    if(this.pendingSplit){this.buildChildren();return;}
    // A settled quadtree needs no traversal while the player stands still.
    if(this.settled && active===this.lastActive && Math.abs(altitude-this.lastAltitude)<2 &&
      this.lastNormal.distanceToSquared(normal)*this.globe.radius**2<4) return;
    let merged=false;
    const requests=[];
    const visit=tile=>{
      const distance=Math.hypot(normal.distanceTo(tile.normal)*this.globe.radius,Math.max(0,altitude));
      const nearEdge=Math.max(0,distance-tile.span*.72);
      const closeLimit=nearEdge<120?SurveyTerrain.maxLevel:nearEdge<320?7:nearEdge<650?5:3;
      const split=tile.level<(active?closeLimit:(normal.dot(tile.normal)>.40?3:normal.dot(tile.normal)>-.25?2:1)) && (!active || distance<tile.span*1.23);
      if(split && tile.children) {
        for(const child of tile.children) visit(child);
      } else if(split) requests.push({tile,priority:distance/tile.span});
      else if(tile.children) {
        for(const child of tile.children) this.drop(child);
        tile.children=null;merged=true;
        this.show(tile,true);
      }
    };
    for(const tile of this.tiles) visit(tile);
    requests.sort((a,b)=>a.priority-b.priority);
    // One split per frame bounds CPU and GPU uploads during high-speed approach.
    const next=requests[0]?.tile;
    this.settled=!next;
    if(!next){
      if(merged) this.stitchOceans();
      this.lastNormal=normal.clone();this.lastAltitude=altitude;this.lastActive=active;
      return;
    }
    const grid=SurveyTerrain.divisions,shared=[];
    for(let y=0;y<=grid;y++)for(let x=0;x<=grid;x++)
      shared[2*y*(2*grid+1)+2*x]=next.samples[y*(grid+1)+x];
    if(merged)this.stitchOceans();
    this.pendingSplit={parent:next,children:[],shared};
    this.buildChildren();
  }
  buildChildren(){
    const {parent,children,shared}=this.pendingSplit;
    const start=performance.now();
    do{
      const i=children.length;
      const child=this.tile(parent.face,parent.x*2+i%2,parent.y*2+Math.floor(i/2),parent.level+1,shared);
      this.show(child,false);
      children.push(child);
    }while(children.length<4 && performance.now()-start<2);
    if(children.length<4)return;
    // Keep drawing and colliding with the parent until every child is ready.
    parent.children=children;
    this.show(parent,false);
    for(const child of children)this.show(child,true);
    this.pendingSplit=null;
    this.stitchOceans();
  }
  // Intersect the exact displayed triangle with a radial ray. This also matches
  // the coarser mesh during approach and while higher-detail tiles are arriving.
  ground(normal) {
    const [face,u,v]=SurveyGeography.chart(normal);
    const fx=(u+1)*.5, fy=(v+1)*.5;
    let tile=this.tiles[face];
    while(tile.children) {
      const count=2**(tile.level+1);
      const x=Math.min(count-1,Math.floor(fx*count))%2;
      const y=Math.min(count-1,Math.floor(fy*count))%2;
      tile=tile.children[y*2+x];
    }
    const grid=SurveyTerrain.divisions,count=2**tile.level;
    const x=(fx*count-tile.x)*grid,y=(fy*count-tile.y)*grid;
    const i=Math.min(grid-1,Math.max(0,Math.floor(x))),j=Math.min(grid-1,Math.max(0,Math.floor(y)));
    const a=j*(grid+1)+i, b=a+1, d=a+grid+1;
    const ids=(x-i)+(y-j)<=1 ? [a,b,d] : [b,d+1,d];
    const points=tile.mesh.geometry.attributes.position;
    const [p,q,r]=ids.map(id=>new THREE.Vector3().fromBufferAttribute(points,id));
    const plane=q.sub(p).cross(r.sub(p));
    return plane.dot(p)/plane.dot(normal)-this.globe.radius;
  }
  dispose() {
    if(this.pendingSplit)for(const child of this.pendingSplit.children)this.drop(child);
    this.pendingSplit=null;
    for(const tile of this.tiles) this.drop(tile);
    this.surface.dispose();
    this.groundTexture.dispose();
    this.water.dispose();
    this.group.removeFromParent();
  }
}
