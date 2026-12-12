// One driver's scoring, assists and HUD. The race owns every physical body,
// pickup, contact and simulation clock. A seat never runs another simulation.
import {cars,clamp,difficulty} from './config.js'
import {drivers} from './drivers.js'
import {fresh} from './physics.js'
import {wakePower} from './tactics.js'
import {learnPass} from './opponent-memory.js'
const {abs,min,max,hypot,sign,floor,round}=Math

export class DriverSeat {
  constructor(world,p,opt,index){
    Object.defineProperty(this,'world',{value:world})
    this.p=p;this.opt=opt;this.index=index;this.driver=cars[p.model]
    this.steering=opt.steering;this.difficulty=difficulty[opt.difficulty]
    this.course=world.course;this.mode=world.mode;this.total=world.total
    this.grid=world.grid;this.order=world.order;this.traffic=world.traffic
    this.rivals=this.grid.filter(v=>v!==p)
    this.others=[...this.traffic,...this.rivals]
    this.ahead=this.grid.map(v=>v.s>p.s)
    this.warned=new Float64Array(this.grid.length)
    this.place=p.rank;this.goal=0;this.nextMessage=2;this.overtaken=0
    this.progress=0;this.adaptation=0;this.pace=0;this.rush=0;this.idle=0
    this.safeU=null;this.won=false
    this.run=0;this.score=0;this.close=0;this.passes=0;this.hits=0;this.familyPasses=0
    this.combo=1;this.chain=0;this.draft=0;this.slideTime=0;this.driftScore=0
    this.driftLevel=0;this.charge=0;this.rewards=[0,0,0];this.drifts=0;this.bestSlide=0;this.linkTime=0;this.driftCombo=1;this.clean=0
    this.gates=0;this.topSpeed=0;this.lastGate=0;this.nextGate=this.course.gates[0]??Infinity;this.gateIndex=0
  }
  get time(){return this.p.finished||this.p.out||this.world.time}
  get tick(){return this.world.tick}
  get left(){return this.world.left}
  get nextOut(){return this.world.nextOut}
  get changes(){return this.world.changes}
  get finished(){return !!(this.p.finished||this.p.out||this.world.finished)}
  emit(key,value){this.world.emit(key,value,this.index)}
  prepare(dt){
    const {p,mode:m}=this
    if(this.finished){this.adaptation=0;return}
    this.progress=clamp(m.knockout?this.time/(24+(this.grid.length-2)*12):m.duration?this.time/m.duration:p.s/this.total,0,1)
    this.idle=p.fwd<2?this.idle+dt:0
    this.adaptation=clamp((1-this.progress)/.18,0,1)*clamp((this.time-2)/2.8,0,1)*clamp(1-(this.idle-2)/4,0,1)
    this.pace+=(max(0,p.fwd)-this.pace)*dt*(this.time<8?1.65:.69)
    // Sustained speed and actual nitro use reveal a fast driver. Keep that
    // estimate through a short lift at turn-in, let it fade when they slow.
    const demand=clamp((p.fwd-55)/10+(p.boost?.64:0),0,1)
    this.rush+=(demand-this.rush)*dt*(demand>this.rush?.9:.18)
  }
  gain(amount){this.p.nitro=clamp(this.p.nitro+amount,0,1)}
  say(text,priority=false){
    if(priority||this.time>=this.nextMessage){
      this.emit('family',text);this.nextMessage=this.time+2.85
      return true
    }
  }
  recover(){
    if(this.finished)return
    const p=this.p,c=this.course
    let best=-Infinity,slot=p.u
    for(let u=-9;u<=9;u+=3){
      let safe=200
      for(const o of this.others){
        if(o.out||o.finished||abs(u-o.u)>(o.width+p.width)*.5+.68)continue
        const ds=c.gap(o.s,p.s),end=ds+o.speed*.58
        const free=ds*end<=0?0:min(abs(ds),abs(end))
        safe=min(safe,free-(o.len+p.len)*.5)
      }
      if(safe>best){best=safe;slot=u}
    }
    if(best<.4){this.say('Место занято • Попробуй ещё раз',true);return false}
    const {nitro,travel,distance,s,damage,dentEnd,dentSide}=p
    Object.assign(p,fresh(),{u:slot,s,nitro,distance,travel,damage,dentEnd,dentSide,impact:.14})
    this.world.renderState?.capture();this.resetCombo();return true
  }
  resetCombo(){
    this.driftLevel=this.charge=0
    this.combo=this.driftCombo=1;this.chain=this.run=this.slideTime=this.linkTime=0
  }
  overtakes(dt){
    const {p,course:c}=this
    if((this.chain-=dt)<=0)this.combo=1
    this.draft=0
    const bend=c.curve(p.s)
    for(const o of this.others){
      if(o.out||o.finished)continue
      const ds=c.gap(o.s,p.s),du=abs(p.u-o.u)
      if(ds>0&&ds<44)this.draft=max(this.draft,wakePower(p,o,ds,bend))
      if(o.driver!=null){
        const ahead=o.s-p.s
        const h=drivers[o.driver]
        const j=o.index
        if(this.ahead[j]&&ahead< -1.7){
          this.ahead[j]=false
          if(this.time<1.1)continue
          this.passes++;this.familyPasses++;this.gain(.073);this.score+=135
          this.say('Ты обогнал '+h.object+'!')
          this.emit('overtake',{driver:o.driver,delta:1,gap:du,side:sign(p.u-o.u)})
          if(o.brain){
            learnPass(this.world,o,p)
            o.brain.push=1.28+o.brain.style.aggression*1.72
          }
        }else if(!this.ahead[j]&&ahead>1.7){
          this.ahead[j]=true
          if(this.time<1.1)continue
          this.overtaken++
          this.emit('overtake',{driver:o.driver,delta:-1,gap:du,side:sign(p.u-o.u)})
          this.say(h.name+(h.female?' обошла тебя!':' обошёл тебя!'))
        }else if(ahead< -9&&ahead> -20&&o.speed>p.fwd+4&&this.time>this.warned[j]&&this.time>7){
          if(this.say(h.name+' догоняет!'))this.warned[j]=this.time+23
        }
        continue
      }
      if(ds<0&&ds> -4&&c.gap(o.before,p.before)>=0){
        if(o.way<0&&du<5.4&&du>2.14)this.emit('whoosh')
        if(o.way===1&&!(o.passedMask&(1<<this.index))&&!o.hit&&p.fwd>o.speed&&du<14){
          o.passedMask|=1<<this.index;o.passed=true;this.passes++
          const close=du-(p.width+o.width)*.5<1.51
          if(close)this.close++
          this.combo=this.chain>0?min(5,this.combo+1):1;this.chain=4.2
          const amount=(close?260:100)*this.combo
          this.score+=amount;this.gain(close?.18:.067)
          this.emit(close?'close':'pass',amount)
        }
      }
    }
    p.draft=this.draft
    this.gain((this.draft*.081+(p.boost?0:.009))*dt)
  }
  drifting(dt){
    const p=this.p,angle=abs(p.slip)
    if(this.linkTime>0)this.linkTime-=dt
    else if(!this.run)this.driftCombo=1
    if(angle>.124&&abs(p.rearSlip)>.096&&angle<1.22&&p.v>10&&p.fwd>7&&p.air<.06&&p.drift>.14&&!p.impact){
      if(!this.run){
        if(this.linkTime>0)this.driftCombo=min(5,this.driftCombo+1)
        this.drifts++;this.direction=sign(p.slip)
      }
      if(this.direction!==sign(p.slip)&&this.slideTime>.28){
        this.direction=sign(p.slip);this.driftCombo=min(5,this.driftCombo+1)
      }
      const pts=angle*p.v*dt*24*(1+min(.9,this.slideTime*.21))*(1+.33*(this.driftCombo-1))
      this.slideTime+=dt;this.run+=pts;this.score+=pts;this.driftScore+=pts;this.linkTime=1.74
      this.bestSlide=max(this.bestSlide,this.slideTime);this.gain(dt*.123)
      // Turbo Kart Rally's three-stage idea, charged by actual lateral
      // slip under load. A keypress, a spin or time in the air earns nothing.
      if(this.opt.driftTurbo){
        this.charge+=dt*clamp(angle*3.8,.58,1.28)*clamp(p.fwd/20,.62,1)
        const level=this.charge>=2.28?3:this.charge>=1.13?2:this.charge>=.46?1:0
        if(level>this.driftLevel){this.driftLevel=level;this.emit('apex',level)}
      }
    }else if(this.run>0&&this.linkTime<1.45){
      const clean=this.slideTime>.59&&angle<.1&&abs(p.heading)<.24&&p.fwd>14
      if(clean){
        if(this.driftLevel&&p.air<.02&&!p.impact&&!p.locked&&p.braking<.16){
          p.driftBoost=[0,.48,.92,1.52][this.driftLevel]
          this.rewards[this.driftLevel-1]++
          this.emit('boost')
        }
        const extra=this.run*.23
        this.driftScore+=extra;this.score+=extra;this.run+=extra;this.clean++
      }
      if(this.run>22)this.emit(clean?'clean':'drift',round(this.run))
      this.driftLevel=this.charge=this.run=this.slideTime=0
    }
  }
  childInput(input){
    const p=this.p,c=this.course
    // A small steering cue clears slow traffic when the child releases
    // the stick. A manual command, drift request or braking always wins.
    if(!this.traffic.length||this.opt.assist!==3||Math.abs(input.steer||0)>.04||
       input.hand||input.brake>.03||p.reverse||p.escape){
      this.safeU=null
      return input
    }
    if(this.tick%12===1){
      let threat=null,closest=3
      for(const o of this.traffic){
        const d=c.gap(o.s,p.s)-(o.len+p.len)*.5
        const closing=p.fwd-o.speed
        if(abs(p.u-o.u)>2.58||d< -1.15||closing< -1||d>max(16,closing*2.35+9))continue
        const eta=d/max(6,closing)
        if(eta<closest){threat=o;closest=eta}
      }
      if(threat){
        let best=Infinity
        for(const x of [1.97,5.92,9.33,-2.14,-5.93,-9.41]){
          if(abs(threat.u-x)<2.78)continue
          let cost=abs(x-p.u)+abs(x)*.24+(x<0?5:0)
          for(const o of this.others){
            if(o.out||o.finished)continue
            const gap=c.gap(o.s,p.s),cross=(p.u-o.u)*(x-o.u)<0
            if(cross&&abs(gap)<(o.len+p.len)*.5+2.5)cost+=27
            if(abs(x-o.u)<2.65&&gap> -12&&gap<max(21,(p.fwd-o.speed)*2.1))cost+=o.way===-1?54:15
          }
          if(cost<best){best=cost;this.safeU=x}
        }
        this.assistUntil=this.time+2.08
      }
    }
    if(this.safeU==null||this.time>this.assistUntil)return input
    const steer=clamp((this.safeU-p.u)*.264-p.cross*.057,-.77,.77)
    return {...input,steer}
  }
  scoreStep(dt){
    const {p,course:c}=this
    this.topSpeed=max(hypot(p.v,p.lat)*3.6,this.topSpeed)
    if(p.s>=this.nextGate){
      this.lastGate=round(p.v*3.6)
      this.gateIndex++
      const n=c.gates.length,lap=floor(this.gateIndex/n)
      this.nextGate=!c.loop&&lap?Infinity:lap*c.length+c.gates[this.gateIndex%n]
      if(this.lastGate>=180){this.gates++;this.gain(.32);this.score+=500}
      this.emit('gate',this.lastGate)
    }
    this.overtakes(dt);this.drifting(dt)
  }
}
