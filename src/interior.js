import * as T from 'three'
import {clamp,paints} from './config.js'
import {box,mesh,flat,round,gloss,plane,ring,cyl,decal} from './mesh.js'

// This is an original, generic interior. Build it once and draw it after
// the moving world, with its own near plane. The steering spindle and
// wipers have physical pivots. The instruments carry live telemetry.
export class Interior{
  constructor(){
    const scene=this.scene=new T.Scene()
    this.camera=new T.OrthographicCamera(-1,1,1,-1,.1,10)
    this.camera.position.z=4
    const leather=gloss(0x161f2b,.14,.56),trim=gloss(0x445464,.73,.32)
    const black=gloss(0x080c10,.12,.43),amber=flat(0xffaf14)
    const body=this.body=gloss(0x3da9ff,.5,.29)
    const light=new T.DirectionalLight(0xffedde,3.8)
    light.position.set(-2,4,3)
    this.light=light
    scene.add(light,new T.HemisphereLight(0xc3ebff,0xa7b7cc,1.58))
    this.frame=new T.Group();scene.add(this.frame)
    mesh(this.frame,round(2.07,.15,.13,.06),body,0,-.727,-.11,1,1,1,-.28)
    mesh(this.frame,round(2.28,.49,.33,.15),leather,0,-.935,.07,1,1,1,-.22)
    mesh(this.frame,round(2.18,.065,.052,.022),trim,0,-.91,.236)
    mesh(this.frame,box,body,0,-.95,.244,2.1,.014,.026)
    mesh(this.frame,round(2.32,.154,.072,.036),black,0,1.028,.1)
    this.wipers=[]
    for(const d of [-1,1]){
      mesh(this.frame,round(.107,1.97,.07,.029),leather,.96*d,.11,.08,1,1,1,0,0,.129*d)
      mesh(this.frame,box,trim,.908*d,.117,.094,.008,1.94,.008,0,0,.129*d)
      for(let i=0;i<5;i++)mesh(this.frame,box,black,d*.635,-.744-i*.018,.20,.31,.009,.018)
      const wiper=new T.Group()
      wiper.position.set(d*.68,-.75,-.065);this.frame.add(wiper)
      mesh(wiper,box,black,0,.21,0,.011,.42,.012)
      mesh(wiper,box,black,.03,.544,0,.019,.55,.02,0,0,-.103)
      this.wipers.push(wiper)
    }
    const dash=this.dash=new T.Group();scene.add(dash)
    mesh(dash,round(1.39,.422,.23,.093),leather,0,-.855,.31,1,1,1,-.21)
    mesh(dash,round(1.305,.316,.053,.052),black,0,-.832,.437)
    const telemetry=this.telemetry=decal(()=>{},768,192)
    telemetry.minFilter=T.LinearFilter;telemetry.generateMipmaps=false
    mesh(dash,plane,flat(0xffffff,{map:telemetry}),0,-.838,.468,1.244,.298)
    this.last=-2
    const wheel=this.wheel=new T.Group()
    wheel.position.set(0,-1.078,.61)
    dash.add(wheel)
    mesh(wheel,ring(.382,.046,72),black)
    mesh(wheel,ring(.382,.041,72),trim,0,0,.007)
    for(const d of [-1,1]){
      mesh(wheel,round(.097,.278,.091,.042),leather,d*.372,0,.005)
      mesh(wheel,round(.306,.074,.042,.018),leather,d*.21,.014,.012,1,1,1,0,0,.11*d)
      mesh(wheel,round(.208,.027,.014,.01),trim,d*.225,.015,.037,1,1,1,0,0,.11*d)
      mesh(wheel,box,amber,d*.278,.022,.049,.022,.021,.01)
    }
    mesh(wheel,round(.026,.093,.092,.008),amber,0,.383,.003)
    mesh(wheel,cyl,trim,0,0,.023,.118,.049,.118,Math.PI/2)
    mesh(wheel,cyl,black,0,0,.055,.105,.041,.105,Math.PI/2)
    mesh(wheel,ring(.052,.009),amber,0,0,.078)
  }
  gauges(p,t){
    if(this.lastDriver===p.driver&&t>=this.last&&t-this.last<.036)return
    this.last=t;this.lastDriver=p.driver
    const ctx=this.telemetry.image.getContext('2d')
    ctx.fillStyle='#061322';ctx.fillRect(0,0,768,192)
    const rev=clamp(p.rpm/8000,0,1)
    for(let i=0;i<32;i++){
      ctx.fillStyle=rev*32>i?(i>26?'#ff4949':i>21?'#ffc130':'#53f5ed'):'#233648'
      ctx.fillRect(15+23*i,5,18,22)
    }
    ctx.font='78px Russo, Arial';ctx.textAlign='center'
    ctx.fillStyle='#ffffff';ctx.fillText(Math.round(Math.hypot(p.v,p.lat)*3.6),100,116)
    ctx.font='30px Rubik, Arial';ctx.fillStyle='#95bbcf';ctx.fillText('км/ч',100,160)
    ctx.font='74px Russo, Arial';ctx.fillStyle=rev>.87?'#ff5136':'#ffce32'
    ctx.fillText(p.reverse?'R':Math.abs(p.v)<.07?'N':String(p.gear),665,119)
    ctx.font='30px Rubik, Arial';ctx.fillStyle='#95bbcf';ctx.fillText('передача',674,160,119)
    this.telemetry.needsUpdate=true
  }
  render(renderer,seat,aspect,t){
    const c=seat.course,p=seat.p,cam=this.camera
    cam.left=-aspect;cam.right=aspect;cam.updateProjectionMatrix()
    this.frame.scale.x=aspect
    this.dash.scale.setScalar(Math.min(aspect*1.1,1))
    this.wheel.rotation.z=-clamp(p.wheelAngle||0,-.62,.62)*4.36
    this.wheel.position.y=-1.084+(p.bounce||0)*.24
    this.body.color.set(paints[p.paint]??0x647585)
    this.light.intensity=c.night||c.tunnel(p.s)?1.11:c.rain?2.54:3.26
    for(let i=0;i<2;i++){
      const blade=this.wipers[i]
      blade.visible=!!(c.rain&&!c.tunnel(p.s))
      blade.rotation.z=(i?1:-1)*(.35+1.18*(.5+.5*Math.cos(t*4.78)))
    }
    this.gauges(p,t)
    renderer.autoClear=false
    renderer.clearDepth()
    renderer.render(this.scene,this.camera)
    renderer.autoClear=true
  }
}
