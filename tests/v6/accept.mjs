// End-to-end career and persistence acceptance, no GPU or hardware.
// Store and actor data stay in this process. Report only anonymous results.
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {Race} from '../../src/race.js'
import {cars,paints,profiles} from '../../src/config.js'
import {drivers,edition} from '../../src/drivers.js'
import {preferences,persist,storage,record,entry,cupRound} from '../../src/season.js'
import {events,book,awards,award,makeTeams,rankTeams,classify,pairTarget,focusRival} from '../../src/tour.js'
import {Recorder} from '../../src/replay.js'

const store=new Map(),reads=new Set(),writes=new Set()
Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
  getItem(key){reads.add(key);return store.get(key)??null},
  setItem(key,value){writes.add(key);store.set(key,String(value))},
  removeItem(key){writes.add(key);store.delete(key)}
}})
const json=x=>JSON.stringify(x),round=n=>Math.round(n*1000)/1000
const result={source:'Node.js, fixed simulation step, two software control streams, in-memory profile',
  public:edition.public,checks:[],solo:[],pair:[]}
const pass=text=>{result.checks.push(text);console.log('PASS',text)}
assert.equal(events.length,24)
assert.equal(drivers.length,15)
assert.equal(new Set(events.map(e=>e.rival)).size,15)
assert.deepEqual(Array.from({length:6},(_,i)=>events.filter(e=>e.chapter===i).length),Array(6).fill(4))
pass('six chapters with four events each, all opponents represented')
{
  const fallback=preferences()
  fallback.track=9;fallback.car=14;fallback.tour.pair[3]=2
  store.set(storage+'.safe',json(fallback))
  for(const broken of ['!{',json({...fallback,car:80,track:-2})]){
    store.set(storage,broken)
    const data=preferences()
    assert(data.track===9&&data.car===14&&data.tour.pair[3]===2)
    persist(data);assert.equal(JSON.parse(store.get(storage+'.safe')).track,9)
  }
  if(edition.public)assert([...reads].every(k=>k===storage||k===storage+'.safe'),'Unexpected storage access')
  assert([...writes].every(k=>k===storage||k===storage+'.safe'))
  pass('recovery from invalid JSON and invalid settings, independent storage')
}
{
  for(const together of [true,false]){
    const map=makeTeams(1,2,together)
    assert.equal(map[1]===map[2],together)
    const lines=drivers.map((_,driver)=>({driver,points:7,wins:0,last:driver+1}))
    const table=rankTeams(lines,map)
    assert.equal(table.length,5)
    assert(table.every(t=>t.members.length===3&&t.points===21))
    assert.equal(table[0].i,map[0])
    lines.at(-1).wins=1
    assert.equal(rankTeams(lines,map)[0].i,map.at(-1))
  }
  store.clear()
  const data=preferences()
  data.mode=10;data.duo='teams'
  const race=new Race(entry(data,true))
  assert.throws(()=>record(data,race),/Unfinished/)
  race.retire(0)
  assert(!race.finished)
  race.retire(1)
  assert(race.finished&&!classify(race).success)
  const receipt=record(data,race)
  assert.equal(receipt.score.sum,0)
  assert.equal(receipt.cup.round,1)
  assert.equal(record(data,race),receipt)
  persist(data)
  const again=preferences()
  assert.equal(cupRound(again,true)?.round,1)
  assert.equal(entry(again,true).track,receipt.cup.tracks[1])
  assert(!cupRound(again,false))
  assert.equal(pairTarget>0,true)
  pass('five equal teams, tie rules, withdrawals and championship restart')
}
store.clear()
let data=preferences()
const finish=(race,two)=>{
  // Drive through ordinary seat commands only. Do not edit positions,
  // collision state, medals or finish order.
  const recorder=race.recorder=new Recorder(race,12)
  const event=(type,value,i)=>recorder.event(race,type,value,i)
  const axes=race.players.map((_,i)=>({gas:i?.89:.96,steer:0,boost:false}))
  let frames=0
  while(!race.finished&&race.time<330){
    for(const [i,p] of race.players.entries()){
      const x=axes[i]
      x.boost=p.nitro>.53&&p.fwd>24&&Math.abs(race.course.curve(p.s+27))<.003
      x.steer=Math.sin(.38*race.time+i*2.7)*.133
      if(p.bag.length&&frames%87===i)race.activate(p)
    }
    race.update(1/30,two?axes:axes[0],event)
    frames++
  }
  assert(race.finished&&race.players.every(p=>p.finished>0&&!p.out),'Did not reach the finish')
  assert.equal(recorder.duration,race.time)
  const before=json(race.grid.map(v=>[v.rank,v.s,v.u,v.finished,v.bag,v.wheelTurn]))
  const out=recorder.snapshot(race)
  for(const t of [0,race.time*.42,recorder.best?.start??0,race.time]){
    recorder.sample(out,t)
    assert(out.players.every(p=>Number.isFinite(p.s+p.u+p.rpm+p.heading)))
  }
  for(const [i,p] of race.players.entries()){
    const sampled=out.players[i]
    assert.equal(p.rank,sampled.rank)
    assert(Math.abs(p.s-sampled.s)<.0001)
    assert(Math.abs(p.finished-sampled.finished)<.0001)
    assert.deepEqual(p.bag,sampled.bag)
    assert.deepEqual(p.wheelTurn,sampled.wheelTurn)
  }
  assert.equal(json(race.grid.map(v=>[v.rank,v.s,v.u,v.finished,v.bag,v.wheelTurn])),before)
  assert(recorder.frames.length<=recorder.limit)
  return recorder.highlights.length
}
for(const two of [false,true]){
  const list=two?result.pair:result.solo
  const other=json(book(data,!two))
  assert.equal(awards(book(data,two)).done,0)
  for(const stage of events){
    const id=stage.id
    assert.equal(awards(book(data,two)).done,id)
    if(id)assert(book(data,two)[id-1]>=1)
    data.duo=two?['versus','coop','teams'][id%3]:'versus'
    data.together=id%2===0
    const unlocked=awards(book(data,two))
    for(const [i,p] of (two?data.pair:[data]).entries()){
      Object.assign(p,profiles[0],{steering:0,car:(id+i)%unlocked.garage,paint:(id+i)%unlocked.paints})
    }
    const race=new Race(entry(data,two,id))
    assert.equal(race.course.id,stage.rules.track)
    assert.equal(race.opt.mode,stage.rules.mode)
    assert.equal(race.players.length,two?2:1)
    assert.equal(race.grid.length,15)
    assert.equal(new Set(race.grid.map(v=>v.driver)).size,15)
    assert.equal(race.rivals.length,two?13:14)
    const rival=focusRival(stage,race.players.map(p=>p.driver))
    assert(race.rivals.some(v=>v.driver===rival))
    assert(race.players.every(p=>p.model<unlocked.garage&&p.paint<unlocked.paints))
    const highlights=finish(race,two)
    const receipt=record(data,race,id),earned=receipt.prize
    assert(earned.level>=1&&earned.level<=3)
    assert.equal(earned.earned,earned.level)
    assert.equal(earned.rival,rival)
    const once=json(data)
    assert.equal(record(data,race,id),receipt)
    assert.equal(award(book(data,two),race,id).earned,0)
    assert.equal(json(data),once,'Repeated receipt mutated progress')
    persist(data)
    data=preferences()
    const progress=awards(book(data,two))
    assert.equal(progress.done,id+1)
    assert.equal(progress.stars,list.reduce((s,item)=>s+item.medal,0)+earned.level)
    assert.equal(json(book(data,!two)),other)
    assert.equal(progress.stickers.filter(Boolean).length,Math.floor((id+1)/4))
    const item={stage:id+1,road:race.course.id,mode:race.opt.mode,medal:earned.level,stars:progress.stars,
      unlocks:[progress.garage,progress.paints],laps:race.opt.laps,highlights,
      finished:race.players.map(p=>round(p.finished)),ranks:race.players.map(p=>p.rank)}
    if(two)item.rules=data.duo
    list.push(item)
    if(id%4===3)console.log(two?'pair':'solo',id+1,'events,',progress.stars,'stars')
  }
  const progress=awards(book(data,two))
  assert(progress.stickers.every(Boolean))
  assert.equal(progress.garage,cars.length)
  assert.equal(progress.paints,paints.length)
  pass((two?'pair':'solo')+' 24 events, full finish, replay, reload and idempotent rewards')
}
assert.equal(result.solo.length+result.pair.length,48)
assert.equal(result.pair.flatMap(x=>x.finished).length,48)
assert([...writes].every(k=>k===storage||k===storage+'.safe'))
if(edition.public)assert([...reads].every(k=>k===storage||k===storage+'.safe'))
mkdirSync('qa/v6',{recursive:true})
result.pass=true
writeFileSync('qa/v6/accept.json',JSON.stringify(result,null,2))
console.log('PASS all 48 events')

