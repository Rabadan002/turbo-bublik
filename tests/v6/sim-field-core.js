// Headless Edge verification. Run the exact camera spring, projection and
// HUD label layout. No WebGL drawing or FPS estimates in this test.
import * as T from 'three'
import {Race} from '../../src/race.js'
import {Input} from '../../src/input.js'
import {Chase} from '../../src/chase.js'
import {View,setPosition} from '../../src/view.js'
import {RenderState} from '../../src/render-state.js'
import {cars,routes,clamp} from '../../src/config.js'
import {cornerLimit} from '../../src/physics.js'

const {abs,min,max,sin,round}=Math
const n=x=>Math.round(x*1000)/1000
const check=(condition,why)=>{if(!condition)throw Error(why)}
const seats=w=>w.seats??[w]
const points=[25,20,16,13,11,10,9,8,7,6,5,4,3,2,1]
const noop=()=>{}
let race,input
const down=new Set()
const pad={axes:[0,0,0,0],buttons:Array.from({length:18},()=>({pressed:false,value:0})),id:'Test controller',index:1,connected:true}
function key(code,state){
  if(!!state===down.has(code))return
  window.dispatchEvent(new KeyboardEvent(state?'keydown':'keyup',{code}))
  if(state)down.add(code);else down.delete(code)
}
function button(i,v){
  pad.buttons[i].value=Number(v);pad.buttons[i].pressed=v>.5
}
function pairInput(world,frame,style){
  if(!input){
    Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>[null,pad]})
    input=new Input((action,device)=>{
      const index=device==='keyboard'?0:1
      if(action==='use'||action==='dUp')race.activate(race.players[index])
      if(action==='cycle'||action==='dDown')race.cycle(index)
      if(action==='choose'&&race.recover(index))race.rescues[index]++
    },noop,noop)
  }
  const [a,b]=world.seats,t=world.time,c=world.course
  const p=a.p,fast=style==='fast'
  const pace=cornerLimit(c,p,a.driver,fast?68:style==='calm'?46:54,fast?.99:.91)
  const target=sin(t*.43)*3.2
  // Produce real key transitions rather than injecting analogue steering
  // into a keyboard profile. Short taps follow the measured steering rack.
  const k=c.curve(p.s+max(8,p.v*.36))
  const steer=clamp((target-p.u)*.12-.082*p.cross+(a.opt.assist===1?k*27:0),-.9,.9)
  key('KeyW',pace>p.v-.5)
  key('KeyS',p.v>pace+1.6)
  key('KeyA',steer<p.steer-.054&&steer<-.05)
  key('KeyD',steer>p.steer+.054&&steer>.05)
  key('ShiftLeft',t>4&&t%15<1.38&&pace-p.v>2)
  key('KeyX',frame%123===30)
  key('KeyZ',frame%245===21)
  key('KeyG',a.idle>2.5&&p.escape===0&&abs(p.heading)>.9&&frame%150===0)
  const second=b.p,v=second.v
  const aim=style==='calm'?0:sin(t*.56)*3.1
  pad.axes[0]=clamp((aim-second.u)*.19-second.cross*.067,-.86,.86)
  const straight=cornerLimit(c,second,b.driver,56,.9)
  button(7,style==='calm'?0:clamp((straight-v)*.5,0,1))
  button(6,style==='fast'&&t%23>22.66?.31:0)
  button(0,t>4&&t%16<1.09&&straight-v>2)
  button(12,frame%135===5)
  button(13,frame%229===18)
  input.poll()
  return [input.read('keyboard'),input.read('gamepad')]
}
function singleInput(r,style){
  const c=r.course,p=r.p,t=r.time,input={}
  // Exact v5 five-style schedule, 60 polls/s.
  if(style!=='child'){
    const fast=style==='fast'
    const pace=cornerLimit(c,p,r.driver,fast?74:style==='calm'?37:56,fast?1:.92)
    const target=style==='calm'?3:Math.sin(t*.43)*5
    input.gas=clamp(.27+(pace-p.v)*.32,0,1)
    input.brake=clamp((p.v-pace)*.3,0,1)
    input.steer=clamp((target-p.u)*.22-.05*p.cross,-.97,.97)
    input.boost=fast&&pace>p.v+6
    if(style==='erratic'){
      input.hand=t%15>14.45
      if(t%15>14)input.steer=Math.sin(t*.33)>.1?1:-1
      if(t%40>38)input.brake=.8
    }
    if(r.pickups.length&&p.bag.length&&t%2<.02)r.activate()
  }
  return input
}
function makeCamera(world,seat,layout){
  const aspect=layout==='horizontal'?32/9:layout==='vertical'?8/9:16/9
  const camera=new T.PerspectiveCamera(54,aspect,.121,770),follow=new Chase(seat.p)
  const view=Object.create(View.prototype)
  const vehicles=world.grid.map(v=>Object.assign(new T.Object3D(),{dimensions:[v.width,cars[v.model].height,v.len]}))
  const tags=seat.rivals.map(()=>document.createElement('span'))
  const eye={camera,follow,notice:{textContent:''},mirror:{},subject:seat}
  Object.assign(view,{camera,follow,layout,vehicles,rivals:vehicles.slice(1),notice:eye.notice,car:vehicles[0],intro:0})
  const seen=new Set(),stats={frames:0,total:0,group:0,blank:0,different:0}
  return {stats,step(sample,time,record){
    eye.subject=sample
    follow.pose(camera,sample,0,false,1/60,time)
    if(!record)return
    camera.updateProjectionMatrix();camera.updateMatrixWorld()
    for(const v of sample.grid)setPosition(vehicles[v.index],world.course,v)
    if(view.placeLabels)view.placeLabels(eye,tags,false)
    else view.labels(sample,tags,false)
    const labels=tags.flatMap((tag,i)=>tag.hidden?[]:[sample.rivals[i].driver])
    for(const id of labels)seen.add(id)
    stats.frames++;stats.total+=labels.length
    if(labels.length>=3&&labels.length<=6)stats.group++
    if(!labels.length)stats.blank++
    stats.different=seen.size
  }}
}
function monitor(world,seat,layout,index){
  const cam=makeCamera(world,seat,layout)
  const met=new Map(),history=[],recoveries=[]
  let samples=0,activeSamples=0,alone=0,pack=0,front=0,near=0,encounters=0,repeats=0,recovery=null,last=0
  let maxAlone=0,empty=0,leaders=0,leader=world.leader,lastContact=null
  return {
    step(sample,frame){
      if(seat.p.out||seat.p.finished)return
      cam.step(sample,world.time,frame%60===0)
      if(world.leader!==leader){leader=world.leader;leaders++}
      if(frame%6)return
      const p=seat.p,c=world.course
      if(p.crashes>last){
        if(p.fwd<10&&recovery===null)recovery=world.time
        lastContact=n(world.time)
        last=p.crashes
      }
      if(recovery!==null&&p.fwd>=10){recoveries.push(n(world.time-recovery));recovery=null}
      let ahead=0,close=0,minimum=Infinity
      for(const v of seat.rivals){
        if(v.out||v.finished)continue
        const gap=c.gap(v.s,p.s),metres=abs(gap)
        check(Number.isFinite(gap),'position')
        minimum=min(minimum,metres)
        if(metres<60)close++
        if(gap>0&&gap<60)ahead++
        if(metres<20&&!met.get(v.driver)){
          encounters++;if(met.has(v.driver))repeats++
          met.set(v.driver,true)
        }else if(metres>42&&met.has(v.driver))met.set(v.driver,false)
      }
      samples++;near+=close;front+=ahead
      if(Number.isFinite(minimum))activeSamples++
      if(close>=3)pack++
      if(!close){alone++;empty++;maxAlone=max(empty,maxAlone)}else empty=0
      if(frame%60===0)history.push([n(world.time),n(p.s),n(p.fwd),p.rank,close,ahead,n(minimum)])
    },
    finish(){
      const p=seat.p,visible=cam.stats
      check(visible.frames>=60&&visible.different>0,'insufficient label samples '+JSON.stringify(visible))
      return {index,driver:p.driver,model:p.model,steering:seat.opt.steering,slot:p.slot??null,
        result:p.rank,points:points[p.rank-1],finished:n(p.finished),hits:seat.hits,crashes:p.crashes,
        passes:seat.familyPasses,lost:seat.overtaken,leaders,encounters,repeats,
        samples,activeSamples,pack,avgNear:n(near/samples),ahead:n(front/samples),threePct:n(100*pack/samples),
        threePctLegacy:n(100*pack/activeSamples),
        aloneSec:alone/10,maxAloneSec:maxAlone/10,recoveries,unresolved:recovery!==null,lastContact,
        items:p.used,rescues:world.rescues[index],drift:n(seat.driftScore),visible:{...visible,mean:n(visible.total/visible.frames)},
        history}
    }
  }
}
window.runField=({opts,style})=>{
  race=new Race(opts)
  race.rescues=[0,0]
  const world=race,duo=!!opts.players,layout=duo?opts.split:'solo'
  if(duo){
    for(const code of down)key(code,false)
    for(let i=0;i<pad.buttons.length;i++)button(i,0)
    pad.axes[0]=0
    input?.poll()
  }
  check(world.grid.length===15&&new Set(world.grid.map(v=>v.driver)).size===15,'identity')
  const observers=seats(world).map((s,i)=>monitor(world,s,layout,i)),recoveries=[],unresolved=new Map()
  const crashes=new Map()
  world.renderState=new RenderState(world)
  let frame=0,impact=0,rear=0
  const collide=world.collide
  world.collide=(a,b,f)=>{
    if(a.driver!=null||b.driver!=null)impact++
    if(a.way===-1||b.way===-1)rear++
    collide(a,b,f)
  }
  while(!world.finished&&world.time<300){
    frame++
    const cmd=duo?pairInput(world,frame,style):singleInput(world,style)
    world.update(1/60,cmd)
    const sampled=world.renderState.sample()
    for(const [i,seat] of seats(sampled).entries())observers[i].step(seat,frame)
    if(frame%6)continue
    for(const v of world.rivals){
      if(v.finished||v.out)continue
      if(v.crashes>(crashes.get(v)||0)){
        crashes.set(v,v.crashes)
        if(v.fwd<10&&!unresolved.has(v))unresolved.set(v,world.time)
      }
      if(unresolved.has(v)&&v.fwd>=10){recoveries.push(n(world.time-unresolved.get(v)));unresolved.delete(v)}
    }
  }
  check(world.finished&&seats(world).every(s=>s.p.finished),'timeout '+JSON.stringify([opts,seats(world).map(s=>[s.p.s,s.p.fwd,s.p.heading,s.p.u,s.p.finished])]))
  const total=key=>world.rivals.reduce((sum,o)=>sum+(o.brain[key]||0),0)
  const players=observers.map(m=>m.finish())
  const ai={attempts:total('attacks'),passes:total('passes'),aborts:total('aborts'),
    retries:total('retries'),defences:total('defences'),learned:total('learned'),
    recoveries,unresolved:unresolved.size}
  return {opts,style,layout,time:n(world.time),players,points:players.reduce((s,p)=>s+p.points,0),
    ai,impact,oncoming:rear,changes:world.changes,order:world.order.map(o=>o.driver)}
}
