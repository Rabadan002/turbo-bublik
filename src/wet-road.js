import * as T from 'three'
import {clamp} from './config.js'

// Reflect nearby vehicles in a tangent plane local to this driver. The
// distant, curved part of the track keeps its sky / asphalt response.
// The ordinary road, the sky and the camera glass never enter this pass.
export class WetRoad{
  constructor(material,quality){
    this.quality=quality
    this.buffers=[]
    this.black=new T.Color(0)
    this.camera=new T.PerspectiveCamera(54,1,.09,92)
    this.camera.layers.set(1)
    this.normal=new T.Vector3()
    this.aim=new T.Vector3()
    const puddles=this.uniforms={mirrorMatrix:{value:new T.Matrix4()},vehicleMap:{value:null},shimmer:{value:0}}
    const original=material.onBeforeCompile
    material.customProgramCacheKey=()=>'road-and-moving-vehicles-6'
    material.onBeforeCompile=(shader,renderer)=>{
      original.call(material,shader,renderer)
      Object.assign(shader.uniforms,puddles)
      shader.vertexShader='uniform mat4 mirrorMatrix; varying vec4 projected;\n'+shader.vertexShader
        .replace('#include <project_vertex>',`
          #include <project_vertex>
          projected=mirrorMatrix*modelMatrix*vec4(transformed,1.);
        `)
      shader.fragmentShader='varying vec4 projected; uniform sampler2D vehicleMap; uniform float shimmer;\n'+shader.fragmentShader
        .replace('#include <opaque_fragment>',`
          vec2 uvWet=projected.xy/max(.01,projected.w)*.5+.5;
          float edgeFade=1.-smoothstep(.42,.50,max(abs(uvWet.x-.5),abs(uvWet.y-.5)));
          float level=step(.01,projected.w)*edgeFade*(1.-smoothstep(27.,64.,length(vViewPosition)));
          if(level>.001){
            float distortion=(ripple-.15)*.027+.0012*sin(s*78.+shimmer);
            vec2 refUV=uvWet+vec2(.31,1.)*distortion;
            vec3 paint=texture2D(vehicleMap,refUV).rgb*.58;
            paint+=.21*(texture2D(vehicleMap,refUV+vec2(0.,.004)).rgb+texture2D(vehicleMap,refUV-vec2(0.,.004)).rgb);
            float puddleMask=(.24+.76*patches)*(1.-shoulder)*(1.-tunnel*.90);
            outgoingLight+=paint*level*puddleMask*(.51+.16*dark);
          }
          #include <opaque_fragment>
        `)
    }
  }
  size(slot,width,height){
    const ratio=this.quality===2?.35:.20
    const w=Math.max(80,Math.round(width*ratio)),h=Math.max(64,Math.round(height*ratio))
    let entry=this.buffers[slot]
    if(!entry){
      const texture=new T.WebGLRenderTarget(w,h)
      texture.texture.colorSpace=T.SRGBColorSpace
      entry=this.buffers[slot]={target:texture,matrix:new T.Matrix4()}
    }
    entry.target.setSize(w,h)
    entry.last=-1
  }
  render(view,seat,eye,t,due=true){
    const {course:c,p}=seat,{renderer,scene,road,skyDome,rain,tokens}=view
    const entry=this.buffers[eye.slot],params=this.uniforms
    const camera=eye.camera,cam=this.camera
    // Keep an independent projection per viewport. Reusing the first
    // player's previous image here would place cars on the wrong street.
    if(t<entry.last||entry.last<0||due&&t-entry.last>=(this.quality===2?.014:.031)||entry.mode!==eye.camMode){
      entry.last=t;entry.mode=eye.camMode
      const s=p.s+3.8,heading=c.heading(s),slope=c.slope(s)
      const normal=this.normal.set(-Math.sin(heading)*slope,1,Math.cos(heading)*slope).normalize()
      const origin=c.at(s)
      cam.position.copy(camera.position).sub(origin).reflect(normal).add(origin)
      cam.up.set(0,1,0).applyQuaternion(camera.quaternion).reflect(normal)
      camera.getWorldDirection(this.aim).reflect(normal).add(cam.position)
      cam.lookAt(this.aim)
      cam.aspect=camera.aspect;cam.fov=camera.fov
      cam.updateProjectionMatrix();cam.updateMatrixWorld()
      entry.matrix.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse)
      const bg=scene.background,cloud=rain?.visible
      try{
        road.visible=tokens.visible=false
        if(skyDome)skyDome.visible=false
        if(rain)rain.visible=false
        scene.background=this.black
        renderer.setRenderTarget(entry.target)
        renderer.render(scene,cam)
      }finally{
        renderer.setRenderTarget(null)
        scene.background=bg;road.visible=tokens.visible=true
        if(skyDome)skyDome.visible=true
        if(rain)rain.visible=cloud
      }
    }
    params.vehicleMap.value=entry.target.texture
    params.mirrorMatrix.value=entry.matrix
    params.shimmer.value=t*2.8
  }
  dispose(){for(const buffer of this.buffers)buffer.target.dispose()}
}

// Just two moving light sources per view. Reassign them to the closest
// visible lamp clusters instead of evaluating 30 point lights per fragment.
export class LampBounce{
  constructor(scene){
    this.front=new T.PointLight(0xcaeaff,0,9.3,1.9)
    this.rear=new T.PointLight(0xff1837,0,6.1,1.96)
    scene.add(this.front,this.rear)
  }
  update(race){
    const {course:c,p}=race
    const dark=c.night||c.tunnel(p.s)
    let front=p,rear=p,bestF=5.5,bestR=7.6
    for(const v of race.others){
      if(v.out||v.finished)continue
      const ds=c.gap(v.s,p.s),du=Math.abs(v.u-p.u)
      if(Math.abs(ds)>15||du>6)continue
      const f=(Math.abs(ds+(v.way===-1?-5:5))+du)*.82
      const r=(Math.abs(ds-5)+du)*(v.braking>.08?.54:1)
      if(f<bestF){bestF=f;front=v}
      if(v.way!==-1&&r<bestR){bestR=r;rear=v}
    }
    const position=(lamp,v,distance)=>{
      const a=c.heading(v.s)+(v.heading??v.turn??0)
      const ahead=(v.way===-1?-1:1)*distance
      lamp.position.copy(c.at(v.s,v.u,.75+(v.air||0)))
      lamp.position.x+=Math.sin(a)*ahead
      lamp.position.z-=Math.cos(a)*ahead
      lamp.position.y+=c.slope(v.s)*ahead
    }
    position(this.front,front,(front.len||4.65)*.5+1.38)
    position(this.rear,rear,-(rear.len||4.65)*.5-.64)
    this.front.intensity=dark?16:1.55
    const brake=clamp((rear.braking||0)*2.8,0,1)
    this.rear.intensity=(dark?2.36:.24)+brake*(dark?9.8:4.85)
  }
}
