// Adapted from APEX FORMULA, RacingLine.ts and VehicleModel.ts.
// Copyright (c) 2026 BridgeMind, MIT. See assets/licenses.
import {clamp,mix} from './config.js'

const {abs,min,max,sqrt,hypot,sin,cos,atan2,floor}=Math
const cache=new WeakMap()
const traction={asphalt:1,ice:.50,grass:.59,snow:.63,sand:.51,gravel:.68}
const array=n=>new Float64Array(n)

// Coordinates use a positive RIGHT offset. Stay on continuous tarmac.
// A bypass across a gravel divider is a tactical decision, not a lane all
// cars should follow. The open routes have fixed ends, never wrap a sprint.
function geometry(c){
  const steps=Math.round(c.length/4),ds=c.length/steps,n=steps+(c.loop?0:1)
  const at=c.loop?i=>(i+n)%n:i=>clamp(i,0,n-1)
  const cx=array(n),cz=array(n),rx=array(n),rz=array(n),x=array(n),z=array(n)
  const offset=array(n),width=array(n),angle=array(n),segment=array(n),k=array(n)
  const roadK=array(n),surface=array(n),grade=array(n)
  for(let i=0;i<n;i++){
    const s=i*ds,p=c.at(s),a=c.heading(s)
    cx[i]=p.x;cz[i]=p.z;rx[i]=cos(a);rz[i]=sin(a)
    roadK[i]=c.curve(s);width[i]=min(c.edge(s),c.rail(s,-1),c.rail(s,1))-1.71
    grade[i]=c.slope(s)
  }
  function project(){
    for(let i=0;i<n;i++){
      x[i]=cx[i]+rx[i]*offset[i]
      z[i]=cz[i]+rz[i]*offset[i]
    }
  }
  // Multi-resolution Jacobi minimisation of squared second differences.
  // The finest pass removes kinks from the width constraints.
  for(const stride of [28,20,14,10,7,5,3,2,1]){
    for(let pass=0;pass<24;pass++){
      project()
      const start=c.loop?0:2*stride
      for(let i=start;i<n-start;i++){
        const l=at(i-stride),r=at(i+stride),L=at(i-2*stride),R=at(i+2*stride)
        const tx=(4*(x[l]+x[r])-x[L]-x[R])/6
        const tz=(4*(z[l]+z[r])-z[L]-z[R])/6
        const lateral=(tx-cx[i])*rx[i]+(tz-cz[i])*rz[i]
        offset[i]=mix(offset[i],clamp(lateral,-width[i],width[i]),.48)
      }
    }
  }
  for(let pass=0;pass<5;pass++){
    x.set(offset)
    for(let i=0;i<n;i++)offset[i]=clamp((x[at(i-1)]+2*x[i]+x[at(i+1)])*.25,-width[i],width[i])
  }
  project()
  for(let i=0;i<n;i++){
    const j=at(i+1),dx=x[j]-x[i],dz=z[j]-z[i]
    angle[i]=atan2(dx,-dz)
    segment[i]=max(.1,hypot(dx,dz))
    surface[i]=traction[c.surface(i*ds,offset[i])]??1
  }
  if(!c.loop){angle[n-1]=angle[n-2];segment[n-1]=0}
  for(let i=0;i<n;i++){
    const j=at(i-1),delta=angle[i]-angle[j]
    x[i]=atan2(sin(delta),cos(delta))*2/(segment[i]+segment[j])
  }
  for(let i=0;i<n;i++)k[i]=(x[at(i-1)]+2*x[i]+x[at(i+1)])*.25
  return {n,ds,offset,segment,k,roadK,grade,surface,width,profiles:new Map()}
}

function profile(c,car,g){
  const {n,segment,k,roadK,grade,surface}=g
  const corner=array(n),braking=array(n),speed=array(n),decel=array(n),drive=array(n)
  const grip=c.grip*car.grip,top=car.max/3.6
  // Road-car traction at the driven axle(s), accounting for load transfer.
  const front=car.front-.57*car.cg/car.wb
  const driven=min(1,front/max(.01,car.split),(1-front)/max(.01,1-car.split))
  const passes=c.loop?2*n:n-1
  for(let i=0;i<n;i++){
    const mu=grip*surface[i]
    // Reserve lateral force for cars forced off the ideal line in a pack.
    const curvature=max(.0001,.71*abs(roadK[i])+.29*abs(k[i]))
    corner[i]=min(top,sqrt(10.55*mu/curvature))
    decel[i]=max(2.4,7.75*mu*(car.brakes??1)+9.81*grade[i])
  }
  // Work backwards from each apex and then forwards under engine power.
  // A second lap propagates the constraints through s=0 in both directions.
  braking.set(corner)
  for(let t=passes-1;t>=0;t--){
    const i=t%n,j=(i+1)%n
    braking[i]=min(braking[i],sqrt(braking[j]**2+2*decel[i]*segment[i]))
  }
  speed.set(braking)
  for(let t=0;t<passes;t++){
    const i=t%n,j=(i+1)%n,v=speed[i]
    const wheel=min(car.accel,car.power/car.mass/max(v,5),13.3*grip*surface[i]*driven)
    const drag=.37*v*v/car.mass+.13
    drive[i]=max(0,wheel-drag-9.81*grade[i])
    speed[j]=min(speed[j],sqrt(v*v+2*drive[i]*segment[i]))
  }
  const {profiles,...geometry}=g
  return {...geometry,corner,braking,speed,decel,drive,
    sample(table,s){
      const t=clamp(c.local(s)/g.ds,0,c.loop?n:n-1)
      const i=floor(t)
      return mix(table[i%n],table[(i+1)%n],t-i)
    }}
}

// The path cache belongs to Course. No retained Race, driver or renderer.
export function racingLine(c,car){
  if(!cache.has(c.path))cache.set(c.path,geometry(c))
  const g=cache.get(c.path),key=car.asset+'/'+c.weather
  if(!g.profiles.has(key))g.profiles.set(key,profile(c,car,g))
  return g.profiles.get(key)
}
