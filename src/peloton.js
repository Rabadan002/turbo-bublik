import {cars,clamp,ease,mix} from './config.js'
import {drivers} from './drivers.js'
import {racingLine} from './racing-line.js'
import {observe,duel,pickupLine,useItem} from './tactics.js'
import {defensiveLine} from './opponent-memory.js'

const {abs,min,max,sin,sign}=Math
export function brain(race,r){
  const style=drivers[r.driver]
  return {style,phase:(r.index*2.39996+race.opt.rotation*.91)%(Math.PI*2),line:r.u,goal:r.u,eta:0,defend:0,
    missed:0,cool:0,slide:0,burst:0,pack:0,speed:45,limit:42,push:0,stuck:0,release:0,
    route:racingLine(race.course,cars[r.model]),low:-10,high:10,tow:0,pass:null,rethink:0,
    attacks:0,slingshots:0,passes:0,aborts:0,defended:-200,launch:.08+.52*style.reaction+race.rng()*.18,
    focus:r.index%race.players.length,defences:0,learned:0,retries:0,
    input:{targetU:r.u,gas:0,brake:0,hand:false,boost:false},near:[]}
}

// Two clusters follow the drivers' actual pace. A small local group may
// switch focus, but the rest stays with its own driver until that driver
// stops or finishes. Comparison is by unwrapped distance, not nearest lap.
function paceReference(race,r,b){
  const [a,c]=race.seats
  if(!c)return a
  const inactiveA=a.finished||a.idle>2.6,inactiveC=c.finished||c.idle>2.6
  if(inactiveA!==inactiveC)b.focus=inactiveA?1:0
  else if(r.index%4===0){
    const gap=abs(r.s-a.p.s)-abs(r.s-c.p.s)
    if(abs(gap)>28)b.focus=gap>0?1:0
  }else b.focus=r.index%2
  return race.seats[b.focus]
}

// Decisions are staggered. Only the pedals and steering actuator run at 120 Hz.
// The three moving groups exchange members as their preferred gaps cross.
// Correction affects the requested pace; drive() provides all acceleration.
function plan(race,r,b){
  const ref=paceReference(race,r,b)
  const {p,difficulty:d}=ref,{course:c,rng,time:t}=race,h=b.style,v=max(0,r.fwd)
  const gap=r.s-p.s
  const wave=sin(b.phase+t*.086+.41*sin(t*.162+r.index))
  const finish=race.mode.knockout?ref.progress:clamp(r.s/race.total,0,1)
  const help=min(ref.adaptation,clamp((1-finish)/.18,0,1))
  b.adaptation=help
  const freePace=d.pace+(h.aggression-.56)*5+(h.corner-.7)*7+sin(b.phase+t*.5)*2
  const attack=clamp((ref.rush-.025)*4.65,0,1)
  const spread=wave*(27+71*abs(wave))+(h.risk-.6)*12
  // Keep the middle group within view for new drivers. All offsets are
  // multiplied by race.adaptation and fade out as the finish approaches.
  const desired=mix(spread+(ref.opt.difficulty===0?9:0),spread*.34+54,attack)
  b.pack=wave>.55?1:wave<-.55?-1:0
  const error=desired-gap
  // If a fast leader is escaping, stop copying their braking points on
  // an earlier section of road. Approach this car's own braking envelope.
  const clearRoad=ref.opt.difficulty===0?0:help*clamp((-gap-19+attack*15)/(49-attack*20),0,1)*clamp(ref.rush*7+.16,0,1)
  const trafficChase=race.opt.traffic>=2?help*clamp((-gap-18)/64,0,1):0
  const pursuit=max(clearRoad,trafficChase)
  // Follow the measured pace, offset by the available gap. Avoid reacting to
  // every short skid, and let the field go on racing if the player parks.
  const bias=clamp(error*.176,-18,24)
  const baseline=clamp(ref.pace,17,78)
  const anticipation=clamp((p.fwd-ref.pace)*.82,-2,7)
  const chase=clamp((baseline-40)*.147,0,3.8)
  const pace=mix(freePace,mix(freePace,baseline,.95)+bias+anticipation+chase,help)
  b.speed=clamp(mix(pace+help*attack*clamp((34-gap)*.23,0,9),max(pace,78),pursuit),13,cars[r.model].max/3.6+3)
  const scan=clamp(v*1.14,18,70),route=b.route
  const apex=c.curve(r.s+scan*.52),far=c.curve(r.s+scan*1.53)
  const tight=abs(apex)>.006,exit=abs(c.curve(r.s-32))>.005&&abs(apex)<.0048
  const inside=clamp((apex*.79+far*.46)*289,-1,1)
  // Brake for the next turn. On the way out use achievable speed with a
  // small allowance for the time it takes the car to change gear and rev.
  const accuracy=d.corner*(.90+h.corner*.111)+help*clamp(.994-d.corner+error*.00118+attack*.062,-.105,1.106-d.corner)
  // Distinct approach distances on identical rubber and road. A deliberate
  // late braker may miss the apex, not magically gain grip on entry.
  const look=r.s+2.6+v*(.11+.28*h.reaction+.24*h.caution-.1*h.risk)
  b.preview=look-r.s
  const braking=min(route.sample(route.braking,look),route.sample(route.braking,r.s+2)+1.4)
  const power=route.sample(route.speed,r.s+v*.54)
  const radius=Math.sqrt(clamp(1-apex*r.u,.72,1.035))
  const margin=clamp((abs(r.u+r.cross*.5)-6.7)/4,0,1)
  const available=radius*(r.grippy>0?1.07:1)*(1-.065*margin*clamp(abs(apex)*160,0,1))
  b.limit=min(braking*min(1.057+.011*attack*help,mix(accuracy,1.049+.011*attack,pursuit))*available,
    power+(r.nitro>.12||r.superBoost||r.turbo?12:4))
  const room=min(c.edge(r.s+scan),c.edge(r.s))-r.width*.5-1.10
  // Track the optimised line at a lookahead matched to our steering rate.
  // Some drivers stay wide, others cut in early. Wide groups leave room for
  // a faster rival and avoid queuing through a single identical apex.
  const ideal=route.sample(route.offset,r.s+v*(.65+.37*h.corner))
  const sweep=clamp((t-2.6)/3.2,0,1)
  let line=ideal*(.29+.35*h.corner)+(h.caution-.56)*-3+sin(b.phase+t*.32)*3.57
  if(r.driver===8)line-=inside*5.7
  if(r.driver===13)line+=inside*2.35
  if(tight&&!b.missed&&rng()<h.error*.018){
    b.missed=.8+rng()*.8
    r.errors++
  }
  if(b.missed)line=-sign(apex||far||1)*room*.86
  line=mix(r.u,line,sweep)
  observe(race,r,b,room)
  // In a continuous two-way flow the next oncoming car may appear within
  // one lane-change time. Bias the racing line into the three forward lanes
  // before passing a truck, leaving the full road for a trapped car.
  const busy=race.opt.traffic>=2&&t>1.35
  if(busy){
    line=5.1+line*.36
    b.low=max(b.low,min(b.high,.58))
    // Leave tyre capacity for braking and a corrective turn. If the car is
    // already sliding towards oncoming traffic, lift before reaching the apex.
    const outward=clamp(-sign(apex)*r.cross*.2,0,1)
    const bendLoad=clamp(max(abs(apex),abs(c.curve(r.s)))*190,0,1)
    b.limit=min(b.limit,braking*radius*(1.025-bendLoad*(.079+.086*outward)))
  }
  const {obstacle,nearest,behind}=b
  const learned=defensiveLine(race,r,b,inside)
  const teammate=behind&&r.team>=0&&behind.team===r.team
  if(behind&&!teammate&&!b.alongside&&!b.pass&&r.s-b.defended>109&&
     c.gap(r.s,behind.s)>8&&(learned||h.aggression>.57&&rng()<.22*h.risk)){
    b.defend=1.1;b.defended=r.s;b.defences++;b.cover=learned
    if(learned)b.learned++
  }
  if(b.defend>0&&behind&&!teammate&&!b.alongside&&!b.pass)
    line=mix(line,b.cover||inside*5.8,b.cover?.86:h.aggression*.65)
  const closing=obstacle?v-obstacle.speed:0
  const overtake=obstacle&&nearest<max(11,closing*1.96+10)&&closing>-.9
  if(overtake&&obstacle.human&&!(r.team>=0&&r.team===obstacle.team))b.push=max(b.push,1.35)
  line=duel(race,r,b,line,inside)
  const bend=tight||abs(far)>.007
  if(!overtake&&race.pickups.length)line=pickupLine(race,r,b,line,bend)
  // Commit to a tarmac branch only while there is space to cross the
  // divider. Start merging before it narrows. Keep all neighbour limits.
  const cut=c.split,side=cut?.side
  const bypass=cut&&h.risk>.63&&abs(c.gap(r.s,cut.center))<215&&
    (r.u*side>3||abs(c.gap(r.s,cut.center))>158)&&!overtake&&!b.pass&&!b.alongside
  if(bypass){
    const extra=c.branch(r.s+min(28,v*.64))
    line=side*(8.7+extra*.94)
    if(side>0&&b.high===room)b.high+=extra
    if(side<0&&b.low===-room)b.low-=extra
  }
  const squeezed=b.low>b.high
  if(squeezed)b.low=b.high=clamp((b.low+b.high)*.5,-room,room)
  // Score continuous trajectories with predicted clearance in front, to
  // the side and behind. Incumbent line gets a small hysteresis advantage.
  let best=-Infinity,target=b.goal
  for(let i=-2;i<=10;i++){
    const u=i===-2?clamp(b.goal,b.low,b.high):i===-1?clamp(line,b.low,b.high):mix(b.low,b.high,i*.1)
    const laneChange=abs(u-r.u)
    let score=-(b.pass||bypass?1.85:.95)*abs(u-line)-.29*laneChange-.34*abs(u-b.goal)
    if(i===-2)score+=.61
    if(overtake&&abs(obstacle.u-u)>2.7)score+=9*h.overtake
    if(b.pass&&b.pass.side*(u-b.pass.car.u)<2.15)score-=13
    for(const {other:o,ds,clear,margin,space,lateral,look} of b.near){
      if(space>18||ds<0&&space>6)continue
      const side=abs(lateral-u)
      const crossing=(o.u-r.u)*(lateral-u)<0
      if(crossing&&(abs(ds)<clear+2.6||space<1.5&&look<1.1))score-=32
      if(side>margin+.9)continue
      const penalty=ds>0?19:15
      score-=clamp((15-space)/14,0,1.6)*clamp(margin+.9-side,0,1)*penalty
      if(space<1.3&&side<margin)score-=18
    }
    if(score>best){best=score;target=u}
  }
  // The starting grid is staggered. Allow a faster car directly behind
  // to slip between rows before contesting the first corner.
  if(t<1.6&&behind&&abs(r.u-behind.u)>1.3)
    target=clamp(behind.u+sign(r.u-behind.u)*3.58,b.low,b.high)
  b.goal=target
  b.brakeLimit=Infinity
  if(obstacle&&nearest<max(10,closing*1.04+6)){
    const safe=nearest-1.55-h.caution*2.26
    const avoid=abs(target-obstacle.u)>2.73
    const braking=obstacle.braking>0&&nearest<11?obstacle.braking*1.8:0
    if(obstacle.way!==-1){
      b.brakeLimit=max(3,obstacle.speed+safe*(avoid?1.62:.85)-braking)
      // Check whether there is still enough tyre reserve to match a slower
      // vehicle before the lane closes. Dimensional units are m, s, m/s.
      if(!avoid&&closing>2){
        const available=max(3,7.8*c.grip*cars[r.model].grip*(1-.45*r.gripUse))
        const usable=max(0,safe-closing*h.reaction)
        const limit=max(3,obstacle.speed+Math.sqrt(2*available*usable))
        b.brakeLimit=min(b.brakeLimit,limit)
      }
    }
    else if(nearest<18)b.brakeLimit=max(5,v-9)
  }
  if(squeezed)b.brakeLimit=min(b.brakeLimit,max(8,v-1.9))
  if(busy&&b.high<.2&&t>2&&r.u<0)b.brakeLimit=min(b.brakeLimit,max(10,v-2.5))
  // Give a spinning neighbour time and space for its reversing arc.
  if(b.blocked&&!r.escape){
    const {other:o,margin,ds,clear}=b.blocked
    const side=sign(r.u-o.u)||sign(-o.u)||1
    const space=margin+1.28
    const u=clamp(o.u+side*space,b.low,b.high)
    if(abs(u-o.u)>margin+.5)b.goal=u
    else b.brakeLimit=min(b.brakeLimit,max(0,(ds-clear-2)*.94))
  }
  if(!b.alongside&&!b.pass&&(!busy||!b.company&&r.u>3)&&pursuit<.4&&t>5&&v>17&&v<47&&tight&&!b.cool&&abs(r.u)<6&&nearest>8&&rng()<h.drift**3*.119){
    b.slide=.12+.19*h.drift
    b.cool=4.5+rng()*6
    r.slides++
  }
  const wantsBoost=({
    launch:t<5||v<30,exit,
    pass:b.pass||overtake,chase:help*error>4||b.push>0,finish:finish>.72
  })[h.nitro]
  const clearRun=!squeezed&&b.threat<.72&&abs(r.slip)<.13&&
    route.sample(route.braking,r.s+v*.84)>v+4
  useItem(race,r,b,bend,exit,clearRun)
  const reserve=h.nitro==='finish'&&finish<.72?.48:.16
  if(v>8&&!b.burst&&r.nitro>reserve&&b.limit>v+3&&b.speed>v+2.5&&clearRun&&
     (t<6&&attack>.47||wantsBoost||b.push>0||help*error>29||finish>.91)&&nearest>6)b.burst=.66+h.aggression*1.23
  b.eta=h.reaction*(.55+rng()*.34)
}

export function steerBot(race,r,dt){
  const b=r.brain,h=b.style,k=b.input
  if(race.time<b.launch)return k
  for(const name of ['push','missed','cool','slide','burst','defend','release'])b[name]=max(0,b[name]-dt)
  if((b.eta-=dt)<=0)plan(race,r,b)
  b.tow=r.draft>.19?min(1.7,b.tow+dt):max(0,b.tow-2*dt)
  b.line=clamp(ease(b.line,b.goal,(b.pass?3.5:2.55)+h.aggression,dt),b.low,b.high)
  k.targetU=b.line
  const speed=r.fwd
  const goal=min(b.limit,b.speed,b.brakeLimit)
  const delta=goal-speed
  k.gas=clamp(.32+delta*.42,0,1)
  k.brake=clamp(-delta*.265,0,1)
  k.boost=b.burst>0&&delta>1.1&&abs(r.slip)<.14&&abs(r.cross)<6.5&&
    !r.air&&!r.turbo&&!r.superBoost&&!r.driftBoost
  k.hand=b.slide>0&&speed>14
  if(speed<2&&race.time>3)b.stuck+=dt
  else b.stuck=0
  if(b.stuck>1.05||abs(r.heading)>1.82)b.release=1.15
  if(b.release){
    // Restart facing the course with tyre steering. Never move a car to
    // another coordinate or respawn it in the path of a human driver.
    k.targetU=b.blocked?b.goal:clamp(-r.u,-5,5)
    k.gas=b.blocked&&!r.escape?.36:.8;k.brake=0;k.hand=k.boost=false
  }
  return k
}

