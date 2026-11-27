import {siteRecipes} from './realmSites.ts'
import {SkyIslands,skySpacing} from './skyIslands.ts'
import {carpetId,kits,planRooms,roomFloor,roomCenter,socket,contains,path6} from './phase6.ts'
import {Planting} from './phase6Planting.ts'
import * as T from 'three'
import rig from '../assets/realmRig.json' with {type:'json'}
import inventory from '../assets/expansion.json' with {type:'json'}
import {bake,paintedMaterial,readModel} from '../assets/biomeModels.ts'
import {noise,random,smooth} from '../generation/noise.ts'
import {usesInkStyle,type Realm} from '../generation/realms.ts'
import {World,SIZE} from '../generation/world.ts'
import {Landscape} from './landscape.ts'

type Row=[string,string,string,boolean]
type Site={x:number,z:number,y:number,angle:number,width:number,scale:number,solid:boolean}
type Barrier={x:number,z:number,rx:number,rz:number}
const motionData=rig.motion as unknown as Record<string,[string,number[]][]>
const roofSizes:Record<string,number[]>=rig.roofs
const collections=inventory as unknown as Record<string,Row[]>
const spacing=27,half=2
const span=(half+.5)*spacing
type Role='structure'|'floor'|'wall'|'roof'|'hero'|'green'|'detail'|'gear'|'sky'
function role([id,c]:Row):Role{
  if(/landmark|monument|toy_landmark/.test(c))return 'hero'
  if(/ceiling|rooftop|modular roof|hanging decor/.test(c))return 'roof'
  if(/floor|street_surface|roads|sidewalk|path_module|plaza module|terrain_and_inlays|trackway/.test(c))return 'floor'
  if(/wall|facade|fence|boundary|architecture_module/.test(c))return 'wall'
  if(/hover_wildlife|flier|suspended_formation/.test(c))return 'sky'
  if(/machinery|gearing|drive train|process machinery|steam fittings|robotic|workshop/.test(c))return 'gear'
  if(/vegetation|trees?|greenery|hedge|flora|plant|botany|topiary|orchard|undergrowth|understory|canopy|coral|reclamation_growth|crystal|speleothem|mineral|nests|rock_formation/.test(c))return 'green'
  if(/building|architecture|structure|tents|stations?|house_shell|room_module|habitat module|furniture$|ruin|cave_module|bed_and_textiles|island_undercut|platform|landform|terrain_rim|organic_structures|geology/.test(c)&&!/street furniture|small/.test(c))return 'structure'
  if(/windmill|ferris|temple|cathedral/.test(id))return 'hero'
  return 'detail'
}
// These are complete plants and scenery groups in the supplied kits. Modular
// architecture, detached spans and wall-mounted vines need an actual host.
function canopy(row:Row){
  return (/green_(plane|willow|pollard)$/.test(row[0])||/canopy|orchard_tree|cultivated_tree|windswept_tree|^tree$|^trees$|festival trees|candy orchard/.test(row[1]))
    && !/sapling|hedge|planter|stump|log|gate|fallen|deadwood/.test(row[0])
}
function understory(row:Row){
  return /understory|understorey|ground_cover|groundcover|undergrowth|cultivated_plant|flowering_greenery|moor_vegetation|planting|coral|^flora$|paper botany|reclamation_growth/.test(row[1])
    && !/wall|window|climbing|hanging|archway|topple/.test(row[0])
}
function wetPlant(id:string){return /bulrush|cattail|lily_pad|marsh_|spore_reed|horsetail|swamp_knee/.test(id)}
function plantScale(row:Row|undefined,height:number,variation:number){
  return row&&canopy(row)?(7.5+3.5*variation)/Math.max(.01,height):undefined
}
export class RealmLandscape {
  group=new T.Group()
  rooms:ReturnType<typeof planRooms>=[]
  private sky?:SkyIslands
  private planting?:Planting
  readonly stepHeight=.28
  terrain?:Landscape
  private roaming=new Map<string,{group:T.Group,solids:Barrier[]}>()
  private library=new Map<string,{geometry:T.BufferGeometry,material:T.Material,role:Role}>()
  private tileMaterial?:T.MeshStandardMaterial
  private tileCube?:T.BoxGeometry
  static usesTerrain(r:Realm){return ['city','plaza','garden','wild','abstract','submerged'].includes(r.form)}
  waterLevel(x:number,z:number){return this.terrain&&this.realm.form!=='submerged'?this.w.sample(this.w.surface,x,z):-Infinity}
  private solids:Barrier[]=[]
  private materials=new Set<T.Material>()
  private geometries=new Set<T.BufferGeometry>()
  private motion:((time:number,dt:number)=>void)[]=[]
  private nodes=new Map<string,Site[]>()
  private extraWorld=new Map<string,string>()
  private weatherField?:T.Points
  private doors=new Set<string>()

  private ox:number
  private oz:number
  private eligible:Row[]=[]
  private indoor:boolean
  private natural:boolean
  private constructor(readonly w:World,readonly realm:Realm){
    let site=RealmLandscape.usesTerrain(realm)?w.district??w.spawn:{x:SIZE/2,z:SIZE/2}
    if(['city','plaza','garden'].includes(realm.form)){
      // Hydrology can flood a site that looked flat before drainage. Look
      // for connected dry streets and buildable lots on the final surface.
      let best=Infinity
      const initial=site
      for(let z=96;z<SIZE-96;z+=18)for(let x=96;x<SIZE-96;x+=18){
        const center=w.index(x,z)
        if(w.water[center]||w.slope[center]>.23)continue
        let cost=Math.hypot(x-initial.x,z-initial.z)*.003
        for(const dz of [-27,-12,0,7,16,27])for(const dx of [-27,-12,0,12,27]){
          const at=w.index(x+dx,z+dz)
          cost+=(w.water[at]?5:0)+Math.min(2,w.slope[at])
        }
        if(cost<best){best=cost;site={x,z}}
      }
    }
    if(realm.form==='wild'){
      // Pick a walkable clearing with plantable ground on both sides of its approach.
      const origin=site
      let best=-Infinity
      for(let dz=-54;dz<=54;dz+=9)for(let dx=-54;dx<=54;dx+=9){
        const x=origin.x+dx,z=origin.z+dz
        if(x<70||z<70||x>SIZE-70||z>SIZE-70)continue
        const viable=(X:number,Z:number,grade:number)=>!w.water[w.index(X,Z)]&&w.slope[w.index(X,Z)]<grade
        if(![0,2,4,6,8].every(d=>viable(x+d*.25,z-d,.46)))continue
        let score=-Math.hypot(dx,dz)*.035
        for(const distance of [6,16,28,44])for(const side of [-11,-5,5,11])
          if(viable(x+side,z-distance,.64))score++
        score+=noise(w.key+92,x/56,z/56)*2
        if(score>best){best=score;site={x,z}}
      }
    }
    this.ox=site.x;this.oz=site.z
    if(realm.form==='islands'){this.sky=new SkyIslands(w.key,this.ox,this.oz);this.materials.add(this.sky.material)}
    const spacing=this.sky?skySpacing:27
    this.indoor=['halls','factory','cave','bedroom'].includes(realm.form)
    this.natural=['wild','submerged','garden','abstract'].includes(realm.form)

    for(let z=-half;z<=half;z++)for(let x=-half;x<=half;x++){
      // A spanning tree with extra loops keeps all interior rooms accessible.
      if(x>-half&&(z===-half||random(w.key,x,z,7)<.5))this.doors.add('x'+x+','+z)
      else if(z>-half)this.doors.add('z'+x+','+z)
      if(x>-half&&random(w.key,x,z,8)<.45)this.doors.add('x'+x+','+z)
      if(z>-half&&random(w.key,x,z,9)<.45)this.doors.add('z'+x+','+z)
    }
    w.spawn=this.natural&&!w.district?{...site}:{x:this.ox,z:this.oz+7};w.door={x:this.ox+2,z:this.oz-7}
    w.bell={x:this.ox+spacing,z:this.oz+5};w.destination={x:this.ox-spacing,z:this.oz-spacing+5}
    if(realm.form==='submerged'){
      const {x,z}=w.spawn
      let best=Infinity,angle=0
      for(let n=0;n<24;n++){
        const yaw=(n+random(w.key,8,14))*Math.PI/12
        let cost=0
        for(let d=0;d<=32;d+=2)for(const side of [-4,0,4]){
          const X=x-d*Math.sin(yaw)+side*Math.cos(yaw),Z=z-d*Math.cos(yaw)-side*Math.sin(yaw)
          cost+=w.slope[w.index(X,Z)]**2+(X<5||Z<5||X>SIZE-5||Z>SIZE-5?100:0)
        }
        if(cost<best){best=cost;angle=yaw}
      }
      this.avenue={x,z,angle}
      w.door={x:x-19*Math.sin(angle),z:z-19*Math.cos(angle)}
    }
  }
  static async create(w:World,r:Realm){
    const land=new RealmLandscape(w,r)
    try{
      if(this.usesTerrain(r)){
        land.terrain=new Landscape(w,new Map(),true,r.form==='submerged')
        land.group.add(land.terrain.group)
        if((r.form==='garden'||r.form==='wild')&&!kits[r.id]?.some(a=>!a.sockets))land.terrain.realmGroundCover=true
        if(r.form==='submerged'){
          const material=land.terrain.land,base=material.onBeforeCompile.bind(material)
          const clock=land.terrain.time
          material.onBeforeCompile=(shader,renderer)=>{
            base(shader,renderer)
            shader.uniforms.oceanClock=clock
            shader.fragmentShader='uniform float oceanClock;\n'+shader.fragmentShader.replace('#include <roughnessmap_fragment>',`
              vec2 p=terrainPoint.xz*.61; float t=oceanClock*.31;
              vec2 warp=vec2(sin(p.y*.67+t),cos(p.x*.54-t*.83));
              float crossing=sin(p.x+warp.x*1.4+t*.58)+cos(p.y*1.13+warp.y*1.6-t*.44);
              float caustic=1.-smoothstep(.025,.19+fwidth(crossing),abs(crossing));
              diffuseColor.rgb*=1.+vec3(.12,.31,.27)*caustic*max(terrainNormal.y,0.)*(1.-smoothstep(25.,85.,length(cameraPosition.xz-terrainPoint.xz)));
              #include <roughnessmap_fragment>`)
          }
        }
        if(r.form==='city'||r.form==='plaza')land.streetMaterial()
      }

      let assets=kits[r.id]??[]
      if(r.id==='AncientCivilizations'||r.id==='FestivalWonderland'){
        const seasons=[...new Set(assets.map(a=>a.season).filter(s=>s&&s!=='GENERAL FANTASY'))]
        const season=seasons.find(s=>s.toLowerCase().split(/[^a-z]+/).some(word=>word.length>3&&w.seed.toLowerCase().includes(word)))??
          seasons.find(s=>/halloween/i.test(w.seed)&&s==='HARVEST'||/christmas/i.test(w.seed)&&s==='WINTER')??seasons[Math.floor(random(w.key,1,234)*seasons.length)]
        assets=assets.filter(a=>!a.season||a.season===season||a.season==='GENERAL FANTASY')
      }
      land.rooms=planRooms(w,assets,!land.indoor,land.ox,land.oz)
      if(land.indoor&&land.rooms.length<3){
        console.warn('Invalid Phase 6 interior. Using legacy layout for',r.id,w.seed)
        land.rooms=[]
      }
      if(land.rooms.length)await land.furnish()
      if(r.form==='bedroom'&&land.rooms.length)land.encloseBedroom()
      if(!land.indoor||!land.rooms.length){land.build();await land.models();if(land.avenue)await land.buildAvenue()}
      if(assets.some(a=>!a.sockets)){
        land.planting=new Planting(w,r,land.ox,land.oz,(x,z,radius)=>{
          if(land.inAvenue(x,z,radius))return false
          if(land.sky&&(!land.sky.soil(x,z)||Math.min(Math.abs(x-land.ox-Math.round((x-land.ox)/skySpacing)*skySpacing),Math.abs(z-land.oz-Math.round((z-land.oz)/skySpacing)*skySpacing))<1.9))return false
          if(land.rooms.some(room=>contains(room,x,z,1.5)))return false
          if([w.spawn,w.door,w.bell,w.destination].some(p=>Math.hypot(p.x-x,p.z-z)<2.4))return false
          const obstacles=land.roaming.get(land.tileKey(x,z))?.solids??[]
          return !obstacles.some(b=>Math.abs(x-b.x)<b.rx+radius&&Math.abs(z-b.z)<b.rz+radius)&&!land.solids.some(b=>Math.abs(x-b.x)<b.rx+radius&&Math.abs(z-b.z)<b.rz+radius)
        },(x,z)=>land.rooms.some(room=>contains(room,x,z,6))||
          land.solids.some(b=>Math.abs(x-b.x)<b.rx+5&&Math.abs(z-b.z)<b.rz+5),land.ground)
        await land.planting.load(assets);land.group.add(land.planting.group)
      }
      land.stream(w.spawn.x,w.spawn.z,20);return land
    }catch(e){land.dispose();throw e}
  }
  // Shade the road directly on the same triangles the player walks on. The
  // connected grid has one continuous grade through each intersection.
  private streetMap?:T.DataTexture
  private streetMaterial(){
    // Each texel describes the four half-streets leaving an intersection.
    // Both ends share one terrain check, including the outer sidewalk edges.
    const span=Math.ceil(SIZE/27),width=2*span+1,links=new Uint8Array(width*width*4)
    for(let j=-span;j<=span;j++)for(let i=-span;i<=span;i++){
      const x=this.ox+i*27,z=this.oz+j*27,index=4*((j+span)*width+i+span)
      for(const [dx,dz,channel,stride] of [[1,0,0,1],[0,1,2,width]]){
        if(x<5||z<5||x+dx*27>SIZE-5||z+dz*27>SIZE-5)continue
        let open=true
        for(let n=0;n<=9&&open;n++)for(const side of [-4,0,4]){
          const at=this.w.index(x+dx*n*3+dz*side,z+dz*n*3+dx*side)
          if(this.w.water[at]||this.w.slope[at]>.78){open=false;break}
        }
        if(open){links[index+channel]=255;links[index+4*stride+channel+1]=255}
      }
    }
    const map=this.streetMap=new T.DataTexture(links,width,width)
    map.needsUpdate=true
    const material=this.terrain!.land,base=material.onBeforeCompile.bind(material)
    material.onBeforeCompile=(shader,renderer)=>{
      base(shader,renderer)
      shader.uniforms.streetMap={value:map}
      shader.uniforms.streetOrigin={value:new T.Vector2(this.ox,this.oz)}
      shader.uniforms.paving={value:new T.Color(this.realm.ground).multiplyScalar(.58)}
      shader.fragmentShader='uniform sampler2D streetMap; uniform vec2 streetOrigin; uniform vec3 paving;\n'+shader.fragmentShader.replace('#include <roughnessmap_fragment>',`
        vec2 street=terrainPoint.xz-streetOrigin;
        vec2 cell=floor(street/27.+.5),local=street-cell*27.;
        vec4 links=texelFetch(streetMap,ivec2(cell)+textureSize(streetMap,0)/2,0);
        float streetWidth=99.;
        if(links.r>.5)streetWidth=min(streetWidth,length(vec2(min(0.,local.x),local.y)));
        if(links.g>.5)streetWidth=min(streetWidth,length(vec2(max(0.,local.x),local.y)));
        if(links.b>.5)streetWidth=min(streetWidth,length(vec2(local.x,min(0.,local.y))));
        if(links.a>.5)streetWidth=min(streetWidth,length(vec2(local.x,max(0.,local.y))));
        float sidewalk=1.-smoothstep(3.9,4.05,streetWidth);
        float asphalt=1.-smoothstep(2.62,2.73,streetWidth);
        diffuseColor.rgb=mix(diffuseColor.rgb,mix(paving*1.85,paving,asphalt),sidewalk);
        #include <roughnessmap_fragment>`)
    }
  }
  private async furnish(){
    const material=paintedMaterial();this.materials.add(material)
    const types=[...new Set(this.rooms.map(r=>r.asset))]
    const meshes=new Map(await Promise.all(types.filter(a=>a.id!==carpetId).map(async a=>[a,await bake(a.id,path6(a))] as const)))
    const cap=this.mat(this.realm.ground)
    const carpet=types.some(a=>a.id===carpetId)?new T.BoxGeometry(24,.12,24).translate(0,-.06,0):undefined
    for(const r of this.rooms){
      const mesh=this.mesh(meshes.get(r.asset)??carpet!,r.asset.id===carpetId?cap:material,r.x,r.y,r.z)
      mesh.name=r.asset.id;mesh.rotation.y=r.a
      if(!this.indoor){
        const depth=1.5,base=new T.BoxGeometry(r.maxX-r.minX,depth,r.maxZ-r.minZ)
        this.mesh(base,cap,(r.minX+r.maxX)/2,r.y-depth/2-.025,(r.minZ+r.maxZ)/2)
      }
      for(let i=0;i<r.asset.sockets!.length;i++){
        if(r.open.has(i)){
          if(!this.indoor){
            const s=socket(r,i),end=this.w.ground(s.x+2*s.dx,s.z+2*s.dz)+.025
            this.ramps.push({...s,end})
            const g=new T.PlaneGeometry(s.w,2).rotateX(-Math.PI/2)
            const p=g.attributes.position
            for(let j=0;j<p.count;j++)p.setY(j,(p.getZ(j)+1)*(s.y-end)/2)
            g.computeVertexNormals()
            const ramp=this.mesh(g,cap,s.x+s.dx,end,s.z+s.dz)
            ramp.rotation.y=Math.atan2(-s.dx,-s.dz)
          }
          continue
        }
        const s=socket(r,i),g=new T.BoxGeometry(s.w,s.h,.14)
        this.mesh(g,cap,s.x,s.y+s.h/2,s.z).rotation.y=Math.atan2(s.dx,s.dz)
      }
    }
    if(this.indoor){
      const first=this.rooms.find(r=>r.asset.id!==carpetId)!,door=socket(first,[...first.open][0])
      this.w.spawn=roomCenter(first);this.w.door={x:door.x,z:door.z}
      this.w.destination=roomCenter(this.rooms.at(-1)!);this.w.bell=roomCenter(this.rooms[1])
      const light=new T.PointLight('#ffe5ca',34,15,1.4)
      this.group.add(light);this.motion.push(()=>{light.position.set(this.viewerX,this.ground(this.viewerX,this.viewerZ)+2.15,this.viewerZ)})
    }
  }
  private encloseBedroom(){
    const cube=new T.BoxGeometry(1,1,1),paper=this.mat('#a9b9ad'),trim=this.mat('#ba8864'),glass=this.mat('#b3d4d6',true),ceiling=this.mat('#f5e1c5')
    const slab=(x:number,y:number,z:number,w:number,h:number,d:number,m:T.Material)=>{
      const o=this.mesh(cube,m,x,y,z);o.scale.set(w,h,d)
    }
    for(const r of this.rooms){
      const high=Math.max(16,r.asset.bounds!.max[1]),cx=(r.minX+r.maxX)/2,cz=(r.minZ+r.maxZ)/2
      slab(cx,r.y+high+.12,cz,r.maxX-r.minX+.28,.24,r.maxZ-r.minZ+.28,ceiling)
      for(const [dx,dz] of [[1,0],[-1,0],[0,1],[0,-1]]){
        const edge=dx?(dx>0?r.maxX:r.minX):(dz>0?r.maxZ:r.minZ)
        const start=dx?r.minZ:r.minX,end=dx?r.maxZ:r.maxX
        const panel=(lo:number,hi:number,bottom:number,top:number,m:T.Material,thickness=.16)=>{
          if(hi-lo<.001||top<=bottom)return
          const mid=(lo+hi)/2,face=edge+(dx||dz)*.09
          slab(dx?face:mid,r.y+(top+bottom)/2,dx?mid:face,dx?thickness:hi-lo,top-bottom,dx?hi-lo:thickness,m)
        }
        const door=[...r.open].map(i=>socket(r,i)).find(d=>d.dx*dx+d.dz*dz>.99)
        const neighbor=door&&this.rooms.find(other=>other!==r&&contains(other,door.x+dx*.35,door.z+dz*.35))
        const wall=(lo:number,hi:number)=>{
          panel(lo,hi,0,high,paper);panel(lo,hi,0,.55,trim,.25)
          panel(lo,hi,high-.35,high,ceiling,.24)
          if(hi-lo<8)return
          const mid=(lo+hi)/2,face=edge-(dx||dz)*.04,w=Math.min(8,(hi-lo)*.55)
          const windowPiece=(offset:number,y:number,width:number,height:number,m:T.Material,inset:number)=>{
            const f=face-(dx||dz)*inset
            slab(dx?f:mid+offset,r.y+y,dx?mid+offset:f,dx?.15:width,height,dx?width:.15,m)
          }
          windowPiece(0,9,w+.42,5.8,ceiling,0)
          windowPiece(0,9,w,5.4,glass,.12)
          windowPiece(0,9,.20,5.4,ceiling,.22)
          windowPiece(0,8.9,w,.18,ceiling,.22)
        }
        if(neighbor){
          // The adjoining floor already closes this side. Wall only the
          // exposed shoulders where the two module widths differ.
          const lo=Math.max(start,dx?neighbor.minZ:neighbor.minX),hi=Math.min(end,dx?neighbor.maxZ:neighbor.maxX)
          wall(start,lo);wall(hi,end)
        }else if(door){
          const mid=dx?door.z:door.x
          wall(start,mid-door.w/2);wall(mid+door.w/2,end)
          panel(mid-door.w/2,mid+door.w/2,door.y-r.y+door.h,high,paper)
        }else wall(start,end)
      }
    }
    this.batchScenery()
  }
  private dressingAvenue=false
  private avenue?:{x:number,z:number,angle:number}
  private inAvenue(x:number,z:number,margin:number){
    const a=this.avenue
    if(!a)return false
    const dx=x-a.x,dz=z-a.z,c=Math.cos(a.angle),sn=Math.sin(a.angle)
    const along=-(dx*sn+dz*c)
    return Math.abs(dx*c-dz*sn)<2.25+margin&&along>=-2-margin&&along<31+margin
  }
  private async buildAvenue(){
    const a=this.avenue!,material=paintedMaterial(),id='ds4_drown_avenue_straight'
    this.materials.add(material)
    const tile=await bake(id,'models/expansion/DrownedKingdom/'+id+'.glb')
    // Fit each exported paving section to the actual seabed, including its cross slope.
    const bounds=tile.boundingBox!,positions=tile.attributes.position
    for(let i=0;i<8;i++){
      const geometry=tile.clone(),p=geometry.attributes.position
      for(let n=0;n<p.count;n++){
        const side=positions.getX(n),along=i*4-positions.getZ(n)
        const x=a.x+side*Math.cos(a.angle)-along*Math.sin(a.angle)
        const z=a.z-side*Math.sin(a.angle)-along*Math.cos(a.angle)
        p.setXYZ(n,x,this.ground(x,z)+(positions.getY(n)-bounds.max.y)*.4+.065,z)
      }
      geometry.computeVertexNormals();geometry.computeBoundingSphere();geometry.computeBoundingBox()
      this.mesh(geometry,material,0,0,0).name=id
    }
    tile.dispose()
  }
  private ramps:{x:number,z:number,dx:number,dz:number,w:number,y:number,end:number}[]=[]
  private rampHeight(x:number,z:number){
    for(const s of this.ramps){
      const along=(x-s.x)*s.dx+(z-s.z)*s.dz
      if(along>=0&&along<=2&&Math.abs((z-s.z)*s.dx-(x-s.x)*s.dz)<s.w/2)
        return s.y+(s.end-s.y)*along/2
    }
  }
  private viewerX=0
  private viewerZ=0
  private terrainHeight=(x:number,z:number)=>{
    if(this.terrain)return this.w.ground(x,z)
    if(this.sky)return this.sky.height(x,z)??-50
    return 0
  }
  ground=(x:number,z:number)=>{
    for(const r of this.rooms){const h=roomFloor(r,x,z);if(h!==undefined)return h}
    return this.rampHeight(x,z)??this.terrainHeight(x,z)
  }
  blocked(x:number,z:number){
    if(this.rooms.length){
      if(this.rooms.some(r=>roomFloor(r,x,z)!==undefined))return false
      if(this.indoor||this.rooms.some(r=>contains(r,x,z)))return true
    }
    if(this.realm.form==='bedroom'&&Math.max(Math.abs(x-this.ox),Math.abs(z-this.oz))>span-1)return true
    if(this.sky&&this.sky.height(x,z)===undefined)return true
    const nearby=this.roaming.get(this.tileKey(x,z))?.solids??[]
    const intersects=(b:Barrier)=>Math.abs(x-b.x)<b.rx+.24&&Math.abs(z-b.z)<b.rz+.24
    return this.solids.some(intersects)||nearby.some(intersects)
  }
  private tileKey(x:number,z:number){const spacing=this.sky?skySpacing:27;return Math.round((x-this.ox)/spacing)+','+Math.round((z-this.oz)/spacing)}
  private readyDistrict=''
  stream(x:number,z:number,budget:number,camera?:T.PerspectiveCamera){
    const spacing=this.sky?skySpacing:27
    this.viewerX=x;this.viewerZ=z
    if(this.indoor&&this.rooms.length)return
    if(this.weatherField)this.weatherField.position.set(x-this.ox,this.ground(x,z),z-this.oz)
    this.terrain?.stream(x,z,budget,camera)
    if(this.realm.form==='bedroom')return
    const cx=Math.round((x-this.ox)/spacing),cz=Math.round((z-this.oz)/spacing)
    const cell=cx+','+cz
    if(this.readyDistrict===cell){this.planting?.stream(x,z,budget);return}
    this.readyDistrict=''
    const pending:{i:number,j:number,d:number}[]=[]
    for(let j=cz-4;j<=cz+4;j++)for(let i=cx-4;i<=cx+4;i++){
      if(Math.abs(i)<=half&&Math.abs(j)<=half||(this.ox+i*spacing)<0||(this.oz+j*spacing)<0||(this.ox+i*spacing)>SIZE||(this.oz+j*spacing)>SIZE)continue
      if(!this.roaming.has(i+','+j))pending.push({i,j,d:(cx-i)**2+(cz-j)**2})
    }
    for(const p of pending.sort((a,b)=>a.d-b.d).slice(0,budget))this.populate(p.i,p.j)
    if(pending.length<=budget)this.readyDistrict=cell
    this.planting?.stream(x,z,budget)
    for(const [key,tile] of this.roaming){
      const [i,j]=key.split(',').map(Number)
      if(Math.abs(cx-i)<=5&&Math.abs(cz-j)<=5)continue
      tile.group.removeFromParent();tile.group.traverse(o=>{if(o instanceof T.InstancedMesh)o.dispose();if(o.userData.road&&o instanceof T.Mesh)o.geometry.dispose()});this.roaming.delete(key)
    }
  }
  update(t:number,dt:number){if(this.sky)this.sky.water.uniforms.clock.value=t;for(const fn of this.motion)fn(t,dt)}
  private mat(color:string,emissive=false){
    const m=new T.MeshStandardMaterial({color,roughness:this.realm.id==='RainboundCity'?.32:.82,flatShading:true})
    if(emissive){m.emissive.set(color);m.emissiveIntensity=1.1}
    this.materials.add(m);return m
  }
  private mesh(g:T.BufferGeometry,m:T.Material,x:number,y:number,z:number){
    this.geometries.add(g);const o=new T.Mesh(g,m);o.position.set(x,y,z);o.receiveShadow=true;o.castShadow=true;this.group.add(o);return o
  }
  private build(){
    const spacing=this.sky?skySpacing:27
    const {realm:r,w}=this,form=r.form
    const floor=this.mat(r.ground),wall=this.mat(new T.Color(r.ground).multiplyScalar(.78).getStyle())
    const trim=this.mat(new T.Color(r.ground).lerp(new T.Color('#cac4a2'),.18).getStyle())
    const glow=this.mat(r.id==='NeonRush'?'#31ccd8':r.id==='OrbitalFrontier'?'#76b8d8':'#e9bd89',true)
    const cube=new T.BoxGeometry(1,1,1)
    const box=(x:number,y:number,z:number,width:number,height:number,depth:number,m:T.Material,solid=false)=>{
      const o=this.mesh(cube,m,x,y+(this.terrain?this.ground(x,z):0),z);o.scale.set(width,height,depth)
      if(solid)this.solids.push({x,z,rx:width/2,rz:depth/2})
      return o
    }
    if(this.indoor){
      const g=new T.PlaneGeometry(2*span+26,2*span+26,120,120).rotateX(-Math.PI/2)
      const a=g.attributes.position,colors=[],shade=new T.Color()
      for(let i=0;i<a.count;i++){
        const x=a.getX(i)+this.ox,z=a.getZ(i)+this.oz
        a.setY(i,this.terrainHeight(x,z)-.035)
        shade.setScalar(.82+.22*noise(w.key+87,x/12,z/12));colors.push(shade.r,shade.g,shade.b)
      }
      g.setAttribute('color',new T.Float32BufferAttribute(colors,3));g.computeVertexNormals();floor.vertexColors=true
      this.mesh(g,floor,this.ox,0,this.oz)
    }
    const rows=collections[r.id]
    const kits=[...new Set(rows.map(a=>a[2]).filter(Boolean))]
    const requestedKit=/egypt|pyramid/i.test(w.seed)?'Egypt-inspired':/greek|greece|roman|rome/i.test(w.seed)?'Greece/Rome-inspired':/christmas|winter/i.test(w.seed)?'WINTER':/halloween|autumn/i.test(w.seed)?'HARVEST':/lost civilization|mythic/i.test(w.seed)?'Mythic Lost Civilization':''
    const kit=kits.find(k=>k===requestedKit)??kits.find(k=>w.seed.toUpperCase().includes(k.toUpperCase()))??kits[Math.floor(random(w.key,0,31)*kits.length)]
    const eligible=this.eligible=rows.filter(a=>!['FestivalWonderland','AncientCivilizations'].includes(r.id)||!a[2]||a[2]===kit||a[2]==='GENERAL FANTASY')
    this.sites=siteRecipes(r.id,form).map(recipe=>recipe.map(pattern=>eligible.filter(row=>pattern.test(row[1]+' '+row[0]))))
    const decks=new Map<Role,Row[]>(),cursor=new Map<Role,number>()
    for(const row of eligible){const k=role(row);if(!decks.has(k))decks.set(k,[]);decks.get(k)!.push(row)}
    for(const deck of decks.values())for(let i=deck.length-1;i>0;i--){const j=Math.floor(random(w.key,i,deck[0][0].length)* (i+1));[deck[i],deck[j]]=[deck[j],deck[i]]}
    const add=(row:Row,x:number,z:number,width:number,angle:number,alt:number,solid:boolean,scale:number)=>{
      if(this.inAvenue(x,z,width*.4)&&!this.dressingAvenue)return
      if(this.rooms.some(r=>contains(r,x,z,width*.5+.7)))return
      if(this.sky&&!this.sky.soil(x,z))return
      if(this.natural&&solid&&Math.hypot(x-w.spawn.x,z-w.spawn.z)<width*.45+1.3)return
      if(this.terrain){
        const at=w.index(x,z)
        if(r.form!=='submerged'&&(w.water[at]||this.ground(x,z)<w.sample(w.surface,x,z)-.02))return
        if(w.slope[at]>(canopy(row)||understory(row)? .82:.24))return
        if(solid&&!canopy(row)&&!understory(row)&&alt===0){
          const reach=Math.min(width*.35,3),height=this.ground(x,z)
          if([[reach,0],[-reach,0],[0,reach],[0,-reach]].some(([dx,dz])=>Math.abs(this.ground(x+dx,z+dz)-height)>.65))return
        }
      }
      if(!this.nodes.has(row[0]))this.nodes.set(row[0],[])
      this.nodes.get(row[0])!.push({x,z,y:this.ground(x,z)+alt,width,angle,solid,scale})
    }
    const feature=(pattern:RegExp,x:number,z:number,width:number,angle=0,scale=1,alt=0,solid=true)=>{
      const options=eligible.filter(v=>pattern.test(v[0]))
      if(options.length)add(options[Math.floor(random(w.key,Math.floor(x*3),Math.floor(z*5))*options.length)],x,z,width,angle,alt,solid,scale)
    }
    const place=(k:Role,x:number,z:number,width:number,angle:number,alt=0,solid=true,scale=1)=>{
      const deck=decks.get(k);if(!deck?.length)return
      let n=cursor.get(k)??0,selected:Row|undefined
      for(let i=0;i<deck.length;i++){
        const row=deck[n++%deck.length]
        if(!row[3]&&this.nodes.has(row[0]))continue
        add(row,x,z,width,angle,alt,solid,scale);selected=row;break
      }
      cursor.set(k,n);return selected
    }
    const ceiling=form==='cave'?9:form==='factory'?11:form==='bedroom'?18:r.id==='HouseOfMemories'?4.5:6
    // Keep the approach clear and frame each first view with a world-specific structure.
    const focal:Record<string,RegExp>={
      RainboundCity:/mill_end_station|gull_clock/,NeonRush:/prism_theater|zipper_tower/,
      ClockworkFoundry:/blast_furnace|stamping_press/,EndlessHallways:/hotel_gallery|school_gallery/,
      GardenAfterRain:/palmhouse|music_pavilion/,DrownedKingdom:/leviathan_court|crown_of_the_tides/,
      KingdomBeyondGate:/oath_keep|procession_gate/,SeaOfClouds:/lift_sailmill|temple_pavilion|scope_tower/,
      HouseOfMemories:/hearth_room|kitchen_nook/,OrbitalFrontier:/observation_gallery|deep_space_array/,
      Stormlands:/windmill|signal_watchtower/,OvergrownAfterworld:/billboard|building/,
      MidnightCarnival:/starwheel|gilded_carousel/,GiantsBedroom:/room_desk|bed_frame|room_wardrobe/,
      CrystalDepths:/prism_cathedral|heart_geode_grotto/,StorybookSweetlands:/candy_rail_station|jam_wishing_well/,
      RomanticHaven:/pavilion|fountain/,FestivalWonderland:/canopy|stage|dais/,
      AbstractMinimalistCanvas:/balance_of_the_cube|endless_ascent/,AncientCivilizations:/pyramid|temple|echo_eclipse_engine/,
      GothicNightmare:/cathedral_of_the_rook/,PrimevalWilderness:/umbrella_conifer|floodplain_ginkgo|twin_trunk_fern/,AlienWilderness:/corkscrew_spindle|chandelier_flute|harpvascular_tree/
    }
    if(this.avenue){
      const {x,z,angle}=this.avenue,c=Math.cos(angle),sn=Math.sin(angle)
      this.dressingAvenue=true
      for(const side of [-3.5,3.5])for(const d of [6,13,24]){
        feature(/fluted_civic_column|reef_capped_pedestal/,x+c*side-sn*d,z-sn*side-c*d,2.8,angle,1.15)
      }
      this.dressingAvenue=false
    }
    feature(focal[r.id],this.ox+6,this.oz-6,11,-.35,2.0)
    if(this.indoor&&r.id!=='OrbitalFrontier')box(this.ox,ceiling+.25,this.oz,2*span,.5,2*span,wall)
    for(let j=-half;j<=half;j++)for(let i=-half;i<=half;i++){
      const x=(this.ox+i*spacing),z=(this.oz+j*spacing),rand=(n:number)=>random(w.key,i,j,n)
      if(this.indoor){
        const boundary=(vertical:boolean,edge:number,open:boolean)=>{
          const length=open?(spacing-6)/2:spacing
          for(const d of open?[-(spacing-length)/2,(spacing-length)/2]:[0]){
            const bx=vertical?edge:x+d,bz=vertical?z+d:edge
            box(bx,ceiling/2,bz,vertical?.65:length,ceiling,vertical?length:.65,wall,true)
          }
        }
        if(form!=='bedroom'||i===-half)boundary(true,x-spacing/2,(i===-half&&form!=='bedroom')||this.doors.has('x'+i+','+j))
        if(form!=='bedroom'||j===-half)boundary(false,z-spacing/2,(j===-half&&form!=='bedroom')||this.doors.has('z'+i+','+j))
        if(i===half)boundary(true,x+spacing/2,form!=='bedroom')
        if(j===half)boundary(false,z+spacing/2,form!=='bedroom')
        if(r.id==='OrbitalFrontier')box(x-5,ceiling,z,spacing-10,.5,spacing,wall)
        if(form!=='cave')box(x,ceiling-.12,z,form==='factory'?6:2,.16,.7,glow)
        place('wall',x-10,z-12,8,0);place('roof',x+8,z+6,6,0,ceiling-1,false)
        place('floor',x,z,8,0,.035,false)
      }else if(this.sky){
        const island=this.sky.mesh(i,j);this.group.add(island)

      }
      this.site(i,j,(row,X,Z,angle,scale,width,solid)=>add(row,X,Z,width,angle,0,solid,scale))
      if(this.natural||form==='islands'){
        // Town furniture belongs to a garden court. Leave the surrounding
        // hills to groves, low growth and the occasional complete landmark.
        if(form==='garden'&&rand(212)<.16){
          feature(/pavilion|greenhouse|cottage$|bakery$|dockhouse|music_pavilion/,x+6,z-6,10,0,1.35)
          feature(/bench|picnic_table/,x+3,z-3,2,Math.PI/2)
        }

        if(form==='abstract')place('hero',x+6,z-6,9,0)
        if(form==='wild'&&rand(212)<.18)feature(/boulder|balanced_tors|herbivore|watchtower/,x+7,z-6,9)
        this.grove(i,j,(row,X,Z,angle,variation)=>add(row,X,Z,canopy(row)?13:3,angle,0,canopy(row),variation))
        continue
      }
      if(form==='plaza'){
        const festival=r.id==='FestivalWonderland'
        const corner=rand(89)<.5?1:-1
        const anchor=!festival&&i===0&&j===-1?/big_top/:festival?/suncloth_hall|potluck_pavilion|spice_house|quilt_shelter|balloon_canopy/:/big_top|fortune_tent|mirror_hut|side_show|puppet_stage|target_gallery/
        feature(anchor,x+corner*9,z+9,11,Math.PI,1.6)
        feature(festival?/bloom_barrow|gathering_table|candle_kiosk|orchard_press/:/sweet_stall|prize_booth|cotton_cart|ticket_booth|ring_toss/,x-corner*9,z-8,6,0,1.3)
        feature(festival?/light_festoon|pennant_span|ribbon_mast/:/bunting|bulb_arch|flag_tower|lamp_rig/,x+corner*8,z-9,6,0,1.3)
        continue
      }
      const radius=8
      const sign=rand(3)<.5?-1:1
      const large=form==='bedroom'?2.5:r.id==='NeonRush'?1.7:1
      const host=place('structure',x+sign*radius,z+radius,12,sign*Math.PI/2,0,true,large)
      if(form==='city'||form==='garden'||form==='bedroom')place('structure',x-sign*radius,z-radius,10,-sign*Math.PI/2,0,true,large)
      if(!this.indoor){if(host&&roofSizes[host[0]]){
          const [foot,height]=roofSizes[host[0]],scale=Math.min(large,12/Math.max(.1,foot))
          place('roof',x+sign*radius,z+radius,Math.min(4,foot*scale),sign*Math.PI/2,height*scale,false)
        }}
      if(this.indoor?(i+j)%2===0:rand(213)<.10)place('hero',x-radius,z+radius,10,0)
      place('gear',x+radius,z-radius,7,Math.PI*.5)
      for(let k=0;k<(/simple|minimal detail/i.test(w.seed)?2:7);k++){
        const dx=(4+rand(11+k)*4)*(k%2?1:-1),dz=(3+rand(24+k)*6)*(k%3?1:-1)
        const X=x+dx,Z=z+dz
        place(k%3===0?'green':'detail',X,Z,k%3===0?4:2.6,rand(k+45)*Math.PI*2,0,k%3===0)
      }
      place('sky',x+radius,z-radius,3,0,4+rand(9)*4,false)
      if(form==='city'){
        const lot=rand(80)>.22
        if(lot){place('structure',x-sign*radius,z+radius,10,Math.PI/2);place('structure',x+sign*radius,z-radius,10,-Math.PI/2)}
        for(const side of [-1,1])place('detail',x+side*4.1,z-2-rand(84)*4,1.9,side*Math.PI/2)
        feature(/lamp|lantern|lightpole|streetlight/,x-3.7,z+6,1.8,0,1.15)
      }
      if(this.indoor){
        if(form==='factory'){
          feature(/boiler|turbine|steam_pump|heat_exchanger/,x+6,z-4,7,0,1.9)
          box(x+8,ceiling-1,z,1,.6,spacing,trim)
          feature(/gear|pulley|wheel/,x+6,z-2,3,Math.PI/2)
        }else if(form==='cave'){
          for(const side of [-1,1]){
            const crag=this.mesh(new T.IcosahedronGeometry(1,0),trim,x+side*10,3,z-8);crag.scale.set(4,6,5)
            feature(/vein_bearing_wall|springline_buttress|shelf_overhang/,x+side*9,z-8,8,side,1.75)
            feature(/quartz|crystal|prism|needle/,x+side*5,z-5,4,0,1.4)
          }
        }else if(r.id==='HouseOfMemories'){
          const kitchen=(i+j)%2===0
          feature(kitchen?/kitchen_sink|enamel_range/:/reading_sofa|quilted_twin/,x-5,z-6,5,0,1.6)
          feature(kitchen?/drop_leaf_table|icebox_fridge/:/bow_back_chair|stepped_bookshelf/,x+4,z-6,4,0,1.35)
        }else if(r.id==='OrbitalFrontier'){
          feature(/bulkhead|signal|instrument|console|robot/,x+6,z-6,5,0,1.6)
        }else if(r.id==='EndlessHallways'){
          feature(/locker_bank|reception_counter|study_desk/,x+5,z-5,4,0,1.4)
          feature(/hotel_damask|school_wainscot/,x-5,z-9,7,0,1.6)
        }
        // Keep the opening between wall sections clear at eye height.
      }
    }
    if(this.indoor){
      const lamp=new T.PointLight(r.id==='CrystalDepths'?'#91cbff':r.id==='ClockworkFoundry'?'#ffae64':'#ffdfb8',105,30,1.6)
      lamp.position.set(this.ox+2,Math.min(5,ceiling-.4),this.oz-4);this.group.add(lamp)
    }
    if(r.id==='KingdomBeyondGate'||r.id==='AncientCivilizations'){
      for(const side of [-1,1])for(let k=-2;k<=2;k++){
        feature(/wall|colonnade|parapet/,this.ox+side*10,this.oz-37+k*5,6,Math.PI/2,1.6)
        feature(/tower|column|statu/,this.ox+side*8,this.oz-45+k*6,3.8,0,1.5)
      }
    }
    if(r.id==='GothicNightmare')for(let j=0;j<4;j++)for(let i=0;i<5;i++)
      feature(/grave|headstone|tomb|funerary/,this.ox-spacing+i*1.9,this.oz-spacing+j*3,1.5,.16,1)
    if(r.id==='FestivalWonderland'||r.id==='MidnightCarnival'){
      for(let i=-4;i<=4;i++)for(const side of [-1,1]){
        feature(/booth|stall|tent|kiosk/,this.ox+side*8,this.oz+i*6,5,side*Math.PI/2,1.4)
        if(r.id==='FestivalWonderland'){
          box(this.ox+side*5.3,2.1,this.oz+i*6,.13,4.2,.13,trim)
          if(side===1){box(this.ox,4.18,this.oz+i*6,10.6,.10,.10,trim);place('roof',this.ox,this.oz+i*6,8,0,3.7,false)}
        }
        feature(/light|lantern|bulb|garland/,this.ox+side*4.7,this.oz+i*6,2.6,0,1.3)
      }
    }
    const festive=/festival|celebration|festive/i.test(w.seed),romantic=/romantic|in love/i.test(w.seed)
    if((festive&&r.id!=='FestivalWonderland')||(romantic&&r.id!=='RomanticHaven')){
      const world=festive?'FestivalWonderland':'RomanticHaven'
      const extras=collections[world].filter(row=>(festive?/lantern|bunting|garland/:/rose_cluster|climbing_rose|garden_lantern/).test(row[0]))
      for(const [n,row] of extras.entries()){
        this.extraWorld.set(row[0],world)
        for(const side of [-1,1])add(row,this.ox+side*4.5,this.oz-3-n*4,3,side*.5,0,false,1)
      }
    }
    // The threshold and the waking landmark are visible from their approach.
    for(const [spot,tall] of [[w.door,true],[w.bell,false]] as const){
      const h=this.terrain?0:this.ground(spot.x,spot.z)
      if(tall&&this.avenue){
        const row=eligible.find(a=>a[0].endsWith('_nacre_processional_gate'))!
        const sites=this.nodes.get(row[0])??[];this.nodes.set(row[0],sites)
        sites.push({x:spot.x,z:spot.z,y:this.ground(spot.x,spot.z),angle:this.avenue.angle,width:7,scale:1.25,solid:false})
      }else if(tall){
        for(const sign of [-1,1])box(spot.x+sign*1.65,h+1.95,spot.z,.14,3.9,.22,glow)
        box(spot.x,h+3.89,spot.z,3.4,.14,.22,glow)
      }else{
        const crystal=this.mesh(new T.OctahedronGeometry(.68),glow,spot.x,this.ground(spot.x,spot.z)+1.55,spot.z)
        this.motion.push(t=>{crystal.position.y=this.ground(spot.x,spot.z)+1.55+Math.sin(t)*.16;crystal.rotation.y=t*.42})
      }
    }
    this.tileMaterial=trim;this.tileCube=cube
    this.weather()
    this.batchScenery()
  }
  // Repeated floor, wall, bridge and cloud pieces share a single mesh per material.
  private batchScenery(){
    const byGeometry=new Map<T.BufferGeometry,Map<T.Material,T.Mesh[]>>()
    for(const o of this.group.children){
      if(!(o instanceof T.Mesh)||Array.isArray(o.material))continue
      if(!byGeometry.has(o.geometry))byGeometry.set(o.geometry,new Map())
      const materials=byGeometry.get(o.geometry)!
      if(!materials.has(o.material))materials.set(o.material,[])
      materials.get(o.material)!.push(o)
    }
    for(const [g,materials] of byGeometry)for(const [m,items] of materials){
      if(items.length<3)continue
      const batch=new T.InstancedMesh(g,m,items.length)
      items.forEach((o,i)=>{o.updateMatrix();batch.setMatrixAt(i,o.matrix);o.removeFromParent()})
      batch.castShadow=items[0].castShadow;batch.receiveShadow=true;this.group.add(batch)
    }
  }
  private populate(i:number,j:number){
    const spacing=this.sky?skySpacing:27
    const group=new T.Group(),solids:Barrier[]=[]
    const x=(this.ox+i*spacing),z=(this.oz+j*spacing),form=this.realm.form
    const rand=(n:number)=>random(this.w.key,i,j,n)
    const ground=this.ground,terrain=this.terrain
    const blocks:T.Matrix4[]=[],obj=new T.Object3D()
    const block=(X:number,Y:number,Z:number,w:number,h:number,d:number,solid=false)=>{
      obj.position.set(X,Y,Z);obj.scale.set(w,h,d);obj.rotation.set(0,0,0);obj.updateMatrix()
      blocks.push(obj.matrix.clone())
      if(solid)solids.push({x:X,z:Z,rx:w/2,rz:d/2})
    }
    const tile=this.w.index(x,z),slope=this.w.slope[tile]
    const district=noise(this.w.key+46,x/100,z/100)
    const settled=!terrain||(!this.w.water[tile]&&slope<.55&&district>-.33)
    if(this.indoor){
      const height=form==='cave'?9:form==='factory'?11:this.realm.id==='HouseOfMemories'?4.5:6
      block(x,-.16,z,spacing,.32,spacing)
      block(x,height+.15,z,spacing,.30,spacing)
      // Leave openings along both axes so adjacent streamed rooms agree.
      for(const side of [-1,1]){
        block(x-spacing/2,height/2,z+side*8.5,.6,height,10,true)
        block(x+side*8.5,height/2,z-spacing/2,10,height,.6,true)
      }
    }else if(this.sky){group.add(this.sky.mesh(i,j))}
    const town=form==='city'||form==='plaza'
    const map=this.streetMap?.image
    const roadIndex=map?4*((j+(map.width>>1))*map.width+i+(map.width>>1)):0
    const streetFront=!!map?.data&&map.data.subarray(roadIndex,roadIndex+4).some(Boolean)
    const planted=this.natural||form==='islands'
    const templates=this.templates
    const occurrences=new Map<string,T.Matrix4[]>()
    const count=planted?0:this.indoor?11:Math.floor(8+12*(.8+district))
    for(let n=0;n<count;n++){
      const lot=(form==='plaza'||town&&streetFront)&&n<(form==='city'?4:2)
      const X=lot?x+(n%2?1:-1)*(8.9+rand(11+n*5)*.6):x+(rand(11+n*5)-.5)*(form==='islands'?14:23)
      const Z=lot?z+(n<2?-1:1)*(8.9+rand(12+n*5)*.6):z+(rand(12+n*5)-.5)*(form==='islands'?14:23)
      const at=this.w.index(X,Z),grade=terrain?this.w.slope[at]:0
      if(terrain&&form!=='submerged'&&this.w.water[at])continue
      // Preserve the crossing through every room and sky island.
      if(!terrain&&(Math.abs(X-x)<2.5||Math.abs(Z-z)<2.5))continue
      let family:Role=lot||!town&&n===0&&settled?'structure':n===1&&settled&&rand(4)<.17?'hero':n%3?'green':'detail'
      if(form==='factory'&&n%3===1)family='gear'
      if(grade>.55||form==='city'&&!streetFront)continue
      const pool=lot&&form==='plaza'&&this.fairVenues.length?this.fairVenues:templates.get(family)??templates.get('detail')
      if(!pool?.length)continue
      const id=pool[Math.floor(rand(13+n*5)*pool.length)],asset=this.library.get(id)!
      const b=asset.geometry.boundingBox!,sz=b.getSize(new T.Vector3())
      const width=family==='hero'?8:family==='structure'?9:family==='green'?4:2.5
      const row=this.eligible.find(v=>v[0]===id)
      const scale=plantScale(row,sz.y,rand(14+n*5))??Math.min(.72+rand(14+n*5)*.55,width/Math.max(.1,sz.x,sz.z))
      const radius=Math.max(sz.x,sz.z)*scale*.5
      if(terrain&&grade*radius>(family==='structure'?.5:1.1)||town&&Math.min(Math.abs(X-x),Math.abs(Z-z))<4.05+radius)continue
      if(solids.some(s=>Math.abs(X-s.x)<s.rx+radius&&Math.abs(Z-s.z)<s.rz+radius))continue
      const angle=terrain&&family!=='structure'?rand(15+n*5)*Math.PI*2:Math.floor(rand(15+n*5)*4)*Math.PI/2
      const mid=b.getCenter(new T.Vector3())
      mid.multiplyScalar(scale).applyAxisAngle(this.up,angle)
      obj.rotation.set(0,angle,0);obj.scale.setScalar(scale)
      obj.position.set(X-mid.x,ground(X,Z)-b.min.y*scale,Z-mid.z);obj.updateMatrix()
      if(!occurrences.has(id))occurrences.set(id,[])
      occurrences.get(id)!.push(obj.matrix.clone())
      if(sz.y*scale>1&&radius>.45)solids.push({x:X,z:Z,rx:radius*.62,rz:radius*.62})
    }
    const scenery=(row:Row,X:number,Z:number,angle:number,v:number,width?:number,solid?:boolean)=>{
      const asset=this.library.get(row[0])
      if(!asset)return
      const b=asset.geometry.boundingBox!,size=b.getSize(new T.Vector3()),mid=b.getCenter(new T.Vector3())
      const wide=width??(role(row)==='structure'||role(row)==='hero'?10:3)
      const scale=plantScale(row,size.y,v)??Math.min(v,wide/Math.max(.1,size.x,size.z))
      mid.multiplyScalar(scale).applyAxisAngle(this.up,angle)
      obj.scale.setScalar(scale);obj.rotation.set(0,angle,0)
      obj.position.set(X-mid.x,ground(X,Z)-b.min.y*scale,Z-mid.z);obj.updateMatrix()
      if(!occurrences.has(row[0]))occurrences.set(row[0],[])
      occurrences.get(row[0])!.push(obj.matrix.clone())
      if(solid??(canopy(row)||wide===10)){const radius=wide===10?Math.max(size.x,size.z)*scale*.38:.48;solids.push({x:X,z:Z,rx:radius,rz:radius})}
    }
    if(planted)this.grove(i,j,scenery)
    this.site(i,j,scenery)
    const batch=(g:T.BufferGeometry,m:T.Material,matrices:T.Matrix4[])=>{
      const o=new T.InstancedMesh(g,m,matrices.length);matrices.forEach((v,k)=>o.setMatrixAt(k,v))
      o.castShadow=true;o.receiveShadow=true;group.add(o)
    }
    if(blocks.length)batch(this.tileCube!,this.tileMaterial!,blocks)
    for(const [id,items] of occurrences){const a=this.library.get(id)!;batch(a.geometry,a.material,items)}
    this.roaming.set(i+','+j,{group,solids});this.group.add(group)
  }
  private sites:Row[][][]=[]
  private site(i:number,j:number,emit:(row:Row,x:number,z:number,yaw:number,scale:number,width:number,solid:boolean)=>void){
    if(!this.sites.length)return
    const r=(n:number)=>random(this.w.key,i,j,n+1824),step=this.sky?skySpacing:27
    const submerged=this.realm.form==='submerged',central=i===0&&j===0
    const frequency=submerged ? .74 : this.sky ? .62 : .35
    if(!central&&r(1)>frequency)return
    const recipes=this.sites.filter(p=>p[0].length)
    if(!recipes.length)return
    const recipe=recipes[Math.floor(r(2)*recipes.length)]
    const cx=this.ox+i*step,cz=this.oz+j*step,side=r(3)<.5?-1:1
    const fits=(x:number,z:number,width:number)=>{
      const reach=width*.37
      if(this.inAvenue(x,z,reach)||this.rooms.some(room=>contains(room,x,z,reach+.5)))return false
      if([this.w.spawn,this.w.bell,this.w.door,this.w.destination].some(p=>Math.hypot(x-p.x,z-p.z)<reach+2))return false
      if(this.realm.form==='plaza'&&(Math.abs(x-cx)<4+reach||Math.abs(z-cz)<4+reach))return false
      if(this.sky&&Math.min(Math.abs(x-cx),Math.abs(z-cz))<reach+2)return false
      if(!this.sky&&this.w.pathDistance(x,z)<reach+1.6)return false
      const y=this.ground(x,z)
      return [[0,0],[reach,0],[-reach,0],[0,reach],[0,-reach]].every(([dx,dz])=>{
        const X=x+dx,Z=z+dz,at=this.w.index(X,Z)
        return (this.sky?this.sky.soil(X,Z):submerged||!this.w.water[at])&&Math.abs(this.ground(X,Z)-y)<.65+reach*.12
      })
    }
    for(let attempt=0;attempt<8;attempt++){
      const x=cx+side*(5+r(20+attempt)*6),z=cz+(r(30+attempt)-.5)*19
      if(!fits(x,z,9))continue
      const yaw=r(5)*Math.PI*2
      for(let n=0;n<6;n++){
        const slot=n===0?0:n<3?1:2,pool=recipe[slot]
        if(!pool.length)continue
        const angle=yaw+n*1.22,d=n===0?0:n<3?6:8
        const X=x+Math.cos(angle)*d,Z=z+Math.sin(angle)*d,width=n===0?9:n<3?3.3:1.8
        if(n&&!fits(X,Z,width))continue
        const row=pool[Math.floor(r(48+n)*pool.length)]
        emit(row,X,Z,yaw+(slot===2?r(n+60):0),n===0?1.35:1,width,n===0)
      }
      return
    }
  }
  private grove(i:number,j:number,emit:(r:Row,x:number,z:number,a:number,v:number)=>void){
    const spacing=this.sky?skySpacing:27
    const x=this.ox+i*spacing,z=this.oz+j*spacing,r=(n:number)=>random(this.w.key,i,j,n)
    const trees=this.eligible.filter(canopy),low=this.eligible.filter(understory)
    const unusual=this.eligible.filter(row=>/^(boulder|boulder_group|deadwood|mineral|rock_formation|scenery_rock|monuments|geology|suspended_formation)$/.test(row[1]))
    const island=this.realm.form==='islands',extent=island?18:12
    const cx=x+(r(222)-.5)*extent,cz=z+(r(223)-.5)*extent
    const outside=Math.abs(i)>half||Math.abs(j)>half
    if(outside&&r(198)<.14&&(!this.terrain||this.w.slope[this.w.index(cx,cz)]<.14)){
      const anchors=this.eligible.filter(row=>/dockhouse|pavilion|greenhouse|bark_hut|observatory|signal_watchtower|temple|gingerbread_bakery|living_oratory|derelict_windmill/.test(row[0]))
      if(anchors.length&&(this.realm.form==='submerged'||!this.terrain||!this.w.water[this.w.index(cx,cz)]))
        emit(anchors[Math.floor(r(199)*anchors.length)],cx,cz,r(200)*Math.PI*2,1.3)
    }
    const clearing=this.realm.id==='PrimevalWilderness'&&noise(this.w.key+92,x/56,z/56)<-.43
    if(clearing&&r(103)<.6&&!this.w.water[this.w.index(cx,cz)]&&this.w.slope[this.w.index(cx,cz)]<.35){
      const herd=this.eligible.filter(row=>row[1]==='herbivore')
      if(herd.length)emit(herd[Math.floor(r(104)*herd.length)],cx,cz,r(105)*Math.PI*2,1)
    }
    const count=this.realm.form==='abstract'?4:island?54:clearing?10:38
    for(let n=0;n<count;n++){
      const k=250+n*6,angle=r(k)*Math.PI*2,dist=Math.sqrt(r(k+1))*extent
      const X=cx+Math.cos(angle)*dist,Z=cz+Math.sin(angle)*dist,at=this.w.index(X,Z)
      if(island&&(!this.sky!.soil(X,Z)||Math.min(Math.abs(X-x),Math.abs(Z-z))<1.8))continue
      if(this.terrain&&(this.w.slope[at]>.8||this.realm.form!=='submerged'&&this.w.water[at]))continue
      if(Math.abs(X-this.ox)<2.4&&Math.abs(Z-this.oz)<20)continue
      const pool=n===0&&unusual.length?unusual:n<4&&trees.length?trees:low
      if(!pool.length)continue
      const row=pool[Math.floor(r(k+2)*pool.length)]
      if(row[1]==='deadwood'&&r(k+4)>.24)continue
      if((canopy(row)||row[1]==='deadwood')&&[this.w.spawn,this.w.door].some(p=>Math.hypot(p.x-X,p.z-Z)<4))continue
      if(wetPlant(row[0])&&![[-5,0],[5,0],[0,5],[0,-5]].some(([dx,dz])=>this.w.water[this.w.index(X+dx,Z+dz)]))continue
      if(this.inAvenue(X,Z,1)||this.rooms.some(room=>contains(room,X,Z,1)))continue
      emit(row,X,Z,angle,.72+.52*r(k+3))
    }
  }
  private up=new T.Vector3(0,1,0)

  private templates=new Map<Role,string[]>()
  private fairVenues:string[]=[]

  private weather(){
    const r=this.realm
    const rain=r.id==='RainboundCity'||r.id==='Stormlands'||/rainy|stormy/i.test(this.w.seed)
    if(!rain&&r.form!=='submerged'&&r.form!=='islands')return
    if(r.form==='islands'){
      const cloud=this.mat('#e0edf4'),g=new T.IcosahedronGeometry(1,1)
      for(let k=0;k<110;k++){
        const m=this.mesh(g,cloud,this.ox+(random(this.w.key,k,1)-.5)*960,-37-random(this.w.key,k,2)*34,this.oz+(random(this.w.key,k,3)-.5)*960)
        m.scale.set(22+random(this.w.key,k,4)*52,4+random(this.w.key,k,5)*9,18+random(this.w.key,k,6)*30);m.castShadow=false
      }
      return
    }
    const points=[]
    for(let i=0;i<1600;i++)points.push(this.ox+(random(this.w.key,i,0)-.5)*150,random(this.w.key,i,1)*32,this.oz+(random(this.w.key,i,2)-.5)*150)
    const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(points,3))
    const m=new T.ShaderMaterial({transparent:true,depthWrite:false,uniforms:{clock:{value:0}},vertexShader:`uniform float clock;void main(){vec3 p=position;p.y=mod(p.y+${rain?'-9.0':'0.55'}*clock,32.)-4.;gl_Position=projectionMatrix*modelViewMatrix*vec4(p,1.);gl_PointSize=clamp(70./max(8.,gl_Position.w),1.6,7.);}`,fragmentShader:`void main(){vec2 q=gl_PointCoord-.5;float a=${rain?'1.-smoothstep(.04,.15,abs(q.x+.16*q.y))':'1.-smoothstep(.06,.24,length(q))'};gl_FragColor=vec4(.75,.88,.94,a*.36);}`})
    const particles=new T.Points(g,m);this.weatherField=particles;particles.position.y=this.ground(this.ox,this.oz);this.group.add(particles);this.materials.add(m);this.geometries.add(g);this.motion.push(t=>{m.uniforms.clock.value=t})
  }
  private async models(){
    const material=paintedMaterial();this.materials.add(material)
    const ink=usesInkStyle(this.w.seed,this.realm)
    const shade=material.onBeforeCompile.bind(material)
    material.onBeforeCompile=(s,r)=>{
      shade(s,r)
      if(ink)s.fragmentShader=s.fragmentShader.replace('#include <color_fragment>','#include <color_fragment>\n diffuseColor.rgb=vec3(dot(diffuseColor.rgb,vec3(.21,.72,.07)));')
    }
    if(this.natural||this.realm.form==='islands')for(const row of this.eligible){
      if((canopy(row)||understory(row)||row[1]==='herbivore'||/dockhouse|pavilion|greenhouse|bark_hut|observatory|signal_watchtower|temple|gingerbread_bakery|living_oratory|derelict_windmill/.test(row[0])||/boulder|deadwood|geology|rock_formation|monument|suspended_formation/.test(row[1]))&&!this.nodes.has(row[0]))this.nodes.set(row[0],[])
    }
    for(const row of this.sites.flat(2))if(!this.nodes.has(row[0]))this.nodes.set(row[0],[])
    if(this.realm.form==='plaza'){
      this.fairVenues=this.eligible.filter(row=>/big_top|fortune_tent|mirror_hut|side_show|puppet_stage|prize_booth|gilded_carousel|sweet_stall|potluck_pavilion|suncloth_hall|quilt_shelter|spice_house|candle_kiosk|balloon_canopy/.test(row[0])).map(row=>row[0])
      for(const id of this.fairVenues)if(!this.nodes.has(id))this.nodes.set(id,[])
    }
    const entries=[...this.nodes]
    const load=async()=>{
      for(let entry=entries.shift();entry;entry=entries.shift()){
        const [id,sites]=entry,path='models/expansion/'+(this.extraWorld.get(id)??this.realm.id)+'/'+id+'.glb'
        const geometry=await bake(id,path);this.geometries.add(geometry);geometry.name=id
        const row=collections[this.realm.id].find(row=>row[0]===id)
        if(row)this.library.set(id,{geometry,material,role:role(row)})
        const bounds=geometry.boundingBox!,size=bounds.getSize(new T.Vector3()),mid=bounds.getCenter(new T.Vector3())
        if(!sites.length)continue
        const batch=new T.InstancedMesh(geometry,material,sites.length),dummy=new T.Object3D()
        batch.castShadow=true;batch.receiveShadow=true
        let placed=0
        sites.forEach(s=>{
          const factor=plantScale(row,size.y,s.scale)??Math.min(s.scale,s.width/Math.max(.01,size.x,size.z))
          const ca=Math.cos(s.angle),sa=Math.sin(s.angle)
          if(this.realm.form==='city'&&s.solid){
            const dx=s.x-this.ox,dz=s.z-this.oz
            const rx=(Math.abs(ca)*size.x+Math.abs(sa)*size.z)*factor*.5
            const rz=(Math.abs(sa)*size.x+Math.abs(ca)*size.z)*factor*.5
            if(Math.abs(dx-Math.round(dx/spacing)*spacing)<2.7+rx||
               Math.abs(dz-Math.round(dz/spacing)*spacing)<2.7+rz)return
          }
          dummy.scale.setScalar(factor);dummy.rotation.y=s.angle
          dummy.position.set(s.x-(mid.x*ca+mid.z*sa)*factor,s.y-bounds.min.y*factor,s.z-(-mid.x*sa+mid.z*ca)*factor)
          dummy.updateMatrix();batch.setMatrixAt(placed++,dummy.matrix)
          if(s.solid&&size.y*factor>.65){
            const rx=(Math.abs(ca)*size.x+Math.abs(sa)*size.z)*factor*.41
            const rz=(Math.abs(sa)*size.x+Math.abs(ca)*size.z)*factor*.41
            this.solids.push({x:s.x,z:s.z,rx:row&&canopy(row)? .48:rx,rz:row&&canopy(row)? .48:rz})
          }
        })
        batch.count=placed
        if(!placed){batch.dispose();continue}
        this.group.add(batch)
        const animated=motionData[id]
        if(animated){
          const file=await readModel(id,path),root=file.scene
          const pivots=animated.flatMap(([name,axis])=>{
            const node=root.getObjectByName(name)
            return node?[{node,axis:new T.Vector3().fromArray(axis).normalize()}]:[]
          })
          if(file.animations.length||pivots.length){
            const matrix=new T.Matrix4();batch.getMatrixAt(0,matrix);matrix.decompose(root.position,root.quaternion,root.scale)
            dummy.scale.setScalar(0);dummy.updateMatrix();batch.setMatrixAt(0,dummy.matrix)
            this.group.add(root)
            const mixer=new T.AnimationMixer(root);if(file.animations[0])mixer.clipAction(file.animations[0]).play()
            this.motion.push((_t,dt)=>{mixer.update(dt);if(!file.animations.length)for(const p of pivots)p.node.rotateOnAxis(p.axis,dt*.36)})
          }
          root.traverse(o=>{if(o instanceof T.Mesh){this.geometries.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material])this.materials.add(m)}})
        }
      }
    }
    await Promise.all(Array.from({length:4},load))
    for(const id of [...this.library.keys()].sort()){
      const k=this.library.get(id)!.role
      if(!this.templates.has(k))this.templates.set(k,[])
      this.templates.get(k)!.push(id)
    }
  }
  dispose(){this.streetMap?.dispose();this.sky?.water.dispose();this.planting?.dispose();this.terrain?.group.removeFromParent();this.terrain?.dispose();this.group.traverse(o=>{if(o instanceof T.InstancedMesh)o.dispose();if(o.userData.road&&o instanceof T.Mesh)o.geometry.dispose()});this.geometries.forEach(g=>g.dispose());this.materials.forEach(m=>m.dispose());this.group.clear()}
}
