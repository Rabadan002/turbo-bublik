// Bounded cube of learned behaviour. Persistent keys are numerical driver IDs,
// never devices, grid positions or the opponent's next control command.
import {clamp} from './config.js'
import {drivers} from './drivers.js'

const {abs,min,max,sign}=Math
const clean=x=>Number.isFinite(x)?clamp(x,0,4):0
const key=(r,p)=>r.driver*drivers.length+p.driver
export function loadMemory(source){
  const copy={}
  if(source)for(let i=0;i<drivers.length**2;i++){
    const row=source[i]
    if(row)copy[i]={inside:clean(row.inside)*.8,outside:clean(row.outside)*.8,hits:clean(row.hits)*.65}
  }
  return copy
}
function pair(world,r,p){
  return world.memory[key(r,p)]??={inside:0,outside:0,hits:0}
}
export function learnContact(world,r,p){
  const row=pair(world,r,p)
  row.hits=min(4,row.hits+1)
}
export function remember(world,r,p){
  return world.memory[key(r,p)]
}
export function learnPass(world,r,p){
  if(abs(p.u-r.u)<1||p.fwd<10||abs(p.u-r.u)>9||p.team>=0&&p.team===r.team)return
  const turn=world.course.curve(r.s+max(8,r.fwd*.38))
  if(abs(turn)<.0017)return
  const row=pair(world,r,p)
  const inside=sign(turn)*(p.u-r.u)>0
  row.inside=min(4,row.inside*.92+Number(inside))
  row.outside=min(4,row.outside*.92+Number(!inside))
}

// The computer driver may anticipate a familiar attack, but cannot turn into
// a rival once alongside. Drivers back off around frequent contact pairs.
export function defensiveLine(world,r,b,inside){
  const o=b.behind
  if(!o||b.alongside||b.pass||r.team>=0&&r.team===o.team||abs(inside)<.25)return 0
  const d=world.course.gap(r.s,o.s)
  if(d<(r.len+o.len)*.5+3||d>26)return 0
  const m=remember(world,r,o)
  if(!m)return 0
  const bias=(m.inside-m.outside)/(1+.48*m.hits)
  // A single, unambiguous pass is worth a precaution. Repeated passes
  // increase the commitment, while contacts raise the evidence threshold.
  if(abs(bias)<.73+.33*m.hits)return 0
  const target=sign(bias)*inside*clamp(5+abs(bias)*1.6,3,8.7)
  return clamp(target,b.low,b.high)
}
