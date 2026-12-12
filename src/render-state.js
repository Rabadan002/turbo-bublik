// A read-only view over the live simulation. Only the fields used for pose
// have a previous sample. Timers, ranks and collision state live in Race.
const carKeys=['s','u','heading','air','airPitch','roll','nose','bounce','wheelAngle','slip','distance','fwd','braking']
const trafficKeys=['s','u','turn','distance']
const mix=(a,b,t)=>a+(b-a)*t

class Pose{
  constructor(body){
    this.live=body
    this.keys=body.driver==null?trafficKeys:carKeys
    this.prev=new Float64Array(this.keys.length+4)
    this.draw=Object.create(body)
    if(body.wheelTurn)this.draw.wheelTurn=[0,0,0,0]
    this.capture()
  }
  capture(){
    const {live,prev,keys}=this
    for(let i=0;i<keys.length;i++)prev[i]=live[keys[i]]||0
    if(live.wheelTurn)for(let i=0;i<4;i++)prev[keys.length+i]=live.wheelTurn[i]
  }
  sample(alpha){
    const {live,draw,prev,keys}=this
    // Open roads recycle distant traffic. Never interpolate across the map.
    if(Math.abs(live.s-prev[0])>5||Math.abs(live.u-prev[1])>3)alpha=1
    for(let i=0;i<keys.length;i++){
      const k=keys[i],a=prev[i],b=live[k]||0
      draw[k]=k==='heading'&&Math.abs(b-a)>Math.PI?
        a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*alpha:mix(a,b,alpha)
    }
    if(live.wheelTurn)for(let i=0;i<4;i++)draw.wheelTurn[i]=mix(prev[keys.length+i],live.wheelTurn[i],alpha)
  }
}
export class RenderState{
  constructor(race){
    this.source=race
    this.poses=race.bodies.map(v=>new Pose(v))
    this.frame=Object.create(race)
    this.frame.grid=this.poses.slice(0,race.grid.length).map(x=>x.draw)
    // Both eyes use the same sampled poses, including the other human.
    // A seat's rivals differ from Race.rivals, which now contains bots only.
    const players=race.players??[race.p]
    this.frame.players=players.map(p=>this.frame.grid[race.grid.indexOf(p)])
    this.frame.p=this.frame.players[0]
    this.frame.rivals=this.frame.grid.filter(p=>p!==this.frame.p)
    this.frame.traffic=this.poses.slice(race.grid.length).map(x=>x.draw)
    this.frame.others=[...this.frame.traffic,...this.frame.rivals]
    this.frame.seats=players.map((p,i)=>{
      const state=Object.create(race.seats?.[i]??race)
      state.grid=this.frame.grid
      state.traffic=this.frame.traffic
      state.pickups=race.pickups
      state.players=this.frame.players
      state.p=this.frame.players[i]
      state.rivals=state.grid.filter(v=>v!==state.p)
      state.others=[...state.traffic,...state.rivals]
      return state
    })
  }
  capture(){for(const q of this.poses)q.capture()}
  sample(current=false){
    const alpha=current||this.source.finished?1:Math.max(0,Math.min(1,this.source.acc*120))
    for(const q of this.poses)q.sample(alpha)
    return this.frame
  }
}
