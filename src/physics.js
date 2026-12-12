import {clamp,mix,ease} from './config.js'
import {railContact} from './contacts.js'
import {setup,wheelLoads,springReaction,longitudinal,lateral,slipFor} from './tyres.js'

const {abs,sign,sin,cos,atan2,hypot,sqrt,min,max}=Math
const wrap=a=>atan2(sin(a),cos(a))
const g=9.81
const surfaces={asphalt:1,grass:.59,sand:.51,gravel:.68,snow:.63,ice:.50}
const resistance={asphalt:0,grass:1.04,sand:2.67,gravel:1.24,snow:1.12,ice:.04}
const gearForce=[0,1,.81,.62,.49,.42,.356]
const gripAt=(road,s,u)=>road.surface?.(s,u)??'asphalt'
const sideOfRoad=(road,s,u)=>road.rail?.(s,u)??13.36

// Body axes: forward and right. Yaw is positive towards the right.
// s is unwrapped distance along the course; v, lat are body velocities in m/s.
export const fresh=()=>({
  s:0,u:5.975,v:0,lat:0,cross:0,yaw:0,heading:0,steer:0,slip:0,drift:0,nitro:.58,boost:false,
  rpm:960,gear:1,shift:0,roll:0,nose:0,braking:0,distance:0,wall:0,impact:0,
  longAccel:0,latAccel:0,fwd:0,reverse:false,stopTime:0,travel:0,bounce:0,bounceRate:0,
  rearSlip:0,frontSlip:0,gripUse:0,wheelAngle:0,wheelspin:0,locked:false,driftSide:0,
  speed:0,turn:0,handTime:0,link:0,driftDemand:0,oldSteer:0,recovery:0,escape:0,
  load:[0,0,0,0],wheelLift:[0,0,0,0],wheelTurn:[0,0,0,0],tireForce:[0,0,0,0],
  unloaded:[0,0,0,0],fx:[0,0,0,0],fy:[0,0,0,0],reserve:[0,0,0,0],
  surface:'asphalt',rollRate:0,noseRate:0,air:0,airPitch:0,vertical:0,landing:0,
  hit:0,damage:0,dentSide:0,dentEnd:0,shield:0,immune:0,grippy:0,turbo:0,superBoost:0,
  throttle:0,wake:0,driftBoost:0,draft:0,cruiseTime:0,cruise:0
})

// Braking envelope: estimate a safe speed at each sampled radius and work
// back to the current position. This only feeds the driver's pedals.
export function cornerLimit(road,p,c,maxSpeed=70,style=1){
  const mu=road.grip*c.grip*(p.grippy>0?1.17:1)
  const speed=max(0,p.v),scan=clamp(speed*speed*.072+35,85,420)
  const brake=7.6*mu*min(1,c.brakes??1),margin=4+speed*.22
  let limit=maxSpeed*maxSpeed
  for(let d=0;d<scan;d+=d<90?6:11){
    const s=p.s+d,k=road.curve(s)
    if(abs(k)<.00025)continue
    const radius=clamp(1-p.u*k,.62,1.38)/abs(k)
    const surface=gripAt(road,s,0)
    const acc=10.5*mu*style*style*surfaces[surface]
    limit=min(limit,acc*radius+2*brake*max(0,d-margin))
  }
  return sqrt(max(64,limit))
}

function pedals(p,c,road,input,opt,bot,dt){
  let brake=clamp(input.brake||0,0,1),gas=clamp(input.gas||0,0,1)
  const steer=clamp(input.steer||0,-1,1)
  const hand=!!input.hand
  const rack=sign(steer)*abs(steer)**1.29
  const slew=(abs(rack)<.035||p.steer*rack<0?6.6:4.15)*dt
  p.steer+=clamp(rack-p.steer,-slew,slew)
  const speed=hypot(p.v,p.lat)
  if(p.escape&&speed>9){p.escape=0;p.reverse=false;p.recovery=0}
  const guided=bot||opt.assist>=2&&(opt.autoGas||gas>.15)&&!p.reverse
  const err=abs(p.heading),wall=sideOfRoad(road,p.s,p.u)
  const against=abs(p.u)>wall-3.1&&p.heading*sign(p.u)>.53
  // Use real steering lock and a short reverse/forward arc to escape a
  // barrier or an accidental U-turn, without changing position externally.
  if(guided&&(bot||brake<.1)&&!p.escape&&(err>1.36||against||speed<5&&err>.81)){
    if(speed>1.65)return {gas:0,brake:.74,hand:false}
    p.escape=sign(p.heading)
    p.recovery=0
    p.reverse=p.escape*p.u>1.5||err>2.5&&p.escape*p.u>-.5
  }
  if(p.escape){
    // A hit can swing the nose through a half-turn during recovery. Re-evaluate
    // inward steering lock after the swing instead of backing into the rail.
    if(p.heading*p.escape<0&&err<2.87){
      p.escape=sign(p.heading)
      p.reverse=p.escape*p.u>1.5
      p.recovery=0
    }
    p.recovery+=dt
    if(err<.29||!bot&&(brake>.1||!opt.autoGas&&gas<=.15)){
      p.recovery=0;p.escape=0;p.reverse=false
    }else{
      const side=p.escape*p.u
      if(p.recovery>.75&&(speed<.6||abs(p.u)>wall-2.95)){
        if(side<=-wall+2.95)p.reverse=false
        else if(side>=wall-2.95)p.reverse=true
        else if(speed<.6)p.reverse=!p.reverse
        p.recovery=0
      }
      const wrongWay=p.reverse?p.v>.25:p.v<-.25
      return {gas:wrongWay||speed>6.1?0:.85,brake:wrongWay||speed>7.1?.77:0,hand:false}
    }
  }
  // The child profile always keeps enough braking distance, even when R2 is
  // held. Other profiles only moderate the optional automatic throttle.
  const child=opt.assist===3
  if(!bot&&!p.reverse&&(opt.autoGas||child&&gas>.05)){
    p.cruiseTime-=dt
    if(p.cruiseTime<=0){
      p.cruiseTime=.09
      const straight=child?52+gas*9:58
      p.cruise=cornerLimit(road,p,c,input.boost||p.superBoost||p.turbo?80:straight,child?.92-.065*abs(p.steer):.98)
    }
    const dv=p.cruise-speed
    if(brake>.03)gas=0
    else if(opt.autoGas)gas=max(gas,clamp(dv*.36+.28,0,.98))
    if(child)gas=min(gas,clamp(dv*.36+.28,0,1))
    if(dv<-.3&&gas<.75)brake=max(brake,clamp(-dv*.34,0,.98))
  }
  if(!bot&&input.brake>.65&&gas<.03&&speed<.68&&!hand)p.stopTime+=dt
  else if(!p.reverse)p.stopTime=0
  if(p.stopTime>.525)p.reverse=true
  // Releasing the reverse pedal in the child profile is enough to return
  // to auto throttle. First use the existing brake while rolling backwards.
  if(!bot&&child&&opt.autoGas&&p.reverse&&!p.escape&&brake<.03&&!hand)gas=1
  if(p.reverse&&(bot||gas>.1&&p.v>-.7)){p.reverse=false;p.stopTime=0}
  if(p.reverse)[gas,brake]=[brake,gas]
  return {gas,brake,hand}
}

function powertrain(p,c,control,input,automatic,dt){
  const {gas,brake,hand}=control,speed=abs(p.v)*3.6
  p.shift=max(0,p.shift-dt)
  if(automatic&&!p.shift){
    if(p.gear<c.gears.length-1&&speed>c.gears[p.gear]*.966){p.gear++;p.shift=.123}
    else if(p.gear>1&&speed<c.gears[p.gear-1]*.769){p.gear--;p.shift=.085}
  }
  if(p.reverse)p.gear=1
  const ratio=speed/c.gears[p.gear]
  const rpm=clamp(800+ratio*6510+gas*283+p.wheelspin*2071,875,7870)
  p.rpm=ease(p.rpm,rpm,p.shift?24:11,dt)
  const band=.81+.18*sin(clamp((p.rpm-1360)/6170,0,1)*Math.PI)
  let prop=min(c.accel*c.mass*gearForce[p.gear]*band,c.power/max(abs(p.v),4))
  prop*=gas*(p.shift?.26:1)*(p.reverse?-.49:1)*(1-.105*p.damage)
  // Rev limiter and the high-speed torque fall-off act on force, never velocity.
  prop*=p.reverse?clamp((8.5+p.v)*1.5,0,1):clamp(min((1-ratio)*21,(c.max+2-speed)/6),0,1)
  const hold=input.boost&&brake<.08&&p.v>4&&!hand&&!p.reverse
  p.boost=!!(hold&&p.nitro>(p.boost?0:.092))
  if(p.boost)p.nitro=max(0,p.nitro-.208*dt)
  return prop
}

// Each tyre has its own vertical load, road material and contact state.
// The two axles use limited slip torque distribution and combined-slip ellipses.
function suspension(p,c,road,speed,dt,t,k){
  const w=c.mass*g,half=t.track*.5
  const normal=wheelLoads(p,c,t,speed,k)
  const mu=1.44*c.grip*road.grip*(p.grippy>0?1.23:1)
  const sh=sin(p.heading),ch=cos(p.heading)
  let rolling=0
  p.surface=gripAt(road,p.s,p.u)
  for(let i=0;i<4;i++){
    const isFront=i<2,d=i%2?1:-1
    const offset=isFront?1-c.front:-c.front
    const load=p.load[i]
    const s=p.s+c.wb*offset*ch-half*d*sh
    const u=p.u+c.wb*offset*sh+half*d*ch
    const surface=gripAt(road,s,u)
    const sensitivity=max(.25,1-t.sensitivity*(load/(w*.25)-1))
    p.tireForce[i]=load*mu*surfaces[surface]*sensitivity
    p.wheelLift[i]=ease(p.wheelLift[i],p.air?0:min(p.unloaded[i]/w*.7,.147),21,dt)
    rolling+=resistance[surface]*load/max(1,normal)
  }
  return rolling
}

function steer(p,c,road,input,control,opt,bot,frontCap,rearFy,dt,t){
  const {gas,hand}=control
  const v=max(0,p.v),speed=max(3.2,v)
  const direct=.545/(1+.066*abs(p.v)+.00188*p.v*p.v)
  const aid=bot?3:opt.assist
  if(p.escape)return {delta:p.escape*(p.reverse?.54:-.54),goal:-p.escape*.95}
  if(!aid||p.reverse)return {delta:p.steer*direct,goal:v*Math.tan(p.steer*direct)/c.wb}
  const scan=clamp(speed*.136,1.1,11)
  const bend=road.curve(p.s+scan)
  const rail=sideOfRoad(road,p.s,p.u)
  const ahead=clamp(1-bend*p.u,.62,1.38)
  const bendAccel=bend*v*v/ahead
  const rawCross=p.steer*min(v*.65,aid===3?7.34:10.2)
  let cruise=bot?clamp((input.targetU-p.u)*1.66,-9.6,9.6):rawCross
  if(aid===2&&abs(p.u)>rail-3.5&&abs(p.steer)<.12){
    cruise-=sign(p.u)*clamp((abs(p.u)-rail+3.5)*1.9,0,4)
  }
  if(aid===3){
    cruise=clamp(cruise,clamp((-rail+2.35-p.u)*2.1,-12,7),clamp((rail-2.35-p.u)*2.1,-7,12))
    if(!bot){
      // A child can keep the stick over. Leave room to shed the current
      // sideways momentum before the wheels reach the painted edge.
      const projected=p.u+clamp(p.cross,-12,12)*.28
      const aheadRail=sideOfRoad(road,p.s+speed*.84,p.u)
      const space=min(rail,aheadRail)-4.28-abs(projected)
      const cap=sign(space)*sqrt(8.5*road.grip*abs(space))
      cruise=projected<0?max(cruise,-cap):min(cruise,cap)
    }
  }
  const accel=bendAccel+clamp((cruise-p.cross)*(bot?3.7:aid===3?3.5:2.84),-19,19)
  const limit=13.3*road.grip*c.grip*surfaces[p.surface]*(p.grippy>0?1.2:1)
  const target=clamp(accel,-limit,limit)
  const rate=target/speed
  const turn=bot?clamp(accel/7,-1,1):p.steer
  // Holding a slide adjusts the requested countersteer. Rear tyre breakaway
  // still requires a real lateral or longitudinal load on the contact patch.
  const flick=p.steer*p.oldSteer<0&&abs(p.steer-p.oldSteer)>.66&&abs(p.latAccel)>5.8
  p.oldSteer=ease(p.oldSteer,p.steer,3.8,dt)
  const powerSlide=!bot&&aid<3&&c.split<.4&&gas>.88&&abs(turn)>.78&&abs(p.latAccel)>5.7
  if(v>9&&((hand&&abs(turn)>.11)||flick||powerSlide)){
    p.link=hand?.74:.31
    p.driftSide=sign(turn||p.yaw)
  }
  p.link=max(0,p.link-dt)
  // Progressive release: a light counter-steer reduces target slip, while
  // throttle can sustain the drift. No impulse is applied to yaw or speed.
  const release=clamp(p.link/.28,0,1)
  const demand=p.link>0&&v>8?p.driftSide*c.drift*(hand?.223+.15*gas:(.081+.209*gas)*release)*clamp(.40+.65*p.driftSide*turn,.06,1):0
  p.driftDemand=ease(p.driftDemand,demand,hand?7.4:4.65+clamp(-p.driftSide*turn,0,1)*.84,dt)
  const desiredSlip=clamp(target/(13.8*road.grip*c.grip),-.94,.94)
  const steady=slipFor(desiredSlip,t.rear)-rate*c.wb*c.front/speed
  const beta=clamp(steady+p.driftDemand,-.416,.416)
  const goal=rate+clamp((beta+p.slip)*3.55,-1.64,1.64)
  const lf=c.wb*(1-c.front),lr=c.wb*c.front
  const inertia=c.mass*c.wb*c.wb*.243
  // Simple inverse front tyre model with yaw-rate feedback. The only output
  // applied to the vehicle is a limited steering angle at the rack.
  const fy=(lr*rearFy+inertia*clamp((goal-p.yaw)*12,-11,11))/lf
  const align=atan2(p.lat+p.yaw*lf,speed)
  const slip=slipFor(clamp(fy/max(1,frontCap),-.996,.996),t.front)
  const steerAngle=clamp(align+slip,-.55,.55)
  const low=clamp((v-3)/3,0,1)
  let delta=mix(clamp(rate*c.wb/speed,-.52,.52),steerAngle,low)
  if(aid===1)delta=mix(p.steer*direct,delta,clamp((hand?.71:.43)+abs(p.slip)*1.62,0,.957))
  return {delta,goal}
}

function vertical(p,c,road,ds,oldSlope,dt,t){
  const ground=road.slope(p.s)
  const forward=ds/dt
  const bend=(ground-oldSlope)*forward/dt
  const gravity=g*(1+.19*(p.v/76)**2)
  p.landing=max(0,p.landing-dt*3)
  if(p.air>0||bend< -gravity){
    if(!p.air)p.vertical=oldSlope*forward
    const dh=(p.vertical-forward*(ground+oldSlope)*.5)*dt-.5*gravity*dt*dt
    p.air+=dh
    p.vertical-=gravity*dt
    p.airPitch=ease(p.airPitch,clamp(atan2(p.vertical,max(6,abs(forward)))-ground,-.27,.26),13,dt)
    if(p.air<=0){
      const closing=clamp(forward*ground-p.vertical,0,12)
      p.air=0;p.landing=min(1,closing*.17)
      p.bounceRate-=min(2.1,closing*.44)
    }
  }else p.airPitch=ease(p.airPitch,0,15,dt)
  // Damp sprung mass in heave, pitch and roll. The resulting heave velocity
  // changes normal force and grip at the next tyre integration step.
  p.bounceRate+=(springReaction(p,t)-(p.air?0:clamp(bend,-11,21)*.71))*dt
  p.bounce=clamp(p.bounce+p.bounceRate*dt,-.075,.064)
  const roll=clamp(p.latAccel*c.mass*t.arm/t.rollK,-.136,.136)
  const nose=clamp(p.longAccel*c.cg*.0066,-.095,.071)
  p.rollRate+=((roll-p.roll)*t.rollRate-t.rollDamping*p.rollRate)*dt
  p.noseRate+=((nose-p.nose)*157-16.8*p.noseRate)*dt
  p.roll+=p.rollRate*dt;p.nose+=p.noseRate*dt
}

// Integrate at fixed 1/120 s. Contacts may change v, lat and yaw afterwards.
export function drive(p,c,road,input,opt,dt){
  const bot=Number.isFinite(input.targetU)
  const control=pedals(p,c,road,input,opt,bot,dt)
  const {gas,brake,hand}=control
  p.throttle=gas
  p.wake=ease(p.wake,clamp(p.draft||0,0,1),p.draft>p.wake?5.8:3.3,dt)
  const tcs=bot||opt.tcs,absOn=bot||opt.abs,esc=bot||opt.esc
  const m=c.mass,wb=c.wb,lf=wb*(1-c.front),lr=wb*c.front
  const v=p.v,lat=p.lat,yaw=p.yaw,velocity=hypot(v,lat)
  p.wall=max(0,p.wall-dt);p.impact=max(0,p.impact-dt);p.hit=max(0,p.hit-dt)
  p.handTime=hand?p.handTime+dt:0
  const t=setup(c),k=road.curve(p.s)
  const extraDrag=suspension(p,c,road,velocity,dt,t,k)
  const prop=powertrain(p,c,control,input,bot||!opt.manual,dt)
  const forward=sign(v||prop||1)
  const w=m*g
  const muF=p.tireForce[0]+p.tireForce[1],muR=p.tireForce[2]+p.tireForce[3]
  const actualFront=prop*c.split,actualRear=prop*(1-c.split)
  const braking=brake*w*1.41*(c.brakes??1)
  const feel=clamp(abs(v)/3,0,1)
  const handPull=hand?mix(.84,.51,clamp((p.handTime-.24)*2.1,0,1)):.0
  const demandF=actualFront-forward*braking*.647
  const demandR=actualRear*(1-handPull)-forward*(braking*.353+handPull*w*.86)
  const frontRatio=abs(demandF)/max(1,muF),rearRatio=abs(demandR)/max(1,muR)
  const slide=hand||p.link>0&&abs(p.driftDemand)>.14
  const turn=clamp(max(abs(p.latAccel)/10,abs(p.steer)*.92,abs(p.slip)*6),0,1)
  const cap=brake>0?(absOn?.969-.25*turn:1):tcs?.98-.32*turn:1
  const capR=hand?.94:brake>0?(absOn?.95-.32*turn:1):tcs&&!slide?.982-.43*turn:1
  const spinF=gas>0?clamp(frontRatio-1,0,1)*(tcs?.17:1):0
  const spinR=gas>0&&!hand?clamp(rearRatio-1,0,1)*(tcs&&!slide?.17:1):0
  p.wheelspin=ease(p.wheelspin,max(spinF,spinR),8,dt)
  const lockedF=!absOn&&brake>.32&&frontRatio>=1
  const lockedR=hand||!absOn&&brake>.32&&rearRatio>=1
  p.locked=(lockedF||lockedR)&&velocity>3
  const fxF=longitudinal(p,0,demandF,cap,brake>0,lockedF)
  const fxR=longitudinal(p,2,demandR,capR,brake>0||hand,lockedR)
  for(let i=0;i<4;i++){
    const front=i<2,d=i%2?1:-1
    const path=(v-d*yaw*c.width*.412)*dt
    p.wheelTurn[i]+=(front?lockedF:lockedR)?0:path*(1+(front?spinF:spinR)*1.95)
  }
  const scale=max(abs(v),3.7)
  p.rearSlip=-atan2(lat-lr*yaw,scale)
  const fyR=lateral(p,2,0,lat-lr*yaw,t.rear,t.track)
  const fc=p.reserve[0]+p.reserve[1]
  const {delta,goal}=steer(p,c,road,input,control,opt,bot,fc,fyR,dt,t)
  const rackLimit=(bot||opt.assist>0?3.7:2.61)*dt
  p.wheelAngle+=clamp(delta-p.wheelAngle,-rackLimit,rackLimit)
  const angle=p.wheelAngle,sd=sin(angle),cd=cos(angle)
  p.frontSlip=angle*clamp(v/scale,-1,1)-atan2(lat+lf*yaw,scale)
  const fyF=lateral(p,0,angle,lat+lf*yaw,t.front,t.track)
  const frontY=fyF*cd+fxF*sd
  p.gripUse=clamp(max(hypot(fxF,fyF)/max(1,muF),hypot(fxR,fyR)/max(1,muR)),0,1)
  const steeringMoment=lf*frontY-lr*fyR
  // Under uneven grip, asymmetric braking also contributes a yaw moment.
  const splitMoment=brake*t.track*.5*((p.fx[0]-p.fx[1])*cd+p.fx[2]-p.fx[3])
  const inertia=m*wb*wb*.243
  const stabilize=esc&&(bot||opt.assist>0||abs(p.slip)>.066)&&!p.air
  const escMoment=stabilize?clamp((goal-yaw)*3.25*inertia,-2.21*m,2.21*m)*feel:0
  const rpmDrag=(.295+.885*p.rpm/7800)*(1-gas)
  const frontal=c.brakes==null?.374+.0012*(m-1600)/10:
    c.width*c.height*clamp(.133+.027*(c.height-1.42),.121,.181)
  const aero=frontal*v*abs(v)*(1-p.wake*.52)
  const drag=aero+forward*m*(p.air?0:.126+rpmDrag+extraDrag+abs(escMoment)/m*.17)*clamp(velocity/.94,0,1)
  const slope=road.slope(p.s)
  const push=p.superBoost>0?11.2:p.turbo>0?6.85:p.boost?7.46:p.driftBoost>0?4.65*min(1,p.driftBoost*4):0
  const thrust=brake<.15&&!p.reverse&&!p.air?push*clamp((c.max+(p.superBoost>0?45:26)-v*3.6)/13,0,1):0
  const ax=(fxF*cd-fyF*sd*feel+fxR-drag)/m-(p.air?0:g*slope*cos(p.heading))+thrust
  const ay=(frontY+fyR)/m+(p.air?0:g*slope*sin(p.heading))
  const kinematic=v*Math.tan(angle)/wb
  const low=p.air?1:clamp((velocity-2.85)/4.3,0,1)
  p.yaw=clamp(mix(kinematic,yaw+(steeringMoment+splitMoment+escMoment)/inertia*dt,low),-4.45,4.45)
  const a=p.yaw*dt,dx=v+ax*dt,dy=lat+ay*dt
  // Rotate momentum into the new body frame without reducing its magnitude.
  let next=dx*cos(a)+dy*sin(a),nextY=mix(kinematic*lr,dy*cos(a)-dx*sin(a),low)
  if(abs(v)<2.1&&sign(next)!==sign(v)&&(brake>.02||hand))next=0
  if(velocity<.15&&gas<.01&&abs(slope)<.09){next=0;nextY=0}
  const tangent=p.heading+a*.5
  const along=next*cos(tangent)-nextY*sin(tangent)
  const cross=next*sin(tangent)+nextY*cos(tangent)
  const ds=along*dt/clamp(1-k*p.u,.62,1.38)
  const old=p.s
  p.s+=ds;p.u+=cross*dt
  p.heading=wrap(p.heading+a-(road.heading(p.s)-road.heading(old)))
  p.v=next;p.lat=nextY;p.fwd=along;p.cross=cross
  p.distance+=p.v*dt;p.travel+=velocity*dt
  p.slip=atan2(p.lat,max(2,abs(p.v)))
  const drifting=abs(p.slip)>.116&&velocity>9&&p.v>0&&abs(p.rearSlip)>.109&&!p.air
  p.drift=ease(p.drift,drifting?1:0,drifting?13:5.5,dt)
  p.braking=max(brake,hand?.78:0)
  p.longAccel=ease(p.longAccel,ax,9,dt)
  p.latAccel=ease(p.latAccel,ay,10.4,dt)
  vertical(p,c,road,ds,slope,dt,t)
  if(!road.loop&&p.s< -42){p.s=-42;p.v=p.lat=p.yaw=p.fwd=p.cross=0}
  const hit=railContact(p,c,road,opt)
  p.speed=p.fwd;p.turn=p.heading
  return hit
}
