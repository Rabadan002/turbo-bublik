// node tests/v6/sim-tyres.mjs [path to a read-only 5.0 checkout]
// Re-run precisely the same inputs against both versions. All times are
// simulation times. None of these tests needs WebGL or storage access.
import assert from 'node:assert/strict'
import {existsSync,mkdirSync,writeFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {resolve} from 'node:path'
import {setup,tyreForce,slipFor,wheelLoads} from '../../src/tyres.js'

const dt=1/120
const {abs,max,min,hypot}=Math
const flat={loop:true,heading:()=>0,curve:()=>0,slope:()=>0,rail:()=>1e5,gap:(a,b)=>a-b,grip:1}
const degrees=180/Math.PI
const round=x=>+x.toFixed(5)
const near=(x,y,tol=1e-6)=>assert(abs(x-y)<=tol,x+' != '+y)
const sum=arr=>arr.reduce((a,b)=>a+b,0)
const bands=[
  // 0–100 s, 0–200 s, 100–0 m, peak lateral g, grip recovery s.
  [3.61,10.63,28.16,1.42,.97],
  [3.35,10.03,28.95,1.57,.93],
  [3.60,10.39,27.19,1.48,.98],
  [4.15,11.31,30.74,1.56,.97],
  [3.32, 9.65,26.38,1.47,1.00],
  [3.87,11.81,31.25,1.36,.98],
  [3.21, 9.21,28.20,1.52,.99]
]
async function measurements(root,current){
  const load=file=>import(pathToFileURL(resolve(root,'src/'+file+'.js')).href)
  const {cars,profiles,Course}=await load('config')
  const {drive,fresh}=await load('physics')
  const {contacts}=await load('contacts')
  const carsTested=[]
  const car=(id,props={})=>({...fresh(),driver:id,model:id,u:0,mass:cars[id].mass,
    len:cars[id].length,width:cars[id].width,...props})
  let maxUse=0,maxSlipError=0
  function run(p,input,opt=3,road=flat){
    const airborne=p.air>0
    drive(p,cars[p.model],road,input,profiles[opt],dt)
    if(current)for(let i=0;i<4;i++){
      const applied=hypot(p.fx[i],p.fy[i])
      assert(p.load[i]>=0&&applied<=p.tireForce[i]+1e-7)
      maxUse=max(maxUse,applied/max(1,p.tireForce[i]))
      if(airborne){assert.equal(p.load[i],0);assert.equal(applied,0)}
    }
    return p
  }
  for(const [id,m] of cars.entries()){
    const result={model:m.name}
    let p=car(id)
    for(let i=1;i<=30*120;i++){
      run(p,{gas:1})
      if(p.v*3.6>=100&&!result.to100)result.to100=i*dt
      if(p.v*3.6>=200){result.to200=i*dt;break}
    }
    function stop(road){
      const p=car(id,{v:100/3.6,gear:2})
      for(let i=0;i<1200;i++){
        run(p,{brake:1},3,road)
        if(p.v<.1)return p.s
      }
      assert.fail('Failed to stop '+m.name)
    }
    result.stop=stop(flat)
    result.wetStop=stop({...flat,grip:.86})
    result.iceStop=stop({...flat,grip:.84,surface:()=>'ice'})
    assert(result.stop<result.wetStop&&result.wetStop<result.iceStop)

    p=car(id,{v:32,gear:3})
    let g=0
    for(let i=1;i<=216;i++){
      run(p,{gas:.33,steer:1})
      if(g<abs(p.latAccel)/9.81){
        g=abs(p.latAccel)/9.81
        result.radiusAtPeak=hypot(p.v,p.lat)/abs(p.yaw)
      }
    }
    result.peakG=g
    // Same 500 ms turn-in, ABS, no steering or stability assist. A little
    // brake should help rotation, flooring it should cost some of that gain.
    for(const [name,brake] of [['coast',0],['trail',.45],['full',1]]){
      p=car(id,{v:32,gear:3})
      for(let i=0;i<60;i++)run(p,{steer:.71,brake})
      result[name+'Yaw']=p.yaw
      result[name+'FrontN']=p.load[0]+p.load[1]
    }
    if(current){
      assert(result.trailFrontN>result.coastFrontN)
      assert(result.trailYaw>result.coastYaw*1.1&&result.trailYaw>result.fullYaw)
    }
    for(const [name,gas,exit] of [['lift',.15,-.42],['power',.90,-.42],['sameLock',.90,.65]]){
      p=car(id,{v:35,gear:3})
      for(let i=0;i<180;i++)run(p,{steer:.85,gas,hand:true},1)
      result[name+'Angle']=abs(p.slip)*degrees
      assert(result[name+'Angle']>10&&p.drift>.5)
      let clean=0
      for(let i=1;i<=480;i++){
        run(p,{gas:.45,steer:i<=42?exit:0},1)
        // Require 200 ms of sustained grip, not a single zero crossing.
        clean=abs(p.slip)<.06&&abs(p.yaw)<.27&&abs(p.rearSlip)<.10?clean+1:0
        if(clean===24){result[name+'Recovery']=(i-23)*dt;break}
      }
      assert(result[name+'Recovery']>0)
    }
    if(current){
      assert(result.powerRecovery<result.sameLockRecovery)
      const checked=[result.to100,result.to200,result.stop,result.peakG,result.powerRecovery]
      if(id<7)checked.forEach((value,i)=>near(value,bands[id][i],[.10,.25,.7,.045,.09][i]))
      assert(result.to100>2&&result.to100<10&&result.stop>15&&result.stop<48)
      assert(result.peakG>1&&result.peakG<2&&result.powerRecovery<2)
      const t=setup(m)
      for(const wheel of [t.front,t.rear]){
        near(tyreForce(wheel.peak,wheel),1)
        const slide=tyreForce(wheel.peak*3,wheel)
        assert(slide<.96&&slide>.76)
        for(let i=-995;i<=995;i++){
          const f=i/1000
          const error=abs(tyreForce(slipFor(f,wheel),wheel)-f)
          maxSlipError=max(maxSlipError,error)
          assert(error<.0004)
        }
      }
      result.peakRearDegrees=t.rear.peak*degrees
      result.rearAt3xPeak=tyreForce(t.rear.peak*3,t.rear)
      // Changing only the bars changes the transfer at the axle. Vertical
      // force is conserved even after both inside wheels leave the road.
      p=car(id,{latAccel:10,roll:10*m.mass*t.arm/t.rollK})
      const n=wheelLoads(p,m,t,30,.01)
      near(n,sum(p.load))
      const front=p.load[0]
      wheelLoads(p,m,{...t,balance:t.balance+.08},30,.01)
      assert(p.load[0]>front)
      p.latAccel=42;p.roll=.19
      wheelLoads(p,m,t,30,.01)
      near(sum(p.load),n);assert(p.load[1]===0&&p.load[3]===0)
      const v=draft=>{
        const q=car(id,{v:54,gear:4,draft})
        for(let i=0;i<240;i++)run(q,{gas:.82})
        return q.v
      }
      result.wakeGainKmh=(v(1)-v(0))*3.6
      assert(result.wakeGainKmh>1)
    }
    for(const k in result)if(typeof result[k]==='number')result[k]=round(result[k])
    carsTested.push(result)
  }
  const report={cars:carsTested}
  if(!current)return report
  report.maxForceFraction=maxUse;report.maxInverseError=maxSlipError
  // Separate tests of secondary impulses and events. One collision on the
  // left must not suppress a different simultaneous impact on the right.
  const center=car(1,{v:30,fwd:30})
  const left=car(0,{v:30,fwd:30,u:-1.9,cross:6,lat:6})
  const right=car(2,{v:30,fwd:30,u:1.9,cross:-6,lat:-6})
  const group={p:center,rivals:[left,right],traffic:[],course:flat,opt:profiles[1]}
  const impacts=[]
  const bodies=[center,left,right]
  const momentum=()=>sum(bodies.map(p=>p.mass*p.cross))
  const energy=()=>sum(bodies.map(p=>p.mass*(p.v**2+p.lat**2+p.yaw**2*(p.len**2+p.width**2)/12)*.5))
  const before=momentum(),start=energy()
  contacts(group,dt,(a,b,v)=>impacts.push([a.driver,b.driver,v]))
  near(before,momentum())
  assert(energy()<start&&impacts.length===2)
  report.squeeze={impacts,energyLostJ:round(start-energy()),momentumError:abs(before-momentum())}
  // A stationary 12 m truck pins a car. The controller handles the
  // acceleration and reversing arc, the contact solver makes clearance.
  const pinned=report.pinned=[]
  for(const [id,m] of cars.entries())for(const side of [-1,1])for(const direction of [-1,0,1]){
    const half=(direction?m.length:m.width)*.5,u=side*(13.36-half-.16)
    const p=car(id,{u,heading:Math.PI*.5*direction})
    const truck={way:1,turn:0,braking:0,width:2.5,len:12,s:0,u:u-side*(half+1.23),speed:0,hit:0}
    const course={...flat,rail:()=>13.36}
    const race={p,rivals:[],traffic:[truck],course,opt:profiles[1]}
    let free=0,evade=0
    for(let i=1;i<=1200;i++){
      const last=p.s
      run(p,direction?{targetU:0,gas:.93}:{gas:i<60?0:.93},1,course)
      truck.s+=truck.speed*dt
      truck.speed+=max(-8*dt,min(6*dt,-truck.speed))
      contacts(race,dt)
      assert(abs(p.s-last)<.5)
      if(truck.evade&&!evade)evade=i
      if(p.s>10&&p.fwd>8&&abs(p.heading)<.7){free=i*dt;break}
    }
    assert(free>0&&free<8&&evade)
    pinned.push({id,side,direction,free:round(free),firstReaction:evade*dt})
  }
  report.jumps=[]
  for(const [id,m] of cars.entries()){
    const road=new Course(3,{loop:true}),p=car(id)
    let air=0,landed=0,maxLoad=0
    for(let i=0;i<1800&&p.s<230;i++){
      run(p,{},0,road)
      air=max(air,p.air)
      if(p.landing>0)landed=max(landed,p.landing)
      if(landed)maxLoad=max(maxLoad,sum(p.load)/(m.mass*9.81))
    }
    assert(air>.1&&landed>0&&maxLoad>1.1&&p.air===0)
    report.jumps.push({id,air:round(air),landing:round(landed),peakLoadRatio:round(maxLoad)})
  }
  return report
}
const root=resolve(import.meta.dirname,'../..')
const report=await measurements(root,true)
if(process.argv[2])report.v5=await measurements(resolve(process.argv[2]),false)
mkdirSync(resolve(root,'qa/v6'),{recursive:true})
writeFileSync(resolve(root,'qa/v6/sim-tyres.json'),JSON.stringify(report,null,2))
console.table(report.cars.map(({model,to100,to200,stop,wetStop,iceStop,peakG,powerAngle,powerRecovery})=>
  ({model,to100,to200,stop,wetStop,iceStop,peakG,powerAngle,powerRecovery})))
console.log({pinTests:report.pinned.length,longest:max(...report.pinned.map(p=>p.free)),
  maxForceFraction:report.maxForceFraction,jumps:report.jumps.length,squeeze:report.squeeze})
