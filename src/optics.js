import * as T from 'three'
import {MipmapBlurPass} from 'postprocessing'
import {clamp} from './config.js'

// Like SelectiveBloomEffect, isolate the light emitters by camera layer.
// The light pass uses cheap, depth-writing blockers and the actual lamp
// colors, including transparent sprites. No second 4K scene depth pass.
const vertexShader=`
varying vec2 uv0;
void main(){
  uv0=position.xy*.5+.5;
  gl_Position=vec4(position.xy,0.,1.);
}`
const fragmentShader=`
varying vec2 uv0;
uniform sampler2D halo;
uniform float gain;
#ifdef FILM
uniform sampler2D roadColor, roadZ;
uniform vec2 pixel;
uniform float shutter, exposure;
float metres(vec2 pos){
  return .121*770. / (770. - texture2D(roadZ,pos).r * (770.-.121));
}
float shade(vec2 d,float z){
  float diff=z-metres(uv0+d);
  return smoothstep(.032,.19,diff)*(1.-smoothstep(.24,1.34,diff));
}
#endif
void main(){
  vec3 radiance=texture2D(halo,uv0).rgb;
  vec3 glow=(radiance/(.53+radiance))*gain;
  #ifdef FILM
    vec2 ray=uv0-vec2(.5,.59);
    float edge=smoothstep(.29,.64,length(ray*vec2(1.09,.86)));
    vec3 col=texture2D(roadColor,uv0).rgb;
    // A short radial shutter only in the far periphery, preserving lane
    // markings, brake lights, the car, mirror and all DOM text.
    if(edge*shutter>.001){
      vec2 d=ray*(edge*shutter*.008);
      vec3 smear=texture2D(roadColor,uv0-d).rgb+texture2D(roadColor,uv0+d).rgb;
      smear+=texture2D(roadColor,uv0-2.*d).rgb+texture2D(roadColor,uv0+2.*d).rgb;
      col=mix(col,smear*.25,edge*shutter*.58);
    }
    float z=metres(uv0);
    if(z<44.){
      vec2 r=pixel*clamp(125./z,2.,14.);
      vec2 a=vec2(r.x,.31*r.y),b=vec2(-.31*r.x,r.y);
      float ao=shade(a,z)+shade(-a,z)+shade(b,z)+shade(-b,z);
      col*=1.-.084*ao*(1.-smoothstep(27.,44.,z));
    }
    col*=exposure*(1.-.095*edge);
    float luma=dot(col,vec3(.2126,.7152,.0722));
    col=mix(vec3(luma),col,1.064);
    gl_FragColor=vec4(max(col+glow,0.),1.);
    #include <colorspace_fragment>
  #else
    // The antialiased default framebuffer is already in display space.
    gl_FragColor=vec4(glow,1.);
  #endif
}`
export class Optics{
  constructor(renderer){
    this.renderer=renderer
    this.enabled=true
    this.blur=new MipmapBlurPass()
    this.blur.levels=5;this.blur.radius=.62
    this.blur.initialize(renderer,false,T.UnsignedByteType)
    this.mask=new T.WebGLRenderTarget(1,1,{samples:2})
    this.mask.texture.colorSpace=T.SRGBColorSpace
    this.black=new T.Color(0)
    this.camera=new T.Camera()
    this.scene=new T.Scene()
    this.params={gain:{value:0},pixel:{value:new T.Vector2()},shutter:{value:0},exposure:{value:1},
      halo:{value:this.blur.texture},roadColor:{value:null},roadZ:{value:null}}
    const make=film=>new T.ShaderMaterial({uniforms:this.params,defines:film?{FILM:1}:{},
      vertexShader,fragmentShader,depthTest:false,depthWrite:false,
      transparent:!film,blending:film?T.NoBlending:T.AdditiveBlending})
    this.add=make(false);this.grade=make(true)
    this.quad=new T.Mesh(new T.PlaneGeometry(2,2),this.add)
    this.quad.frustumCulled=false;this.scene.add(this.quad)
  }
  resize(quality,w=this.renderer.domElement.width,h=this.renderer.domElement.height){
    this.quality=quality
    const scale=quality===2?.5:.25
    const x=Math.max(64,Math.round(w*scale)),y=Math.max(64,Math.round(h*scale))
    this.mask.setSize(x,y);this.blur.setSize(x,y)
    if(quality===2){
      if(!this.film){
        this.film=new T.WebGLRenderTarget(w,h,{samples:4,depthTexture:new T.DepthTexture(w,h)})
        this.film.texture.colorSpace=T.SRGBColorSpace
        this.params.roadColor.value=this.film.texture
        this.params.roadZ.value=this.film.depthTexture
      }
      this.film.setSize(w,h)
      this.params.pixel.value.set(1/w,1/h)
    }else if(this.film){
      this.film.dispose();this.film=null
      this.params.roadColor.value=this.params.roadZ.value=null
    }
  }
  render(scene,camera,race){
    const r=this.renderer
    const active=this.quality>0&&this.enabled
    const target=active?this.film:null
    r.setRenderTarget(target||null)
    r.render(scene,camera)
    if(!active)return
    const bg=scene.background,mask=camera.layers.mask
    camera.layers.set(3)
    scene.background=this.black
    r.setRenderTarget(this.mask)
    r.render(scene,camera)
    scene.background=bg;camera.layers.mask=mask
    this.blur.render(r,this.mask)
    const p=race.p,night=race.course.night,dark=night||race.course.tunnel(p.s)
    this.params.gain.value=(target?.83:.79)*(dark?.86:.40)
    this.params.exposure.value=dark?1.075:race.course.snow?.97:1.04
    const comfort=race.opt.comfort??race.opt.assist===3
    this.params.shutter.value=comfort?0:clamp((p.fwd-37)*.022+(p.boost||p.superBoost||p.turbo||p.driftBoost?.4:0),0,1)
    this.quad.material=target?this.grade:this.add
    r.setRenderTarget(null)
    r.autoClear=false
    r.render(this.scene,this.camera)
    r.autoClear=true
  }
}
