// Racing decisions are expressed in metres, seconds and the local road frame.
// Wake and lateral limits adapted from APEX FORMULA VehiclePhysics / Traffic
// (c) 2026 BridgeMind, MIT. Inventory decisions are original to this game.
import {clamp,mix} from './config.js'
import {remember} from './opponent-memory.js'
const {abs,min,max,sign,sin,cos}=Math

// Wake follows the lead vehicle, widening and fading behind the rear bumper.
// A head-on truck and a car spinning in place do not provide a tow.
export function wakePower(r,o,ds,k){
  if(o.way===-1||ds>=44||ds<(o.len+r.len)*.5-.3||r.fwd<13||o.speed<9)return 0
  const gap=max(0,ds-(r.len+o.len)*.5)
  const alignment=abs(o.u-r.u-.27*k*gap*gap)
  const overlap=clamp(1.23-alignment/(o.width*.92+gap*.019),0,1)
  return overlap*clamp((44-ds)/32,0,1)*clamp((o.speed-9)/15,0,1)
}

function halfWidth(o){
  const h=o.heading??o.turn
  return .5*(o.width*abs(cos(h))+o.len*abs(sin(h)))
}

// Anticipate both partial overlaps and cars in the process of changing lanes.
// Lateral bounds act on the steering request, never on a car's position.
export function observe(race,r,b,room){
  const c=race.course,v=max(0,r.fwd),bend=c.curve(r.s)
  const w=halfWidth(r),h=b.style
  let low=-room,high=room,nearest=Infinity,obstacle=null,behind=null,wake=0
  let alongside=0,company=0,threat=0,wave=0,n=0,blocked=null
  for(const o of race.bodies){
    if(o===r||o.out||o.finished)continue
    const ds=c.gap(o.s,r.s)
    if(ds< -35||ds>136)continue
    const du=o.u-r.u,gap=abs(du),dv=o.speed-v,clear=(o.len+r.len)*.5
    const cross=o.cross??o.kick??0
    const history=o.human?remember(race,r,o):null
    const caution=history?.hits??0
    const half=w+halfWidth(o),margin=half+.20+h.caution*.45+.13*caution+(o.human&&o.speed>46?.7:0)
    const a=b.near[n]??={}
    n++
    a.other=o;a.ds=ds;a.dv=dv;a.clear=clear;a.margin=margin
    a.look=abs(dv)<.3?.8:clamp(-ds/dv,.22,1.66)
    const end=ds+dv*a.look
    a.space=(ds*end<=0?0:min(abs(ds),abs(end)))-clear
    a.lateral=o.u+clamp(cross,-5,5)*min(a.look,.43)
    if(o.dest!=null&&o.delay<a.look)a.lateral+=o.signal*min(2,(a.look-o.delay)*2)
    if(abs(ds)<13){
      company++
      if(o.driver!=null&&!o.shield&&!o.immune&&!(r.team>=0&&o.team===r.team)&&ds*ds+du*du<14*14)wave++
    }
    if(ds>0&&ds<max(15,v*1.7)&&gap<margin+1.6&&o.driver!=null&&
       (o.escape||abs(o.heading)>1.15)&&abs(o.speed)<8&&(!blocked||ds<blocked.ds))blocked=a
    const familiar=history&&abs(history.inside-history.outside)>.72
    if(ds<0&&ds>(familiar?-26:-19)&&dv>(race.time<1.6?.2:familiar?.65:1.3)&&gap<(familiar?6.2:5)&&
       o.driver!=null&&(!behind||ds>c.gap(behind.s,r.s)))behind=o
    if(ds>0&&ds-clear<nearest&&gap<half+.24){
      nearest=ds-clear;obstacle=o
    }
    if(ds>0&&ds<44)wake=max(wake,wakePower(r,o,ds,bend))
    if(a.space<2&&abs(a.lateral-r.u-r.cross*min(a.look,.32))<margin+.4)
      threat=max(threat,clamp(1.25-a.look*.45,0,1))
    // Include a short stopping allowance for residual cross-track velocity.
    if(abs(ds)<clear+1.6&&gap>.75*half){
      const closing=clamp(sign(du)*(r.cross-cross),0,5)
      const keep=margin+.27*closing
      if(du>0)high=min(high,o.u-keep)
      else low=max(low,o.u+keep)
      if(gap<4.2)alongside++
    }
  }
  b.near.length=n
  r.draft=wake
  b.low=low;b.high=high;b.nearest=nearest;b.obstacle=obstacle;b.behind=behind
  b.alongside=alongside;b.company=company;b.threat=threat;b.wave=wave
  b.blocked=blocked
}

// Is the target flank still open at the intercept? Other cars may close the
// gap mid-move. Never switch across the nose once there is overlap.
function flank(r,b,o,side){
  const spacing=(r.width+o.width)*.5+.96+b.style.caution*.68
  const predicted=o.u+clamp(o.cross*.34,-1.1,1.1)
  const u=predicted+side*spacing
  if(u<b.low||u>b.high)return null
  for(const a of b.near){
    if(a.other===o||a.space>3)continue
    if(abs(a.lateral-u)<a.margin+.06)return null
  }
  return u
}

export function duel(race,r,b,line,inside){
  const {time:t,course:c}=race,h=b.style,v=r.fwd
  const a=b.pass
  if(a){
    const o=a.car,ds=c.gap(o.s,r.s),clear=(o.len+r.len)*.5
    const u=flank(r,b,o,a.side)
    const complete=ds< -clear-1.6
    const late=ds>clear&&b.limit<v-1.2&&o.braking>.2&&v-o.speed<1.6
    if(complete||o.out||o.finished||r.escape||ds>42||
       ds>clear&&(late||u==null||t-a.start>5.6)){
      if(complete){b.passes++;b.aborted=null}
      else{
        b.aborts++;b.aborted={driver:o.driver,side:a.side,until:t+4}
      }
      const contacts=o.human?remember(race,r,o)?.hits??0:0
      b.pass=null;b.rethink=t+(complete?.28:.39+h.caution*.63+h.reaction+.12*contacts)
    }else{
      // When the neighbour moves over, a parallel car holds its side.
      if(u!=null)a.u=u
      return a.u
    }
  }
  const o=b.obstacle
  if(!o||o.driver==null||t<3||v<14||r.escape||o.finished)return line
  const closing=v-o.speed,run=b.nearest/max(.5,closing)
  const ready=r.draft>.26&&b.tow>.42&&b.nearest<21
  const near=b.nearest<max(9,closing*1.52+4)
  if(!near&&!ready&&b.nearest<34&&closing> -2.5&&closing<8&&run>1.45&&b.limit>v-1){
    // Wait in the wake until there is a speed advantage or the gap shrinks.
    return mix(line,o.u,.52+.34*h.overtake)
  }
  if(t<b.rethink||b.nearest>32||b.nearest<0||b.limit<v-2)return line
  if((near||ready)&&(closing>.88||b.speed>o.speed+2.1&&closing>-.75)){
    const prefer=r.driver===8?-1:1
    const retry=b.aborted?.driver===o.driver&&b.aborted.until>t
    const side=retry?-b.aborted.side:abs(inside)>.24?sign(inside)*prefer:sign(r.u-o.u)||sign(-o.u)||1
    for(const dir of [side,-side]){
      const u=flank(r,b,o,dir)
      if(u==null||abs(u-r.u)>6.6)continue
      b.pass={car:o,side:dir,start:t,u}
      b.attacks++
      if(retry){b.retries++;b.aborted=null}
      if(ready)b.slingshots++
      return u
    }
    b.rethink=t+.30
  }
  return line
}

// Value a pickup by its effect on the upcoming sector, travel time and
// exposure while crossing other drivers' paths. Chase only reachable items.
export function pickupLine(race,r,b,line,bend){
  if(r.bag.length>=3||b.pass||b.threat>.55||b.alongside||r.escape)return line
  let best=-Infinity,chosen=null
  const h=b.style,v=max(9,r.fwd)
  for(const obj of race.pickups){
    if(obj.cool||obj.u<b.low||obj.u>b.high)continue
    const d=race.course.gap(obj.s,r.s)
    if(d<3||d>max(39,v*1.9))continue
    const eta=d/v,move=abs(obj.u-r.u-r.cross*min(.31,eta))
    if(move>1.7+max(0,eta-.27)*5)continue
    const gain=[2+h.aggression*2,2+h.caution*3,r.damage>.12?8:0,1+b.wave*1.2,
      2+h.risk*2,bend||race.course.snow?5:1,5+h.aggression][obj.type]
    let score=gain-.71*move-.34*abs(obj.u-line)-eta*.33
    if(r.bag.includes(obj.type))score-=2
    if(b.pickup===obj)score+=1.3
    for(const a of b.near){
      if(a.space<1.3&&abs(a.lateral-obj.u)<a.margin)score-=9
    }
    if(score>best){best=score;chosen=obj}
  }
  b.pickup=best> -2?chosen:null
  return b.pickup?mix(line,b.pickup.u,.91):line
}

// Scores below 3 mean "keep it". Reserve the shield for traffic or a
// congested turn, acceleration for a clear exit and a pulse for close rivals.
export function useItem(race,r,b,bend,exit,clearRun){
  if(!r.bag.length||r.itemWait||r.finished||r.escape||r.air>.05)return
  const h=b.style,v=max(0,r.fwd),rush=b.pass||b.push||r.s/race.total>.89
  const boost=clearRun&&b.speed>v+3&&b.limit>v+4&&b.nearest>8&&v>7&&
     !r.superBoost&&!r.turbo&&!r.boost&&!r.driftBoost
  const guard=!r.immune&&!r.shield
  const danger=b.threat>.45||bend&&b.company>0||b.company>=3
  const rank=[
    boost?(exit||rush?6:3):0,
    guard&&danger?5+3*h.caution:0,
    r.damage>.09&&!r.repair?6+6*r.damage:0,
    v>9&&!b.blocked&&(b.wave>=2||b.wave&&b.alongside)?4+b.wave+h.aggression:0,
    guard&&(b.threat>.64||b.nearest<3)?8:0,
    !r.grippy&&(bend||r.surface==='ice'||r.drift>.4)?5:0,
    boost&&(exit||rush||b.speed>v+8)?8:0
  ]
  let chosen=-1,best=2.99
  for(let i=0;i<r.bag.length;i++){
    const score=rank[r.bag[i]]
    if(score>best){best=score;chosen=i}
  }
  if(chosen>=0)race.activate(r,chosen)
}
