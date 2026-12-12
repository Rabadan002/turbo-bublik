import * as T from 'three'
import {mesh,plane} from './mesh.js'
import {random} from './config.js'
import {repeated,roadSurface,pavement} from './road-surface.js'
import {Batch,equipment} from './track-props.js'
import {embankment,landscape} from './track-landscape.js'

const sector=144
// Haze is projected at infinity, so both the main view and the mirror see
// the same winter horizon. Existing background panoramas remain shared.
function haze(c){
  const material=new T.ShaderMaterial({
    side:T.BackSide,transparent:true,depthWrite:false,
    uniforms:{mist:{value:new T.Color(c.fog)},amount:{value:c.snow||c.id===7?.94:c.rain?.53:.91},rise:{value:c.rain||c.snow||c.id===7?.34:.145}},
    vertexShader:`
      varying vec3 direction;
      void main(){
        direction=position;
        gl_Position=(projectionMatrix*vec4(mat3(viewMatrix)*position,1.)).xyww;
      }
    `,
    fragmentShader:`
      uniform vec3 mist;
      uniform float amount, rise;
      varying vec3 direction;
      void main(){
        vec3 p=normalize(direction);
        float ripple=.018*sin(p.x*11.+p.z*8.)+.009*cos(p.z*27.+p.x*16.);
        float fog=1.-smoothstep(.004,rise,p.y+ripple);
        gl_FragColor=vec4(mist,fog*amount);
        #include <colorspace_fragment>
      }
    `
  })
  const sky=new T.Mesh(new T.SphereGeometry(1,28,16),material)
  sky.frustumCulled=false;sky.layers.enable(1);sky.renderOrder=-2
  return sky
}
function coastalWater(clock,frost){
  const m=new T.MeshStandardMaterial({color:frost?0x87a5c1:0x155579,roughness:frost?.34:.27,metalness:frost?.43:.34})
  if(!frost)m.onBeforeCompile=shader=>{
    shader.uniforms.seconds=clock
    shader.vertexShader='varying vec2 seaPos;\n'+shader.vertexShader.replace('#include <begin_vertex>',`
      #include <begin_vertex>
      seaPos=(modelMatrix*vec4(transformed,1.)).xz;
    `)
    shader.fragmentShader='varying vec2 seaPos; uniform float seconds;\n'+shader.fragmentShader
      .replace('#include <normal_fragment_begin>',`
        #include <normal_fragment_begin>
        float ripple=sin(seaPos.x*.62+seaPos.y*1.73+seconds*1.25);
        float wave=sin(seaPos.x*.35+seaPos.y*.31+seconds*.94);
        float chop=cos(seaPos.y*3.1-seaPos.x*.86+seconds*1.9+ripple);
        float strength=1.-smoothstep(68.,205.,length(vViewPosition));
        normal=normalize(normal+mat3(viewMatrix)*vec3(.029*wave+.022*chop,0.,.039*ripple+.016*chop)*strength);
      `)
  }
  return m
}
function spinningBlades(clock){
  const m=new T.MeshLambertMaterial({side:T.DoubleSide})
  m.onBeforeCompile=shader=>{
    shader.uniforms.seconds=clock
    shader.vertexShader='uniform float seconds;\n'+shader.vertexShader
      .replace('#include <beginnormal_vertex>',`
        #include <beginnormal_vertex>
        float a=seconds*.84+sin(instanceMatrix[3].x)*2.;
        mat2 spin=mat2(cos(a),sin(a),-sin(a),cos(a));
        objectNormal.xy=spin*objectNormal.xy;
      `)
      .replace('#include <begin_vertex>',`
        #include <begin_vertex>
        transformed.xy=spin*transformed.xy;
      `)
  }
  return m
}
function releaseSector(root){
  root.traverse(o=>{
    if(o.isInstancedMesh)o.dispose()
    else if(o.geometry&&!o.geometry.userData.shared)o.geometry.dispose()
  })
  root.clear()
}
export class Highway extends T.Group{
  constructor(course,asphalt,mode,trees){
    super()
    this.c=course;this.mode=mode
    const crags=repeated(asphalt,2)
    crags.repeat.set(3.2,2.4)
    this.granite=new T.MeshLambertMaterial({map:crags,flatShading:true,side:T.DoubleSide})
    this.granite.color.multiplyScalar(2.42)
    const ridge=this.granite.clone()
    ridge.vertexColors=true
    this.road=roadSurface(course,asphalt)
    const grass=repeated(asphalt,2)
    grass.repeat.set(5,13)
    this.grass=new T.MeshLambertMaterial({map:grass,color:course.snow?0xcad9e3:course.ground,side:T.DoubleSide})
    this.grass.color.multiplyScalar(course.snow||course.id===7?4.91:2.33)
    this.sectors=new Map()
    this.resources=[this.granite,ridge,this.road,this.grass]
    this.clock={value:0}
    const rotor=course.id===4?spinningBlades(this.clock):null
    if(rotor)this.resources.push(rotor)
    if((course.snow||course.rain||course.id===7||[1,4,5].includes(course.id))&&!course.night){
      this.veil=haze(course);this.add(this.veil)
      this.resources.push(this.veil.material)
    }
    // A conservative clearance envelope prevents broad scenery groups on
    // the inside of a bend from intruding on another part of the track.
    const probes=[]
    if(course.loop)for(let s=0;s<course.length;s+=12){
      const p=course.at(s)
      probes.push([p.x,p.z,Math.max(course.rail(s,1),course.rail(s,-1))+2])
    }
    this.art={trees,granite:this.granite,ridge,rotor,clear:(p,radius)=>{
      for(let i=0;i<probes.length;i++){
        const a=probes[i]
        if((a[0]-p.x)**2+(a[1]-p.z)**2<(radius+a[2])**2)return false
      }
      return true
    }}
    if(course.id===0||course.id===7||course.id===8||course.id===9){
      const frost=course.id===7
      const water=coastalWater(this.clock,frost)
      const sea=mesh(this,plane,water,0,course.id===9?-13:course.id===8?-7:-10,course.loop?0:-3550,18000,18000,1,-Math.PI/2)
      sea.layers.enable(1);this.resources.push(water)
    }
    if(course.building){
      const {xyz,color,x,y,z,rotation,scale,radius}=course.building
      const geometry=new T.BufferGeometry()
      geometry.setAttribute('position',new T.BufferAttribute(xyz,3))
      geometry.setAttribute('color',new T.BufferAttribute(color,3))
      geometry.computeVertexNormals()
      const mat=new T.MeshStandardMaterial({vertexColors:true,side:T.DoubleSide,roughness:.69})
      this.building=mesh(this,geometry,mat,x,y,z,scale,scale,scale,0,rotation)
      this.building.layers.enable(1)
      this.building.castShadow=course.quality>0
      this.building.receiveShadow=true
      this.resources.push(mat)
      probes.push([x,z,radius+2])
    }
    // Closed circuits are small, so build them once. Repeating laps do not
    // allocate, dispose or upload any track buffers. Long sprints stream.
    if(course.loop)for(let s=0;s<course.length;s+=sector)this.make(s)
    this.update(0)
  }
  make(start){
    const c=this.c,root=new T.Group(),end=c.loop?Math.min(c.length,start+sector):start+sector
    pavement(root,c,start,end,this.road)
    for(const d of [-1,1])embankment(root,c,start,end,d,this.grass)
    const b=new Batch(root,c)
    equipment(b,c,start,end,this.mode)
    landscape(b,c,start,end,random(start+8817+c.id),this.art)
    b.bake()
    this.add(root);this.sectors.set(start,root)
  }
  update(s,lookBack=false,time=0,anchors=[s]){
    this.clock.value=time
    const c=this.c,keep=c.loop?null:new Set()
    if(!c.loop){
      // Reusing the other camera's stream avoids disposing and rebuilding
      // entire sectors every frame when players are far apart.
      for(const value of anchors){
        const index=Math.floor(value/sector)*sector
        for(let j=-4;j<=4;j++){
          const n=index+j*sector
          if(n< -432||n>=11088)continue
          keep.add(n)
          if(!this.sectors.has(n))this.make(n)
        }
      }
    }
    const front=[334,449,525][c.quality]
    for(const [n,root] of this.sectors){
      const ds=c.gap(n+sector*.5,s)
      root.visible=ds<front+sector*.5&&ds>-(lookBack?front:253)-sector*.5
      if(!c.loop&&!keep.has(n)){
        this.remove(root);releaseSector(root)
        this.sectors.delete(n)
      }
    }
  }
  dispose(){
    for(const sector of this.sectors.values())releaseSector(sector)
    this.sectors.clear()
    const maps=new Set(this.resources.map(m=>m.map).filter(Boolean))
    for(const tex of maps)tex.dispose()
    for(const m of this.resources)m.dispose()
    this.veil?.geometry.dispose()
    this.building?.geometry.dispose()
    this.clear()
  }
}
