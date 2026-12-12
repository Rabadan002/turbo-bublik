// Pose sampling and playback adapted from Apex Overdrive Replay.ts (MIT).
// The timeline uses simulation timestamps. It never advances the live race.
const carKeys='s u heading v lat cross yaw steer slip drift nitro boost rpm gear shift roll nose braking distance impact longAccel latAccel fwd reverse bounce bounceRate wheelAngle wheelspin locked speed turn air airPitch vertical landing hit damage dentSide dentEnd shield immune grippy turbo superBoost throttle driftBoost pulse repair rank finished out selected'.split(' ')
import {roadTypes} from './fleet.js'
const kinds=Object.keys(roadTypes)
const roadKeys='s u speed turn distance cross braking hit damage way signal len width color tint slot'.split(' ')
const floors=new Set('gear boost reverse locked rank finished out selected way signal len width color tint slot'.split(' '))
const surfaces=['asphalt','grass','ice','gravel','snow','sand']
const wheelKeys=['wheelTurn','wheelLift']
const rate=20
function write(buf,k,p,keys){
 if(keys===roadKeys){buf[k++]=Number(p.key.slice(1));buf[k++]=kinds.indexOf(p.type)}
 for(const name of keys)buf[k++]=Number(p[name])||0
 if(keys===carKeys){
   for(const name of wheelKeys)for(const x of p[name])buf[k++]=x
   for(let i=0;i<3;i++)buf[k++]=p.bag[i]??-1
   buf[k++]=surfaces.indexOf(p.surface)
 }
 return k
}
function pose(out,keys,a,b,k,f){
 if(keys===roadKeys){out.key='t'+a[k++];out.type=kinds[a[k++]]}
 const teleport=Math.abs(a[k]-b[k])>32||Math.abs(a[k+1]-b[k+1])>9
 const t=teleport?0:f
 for(const key of keys){
   const start=a[k],d=b[k++]-start
   out[key]=floors.has(key)?start:start+t*(key==='heading'?Math.atan2(Math.sin(d),Math.cos(d)):d)
 }
 if(keys===carKeys){
   for(const name of wheelKeys)for(let i=0;i<4;i++){out[name][i]=a[k]+(b[k]-a[k])*t;k++}
   out.bag.length=0
   for(let i=0;i<3;i++){const item=a[k++];if(item>=0)out.bag.push(item)}
   out.surface=surfaces[a[k++]]||'asphalt'
 }
 return k
}
export class Recorder{
 constructor(race,maxMB=48){
   this.stride=race.grid.length*(carKeys.length+12)+race.traffic.length*(roadKeys.length+2)+race.pickups.length+1
   this.limit=Math.max(16,Math.floor(maxMB*1024*1024/8/this.stride))
   this.frames=[];this.skip=1;this.events=[];this.highlights=[]
   this.players=race.players.length;this.air=[];this.touched=[];this.battles=new Map()
   this.capture(race)
 }
 capture(r){
   if(!r.finished&&r.tick%(6*this.skip))return
   if(this.frames.length>=this.limit){
     // An endurance race retains its start and finish by reducing sample rate.
     this.frames=this.frames.filter((_,i)=>!(i%2));this.skip*=2
     if(!r.finished&&r.tick%(6*this.skip))return
   }
   const frame=new Float64Array(this.stride)
   frame[0]=r.time
   let k=1
   for(const p of r.grid)k=write(frame,k,p,carKeys)
   for(const p of r.traffic)k=write(frame,k,p,roadKeys)
   for(const v of r.pickups)frame[k++]=v.cool
   this.frames.push(frame);this.duration=r.time
   r.players.forEach((p,i)=>{
     if(p.air>.34&&!this.air[i])this.air[i]=r.time
     if(p.air<.02&&this.air[i]){
       if(r.time-this.air[i]>.25)this.mark('Прыжок',this.air[i],i,3)
       this.air[i]=0
     }
   })
 }
 event(r,type,value,i=0){
   const t=r.time,p=r.players[i]||r.p
   if(this.events.length<8192)this.events.push({time:t,i,type,value:type==='arrive'?p.driver:value})
   if(type==='hit')this.touched[i]=t
   if(type==='overtake'&&value.gap<6.2){
     const key=i+':'+value.driver,old=this.battles.get(key)
     if(old&&old.delta!==value.delta&&t-old.t<9&&t-old.t>.28){
       this.mark('Ответная атака',old.t,i,12+(r.players.some(x=>x.driver===value.driver)?5:0),t)
     }else if(value.delta>0)this.mark('Обгон',t,i,4)
     if(value.delta>0&&this.touched[i]&&t-this.touched[i]<8)this.mark('Возвращение в борьбу',this.touched[i],i,8,t)
     this.battles.set(key,{t,delta:value.delta})
   }
   if((type==='drift'||type==='clean')&&value>400)this.mark(type==='clean'?'Чистый выход':'Затяжной занос',t,i,6)
   if(type==='arrive'&&p.finished&&r.grid.some(v=>v!==p&&v.finished&&Math.abs(v.finished-p.finished)<.5))this.mark('Фотофиниш',p.finished,i,10)
 }
 mark(title,t,slot,score,end=t){
   const h={title,start:Math.max(0,t-3.6),slot,score,end:end+3.3}
   this.highlights.push(h)
   this.highlights.sort((a,b)=>b.score-a.score)
   if(this.highlights.length>32)this.highlights.length=32
 }
 get best(){return this.highlights[0]}
 snapshot(r){
   const grid=r.grid.map(v=>({...v,wheelTurn:[...v.wheelTurn],wheelLift:[...v.wheelLift],bag:[]}))
   const traffic=r.traffic.map(v=>({...v}))
   return {course:r.course,opt:{...r.opt},mode:r.mode,total:r.total,driver:r.driver,time:0,grid,traffic,
     p:grid[0],players:grid.slice(0,this.players),rivals:grid.slice(this.players),others:[...traffic,...grid.slice(this.players)],pickups:r.pickups.map(v=>({...v}))}
 }
 sample(out,time){
   const list=this.frames,t=Math.max(0,Math.min(time,this.duration))
   let l=0,h=list.length-1
   while(h-l>1){const mid=(h+l)>>1;if(list[mid][0]<=t)l=mid;else h=mid}
   const a=t>=this.duration||list[h][0]<=t?list[h]:list[l],b=list[h]
   const f=Math.max(0,Math.min(1,(t-a[0])/(b[0]-a[0]||1)))
   let k=1
   for(const p of out.grid)k=pose(p,carKeys,a,b,k,f)
   for(const p of out.traffic)k=pose(p,roadKeys,a,b,k,f)
   for(const q of out.pickups)q.cool=a[k++]
   out.time=t;out.tick=Math.round(t*rate*6)
   return out
 }
}

