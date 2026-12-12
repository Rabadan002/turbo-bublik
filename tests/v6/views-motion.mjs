import * as T from 'three'
import {Race} from '../../src/race.js'
import {Chase,trackCamera} from '../../src/chase.js'
import {RenderState} from '../../src/render-state.js'
import {writeFileSync,mkdirSync} from 'node:fs'
import assert from 'node:assert/strict'
const report={cameras:[],eyes:[],drift:[]}
const make=()=>new T.PerspectiveCamera(54,16/9,.121,770)
const round=x=>+x.toFixed(5)
for(const hz of [30,60,120,144]){
  const r=new Race({mode:8,track:1,shake:0})
  const p=r.p,c=r.course,follow=new Chase(p),cam=make()
  const t={len:16.5,width:2.48,u:p.u,s:0},car={len:4.7,width:1.96,u:p.u-2.1,s:0}
  r.others=[t,car]
  let minTruck=Infinity,maxFov=0,maxTurn=0,minTunnel=Infinity,minFloor=Infinity,maxCameraStep=0
  let prev=null
  for(let i=0;i<hz*9;i++){
    const sec=i/hz
    p.s=sec*41;p.v=p.fwd=41;p.boost=sec>=4&&sec<6
    p.heading=.36*Math.sin(6*sec);p.slip=-.31*Math.sin(6*sec)
    p.air=Math.max(0,1.3-7*(sec-7.9)**2)
    p.impact=.38;p.landing=.42
    t.s=p.s-t.len/2-2.65;t.u=p.u+(sec<3?10-3.33*sec:sec<5?0:Math.min(11,5*(sec-5)))
    car.s=p.s+sec*4-12
    follow.pose(cam,r,0,false,1/hz,sec)
    cam.updateProjectionMatrix();cam.updateMatrixWorld()
    const base=cam.position.y-c.y(follow.eyeS)
    if(sec>3.1&&sec<4.96)minTruck=Math.min(minTruck,base-4.12)
    if(c.tunnel(follow.eyeS))minTunnel=Math.min(minTunnel,6.52-base)
    minFloor=Math.min(minFloor,base)
    maxFov=Math.max(maxFov,cam.fov)
    if(prev){
      maxTurn=Math.max(maxTurn,prev.q.angleTo(cam.quaternion))
      maxCameraStep=Math.max(maxCameraStep,prev.p.distanceTo(cam.position))
    }
    prev={p:cam.position.clone(),q:cam.quaternion.clone()}
  }
  assert(minTruck>.5&&minTunnel>=0&&minFloor>2.8&&maxFov>58&&maxTurn<.12)
  for(const mode of [0,1,2])for(const back of [false,true]){
    follow.pose(cam,r,mode,back,1/hz,0)
    assert(Number.isFinite(cam.position.x+cam.fov))
  }
  report.cameras.push({hz,maxFov:round(maxFov),truckClearance:round(minTruck),tunnelClearance:round(minTunnel),minFloor:round(minFloor),maxAngleStep:round(maxTurn),maxCameraStep:round(maxCameraStep)})
}
for(const opt of [{mode:2},{mode:2,driftReward:0},{mode:8},{mode:9,driftReward:2}]){
  const r=new Race({track:0,car:0,steering:1,autoGas:true,...opt}),stages=[]
  let peak=0
  while(r.time<17){
    const turn=r.time>=10&&r.time<15
    r.update(1/60,{gas:turn?.85:0,steer:turn?.70:0,hand:turn},(e,n)=>{if(e==='apex')stages.push(n)})
    peak=Math.max(peak,r.p.driftBoost)
  }
  assert(r.bestSlide>4.5&&r.clean&&r.hits===0)
  assert.deepEqual(stages,r.opt.driftTurbo?[1,2,3]:[])
  assert.equal(peak>0,r.opt.driftTurbo)
  report.drift.push({opt,stages,peak,seconds:round(r.bestSlide),speedOut:round(r.p.fwd*3.6),points:Math.round(r.driftScore)})
}
const noSlip=new Race({mode:2,steering:1,autoGas:true,track:0})
for(let i=0;i<9*60;i++)noSlip.update(1/60,{hand:i>310})
assert.equal(noSlip.rewards.reduce((a,b)=>a+b),0)
report.handbrakeAlone=noSlip.rewards

for(const aspect of [16/9,32/9,8/9]){
  const r=new Race({mode:6,track:2,players:[{player:2,car:1,steering:1,autoGas:true},{player:0,car:0,steering:0}]})
  const cams=[make(),make()],follow=r.players.map(p=>new Chase(p))
  const state=r.renderState=new RenderState(r)
  let fractional=0,frames=0
  for(let i=0;i<144*7;i++){
    r.update(1/144,[{gas:.83,steer:-.073,boost:i>300&&i<430},{gas:.52,steer:.12,brake:i>495&&i<548?.69:0}])
    const frame=state.sample()
    assert.equal(frame.players.length,2)
    assert.equal(frame.grid.length,15)
    for(let n=0;n<2;n++){
      const seat=frame.seats[n],cam=cams[n]
      assert.equal(seat.rivals.length,14)
      assert(!seat.rivals.includes(seat.p))
      assert(seat.rivals.includes(frame.players[1-n]))
      const mode=(Math.floor(i/144)+n)%6
      cam.aspect=aspect
      if(mode<4)follow[n].pose(cam,seat,mode,n===0&&i>210&&i<255,1/144,r.time)
      else trackCamera(cam,seat,mode)
      cam.updateProjectionMatrix();cam.updateMatrixWorld()
      assert(cam.quaternion.toArray().every(Number.isFinite))
      assert(cam.position.toArray().every(Number.isFinite))
      assert(cam.fov>20&&cam.fov<90)
      const live=r.players[n],prev=state.poses[n].prev[0]
      if(Math.abs(live.s-prev)<5){
        assert(seat.p.s>=Math.min(prev,live.s)-1e-8&&seat.p.s<=Math.max(prev,live.s)+1e-8)
        if(Math.abs(seat.p.s-live.s)>1e-6&&Math.abs(seat.p.s-prev)>1e-6)fractional++
      }
      frames++
    }
  }
  assert(fractional>frames*.75)
  report.eyes.push({aspect,frames,fractional,hz:144})
}
mkdirSync('qa/v6',{recursive:true})
writeFileSync('qa/v6/views-motion.json',JSON.stringify(report,null,2))
console.log(report)
