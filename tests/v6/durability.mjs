import fs from 'node:fs'
import {session} from './session.mjs'
import assert from 'node:assert/strict'
import {storage} from '../../src/season.js'
// Twenty starts without a page reload. Advance only the animation clock,
// not clocks used by AudioWorklet. Never use simulated time for FPS.
const t=await session({width:960,settings:{intro:false,laps:1,mode:4,quality:1,traffic:0,commentary:false},audio:true})
const {page,key,press,grid,skip,browser,errors,tick}=t
const cdp=await page.context().newCDPSession(page),series=[]
const click=selector=>page.evaluate(sel=>document.querySelector(sel).click(),selector)
const count=async target=>{
 const {result}=await cdp.send('Runtime.evaluate',{expression:target})
 const {listeners}=await cdp.send('DOMDebugger.getEventListeners',{objectId:result.objectId})
 await cdp.send('Runtime.releaseObject',{objectId:result.objectId})
 return listeners.length
}
try{
 await page.evaluate(()=>window.__quietTest=true)
 for(let i=0;i<20;i++){
   const k=i%10,two=!!(k%2),career=k===2||k===3
   const weather=[1,2,1,1,3,3,2,2,1,1][k],traffic=k<4?0:k<8?1:3
   const route=[0,8,0,0,7,7,2,2,10,9][k]
   await page.evaluate(({route,weather,traffic,storage})=>{
     const q=s=>document.querySelector(s)
     const read=()=>JSON.parse(localStorage.getItem(storage)||'{}')
     for(let j=0;j<12&&(read().track??0)!==route;j++)q('[data-option=track] .value').click()
     q('#tune').click()
     for(const [field,index,value] of [['weather',8,weather],['traffic',5,traffic]]){
       for(let j=0;j<4&&(read()[field]??0)!==value;j++)q('#settings [data-tile="'+index+'"] .adjust').click()
     }
     q('#actions button').click()
   },{route,weather,traffic,storage})
   if(career){
     await key('k')
     if(await page.evaluate(()=>document.querySelector('#panel h2').textContent.endsWith('Вдвоём'))!==two)await key('Tab')
     await click('[data-stage="0"]')
     if(await page.evaluate(()=>probe().state)==='tour')await key('Enter')
   }else if(two)await key('j')
   else await key('Enter')
   if(two){await key('Enter');await press(0)}
   let v=await grid()
   assert.equal(v.grid.length,15);assert.equal(v.players.length,two?2:1)
   if(two)await page.keyboard.down('w')
   await skip(4.5)
   if(k===6||k===7){
     await key('Escape');await click('#actions [data-act="retry"]');await grid()
     if(two){await page.keyboard.up('w');await page.keyboard.down('w')}
   }
   for(let j=0;j<155&&v.state!=='finish';j++)v=await skip(2)
   assert.equal(v.state,'finish','Did not finish '+i)
   assert.equal(await page.locator('#results .standing').count(),15)
   assert.equal(await page.locator('#podium .portrait').count(),3)
   if(two)await page.keyboard.up('w')
   if(k%3===0){
     await click('[data-act="replay"]');await skip(.6);await key('ArrowRight');await key('c');await skip(.8);await key('Escape')
   }
   await page.waitForFunction(()=>window.turboAudio().transientNodes===0,null,{polling:70,timeout:6500})
   const sound=await page.evaluate(()=>window.turboAudio())
   assert.equal(sound.backend,'worklet-wasm');assert(sound.frames>0)
   assert.equal(sound.transientNodes,0);assert.equal(sound.liveNodes,76)
   await cdp.send('HeapProfiler.collectGarbage')
   const heap=await cdp.send('Runtime.getHeapUsage')
   const measurements={i,two,career,weather,traffic,track:route,replay:k%3===0,retry:k===6||k===7,frames:v.samples,
     audio:sound.liveNodes,transient:sound.transientNodes,window:await count('window'),document:await count('document'),heap:+(heap.usedSize/1048576).toFixed(2),external:+(heap.backingStorageSize/1048576).toFixed(2),...v.inventory}
   series.push(measurements)
   console.log(i,'heap',measurements.heap,'tex',measurements.textures,'geo',measurements.geometries,'listeners',measurements.window,measurements.document)
   fs.writeFileSync('qa/v6/durability.json',JSON.stringify({series,errors},null,2))
   await key('Escape');await tick(17)
 }
 assert.deepEqual(errors,[])
 assert.equal(new Set(series.map(x=>x.window+':'+x.document)).size,1)
}finally{await browser.close()}
