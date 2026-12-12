import * as T from 'three'
import {Model,asset} from './assets.js'
import {mesh,round,gloss,box,flat,cyl,shadow,bake,glow,PI,decal,plane} from './mesh.js'
import {roadTypes} from './fleet.js'
import {clamp} from './config.js'

const asphalt=gloss(0x15191e,.1,.56),metal=gloss(0xa6b1b8,.79,.27),red=flat(0xff3020),white=flat(0xe4eeff)
const amber=flat(0xff9d14),bar=gloss(0x202431,.3,.44)
let trailer
function container(){
  if(trailer)return trailer.clone()
  const t=new T.Group()
  mesh(t,round(2.48,2.811,13.07,.05,1),gloss(0xdee3e9,.22,.52),0,2.714,0)
  mesh(t,box,bar,0,1.095,0,2.324,.29,12.95)
  mesh(t,box,metal,0,.49,6.42,2.44,.151,.117)
  const map=decal((ctx,w,h)=>{
    ctx.fillStyle='#132d4a';ctx.fillRect(0,0,w,h)
    ctx.fillStyle='#ffcb22';ctx.fillRect(0,h-34,w,34)
    ctx.fillStyle='#e7eefb';ctx.font='italic 170px Russo, Arial';ctx.textAlign='center'
    ctx.fillText('BUBLIK',w*.45,h*.679)
    ctx.fillStyle='#ffcb22';ctx.fillText('»',w*.85,h*.679)
  },1536,330)
  const stripe=new T.MeshStandardMaterial({map})
  for(const d of [-1,1]){
    mesh(t,plane,stripe,d*1.246,2.718,0,12.96,2.766,1,0,d*PI/2)
    mesh(t,box,white,d*1.225,1.25,0,.053,.057,12.96)
    mesh(t,box,bar,.603*d,2.764,6.546,1.17,2.64,.055)
    mesh(t,box,metal,.603*d,2.764,6.582,1.109,2.583,.048)
    for(const dx of [.22,.97])mesh(t,box,asphalt,dx*d,2.72,6.624,.038,2.67,.054)
    mesh(t,box,red,d*.9,.992,6.518,.472,.14,.151)
    for(const z of [2.4,3.682,4.963]){
      mesh(t,cyl,asphalt,d*.971,.52,z,.514,.537,.514,0,0,PI/2)
      mesh(t,cyl,metal,d*1.236,.52,z,.316,.044,.316,0,0,PI/2)
      mesh(t,cyl,bar,d*1.258,.52,z,.151,.032,.151,0,0,PI/2)
    }
    for(let i=0;i<10;i++)mesh(t,box,amber,d*1.25,1.404,-6.02+i*1.34,.04,.056,.12)
  }
  bake(t);t.traverse(o=>{if(o.isMesh){o.castShadow=true;o.geometry.userData.shared=true;o.material.userData.shared=true}})
  trailer=t;return t.clone()
}
export class TrafficCar extends T.Group{
  constructor(kind){
    super()
    this.kind=kind
    const [l,w,h]=roadTypes[kind]
    this.articulated=kind==='freight'||kind==='tanker'
    const truck=this.articulated||kind==='man'
    const vehicle=this.model=new Model(truck?'man':kind)
    this.add(vehicle)
    if(truck)vehicle.scale.set(.868,.93,.91)
    const frontCenter=this.articulated?(-l+5.57)*.5:0
    vehicle.position.z=frontCenter
    if(this.articulated){
      this.joint=new T.Group()
      this.joint.position.z=frontCenter+1.55;this.add(this.joint)
      const tank=kind==='tanker'
      const tail=tank?new Model('tank'):container()
      if(tank){tail.scale.set(1.096,1.096,1);tail.position.y=.044}
      tail.position.z=l*.5-this.joint.position.z-(tank?6.125:6.63)
      this.joint.add(tail);this.trailer=tail
      this.joint.traverse(o=>{if(o.isMesh)o.castShadow=true})
      shadow(this.joint,0,.046,tail.position.z,w*1.34,(tank?12.4:13.21)*1.13,.91)
    }
    shadow(this,0,.038,frontCenter,w*1.39,(truck?5.56:l)*1.21,.88)
    this.indicators=[];this.stops=[];this.fronts=[]
    const parent=this.joint||this,z=l/2-(this.joint?.position.z||0)
    for(const d of [-1,1]){
      const x=w*.365*d
      this.fronts.push(glow(this,x,h,-l*.5-.035,0xfff1de,truck?1.54:1.021,.76))
      this.indicators.push(mesh(parent,box,amber,d*w*.395,h,z+.065,.143,.071,.032))
      this.stops.push(glow(parent,x,truck?.951:h+.077,z+.066,0xff1630,.857,.39))
    }
    // Either an entire vehicle is active, or no part of it is. This also
    // keeps the lamps and trailer in the mirror's layer with their owner.
    this.traverse(o=>o.layers.enable(1))
    if(truck&&asset('man-lod')){
      this.lod=new Model('man-lod')
      this.lod.scale.copy(vehicle.scale);this.lod.position.copy(vehicle.position)
      this.lod.traverse(o=>o.layers.enable(1));this.add(this.lod)
    }
  }
  pose(t,time,c,gap){
    if(this.model.paint)this.model.paint.color.set(t.color)
    if(this.model.tint)this.model.tint.color.set(t.tint||0xffffff)
    if(this.lod){
      this.lod.visible=Math.abs(gap)>75
      this.model.visible=!this.lod.visible
      this.lod.paint.color.set(t.color)
    }
    if(this.joint){
      const offset=8.67*t.way
      this.joint.rotation.y=clamp(c.heading(t.s)-c.heading(t.s-offset)+t.turn,-.34,.34)
      this.joint.rotation.x=t.way*(c.slope(t.s-offset)-c.slope(t.s))
    }
    this.stops.forEach(o=>{o.visible=Math.abs(gap)<169;o.material.opacity=t.braking>0?.96:c.night?.55:.273})
    this.fronts.forEach(o=>{o.visible=Math.abs(gap)<169;o.material.opacity=c.night?.95:.53})
    this.indicators.forEach((v,i)=>v.visible=t.signal===(i?1:-1)&&time%.64<.35)
  }
}
export class TrafficPool{
  constructor(scene){
    this.scene=scene;this.stock=new Map();this.active=new Map()
  }
  recycle(id,obj){
    this.active.delete(id);obj.visible=false
    const list=this.stock.get(obj.kind)||[]
    list.push(obj);this.stock.set(obj.kind,list)
  }
  render(entries,s,course,time,position,back){
    const valid=new Set()
    for(const v of entries){
      const gap=course.gap(v.s,s)
      if(gap>(back?240:440)||gap<(back?-440:-240))continue
      valid.add(v.key)
    }
    for(const [id,obj] of this.active)if(!valid.has(id))this.recycle(id,obj)
    for(const v of entries)if(valid.has(v.key)){
      let obj=this.active.get(v.key)
      if(obj&&obj.kind!==v.type){this.recycle(v.key,obj);obj=null}
      if(!obj){
        const list=this.stock.get(v.type)
        obj=list?.pop()||new TrafficCar(v.type)
        if(!obj.parent)this.scene.add(obj)
        this.active.set(v.key,obj)
      }
      position(obj,course,v)
      obj.pose(v,time,course,course.gap(v.s,s))
      obj.visible=true
    }
  }
}
