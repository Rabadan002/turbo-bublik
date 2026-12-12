import * as T from 'three'
import {Interior} from './interior.js'
import {WetRoad,LampBounce} from './wet-road.js'
import {Chase,trackCamera} from './chase.js'
import {RenderState} from './render-state.js'
import {Optics} from './optics.js'
import {Garage} from './garage.js'
import {SportsCar} from './coachwork.js'
import {Highway} from './highway.js'
import {Rain} from './weather.js'
import {TrafficPool} from './traffic.js'
import {Pickups,Sliding} from './race-effects.js'
import {clamp,mix,paints,cars} from './config.js'
import {drivers} from './drivers.js'
import {PI,mesh,plane,shadow} from './mesh.js'

const {sin,cos,abs,min,max,atan}=Math
const smooth=x=>x*x*(3-2*x)
const point=new T.Vector3(),observer=new T.Vector3()

// Match the chassis' support plane to the road at both axles. Yaw must not
// rotate the road slope along with the car during a slide.
function setPosition(o,c,state,height=.022){
  const turn=(state.heading??state.turn??0)+(state.way===-1?PI:0)
  const half=(state.len||4.65)*.29,s=state.s
  const front=c.y(s+half),rear=c.y(s-half)
  const pitch=atan((front-rear)/(half*2))
  const pos=c.at(s,state.u,height+(state.air||0))
  pos.y=max(pos.y,(front+rear)*.5+height)
  o.position.copy(pos)
  o.rotation.set(pitch*cos(turn)+(state.airPitch||0),-c.heading(s)-turn,-pitch*sin(turn),'YXZ')
}
function release(scene){
  if(!scene)return
  const mats=new Set(),geo=new Set()
  scene.traverse(o=>{
    if(o.isInstancedMesh)o.dispose()
    if(o.geometry&&!o.geometry.userData.shared)geo.add(o.geometry)
    if(o.material&&!o.material.userData.shared)mats.add(o.material)
    if(o.shadow)o.shadow.dispose()
  })
  for(const g of geo)g.dispose()
  for(const m of mats)m.dispose()
  scene.clear()
}

class RearMirror{
  constructor(slot){
    const aspect=16/9*.34/.11
    this.cam=new T.PerspectiveCamera(20.8,aspect,.17,209)
    this.cam.layers.set(1)
    this.target=new T.WebGLRenderTarget(880,160)
    this.target.texture.colorSpace=T.SRGBColorSpace
    this.screen=new T.Scene()
    this.screenCamera=new T.OrthographicCamera(-1,1,1,-1,0,1)
    const mat=new T.MeshBasicMaterial({map:this.target.texture,depthWrite:false,depthTest:false,toneMapped:false})
    mesh(this.screen,plane,mat,0,0,-.5,-2,2,1)
    this.frame=document.getElementById(slot?'mirror2':'mirror')
    this.last=-2
  }
  render(view,race,t,enabled,eye=view.views[0]){
    const rect=eye.rect,box=rect.mirror
    if(this.frame)this.frame.hidden=!enabled
    if(!enabled){this.last=-2;return}
    const {p,course:c}=race,{renderer,scene,skyDome}=view,car=eye.car
    // Draw the same road, weather and cars into a smaller mirrored target.
    // Reuse the main shadow map and use the simplified body of each rival.
    const due=!view.balancePair||view.phase===eye.slot
    if(t<this.last||this.last<0||due&&t-this.last>=[.048,.030,.015][view.quality]){
      this.last=t
      const was=car.visible
      const cam=this.cam,a=c.heading(p.s)
      const u=p.u,offset=clamp(p.heading,-.43,.43)*.49
      cam.position.copy(c.at(p.s-.63,u,1.66+(p.air||0)))
      cam.rotation.set(-.055+(c.y(p.s-21)-c.y(p.s))/21,-a-offset+PI,0,'YXZ')
      car.visible=false
      if(skyDome){skyDome.position.copy(cam.position);skyDome.scale.setScalar(.29)}
      for(const obj of view.vehicles)if(obj.visible)obj.level(true)
      renderer.setRenderTarget(this.target)
      renderer.render(scene,cam)
      renderer.setRenderTarget(null)
      if(skyDome){skyDome.position.copy(eye.camera.position);skyDome.scale.setScalar(1)}
      car.visible=was
      for(const obj of view.vehicles)if(obj.visible)obj.level(obj.low)
    }
    renderer.setViewport(box.x,box.y,box.w,box.h)
    renderer.autoClear=false
    renderer.render(this.screen,this.screenCamera)
    renderer.autoClear=true
    renderer.setViewport(rect.x,rect.y,rect.w,rect.h)
  }
}

function stars(){
  const m=new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,
    vertexShader:`varying vec3 dir;void main(){dir=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}`,
    fragmentShader:`
      varying vec3 dir;
      void main(){
        vec3 p=normalize(dir);
        float h=smoothstep(.011,.49,max(0.,p.y));
        vec3 light=mix(vec3(.113,.067,.162),vec3(.039,.099,.23),.5+.5*sin(p.x*7.+p.z*5.));
        vec3 color=mix(light,vec3(.005,.009,.038),h);
        vec3 moon=normalize(vec3(-42.,61.,-39.));
        float a=length(p-moon);
        color+=vec3(.79,.88,1.)*(.085*exp(-a*9.)+smoothstep(-.044,-.042,-a));
        vec2 cellXY=p.xz*356./max(.15,p.y+.14);
        float sparkle=fract(sin(dot(floor(cellXY),vec2(12.9898,78.233)))*43758.54);
        if(sparkle>.997)color+=vec3(.5,.7,1.)*h*max(0.,.33-length(fract(cellXY)-.5));
        gl_FragColor=vec4(color,1.);
        #include <colorspace_fragment>
      }`
  })
  const o=new T.Mesh(new T.SphereGeometry(630,48,30),m)
  o.renderOrder=-10;o.layers.enable(1);return o
}

// Coordinates are bottom-up in the drawing buffer. Round the seam just
// once so a fractional desktop scale can never leave a stripe between eyes.
export function viewRect(width,height,ratio,layout,slot,swap=false){
  const half=swap?1-slot:slot,vertical=layout==='vertical',solo=layout==='solo'
  const split=Math.round((vertical?width:height)/2)
  const left=vertical&&half?split:0
  const bottom=!vertical&&!solo&&!half?split:0
  const w=vertical?(half?width-split:split):width
  const h=vertical||solo?height:half?split:height-split
  const mw=Math.round(w*(solo?.34:vertical?.416:.232)),mh=Math.round(mw/5.5)
  const mx=Math.round((w-mw)/2),my=Math.round(h*(solo?.025:vertical?.029:.045))
  const coord=n=>(n+.001)/ratio
  return {x:coord(left),y:coord(bottom),w:coord(w),h:coord(h),width:w,height:h,
    mirror:{x:coord(left+mx),y:coord(bottom+h-my-mh),w:coord(mw),h:coord(mh),
      top:my/h*100+'%',left:mx/w*100+'%',width:mw/w*100+'%',height:mh/h*100+'%'}}
}

const eyeFor=slot=>({slot,camera:new T.PerspectiveCamera(54,16/9,.121,770),
  mirror:new RearMirror(slot),camMode:0,rect:null})

export class View{
  constructor(canvas,files){
    this.canvas=canvas
    this.renderer=new T.WebGLRenderer({canvas,antialias:true,powerPreference:'high-performance'})
    this.renderer.shadowMap.type=T.PCFSoftShadowMap
    this.renderer.shadowMap.autoUpdate=false
    this.renderer.info.autoReset=false
    this.views=[eyeFor(0),eyeFor(1)]
    this.camera=this.views[0].camera
    this.mirror=this.views[0].mirror
    this.optics=new Optics(this.renderer)
    this.count=document.querySelector('#count')
    this.notice=document.querySelector('#notice')
    this.files=files;this.maps={};this.quality=1
    this.layout='solo';this.resize()
    this.garage=new Garage()
  }
  get camMode(){return this.views[0].camMode}
  set camMode(mode){this.views[0].camMode=mode}
  cycle(slot=0){
    const eye=this.views[slot]
    return eye.camMode=(eye.camMode+1)%4
  }
  toggleMirror(slot=0){
    const opt=this.views[slot].seat.opt
    return opt.mirror=!opt.mirror
  }
  reset(slot=0){
    const eye=this.views[slot]
    eye.follow.reset(eye.seat.p)
    eye.mirror.last=-2
  }
  texture(id){
    if(!this.maps[id])this.maps[id]=new T.TextureLoader().loadAsync(this.files[id]).then(map=>{
      map.colorSpace=T.SRGBColorSpace
      if(id!=='asphalt'&&id!=='trees')map.mapping=T.EquirectangularReflectionMapping
      return map
    })
    return this.maps[id]
  }
  resize(){
    const w=this.canvas.clientWidth||innerWidth,h=this.canvas.clientHeight||innerHeight
    const scale=this.quality===0?.666667:1
    this.cssW=w;this.cssH=h
    this.renderer.setPixelRatio(Math.min(devicePixelRatio,3840*scale/w,2160*scale/h))
    this.renderer.setSize(w,h,false)
    this.resizeViews()
  }
  resizeViews(){
    const count=this.layout==='solo'?1:2
    const canvas=this.canvas,ratio=this.renderer.getPixelRatio()
    const metrics=this.metrics={layout:this.layout,buffer:[canvas.width,canvas.height],
      ui:[Math.round(this.cssW*devicePixelRatio),Math.round(this.cssH*devicePixelRatio)],views:[]}
    for(let i=0;i<count;i++){
      const eye=this.views[i],mirror=eye.mirror
      const rect=eye.rect=viewRect(canvas.width,canvas.height,ratio,this.layout,i,this.swapViews)
      const w=rect.width,h=rect.height
      eye.camera.aspect=w/h;eye.camera.updateProjectionMatrix()
      this.wet?.size(i,w,h)
      if(!i)this.optics.resize(this.quality,w,h)
      const height=(count>1?[76,114,186]:[100,160,240])[this.quality]
      mirror.target.setSize(Math.round(height*5.5),height)
      mirror.last=-2
      const m=rect.mirror
      if(mirror.frame)Object.assign(mirror.frame.style,{top:m.top,left:m.left,width:m.width,height:m.height})
      const wet=this.wet?.buffers[i]?.target,mask=this.optics.mask
      eye.metrics={scene:[w,h],mirror:[mirror.target.width,mirror.target.height],mirrorActive:false,
        wet:wet?[wet.width,wet.height]:null,bloom:this.quality?[mask.width,mask.height]:null,
        shadow:this.sun?.castShadow?this.sun.shadow.mapSize.toArray():null}
      metrics.views.push(eye.metrics)
    }
  }
  restoreViewport(){
    const r=this.renderer
    r.setScissorTest(false)
    r.setScissor(0,0,this.cssW,this.cssH)
    r.setViewport(0,0,this.cssW,this.cssH)
  }
  menu(config,t,dt,spin){
    this.renderer.info.reset()
    this.renderer.shadowMap.enabled=false
    this.garage.show(config.car,config.paint,config.player)
    this.garage.render(this.renderer,t,dt,spin)
  }
  async build(race){
    const c=race.course,night=c.night
    const [sky,asphalt,trees]=await Promise.all([this.texture(c.sky),this.texture('asphalt'),this.texture('trees')])
    this.road?.dispose?.()
    this.wet?.dispose()
    release(this.scene)
    this.quality=race.opt.quality??1
    this.layout=race.players?.length===2?(race.opt.split==='vertical'?'vertical':'horizontal'):'solo'
    this.balancePair=this.layout!=='solo'&&this.quality===1
    this.phase=0
    this.swapViews=!!race.opt.swapViews
    this.replay=false
    const scene=this.scene=new T.Scene()
    scene.background=night?new T.Color(0x171831):sky
    scene.backgroundRotation.y=c.skyRotation??0
    scene.backgroundIntensity=night?.58:c.rain?.69:c.snow?.88:1
    scene.environment=sky
    scene.environmentIntensity=night?1.31:c.rain?1.21:1.45
    scene.environmentRotation.y=scene.backgroundRotation.y
    this.skyDome=night?stars():null
    if(night)scene.add(this.skyDome)
    scene.fog=new T.FogExp2(c.fog,c.snow?.0083:night?.0072:c.rain?.0067:.00496)
    const sun=this.sun=new T.DirectionalLight(c.light,night?1.03:c.rain?1.14:c.snow?1.41:c.sunset?2.54:2.17)
    sun.castShadow=this.quality>0
    Object.assign(sun.shadow.camera,{left:-33,right:33,bottom:-36,top:36,near:1,far:171})
    sun.shadow.mapSize.setScalar(this.quality===2?2048:this.balancePair?1024:1536)
    sun.shadow.normalBias=.026;sun.shadow.bias=-.00015
    this.skyLight=new T.HemisphereLight(night?0x9bb7ff:0xf2f9ff,night?0x9086be:0xc2b6aa,night?.85:1.39)
    const rim=new T.DirectionalLight(night?0x94bbfd:0xedf2ff,night?1.048:.782)
    rim.position.set(1,1,1)
    scene.add(sun,sun.target,this.skyLight,rim)
    this.renderer.shadowMap.enabled=this.quality>0
    this.road=new Highway(c,asphalt,race.opt.mode===3?0:race.opt.mode,trees)
    scene.add(this.road)
    this.wet=c.rain&&this.quality>0&&race.opt.reflections!==false?new WetRoad(this.road.road,this.quality):null
    this.lamps=this.quality>0?new LampBounce(scene):null
    this.vehicles=race.grid.map(r=>{
      const human=r.human||r===race.p
      const o=new SportsCar(r.model,paints[r.paint],r.driver,!human||this.balancePair)
      if(human&&this.balancePair&&!o.tyreShadows.length){
        // A driver keeps contact patches and the detailed body for their
        // own screen, but the other eye can draw the lighter mesh.
        for(const q of o.wheels)o.tyreShadows.push(shadow(o.shade,q.hub.position.x,.021,q.hub.position.z,.586,1.103,.89))
      }
      scene.add(o);return o
    })
    this.car=this.vehicles[0];this.rivals=this.vehicles.slice(1)
    this.skids=new Sliding()
    this.rain=c.rain||c.snow?new Rain(c):null
    if(this.rain){this.rain.traverse(o=>o.layers.enable(1));scene.add(this.rain)}
    this.tokens=new Pickups(race)
    scene.add(this.skids,this.tokens)
    this.pool=new TrafficPool(scene)
    if(night){
      this.neon=new T.PointLight(0xff3999,29,25,1.6)
      this.fill=new T.PointLight(0x0edbff,43,28,1.65)
      scene.add(this.neon,this.fill)
    }
    for(const light of scene.children)if(light.isLight)light.layers.enable(1)
    this.optics.enabled=race.opt.effects!==false
    this.countViews=this.layout==='solo'?1:2
    for(const eye of this.views)Object.assign(eye,{seat:null,subject:null,car:null,follow:null,distant:[]})
    this.resize()
    for(let i=0;i<this.countViews;i++){
      const eye=this.views[i],seat=race.seats?.[i]??race
      eye.distant=[]
      eye.seat=seat;eye.camMode=clamp(Math.trunc(seat.opt.camera||0),0,3)
      eye.car=this.vehicles[seat.p.index]
      eye.follow=new Chase(seat.p);eye.watching=null
      eye.notice=document.getElementById(i?'notice2':'notice')
      eye.hud=document.getElementById(i?'pilot2':'pilot1')
    }
    this.follow=this.views[0].follow
    race.renderState=new RenderState(race)
    this.render(race,0,0,false)
    // A car behind the camera can introduce two different glass passes
    // and a distant paint program later. Compile hidden LODs before the
    // countdown, using the same two target colour spaces as the race.
    if(race.grid.length>1||race.traffic.length||race.pickups.length){
      const r=this.renderer,previous=r.getRenderTarget()
      try{
        r.setRenderTarget(this.optics.enabled&&this.quality===2?this.optics.film:null)
        await r.compileAsync(scene,this.camera)
        if(this.views.slice(0,this.countViews).some(eye=>eye.seat.opt.mirror)){
          r.setRenderTarget(this.mirror.target)
          await r.compileAsync(scene,this.mirror.cam)
        }
      }finally{r.setRenderTarget(previous)}
    }
  }
  positionCamera(eye,race,dt,t,reverse,intro,mode){
    const {p,course:c}=race,cam=eye.camera,s=p.s
    if(eye.watching!==p.driver){
      eye.watching=p.driver;eye.follow.reset(p);eye.mirror.last=-2
    }
    if(mode>=4)return trackCamera(cam,race,mode)
    eye.follow.pose(cam,race,mode,reverse,dt,t)
    if(intro>0){
      const f=clamp(intro,0,1),blend=smooth(clamp((f-.62)/.38,0,1))
      const q=cam.quaternion.clone(),pos=cam.position.clone()
      const a=smooth(f),first=s+max(8,-s+9)
      cam.position.copy(c.at(mix(first,s-9,a),mix(-8.57,p.u,a),2.65+3.33*sin(f*PI)))
      observer.copy(c.at(mix(-8,s+1,a),mix(1.71,p.u,a),.74))
      cam.lookAt(observer)
      cam.quaternion.slerp(q,blend);cam.position.lerp(pos,blend)
      cam.fov=mix(48+14*sin(f*PI),cam.fov,blend)
    }
    cam.updateProjectionMatrix()
  }
  prepare(frame,eyes,anchors,dt,t){
    const c=frame.course
    // A single visibility union places bodies and updates wheel histories
    // once. Each viewport will then cull its road and traffic independently.
    const threshold=[12,19,39][this.quality]
    for(let i=0;i<frame.grid.length;i++){
      const state=frame.grid[i],obj=this.vehicles[i]
      obj.visible=(!state.out&&!state.finished||eyes.some(eye=>eye.car===obj))&&
        anchors.some(s=>abs(c.gap(state.s,s))<436)
      if(!obj.visible)continue
      setPosition(obj,c,state)
      let dist=Infinity
      for(const eye of eyes)dist=min(dist,obj.position.distanceTo(eye.camera.position))
      obj.low=dist>threshold+(obj.low?0:2.2)&&!eyes.some(eye=>eye.car===obj)
      obj.level(obj.low)
      obj.pose(state,t,c.night||c.tunnel(state.s))
    }
    this.skids.update(frame,this.vehicles,anchors,dt,eyes[0].rect.height)
  }
  drawEye(eye,anchors,t,mode){
    const {renderer:r}=this
    const {subject:race,rect,camera,reverse}=eye
    const {p,course:c}=race,s=p.s
    const cockpit=mode===3&&!reverse&&!this.intro
    const showMirror=!this.replay&&eye.seat.opt.mirror&&!reverse&&!this.intro&&!eye.spectator
    if(!this.replay)eye.hud?.classList.toggle('cockpit6',cockpit)
    r.setViewport(rect.x,rect.y,rect.w,rect.h)
    r.setScissor(rect.x,rect.y,rect.w,rect.h)
    r.setScissorTest(this.layout!=='solo')
    if(this.balancePair){
      for(let i=0;i<this.vehicles.length;i++){
        const o=this.vehicles[i]
        if(!o.visible||!o.far)continue
        const threshold=eye.distant[i]?19:21.2
        eye.distant[i]=o!==eye.car&&o.position.distanceToSquared(camera.position)>threshold*threshold
        o.level(eye.distant[i])
        for(let j=0;j<o.tyreShadows.length;j++){
          const v=race.grid[i]
          o.tyreShadows[j].visible=!eye.distant[i]&&(v.air||0)<.068&&!(v.wheelLift?.[j]>.024)
        }
      }
    }
    this.road.update(s,reverse||mode===4,t,anchors)
    this.skyDome?.position.copy(camera.position)
    if(c.night){
      this.neon.position.copy(c.at(s+7,13,4))
      this.fill.position.copy(c.at(s-6,-6,6))
    }
    this.pool.render(race.traffic,s,c,t,setPosition,reverse||mode===4)
    this.tokens.update(race,t)
    this.rain?.update(race,t)
    this.lamps?.update(race)
    const closePair=anchors.length===2&&abs(c.gap(anchors[0],anchors[1]))<17
    // Reuse a near pair's common sun footprint. Separate it immediately
    // once they no longer fit, including a player stationary on the grid.
    const sunS=s+12+(closePair?c.gap(anchors[1],s)*.5:0)
    if(!closePair||eye.slot===0){
      this.sun.target.position.copy(c.at(sunS))
      this.sun.position.copy(this.sun.target.position)
      this.sun.position.x-=42;this.sun.position.y+=c.sunset?32:61;this.sun.position.z-=39
    }
    eye.car.visible=!cockpit
    this.wet?.render(this,race,eye,t,!this.balancePair||this.phase!==eye.slot)
    if(this.quality>0&&(!closePair||eye.slot===0))r.shadowMap.needsUpdate=true
    this.optics.render(this.scene,camera,race)
    if(cockpit){
      this.interior??=new Interior()
      this.interior.render(r,race,camera.aspect,t)
    }
    eye.mirror.render(this,race,t,showMirror,eye)
    eye.metrics.mirrorActive=!!showMirror
    eye.car.visible=true
  }
  render(race,dt,t,reverse=false,intro=0){
    this.intro=intro
    // Alternate small off-screen passes without ever interlacing the
    // driving cameras. Each view is redrawn on every presentation frame.
    this.phase=1-this.phase
    const frame=race.renderState?.sample()??race
    const seats=frame.seats??[frame],eyes=this.views.slice(0,seats.length)
    this.renderer.info.reset()
    const anchors=[]
    for(let i=0;i<eyes.length;i++){
      const eye=eyes[i],seat=seats[i],other=seats[1-i]
      eye.spectator=!!(other&&seat.finished&&!other.finished)
      eye.subject=eye.spectator?other:seat
      eye.reverse=!eye.spectator&&!!(Array.isArray(reverse)?reverse[i]:reverse)
      eye.car=this.vehicles[eye.subject.p.index]
      anchors.push(eye.subject.p.s)
      this.positionCamera(eye,eye.subject,dt,t,eye.reverse,intro,eye.spectator?1:eye.camMode)
    }
    this.prepare(frame,eyes,anchors,dt,t)
    for(const eye of eyes)this.drawEye(eye,anchors,t,eye.spectator?1:eye.camMode)
    this.restoreViewport()
  }
  renderReplay(race,dt,time,gridIndex=0,mode=4){
    const eye=this.views[0],p=race.grid[gridIndex]||race.grid[0]
    const seeking=!this.replay||time<this.replayT||time-this.replayT>.26
    if(!this.replay){
      this.replay=true;this.intro=0;this.layout='solo';this.balancePair=false;this.resizeViews()
    }
    if(seeking){
      this.skids.reset()
      eye.follow.reset(p)
      if(this.wet)this.wet.buffers[0].last=-2
    }
    this.replayT=time
    this.renderer.info.reset()
    const rivals=race.grid.filter(v=>v!==p)
    // No calls to simulate(), controls, events or profile storage here.
    const subject=eye.subject=Object.assign(Object.create(race),{p,driver:cars[p.model],rivals,
      others:[...race.traffic,...rivals]})
    eye.car=this.vehicles[race.grid.indexOf(p)]
    eye.spectator=false;eye.reverse=false
    eye.camMode=mode
    this.positionCamera(eye,subject,dt,time,false,0,mode)
    this.prepare(subject,[eye],[p.s],dt,time)
    this.drawEye(eye,[p.s],time,mode)
    this.restoreViewport()
  }
  labels(race,tags,reverse){
    for(let i=0;i<this.countViews;i++){
      const eye=this.views[i]
      const set=i?eye.hud.querySelector('#tags2').children:tags
      if(eye.spectator){for(const tag of set)tag.hidden=true;continue}
      this.placeLabels(eye,set,eye.reverse)
    }
  }
  placeLabels(eye,tags,reverse){
    const race=eye.subject,wide=this.layout==='horizontal',tall=this.layout==='vertical'
    const split=wide||tall
    const accepted=[],candidates=[]
    const c=race.course,cam=eye.camera
    const count=!this.intro&&this.count?.textContent
    const notice=!this.intro&&eye.notice?.textContent
    for(let i=0;i<tags.length;i++){
      const tag=tags[i],rival=race.rivals[i]
      if(!rival||rival.out||rival.finished){tag.hidden=true;continue}
      const ds=c.gap(rival.s,race.p.s)*(reverse?-1:1)
      if(!this.intro&&(ds< -1.6||ds>98)){tag.hidden=true;continue}
      const car=this.vehicles[rival.index]
      point.copy(car.position)
      point.y+=car.dimensions[1]+.44
      const d=point.distanceTo(cam.position)
      point.project(cam)
      const x=(point.x+1)*50,y=(1-point.y)*50
      if(point.z< -1||point.z>1||x<3||x>97||y<21||y>77){tag.hidden=true;continue}
      const scale=clamp(1.126-d*.011,.62,1.09)*(split?.82:1)
      const name=drivers[rival.driver].name
      const width=(4.43+name.length*.724)*scale*(tall?2:1)
      const h=(wide?9.5:5.1)*scale
      candidates.push({tag,d,x,y,scale,width,h})
    }
    candidates.sort((a,b)=>a.d-b.d)
    for(const item of candidates){
      const {tag,x,y,d,scale,width,h}=item
      if(accepted.length>6||x<width*.51||x>100-width*.51){
        tag.hidden=true;continue
      }
      let top=y
      for(let j=0;j<3;j++){
        const overlap=accepted.find(a=>abs(a.x-x)<(a.width+width)*.5+.33&&top>a.top-a.h-1&&top-h<a.top+1)
        if(!overlap)break
        top=overlap.top-overlap.h-1
      }
      const left=x-width*.5,right=x+width*.5
      const covered=!this.intro&&(
        (top-h<(tall?17:26)&&left<(tall?35:22))||
        (split&&top-h<(wide?21:13)&&right>(wide?80:70))||
        (split&&top-h<(wide?20:12)&&left<70&&right>30)||
        (top-h<(wide?31:23)&&notice&&left<69&&right>31)||
        (top>65&&(left<(tall?25:19)||right>(tall?73:80)))||
        (count&&top-h<48&&top>26&&abs(x-50)<(count.length>1?12:5.52)+width*.5))
      if(covered||y-top>8.3||top<21||accepted.some(a=>abs(a.x-x)<(a.width+width)*.5&&top>a.top-a.h&&top-h<a.top)){tag.hidden=true;continue}
      item.top=top;accepted.push(item)
      tag.hidden=false
      tag.style.left=x.toFixed(2)+'%';tag.style.top=top.toFixed(2)+'%'
      tag.style.transform='translate(-50%,-100%) scale('+scale.toFixed(2)+')'
      tag.style.opacity=clamp((98-d)*.015,.15,1).toFixed(2)
      tag.style.setProperty('--leader',((y-top)*(wide?.28125:.5625)/scale).toFixed(2)+'rem')
    }
  }
}


