import {edition} from './drivers.js'
import {preferredPaint} from './config.js'
import {lobby} from './lobby.js'
import {pairTarget,events,chapters,medals,focusRival,book,awards,rankTeams,teamNames,stickers} from './tour.js'
import {importRoad} from './road-import.js'
import {Recorder} from './replay.js'
import {Announcer} from './announcer.js'
import {Race} from './race.js'
import {cars,routes,modes,paints,clamp,difficulty,abilities,controls as handling,challenge,profiles,Course} from './config.js'
import {drivers,roster,columns} from './drivers.js'
import {loadModels} from './assets.js'
import {View} from './view.js'
import {HUD,chart,itemSign} from './hud.js'
import {Input} from './input.js'
import {AudioTrack} from './audio.js'
import {archive,storage,persist,preferences,chooseDriver,format,record,options,optionText,changeOption,entry,cupRound,cupResults} from './season.js'

const $=q=>document.querySelector(q),all=q=>Array.from(document.querySelectorAll(q))
const icon=id=>'<svg aria-hidden="true"><use href="#'+id+'"/></svg>'
const loop=(x,l)=>(x+l)%l
const desktop=window.chrome?.webview
const data=preferences()
let quickPair=null
const save=()=>{try{persist(quickPair?{...data,pair:quickPair,careerPair:data.pair}:data)}catch{$('#padStatus').textContent='Хранилище недоступно'}}
let state='loading',lastPlay='countdown',focus=0,selection=0,actions=[]
let race=null,view=null,clock=0,count=0,last=0,menuTime=0,lastPulse=0,intro=0
const screen=$('#stage'),title=$('#panel h2'),content=$('#content'),modal=$('#modal'),row=$('#actions')
const hud=$('#hud'),home=$('#home'),countEl=$('#count')
const audio=new AudioTrack(data.sound),instruments=new HUD()
const tags=Array.from({length:14},()=>$('#tags').appendChild(document.createElement('div')))
const controls=new Input(command,connected,()=>audio.unlock(),data.devices)
const playing=()=>['race','countdown','intro'].includes(state)
const actionsHome=['start','duo','career','custom','car','paint','track','mode','difficulty','steering','settings','routes','choose','records','info','sound','screen',...desktop?['quit']:[]]
for(const btn of all('.native'))btn.hidden=!desktop

let two=false,eventId=-1,room,tourIndex=0,duoTour=false,film=null,lastPulseBy=[0,0],disconnect='',unfocused=false
const captions=new Announcer($('#caption6'))
const panel=$('#film6')
const assigned=()=>data.pair.every(p=>controls.available(p.device))
function leaveTourPair(){
 if(!quickPair)return
 data.careerPair=data.pair;data.pair=quickPair;quickPair=null
}
function openLobby(index=-1){
 if(events[index]&&!quickPair){quickPair=data.pair;data.pair=structuredClone(data.careerPair||quickPair)}
 two=true;eventId=index
 room=lobby({data,controls,content,dialog,save,start,menu,avatar,eventId})
}
function tour(index){
 leaveTourPair()
 const log=book(data,duoTour),result=awards(log)
 const first=result.scores.findIndex(n=>!n)
 tourIndex=index??(first<0?23:first)
 dialog('tour',edition.series+'   /   '+(duoTour?'Вдвоём':'Один'),[])
 const ev=events[tourIndex],unlocked=tourIndex===0||!!log[tourIndex-1]
 const rival=focusRival(ev,duoTour?(data.careerPair||data.pair).map(p=>p.player):[data.player])
 content.innerHTML='<div id="tourNav"><button data-act="switchTour">Tab / △   '+(duoTour?'Один':'Вдвоём')+'</button><button data-act="showcase">G / □   Трофеи</button><button data-act="runTour">Enter / ×   '+(unlocked?'Ехать':'Пройди предыдущий этап')+'</button></div><div id="tourGrid"></div>'
 for(const e of events){
   const b=document.createElement('button')
   const locked=e.id>0&&!log[e.id-1],s=log[e.id]||0
   b.dataset.stage=e.id;b.className=(locked?'locked ':'')+(e.id===tourIndex?'focus6':'')
   b.innerHTML='<b>'+e.title+'<small>'+(locked?'Закрыто':s?'★'.repeat(s)+'  '+medals[s]:'Этап '+(e.id+1))+'</small></b>'
   b.prepend(avatar(focusRival(e,duoTour?(data.careerPair||data.pair).map(p=>p.player):[data.player])))
   $('#tourGrid').append(b)
 }
 const selected=entry(data,false,tourIndex)
 const detail=document.createElement('div')
 detail.id='tourDetail'
 detail.innerHTML='<strong>'+(ev.chapter+1)+'. '+chapters[ev.chapter]+'  /  '+routes[ev.rules.track].title+'  ·  '+modes[ev.rules.mode].title+'</strong><br>'+
   (duoTour?'Оба на финише':'Финишируй')+'   +   '+ev.objective+'   +   Опереди '+drivers[rival].object+' ('+drivers[rival].style+')<br>'+
   '★  '+result.stars+' / 72    •    '+result.garage+' машин    •    '+result.paints+' цветов    •    ← ↑ ↓ → Выбор'+(duoTour?'':'<br>L1 / R1 или Q / E   ·   '+cars[selected.car].name+'    /    B   ·   Цвет '+(selected.paint+1))
 content.append(detail)
}
function launchEvent(){
 if(tourIndex&&!book(data,duoTour)[tourIndex-1])return
 if(duoTour){openLobby(tourIndex);return}
 two=false;eventId=tourIndex;start()
}
function showcase(){
 const result=awards(book(data,duoTour))
 dialog('showcase','Витрина трофеев',[['toTour','Карьера'],['home','В гараж']])
 const icons=['➤','▦','▲','☾','✷','♛']
 content.innerHTML='<div id="trophy6">'+stickers.map((s,i)=>'<b style="color:'+(result.stickers[i]?'#ffcd38':'#788e9d')+'"><em>'+icons[i]+'</em>'+s+'<br>'+result.scores.slice(i*4,i*4+4).filter(Boolean).length+' / 4</b>').join('')+'</div><div id="task">Наклейка за каждую главу   ·   '+result.stars+' звёзд   ·   '+result.done+' финишей<br>Гараж карьеры   '+result.garage+' / '+cars.length+'   •   Цвета   '+result.paints+' / 15<br>Кубков с победой   '+Object.values(data.stats).reduce((a,s)=>a+(s.cups||0),0)+'   •   Полных серий в архиве   '+Object.keys(data.trophies).length+'</div>'
}
function localTrack(){
 dialog('road','Своя трасса',[['import','Добавить в гараж'],['back','Назад']])
 content.innerHTML='<div id="local6">Загрузи замкнутую ось дороги в метрах. К ней можно добавить здание из BIM. Файлы остаются в памяти игры до закрытия окна.<label>Ось дороги, JSON<input type="file" id="roadJSON" accept=".json"></label><label>Здание, GLB<input type="file" id="roadGLB" accept=".glb"></label><span>После загрузки выбери «Один» или «Вдвоём». Доступны кольцевые режимы без чемпионата.</span></div>'
}
async function loadTrack(){
 const out=$('#local6 span'),road=$('#roadJSON').files[0],building=$('#roadGLB').files[0]
 if(!road){out.textContent='Выбери JSON с осью дороги';return}
 try{
   const index=await importRoad(road,building)
   if(state!=='road')return
   data.track=index;data.mode=4;menu()
 }catch(e){out.textContent=e.message}
}
function selectReplay(best){
 const rec=race.recorder,h=best&&rec.best
 const clock=h?h.start:0
 film={world:rec.snapshot(race),from:clock,t:clock,until:h?Math.min(rec.duration,h.end):rec.duration,
   label:h?h.title:'Повтор',playing:true,rate:h?.5:1,driver:h?h.slot:0,cam:h?4:0}
 state='film';modal.hidden=true;panel.hidden=false;screen.style.cursor='auto'
 panel.querySelector('input').max=rec.duration;panel.querySelector('strong').textContent=film.label
 controls.clear();last=performance.now();paintFilm(0)
}
function leaveFilm(){
 state='finish';panel.hidden=true;modal.hidden=false;film=null
 audio.run(null,false);focus=0;highlight()
}
function paintFilm(dt){
 const f=film,prev=f.t
 if(f.playing)f.t=Math.min(f.until,f.t+dt*f.rate)
 const w=race.recorder.sample(f.world,f.t)
 view.renderReplay(w,f.playing?dt*f.rate:0,f.t,f.driver,f.cam)
 if(f.playing)for(const e of race.recorder.events)if(e.time>prev&&e.time<=f.t)audio.sound(e.type,e.value,e.i)
 if(f.t>=f.until)f.playing=false
 const p=w.grid[f.driver]
 panel.querySelector('input').value=f.t
 panel.querySelector('b').textContent=drivers[p.driver].name+'   /   '+Math.round(Math.abs(p.v)*3.6)+' км/ч'
 panel.querySelector('small').textContent=['Погоня','Сверху','Капот','Салон','У трассы','Вертолёт'][f.cam]
 panel.querySelector('span').textContent=format(f.t)+'   /   '+format(f.until)+'    ×'+f.rate
 panel.querySelector('[data-act=yes]').textContent=f.playing?'Пауза  ×':'Смотреть  ×'
}
function seekFilm(t){
 if(!film)return
 film.until=race.recorder.duration;film.t=clamp(t,0,film.until)
 paintFilm(0)
}
panel.querySelector('input').addEventListener('input',e=>seekFilm(+e.target.value))
function filmCommand(key){
 if(['back','circle','home'].includes(key)){leaveFilm();return}
 if(key==='again'){leaveFilm();start();return}
 if(['yes','space','pause'].includes(key)){
   if(film.t>=film.until)film.t=film.from
   film.playing=!film.playing
 }
 if(key==='left'||key==='right')seekFilm(film.t+(key==='left'?-5:5))
 if(['camera','info','up'].includes(key))film.cam=(film.cam+1)%6
 if(key==='next'||key==='prev'){film.driver=loop(film.driver+(key==='next'?1:-1),race.grid.length);view.replayT=-10}
 if(key==='choose'||key==='down'){const rates=[.25,.5,1,1.5,2];film.rate=rates[(rates.indexOf(film.rate)+1)%rates.length]}
}

function face(el,id){
  el.classList.add('portrait')
  el.style.setProperty('--cx',((id%columns)*25)+'%')
  el.style.setProperty('--cy',(Math.floor(id/columns)*50)+'%')
  el.style.setProperty('--suit',drivers[id].color)
  el.setAttribute('aria-label',drivers[id].name)
}
function avatar(id){
  const el=document.createElement('span');face(el,id);return el
}
function connected(on,device='gamepad'){
  $('#padStatus').classList.toggle('connected',on)
  $('#padStatus').textContent=on?'Геймпад подключён':'Enter  Старт    ·    T  Настройки'
  if(state==='duo')room?.connection(on)
  if(!on&&(playing()||state==='paused')&&(!two||data.pair.some((p,i)=>p.device===device&&!race.players[i].out&&!race.players[i].finished))){
    disconnect=device;controls.clear(true);pause()
    title.textContent='Геймпад отключён'
    if($('#task'))$('#task').textContent='Подключи геймпад, отпусти кнопки и нажми × для возврата.'
  }
  if(on&&state==='paused'&&device===disconnect)title.textContent='Геймпад вернулся  ·  Нажми ×'
}
function soundIcon(){
  $('[data-act="sound"] use').setAttribute('href',data.sound?'#sound':'#mute')
}
function highlight(){
  all('#stage .select').forEach(el=>el.classList.remove('select'))
  if(state==='home'){
    const selected=actionsHome[focus];$('#go').classList.toggle('select',selected==='start')
    home.querySelector('[data-act="'+selected+'"],[data-option="'+selected+'"]')?.classList.add('select')
  }else if(['choose','settings','routes'].includes(state)){
    content.querySelectorAll('[data-tile]')[selection]?.classList.add('select')
    if(state==='choose'&&$('#driverStyle')){
      const d=drivers[roster[selection]]
      $('#driverStyle').textContent=d.name+'   •   '+d.style
    }
    $('#actions button')?.classList.add('select')
  }else if(!modal.hidden)row.children[focus]?.classList.add('select')
}
function favorite(){
  data.favorites[data.player]={car:data.car,paint:data.paint}
}
function change(option,dir){
  if(option==='track'&&cupRound(data)){cupInfo();return}
  if(option==='difficulty'&&cupRound(data)){cupInfo();return}
  const sizes={car:cars.length,paint:paints.length,track:routes.length,mode:modes.length,difficulty:difficulty.length,steering:handling.length}
  if(!sizes[option])return
  data[option]=loop(data[option]+dir,sizes[option])
  if(option==='car')data.paint=preferredPaint(data.car)
  if(option==='steering')Object.assign(data,profiles[data.steering])
  if(option==='car'||option==='paint')favorite()
  save();updateMenu()
}
function updateMenu(){
  const cfg=entry(data),car=cars[data.car],route=new Course(cfg.track,cfg),mode=challenge(cfg.mode,cfg.difficulty)
  $('#model').textContent=car.name
  $('#model').classList.toggle('long',car.name.length>9)
  $('#series').textContent=car.series
  $('#carCount').textContent=String(data.car+1).padStart(2,'0')+' / '+cars.length
  $('#specs').innerHTML=car.max+' км/ч<i></i>'+car.drive+' привод<i></i>'+car.mass+' кг'
  $('#paints').innerHTML=paints.map((n,i)=>'<button aria-label="Цвет '+(i+1)+'" class="'+(i===data.paint?'current':'')+'" data-color="'+i+'" style="--swatch:#'+n.toString(16).padStart(6,'0')+'"></button>').join('')
  const custom=['assist','manual','autoGas','abs','esc','tcs'].some(k=>profiles[cfg.steering][k]!==cfg[k])?' *':''
  $('#choices').innerHTML=[['track','route',route.title],['mode','flag',mode.title],['difficulty','level',difficulty[cfg.difficulty].title],['steering','wheel',handling[cfg.steering]+custom]].map(([key,sym,label])=>
    '<div class="picker" data-option="'+key+'">'+icon(sym)+'<button class="value" data-dir="1"><small>'+({track:'ТРАССА',mode:'РЕЖИМ',difficulty:'УРОВЕНЬ',steering:'ПРОФИЛЬ'}[key])+'</small>'+label+'</button><button data-dir="-1" aria-label="Назад">'+icon('left')+'</button><button data-dir="1" aria-label="Вперёд">'+icon('right')+'</button></div>').join('')
  const cup=cupRound(data)
  const length=(route.length/1000).toFixed(2).replace('.',',')+' км'
  $('#scenic').style.backgroundImage='url("'+(window.TRACK_PREVIEWS[cfg.track]||window.ROAD_MAPS[route.sky])+'")'
  $('#caption small').textContent=(mode.cup?'Этап '+((cup?.round||0)+1)+' / 4    •    ':'')+route.time+'    /    '+(mode.duration?mode.duration+' с':mode.free||mode.knockout||mode.sprint?length:cfg.laps+' × '+length)
  $('#caption b').textContent=mode.title+(cfg.count>1?'   ·   '+cfg.count+' на старте':'')
  $('#caption span').textContent=cup?'Продолжить чемпионат   ›   Таблица':mode.task
  chart($('#plan'),route)
  face($('#picked'),data.player)
  $('#chooseLabel').textContent=drivers[data.player].name
  $('#garage').setAttribute('aria-label','Выбрать гонщика. '+drivers[data.player].name)
  soundIcon();highlight()
}
function menu(){
  leaveTourPair()
  state='home';focus=0;controls.clear();controls.twoPads=false;two=false;eventId=-1;disconnect='';room=film=null;panel.hidden=true;captions.stop();race=null
  home.hidden=false
  modal.hidden=hud.hidden=$('#loading').hidden=true
  audio.run(null,false)
  updateMenu()
  screen.style.cursor='auto'
}
function dialog(type,header,items){
  state=type;focus=0;actions=items
  modal.dataset.page=type
  modal.hidden=false
  title.textContent=header
  content.replaceChildren()
  row.replaceChildren()
  for(const [act,label,sign] of items){
    const b=document.createElement('button')
    b.dataset.act=act;b.innerHTML=(sign?icon(sign):'')+label
    row.append(b)
  }
  screen.style.cursor='auto'
  highlight()
}
function pick(){
  selection=roster.indexOf(data.player)
  dialog('choose','Выбери гонщика',[['confirm','Выбрать','chevrons'],['back','Назад']])
  const lineup=document.createElement('div')
  lineup.id='lineup'
  for(const [i,id] of roster.entries()){
    const b=document.createElement('button')
    b.className='driver';b.dataset.tile=i
    b.innerHTML=id===data.player?'<span class="tick">✓</span>':''
    const name=document.createElement('b')
    name.textContent=drivers[id].name
    if(name.textContent.length>14) name.style.fontSize='.944rem'
    if(name.textContent.length>9&&name.textContent.length<=14) name.style.fontSize='1.119rem'
    b.append(avatar(id),name)
    lineup.append(b)
  }
  content.append(lineup)
  content.insertAdjacentHTML('beforeend','<div id="driverStyle"></div>')
  highlight()
}
const instructions=items=>items.map(([a,b])=>'<div class="instruction">'+a+'<b>'+b+'</b></div>').join('')
function help(){
  dialog('info','Управление',[['powers','Бонусы','bolt'],['back','В гараж','chevrons']])
  content.innerHTML='<div class="instructions">'+instructions([
    ['Газ','R2  /  ↑  /  W'],['Тормоз','L2  /  ↓  /  S'],['Руль','Левый стик  /  ← →'],
    ['Ручник','○  /  Пробел'],['Нитро','×  /  Shift'],['Камера','△  /  C'],
    ['Взгляд назад','R3  /  V'],['Пауза','Options  /  Esc'],['Гонщик, на дорогу','□  /  G'],['Машина, МКП − / +','L1, R1  /  Q, E'],
    ['Применить бонус','Крестовина ↑  /  X'],['Выбрать бонус','Крестовина ↓  /  Z'],['Настройки, зеркало','L3  /  T, B'],['Звук','Create  /  M']
  ])+'</div><div id="task">Для заноса разгонись, поверни и коротко зажми ручник. Контррули и дозируй газ.<br>В дрифте и с бонусами удерживай занос до трёх делений. Выровняй машину без удара и получи турбо.<br>Машина и цвет запоминаются для каждого гонщика. Изменённый профиль отмечен звёздочкой.</div>'
}
function explainPowers(){
  dialog('powers','Бонусы',[['info','Управление'],['home','В гараж','chevrons']])
  const hints=['Даёт толчок на выходе из виража на 2,2 с','Смягчает удар и бережёт кузов 6 с','За 3,5 с чинит кузов и возвращает мощность','Отталкивает соперников в радиусе 17 м','Удерживает курс при контактах с машинами 3,8 с','Увеличивает сцепление шин на 7 с','Разгоняет сильнее обычного нитро на 3,45 с']
  content.innerHTML='<div id="powerList">'+abilities.map((label,i)=>'<div>'+itemSign(i)+'<b>'+label+'</b><span>'+hints[i]+'</span></div>').join('')+'</div><div id="task">В запасе три места. Крестовина ↓ или Z меняет выбор, ↑ или X применяет бонус.<br>Для обычного нитро удерживай × или Shift.</div>'
}
function settings(){
  selection=0
  dialog('settings','Настройки заезда',[['back','Готово','chevrons']])
  content.innerHTML='<div id="settings">'+options.map(([id,label],i)=>'<div data-tile="'+i+'"><span>'+label+'</span><button data-inc="-1">'+icon('left')+'</button><button data-inc="1" class="adjust"></button><button data-inc="1">'+icon('right')+'</button></div>').join('')+'</div><div id="task">↑ ↓ Выбор   ·   ← → Изменить   ·   L1 / R1 Колонка   ·   × Готово<br><span></span></div>'
  refreshSettings()
}
function refreshSettings(){
  const cfg=entry(data)
  all('#settings .adjust').forEach((el,i)=>{
    const opt=options[i]
    el.textContent=optionText(data,opt)
    el.parentElement.classList.toggle('limited',cfg[opt[0]]!==data[opt[0]])
  })
  const info=modes[cfg.mode]
  $('#task span').textContent=info.family?'Во «Всей семье» всегда 15 гонщиков. В «Кольце» можно выбрать от 2 до 15.':
    info.items?'В этом режиме бонусы всегда включены.':info.empty?'Тренировка и заезд на время проходят на пустой дороге.':
    info.cup&&cupRound(data)?'Состав, круги, уровень и бонусы уже заданы для текущей серии.':
    cfg.mode===1?'Для обгонов используется как минимум обычный поток, если в настройках он выключен.':
    'Изменения сохраняются автоматически. Профиль в гараже задаёт новый набор помощников.'
  const id=options[selection][0]
  if(id==='driftReward')$('#task span').textContent='«Аркада» даёт турбо в дрифте и заездах с бонусами. Для ускорения выровняй машину без удара.'
  if(id==='shake')$('#task span').textContent='Удары и приземления. Тряску можно отключить во всех камерах.'
  highlight()
}
function tracks(){
  if(cupRound(data)){cupInfo();return}
  selection=data.track
  dialog('routes','Выбери трассу',[['confirm','Выбрать','chevrons'],['back','Назад']])
  content.innerHTML='<div id="routes">'+routes.map((r,i)=>'<button data-tile="'+i+'"><img alt="" src="'+(window.TRACK_PREVIEWS[i]||window.ROAD_MAPS[r.sky])+'"><b>'+r.title+'</b><small>'+r.time+'   •   '+((modes[data.mode].sprint?r.sprintLength:r.length)/1000).toFixed(2).replace('.',',')+' км</small></button>').join('')+'</div>'
  highlight()
}
function status(legacy=0){
  const old=archive(legacy||4)
  const stats=(legacy?old?.stats:data.stats)||{}
  const links=[['back','В гараж','chevrons'],...legacy?[['records','Сезон 6.0']]:[],...archive(5)&&legacy!==5?[['archive5','Архив 5.0']]:[],...archive(4)&&legacy!==4?[['archive','Архив 4.0']]:[]]
  dialog('records',edition.records+'   ·   '+(legacy||6)+'.0',links)
  content.innerHTML='<div id="book"><div><b>Гонщик</b><b>Заезды</b><b>Победы</b><b>Обгоны</b><b>Дрифт</b><b>км/ч</b><b>Круг</b><b>Кубки</b></div>'+
    roster.map(id=>{
      const s=stats[id]||{},lap=s.tracks?.[data.track]
      return '<div class="'+(id===data.player?'you':'')+'"><b>'+drivers[id].name+'</b>'+[s.races,s.wins,s.passes,s.drift,s.speed,lap?format(lap):null,s.cups].map(n=>'<span>'+(n??'–')+'</span>').join('')+'</div>'
    }).join('')+'</div><div id="best">Лучший полный круг   ·   '+routes[data.track].title+'</div>'
}
function pause(){
  if(!playing()&&state!=='paused')return
  if(playing())lastPlay=state
  controls.clear(true);captions.stop()
  audio.run(null,false)
  dialog('paused',disconnect?'Геймпад отключён':'Пауза',[['resume','Дальше','chevrons'],['retry','Заново'],['home','В гараж'],...two?race.players.flatMap((p,i)=>p.out||p.finished||disconnect&&data.pair[i].device!==disconnect?[]:[['retire'+i,'Сход № '+drivers[p.driver].number]]):[]])
  content.innerHTML=instructions([['Газ и тормоз','R2 и L2  /  ↑ ↓'],['Ручник','○  /  Пробел'],['Нитро','×  /  Shift'],['Камера','△  /  C'],['Зеркало','L3  /  B'],...(race.opt.bonuses?[['Бонус, выбор','↑ ↓  /  X, Z']]:[]),...(race.opt.manual?[['Передача − / +','L1, R1  /  Q, E']]:[]),['Возврат на дорогу','□  /  G']])+
    '<div id="task">'+race.mode.task+'<br>'+difficulty[race.opt.difficulty].title+' · '+handling[race.opt.steering]+'</div>'
}
function resume(device){
  if(disconnect&&(device!==disconnect||!controls.available(disconnect))||two&&data.pair.some((p,i)=>!race.players[i].out&&!race.players[i].finished&&!controls.available(p.device)))return
  disconnect='';controls.clear(true)
  state=lastPlay;modal.hidden=true
  screen.style.cursor='none';last=performance.now()
}
function standings(list,cup=false,podium=true){
  if(podium){
    const stage=document.createElement('div');stage.id='podium'
    for(const i of [1,0,2]){
      if(!list[i])continue
      const id=list[i].driver,box=document.createElement('div')
      box.className='medal place'+i
      box.innerHTML='<em>'+(i+1)+'</em><b>'+drivers[id].name+'</b>'
      box.prepend(avatar(id));stage.append(box)
    }
    content.append(stage)
  }
  const lines=document.createElement('div');lines.id='results'
  for(const [i,v] of list.entries()){
    const row=document.createElement('div')
    row.className='standing'+(v.driver===race?.p.driver?' player':two&&v.driver===race?.players[1]?.driver?' partner':!race&&v.driver===data.player?' player':'')
    const result=cup?v.points+' оч.':v.out?'Сход':v.finished?(v.tied?'= ':'')+format(v.finished):race.mode.knockout?(race.left===1?'Победа':'В гонке'):'−'+Math.ceil(Math.max(0,race.total-v.s))+' м'
    const team=race?.opt.duo==='teams'?race.opt.teams[v.driver]:null
    if(team!=null){
      row.style.borderLeft='.28rem solid '+['#ffdc39','#21ebef','#a895ff','#ff7654','#88ed94'][team]
      row.title=teamNames[team]
    }
    row.innerHTML='<em>'+(i+1)+'</em><b>'+(team!=null?'['+(team+1)+'] ':'')+drivers[v.driver].name+'</b><span>'+result+'</span>'
    lines.append(row)
  }
  content.append(lines)
}
function cupInfo(){
  const cup=cupRound(data)
  if(!cup)return
  dialog('cup','Кубок семьи   ·   '+cup.round+' / 4',[['again','Продолжить','chevrons'],['home','В гараж']])
  standings(cupResults(cup),true)
  content.insertAdjacentHTML('beforeend','<div id="best">Следующий этап   ·   '+routes[cup.tracks[cup.round]].title+'</div>')
}
function finish(){
 if(state==='finish'||state==='film')return
 const {cup,best,newBest,score,results,prize}=record(data,race,eventId)
 save();captions.stop()
 const final=cup?.round===4
 const list=cup?cupResults(cup):race.order
 const coop=race.opt.duo==='coop'
 const teams=cup&&score.teams?rankTeams(list,race.opt.teams):score.teams
 const heading=prize?events[eventId].title+'  /  '+medals[prize.level]:
   cup?edition.series+(final?'   ·   Итоги':'   ·   Этап '+cup.round+' / 4'):
   coop?(score.success?'Вместе к победе!':'Командный финиш'):teams?'Первое место  ·  '+teams[0].name:
   two?(race.players.every(p=>p.out)?'Заезд завершён':race.players.every(p=>p.tied)&&race.players[0].finished===race.players[1].finished?'Ничья':drivers[race.players.slice().sort((a,b)=>a.rank-b.rank)[0].driver].name+' впереди'):
   race.p.out?'Заезд завершён':race.won?(race.mode.grid?'Победа!':'Цель достигнута!'):'Финиш'
 const actions=[['again',cup&&!final?'Следующий этап':final?'Новый кубок':'Ещё раз','chevrons']]
 if(race.recorder.frames.length>1){
   if(race.recorder.best)actions.push(['best','Лучший момент'])
   actions.push(['replay','Повтор'])
 }
 if(prize)actions.push(['toTour','Карьера'])
 else if(!cup)actions.push(['advance','Другая трасса'])
 actions.push(['home','В гараж'])
 dialog('finish',heading,actions)
 hud.hidden=true
 const lines=race.seats.map(s=>{
   const values=[race.mode.grid?[drivers[s.p.driver].name,s.place+' / '+race.grid.length]:race.mode.duration?['Цель',race.mode.target]:['Путь',(s.p.travel/1000).toFixed(2)+' км'],
    ['Время',s.p.out?'Сход':format(s.time)],['Обгоны',s.passes],['Контакты',s.hits],['Дрифт',Math.floor(s.driftScore)],['Пик',Math.round(s.topSpeed)+' км/ч']]
   return '<div class="readings">'+values.map(([k,v])=>'<div><b>'+v+'</b>'+k+'</div>').join('')+'</div>'
 })
 content.innerHTML=lines.join('')
 if(race.mode.grid)standings(list,!!cup)
 else content.insertAdjacentHTML('beforeend',instructions([['Пилот',drivers[data.player].name],['Близкие обгоны',race.close],['Самый длинный занос',race.bestSlide.toFixed(1)+' с'],['Чистые выходы',race.clean]]))
 const el=document.createElement('div');el.id='best'
 const compare=teams?teams.map(t=>'№'+(t.i+1)+' '+t.name+' '+t.points).join('   ·   '):
   coop?'Вместе '+score.sum+' очков  ·  цель '+pairTarget+'  •  '+(score.success?'Задача выполнена':'Задача не выполнена')+(cup?'   •   Этапы '+cup.coopWins+' / 4':'')+(final?(cup.coopWins>=3?'  •  Кубок ваш!':'  •  Нужно 3 победы'):''):
   two?race.players.map((p,i)=>drivers[p.driver].name+'   '+(p.out?'Сход':results[i].best)).join('    /    '):
   (newBest?'Новый рекорд   ':'Лучший результат   ')+best+
    (cup?final?'    ·    Чемпион — '+drivers[list[0].driver].name:'    ·    Дальше — '+routes[cup.tracks[cup.round]].title:
      race.mode.grid?'    ·    Обгоны  '+race.familyPasses+'    ·    Смены лидера  '+race.changes:'    ·    Ворота  '+race.gates)
 el.textContent=(prize?'★  +'+prize.earned+'    •    ':'')+compare
 content.append(el)
}
function pulse(low,high,duration,slot=0){
 const device=two?data.pair[slot]?.device:'gamepad'
 if(device!=='keyboard'&&race.seats[slot]?.opt.vibration&&controls.available(device)){
   controls.rumble(low,high,duration,device);lastPulseBy[slot]=clock+duration*.001
 }
}
function event(name,points,i=0){
 race.recorder.event(race,name,points,i)
 captions.event(race,name,points,i)
 instruments.event(name,points,race,i);audio.sound(name,points,i)
 if(name==='hit')pulse(clamp(points*.067,.3,1),.64,172,i)
 if(name==='apex')pulse(.18,.5,90,i)
 if(name==='use')pulse(.37,.2,110,i)
}

function showText(text,go=false){
  if(countEl.textContent===text)return
  countEl.textContent=text;countEl.classList.toggle('go',go)
  if(text)countEl.animate([{opacity:.3,scale:1.42},{opacity:1,scale:1}],{duration:210})
}
function error(e){
  console.error(e);$('#loading').hidden=true
  dialog('error','Ошибка запуска',[['home','В гараж']])
  content.textContent='Проверьте поддержку WebGL 2 и аппаратное ускорение в Edge.'
}
function beginCount(){
  intro=0;state='countdown';count=2.88
  $('#intro').hidden=true;hud.classList.remove('cinema')
  showText('3');audio.sound('count',3)
}
async function start(){
  if(state==='loading')return
  if(two&&!assigned()){openLobby(eventId);return}
  disconnect='';panel.hidden=true;film=null;controls.clear();audio.unlock();audio.sound('start');state='loading'
  modal.hidden=true;$('#loading').hidden=false
  save()
  await document.fonts.ready
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))
  try{
    race=new Race(entry(data,two,eventId))
    race.recorder=new Recorder(race)
    captions.begin(data);$('#caption6').classList.toggle('single',!two)
    lastPulseBy=[0,0]
    await view.build(race)
    clock=0;lastPulse=0
    face($('#face'),race.p.driver)
    tags.forEach((el,i)=>{
      const driver=race.team[i+1];el.hidden=true
      if(driver==null)return
      el.style.setProperty('--suit',drivers[driver].color)
      const b=document.createElement('b');b.textContent=drivers[driver].name
      el.replaceChildren(avatar(driver),b)
    })
    instruments.init(race)
    instruments.draw(race,0,false)
    home.hidden=$('#loading').hidden=true;hud.hidden=false
    screen.style.cursor='none'
    if(race.opt.intro&&race.rivals.length){
      state='intro';intro=.001;showText('');hud.classList.add('cinema');$('#intro').hidden=false
      $('#intro').innerHTML='<small>'+race.course.time+'   /   '+race.mode.title+'   /   '+race.grid.length+' на старте</small><b>'+race.course.title+'</b><span>×   /   Enter     Пропустить</span>'
    }else beginCount()
    last=performance.now()
    if(document.hidden||unfocused)pause()
    if(two&&!assigned())connected(false,data.pair.find(p=>!controls.available(p.device)).device)
  }catch(e){error(e)}
}
function frame(now){
 const dt=clamp((now-last)/1000,0,.2)
 last=now;controls.poll()
 const input=controls.read()
 if(state==='duo')room.tick()
 if(!home.hidden&&state!=='loading'){
   menuTime+=dt
   view.menu(data,menuTime,dt,input.spin)
 }
 if(state==='film'){
   paintFilm(dt)
   const subject=film.world.grid[film.driver]
   audio.run({...film.world,p:subject,players:[subject]},film.playing)
 }else if(playing()){
   const inputs=two?data.pair.map(p=>controls.read(p.device)):[input]
   clock+=dt
   if(state==='intro'){
     intro+=dt/3.45
     if(intro>=1)beginCount()
   }else if(state==='countdown'){
     const was=Math.ceil(count/.96)
     count-=dt
     const left=Math.max(0,Math.ceil(count/.96))
     if(was!==left){
       audio.sound('count',left)
       if(left)showText(String(left))
       else{state='race';showText('СТАРТ',true);captions.say('Старт! Поехали!',0)}
     }
   }else{
     const gear=race.players.map(p=>p.gear),boost=race.players.map(p=>p.boost)
     race.update(dt,inputs,event)
     captions.tick(race)
     for(const [i,p] of race.players.entries()){
       if(!boost[i]&&p.boost)audio.sound('boost',0,i)
       if(clock>=lastPulseBy[i]&&!p.finished&&!p.out){
         if(p.gear!==gear[i])pulse(.14,.41,62,i)
         else if(p.landing>.43)pulse(.57,.33,153,i)
         else if(p.boost||p.superBoost||p.turbo||p.driftBoost)pulse(.31,.18,112,i)
         else if(p.drift>.16||p.wheelspin>.1)pulse(.16,.31,89,i)
         else if((p.gripUse>.94||Math.abs(p.rearSlip)>.14)&&Math.abs(p.v)>9)pulse(.065,.14,60,i)
         else if((p.surface!=='asphalt'||Math.abs(p.bounceRate)>.33)&&Math.abs(p.v)>5)pulse(.14,.21,78,i)
       }
     }
     if(race.time>.86)showText('')
   }
   const looks=inputs.map((v,i)=>!intro&&(race.seats[i].opt.manual?v.look:v.rear))
   const rear=two?looks:looks[0]
   view.render(race,dt,clock,rear,intro)
   instruments.draw(race,dt,state==='race')
   view.labels(race,tags,rear)
   if(race.finished)finish()
   audio.run(race,state==='race')
 }else audio.run(null,false)
 requestAnimationFrame(frame)
}

function command(key,device='keyboard',control=null){
  if(state==='loading'||unfocused||document.hidden)return
  if(key==='sound'){
    data.sound=!data.sound;audio.enable(data.sound);audio.sound('select');soundIcon();save();return
  }
  if(key==='screen'){
    if(desktop)desktop.postMessage('screen')
    else if(document.fullscreenElement)document.exitFullscreen().catch(()=>{})
    else document.documentElement.requestFullscreen?.().catch(()=>{})
    return
  }
if(state==='film'){filmCommand(key);return}
  if(playing()){
    if(key==='back'||key==='pause'){pause();return}
    const i=two?data.pair.findIndex(p=>p.device===device):0
    if(i<0)return
    const seat=race.seats[i],prefs=two?data.pair[i]:data,p=seat.p
    if(state==='intro'&&(key==='yes'||key==='space')){beginCount();return}
    if(key==='choose'&&state==='race'&&race.recover(i)){
      view.reset(i);instruments.say('Снова на трассе',1,3,i)
    }
    if(key==='mirror'||key==='settings'){prefs.mirror=view.toggleMirror(i);save()}
    if(state==='race'&&(key==='dUp'||key==='use'))race.activate(p)
    if(state==='race'&&(key==='dDown'||key==='cycle'))race.cycle(i)
    if(key==='camera'||key==='info'||(key==='next'&&!seat.opt.manual)){prefs.camera=view.cycle(i);save()}
    if(seat.opt.manual&&(key==='next'||key==='prev')&&!p.reverse&&!p.out&&!p.finished){
      const gear=clamp(p.gear+(key==='next'?1:-1),1,seat.driver.gears.length-1)
      if(Math.abs(p.v)*3.6<seat.driver.gears[gear]*1.09&&gear!==p.gear){p.gear=gear;p.shift=.13;pulse(.17,.34,65,i)}
    }
    return
  }
  if(key==='dUp'||key==='dDown')return
  if(state==='duo'){if(!['KeyW','KeyS','KeyA','KeyD','axis'].includes(control))room.command(key,device);return}
  if(key==='circle')key='back'
  if(key==='space')key='yes'
  const dir=key==='left'||key==='up'||key==='prev'?-1:key==='right'||key==='down'||key==='next'?1:0
  audio.sound('select')
  if(state==='tour'){
    if(key==='home'||key==='back')menu()
    else if(key==='switchTour'||key==='tab'||key==='info'){duoTour=!duoTour;tour()}
    else if(key==='choose'||key==='showcase')showcase()
    else if(!duoTour&&['mirror','settings','prev','next'].includes(key)){
      const opt=entry(data,false,tourIndex),r=awards(book(data,false))
      if(key==='prev'||key==='next')data.tourCar=loop(opt.car+dir,r.garage)
      else data.tourPaint=loop(opt.paint+1,r.paints)
      save();tour(tourIndex)
    }
    else if(key==='yes'||key==='runTour')launchEvent()
    else if(dir)tour(loop(tourIndex+dir*(key==='up'||key==='down'?4:1),events.length))
    return
  }
  if(state==='home'){
    const option=actionsHome[focus]
    if(key==='yes'&&!['paint','mode','car','difficulty','steering','track'].includes(option))key=option
    if(key==='duo'||key==='tab')openLobby()
    else if(key==='career'){duoTour=false;tour()}
    else if(key==='custom')localTrack()
    else if(key==='start'||key==='pause'||key==='yes'){two=false;eventId=-1;start()}
    else if(key==='info')help()
    else if(key==='records')status()
    else if(key==='settings')settings()
    else if(key==='choose')pick()
    else if(key==='routes')tracks()
    else if(key==='sound'||key==='screen')command(key,device)
    else if(key==='up'||key==='down'){focus=loop(focus+dir,actionsHome.length);highlight()}
    else if(key==='next'||key==='prev')change('car',dir)
    else if(dir&&['duo','career','custom'].includes(option)){focus=loop(focus+dir,actionsHome.length);highlight()}
    else if(dir)change(option==='start'?'car':option,dir)
    else if(key==='back'&&focus!==0){focus=0;highlight()}
    else if(desktop&&(key==='back'||key==='quit'))dialog('quit','Выйти из игры?',[['home','Остаться'],['exit','Выйти']])
    return
  }

  if(key==='back'||key==='home'){
    if(state==='paused'&&key==='back')resume(device)
    else menu()
    return
  }
  if(state==='settings'){
    if(key==='yes'||key==='settings'||key==='pause')menu()
    else if(key==='up'||key==='down'||key==='prev'||key==='next'){
      selection=loop(selection+dir*(key==='prev'||key==='next'?options.length/2:1),options.length);refreshSettings()
    }else if(dir){
      changeOption(data,options[selection],dir);if(options[selection][0]==='sound')audio.enable(data.sound);save();refreshSettings()
    }
    return
  }
  if(state==='choose'||state==='routes'){
    if(key==='yes'||key==='confirm'){
      if(state==='choose')chooseDriver(data,roster[selection])
      else data.track=selection
      save();menu()
    }else if(dir){
      const n=state==='choose'?columns:4
      selection=loop(selection+dir*((key==='down'||key==='up')?n:1),state==='choose'?roster.length:routes.length)
      highlight()
    }
    return
  }
  if(dir){focus=loop(focus+dir,actions.length);highlight();return}
  if(key==='pause'&&state==='paused'){resume(device);return}
  if(key==='yes')key=actions[focus]?.[0]
  if(key==='home'||key==='back')menu()
  if(state==='records'&&['archive','archive5','records'].includes(key))status(key==='archive'?4:key==='archive5'?5:0)
  if(key==='replay'||key==='best')selectReplay(key==='best')
  if(key==='toTour'){duoTour=two||duoTour;tour()}
  if(key==='import'&&state==='road')loadTrack()
  if(key?.startsWith('retire')&&state==='paused'){
    const i=Number(key.at(-1))
    if((!disconnect||data.pair[i].device===disconnect)&&race.retire(i)){
      if(race.finished)finish()
      else {if(data.pair[i].device===disconnect)disconnect='';resume(device);if(state==='paused')pause()}
    }
    return
  }
  if(key==='resume')resume(device)
  if(key==='powers')explainPowers()
  if(key==='info')help()
  if(key==='again'||key==='retry'){if(!disconnect||assigned()){disconnect='';start()}}
  if(key==='advance'){data.track=loop(data.track+1,routes.length);start()}
  if(key==='exit'&&state==='quit')desktop?.postMessage('exit')
}
document.addEventListener('click',e=>{
  const b=e.target.closest('button')
  if(!b)return
  b.blur()
  if(b.dataset.lobby){room?.click(b);return}
  if(b.dataset.stage!==undefined){const id=+b.dataset.stage;if(id===tourIndex)launchEvent();else tour(id);return}
  const tile=b.closest('[data-tile]')
  if(tile){
    selection=Number(tile.dataset.tile)
    if(b.dataset.inc)command(Number(b.dataset.inc)<0?'left':'right')
    else command('confirm')
  }else if(b.dataset.act)command(b.dataset.act)
  else if(state==='home'){
    focus=0
    if(b.dataset.color!==undefined){data.paint=Number(b.dataset.color);favorite();updateMenu();save()}
    else if(b.dataset.dir)change(b.closest('.picker').dataset.option,Number(b.dataset.dir))
    audio.sound('select')
  }
})
let drag=null
home.addEventListener('pointerdown',e=>{
  if(!e.target.closest('button,#setup')){drag=e.clientX;home.setPointerCapture(e.pointerId)}
})
home.addEventListener('pointermove',e=>{
  if(drag!=null){view.garage.target+=(e.clientX-drag)*.009;drag=e.clientX}
})
home.addEventListener('lostpointercapture',()=>drag=null)
function suspend(){
  controls.clear(true)
  if(playing())pause()
  if(state==='film')film.playing=false
}
document.addEventListener('visibilitychange',()=>{if(document.hidden)suspend()})
window.addEventListener('blur',()=>{unfocused=true;suspend()})
window.addEventListener('focus',()=>{unfocused=false;controls.clear(true)})
window.addEventListener('resize',()=>{
  if(view){
    view.resize()
    if(state==='film')paintFilm(0);else if(race&&home.hidden&&state!=='loading')view.render(race,0,clock)
  }
})
window.addEventListener('pointermove',()=>{screen.style.cursor='auto'})
window.turboTelemetry=()=>({state,grid:race?.grid.length,ai:race?.rivals.length,time:race?.time,finish:race?.finished,
  pilots:race?.seats.map(({p,opt})=>({id:p.driver,s:p.s,u:p.u,steer:p.steer,gas:p.throttle,brake:p.braking,boost:p.boost,nitro:p.nitro,
   speed:p.v,bag:p.bag.slice(),used:p.used,rank:p.rank,finished:p.finished,out:p.out,device:opt.device,mirror:opt.mirror,gear:p.gear})),
  cam:view?.views?.map(v=>v.camMode)})
window.turboMetrics=()=>view?.metrics
window.turboVoice=()=>captions.voice?.lang||'subtitles'
connected(false)
async function boot(){try{
  await loadModels(window.GARAGE_PACKS)
  view=new View($('#world'),window.ROAD_MAPS)
  menu()
  requestAnimationFrame(frame)
}catch(e){error(e)}
}
boot()



