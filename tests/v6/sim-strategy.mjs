import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {Race} from '../../src/race.js'
import {cars,Course,routes} from '../../src/config.js'
import {drivers} from '../../src/drivers.js'
import {racingLine} from '../../src/racing-line.js'
import {wakePower,observe,duel,useItem,pickupLine} from '../../src/tactics.js'

const report={routes:[],profiles:0,tests:[],truck:[],races:[]}
const {abs,round,min,max}=Math
const rnd=x=>round(x*1000)/1000
const sum=arr=>arr.reduce((s,n)=>s+n,0)
const close=(a,b)=>assert(abs(a-b)<1e-6,`${a} vs ${b}`)

// Check every segment, including the seam and the two ends of each sprint.
for(const loop of [true,false])for(let i=0;i<(loop?routes.length:3);i++){
  const c=new Course(i,{loop}),wet=new Course(i,{loop,weather:2}),dry=new Course(i,{loop,weather:1})
  const line=racingLine(c,cars[1])
  const {offset,width,n,k,roadK,ds,segment}=line
  const curveCost=sum(k.map((x,j)=>x*x*segment[j]))
  const roadCost=sum(roadK.map(x=>x*x*ds))
  if(loop)assert(curveCost<roadCost)
  let clearance=Infinity
  for(let j=0;j<n;j++){
    assert(abs(offset[j])<=width[j]+1e-6)
    clearance=min(clearance,c.edge(j*ds)-abs(offset[j]))
  }
  const lapSeconds=[],wetSeconds=[]
  for(const car of cars){
    for(const road of new Set([c,dry,wet])){
      const g=racingLine(road,car)
      const {corner,braking,speed,decel,drive}=g
      let lap=0
      for(let j=0;j<n;j++){
        const next=(j+1)%n
        assert(speed[j]>0&&speed[j]<=braking[j]&&braking[j]<=corner[j])
        if(!loop&&j===n-1)continue
        assert(braking[j]**2<=braking[next]**2+2*decel[j]*segment[j]+1e-6)
        assert(speed[next]**2<=speed[j]**2+2*drive[j]*segment[j]+1e-6)
        lap+=2*segment[j]/(speed[j]+speed[next])
      }
      if(loop)for(const table of [speed,offset,braking]){
        close(g.sample(table,-.68),g.sample(table,c.length-.68))
        close(g.sample(table,0),g.sample(table,2*c.length))
      }
      if(road===dry)lapSeconds.push(rnd(lap))
      if(road===wet)wetSeconds.push(rnd(lap))
      report.profiles++
    }
  }
  assert(lapSeconds.every((s,j)=>s<wetSeconds[j]))
  assert(new Set(lapSeconds).size===cars.length)
  report.routes.push({track:i,loop,n,ds:rnd(ds),minClearanceM:rnd(clearance),pathM:rnd(sum(segment)),
    centreM:c.length,curvatureRatio:rnd(curveCost/roadCost),dryModelS:lapSeconds,wetModelS:wetSeconds})
}
{
  // Change only mass or only drive split. Use a fresh cache key per
  // counterfactual vehicle to keep the seven production profiles intact.
  const c=new Course(1,{loop:true}),car=cars[0]
  const base=racingLine(c,car)
  const heavy=racingLine(c,{...car,mass:car.mass*1.35,asset:'test-heavy'})
  const fwd=racingLine(c,{...car,split:1,asset:'test-fwd'})
  assert(sum(base.speed)>sum(heavy.speed))
  assert(sum(base.speed)>sum(fwd.speed))
  report.tests.push('mass and driven axle change power pass')
}
{
  const race=new Race({mode:5,count:3,car:1})
  const [r,other]=race.rivals,b=r.brain,p=race.p
  race.time=9
  Object.assign(p,{s:8,u:0,fwd:36,speed:36})
  Object.assign(r,{s:-7,u:0,fwd:42,speed:42})
  Object.assign(other,{s:135,u:4,fwd:38,speed:38})
  const aligned=wakePower(r,p,15,0),far=wakePower(r,p,36,0)
  assert(aligned>.8&&far>0&&far<aligned)
  assert.equal(wakePower(r,{...p,way:-1},15,0),0)
  assert.equal(wakePower(r,{...p,u:4},15,0),0)
  assert.equal(wakePower(r,p,46,0),0)
  b.limit=b.speed=54;b.tow=.6
  observe(race,r,b,10)
  const inside=duel(race,r,b,0,1)
  assert(inside>2.65&&b.pass?.car===p&&b.slingshots===1)
  // Reversing the next corner does not automatically change attack side.
  assert(duel(race,r,b,0,-1)>2.65)
  // A second car blocks the intercept. Cancel the manoeuvre and wait.
  Object.assign(other,{s:r.s+1,u:inside})
  observe(race,r,b,10)
  duel(race,r,b,0,1)
  assert(!b.pass&&b.aborts===1&&b.high<inside-2)
  race.time+=1.5
  const outside=duel(race,r,b,0,1)
  assert(outside< -2.65&&b.pass?.side===-1)
  Object.assign(r,{s:p.s+1,u:outside})
  observe(race,r,b,10)
  duel(race,r,b,0,1)
  assert(b.high<=p.u-2&&b.pass?.side===-1)
  r.s=p.s+9
  observe(race,r,b,10)
  duel(race,r,b,0,1)
  assert(!b.pass&&b.passes===1)
  report.duel={aligned,far,inside,outside,aborted:b.aborts,completed:b.passes}
  report.tests.push('wake, commitment, cancellation, outside pass, alongside')
}
{
  const race=new Race({mode:6,count:15,track:2})
  const r=race.rivals.find(v=>v.driver===10),b=r.brain
  Object.assign(r,{bag:[1,6],u:0,s:0,fwd:27,speed:27})
  Object.assign(b,{company:1,wave:0,threat:0,limit:40,speed:49,nearest:15})
  useItem(race,r,b,false,false,false)
  assert(!r.shield&&!r.superBoost)
  useItem(race,r,b,true,false,false)
  assert(r.shield===6&&!r.superBoost)
  r.itemWait=0
  useItem(race,r,b,false,true,true)
  assert(r.superBoost>3&&!r.bag.length)
  Object.assign(r,{itemWait:0,damage:.32,bag:[0,2,5],superBoost:0})
  useItem(race,r,b,true,false,false)
  assert(r.repair>3&&r.bag.length===2)
  race.pickups=[{s:42,u:2,type:2},{s:42,u:-2,type:1}]
  b.near=[]
  assert(pickupLine(race,r,b,0,false)>0)
  b.near=[{space:0,lateral:2,margin:2.5}]
  assert(pickupLine(race,r,b,0,false)<0)
  report.tests.push('save shield, use boost on exit, prioritize repairs, switch pickup')
}
{
  // Check intervention ahead of contact, including braking for a blocked lane.
  const race=new Race({mode:9,traffic:1,track:0}),p=race.p
  const truck=race.traffic.find(o=>o.len>8&&o.way===1)
  Object.assign(p,{s:110,u:11.2,heading:Math.PI*.5})
  Object.assign(truck,{s:88,u:9.6,speed:15,cruise:15})
  const adjacent={...truck,u:6.25,s:87}
  race.flow.cars=[truck]
  race.bodies=[p,truck,adjacent]
  race.flow.decisions(race)
  assert(!truck.yieldTime&&truck.wish<15)
  race.bodies.pop()
  race.flow.decisions(race)
  assert(truck.yieldTime>2&&truck.yieldU<truck.u&&truck.braking>0)
  report.tests.push('truck brakes and checks adjacent lane before yielding')
}
// Full traffic controller + contact solver + driver, stationary 16 m truck.
for(let car=0;car<cars.length;car++)for(const side of [-1,1])for(const dir of [-1,0,1]){
  const race=new Race({car,mode:9,traffic:1,track:0}),p=race.p,c=cars[car]
  const half=(dir?c.length:c.width)*.5
  const t=race.traffic.find(o=>o.len>8&&o.way===side)
  race.flow.cars=race.traffic=race.others=[t];race.bodies=[p,t]
  p.s=t.s=80;p.u=side*(race.course.rail(p.s,side)-half-.16);p.heading=dir*Math.PI/2
  t.u=p.u-side*(half+1.23);t.speed=t.wish=0;t.cruise=side*16
  let yielded=false,evaded=false,free=false
  for(let step=0;step<1200;step++){
    const last=p.s
    race.update(1/120,{})
    assert(abs(p.s-last)<.5)
    if(t.yieldTime>0)yielded=true
    if(t.evade>0)evaded=true
    if(p.s>90&&p.fwd>8&&abs(p.heading)<.7){free=true;break}
  }
  assert(free&&(yielded||evaded))
  report.truck.push({car,side,dir,yielded,evaded,freeS:rnd(race.time)})
}

const crowded=[0,2,5,7].map(track=>({mode:6,track,traffic:3,damage:1}))
for(const opts of [{mode:4,track:0},{mode:4,track:7},...crowded]){
  const r=new Race(opts),c=r.course
  const seen=new Set(),pace=r.grid.map(()=>0)
  let near=0,inRange=0,frontTotal=0,steps=0,tow=0,adapt=0,alone=0
  const contacts={racers:0,oncoming:0,sameDirection:0}
  const collide=r.collide
  r.collide=(a,b,strength)=>{
    collide(a,b,strength)
    if(a.driver==null&&b.driver==null)return
    contacts[b.driver!=null?'racers':b.way<0?'oncoming':'sameDirection']++
  }
  const types=new Set()
  const activate=r.activate
  r.activate=function(v,i){types.add(v.bag[i]);return activate.call(this,v,i)}
  while(!r.finished&&r.time<300){
    r.update(.1,{})
    let count=0,front=0
    for(const o of r.rivals){
      assert(Number.isFinite(o.s+o.u+o.fwd+o.brain.limit))
      const d=c.gap(o.s,r.p.s)
      if(!o.finished&&abs(d)<60){
        count++
        if(d>0){front++;seen.add(o.driver)}
      }
      if(o.draft>.15)tow+=.1
      pace[o.index]+=o.fwd
    }
    if(count>=3)near++
    if(!count)alone++
    if(front>=3&&front<=6)inRange++
    frontTotal+=front
    steps++
    if(r.progress>=.82){
      assert(r.adaptation<=(1-r.progress)/.18+1e-7)
      adapt++
    }
  }
  assert(r.finished&&adapt>0&&r.adaptation<.001)
  const total=k=>sum(r.rivals.map(o=>o.brain[k]))
  const tactics={attacks:total('attacks'),aborts:total('aborts'),passes:total('passes'),wakeAttacks:total('slingshots')}
  assert(Object.values(tactics).every(x=>x>0))
  if(opts.mode===6)assert.equal(types.size,7)
  report.races.push({...opts,time:rnd(r.time),rank:r.place,hits:r.hits,passes:r.passes,lost:r.overtaken,
    leadChanges:r.changes,front60:rnd(frontTotal/steps),front3to6Pct:rnd(100*inRange/steps),
    threeNearPct:rnd(100*near/steps),aloneSeconds:rnd(alone/10),contacts,distinctAhead60:seen.size,towCarS:rnd(tow),tactics,
    typesUsed:[...types].sort(),drivers:r.rivals.map(o=>({driver:o.driver,number:drivers[o.driver].number,
      meanSpeed:rnd(pace[o.index]/steps),attacks:o.brain.attacks,passed:o.brain.passes,
      abandoned:o.brain.aborts,wakeAttacks:o.brain.slingshots,items:o.used}))})
}
mkdirSync('qa/v6',{recursive:true})
writeFileSync('qa/v6/sim-strategy.json',JSON.stringify(report,null,2))
console.table(report.races.map(({drivers,...race})=>race))
console.log({profiles:report.profiles,truckTests:report.truck.length,longest:max(...report.truck.map(v=>v.freeS))})
