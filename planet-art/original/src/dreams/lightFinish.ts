import * as T from 'three'
import {FullScreenQuad} from 'three/addons/postprocessing/Pass.js'

// Retain linear highlights until the final exposure and display conversion.
// Extract and soften only bright light at quarter resolution.
export function lightFinish(renderer:T.WebGLRenderer){
  const hdr=renderer.extensions.has('EXT_color_buffer_float')
  const target=(depth:boolean)=>new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,depthBuffer:depth})
  const sceneColor=target(true),glow=target(false)
  sceneColor.samples=Math.min(2,renderer.capabilities.maxSamples)
  const vertexShader='varying vec2 screenUV; void main(){screenUV=uv;gl_Position=vec4(position.xy,0.,1.);}'
  const pass=(fragmentShader:string,uniforms:Record<string,T.IUniform>)=>new T.ShaderMaterial({
    vertexShader,fragmentShader:'varying vec2 screenUV;\n'+fragmentShader,uniforms,depthTest:false,depthWrite:false})
  const extract=pass(`uniform sampler2D source; uniform vec2 stepSize,sunUV;uniform float scatter;
    void main(){
      vec3 sum=vec3(0.);
      for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){
        vec3 c=texture2D(source,screenUV+vec2(x,y)*stepSize).rgb;
        if(any(isnan(c))||any(isinf(c)))continue;
        float peak=max(c.r,max(c.g,c.b));
        sum+=c*(max(peak-1.15,0.)/max(peak,.001));
      }
      float air=0.;
      if(scatter>0.){
        vec2 delta=sunUV-screenUV;
        for(int j=1;j<=8;j++){
          float t=float(j)/8.;
          air+=(1.-texture2D(source,screenUV+delta*t*.35).a)*(1.-.65*t);
        }
        air*=texture2D(source,screenUV).a*exp(-10.*dot(delta,delta))*scatter/8.;
      }
      gl_FragColor=vec4(sum/9.,air);
    }`,{source:{value:sceneColor.texture},stepSize:{value:new T.Vector2()},sunUV:{value:new T.Vector2()},scatter:{value:0}})
  const finish=pass(`uniform sampler2D source,glowMap; uniform vec2 radius;uniform vec3 sunTint;uniform float amount,ink,stormFlash;uniform vec2 pixel;
    void main(){
      vec4 halo=texture2D(glowMap,screenUV)*.2;
      for(int i=0;i<8;i++){
        float a=float(i)*.785398;
        halo+=texture2D(glowMap,screenUV+vec2(cos(a),sin(a))*radius)*.1;
      }
      gl_FragColor=vec4(texture2D(source,screenUV).rgb+amount*halo.rgb+halo.a*sunTint,1.);
      gl_FragColor.rgb+=stormFlash*(vec3(.14,.34,.65)+gl_FragColor.rgb*vec3(.14,.32,.55));
      if(ink>.5){
        vec3 weights=vec3(.2126,.7152,.0722);
        float center=dot(gl_FragColor.rgb,weights);
        float edge=abs(center-dot(texture2D(source,screenUV+vec2(pixel.x,0.)).rgb,weights))
                  +abs(center-dot(texture2D(source,screenUV+vec2(0.,pixel.y)).rgb,weights));
        gl_FragColor.rgb=vec3(center*(1.-.9*smoothstep(.05,.22,edge/(.25+center))));
      }
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,{source:{value:sceneColor.texture},glowMap:{value:glow.texture},radius:{value:new T.Vector2()},amount:{value:.1},ink:{value:0},stormFlash:{value:0},pixel:{value:new T.Vector2()},sunTint:{value:new T.Color()}})
  const quad=new FullScreenQuad(extract),size=new T.Vector2(),sunPoint=new T.Vector3(),look=new T.Vector3()
  return (scene:T.Scene,camera:T.PerspectiveCamera,amount:number,sun:T.DirectionalLight,direction:T.Vector3,ink=false,stormFlash=0)=>{
    if(!hdr){renderer.render(scene,camera);return}
    camera.updateMatrixWorld()
    sunPoint.copy(camera.position).addScaledVector(direction,300).project(camera)
    extract.uniforms.sunUV.value.set(.5+.5*sunPoint.x,.5+.5*sunPoint.y)
    const alignment=camera.getWorldDirection(look).dot(direction)
    extract.uniforms.scatter.value=T.MathUtils.smoothstep(alignment,.65,.98)*amount*.66
    finish.uniforms.stormFlash.value=stormFlash
    finish.uniforms.ink.value=Number(ink)
    finish.uniforms.sunTint.value.copy(sun.color)
    renderer.getDrawingBufferSize(size)
    if(sceneColor.width!==size.x||sceneColor.height!==size.y){
      sceneColor.setSize(size.x,size.y);glow.setSize(Math.max(1,size.x>>2),Math.max(1,size.y>>2))
      extract.uniforms.stepSize.value.set(1.25/size.x,1.25/size.y)
      finish.uniforms.pixel.value.set(1.3/size.x,1.3/size.y)
      finish.uniforms.radius.value.set(1.6/glow.width,1.6/glow.height)
    }
    renderer.setRenderTarget(sceneColor);renderer.render(scene,camera)
    renderer.setRenderTarget(glow);quad.material=extract;quad.render(renderer)
    renderer.setRenderTarget(null);finish.uniforms.amount.value=amount;quad.material=finish;quad.render(renderer)
  }
}
