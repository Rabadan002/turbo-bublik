import {drivers,edition,roster} from './drivers.js'
import {cars,routes,controls,profiles,modes,paints,difficulty,preferredPaint} from './config.js'
import {duoNames,duoModes,makeTeams,teamNames,pairTarget,events,book,awards} from './tour.js'
import {cupRound} from './season.js'
const cycle=(i,n,d=1)=>(i+d+n)%n
const on=x=>x?'Вкл':'Выкл'
const devices={keyboard:'Клавиатура',gamepad:'Геймпад',pad2:'Геймпад 2'}
const arrangements=[['keyboard','gamepad'],['gamepad','keyboard'],['gamepad','pad2']]
const fields=[
 ['player','Пилот',p=>drivers[p.player].name],
 ['car','Машина',p=>cars[p.car].name],
 ['paint','Цвет',p=>'<i style="background:#'+paints[p.paint].toString(16).padStart(6,'0')+'"></i> '+(p.paint+1)],
 ['steering','Профиль',p=>controls[p.steering]],
 ['difficulty','Уровень',p=>difficulty[p.difficulty].title],
 ['autoGas','Автогаз'],['manual','Коробка',p=>p.manual?'Ручная':'Автомат'],
 ['assist','Руль',p=>['Сам','Малая','Аркада','Детская'][p.assist]],
 ['abs','АБС'],['esc','Стабилизация'],['tcs','Зацеп'],
 ['damage','Урон',p=>['Нет','Обычный','Сильный'][p.damage]],
 ['shake','Тряска',p=>['Нет','Мягкая','Сильная'][p.shake]],
 ['fov','Угол обзора',p=>p.fov+'°'],['mirror','Зеркало'],['vibration','Вибрация'],
 ['driftReward','Турбо дрифта',p=>['Нет','Аркада','Всегда'][p.driftReward]],
 ['camera','Камера',p=>['Погоня','Высокая','Капот','Салон'][p.camera]]
]
const calibration=[['dead','Мёртвая зона',[0,4,8,12,16,20,25]],['curve','Руль',['Резче','Линейно','Мягко','Точно']],['gasEnd','Макс. газ',[60,70,80,90,100]],['brakeEnd','Макс. тормоз',[60,70,80,90,100]],['rest','Порог педалей',[0,2,5,10,15]]]
export function lobby({data:d,controls:input,content,dialog,save,start,menu,avatar,eventId}){
 const ready=[false,false],cursors=[0,0]
 let page=[0,0]
 const clear=()=>ready.fill(false)
 const stage=events[eventId],reward=stage?awards(book(d,true)):{garage:cars.length,paints:paints.length}
 const pair=d.pair
 const connected=()=>pair.every(p=>input.available(p.device))
 const layout=()=>d.split==='vertical'?'Слева и справа':'Верх и низ'
 const cup=()=>!stage&&cupRound(d,true)
 if(!duoModes.includes(d.mode)&&!stage)d.mode=4
 const reset=()=>{
   input.twoPads=pair.every(p=>p.device!=='keyboard')
   for(const p of pair){if(p.car>=reward.garage)p.car%=7;if(p.paint>=reward.paints)p.paint%=9}
 }
 const visible=(p,i)=>{
   if(page[i]===3){
     if(p.device==='keyboard')return [['keyPower','Отклик руля',()=>d.devices.keyPower+'%']]
     const c=d.devices[p.device]
     return calibration.map(([k,label,steps])=>[k,label,()=>k==='curve'?steps[c[k]]:c[k]+'%'])
   }
   return fields.slice(page[i]*6,page[i]*6+6)
 }
 function render(){
   reset()
   if(d.duo==='coop'&&d.mode===7)d.mode=4
   const round=cup(),rules=stage?.rules||d
   const track=round?round.tracks[round.round]:rules.track
   const teams=makeTeams(pair[0].player,pair[1].player,d.together)
   const allies=drivers.filter((v,i)=>teams[i]===teams[pair[0].player]&&!pair.some(p=>p.player===i)).map(v=>v.name).join(' и ')
   const hint=d.duo==='teams'?'5 троек. Очки, победы, лучшее место. '+(d.together?'С вами — '+allies:'Разные команды'):
     d.duo==='coop'?'Обоим финишировать и набрать вместе '+pairTarget+' очков'+(rules.mode===10?' • Кубок за 3 успешных этапа':''):'Личный зачёт • Финиш первого не прерывает гонку'
   const banner=stage?stage.title+'   /   '+stage.objective:round?'Чемпионат  ·  Этап '+(round.round+1)+' / 4':input.twoPads?'Два геймпада':'Геймпад + клавиатура'
   content.innerHTML='<div class="session6"><span>'+banner+'</span><b>'+modes[rules.mode].title+'</b><span id="lobbyTrack"></span></div><div class="drivers6"></div>'
   content.querySelector('#lobbyTrack').textContent=routes[track].title
   for(const [i,p] of pair.entries()){
     const box=document.createElement('article')
     const pad=p.device!=='keyboard',driver=drivers[p.player]
     box.className='card6 p'+i+(ready[i]?' ready':'')
     const rows=visible(p,i)
     const schema=page[i]===3?'Калибровка':page[i]===2?'Камера и звук':page[i]===1?'Помощники':'Гонщик'
     const side=d.split==='vertical'?['СЛЕВА','СПРАВА']:['СВЕРХУ','СНИЗУ']
     box.innerHTML='<div class="identity"><div><small>'+side[d.swapViews?1-i:i]+'  /  '+devices[p.device]+'  •  № '+driver.number+'</small><b>'+driver.name+'</b><span>'+cars[p.car].name+'  ·  '+controls[p.steering]+(d.duo==='teams'?'  •  '+teamNames[teams[p.player]]:'')+'</span></div></div>'+
       '<div class="live6"><span>Руль</span><i><em></em></i><span>Газ</span><i><em></em></i><span>Тормоз</span><i><em></em></i></div>'+
       '<div class="pager6"><button data-lobby="prev" data-i="'+i+'">‹ '+(pad?'L1':'Q')+'</button>'+schema+'  ·  '+(page[i]+1)+' / 4<button data-lobby="next" data-i="'+i+'">'+(pad?'R1':'E')+' ›</button></div>'+
       rows.map(([k,label,display],j)=>'<div class="field6 '+(j===cursors[i]?'hot':'')+'"><span>'+label+'</span><button data-lobby="left" data-j="'+j+'" data-i="'+i+'">‹</button><b>'+(display?display(p):on(p[k]))+'</b><button data-lobby="right" data-j="'+j+'" data-i="'+i+'">›</button></div>').join('')+
       '<div class="ready6">'+(ready[i]?'✓  Готов':input.available(p.device)?'Нажми '+(pad?'×':'Enter')+'  •  Готов':'Подключи геймпад  •  нажми ×')+'</div>'
     box.querySelector('.identity').prepend(avatar(p.player))
     content.querySelector('.drivers6').append(box)
   }
   const opts=[['tab','Tab / △',duoNames[d.duo]],['layout','Y / R3',layout()],['swapViews','O','Обмен видами'],['devices','U / L3',input.twoPads?'Два геймпада':'Поменять устройства']]
   if(!stage)opts.push(['mode','N','Режим'],['track','L','Трасса'])
   if(d.duo==='teams')opts.push(['teams','B','Состав'])
   content.insertAdjacentHTML('beforeend','<div class="lobbyOptions">'+opts.map(([act,key,label])=>'<button data-lobby="'+act+'"><small>'+key+'</small>'+label+'</button>').join('')+'</div><div class="rule6">'+hint+'<br>Очки по местам  ·  25  20  16  13  11  10  9  8  7  6  5  4  3  2  1</div><div class="tip6">'+(connected()?'Стрелки и крестовина — выбор   •   WASD и стик — проверка   •   Esc или ○ назад   •   Тренировка и испытания на время доступны одному':'Если кнопки вводят буквы, выбери раскладку «Геймпад» в Steam Input. Можно подключить геймпад прямо к ПК.')+'</div>')
   tick()
 }
 function tick(){
   for(const [i,box] of Array.from(content.querySelectorAll('.card6')).entries()){
     const [a,b,c]=box.querySelectorAll('.live6 em')
     const v=input.read(pair[i].device)
     a.style.left=(50+v.steer*47)+'%';b.style.width=v.gas*100+'%';c.style.width=v.brake*100+'%'
   }
 }
 function edit(p,i,dir){
   const [k]=visible(p,i)[cursors[i]]
   if(page[i]===3){
     if(k==='keyPower'){const values=[55,70,85,100];d.devices.keyPower=values[cycle(values.indexOf(d.devices.keyPower),4,dir)]}
     else{
       const cfg=d.devices[p.device],steps=calibration[cursors[i]][2]
       cfg[k]=k==='curve'?cycle(cfg[k],4,dir):steps[cycle(steps.indexOf(cfg[k]),steps.length,dir)]
     }
   }else if(k==='player'){
     do{p.player=roster[cycle(roster.indexOf(p.player),roster.length,dir)]}while(p.player===pair[1-i].player)
     const f=d.favorites[p.player]||drivers[p.player];p.car=f.car;p.paint=f.paint
   }else if(k==='car'){p.car=cycle(p.car,reward.garage,dir);p.paint=preferredPaint(p.car)%reward.paints}
   else if(k==='steering'){p.steering=cycle(p.steering,profiles.length,dir);Object.assign(p,profiles[p.steering]);p.shake=p.steering?1:0}
   else if(k==='fov')p.fov=39+cycle((p.fov-39)/3,11,dir)*3
   else if(p.steering===4&&(k==='assist'||k==='esc'))return
   else if(typeof p[k]==='boolean')p[k]=!p[k]
   else p[k]=cycle(p[k],{paint:reward.paints,assist:4,camera:4}[k]||3,dir)
   if(['player','difficulty'].includes(k))clear()
   ready[i]=false
 }
 function command(key,device='keyboard',row){
   if(['circle','back','home'].includes(key)){menu();return}
   const i=pair.findIndex(p=>p.device===device),p=pair[i]
   if(key==='info')key='tab'
   if(key==='settings')key='devices'
   if(key==='teams')key='mode'
   if(key==='custom')key='track'
   if(key==='mirror')key='composition'
   const dir=['left','up','prev'].includes(key)?-1:1
   if(key==='tab'){const a=Object.keys(duoNames);d.duo=a[cycle(a.indexOf(d.duo),a.length)];clear()}
   else if(key==='layout'){d.split=d.split==='vertical'?'horizontal':'vertical';clear()}
   else if(key==='swapViews'){d.swapViews=!d.swapViews;clear()}
   else if(key==='devices'){const j=arrangements.findIndex(a=>a[0]===pair[0].device&&a[1]===pair[1].device)
     const next=arrangements[cycle(j,arrangements.length)];pair.forEach((v,j)=>v.device=next[j]);clear();page=[0,0];cursors.fill(0)}
   else if(key==='composition'){d.together=!d.together;clear()}
   else if(key==='mode'&&!stage){d.mode=duoModes[cycle(duoModes.indexOf(d.mode),duoModes.length)];if(d.track>=11&&(d.mode===0||d.mode===10))d.track=0;clear()}
   else if(key==='track'&&!stage&&!cup()){d.track=cycle(d.track,d.mode===0||d.mode===10?11:routes.length);clear()}
   else if(i<0)return
   else if(key==='yes'&&input.available(device)){
     ready[i]=!ready[i]
     if(ready.every(Boolean)&&connected()){start();return}
   }else if(key==='up'||key==='down')cursors[i]=cycle(cursors[i],visible(p,i).length,dir)
   else if(key==='left'||key==='right'){if(Number.isInteger(row))cursors[i]=row;edit(p,i,dir)}
   else if(key==='prev'||key==='next'){page[i]=cycle(page[i],4,dir);cursors[i]=0}
   else return
   render();save()
 }
 dialog('duo','Вдвоём',[]);render()
 return {command,tick,connection(on){if(!on)clear();render()},click(b){
   const i=Number(b.dataset.i)
   const key=b.dataset.lobby
   command(key==='teams'?'composition':key,pair[i]?.device,Number(b.dataset.j))
 }}
}


