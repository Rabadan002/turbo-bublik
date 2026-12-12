// Standalone engine, no photographs, game assets, speakers or desktop capture.
import {chromium} from 'playwright-core'
import {build} from 'esbuild'
import {mkdirSync,writeFileSync,unlinkSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'

mkdirSync('qa/v6',{recursive:true})
const file='qa/v6/audio-probe-'+process.pid+'.html'
const errors=[]
const bundle=await build({stdin:{contents:`import {AudioTrack} from './src/audio.js';window.AudioTrack=AudioTrack`,
  resolveDir:process.cwd()},bundle:true,format:'iife',write:false,minify:true,target:'chrome110',legalComments:'none'})
const csp="default-src 'none'; script-src 'unsafe-inline' data: 'wasm-unsafe-eval'; style-src 'unsafe-inline'; img-src data:; font-src data:"
const html=policy=>writeFileSync(file,'<!doctype html><meta charset="utf-8">'+
  '<meta http-equiv="Content-Security-Policy" content="'+policy+'"><script>'+
  bundle.outputFiles[0].text.replaceAll('</script','<\\/script')+'</script>')
const browser=await chromium.launch({channel:'msedge',headless:true,args:['--mute-audio','--autoplay-policy=no-user-gesture-required']})
function stereoWav(data,sampleRate){
  const b=Buffer.alloc(44)
  b.write('RIFF');b.writeUInt32LE(data.length+36,4);b.write('WAVEfmt ',8)
  b.writeUInt32LE(16,16);b.writeUInt16LE(1,20);b.writeUInt16LE(2,22)
  b.writeUInt32LE(sampleRate,24);b.writeUInt32LE(sampleRate*4,28)
  b.writeUInt16LE(4,32);b.writeUInt16LE(16,34);b.write('data',36);b.writeUInt32LE(data.length,40)
  return Buffer.concat([b,data])
}
const result={browser:browser.version(),csp,offline:[],live:[]}
try{
  html(csp)
  const page=await browser.newPage()
  page.on('console',m=>{if(m.type()==='error')console.log(m.text(),m.location())})
  page.on('pageerror',e=>errors.push(e.message))
  page.on('request',req=>{if(/^https?:/.test(req.url()))errors.push('External request')})
  const open=()=>page.goto(pathToFileURL(file).href)
  await open()
  const render=async({backend,rate,save})=>page.evaluate(async({backend,rate,save})=>{
    const native=window.AudioContext
    const perCar=3,carOrder=[0,1,2,6,3,4,5],duration=carOrder.length*perCar
    const ac=new OfflineAudioContext(2,duration*rate,rate)
    let t=0
    const clock=new Proxy(ac,{get(obj,k){
      if(k==='currentTime')return t
      if(k==='state')return 'running'
      if(k==='nativeAudioContext')return obj
      const v=obj[k];return typeof v==='function'?v.bind(obj):v
    }})
    window.AudioContext=function(){return clock}
    const track=new window.AudioTrack(true,backend)
    await track.unlock()
    window.AudioContext=native
    for(let i=0;i<duration*30;i++){
      t=i/30
      const car=carOrder[Math.floor(t/perCar)],x=t%perCar
      const rpm=x<1.6?1060+3640*x:x<2.1?4490+(x-1.6)*3350:6150-(x-2.1)*4600
      const p={rpm,v:5+16*x,gear:x<1.6?2:3,shift:x>=1.6&&x<1.73,throttle:x<2.1?.93:.03,longAccel:x<2.1?5:-3}
      const nearby=[{key:'test',du:4,d:12+Math.abs(x-1.8)*20,closing:18-10*x,rpm:3350,car:3,throttle:.65}]
      track.run({p,opt:{car,music:false},course:{id:0},nearby},x<2.72)
    }
    const start=performance.now()
    const buffer=await ac.startRendering()
    const ms=performance.now()-start
    const l=buffer.getChannelData(0),r=buffer.getChannelData(1)
    const raw=new Int16Array(l.length*2)
    const stats=[]
    for(const [index,car] of carOrder.entries()){
      const n=perCar*rate,from=index*n
      let sum=0,peak=0,delta=0,side=0,clips=0,prev=0
      for(let i=from;i<from+n;i++){
        const a=l[i],b=r[i]
        if(!Number.isFinite(a+b))throw Error('Nonfinite output')
        sum+=a*a+b*b;side+=(a-b)**2
        peak=Math.max(peak,Math.abs(a),Math.abs(b))
        delta=Math.max(delta,Math.abs(a-prev));prev=a
        if(Math.max(Math.abs(a),Math.abs(b))>=1)clips++
        raw[2*i]=Math.round(32760*a);raw[2*i+1]=Math.round(32760*b)
      }
      stats.push({car,rms:Math.sqrt(sum/(2*n)),side:Math.sqrt(side/n),peak,delta,clips})
    }
    let str=''
    if(save){
      const bytes=new Uint8Array(raw.buffer)
      for(let k=0;k<bytes.length;k+=16384)str+=String.fromCharCode(...bytes.subarray(k,k+16384))
    }
    return {duration,rate,backend,ms,stats,audio:window.turboAudio(),pcm:btoa(str)}
  },{backend,rate,save})
  for(const [rate,backends] of [[48000,['auto','worklet-js','web-audio','worklet-js','auto','auto','worklet-js']],[44100,['auto','worklet-js']]]){
    let reference=null
    for(const [i,backend] of backends.entries()){
      const {pcm,...data}=await render({rate,backend,save:i<2})
      console.log(rate,backend,data.ms.toFixed(1),data.audio)
      if(pcm){
        const raw=Buffer.from(pcm,'base64')
        data.sha256=createHash('sha256').update(raw).digest('hex')
        if(i===0){
          reference=raw
          if(rate===48000)writeFileSync('qa/v6/audio-demo.wav',stereoWav(raw,rate))
        }else{
          let changes=0,peak=0,energy=0
          for(let offset=0;offset<raw.length;offset+=2){
            const diff=raw.readInt16LE(offset)-reference.readInt16LE(offset)
            changes+=Number(!!diff);peak=Math.max(peak,Math.abs(diff));energy+=diff*diff
          }
          data.pcm16vsWasm={changes,peak,rms:Math.sqrt(energy/(raw.length/2))}
          console.log(data.pcm16vsWasm)
        }
      }
      assert.equal(data.audio.backend,backend==='auto'?'worklet-wasm':backend)
      assert(data.stats.every(row=>row.clips===0&&row.rms>.01&&row.side>.001))
      assert.equal(data.audio.error,'')
      result.offline.push(data)
    }
  }
  for(const [policy,expected,starts] of [[csp,'worklet-wasm',20],[csp.replace(" 'wasm-unsafe-eval'",''),'worklet-js',1],[csp.replace(' data:',''),'web-audio',1]]){
    html(policy);await open()
    const run=await page.evaluate(async starts=>{
      const track=new window.AudioTrack(true)
      await track.unlock()
      const wait=n=>new Promise(r=>setTimeout(r,n))
      const rows=[]
      for(let i=0;i<starts;i++){
        const race={p:{rpm:4300,v:39,gear:3,throttle:.85,longAccel:3},opt:{car:i%7,music:true},course:{id:0},nearby:[]}
        track.sound('select')
        track.run(race,true)
        await wait(340)
        const on=window.turboAudio()
        track.silence()
        await wait(410)
        rows.push({on,off:window.turboAudio()})
      }
      await track.ctx.close()
      return rows
    },starts)
    console.log(expected,run.at(-1))
    assert(run.every(row=>row.on.backend===expected&&row.on.state==='running'))
    assert(run.every(row=>row.off.liveNodes===run[0].off.liveNodes))
    if(expected!=='web-audio')assert(run.every(row=>row.on.frames>0&&row.on.rms>0&&row.on.peak<1))
    result.live.push({policy,expected,starts,run})
  }
  assert.deepEqual(errors,[])
  writeFileSync('qa/v6/audio-regression.json',JSON.stringify(result,null,2))
}finally{
  await browser.close()
  unlinkSync(file)
}
