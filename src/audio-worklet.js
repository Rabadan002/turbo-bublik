// The module is bundled as text. It never fetches a wasm file or an
// external worklet, either on file: or under WebView2's local origin.
import {engineJS,engineWasm} from './engine-dsp.js'

// Keep this function self-contained. Its text runs on the audio thread.
function register(createDSP){
  class Powertrain extends AudioWorkletProcessor{
    static get parameterDescriptors(){
      return ['car','rpm','gas','load','active'].map(name=>({name,automationRate:'k-rate',defaultValue:0}))
    }
    constructor({processorOptions}){
      super()
      this.backend='worklet-js'
      this.error=''
      const {wasm}=processorOptions
      if(wasm){
        try{
          const mod=new WebAssembly.Module(wasm)
          const {exports}=new WebAssembly.Instance(mod,{env:{abort(){throw Error('Waveguide memory error')}}})
          this.render=exports.render
          this.out=new Float32Array(exports.memory.buffer,exports.address(),8192)
          this.backend='worklet-wasm'
        }catch(e){this.error=e.message}
      }
      if(!this.render){
        const engine=createDSP()
        this.render=engine.render
        this.out=engine.output
      }
      this.frames=this.window=this.energy=this.peak=0
      this.car=-1;this.fade=1;this.prevL=0;this.prevR=0
      this.send()
    }
    send(){
      this.port.postMessage({backend:this.backend,frames:this.frames,
        rms:Math.sqrt(this.energy/Math.max(1,this.window)),peak:this.peak,error:this.error})
      this.window=this.energy=0
    }
    process(_input,outputs,params){
      if(params.active[0]<.5){this.car=-1;this.prevL=this.prevR=0;return true}
      const l=outputs[0][0],r=outputs[0][1]
      const car=params.car[0]|0
      if(this.car!==car){
        this.fade=0;this.car=car
        this.tailL=this.prevL;this.tailR=this.prevR
      }
      for(let offset=0;offset<l.length;offset+=4096){
        const length=Math.min(4096,l.length-offset)
        this.render(length,sampleRate,car,params.rpm[0],params.gas[0],params.load[0])
        for(let i=0;i<length;i++){
          let a=this.out[i],b=this.out[i+4096]
          // A cinematic cut can change the car without a trip to the garage.
          if(this.fade<1){
            this.fade=Math.min(1,this.fade+103/sampleRate)
            a=this.tailL+(a-this.tailL)*this.fade
            b=this.tailR+(b-this.tailR)*this.fade
          }
          l[i+offset]=a; r[i+offset]=b
          this.energy+=(a*a+b*b)*.5
          this.peak=Math.max(this.peak,Math.abs(a),Math.abs(b))
        }
      }
      this.prevL=l[l.length-1];this.prevR=r[r.length-1]
      this.frames+=l.length;this.window+=l.length
      if(this.window>=sampleRate/4)this.send()
      return true
    }
  }
  registerProcessor('turbo-waveguide-v6',Powertrain)
}

// Register once per native context, including the offline movie clock.
// Each node below still receives its own independent delay-line memory.
const contexts=new WeakMap()
async function install(ctx){
  // Edge does not allow an audio module from blob:null on a local file.
  // The desktop origin uses an ephemeral blob and need not allow data: scripts.
  const file=location.protocol==='file:'
  const code=engineJS+'\n('+register.toString()+')(createEngine);'
  const url=file?'data:text/javascript;charset=utf-8,'+encodeURIComponent(code):
    URL.createObjectURL(new Blob([code],{type:'text/javascript'}))
  try{
    await ctx.audioWorklet.addModule(url)
  }finally{if(!file)URL.revokeObjectURL(url)}
}
export async function makePowertrain(ctx,backend='auto'){
  if(!ctx.audioWorklet||!window.AudioWorkletNode||backend==='web-audio')return null
  const native=ctx.nativeAudioContext||ctx
  if(!contexts.has(native))contexts.set(native,install(native))
  await contexts.get(native)
  const wasm=backend==='worklet-js'?null:Uint8Array.from(atob(engineWasm),s=>s.charCodeAt(0))
  return new AudioWorkletNode(native,'turbo-waveguide-v6',{
    numberOfInputs:0,numberOfOutputs:1,outputChannelCount:[2],processorOptions:{wasm}
  })
}
