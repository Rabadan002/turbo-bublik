import {chromium} from 'playwright-core'
import fs from 'node:fs'
import {pathToFileURL} from 'node:url'
import {storage} from '../../src/season.js'
import assert from 'node:assert/strict'
const [folder='release',kind='test',layout='solo',id='0',output='run',quality='1']=process.argv.slice(2)
const browser=await chromium.launch({channel:'msedge',headless:true,args:['--mute-audio','--autoplay-policy=no-user-gesture-required']})
const cfg={kind,two:layout!=='solo',layout,track:+id,short:['quick','stress','pad'].includes(kind),padOnly:kind==='pad',stress:kind==='stress',quality:+quality}
try{
 const page=await browser.newPage({viewport:{width:3840,height:2160}})
 const errors=[]
 page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
 page.on('request',req=>{if(/^https?:/.test(req.url()))errors.push('Unexpected request '+req.url().slice(0,95))})
 page.on('console',e=>{if(e.type()==='error')errors.push(e.text().slice(0,150))})
 await page.addInitScript({content:fs.readFileSync('desktop/Bench.js','utf8')+'\nseedBench('+JSON.stringify(cfg)+','+JSON.stringify(storage)+')'})
 const before=performance.now()
 await page.goto(pathToFileURL(folder+'/TurboBublik.html').href)
 const report=await page.evaluate(cfg=>benchmark(cfg),cfg)
 report.overall=performance.now()-before;report.errors=errors
 fs.mkdirSync('qa/v6',{recursive:true})
 fs.writeFileSync('qa/v6/'+output+'.json',JSON.stringify(report,null,2))
 console.log(output,report.gpu,JSON.stringify(report.metrics),report.voice,report.audio?.backend,report.inputs?.length,report.fps,report.p95,report.p99,report.worst,report.over25,report.over50)
 assert.deepEqual(errors,[])
 assert(report.audio?.frames>0&&report.audio?.backend==='worklet-wasm')
 assert.equal(report.initial.grid,15);assert.equal(report.metrics.views.length,cfg.two?2:1)
 if(cfg.quality>0)assert.deepEqual(report.metrics.buffer,[3840,2160])
 if(kind==='controls'){
   const [counter,a,b]=report.inputs
   assert(a[0].boost&&!a[1].boost&&b[1].boost&&!b[0].boost)
   assert.equal(report.reconnected.pilots[1].device,'gamepad')
   assert(report.motors>0)
 }
}finally{await browser.close()}
