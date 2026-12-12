import {Race} from '../../src/race.js'
import {profiles} from '../../src/config.js'
import assert from 'node:assert/strict'
for(const mode of [0,1,2,3,4]){
 const r=new Race({mode:8,track:0,car:1,steering:mode,...profiles[mode]})
 for(let i=0;i<120;i++)r.update(1/120,{brake:1})
 assert(r.p.reverse)
 const stop=r.p.s
 for(let i=0;i<1320;i++)r.update(1/120,{})
 if(!mode)assert(!r.p.reverse&&r.p.s>stop+50)
 else assert(r.p.reverse)
 console.log('profile',mode,'after L2 release',r.p.s.toFixed(2),r.p.reverse)
}
