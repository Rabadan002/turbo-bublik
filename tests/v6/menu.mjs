import fs from 'node:fs'
import {session} from './session.mjs'
import {drivers,roster,edition} from '../../src/drivers.js'
import {cars} from '../../src/config.js'
import {storage} from '../../src/season.js'
import {createHash} from 'node:crypto'
import assert from 'node:assert/strict'
const atlas=fs.readFileSync(JSON.parse(fs.readFileSync('edition.json','utf8')).atlas)
const file=process.argv[2]||'release/TurboBublik.html'
assert(fs.readFileSync(file,'utf8').includes(atlas.toString('base64')))
const t=await session({file,width:960})
const {page,key,errors}=t
try{
 const result=await page.evaluate(({drivers,cars,roster,storage})=>{
   const q=s=>document.querySelector(s),all=s=>[...document.querySelectorAll(s)]
   function check(v,m){if(!v)throw Error(m)}
   const ids=new Set(),pairs=new Set()
   const click=s=>q(s).click()
   const name=el=>el.getAttribute('aria-label')
   const valid=(el,id)=>{
     check(el.style.getPropertyValue('--cx')===(id%5)*25+'%'&&el.style.getPropertyValue('--cy')===Math.floor(id/5)*50+'%','Portrait position')
     check(name(el)===drivers[id].name,'Portrait label')
   }
   for(let i=0;i<15;i++){
     click('#garage')
     const id=roster[i]
     valid(q('#lineup button[data-tile="'+i+'"] .portrait'),id)
     click('#lineup button[data-tile="'+i+'"]')
     const saved=JSON.parse(localStorage.getItem(storage))
     check(saved.player===id&&saved.car===drivers[id].car&&saved.paint===drivers[id].paint,'Driver preferences')
     check(q('#model').textContent===cars[drivers[id].car].name,'Car')
     valid(q('#picked'),id);ids.add(id)
   }
   click('#play6 button[data-act=duo]')
   const identify=()=>all('.identity .portrait').map(el=>drivers.findIndex(d=>d.name===name(el)))
   const shift=i=>click('[data-lobby="right"][data-j="0"][data-i="'+i+'"]')
   for(const a of roster){
     if(identify()[1]===a)shift(1)
     for(let i=0;identify()[0]!==a&&i<15;i++)shift(0)
     for(let i=0;i<14;i++){
       const ids=identify(),b=ids[1]
       check(ids[0]===a&&a!==b,'Duplicate pair')
       for(const [j,id] of ids.entries()){
         const el=all('.identity')[j]
         valid(el.querySelector('.portrait'),id)
         check(el.querySelector('small').textContent.includes('№ '+drivers[id].number),'Wrong number')
         check(el.querySelector('div span:not(.portrait)').textContent.includes(cars[drivers[id].car].name),'Wrong vehicle')
       }
       pairs.add(a+'-'+b);shift(1)
     }
   }
   return {count:ids.size,pairs:pairs.size}
 },{drivers,roster,cars,storage})
 assert.equal(result.count,15);assert.equal(result.pairs,210)
 await key('Escape')
 assert.deepEqual(errors,[])
 const log={...result,public:edition.public,atlas:createHash('sha256').update(atlas).digest('hex'),errors}
 fs.writeFileSync('qa/v6/menu.json',JSON.stringify(log,null,2))
 console.log(log)
}finally{await t.browser.close()}
