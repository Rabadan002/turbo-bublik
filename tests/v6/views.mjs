import {build} from 'esbuild'
import {chromium} from 'playwright-core'
import {readFileSync as read,writeFileSync as write,existsSync,mkdirSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'

// Standalone local renderer fixture, no real profile or device. A synthetic
// cast avoids recording actual names in test images, logs or assertions.
const root='temp/v6/views'
mkdirSync(root,{recursive:true})
mkdirSync('qa/v6',{recursive:true})
const synthetic=`
export const drivers=Array.from({length:15},(_,i)=>({
 color:'#499fff',number:String(i+11),name:'Пилот '+(i+1),object:'Пилота '+(i+1),
 style:'Тест',aggression:.67,caution:.44,corner:.91,risk:.68,error:.24,drift:.79,overtake:.81,
 nitro:'pass',reaction:.19,car:i%7,paint:i
}))
export const edition={public:true},historyData=()=>null,columns=5,roster=drivers.map((_,i)=>i)
export const rivals=(id,rotation,count)=>[id,...roster.filter(n=>n!==id)].slice(0,count)
`
const script=`
import {Race} from './race.js'
import {HUD} from './hud.js'
import {View,viewRect} from './view.js'
import {loadModels} from './assets.js'
const hud=new HUD()
const el=q=>document.getElementById(q)
const tags=Array.from({length:14},()=>el('tags').appendChild(document.createElement('div')))
let v,r
window.ready=(async()=>{
  await loadModels(window.packs)
  v=new View(el('world'),window.maps)
  await document.fonts.ready
  el('loading').hidden=true
  el('hud').hidden=false
})()
window.frame=async(spec)=>{
  const {orientation='horizontal',quality=1,track=0,mode=6,car1=0,car2=1,traffic=0,
   solo=false,swap=false,rear=[false,false],gap=0,replay,retire=false,mirror=true}=spec
  const p1={car:car1,paint:0,player:7,steering:2,device:'keyboard',mirror}
  const p2={car:car2,paint:1,player:0,steering:0,device:'gamepad',mirror:true}
  if(!spec.reuse){
    r=new Race({mode,track,quality,traffic,reflections:spec.reflections,split:orientation,swapViews:swap,players:solo?[p1]:[p1,p2]})
    await v.build(r)
    hud.init(r)
    for(let i=0;i<196;i++)r.update(1/60,[{gas:.82,steer:-.019},{gas:1,steer:.015}])
    if(gap)r.players[1].s+=gap
    r.players.forEach((p,i)=>{p.bag=i?[3,0,2]:[0,6];p.selected=i})
    r.renderState.capture()
    for(let i=0;i<48;i++)for(const eye of v.views.slice(0,r.players.length))
      eye.follow.pose(eye.camera,eye.seat,0,false,1/60,r.time)
  }
  if(retire)r.retire(0)
  if(spec.cycle!=null)v.cycle(spec.cycle)
  if(spec.toggle!=null)v.toggleMirror(spec.toggle)
  const before=JSON.stringify(r.grid.map(p=>[p.s,p.u,p.rank,p.gear,p.nitro,p.bag]))
  el('hud').hidden=replay!=null
  if(replay!=null)v.renderReplay(r,1/60,r.time,spec.driver||0,replay)
  else{
    v.render(r,1/60,r.time,rear)
    hud.draw(r,.1,true)
    v.labels(r,tags,rear)
  }
  const gl=v.renderer.getContext(),counts=[]
  for(let i=0;i<v.metrics.views.length;i++){
    const eye=v.views[i],box=eye.hud.getBoundingClientRect()
    const sample=new Uint8Array(4)
    const colors=new Set()
    for(let n=1;n<9;n++){
      gl.readPixels(Math.round(eye.rect.x+eye.rect.w*n/9),Math.round(eye.rect.y+eye.rect.h*.47),1,1,gl.RGBA,gl.UNSIGNED_BYTE,sample)
      colors.add(sample.join(','))
    }
    counts.push({mode:eye.camMode,aspect:eye.camera.aspect,fov:eye.camera.fov,
      eye:eye.camera.position.toArray(),box:[box.x,box.y,box.width,box.height],
      mirrored:!eye.mirror.frame.hidden,body:eye.subject.p.driver,colors:colors.size,
      tags:eye.hud.querySelectorAll('[data-ui=tags]>div:not([hidden])').length})
  }
  return {metrics:v.metrics,views:counts,glError:gl.getError(),memory:{...v.renderer.info.memory},
    unchanged:before===JSON.stringify(r.grid.map(p=>[p.s,p.u,p.rank,p.gear,p.nitro,p.bag]))}
}
window.partition=(w,h,ratio,layout)=>[0,1].map(i=>viewRect(w,h,ratio,layout,i,false))
`
const data=(mime,path)=>'data:'+mime+';base64,'+read(path).toString('base64')
const font=(name,slug,weight)=>['cyrillic','latin'].map((alphabet,i)=>{
  const source='node_modules/@fontsource/'+slug+'/files/'+slug+'-'+alphabet+'-'+weight+'-normal.woff2'
  return '@font-face{font-family:'+name+';font-weight:100 900;src:url('+data('font/woff2',source)+') format("woff2");unicode-range:'+(i?'U+0000-024F,U+2000-206F,U+20AC,U+2122,U+2190-21FF,U+2212':'U+0400-052F,U+2116')+'}'
}).join('')
const atlas=existsSync('assets/public/portraits.webp')?'assets/public/portraits.webp':'assets/road/portraits.webp'
const css=font('Russo','russo-one',400)+font('Rubik','rubik',700)+read('src/game.css','utf8')
  .replace('TEAM_HERE',data('image/webp',atlas))+read('src/views6.css','utf8')
const result=await build({stdin:{contents:script,resolveDir:'src'},bundle:true,format:'iife',target:'chrome110',minify:true,write:false,
 plugins:[{name:'synthetic',setup(b){b.onLoad({filter:/[\\/]drivers\.js$/},()=>({contents:synthetic,loader:'js'}))}}]})
const maps={},packs={}
for(const id of ['bmw','audi','amg','fleet','services','man','tanker','city','gtr','pine','lod']){
  const path='assets/models/'+id+'.pack'
  if(existsSync(path))packs[id]=read(path).toString('base64')
}
for(const id of ['qwantani_sunset','alps_field','shanghai_bund','aerial_asphalt_01','trees'])
  maps[id==='aerial_asphalt_01'?'asphalt':id]=data('image/webp','assets/road/'+id+'.webp')
const code='window.maps='+JSON.stringify(maps)+';window.packs='+JSON.stringify(packs)+';'+result.outputFiles[0].text
const html=read('src/index.html','utf8').replace('ICON_HERE','data:,').replace('STYLE_HERE',()=>css)
 .replace('GAME_HERE',()=>code.replaceAll('</script','<\\/script'))
write(root+'/fixture.html',html)
const browser=await chromium.launch({channel:'msedge',headless:true,args:['--mute-audio']})
const page=await browser.newPage({viewport:{width:1280,height:720}})
const errors=[],results={}
page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
page.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.error(m.text().slice(0,2000))}})
page.on('request',req=>{if(/^https?:/.test(req.url()))errors.push('external')})
try{
  await page.goto(pathToFileURL(root+'/fixture.html').href)
  await page.evaluate(()=>window.ready)
  const run=async(name,spec)=>{
    const row=results[name]=await page.evaluate(spec=>window.frame(spec),spec)
    console.log(name,row.metrics.layout,row.views.map(x=>[x.mode,x.colors,x.tags]))
    if(!spec.noImage)await page.screenshot({path:root+'/'+name+'.jpg',quality:94})
    assert.equal(row.glError,0)
    assert(row.unchanged)
    for(const eye of row.views){
      assert(eye.colors>1&&eye.eye.every(Number.isFinite),JSON.stringify(eye))
      if(spec.replay==null)assert(Math.abs(eye.aspect-eye.box[2]/eye.box[3])<.001)
    }
    return row.views
  }
  for(const [w,h,ratio] of [[3840,2160,1],[1919,1079,1.25],[2560,1440,2/3]])for(const layout of ['vertical','horizontal']){
    const [a,b]=await page.evaluate(args=>partition(...args),[w,h,ratio,layout])
    assert.equal(a.width*a.height+b.width*b.height,w*h)
    if(layout==='vertical')assert.equal(Math.floor(b.x*ratio),a.width)
    else assert.equal(Math.floor(a.y*ratio),b.height)
  }
  const h=await run('wide',{})
  assert.equal(h[0].box[1],0);assert.equal(h[1].box[1],360)
  assert.notDeepEqual(h[0].eye,h[1].eye)
  const rev=await run('rear',{reuse:true,cycle:1,rear:[true,false]})
  assert(!rev[0].mirrored&&rev[1].mirrored&&rev[1].mode===1&&rev[0].mode===0)
  await run('bonnet',{reuse:true,cycle:1,toggle:0})
  const cockpit=await run('interior',{reuse:true,cycle:1})
  assert(!cockpit[0].mirrored&&cockpit[1].mirrored&&cockpit[1].mode===3)
  const v=await run('vertical',{orientation:'vertical',track:2,traffic:1,car1:9,car2:15,swap:true})
  assert.equal(v[0].box[0],640);assert.equal(v[1].box[0],0)
  await run('tall-high',{reuse:true,cycle:0,noImage:true})
  await run('tall-hood',{reuse:true,cycle:0,noImage:true})
  const tall=await run('tall-interior',{reuse:true,cycle:0})
  assert(tall[0].mode===3&&tall[1].mode===0)
  assert(await page.evaluate(()=>{
    const panel=document.querySelector('#pilot1'),rect=panel.getBoundingClientRect()
    return ['mapBlock','dial'].every(id=>document.getElementById(id).getBoundingClientRect().bottom<rect.top+rect.height*.81)
  }))
  await run('retired',{reuse:true,retire:true})
  await run('distant',{mode:0,track:1,traffic:3,gap:1448})
  for(const replay of [4,5,0,1,2,3])await run('replay'+replay,{reuse:true,replay,driver:1})
  await run('snow',{track:7,quality:2,mode:4})
  await run('light',{track:4,quality:0,mode:4})
  await run('solo',{solo:true,track:8,mode:4})
  await run('same-solo-no-reflections',{solo:true,track:8,mode:4,reflections:false})
  assert.deepEqual(errors,[])
  write('qa/v6/views.json',JSON.stringify({results,errors},null,2))
}finally{await browser.close()}
