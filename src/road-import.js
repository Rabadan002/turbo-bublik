// Local road workshop. Input coordinates are east / north / height in
// metres in a project frame. They are never geocoded or sent anywhere.
import * as T from 'three'
import {routes,builtInCount} from './course.js'

const {min,max,abs,hypot,sin,cos,atan2,round,PI}=Math
function need(condition,message){if(!condition)throw Error(message)}
function number(v,lo,hi,title){
  need(Number.isFinite(v)&&v>=lo&&v<=hi,title+' — от '+lo+' до '+hi)
  return v
}
const dist=(a,b)=>hypot(a[0]-b[0],a[1]-b[1])
const lerp=(a,b,t)=>a+(b-a)*t
const mix=(a,b,t)=>a.map((v,i)=>lerp(v,b[i],t))

// A station samples the same source segment for all dimensions. The width
// field and height profile therefore remain attached to the right turn
// when a non-uniform survey is resampled at metre intervals.
function stations(points){
  const n=points.length,ds=[0]
  for(let i=0;i<n;i++)ds.push(ds[i]+dist(points[i],points[(i+1)%n]))
  const len=ds[n]
  const at=s=>{
    let lo=0,hi=n
    while(hi>lo+1){
      const m=(lo+hi)>>1
      if(ds[m]<=s)lo=m
      else hi=m
    }
    return mix(points[lo],points[(lo+1)%n],(s-ds[lo])/(ds[lo+1]-ds[lo]))
  }
  return {len,at}
}
function smooth(points,radius){
  const road=stations(points),n=round(road.len/2)
  need(n>=620&&n<=3600,'Длина исходной оси должна быть от 1,24 до 7,2 км')
  const sampled=Array.from({length:n},(_,i)=>road.at(road.len*i/n))
  const span=Math.ceil(radius*1.6),kernel=[]
  for(let j=-span;j<=span;j++)kernel.push(Math.exp(-.5*(j*2/radius)**2))
  const scale=1/kernel.reduce((a,b)=>a+b)
  const filtered=sampled.map((_,i)=>{
    const row=[0,0,0,0]
    for(let j=-span;j<=span;j++){
      const p=sampled[(i+j+n)%n],w=kernel[j+span]*scale
      for(let k=0;k<4;k++)row[k]+=p[k]*w
    }
    return row
  })
  return stations(filtered)
}
export function localRoad(doc){
  need(Array.isArray(doc?.points)&&doc.points.length>=6&&doc.points.length<=513,'Нужно 6–512 точек кольца')
  const points=doc.points.map((row,i)=>{
    const where='Точка '+(i+1)
    need(Array.isArray(row)&&row.length>=2&&row.length<=4,where+' — укажите [восток, север, высота, ширина]')
    const [x,north,y=0,width=24]=row
    number(x,-1e8,1e8,where+' · восток');number(north,-1e8,1e8,where+' · север')
    number(y,-1e4,1e4,where+' · высота');number(width,22,30,where+' · ширина')
    return [x,north,y,width]
  })
  if(dist(points.at(-1),points[0])<.001)points.pop()
  need(points.length>=6&&points.length<=512,'Нужно 6–512 разных точек')
  for(let i=0;i<points.length;i++){
    const d=dist(points[i],points[(i+1)%points.length])
    need(d>=2&&d<=1500,'Шаг оси у точки '+(i+1)+' должен быть от 2 до 1500 м')
  }
  const road=smooth(points,number(doc.smoothing??46,6,110,'Радиус сглаживания, м'))
  const length=4*round(road.len/4),tau=2*PI
  need(length>=1152&&length<=6400,'После сглаживания требуется кольцо 1,152–6,4 км')
  const X=new Float64Array(length+1),Z=X.slice(),Y=X.slice(),W=X.slice(),A=X.slice()
  const origin=road.at(0)
  for(let i=0;i<length;i++){
    const [x,n,y,w]=road.at(i*road.len/length)
    X[i]=x-origin[0];Z[i]=origin[1]-n;Y[i]=y-origin[2];W[i]=w
  }
  W[length]=W[0]
  for(let i=0;i<=length;i++){
    const a=(i+4)%length,b=(i+length-4)%length
    const raw=atan2(X[a]-X[b],Z[b]-Z[a])
    A[i]=raw+(i?round((A[i-1]-raw)/tau)*tau:0)
    if(i){
      need(abs(Y[i]-Y[i-1])<.125,'Уклон больше 12,5% около '+i+' м. Выровняйте высоты')
      need(abs(A[i]-A[i-1])<1/42,'Малый радиус около '+i+' м. Увеличьте smoothing или скруглите поворот')
      need(abs(W[i]-W[i-1])<.12,'Резкое сужение у '+i+' м')
    }
  }
  for(let i=0;i<length;i+=6)for(let j=i+102;j<length+i-98&&j<length;j+=6){
    need((X[i]-X[j])**2+(Z[i]-Z[j])**2>=64**2,'Участки '+i+' м и '+j+' м слишком близко. Импортируйте отдельное кольцо без пересечений')
  }
  const title=String(doc.title??'Моя трасса').replace(/[^а-яёa-z0-9 ._–-]/gi,'').trim().slice(0,27)||'Моя трасса'
  const path={X,Z,Y,W,A,turn:A[length]-A[0]}
  return {title,imported:true,length,sprintLength:length,time:'День',sky:'alps_field',
    ground:0x7f9849,side:0x615855,accent:0x41e7cb,path}
}

// A deliberately narrow GLB reader for static BIM geometry. No fetch,
// plug-ins, URI handlers, user scripts, textures, animation or metadata.
export function readBuilding(input){
  const fail='Нужен GLB 2.0 с обычной треугольной сеткой без сжатия и внешних файлов'
  need(input instanceof ArrayBuffer&&input.byteLength>=48&&input.byteLength<=32*1024*1024,fail)
  const view=new DataView(input),u32=i=>view.getUint32(i,true)
  need(u32(0)===0x46546c67&&u32(4)===2&&u32(8)===input.byteLength&&u32(16)===0x4e4f534a,fail)
  const n=u32(12),start=28+n
  need(n<4*1024*1024&&start<=input.byteLength&&u32(start-4)===0x004e4942&&start+u32(start-8)===input.byteLength,fail)
  const json=JSON.parse(new TextDecoder().decode(new Uint8Array(input,20,n)))
  need(json?.asset?.version==='2.0'&&json.buffers?.length===1&&!json.buffers[0].uri&&!json.extensionsRequired?.length,fail)
  need(!json.images?.some(image=>image.uri)&&!json.skins?.length&&json.nodes?.length<8192,fail)
  const count=u32(start-8)
  const get=(id,vertices)=>{
    const a=json.accessors?.[id],b=json.bufferViews?.[a?.bufferView],width=vertices?3:1
    need(a&&b&&b.buffer===0&&!a.sparse&&!b.extensions&&a.type===(vertices?'VEC3':'SCALAR'),fail)
    need(vertices?a.componentType===5126:[5121,5123,5125].includes(a.componentType),fail)
    const bytes=a.componentType===5121?1:a.componentType===5123?2:4
    const skip=b.byteStride??bytes*width,offset=a.byteOffset??0,base=b.byteOffset??0
    need([skip,offset,base,b.byteLength,a.count].every(v=>Number.isSafeInteger(v)&&v>=0),fail)
    need(skip>=bytes*width&&base+b.byteLength<=count&&a.count>0&&a.count<=600000&&
      offset+(a.count-1)*skip+width*bytes<=b.byteLength,fail)
    const read=vertices?'getFloat32':bytes===1?'getUint8':bytes===2?'getUint16':'getUint32'
    return {count:a.count,at:(i,k=0)=>view[read](start+base+offset+i*skip+k*bytes,true)}
  }
  const xyz=[],color=[],bounds=new T.Box3(),pt=new T.Vector3(),seen=new Set()
  const visit=(id,parent,depth)=>{
    need(depth<64&&Number.isInteger(id)&&json.nodes[id]&&!seen.has(id),fail)
    seen.add(id)
    const obj=json.nodes[id]
    need(!obj.extensions,fail)
    const mat=new T.Matrix4()
    if(obj.matrix)mat.fromArray(obj.matrix)
    else mat.compose(
      new T.Vector3().fromArray(obj.translation??[0,0,0]),
      new T.Quaternion().fromArray(obj.rotation??[0,0,0,1]),
      new T.Vector3().fromArray(obj.scale??[1,1,1]))
    mat.premultiply(parent)
    need(mat.elements.every(Number.isFinite),fail)
    if(obj.mesh!=null){
      const mesh=json.meshes?.[obj.mesh]
      need(Array.isArray(mesh?.primitives),fail)
      for(const prim of mesh.primitives){
        need((prim.mode??4)===4&&!prim.extensions,fail)
        const pos=get(prim.attributes?.POSITION,true)
        const idx=prim.indices==null?null:get(prim.indices,false)
        const n=idx?.count??pos.count
        need(n%3===0&&xyz.length/3+n<=600000,'Ограничение модели — 200 000 треугольников')
        const tint=json.materials?.[prim.material]?.pbrMetallicRoughness?.baseColorFactor??[.68,.74,.81,1]
        need(Array.isArray(tint)&&tint.length>=3&&tint.every(v=>Number.isFinite(v)&&v>=0&&v<=1),fail)
        for(let i=0;i<n;i++){
          const j=idx?idx.at(i):i
          need(j<pos.count,fail)
          pt.set(pos.at(j),pos.at(j,1),pos.at(j,2)).applyMatrix4(mat)
          need(Number.isFinite(pt.x+pt.y+pt.z)&&max(abs(pt.x),abs(pt.y),abs(pt.z))<1e8,fail)
          bounds.expandByPoint(pt)
          xyz.push(pt.x,pt.y,pt.z);color.push(tint[0],tint[1],tint[2])
        }
      }
    }
    for(const child of obj.children??[])visit(child,mat,depth+1)
  }
  const scene=json.scenes?.[json.scene??0]
  need(scene?.nodes?.length,fail)
  for(const id of scene.nodes)visit(id,new T.Matrix4(),0)
  need(xyz.length>0,fail)
  const ctr=bounds.getCenter(new T.Vector3()),size=bounds.getSize(new T.Vector3())
  for(let i=0;i<xyz.length;i+=3){xyz[i]-=ctr.x;xyz[i+1]-=bounds.min.y;xyz[i+2]-=ctr.z}
  return {xyz:new Float32Array(xyz),color:new Float32Array(color),size}
}
function place(route,model,options={}){
  const scale=number(options.scale??1,.0001,100,'Масштаб GLB')
  const s=round(number(options.s??144,0,route.length-1,'Положение GLB, м'))
  const sign=options.side===-1?-1:1
  const gap=number(options.gap??12,3,68,'Отступ за оградой, м')
  const yaw=number(options.yaw??0,-360,360,'Угол в градусах')
  const radius=hypot(model.size.x,model.size.z)*scale*.5
  need(radius<=65&&radius>=.1&&model.size.y*scale<=180,'Проверьте масштаб. Диагональ до 130 м, высота до 180 м')
  const {X,Y,Z,A,W}=route.path
  const u=sign*(W[s]*.5+2.45+gap+radius),angle=A[s]
  const x=X[s]+u*cos(angle),z=Z[s]+u*sin(angle)
  for(let i=0;i<route.length;i+=2){
    need(hypot(x-X[i],z-Z[i])>radius+W[i]*.5+4,'Модель попадает на дорогу. Измените landmark.s, gap или side')
  }
  route.building={...model,s,x,y:Y[s]-.27,z,scale,rotation:-angle+yaw*PI/180,radius}
}
export async function importRoad(jsonFile,glbFile){
  need(jsonFile?.size>0&&jsonFile.size<=256*1024,'Выберите JSON-файл до 256 КБ')
  let doc
  try{doc=JSON.parse((await jsonFile.text()).replace(/^\uFEFF/,''))}catch{throw Error('Не удалось прочитать JSON дороги')}
  const route=localRoad(doc)
  if(glbFile){
    need(glbFile.size>0&&glbFile.size<=32*1024*1024,'Выберите GLB до 32 МБ')
    place(route,readBuilding(await glbFile.arrayBuffer()),doc.landmark)
  }
  // Atomic replacement: keep the previous working road on a parsing error.
  routes[builtInCount]=route
  return builtInCount
}

