import data from '../assets/phase6.json' with {type:'json'}
import floors from '../assets/roomFloors.json' with {type:'json'}
import {random} from '../generation/noise.ts'
import type {World} from '../generation/world.ts'

export type Asset={id:string,kit:string,season:string,kind:string,site:string,height:number,scale:number[],sockets?:number[][],family?:string,bounds?:{min:number[],max:number[]}}
export const kits=data as unknown as Record<string,Asset[]>
export const path6=(a:Asset)=>'models/phase6/'+a.kit+'/'+a.id+'.glb'
const maps=floors as Record<string,{x0:number,z0:number,nx:number,nz:number,pairs:number[]}>
// The giant-room sections only export opposite floor docks. A carpet
// landing supplies a turn and two branches with the same aperture.
export const carpetId='bedroom-carpet-landing'
const carpet:Asset={id:carpetId,kit:'GiantsBedroom',kind:'connector',site:'floor',height:.12,scale:[1,1],season:'',
  family:'GiantsBedroom_Floor24',bounds:{min:[-12,-.12,-12],max:[12,0,12]},
  sockets:[[0,0,12,0,1,2.4,3],[0,0,-12,0,-1,2.4,3],[12,0,0,1,0,2.4,3],[-12,0,0,-1,0,2.4,3]]}
maps[carpetId]={x0:-12,z0:-12,nx:96,nz:96,pairs:[9216,0]}
type Nav={grid:Int16Array,tips:number[],center:number}
function navFor(a:Asset):Nav{
  const m=maps[a.id],grid=new Int16Array(m.nx*m.nz)
  for(let p=0,k=0;p<m.pairs.length;p+=2){grid.fill(m.pairs[p+1],k,k+m.pairs[p]);k+=m.pairs[p]}
  const tips=a.sockets!.map(([x,y,z,dx,dz,width,height])=>{
    if(width<.8||height<1.86)return -1
    for(let d=.20;d<=1.35;d+=.125){
      const k=Math.floor((z-d*dz-m.z0)*4)*m.nx+Math.floor((x-d*dx-m.x0)*4)
      if(Math.abs(grid[k]/100-y)<.26)return k
    }
    return -1
  })
  // Keep the connected walkable component with the most usable doors.
  const seen=new Set<number>();let keep=new Set<number>(),score=-1
  for(const seed of tips){
    if(seed<0||seen.has(seed))continue
    const queue=[seed];seen.add(seed)
    for(let i=0;i<queue.length;i++){
      const k=queue[i]
      for(const j of [k-1,k+1,k-m.nx,k+m.nx]){
        if(Math.abs(j%m.nx-k%m.nx)<=1&&!seen.has(j)&&Math.abs(grid[k]-grid[j])<=28){seen.add(j);queue.push(j)}
      }
    }
    const cells=new Set(queue),rank=tips.filter(k=>cells.has(k)).length*1e6+queue.length
    if(rank>score){keep=cells;score=rank}
  }
  let center=-1,best=Infinity
  for(let k=0;k<grid.length;k++){
    if(!keep.has(k)){grid[k]=-32768;continue}
    const d=(m.x0+(k%m.nx+.5)/4)**2+(m.z0+(Math.floor(k/m.nx)+.5)/4)**2
    if(d<best){center=k;best=d}
  }
  return {grid,tips:tips.map(k=>keep.has(k)?k:-1),center}
}
const rotation=(x:number,z:number,a:number)=>({x:x*Math.cos(a)+z*Math.sin(a),z:z*Math.cos(a)-x*Math.sin(a)})
type Room={asset:Asset,nav:Nav,x:number,y:number,z:number,a:number,minX:number,maxX:number,minZ:number,maxZ:number,open:Set<number>}
function room(asset:Asset,nav:Nav,x:number,y:number,z:number,a:number):Room{
  const b=asset.bounds!,v=rotation(b.min[0],b.min[2],a),u=rotation(b.max[0],b.max[2],a)
  return {asset,nav,x,y,z,a,minX:x+Math.min(v.x,u.x),maxX:x+Math.max(v.x,u.x),minZ:z+Math.min(v.z,u.z),maxZ:z+Math.max(v.z,u.z),open:new Set()}
}
export function socket(r:Room,i:number){
  const [x,y,z,dx,dz,w,h]=r.asset.sockets![i],p=rotation(x,z,r.a),n=rotation(dx,dz,r.a)
  return {x:p.x+r.x,y:y+r.y,z:p.z+r.z,dx:n.x,dz:n.z,w,h}
}
export function roomCenter(r:Room){
  const m=maps[r.asset.id],k=r.nav.center,p=rotation(m.x0+(k%m.nx+.5)/4,m.z0+(Math.floor(k/m.nx)+.5)/4,r.a)
  return {x:r.x+p.x,z:r.z+p.z}
}
export function contains(r:Room,x:number,z:number,pad=0){return x>=r.minX-pad&&x<=r.maxX+pad&&z>=r.minZ-pad&&z<=r.maxZ+pad}
export function roomFloor(r:Room,x:number,z:number){
  if(!contains(r,x,z,.05))return
  const m=maps[r.asset.id],p=rotation(x-r.x,z-r.z,-r.a)
  const i=Math.floor((p.x-m.x0)*4),j=Math.floor((p.z-m.z0)*4),h=r.nav.grid[j*m.nx+i]
  if(i>=0&&i<m.nx&&j>=0&&j<m.nz&&h!==-32768)return r.y+h/100
  for(const n of r.open){
    const [X,Y,Z,dx,dz,width]=r.asset.sockets![n]
    const along=(p.x-X)*dx+(p.z-Z)*dz,side=Math.abs((p.z-Z)*dx-(p.x-X)*dz)
    const tip=r.nav.tips[n],depth=Math.hypot(m.x0+(tip%m.nx+.5)/4-X,m.z0+(Math.floor(tip/m.nx)+.5)/4-Z)
    if(along<=.06&&along>=-depth-.14&&side<width/2-.23)return r.y+Y
  }
}
export function planRooms(w:World,assets:Asset[],outdoor:boolean,ox:number,oz:number){
  if(assets[0]?.kit==='GiantsBedroom')assets=[...assets,carpet]
  const pool=assets.filter(a=>a.sockets).map(asset=>({asset,nav:navFor(asset)})).filter(p=>p.nav.center>=0)
  const rand=(i:number,j:number)=>random(w.key,i,j,613)
  const rooms:Room[]=[]
  if(outdoor){
    // Whole shop lots with the entrance facing the adjoining street.
    for(let j=-2;j<=2;j++)for(let i=-2;i<=2;i++){
      if(!pool.length||(i||j)&&rand(i,j)>.40)continue
      const p=pool[Math.floor(rand(i+40,j)*pool.length)],idx=p.nav.tips.findIndex(k=>k>=0)
      const s=p.asset.sockets![idx],a=Math.PI-Math.atan2(s[3],s[4]),off=rotation(s[0],s[2],a)
      const X=ox+i*27+13.5,Z=oz+j*27+4.1,Y=w.ground(X,Z),r=room(p.asset,p.nav,X-off.x,Y-s[1],Z-off.z,a)
      const footprint=[]
      for(let z=r.minZ;z<=r.maxZ+2.9;z+=3)for(let x=r.minX;x<=r.maxX+2.9;x+=3)
        footprint.push([Math.min(r.maxX,x),Math.min(r.maxZ,z)])
      if(footprint.some(([x,z])=>w.water[w.index(x,z)])||w.water[w.index(X,Z-2)]||
        r.maxZ>Z+20||r.minX<ox+i*27+2.7||r.maxX>ox+i*27+24.3)continue
      const height=Math.max(Y,...footprint.map(([x,z])=>w.ground(x,z)))+.035
      if(height-w.ground(X,Z-2)>1.05||footprint.some(([x,z])=>height-w.ground(x,z)>1.25))continue
      r.y=height-s[1]
      r.open.add(idx);rooms.push(r)
    }
    return rooms
  }
  if(!pool.length)return rooms
  const hubs=pool.filter(p=>p.nav.tips.filter(k=>k>=0).length>=3)
  const starts=hubs.length?hubs:pool
  const first=starts[Math.floor(rand(1,1)*starts.length)]
  rooms.push(room(first.asset,first.nav,ox,0,oz,0))
  for(let pass=0;pass<42&&rooms.length<20;pass++){
    const options=rooms.flatMap((r,index)=>r.nav.tips.flatMap((k,n)=>k>=0&&!r.open.has(n)?[{r,n,rank:rand(index*9+n,pass)}]:[])).sort((a,b)=>a.rank-b.rank)
    let placed=false
    for(const {r,n} of options){
      const target=socket(r,n)
      const used=new Set(rooms.map(r=>r.asset.id)),hasStairs=rooms.some(r=>new Set(r.asset.sockets!.map(s=>s[1])).size>1)
      const choices=pool.map((p,k)=>({...p,rank:rand(k+71,pass)+(used.has(p.asset.id)?2:0)-(!hasStairs&&new Set(p.asset.sockets!.map(s=>s[1])).size>1?3:0)})).sort((a,b)=>a.rank-b.rank)
      for(const p of choices){
        if(p.asset.family!==r.asset.family||p.asset===carpet&&r.asset===carpet)continue
        for(const [h,s] of p.asset.sockets!.entries()){
          if(p.nav.tips[h]<0||Math.abs(target.w-s[5])>.02||Math.abs(target.h-s[6])>.02)continue
          const a=Math.atan2(-target.dx,-target.dz)-Math.atan2(s[3],s[4]),off=rotation(s[0],s[2],a)
          const next=room(p.asset,p.nav,target.x-off.x,target.y-s[1],target.z-off.z,a)
          if(rooms.some(o=>Math.min(o.maxX,next.maxX)-Math.max(o.minX,next.minX)>.23&&Math.min(o.maxZ,next.maxZ)-Math.max(o.minZ,next.minZ)>.23))continue
          r.open.add(n);next.open.add(h);rooms.push(next);placed=true;break
        }
        if(placed)break
      }
      if(placed)break
    }
    if(!placed)break
  }
  return rooms
}
