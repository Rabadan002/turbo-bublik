import {session} from './session.mjs'
import assert from 'node:assert/strict'
import {writeFileSync} from 'node:fs'
const t=await session({width:1280,settings:{laps:1,mode:6}})
const {page,key,tick,press,grid,skip,shot,errors}=t
try{
 await t.skip(.55);await shot('garage')
 await key('k');await shot('career');await key('Escape')
 await key('j');await shot('lobby')
 await key('Enter');await press(0)
 let v=await grid();console.log(v.state,v.grid)
 await page.keyboard.down('w')
 await skip(3.35)
 for(let i=0;i<90;i++){
  v=await skip(.8)
  if(i===9)await shot('motion')
  if(i===23){await press(3);await key('c');await shot('angles')}
  if(v.state==='finish')break
 }
 console.log(v.state,v.time,v.players,v.best,v.metrics)
 if(v.state==='finish'){
   await shot('results')
   await key('ArrowRight');await key('Enter');v=await tick(34)
   console.log('replay',v.state)
   await skip(.6);await shot('film');await key('Escape')
 }else{await shot('stuck')}
 writeFileSync('qa/v6/smoke.json',JSON.stringify({v,errors},null,2))
 assert.deepEqual(errors,[])
}finally{await t.browser.close()}
