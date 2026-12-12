import {drivers,edition} from './drivers.js'
import {cars} from './config.js'

// Six independent themes, with one accessible completion objective and
// two sporting objectives per event. Quick races ignore career locks.
export const chapters=['Первая искра','В потоке','Горная дуга','После заката','Игра на грани','Гран-при']
const goals=[
 ['Сделай 3 обгона',s=>s.familyPasses>=3],
 ['Не больше 5 контактов',s=>s.hits<=5],
 ['Набери 120 очков заноса',s=>s.driftScore>=120],
 ['Разгонись до 160 км/ч',s=>s.topSpeed>=160],
 ['Примени предмет',s=>s.p.used>0],
 ['Финишируй в десятке',s=>s.place<=10],
 ['Сохрани половину кузова',s=>s.p.damage<.5],
 ['Два обгона на дистанции',s=>s.familyPasses>=2],
]
export const events=[
 ['Зелёный свет',0,4,0,3],['Держи дугу',1,5,1,1],['Ветер в спину',3,0,2,7],['Ответный ход',0,6,7,4],
 ['До маяка',6,0,4,0,1],['Город не спит',2,5,9,6,1,2],['На волне',4,6,11,4,1],['Чистый проход',5,4,10,1,1],
 ['Белый перевал',7,5,6,5,0,3],['Шлейф дыма',1,6,5,2],['Шпильки',10,4,13,6],['Поздний тормоз',5,5,14,0,0,1,2],
 ['Огни залива',8,6,3,4,0,2],['Дальний свет',2,0,8,7,1,2],['Два моста',9,5,12,3,1],['Вне видимости',8,4,2,5,1,2,2],
 ['Полный привод',7,6,6,6,1,3],['Зацеп',4,5,5,2,0,2],['Искусство атаки',6,6,11,0,2],['Точная линия',10,5,10,1,0,1,2],
 ['Сквозь лес',5,4,1,3,1,1,2],['Фотофиниш',9,5,12,5,1,1,2],['Ночная смена',8,6,7,4,2,2,2],['Последний рывок',0,4,14,0,0,0,2]
].map(([title,track,mode,rival,goal,traffic=0,weather=0,laps=1],id)=>({
 id,title,rival,goal,objective:goals[goal][0],chapter:Math.floor(id/4),
 rules:{track,mode,traffic,weather,laps,count:15,bonuses:mode===6,day:id>=12&&id<16?3:0}
}))
export const points=[25,20,16,13,11,10,9,8,7,6,5,4,3,2,1]
export const teamNames=['Молния','Комета','Север','Пламя','Океан']
export const duoNames={versus:'Друг против друга',coop:edition.coop,teams:edition.team}
export const medals=['Финиш','Бронза','Серебро','Золото']
export const stickers=['Крылья','Шахматный флаг','Пик','Луна','Искры','Корона']
export const duoModes=[4,5,0,6,10,7]
export function makeTeams(a,b,together){
 const list=drivers.map((_,i)=>i).filter(i=>i!==a&&i!==b)
 list.unshift(a);list.splice(together?1:3,0,b)
 const map=[]
 list.forEach((v,i)=>map[v]=Math.floor(i/3))
 return map
}
export function rankTeams(lines,teams){
 const groups=teamNames.map((name,i)=>({name,i,points:0,wins:0,best:16,members:[]}))
 for(const line of lines){
   const t=groups[teams[line.driver]]
   t.members.push(line.driver);t.points+=line.points;t.wins+=line.wins;t.best=Math.min(t.best,line.last)
 }
 return groups.sort((a,b)=>b.points-a.points||b.wins-a.wins||a.best-b.best||a.i-b.i)
}
export const pairTarget=14
export function classify(race){
 const lines=race.order.map(v=>({driver:v.driver,points:v.out?0:points[v.rank-1],wins:Number(!v.out&&v.rank===1),last:v.rank}))
 const sum=lines.filter(x=>race.players.some(p=>p.driver===x.driver)).reduce((n,x)=>n+x.points,0)
 const teams=race.opt.duo==='teams'?rankTeams(lines,race.opt.teams):null
 return {lines,teams,sum,success:race.players.every(p=>p.finished)&&sum>=pairTarget}
}
export const division=two=>two?'pair':'solo'
export const book=(data,two)=>data.tour[division(two)]
export function awards(log){
 const scores=events.map(e=>log[e.id]||0),done=scores.filter(Boolean).length
 const stickers=chapters.map((_,i)=>scores.slice(i*4,i*4+4).every(Boolean))
 return {scores,done,stickers,stars:scores.reduce((a,b)=>a+b,0),garage:Math.min(cars.length,7+Math.ceil(done*13/24)),paints:Math.min(15,9+stickers.filter(Boolean).length)}
}
export function focusRival(ev,ids){
 for(let n=0;n<drivers.length;n++){
   const id=(ev.rival+n)%drivers.length
   if(!ids.includes(id))return id
 }
}
export function award(log,race,index){
 const ev=events[index],old=log[index]||0
 if(!ev||race.players.some(p=>!p.finished))return {level:0,earned:0}
 const rival=race.grid.find(p=>p.driver===focusRival(ev,race.players.map(p=>p.driver)))
 const bonus=race.seats.some(s=>goals[ev.goal][1](s))
 const win=race.seats.some(s=>s.p.rank<rival.rank)
 const level=1+Number(bonus)+Number(win)
 log[index]=Math.max(old,level)
 return {level,earned:log[index]-old,bonus,win,rival:rival.driver}
}
