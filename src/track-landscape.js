import * as T from 'three'
import {Model,asset} from './assets.js'
import {box,plane,shape,decal,grid,mesh,PI} from './mesh.js'
import {panel,post,tip,basalt,lit,solid} from './track-props.js'
import {random,mix,clamp} from './config.js'
import {overSea,bay,crossing,valley} from './track-tour.js'

const {sin,cos,abs,min,max,floor}=Math

function foliage(source,index,icy){
  return shape('evergreen'+index+icy,()=>{
    const tex=source.clone()
    tex.repeat.x=index===0?.445:.552;tex.offset.x=index===0?0:.448
    tex.anisotropy=4;tex.needsUpdate=true
    const mat=new T.MeshLambertMaterial({map:tex,alphaTest:.47,side:T.DoubleSide})
    tex.userData.shared=mat.userData.shared=true
    if(icy)mat.onBeforeCompile=shader=>{
      shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
        #include <map_fragment>
        float ice=smoothstep(.011,.096,diffuseColor.g);
        diffuseColor.rgb=mix(diffuseColor.rgb*vec3(.35,.85,1.3),vec3(.62,.79,.91),ice*.86);
      `)
    }
    return mat
  })
}
function trees(b,c,s,d,rng,art){
  const count=[1,3,0,0,1,6,0,2,0,1,2][c.id]??1
  if(c.id===0&&d<0)return
  const n=c.quality?count:Math.ceil(count*.59)
  const frozen=c.snow||c.id===7
  // Reuse a single detailed tree for the near verge. Keep the thin atlas on
  // the ridgeline so the forest does not redraw thousands of fine branches.
  if(!frozen&&c.quality&&[1,4,5].includes(c.id)&&s%(c.id===5?16:28)===0){
    const dist=c.rail(s,d)+7.1+1.55*sin(s*1.28+d)
    const h=10.72+2.01*sin(s*.87+d*1.97)
    const point=c.at(s,d*dist,terrainY(c,s,d,dist)-.66)
    if(art.clear(point,h*.357)){
      for(const {geo,mat} of asset('pine').sections)
        b.put(geo,mat,point,h*.68,h,h*.68,c.sunset?0xffe6bc:0xf0ffdc,-c.heading(s)+s*.27)
    }
  }
  for(let i=0;i<n;i++){
    const z=s+rng()*4,dist=c.rail(z,d)+6+rng()*29
    const h=(c.id===5?9.8:5.6)+rng()*(c.id===5?12:9)
    const v=floor(rng()*2),tree=foliage(art.trees,v,frozen)
    const height=.5*h+terrainY(c,z,d,dist)-h*.085
    const pt=c.at(z,d*dist,height)
    const tint=frozen?0xfcffff:c.id===0?0xffdb94:((i+d)%2)?0xbde299:0xefecab
    const yaw=-c.heading(s)+.74
    if(c.id>=8&&!art.clear(pt,h*.337))continue
    b.put(plane,tree,pt,h*(v?.529:.43),h,1,tint,yaw)
    if(c.quality||dist<29)b.put(plane,tree,pt,h*(v?.532:.44),h,1,tint,yaw-PI/2)
  }
}
function terrainY(c,s,d,u){
  const t=clamp((abs(u)-c.rail(s,d)-1.2)/33,0,1)
  if(c.id===8&&d<0)return -.11-31*t
  if(c.id===9)return -.11+t*(1.9-overSea(c,s)*36)
  if(c.id===2||c.id===3||c.id===8||c.imported)return -.1-t*.58
  if(c.id===0&&d<0)return -.11-t*69
  if(c.id===7&&d<0)return -.11-t*11
  const roll=sin(s*6.28318530718/c.length*12+d)*2.1+cos(s*6.28318530718/c.length*6+d)*1.6
  const h=[5.7,9.6,0,0,2.1,4.1,3.8,4.2,0,1.9,3.1][c.id]??0
  return -.06+(h+roll)*t
}
// Terrain stays below the road at both joins. On very tight inside
// corners cap the lateral extension before reaching the radius of curvature.
export function embankment(root,c,start,end,d,mat){
  const field=grid(5,(end-start)/4,(f,v)=>{
    const s=mix(start,end,v)
    const radius=1/max(.001,c.curve(s)*d),far=min(c.imported?38:72,max(42,radius*.73))
    const u=mix(c.rail(s,d)+.34,far,f),under=terrainY(c,s,d,u)
    const p=c.at(s,u*d,f<.98?under:under-18)
    return [p.x,p.y,p.z]
  })
  const m=mesh(root,field,mat)
  m.receiveShadow=true;m.layers.enable(1)
}

function waterfront(b,c,s,d,rng){
  if(d!==-1||s<0)return
  const yaw=-c.heading(s)
  if(s%1296===288){
    const base=c.at(s,-69),y=-10-base.y
    const p=(a,h)=>c.at(s+a,-69,y+h)
    b.put(basalt,solid,p(0,-2),19,5.3,16,0x535b60,yaw)
    b.put(tip,solid,p(0,14),4.3,27,4.3,0xf5ebd7,yaw)
    b.put(post,solid,p(0,11),3.81,4.2,3.81,0xcc291d,yaw)
    b.put(post,solid,p(0,20),3.19,4.2,3.19,0xcc291d,yaw)
    b.put(post,solid,p(0,27.7),3.62,.93,3.62,0x222831,yaw)
    b.put(post,lit,p(0,29.28),2.31,2.3,2.31,0xffdb83,yaw)
    b.put(tip,solid,p(0,31.43),3.29,2.12,3.29,0xbc201c,yaw)
    b.put(post,solid,p(0,34.34),.092,5.5,.092,0x4b4546,yaw)
  }
  if(s%140===96){
    const u=-58-rng()*29,h=-10-c.y(s)
    b.put(tip,solid,c.at(s,u,h+.43),2,1.52,6,0xf1eddd,yaw,PI)
    b.put(post,solid,c.at(s,u,h+7.019),.084,14,.084,0xd3c2a3,yaw)
    const sail=shape('sail',()=>{
      const geo=new T.BufferGeometry()
      geo.setAttribute('position',new T.Float32BufferAttribute([0,2,0,0,14,0,0,2,-5.7],3))
      geo.computeVertexNormals();return geo
    })
    b.put(sail,solid,c.at(s,u,h),1,1,1,s%280===96?0xefe9d7:0xff7629,yaw)
  }
}
function mountain(b,c,s,d,rng,art){
  if(s%12!==0)return
  const yaw=-c.heading(s),x=c.rail(s,d),winter=c.id===7
  const shade=c.snow||winter?0xdae4eb:rng()>.57?0x9a8d7f:0xb8a787
  const rockH=1.89+rng()**2*(c.id===1?10:4.7)
  const u=x+9.4+rng()*6
  b.put(basalt,art.granite,c.at(s,d*u,1.53),6.2,rockH,6.41,shade,yaw,.028,.13)
  if(c.id!==0&&s%72===0&&!(d<0&&c.id===7)){
    const p=c.at(s,d*(84+rng()*36),-7)
    if(!art.clear(p,46))return
    const h=29+rng()*52
    const ridge=shape('ridge',()=>{
      const g=new T.CylinderGeometry(.026,1,1,19,10,true)
      const v=g.attributes.position,colors=[]
      for(let i=0;i<v.count;i++){
        const x=v.getX(i),z=v.getZ(i),h=v.getY(i)+.5
        const a=Math.atan2(z,x)
        const rough=.82+.17*sin(5*a)+.11*sin(8*a+.83)+.066*cos(4*h+3*a)
        v.setXYZ(i,x*rough+.26*h*h,h+.063*cos(h*18+2*a)*h*(1-h),z*rough-.1*h)
        const snow=clamp((h-.58+.11*sin(6*a)+.04*sin(h*28+6*a))*12,0,1)
        const intensity=mix(.7+.07*sin(8*a),2.27,snow)
        colors.push(intensity*.9,intensity*.94,intensity)
      }
      g.setAttribute('color',new T.Float32BufferAttribute(colors,3))
      g.computeVertexNormals();return g
    })
    b.put(ridge,art.ridge,p,36,h,45,winter?0xaccaed:0xbabaa8,yaw)
  }
}
function canyon(b,c,s,d,rng,art){
  const x=c.rail(s,d),yaw=-c.heading(s)
  if(s%12===0){
    const h=1.58+rng()**2*5.7
    b.put(basalt,art.granite,c.at(s,d*(x+8.8),.54),5.92,h,6.4,0xd37f55,yaw,.116,.018)
  }
  if(s%28===0){
    const u=d*(x+2.9+rng()*3.2),h=2.21+rng()*1.63
    b.put(post,solid,c.at(s,u,.5*h),.189,h,.189,0x557847,yaw)
    for(const k of [-1,1]){
      const arm=h*(k===1?.36:.51)
      b.span(c.at(s,u,arm),c.at(s,u+k*.67,arm+.24),.176,.176,0x557847)
      b.put(post,solid,c.at(s,u+k*.67,arm+.72),.118,1.14,.118,0x557847,yaw)
    }
  }
  if(s%48===0){
    const p=c.at(s,d*(x+31+rng()*26),-1)
    if(!art.clear(p,20))return
    const h=12+rng()*46
    const rock=shape('mesa',()=>{
      const g=new T.CylinderGeometry(.76,1,1,15,12,false),v=g.attributes.position
      for(let i=0;i<v.count;i++){
        const x=v.getX(i),z=v.getZ(i),y=v.getY(i)
        const r=.93+.042*sin(38*y)+.058*cos(4*x-9*z)+.045*sin(3*x+12*z)
        v.setXYZ(i,x*r,y+.02*sin(8*x+7*z),z*r)
      }
      g.computeVertexNormals();return g
    })
    p.y+=h*.5-2
    b.put(rock,art.granite,p,16,h,20,rng()>.48?0xd58157:0xab5431,yaw)
    p.y+=h*.28
    b.put(rock,art.granite,p,14.4,h*.123,19,0xe89e61,yaw)
    p.y+=h*.17
    b.put(rock,art.granite,p,13.3,h*.08,17,0xe8894a,yaw)
  }
}
function timber(b,c,s,d,rng){
  const yaw=-c.heading(s)
  if(s%448===196){
    const x=(c.rail(s,d)+16)*d,y=terrainY(c,s,d,x)
    b.put(box,solid,c.at(s,x,2.9+y),10,6.9,14,0x845942,yaw)
    for(const k of [-1,1]){
      b.put(box,solid,c.at(s,x+k*2.83,7+y),6.7,.58,15.3,c.id===7?0xf9fcff:0x854035,yaw,0,-k*.42)
      for(let j=-1;j<2;j++)b.put(box,lit,c.at(s+4*j,x-5.06*d,3.29+y+k*1.52),.14,1.41,2.61,c.night?0xffc679:0x55778a,yaw)
    }
    b.put(box,solid,c.at(s+3,x+d*2.41,6.7+y),.74,5.46,.74,0x555664,yaw)
  }
  if(c.id===5&&s%108===28){
    const x=(c.rail(s,d)+4.73)*d
    for(let i=0;i<4;i++)for(let j=0;j<4-i;j++)
      b.put(post,solid,c.at(s,x+(i*.27+j*.54)*d,.62+i*.41),.269,6.5+.66*rng(),.269,0x98633e,yaw,PI/2)
  }
}
function highrise(v){
  return panel('facade'+v,(ctx,w,h)=>{
    const rng=random(797+v)
    ctx.fillStyle=['#121523','#152336','#10182a'][v];ctx.fillRect(0,0,w,h)
    for(let y=0;y<52;y++)for(let x=0;x<13;x++){
      ctx.fillStyle=rng()<.36?(rng()>.42?'#fce5b1':rng()>.51?'#8ad6ff':'#8e98e7'):rng()>.4?'#263c5a':'#182137'
      ctx.fillRect(x*40+2,y*20+5,29,9)
    }
    if(v===2){ctx.fillStyle='#fa359e';ctx.fillRect(0,10,w,6)}
    if(v===0){ctx.fillStyle='#4ac6ef';ctx.fillRect(2,0,4,h);ctx.fillRect(w-6,0,4,h)}
  },512,1024)
}
function city(b,c,s,d,rng,art){
  const yaw=-c.heading(s),x=c.rail(s,d)
  const tint=d===1?0xff3082:0x00ddef
  if(s%36===0){
    const h=14+rng()*43,w=13+rng()*9
    const u=(x+17+rng()*6.2)*d
    if(c.id===8&&!art.clear(c.at(s,u),Math.hypot(w*.5+1.6,11.63)))return
    const selected=floor(rng()*3)
    b.put(box,highrise(selected),c.at(s,u,h*.5-1.6),w,h,21,0x98abc8,yaw)
    b.put(box,lit,c.at(s,u,h-1.59),w+.08,.173,21.1,tint,yaw)
    b.put(box,solid,c.at(s,u,2.35),w+2.63,6.03,23,0x384452,yaw)
    b.put(box,lit,c.at(s,u,5.38),w+2.72,.175,23.08,tint,yaw)
    const index=Math.abs(Math.floor(s/36)+d)%4
    const sign=panel('neon'+index,(ctx,w,h)=>{
      const grad=ctx.createLinearGradient(0,0,w,h)
      grad.addColorStop(0,['#670f83','#0082b3','#fa3456','#dd7414'][index]);grad.addColorStop(1,'#0c182d')
      ctx.fillStyle=grad;ctx.fillRect(0,0,w,h)
      ctx.fillStyle='#f6ffff';ctx.textAlign='center';ctx.textBaseline='middle'
      ctx.font='italic 136px Russo, Arial Black';ctx.fillText(['СЕВЕР','ОРБИТА','СПРИНТ','КОМЕТА'][index],w*.5,h*.54,w*.84)
      for(let i=0;i<4;i++)ctx.fillRect(0,h-9*i,240+i*58,4)
    })
    b.put(plane,sign,c.at(s,u-(w*.5+1.4)*d,2.78),15.43,3.85,1,0xffffff,yaw-d*PI*.5)
    if(h>21)b.put(plane,sign,c.at(s,u-(w*.5+.088)*d,h*.44),15.43,3.85,1,0xffffff,yaw-d*PI*.5)
    for(let j of [-1,1]){
      const line=c.at(s,u-(w*.5+.04)*d,h*.59)
      line.x+=j*9.36*sin(yaw);line.z+=j*9.36*cos(yaw)
      b.put(box,lit,line,.096,h*.56,.31,tint,yaw)
    }
  }
}
function skyline(b,c,s,d,art){
  const p=c.at(s,d*116,-6)
  if(!art.clear(p,74))return
  const town=new Model('city')
  town.position.copy(p);town.rotation.y=-c.heading(s)+(d===1?PI:0)
  town.scale.set(.55,1.18+sin(s*.012)*.49,.62)
  town.traverse(o=>{if(o.isMesh)o.castShadow=false})
  b.root.add(town)
}
function industry(b,c,s,d,rng){
  const yaw=-c.heading(s),x=c.rail(s,d)
  if(s%132===100){
    const u=d*(x+15)
    const base=c.at(s,u)
    const crane=(z,h)=>({x:base.x-z*sin(yaw),y:base.y+h,z:base.z-z*cos(yaw)})
    for(const k of [-1,1]){
      const p=crane(7*k,12)
      b.put(box,solid,p,1.41,31,1.44,0xd07f13,yaw)
      b.put(box,solid,crane(7*k,2.16),2.52,5.1,3.31,0x535765,yaw)
      b.span(crane(7*k,9),crane(-7*k,21),.55,.55,0xe98617)
      b.span(crane(7*k,26),crane(18*k,21),.19,.19,0x494e51)
    }
    b.put(box,solid,crane(0,20.23),2.71,2.45,47.73,0xec9916,yaw)
    b.put(box,solid,crane(13,18.31),2.34,2.74,3.4,0x405964,yaw)
    b.put(post,solid,crane(12,12),.085,14.3,.085,0x242526,yaw)
    b.put(box,solid,crane(12,4.61),.83,.81,1.22,0xffbd21,yaw)
    b.put(box,solid,crane(12,4.04),1.01,.31,2.03,0x413b32,yaw)
    b.put(box,lit,c.at(s,u-d*1.46,20.24),.19,.18,47.74,0xffc840,yaw)
  }
  if(s%216===36){
    const u=d*(x+31)
    for(let j=0;j<3;j++){
      const h=26+rng()*23,t=s+j*11
      b.put(tip,solid,c.at(t,u,h*.5-1),3.58,h,3.58,0xbab9ad,yaw)
      for(const q of [.7,.84,.95])b.put(post,solid,c.at(t,u,h*q-1),3.91*(1-.424*q),h*.085,3.91*(1-.424*q),0xbc2925,yaw)
      b.put(post,lit,c.at(t,u,h-.95),2.12,.18,2.12,0xff3117,yaw)
    }
  }
  if(s%16===0&&s%96!==0){
    const count=floor(rng()*3)+1
    for(let j=0;j<count;j++){
      const color=[0xbf2e2e,0x516e72,0x31579c,0x7d9584,0xe0ad32][floor(rng()*5)]
      const u=d*(x+5),height=1.23+j*2.59
      b.put(box,solid,c.at(s,u,height),2.55,2.57,12.28,color,yaw)
      if(c.quality)for(let k=-8;k<=8;k++){
        const rib=c.at(s,u-d*1.23,height)
        rib.x+=sin(yaw)*k*.65;rib.z+=cos(yaw)*k*.65
        b.put(box,solid,rib,.32,2.37,.094,color,yaw)
      }
      for(const k of [-1,1])b.put(box,solid,c.at(s,u-d*1.29,height+1.18*k),.13,.089,12.32,0x383936,yaw)
    }
  }
}
function freeway(b,c,s,d,rng,art){
  const yaw=-c.heading(s),x=c.rail(s,d)
  if((s+d*128+576)%576<208){
    const u=d*(x+1.27),v=d*(c.rail(s+4,d)+1.27)
    b.span(c.at(s,u,1.87),c.at(s+4,v,1.87),.18,4,0x386479)
    b.put(box,solid,c.at(s,u,1.89),.37,4.11,.16,0xb9c0bd,yaw)
    b.span(c.at(s,u,3.67),c.at(s+4,v,3.67),.32,.19,0xdce9ee)
    b.span(c.at(s,u,1.72),c.at(s+4,v,1.72),.24,.1,0xf5d35e,lit)
  }
  if(s%144===88){
    const x=d*(c.rail(s,d)+61),h=30+rng()*21
    b.put(tip,solid,c.at(s,x,h*.5),1.25,h,1.25,0xe5e4d7,yaw)
    b.put(box,solid,c.at(s,x,h),2.8,2.36,5.83,0xeeeeec,yaw)
    const hub=c.at(s,x,h)
    hub.x+=sin(yaw)*3.11;hub.z+=cos(yaw)*3.11
    const blade=shape('wind-rotor',()=>{
      const geometry=new T.BufferGeometry(),vertices=[]
      for(let i=0;i<3;i++){
        const a=i*PI*2/3
        const p=(u,v)=>vertices.push(u*cos(a)+v*sin(a),v*cos(a)-u*sin(a),0)
        p(-.47,0);p(1,4.7);p(-1,4.7)
        p(-.47,0);p(.47,0);p(1,4.7)
        p(-1,4.7);p(1,4.7);p(.39,22)
        p(-1,4.7);p(.39,22);p(.13,22)
      }
      geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3))
      geometry.computeVertexNormals()
      return geometry
    })
    b.put(blade,art.rotor,hub,1,1,1,0xf2eee6,yaw)
    b.put(post,solid,hub,1.18,1.03,1.18,0xcacdd3,yaw,PI/2)
  }
}
export function landscape(b,c,start,end,rng,art){
  for(const d of [-1,1]){
    if((c.id===2||c.id===8&&d>0)&&asset('city'))skyline(b,c,start+72,d,art)
    for(let s=start;s<end;s+=4){
      if(c.tunnel(s))continue
      if(c.id===8){
        bay(b,c,s,d,art)
        if(d>0)city(b,c,s,d,rng,art)
      }
      else if(c.id===9){
        crossing(b,c,s,d,art)
        if(!overSea(c,s))trees(b,c,s,d,rng,art)
      }
      else if(c.id===10){
        valley(b,c,s,d,art)
        if(s%132<32||s%132>64)trees(b,c,s,d,rng,art)
      }
      else if(c.imported)trees(b,c,s,d,rng,art)
      else if(c.id===2)city(b,c,s,d,rng,art)
      else if(c.id===3)industry(b,c,s,d,rng)
      else if(c.id===6)canyon(b,c,s,d,rng,art)
      else{
        if(c.id===0&&d===-1)waterfront(b,c,s,d,rng)
        else if(c.id===4)freeway(b,c,s,d,rng,art)
        else{
          if(c.id===5||c.id===7)timber(b,c,s,d,rng)
          if(c.id!==5)mountain(b,c,s,d,rng,art)
        }
        trees(b,c,s,d,rng,art)
      }
    }
  }
}
