// Render the original fallback bodies as well as all new models. This
// stand is intentionally independent of portraits and saved profiles.
import {build} from 'esbuild'
import {chromium} from 'playwright-core'
import {mkdirSync,writeFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import sharp from 'sharp'

const script=`
import * as T from 'three'
import {loadModels} from './assets.js'
import {Garage} from './garage.js'
import {cars,preferredPaint} from './config.js'
async function main(){
  await loadModels({})
  const garage=new Garage()
  const renderer=new T.WebGLRenderer({antialias:true,preserveDrawingBuffer:true})
  renderer.setSize(760,410)
  document.body.appendChild(renderer.domElement)
  const camera=garage.camera
  window.draw=(i,flip)=>{
    garage.show(i,preferredPaint(i),i%15)
    const car=garage.cars[i]
    const zoom=Math.max(cars[i].length/4.62,cars[i].height/2.5)
    camera.position.set(4.52*zoom,2.24*zoom,5.08*zoom*(flip?1:-1))
    camera.aspect=760/410;camera.fov=33
    camera.lookAt(0,cars[i].height*.514,0)
    camera.updateProjectionMatrix()
    renderer.render(garage.scene,camera)
    return renderer.domElement.toDataURL('image/jpeg',.97)
  }
  window.labels=cars.map(c=>c.name)
}
main()
`
const result=await build({stdin:{contents:script,resolveDir:'src'},bundle:true,format:'iife',write:false,minify:true,target:'chrome110',legalComments:'none'})
mkdirSync('temp/v6',{recursive:true})
mkdirSync('qa/v6',{recursive:true})
writeFileSync('temp/v6/content.html','<!doctype html><meta charset="utf-8"><script type=module>'+result.outputFiles[0].text.replaceAll('</script','<\\/script')+'</script>')
const browser=await chromium.launch({channel:'msedge',headless:true})
try{
  const page=await browser.newPage()
  const errors=[]
  page.on('pageerror',e=>{errors.push(e.message);console.error(e.message)})
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text())})
  await page.goto(pathToFileURL('temp/v6/content.html').href)
  await page.waitForFunction(()=>window.labels!=null,null,{timeout:8000})
  const labels=await page.evaluate(()=>window.labels)
  for(const flip of [false,true]){
    const tiles=[]
    for(const [i,title] of labels.entries()){
      const data=await page.evaluate(([i,flip])=>window.draw(i,flip),[i,flip])
      const img=Buffer.from(data.split(',')[1],'base64')
      writeFileSync('temp/v6/content'+i+(flip?'b':'a')+'.jpg',img)
      const input=await sharp(img).resize(460,248).toBuffer()
      const left=i%4*460,top=Math.floor(i/4)*248
      const label=Buffer.from('<svg width="460" height="32"><text x="8" y="24" font-size="21" font-family="Arial" font-weight="bold" fill="#ffffdd">'+title+'</text></svg>')
      tiles.push({input,top,left},{input:label,top,left})
    }
    await sharp({create:{width:1840,height:1240,channels:3,background:'#171522'}}).composite(tiles).jpeg({quality:93}).toFile('qa/v6/content-cars-'+(flip?'rear':'front')+'.jpg')
  }
  if(errors.length)throw Error(errors.join('\n'))
  console.log(labels.length+' models rendered from both sides')
}finally{await browser.close()}

