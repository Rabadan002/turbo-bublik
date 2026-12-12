export const edition={public:true,coop:'Один экипаж',team:'Клубные команды',series:'Кубок лиги',records:'Рекорды лиги'}
const names=['Искра','Орбита','Полярис','Фантом','Вольт','Комета','Лазурь','Норд','Фотон','Тайфун','Вега','Вихрь','Бархан','Спектр','Зенит']
const forms=['Искру','Орбиту','Поляриса','Фантома','Вольта','Комету','Лазурь','Норда','Фотона','Тайфуна','Вегу','Вихря','Бархана','Спектра','Зенита']
const colors=['#ff485a','#4177ff','#d697fa','#6678de','#ff9141','#af56f9','#18c4bf','#218fed','#ffd733','#f75136','#5cce77','#ff7938','#f4be69','#f85099','#13a8ce']
const traits=['Рывок со старта','Мастер виражей','Ищет окно','Спортсмен','Уход в отрыв','Мастер заноса','Чистая линия','Тактик','Внешний радиус','Преследователь','Точный расчёт','Смелый обгон','Финишный рывок','Внутренний радиус','Позднее торможение']
const strategy=['launch','exit','pass','chase','launch','exit','finish','pass','chase','chase','pass','launch','finish','exit','chase']
export const drivers=names.map((name,i)=>{
  const risk=[70,48,42,82,73,88,27,64,43,76,45,95,52,54,94][i]/100
  return {name,object:forms[i],style:traits[i],number:String(21+i*4),color:colors[i],aggression:.18+.78*risk,
   caution:1-.74*risk,corner:.74+((i*17)%27)/100,risk,error:.15+.38*risk,drift:i===5?.99:.34+.58*risk,
   overtake:.68+((i*11)%32)/100,nitro:strategy[i],reaction:.34-.18*risk,car:[1,8,7,9,10,2,3,0,5,4,12,16,19,15,6][i],
   paint:[1,4,12,13,10,6,9,0,2,7,5,8,14,3,11][i],female:[0,1,5,6,10].includes(i)}
})
export const roster=drivers.map((_,i)=>i),columns=5
export function rivals(player,rotation=0,count=15){
  const pool=roster.filter(i=>i!==player)
  return [player,...Array.from({length:Math.min(count-1,14)},(_,i)=>pool[(i*5+rotation*3)%14])]
}
export const historyData=()=>null
