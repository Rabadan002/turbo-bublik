// Kinematic probes of decisions in the same bend, independently of car,
// weather, reaction scheduler jitter, traffic and random mistakes.
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {drivers} from '../../src/drivers.js'
import {Race} from '../../src/race.js'
import {steerBot} from '../../src/peloton.js'
import {observe,duel} from '../../src/tactics.js'
import {remember,learnPass,learnContact,defensiveLine} from '../../src/opponent-memory.js'
const round=x=>+x.toFixed(5)
const report={bend:{track:2,fromM:90,toM:190,speed:52,rivalSpeed:59,car:1},drivers:[],tests:[]}
const defaults={mode:5,count:15,track:2,player:0,difficulty:1,favorites:drivers.map(()=>({car:1,paint:0}))}
function make(id,memory){
  const world=new Race({...defaults,memory})
  world.time=9;world.rng=()=>.74
  const r=world.rivals.find(v=>v.driver===id),b=r.brain,p=world.p
  for(const v of world.rivals)if(v!==r)v.out=1
  // The target-line hysteresis starts at the same centre as the body,
  // independently of the driver's original lateral grid slot.
  b.phase=0;b.line=0;b.goal=0
  return {r,b,p,world}
}
function set(r,s,speed,u=0){
  Object.assign(r,{s,u,v:speed,fwd:speed,speed})
}
for(const id of [10,11,14,7,5]){
  const row={id}
  {
    const {world,r,b,p}=make(id)
    for(let s=90;s<=190;s++){
      set(r,s,52);set(p,s-12,59)
      b.eta=0
      const k=steerBot(world,r,1/120)
      if(!row.brakeAt&&k.brake>.1){
        row.brakeAt=s
        row.preview=round(b.preview)
      }
    }
    assert(row.brakeAt)
  }
  {
    const {world,r,b,p}=make(id)
    set(r,180,52);set(p,168,59)
    for(let j=0;j<20;j++){
      world.rng=()=>j/20;b.defend=0;b.defended=-200;b.eta=0
      steerBot(world,r,1/120)
    }
    row.guarded=b.defences
    const saved=make(id)
    // Two observed inside passes and one contact-free race transition.
    set(saved.r,180,52);set(saved.p,182,59,3.8)
    learnPass(saved.world,saved.r,saved.p)
    learnPass(saved.world,saved.r,saved.p)
    const memory=JSON.parse(JSON.stringify(saved.world.memory))
    for(const prior of [null,memory]){
      const next=make(id,prior)
      set(next.r,180,52);set(next.p,168,59)
      next.b.eta=0
      steerBot(next.world,next.r,1/120)
      const value=next.b.goal
      if(prior){
        row.guardLearned=round(value)
        assert(next.b.learned===1)
        assert(remember(next.world,next.r,next.p).inside>1.3)
        learnContact(next.world,next.r,next.p)
        assert.equal(defensiveLine(next.world,next.r,next.b,1),0)
        assert.notDeepEqual(next.world.memory,saved.world.memory)
        assert.deepEqual(memory,saved.world.memory)
      }else row.guardFresh=round(value)
    }
    set(p,179,59,3.7)
    observe(world,r,b,10)
    assert(b.alongside&&b.high<p.u-1.9)
    assert.equal(defensiveLine(world,r,b,1),0)
  }
  {
    const {world,r,b,p}=make(id)
    set(r,180,42);set(p,195,36)
    const side=world.rivals.find(v=>v!==r)
    b.limit=b.speed=54;b.tow=.6
    observe(world,r,b,10)
    const attack=duel(world,r,b,0,1)
    assert(attack>2.65&&b.pass?.car===p)
    side.out=0;set(side,181,38,attack)
    observe(world,r,b,10)
    duel(world,r,b,0,1)
    assert(!b.pass&&b.aborts===1)
    row.waitAfterAbort=round(b.rethink-world.time)
    world.time=b.rethink+.001
    const retry=duel(world,r,b,0,1)
    assert(retry< -2.65&&b.pass?.side===-1&&b.retries===1)
    row.retrySide=b.pass.side
  }
  report.drivers.push(row)
}
const [safe,risk]=report.drivers
assert(safe.brakeAt<risk.brakeAt&&safe.guarded<risk.guarded&&safe.waitAfterAbort>risk.waitAfterAbort)
assert(report.drivers.some(r=>r.guardLearned-r.guardFresh>1))
report.tests.push('matched turn-in and blocked second attempt','defence frequencies for 20 identical opportunities',
  'memory survives serialization, decays and respects side-by-side clearance')
{
  const w=new Race({...defaults,players:[{player:7,steering:1,car:0},{player:0,car:1,steering:0}]})
  const [a,p]=w.players,r=w.rivals[0]
  set(a,183,59,-3.8);set(p,183,59,3.8);set(r,180,52)
  learnPass(w,r,a);learnPass(w,r,p)
  assert(remember(w,r,a).outside===1&&remember(w,r,p).inside===1)
  learnContact(w,r,p)
  assert(remember(w,r,a).hits===0&&remember(w,r,p).hits===1)
  for(let i=0;i<100;i++){learnPass(w,r,a);learnContact(w,r,p)}
  assert(remember(w,r,a).outside<=4&&remember(w,r,p).hits<=4)
  report.tests.push('separate bounded observations of both players')
  const [first,second]=w.seats
  w.time=24
  first.idle=12;second.idle=0
  for(const v of w.rivals){
    v.brain.eta=0;steerBot(w,v,1/120)
    assert.equal(v.brain.focus,1)
  }
  second.idle=6;first.idle=0
  for(const v of w.rivals){
    v.brain.eta=0;steerBot(w,v,1/120)
    assert.equal(v.brain.focus,0)
  }
  first.idle=second.idle=0
  const focus=new Set()
  for(const v of w.rivals){
    v.brain.eta=0;steerBot(w,v,1/120)
    focus.add(v.brain.focus)
  }
  assert.equal(focus.size,2)
  report.tests.push('stationary driver cannot slow group for active driver')
}
mkdirSync('qa/v6',{recursive:true})
writeFileSync('qa/v6/sim-tactics.json',JSON.stringify(report,null,2))
console.table(report.drivers)
