import * as T from 'three'
import {box,plane,shape,PI} from './mesh.js'
import {post,tip,solid,lit,panel} from './track-props.js'
const {abs,sin,cos,min,max}=Math
const TAU=2*PI
export const overSea=(c,s)=>{
  const t=c.local(s)
  if(c.id===8)return 1
  if(c.id!==9)return 0
  return min(1,max(0,(min(t-46,565-t))/58,(min(t-1780,2094-t))/47))
}

function sign(label){
  return panel('neon-banner-'+label,(g,w,h)=>{
    g.fillStyle='#061127';g.fillRect(0,0,w,h)
    g.lineWidth=7;g.strokeStyle='#ff6090';g.strokeRect(4,4,w-8,h-8)
    g.fillStyle='#44eeff';g.font='italic 104px Russo, Arial Black';g.textAlign='center'
    g.fillText(label,w/2,h*.67,w*.91)
  },1024,176)
}
export function bay(b,c,s,d,art){
  const yaw=-c.heading(s),x=d*(c.rail(s,d)+1.55)
  const tint=d>0?0xff2972:0x00ddef
  if(d<0){
    // Continuous quay edge, pedestrian lamps and a sequence of illuminated
    // curved portals. Portal feet sit outside the changing rail width.
    const nx=d*(c.rail(s+4,d)+1.55)
    b.span(c.at(s,x-2,-.22),c.at(s+4,nx-2,-.22),7.8,.4,0x354157)
    b.span(c.at(s,x-4.8,.21),c.at(s+4,nx-4.8,.21),.25,.78,0x273c51)
    b.span(c.at(s,x-4.7,.67),c.at(s+4,nx-4.7,.67),.13,.14,0x28dcff,lit)
    if(s%24===0){
      b.put(post,solid,c.at(s,x-2.6,2.1),.124,4.2,.124,0x556277,yaw)
      b.put(post,lit,c.at(s,x-2.6,4.23),.391,.26,.391,0xfea640,yaw)
    }
    if(s%576>=48&&s%576<=180&&s%12===0&&!c.branch(s)){
      const radius=c.rail(s)+1.34
      for(const k of [-1,1]){
        const col=k<0?0x36f8ff:0xff3277
        b.span(c.at(s,k*radius,0),c.at(s,k*(radius-1),7.1),.402,.418,0x39374e)
        b.span(c.at(s-.24,k*radius,0),c.at(s-.24,k*(radius-1),7.1),.122,.141,col,lit)
        b.span(c.at(s,k*(radius-1),7.1),c.at(s,k*(radius-5.8),10.6),.42,.447,0x39374e)
        b.span(c.at(s-.24,k*(radius-1),7.1),c.at(s-.24,k*(radius-5.8),10.6),.13,.136,col,lit)
        b.span(c.at(s,k*(radius-5.8),10.6),c.at(s,0,10.6),.38,.42,0x39374e)
        b.span(c.at(s-.24,k*(radius-5.8),10.6),c.at(s-.24,0,10.6),.12,.13,col,lit)
      }
    }
    if([172,936,1576,2196].includes(s)){
      const at=c.at(s,-61,12)
      if(!art.clear(at,30))return
      const pt=(a,r)=>({x:at.x+r*cos(a)*sin(yaw),y:at.y+4+r*sin(a),z:at.z+r*cos(a)*cos(yaw)})
      for(let j=0;j<40;j++){
        const a=TAU*j/40,v=j%4<2?0x34e7ff:0xff3d96
        b.span(pt(a,22),pt(a+TAU/40,22),.52,.38,v,lit)
        b.span(pt(a,20),pt(a+TAU/40,20),.23,.26,0xfdca94,lit)
        if(j%2===0){
          b.span(pt(a,20),pt(a+TAU/40,2),.156,.116,0x4ab4e1,lit)
          b.put(box,solid,pt(a,22),2.6,1.9,1.85,0xc0e2e8,yaw)
          b.put(box,lit,pt(a,22),2.7,.56,1.94,v,yaw)
        }
      }
      for(const k of [-1,1]){
        const a=pt(0,0),to=pt(0,k*11);to.y-=29
        b.span(a,to,1.51,1.42,0xe4c6cf)
      }
    }else if(s%196===0){
      const p=c.at(s,-93,-8-c.y(s))
      if(!art.clear(p,23))return
      b.put(tip,solid,p,4.5,4.2,17,0xe9effd,yaw,PI)
      p.y+=2.1;b.put(box,solid,p,6.1,3.54,16.3,0x677381,yaw)
      p.y+=1.38;b.put(box,lit,p,6.29,.49,16.37,tint,yaw)
    }
  }else if(s%168===24){
    b.put(plane,sign(['БУХТА','ГОНКА','ОГНИ'][Math.floor(s/168)%3]),c.at(s,x+2.28,5.63),14,2.42,1,0xffffff,yaw-d*1.061)
    for(const z of [-5,5])b.put(post,solid,c.at(s+z,x+2.67,2.67),.146,5.2,.146,0x506273,yaw)
  }
}

export function crossing(b,c,s,d,art){
  const yaw=-c.heading(s),u=d*(c.rail(s,d)+1.47)
  if(overSea(c,s)>0){
    const u1=d*(c.rail(s+4,d)+1.47)
    b.span(c.at(s,u,-.72),c.at(s+4,u1,-.72),3.41,1.19,0x8c979e)
    b.span(c.at(s,u,.74),c.at(s+4,u1,.74),.198,.221,0xffd350,lit)
    if(s%52===0)b.put(post,solid,c.at(s,u,-12),1.25,24,1.25,0x737880,yaw)
    if(s%128===0){
      const p=c.at(s,d*104,-9-c.y(s))
      if(!art.clear(p,34))return
      b.put(tip,solid,p,5.57,5.53,28,0x6a6275,yaw,PI)
      p.y+=5;b.put(box,solid,p,7.92,7.24,8.31,0xcbd6e2,yaw)
      p.y+=2.41;b.put(box,lit,p,8.18,.74,8.38,0xffcd48,yaw)
      p.y+=3.14;b.put(post,solid,p,.21,7,.21,0x717e90,yaw)
    }
  }
  // Twin suspension towers, in addition to the first strait's cable-stayed
  // span. Hangers follow the longitudinal profile instead of a flat deck.
  if(s<1816||s>=2072)return
  const p=t=>{
    const f=(t-1944)/128
    return c.at(t,d*(c.rail(t,d)+1.48),8.9+22.5*f*f)
  }
  b.span(p(s),p(s+4),.37,.37,0xf5c15f)
  if(s%8===0)b.span(c.at(s,u,1),p(s),.114,.114,0xe3e6ee)
  if(s===1816||s===2068){
    b.put(box,solid,c.at(s,u,12),2.12,47,3.9,0xc54929,yaw)
    b.put(box,lit,c.at(s,u,35.6),2.16,.41,3.94,0xff3417,yaw)
    for(const y of [16,28,34])b.put(box,solid,c.at(s,u*.5,y),abs(u)+.45,1.39,2.68,0xc54929,yaw)
  }
}
function clockFace(){
  return panel('tower-clock',(g,w,h)=>{
    g.translate(w/2,h/2)
    g.fillStyle='#362b30';g.fillRect(-w/2,-h/2,w,h)
    g.fillStyle='#fff0c1';g.beginPath();g.arc(0,0,235,0,TAU);g.fill()
    g.fillStyle='#442833'
    for(let i=0;i<60;i++){
      g.save();g.rotate(i*TAU/60);g.fillRect(-5,-219,i%5?5:12,i%5?16:37);g.restore()
    }
    for(const a of [-1.04,1.07]){g.save();g.rotate(a);g.fillRect(-9,a<0?-139:-181,18,198);g.restore()}
    g.fillStyle='#a31c23';g.fillRect(-4,-169,8,194)
  },512,512)
}
export function valley(b,c,s,d,art){
  const yaw=-c.heading(s),u=d*(c.rail(s,d)+16.2)
  if([144,880,1776,2316].includes(s)&&d===(s===144||s===1776?-1:1)){
    if(!art.clear(c.at(s,u),9))return
    const base=c.at(s,u)
    const p=(x,y,z)=>({x:base.x+x*cos(yaw)+z*sin(yaw),y:base.y+y,z:base.z-x*sin(yaw)+z*cos(yaw)})
    b.put(box,solid,p(0,7,0),9,22,9,0xd3a16f,yaw)
    for(const y of [5,13,17.92,24.38])b.put(box,solid,p(0,y,0),10.22,.44,10.22,0xe9d5a0,yaw)
    for(const k of [-1,1])for(const q of [-1,1]){
      b.put(box,solid,p(4.21*k,7,4.21*q),.79,22,.79,0xfae1c4,yaw)
      b.put(post,solid,p(3.9*k,21,3.9*q),.59,6.34,.59,0x7e432f,yaw)
    }
    b.put(post,solid,p(0,22,0),.35,5,.35,0x16171b,yaw)
    b.put(tip,solid,p(0,20,0),1.57,2.99,1.57,0xbe7938,yaw)
    for(let j=0;j<4;j++)b.put(plane,clockFace(),p(sin(j*PI/2)*4.55,14.18,cos(j*PI/2)*4.55),6.49,6.49,1,0xffffff,yaw+j*PI/2)
    const roof=shape('steeple',()=>new T.ConeGeometry(1,1,4))
    b.put(roof,solid,p(0,30,0),8.06,11.81,8.06,0xb63b23,yaw+PI/4)
    b.put(post,solid,p(0,36,0),.121,4.53,.121,0xd18c2a,yaw)
  }else if(s%132===48){
    const u=d*(c.rail(s,d)+13.36)
    if(!art.clear(c.at(s,u),10.8))return
    b.put(box,solid,c.at(s,u,3),11.1,9.3,13.2,0xf1cf99,yaw)
    for(const k of [-1,1])b.put(box,solid,c.at(s,u+2.85*k,8.36),7,.51,14.7,0x9e3924,yaw,0,-.42*k)
    for(const h of [3.2,6.3]){
      b.put(box,solid,c.at(s,u-d*5.58,h+.88),.17,.23,13.29,0x66371f,yaw)
      for(let i=-2;i<=2;i++){
        const p=c.at(s,u-d*5.661,h-.4)
        p.x+=sin(yaw)*2.46*i;p.z+=cos(yaw)*2.46*i
        b.put(box,lit,p,.136,1.66,1.33,c.night?0xffc258:0x486684,yaw)
      }
    }
  }
}

