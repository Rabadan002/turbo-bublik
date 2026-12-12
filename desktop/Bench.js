// Test profiles only. Uses the same keyboard and controller handlers as
// normal gameplay, without a clock override or a vehicle state write.
async function benchmark(cfg){
 const q=x=>document.querySelector(x),step=()=>new Promise(requestAnimationFrame)
 const check=(v,m)=>{if(!v)throw Error(m)}
 async function until(fn,limit=22000){
   const start=performance.now()
   while(!fn()){if(performance.now()-start>limit)throw Error('Timeout '+fn);await step()}
 }
 const key=(code,held)=>window.dispatchEvent(new KeyboardEvent(held?'keydown':'keyup',{code}))
 const tap=code=>{key(code,true);key(code,false)}
 const pad=window.__pad
 const button=(j,v)=>{pad.buttons[j]={pressed:v>.5,value:v}}
 const hit=async n=>{button(n,1);await step();await step();button(n,0);await step()}
 const tele=()=>window.turboTelemetry()
 await until(()=>q('#home')&&!q('#home').hidden)
 await document.fonts.ready;await step();await step()
 const start=performance.now()
 const report={title:document.title,kind:cfg.kind,layout:cfg.layout,load:start,controller:'virtual',inputs:[]}
 if(cfg.two){
   tap('KeyJ');await step()
   check(q('#modal').dataset.page==='duo','Lobby')
   if(cfg.layout==='vertical')await hit(0);else tap('Enter')
   await step()
   check(q('#modal').dataset.page==='duo'&&document.querySelectorAll('.ready').length===1,'Only one driver should be ready')
   if(cfg.layout==='vertical')tap('Enter');else await hit(0)
 }else if(cfg.padOnly)await hit(0);else tap('Enter')
 await until(()=>!q('#hud').hidden)
 report.grid=performance.now()-start
 if(cfg.two)key('KeyW',true)
 await until(()=>tele().state==='race'&&tele().pilots[0].speed>0)
 const c=q('#world'),g=c.getContext('webgl2'),ext=g.getExtension('WEBGL_debug_renderer_info')
 report.gpu=ext?g.getParameter(ext.UNMASKED_RENDERER_WEBGL):'unknown'
 report.ui=[innerWidth*devicePixelRatio,innerHeight*devicePixelRatio]
 report.width=c.width;report.height=c.height;report.initial=tele()
 report.voice=window.turboVoice()
 check(report.initial.grid===15&&report.initial.ai===(cfg.two?13:14),'Starting order')
 const times=[],seen=[new Set(),new Set()],counts=[0,0]
 let first=await step(),prev=first,samples=0
 if(cfg.kind==='controls'){
   key('KeyA',true);pad.axes[0]=.86;button(6,1)
   await until(()=>tele().time>.33)
   const inputs=tele().pilots;report.inputs.push(inputs)
   check(inputs[0].steer<0&&inputs[1].steer>0&&inputs[1].brake>0,'Opposite inputs')
   key('KeyA',false);pad.axes[0]=0;button(6,0)
   await until(()=>tele().time>4.5)
   key('ShiftLeft',true);await step();await step()
   report.inputs.push(tele().pilots);key('ShiftLeft',false)
   button(0,1);await step();await step()
   report.inputs.push(tele().pilots);button(0,0)
   tap('KeyC');await hit(3);report.cameras=tele().cam
   pad.connected=false;await until(()=>tele().state==='paused')
   const frozen=tele().time;tap('Enter');await step();check(tele().state==='paused','Missing controller')
   pad.index=3;pad.connected=true;await step();await step()
   check(tele().time===frozen,'Pause should freeze both drivers')
   await hit(0);await until(()=>tele().state==='race');key('KeyW',true)
   window.dispatchEvent(new Event('blur'));await step()
   check(tele().state==='paused','Focus loss');await hit(0);check(tele().state==='paused','Inactive window accepted a command');window.dispatchEvent(new Event('focus'));await step();tap('Enter');await step();key('KeyW',true)
   report.reconnected=tele()
   const viewed=[false,false]
   while(tele().time<35&&viewed.some(x=>!x)){
     const pilots=tele().pilots
     for(const i of [0,1])if(!viewed[i]&&pilots[i].bag.length){
       if(i)await hit(12);else tap('KeyX')
       await step();viewed[i]=tele().pilots[i].used>0
     }
     await step()
   }
   report.items=viewed;report.motors=window.__vibrations
   check(viewed.every(Boolean),'No independent pickup/use')
   report.race=tele();report.audio=window.turboAudio?.();report.metrics=window.turboMetrics()
   return report
 }
 while(!q('#hud').hidden&&prev-first<(cfg.short?18000:230000)){
   const t=await step();times.push(t-prev);prev=t
   if(times.length%5===0){
     samples++
     for(let i=0;i<(cfg.two?2:1);i++){
       const tags=document.querySelectorAll((i?'#tags2':'#tags')+'>div:not([hidden]) .portrait')
       for(const el of tags)seen[i].add(el.getAttribute('aria-label'))
       counts[i]+=tags.length
     }
   }
   if(times.length===120||!report.metrics&&times.length===12){
     report.metrics=window.turboMetrics();report.audio=window.turboAudio?.()
     report.mirror=!q('#mirror').hidden
   }
 }
 const sorted=times.slice().sort((a,b)=>a-b),pct=n=>sorted[Math.min(sorted.length-1,Math.floor(sorted.length*n))]
 Object.assign(report,{seconds:(prev-first)/1000,frames:times.length,fps:1000*times.length/(prev-first),
   p95:pct(.95),p99:pct(.99),worst:pct(1),over25:times.filter(n=>n>25).length,over50:times.filter(n=>n>50).length,
   tagsAvg:counts.map(v=>v/samples),seen:seen.map(s=>s.size),intervals:times.map(x=>+x.toFixed(2)),
   rows:document.querySelectorAll('#results .standing').length,dialog:q('#modal').dataset.page,
   final:tele(),sound:window.turboAudio?.(),voice:window.turboVoice()})
 if(!cfg.short){
   check(report.dialog==='finish'&&report.rows===15&&report.final.pilots.every(p=>p.finished),'No finish')
   if(cfg.two){
     key('KeyW',false)
     await hit(0);await until(()=>tele().state==='countdown')
     report.rematch=tele()
   }
 }
 return report
}
function seedBench(cfg,key){
 window.__quietTest=true;window.__vibrations=0
 const mock=window.__pad={connected:cfg.two||cfg.padOnly,id:'Standard gamepad',index:0,axes:[0,0,0,0],buttons:Array.from({length:17},()=>({pressed:false,value:0})),vibrationActuator:{playEffect:async()=>window.__vibrations++}}
 Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>mock.connected?[...Array(mock.index).fill(null),mock]:[]})
 localStorage.setItem(key,JSON.stringify({intro:false,track:cfg.track||0,car:1,mode:cfg.kind==='controls'||cfg.stress?6:4,steering:0,laps:2,damage:0,traffic:cfg.stress?3:0,quality:cfg.quality??1,mirror:true,sound:true,split:cfg.layout}))
}
window.benchmark=benchmark
