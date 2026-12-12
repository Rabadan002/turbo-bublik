import {clamp} from './config.js'

const {abs,sign,cos,sin,hypot,min,max}=Math
const barrier=(road,s,u)=>road.rail?.(s,u)??13.36

function dent(p,opt,speed,x,y){
  if(p.immune>0||p.shield>0)return
  p.impact=max(p.impact||0,clamp(speed*.029,.11,.52))
  const damage=p.damageMode??opt.damage
  if(damage===0)return
  p.damage=min(1,(p.damage||0)+clamp((speed-1)*.0085,.009,.29)*(damage===2?1.7:1))
  p.dentSide=abs(y)>.34?sign(y):0
  p.dentEnd=abs(x)>.91?sign(x):0
}

// Apply impulses in the road tangent frame, rotate them back to the body.
function changeVelocity(p,dv,du,dr){
  const co=cos(p.heading),si=sin(p.heading)
  p.v+=dv*co+du*si
  p.lat+=du*co-dv*si
  p.yaw=clamp(p.yaw+clamp(dr,-2.16,2.16),-3.85,3.85)
  p.speed=p.fwd=p.v*co-p.lat*si
  p.cross=p.v*si+p.lat*co
}

// Contact with a curved metal rail. The normal follows changes in road width.
// A parallel brush has a distributed contact patch and very little yaw torque.
export function railContact(p,c,road,opt){
  const side=sign(p.u),co=cos(p.heading),si=sin(p.heading)
  const halfL=c.length*.5,halfW=c.width*.5
  const limit=barrier(road,p.s,p.u)-.113-halfW*abs(co)-halfL*abs(si)
  if(abs(p.u)<=limit)return null
  p.u=side*limit
  const grad=(barrier(road,p.s+.5,p.u)-barrier(road,p.s-.5,p.u))/clamp(1-road.curve(p.s)*p.u,.62,1.38)
  const norm=1/hypot(grad,1),nx=-grad*norm,ny=side*norm
  const forward=co*nx+si*ny,right=co*ny-si*nx
  const x=halfL*clamp(forward*5,-1,1),y=halfW*clamp(right*5,-1,1)
  const lever=x*right-y*forward
  const inward=p.fwd*nx+p.cross*ny+p.yaw*lever
  if(inward<=0)return null
  const invI=1/(c.wb*c.wb*.243)
  const strength=max(inward,p.fwd*nx+p.cross*ny)
  const bounce=inward>2?.16:.036
  const jn=(1+bounce)*inward/(1+lever*lever*invI)
  // Solve the tangent at the *post-normal* patch speed. A shallow scrape
  // can rotate the car but shouldn't take away all its forward momentum.
  const arm=x*forward+y*right
  const along=p.fwd*ny-p.cross*nx-(p.yaw-jn*lever*invI)*arm
  const friction=.12+.14*abs(forward)
  const jt=clamp(along/(1+arm*arm*invI),-jn*friction,jn*friction)
  changeVelocity(p,-jn*nx-jt*ny,-jn*ny+jt*nx,(-jn*lever+jt*arm)*invI)
  if(p.wall<=0&&strength>1.55){
    p.wall=.42
    dent(p,opt,strength,x,y)
    return 'rail'
  }
  return null
}

const isTraffic=p=>p.way===1||p.way===-1
const massOf=p=>p.mass||(p.len>10?9200:p.len>6?4600:1570)
const radiusOf=p=>.5*hypot(p.len,p.width)

// A 2D manifold in the common tangent frame of the two cars. Use the four
// oriented box axes, then estimate the contact patch by the common tangent
// interval. The yaw moment depends on the offset of that patch from the CG.
function pair(a,b,road,ds,opt,onHit,state,key){
  if(abs((a.air||0)-(b.air||0))>1.39)return false
  const bend=road.heading(a.s+ds)-road.heading(a.s)
  const half=bend*.5
  const dx=ds*clamp(1-road.curve(a.s+ds*.5)*(a.u+b.u)*.5,.62,1.38)
  const dy=b.u-a.u
  const ac=isTraffic(a),bc=isTraffic(b)
  const ha=(ac?a.turn:a.heading)-half,hb=(bc?b.turn:b.heading)+half
  const ax=cos(ha),ay=sin(ha),bx=cos(hb),by=sin(hb)
  const al=a.len*.5,aw=a.width*.5,bl=b.len*.5,bw=b.width*.5
  const parallel=abs(ax*bx+ay*by),cross=abs(ax*by-ay*bx)
  let depth=Infinity,nx,ny,aExtent,bExtent
  for(let i=0;i<4;i++){
    const x=i===0?ax:i===1?-ay:i===2?bx:-by
    const y=i===0?ay:i===1?ax:i===2?by:bx
    const offset=dx*x+dy*y
    const ra=i===0?al:i===1?aw:i===2?al*parallel+aw*cross:aw*parallel+al*cross
    const rb=i===2?bl:i===3?bw:i===0?bl*parallel+bw*cross:bw*parallel+bl*cross
    const overlap=ra+rb-abs(offset)
    if(overlap<=0)return false
    if(overlap<depth){
      depth=overlap;aExtent=ra;bExtent=rb
      nx=x*(offset<0?-1:1);ny=y*(offset<0?-1:1)
    }
  }
  const ca=cos(half),sa=sin(half)
  const normalA=nx*ca-ny*sa,sideA=ny*ca+nx*sa
  const normalB=nx*ca+ny*sa,sideB=ny*ca-nx*sa
  // A contact immunity bonus carries through the collision. Keep both
  // hulls solid, including contacts between two protected competitors.
  const am=massOf(a),bm=massOf(b)
  let invA=a.immune>0?0:(a.shield>0?.48:1)/am
  let invB=b.immune>0?0:(b.shield>0?.48:1)/bm
  if(!invA&&!invB){invA=1/am;invB=1/bm}
  const share=invA/(invA+invB)
  const correction=min(.42,depth+.0005)
  a.s-=correction*share*normalA/clamp(1-road.curve(a.s)*a.u,.62,1.38)
  a.u-=correction*share*sideA
  b.s+=correction*(1-share)*normalB/clamp(1-road.curve(b.s)*b.u,.62,1.38)
  b.u+=correction*(1-share)*sideB
  const tangent=dy*nx-dx*ny
  const wtA=aw*abs(nx*ax+ny*ay)+al*abs(nx*ay-ny*ax)
  const wtB=bw*abs(nx*bx+ny*by)+bl*abs(nx*by-ny*bx)
  const contact=(max(-wtA,tangent-wtB)+min(wtA,tangent+wtB))*.5
  const ra=-contact,rb=tangent-contact
  const invIA=ac?0:invA*12/(a.len*a.len+a.width*a.width)
  const invIB=bc?0:invB*12/(b.len*b.len+b.width*b.width)
  const av=ac?a.speed:a.fwd,au=a.cross??a.kick??0
  const bv=bc?b.speed:b.fwd,bu=b.cross??b.kick??0
  const approach=av*normalA+au*sideA+(a.yaw||0)*ra-bv*normalB-bu*sideB-(b.yaw||0)*rb
  // After a head-on impact, oncoming traffic steers clear. The courtesy
  // manoeuvre is integrated over time so opposing engines cannot hold
  // both vehicles nose to nose indefinitely.
  if(ac!==bc){
    const t=ac?a:b,r=ac?b:a
    // A long vehicle can pin a perpendicular car against the guardrail.
    // Once both have stopped, the truck makes room for the reversing car.
    const pinned=abs(r.u)>barrier(road,r.s,r.u)-3.4&&abs(r.cross)<2
    const jam=(r.escape||pinned&&t.len>6)&&abs(r.fwd)<2.2&&abs(t.speed)<3
    if((jam||t.way<0&&abs(nx)>.68)&&!(t.evade>0)){
      const nearEdge=abs(t.u)>barrier(road,t.s,t.u)-4.5
      t.evadeSide=jam&&pinned?-sign(r.u):nearEdge?-sign(t.u):sign(t.u-r.u)||-1
      // A parallel car needs one lane of clearance. A car pointing into
      // the rail also needs room for its reverse arc.
      t.evadeSpeed=jam?2.86+1.75*abs(sin(r.heading))+.38*max(0,r.len-4.9):5.4
      t.evade=jam?1.83:1.46
    }
  }
  if(approach<=0)return true
  // Adapted from APEX FORMULA Collisions.ts. Low-speed resting contacts
  // don't bounce. High closing speed dissipates energy through deformation.
  const restitution=clamp((approach-.75)*.09,0,.165)*clamp(1.38-approach*.041,.24,1)
  const jn=(1+restitution)*approach/(invA+invB+ra*ra*invIA+rb*rb*invIB)
  const afterA=(a.yaw||0)-jn*ra*invIA,afterB=(b.yaw||0)+jn*rb*invIB
  const slip=au*normalA-av*sideA+afterA*aExtent-bu*normalB+bv*sideB+afterB*bExtent
  const friction=.13+.08*abs(nx)
  const jt=clamp(slip/(invA+invB+aExtent*aExtent*invIA+bExtent*bExtent*invIB),-jn*friction,jn*friction)
  function apply(p,traffic,nx,ny,im,ii,lever,l,d){
    const dv=d*(jn*nx-jt*ny)*im,du=d*(jn*ny+jt*nx)*im
    if(traffic){
      p.speed=clamp(p.speed+dv,-44,44)
      const kick=p.kick||0
      p.kick=clamp(kick+du,-8,8)
      p.cross=(p.cross??kick)+p.kick-kick
      p.braking=.38
    }else changeVelocity(p,dv,du,d*(jn*lever+jt*l)*ii)
  }
  apply(a,ac,normalA,sideA,invA,invIA,ra,aExtent,-1)
  apply(b,bc,normalB,sideB,invB,invIB,rb,-bExtent,1)
  // A three-car pile-up is two impacts, not one. Only the same pair is
  // debounced. Compare the impulse per mass, including the contact lever.
  if(approach>1.52&&state.time>=state.nextHit[key]){
    state.nextHit[key]=state.time+.36
    const shock=1.71*hypot(jn,jt)
    if(!ac)dent(a,opt,shock*invA,nx*ax*aExtent+ny*ay*aExtent+ra*(ny*ax-nx*ay),(-ay*nx+ax*ny)*aExtent-ra*(ay*ny+ax*nx))
    if(!bc)dent(b,opt,shock*invB,-(nx*bx+ny*by)*bExtent+rb*(ny*bx-nx*by),(by*nx-bx*ny)*bExtent-rb*(by*ny+bx*nx))
    a.hit=b.hit=.36
    if(ac)a.passed=true
    if(bc)b.passed=true
    onHit(a,b,approach)
  }
  return true
}

export function contacts(race,dt,onHit=()=>{}){
  const road=race.course,traffic=race.traffic,opt=race.opt
  const active=race.bodies??[race.p,...race.rivals,...traffic]
  // Stable body indices, including knocked-out cars. Scratch space belongs
  // to this race and is released on restart.
  const count=active.length
  const state=race.contactState??={time:0,nextHit:new Float64Array(count*count),pairs:[]}
  state.time+=dt
  for(const t of traffic){
    const laneSpeed=(t.cross??t.kick??0)-(t.kick||0)
    if(t.evade>0){
      t.evade=max(0,t.evade-dt)
      t.kick=(t.kick||0)+clamp(t.evadeSide*(t.evadeSpeed??5.4)-(t.kick||0),-12*dt,12*dt)
    }else if(t.kick){
      t.kick*=Math.exp(-2.87*dt)
      if(abs(t.kick)<.02)t.kick=0
    }
    if(t.kick){
      const limit=barrier(road,t.s,t.u)-t.width*.5-.16
      t.u=clamp(t.u+t.kick*dt,-limit,limit)
    }
    t.cross=laneSpeed+(t.kick||0)
  }
  // Reject distant cars in road space. Keep the candidate list for repeated
  // passes, so a three-way squeeze also resolves against the outer car.
  const near=state.pairs
  near.length=0
  for(let i=0;i<active.length;i++){
    const a=active[i]
    if(a.out||a.finished)continue
    for(let j=i+1;j<active.length;j++){
      const b=active[j]
      if(b.out||b.finished)continue
      if(abs(a.u-b.u)>max(6,(a.len+b.len)*.55))continue
      const ds=road.gap(b.s,a.s)
      if(abs(ds)>max(10,a.len+b.len))continue
      const r=radiusOf(a)+radiusOf(b)+.35
      if(abs(ds)>r/.62||abs(a.u-b.u)>r)continue
      near.push(i,j)
    }
  }
  if(!near.length)return
  for(let it=0;it<4;it++){
    let any=false
    for(let i=0;i<near.length;i+=2){
      const a=active[near[i]],b=active[near[i+1]],ds=road.gap(b.s,a.s)
      if(pair(a,b,road,ds,opt,onHit,state,near[i]*count+near[i+1]))any=true
    }
    if(!any)break
    for(const a of active){
      if(a.out||a.finished)continue
      const h=isTraffic(a)?a.turn:a.heading
      const limit=barrier(road,a.s,a.u)-.113-.5*(a.width*abs(cos(h))+a.len*abs(sin(h)))
      a.u=clamp(a.u,-limit,limit)
    }
  }
}

