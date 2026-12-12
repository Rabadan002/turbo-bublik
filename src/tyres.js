// Adapted for Turbo Bublik from thompgt/slipstream (tyre.ts, suspension.ts)
// and BridgeMind/apex-formula (Tyres.ts, CarSim.ts), MIT. See the bundled
// notices. Distances in m, angular inputs in rad, wheel order FL FR RL RR.
import {clamp} from './config.js'

const {abs,atan,sin,sqrt,min,max}=Math
const cache=new WeakMap()

// Lateral fraction of the contact patch's available force. Preserve the
// *descending* branch so backing off rather than adding lock can buy grip.
export function tyreForce(angle,tyre){
  const bx=angle*tyre.stiffness
  return sin(tyre.shape*atan(bx-tyre.curvature*(bx-atan(bx))))
}

// The rack controller needs the inverse of the rising branch only. Solve
// once per compound, not per car or tick. The last entry is the true peak.
const samples=256
function compound(stiffness,shape,curvature){
  const tyre={stiffness,shape,curvature,inverse:new Float64Array(samples+1)}
  const goal=Math.tan(Math.PI/(2*shape))
  let x=goal
  for(let n=0;n<8;n++)
    x-=(x-curvature*(x-atan(x))-goal)/(1-curvature+curvature/(1+x*x))
  const peak=tyre.peak=tyre.inverse[samples]=x/stiffness
  for(let i=1;i<samples;i++){
    let lo=tyre.inverse[i-1],hi=peak
    for(let n=0;n<19;n++){
      const mid=(lo+hi)*.5
      if(tyreForce(mid,tyre)<i/samples)lo=mid
      else hi=mid
    }
    tyre.inverse[i]=(lo+hi)*.5
  }
  return tyre
}
export function slipFor(force,tyre){
  const x=clamp(abs(force),0,1)*samples,i=min(x|0,samples-1),a=tyre.inverse
  return Math.sign(force)*(a[i]+(a[i+1]-a[i])*(x-i))
}

// Each pair of springs contributes k * track²/2 to its anti-roll bar.
// The three numbers in each row are the natural frequency (Hz), the
// share of roll stiffness on the front and load sensitivity of the rubber.
const tuning={
  bmw:[1.98,.535,.061],audi:[1.94,.595,.058],amg:[2.11,.493,.065],
  hatch:[1.89,.645,.056],sport:[2.16,.452,.066],offroad:[1.72,.551,.070],
  gtr:[2.10,.569,.059]
}
export function setup(c){
  let t=cache.get(c)
  if(t)return t
  // Tall expedition vehicles have longer suspension travel and lose more
  // lateral capacity on a single overloaded tyre than a track prototype.
  const [hz,balance,sensitivity]=tuning[c.asset]??[
    clamp(2.65-c.cg*1.14-.000065*(c.mass-1500),1.49,2.25),
    clamp(c.front+.009+.037*c.split,.4,.66),
    clamp(.058+.024*(c.cg-.5)+.000005*(c.mass-1400),.054,.086)
  ]
  const track=c.width*.824,heave=(2*Math.PI*hz)**2
  const spring=c.mass*heave*track*track*.25
  const bar=.33*spring
  const frontK=spring*c.front+bar*clamp((balance*(spring+bar)-spring*c.front)/bar,0,1)
  const total=spring+bar
  const rcF=c.cg*.205,rcR=c.cg*.296
  const arm=c.cg-rcF*c.front-rcR*(1-c.front)
  const rollK=total-c.mass*9.81*arm
  const rollInertia=c.mass*(.19*track*track+arm*arm)
  const rollRate=rollK/rollInertia
  t={
    sensitivity,track,heave,rollK,rollRate,arm,rcF,rcR,balance:frontK/total,
    rollDamping:1.43*sqrt(rollRate),heaveDamping:1.23*sqrt(heave),
    front:compound(8.61+c.split*.45,1.51,.27),
    rear:compound(9.54-.25*c.split,1.43+.164*c.drift,.28),
  }
  cache.set(c,t)
  return t
}

export function springReaction(p,t){
  // Progressive spring near the bump stop, different rebound and bump
  // damping. The same reaction drives the chassis and the contact patches.
  const k=t.heave*(1+27*p.bounce*p.bounce)
  const damper=t.heaveDamping*(p.bounceRate<0?.90:1.1)
  return -k*p.bounce-damper*p.bounceRate
}

export function wheelLoads(p,c,t,speed,bend){
  const mass=c.mass,w=mass*9.81
  // In the wake, a small part of front downforce is lost on a bend.
  const down=w*.19*(speed/76)**2
  const wakeLoss=down*.23*p.wake*clamp(abs(bend)*118,0,1)
  const normal=p.air>0?0:clamp(w+down-wakeLoss+mass*springReaction(p,t),.10*w,1.85*w)
  const front=clamp(normal*c.front-mass*c.cg*p.longAccel/c.wb-wakeLoss*(1-c.front),0,normal)
  const force=mass*p.latAccel
  // Geometric transfer through both roll centres plus the elastic
  // component. Body rotation and damping take time to settle on reversal.
  const elastic=t.rollK*(p.roll+p.rollRate*t.rollDamping/t.rollRate)
  const shiftF=(force*c.front*t.rcF+elastic*t.balance)/t.track
  const shiftR=(force*(1-c.front)*t.rcR+elastic*(1-t.balance))/t.track
  for(let i=0;i<4;i+=2){
    const axle=i===0?front:normal-front
    const raw=axle*.5+(i===0?shiftF:shiftR)
    // Lift never creates extra load on the outside wheel.
    p.load[i]=clamp(raw,0,axle)
    p.load[i+1]=axle-p.load[i]
    p.unloaded[i]=max(0,-raw)
    p.unloaded[i+1]=max(0,raw-axle)
  }
  return normal
}

// Split the axle request between the contact patches. Brake hydraulics
// start closer to 50:50 than a driven axle with a limited slip differential.
// Redistribute only part of the unmet force from the weaker wheel.
export function longitudinal(p,index,demand,utilisation,braking,locked){
  const wheels=p.tireForce,fx=p.fx,res=p.reserve
  const a=wheels[index],b=wheels[index+1],sum=max(1,a+b)
  const bias=braking?.51:.79
  const share=.5+bias*(a/sum-.5)
  const wanted=abs(demand)
  const limit=locked?min(.92,utilisation):min(.975,utilisation)
  let left=min(a*limit,wanted*share),right=min(b*limit,wanted*(1-share))
  const spare=max(0,wanted-left-right)*(braking?.37:.86)
  left=min(a*limit,left+spare)
  right=min(b*limit,right+spare)
  const dir=Math.sign(demand)
  fx[index]=left*dir
  fx[index+1]=right*dir
  // No floor under the friction ellipse. A locked tyre can provide
  // sliding friction but very little lateral guidance.
  const guidance=locked?.51:1
  res[index]=sqrt(max(0,a*a-left*left))*guidance
  res[index+1]=sqrt(max(0,b*b-right*right))*guidance
  return dir*(left+right)
}

export function lateral(p,index,angle,y,tyre,track){
  const v=p.v,spin=p.yaw*track*.5
  const a=max(3.7,abs(v+spin)),b=max(3.7,abs(v-spin))
  const fl=angle*clamp((v+spin)/a,-1,1)-Math.atan2(y,a)
  const fr=angle*clamp((v-spin)/b,-1,1)-Math.atan2(y,b)
  const fy=p.fy,res=p.reserve
  fy[index]=res[index]*tyreForce(fl,tyre)
  fy[index+1]=res[index+1]*tyreForce(fr,tyre)
  return fy[index]+fy[index+1]
}
