import * as T from 'three'
import {box,flat,cyl,plane,shape,decal,PI} from './mesh.js'
import {random} from './config.js'

const {abs,cos,sin,atan2,asin,min,max}=Math
const pins=[-1,1]
export const solid=new T.MeshLambertMaterial({side:T.DoubleSide})
export const lit=flat(0xffffff)
export const post=new T.CylinderGeometry(1,1,1,10)
export const tip=new T.CylinderGeometry(.56,1,1,12)
export const basalt=shape('basalt',()=>{
  const geometry=new T.IcosahedronGeometry(1,1),v=geometry.attributes.position
  for(let i=0;i<v.count;i++){
    const x=v.getX(i),y=v.getY(i),z=v.getZ(i)
    const r=1+.101*sin(7*x+1.4*z)+.045*sin(y*12+z*13)
    v.setXYZ(i,x*r,y*r,z*r)
  }
  geometry.computeVertexNormals()
  return geometry
})
// One instance buffer per material and shape per sector, including the
// lights on the rails. Save the original transforms only during assembly.
export class Batch{
  constructor(root,course){
    this.root=root;this.c=course;this.buckets=new Map();this.tmp=new T.Object3D()
  }
  put(geo,mat,p,w,h,d,color,ang=0,rx=0,rz=0){
    const key=geo.id+'_'+mat.id
    if(!this.buckets.has(key))this.buckets.set(key,{geo,mat,items:[]})
    const t=this.tmp
    t.position.copy(p);t.rotation.set(rx,ang,rz,'YXZ');t.scale.set(w,h,d);t.updateMatrix()
    this.buckets.get(key).items.push([t.matrix.clone(),new T.Color(color)])
  }
  span(a,b,w,h,color,material=solid){
    const v=new T.Vector3().subVectors(b,a),p=new T.Vector3().addVectors(a,b).multiplyScalar(.5)
    const length=v.length()
    this.put(box,material,p,w,h,length+.035,color,-atan2(v.x,-v.z),asin(v.y/length))
  }
  bake(){
    for(const {geo,mat,items} of this.buckets.values()){
      const batch=new T.InstancedMesh(geo,mat,items.length)
      for(let i=0;i<items.length;i++){
        batch.setMatrixAt(i,items[i][0]);batch.setColorAt(i,items[i][1])
      }
      batch.castShadow=this.c.quality>0&&(mat===solid||mat.alphaTest>0&&this.c.quality===2)
      if(mat===lit||mat.userData.neon)batch.layers.enable(3)
      batch.receiveShadow=mat===solid
      if(geo===box||geo===post||mat.alphaTest>0)batch.layers.enable(1)
      this.root.add(batch)
    }
  }
}

export const panel=(name,fn,w=1024,h=256)=>shape('track-sign-'+name,()=>{
  const map=decal(fn,w,h)
  map.anisotropy=4;map.userData.shared=true
  const mat=new T.MeshBasicMaterial({map,side:T.DoubleSide})
  mat.userData.shared=true;mat.userData.neon=name.startsWith('neon')
  return mat
})
const district=['МАЯК','ПЕРЕВАЛ','ЦЕНТР','ТЕРМИНАЛ','МАГИСТРАЛЬ','СОСНОВКА','КАНЬОН','ОЗЕРО','БУХТА','ПРОЛИВ','РАТУША','ПОЛИГОН']
export function gantry(b,c,s,text,kind='district'){
  const yaw=-c.heading(s),left=c.rail(s,-1)+.72,right=c.rail(s,1)+.72
  const center=(right-left)*.5,width=left+right
  const finish=kind==='line',gate=kind==='gate',bypass=kind==='fork'
  const color=finish?0xffc42b:gate?0x48f8ff:bypass?0xffc234:c.accent
  const steel=c.night?0x434a5c:0x626e80
  for(const d of pins){
    const u=d<0?-left:right
    b.put(box,solid,c.at(s,u,3.54),.31,7.44,.37,steel,yaw)
    b.put(box,solid,c.at(s,u,.54),.86,1.29,.94,0x999faa,yaw)
    b.put(box,lit,c.at(s-.24,u,3.71),.079,6.63,.085,color,yaw)
  }
  b.put(box,solid,c.at(s,center,6.52),width,.42,.51,steel,yaw)
  if(kind==='district')text=district[c.id]
  const boardW=finish?22:gate?15:bypass?11:12
  const m=panel(kind+text+(bypass?c.split.side:''),(ctx,w,h)=>{
    ctx.fillStyle=finish?'#10131c':gate?'#07394c':bypass?'#141c2c':'#074f44'
    ctx.fillRect(0,0,w,h)
    ctx.fillStyle=finish?'#ffcd31':gate?'#50f8ff':bypass?'#ffba22':'#e9fffb'
    ctx.fillRect(0,0,w,8);ctx.fillRect(0,h-8,w,8)
    ctx.textAlign='center';ctx.textBaseline='middle'
    ctx.font=finish?'italic 155px Russo, Arial Black':'bold 112px Arial'
    ctx.fillText(text,w/2,h*.54,w*.66)
    if(finish){
      for(const d of [0,w-288])for(let i=0;i<5;i++)for(let j=0;j<4;j++)if((i+j)%2===0)ctx.fillRect(i*56+d,j*56,56,56)
    }else{
      for(const x of [126,w-126]){
        ctx.save();ctx.translate(x,112)
        if(bypass)ctx.rotate(c.split.side*.61)
        ctx.lineWidth=19;ctx.strokeStyle=gate?'#50f8ff':bypass?'#ffba22':'#ecfff6';ctx.beginPath()
        ctx.moveTo(0,69);ctx.lineTo(0,-65);ctx.moveTo(-54,-8);ctx.lineTo(0,-63);ctx.lineTo(54,-8);ctx.stroke()
        ctx.restore()
      }
    }
  },finish?2048:1440,224)
  const x=bypass?c.split.side*8:finish||gate?0:4.7
  const boardH=finish?2.36:2.08
  const face=c.at(s,x,6.57)
  b.put(box,solid,face,boardW+.1,boardH+.08,.62,0x263244,yaw)
  face.x+=sin(yaw)*.34;face.z+=cos(yaw)*.34
  b.put(plane,m,face,boardW,boardH,1,0xffffff,yaw)
  // Reverse-view backplate, with chevrons instead of mirrored Cyrillic.
  const back=panel('reverse',(ctx,w,h)=>{
    ctx.fillStyle='#182331';ctx.fillRect(0,0,w,h)
    ctx.fillStyle='#7d8a97'
    for(let i=0;i<32;i++)ctx.fillRect(i*w/32,0,3,h)
    ctx.fillStyle='#ffba32'
    for(let i=0;i<11;i++){
      const x=w/11*(i+.1)
      ctx.beginPath()
      for(const [a,b] of [[0,.09],[.28,.09],[.77,.5],[.28,.91],[0,.91],[.49,.5]])ctx.lineTo(x+a*w/11,b*h)
      ctx.fill()
    }
  },1024,128)
  face.x-=sin(yaw)*.68;face.z-=cos(yaw)*.68
  b.put(plane,back,face,boardW,boardH,1,0xb5b9c9,yaw+PI)
  if(finish||gate||bypass){
    b.put(box,lit,c.at(s,center,6.14),width+.12,.12,.17,color,yaw)
    if(finish){
      b.put(box,solid,c.at(s,0,4.91),6.02,.72,.26,0x141820,yaw)
      for(const d of pins)b.put(box,solid,c.at(s,2.38*d,5.49),.15,.88,.17,0x303948,yaw)
      for(let i=-2;i<=2;i++){
        b.put(box,solid,c.at(s-.22,1.2*i,4.91),.98,.65,.16,0x181b24,yaw)
        b.put(box,lit,c.at(s-.33,1.2*i,4.93),.82,.33,.06,0x3effb9,yaw)
      }
    }
  }
}
function warning(b,c,s,d){
  const arrow=panel('chevron'+d,(ctx,w,h)=>{
    ctx.fillStyle='#151a20';ctx.fillRect(0,0,w,h);ctx.fillStyle='#ffcb22'
    if(d>0){ctx.translate(w,0);ctx.scale(-1,1)}
    for(let j=0;j<2;j++){
      ctx.beginPath();const xx=j*w*.5
      for(const [x,y] of [[.03,.04],[.27,.04],[.47,.5],[.27,.96],[.03,.96],[.23,.5]])ctx.lineTo(xx+x*w,y*h)
      ctx.fill()
    }
  },512,256)
  const yaw=-c.heading(s)+.31*d
  const u=d*(c.rail(s,d)+1.08)
  b.put(plane,arrow,c.at(s,u,1.934),2.519,1.318,1,0xffffff,yaw)
  b.put(post,solid,c.at(s,u,.718),.058,1.48,.058,0x414653,yaw)
}
function bridge(b,c,s){
  const yaw=-c.heading(s)
  for(const d of pins){
    const u=d*(c.rail(s,d)+1.81)
    b.put(box,solid,c.at(s,u,14),1.43,45,2.38,0xc0c5d2,yaw)
    b.put(box,solid,c.at(s,u-2.7*d,29.3),1.29,15.46,2.135,0xb6bbc1,yaw,0,d*.362)
    b.put(box,lit,c.at(s,u,36.64),1.345,.237,1.983,0xff5322,yaw)
    for(let i=1;i<=9;i++)for(const dir of pins){
      const t=s+dir*(6.8+i*5.25)
      b.span(c.at(s,u,22+i*1.53),c.at(t,d*(c.rail(t,d)+1.36),1),.093,.093,0xd7d8d6)
    }
  }
  const span=c.rail(s)*2
  b.put(box,solid,c.at(s,0,20.2),span+4,1.37,2.36,0xc6c7c7,yaw)
  b.put(box,solid,c.at(s,0,35.9),span-5,1.19,2.024,0xc7c8ce,yaw)
  b.put(box,lit,c.at(s,0,19.5),span,.07,2.07,c.accent,yaw)
}
// Keep the elevated roads short enough to stay clear of neighbouring
// bends. Their piers stand outside the live collision ribbon.
function viaduct(b,c,s,dir){
  const yaw=-c.heading(s)+atan2(dir,1),h=8.52
  const origin=c.at(s)
  const truss=(x,y,z)=>({
    x:origin.x+x*cos(yaw)+z*sin(yaw),y:origin.y+y,z:origin.z-x*sin(yaw)+z*cos(yaw)
  })
  for(const d of pins){
    const width=(c.rail(s,d)+4.2)*Math.hypot(1,dir)
    for(const dd of [0,29,60]){
      b.put(box,solid,truss((width+dd)*d,h*.5-2.6,0),1.9,h+5.3,3.34,0x767778,yaw)
      b.put(box,solid,truss((width+dd)*d,h-1.04,0),2.71,1.04,8.35,0x777878,yaw)
    }
  }
  b.put(box,solid,truss(0,h,0),196,1.17,10.05,0x646464,yaw)
  for(const d of pins){
    b.put(box,solid,truss(0,h+.91,d*4.74),196,1.27,.49,0x8d949a,yaw)
    b.put(box,lit,truss(0,h+1.21,d*4.74),196,.07,.533,c.night?0x19eaff:0xc2c5bd,yaw)
  }
}
function passage(b,c,s){
  const yaw=-c.heading(s+2),tip=c.at(s+2,0,8.35),grade=c.slope(s+2)
  const edge=c.rail(s+2),width=edge*2
  const end=!c.tunnel(s-1)||!c.tunnel(s+4)
  const concrete=0x5c6268,bright=c.id===2?0x59dfff:0xffe7b6
  b.put(box,solid,tip,width+3.3,1.1,6.9,0x323441,yaw,grade)
  for(const d of pins){
    const u=d*(edge+.97)
    b.span(c.at(s,d*(c.rail(s,d)+.96),3.7),c.at(s+4,d*(c.rail(s+4,d)+.96),3.7),1.32,8.46,concrete)
    b.put(box,solid,c.at(s+2,u-d*1.39,7.16),3.99,.65,6,0x444755,yaw,grade,.61*d)
    b.put(box,lit,c.at(s+2,u-d*1.01,2.29),.088,.118,5.51,d<0?bright:c.accent,yaw,grade)
    if(s%12===0){
      b.put(box,lit,c.at(s+2,d*5.6,7.7),.56,.12,3.01,bright,yaw,grade)
      b.put(box,solid,c.at(s+2,u-d*.77,3.8),.9,7.69,.67,0x323640,yaw)
    }
    if(end){
      b.put(box,solid,c.at(s+2,u+d*.89,3.99),3.52,10.52,4.7,0x797e88,yaw)
      b.put(box,lit,c.at(s+2,u-d*1.01,3.99),.23,7.42,4.87,bright,yaw)
    }
  }
  if(end){
    b.put(box,solid,c.at(s+2,0,9.28),width+7.13,3.086,4.7,0x555d64,yaw)
    b.put(box,lit,c.at(s+2,0,8.11),width+1.57,.14,4.87,c.accent,yaw)
  }
}
function fixtures(b,c,s,d){
  const yaw=-c.heading(s),night=c.night
  const x=d*c.rail(s,d),x2=d*c.rail(s+4,d)
  const foreground=night?0x45495b:c.id===6?0xa78a69:0xa8adb0
  b.span(c.at(s,x,.751),c.at(s+4,x2,.751),.199,.391,foreground)
  b.put(box,solid,c.at(s,x,.35),.162,1.194,.126,night?0x343b4f:0x737779,yaw)
  b.put(box,lit,c.at(s,x-d*.104,.814),.056,.13,.373,d>0?0xff4924:0xffe6be,yaw)
  if(c.quality>0)b.span(c.at(s,x-d*.093,.62),c.at(s+4,x2-d*.093,.62),.068,.09,night?0x2a364f:0x838991)
  if(night||c.id===2||c.id===3||c.id===7){
    const color=d<0?0x388dff:c.id===2?0xff267f:c.accent
    b.span(c.at(s,x,.979),c.at(s+4,x2,.979),.205,.043,color,lit)
  }
  if(!c.tunnel(s)&&s%36===0){
    const u=x+d*.81
    b.put(post,solid,c.at(s,u,4.76),.082,9.92,.082,night?0x484e5e:0x878686,yaw)
    b.put(box,solid,c.at(s,u-d*1.482,9.449),3.29,.086,.117,foreground,yaw,0,-.139*d)
    b.put(box,solid,c.at(s,u-d*3.038,9.641),1.26,.184,.517,0x373c43,yaw)
    b.put(plane,lit,c.at(s,u-d*3.037,9.54),.981,.431,1,night?0xffe1ae:0xc2cbd8,yaw,PI/2)
  }
  const bend=c.curve(s+12)
  if(!c.tunnel(s)&&d*bend<-.0054&&s%12===0)warning(b,c,s,d)
}
export function equipment(b,c,start,end,mode){
  for(let s=start;s<end;s+=4){
    for(const d of pins)fixtures(b,c,s,d)
    if(c.tunnel(s)){passage(b,c,s);continue}
    const q=s%144
    if(s===36)gantry(b,c,s,'ТУРБО БУБЛИК','line')
    if(c.gates.includes(s))gantry(b,c,s,'180 КМ/Ч  +  НИТРО','gate')
    if(c.split&&s===c.split.center-204)gantry(b,c,s,'СРЕЗКА','fork')
    if(s>0&&q===112&&s%576===112&&s<c.length-164&&(!c.split||abs(s-c.split.center)>320)
      &&abs(s-roundTo(s,1000))>132&&!c.ramp)gantry(b,c,s)
    if(c.id===0&&s>0&&(s===124||s===244||s===364))bridge(b,c,s)
    if(c.id===9&&[148,284,420].includes(s))bridge(b,c,s)
    if(c.id===4&&[372,444,480,1344,1372,1640,2840].includes(s))viaduct(b,c,s,s%8===0?.37:-.46)
    if(c.id===2&&s>0&&s%592===268&&!c.branch(s))viaduct(b,c,s,.12)
  }
  if(!c.loop&&mode===0&&start<=c.length&&end>c.length)gantry(b,c,c.length,'ФИНИШ','line')
}
const roundTo=(n,q)=>Math.round(n/q)*q
