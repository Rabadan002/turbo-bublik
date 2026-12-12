import {readFileSync as read,writeFileSync,mkdirSync} from 'node:fs'
import {createHash} from 'node:crypto'
import {performance} from 'node:perf_hooks'
import assert from 'node:assert/strict'
import {cars,preferredPaint,paints,routes,Course} from '../../src/config.js'
import {constructCar} from '../../src/coachbuilder.js'
import {importRoad,localRoad,readBuilding} from '../../src/road-import.js'
import {Race} from '../../src/race.js'

const check={cars:[],routes:[],events:[],importChecks:{}}
const hash=arr=>createHash('sha256').update(arr).digest('hex')
const near=(x,y)=>assert(Math.abs(x-y)<1e-6,`${x} != ${y}`)
assert.equal(cars.length,20)
assert.equal(new Set(cars.map(c=>c.asset)).size,20)
assert.equal(new Set(cars.map(c=>c.name)).size,20)
for(const [id,c] of cars.entries()){
  assert(Number.isInteger(paints[preferredPaint(id)]))
  assert.equal(c.gears.length,7)
  const item={id,asset:c.asset}
  for(const field of ['hi','lo']){
    const model=constructCar(c,field==='lo')
    const {wheels,sections,dimensions}=model
    assert.deepEqual(dimensions,[c.width,c.height,c.length])
    assert.equal(wheels.length,4)
    near(wheels[2][2]-wheels[0][2],c.wb)
    wheels.forEach(([x,y,z,r])=>{
      assert(r>0&&Math.abs(z)+r<c.length*.5&&Math.abs(x)<c.width*.5)
      near(y,r)
    })
    for(const kind of ['paint','stop'])assert(sections.some(o=>o.mat.userData.kind===kind))
    assert(sections.some(o=>o.mat.userData.glazed))
    let tris=0
    for(const {geo} of sections){
      for(const field of Object.values(geo.attributes))assert(field.array.every(Number.isFinite))
      assert(geo.index.array.every(v=>v<geo.attributes.position.count))
      tris+=geo.index.count/3
      assert(geo.boundingBox.min.y>-.005)
      assert(geo.boundingBox.max.y<c.height+.1)
      assert(geo.boundingBox.max.z<c.length*.5+.1)
      assert(geo.boundingBox.min.z>-c.length*.5-.1)
    }
    const paint=sections.find(o=>o.mat.userData.kind==='paint').geo
    item[field]={tris,parts:sections.length,geometry:hash(paint.attributes.position.array)}
  }
  assert(item.lo.tris*2<item.hi.tris)
  check.cars.push(item)
}
assert.equal(new Set(check.cars.map(c=>c.hi.geometry)).size,20)
assert.equal(routes.length,11)
const map=read('docs/road6.json'),doc=JSON.parse(map)
const landmark=read('docs/road6.glb')
const sample=await importRoad(new Blob([map]),new Blob([landmark]))
assert.equal(sample,11)
const local=routes[sample]
assert(local.imported&&local.building)
const invalid=[
  {...doc,points:[[0,0],[1,1]]},
  {...doc,points:[...doc.points.slice(0,6),[0,0],...doc.points.slice(6)]},
  {...doc,points:[[0,0,50,5],...doc.points.slice(1)]},
  {...doc,points:[[0,0,509],...doc.points.slice(1)]},
  {...doc,points:[[NaN,0],...doc.points.slice(1)]},
  {...doc,smoothing:0}
]
for(const bad of invalid)assert.throws(()=>localRoad(bad))
assert(!localRoad({...doc,title:'<foo>"&'}).title.includes('<'))
const mutated=Buffer.from(landmark)
mutated.writeUInt32LE(0x42494e41,0)
assert.throws(()=>readBuilding(mutated.buffer.slice(mutated.byteOffset,mutated.byteOffset+mutated.length)))
await assert.rejects(importRoad(new Blob([map]),new Blob([mutated])))
assert.equal(routes[sample],local)
const glb=JSON.parse(landmark.subarray(20,20+landmark.readUInt32LE(12)))
const corrupt=mutate=>{
  const json=structuredClone(glb)
  mutate(json)
  const text=Buffer.from(JSON.stringify(json)),head=Buffer.from(landmark.subarray(0,20))
  const out=Buffer.concat([head,text,landmark.subarray(20+landmark.readUInt32LE(12))])
  out.writeUInt32LE(out.length,8);out.writeUInt32LE(text.length,12)
  return out.buffer.slice(out.byteOffset,out.byteOffset+out.length)
}
const glbErrors=[
  x=>{x.buffers[0].uri='remote.bin'},
  x=>{x.nodes[0].children.push(0)},
  x=>{x.accessors[0].count=700000},
  x=>{x.bufferViews[0].byteOffset=9000},
  x=>{x.images=[{uri:'remote.png'}]}
]
for(const mutate of glbErrors)assert.throws(()=>readBuilding(corrupt(mutate)))
check.importChecks={length:local.length,triangles:local.building.xyz.length/9,
  rejectedRoads:invalid.length,rejectedGLBs:glbErrors.length+1,sourceSha256:hash(map),buildingSha256:hash(landmark)}
for(let i=0;i<3;i++){
  const sprint=new Course(i,{loop:false}),circuit=new Course(i+8,{loop:true})
  assert(!sprint.loop&&circuit.loop&&sprint.path!==circuit.path)
  assert.equal(sprint.path.A.length,11633)
}
for(const [i,r] of routes.entries()){
  const c=new Course(i,{loop:true})
  const length=r.length
  assert(c.loop)
  const stats={id:i,length,maxGrade:0,maxBend:0,narrowest:Infinity,closestNonLocal:Infinity}
  const start=c.at(0),end=c.at(length)
  for(const k of ['x','y','z'])near(start[k],end[k])
  for(const [a,b] of [[c.heading(0),c.heading(length)-c.path.turn],[c.edge(0),c.edge(length)],[c.slope(0),c.slope(length)]])near(a,b)
  for(let s=0;s<length;s++){
    const p=c.at(s),next=c.at(s+1)
    const gap=Math.hypot(next.x-p.x,next.z-p.z)
    assert(gap>.985&&gap<1.015)
    const bend=Math.abs(c.curve(s))
    assert(bend<1/40)
    stats.maxGrade=Math.max(stats.maxGrade,Math.abs(c.slope(s)))
    stats.maxBend=Math.max(stats.maxBend,bend)
    stats.narrowest=Math.min(stats.narrowest,c.edge(s)*2)
    assert(c.edge(s)>10.91)
    assert(Number.isFinite(p.x+p.y+p.z))
    for(const d of [-1,1]){
      const wall=c.rail(s,d)
      assert(wall>c.edge(s)+1)
      assert(wall*bend<.6)
    }
    if(s%6===0)for(let q=s+102;q<length&&q<length+s-98;q+=6){
      const other=c.at(q)
      const dist=Math.hypot(other.x-p.x,other.z-p.z)
      stats.closestNonLocal=Math.min(stats.closestNonLocal,dist)
      assert(dist>Math.max(c.rail(s,1),c.rail(s,-1))+Math.max(c.rail(q,1),c.rail(q,-1))+2)
    }
  }
  assert(stats.maxGrade<.125)
  check.routes.push(stats)
}
if(!process.argv.includes('--geometry')){
  for(let id=8;id<=11;id++)for(const weather of [1,2,3]){
    const started=performance.now()
    const ids=[(id-8)*3+6+weather,(id-8)*3+7+weather]
    const players=ids.map((car,player)=>({player,car,steering:0,paint:preferredPaint(car)}))
    const race=new Race({players,mode:4,track:id,weather,laps:1,traffic:weather===2?3:1})
    assert.equal(race.rivals.length,13)
    assert.equal(race.players.length,2)
    assert.equal(new Set(race.grid.map(x=>x.driver)).size,15)
    for(const car of race.grid){
      assert(Math.abs(car.u)+car.width/2<race.course.edge(car.s))
      for(const other of race.grid)if(other!==car){
        assert(Math.abs(car.s-other.s)>(car.len+other.len)/2||Math.abs(car.u-other.u)>(car.width+other.width)/2)
      }
    }
    const cmds=[{gas:.77},{gas:.93}]
    let maxTilt=0
    while(!race.finished&&race.time<360){
      race.update(1/30,cmds)
      if(race.tick%60===0)for(const car of race.grid){
        assert(Number.isFinite(car.v+car.u+car.s+car.roll+car.heading))
        maxTilt=Math.max(maxTilt,Math.abs(car.roll))
      }
    }
    assert(race.finished&&race.players.every(p=>p.finished>0),'Timeout on '+id+' / '+weather)
    const event={id,weather,traffic:race.traffic.length,humans:race.players.map(p=>({model:p.model,rank:p.rank,finish:p.finished})),
      botsAtFinish:race.rivals.filter(p=>p.finished>0).length,maxTilt,wallMs:Math.round(performance.now()-started)}
    check.events.push(event)
    console.log(JSON.stringify(event))
  }
}
mkdirSync('qa/v6',{recursive:true})
const name=process.argv.includes('--geometry')?'content-geometry':'content'
writeFileSync('qa/v6/'+name+'.json',JSON.stringify(check,null,2))
console.log('PASS',check.cars.length,'cars,',check.routes.length,'rings,',check.events.length,'full races')

