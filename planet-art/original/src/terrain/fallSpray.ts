import * as T from 'three'

// Two diffuse puffs and five ballistic drops per existing plunge point,
// animated in one point batch; the receiving surface supplies the foam rings.
export function fallSpray(values:number[],clock:{value:number},light:{value:T.Color}){
  const positions:number[]=[],seeds:number[]=[]
  for(let k=0;k<values.length;k+=5)for(let j=0;j<7;j++){
    positions.push(values[k],values[k+1],values[k+2])
    seeds.push((values[k+3]+j*.618034)%1,values[k+4],j<2?1:0)
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  geo.setAttribute('spray',new T.Float32BufferAttribute(seeds,3))
  const height={value:480},size=new T.Vector2()
  const mat=new T.ShaderMaterial({uniforms:{clock,height,tint:light,...T.UniformsUtils.clone(T.UniformsLib.fog)},
    fog:true,transparent:true,depthWrite:false,
    vertexShader:`
      #include <fog_pars_vertex>
      attribute vec3 spray;uniform float clock,height;varying float fade,mist,phase;
      void main(){
        mist=spray.z;phase=spray.x;
        float age=fract(clock*mix(1.12+.32*phase,.37+.17*phase,mist)+phase);
        vec2 radial=vec2(cos(phase*31.),sin(phase*31.));
        vec3 p=position;
        p.xz+=radial*(.12+age*(.62+phase)*spray.y);
        p.y+=mix(3.2*age*(1.-age),.14+age*1.35,mist)*spray.y;
        vec4 mvPosition=modelViewMatrix*vec4(p,1.);
        gl_Position=projectionMatrix*mvPosition;
        float extent=mix(.035+.028*phase,.45+.68*age,mist)*spray.y;
        gl_PointSize=clamp(extent*height*projectionMatrix[1][1]/max(1.,-mvPosition.z),1.,72.);
        fade=sin(3.14159*age)*mix(.68,.19,mist)*(1.-smoothstep(26.,80.,-mvPosition.z));
        #include <fog_vertex>
      }`,
    fragmentShader:`
      #include <fog_pars_fragment>
      uniform vec3 tint;varying float fade,mist,phase;
      void main(){
        vec2 uv=(gl_PointCoord-.5)*vec2(1.,mix(.8,1.1,mist));
        float d=length(uv)+mist*.04*sin(uv.x*16.+phase*8.)*cos(uv.y*12.);
        gl_FragColor=vec4(mix(vec3(.72,.89,1.),tint,.22),fade*(1.-smoothstep(.045,.49,d)));
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }`})
  const points=new T.Points(geo,mat);points.renderOrder=3
  points.onBeforeRender=renderer=>{height.value=renderer.getDrawingBufferSize(size).y}
  return points
}
