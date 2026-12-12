import * as T from 'three'
import {mesh,grid,decal,shape} from './mesh.js'
import {random,mix,clamp} from './config.js'

// The tyre shading is fixed to the road. Fine grains and the large-scale
// mottling come from the same CC0 scan, sampled at different frequencies.
const rubber=shape('rubber',()=>decal((ctx,w,h)=>{
  const rand=random(1234)
  ctx.fillStyle='white';ctx.fillRect(0,0,w,h)
  for(let i=0;i<6;i++)for(let d of [-1,1]){
    const x=(i+.5)/6*w+d*w*.037
    const grad=ctx.createLinearGradient(x-63,0,x+63,0)
    grad.addColorStop(0,'#00000000');grad.addColorStop(.5,'#141a222e');grad.addColorStop(1,'#00000000')
    ctx.fillStyle=grad;ctx.fillRect(x-63,0,126,h)
    for(let j=0;j<90;j++){
      ctx.fillStyle='#00000003';ctx.fillRect(x+(rand()-.5)*68,0,rand()*3,h)
    }
  }
  for(let j=0;j<11;j++){
    const x=w*rand()
    ctx.fillStyle='#060b150d';ctx.fillRect(x,0,rand()*7,h)
  }
  for(let i=0;i<1900;i++) {
    ctx.fillStyle='#050e2118';ctx.fillRect(rand()*w,rand()*h,rand()*2.2,rand()*1.4)
  }
},2048,512))
rubber.wrapS=rubber.wrapT=T.RepeatWrapping
rubber.userData.shared=true

export function repeated(source,n=4){
  const map=source.clone()
  map.wrapS=map.wrapT=T.RepeatWrapping;map.anisotropy=n;map.needsUpdate=true
  return map
}
export function roadSurface(c,source){
  const wet=c.rain,night=c.night,snow=c.snow
  const material=new T.MeshStandardMaterial({map:repeated(source,[2,4,8][c.quality]),
    roughness:wet?.34:.86,metalness:wet?.31:.059,
    color:night?0x818994:wet?0x949baa:0xc2bfbc})
  const ditch=u=>{
    const ground=c.surface(1,u)
    const col={grass:0x859240,gravel:0x86817b,sand:0xe6b579,snow:0xd9edfb}
    return new T.Color(col[ground]??0x808793)
  }
  material.onBeforeCompile=shader=>{
    const uniforms={treadMap:rubber,leftSoil:ditch(-14),rightSoil:ditch(14),
      conditions:new T.Vector4(+wet,+night,+snow,c.split?.side||0),
      courseSpec:new T.Vector4(c.ramp,c.id===2||c.id===3||c.id===8?1:0,c.length,+c.loop)}
    for(const key in uniforms)shader.uniforms[key]={value:uniforms[key]}
    shader.vertexShader='attribute vec4 verge; varying vec4 road;\n'+shader.vertexShader
      .replace('#include <begin_vertex>','#include <begin_vertex>\nroad=verge;')
    shader.fragmentShader='varying vec4 road; uniform sampler2D treadMap; uniform vec3 leftSoil,rightSoil; uniform vec4 conditions,courseSpec;\n'+shader.fragmentShader
    shader.fragmentShader=shader.fragmentShader.replace('#include <map_fragment>',`
      float x=vMapUv.x, s=vMapUv.y, u=abs(x);
      float edge=road.x, tunnel=road.z, ice=road.w;
      float wet=conditions.x, dark=conditions.y, snow=conditions.z;
      float branch=road.y*step(.01,x*conditions.w);
      float aa=max(.012,fwidth(x)*.68);
      float da=clamp(fwidth(s)*.54,.02,3.8);
      vec3 scan=texture2D(map,vec2(x/6.,s/8.)).rgb;
      float large=texture2D(map,vec2(x/23.,s/48.)).g;
      vec3 surface=diffuseColor.rgb*scan*texture2D(treadMap,vec2(x/23.6+.5,s/8.)).rgb;
      surface*=.90+.55*large;
      float shoulder=smoothstep(edge-aa,edge+aa,u);
      float divider=step(3.1,branch)*(1.-smoothstep(edge+2.42-aa,edge+2.42+aa,u));
      float shortcut=step(.02,branch)*(1.-divider);
      float outer=smoothstep(edge+branch+.95-aa,edge+branch+.95+aa,u);
      float flake=texture2D(map,vec2(x/.87,s/1.2)).g;
      vec3 soil=(x<0.?leftSoil:rightSoil)*(.13+scan.g*.94+large*.39+flake*1.83);
      soil=mix(soil,vec3(.195,.161,.132)*(.34+3.1*scan.g),divider*(1.-snow));
      surface=mix(surface,soil,shoulder*(1.-shortcut*(1.-outer)));
      float gutter=abs(u-edge+.17);
      float rim=1.-smoothstep(.091-aa,.091+aa,gutter);
      float mid=1.-smoothstep(.066-aa,.066+aa,abs(u-.15));
      float lanes=1.-smoothstep(.076-aa,.076+aa,min(abs(u-4.05),abs(u-7.9)));
      lanes*=1.-smoothstep(1.86-da,1.86+da,abs(fract(s/12.)*12.-6.));
      float extraLine=1.-smoothstep(.099-aa,.099+aa,abs(u-edge-branch-.81));
      float splitLine=1.-smoothstep(.088-aa,.088+aa,abs(u-edge-2.5));
      float chevrons=step(.74,fract(s/4.+abs(u-edge-1.18)*.29))*shoulder*divider;
      float rumble=step(.2,courseSpec.w)*smoothstep(edge+.02,edge+.22,u)*(1.-smoothstep(edge+.69,edge+.75,u))*(1.-step(.01,branch));
      vec3 stripe=mix(vec3(.71,.035,.038),vec3(.86,.917,.974),step(.5,fract(s/4.)));
      surface=mix(surface,stripe,rumble*.8);
      surface=mix(surface,vec3(.86,.917,.974),clamp(lanes+rim*(1.-shortcut)+step(3.1,branch)*splitLine+step(.01,branch)*extraLine,0.,1.)*.87);
      surface=mix(surface,vec3(1.,.616,.071),max(mid*.94,chevrons*.81));
      float launch=step(.5,courseSpec.x)*(1.-smoothstep(0.,2.,abs(s-courseSpec.x+10.)-5.));
      float arrow=1.-smoothstep(.53-da,.53+da,abs(fract((s+abs(mod(x+2.,4.)-2.)*.7)/4.)*4.-2.));
      surface=mix(surface,vec3(1.,.57,.055),arrow*launch*.82*(1.-shoulder));
      float slush=smoothstep(.24,.95,(u/edge)+.24*large+.18*scan.r)*snow*(1.-tunnel);
      surface=mix(surface,vec3(.69,.78,.85),slush*(.58+.35*scan.r));
      surface=mix(surface,vec3(.128,.253,.416)*(.82+1.6*scan.r),ice*.69*(1.-shoulder));
      float gateS=abs(s)<abs(s-courseSpec.z)?s:s-courseSpec.z;
      float checker=mod(floor(x/.62)+floor(gateS/.62),2.);
      float band=1.-smoothstep(1.24-da,1.24+da,abs(gateS));
      surface=mix(surface,vec3(mix(.026,.843,checker)),band*(1.-shoulder));
      float patches=smoothstep(.088,.25,large*.68+scan.g*.32)*(1.-shoulder);
      diffuseColor.rgb=surface;
    `)
      .replace('#include <roughnessmap_fragment>',`
        #include <roughnessmap_fragment>
        roughnessFactor=mix(roughnessFactor,.17,clamp(patches*wet*.78+ice*.966,0.,1.));
        roughnessFactor=mix(roughnessFactor,.97,shoulder*(1.-shortcut));
      `)
      .replace('#include <opaque_fragment>',`
        vec3 ahead=-vViewPosition;
        float dim=max(dark,tunnel);
        float wash=1.-smoothstep(2.,11.,abs(ahead.x)*20./max(18.,-ahead.z+8.));
        float beam=smoothstep(3.,11.,-ahead.z)*(1.-smoothstep(30.,67.,-ahead.z))*wash;
        float lights=smoothstep(4.,14.,u)*pow(abs(cos(s*3.14159/36.)),8.);
        float arc=pow(abs(cos(s*3.14159/12.)),4.)*tunnel;
        outgoingLight*=mix(1.,.229,tunnel);
        outgoingLight+=surface*(beam*dim*vec3(.55,.69,.97)+lights*dark*vec3(.95,.62,.34)+arc*vec3(.71,.84,1.));
        vec3 neon=x>0.?vec3(.82,.024,.232):vec3(.017,.32,.88);
        neon=mix(vec3(.96,.75,.49),neon,courseSpec.y);
        float puddle=wet*dim*(1.-tunnel*.69);
        float ripple=texture2D(map,vec2(x/3.,s*1.52)).g;
        float shine=pow(abs(cos(x*.483+ripple*.46)),7.)*pow(abs(sin(.093*s)),4.);
        outgoingLight+=neon*((.066+.215*puddle)*lights+.12*arc)*dim;
        outgoingLight+=neon*puddle*(.15+.85*patches)*(shine*.178+.29*pow(min(1.,u/edge),6.));
        #include <opaque_fragment>
      `)
  }
  return material
}

// Terrain bands and the deck have the same section boundaries. The road
// normals follow rise / run at each lateral offset, even at sector seams.
export function pavement(root,c,start,end,mat){
  const uv=[],profile=[],normals=[]
  const geometry=grid(6,(end-start)/2,(f,v)=>{
    const s=mix(start,end,v),u=(f*2-1)*(c.rail(s,f-.5)+.39)
    const point=c.at(s,u)
    const a=c.heading(s),k=c.curve(s),grade=c.slope(s)/(1-k*u)
    const inv=1/Math.sqrt(1+grade*grade)
    normals.push(-Math.sin(a)*grade*inv,inv,Math.cos(a)*grade*inv)
    uv.push(u,s)
    const under=+c.tunnel(s)
    const shelter=(under*2+(+c.tunnel(s-6))+(+c.tunnel(s+6)))*.25
    profile.push(c.edge(s),c.branch(s),shelter,+(c.surface(s,0)==='ice'))
    return [point.x,point.y,point.z]
  })
  geometry.setAttribute('uv',new T.Float32BufferAttribute(uv,2))
  geometry.setAttribute('normal',new T.Float32BufferAttribute(normals,3))
  geometry.setAttribute('verge',new T.Float32BufferAttribute(profile,4))
  const road=mesh(root,geometry,mat)
  road.receiveShadow=true
  road.layers.enable(1)
}
