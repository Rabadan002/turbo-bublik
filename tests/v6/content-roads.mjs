// Standalone scenery render pass, deliberately no drivers, HUD, game
// storage, garage photographs, file paths or microphone capture.
import {build} from 'esbuild'
import {chromium} from 'playwright-core'
import {readFileSync as read,writeFileSync as write,mkdirSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {createHash} from 'node:crypto'
import sharp from 'sharp'

const script=`
import * as T from 'three'
import {Course} from './course.js'
import {Highway} from './highway.js'
import {loadModels} from './assets.js'
import {importRoad} from './road-import.js'

const data=window.data
const bytes=v=>Uint8Array.fromBase64?Uint8Array.fromBase64(v):Uint8Array.from(atob(v),c=>c.charCodeAt(0))
const viewpoints=[
  [56,8,7.9,105,-4,6],[460,-7,7,532,0,9],[74,-7,4.6,121,2,6],
  [48,10,7.2,100,-5,7],[20,-8,8,96,0,11],[600,7,4,663,0,5.7],
  [594,-9,4.7,663,0,7.8],[168,8,5.5,238,-2,7],
  [88,6,5.8,158,-7,9],[1759,-4,6.4,1842,0,14],[63,7,4.9,122,-8,8],[139,-3,6.6,184,28,11]
]
async function main(){
  await loadModels(data.packs)
  const textures={}
  for(const [key,base64] of Object.entries(data.maps)){
    const tex=await new T.TextureLoader().loadAsync('data:image/webp;base64,'+base64)
    tex.colorSpace=T.SRGBColorSpace
    if(!['trees','asphalt'].includes(key))tex.mapping=T.EquirectangularReflectionMapping
    textures[key]=tex
  }
  await importRoad(new Blob([bytes(data.json)]),new Blob([bytes(data.glb)]))
  const renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true})
  renderer.setSize(1280,720)
  document.body.appendChild(renderer.domElement)
  window.draw=i=>{
    const c=new Course(i,{loop:true,quality:2})
    const scene=new T.Scene()
    scene.background=c.night?new T.Color(0x161b39):textures[c.sky]
    scene.backgroundRotation.y=c.skyRotation
    scene.backgroundIntensity=c.night?.46:c.rain?.67:1
    scene.environment=textures[c.sky]
    scene.environmentIntensity=c.night?1.47:c.rain?1.21:1.55
    scene.environmentRotation.y=c.skyRotation
    scene.fog=new T.FogExp2(c.fog,c.snow?.0067:c.night?.006:c.rain?.0058:.00398)
    const sun=new T.DirectionalLight(c.light,c.night?1.17:c.sunset?2.54:2.17)
    sun.position.set(-42,c.sunset?32:61,39)
    scene.add(sun,new T.HemisphereLight(c.night?0x9bb7ff:0xf2f9ff,c.night?0x9086be:0xc2b6aa,c.night?1.04:1.41))
    const road=new Highway(c,textures.asphalt,4,textures.trees)
    scene.add(road)
    const [s,u,h,a,b,v]=viewpoints[i]
    road.update(s,false,2,[s])
    const cam=new T.PerspectiveCamera(54,16/9,.2,750)
    cam.position.copy(c.at(s,u,h))
    const p=c.at(a,b,v)
    cam.lookAt(p.x,p.y,p.z)
    renderer.render(scene,cam)
    const png=renderer.domElement.toDataURL('image/png')
    const result={png,title:c.title,objects:renderer.info.render.calls,triangles:renderer.info.render.triangles}
    if(c.imported&&!road.building)throw Error('Missing local model')
    road.dispose()
    scene.clear()
    return result
  }
}
main()
`
const encode=p=>read(p).toString('base64')
const maps=Object.fromEntries(['trees','aerial_asphalt_01','alps_field','qwantani_sunset','shanghai_bund'].map(k=>[k==='aerial_asphalt_01'?'asphalt':k,encode('assets/road/'+k+'.webp')]))
const packs=Object.fromEntries(['city','pine'].map(k=>[k,encode('assets/models/'+k+'.pack')]))
const data={maps,packs,json:encode('docs/road6.json'),glb:encode('docs/road6.glb')}
const result=await build({stdin:{contents:script,resolveDir:'src'},bundle:true,format:'iife',write:false,minify:true,target:'chrome110',legalComments:'none'})
for(const p of ['temp/v6','qa/v6','assets/public'])mkdirSync(p,{recursive:true})
const html='<!doctype html><meta charset="utf-8"><script type=module>window.data='+JSON.stringify(data)+';'+result.outputFiles[0].text.replaceAll('</script','<\\/script')+'</script>'
write('temp/v6/content-road.html',html)
const browser=await chromium.launch({channel:'msedge',headless:true})
try{
  const page=await browser.newPage()
  const errors=[]
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  page.on('request',req=>{if(/^https?:/.test(req.url()))errors.push('External request')})
  await page.goto(pathToFileURL('temp/v6/content-road.html').href)
  await page.waitForFunction(()=>window.draw!=null,null,{timeout:16000})
  const frames=[],rows=[]
  for(let id=0;id<=11;id++){
    const {png,...info}=await page.evaluate(i=>window.draw(i),id)
    const source=Buffer.from(png.split(',')[1],'base64')
    const webp=await sharp(source).resize(640,360).webp({quality:89}).toBuffer()
    const file=id<11?'assets/public/preview-'+id+'.webp':'qa/v6/content-station.webp'
    write(file,webp)
    if(id>=8&&id<=10)write('assets/road/preview-'+id+'.webp',webp)
    const item={id,...info,file,bytes:webp.length,sha256:createHash('sha256').update(webp).digest('hex')}
    console.log(item.id,item.title,item.triangles)
    rows.push(item)
    frames.push({input:webp,left:id%3*640,top:Math.floor(id/3)*360})
  }
  await sharp({create:{width:1920,height:1440,channels:3,background:'#171522'}}).composite(frames).jpeg({quality:94}).toFile('qa/v6/content-roads.jpg')
  if(errors.length)throw Error(errors.join('\n'))
  write('qa/v6/content-previews.json',JSON.stringify({input:'road and landscape geometry, city, pine, sky, asphalt, trees',errors,rows},null,2))
}finally{await browser.close()}

