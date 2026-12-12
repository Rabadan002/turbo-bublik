// Turbo Kart Rally, camera.js (BridgeMind, MIT) inspired the momentum blend,
// relative boom, separate airborne response and boost lens. Here each
// channel uses the closed form of a critically damped second-order spring.
import {clamp,mix} from './config.js'
const {abs,min,max,sin,cos,atan2,PI}=Math
const wrap=a=>atan2(sin(a),cos(a))
class Spring{
  constructor(value=0){this.reset(value)}
  reset(value){this.x=value;this.v=0}
  step(goal,k,dt){
    const dx=this.x-goal,b=this.v+k*dx,e=Math.exp(-k*dt)
    this.v=(this.v-b*k*dt)*e
    return this.x=goal+(dx+b*dt)*e
  }
  angle(goal,k,dt){return this.step(this.x+wrap(goal-this.x),k,dt)}
}
export class Chase{
  constructor(p){
    for(const k of ['angle','preview','u','slope','height','bank','lens','obstacle','pull'])this[k]=new Spring()
    this.reset(p)
  }
  reset(p){
    this.u.reset(p.u);this.angle.reset(p.heading);this.lens.reset(52)
    for(const k of ['preview','slope','height','bank','obstacle','pull'])this[k].reset(0)
    this.mode=-1
  }
  pose(cam,race,mode,reverse,dt,t){
    const {p,course:c}=race,s=p.s,a=c.heading(s),v=max(0,p.fwd)
    const cockpit=!reverse&&mode===3
    const roof=!reverse&&(mode===2||cockpit),high=!reverse&&mode===1,dir=reverse?-1:1
    const boost=p.boost||p.superBoost>0||p.turbo>0||p.driftBoost>0
    const speed=clamp(v/67,0,1.14),fast=speed*speed
    const delta=min(dt,.1)
    const slip=clamp(p.slip,-.91,.91)
    const sliding=clamp((abs(slip)-.063)*5,0,1)
    const spin=clamp((abs(p.heading)-.62)/.87,0,1)
    // Heading + sideslip is velocity yaw. Keep a little chassis yaw
    // through a drift so the player can see how much lock remains.
    const facing=mix(p.heading*(race.opt.assist?.51:.74)+slip*(.32+.37*sliding),p.heading,spin)
    const look=roof?p.heading:this.angle.angle(facing,14.6-4.1*sliding-3.1*spin,delta)
    const offset=roof?p.u:this.u.step(p.u,26,delta)
    const previewDistance=clamp(9+v*.45,9,38)
    const exit=clamp(wrap(c.heading(s+previewDistance)-a)*.365,-.186,.186)
    const slope=(c.y(s+dir*23)-c.y(s))/23*cos(look)
    const nextMode=reverse?6:mode
    const comfort=race.opt.comfort??race.opt.assist===3
    const userFov=clamp(Number(race.opt.fov)||50.5,40,75)-50.5
    const dynamic=(fast*(roof?3.5:8.6)+(boost?(p.superBoost?9:6):0))*(comfort?.86:1)
    // Both halves preserve the aspect of a metre in the world. The tall
    // view needs a wider vertical lens to keep outside lanes in sight.
    const framing=cam.aspect<1.3?16:cam.aspect>2.6?-5:0
    const lens=clamp((cockpit?64:roof?68:high?55:50.5)+userFov+dynamic+framing,38,86)
    if(this.mode!==nextMode){
      this.mode=nextMode;this.lens.reset(lens);this.slope.reset(slope)
      this.preview.reset(exit);this.obstacle.reset(0)
      this.angle.reset(facing);this.u.reset(p.u)
    }
    const follow=this.pull.step(clamp(p.longAccel/13,-1,1)+(boost?.54:0),10.2,delta)
    // Sweep the actual boom against vehicles between the roof and the lens.
    // Lateral clearance anticipates an approaching trailer before it occludes.
    let risk=0
    if(!roof)for(const other of race.others){
      if(other.out)continue
      const gap=c.gap(s,other.s)*dir-other.len*.5
      if(gap< -1.6||gap>18)continue
      const cross=abs(other.u-p.u+sin(look)*dir*min(8,max(0,gap)))
      const large=other.len>5.2
      const side=clamp((other.width*.5+(large?2.16:.91)-cross)/1.44,0,1)
      risk=max(risk,side*clamp((17-gap)/11,0,1)*(large?1:.175))
    }
    const avoid=roof?0:max(risk*.74,this.obstacle.step(risk,risk>this.obstacle.x?39:8.8,delta))
    const dist=cockpit?.11:roof?-race.driver.length*.214:mix((high?11.27:7.84)+.34*fast+.48*follow,5.48,avoid)
    const lift=this.height.step(p.air,p.air>0?8:15,delta)
    const altitude=roof?race.driver.height*(cockpit?.82:.931)+p.air:
      mix((high?5.18:3.26)-.12*fast,5.94,avoid)+max(p.air*.46,lift*.77)
    const pivot=c.at(s,offset,altitude)
    const eyeS=s-dir*dist*cos(look)
    const rail=c.rail(eyeS,offset)-.59
    const lateral=clamp(offset-dir*dist*sin(look),-rail,rail)-offset
    const impact=clamp(p.impact*.14+p.landing*.064,0,.115)*([0,.66,1.38][race.opt.shake]??.66)*(comfort?.34:1)
    const shake=impact*(cos(t*51)+.38*sin(t*24))
    cam.position.set(pivot.x-dir*sin(a)*dist*cos(look)+cos(a)*lateral,
      pivot.y+c.y(eyeS)-c.y(s)+shake,pivot.z+dir*cos(a)*dist*cos(look)+sin(a)*lateral)
    if(c.tunnel(eyeS)||c.tunnel(s))cam.position.y=min(cam.position.y,c.y(eyeS)+6.35)
    const yaw=roof?look:atan2(-dir*lateral,dist*cos(look))
    const pitch=(cockpit?-.045+.28*p.nose:roof?-.102:mix(high?-.276:-.151,-.535,avoid))+this.slope.step(slope,16,delta)
    const ahead=roof||reverse?0:this.preview.step(exit*(1-spin),10.7,delta)
    const roll=this.bank.step(.32*p.roll+.033*slip*sliding,10.5,delta)
    cam.rotation.set(pitch,-a-ahead-yaw+(reverse?PI:0),roll*(comfort?.48:1)+sin(42*t)*impact*.126,'YXZ')
    cam.fov=this.lens.step(lens,boost?12.1:8.7,delta)
    this.avoid=avoid
    this.eyeS=eyeS
  }
}

// Each roadside shot is stationary for a stretch of road. Its position is
// indexed by the recorded distance, so seeking to a pass gives the same lens.
export function trackCamera(cam,race,mode){
  const {p,course:c}=race,s=p.s
  const above=mode===5
  const sector=Math.floor((s+42)/77)
  const marker=above?s-10:sector*77
  const side=(sector&1)?1:-1
  const u=above?p.u*.43:side*(c.rail(marker,side)-.22)
  const height=c.tunnel(marker)?5.9:above?25:3.26
  cam.position.copy(c.at(marker,u,height))
  const target=c.at(s+(above?7:0),p.u,.7+p.air)
  cam.fov=above?57:clamp(718/cam.position.distanceTo(target),22,58)
  cam.lookAt(target.x,target.y,target.z)
  cam.updateProjectionMatrix()
}
