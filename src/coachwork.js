import * as T from 'three'
import {Model,asset} from './assets.js'
import {glow,shadow,box,plane,softMap,flat,line,mesh,shape,orb,round,gloss,bake,decal} from './mesh.js'
import {cars} from './config.js'
import {drivers} from './drivers.js'
import {Finish,paintFleet} from './finish.js'

const halo=(x,y,z,r)=>Array.from({length:17},(_,j)=>[x+r*Math.cos(j*Math.PI/8),y+r*Math.sin(j*Math.PI/8),z])
const lamps={
 gtr:{front:[[.501,.709,-2.131],[.614,.725,-2.074],[.722,.744,-1.972],[.817,.799,-1.806]],rear:[.654,.907,2.185]},
 bmw:{front:[[.464,.66,-2.253],[.52,.62,-2.204],[.59,.66,-2.175],[.663,.65,-2.125],[.765,.703,-2.063],[.84,.732,-2.016]],rear:[.63,.842,2.273]},
 audi:{front:[[.451,.636,-2.441],[.531,.616,-2.397],[.692,.626,-2.294],[.777,.714,-2.187]],rear:[.62,.853,2.339]},
 amg:{front:[[.581,.666,-2.12],[.67,.689,-2.04],[.778,.703,-1.966],[.863,.736,-1.849]],rear:[.618,.751,2.11]},
 hatch:{front:[[.444,.698,-1.89],[.566,.695,-1.83],[.67,.74,-1.732],[.731,.777,-1.573]],rear:[.626,.849,1.936]},
 sport:{front:[[.427,.58,-1.957],[.53,.61,-1.87],[.651,.63,-1.81],[.692,.647,-1.741]],rear:[.562,.564,2.08]},
 offroad:{front:halo(.565,.921,-1.744,.09),rear:[.666,.999,1.79]}
}
function aero(parent,key){
  const body=new T.Group()
  parent.add(body)
  const carbon=gloss(0x121921,.38,.31),metal=gloss(0x808a9a,.66,.28)
  if(key==='hatch'){
    mesh(body,round(1.41,.054,.285,.025),carbon,0,1.378,1.738,1,1,1,-.102)
    mesh(body,round(1.46,.061,.356,.026),carbon,0,.179,-1.805)
    mesh(body,round(1.436,.154,.338,.064),carbon,0,.246,1.807)
    for(const d of [-1,1]){
      mesh(body,round(.129,.092,1.866),carbon,d*.764,.215,.05)
      mesh(body,round(.186,.104,.235,.047),metal,d*.528,.244,1.887)
      mesh(body,round(.151,.073,.226,.034),carbon,d*.528,.244,1.897)
    }
    for(let i=-2;i<=2;i++)mesh(body,round(.026,.12,.19,.012),carbon,i*.154,.19,1.88)
  }
  if(key==='offroad'){
    for(const d of [-1,1])mesh(body,round(.058,.071,1.91),carbon,d*.614,1.745,.603)
    for(let i=0;i<5;i++)mesh(body,round(1.362,.045,.06),metal,0,1.775,-.342+i*.476)
    mesh(body,round(1.256,.11,.112),carbon,0,1.801,-.388)
    const led=flat(0xfff1d8)
    for(let i=0;i<13;i++)mesh(body,round(.079,.058,.027,.009),led,-.538+i*.0897,1.805,-.445)
  }
  if(key==='sport'){
    for(const d of [-1,1])mesh(body,round(.086,.057,1.865),carbon,d*.894,.111,.134)
    for(const x of [-.46,-.23,0,.23,.46])mesh(body,round(.03,.134,.384,.012),carbon,x,.165,1.986,1,1,1,-.137)
  }
  bake(body)
}

function dome(){
  return new T.ShaderMaterial({
    transparent:true,blending:T.AdditiveBlending,depthWrite:false,
    uniforms:{tint:{value:new T.Color()},phase:{value:0},life:{value:0}},
    vertexShader:`
      varying vec3 pos;
      varying float rim;
      void main(){
        vec4 mv=modelViewMatrix*vec4(position,1.);
        rim=pow(1.-clamp(dot(normalize(normalMatrix*normal),normalize(-mv.xyz)),0.,1.),2.6);
        pos=position;gl_Position=projectionMatrix*mv;
      }`,
    fragmentShader:`
      uniform vec3 tint;
      uniform float phase,life;
      varying float rim;
      varying vec3 pos;
      void main(){
        float wave=pow(.5+.5*cos(17.*pos.y-phase),22.);
        float arc=pow(.5+.5*cos(16.*atan(pos.x,pos.z)+phase*.17),10.);
        gl_FragColor=vec4(tint,life*(.022+rim*.81+wave*(.081+arc*.127))*smoothstep(-.47,-.28,pos.y));
        #include <colorspace_fragment>
      }`
  })
}
const jets=()=>shape('nitrous-jet',()=>{
  const geometry=new T.ConeGeometry(.152,1,10,1,true)
  geometry.translate(0,.5,0);geometry.rotateX(Math.PI*.5);return geometry
})
const cache=new Map()
function plateFor(id){
  return shape('plate-'+id,()=>{
    const map=decal((ctx,w,h)=>{
      ctx.fillStyle='#141b29';ctx.fillRect(0,0,w,h)
      ctx.fillStyle='#ffbc22';ctx.fillRect(7,6,9,h-12)
      ctx.fillStyle='#f0f7ff';ctx.textAlign='center';ctx.textBaseline='middle'
      ctx.font='italic 900 39px Arial';ctx.fillText('Бублик '+(drivers[id]?.number??'GT'),w*.525,h*.56,w*.85)
    },256,64)
    const mat=flat(0xffffff,{map})
    mat.userData.shared=map.userData.shared=true
    return mat
  })
}
function lighting(key,car,side){
  const built=asset(car.keyModel).lighting
  if(built){
    const flip=([x,y,z])=>[side*x,y,z]
    return {points:built.front.map(flip),rear:flip(built.rear)}
  }
  const id=key+side
  if(cache.has(id))return cache.get(id)
  const {front,rear}=lamps[key]
  const onLens=([x,y,z])=>{
    if(key==='offroad')return [side*x,y,z+Math.sign(z)*.006]
    const from=new T.Vector3(x*side,y,z<0?-3:3)
    const ray=new T.Raycaster(from,new T.Vector3(0,0,z<0?1:-1))
    const hit=ray.intersectObjects(car.body.children.filter(o=>o.geometry?.userData.shared),false)[0]
    return [side*x,y,(hit?.point.z??z)+Math.sign(z)*.009]
  }
  const tails=key==='audi'?[[.339,.855,2.403],[.494,.863,2.38],[.628,.864,2.334],[.747,.86,2.267],[.796,.833,2.21],[.711,.802,2.316],[.489,.811,2.391],[.388,.839,2.415]]:
    key==='hatch'?[[.404,.863,1.943],[.524,.85,1.934],[.641,.837,1.919],[.72,.869,1.889]]:
    key==='sport'?[[.439,.568,2.09],[.492,.562,2.092],[.56,.564,2.09],[.633,.56,2.09]]:
    key==='offroad'?halo(.666,.999,1.79,.047):null
  const result={points:front.map(onLens),tail:tails?.map(onLens),rear:onLens(rear)}
  cache.set(id,result);return result
}

export class SportsCar extends Model{
  constructor(id,color,suit=-1,allowLod=false){
    const key=cars[id].asset
    const model=asset(key+'-race')
    super(model?key+'-race':key)
    const spec=model?.lighting
    const fleet=!!model&&!spec
    const [w,h,l]=this.dimensions
    if(fleet){
      this.paint=paintFleet(this.tint)
      for(const mesh of this.body.children)if(mesh.material===this.tint)mesh.material=this.paint
      this.tint.dispose();this.tint=null
    }
    this.paint.color.set(color)
    this.finish=new Finish(this,key,suit)
    if(spec){
      this.finish.uniforms.badge.value.z=spec.badge
      this.finish.uniforms.badge.value.y=0
      this.plate=mesh(this.body,plane,plateFor(suit),0,spec.plate,l*.5+.032,.517,.129)
    }
    this.tails=[];this.fire=[];this.head=[];this.jets=[]
    const led=flat(0xd3f4ff)
    for(const d of [-1,1]){
      const {points,tail,rear}=lighting(key,this,d)
      line(this.body,led,points,.0115,16).layers.enable(3)
      const [x,y,z]=points[1]
      this.head.push(glow(this.body,x,y,z-.068,0xace2ff,.86,.54))
      if(tail){
        this.red??=flat(0xff0020)
        line(this.body,this.red,tail,.015,21).layers.enable(3)
      }
      this.tails.push(glow(this.body,rear[0],rear[1],rear[2]+.057,0xff0522,.852,.3))
      const px=(spec?.outlet??(key==='bmw'?.524:key==='hatch'?.56:.682))*d,py=spec?.portHeight??(key==='offroad'?.269:.218)
      this.fire.push(glow(this.body,px,py,l*.5+.09,0x259cff,1.08,0))
      const jet=mesh(this.body,jets(),flat(0x33b6ff,{transparent:true,opacity:.46,blending:T.AdditiveBlending,depthWrite:false}),px,py,l*.5-.101)
      this.jets.push(jet);jet.layers.enable(3);jet.visible=false
    }
    if(fleet)aero(this.body,key)
    this.near=new T.Group()
    this.near.add(...this.children.slice());this.add(this.near)
    if(allowLod&&asset(key+'-lod')){
      this.far=new Model(key+'-lod')
      this.far.paint.color.copy(this.paint.color)
      this.farFinish=new Finish(this.far,key,suit)
      if(spec)this.farFinish.uniforms.badge.value.z=spec.badge
      this.far.visible=false;this.add(this.far)
    }
    this.shade=new T.Group()
    this.add(this.shade)
    this.underside=shadow(this.shade,0,.022,0,w*1.262,l*1.239,.985)
    this.tyreShadows=[]
    if(!allowLod)for(const q of this.wheels)this.tyreShadows.push(shadow(this.shade,q.hub.position.x,.021,q.hub.position.z,.586,1.103,.89))
    this.aura=mesh(this,orb,dome(),0,h*.38,0,w*.71,h*.94,l*.636)
    this.aura.visible=false
    // A soft light pool under each bumper follows the suspension and
    // stays on the road during a jump. Full-resolution contact shadows.
    const pool=(color,z,w,l)=>{
      const m=flat(color,{map:softMap(),transparent:true,opacity:0,depthWrite:false,blending:T.AdditiveBlending})
      const o=mesh(this.shade,plane,m,0,.036,z,w,l,1,-Math.PI/2)
      o.visible=false;return o
    }
    this.tailPool=pool(0xff1734,l*.5+.52,w*1.77,3.54)
    this.beamPool=pool(0x9edbff,-l*.5-2.6,w*2.52,10.48)
    this.traverse(o=>o.layers.enable(1))
    // Invisible to both gameplay cameras. Prevent front lamps from
    // showing through the boot in the quarter-resolution emitter pass.
    const blocker=mesh(this,box,flat(0,{fog:false}),0,h*.453,0,w*.925,h*.76,l*.85)
    blocker.layers.set(3)
  }
  level(lower){
    if(!this.far)return
    this.near.visible=!lower
    this.far.visible=lower
  }
  identify(id){
    this.finish.uniforms.badge.value.x=id
    if(this.plate)this.plate.material=plateFor(id)
  }
  pose(p,time,dark=false){
    if(this.near.visible){
      super.pose(p,time)
      this.finish.update(p)
      const brake=p.braking>.08
      if(this.red)this.red.color.set(brake?0xff7357:0xff0020)
      for(const light of this.tails)light.material.opacity=brake?1:dark?.61:.289
      for(const light of this.head){
        light.material.opacity=dark?.97:.46
        if(dark)light.scale.set(1.37,1.01,1)
        else light.scale.set(.86,.86,1)
      }
      const boost=p.boost||p.superBoost>0||p.turbo>0||p.driftBoost>0
      for(const flare of this.fire){
        flare.visible=!!boost
        if(boost){
          flare.material.color.set(p.superBoost>0?0xff39c3:p.driftBoost>0?0xff902a:0x259cff)
          flare.material.opacity=.93+Math.sin(58*time)*.162
        }
      }
      for(const jet of this.jets){
        jet.visible=!!boost
        if(boost){
          jet.scale.z=(p.superBoost>0?2.45:1.28)+.23*Math.sin(time*47+jet.position.x)
          jet.material.color.set(p.superBoost>0?0xff55eb:p.driftBoost>0?0xffc845:0x36baff)
        }
      }
    }
    if(this.far){this.far.pose(p,time);this.farFinish.update(p)}
    const air=p.air||0
    const braking=p.braking>.08
    const jet=p.boost||p.superBoost>0||p.turbo>0||p.driftBoost>0
    this.beamPool.visible=dark&&!this.low
    this.beamPool.material.opacity=.39/(1+air*2)
    this.tailPool.visible=!!(dark||braking||jet)&&!this.low
    this.tailPool.material.color.set(jet?(p.driftBoost?0xff901c:p.superBoost?0xff4dd7:0x1284ff):0xff122f)
    this.tailPool.material.opacity=(jet?.82:braking?.52:.19)/(1+air*2)
    this.shade.position.y=-air;this.shade.rotation.x=-(p.airPitch||0)
    this.underside.material.opacity=.97/(1+air*1.8)
    for(let i=0;i<this.tyreShadows.length;i++)this.tyreShadows[i].visible=air<.068&&!(p.wheelLift?.[i]>.024)
    const life=Math.max(p.shield||0,p.immune||0,p.repair||0,p.grippy||0)
    this.aura.visible=life>0
    if(life){
      const params=this.aura.material.uniforms
      params.tint.value.set(p.immune>0?0xbb92ff:p.shield>0?0x359eff:p.repair>0?0x45ff97:0xffd839)
      params.phase.value=time*7.9
      params.life.value=Math.min(1,life*3.1)
    }
  }
}
