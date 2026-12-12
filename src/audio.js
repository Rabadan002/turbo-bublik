import {cars} from './config.js'
import {makePowertrain} from './audio-worklet.js'
// Local Web Audio synthesis. No samples, streaming, microphone or network.
// Engine orders, intake colour, exhaust body, rasp, forced induction level.
const motors=[
  [3.00,1.52,.88,.68,.85], // M4
  [4.00,1.01,1.08,.46,.74], // RS 6
  [4.00,1.98,1.22,.84,.39], // AMG GT
  [2.00,1.03,.75,.98,1.0], // Искра
  [3.00,1.48,.93,1.0,.22], // Стрела
  [2.50,.97,1.29,.52,.52], // Тайга
  [3.00,1.02,1.01,.92,1.24] // GT-R
]
const hz=n=>440*2**((n-69)/12)
const clip=(x,l=0,h=1)=>Math.max(l,Math.min(x,h))
const follow=(param,value,t,lag=.038)=>param.setTargetAtTime(value,t,lag)
const beatLengths=[.126,.133,.119,.124,.116,.136,.128,.139]
const tonics=[57,59,54,55,60,57,52,55]
const melody=[0,0,7,9,12,0,16,0,14,12,0,7,0,4,0,0,5,0,9,12,14,0,12,0,9,7,9,0,5,0,0,0,
  4,0,7,9,11,0,14,0,12,7,0,4,0,2,0,0,2,0,5,7,9,0,11,12,0,0,7,0,4,0,0,0]
const bassNotes=[0,-3,5,5,4,-3,-5,-5]

// Account for connected nodes rather than estimating them from frame rate.
const nodes=new WeakMap()
function connected(ctx,node){
  const info=nodes.get(ctx)
  info.liveNodes++
  info.peakNodes=Math.max(info.peakNodes,info.liveNodes)
  return node
}
function release(ctx,...ends){
  for(const node of ends)node.disconnect()
  nodes.get(ctx).liveNodes-=ends.length
}
function gain(ctx,level,out){
  const node=connected(ctx,ctx.createGain());node.gain.value=level;node.connect(out)
  return node
}
function band(ctx,kind,freq,q){
  const filter=connected(ctx,ctx.createBiquadFilter())
  filter.type=kind;filter.frequency.value=freq;filter.Q.value=q
  return filter
}
function partials(ctx,spectrum,out){
  const osc=connected(ctx,ctx.createOscillator()),level=gain(ctx,0,out)
  osc.setPeriodicWave(ctx.createPeriodicWave(new Float32Array(spectrum.length),Float32Array.from(spectrum)))
  osc.connect(level);osc.start()
  return {pitch:osc.frequency,vol:level.gain}
}
function noiseLayer(ctx,noise,out,type,frequency,q,offset){
  const source=connected(ctx,ctx.createBufferSource()),filter=band(ctx,type,frequency,q)
  source.loop=true;source.buffer=noise
  const level=gain(ctx,0,out)
  source.connect(filter).connect(level);source.start(0,offset)
  return {pitch:filter.frequency,vol:level.gain}
}
function modulate(channel,pitch,volume,t,lag=.036){
  follow(channel.pitch,pitch,t,lag)
  follow(channel.vol,volume,t,lag)
}

// Two private drivetrains share only the output bus. The same channel
// handles a single driver, a second driver, and offline edits from a replay.
class EngineChannel{
  constructor(track,slot){
    const c=this.ctx=track.ctx,noise=track.noise
    this.backend=track.backend
    this.tone=track.tone.bind(track)
    this.hiss=track.hiss.bind(track)
    this.info={backend:'starting',active:false,frames:0,peak:0,rms:0,error:''}
    this.pan=connected(c,c.createStereoPanner())
    this.pan.connect(track.road)
    this.road=gain(c,0,this.pan)
    // Keep the two engines independent when the same model is selected.
    const delta=slot*.279
    this.exhaust=noiseLayer(c,noise,this.road,'bandpass',118,1.42,.3+delta)
    this.spool=noiseLayer(c,noise,this.road,'bandpass',1730,9.3,.8+delta)
    this.turbine=partials(c,[0,.9,.09],this.road)
    this.tire=noiseLayer(c,noise,this.road,'bandpass',905,7.1,2.1+delta)
    this.scrub=partials(c,[0,.89,.51,.22,.13],this.road)
    this.nitrous=noiseLayer(c,noise,this.road,'bandpass',920,1,.61+delta)
  }
  async prepareEngine(){
    const ctx=this.ctx
    try{
      const motor=await makePowertrain(ctx,this.backend)
      if(!motor)return this.fallback()
      this.motor=connected(ctx,motor)
      // DC rejection, presence of the manifold and a load-dependent mix.
      this.dc=band(ctx,'highpass',42,.55)
      this.presence=band(ctx,'peaking',1020,.65)
      this.presence.gain.value=5
      this.engine=gain(ctx,0,this.road)
      motor.connect(this.dc).connect(this.presence).connect(this.engine)
      motor.port.onmessage=e=>Object.assign(this.info,e.data)
      motor.onprocessorerror=()=>this.fallback('Ошибка звукового процессора')
    }catch(error){this.fallback(error.message)}
  }
  fallback(error=''){
    if(this.body)return
    const ctx=this.ctx
    if(this.motor){
      this.motor.port.onmessage=null;this.motor.port.close()
      release(ctx,this.motor,this.dc,this.presence,this.engine)
      this.motor=null
    }
    this.info.backend='web-audio';this.info.error=error.replace(/data:text\/javascript\S+/,'[local processor]').slice(0,320)
    const intake=band(ctx,'lowpass',1500,.4)
    this.intakeFilter=intake.frequency;intake.connect(this.road)
    this.body=partials(ctx,[0,.82,.22,.11,.08,.04,.05,.016],intake)
    this.firing=partials(ctx,[0,1,.48,.36,.15,.23,.09,.078,.073,.03,.021],intake)
    this.intake=partials(ctx,[0,.55,.27,.54,.27,.095,.15,.12,.02],intake)
  }
  stop(t){
    if(!this.running)return
    this.running=this.active=this.info.active=false
    follow(this.road.gain,0,t,.029)
    if(this.motor)this.motor.parameters.get('active').setValueAtTime(0,t+.17)
  }
  play({p,car,pan=0},level,t){
    const spec=cars[car]||cars[0]
    const voice=spec.sound??car
    const ratio=spec.pitch??1
    if(!this.running||pan!==this.info.pan){
      this.info.pan=pan
      follow(this.pan.pan,pan,t,.043)
    }
    if(!this.running||level!==this.level){
      this.level=level
      follow(this.road.gain,level,t,.032)
    }
    this.info.car=car;this.info.voice=voice;this.info.pitch=ratio;this.info.active=true
    const gear=p.reverse?-1:p.gear
    if(!this.running){
      this.running=true;this.gear=gear;this.landing=0;this.throttle=0;this.relief=0
      this.active=false;this.steady=0;this.lastRpm=p.rpm;this.previous=t
    }
    if(gear!==this.gear){
      this.tone(49,.117,.123,0,'triangle',29,this.road)
      this.hiss(1905,510,.225,.21,.97,0,this.road)
      if(gear>this.gear)this.hiss(317,102,.102,.41,1.74,.083,this.road)
      if(voice===2&&gear>this.gear)this.burble(.04)
      this.gear=gear
    }
    if(p.landing>.23&&this.landing<.13){
      this.tone(43,.268,.214*p.landing,0,'sine',26,this.road)
      this.hiss(334,104,.292,.57*p.landing,1.27,0,this.road)
    }
    this.landing=p.landing||0
    const [order,intake,body,rasp,turbo]=motors[voice]||motors[0]
    const shaft=clip((p.rpm||895)*ratio,600,8600)/60
    const rpm=shaft+.33*Math.sin(t*23)+.09*Math.sin(t*37)
    const speed=clip(Math.hypot(p.v||0,p.lat||0)/77)
    const boost=!!(p.boost||p.superBoost||p.turbo||p.driftBoost)
    const throttle=clip(p.throttle??.31+(p.longAccel||0)*.087-(p.braking||0)*.4)
    const effort=clip(.10+.66*throttle+(p.longAccel||0)*.038-(p.braking||0)*.15+(boost?.3:0))*(p.shift?.28:1)*(p.air>.04?.62:1)
    const load=(.68+.46*effort)*(p.shift?.63:1)
    const contact=p.air>.04?0:1
    const rough=p.surface&&p.surface!=='asphalt'&&p.surface!=='ice'?1:0
    const skid=clip(Math.max(p.drift||0,p.wheelspin||0,p.locked?.8:0))*clip(speed*8)*contact
    const strain=clip(effort*(shaft-28)/87)*turbo
    // Take the edge off a sustained resonant note on long straights.
    const dt=clip(t-this.previous,0,.2)
    this.steady=clip(this.steady+(Math.abs(p.rpm-this.lastRpm)<320*dt?dt*.35:-dt*2))
    this.previous=t;this.lastRpm=p.rpm
    if(this.motor){
      const params=this.motor.parameters
      if(!this.active){
        const active=params.get('active')
        active.cancelScheduledValues(t);active.setValueAtTime(1,t)
        this.active=true
      }
      params.get('car').setValueAtTime(voice,t)
      params.get('rpm').setValueAtTime(shaft*60,t)
      params.get('gas').setValueAtTime(throttle,t)
      params.get('load').setValueAtTime(effort,t)
      follow(this.engine.gain,(1.24+.55*effort)*(p.shift?.59:1)*(1-.19*this.steady),t,.019)
    }else if(this.body){
      follow(this.intakeFilter,520+rasp*shaft*10+effort*722,t)
      modulate(this.body,rpm*(order*.25)+1,.187*load*body,t,.018)
      modulate(this.firing,rpm*order,.106*load*rasp,t,.015)
      modulate(this.intake,rpm*intake*1.013,.09*load,t,.024)
    }
    if(this.throttle-throttle>.35&&shaft>51&&t>this.relief){
      this.hiss(3370,782,.3,.21*turbo,1.63,0,this.road)
      this.hiss(285,91,.15,.29*rasp,1.3,.047,this.road)
      if(voice===6){
        this.hiss(4310,1530,.162,.13,2.1,.071,this.road)
        this.hiss(3680,1290,.187,.091,2.5,.143,this.road)
      }
      if(voice===2)this.burble(.09)
      this.relief=t+.58
    }
    this.throttle=throttle
    modulate(this.exhaust,88+shaft*1.6,(this.body?.59:.31)*load*body,t,.024)
    modulate(this.spool,1455+shaft*16,(voice===6?.293:.196)*strain,t,.074)
    modulate(this.turbine,774+shaft*9,(voice===6?.022:.016)*strain,t,.098)
    modulate(this.tire,864+speed*411+Math.sin(23*t)*127,.53*skid,t)
    modulate(this.scrub,677+speed*238+Math.sin(t*42)*56,.047*skid*(1-rough*.66),t,.021)
    modulate(this.nitrous,727+speed*1035,boost?.28:0,t,.078)
    return {speed,contact,rough}
  }
  burble(delay){
    // Short low-pressure exhaust pulses after a torque interruption.
    this.hiss(710,141,.112,.35,1.03,delay,this.road)
    this.tone(47,.127,.096,delay,'triangle',31,this.road)
    this.hiss(591,190,.111,.23,1.28,delay+.086,this.road)
  }
}


export class AudioTrack{
  constructor(on,backend='auto'){
    this.on=on;this.step=0;this.next=0
    this.backend=backend
    this.effects=new Map()
    this.info={backend:'off',frames:0,rms:0,peak:0,liveNodes:0,peakNodes:0,transientNodes:0,swept:0,error:''}
    window.turboAudio=()=>{
      const engines=this.channels?.map(channel=>({...channel.info}))??[]
      return {...this.info,...engines[0],engines,sampleRate:this.ctx?.sampleRate,state:this.ctx?.state}
    }
  }

  // This is also the serializable snapshot used by the local replay encoder.
  // Position differences use the same lap seam as collision detection.
  static frame(race){
    if(!race)return null
    if(race.nearby)return race
    const {p,opt,course:c}=race,nearby=[]
    const listeners=race.players?.includes(p)?race.players:[p]
    const paired=listeners.length===2,sign=opt.swapViews?-1:1
    const channels=listeners.map((v,i)=>{
      const {rpm,v:speed,lat,gear,longAccel,boost,turbo,superBoost,driftBoost,throttle,wheelspin,drift,
        braking,locked,slip,surface,air,landing,shift,reverse}=v
      return {p:{rpm,v:speed,lat,gear,longAccel,boost,turbo,superBoost,driftBoost,throttle,wheelspin,
        drift,braking,locked,slip,surface,air,landing,shift,reverse},car:v.model??opt.car,
        pan:paired?(i?.52:-.52)*sign:0,tunnel:c.tunnel?.(v.s)??false,ended:!!(v.finished||v.out)}
    })
    // An AI or truck near both human drivers enters the common mix once,
    // from the closer listener's perspective. No extra copy of a human.
    const all=race.grid?[...race.grid,...race.traffic||[]]:race.others||[]
    for(const o of all){
      if(o.out||o.finished||listeners.includes(o))continue
      let nearest=null
      for(let index=0;index<listeners.length;index++){
        const ear=listeners[index]
        if(channels[index].ended)continue
        const ds=c.gap(o.s,ear.s)
        if(Math.abs(ds)>52)continue
        const du=o.u-ear.u,d=Math.hypot(ds,du,1.5)
        if(nearest&&d>=nearest.d)continue
        const closing=((ear.fwd-o.speed)*ds+(ear.cross-(o.cross||0))*du)/d
        nearest={d,du,closing,bias:channels[index].pan}
      }
      if(!nearest||nearby.length===3&&nearest.d>=nearby[2].d)continue
      const voice={key:o.key,...nearest,rpm:o.rpm||1040+Math.abs(o.speed)*76,
        car:o.model??(o.len>6?5:3),truck:o.len>6,throttle:o.throttle??.52}
      let i=nearby.length
      while(i>0&&nearby[i-1].d>voice.d){nearby[i]=nearby[i-1];i--}
      nearby[i]=voice
      if(nearby.length>3)nearby.length=3
    }
    const progress=race.mode?.duration?race.time/race.mode.duration:race.mode?.knockout?
      race.time/(24+(race.grid.length-2)*12):race.mode?.free?0:
      Math.max(...listeners.map(v=>v.out?0:v.s/(race.total||Infinity)))
    return {p:channels[0].p,channels,opt:{car:channels[0].car,music:opt.music},
      course:{id:c.id,rain:c.rain,snow:c.snow,tunnel:channels[0].tunnel},nearby,finale:progress>=.82}
  }

  unlock(){
    if(!this.on||!window.AudioContext)return
    if(!this.ctx){
      const ctx=this.ctx=new AudioContext()
      nodes.set(ctx,this.info)
      this.info.backend='starting'
      // A soft output limiter catches coincident impacts/boosts on TV speakers.
      const limiter=connected(ctx,ctx.createDynamicsCompressor())
      limiter.threshold.value=-10;limiter.knee.value=9;limiter.ratio.value=7
      limiter.attack.value=.003;limiter.release.value=.19
      limiter.connect(ctx.destination)
      this.master=gain(ctx,.56,limiter)
      this.road=gain(ctx,0,this.master)
      this.score=gain(ctx,0,this.master)
      const noise=this.noise=ctx.createBuffer(1,ctx.sampleRate*3,ctx.sampleRate)
      const pcm=noise.getChannelData(0)
      let seed=93487
      for(let i=0;i<pcm.length;i++){
        seed=(Math.imul(seed,1664525)+1013904223)>>>0
        pcm[i]=seed/2147483648-1
      }
      const send=gain(ctx,0,this.master)
      const echo=connected(ctx,ctx.createDelay(.4)),wall=band(ctx,'lowpass',2200,.65)
      echo.delayTime.value=.117
      this.road.connect(echo).connect(wall).connect(send)
      const tail=gain(ctx,.255,echo);wall.connect(tail)
      this.echo=send.gain

      this.wind=noiseLayer(ctx,noise,this.road,'lowpass',418,.2,1.2)
      this.rumble=noiseLayer(ctx,noise,this.road,'bandpass',182,1.05,1.8)
      this.rain=noiseLayer(ctx,noise,this.road,'highpass',2100,.57,.45)
      this.spray=noiseLayer(ctx,noise,this.road,'bandpass',2748,.84,2.5)
      this.neighbors=Array.from({length:3},()=>{
        const pan=connected(ctx,ctx.createStereoPanner()),occlusion=band(ctx,'lowpass',1300,.51)
        occlusion.connect(pan).connect(this.road)
        return {...partials(ctx,[0,.9,.52,.64,.27,.35,.23,.12,.07,.07,.16],occlusion),
          cutoff:occlusion.frequency,pan:pan.pan,key:null}
      })
      this.channels=[new EngineChannel(this,0),new EngineChannel(this,1)]
      this.ready=Promise.all(this.channels.map(channel=>channel.prepareEngine()))
    }
    if(this.ctx.state==='suspended')this.ctx.resume().catch(()=>{})
    return this.ready
  }
  enable(on){
    this.on=on
    if(on)this.unlock()
    if(this.ctx)follow(this.master.gain,on?.56:0,this.ctx.currentTime,.017)
    if(!on)this.silence()
  }
  silence(){
    if(!this.ctx||!this.running)return
    const t=this.ctx.currentTime
    follow(this.road.gain,0,t,.024);follow(this.score.gain,0,t,.024);follow(this.echo,0,t,.031)
    for(const channel of this.channels)channel.stop(t)
    this.running=false;this.next=0
  }
  // Keep the entire chain reachable through GC, even for a very short
  // noise burst. Attach the callback BEFORE start(), which can run late
  // after a busy frame. The audio clock provides an idempotent backstop.
  trackEffect(until,source,...tail){
    const chain=[source,...tail]
    this.effects.set(source,{until,chain})
    this.info.transientNodes+=chain.length
    source.onended=()=>this.retire(source)
  }
  retire(source){
    const fx=this.effects.get(source)
    if(!fx)return
    this.effects.delete(source)
    source.onended=null
    release(this.ctx,...fx.chain)
    this.info.transientNodes-=fx.chain.length
  }
  prune(){
    const ctx=this.ctx
    // A movie pre-schedules the complete offline timeline before the
    // first sample. Never disconnect scheduled voices on the virtual clock.
    if(!this.effects.size||ctx.nativeAudioContext||typeof OfflineAudioContext!=='undefined'&&ctx instanceof OfflineAudioContext)return
    const t=ctx.currentTime
    if(t<(this.sweepAt??0))return
    this.sweepAt=t+.20
    for(const [source,fx] of this.effects)if(fx.until+.12<t){
      this.retire(source);this.info.swept++
    }
  }
  tone(note,len,volume=.18,delay=0,wave='sine',end=null,out=this.master){
    if(!this.ctx||!this.on||this.ctx.state!=='running')return
    const c=this.ctx,t=c.currentTime+delay,osc=connected(c,c.createOscillator()),level=gain(c,0,out)
    osc.type=wave;osc.frequency.setValueAtTime(hz(note),t)
    if(end!==null)osc.frequency.exponentialRampToValueAtTime(hz(end),t+len)
    level.gain.setValueAtTime(.0001,t)
    level.gain.exponentialRampToValueAtTime(volume,t+.008)
    level.gain.exponentialRampToValueAtTime(.0001,t+len)
    this.trackEffect(t+len+.016,osc,level)
    osc.connect(level);osc.start(t);osc.stop(t+len+.016)
  }
  hiss(frequency,end,len,volume,q=.7,delay=0,out=this.master){
    if(!this.ctx||!this.on||this.ctx.state!=='running')return
    const c=this.ctx,t=c.currentTime+delay,src=connected(c,c.createBufferSource())
    const f=band(c,'bandpass',frequency,q),level=gain(c,0,out)
    src.buffer=this.noise
    f.frequency.setValueAtTime(frequency,t)
    f.frequency.exponentialRampToValueAtTime(end,t+len)
    level.gain.setValueAtTime(.0001,t)
    level.gain.linearRampToValueAtTime(volume,t+.014)
    level.gain.exponentialRampToValueAtTime(.0001,t+len)
    src.connect(f).connect(level)
    this.trackEffect(t+len+.014,src,f,level)
    src.start(t,(t*.736)%1.75);src.stop(t+len+.014)
  }
  sound(name,n=0,slot=0){
    if(!this.ctx||!this.on)return
    if(name==='hit'||name==='whoosh'||name==='finish'){
      // A shared collision can emit one callback per seat on the same tick.
      this.lastWorld??={}
      const previous=this.lastWorld[name],now=this.ctx.currentTime
      if(previous&&now-previous.at<.024&&previous.slot!==slot)return
      this.lastWorld[name]={at:now,slot}
    }
    if(name==='select')this.tone(76,.147,.105,0,'triangle',81)
    if(name==='start')[60,64,67,72].forEach((a,i)=>this.tone(a,.27,.105,i*.068))
    if(name==='count')this.tone(n>0?69:81,n>0?.29:.68,.21,0,'triangle')
    if(name==='hit'){
      const impact=clip(Number(n||8)/12,.32,1.34)
      this.tone(44,.34,.31*impact,0,'triangle',25)
      this.hiss(1060,184,.42,.71*impact)
      this.hiss(5070,771,.27,.35*impact,1.83,.026)
      this.tone(74,.17,.052*impact,.019,'triangle',48)
    }
    if(name==='whoosh')this.hiss(1750,381,.63,.36,1.1)
    if(name==='pass'||name==='close'||name==='drift'||name==='clean'){
      this.tone(82,.234,.067);this.tone(name==='close'||name==='clean'?94:89,.33,.088,.059)
    }
    if(name==='pickup'){this.tone(79,.23,.095,0,'triangle',86);this.tone(91,.29,.098,.064)}
    if(name==='use'){
      this.hiss(481,3600,.59,.22)
      if(n==='Волна')this.tone(57,.56,.27,0,'sine',27)
      else if(n==='Ремонт')[67,72,76].forEach((x,i)=>this.tone(x,.4,.113,i*.09))
      else this.tone(64,.52,.18,0,'triangle',84)
    }
    if(name==='apex')this.tone(68+4*n,.16,.054,0,'sine',70+4*n)
    if(name==='boost'){
      // Traction or corner braking may briefly interrupt a held trigger.
      // Treat the burst as one ignition, even on a 144 Hz display.
      this.lastBurst??=[-2,-2]
      const now=this.ctx.currentTime,quiet=now-(this.lastBurst[slot]??-2)>.72
      this.lastBurst[slot]=now
      if(quiet){this.tone(37,.66,.159,0,'triangle',67);this.hiss(438,1880,.7,.39)}
    }
    if(name==='finish'){
      for(const [i,x] of [60,64,67,72,0,72,74,76,79,84].entries()){
        if(!x)continue
        this.tone(x,.548,.17,i*.116,'triangle');this.tone(x-12,.62,.126,i*.116)
      }
    }
  }

  engines(list,t){
    // Leave an engine in the same pan channel while it stays in earshot.
    for(const voice of this.neighbors)if(!list.some(o=>o.key===voice.key)){
      voice.key=null;follow(voice.vol,0,t,.08)
    }
    for(const o of list){
      const voice=this.neighbors.find(n=>n.key===o.key)||this.neighbors.find(n=>n.key===null)
      if(!voice)continue
      voice.key=o.key
      const pan=clip((o.bias||0)*.62+o.du/Math.max(3,o.d*.77)*(o.bias?.66:1),-.95,.95)
      const doppler=343/(343-clip(o.closing,-112,96))
      const spec=cars[o.car]
      const whine=(motors[spec?.sound??o.car]||motors[0])[0]*(spec?.pitch??1)
      const pitch=clip(o.rpm/60*(o.truck?.8:whine*.51)*doppler,38,592)
      const level=(o.truck?.113:.078)*(.7+.46*o.throttle)/(1+(o.d/8.5)**1.72)
      follow(voice.cutoff,520+1670/(1+o.d/10)+o.throttle*416,t,.053)
      follow(voice.pan,pan,t,.043)
      modulate(voice,pitch,level,t,.052)
    }
  }
  music(id,t,finale){
    const rhythm=(beatLengths[id%8]||.126)*(finale?.89:1),root=tonics[id%8]||57
    if(this.beat<t-.25)this.beat=t
    while(this.beat<t+.06){
      const j=this.step%64,d=Math.max(0,this.beat-t),note=melody[j],bass=bassNotes[j>>3]
      if(note)this.tone(root+note,.249,.043,d,'triangle',null,this.score)
      if(j%4===0){
        this.tone(root-12+bass,.37,.11,d,'sine',null,this.score)
        this.tone(47,.176,.155,d,'sine',23,this.score)
      }
      if(j%4===2){
        this.tone(root+bass+7,.137,.057,d,'triangle',null,this.score)
        this.tone(root+bass+12,.153,.051,d,'triangle',null,this.score)
        this.hiss(7000,3900,.129,.054,1.65,d,this.score)
      }
      if(finale&&j%2===1){
        this.tone(root+bass+[7,12,16,19][(j>>1)%4],.158,.048,d,'triangle',null,this.score)
        if(j%4===3)this.hiss(7900,5400,.078,.043,1.28,d,this.score)
      }
      if(j%8===4)this.hiss(1500,440,.17,.119,1.1,d,this.score)
      this.beat+=rhythm;this.step++
    }
  }
  run(race,playing){
    if(!this.ctx)return
    this.prune()
    if(!this.on)return
    if(!playing||!race){this.silence();return}
    const t=this.ctx.currentTime
    if(t<this.next)return
    this.next=t+.014
    const {p,opt,course,nearby,channels,finale=false}=AudioTrack.frame(race)
    const voices=channels??[{p,car:opt.car,tunnel:course.tunnel,pan:0}]
    if(!this.running){
      this.beat=t+.015;this.step=0
      follow(this.road.gain,1,t,.08)
      this.running=true
    }
    const count=voices.filter(v=>!v.ended).length||1
    let speed=0,ground=0,tunnel=0,spray=0
    for(let i=0;i<2;i++){
      const voice=voices[i],channel=this.channels[i]
      if(!voice||voice.ended){channel.stop(t);continue}
      const sample=channel.play(voice,(count>1?.66:1)*(finale&&opt.music!==false?.84:1),t)
      speed+=sample.speed/count
      ground+=sample.speed*sample.contact*(1+sample.rough*1.21)/count
      if(voice.tunnel)tunnel+=1/count
      else spray+=sample.speed*sample.contact/count
    }
    // A single ambient bed and score for the whole room. Tunnel ambience
    // follows the fraction of active listeners currently under cover.
    const wet=course.rain?1-tunnel:0
    modulate(this.rumble,101+speed*209,.29*ground,t)
    modulate(this.wind,258+speed*694,speed**1.67*.59,t,.105)
    modulate(this.rain,2980-speed*966,wet*.044,t,.121)
    modulate(this.spray,1511+speed*1218,course.rain?.104*spray:0,t,.085)
    follow(this.echo,tunnel*.41,t,.13)
    this.engines(nearby,t)
    this.info.finale=!!(finale&&opt.music!==false)
    follow(this.score.gain,opt.music===false?0:finale?1.39:.91,t,.12)
    if(opt.music!==false)this.music(course.id,t,finale)
  }
}
