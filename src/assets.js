import * as T from 'three'
import {constructCar} from './coachbuilder.js'
import {cars} from './config.js'
const library=new Map(),PI=Math.PI
const from64=source=>Uint8Array.fromBase64?Uint8Array.fromBase64(source):Uint8Array.from(atob(source),c=>c.charCodeAt(0))
const defaults=(rgb,metal,rough)=>({color:rgb,metalness:metal,roughness:rough})
function material(id,i,src,textures){
  const [r,g,b,a]=src.base
  const type=src.name.toLowerCase(),map=textures[src.tex]
  const generic={color:new T.Color(r,g,b),roughness:Math.max(.21,Math.min(.84,src.rough)),metalness:Math.min(.78,src.metal),side:T.DoubleSide}
  if(map)generic.map=map
  let kind='',glazed=false
  const set=(hex,m=.3,r=.34)=>Object.assign(generic,defaults(hex,m,r))
  const glass=()=>{set(0x142434,.5,.13);delete generic.map;glazed=true}
  const lit=(color,intensity=.82)=>{set(color,.1,.25);Object.assign(generic,{emissive:color,emissiveIntensity:intensity})}
  const tail=()=>{lit(0xee0717,.46);kind='stop'}
  const body=()=>{set(0x0876ee,.54,.23);kind='paint';delete generic.map}
  if(id==='bmw'){
    if(i===0)body()
    if([1,4,13,21,25,26].includes(i))set(0x252731,.64,.294)
    if(i===16)glass()
    if(i===17||i===20)tail()
    if(i===18)lit(0xbde9ff)
    if(i===19){generic.transparent=true;generic.opacity=.22;generic.depthWrite=false}
    if(i===27)set(0x16181c,.04,.68)
    if(i===24)set(0xa6adba,.89,.23)
    if(src.alpha&&map){generic.alphaTest=.33}
    if(map&&!src.alpha)generic.metalness=.38
  }
  if(id==='audi'){
    if(i===0||i===1)body()
    if([2,4,5,7,9,26,28,29,31,40].includes(i))set(0x202126,.23,.54)
    if([3,6,15,16,19,23,32,35,41,42,49].includes(i))set(0xa6b1c2,.83,.26)
    if(i===25||i===39)glass()
    if([21,22].includes(i))tail()
    if(map)generic.metalness=.3
  }
  if(id==='amg'){
    if(i===1)body()
    if(i===26)glass()
    if(i===10||i===21||i===29)tail()
    if(i===20)set(0x141619,.022,.7)
    if([2,6,7,23].includes(i))set(0xaab4c3,.84,.25)
    if([3,4,17].includes(i))set(0x22242a,.42,.28)
    if([13,15,22].includes(i))lit(0xd0eeff)
    if(i===28){glass();generic.transparent=true;generic.opacity=.68;generic.depthWrite=false}
  }
  if(id==='gtr'){
    if(i===16)body()
    if(i===15)glass()
    if(i===24){glass();generic.transparent=true;generic.opacity=.14;generic.depthWrite=false}
    if([9,10,12].includes(i))tail()
    if([8,13,14].includes(i))lit(0xd0eeff)
    if([2,5,6,11,22,23].includes(i))set(0xa6b1c2,.81,.24)
    if([18,21,25].includes(i))set(0x12161a,.19,.59)
    if(i===17){set(0x22242a,.42,.28);delete generic.map}
    if(i===3){set(0x8791a0,.67,.29);delete generic.map}
    if(i===1||i===0)generic.roughness=.74
  }
  if(id==='fleet'||id==='services'){
    generic.roughness=.424;generic.metalness=.236
    if(type.includes('glass'))glass()
    if(type.includes('decal'))generic.alphaTest=.39
    if(type.includes('optics')){generic.emissive=new T.Color(.48,.48,.48);generic.emissiveMap=map}
    if(type.includes('body'))kind='tint'
  }
  if(id==='man'){
    if(i===6)body()
    if(i===9)glass()
    if(i===7)lit(0xffefd9)
    if(i===10)tail()
  }
  if(id==='tanker'){
    if(i===0)set(0xd3dce4,.71,.24)
    if(i===4)tail()
  }
  if(id==='pine'){
    const branch=i===0
    const mat=new T.MeshLambertMaterial({color:branch?0xf9ffed:0x594534,map:map||null,side:T.DoubleSide,alphaTest:branch?.39:0})
    mat.userData.shared=true
    return mat
  }
  if(id==='city'){
    generic.emissiveMap=textures[src.emissive];generic.emissive=new T.Color(0xffffff)
    generic.emissiveIntensity=1.6;generic.roughness=.36
  }
  if(id==='lod'){
    if(type==='paint')body()
    if(type==='glass')glass()
    if(type==='stop')tail()
    if(type==='chrome')set(0x939eaf,.75,.32)
    if(type==='head')lit(0xe4f6ff)
    if(type==='graphite')set(0x191c25,.29,.45)
  }
  const m=kind==='paint'&&id!=='lod'?new T.MeshPhysicalMaterial({...generic,clearcoat:1,clearcoatRoughness:.137,envMapIntensity:1.55}):new T.MeshStandardMaterial(generic)
  m.userData={kind,glazed,shared:true,index:i};m.name=src.name
  return m
}

async function unpack(input){
  const stream=new Blob([from64(input)]).stream().pipeThrough(new DecompressionStream('gzip'))
  const {models,id,materials,textures}=await new Response(stream).json()
  const images={}
  await Promise.all(Object.entries(textures).map(async([key,value])=>{
    const texture=await new T.TextureLoader().loadAsync('data:image/webp;base64,'+value)
    texture.colorSpace=T.SRGBColorSpace;texture.flipY=false
    texture.wrapS=texture.wrapT=T.RepeatWrapping;texture.anisotropy=4
    images[key]=texture
  }))
  const mats=materials.map((m,i)=>m&&material(id,i,m,images))
  for(const mdl of models){
    const sections=[]
    for(const {m,g,n,f,wide,data} of mdl.parts){
      const buf=from64(data)
      const geo=new T.BufferGeometry()
      const xyz=new Int16Array(buf.buffer,0,n*3),pos=new Float32Array(n*3)
      for(let j=0;j<xyz.length;j++)pos[j]=xyz[j]*f/32766
      geo.setAttribute('position',new T.BufferAttribute(pos,3))
      geo.setAttribute('normal',new T.BufferAttribute(new Int8Array(buf.buffer,n*6,n*3),3,true))
      const uv=buf.slice(n*9,n*13)
      geo.setAttribute('uv',new T.Float16BufferAttribute(new Uint16Array(uv.buffer),2))
      const ids=buf.slice(n*13)
      geo.setIndex(new T.BufferAttribute(wide?new Uint32Array(ids.buffer):new Uint16Array(ids.buffer),1))
      geo.computeBoundingBox();geo.computeBoundingSphere()
      if(!Number.isFinite(geo.boundingSphere.radius))throw Error('Invalid bounds: '+mdl.name)
      geo.userData.shared=true
      sections.push({geo,part:g,mat:mats[m]})
    }
    library.set(mdl.name,{sections,dimensions:mdl.dimensions,wheels:mdl.wheels})
    if(id==='fleet')splitWheels(mdl.name)
  }
}

// Comrade1280's traffic pack stores all four tyres in one mesh. Use the
// centres of their bounds to remove the small original parking angle, and
// split its index buffer at axle boundaries for the drivable versions.
function splitWheels(name){
  const model=library.get(name)
  const wheel=model.sections.find(s=>/^whee/i.test(s.mat.name))
  if(!wheel)return
  const positions=wheel.geo.attributes.position,indices=wheel.geo.index
  const pt=new T.Vector3(),bb=Array.from({length:4},()=>new T.Box3())
  const entries=[[],[],[],[]]
  for(let i=0;i<indices.count;i+=3){
    const a=indices.getX(i)
    const index=(positions.getZ(a)<0?0:2)+(positions.getX(a)>0?1:0)
    for(let k=0;k<3;k++){
      const id=indices.getX(i+k)
      entries[index].push(id)
      bb[index].expandByPoint(pt.fromBufferAttribute(positions,id))
    }
  }
  if(bb.some(box=>box.isEmpty()))return
  const hubs=bb.map(box=>box.getCenter(new T.Vector3()))
  const axis=hubs[2].clone().add(hubs[3]).sub(hubs[0]).sub(hubs[1])
  const yaw=-Math.atan2(axis.x,axis.z)
  const x=hubs.reduce((s,v)=>s+v.x,0)*.25
  if(Math.abs(yaw)<.15)for(const {geo} of model.sections){
    geo.translate(-x,0,0);geo.rotateY(yaw)
  }
  const parts=model.sections.filter(s=>s!==wheel)
  const wheels=entries.map((ids,i)=>{
    const geo=new T.BufferGeometry()
    for(const key in wheel.geo.attributes)geo.setAttribute(key,wheel.geo.attributes[key])
    geo.setIndex(ids)
    const bounds=new T.Box3()
    for(const id of ids)bounds.expandByPoint(pt.fromBufferAttribute(positions,id))
    geo.boundingBox=bounds;geo.boundingSphere=bounds.getBoundingSphere(new T.Sphere());geo.userData.shared=true
    parts.push({geo,part:i+1,mat:wheel.mat})
    const pivot=bounds.getCenter(new T.Vector3())
    return [pivot.x,pivot.y,pivot.z,(bounds.max.y-bounds.min.y)*.5]
  })
  library.set(name+'-race',{sections:parts,wheels,dimensions:model.dimensions})
}
export async function loadModels(payload){
  const originalOnly=!payload.bmw
  for(const name of Object.keys(payload)){
    await unpack(payload[name])
    delete payload[name]
  }
  for(const c of cars){
    if(!originalOnly&&(asset(c.asset+'-race')||asset(c.asset))){
      // The three stock traffic-derived bodies have no separate distant
      // mesh in the original LOD bundle. Give them a lightweight proxy.
      if(!asset(c.asset+'-lod'))library.set(c.asset+'-lod',constructCar(c,true))
      continue
    }
    // Keep traffic assets separate even if an old road-car key also has
    // a racing body. A public build can omit the branded packs entirely.
    library.set(c.asset+'-race',constructCar(c))
    library.set(c.asset+'-lod',constructCar(c,true))
  }
}
export const asset=name=>library.get(name)
export const allModels=()=>Array.from(library.keys())

export class Model extends T.Group{
  constructor(name){
    super()
    this.keyModel=name
    const model=asset(name)
    if(!model)throw Error('Missing model: '+name)
    this.dimensions=model.dimensions
    const body=this.body=new T.Group()
    this.add(body)
    const parts=[body]
    this.wheels=model.wheels.map(([x,y,z,radius])=>{
      const hub=new T.Group(),wheel=new T.Group(),shift=new T.Group()
      this.add(hub);hub.add(wheel);wheel.add(shift)
      hub.position.set(x,y,z);shift.position.set(-x,-y,-z);parts.push(shift)
      return {hub,wheel,radius,y,front:z<0}
    })
    this.localMaterials=new Map()
    for(const {geo,mat,part} of model.sections){
      let finish=mat
      const kind=mat.userData.kind
      if(kind){
        if(!this.localMaterials.has(kind)){
          const m=mat.clone();m.userData.shared=false;this.localMaterials.set(kind,m)
        }
        finish=this.localMaterials.get(kind)
      }
      const mesh=new T.Mesh(geo,finish)
      mesh.castShadow=!finish.transparent
      parts[part].add(mesh)
    }
    this.paint=this.localMaterials.get('paint')
    this.tint=this.localMaterials.get('tint')
    this.brakes=this.localMaterials.get('stop')
  }
  pose(p,t){
    this.body.rotation.z=p.roll||0
    this.body.rotation.x=p.nose||0
    this.body.position.y=(p.bounce||0)+.0025*Math.sin(t*21)*Math.min(1,(p.v||p.speed||0)/30)
    for(let i=0;i<this.wheels.length;i++){
      const w=this.wheels[i]
      w.hub.position.y=w.y+(p.wheelLift?.[i]||0)
      w.wheel.rotation.x=-(p.wheelTurn?.[i]??p.distance??0)/w.radius
      if(w.front)w.hub.rotation.y=-(p.wheelAngle??p.turn??0)
    }
    if(this.brakes)this.brakes.emissiveIntensity=p.braking>.1?2.45:.48
  }
  dispose(){for(const mat of this.localMaterials.values())mat.dispose()}
}
