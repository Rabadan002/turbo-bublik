import {readFileSync as read, writeFileSync as write, mkdirSync,existsSync} from 'node:fs'
import {build} from 'esbuild'
import sharp from 'sharp'

const debug=process.argv.includes('--verify')
const out=debug?'temp/v6/':process.argv.includes('--candidate')?'temp/v6/candidate/':'release/'
const edition=JSON.parse(read('edition.json','utf8'))
mkdirSync(out,{recursive:true})
const data=(mime,buf)=>'data:'+mime+';base64,'+buf.toString('base64')
const font=(name,slug,weight)=>['cyrillic','latin'].map((alphabet,i)=>{
  const source='node_modules/@fontsource/'+slug+'/files/'+slug+'-'+alphabet+'-'+weight+'-normal.woff2'
  return '@font-face{font-family:'+name+';font-weight:100 900;src:url('+data('font/woff2',read(source))+') format("woff2");unicode-range:'+(i?'U+0000-024F,U+2000-206F,U+20AC,U+2122,U+2190-21FF,U+2212':'U+0400-052F,U+2116')+'}'
}).join('')
const files={}
const packs={}
for(const id of ['bmw','audi','amg','fleet','services','man','tanker','city','gtr','pine','lod'])packs[id]=read('assets/models/'+id+'.pack').toString('base64')
const folder='assets/road/'
for(const n of ['qwantani_sunset','alps_field','shanghai_bund','aerial_asphalt_01','trees']){
  files[n==='aerial_asphalt_01'?'asphalt':n]=data('image/webp',read(folder+n+'.webp'))
}
const thumbnails=Array.from({length:11},(_,id)=>{
  const path='assets/road/preview-'+id+'.webp'
  return existsSync(path)?data('image/webp',read(path)):null
})
const css=font('Russo','russo-one',400)+font('Rubik','rubik',700)+['game','views6','menu6'].map(id=>read('src/'+id+'.css','utf8')).join('\n')
  .replace('TEAM_HERE',data('image/webp',read(edition.atlas)))
const mark=Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" rx="50" fill="#091c31"/><path d="M66 51h23L39 206H16zM103 51h22L75 206H52Z" fill="#45ede7"/><path d="M224 48H179C140 48 126 86 110 133C93 189 123 210 157 210C190 210 212 198 224 155C234 119 218 96 186 96H162Q171 77 191 77H215ZM148 142Q154 126 172 126Q190 126 184 149Q176 180 157 180Q137 180 148 142Z" fill="#ffcf32" fill-rule="evenodd"/></svg>')
const tiles=await Promise.all([16,32,48,64,128,256].map(size=>sharp(mark).resize(size,size).png().toBuffer()))
const header=Buffer.alloc(6+tiles.length*16)
header.writeUInt16LE(1,2);header.writeUInt16LE(tiles.length,4)
let pos=header.length
tiles.forEach((png,i)=>{
  const k=6+i*16,size=[16,32,48,64,128,0][i]
  header[k]=header[k+1]=size;header.writeUInt16LE(1,k+4);header.writeUInt16LE(32,k+6)
  header.writeUInt32LE(png.length,k+8);header.writeUInt32LE(pos,k+12);pos+=png.length
})
const icon=Buffer.concat([header,...tiles])

const instrument=debug?read('tests/v6/probe.js','utf8'):''
const bundle=await build({stdin:{contents:read('src/main.js','utf8')+'\n'+instrument,resolveDir:'src',sourcefile:'main.js'},bundle:true,format:'iife',write:false,minify:true,target:'chrome110',legalComments:'none'})
const script='window.TRACK_PREVIEWS='+JSON.stringify(thumbnails)+';window.ROAD_MAPS='+JSON.stringify(files)+';window.GARAGE_PACKS='+JSON.stringify(packs)+';'+bundle.outputFiles[0].text.replaceAll('</script','<\\/script')
const upstream=['apex-overdrive','apex-formula','slipstream','engine-sound-generator','turbo-kart-rally','postprocessing']
const credits=['assets/licenses/Authors.txt',...upstream.map(n=>'assets/licenses/'+n+'.txt'),'assets/audio/AssemblyScript.txt','assets/models/credits.md','assets/models/credits.json','assets/road/sources.md','node_modules/three/LICENSE','node_modules/@fontsource/russo-one/LICENSE','node_modules/@fontsource/rubik/LICENSE']
 .map(f=>f+'\n'+read(f,'utf8')).join('\n\n')
if(!debug){write(out+'TurboBublik6.ico',icon);write(out+'Лицензии.txt',credits+'\n\nMicrosoft WebView2\n'+read('assets/licenses/WebView2.txt','utf8'));write(out+'Модели Sketchfab.md',read('assets/models/credits.md'))}
const html=read('src/index.html','utf8')
 .replace('ICON_HERE',data('image/png',tiles[2]))
 .replace('STYLE_HERE',()=>css)
 .replace('GAME_HERE',()=>script)
 .replace('</body>',()=>'<!--\n'+credits.replaceAll('--','- -')+'\n-->\n</body>')
write(out+(debug?'verify.html':'TurboBublik.html'),html)
console.log('TurboBublik.html — '+(Buffer.byteLength(html)/1048576).toFixed(2)+' MiB')

