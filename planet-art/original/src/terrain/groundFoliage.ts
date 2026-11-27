import * as T from 'three'
import {World,STEP,CHUNK} from '../generation/world.ts'
import {random,noise,smooth} from '../generation/noise.ts'
import {hotGround} from '../generation/density.ts'

type Palette=[string,string,string,number,number]
const palettes:Record<string,Palette>={
  lf:['#3c542b','#809743','#edc884',.92,.61],dc:['#796439','#c4aa65','#dcab63',.15,.45],
  fm:['#52615d','#a1aba5','#b5acc8',.22,.36],sw:['#464b27','#99a44b','#84613b',.88,.96],
  tc:['#62793e','#c9c575','#edab75',.60,.65],vb:['#46383c','#7f5c52','#a66c50',.10,.32],
  bf:['#235d58','#65b9a4','#eda86e',.86,.60],'':['#555477','#aaa1c5','#d4b6e3',.65,.57]
}

function tuft(base:string,tip:string,accent:string,bloom:boolean){
  const p:number[]=[],c:number[]=[],root=new T.Color(base),leaf=new T.Color(tip),petal=new T.Color(accent)
  const point=(x:number,y:number,z:number,col:T.Color)=>{p.push(x,y,z);c.push(col.r,col.g,col.b)}
  for(let k=0;k<9;k++){
    const a=k*2.40,x=Math.cos(a)*.38,z=Math.sin(a)*.38,h=.46+random(52,k,0)*.52
    const dx=Math.cos(a),dz=Math.sin(a),width=.045+random(13,k,0)*.044
    const l=()=>point(x+dz*width,0,z-dx*width,root),r=()=>point(x-dz*width,0,z+dx*width,root)
    const m=()=>point(x+dx*.14,h*.58,z+dz*.14,leaf)
    l();r();m();l();m();point(x+dx*.38,h,z+dz*.38,leaf)
    if(bloom&&k%3===0){
      const X=x+dx*.38,Z=z+dz*.38
      for(let j=0;j<4;j++){
        const b=j*Math.PI/2,n=b+Math.PI/2
        point(X,h-.03,Z,root);point(X+.09*Math.cos(b),h+.04,Z+.09*Math.sin(b),petal)
        point(X+.08*Math.cos(n),h+.045,Z+.08*Math.sin(n),petal)
      }
    }
  }
  const g=new T.BufferGeometry();g.setAttribute('position',new T.Float32BufferAttribute(p,3));g.setAttribute('color',new T.Float32BufferAttribute(c,3));g.computeVertexNormals();return g
}

export class GroundFoliage{
  w:World
  material=new T.MeshLambertMaterial({vertexColors:true,side:T.DoubleSide})
  meshes:T.BufferGeometry[]
  palette:Palette
  constructor(w:World,time:{value:number}){
    this.w=w;this.palette=palettes[w.theme?.prefix??'lf']
    const [base,tip,accent]=this.palette
    this.meshes=[tuft(base,tip,accent,false),tuft(base,tip,accent,true)]
    this.material.onBeforeCompile=s=>{
      s.uniforms.foliageTime=time
      s.vertexShader='uniform float foliageTime;\n'+s.vertexShader.replace('#include <begin_vertex>',`#include <begin_vertex>
        vec3 anchor=instanceMatrix[3].xyz;
        float endDistance=39.+41.*fract(dot(anchor.xz,vec2(.177,.323)));
        float growth=1.-smoothstep(endDistance-15.,endDistance,distance(cameraPosition,anchor));
        transformed*=growth;
        transformed.xz+=position.y*position.y*growth*vec2(.12,.055)*
          (sin(dot(anchor.xz,vec2(.17,.09))+foliageTime*1.7)+.45*sin(anchor.z*.33-foliageTime*2.4));
      `)
    }
  }
  tile(cx:number,cz:number){
    const w=this.w,span=CHUNK*STEP,n=w.geology.meadow?39:31,matrices:T.Matrix4[][]=[[],[]],colors:T.Color[][]=[[],[]]
    const obj=new T.Object3D(),[, , ,density,height]=this.palette
    for(let b=0;b<n;b++)for(let a=0;a<n;a++){
      const gx=cx*n+a,gz=cz*n+b,r=(k:number)=>random(w.key+312,gx,gz,k)
      const x=(gx+r(1))*span/n,z=(gz+r(2))*span/n,i=w.index(x,z)
      if(w.water[i]||w.slope[i]>.85||(w.pathDistance(x,z)<(w.geology.meadow?1.05:1.65)&&Math.hypot(x-w.spawn.x,z-w.spawn.z)<55))continue
      if(hotGround(w,x,z))continue
      const patch=noise(w.key+18,x/11,z/11),water=w.water[w.index(x+4,z)]||w.water[w.index(x,z-4)]
      const suitable=(1-smooth(.36,.87,w.slope[i]))*(.62+.43*w.moisture[i])*(1-.65*smooth(58,125,w.height[i]))
      if(r(3)>density*suitable*(.76+.87*patch)*(water&&w.theme?.prefix==='sw'?1.5:1))continue
      const bloom=patch>.03&&r(4)<(w.geology.meadow?.30:.10)?1:0
      const size=.62+.80*r(5)
      obj.position.set(x,w.ground(x,z)-.025,z);obj.rotation.y=r(6)*Math.PI*2
      obj.scale.set(size,height*size*(water?1.25:1),size);obj.updateMatrix()
      matrices[bloom].push(obj.matrix.clone());colors[bloom].push(new T.Color().setRGB(.83+.17*r(7),.81+.19*r(8),.78+.18*r(9)))
    }
    const group=new T.Group()
    matrices.forEach((list,k)=>{
      if(!list.length)return
      const m=new T.InstancedMesh(this.meshes[k],this.material,list.length)
      list.forEach((v,i)=>{m.setMatrixAt(i,v);m.setColorAt(i,colors[k][i])})
      m.receiveShadow=true;m.computeBoundingSphere();group.add(m)
    })
    return group
  }
  dispose(){this.meshes.forEach(g=>g.dispose());this.material.dispose()}
}
