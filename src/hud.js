import {clamp,abilities,hues,symbols} from './config.js'
import {drivers,columns} from './drivers.js'
import {format} from './season.js'
const text=(el,value)=>{const s=String(value);if(el.textContent!==s)el.textContent=s}
const {max,min,abs,round,ceil}=Math
export const itemSign=id=>'<svg class="ability" viewBox="20 20 160 160" aria-hidden="true" style="color:'+hues[id]+'"><path stroke-width="'+(id===2?24:13)+'" d="'+symbols[id]+'"/></svg>'

export function chart(canvas,c){
  const ctx=canvas.getContext('2d'),w=canvas.width,h=canvas.height
  const pts=Array.from({length:241},(_,i)=>c.at(c.length*i/240))
  const xs=pts.map(p=>p.x),zs=pts.map(p=>p.z)
  const left=min(...xs),right=max(...xs),top=min(...zs),bottom=max(...zs)
  const scale=min((w-65)/(right-left),(h-65)/(bottom-top))
  const point=({x,z})=>[w*.5+(x-(left+right)*.5)*scale,h*.5+(z-(top+bottom)*.5)*scale]
  ctx.clearRect(0,0,w,h);ctx.lineJoin=ctx.lineCap='round'
  ctx.beginPath()
  for(const p of pts)ctx.lineTo(...point(p))
  for(const [size,color] of [[27,'#091625ee'],[16,'#ecf6ffff'],[7,'#7896ac']]){
    ctx.lineWidth=size;ctx.strokeStyle=color;ctx.stroke()
  }
  if(c.split){
    ctx.beginPath()
    for(let i=-174;i<=174;i+=3){
      const s=c.split.center+i
      ctx.lineTo(...point(c.at(s,c.split.side*c.branch(s)*2.8)))
    }
    ctx.lineWidth=6;ctx.strokeStyle='#ffcd25';ctx.stroke()
  }
  const [x,y]=point(pts[0])
  ctx.fillStyle='#ffcb34';ctx.fillRect(x-13,y-12,26,24)
  ctx.strokeStyle='#13233a';ctx.lineWidth=3;ctx.strokeRect(x-13,y-12,26,24)
  return (s,u=0)=>point(c.at(s,u))
}

const face=(el,id)=>{
  el.classList.add('portrait')
  el.style.setProperty('--cx',(id%columns)*25+'%')
  el.style.setProperty('--cy',Math.floor(id/columns)*50+'%')
  el.style.setProperty('--suit',drivers[id].color)
  el.setAttribute('aria-label',drivers[id].name)
}
function tagsFor(element,rivals,team=-1){
  while(element.children.length<14)element.appendChild(document.createElement('div'))
  for(let i=0;i<element.children.length;i++){
    const tag=element.children[i],r=rivals[i]
    tag.hidden=true
    if(!r)continue
    tag.style.setProperty('--suit',drivers[r.driver].color)
    const photo=document.createElement('span'),name=document.createElement('b')
    face(photo,r.driver);name.textContent=drivers[r.driver].name
    tag.classList.toggle('human6',!!r.human);tag.classList.toggle('teammate6',team>=0&&r.team===team)
    tag.replaceChildren(photo,name)
  }
}
class Instruments{
  constructor(root,slot){
    this.root=root
    const cache=new Map()
    const $=this.$=selector=>{
      if(!cache.has(selector)){
        const key=slot?selector.replace(/#(\w+)/,id=>id+'2'):selector
        cache.set(selector,root.querySelector(key))
      }
      return cache.get(selector)
    }
    let lines=''
    for(let i=0;i<=40;i++){
      const a=i/40*260+140
      lines+='<path d="M176 100H'+(i%5?181:188)+'" stroke="#fff" stroke-width="'+(i%5?1:1.75)+'" transform="rotate('+a+' 100 100)"/>'
    }
    $('#ticks').innerHTML=lines
    this.canvas=$('#map');this.ctx=this.canvas.getContext('2d')
    this.base=document.createElement('canvas');this.base.width=this.canvas.width;this.base.height=this.canvas.height
    this.lastNotice=0
  }
  init(race,paired){
    const $=this.$
    this.lastNotice=0;this.notice='';this.lock=0;this.recheck=0;this.signature=''
    const m=race.opt.mode
    this.paired=paired
    this.keyboard=race.opt.device==='keyboard'
    this.comfort=race.opt.comfort??race.opt.assist===3
    this.root.classList.toggle('calm6',this.comfort)
    face($('#face'),race.p.driver)
    tagsFor($('#tags'),race.rivals,race.p.team)
    text($('#identity'),drivers[race.p.driver].name)
    text($('#device'),this.keyboard?'Клавиатура':'Геймпад')
    text($('#boost .key'),paired&&this.keyboard?'Shift':'×')
    $('#finishBand').hidden=true
    this.project=chart(this.base,race.course)
    text($('#metric'),m===1?'Обгоны':m===2?'Дрифт':race.mode.grid?'Место':'Путь')
    text($('#denom'),race.mode.duration?'/ '+race.mode.target:race.mode.grid?'/ '+race.grid.length:'м')
    $('#running').replaceChildren();$('#bag').replaceChildren()
    $('#wear').hidden=!race.opt.damage
    $('#routeProgress').hidden=!!race.mode.free
    this.root.classList.toggle('hasBag',race.opt.bonuses)
  }
  say(value,duration=1.5,priority=0){
    const $=this.$
    if(this.lastNotice>.21&&priority<=this.lock)return
    this.notice=value;this.lastNotice=duration;this.lock=priority
    $('#notice').animate([{scale:1.08},{scale:1}],{duration:187})
  }
  event(key,points,race){
    const $=this.$
    if(key==='hit'){
      $('#flash').animate([{opacity:this.comfort?.31:1},{opacity:0}],{duration:385})
      if(!race.mode.grid)this.say('Контакт',.73)
    }
    if(key==='family')this.say(points,1.88,2)
    if(key==='use')this.say(points+'!',1.25,3)
    if(key==='pickup'&&!race.mode.grid)this.say('+ '+points,.92)
    if(key==='pass'||key==='close')this.say((key==='pass'?'Обгон':'Чисто!')+'  +'+points+(race.combo>1?'   ×'+race.combo:''),1.18)
    if(key==='drift'||key==='clean')this.say((key==='clean'?(race.p.driftBoost>0?'Турбо '+['','I','II','III'][race.driftLevel]+'  •  Чистый выход':'Чистый выход'):'Занос')+'  +'+points,1.58,race.p.driftBoost>0?4:1)
    if(key==='gate'&&points>=180)this.say(points+' км/ч   ·   Нитро +32%',1.22)
  }
  draw(race,dt,driving){
    const $=this.$
    const p=race.p,m=race.opt.mode,mode=race.mode
    const left=mode.duration?max(0,mode.duration-race.time):max(0,race.total-p.s)
    text($('#timer span'),format(mode.duration?left:race.time).slice(0,-1))
    text($('#position'),mode.duration?race.goal:mode.grid?race.place:max(0,Math.floor(p.s)))
    $('#travel').style.width=race.progress*100+'%'
    const distance=left>999?(left/1000).toFixed(2).replace('.',',')+' км':ceil(left)+' м'
    const progress=mode.knockout?'В гонке '+race.left+'  •  Отсев через '+max(0,ceil(race.nextOut-race.time))+' с':
      mode.duration?mode.title:mode.sprint?distance+' до финиша':'Круг '+p.lap+' / '+race.opt.laps+'   •   '+distance
    text($('#routeProgress span'),progress)
    text($('#speed b'),round(Math.hypot(p.v,p.lat)*3.6))
    text($('#gear'),p.reverse?'R':race.opt.manual?'M'+p.gear:abs(p.v)<.07?'N':p.gear)
    $('#gear').style.color=race.opt.manual&&p.rpm>6810?'#ff5252':''
    $('#boost i').style.width=(p.nitro*100)+'%'
    $('#wear').style.setProperty('--wear',100*(1-p.damage)+'%')
    $('#revs').setAttribute('stroke-dasharray',round(260*p.rpm/8000)+' 360')
    this.root.classList.toggle('boosting',p.boost||p.superBoost>0||p.turbo>0||p.driftBoost>0)
    const meter=$('#charge')
    meter.hidden=!driving||!race.opt.driftTurbo||race.run<3
    if(!meter.hidden){
      text(meter.firstElementChild,race.driftLevel===3?'ВЫРОВНЯЙ РУЛЬ':'ТУРБО')
      for(let i=1;i<=3;i++)meter.children[i].classList.toggle('filled',i<=race.driftLevel)
    }
    const flanks=$('#flanks')
    let leftNear=false,rightNear=false
    for(const v of race.rivals){
      if(v.out||v.finished)continue
      const ds=race.course.gap(v.s,p.s),du=v.u-p.u
      if(ds< -6||ds>1.3||abs(du)>4.65||abs(du)<1.36)continue
      if(du<0)leftNear=true
      else rightNear=true
    }
    flanks.hidden=!driving||!(leftNear||rightNear)
    flanks.firstElementChild.hidden=!leftNear;flanks.lastElementChild.hidden=!rightNear
    this.lastNotice-=dt
    const gate=race.nextGate-p.s
    const near=gate>0&&gate<120
    text($('#notice'),p.drift>.21&&race.run>2?'Дрифт   +'+round(race.run)+'   ×'+race.driftCombo:
      this.lastNotice>0?this.notice:near&&!mode.grid?'Цель 180 км/ч   ·   '+ceil(gate)+' м':p.boost?'Нитро':race.draft>.15?'В потоке   +нитро':'')
    const n=mode.grid?race.familyPasses:race.passes
    text($('#travelStats'),m===2?'Серия  ×'+race.driftCombo+'   ·   '+race.bestSlide.toFixed(1)+' с':!n&&!mode.grid?'Пик   '+round(race.topSpeed)+' км/ч':'Обгоны   '+n+'   ·   '+Math.floor(race.score)+' оч.')
    if(!this.paired)text($('#guide'),driving&&(abs(p.heading)>1.65||p.s<=-41)?'□  /  G    На дорогу':
      driving&&race.opt.manual&&p.gear<6&&p.rpm>6810?'R1  /  E    Повысить передачу':
      driving&&!race.opt.autoGas&&abs(p.v)<1.6?'R2  /  ↑    Газ':
      !driving?(race.opt.autoGas?'Автогаз включён   ·   Руль левым стиком':'R2   Газ      L2   Тормоз      ○   Ручник'):
      race.time<4&&!race.opt.bonuses?'○   Ручник      ×   Нитро':'')
    if(this.paired){
      const ended=!!(p.finished||p.out)
      this.root.classList.toggle('watching6',ended)
      const band=$('#finishBand')
      band.hidden=!ended
      if(ended){
        const current=race.world.players.find(v=>v!==p)
        text(band,(p.out?'Сход':p.rank+' место   ·   '+format(p.finished))+'     /     На трассе   '+drivers[current.driver].name)
      }
      const guide=$('#guide')
      text(guide,driving&&(abs(p.heading)>1.65||p.s<=-41)?(this.keyboard?'G':'□')+'   На дорогу':
        driving&&race.opt.manual&&p.gear<6&&p.rpm>6810?(this.keyboard?'E':'R1')+'   Повысить передачу':
        driving&&!race.opt.autoGas&&abs(p.v)<1.6?(this.keyboard?'W':'R2')+'   Газ':
        !driving?(race.opt.autoGas?'Автогаз включён':this.keyboard?'W   Газ      S   Тормоз':'R2   Газ      L2   Тормоз'):
        race.time<4&&!race.opt.bonuses?(this.keyboard?'Пробел   Занос     Shift   Нитро':'○   Занос      ×   Нитро'):'')
    }
    this.recheck-=dt
    if(this.recheck<=0){
      this.recheck=.076
      this.map(race)
      if(mode.grid)this.table(race)
      if(race.opt.bonuses)this.items(p)
      else text($('#status'),'')
    }
  }
  items(p){
    const $=this.$
    const used=['turbo','shield','repair','pulse','immune','grippy','superBoost']
    text($('#status'),used.map((id,i)=>p[id]>0?abilities[i]+' '+ceil(p[id])+' с':'').filter(Boolean).join('   •   '))
    const signature=p.selected+':'+p.bag.join(',')
    if(this.signature===signature)return
    this.signature=signature
    const slots=[0,1,2].map(i=>{
      const id=p.bag[i]
      return '<b style="--hue:'+(hues[id]||'#b7c9dc55')+'" class="'+(id!=null&&i===p.selected?'held':'')+'">'+
        (id!=null?itemSign(id)+(i===p.selected?' '+abilities[id]:''):'·')+'</b>'
    })
    const hint=this.paired?(this.keyboard?'X   Применить    ·    Z   Выбрать':'↑   Применить    ·    ↓   Выбрать'):'↑ / X   Применить    ·    ↓ / Z   Выбрать'
    $('#bag').innerHTML='<div>'+slots.join('')+'</div><small>'+hint+'</small>'
  }
  table(race){
    const $=this.$
    const rows=race.order,at=clamp(race.place-2,0,max(0,race.left-3))
    const showing=rows.slice(at,min(at+3,race.left))
    const el=$('#running')
    for(let i=0;i<showing.length;i++){
      if(!el.children[i])el.insertAdjacentHTML('beforeend','<div><em></em><b></b><small></small></div>')
      const r=showing[i],row=el.children[i],you=r===race.p
      row.classList.toggle('you',you)
      text(row.children[0],r.rank)
      text(row.children[1],drivers[r.driver].name)
      text(row.children[2],you?'Вы':r.finished?'Финиш':abs(r.s-race.p.s)<.5?'рядом':(r.s>race.p.s?'+':'−')+round(abs(r.s-race.p.s))+' м')
    }
    while(el.children.length>showing.length)el.lastChild.remove()
  }
  map(race){
    const ctx=this.ctx,p=race.p,c=race.course
    ctx.clearRect(0,0,this.canvas.width,this.canvas.height)
    let project,heading=p.heading
    if(c.loop){
      ctx.drawImage(this.base,0,0)
      project=(s,u=0)=>this.project(s,u*2.35)
      heading+=c.heading(p.s)
      for(const r of race.rivals){
        if(r.out||r.finished)continue
        const [x,y]=project(r.s,r.u)
        ctx.beginPath();ctx.arc(x,y,r.human?17:10,0,Math.PI*2);ctx.fillStyle=r.human?'#ffcd24':r.rank===1?'#ffc61c':r.rank<race.place?'#ff8b67':'#e7f2ff'
        ctx.strokeStyle='#141e32';ctx.lineWidth=4;ctx.fill();ctx.stroke()
      }
    }else{
      const center=c.at(p.s),a=c.heading(p.s)
      project=(s,u=0)=>{
        const w=c.at(s,u)
        const dx=w.x-center.x,dz=w.z-center.z
        return [286+3.12*(dx*Math.cos(a)+dz*Math.sin(a))+u*1.73,382+(dz*Math.cos(a)-dx*Math.sin(a))*2.41]
      }
      ctx.lineJoin=ctx.lineCap='round'
      ctx.beginPath()
      for(let t=-26;t<=122;t+=4)ctx.lineTo(...project(p.s+t))
      for(const [w,color] of [[134,'#cbd7e477'],[128,'#0a1422da'],[3,'#fecb3fa0']]){
        ctx.lineWidth=w;ctx.strokeStyle=color;ctx.stroke()
      }
      for(const car of race.others){
        const ds=car.s-p.s
        if(ds>122||ds<-26||car.out||car.finished)continue
        const pt=project(car.s,car.u)
        ctx.fillStyle=car.driver!=null?'#ffcd24':car.way===-1?'#ff6056':'#cae2ff'
        ctx.beginPath();if(car.len>7){ctx.roundRect(pt[0]-6,pt[1]-14.5,12,29,4)}else ctx.arc(...pt,car.driver!=null?10:7.3,0,Math.PI*2);ctx.fill()
      }
    }
    ctx.save()
    ctx.translate(...project(p.s,p.u));ctx.rotate(heading)
    ctx.beginPath();ctx.moveTo(0,-28);ctx.lineTo(20,19);ctx.lineTo(0,12);ctx.lineTo(-20,19);ctx.closePath()
    ctx.fillStyle='#23dfef';ctx.strokeStyle='#08192b';ctx.lineWidth=6;ctx.fill();ctx.stroke()
    ctx.restore()
  }
}

export class HUD{
  constructor(){
    const root=this.root=document.getElementById('hud')
    const view1=document.createElement('div')
    view1.className='pilot6'
    for(const child of [...root.children])if(child.id!=='intro')view1.append(child)
    view1.querySelector('#rank').insertAdjacentHTML('beforeend','<div class="driver6"><b id="identity"></b><small id="device"></small></div>')
    view1.insertAdjacentHTML('beforeend','<div id="finishBand" hidden></div>')
    for(const el of view1.querySelectorAll('[id]'))el.dataset.ui=el.id
    const view2=view1.cloneNode(true)
    view2.querySelector('#touch').remove()
    for(const el of view2.querySelectorAll('[id]'))el.id+='2'
    view1.id='pilot1';view2.id='pilot2';view2.hidden=true
    root.prepend(view1,view2)
    this.panels=[new Instruments(view1,0),new Instruments(view2,1)]
    this.counter=view1.querySelector('#count')
    this.echo=view2.querySelector('#count2')
  }
  get lastNotice(){return this.panels[0].lastNotice}
  set lastNotice(value){this.panels[0].lastNotice=value}
  init(race){
    const seats=race.seats??[race],paired=seats.length===2
    this.root.classList.toggle('paired6',paired)
    this.root.classList.toggle('vertical6',paired&&race.opt.split==='vertical')
    this.root.classList.toggle('swapped6',paired&&!!race.opt.swapViews)
    this.panels[1].root.hidden=!paired
    seats.forEach((seat,i)=>this.panels[i].init(seat,paired))
  }
  say(value,duration=1.5,priority=0,slot=0){
    this.panels[slot]?.say(value,duration,priority)
  }
  event(key,points,race,slot=0){
    this.panels[slot]?.event(key,points,race.seats?.[slot]??race)
  }
  draw(race,dt,driving){
    const seats=race.seats??[race]
    seats.forEach((seat,i)=>this.panels[i].draw(seat,dt,driving))
    if(seats.length>1&&this.echo.textContent!==this.counter.textContent){
      this.echo.textContent=this.counter.textContent
      this.echo.classList.toggle('go',this.counter.classList.contains('go'))
      if(this.echo.textContent)this.echo.animate([{opacity:.3,scale:1.42},{opacity:1,scale:1}],{duration:210})
    }
  }
}
