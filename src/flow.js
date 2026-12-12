import {Deck,roadTypes} from './fleet.js'
import {clamp,laneX,ease} from './config.js'

const {abs,min,max}=Math
const paint=[0xc3cbd3,0x293d54,0x767475,0x282e31,0xb32c1c,0x336980,0xdfdedd,0x343448,0xd59731]

// Keep a recovery corridor open for a car turning or reversing at the rail.
// The truck first brakes, then indicates and moves over only when the next
// lane has room. An actual collision is still resolved by contacts().
function giveRoom(c,t,r,bodies){
  if(t.yieldTime>0||t.evade>0)return
  const dir=Math.sign(t.u-r.u)||-Math.sign(r.u)||1
  const u=t.u+dir*3.35
  if(abs(u)>c.rail(t.s,u)-t.width/2-1)return
  for(const other of bodies){
    if(other===t||other===r||other.out||other.finished)continue
    const gap=c.gap(other.s,t.s),predicted=gap+(other.speed-t.speed)*1.45
    if(gap*predicted>0&&min(abs(gap),abs(predicted))>(t.len+other.len)*.5+3)continue
    if(abs(other.u-u)<(other.width+t.width)*.5+.72)return
  }
  t.yieldTime=2.85;t.yieldU=u;t.signal=dir*t.way
}

export class Flow {
  constructor(race){
    const c=this.course=race.course,rand=this.rng=race.rng
    this.decks=[new Deck(rand),new Deck(rand)]
    this.id=0;this.next=0;this.spawn=0
    this.cars=[]
    this.density=race.opt.traffic
    const n=[0,3,6,9][this.density]
    // Ring traffic continuously circulates even on the opposite side of the
    // course. Only sprint traffic beyond both camera ranges gets recycled.
    for(let i=0;i<6;i++)for(let j=0;j<n;j++){
      const way=i<3?-1:1,slot=i%3
      const gap=c.loop?(c.length-235)/n:[0,202,130,92][this.density]
      const s=98+gap*(j+rand()*.41)+slot*18+(way<0?35:0)
      this.cars.push(this.make(s,slot,way,j))
    }
  }
  make(s,slot,way,order=-1){
    const rng=this.rng
    let type=this.decks[way===1?1:0].draw(slot,order===0&&slot<2?slot:undefined)
    if(order===0&&slot===2)type=way===-1?'freight':'tanker'
    if(order===1&&slot===2)type=way===1?'freight':'tanker'
    const [len,width]=roadTypes[type]
    const v=(slot===0?29:slot===1?23:18)+rng()*5-(len>7?2:0)
    return {key:'t'+(this.id++),slot,way,u:laneX(slot)*way,s,before:s,speed:v*way,cruise:v*way,wish:v*way,
      type,color:paint[Math.floor(rng()*paint.length)],width,len,dest:null,kick:0,
      tint:[0xffffff,0xffd5cd,0xbfd2fa][Math.floor(rng()*3)],hit:0,passed:false,passedMask:0,signal:0,
      braking:0,delay:0,distance:0,turn:0,yieldTime:0,yieldU:0,evade:0}
  }
  decisions(race){
    const c=this.course,players=race.players
    for(const t of this.cars){
      // Protect both front and rear cameras. Recycle only on open roads,
      // well clear of every driver and any pending merge or AI contact.
      if(!c.loop&&players.every(p=>p.out||p.finished||t.s-p.s< -498||t.s-p.s>1810)){
        let target=players[this.spawn++%players.length]
        if(target.finished||target.out)target=players.find(p=>!p.finished&&!p.out)??race.p
        let next=target.s+570+this.rng()*64
        while(players.some(p=>abs(p.s-next)<510)||
          race.grid.some(v=>!v.out&&!v.finished&&abs(v.s-next)<66)||
          this.cars.some(o=>o!==t&&o.way===t.way&&o.slot===t.slot&&abs(o.s-next)<78))next+=85
        Object.assign(t,this.make(next,t.slot,t.way))
      }
      const approaching=players.some(p=>{
        const gap=c.gap(t.s,p.s)
        return !p.finished&&!p.out&&gap<157&&gap>83
      })
      if(t.way>0&&t.len<6.2&&t.dest==null&&approaching&&this.rng()<.018*this.density){
        const dest=t.slot===0?1:t.slot===2?1:this.rng()>.5?0:2
        if(!race.bodies.some(o=>o!==t&&abs(c.gap(o.s,t.s))<49&&(abs(o.u-laneX(dest))<2.6||o.dest===dest))){
          t.dest=dest;t.signal=Math.sign(dest-t.slot);t.delay=.8
        }
      }
      let v=abs(t.cruise)
      // On busy roads, oncoming drivers keep to the outside of their lane
      // near the pack. This creates a wider centre refuge between trucks.
      const oncoming=this.density>=2&&t.way<0
      t.courtesy=0
      for(const o of race.bodies){
        if(t===o||o.out||o.finished||o.way===-t.way)continue
        const recovering=o.driver!=null&&abs(o.fwd)<7&&(o.escape||o.reverse||abs(o.heading)>.84)
        if(oncoming&&o.driver!=null){
          const d=c.gap(t.s,o.s)
          if(d> -18&&d<160){
            t.courtesy=1.18-.42*t.slot
            const eta=d/max(8,o.fwd-t.speed)
            if(eta>0&&eta<1.24&&abs(t.u-o.u-o.cross*min(.41,eta))<(o.width+t.width)*.5+.34){
              v=min(v,max(2,eta*11));t.braking=.28
            }
          }
        }
        if(t.way<0&&o.driver!=null&&!recovering)continue
        const space=c.gap(o.s,t.s)*t.way
        const width=recovering?(t.width+o.width*abs(Math.cos(o.heading))+o.len*abs(Math.sin(o.heading)))*.5+.83:2.06
        if(recovering&&t.len>6&&space> -t.len*.5&&space<max(21,abs(t.speed)*1.87)&&abs(t.u-o.u)<width){
          giveRoom(c,t,o,race.bodies)
          v=min(v,max(0,(space-(t.len+o.len)/2-5)*.49));t.braking=.28
        }
        if(abs(t.u-o.u)<width&&space>=0&&space<36){
          const allowed=max(0,o.speed*t.way+(space-(t.len+o.len)/2-9)*.72)
          if(allowed<v){v=allowed;t.braking=.28}
        }
      }
      t.wish=v*t.way
    }
  }
  step(race,dt){
    if(!this.density)return
    if((this.next-=dt)<=0){this.decisions(race);this.next=.152}
    for(const t of this.cars){
      t.before=t.s;t.hit=max(0,t.hit-dt);t.braking=max(0,t.braking-dt)
      t.delay=max(0,t.delay-dt)
      if(!t.delay&&t.dest!=null){t.slot=t.dest;t.dest=null}
      t.yieldTime=max(0,t.yieldTime-dt)
      const du=(t.yieldTime?t.yieldU:(laneX(t.slot)+(t.courtesy||0))*t.way)-t.u
      // Cancel an evasive swerve before it carries a lorry across the
      // centreline into a second stream of approaching cars.
      if(this.density>=2&&t.way<0&&t.evade>0&&t.evadeSide>0&&t.u> -2.35)t.evade=0
      const cross=t.evade>0?0:clamp(du*2.35,-2.36,2.36)
      t.cross=cross+(t.kick||0)
      t.u+=cross*dt
      t.turn=ease(t.turn,Math.atan2((cross+(t.kick||0))*t.way,max(10,abs(t.speed))),6,dt)
      if(abs(du)<.08&&t.dest==null)t.signal=0
      t.speed+=clamp(t.wish-t.speed,-8*dt,6*dt)
      t.s+=t.speed*dt/clamp(1-this.course.curve(t.s)*t.u,.6,1.4)
      t.distance+=abs(t.speed)*dt
      if(t.passed){
        for(const p of race.players)if(abs(this.course.gap(t.s,p.s))>90)t.passedMask&=~(1<<p.seat)
        t.passed=t.passedMask!==0
      }
    }
  }
}
