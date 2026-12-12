// node tests/v6/sim-determinism.mjs
// Display Hz are simulated. No browser, renderer, wall-clock FPS or saves.
import assert from 'node:assert/strict'
import {createHash} from 'node:crypto'
import {mkdirSync,writeFileSync} from 'node:fs'
import {resolve} from 'node:path'
import {Race} from '../../src/race.js'
import {RenderState} from '../../src/render-state.js'
import {record,cupResults} from '../../src/season.js'
import {makeTeams} from '../../src/tour.js'

const root=resolve(import.meta.dirname,'../..')
const sha=x=>createHash('sha256').update(JSON.stringify(x,(_,v)=>
  typeof v==='number'&&!Number.isFinite(v)?String(v):v)).digest('hex')
const rates=[30,60,120]
const cases=[
  {name:'family',cfg:{mode:4,track:0,car:1,steering:0}},
  {name:'rain',cfg:{mode:6,track:2,car:0,steering:1,weather:2,traffic:3,autoGas:true}},
  {name:'cup',cfg:{mode:10,track:5,car:6,steering:0,weather:1,traffic:1,difficulty:2}},
  {name:'snow',cfg:{mode:6,track:7,car:5,steering:0,traffic:3,weather:3}},
  {name:'duo',cfg:{mode:10,duo:'teams',track:8,teams:makeTeams(7,0,true),traffic:1,weather:2,bonuses:true,
    players:[{player:7,car:0,steering:1,autoGas:true},{player:0,car:1,steering:0}]}},
  {name:'duo-winter',cfg:{mode:6,duo:'versus',track:10,traffic:1,weather:3,
    players:[{player:0,car:8,steering:0},{player:7,car:9,steering:0}]}}
]
// At 30 Hz choose commands solely from integer input time so a crash or
// a different trajectory cannot inadvertently change the script itself.
function command(name,i){
  if(name==='family')return {}
  if(name==='duo')return [command('rain',i),command('snow',i)]
  if(name==='duo-winter')return [command('snow',i),command('cup',i)]
  const second=i/30,phase=i%420,direction=Math.floor(i/420)%2?1:-1
  if(name==='cup')return {gas:1,boost:phase>=126&&phase<196,steer:.21*Math.sin(second*.46)}
  if(name==='rain')return {steer:phase>=204&&phase<232?.78*direction:
    phase>=232&&phase<247?-.45*direction:.19*Math.sin(second*.65),
    hand:phase>=211&&phase<220,brake:phase>=345&&phase<356?.62:0,
    boost:phase>28&&phase<66,cycle:i%89===0,use:i%103===0}
  return {steer:.31*Math.sin(second*.54),boost:phase>100&&phase<134,
    cycle:i%59===0,use:i%93===0}
}

// Keep IEEE-754 bits for every physics tick. Include the whole field and
// ambient traffic, not just the human's elapsed time or final coordinates.
function instrument(r){
  const trajectory=createHash('sha256'),events=[],impacts=[],hits=[]
  const packed=new Float64Array(64+100*r.bodies.length)
  const simulate=r.simulate.bind(r),hit=r.hit.bind(r),collide=r.collide
  r.collide=(a,b,v)=>{impacts.push([r.tick,a.key,b.key,v]);collide(a,b,v)}
  r.hit=(a,v)=>{hits.push([r.tick,a.key,v]);hit(a,v)}
  r.simulate=(dt,input)=>{
    simulate(dt,input)
    let k=0
    packed[k++]=r.tick;packed[k++]=r.time;packed[k++]=r.score
    packed[k++]=r.driftScore;packed[k++]=r.hits;packed[k++]=r.place
    packed[k++]=r.passes;packed[k++]=r.overtaken;packed[k++]=r.changes
    for(const seat of r.seats){
      packed[k++]=seat.hits;packed[k++]=seat.passes;packed[k++]=seat.place;packed[k++]=seat.score
      packed[k++]=seat.driftScore;packed[k++]=seat.bestSlide;packed[k++]=seat.rewards[0]
      packed[k++]=seat.rewards[1];packed[k++]=seat.rewards[2]
    }
    for(const v of r.bodies){
      packed[k++]=v.s;packed[k++]=v.u;packed[k++]=v.speed;packed[k++]=v.turn
      packed[k++]=v.distance;packed[k++]=v.hit
      if(v.driver==null){
        packed[k++]=v.kick??0;packed[k++]=v.slot;packed[k++]=v.wish
        continue
      }
      packed[k++]=v.driver;packed[k++]=v.heading;packed[k++]=v.v;packed[k++]=v.lat
      packed[k++]=v.fwd;packed[k++]=v.cross;packed[k++]=v.yaw;packed[k++]=v.slip
      packed[k++]=v.air;packed[k++]=v.bounce;packed[k++]=v.roll;packed[k++]=v.nose
      packed[k++]=v.damage;packed[k++]=v.impact;packed[k++]=v.crashes
      packed[k++]=v.selected;packed[k++]=v.used;packed[k++]=v.bag.length
      for(const slot of v.bag)packed[k++]=slot
      packed[k++]=v.gear;packed[k++]=v.rpm;packed[k++]=v.nitro;packed[k++]=v.boost
      packed[k++]=v.used;packed[k++]=v.draft;packed[k++]=v.wheelAngle
      packed[k++]=v.rank;packed[k++]=v.lap;packed[k++]=v.lapStart;packed[k++]=v.finished
      for(const wheel of [v.load,v.wheelTurn,v.tireForce,v.fx,v.fy]){
        if(wheel)for(let j=0;j<4;j++)packed[k++]=wheel[j]
      }
    }
    assert(k<=packed.length)
    trajectory.update(packed.subarray(0,k))
  }
  return {emit:(type,value,index)=>events.push([r.tick,type,type==='arrive'?[value.driver,value.rank,value.finished]:value,index]),
    finish:()=>({trace:trajectory.digest('hex'),events,impacts,hits})}
}

// Complete final mutable vehicle state. Reference neighbours by ID instead
// of following circular links. Immutable geometry and camera clocks are not
// physical state. The remaining fractional frame time depends on refresh Hz.
function state(r){
  const values=o=>Object.fromEntries(Object.entries(o).filter(([,v])=>
    typeof v!=='object'&&typeof v!=='function'||v===null))
  const body=v=>{
    const {brain,...rest}=v
    if(!brain)return rest
    const {route,style,...mutable}=brain
    return {...rest,brain:JSON.parse(JSON.stringify(mutable,(_,x)=>
      x?.key&&r.bodies.includes(x)?x.key:
      typeof x==='number'&&!Number.isFinite(x)?String(x):x))}
  }
  const race=values(r)
  delete race.acc
  return {race,bodies:r.bodies.map(body),order:r.order.map(v=>v.driver),
    pickups:r.pickups,flow:values(r.flow),contactState:r.contactState,
    leader:r.leader.driver,rewards:r.rewards,nextRandom:r.rng()}
}
function play(Game,test,hz,limit=330){
  const r=new Game({laps:2,count:15,rotation:0,...test.cfg})
  const recorder=instrument(r)
  const hasView=Game===Race&&hz!==30
  if(hasView)r.renderState=new RenderState(r)
  let samples=0
  assert.equal(r.grid.length,15)
  for(let i=0;i<limit*30&&!r.finished;i++){
    const input=command(test.name,i)
    for(const [index,cmd] of (Array.isArray(input)?input:[input]).entries()){
      if(cmd.cycle)r.cycle(index)
      if(cmd.use)r.activate(r.players[index])
    }
    for(let n=0;n<hz/30&&!r.finished;n++){
      r.update(1/hz,input,recorder.emit)
      if(hasView){
        const view=r.renderState.sample()
        assert(Number.isFinite(view.p.s)&&view.p!==r.p&&view.grid.length===15)
        if(r.finished)assert.equal(view.p.s,r.p.s)
      }
      samples++
    }
  }
  const log=recorder.finish()
  let result
  if(limit===330){
    assert(r.finished&&r.time===Math.max(...r.players.map(v=>v.finished))&&r.players.every(v=>v.lapTimes.length===2),test.name+' timeout')
    assert(r.order.every((v,i)=>v.rank===i+1))
    const book={records:{},cups:{},stats:{},rotation:0,mode:r.opt.mode,pair:test.cfg.players,duo:r.opt.duo,together:true,trophies:{}}
    const {best,cup}=record(book,r)
    result={best,book}
    if(cup)result.cup=cupResults(cup)
  }else assert.equal(r.tick,limit*120)
  const final=state(r)
  const stats={time:r.time,tick:r.tick,place:r.place,score:r.score,drift:r.driftScore,
    playerHits:r.hits,passes:r.familyPasses,lost:r.overtaken,leaders:r.changes,
    traffic:r.traffic.length,impulses:log.impacts.length,hitEvents:log.hits.length,
    players:r.seats.map(s=>({driver:s.p.driver,slot:s.p.slot,team:s.p.team,finished:s.p.finished,
      score:s.score,hits:s.hits,passes:s.passes,used:s.p.used,drift:s.driftScore,rewards:s.rewards})),memory:r.memory,
    order:final.order,podium:final.order.slice(0,3),
    drivers:r.order.map(({driver,rank,lap,lapTimes,finished,crashes,used,s})=>
      ({driver,rank,lap,lapTimes,finished,crashes,used,s})),result}
  const hashes={trajectory:log.trace,contacts:sha([log.impacts,log.hits]),
    eventStream:sha(log.events),final:sha(final),result:sha(stats)}
  return {hz,samples,hasView,hashes,stats,final,log}
}

function compare(Game,test,limit){
  const base=play(Game,test,30,limit),checks=[]
  for(const hz of rates){
    const run=hz===30?base:play(Game,test,hz,limit)
    assert.deepEqual(run.hashes,base.hashes,test.name+' changed at '+hz+' Hz')
    assert.deepEqual(run.final,base.final)
    assert.deepEqual(run.log,base.log)
    assert.deepEqual(run.stats,base.stats)
    checks.push({hz,samples:run.samples,renderState:run.hasView,...run.hashes})
  }
  console.log('6.0',test.name,base.stats.tick,base.stats.time.toFixed(3),
    base.stats.playerHits,base.stats.impulses,base.hashes.trajectory)
  return {stats:base.stats,checks}
}

function interpolation(){
  const options={track:3,mode:6,traffic:2,steering:0,laps:2,players:[{player:7,car:0,steering:1},{player:0,car:1,steering:0}]}
  const live=new Race(options),ref=new Race(options)
  live.renderState=new RenderState(live)
  const dt=1/120
  const pos=v=>[v.s,v.u,v.driver==null?v.turn:v.heading,v.distance,...(v.wheelTurn??[])]
  let before=ref.bodies.map(pos),total=0,still=0,multiple=0,error=0
  // 720 units/s. Test zero, one and several simulation steps per frame,
  // including updates at 144 Hz. The other race only runs single ticks.
  const units=[5,5,5,5,5,5,3,4,8,7,17,25,11,1]
  for(let i=0;i<1200;i++){
    const input=[{gas:.68,steer:.09},{gas:.26,steer:-.12}]
    const n=units[i%units.length]
    total+=n
    const ticks=Math.floor(total/6),delta=ticks-ref.tick
    if(!delta)still++
    if(delta>1)multiple++
    while(ref.tick<ticks){
      before=ref.bodies.map(pos)
      ref.update(dt,input)
    }
    live.update(n/720,input)
    assert.equal(live.tick,ticks)
    const f=live.renderState.sample(),poses=[...f.grid,...f.traffic]
    assert.equal(f.seats[0].rivals[0],f.players[1])
    assert.equal(f.seats[1].rivals[0],f.players[0])
    assert.equal(f.seats[1].p,f.players[1])
    const a=total%6/6
    for(let j=0;j<poses.length;j++){
      const current=pos(ref.bodies[j]),seen=pos(poses[j]),prev=before[j]
      if(poses[j].wheelTurn)assert.notEqual(poses[j].wheelTurn,live.bodies[j].wheelTurn)
      for(let k=0;k<current.length;k++){
        const d=current[k]-prev[k]
        const delta=k===2?Math.atan2(Math.sin(d),Math.cos(d)):d
        const expected=prev[k]+delta*a
        error=Math.max(error,Math.abs(seen[k]-expected))
      }
    }
  }
  assert(error<1e-8&&still>0&&multiple>0)
  assert.deepEqual(state(live),state(ref))
  // Angular wrap and open-road recycling should never sweep through the
  // middle of the scene. The sample must leave live wheel rotations intact.
  const recycled=new Race({mode:0,track:0,traffic:1}),v=recycled.traffic[0]
  recycled.p.heading=Math.PI-.07
  const view=recycled.renderState=new RenderState(recycled)
  recycled.acc=dt/2;recycled.p.heading=-Math.PI+.07;v.s+=1234
  const frame=view.sample()
  assert(Math.abs(frame.p.heading-Math.PI)<1e-12)
  assert(Math.abs(frame.traffic[0].s-v.s)<1e-9)
  assert.equal(recycled.p.heading,-Math.PI+.07)
  return {frames:1200,ticks:live.tick,bodies:live.bodies.length,noTick:still,multiple,
    maxPoseError:error,wrappedHeading:frame.p.heading,recycleError:Math.abs(frame.traffic[0].s-v.s),
    renderDoesNotChangePhysics:true}
}

const result={simulationHz:120,inputHz:30,rates,node:process.version,
  playback:'synthetic time, 30 Hz without renderer, 60/120 Hz with RenderState (6.0)',
  interpolation:interpolation(),cases:[]}
for(const test of cases){
  result.cases.push({...test,v6:compare(Race,test)})
}
const path=resolve(root,'qa/v6')
mkdirSync(path,{recursive:true})
writeFileSync(resolve(path,'sim-determinism.json'),JSON.stringify(result,null,2))
console.log(result.interpolation)
