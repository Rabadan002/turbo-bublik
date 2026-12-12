// Original synthetic station, with instanced static components in a single
// GLB. The geometry is a standard unit box, all placement lives on nodes.
import {writeFileSync} from 'node:fs'
import {BoxGeometry,Color} from 'three'
const colors=[0xd46934,0xf5ebbf,0x325671,0x417469,0x6a4b39,0xf5a041,0x81979d,0x273b4d]
const cube=new BoxGeometry().toNonIndexed(),pos=cube.attributes.position.array
const binary=Buffer.from(pos.buffer)
const model={
  asset:{version:'2.0',generator:'Turbo Bublik · Station'},
  scene:0,scenes:[{nodes:[0]}],nodes:[{name:'Station',children:[]}],
  materials:colors.map(color=>({pbrMetallicRoughness:{baseColorFactor:[...new Color(color).toArray(),1]}})),
  meshes:colors.map((_,material)=>({primitives:[{attributes:{POSITION:0},material}]})),
  buffers:[{byteLength:binary.length}],bufferViews:[{buffer:0,byteLength:binary.length}],
  accessors:[{bufferView:0,componentType:5126,type:'VEC3',count:pos.length/3,min:[-.5,-.5,-.5],max:[.5,.5,.5]}]
}
const add=(mesh,x,y,z,w,h,d,angle=0)=>{
  const rotation=[0,0,Math.sin(angle/2),Math.cos(angle/2)]
  model.nodes[0].children.push(model.nodes.length)
  model.nodes.push({mesh,translation:[x,y,z],rotation,scale:[w,h,d]})
}
add(6,0,.7,0,39,1.4,19)
add(0,0,6,0,35,10,11)
for(const side of [-1,1]){
  for(let i=0;i<5;i++){
    const x=(6.8+2.3*i)*side
    for(const level of [3.8,8.35])add(2,x,level,0,1.8,3.8,11.31)
    add(1,x,5.86,0,2.38,.26,11.54)
    for(const d of [-1,1])add(1,x-1.09,5.97,d*5.61,.39,9.79,.49)
  }
  add(3,10.8*side,11.28,0,15.2,.69,12.58)
  for(const z of [-8,8]){
    add(1,10.8*side,6.11,z,16.3,.57,4.27)
    for(const x of [6.8,11.75,16.7])add(4,x*side,3.63,z,.32,4.87,.32)
  }
}
add(1,0,9,0,10,16,13)
add(2,0,5.47,0,7.23,8.6,13.2)
for(let i=-2;i<=2;i++)add(4,1.46*i,5.47,0,.138,8.82,13.33)
add(0,0,15.2,0,8.58,11.63,9.91)
add(3,0,21.13,0,10.25,.737,11.65)
for(let i=0;i<=7;i++)add(3,0,21.68+i*.52,0,9-i,.54,10-i)
add(5,0,26.741,0,.221,3.34,.221)
for(let i=0;i<6;i++)add(5,0,16.07,0,.23,5.87,10.27,Math.PI*i/6)
for(let i=-1;i<=1;i++)add(1,0,16.07,0,2.58,4.1,10.31,Math.PI*i/3)
add(7,0,16.74,0,.134,1.34,10.4)
add(7,.47,15.76,0,1.25,.145,10.4,-.54)
const raw=JSON.stringify(model),padding=(4-Buffer.byteLength(raw)%4)%4
const json=Buffer.from(raw+' '.repeat(padding))
const header=Buffer.alloc(20),chunk=Buffer.alloc(8)
;[0x46546c67,2,json.length+binary.length+28,json.length,0x4e4f534a].forEach((value,i)=>header.writeUInt32LE(value,4*i))
chunk.writeUInt32LE(binary.length,0);chunk.writeUInt32LE(0x004e4942,4)
writeFileSync('docs/road6.glb',Buffer.concat([header,json,chunk,binary]))
