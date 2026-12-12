import * as T from 'three'
import {random,clamp} from './config.js'
import {mesh,plane,decal,shape} from './mesh.js'

function puddle(){
  return shape('rain-patch',()=>{
    const texture=decal((ctx,w,h)=>{
      const rand=random(721)
      for(let i=0;i<620;i++){
        const y=rand(),x=.5+(rand()-.5)*.51
        const length=(.03+.77*rand())*Math.pow(1-y,.56)
        ctx.fillStyle='rgba(255,255,255,'+(.03+rand()*.32)*(1-y)+')'
        ctx.fillRect((x-length/2)*w,y*h,length*w,1+rand()*7)
      }
    },128,512)
    texture.userData.shared=true
    return texture
  })
}
// The camera moves through a fixed volume of precipitation. Wrapping occurs
// outside the visible sphere. Streaks include the camera's forward motion.
function makeCloud(c){
  const snow=c.snow,rand=random(4842)
  const count=(snow?[1600,3200,5400]:[2350,4300,7200])[c.quality]
  const coords=[],seed=[]
  for(let i=0;i<count;i++){
    const x=rand()*52,y=rand()*27,z=rand()*52,v=rand()
    coords.push(x,y,z);seed.push(v,0)
    if(!snow){coords.push(x,y,z);seed.push(v,1)}
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(coords,3))
  geo.setAttribute('seed',new T.Float32BufferAttribute(seed,2))
  const material=new T.ShaderMaterial({
    transparent:true,depthWrite:false,blending:T.AdditiveBlending,
    defines:{FLAKES:snow?1:0},
    uniforms:{time:{value:0},gust:{value:new T.Vector3()},light:{value:1}},
    vertexShader:`
      uniform float time;
      uniform float light;
      uniform vec3 gust;
      attribute vec2 seed;
      varying float opacity;
      void main(){
        vec3 size=vec3(52.,27.,52.);
        float speed=.77+.48*seed.x;
        #if FLAKES == 1
          float sway=time*speed+position.x*2.;
          vec3 wind=vec3(1.48*time+.79*sin(sway),-time*2.88*speed,.49*time+.55*cos(sway));
        #else
          vec3 wind=vec3(2.*time,-time*18.*speed,time*.59);
        #endif
        vec3 pt=mod(position-cameraPosition+wind,size)-size*.5;
        float d=length(pt);
        float fade=smoothstep(.72,2.4,d)*(1.-smoothstep(12.,25.,d))*light;
        #if FLAKES == 1
          gl_PointSize=clamp((20.+seed.x*29.)/max(2.,d),1.,12.);
          opacity=(.54+seed.x*.26)*fade;
        #else
          pt+=seed.y*(vec3(-.03,.319*speed,.013)+gust);
          opacity=(.33-.223*seed.y)*fade;
        #endif
        gl_Position=projectionMatrix*viewMatrix*vec4(pt+cameraPosition,1.);
      }`,
    fragmentShader:`
      varying float opacity;
      void main(){
        #if FLAKES == 1
          float alpha=1.-smoothstep(.05,.5,length(gl_PointCoord-.5));
          gl_FragColor=vec4(.91,.967,1.,opacity*alpha);
        #else
          gl_FragColor=vec4(.58,.79,.96,opacity);
        #endif
      }`
  })
  const cloud=snow?new T.Points(geo,material):new T.LineSegments(geo,material)
  cloud.frustumCulled=false
  return cloud
}
export class Rain extends T.Group{
  constructor(c){
    super()
    this.cloud=makeCloud(c)
    this.add(this.cloud)
    const n=c.snow?0:[10,20,30][c.quality]
    this.patches=Array.from({length:n},()=>{
      const mat=new T.MeshBasicMaterial({map:puddle(),transparent:true,blending:T.AdditiveBlending,depthWrite:false,
        polygonOffset:true,polygonOffsetFactor:-2,side:T.DoubleSide})
      return mesh(this,plane,mat)
    })
  }
  update(race,time){
    const c=race.course,p=race.p,a=c.heading(p.s),gust=p.fwd*.0066
    const u=this.cloud.material.uniforms
    u.time.value=time
    u.gust.value.set(Math.sin(a)*gust,0,-Math.cos(a)*gust)
    const covered=+c.tunnel(p.s)*.55+(+c.tunnel(p.s-8)+ +c.tunnel(p.s+8))*.225
    u.light.value=(1-covered)*(c.night?1:.86)
    this.cloud.visible=covered<.99
    if(!this.patches.length)return
    let i=0
    for(let j=-1;j<race.others.length&&i<this.patches.length;j++){
      const t=j<0?p:race.others[j]
      const gap=c.gap(t.s,p.s)
      if(gap>79||gap< -4||t.air>.12||c.tunnel(t.s)||t.out)continue
      const along=t.s-(t.len||4.65)*.5
      const incoming=t.way===-1
      for(const d of [-1,1]){
        const v=this.patches[i++]
        v.visible=true
        v.material.color.set(incoming?0xd4eaff:0xff1622)
        v.material.opacity=(incoming?.63:t.braking?.89:.49)*(c.night?1:.57)
        const l=incoming?6.6:4.7,s=along-l*.5
        v.position.copy(c.at(s,t.u+d*(t.width||1.94)*.347,.053))
        v.rotation.set(-Math.PI/2+c.slope(s),-c.heading(s),0,'YXZ')
        v.scale.set(.93,l,1)
      }
    }
    for(;i<this.patches.length;i++)this.patches[i].visible=false
  }
}
