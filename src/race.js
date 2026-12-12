import {cars,Course,random,clamp,challenge,difficulty,normalize,abilities,profiles} from './config.js'
import {drive,fresh} from './physics.js'
import {contacts} from './contacts.js'
import {drivers,rivals} from './drivers.js'
import {Flow} from './flow.js'
import {DriverSeat} from './driver-seat.js'
import {loadMemory,learnContact} from './opponent-memory.js'
import {brain,steerBot} from './peloton.js'

const {abs,min,max,hypot,sin,cos,floor,round}=Math
const status=['itemWait','turbo','superBoost','shield','immune','grippy','repair','pulse']
const step=1/120
const noop=()=>{}
const emptyInput=Object.freeze({})
// Personal controls may override the selected profile, never the race rules.
function person(global,settings,index){
  if(!settings)return global
  const player=settings.player??settings.driver??(index?0:global.player)
  const steering=settings.steering??settings.profile??(index?0:global.steering)
  const favorite=global.favorites?.[player]??drivers[player]
  if(!favorite||!profiles[steering])throw new RangeError('Driver or profile')
  const car=settings.car??(index||player!==global.player?favorite.car:global.car)
  const paint=settings.paint??settings.color??(index||player!==global.player?favorite.paint:global.paint)
  const opt={...global,...profiles[steering],...settings,player,car,paint,steering}
  for(const key of ['track','mode','weather','day','laps','loop','count','traffic','rotation','bonuses','teams','duo','players'])opt[key]=global[key]
  opt.driftTurbo=opt.driftReward===2||opt.driftReward===1&&(opt.bonuses||opt.mode===2)
  if(steering===4){opt.assist=0;opt.esc=false}
  return opt
}
function vehicle(driver,index,options,slot,person){
  const favorite=options.favorites?.[driver]??drivers[driver]
  const model=person?.car??favorite.car,paint=person?.paint??favorite.paint
  const car=cars[model]
  if(!car)throw new RangeError('Car')
  const col=slot%3,row=floor(slot/3)
  return {...fresh(),model,driver,index,paint,mass:car.mass,width:car.width,len:car.length,
    seat:person?index:-1,human:!!person,slot,team:options.teams?.[driver]??-1,damageMode:person?.damage??options.damage,
    key:person?(index?'player2':'player'):'r'+driver,s:options.count===1?0:-row*8.15-col*1.63,
    u:options.count===1?2.16:(col-1)*5.45+(row%2?-.83:.83),bag:[],selected:0,itemWait:0,pulse:0,repair:0,
    errors:0,slides:0,used:0,crashes:0,lap:1,lapStart:0,lapTimes:[],finished:0,out:0,rank:slot+1}
}
const finishOrder=(a,b)=>{
  if(a.out||b.out)return (b.out||Infinity)-(a.out||Infinity)||a.driver-b.driver
  // The actual sub-step time decides a photo finish. A true simultaneity
  // cannot favour a device or menu slot. Keep an explicit tie marker.
  if(a.finished||b.finished)return (a.finished||Infinity)-(b.finished||Infinity)||a.driver-b.driver
  return b.s-a.s||a.slot-b.slot
}

export class Race{
  constructor(options={}){
    const base=normalize(options)
    const slots=Array.isArray(base.players)&&base.players.length?base.players.slice(0,2):[null]
    if(slots.length>1)base.count=challenge(base.mode,base.difficulty).grid?drivers.length:2
    const people=slots.map((settings,index)=>person(base,settings,index))
    const opt=this.opt=people[0]
    const ids=people.map(o=>o.player)
    if(new Set(ids).size!==ids.length)throw new RangeError('Select different drivers')
    if(opt.steering===4){opt.assist=0;opt.esc=false}
    this.course=new Course(opt.track,opt)
    this.mode=challenge(opt.mode,opt.difficulty)
    this.difficulty=difficulty[opt.difficulty]
    this.steering=opt.steering
    this.driver=cars[opt.car]
    this.team=[...ids,...rivals(opt.player,opt.rotation,drivers.length).filter(id=>!ids.includes(id))].slice(0,opt.count)
    this.memory=loadMemory(opt.memory)
    this.rng=random(15097+opt.track*41+opt.mode*59+opt.rotation*7)
    this.time=0;this.tick=0;this.acc=0;this.finished=false
    this.total=this.course.length*opt.laps
    this.emit=noop;this.nextOut=24;this.left=opt.count;this.changes=0
    const start=floor(opt.count*.58)
    const positions=Array.from({length:opt.count},(_,i)=>i)
    // Alternate the front row on rematch. Optional explicit slots make
    // practice starts possible without changing the order of the drivers.
    const requested=ids.length===1?[start]:opt.rotation%2?[start-4,start]:[start,start-4]
    const chosen=people.map((o,i)=>{
      const preferred=Number.isInteger(o.startSlot)?o.startSlot:requested[i]
      const at=positions.indexOf(preferred)
      return positions.splice(at<0?0:at,1)[0]
    })
    this.grid=this.team.map((id,i)=>vehicle(id,i,opt,chosen[i]??positions.shift(),people[i]))
    this.players=this.grid.slice(0,people.length)
    this.p=this.player=this.players[0]
    this.rivals=this.grid.slice(people.length)
    this.order=this.grid.slice().sort(finishOrder)
    this.leader=this.order[0];this.leadSince=0
    this.ai={...opt,...profiles[1],damage:opt.damage}
    for(const r of this.rivals)r.brain=brain(this,r)
    this.flow=new Flow(this)
    this.traffic=this.flow.cars
    this.bodies=[...this.grid,...this.traffic]
    this.seats=this.players.map((p,i)=>new DriverSeat(this,p,people[i],i))
    this.others=this.seats[0].others
    this.pickups=[]
    if(opt.bonuses){
      const length=this.course.loop?this.course.length:this.mode.duration?9000:this.total
      for(let j=0,s=83;s<length-62;j++,s+=167+round(this.rng()*54)){
        for(let i=0;i<5;i++)this.pickups.push({s,u:(i-2)*4.3+(j%2?.8:-.8),type:(j*5+i+opt.track)%7,cool:0})
      }
    }
    this.collide=(a,b,strength)=>{
      this.hit(a,strength);this.hit(b,strength)
      if(a.human&&b.brain)learnContact(this,b,a)
      if(b.human&&a.brain)learnContact(this,a,b)
      if(a.way&&b.human)a.passedMask|=1<<b.seat
      if(b.way&&a.human)b.passedMask|=1<<a.seat
    }
  }
  recover(index=0){return this.seats[index]?.recover()}
  hit(a,strength){
    if(a.driver==null||a.immune>0||a.finished||a.out)return
    a.crashes++
    const seat=this.seats[a.seat]
    if(!seat||a.shield>0)return
    seat.hits++;seat.resetCombo()
    seat.emit('hit',strength)
  }
  cycle(index=0){
    const p=this.players[index]
    if(!p||this.finished||p.out||p.finished)return
    if(p.bag.length>1)p.selected=(p.selected+1)%p.bag.length
  }
  activate(a=this.p,index){
    if(typeof a==='number')a=this.players[a]
    if(!a||a.out||a.finished)return false
    index??=a.selected
    if(this.finished||a.itemWait>0||a.bag[index]==null)return false
    const type=a.bag.splice(index,1)[0]
    a.selected=0;a.itemWait=a.human?.42:1.55;a.used++
    if(type===0)a.turbo=2.2
    if(type===1)a.shield=6
    if(type===2){a.repair=3.5;a.shield=max(a.shield,1.3)}
    if(type===3){
      a.pulse=.7
      for(const o of this.grid){
        if(o===a||o.out||o.finished||o.shield>0||o.immune>0||a.team>=0&&o.team===a.team)continue
        const ds=this.course.gap(o.s,a.s),du=o.u-a.u,d=hypot(ds,du)
        if(d>17||d<.01)continue
        const push=(1-d/17)*min(9,12400/o.mass)/d
        o.v+=push*(du*sin(o.heading)+ds*cos(o.heading)*.63)
        o.lat+=push*(du*cos(o.heading)-ds*sin(o.heading)*.63)
        o.impact=max(o.impact,.13)
      }
    }
    if(type===4)a.immune=3.8
    if(type===5)a.grippy=7
    if(type===6)a.superBoost=3.45
    if(a.human)this.seats[a.seat].emit('use',abilities[type])
    return true
  }
  powerups(dt){
    if(!this.pickups.length)return
    const c=this.course
    for(const obj of this.pickups){
      if(obj.cool>0){obj.cool=max(0,obj.cool-dt);continue}
      for(const v of this.grid){
        if(v.out||v.finished||v.bag.length===3||abs(obj.u-v.u)>1.95||abs(c.gap(obj.s,v.s))>2.45||v.air>2.2)continue
        v.bag.push(obj.type);obj.cool=3.1
        if(v.human)this.seats[v.seat].emit('pickup',abilities[obj.type])
        break
      }
    }
  }
  retire(index=0){
    const p=this.players[index]
    if(!p||this.finished||p.out||p.finished)return false
    p.out=max(this.time,Number.EPSILON)
    this.left--
    this.standings(0)
    if(this.finished)this.recorder?.capture(this)
    return true
  }
  standings(dt){
    const {course:c,mode:m}=this
    const laps=!(m.knockout||m.free||m.duration)
    for(const v of this.grid){
      if(v.out||v.finished)continue
      const line=c.length*v.lap
      // Only a forward passage of the next *unwrapped* line earns a lap.
      if(dt>0&&v.s>=line&&v.before<line&&!v.reverse&&v.v>=0&&v.fwd>=0){
        const time=max(Number.EPSILON,this.time-dt*(v.s-line)/max(.000001,v.s-v.before))
        v.lapTimes.push(time-v.lapStart);v.lapStart=time
        if(laps&&v.lap>=this.opt.laps)v.finished=time
        else{
          v.lap++
          if(v.human&&laps)this.seats[v.seat].say(v.lap===this.opt.laps?'Последний круг!':'Круг '+v.lap,true)
        }
      }
    }
    this.order.sort(finishOrder)
    for(let i=0;i<this.order.length;i++){
      const v=this.order[i]
      v.rank=i+1
      if(v.finished&&i&&this.order[i-1].finished===v.finished)v.tied=this.order[i-1].tied=true
    }
    if(this.order[0]!==this.leader&&this.time-this.leadSince>.58){
      this.leader=this.order[0];this.leadSince=this.time;this.changes++
      if(this.time>6)for(const seat of this.seats)if(!seat.finished)
        seat.say(this.leader===seat.p?'Ты лидируешь!':drivers[this.leader.driver].name+' лидирует!')
    }
    if(m.knockout&&this.left>1&&this.time>=this.nextOut){
      const last=this.order[this.left-1]
      last.out=this.time;this.left--;this.nextOut+=12
      for(const seat of this.seats)seat.say(drivers[last.driver].name+' завершает заезд',true)
    }
    const timeout=m.duration&&this.time+1e-8>=m.duration
    const sole=m.knockout&&this.left===1
    let done=true,last=0
    for(const seat of this.seats){
      const p=seat.p
      seat.place=p.rank
      seat.goal=this.opt.mode===1?seat.passes:this.opt.mode===2?floor(seat.driftScore):p.rank
      if(p.finished||p.out||timeout||sole){
        if(!seat.arrived){
          seat.arrived=true;seat.adaptation=0
          if(!p.out)seat.progress=1
          seat.won=!p.out&&(m.duration?seat.goal>=m.target:!!m.grid&&p.rank===1)
          seat.emit('arrive',p)
        }
        last=max(last,p.finished||p.out||this.time)
      }else done=false
    }
    if(done&&!this.finished){
      this.finished=true
      if(!timeout&&!sole)this.time=last
      this.won=this.seats[0].won
      this.emit('finish',undefined,0)
    }
  }
  update(dt,input={},emit=noop){
    if(this.finished)return
    this.emit=emit
    // Integer ticks and a retained fractional remainder give identical input
    // streams the same state at 30, 60 and 120 fps, including shifts & timers.
    this.acc+=dt
    while(this.acc+1e-10>=step&&!this.finished){
      if(this.acc<2*step-1e-10)this.renderState?.capture()
      this.acc-=step;this.tick++;this.time=this.tick*step;this.simulate(step,input)
      if(this.tick%6===0||this.finished)this.recorder?.capture(this)
    }
  }
  simulate(dt,input){
    const {course:c}=this
    for(const seat of this.seats)seat.prepare(dt)
    this.flow.step(this,dt)
    for(const v of this.grid){
      if(v.out||v.finished)continue
      v.before=v.s
      if(v.driftBoost>0)v.driftBoost=max(0,v.driftBoost-dt)
      if(this.pickups.length){
        for(const timer of status)if(v[timer]>0)v[timer]=max(0,v[timer]-dt)
        if(v.repair>0)v.damage=max(0,v.damage-dt*.34)
      }
      const seat=this.seats[v.seat]
      if(!seat&&!v.boost)v.nitro=min(1,v.nitro+dt*(.034+v.draft*.095+v.drift*.09))
      const command=Array.isArray(input)?input[v.seat]:v.seat===0?input:null
      const control=seat?seat.childInput(command??emptyInput):steerBot(this,v,dt)
      if(drive(v,cars[v.model],c,control,seat?.opt??this.ai,dt))this.hit(v,abs(v.cross)+3)
    }
    contacts(this,dt,this.collide)
    this.powerups(dt)
    for(const seat of this.seats)if(!seat.finished)seat.scoreStep(dt)
    this.standings(dt)
  }
}

// Backwards-compatible, live first-seat counters for solo mode and tools.
for(const key of ['goal','place','run','score','close','passes','hits','familyPasses','combo','chain',
  'draft','slideTime','driftScore','driftLevel','charge','rewards','drifts','bestSlide','linkTime',
  'driftCombo','clean','gates','topSpeed','lastGate','nextGate','gateIndex','progress','adaptation',
  'pace','rush','idle','nextMessage','overtaken']){
  Object.defineProperty(Race.prototype,key,{get(){return this.seats[0][key]}})
}
