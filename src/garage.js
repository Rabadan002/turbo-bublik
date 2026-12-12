import * as T from 'three'
import {Reflector} from 'three/addons/objects/Reflector.js'
import {SportsCar} from './coachwork.js'
import {box,gloss,flat,mesh,decal,plane,glow,PI,bake} from './mesh.js'
import {cars,ease,paints} from './config.js'

export function studioMap(){
  const m=decal((ctx,w,h)=>{
    const g=ctx.createLinearGradient(0,0,0,h)
    g.addColorStop(0,'#506480');g.addColorStop(.36,'#9bafc2');g.addColorStop(.5,'#1c344b');g.addColorStop(.7,'#415270');g.addColorStop(1,'#0d151c')
    ctx.fillStyle=g;ctx.fillRect(0,0,w,h)
    for(let i=0;i<7;i++){
      const x=w*i/7
      ctx.fillStyle='#19283c';ctx.fillRect(x,.18*h,247,.35*h)
      ctx.fillStyle='#ffffff';ctx.fillRect(x,.206*h,230,123);ctx.fillRect(x,.426*h,222,21)
      ctx.fillStyle=i%3?'#7efffa':'#ffcc6d';ctx.fillRect(x,.392*h,225,12)
      ctx.fillStyle='#070d15';ctx.fillRect(x,.49*h,280,29)
    }
  },2048,1024)
  m.mapping=T.EquirectangularReflectionMapping
  return m
}
export class Garage{
  constructor(){
    const scene=this.scene=new T.Scene()
    scene.background=new T.Color(0x0b121e)
    scene.environment=studioMap();scene.environmentIntensity=1.6
    scene.fog=new T.FogExp2(0x101c28,.025)
    this.camera=new T.PerspectiveCamera(38.45,16/9,.06,110)
    const ambient=new T.HemisphereLight(0xe4f3ff,0xa9bad9,.86)
    scene.add(ambient)
    for(const [x,y,z,c,p] of [[-3,6,-6,0xfff4e3,2.1],[5,4,0,0xccdeff,2.08],[-3,1,7,0xaccdff,1.29]]){
      const key=new T.DirectionalLight(c,p);key.position.set(x,y,z);scene.add(key)
    }
    const floor=new Reflector(new T.PlaneGeometry(72,72),{color:0x313741,textureWidth:1376,textureHeight:774,clipBias:.0016,multisample:2})
    floor.rotation.x=-PI/2;scene.add(floor)
    const tiles=decal((ctx,w,h)=>{
      ctx.fillStyle='#19232d';ctx.fillRect(0,0,w,h)
      for(let j=0;j<8000;j++){
        ctx.fillStyle=j%2?'#ffffff05':'#0b0c1730'
        ctx.fillRect(Math.random()*w,Math.random()*h,4,3)
      }
      ctx.fillStyle='#0c131e';ctx.fillRect(0,0,3,h);ctx.fillRect(0,0,w,3)
    },512,512)
    tiles.wrapS=tiles.wrapT=T.RepeatWrapping;tiles.repeat.set(28,28)
    mesh(scene,plane,new T.MeshBasicMaterial({map:tiles,transparent:true,opacity:.66,depthWrite:false}),0,.003,0,72,72,1,-PI/2)
    const steel=gloss(0x0d1523,.58,.41),panel=gloss(0x151f2c,.46,.39)
    const white=flat(0xe4fafc),blue=flat(0x55faec),yellow=flat(0xffc442)
    const accent=flat(0x36b8c5)
    const set=new T.Group();scene.add(set)
    for(const d of [0,1,2,3]){
      const wall=new T.Group();wall.rotation.y=d*PI/2
      scene.add(wall)
      for(let i=-9;i<=9;i++){
        const x=i*2.08
        mesh(wall,box,i%2?steel:panel,x,3.8,9,2.066,7.6,.33)
        mesh(wall,box,steel,x,2.291,8.7,.058,4.582,.29)
        mesh(wall,box,accent,x,3.75,8.494,2.052,.057,.034)
        mesh(wall,box,steel,x,1.14,8.61,2.076,2.29,.214)
        mesh(wall,box,blue,x,.274,8.47,2,.028,.052)
        for(let j=0;j<4;j++)mesh(wall,box,steel,x,2.8+j*.115,8.501,1.97,.048,.11)
        if(i%3===0){
          mesh(wall,box,steel,x,3.67,8.12,.594,7.4,.74)
          mesh(wall,box,yellow,x-.22,1.07,7.74,.055,1.61,.081)
          mesh(wall,box,white,x+.24,3.539,7.74,.047,6.6,.09)
          const light=glow(wall,x+.24,3.32,7.655,0x16d9ed,1.26,.58)
          light.scale.y=8.12
        }
      }
      bake(wall)
    }
    // Layered light gantries trace the edges of the service bay. The car
    // selector changes the viewing angle rather than resizing the model.
    for(const z of [-6.91,6.91]){
      for(const d of [-1,1]){
        mesh(set,box,steel,d*4.83,1.46,z,.42,3.12,.45)
        mesh(set,box,steel,d*4.01,3.745,z,.41,2.43,.44,0,0,d*.775)
        mesh(set,box,blue,d*4.622,1.485,z,.064,2.98,.49)
        mesh(set,box,blue,d*3.854,3.737,z,.066,2.2,.49,0,0,d*.775)
        for(let i=0;i<6;i++)mesh(set,box,d===1?accent:yellow,d*4.828,.52+.167*i,z-.24,.211,.072,.047,0,0,d*.37)
        const led=glow(scene,d*4.57,1.52,z,0x2fcfda,1.36,.41)
        led.scale.y=5.1
      }
      mesh(set,box,steel,0,4.671,z,6.741,.33,.46)
      mesh(set,box,blue,0,4.518,z,6.21,.074,.5)
    }
    for(const d of [-1,1]){
      for(let i=-2;i<3;i++){
        const x=i*4
        mesh(set,box,white,x,5.1,d*4,3.62,.038,.82)
        mesh(set,box,panel,x,5.22,d*4,3.89,.1,.97)
        mesh(set,box,steel,x,5.62,d*3,.252,.71,6.94)
      }
      mesh(set,box,blue,d*3.33,.012,0,.046,.01,8.42)
      mesh(set,box,yellow,d*2.86,.012,0,.046,.01,8.42)
      mesh(set,box,accent,d*3.47,.012,0,.021,.01,8.42)
      for(let i=0;i<20;i++)mesh(set,box,steel,d*3.087,.012,-3.67+i*.39,.352,.01,.095,0,d*.61)
    }
    bake(set)
    const rim=new T.PointLight(0x28ebeb,14,8,2)
    rim.position.set(1.41,2.51,3.86);scene.add(rim)
    const fill=new T.PointLight(0x84cdff,13,9,2)
    fill.position.set(-2.87,.42,-3.54);scene.add(fill)
    this.sweep=fill
    this.cars=cars.map((c,i)=>{
      const v=new SportsCar(i,c.color)
      v.visible=false;scene.add(v);return v
    })
    this.current=-1;this.spin=0;this.target=-.774;this.angle=this.target
  }
  show(id,paint,driver=0){
    if(this.current!==id){
      this.cars.forEach((v,i)=>{v.visible=i===id})
      this.current=id;this.angle=this.target-.47;this.shift=1
    }
    this.cars[id].paint.color.set(paints[paint])
    this.cars[id].identify(driver)
  }
  render(renderer,t,dt,spin=0){
    this.target+=spin*dt*1.83
    this.angle=ease(this.angle,this.target,6.55,dt)
    this.shift=ease(this.shift,0,6.73,dt)
    const c=this.camera
    const a=this.angle+Math.sin(t*.376)*.096
    const car=cars[this.current]
    const frame=Math.max(1,car.length/5,car.height/2.09)
    const radius=7.21*frame+.29*this.shift
    c.position.set(radius*Math.sin(a),1.54*frame+Math.cos(.42*t)*.137+.31*this.shift,-radius*Math.cos(a))
    c.lookAt(0,Math.max(.775,car.height*.48),0)
    c.setViewOffset(1600,900,-292,63,1600,900)
    this.sweep.position.x=-3.68+Math.sin(t*.5)*1.1+this.shift*5.25
    renderer.render(this.scene,c)
  }
}
