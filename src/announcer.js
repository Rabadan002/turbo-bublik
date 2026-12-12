// Only built-in, explicitly local Russian voices. Never send text, profile
// data or driver names to a network speech service.
export class Announcer{
 constructor(el){
   this.el=el;this.api=window.speechSynthesis
   const refresh=()=>{this.voice=this.api?.getVoices().find(v=>v.localService&&/^ru([-_]|$)/i.test(v.lang))}
   refresh();this.api?.addEventListener('voiceschanged',refresh)
 }
 stop(){if(this.speaking)this.api?.cancel();this.el.hidden=true;this.speaking=false}
 begin(settings){this.stop();this.next=0;this.words=new Map();this.settings=settings;this.final=false}
 say(label,t,urgent=false){
   if(!this.settings?.commentary||(!urgent&&t<this.next)||t-(this.words.get(label)??-99)<19)return
   this.words.set(label,t);this.next=t+6.6;this.hide=t+2.55
   this.el.textContent=label;this.el.hidden=false
   if(this.settings.sound&&this.voice&&!window.__quietTest){
     const u=new SpeechSynthesisUtterance(label)
     u.voice=this.voice;u.lang=this.voice.lang;u.rate=1.09;u.volume=.71
     this.api.cancel();this.api.speak(u);this.speaking=true
   }
 }
 event(r,name,v,i){
   if(name==='overtake'&&v.gap<5&&r.time>5)this.say(v.delta>0?'Красивый обгон!':'Соперник прошёл вперёд!',r.time)
   if(name==='clean')this.say('Чистый выход из заноса!',r.time)
   if(name==='arrive'&&r.players[i]?.finished)this.say('Есть финиш!',r.time,true)
 }
 tick(r){
   if(r.time>=this.hide)this.el.hidden=true
   if(!this.final&&r.opt.laps>1&&r.players.some(p=>p.lap===r.opt.laps)){this.final=true;this.say('Последний круг!',r.time,true)}
   if(r.time>10&&r.seats.some(s=>s.draft>.7))this.say('Соперник рядом. Время атаковать!',r.time)
 }
}
