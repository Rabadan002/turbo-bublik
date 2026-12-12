import {chromium} from 'playwright-core'
import {pathToFileURL} from 'node:url'
import {mkdirSync} from 'node:fs'
import {storage} from '../../src/season.js'
export async function session({settings={},width=1440,file='temp/v6/verify.html',clock=true,pad=true,audio=false,seed={}}={}){
 const browser=await chromium.launch({channel:'msedge',headless:true,args:['--mute-audio','--autoplay-policy=no-user-gesture-required']})
 const page=await browser.newPage({viewport:{width,height:width*9/16}})
 const errors=[]
 page.on('pageerror',e=>{errors.push(e.message);console.error(e.message,e.stack?.slice(0,300))})
 page.on('console',m=>{if(m.type()==='error'){errors.push(m.text().slice(0,160));console.error(errors.at(-1))}})
 page.on('request',req=>{if(/^https?:/.test(req.url()))errors.push('External request '+req.url().slice(0,90))})
 await page.addInitScript(({settings,storage,seed,clock,pad,audio})=>{
   if(!sessionStorage.started){
     sessionStorage.started='yes'
     for(const [k,v] of Object.entries(seed))localStorage.setItem(k,typeof v==='string'?v:JSON.stringify(v))
     if(settings)localStorage.setItem(storage,JSON.stringify({intro:false,...settings}))
   }
   if(clock){
     let callbacks=[],t=performance.now()
     window.requestAnimationFrame=f=>callbacks.push(f)
     window.advance=ms=>{
       const q=callbacks;callbacks=[];t=ms?t+ms:performance.now()
       q.forEach(f=>f(t))
     }
   }
   if(!audio)window.AudioContext=undefined
   window.motors=[]
   window.mock={connected:pad,index:0,id:'Wireless controller',mapping:'standard',axes:[0,0,0,0],buttons:Array.from({length:17},()=>({pressed:false,value:0})),vibrationActuator:{playEffect:async(_,x)=>motors.push(x)}}
   Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>mock.connected?[...Array(mock.index).fill(null),mock]:[]})
 },{storage,settings,seed,clock,pad,audio})
 mkdirSync('temp/v6',{recursive:true});mkdirSync('qa/v6',{recursive:true})
 const then=performance.now()
 await page.goto(pathToFileURL(file).href)
 const ready=async()=>{
   await page.waitForFunction(()=>!document.querySelector('#home').hidden,null,{polling:50,timeout:22000})
   await page.evaluate(()=>document.fonts.ready)
   if(clock)await page.evaluate(()=>advance(0))
 }
 try{await ready()}catch(e){await page.screenshot({path:'temp/v6/error.jpg'});await browser.close();throw e}
 const load=performance.now()-then,key=k=>page.keyboard.press(k)
 const tick=(ms=1000/30)=>page.evaluate(ms=>{advance(ms);return window.probe?.()},ms)
 const press=async i=>{
   for(const v of [1,0]){
     await page.evaluate(([i,v])=>{mock.buttons[i]={pressed:!!v,value:v};window.advance?.(17)},[i,v])
     if(!clock)await page.waitForTimeout(140)
   }
 }
 const grid=async()=>{
   await page.waitForFunction(()=>{window.advance?.(0);return !document.querySelector('#hud').hidden&&document.querySelector('#modal').hidden},null,{polling:32,timeout:30000})
   return clock?tick(0):null
 }
 const go=async(two=false,reverse=false)=>{
   if(two){await key('j');if(reverse){await press(0);await key('Enter')}else{await key('Enter');await press(0)}}
   else await key('Enter')
   return grid()
 }
 const skip=async sec=>page.evaluate(sec=>{
   for(let i=0;i<Math.floor(sec*5+1e-8);i++)advance(200)
   if(sec*5%1>1e-6)advance((sec*5%1)*200)
   return window.probe?.()
 },sec)
 const shot=async(name,folder='temp/v6')=>{await page.waitForTimeout(230);return page.screenshot({path:folder+'/'+name+'.jpg',quality:94})}
 return {page,load,browser,errors,go,grid,key,press,skip,shot,tick,ready}
}
