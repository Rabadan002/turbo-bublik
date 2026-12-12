// node tests/v6/sim-field.mjs [--baseline=path/to/read-only-v5] [--quick]
import {chromium} from 'playwright-core'
import {build} from 'esbuild'
import {resolve} from 'node:path'
import {mkdirSync,readFileSync as file,writeFileSync as write} from 'node:fs'
import {routes} from '../../src/config.js'
import assert from 'node:assert/strict'
const baseline=process.argv.find(v=>v.startsWith('--baseline='))?.slice(11)
const quick=process.argv.includes('--quick')
const jobs=Number(process.env.SIM_WORKERS??2)
const root=resolve(import.meta.dirname,'../..')
const target=resolve(root,'qa/v6')
mkdirSync(target,{recursive:true})
const pair=[]
const solo=[]
for(let track=0;track<8;track++)for(const style of ['child','active','fast','calm','erratic']){
  solo.push({style,opts:{track,mode:style==='erratic'?6:4,steering:style==='child'?0:1,rotation:track+style.length,
    car:style==='child'?1:style==='fast'?6:0,traffic:style==='erratic'?1:0}})
}
for(let track=0;track<routes.length;track++)for(let i=0;i<3;i++){
  const style=['active','fast','calm'][i]
  const teams=Array.from({length:15},(_,j)=>j%5)
  if(i===2)[teams[0],teams[2]]=[teams[2],teams[0]]
  if(i===1){teams.fill(-1);teams[7]=teams[0]=0}
  const opts={track,mode:[4,6,10][i],rotation:track+i,count:15,duo:['versus','coop','teams'][i],
    split:(track+i)%2?'vertical':'horizontal',traffic:i===1?1:0,weather:track>=8?[0,2,3][i]:0,
    players:[{player:7,steering:i===0?2:1,car:i===1?6:0,paint:0},{player:0,steering:0,car:1,paint:1}]}
  if(i)opts.teams=teams
  pair.push({style,opts})
}
for(let track=0;track<3;track++)pair.push({style:'active',opts:{...pair[track*3].opts,mode:0,traffic:2}})
const script=file(resolve(root,'tests/v6/sim-field-core.js'),'utf8')
async function bundle(base){
  const packed=await build({stdin:{resolveDir:base,contents:script.replaceAll('../../src/','./src/')},bundle:true,format:'iife',
    target:'chrome110',minify:true,write:false,plugins:[{name:'project-poses',setup(build){
      build.onLoad({filter:/[\\/]view\.js$/},args=>({loader:'js',contents:file(args.path,'utf8')+'\nexport {setPosition}'}))
    }}]})
  return packed.outputFiles[0].text
}
const round=x=>+x.toFixed(3)
function summarize(rows){
  const players=rows.flatMap(r=>r.players),sum=f=>players.reduce((s,p)=>s+f(p),0),avg=f=>round(sum(f)/players.length)
  const recoveries=rows.flatMap(r=>r.ai.recoveries).sort((a,b)=>a-b)
  return {races:rows.length,drivers:players.length,threePct:round(100*sum(p=>p.pack)/sum(p=>p.samples)),
    threePctLegacy:round(100*sum(p=>p.pack)/sum(p=>p.activeSamples)),
    passes:sum(p=>p.passes),lost:sum(p=>p.lost),contacts:sum(p=>p.hits),repeats:sum(p=>p.repeats),
    avgAhead:avg(p=>p.ahead),avgAlone:avg(p=>p.aloneSec),avgPosition:avg(p=>p.result),avgPoints:avg(p=>p.points),
    visible:round(sum(p=>p.visible.total)/sum(p=>p.visible.frames)),seenDrivers:avg(p=>p.visible.different),
    recoveries:recoveries.length,recovery95:recoveries[Math.floor(.95*recoveries.length)]??null,
    recoveryMax:recoveries.at(-1)??null,unresolved:rows.reduce((s,r)=>s+r.ai.unresolved,0)}
}
function aggregate(rows){
  const summary={all:summarize(rows)}
  for(const name of new Set(rows.map(r=>r.style)))summary[name]=summarize(rows.filter(r=>r.style===name))
  if(rows[0].opts.players){
    for(let i=0;i<2;i++)summary[i===0?'keyboard':'pad']=summarize(rows.map(r=>({...r,players:[r.players[i]]})))
    summary.points=rows.map(r=>r.points).sort((a,b)=>a-b)
    summary.goals=Object.fromEntries([12,14,16,18,20,22,24,26,28,30].map(k=>[k,rows.filter(r=>r.points>=k).length]))
  }
  return summary
}
const browser=await chromium.launch({channel:'msedge',headless:true,args:['--disable-gpu','--mute-audio']})
try{
  const log={engine:browser.version(),hz:60,physicsHz:120,notes:'Accelerated Edge. Synthetic keyboard events and one JS gamepad, real input adapter, camera matrices and DOM label algorithm. No WebGL, GPU timing, hardware or network.'}
  async function run(name,base,list){
    const code=await bundle(base)
    const rows=[],errors=[]
    let cursor=0
    await Promise.all(Array.from({length:jobs},async()=>{
      const page=await browser.newPage({viewport:{width:1920,height:1080}})
      page.on('pageerror',e=>errors.push(e.message))
      await page.route('**/*',route=>route.abort())
      await page.addScriptTag({content:code})
      assert.deepEqual(errors,[])
      while(cursor<list.length){
        const i=cursor++,test=list[i]
        try{
          const row=await page.evaluate(test=>window.runField(test),test)
          rows[i]=row
          console.log(name,i+1,row.opts.track,row.style,row.time,row.players.map(p=>[p.result,p.hits,p.visible.mean]),row.points)
        }catch(e){console.error(name,i,test,e);throw e}
      }
      await page.close()
    }))
    assert.deepEqual(errors,[])
    assert.equal(rows.length,list.length)
    log[name]=aggregate(rows)
    console.log(name,JSON.stringify(log[name]))
    write(resolve(target,'sim-field-'+name+(quick?'-quick':'')+'.json'),JSON.stringify(rows))
    write(resolve(target,quick?'sim-quick.json':'sim-field.json'),JSON.stringify(log,null,2))
  }
  await run('duo',root,quick?[pair[0],pair[1],pair[2],pair[7],pair.at(-1)]:pair)
  await run('solo',root,quick?[solo[2]]:solo)
  if(baseline)await run('baseline',resolve(baseline),quick?[solo[2]]:solo)
}finally{await browser.close()}
