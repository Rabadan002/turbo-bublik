const seen6=[]
const oldSound=audio.sound.bind(audio)
audio.sound=(name,n,i)=>{seen6.push([name,typeof n==='object'?null:n,i||0]);oldSound(name,n,i)}
window.probe=()=>{
 const r=film?.world||race
 const info=view?.renderer?.info
 return {state,clock,two,eventId,film:film?.t,metrics:view?.metrics,cam:view?.views?.map(v=>v.camMode),
  inputs:two?data.pair.map(p=>controls.read(p.device)):[controls.read()],time:r?.time,players:r?.players.map(p=>({id:p.driver,s:p.s,u:p.u,v:p.v,gear:p.gear,steer:p.steer,boost:p.boost,nitro:p.nitro,drift:p.drift,brake:p.braking,bag:p.bag,used:p.used,out:p.out,finished:p.finished,rank:p.rank})),
  grid:r?.grid.map(v=>v.driver),total:r?.total,score:race?.seats.map(v=>({passes:v.passes,hits:v.hits,best:v.bestSlide,score:v.driftScore,level:v.driftLevel})),
  samples:race?.recorder?.frames.length,best:race?.recorder?.best,inventory:{...info?.memory,programs:info?.programs.length},
  frame:r?AudioTrack.frame(r):null,events:seen6.splice(0)}
}
window.playLog=()=>race?.recorder?.events
