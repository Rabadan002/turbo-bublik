// Pure simulation checks. These do not imply a physical controller connection.
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {drivers} from '../../src/drivers.js'
import {Race} from '../../src/race.js'
import {routes,profiles,cars} from '../../src/config.js'
import {makeTeams,classify,rankTeams} from '../../src/tour.js'
import {entry,record,preferences} from '../../src/season.js'
import {contacts} from '../../src/contacts.js'
import {drive,fresh} from '../../src/physics.js'

const dt=1/120
const report={pairs:[],courses:[],checks:[]}
const players=[{player:7,car:0,paint:0,steering:2},{player:0,car:1,paint:1,steering:0}]
const pair=(extra={})=>new Race({mode:4,laps:1,players,...extra})
const number=v=>drivers[v.driver].number
const checkGrid=r=>{
  assert.equal(r.grid.length,15)
  assert.equal(r.rivals.length,13)
  assert.equal(new Set(r.grid.map(v=>v.driver)).size,15)
  assert.equal(new Set(r.grid.map(number)).size,15)
  assert.equal(new Set(r.grid.map(v=>v.slot)).size,15)
  assert.equal(new Set(r.grid.map(v=>v.key)).size,15)
  assert(r.rivals.every(v=>v.brain&&!v.human)&&r.players.every(v=>v.human&&!v.brain))
  assert(r.players.every((v,i)=>v===r.grid[i]&&v===r.seats[i].p))
  assert(r.seats.every(seat=>seat.rivals.length===14&&!seat.rivals.includes(seat.p)))
  assert(r.seats.every(seat=>seat.order===r.order&&seat.grid===r.grid&&seat.course===r.course))
  assert.equal(r.p,r.players[0])
  for(const v of r.grid){
    assert(Math.abs(v.u)+v.width*.5<r.course.edge(v.s))
    for(const o of r.grid)if(o!==v)
      assert(Math.abs(v.s-o.s)>(v.len+o.len)/2||Math.abs(v.u-o.u)>(v.width+o.width)/2)
  }
}
for(let a=0;a<15;a++)for(let b=0;b<15;b++){
  if(a===b){
    assert.throws(()=>pair({players:[{player:a},{player:b}]}),RangeError)
    continue
  }
  const car=(a+b)%cars.length
  const p=[{player:a,car,paint:1,steering:2,manual:true,device:'keyboard'},{player:b,car,paint:7,steering:0,device:'gamepad'}]
  const teams=makeTeams(a,b,a%2===0)
  const r=pair({players:p,teams,duo:'teams',rotation:(a+b)%14})
  checkGrid(r)
  assert.deepEqual(r.players.map(v=>[v.driver,v.model,v.paint]),[[a,car,1],[b,car,7]])
  assert.deepEqual(r.seats.map(s=>[s.opt.assist,s.opt.manual,s.opt.device]),[[1,true,'keyboard'],[3,false,'gamepad']])
  assert(r.grid.every(v=>v.team===teams[v.driver]))
  for(const v of r.rivals)assert.deepEqual([v.model,v.paint],[drivers[v.driver].car,drivers[v.driver].paint])
  assert.deepEqual([0,1,2,3,4].map(t=>r.grid.filter(v=>v.team===t).length),[3,3,3,3,3])
  assert.equal(r.players[0].team===r.players[1].team,a%2===0)
  report.pairs.push([a,b,car,...r.players.map(number)])
}
assert.equal(report.pairs.length,210)
const cross=(r,p,before=.2,after=.3)=>{
  Object.assign(p,{before:r.total-before,s:r.total+after,v:48,fwd:48,reverse:false,lap:r.opt.laps})
}
for(let track=0;track<routes.length;track++){
  const result={track,orders:[],tests:[]}
  for(const first of [0,1]){
    const r=pair({track,mode:5,count:4,rotation:first})
    checkGrid(r)
    const [a,b]=[r.players[first],r.players[1-first]]
    const events=[]
    r.emit=(key,v,i)=>events.push([key,i])
    r.time=52;r.tick=6240
    cross(r,a)
    b.s=r.total*.38;b.before=b.s
    r.standings(dt)
    assert(a.finished>51.99&&a.finished<52&&!r.finished&&!b.finished)
    assert.equal(r.seats[first].time,a.finished)
    assert.equal(r.seats[first].place,1)
    const frozen=JSON.stringify(a)
    for(let n=0;n<240;n++)r.update(dt,[{gas:1,steer:1},{hand:true,steer:-1}],r.emit)
    assert.equal(JSON.stringify(a),frozen)
    assert(!r.finished)
    assert(!r.retire(first)&&!r.activate(first)&&!r.recover(first))
    // No timeout can retire a parked driver, even ten minutes later.
    r.time=652;r.tick=78240;b.s=b.before=r.total*.42;b.v=b.fwd=0
    r.standings(dt)
    assert(!r.finished)
    cross(r,b)
    r.standings(dt)
    assert(r.finished&&r.time===b.finished&&a.rank===1&&b.rank===2)
    assert.equal(r.seats[first].time,a.finished)
    assert.equal(r.seats[1-first].time,b.finished)
    assert.deepEqual(events.filter(([k])=>k==='arrive'||k==='finish'),[['arrive',first],['arrive',1-first],['finish',0]])
    assert.equal(classify(r).sum,45)
    result.orders.push({first,firstTime:a.finished,secondTime:b.finished,points:45})
  }
  {
    const r=pair({track}),[a,b]=r.players
    r.time=75
    cross(r,a,.17,.03)
    cross(r,b,.22,.21)
    r.standings(dt)
    assert(b.finished<a.finished&&a.rank===2&&b.rank===1)
    result.tests.push('last moment pass')
  }
  {
    const r=pair({track}),[a,b]=r.players
    r.time=80
    cross(r,a);cross(r,b);r.standings(dt)
    assert(a.tied&&b.tied&&a.finished===b.finished&&b.rank===1)
    result.tests.push('simultaneous finish')
  }
  {
    const r=pair({track}),[a,b]=r.players
    r.time=71
    a.before=r.total+.12;a.s=r.total-.1;a.v=a.fwd=-20;a.reverse=true
    cross(r,b);b.reverse=true;b.v=-40;b.heading=Math.PI
    r.standings(dt)
    assert(!r.finished&&!a.finished&&!b.finished)
    cross(r,b);r.standings(dt)
    assert(r.retire(0)&&r.finished&&a.rank===15&&b.rank===1)
    assert(!r.retire(0)&&!r.retire(1))
    assert.equal(classify(r).sum,25)
    assert(!classify(r).success)
    result.tests.push('reverse across line, turned around, voluntary exit')
  }
  {
    const r=pair({mode:7,track}),[a,b]=r.players
    r.time=24;a.s=-210;b.s=0;r.standings(dt)
    assert(a.out===24&&r.left===14&&!r.finished)
    r.time=36;b.s=-290;r.standings(dt)
    assert(b.out===36&&r.finished&&a.rank===15&&b.rank===14)
    assert.equal(classify(r).sum,0)
    result.tests.push('elimination')
  }
  report.courses.push(result)
}
{
  const r=pair({mode:6}),[a,b]=r.players
  r.update(.18,[{gas:1,steer:-1},{brake:1,steer:1}])
  assert(a.steer<0&&a.throttle>.95&&b.steer>0&&b.braking>.95&&b.throttle===0)
  Object.assign(a,{v:20,fwd:20});Object.assign(b,{v:20,fwd:20})
  r.update(dt,[{boost:true},{boost:false}])
  assert(a.boost&&!b.boost)
  r.update(dt,[{boost:false},{boost:true}])
  assert(!a.boost&&b.boost)
  a.bag=[0,5];b.bag=[1,2]
  r.cycle(0);assert(a.selected===1&&b.selected===0)
  assert(r.activate(0)&&a.grippy===7&&!b.grippy&&!b.shield&&a.bag.length===1)
  assert(r.activate(b)&&b.shield===6&&!a.shield&&b.bag.length===1)
  r.hit(a,2)
  assert(r.seats[0].hits===1&&r.seats[1].hits===0)
  const held=JSON.stringify(a)
  b.s=250;b.u=8;b.heading=2.7
  assert(r.recover(1)&&b.s===250&&b.v===0&&b.heading===0)
  assert.equal(JSON.stringify(a),held)
  report.checks.push('separate steering, pedals, boost, inventory, hits and recovery')
}
{
  for(const together of [true,false]){
    const r=pair({mode:6,teams:makeTeams(7,0,together)}),[a,b]=r.players
    a.bag=[3]
    assert(r.activate(a))
    assert.equal(Math.hypot(b.v,b.lat)===0,together)
  }
  const lines=drivers.map((_,driver)=>({driver,points:6,wins:0,last:driver+1}))
  const teams=makeTeams(7,0,true),groups=rankTeams(lines,teams)
  assert(groups.every(g=>g.points===18))
  assert.equal(groups[0].i,teams[0])
  lines[14].wins=1
  assert.equal(rankTeams(lines,teams)[0].i,teams[14])
  report.checks.push('team pulse exemption, equal score resolved by wins then best place')
}
{
  const r=pair({mode:0,track:1,traffic:2}),[a,b]=r.players
  a.s=2800;b.s=110
  const v=r.traffic[0],w=r.traffic[1],t=r.traffic[2]
  v.s=a.s-340;w.s=b.s+12;t.s=-900
  const keys=[v.key,w.key,t.key]
  r.flow.decisions(r)
  assert.equal(v.key,keys[0]);assert.equal(w.key,keys[1]);assert.notEqual(t.key,keys[2])
  assert(r.players.every(p=>Math.abs(p.s-t.s)>500))
  report.checks.push('sprint recycling protects two separated views')
}
{
  const r=pair({track:1}),[a,b]=r.players
  // Isolate a two-car contact and verify different damage preferences.
  Object.assign(a,{s:85,u:0,fwd:40,speed:40,v:40})
  Object.assign(b,{s:89.85,u:0,fwd:20,speed:20,v:20})
  contacts(r,dt,r.collide)
  assert(a.damage>0&&b.damage===0)
  assert.equal(r.seats[0].hits,1);assert.equal(r.seats[1].hits,1)
  report.checks.push('one collision, two damage settings')
}
{
  const r=pair({mode:6,players:[{player:7,steering:4,assist:3,esc:true},{player:0,steering:1}]})
  const [a,b]=r.players
  assert(r.opt.assist===0&&!r.opt.esc)
  a.s=315;b.s=660
  Object.assign(a,{v:24,fwd:24,heading:.12})
  r.update(.15,[{},{}])
  assert.equal(a.wheelAngle,0)
  const control={gas:.96,steer:1,hand:true}
  const flat={loop:true,heading:s=>s*.004,curve:()=>.004,slope:()=>0,rail:()=>14.4,gap:(a,b)=>a-b,grip:1}
  const rig=pair({mode:6,players:[{player:7,car:1,steering:1,driftReward:2},{player:0,car:1,steering:1,driftReward:0}]})
  for(const s of rig.seats){
    const p=s.p
    Object.assign(p,fresh(),{u:0,v:38,gear:3})
    for(let j=0;j<320;j++){drive(p,s.driver,flat,control,profiles[1],dt);s.drifting(dt)}
    for(let j=0;j<220;j++){drive(p,s.driver,flat,{steer:j<52?-.43:0,gas:.61},profiles[1],dt);s.drifting(dt)}
    assert(s.bestSlide>2.2&&s.clean&&s.driftScore>0)
  }
  assert(rig.seats[0].rewards[2]>0&&!rig.seats[1].rewards.some(Boolean))
  report.drift=rig.seats.map(s=>({drift:s.driftScore,seconds:s.bestSlide,clean:s.clean,boost:s.rewards}))
  report.checks.push('no steering correction, sustained drift and optional stage III reward')
}
{
  const data=preferences()
  data.mode=10;data.duo='teams';data.together=true
  let cup
  for(let stage=0;stage<4;stage++){
    const r=new Race(entry(data,true))
    r.time=64;cross(r,r.players[0]);cross(r,r.players[1],.25,.25);r.standings(dt)
    const receipt=record(data,r);cup=receipt.cup
    const saved=JSON.stringify(data)
    assert.equal(record(data,r),receipt)
    assert.equal(JSON.stringify(data),saved)
    assert.equal(cup.round,stage+1)
    assert.equal(cup.table[7].points,25*(stage+1))
    assert.equal(cup.table[0].points,20*(stage+1))
  }
  assert.equal(Object.keys(data.cups).length,0)
  assert.equal(Object.keys(data.trophies).length,1)
  assert.equal(data.stats[7].races,4);assert.equal(data.stats[0].races,4)
  assert.equal(data.stats[7].cups,1);assert.equal(data.stats[0].cups,1)
  report.checks.push('four stages, one trophy, replay-safe receipts and individual stats')
}
mkdirSync('qa/v6',{recursive:true})
writeFileSync('qa/v6/sim-pairs.json',JSON.stringify(report,null,2))
console.log(report.pairs.length,'pairs',report.courses.length,'circuits',report.checks)
