import {createHash} from 'node:crypto'
import {createReadStream,readFileSync as read,writeFileSync as write,mkdirSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import {resolve} from 'node:path'
import assert from 'node:assert/strict'
import {edition} from '../../src/drivers.js'

const movie='previews/TurboBublik6.mp4'
const report=JSON.parse(read('qa/v6/movie.json','utf8'))
assert.equal(report.variant,edition.public?'public':'local')
const folder='temp/v6/movie-'+report.variant
mkdirSync(folder,{recursive:true})
const hash=createHash('sha256')
for await(const chunk of createReadStream(movie))hash.update(chunk)
assert.equal(hash.digest('hex'),report.sha256)
const ff=resolve('node_modules/@ffmpeg-installer/win32-x64/ffmpeg.exe')
const inspect=spawnSync(ff,['-hide_banner','-y','-threads','2','-i',movie,
  '-filter_complex','[0:v]scale=320:180,blackdetect=d=.12:pix_th=.04,freezedetect=n=-60dB:d=1.5,split[check][thumb];[thumb]fps=1/3,tile=5x8[sheet];[0:a]volumedetect[audio]',
  '-map','[check]','-map','[audio]','-f','null','-','-map','[sheet]','-frames:v','1','-q:v','3',folder+'/review.jpg'],
  {windowsHide:true,encoding:'utf8'})
const log=inspect.stderr
assert.equal(inspect.status,0,log.slice(-900))
const result={
  sha256:report.sha256,
  video:log.match(/Video: h264[^\n]+/)?.[0].trim(),
  audio:log.match(/Audio: aac[^\n]+/)?.[0].trim(),
  frames:Number(Array.from(log.matchAll(/frame=\s*(\d+)/g)).at(-1)?.[1]),
  duration:report.duration,
  meanDb:Number(log.match(/mean_volume: ([-.\d]+)/)?.[1]),
  peakDb:Number(log.match(/max_volume: ([-.\d]+)/)?.[1]),
  black:Array.from(log.matchAll(/black_start:([.\d]+) black_end:([.\d]+)/g),m=>[+m[1],+m[2]]),
  stills:Array.from(log.matchAll(/freeze_start: ([.\d]+)/g),m=>+m[1])
}
console.log(result)
assert(result.video?.includes('1920x1080')&&result.video.includes('30 fps'))
assert(result.audio?.includes('44100 Hz')&&result.audio.includes('stereo'))
assert.equal(result.frames,report.frames)
assert(result.duration>=60&&result.duration<=120&&result.peakDb<0)
assert.deepEqual(result.black,[])
write('qa/v6/movie-media.json',JSON.stringify(result,null,2))
