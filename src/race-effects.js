import * as T from 'three'
import {box,decal,shape,mesh,plane,glow,ring,softMap} from './mesh.js'
import {clamp,random,symbols,hues} from './config.js'

const colors=hues.map(h=>parseInt(h.slice(1),16))
function icon(type){
  return shape('ringToken'+type,()=>{
    const tex=decal((ctx,w,h)=>{
      ctx.scale(w/200,h/200)
      const color='#'+colors[type].toString(16).padStart(6,'0')
      ctx.lineCap=ctx.lineJoin='round'
      const gradient=ctx.createRadialGradient(100,99,10,100,100,84)
      gradient.addColorStop(0,'#07131ef9');gradient.addColorStop(.79,'#101f34f3')
      gradient.addColorStop(1,color)
      ctx.fillStyle=gradient;ctx.beginPath();ctx.arc(100,100,83,0,Math.PI*2);ctx.fill()
      ctx.shadowBlur=15;ctx.shadowColor=color
      ctx.strokeStyle=color;ctx.lineWidth=7;ctx.stroke()
      ctx.strokeStyle='white';ctx.lineWidth=2;ctx.stroke()
      const symbol=new Path2D(symbols[type])
      ctx.strokeStyle=color;ctx.lineWidth=type===2?27:13;ctx.stroke(symbol)
      ctx.strokeStyle='#fff';ctx.lineWidth=type===2?15:6;ctx.stroke(symbol)
      if(type===6)ctx.fill(symbol)
      ctx.strokeStyle=color;ctx.lineWidth=4
      for(let i=0;i<8;i++){
        const a=i/4*Math.PI
        ctx.beginPath();ctx.arc(100,100,94,a,a+.4);ctx.stroke()
      }
    },384,384)
    const m=new T.MeshBasicMaterial({map:tex,transparent:true,side:T.DoubleSide,depthWrite:false,forceSinglePass:true})
    m.userData.shared=true;return m
  })
}
export class Pickups extends T.Group{
  constructor(race){
    super()
    this.course=race.course
    this.models=[]
    this.wave=ring(1,.023,56)
    for(const entry of race.pickups||[]){
      const token=new T.Group(),c=this.course
      const {type,s,u}=entry
      token.position.copy(c.at(s,u,.065));token.rotation.y=-c.heading(s)
      const badge=mesh(token,plane,icon(type),0,1.34,0,1.9,1.9,1)
      const halo=glow(token,0,1.34,-.07,colors[type],4.7,.58)
      const mat=new T.MeshBasicMaterial({color:colors[type],transparent:true,opacity:.83,depthWrite:false,blending:T.AdditiveBlending})
      const base=mesh(token,this.wave,mat,0,.044,0,1.1,1.1,1,Math.PI*.5+Math.atan(c.slope(s)))
      const ribbon=mesh(token,plane,new T.MeshBasicMaterial({color:colors[type],map:softMap(),transparent:true,blending:T.AdditiveBlending,opacity:.71,depthWrite:false}),0,.043,0,3.8,5.1,1,-Math.PI*.5+Math.atan(c.slope(s)))
      badge.layers.enable(3);base.layers.enable(3)
      this.add(token);this.models.push({entry,token,badge,base,halo,ribbon})
    }
    this.traverse(o=>o.layers.enable(1))
  }
  update(race,time){
    const c=this.course
    let i=0
    for(const o of this.models){
      const current=race.pickups[i++]||o.entry
      const d=c.gap(current.s,race.p.s)
      o.token.visible=!(current.cool>0)&&d>-149&&d<306
      if(!o.token.visible)continue
      const phase=time*3.13+o.entry.s*.73
      o.badge.position.y=o.halo.position.y=1.38+Math.sin(phase)*.14
      o.badge.rotation.y=Math.sin(phase*.64)*.26
      o.halo.material.opacity=.58+Math.cos(phase)*.172
      o.base.scale.setScalar(1.05+Math.cos(phase)*.14)
      o.ribbon.material.opacity=.63+.1*Math.cos(phase)
    }
  }
}

class Mist extends T.Points{
  constructor(capacity){
    const geometry=new T.BufferGeometry()
    const pos=new T.BufferAttribute(new Float32Array(capacity*3),3).setUsage(T.DynamicDrawUsage)
    const tint=new T.BufferAttribute(new Float32Array(capacity*4),4).setUsage(T.DynamicDrawUsage)
    const sizes=new T.BufferAttribute(new Float32Array(capacity),1).setUsage(T.DynamicDrawUsage)
    geometry.setAttribute('position',pos);geometry.setAttribute('tint',tint);geometry.setAttribute('size',sizes)
    const material=new T.ShaderMaterial({
      transparent:true,depthWrite:false,uniforms:{scale:{value:1}},
      vertexShader:`
        uniform float scale;
        attribute vec4 tint;
        attribute float size;
        varying vec4 colorV;
        void main(){
          colorV=tint;
          vec4 mv=modelViewMatrix*vec4(position,1.);
          gl_PointSize=clamp(scale*size/max(.25,-mv.z),1.,601.);
          gl_Position=projectionMatrix*mv;
        }`,
      fragmentShader:`
        varying vec4 colorV;
        void main(){
          vec2 pos=gl_PointCoord*2.-1.;
          float haze=max(0.,1.-dot(pos,pos));
          gl_FragColor=vec4(colorV.rgb,colorV.a*haze*haze*haze);
          #include <colorspace_fragment>
        }`
    })
    super(geometry,material)
    this.frustumCulled=false;this.index=0;this.max=capacity
    this.pos=pos;this.tint=tint;this.sizes=sizes
    this.dots=Array.from({length:capacity},()=>({pos:new T.Vector3(),v:new T.Vector3(),color:new T.Color(),life:0}))
  }
  puff(origin,surface,rand,wet,speed,larger){
    const p=this.dots[this.index++%this.max]
    p.pos.copy(origin);p.pos.y+=.136
    p.v.set((rand()-.5)*3,.72+rand()*1.34,(rand()-.5)*2.8)
    p.life=p.lifetime=(.47+rand()*.32)*(wet?.72:1)
    p.color.set(surface==='grass'?0xbcab7b:surface==='sand'?0xeac88e:surface==='gravel'?0x999687:surface==='snow'?0xe1efff:wet?0xbcddff:0xbdcede)
    p.opacity=(larger?.61:.4)*(wet?.51:1)
    p.scale=(wet?.87:1.04)*(larger?1.27:.92)*clamp(speed/20,.75,1.2)
    if(wet)p.v.y+=clamp(speed/34,0,1.8)*rand()
  }
  step(dt,height){
    this.material.uniforms.scale.value=height
    let i=0
    for(const p of this.dots){
      if((p.life-=dt)<=0)continue
      const t=p.life/p.lifetime
      p.pos.addScaledVector(p.v,dt)
      this.pos.setXYZ(i,p.pos.x,p.pos.y,p.pos.z)
      this.tint.setXYZW(i,p.color.r,p.color.g,p.color.b,t*t*p.opacity)
      this.sizes.setX(i,p.scale*(.76+(1-t)*4.1));i++
    }
    this.pos.needsUpdate=this.tint.needsUpdate=this.sizes.needsUpdate=true
    this.geometry.setDrawRange(0,i)
  }
}
class Sparks extends T.LineSegments{
  constructor(n){
    const g=new T.BufferGeometry()
    const pos=new T.BufferAttribute(new Float32Array(n*6),3).setUsage(T.DynamicDrawUsage)
    g.setAttribute('position',pos)
    const color=new T.BufferAttribute(new Float32Array(n*6),3).setUsage(T.DynamicDrawUsage)
    g.setAttribute('color',color)
    super(g,new T.LineBasicMaterial({vertexColors:true,transparent:true,blending:T.AdditiveBlending,depthWrite:false}))
    this.frustumCulled=false
    this.pos=pos;this.color=color;this.cursor=0
    this.list=Array.from({length:n},()=>({pos:new T.Vector3(),v:new T.Vector3(),life:0}))
  }
  strike(at,ang,v,rng){
    for(let i=0;i<26;i++){
      const spark=this.list[this.cursor++%this.list.length]
      const fwd=v*(.12+.6*rng()),side=(rng()-.5)*7
      spark.pos.copy(at)
      spark.v.set(Math.sin(ang)*fwd+Math.cos(ang)*side,1+rng()*6,-Math.cos(ang)*fwd+Math.sin(ang)*side)
      spark.life=.108+rng()*.307;spark.vel=Math.min(1,Math.abs(v)/12)
    }
  }
  step(dt){
    let i=0
    for(const p of this.list){
      if((p.life-=dt)<=0)continue
      p.v.y-=dt*16
      const b=p.pos.addScaledVector(p.v,dt),f=Math.min(1,p.life*6)*p.vel
      this.pos.setXYZ(i,b.x,b.y,b.z);this.color.setXYZ(i++,f,.72*f,.19*f)
      this.pos.setXYZ(i,b.x-p.v.x*.024,b.y-p.v.y*.024,b.z-p.v.z*.024)
      this.color.setXYZ(i++,.58*f,.149*f,.017*f)
    }
    this.pos.needsUpdate=this.color.needsUpdate=true;this.geometry.setDrawRange(0,i)
  }
}

export class Sliding extends T.Group{
  constructor(){
    super()
    const streak=shape('tyreRubber',()=>decal((ctx,w,h)=>{
      const rand=random(377)
      const gradient=ctx.createLinearGradient(0,0,w,0)
      gradient.addColorStop(0,'#0000');gradient.addColorStop(.08,'#121217')
      gradient.addColorStop(.5,'#26262c');gradient.addColorStop(.92,'#161719')
      gradient.addColorStop(1,'#0000')
      ctx.fillStyle=gradient;ctx.fillRect(0,0,w,h)
      ctx.globalCompositeOperation='destination-out'
      for(let j=0;j<w;j++){
        ctx.fillStyle='rgba(0,0,0,'+(.03+rand()*.32)+')'
        ctx.fillRect(j,0,1,h)
      }
      ctx.fillStyle='#0009'
      for(const x of [.21,.38,.62,.79])ctx.fillRect(x*w,0,w*.041,h)
    },128,32))
    const mat=new T.MeshBasicMaterial({map:streak,transparent:true,depthWrite:false,opacity:.56,polygonOffset:true,polygonOffsetFactor:-1})
    this.skids=new T.InstancedMesh(box,mat,1200)
    this.skids.count=0;this.skids.frustumCulled=false;this.skids.instanceMatrix.setUsage(T.DynamicDrawUsage)
    this.obj=new T.Object3D();this.cursor=0;this.rand=random(512)
    this.mist=new Mist(384);this.sparks=new Sparks(260)
    this.add(this.skids,this.mist,this.sparks)
    this.traces=new Map();this.pi=0
    const wave=ring(1,.025,64)
    this.ripples=Array.from({length:15},()=>{
      const band=mesh(this,wave,new T.MeshBasicMaterial({color:0xff7c3a,transparent:true,depthWrite:false,blending:T.AdditiveBlending}))
      band.visible=false;return band
    })
  }
  set prev(v){
    if(v===null)for(const trace of this.traces.values())trace.last=null
  }
  trace(p,obj,c,dt,player,index){
    const ripple=this.ripples[index]
    if(ripple)ripple.visible=false
    let tr=this.traces.get(obj)
    if(!tr){
      tr={last:null,smoke:0,wall:0,hit:0}
      this.traces.set(obj,tr)
    }
    if(!obj.visible||p.out){tr.last=null;return}
    const speed=Math.hypot(p.v,p.lat)
    const drift=p.drift>.16&&Math.abs(p.slip)>.116
    const surface=p.surface||c.surface(p.s,p.u)
    const loose=surface!=='asphalt'&&surface!=='ice'
    const sliding=drift||p.locked||p.wheelspin>.43
    const wet=c.rain&&!c.tunnel(p.s)
    if(p.pulse>0&&ripple){
      const progress=1-clamp(p.pulse/.7,0,1)
      ripple.position.copy(obj.position);ripple.position.y+=.57
      ripple.rotation.set(-Math.PI*.5+Math.atan(c.slope(p.s)),-c.heading(p.s),0,'YXZ')
      ripple.scale.set(1+progress*13,1+progress*13,3)
      ripple.material.opacity=1-progress;ripple.visible=true
    }
    const rail=p.wall||0
    if(rail>tr.wall&&speed>3){
      const at=c.at(p.s,Math.sign(p.u)*Math.min(c.rail(p.s,p.u),Math.abs(p.u)+.96),.55)
      this.sparks.strike(at,c.heading(p.s),p.fwd,this.rand)
    }else if(p.impact>tr.hit&&p.impact>.18&&speed>5){
      const at=c.at(p.s+(p.dentEnd||0)*2.07,p.u+(p.dentSide||0)*.91,.54)
      this.sparks.strike(at,c.heading(p.s),p.fwd,this.rand)
    }
    tr.wall=rail;tr.hit=p.impact||0
    if(p.air>.047||speed<4||(!sliding&&!loose&&!(wet&&speed>23))){
      tr.last=null;return
    }
    const yaw=c.heading(p.s)+p.heading
    const z=(obj.wheels[2]?.hub.position.z||1.35)
    const x=(obj.wheels[3]?.hub.position.x||.812)
    const corners=[-1,1].map(d=>{
      const along=-z*Math.cos(p.heading)-Math.sin(p.heading)*x*d
      return new T.Vector3(obj.position.x-Math.sin(yaw)*z+Math.cos(yaw)*x*d,c.y(p.s+along)+.025,obj.position.z+Math.cos(yaw)*z+Math.sin(yaw)*x*d)
    })
    if(tr.last&&sliding&&!loose){
      const dist=corners[0].distanceTo(tr.last[0])
      if(dist>.29&&dist<5){
        for(let i=0;i<2;i++){
          const a=corners[i],b=tr.last[i]
          this.obj.position.copy(a).lerp(b,.5);this.obj.lookAt(b)
          this.obj.scale.set(.205,.007,a.distanceTo(b)+.03);this.obj.updateMatrix()
          this.skids.setMatrixAt(this.cursor++%1200,this.obj.matrix)
        }
        this.skids.count=Math.min(this.cursor,1200);this.skids.instanceMatrix.needsUpdate=true
      }
      if(dist>.29)tr.last=corners
    }else tr.last=sliding?corners:null
    tr.smoke-=dt
    if(tr.smoke<=0){
      tr.smoke=player?.032:wet?.068:.091
      for(const pt of corners)this.mist.puff(pt,surface,this.rand,wet,speed,player)
    }
  }
  reset(){
    this.cursor=this.skids.count=0
    this.traces.clear()
    for(const p of this.mist.dots)p.life=0
    for(const p of this.sparks.list)p.life=0
  }
  update(race,cars,anchors,dt,h){
    // Exactly one history per tyre, even if a car appears on both screens.
    for(let i=0;i<cars.length;i++){
      const p=race.grid[i]
      if(anchors.some(a=>Math.abs(race.course.gap(p.s,a))<91))
        this.trace(p,cars[i],race.course,dt,anchors.includes(p.s),i)
      else{
        this.ripples[i].visible=false
        const trace=this.traces.get(cars[i])
        if(trace)trace.last=null
      }
    }
    this.sparks.step(dt);this.mist.step(dt,h)
  }
}

