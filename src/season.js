import {cars,routes,defaults,profiles,modes,paints,normalize} from './config.js'
import {roster,drivers,edition,historyData} from './drivers.js'
import {classify,rankTeams,makeTeams,events,book,award,awards} from './tour.js'
export const storage=edition.public?'turboBublik.open.v6':'turboBublik.v6'
export const archive=(version=4)=>historyData(version)
function readSave(key){
 try{const x=JSON.parse(localStorage.getItem(key));return obj(x)?x:null}catch{return null}
}
const obj=x=>x&&typeof x==='object'&&!Array.isArray(x)
export const format=t=>Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0')+'.'+String(Math.floor(t*100%100)).padStart(2,'0')
const pilot=(player,steering,device)=>({player,device,steering,...profiles[steering],car:drivers[player].car,paint:drivers[player].paint,mirror:true,camera:0,shake:steering?1:0,fov:51,driftReward:1,vibration:true})
const base=()=>({...defaults,tourCar:-1,tourPaint:-1,effects:true,reflections:true,camera:0,fov:51,records:{},stats:{},favorites:{},cups:{},tour:{solo:{},pair:{}},trophies:{},
 pair:[pilot(7,2,'keyboard'),pilot(0,0,'gamepad')],duo:'versus',together:true,split:'horizontal',swapViews:false,commentary:true,
 devices:{keyPower:100,gamepad:{dead:12,curve:1,gasEnd:100,brakeEnd:100,rest:2},pad2:{dead:12,curve:1,gasEnd:100,brakeEnd:100,rest:2}}})
const validCar=o=>Number.isInteger(o?.car)&&!!cars[o.car]&&Number.isInteger(o.paint)&&paints[o.paint]!=null
const validPerson=o=>validCar(o)&&roster.includes(o.player)&&profiles[o.steering]&&[0,1,2].includes(o.difficulty)
const bounds=(v,a,b)=>Number.isInteger(v)&&v>=a&&v<=b
const cupBounds={count:[2,15],laps:[1,9],difficulty:[0,2],rotation:[0,13],driftReward:[0,2]}
const cupRules=o=>Object.fromEntries(Object.entries(o).filter(([k])=>k==='bonuses'||Object.hasOwn(cupBounds,k)))
const validCup=c=>obj(c)&&obj(c.table)&&obj(c.rules)&&Number.isInteger(c.round)&&c.round>=0&&c.round<4&&Array.isArray(c.tracks)&&c.tracks.length===4&&c.tracks.every(t=>bounds(t,0,10))&&
 Object.entries(c.table).every(([k,v])=>String(+k)===k&&bounds(+k,0,14)&&obj(v)&&bounds(v.points,0,100)&&bounds(v.wins,0,4)&&bounds(v.last,1,15))&&
 Object.entries(c.rules).every(([k,v])=>k==='bonuses'?typeof v==='boolean':Object.hasOwn(cupBounds,k)&&bounds(v,...cupBounds[k]))
function healthy(o,lenient=false){
 if(!obj(o))return false
 const raw={...defaults,...o}
 return (lenient||o.cups===undefined||obj(o.cups)&&Object.values(o.cups).every(validCup))&&validPerson(raw)&&Number.isInteger(raw.track)&&raw.track>=0&&raw.track<11&&Number.isInteger(raw.mode)&&!!modes[raw.mode]&&Number.isInteger(raw.steering)
}
function safeDevices(c,defaults){
 const out=structuredClone(defaults)
 if([55,70,85,100].includes(c?.keyPower))out.keyPower=c.keyPower
 for(const id of ['gamepad','pad2'])for(const [k,allowed] of Object.entries({dead:[0,4,8,12,16,20,25],curve:[0,1,2,3],rest:[0,2,5,10,15],gasEnd:[60,70,80,90,100],brakeEnd:[60,70,80,90,100]})){
   if(allowed.includes(c?.[id]?.[k]))out[id][k]=c[id][k]
 }
 return out
}
function safeSeat(p,initial){
 const out={...initial}
 for(const k of Object.keys(out)){
   if(typeof out[k]===typeof p[k])out[k]=p[k]
 }
 for(const [k,max] of Object.entries({assist:3,camera:3,shake:2,damage:2,driftReward:2,steering:4})){
   if(!Number.isInteger(out[k])||out[k]<0||out[k]>max)out[k]=initial[k]
 }
 if(!Number.isInteger(out.fov)||out.fov<39||out.fov>69||out.fov%3!==0)out.fov=51
 return out
}
export function preferences(){
 const initial=base()
 const copies=[readSave(storage),readSave(storage+'.safe')]
 const raw=copies.find(x=>healthy(x))||copies.find(x=>healthy(x,true))||[5,4,3,2].map(archive).find(x=>healthy(x,true))||{}
 try{
   const data=base()
   if(!Object.keys(raw).length)chooseDriver(data,data.player)
   if(profiles[raw.steering])Object.assign(data,profiles[raw.steering])
   for(const k of Object.keys(data)){
     if(raw[k]!=null&&typeof raw[k]===typeof data[k]&&(typeof data[k]!=='object'||obj(raw[k])))data[k]=raw[k]
   }
   if(!validPerson(data)||!Number.isInteger(data.track)||!routes[data.track]||!Number.isInteger(data.mode)||!modes[data.mode])throw Error('profile')
   if(!['versus','coop','teams'].includes(data.duo))data.duo='versus'
   for(const key of ['day','weather','quality','laps','count','traffic','rotation','assist','shake','driftReward','camera']){
     const max={day:3,weather:3,quality:2,laps:9,count:15,traffic:3,rotation:13,assist:3,shake:2,driftReward:2,camera:3}[key]
     if(!Number.isInteger(data[key])||data[key]>(max)||data[key]<(key==='laps'?1:key==='count'?2:0))data[key]=initial[key]
   }
   for(const [k,v] of Object.entries(data.favorites))if(!validCar(v))delete data.favorites[k]
   for(const [k,v] of Object.entries(data.cups))if(!validCup(v))delete data.cups[k]
   for(const [k,v] of Object.entries(data.stats))if(!obj(v)||!obj(v.tracks))delete data.stats[k]
   if(!obj(data.tour.solo)||!obj(data.tour.pair))data.tour=initial.tour
   data.devices=safeDevices(data.devices,initial.devices)
   for(const log of [data.tour.solo,data.tour.pair])for(const [k,v] of Object.entries(log)){
     if(!events[k]||!Number.isInteger(v)||v<0||v>3)delete log[k]
   }
   if(!['horizontal','vertical'].includes(data.split))data.split='horizontal'
   if(!Number.isInteger(data.fov)||data.fov<39||data.fov>69)data.fov=51
   if(![0,1,2].includes(data.damage))data.damage=0
   if(Array.isArray(raw.pair)&&raw.pair.length===2&&raw.pair.every(validPerson)&&raw.pair[0].player!==raw.pair[1].player&&
      ['keyboard/gamepad','gamepad/keyboard','gamepad/pad2','pad2/gamepad'].includes(raw.pair.map(x=>x.device).join('/'))){
     data.pair=raw.pair.map((p,i)=>safeSeat(p,initial.pair[i]))
   }
   if(Array.isArray(raw.careerPair)&&raw.careerPair.length===2&&raw.careerPair.every(validPerson)&&raw.careerPair[0].player!==raw.careerPair[1].player&&
      ['keyboard/gamepad','gamepad/keyboard','gamepad/pad2','pad2/gamepad'].includes(raw.careerPair.map(x=>x.device).join('/'))){
     data.careerPair=raw.careerPair.map((p,i)=>safeSeat(p,initial.pair[i]))
   }
   return data
 }catch{return initial}
}
export function persist(data){
 const plain=JSON.stringify({...data,track:data.track<11?data.track:0})
 const old=readSave(storage)
 if(healthy(old))localStorage.setItem(storage+'.safe',JSON.stringify(old))
 else if(!readSave(storage+'.safe'))localStorage.setItem(storage+'.safe',plain)
 localStorage.setItem(storage,plain)
}
export function chooseDriver(data,id){
 const favorite=data.favorites[id]||drivers[id]
 data.player=id;data.car=favorite.car;data.paint=favorite.paint
}
const cupKey=(d,two)=>two?['pair',d.pair[0].player,d.pair[1].player,d.duo,d.duo==='teams'&&d.together].join('.'):d.player
export function cupRound(data,two=false){
 const cup=data.cups?.[cupKey(data,two)]
 if(cup&&data.mode===10&&cup.round<4)return cup
}
export function entry(data,two=false,eventId=-1){
 const stage=events[eventId],cup=stage?null:cupRound(data,two)
 const opt={...data,...(cup?{...cupRules(cup.rules),track:cup.tracks[cup.round],memory:cup.memory}:stage?.rules)}
 opt.duo=two?data.duo:null
 if(two){
   opt.count=15;opt.players=data.pair.map(x=>({...x}))
   const [a,b]=opt.players
   if(data.duo==='teams')opt.teams=makeTeams(a.player,b.player,data.together)
   if(data.duo==='coop'){opt.teams=drivers.map((_,i)=>i+1);opt.teams[a.player]=opt.teams[b.player]=0}
 }
 if(stage){
   const reward=awards(book(data,two))
   if(!two){
     if(bounds(data.tourCar,0,reward.garage-1))opt.car=data.tourCar
     if(bounds(data.tourPaint,0,reward.paints-1))opt.paint=data.tourPaint
   }
   for(const p of opt.players||[opt]){
     if(p.car>=reward.garage)p.car=p.car%7
     if(p.paint>=reward.paints)p.paint=p.paint%9
   }
 }
 if(opt.track>=11&&(opt.mode===10||modes[opt.mode].sprint))opt.mode=4
 return normalize(opt)
}
export function cupResults(cup){
 return Object.entries(cup.table).map(([id,line])=>({driver:+id,...line})).sort((a,b)=>b.points-a.points||b.wins-a.wins||a.last-b.last||a.driver-b.driver)
}
function personal(data,seat,world){
 const opt=seat.opt,id=opt.player
 const key=[world.players.length,opt.duo||'solo',...['player','mode','track','car','steering','difficulty','laps','weather','day','count','traffic','damage','bonuses','assist','manual','esc','tcs','abs','autoGas','driftTurbo'].map(k=>opt[k])].join('-')
 const old=data.records[key],timed=!!seat.mode.duration
 const value=timed?seat.goal:seat.mode.knockout?seat.place:seat.time
 const valid=!seat.p.out&&opt.track<11
 const better=valid&&(old==null||(timed?value>old:value<old))
 if(better)data.records[key]=value
 const stats=data.stats[id]??={races:0,wins:0,passes:0,speed:0,drift:0,cups:0,tracks:{}}
 stats.races++;stats.wins+=Number(seat.won&&!!seat.mode.grid)
 stats.speed=Math.max(stats.speed,Math.round(seat.topSpeed));stats.passes+=seat.passes
 stats.drift=Math.max(stats.drift,Math.floor(seat.driftScore))
 if(valid&&seat.course.loop&&seat.p.lapTimes.length)stats.tracks[opt.track]=Math.min(stats.tracks[opt.track]??Infinity,...seat.p.lapTimes)
 const best=data.records[key]
 return {best:best==null?'—':timed?best:seat.mode.knockout?best+' место':format(best),newBest:better&&old!=null}
}
const receipts=new WeakMap()
export function record(data,race,index=-1){
 if(receipts.has(race))return receipts.get(race)
 if(!race.finished)throw Error('Unfinished race')
 const opt=race.opt,two=race.players.length===2,score=classify(race)
 const results=race.seats.map(s=>personal(data,s,race))
 const prize=events[index]?award(book(data,two),race,index):null
 let cup=null
 if(race.mode.cup){
   const key=cupKey(data,two)
   const rules={count:opt.count,laps:opt.laps,difficulty:opt.difficulty,bonuses:opt.bonuses,rotation:opt.rotation,driftReward:opt.driftReward}
   cup=cupRound(data,two)??{round:0,tracks:[0,3,5,2].map(n=>(opt.track+n)%11),rules,table:{}}
   for(const r of score.lines){
     const standing=cup.table[r.driver]??={points:0,wins:0}
     standing.points+=r.points;standing.wins+=r.wins;standing.last=r.last
   }
   cup.memory=race.memory;cup.round++
   cup.coopWins=(cup.coopWins||0)+Number(score.success)
   if(cup.round===4){
     const table=cupResults(cup)
     const winner=table[0].driver
     for(const p of race.players){
       const won=opt.duo==='teams'?opt.teams[p.driver]===rankTeams(table,opt.teams)[0].i:opt.duo==='coop'?cup.coopWins>=3:p.driver===winner
       if(won)data.stats[p.driver].cups++
     }
     data.trophies[key]={table,teams:opt.teams||null,coopWins:cup.coopWins}
     delete data.cups[key]
   }else data.cups[key]=cup
 }
 data.rotation=(data.rotation+1)%14
 const receipt={...results[0],cup,score,results,prize}
 receipts.set(race,receipt)
 return receipt
}

export const options=[
 ['commentary','Комментатор'],
 ['effects','Свечение фар'],
 ['reflections','Отражения'],
 ['sound','Звук игры'],
 ['count','Гонщики',Array.from({length:14},(_,i)=>i+2)],
 ['traffic','Дорожный поток',['Нет','Редкий','Обычный','Плотный']],
 ['laps','Круги',[1,2,3,4,5,6,7,8,9]],
 ['bonuses','Бонусы'],
 ['weather','Погода',['По трассе','Ясно','Дождь','Снег']],
 ['day','Время суток',['По трассе','День','Закат','Ночь']],
 ['damage','Урон',['Нет','Обычный','Сильный']],
 ['quality','Графика',['Быстро','Баланс','Максимум']],
 ['mirror','Зеркало'],
 ['shake','Тряска камеры',['Нет','Мягкая','Сильная']],
 ['assist','Помощь рулём',['Нет','Малая','Аркада','Детская']],
 ['autoGas','Автогаз'],
 ['manual','Коробка передач',['Автомат','Ручная']],
 ['abs','АБС'],
 ['tcs','Антипробуксовка'],
 ['esc','Стабилизация'],
 ['vibration','Вибрация'],
 ['music','Музыка'],
 ['intro','Облёт на старте'],
 ['driftReward','Турбо за дрифт',['Нет','Аркада','Всегда']]
]
export const isNumeric=key=>key==='count'||key==='laps'
export function optionText(data,[key,label,values]){
  if(!values)return data[key]?'Вкл':'Выкл'
  return isNumeric(key)?data[key]:values[Number(data[key])]
}
export function changeOption(data,[key,label,values],dir){
  if(typeof data[key]==='boolean')data[key]=!data[key]
  else{
    const i=isNumeric(key)?values.indexOf(data[key]):data[key]
    const next=(i+dir+values.length)%values.length
    data[key]=isNumeric(key)?values[next]:next
  }
}



