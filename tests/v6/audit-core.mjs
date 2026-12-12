// Independent acceptance tests. No real device, browser profile or
// network access. Only aggregate values, never identities or game saves.
import assert from 'node:assert/strict'
import {mkdirSync,writeFileSync} from 'node:fs'
import {Race} from '../../src/race.js'
import {Recorder} from '../../src/replay.js'
import {RenderState} from '../../src/render-state.js'
import {Input} from '../../src/input.js'
import {cars} from '../../src/config.js'
import {edition} from '../../src/drivers.js'
import {storage,preferences,persist,entry,record,cupRound} from '../../src/season.js'
import {classify} from '../../src/tour.js'

const store=new Map(),reads=[]
const put=(key,v)=>store.set(key,JSON.stringify(v))
Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{
 getItem:k=>{reads.push(k);return store.get(k)??null},
 setItem:(k,v)=>store.set(k,String(v)),
 removeItem:k=>store.delete(k)
}})
const cases=[]
async function test(name,fn){
 const result={name}
 try{result.details=await fn();result.pass=true}
 catch(e){result.pass=false;result.message=String(e.message).split('\n')[0].slice(0,130)}
 console.log(result.pass?'PASS':'FAIL',name,result.message||'')
 cases.push(result)
}
const tick=1/120
const pair=[{player:1,car:3,paint:0,steering:0},{player:2,car:6,paint:2,steering:0}]
const race=(o={})=>new Race({mode:4,players:pair,laps:1,...o})
const close=(a,b,tol=1e-4)=>assert(Math.abs(a-b)<tol,'Float precision exceeded')
await test('device authority and edge deduplication',()=>{
 const win=new EventTarget(),bridge=new EventTarget(),emits=[],links=[]
 let pads=[],browserPulses=0,nativePulses=0
 const hardware=(index,id='Pad')=>({index,id,connected:true,axes:[0,0,0,0],buttons:Array.from({length:17},()=>({pressed:false,value:0})),
    vibrationActuator:{playEffect:async()=>browserPulses++}})
 const native={x:-.98,y:0,spin:0,gas:1,brake:0,buttons:Array(16).fill(false)}
 const btn=(p,i,n)=>{p.buttons[i]={pressed:n>.5,value:n}}
 bridge.postMessage=()=>nativePulses++
 win.chrome={webview:bridge}
 globalThis.window=win
 Object.defineProperty(globalThis,'navigator',{configurable:true,value:{getGamepads:()=>pads}})
 const input=new Input((action,device)=>emits.push([action,device]),(on,device)=>links.push([on,device]),()=>{})
 const key=(kind,code)=>{const e=new Event(kind);Object.defineProperty(e,'code',{value:code});win.dispatchEvent(e)}
 const update=()=>bridge.dispatchEvent(new MessageEvent('message',{data:{type:'xinput',pad:native}}))
 const pad=hardware(3,'Steam virtual pad')
 const echo=hardware(2,'Physical device')
 pads=[pad,echo];update();input.poll()
 key('keydown','KeyW');key('keydown','KeyA')
 btn(pad,6,.86);btn(pad,3,1);pad.axes[0]=1;native.buttons[3]=true
 update();input.poll();input.poll()
 assert(input.read('keyboard').gas===1&&input.read('keyboard').steer===-1)
 const b=input.read('gamepad')
 assert(b.brake>.8&&b.steer>.9&&!b.gas)
 assert.equal(emits.filter(([k])=>k==='info').length,1)
 input.rumble(.2,.3,100,'keyboard');input.rumble(.2,.3,100,'gamepad')
 assert.equal(browserPulses,1);assert.equal(nativePulses,0)
 pads=[echo,pad];input.poll()
 assert.equal(emits.filter(([k])=>k==='info').length,1)
 assert.equal(input.read('gamepad').steer,1)
 win.dispatchEvent(new Event('blur'));input.poll()
 assert(!input.read('keyboard').gas&&!input.read('gamepad').brake)
 pads=[];input.poll()
 assert(!input.read('gamepad').gas)
 native.buttons[3]=false;native.x=0;native.gas=0;update();input.poll()
 native.buttons[3]=true;native.gas=.8;update();input.poll()
 assert.equal(emits.filter(([k])=>k==='info').length,2)
 assert(input.read('gamepad').gas>.7&&!input.read('keyboard').gas)
 input.rumble(.2,.3,90,'gamepad')
 assert.equal(nativePulses,1)
 return {browserPulses,nativePulses,buttonEdges:2,connectionTransitions:links.length}
})
await test('safe profile restores malformed JSON',()=>{
 store.clear();reads.length=0
 const safe=preferences();safe.track=8;safe.car=14;safe.tour.pair[3]=2
 put(storage+'.safe',safe);store.set(storage,'{!')
 const p=preferences()
 assert(p.track===8&&p.car===14&&p.tour.pair[3]===2,'Lost known good settings')
 if(edition.public)assert(reads.every(k=>k===storage||k===storage+'.safe'),'A private key was queried by public edition')
 return {public:edition.public}
})
await test('safe profile restores invalid but parseable record',()=>{
 store.clear()
 const safe=preferences();safe.track=9;safe.car=12;safe.tour.pair[3]=2
 put(storage+'.safe',safe);put(storage,{...safe,track:-2,car:30})
 const p=preferences()
 assert(p.track===9&&p.car===12&&p.tour.pair[3]===2,'Valid backup ignored for invalid track or vehicle')
 persist(p)
 const other=JSON.parse(store.get(storage+'.safe'))
 assert(other.track===9&&other.car===12,'Recovery overwrote a good backup with a bad one')
})
await test('invalid calibration and medal bounds',()=>{
 store.clear()
 const data=preferences()
 data.devices.gamepad.curve=100
 data.devices.keyPower=-40
 data.tour.solo[1]=-5
 data.tour.pair[2]=16
 data.pair[1].fov=179
 data.pair[0].assist=-2
 put(storage,data)
 const p=preferences()
 assert([0,1,2,3].includes(p.devices.gamepad.curve)&&p.devices.keyPower>0&&p.devices.keyPower<=100,'Invalid calibration accepted')
 for(const book of [p.tour.solo,p.tour.pair])assert(Object.values(book).every(i=>Number.isInteger(i)&&i>=0&&i<=3),'Invalid medal count accepted')
 assert(p.pair.every(x=>x.fov>=39&&x.fov<=69&&x.assist>=0&&x.assist<=3),'Invalid pair options accepted')
})
await test('one world across 30/60/120/144 Hz and both seats',()=>{
 const signatures=[]
 for(const hz of [30,60,120,144]){
   const r=race({track:9,mode:6,traffic:1})
   r.renderState=new RenderState(r)
   let previous=-Infinity,interpolated=0
   for(let frame=0;frame<6*hz;frame++){
     const side=frame<hz*3?1:-1
     r.update(1/hz,[{gas:.77,steer:side*.19},{gas:.99,steer:-side*.22}])
     const pose=r.renderState.sample()
     assert.equal(pose.players[0],pose.seats[0].p)
     assert.equal(pose.players[1],pose.seats[1].p)
     assert.equal(pose.grid[0],pose.seats[1].rivals[0])
     assert(Number.isFinite(pose.players[0].s+pose.players[1].u))
     if(hz===144&&pose.players[0].s!==previous)interpolated++
     previous=pose.players[0].s
   }
   if(hz===144)assert(interpolated>815,'Interpolation produced too few distinct frames')
   assert.equal(r.tick,720)
   signatures.push(JSON.stringify(r.grid.map(v=>[v.s,v.u,v.heading,v.crashes,v.nitro,v.gear,v.rank])))
 }
 assert.equal(new Set(signatures).size,1)
 return {ticks:720,refresh:[30,60,120,144]}
})
await test('sprint replay after traffic replacement',()=>{
 const r=race({mode:0,track:0,traffic:2})
 const initial=r.traffic.map(v=>({...v}))
 const rec=r.recorder=new Recorder(r)
 for(let i=0;i<30*23;i++)r.update(1/30,[{gas:1},{gas:1}],(type,value,i)=>rec.event(r,type,value,i))
 const restored=rec.sample(rec.snapshot(r),0)
 const recycled=initial.filter((v,j)=>v.key!==r.traffic[j].key)
 assert(recycled.length>0,'Expected at least one replaced traffic slot')
 const bad=initial.filter((v,j)=>['key','type','len','width','color','tint','way'].some(k=>v[k]!==restored.traffic[j][k]))
 assert(!bad.length,'Traffic identity differs in '+bad.length+' of '+initial.length+' starting slots')
 return {recycled:recycled.length,traffic:initial.length}
})
await test('bounded replay keeps exact first, mid and last poses',()=>{
 const r=race({mode:6,track:3,traffic:1})
 const rec=r.recorder=new Recorder(r,.85)
 const first=r.grid.map(v=>[v.s,v.u])
 const snapshot=[]
 for(let i=0;i<30*25;i++){
   r.update(1/30,[{gas:.9,steer:.13},{gas:.94,steer:-.11}],(type,value,i)=>rec.event(r,type,value,i))
   if(i===359)for(const p of r.grid)snapshot.push([p.s,p.u,p.wheelTurn[1]])
 }
 r.retire(0);r.retire(1)
 assert(r.finished&&r.time===25&&rec.duration===25)
 const before=JSON.stringify(r.grid.map(v=>[v.s,v.u,v.rank,v.bag,v.wheelTurn]))
 assert(rec.frames.length<=rec.limit&&rec.skip>1)
 const out=rec.snapshot(r)
 rec.sample(out,0);out.grid.forEach((v,i)=>{close(v.s,first[i][0]);close(v.u,first[i][1])})
 rec.sample(out,12);out.grid.forEach((v,i)=>{close(v.s,snapshot[i][0]);close(v.u,snapshot[i][1]);close(v.wheelTurn[1],snapshot[i][2])})
 rec.sample(out,rec.duration)
 out.grid.forEach((v,i)=>{close(v.s,r.grid[i].s);close(v.u,r.grid[i].u);close(v.wheelTurn[1],r.grid[i].wheelTurn[1])})
 for(let i=0;i<120;i++)rec.sample(out,rec.duration*(1-i/120))
 assert.equal(JSON.stringify(r.grid.map(v=>[v.s,v.u,v.rank,v.bag,v.wheelTurn])),before)
 return {samples:rec.frames.length,max:rec.limit,skip:rec.skip,seconds:rec.duration}
})
await test('restart a team cup, record once, keep both personal times',()=>{
 store.clear()
 let data=preferences()
 data.mode=10;data.laps=1;data.duo='teams';data.together=true
 data.pair.forEach(p=>{p.steering=0;p.assist=3;p.autoGas=true;p.manual=false})
 let rounds=0
 for(let round=0;round<4;round++){
   const r=new Race(entry(data,true))
   assert.equal(r.players.length,2)
   assert.equal(r.grid.length,15)
   while(!r.finished&&r.time<300)r.update(1/30,[{gas:.87},{gas:.92}])
   assert(r.finished&&r.players.every(p=>p.finished),'Team did not finish')
   const receipt=record(data,r)
   const saved=JSON.stringify(data)
   assert.equal(receipt,record(data,r))
   assert.equal(JSON.stringify(data),saved)
   for(const p of r.players)assert(Object.values(data.records).includes(p.finished),'Personal time overwritten')
   assert.equal(receipt.score.teams.length,5)
   assert.equal(classify(r).teams.flatMap(t=>t.members).length,15)
   rounds++;persist(data);data=preferences()
   if(round<3)assert.equal(cupRound(data,true)?.round,round+1)
 }
 assert.equal(Object.keys(data.trophies).length,1)
 assert(!cupRound(data,true))
 return {rounds,personalRecords:Object.keys(data.records).length}
})
mkdirSync('qa/v6',{recursive:true})
const result={source:'Node.js, synthetic events and in-memory storage',passed:cases.filter(c=>c.pass).length,total:cases.length,cases}
writeFileSync('qa/v6/audit-core.json',JSON.stringify(result,null,2))
if(result.passed!==result.total)process.exitCode=1

