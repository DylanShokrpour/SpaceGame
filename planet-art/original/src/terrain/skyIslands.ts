import * as T from 'three'
import {random,noise} from '../generation/noise.ts'

export const skySpacing=68
const sides=20, rings=5, turn=Math.PI*2/sides
type Point=[number,number,number]
type Isle={rim:Point[],top:Point[][],base:number,depth:number}
export class SkyIslands{
  private cache=new Map<string,Isle>()
  readonly material=new T.MeshStandardMaterial({vertexColors:true,flatShading:true,roughness:.95})
  readonly water=new T.ShaderMaterial({
    transparent:true,depthWrite:false,side:T.DoubleSide,uniforms:{clock:{value:0}},
    vertexShader:'varying vec2 flow;void main(){flow=uv;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:`uniform float clock;varying vec2 flow;void main(){
      float streak=.5+.5*sin(flow.x*39.+sin(flow.y*16.-clock*2.)+flow.y*3.);
      float edge=smoothstep(0.,.15,min(flow.x,1.-flow.x));
      gl_FragColor=vec4(mix(vec3(.21,.62,.73),vec3(.83,.98,1.),streak),edge*(.5+.28*streak)*(1.-smoothstep(.68,1.,flow.y)));
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`})
  private key:number
  private ox:number
  private oz:number
  constructor(key:number,ox:number,oz:number){this.key=key;this.ox=ox;this.oz=oz}
  private isle(i:number,j:number){
    const id=i+','+j,prior=this.cache.get(id)
    if(prior)return prior
    const roll=(n:number)=>random(this.key,i,j,n)
    const radius=i===0&&j===0?28:13+16*roll(13),base=roll(11)*7
    const rim:Point[]=[],top:Point[][]=[]
    for(let k=0;k<sides;k++){
      const a=k*turn,r=radius*(.89+.12*Math.sin(3*a+roll(5)*6)+.11*roll(40+k))
      const x=Math.cos(a)*r,z=Math.sin(a)*r*(.82+.18*roll(6))
      rim.push([x,base,z])
      top.push(Array.from({length:rings+1},(_,n)=>{
        const t=n/rings,px=x*t,pz=z*t
        const height=base+(1-t*t)*(radius*.12+3.4*noise(this.key+32,i*6+px/17,j*6+pz/17))
        return [px,height,pz] as Point
      }))
    }
    const island={rim,top,base,depth:radius*(.6+.4*roll(19))}
    this.cache.set(id,island);return island
  }
  private coordinates(x:number,z:number){
    const i=Math.round((x-this.ox)/skySpacing),j=Math.round((z-this.oz)/skySpacing)
    return {i,j,x:x-this.ox-i*skySpacing,z:z-this.oz-j*skySpacing}
  }
  private surface(isle:Isle,x:number,z:number){
    const k=Math.floor(((Math.atan2(z,x)+2*Math.PI)%(2*Math.PI))/turn)%sides,l=(k+1)%sides
    const a=isle.rim[k],b=isle.rim[l],det=a[0]*b[2]-a[2]*b[0]
    const u=(x*b[2]-z*b[0])/det*rings,v=(z*a[0]-x*a[2])/det*rings
    const radial=u+v
    if(radial>rings+.00001)return undefined
    const n=Math.min(rings-1,Math.max(0,Math.floor(radial))),f=radial-n
    const h=isle.top[k],g=isle.top[l]
    if(v<=n*(1-f))return (1-f-(n?v/n:0))*h[n][1]+f*h[n+1][1]+(n?v/n:0)*g[n][1]
    const along=(v-n*(1-f))/(n+1)
    return (1-f)*g[n][1]+(f-along)*h[n+1][1]+along*g[n+1][1]
  }
  soil(x:number,z:number){const p=this.coordinates(x,z);return this.surface(this.isle(p.i,p.j),p.x,p.z)!==undefined}
  private bridge(i:number,j:number,axis:number){
    const a=this.isle(i,j),b=this.isle(i+(axis===0?1:0),j+axis)
    const start=a.rim[axis*5][axis*2],end=skySpacing+b.rim[10+axis*5][axis*2]
    return {start,end,height:(u:number)=>a.base+(b.base-a.base)*u-.7*Math.sin(Math.PI*u)}
  }
  height(x:number,z:number){
    const p=this.coordinates(x,z),top=this.surface(this.isle(p.i,p.j),p.x,p.z)
    if(top!==undefined)return top
    const axis=Math.abs(p.x)>Math.abs(p.z)?0:1,dist=axis?p.z:p.x
    if(Math.abs(axis?p.x:p.z)>1.65)return undefined
    const back=dist<0?1:0
    const b=this.bridge(p.i-(1-axis)*back,p.j-axis*back,axis)
    const u=(dist+skySpacing*back-b.start)/(b.end-b.start)
    if(u<0||u>1)return undefined
    const steps=Math.ceil((b.end-b.start)/1.1),n=Math.min(steps-1,Math.floor(u*steps))
    return T.MathUtils.lerp(b.height(n/steps),b.height((n+1)/steps),u*steps-n)
  }
  mesh(i:number,j:number){
    const isle=this.isle(i,j),pos:number[]=[],colors:number[]=[]
    const emit=(a:Point,b:Point,c:Point,color:string,shade=1)=>{
      pos.push(...a,...b,...c)
      const tint=new T.Color(color).multiplyScalar(shade);for(let n=0;n<3;n++)colors.push(tint.r,tint.g,tint.b)
    }
    for(let k=0;k<sides;k++){
      const l=(k+1)%sides,a=isle.top[k],b=isle.top[l]
      for(let n=0;n<rings;n++){
        const color=n===rings-1?'#82985c':'#88a75c',s=.9+.12*random(this.key,i*20+k,j,n)
        if(n)emit(a[n],b[n],a[n+1],color,s)
        emit(b[n],b[n+1],a[n+1],color,s)
      }
      const foot=(n:number,t:number):Point=>{const p=isle.rim[n],r=random(this.key,i*20+n,j,782)
        return [p[0]*(1-t*(.62+.2*r))+t*2,isle.base-t*isle.depth*(.84+.2*r),p[2]*(1-t*(.65+.16*r))]}
      for(const [from,to,col] of [[0,.12,'#69694c'],[.12,.53,'#716c76'],[.53,1,'#585663']] as const){
        const A=foot(k,from),B=foot(l,from),C=foot(k,to),D=foot(l,to)
        const shade=.78+.24*random(this.key,i*31+k,j,8)
        emit(A,C,B,col,shade);emit(B,C,D,col,shade*.96)
      }
      emit(foot(k,1),[2,isle.base-isle.depth*1.15,0],foot(l,1),'#585663')
    }
    // Fractured buttresses share a shoulder with the parent cliff.
    for(let n=0;n<9;n++){
      const k=(n*7+3)%sides,base=isle.rim[k],roll=(salt:number)=>random(this.key,i*61+n,j,salt)
      const rx=base[0]*.97,rz=base[2]*.97,r=1.2+2.3*roll(17),y=isle.base-.8-roll(12)*3
      const ring:Point[]=[],toe:Point=[rx*.86,y-4-roll(8)*isle.depth*.7,rz*.86]
      for(let f=0;f<5;f++)ring.push([rx+r*Math.cos(f*1.257),y+roll(23+f)*1.6,rz+r*Math.sin(f*1.257)])
      for(let f=0;f<5;f++){
        emit(ring[f],ring[(f+1)%5],toe,'#79737d',.8+.18*roll(f+35))
        emit(ring[(f+1)%5],ring[f],[rx*.93,y+2.3,rz*.93],'#858079')
      }
    }
    for(const axis of [0,1]){
      const bridge=this.bridge(i,j,axis),steps=Math.ceil((bridge.end-bridge.start)/1.1)
      const point=(n:number,side:number,lift:number):Point=>{
        const u=n/steps,d=bridge.start+(bridge.end-bridge.start)*u,h=bridge.height(u)+lift
        return axis?[side,h,d]:[d,h,side]
      }
      for(let n=0;n<steps;n++){
        const strip=(lo:number,hi:number,lift:number,col:string)=>{
          const a=point(n,lo,lift),b=point(n,hi,lift),c=point(n+1,lo,lift),d=point(n+1,hi,lift)
          emit(a,b,c,col);emit(b,d,c,col)
        }
        strip(-1.7,1.7,0,n%3?'#a57a50':'#b28a61')
        for(const side of [-1.65,1.65]){
          strip(side-.07,side+.07,1,'#795d45')
          if(n%4===0){const a=point(n,side,0),b=point(n,side,1.04),c=point(n+.22,side,1.04),d=point(n+.22,side,0);emit(a,b,c,'#795943');emit(a,c,d,'#795943')}
        }
      }
    }
    const geo=new T.BufferGeometry()
    geo.setAttribute('position',new T.Float32BufferAttribute(pos,3));geo.setAttribute('color',new T.Float32BufferAttribute(colors,3));geo.computeVertexNormals()
    this.material.side=T.DoubleSide
    const mesh=new T.Mesh(geo,this.material);mesh.position.set(this.ox+i*skySpacing,0,this.oz+j*skySpacing);mesh.userData.road=true;mesh.castShadow=mesh.receiveShadow=true
    if(random(this.key,i,j,333)<.26||i===0&&j===0){
      const lip=isle.rim[3],points:number[]=[],uv:number[]=[],indices:number[]=[]
      for(let n=0;n<=8;n++){
        const t=n/8,out=Math.sin(t*Math.PI/2)*1.5-.12
        for(const side of [-1,1]){
          points.push(lip[0]+out+side*(1.1+t*.5),lip[1]+.03-t*t*58,lip[2]+out-side*.55)
          uv.push(side===1?1:0,t)
        }
        if(n){const a=n*2;indices.push(a-2,a-1,a,a,a-1,a+1)}
      }
      const sheet=new T.BufferGeometry();sheet.setAttribute('position',new T.Float32BufferAttribute(points,3));sheet.setAttribute('uv',new T.Float32BufferAttribute(uv,2));sheet.setIndex(indices)
      const falls=new T.Mesh(sheet,this.water);falls.userData.road=true;mesh.add(falls)
    }
    return mesh
  }
}
