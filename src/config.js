import {additions} from './catalog6.js'
export const cars=[
  {asset:'bmw',power:404000,split:0,cg:.512,name:'BMW M4',series:'Widebody',type:'Купе',drive:'Задний',color:0x0876ee,mass:1730,wb:2.86,front:.52,accel:9.6,grip:1.04,drift:.95,max:287,length:4.87,height:1.393,width:1.895,gears:[0,65,112,161,205,252,297],torque:1.06,tag:'M4'},
  {asset:'audi',power:471000,split:.415,cg:.568,name:'Audi RS 6',series:'Avant',type:'Универсал',drive:'Полный',color:0xb91521,mass:2075,wb:2.93,front:.557,accel:10.18,grip:1.14,drift:.74,max:273,length:4.99,height:1.464,width:1.957,gears:[0,68,114,156,198,238,282],torque:.95,tag:'RS 6'},
  {asset:'amg',power:459000,split:0,cg:.481,name:'Mercedes-AMG',series:'GT',type:'Гран-туризмо',drive:'Задний',color:0xffae0a,mass:1610,wb:2.63,front:.475,accel:9.4,grip:1.08,drift:1.07,max:307,length:4.57,height:1.282,width:1.963,gears:[0,70,119,165,216,265,321],torque:1.12,tag:'AMG'}
]
export const paints=[0x0876ee,0xb91521,0xffae0a,0xe9effb,0x151820,0x38dc85,0x8c38ed,0xff3477,0x6c8291]
export const clamp=(n,lo,hi)=>Math.max(lo,Math.min(n,hi))
export const mix=(a,b,t)=>a+(b-a)*t
export const ease=(a,b,k,dt)=>mix(a,b,1-Math.exp(-dt*k))
export const lane=3.85, edge=11.97, rail=13.36
export const laneX=i=>lane*(i+.5)+.2
export function random(seed){
  return ()=>{seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
}


export {routes,Course} from './course.js'

cars.push(
  {asset:'hatch',name:'Искра',series:'Турбо 2.0',type:'Хетчбэк',drive:'Передний',color:0x28dcb3,mass:1290,wb:2.55,front:.605,cg:.53,split:1,power:282000,accel:10.4,grip:1.13,drift:.79,max:253,length:4.12,height:1.47,width:1.78,gears:[0,59,101,140,183,224,261],torque:.92,tag:'Искра'},
  {asset:'sport',name:'Стрела',series:'Клуб GT',type:'Купе',drive:'Задний',color:0xfd46ac,mass:1440,wb:2.57,front:.43,cg:.454,split:0,power:428000,accel:10.3,grip:1.075,drift:1.14,max:296,length:4.41,height:1.28,width:1.91,gears:[0,67,113,158,214,258,305],torque:1.1,tag:'Стрела'},
  {asset:'offroad',name:'Тайга',series:'Ралли 4×4',type:'Внедорожник',drive:'Полный',color:0xfa622d,mass:2160,wb:2.61,front:.526,cg:.711,split:.48,power:430000,accel:9.55,grip:1.0,drift:.86,max:243,length:4.31,height:1.82,width:1.96,gears:[0,57,99,136,172,212,252],torque:1.18,tag:'Тайга'}
)
cars.push({asset:'gtr',name:'Nissan GT-R',series:'R35',type:'Купе',drive:'Полный',color:0xd9dae2,mass:1760,wb:2.78,front:.54,cg:.493,split:.32,power:442000,accel:10.72,grip:1.10,drift:.865,max:303,length:4.75,height:1.37,width:1.895,gears:[0,64,111,161,210,257,312],torque:1.04,tag:'GT-R'})
cars.push(...additions)
paints.push(0x02d0cd,0xfa531d,0xc0e924,0xb55af9,0x2d3893,0xe4c082)
export const preferredPaint=id=>[0,1,2,9,7,10,3,13,5,10,9,11,1,6,3,2,9,8,0,10][id]??0
export const modes=[
 {title:'Спринт',task:'С места до финиша за один заезд',grid:true,sprint:true},
 {title:'В потоке',duration:90,unit:'обгонов',sprint:true},
 {title:'Дрифт',duration:75,unit:'очков'},
 {title:'Тренировка',task:'Свободная дорога и личный рекорд',sprint:true,empty:true},
 {title:'Вся семья',task:'Обгони родных и финишируй первым',grid:true,family:true},
 {title:'Кольцо',task:'Выбери размер пелотона и число кругов',grid:true},
 {title:'С бонусами',task:'Собирай три бонуса и применяй их по ходу гонки',grid:true,items:true},
 {title:'На выбывание',task:'Каждые 12 секунд выбывает последний',grid:true,knockout:true},
 {title:'На время',task:'Чистая трасса • Побей личный рекорд',empty:true},
 {title:'Свободная езда',task:'Без финиша и таймера • Выход через паузу',free:true},
 {title:'Чемпионат',task:'Четыре этапа • Победителя определяют очки',grid:true,cup:true}
]
export const difficulty=[
 {title:'Новичок',pass:9,drift:1900,pace:47,corner:.84},
 {title:'Пилот',pass:18,drift:4000,pace:56,corner:.944},
 {title:'Эксперт',pass:32,drift:7500,pace:71,corner:1.05}
]
export const controls=['Детский','Аркада','Спорт','Эксперт','Без помощи']
export const profiles=[
 {assist:3,autoGas:true,abs:true,tcs:true,esc:true,manual:false,difficulty:0,damage:0},
 {assist:2,autoGas:false,abs:true,tcs:true,esc:true,manual:false,difficulty:1,damage:1},
 {assist:1,autoGas:false,abs:true,tcs:false,esc:true,manual:false,difficulty:1,damage:1},
 {assist:0,autoGas:false,abs:true,tcs:false,esc:false,manual:false,difficulty:2,damage:2},
 {assist:0,autoGas:false,abs:false,tcs:false,esc:false,manual:true,difficulty:2,damage:2}
]
export const defaults={player:0,car:1,paint:0,track:0,mode:4,rotation:0,steering:0,...profiles[0],
  traffic:0,count:15,bonuses:false,laps:2,weather:0,day:0,quality:1,shake:1,driftReward:1,mirror:true,intro:true,sound:true,music:true,vibration:true}
export const abilities=['Разгон','Щит','Ремонт','Волна','Броня','Зацеп','Супернитро']
export const hues=['#32edff','#349aff','#42ffa1','#ff7047','#b997ff','#ffdb44','#ff43b6']
export const symbols=[
  'M54 129L100 87L146 129 M54 92L100 50L146 92',
  'M100 48L145 64L140 107Q136 133 100 151Q64 133 60 107L55 64ZM79 96L95 112L123 83',
  'M100 57V143M57 100H143',
  'M92 96H108V112H92ZM71 65Q39 104 71 141M129 65Q161 104 129 141M46 80Q34 104 46 128M154 80Q166 104 154 128',
  'M100 100C17 8 17 192 100 100C183 8 183 192 100 100Z',
  'M66 51V72L86 88V52M66 95V116L86 132V96M134 51V72L114 88V52M134 95V116L114 132V96',
  'M113 38L58 106H94L83 162L145 88H105Z'
]
export function challenge(index,diff=1){
  const m=modes[index],d=difficulty[diff]
  if(!m.duration)return m
  const target=index===1?d.pass:d.drift
  return {...m,target,task:index===1?'Обгони '+target+' машин за 90 с':'Собери '+target+' очков за 75 с'}
}
export function normalize(settings={}){
  const opt={...defaults,...profiles[settings.steering??0],...settings}
  const mode=modes[opt.mode]
  opt.loop=!mode.sprint
  if(!mode.grid)opt.count=1
  else if(mode.family)opt.count=15
  opt.bonuses=!!(mode.items||opt.bonuses&&!mode.empty)
  // A classic, item-free race stays free of automatic boosts by default.
  opt.driftTurbo=opt.driftReward===2||opt.driftReward===1&&(opt.bonuses||opt.mode===2)
  if(mode.empty)opt.traffic=0
  if(opt.mode===1&&!opt.traffic)opt.traffic=2
  if(mode.sprint)opt.laps=1
  return opt
}



