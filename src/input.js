const codes={ArrowUp:'up',KeyW:'up',ArrowDown:'down',KeyS:'down',ArrowLeft:'left',KeyA:'left',ArrowRight:'right',KeyD:'right',Enter:'yes',NumpadEnter:'yes',Space:'space',Escape:'back',Backspace:'back',KeyP:'pause',KeyF:'screen',KeyG:'choose',KeyM:'sound',KeyH:'info',KeyQ:'prev',KeyE:'next',KeyC:'camera',KeyV:'rear',ShiftLeft:'boost',ShiftRight:'boost',KeyR:'inspect',KeyX:'use',KeyZ:'cycle',KeyT:'settings',KeyB:'mirror',KeyI:'records',KeyJ:'duo',KeyK:'career',KeyL:'custom',KeyU:'devices',Tab:'tab',KeyY:'layout',KeyO:'swapViews',KeyN:'teams',KeyF2:'calibrate'}
const unit=v=>Number.isFinite(v)?Math.max(0,Math.min(1,v)):0
export function steeringAxis(v,dead=12,curve=1){
  const level=unit((Math.abs(v)-dead*.01)/(.96-dead*.01))
  return level===0?0:Math.sign(v)*level**[.84,1,1.35,1.7][curve]
}
export const pedal=(v,limit=100,dead=2)=>unit((100*v-dead)/Math.max(10,limit-dead))
const empty=()=>({steer:0,gas:0,brake:0,boost:false,hand:false,look:false,rear:false,spin:0})
const devices=['gamepad','pad2']
export class Input {
  constructor(handle,connection,gesture,settings={}){
    this.keys=new Set();this.touch=new Map()
    this.connected=false;this.handle=handle;this.connection=connection;this.gesture=gesture
    this.config=settings;this.bindings=[];this.sources=[null,null];this.previous=[{},{}];this.blocked=[false,false]
    this.axes=[empty(),empty()]
    window.addEventListener('keydown',e=>{
      if(e.altKey||e.ctrlKey||e.metaKey||!codes[e.code]||e.target?.matches?.('input[type=file]'))return
      e.preventDefault()
      if(e.repeat||this.keys.has(e.code))return
      gesture();this.keys.add(e.code);handle(codes[e.code],'keyboard',e.code)
    })
    window.addEventListener('keyup',e=>this.keys.delete(e.code))
    window.addEventListener('blur',()=>this.clear(true))
    window.addEventListener('pointerdown',e=>{
      gesture()
      const key=e.target.closest('button')
      if(key?.dataset.control){this.touch.set(e.pointerId,key.dataset.control);key.setPointerCapture(e.pointerId)}
    })
    for(const name of ['pointercancel','pointerup','lostpointercapture'])window.addEventListener(name,e=>this.touch.delete(e.pointerId))
    window.chrome?.webview?.addEventListener('message',e=>{
      if(e.data?.type==='xinput')this.native=e.data.pad
    })
  }
  available(d){return d==='keyboard'||!!this.sources[d==='pad2'?1:0]}
  rumble(low,high,duration=110,device='gamepad'){
    if(device==='keyboard')return
    const index=device==='pad2'?1:0,motor=this.sources[index]?.vibrationActuator
    const fallback=()=>{
      if(index===0&&this.native&&!this.twoPads)window.chrome?.webview?.postMessage('rumble:'+Math.round(low*65535)+','+Math.round(high*65535)+','+duration)
    }
    try{
      if(motor?.playEffect)Promise.resolve(motor.playEffect('dual-rumble',{duration,strongMagnitude:low,weakMagnitude:high})).catch(fallback)
      else fallback()
    }catch{fallback()}
  }
  clear(release=false){
    this.keys.clear();this.touch.clear();this.axes=[empty(),empty()]
    if(release)this.blocked=[true,true]
  }
  read(device){
    if(device==='gamepad'||device==='pad2')return this.axes[device==='pad2'?1:0]
    const down=(...keys)=>keys.some(k=>this.keys.has(k)||this.touch.size&&[...this.touch.values()].includes(k))
    const b=device==='keyboard'?{}:this.axes[0]
    return {
      steer:(Number(down('KeyD','ArrowRight','right'))-Number(down('KeyA','ArrowLeft','left')))*(this.config.keyPower??100)*.01||b.steer||0,
      gas:down('KeyW','ArrowUp','gas')?1:b.gas||0,brake:down('KeyS','ArrowDown','brake')?1:b.brake||0,
      hand:down('Space','hand')||!!b.hand,boost:down('ShiftLeft','ShiftRight','boost')||!!b.boost,
      rear:down('KeyV')||!!b.rear,look:down('KeyV')||!!b.look,spin:down('KeyR')?1:b.spin||0
    }
  }
  poll(){
    let list=[]
    try{list=Array.from(navigator.getGamepads?.()||[]).filter(p=>p&&p.connected!==false)}catch{}
    // One authority for the pad. Never OR together browser and Steam/XInput pulses.
    // Prefer a stable browser slot, then the native bridge if no browser pad exists.
    const native=this.native
    if(!list.length&&native&&!this.twoPads)list.push({...native,native:true,index:-1,id:'bridge',axes:[native.x,native.y,native.spin]})
    const slots=[null,null]
    for(let i=0;i<2;i++){
      const prev=this.sources[i]
      const match=prev&&list.find(p=>p.index===prev.index&&p.id===prev.id&&!slots.includes(p))
      if(match)slots[i]=match
    }
    for(let i=0;i<(this.twoPads?2:1);i++)slots[i]??=list.find(p=>!slots.includes(p))??null
    if(!this.twoPads)slots[1]=null
    const last=this.sources;this.sources=slots;this.pad=slots[0];this.connected=!!slots[0]
    for(let i=0;i<2;i++){
      const pad=slots[i],old=last[i],device=devices[i]
      const replaced=old&&pad&&(old.id!==pad.id||old.index!==pad.index)
      if(old&&(!pad||replaced)){
        this.axes[i]=empty();this.previous[i]={};this.blocked[i]=true;this.connection(false,device)
      }
      if(!pad)continue
      if(!old||replaced)this.connection(true,device)
      const b=j=>pad.native?!!pad.buttons?.[j]:!!pad.buttons?.[j]?.pressed||(pad.buttons?.[j]?.value||0)>.55
      const value=j=>pad.native?pad[j===7?'gas':'brake']||0:pad.buttons?.[j]?.value??Number(b(j))
      const cfg=this.config[device]||{}
      const x=steeringAxis(pad.axes?.[0]||0,cfg.dead,cfg.curve),y=steeringAxis(pad.axes?.[1]||0)
      const axes={steer:Number(b(15))-Number(b(14))||x,gas:pedal(value(7),cfg.gasEnd,cfg.rest),brake:pedal(value(6),cfg.brakeEnd,cfg.rest),
        boost:b(0),hand:b(1),rear:b(4)||b(11),look:b(11),spin:steeringAxis(pad.axes?.[2]||0)}
      const buttons={circle:b(1),pause:b(9),choose:b(2),info:b(3),sound:b(8),prev:b(4),next:b(5),
        up:b(12)||y<-.57,down:b(13)||y>.57,left:b(14)||x<-.57,right:b(15)||x>.57,
        settings:b(10),layout:b(11),yes:b(0),dUp:b(12),dDown:b(13)}
      if(this.blocked[i]){
        if(!Object.values(buttons).some(Boolean)&&!axes.brake&&!axes.gas&&Math.abs(axes.steer)<.25)this.blocked[i]=false
        this.previous[i]=buttons;this.axes[i]=empty();continue
      }
      this.axes[i]=axes
      const previous=this.previous[i];this.previous[i]=buttons
      for(const name in buttons)if(buttons[name]&&!previous[name]){this.gesture();this.handle(name,device,({left:!b(14),right:!b(15),up:!b(12),down:!b(13)})[name]?'axis':null)}
    }
  }
}

