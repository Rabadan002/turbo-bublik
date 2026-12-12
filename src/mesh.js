import * as T from 'three'
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js'
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js'
export const PI=Math.PI,TAU=PI*2
export const box=new T.BoxGeometry(),cyl=new T.CylinderGeometry(1,1,1,24)
export const orb=new T.SphereGeometry(1,22,14)
export const plane=new T.PlaneGeometry()
for(const geometry of [plane,box,cyl,orb])geometry.userData.shared=true
const shapes=new Map()
export function shape(id,fn){
  if(!shapes.has(id)){
    const value=fn()
    if(value.userData)value.userData.shared=true
    shapes.set(id,value)
  }
  return shapes.get(id)
}
export function round(w,h,d,r=.02,n=2){return shape(['rb',w,h,d,r,n].join(),()=>new RoundedBoxGeometry(w,h,d,n,r))}
export const ring=(r,t,n=48)=>shape('t'+[r,t,n],()=>new T.TorusGeometry(r,t,8,n))
export const gloss=(color,metalness=.3,roughness=.28)=>new T.MeshStandardMaterial({color,metalness,roughness,side:T.DoubleSide})
export const flat=(color,options={})=>new T.MeshBasicMaterial({color,side:T.DoubleSide,...options})
export function mesh(group,geo,mat,x=0,y=0,z=0,w=1,h=1,d=1,rx=0,ry=0,rz=0){
  const o=new T.Mesh(geo,mat);o.position.set(x,y,z);o.scale.set(w,h,d);o.rotation.set(rx,ry,rz,'YXZ')
  group.add(o);return o
}
export function line(g,material,points,r=.01,segments=12){
  const curve=new T.CatmullRomCurve3(points.map(([x,y,z])=>new T.Vector3(x,y,z)))
  return mesh(g,new T.TubeGeometry(curve,segments,r,6,false),material)
}
export function grid(nx,ny,fn){
  const pos=[],uv=[],idx=[]
  for(let i=0;i<=ny;i++)for(let j=0;j<=nx;j++){
    const xy=fn(j/nx,i/ny)
    pos.push(...xy);uv.push(j/nx,i/ny)
    if(i>0&&j>0){const k=i*(nx+1)+j;idx.push(k-nx-2,k-nx-1,k,k-nx-2,k,k-1)}
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(pos,3))
  geo.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geo.setIndex(idx);geo.computeVertexNormals()
  return geo
}
export function decal(draw,w=512,h=256){
  const c=document.createElement('canvas');c.width=w;c.height=h
  draw(c.getContext('2d'),w,h)
  const map=new T.CanvasTexture(c);map.colorSpace=T.SRGBColorSpace;map.anisotropy=8
  return map
}
export function softMap(){
  return shape('soft',()=>decal((ctx,w,h)=>{
    const gradient=ctx.createRadialGradient(w/2,h/2,0,w/2,h/2,w/2)
    gradient.addColorStop(0,'#ffffff')
    gradient.addColorStop(.24,'#ffffff90');gradient.addColorStop(.54,'#ffffff32');gradient.addColorStop(1,'#ffffff00')
    ctx.fillStyle=gradient;ctx.fillRect(0,0,w,h)
  },128,128))
}
export function glow(g,x,y,z,color,scale,opacity=.65){
  const spr=new T.Sprite(new T.SpriteMaterial({map:softMap(),depthWrite:false,blending:T.AdditiveBlending,color,transparent:true,opacity}))
  spr.layers.enable(3);spr.position.set(x,y,z);spr.scale.set(scale,scale,1);g.add(spr);return spr
}
export function shadow(g,x,y,z,width,length,opacity=.96){
  const tex=shape('shade',()=>decal((c,w,h)=>{
    for(let i=0;i<32;i++){
      const n=(32-i)/64
      c.fillStyle='rgba(0,0,0,.098)'
      c.beginPath();c.roundRect(w*n*.62,h*n*.48,w*(1-1.24*n),h*(1-.96*n),34);c.fill()
    }
  },256,256))
  return mesh(g,plane,new T.MeshBasicMaterial({map:tex,transparent:true,opacity,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-2}),x,y,z,width,length,1,-PI/2)
}
// Static components with the same finish share one draw call.
export function bake(group){
  const groups=new Map()
  for(const o of group.children.slice()){
    if(!o.isMesh||o.material.transparent||o.userData.dynamic) continue
    const m=o.material
    if(!groups.has(m))groups.set(m,[])
    o.updateMatrix()
    const geo=o.geometry.index?o.geometry.toNonIndexed():o.geometry.clone()
    geo.applyMatrix4(o.matrix)
    groups.get(m).push(geo)
    group.remove(o)
  }
  for(const [m,arr] of groups){
    const g=mergeGeometries(arr)
    mesh(group,g,m)
    for(const a of arr)a.dispose()
  }
}
