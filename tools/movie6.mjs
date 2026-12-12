import {session} from '../tests/v6/session.mjs'
import {edition} from '../src/drivers.js'
import {readFileSync as read,writeFileSync as write,copyFileSync,mkdirSync} from 'node:fs'
import {spawn,execFileSync} from 'node:child_process'
import {once} from 'node:events'
import {resolve} from 'node:path'
import {createHash} from 'node:crypto'
import {build} from 'esbuild'
import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
import {cars,Course,profiles} from '../src/config.js'
import {cornerLimit} from '../src/physics.js'
import {entry,preferences} from '../src/season.js'

function presets(name){
  const settings=preferences()
  Object.assign(settings,{mode:4,track:0,laps:1,intro:false,quality:1,traffic:0,rotation:0,mirror:true,music:true,commentary:true})
  const [a,b]=settings.pair
  Object.assign(a,{car:0,paint:0});Object.assign(b,{car:1,paint:1})
  if(name==='night'){
    Object.assign(settings,{track:8,mode:6})
    Object.assign(a,{car:9,paint:11,steering:1,...profiles[1],autoGas:true})
    Object.assign(b,{car:10,paint:9})
  }
  if(name==='drift'){
    Object.assign(settings,{mode:2,track:0,car:0,paint:10,player:7,steering:1,...profiles[1],autoGas:true})
  }
  return settings
}
function drive(name,t,p,q,road,car){
  const between=(a,b)=>t>=a&&t<b
  if(name==='drift'){
    const hand=between(10,15)
    return {steer:hand?.7:0,hand,gas:hand?.85:0}
  }
  const night=name==='night'
  const limit=cornerLimit(road,p,cars[car],night?55:63,.97)
  let brake=p.v>limit+.7
  let throttle=p.v<limit-.65
  let left=p.u>8,right=p.u< -8
  let boost=false,padBoost=false,gas=0,steer=0,padBrake=0
  if(night){
    if(t<7){brake=false;throttle=true;left=between(2.1,2.38);right=between(4.4,4.71)}
    boost=between(3.1,4.7)
    padBoost=between(5.3,6.6)
    steer=between(2.2,3.55)?.5:between(6.7,7.8)?-.58:0
    gas=between(5.4,9.3)?1:0
  }else if(t<10){
    left=between(1.84,2.16);right=between(5.31,5.45)
    steer=between(1.8,2.4)?.25:between(4.1,5.3)?-.34:0
    boost=between(1.22,4.33)
    padBoost=between(4.26,6.98)
    padBrake=between(1.4,1.96)?.48:0
    gas=t>=3.3?1:0
    brake=between(4.53,5.26);throttle=!brake
  }else{
    boost=p.s>2180&&p.v<limit-2&&Math.abs(p.u)<8
    padBoost=t>48&&q.v>23
    gas=t>24?1:0
  }
  return {left,right,throttle,brake,boost,padBoost,padBrake,gas,steer}
}

// Recording always belongs to the current edition. Its source is an
// instrumented build of this same checkout, inside an isolated browser.
// Only key presses, Gamepad API values and a 30 Hz clock drive the game.
const fps=30,ms=1000/fps,width=1920
const check=process.argv.includes('--check'),audioOnly=process.argv.includes('--audio')
const variant=edition.public?'public':'local'
const dir='temp/v6/movie-'+variant+'/'
const stills='previews/v6/'
const output='previews/TurboBublik6.mp4'
const file=dir+'verify.html'
const encoder=resolve('node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe')
const raw=dir+'footage.mp4',score=dir+'score.pcm',timeline=dir+'timeline.json'
const cueTypes=new Set(['count','hit','whoosh','pass','close','drift','clean','pickup','use','apex','boost','start','select','finish'])
const digest=path=>createHash('sha256').update(read(path)).digest('hex')
mkdirSync(dir,{recursive:true});mkdirSync(stills,{recursive:true});mkdirSync('qa/v6',{recursive:true})
const summary={variant,fps,width,height:width*9/16,synthetic:true,shots:[],scenes:[]}
const log=[]
let ff,closing

// No diagnostics, profile strings or subtitles are mixed into the audio.
async function capture(page,v,tag=null){
  const events=v.events.filter(([key])=>cueTypes.has(key))
  const playing=v.state==='race'||v.state==='film'
  if(tag)summary.shots.push({tag,at:log.length/fps})
  log.push({events,playing,frame:playing?v.frame:null})
  if(check)return
  const jpeg=await page.screenshot({type:'jpeg',quality:94})
  if(tag)write(stills+tag+'.jpg',jpeg)
  if(!ff.stdin.write(jpeg))await once(ff.stdin,'drain')
  if(log.length%180===0)console.log('Frames',log.length,v.state,Number(v.time||0).toFixed(2))
}

async function scene(name){
 const settings=presets(name)
 const solo=name==='drift',night=name==='night'
 const sim=entry(settings,!solo)
 const course=new Course(sim.track,sim),car=solo?sim.car:sim.players[0].car
 const t=await session({file,width:check?960:width,settings})
 const {page,key,tick,press,grid,errors}=t
 let v
 const start=log.length
 const note={name,first:start,track:settings.track,mode:settings.mode}
 const hold=async(count,tag)=>{
   for(let j=0;j<count;j++){
     v=await tick(ms)
     await capture(page,v,tag&&j===Math.floor(count*.56)?tag:null)
   }
 }
 const send=async(cmd,seconds=ms)=>{
   v=await page.evaluate(({cmd,seconds})=>{
     const held=window.held??=new Set()
     const setKey=(code,on)=>{
       if(held.has(code)===!!on)return
       if(on)held.add(code);else held.delete(code)
       window.dispatchEvent(new KeyboardEvent(on?'keydown':'keyup',{code,bubbles:true,cancelable:true}))
     }
     setKey('KeyW',cmd.throttle)
     setKey('KeyS',cmd.brake)
     setKey('KeyA',cmd.left)
     setKey('KeyD',cmd.right)
     setKey('ShiftLeft',cmd.boost)
     setKey('KeyX',cmd.use1)
     setKey('KeyC',cmd.camera)
     const axis=cmd.steer||0
     mock.axes[0]=axis?Math.sign(axis)*(.12+.84*Math.abs(axis)):0
     for(const [i,val] of [[7,cmd.gas],[6,cmd.padBrake],[1,cmd.hand],[0,cmd.padBoost],[12,cmd.use2]]){
       mock.buttons[i]={value:Number(val||0),pressed:Number(val||0)>.55}
     }
     advance(seconds)
     return probe()
   },{cmd,seconds})
   if(['error','paused'].includes(v.state))throw Error(name+' / '+v.state)
   return v
 }
 try{
   if(name==='coast'){
     await hold(54,'garage')
     await key('j')
     await hold(47,'lobby')
     for(let i=0;i<28;i++)await capture(page,await send({steer:.56,gas:.68,padBrake:.11}),i===15?'controls':null)
     await send({})
     await key('Enter')
     await hold(26,'ready')
     await press(0)
   }else if(night){
     await key('j');await hold(37)
     await key('Tab');await hold(46,'coop')
     await key('y');await hold(41,'side-by-side')
     await press(0);await hold(19)
     await key('Enter')
   }else await key('Enter')
   v=await grid()
   assert.equal(v.players.length,solo?1:2)
   assert.equal(new Set(v.grid).size,solo?1:15)
   assert.equal(v.metrics.layout,solo?'solo':night?'vertical':'horizontal')
   note.views=v.metrics
   let count=0
   while(v.state!=='race'&&count++<150){
     v=await tick(ms)
     if(name==='coast')await capture(page,v,count===50?'grid':null)
   }
   assert.equal(v.state,'race')
   const used=[0,0],shots=new Set()
   const cameras=[9.4,10.05,10.69,14.4]
   let bothMoved=0,opposing=0,recordedTail=0,tail=false
   while(v.state==='race'&&v.time<(solo?17.85:115)){
     const [a,b]=v.players,elapsed=v.time
     const cmd=drive(name,elapsed,a,b,course,car)
     if(night){
       v.players.forEach((p,i)=>{
         if(p.bag.length&&elapsed>used[i]+3&&elapsed>5){
           cmd['use'+(i+1)]=true;used[i]=elapsed
         }
       })
       if(elapsed>=cameras[0]){cmd.camera=true;cameras.shift()}
     }
     v=await send(cmd)
     const left=Math.max(...v.players.map(p=>v.total-p.s))
     if(!solo){
       if(v.players.every(p=>p.v>7))bothMoved++
       if(v.inputs[0].steer*v.inputs[1].steer<0)opposing++
       if(left<(night?370:532))tail=true
     }
     const captureNow=solo?elapsed>=8.17:night?elapsed>=1.8&&elapsed<15.9:elapsed<20.8
     if(!captureNow&&!tail&&v.state!=='finish')continue
     if(tail)recordedTail++
     let shot=null
     const photo=(id,test)=>{if(!shot&&!shots.has(id)&&test){shot=id;shots.add(id)}}
     if(solo){
       photo('drift',v.score[0].level===3&&elapsed>12.5&&v.players[0].drift>.18)
       photo('exit',elapsed>15.9)
     }else if(night){
       photo('night',elapsed>3.75)
       photo('items',elapsed>6.38&&v.players.some(p=>p.used))
       photo('cockpit',v.cam[0]===3&&elapsed>12.8)
       photo('city-finish',left<130&&v.state==='race')
     }else{
       photo('coast',elapsed>2.42)
       photo('nitro',elapsed>4.8&&v.players[1].boost)
       photo('duel',elapsed>7.23)
       photo('chase',elapsed>15.56)
       photo('last-straight',left<162)
       photo('arrive',v.players.some(p=>p.finished)&&v.state==='race')
     }
     await capture(page,v,shot)
   }
   note.time=v.time;note.finished=v.players.map(p=>p.finished)
   note.rank=v.players.map(p=>p.rank);note.items=v.players.map(p=>p.used)
   note.drift=v.score.map(s=>s.best);note.passes=v.score.map(s=>s.passes)
   note.opposing=opposing;note.bothMoved=bothMoved;note.tail=recordedTail
   const events=await page.evaluate(()=>playLog())
   note.swaps=events.filter(e=>e.i===0&&e.type==='overtake'&&e.value.driver===v.players[1]?.id)
     .map(e=>[e.time,e.value.delta,e.value.gap])
   if(!solo){
     assert(v.players.every(p=>p.finished>0))
     assert.equal(v.state,'finish')
     await hold(83,night?'team-results':'results')
   }
   if(name==='coast'){
     assert(opposing>0&&bothMoved>fps*15)
     assert(note.swaps.some((e,i)=>i>0&&note.swaps[i-1][1]!==e[1]))
     note.highlight=v.best
     assert(v.best)
     await key('ArrowRight');await key('Enter')
     await hold(176,'highlight')
     await key('ArrowDown');await hold(143)
     assert.equal(v.state,'film')
     await key('ArrowUp')
     await hold(60,'overhead')
     await key('Escape');await hold(27)
     await key('Enter')
     v=await grid();assert.equal(v.state,'countdown')
     await hold(99,'rematch')
   }else if(night)assert(note.items.some(n=>n>0))
   else assert(note.drift[0]>4.5)
   assert.deepEqual(errors,[])
   note.frames=log.length-start
   summary.scenes.push(note)
   console.log(name,note.frames,note.time,note.finished,note.swaps,note.drift,note.items,note.highlight)
 }finally{await t.browser.close()}
}

async function soundtrack(){
 const browser=await chromium.launch({channel:'msedge',headless:true,args:['--mute-audio']})
 const html=dir+'score.html'
 write(html,'<!doctype html><meta charset="utf-8">')
 const page=await browser.newPage()
 try{
   await page.goto(pathToFileURL(html).href)
   const source=await build({stdin:{contents:`import {AudioTrack} from './src/audio.js';window.AudioTrack=AudioTrack`,
     resolveDir:process.cwd()},bundle:true,format:'iife',write:false,target:'chrome110',minify:true})
   await page.addScriptTag({content:source.outputFiles[0].text})
   summary.audio=await page.evaluate(async({events,fps})=>{
     const native=new OfflineAudioContext(2,Math.round(events.length/fps*44100),44100)
     let t=0
     const clock=new Proxy(native,{get(obj,k){
       if(k==='nativeAudioContext')return obj
       if(k==='currentTime')return t
       if(k==='state')return 'running'
       const v=obj[k];return typeof v==='function'?v.bind(obj):v
     }})
     window.AudioContext=function(){return clock}
     const audio=new window.AudioTrack(true)
     await audio.unlock()
     events.forEach((v,i)=>{
       t=i/fps
       for(const [name,n,slot] of v.events)audio.sound(name,n,slot)
       audio.run(v.frame,v.playing)
     })
     const data=await native.startRendering()
     const l=data.getChannelData(0),r=data.getChannelData(1)
     const raw=new Int16Array(l.length*2)
     let peak=0,clips=0,energy=0,side=0
     for(let i=0;i<l.length;i++){
       const a=l[i],b=r[i]
       if(!Number.isFinite(a+b))throw Error('Nonfinite audio')
       peak=Math.max(peak,Math.abs(a),Math.abs(b))
       if(Math.abs(a)>=1||Math.abs(b)>=1)clips++
       energy+=a*a+b*b;side+=(a-b)**2
       raw[2*i]=Math.round(32760*a);raw[2*i+1]=Math.round(32760*b)
     }
     window.samples=new Uint8Array(raw.buffer)
     return {bytes:raw.byteLength,peak,clips,rms:Math.sqrt(energy/(2*l.length)),side:Math.sqrt(side/l.length),synth:window.turboAudio()}
   },{events:log,fps})
   const data=summary.audio
   assert.equal(data.synth.backend,'worklet-wasm')
   assert(data.synth.engines.every(v=>v.frames>0&&v.error===''))
   assert(data.clips===0&&data.rms>.01&&data.side>.001)
   const chunks=[]
   for(let i=0;i<data.bytes;i+=524288){
     const str=await page.evaluate(start=>{
       const b=window.samples.subarray(start,start+524288)
       let value=''
       for(let j=0;j<b.length;j+=16384)value+=String.fromCharCode(...b.subarray(j,j+16384))
       return btoa(value)
     },i)
     chunks.push(Buffer.from(str,'base64'))
   }
   write(score,Buffer.concat(chunks))
 }finally{await browser.close()}
 execFileSync(encoder,['-hide_banner','-loglevel','error','-y','-i',raw,'-f','s16le','-ar','44100','-ac','2','-i',score,
  '-map_metadata','-1','-c:v','copy','-c:a','aac','-b:a','192k','-movflags','+faststart',output],{windowsHide:true})
 summary.sha256=digest(output)
 write('qa/v6/movie.json',JSON.stringify(summary,null,2))
 console.log('Recorded',summary.frames,summary.duration,summary.audio.peak,summary.sha256)
}
if(audioOnly){
  const archive=JSON.parse(read(timeline,'utf8'))
  assert.equal(archive.summary.variant,variant)
  assert.equal(archive.summary.video,digest(raw))
  Object.assign(summary,archive.summary)
  log.push(...archive.log)
}else{
  if(!process.argv.includes('--frozen'))copyFileSync('temp/v6/verify.html',file)
  // Never reuse a build from a different cast, even for an offline capture.
  const {atlas}=JSON.parse(read('edition.json','utf8'))
  assert(read(file,'utf8').includes(read(atlas).toString('base64')),'Unexpected portrait atlas')
  summary.source=digest(file)
  if(!check){
    ff=spawn(encoder,['-hide_banner','-loglevel','error','-y','-f','image2pipe','-c:v','mjpeg','-framerate',String(fps),
      '-i','-','-map_metadata','-1','-c:v','libx264','-preset','veryfast','-crf','18','-pix_fmt','yuv420p','-an',raw],
      {windowsHide:true,stdio:['pipe','ignore','inherit']})
    closing=once(ff,'close')
  }
  try{
    await scene('coast')
    await scene('drift')
    await scene('night')
  }finally{if(!check){ff.stdin.end();assert.equal((await closing)[0],0)}}
  summary.frames=log.length;summary.duration=log.length/fps
  assert(summary.duration>=60&&summary.duration<=120)
  if(!check){
    summary.video=digest(raw)
    write(timeline,JSON.stringify({summary,log}))
  }else{
    write('qa/v6/movie-check.json',JSON.stringify(summary,null,2))
    console.log(summary.frames,summary.duration)
  }
}
if(!check)await soundtrack()
