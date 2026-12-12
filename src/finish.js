import * as T from 'three'
import {shape,decal} from './mesh.js'
import {random} from './config.js'
import {drivers} from './drivers.js'

// Each pilot keeps their race number after changing cars or colours. A
// shared atlas projects onto the paint, including the damaged body mesh.
function liveries(){
  return shape('driver-numbers',()=>decal((ctx,w,h)=>{
    for(let i=0;i<drivers.length;i++){
      const {number}=drivers[i]
      ctx.save()
      ctx.translate((i%4)*256,Math.floor(i/4)*256)
      ctx.textAlign='center';ctx.textBaseline='middle'
      ctx.font='italic 900 142px Arial'
      ctx.lineJoin='round';ctx.lineWidth=20;ctx.strokeStyle='#061425'
      ctx.strokeText(number,119,107)
      ctx.fillStyle='#fff';ctx.fillText(number,119,107)
      ctx.fillStyle='#ffd03e';ctx.fillRect(42,160,169,7)
      ctx.fillStyle='#121826';ctx.fillRect(4,185,248,67)
      ctx.fillStyle='#ffd03e';ctx.fillRect(12,191,8,55)
      ctx.font='italic 900 41px Arial'
      ctx.fillStyle='#f7fbff';ctx.fillText('Бублик '+number,135,222,201)
      ctx.restore()
    }
  },1024,1024))
}

// A single, reusable mask atlas. Red is exposed metal, green is a hairline
// crack, blue contains larger scuffs. Projection is in body coordinates and
// doesn't depend on the imported UV islands or a particular car's texture.
function damageAtlas(){
  return shape('damageAtlas',()=>decal((ctx,w,h)=>{
    const rand=random(1962)
    ctx.fillStyle='#000';ctx.fillRect(0,0,w,h)
    ctx.globalCompositeOperation='lighter'
    ctx.lineJoin='round'
    for(let i=0;i<78;i++){
      const x=rand()*260+85,y=rand()*126+197
      const a=rand()*.32-.26,d=15+rand()**3*169
      ctx.beginPath();ctx.moveTo(x,y)
      for(let j=1;j<=6;j++)ctx.lineTo(x+d*j/6,y+a*j*d/6+rand()*2.2)
      ctx.lineWidth=.68+rand()*3.2;ctx.strokeStyle='rgba(255,0,45,'+(.35+.63*rand())+')';ctx.stroke()
      ctx.lineWidth=5+rand()*9;ctx.strokeStyle='#000017';ctx.stroke()
    }
    for(let i=0;i<14;i++){
      const a=i/14*Math.PI*2+rand()*.25,d=68+rand()*135
      let x=256,y=256
      for(let k=0;k<8;k++){
        ctx.beginPath();ctx.moveTo(x,y)
        x+=Math.sin(a)*d/8+rand()*9-4.5;y+=Math.cos(a)*d/8+rand()*9-4.5
        ctx.lineTo(x,y);ctx.lineWidth=2.6-k*.28;ctx.strokeStyle='#00f700';ctx.stroke()
        if(rand()<.44){
          const b=a+(rand()>.5?1:-1)*.92
          ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+Math.sin(b)*32,y+Math.cos(b)*32)
          ctx.lineWidth=1.5;ctx.stroke()
        }
      }
    }
  },512,512))
}

export function paintFleet(material){
  const m=new T.MeshPhysicalMaterial({
    roughness:.23,metalness:.49,clearcoat:1,clearcoatRoughness:.133,
    envMapIntensity:1.55,map:material.map,side:T.DoubleSide
  })
  m.userData.kind='paint';return m
}

const paintShader=`
  #ifdef USE_MAP
    // Restore neutral trim and the embossed panel lines on the rally pack.
    vec3 base=texture2D(map,vMapUv).rgb;
    float bright=max(base.r,max(base.g,base.b));
    float chroma=bright-min(base.r,min(base.g,base.b));
    float enamel=smoothstep(.0012,.011,chroma);
    float relief=clamp(bright*bodyTone,.17,1.08);
    diffuseColor.rgb=mix(base,diffuseColor.rgb*relief,enamel);
  #else
    float enamel=1.;
  #endif
  float stripe=abs(bodyPoint.x-band.x);
  float aa=max(.001,fwidth(stripe));
  float paintStrip=1.-smoothstep(.067-aa,.067+aa,stripe);
  paintStrip+=1.-smoothstep(.012-aa,.012+aa,abs(stripe-.113));
  paintStrip*=smoothstep(.32,.68,bodyPoint.y)*enamel*band.y;
  diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.85,.902,.98),paintStrip*.85);
  vec2 badgeOrigin=vec2(mod(badge.x,4.),3.-floor(badge.x*.25))*.25;
  if(badge.x>=0.&&abs(bodyPoint.x)>.66){
    vec2 local=vec2(.5-.5*sign(bodyPoint.x)*(bodyPoint.z+.165)/.32,.5+(bodyPoint.y-badge.z)/.43);
    if(min(local.x,local.y)>0.&&max(local.x,local.y)<1.){
      vec4 numberInk=texture2D(numberMap,badgeOrigin+vec2(local.x,local.y*.694+.298)*.25);
      diffuseColor.rgb=mix(diffuseColor.rgb,numberInk.rgb,numberInk.a);
    }
  }
  if(badge.y>.5&&bodyPoint.z>2.21){
    vec2 local=vec2(bodyPoint.x/.496+.5,(bodyPoint.y-.651)/.135+.5);
    if(min(local.x,local.y)>0.&&max(local.x,local.y)<1.){
      vec4 plate=texture2D(numberMap,max(vec2(0.),badgeOrigin)+vec2(local.x,local.y*.27)*.25);
      diffuseColor.rgb=mix(diffuseColor.rgb,plate.rgb,plate.a);
    }
  }
  if(hit.x>.009){
    vec2 co=vec2(dot(bodyPoint.xz-hit.yz,hitDir),bodyPoint.y-.67);
    vec3 scratch=texture2D(wearMap,clamp(vec2(.5)+co*vec2(.445,.77),0.,1.)).rgb;
    float damage=smoothstep(.005,.63,hit.x);
    diffuseColor.rgb*=1.-damage*scratch.b*.8;
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.69,.73,.79),scratch.r*damage*.97);
  }
`
const glassShader=`
  if(hit.x>.21){
    vec2 coord=vec2(bodyPoint.x*.81+bodyPoint.z*.62,bodyPoint.y-1.11);
    coord.x-=hit.y*.51+hit.z*.27;
    vec2 uv=fract(coord*vec2(.77,1.14)+.5);
    float crack=texture2D(wearMap,uv).g;
    diffuseColor.rgb=mix(diffuseColor.rgb,vec3(.61,.85,1.),crack*smoothstep(.21,.82,hit.x));
  }
`
function attach(mat,uniforms,glass=false){
  mat.customProgramCacheKey=()=>glass?'cracks-4':'dents-4'
  mat.onBeforeCompile=shader=>{
    Object.assign(shader.uniforms,uniforms)
    shader.vertexShader='varying vec3 bodyPoint; uniform vec4 hit;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      bodyPoint=position;
      vec3 dentOffset=position-vec3(hit.y,.68,hit.z);
      float depth=exp(-2.01*dot(dentOffset,dentOffset))*hit.x;
      float crumple=.16+.016*sin(26.*position.y+12.*position.z)+.01*cos(29.*position.x);
      transformed.xz-=depth*crumple*hit.yz/max(1.,length(hit.yz));
    `)
    shader.fragmentShader='varying vec3 bodyPoint; uniform vec4 hit; uniform vec2 hitDir; uniform vec2 band; uniform sampler2D wearMap; uniform float bodyTone; uniform sampler2D numberMap; uniform vec3 badge;\n'+shader.fragmentShader
      .replace('#include <map_fragment>',glass?glassShader:paintShader)
  }
}
export class Finish{
  constructor(vehicle,key,suit){
    const uniforms=this.uniforms={
      hit:{value:new T.Vector4(0,0,0,0)},
      hitDir:{value:new T.Vector2(1,0)},
      wearMap:{value:damageAtlas()},
      numberMap:{value:liveries()},
      badge:{value:new T.Vector3(suit,key==='gtr'?1:0,key==='offroad'?.873:key==='sport'?.545:.634)},
      band:{value:new T.Vector2((suit%2?-.31:.31)*(suit%3?.88:0),suit>=0?1:0)},
      bodyTone:{value:key==='offroad'?43:key==='sport'?1.5:1.13}
    }
    const glass=new Map()
    for(const mesh of vehicle.body.children){
      const original=mesh.material
      if(!original?.userData.glazed)continue
      if(!glass.has(original)){
        const m=original.clone()
        m.userData.shared=false;attach(m,uniforms,true);glass.set(original,m)
      }
      mesh.material=glass.get(original)
    }
    attach(vehicle.paint,uniforms)
    this.side=vehicle.dimensions[0]*.41;this.end=vehicle.dimensions[2]*.46
  }
  update(p){
    const x=(p.dentSide||0)*this.side,z=-(p.dentEnd||(x?0:-1))*this.end
    this.uniforms.hit.value.set(p.damage||0,x,z,0)
    this.uniforms.hitDir.value.set(z,-x).normalize()
  }
}
