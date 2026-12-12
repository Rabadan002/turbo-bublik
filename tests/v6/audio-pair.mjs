import {chromium} from 'playwright-core'
import {build} from 'esbuild'
import {writeFileSync,mkdirSync,unlinkSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {execFileSync} from 'node:child_process'
import assert from 'node:assert/strict'
import {Race} from '../../src/race.js'
import {Input} from '../../src/input.js'
import {AudioTrack} from '../../src/audio.js'
import {cars} from '../../src/config.js'

// Synthetic controls only. Route independent input through the real seat
// and 120 Hz physics code, then use the movie encoder's offline audio clock.
const handlers={}
globalThis.window={addEventListener(key,fn){(handlers[key]??=[]).push(fn)}}
const gamepad={id:'controller',index:0,connected:true,axes:[0,0,0],buttons:Array.from({length:16},()=>({pressed:false,value:0}))}
Object.defineProperty(navigator,'getGamepads',{value:()=>[gamepad]})
const control=new Input(()=>{},()=>{},()=>{})
const key=(code,pressed)=>handlers[pressed?'keydown':'keyup'].forEach(f=>f({code,preventDefault(){}}))
const press=(id,value)=>{gamepad.buttons[id]={pressed:value>.55,value}}
const frames=[],fps=30,seconds=3
const scenarios=[]
for(let j=0;j<cars.length;j+=2){
  const pair=[j,j+1],swapViews=j%4===2
  const race=new Race({mode:6,track:j%11,laps:1,traffic:1,swapViews,music:j>=8,players:[
    {player:7,car:j,steering:2,device:'keyboard'},{player:0,car:j+1,steering:0,device:'gamepad'}]})
  let opposite=0,steps=0
  for(let i=0;i<seconds*fps;i++){
    key('KeyW',true);key('KeyA',i>=20&&i<32);key('ShiftLeft',i>37&&i<61)
    gamepad.axes[0]=i>=20&&i<32?.64:0
    press(7,i<20||i>=32?1:0);press(6,i>=20&&i<32?.79:0);press(0,i>=66?1:0)
    control.poll()
    const inputs=[control.read('keyboard'),control.read('gamepad')]
    if(inputs[0].steer<0&&inputs[1].steer>0&&inputs[0].gas===1&&inputs[1].brake>.7)opposite++
    const events=[]
    race.update(1/fps,inputs,(key,n,slot)=>{if(['hit','apex','drift','boost','clean','whoosh'].includes(key))events.push([key,n,slot])})
    const frame=AudioTrack.frame(race)
    assert.equal(frame.channels.length,2)
    assert.deepEqual(frame.channels.map(v=>v.car),pair)
    assert.equal(frame.channels[0].pan<0,!swapViews)
    assert.equal(frame.channels[0].pan,-frame.channels[1].pan)
    assert.equal(new Set(frame.nearby.map(o=>o.key)).size,frame.nearby.length)
    assert(frame.nearby.every(o=>!race.players.some(p=>p.key===o.key)))
    if(frame.channels[0].p.rpm!==frame.channels[1].p.rpm)steps++
    frames.push({frame,events})
  }
  assert.equal(opposite,12);assert(steps>=40)
  scenarios.push({pair,swapViews,steps,opposite})
  control.clear()
}
const race=new Race({mode:4,track:0,laps:1,music:true,players:[{player:7,car:0,steering:0},{player:0,car:1,steering:0}]})
let finaleAt=null,finishedAt=null
while(!race.finished&&race.time<240){
  const events=[]
  race.update(1/fps,[{gas:.82},{gas:1}],(key,n,slot)=>{
    if(['hit','apex','drift','boost','clean','whoosh','finish'].includes(key))events.push([key,n,slot])
  })
  const frame=AudioTrack.frame(race)
  if(frame.finale&&!finaleAt)finaleAt=race.time
  if(frame.channels.some(channel=>channel.ended)&&!finishedAt)finishedAt=race.time
  if(frame.finale)frames.push({frame,events})
}
assert(race.finished&&finishedAt&&finaleAt&&finaleAt<finishedAt)
const dir='temp/v6/audio'
mkdirSync(dir,{recursive:true});mkdirSync('qa/v6',{recursive:true})
const test=dir+'/sound.html'
const pack=await build({stdin:{contents:`import {AudioTrack} from './src/audio.js';window.AudioTrack=AudioTrack`,
  resolveDir:process.cwd()},bundle:true,format:'iife',write:false,minify:true,target:'chrome110',legalComments:'none'})
writeFileSync(test,'<!doctype html><meta charset="utf-8"><script>'+pack.outputFiles[0].text.replaceAll('</script','<\\/script')+'</script>')
const browser=await chromium.launch({channel:'msedge',headless:true,args:['--mute-audio','--autoplay-policy=no-user-gesture-required']})
const result={browser:browser.version(),scenarios,finaleAt,finishedAt,raceTime:race.time,rows:[],errors:[]}
try{
  const page=await browser.newPage()
  page.on('pageerror',e=>result.errors.push(e.message))
  page.on('request',req=>{if(/^https?:/.test(req.url()))result.errors.push('external')})
  await page.goto(pathToFileURL(test).href)
  for(const [backend,rate] of [['auto',44100],['worklet-js',48000],['web-audio',48000]]){
    const {pcm,...row}=await page.evaluate(async({frames,fps,backend,rate})=>{
      const native=window.AudioContext
      const extra=4
      const length=Math.ceil((frames.length/fps+extra)*rate)
      const ac=new OfflineAudioContext(2,length,rate)
      let t=0
      const virtual=new Proxy(ac,{get(obj,k){
        if(k==='currentTime')return t
        if(k==='state')return 'running'
        if(k==='nativeAudioContext')return obj
        const v=obj[k];return typeof v==='function'?v.bind(obj):v
      }})
      window.AudioContext=function(){return virtual}
      const audio=new window.AudioTrack(true,backend)
      await audio.unlock();window.AudioContext=native
      // Alternate the audible listener at idle before the 20-car series.
      const probe={p:{rpm:4200,v:0,gear:3,throttle:.84,longAccel:0},car:0}
      for(let i=0;i<4*fps;i++){
        t=i/fps
        audio.run({channels:[{...probe,pan:-.52,ended:t>=2},{...probe,pan:.52,ended:t<2}],
          course:{id:0},opt:{car:0,music:false},nearby:[]},true)
      }
      const tunings=[]
      let music=false
      frames.forEach(({frame,events},i)=>{
        t=i/fps+extra
        for(const [key,n,slot] of events)audio.sound(key,n,slot)
        audio.run(frame,true)
        if(i%90===37)tunings.push(window.turboAudio().engines.map(v=>[v.car,v.voice,v.pitch]))
        music ||= window.turboAudio().finale
      })
      const start=performance.now()
      const buffer=await ac.startRendering()
      const ms=performance.now()-start
      const l=buffer.getChannelData(0),r=buffer.getChannelData(1)
      const bytes=new Int16Array(length*2)
      let peak=0,clips=0,energy=0,side=0
      const ears=[[0,0],[0,0]]
      for(let i=0;i<length;i++){
        const a=l[i],b=r[i]
        if(!Number.isFinite(a+b))throw Error('Nonfinite output')
        if(i<rate*4&&i%(rate*2)>rate*.35){
          const ear=ears[Math.floor(i/(rate*2))]
          ear[0]+=a*a;ear[1]+=b*b
        }
        energy+=a*a+b*b;side+=(a-b)**2
        peak=Math.max(peak,Math.abs(a),Math.abs(b))
        if(Math.max(Math.abs(a),Math.abs(b))>=1)clips++
        bytes[2*i]=Math.round(32760*a);bytes[2*i+1]=Math.round(32760*b)
      }
      let str=''
      if(backend==='auto'){
        const data=new Uint8Array(bytes.buffer)
        for(let i=0;i<data.length;i+=16384)str+=String.fromCharCode(...data.subarray(i,i+16384))
      }
      return {duration:length/rate,rate,ms,backend,peak,clips,rms:Math.sqrt(energy/(length*2)),side:Math.sqrt(side/length),
        leftDb:10*Math.log10(ears[0][0]/ears[0][1]),rightDb:10*Math.log10(ears[1][1]/ears[1][0]),music,tunings,
        audio:window.turboAudio(),pcm:btoa(str)}
    },{frames,fps,backend,rate})
    const expected=backend==='auto'?'worklet-wasm':backend
    console.log(expected,row.duration,row.rms,row.peak,row.clips,row.leftDb,row.rightDb)
    assert(row.clips===0&&row.peak<1&&row.rms>.01&&row.side>.001)
    assert(row.leftDb>3&&row.rightDb>3&&row.music)
    assert(row.audio.engines.every(v=>v.backend===expected&&v.error===''&&(expected==='web-audio'||v.frames>=rate*25)))
    const tunings=row.tunings.slice(0,10).flat()
    assert.equal(tunings.length,20)
    for(const [car,voice,pitch] of tunings){
      assert.equal(voice,cars[car].sound??car)
      assert.equal(pitch,cars[car].pitch??1)
    }
    result.rows.push(row)
    if(pcm)execFileSync('node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe',['-y','-hide_banner','-loglevel','error',
      '-f','s16le','-ar',String(rate),'-ac','2','-i','-','-c:a','aac','-b:a','192k','qa/v6/audio-pair.m4a'],
      {windowsHide:true,input:Buffer.from(pcm,'base64')})
  }
  result.cycles=await page.evaluate(async(frame)=>{
    const wait=n=>new Promise(r=>setTimeout(r,n))
    const audio=new window.AudioTrack(true)
    await audio.unlock()
    const samples=[]
    for(let i=0;i<20;i++){
      audio.run({...frame,channels:frame.channels.slice(0,1+i%2)},true)
      audio.sound('hit',8,0);audio.sound('hit',8,1)
      await wait(350)
      const active=window.turboAudio()
      audio.silence()
      await wait(460)
      audio.prune()
      const resting=window.turboAudio()
      samples.push({voices:active.engines.filter(v=>v.active).length,live:resting.liveNodes,tail:resting.transientNodes})
    }
    await audio.ctx.close()
    return samples
  },frames[750].frame)
  assert(result.cycles.every((sample,i)=>sample.voices===1+i%2&&sample.tail===0&&sample.live===result.cycles[0].live))
  assert.deepEqual(result.errors,[])
  writeFileSync('qa/v6/audio-pair.json',JSON.stringify(result,null,2))
}finally{await browser.close();unlinkSync(test)}
