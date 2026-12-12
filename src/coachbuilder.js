// Original parametric bodywork for the road, track and raid cars.
// Cross-sections in chassis space, Y up, nose along -Z. No external files.
import * as T from 'three'

const {sin,cos,abs,min,max,sqrt,PI}=Math
const TAU=2*PI, sides=[-1,1]
const lerp=(a,b,t)=>a+(b-a)*t
const clamp=t=>max(0,min(1,t))
const ink=0x141923,carbon=0x242b34,rubber=0x141619,alloy=0xc4c9d3,steel=0x636e7b,white=0xffffff
const styles={
  // belt height, windshield base / top, roof end, rear glass base, roof width,
  // family of trim, light signature, spokes and optional equipment.
  marshal:[.65,-.48,-.17,.35,.68,.78,'saloon','swept',10,'four'],
  granite:[.62,-.43,-.35,.76,.83,.88,'box','round',6,'rack four spare'],
  comet:[.68,-.38,-.035,.25,.79,.69,'fast','hook',7,'wing vents'],
  vortex:[.645,-.53,-.147,.29,.88,.732,'fast','oval',5,'whale'],
  blade:[.686,-.66,-.19,.25,.61,.702,'wedge','fork',9,'intake vents'],
  flame:[.667,-.57,-.106,.198,.72,.765,'wedge','pair',5,'arch intake vents'],
  thunder:[.69,-.38,-.135,.24,.63,.787,'muscle','twin',5,'scoop'],
  atlas:[.616,-.508,-.30,.779,.915,.852,'box','stack',8,'rack four'],
  steppe:[.596,-.42,-.22,.69,.79,.818,'box','round',5,'rally'],
  classic:[.613,-.44,-.246,.34,.508,.821,'saloon','square',8,'four chrome'],
  trail:[.601,-.529,-.435,.095,.154,.862,'pickup','round',6,'bars'],
  pulsar:[.683,-.662,-.196,.177,.612,.612,'prototype','swept',10,'wing scoop vents intake'],
  titan:[.519,-.97,-.912,-.265,-.22,.884,'truck','stack',8,'rally'],
  // Standalone bodies for builds that omit the optional detailed GLB packs.
  bmw:[.667,-.425,-.113,.32,.703,.765,'saloon','fork',9,'wing'],
  audi:[.665,-.496,-.168,.711,.871,.773,'estate','swept',10,'four rack'],
  amg:[.655,-.291,.021,.325,.815,.751,'fast','swept',8,'vents'],
  hatch:[.648,-.58,-.26,.563,.823,.798,'estate','hook',9,'wing'],
  sport:[.665,-.646,-.179,.241,.75,.721,'wedge','hook',6,'intake'],
  offroad:[.612,-.424,-.327,.67,.794,.84,'box','stack',7,'rack rally'],
  gtr:[.681,-.441,-.143,.329,.701,.764,'muscle','pair',6,'wing vents']
}
const colors=new Map()
function rgb(hex){
  if(!colors.has(hex))colors.set(hex,new T.Color(hex))
  return colors.get(hex)
}
const materials=new Map()
function finish(type,low){
  const key=type+low
  if(materials.has(key))return materials.get(key)
  const base={side:T.DoubleSide,roughness:.48,metalness:.28,vertexColors:true}
  let m
  if(type==='paint'&&!low)m=new T.MeshPhysicalMaterial({...base,roughness:.224,metalness:.55,clearcoat:1,clearcoatRoughness:.14,envMapIntensity:1.55})
  else if(type==='glass')m=new T.MeshStandardMaterial({...base,color:0x142736,roughness:.119,metalness:.62,envMapIntensity:1.14})
  else if(type==='stop'||type==='lamp'){
    const color=type==='lamp'?0xcdedff:0xf60b14
    m=new T.MeshStandardMaterial({...base,color,emissive:color,emissiveIntensity:type==='lamp'?1.24:.54})
  }else m=new T.MeshStandardMaterial(base)
  m.name='construct-'+type
  m.userData={shared:true,kind:type==='paint'||type==='stop'?type:'',glazed:type==='glass'}
  materials.set(key,m);return m
}

// Indexed patches share normals within one panel only. Welded body panels
// have clean reflections without averaging a tyre recess into the fender.
class Surface {
  constructor(){this.xyz=[];this.color=[];this.index=[]}
  patch(nx,ny,fn,tint=white){
    const first=this.xyz.length/3,colour=rgb(tint)
    for(let i=0;i<=ny;i++)for(let j=0;j<=nx;j++){
      const p=fn(j/nx,i/ny)
      this.xyz.push(p[0],p[1],p[2])
      this.color.push(colour.r,colour.g,colour.b)
      if(i&&j){
        const k=first+i*(nx+1)+j
        this.index.push(k-nx-2,k-nx-1,k,k-nx-2,k,k-1)
      }
    }
  }
  block(x,y,z,w,h,d,tint=white,rx=0,rz=0){
    const rotate=(a,b,c)=>{
      a*=w*.5;b*=h*.5;c*=d*.5
      const u=a*cos(rz)-b*sin(rz),v=b*cos(rz)+a*sin(rz)
      return [x+u,y+v*cos(rx)-c*sin(rx),z+v*sin(rx)+c*cos(rx)]
    }
    for(const s of sides){
      this.patch(1,1,(u,v)=>rotate(s*(2*u-1),2*v-1,s),tint)
      this.patch(1,1,(u,v)=>rotate(s,s*(2*u-1),2*v-1),tint)
      this.patch(1,1,(u,v)=>rotate(2*v-1,s,s*(2*u-1)),tint)
    }
  }
  circle(x,y,z,r,hole=0,tint=white,ay=1,n=24){
    this.patch(n,1,(u,v)=>{
      const a=u*TAU,rho=lerp(r,hole,v)
      return [x+rho*cos(a),y+ay*rho*sin(a),z]
    },tint)
  }
  geometry(){
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(this.xyz,3))
    g.setAttribute('color',new T.Float32BufferAttribute(this.color,3))
    g.setIndex(this.index);g.computeVertexNormals();g.computeBoundingBox();g.computeBoundingSphere()
    g.userData.shared=true
    return g
  }
}

function wheel(m,d,x,y,z,r,depth,count,low,rough){
  const seg=low?10:28
  const rim=rough?.591:.728
  const band=(a,b,ra,rb,col)=>m.patch(seg,1,(u,v)=>{
    const phi=TAU*u,t=r*lerp(ra,rb,v)
    return [x+d*depth*lerp(a,b,v),y+t*cos(phi),z+t*sin(phi)]
  },col)
  band(-.5,.4,1,1,rubber)
  band(-.5,-.5,0,1,rubber)
  band(.4,.51,1,.928,rubber)
  band(.51,.51,.928,rim,rubber)
  band(.51,.51,rim,rim-.053,rough?steel:alloy)
  band(.495,.495,rim-.053,0,low?steel:ink)
  if(low)return
  band(.50,.50,rim-.15,0,0x48515a)
  band(.513,.513,.893,.872,rough?0x827658:0x3e4245)
  band(.533,.533,.19,0,alloy)
  band(.544,.544,.116,0,ink)
  for(let i=0;i<count;i++){
    const angle=i*TAU/count
    const spoke=(a,b,width,tint)=>m.patch(2,2,(u,v)=>{
      const rad=lerp(a,b,v),theta=angle+(u-.5)*width/rad+.144*d*v
      return [x+d*depth*(.516+.058*sin(PI*v)),y+r*rad*cos(theta),z+r*rad*sin(theta)]
    },tint)
    spoke(.14,rim-.02,.13,rough?steel:alloy)
    if(count<=6&&!rough)spoke(.31,rim-.02,.054,0x6d7278)
  }
  if(rough)for(let i=0;i<24;i++){
    const a=TAU*i/24
    m.block(x,y+r*.971*cos(a),z+r*.971*sin(a),depth*1.03,r*.061,r*.167,0x272a30,a)
  }
}

export function constructCar(c,low=false){
  const {asset:key,width:w,length:l,height:h,wb}=c
  const [ratio,A,B,C,D,roof,shape,lights,spokes,options]=styles[key]
  const has=flag=>options.includes(flag)
  const W=w/2,L=l/2,H=h*ratio
  const truck=shape==='truck',pickup=shape==='pickup',rough=shape==='box'||pickup||truck
  const race=shape==='wedge'||shape==='prototype',old=has('chrome')
  const r=c.wheelRadius??(rough?.386:.343),depth=r*(rough?.705:.773)
  const sills=rough?r*.726:r*.424,baseHeight=H-.073
  const xhub=W-depth*.549
  const front=-wb/2,rear=wb/2
  const wheels=[],sections=[]
  const store=(g,type,part=0)=>{
    if(g.index.length)sections.push({geo:g.geometry(),mat:finish(type,low),part})
  }
  const paint=new Surface(),glass=new Surface(),trim=new Surface(),head=new Surface(),stop=new Surface()
  for(const z of [front,rear])for(const d of sides){
    const x=d*xhub,m=low?trim:new Surface()
    wheel(m,d,x,r,z,r,depth,spokes,low,rough)
    wheels.push([x,r,z,r])
    if(!low)store(m,'trim',wheels.length)
  }
  const archR=r*(rough?1.19:1.102)
  const arch=z=>r+sqrt(max(0,archR*archR-(abs(z)-wb*.5)**2))
  const width=z=>W*(.986-(rough?.048:old?.072:race?.153:.126)*clamp((abs(z)/L-.79)/.21)**3
    +.014*Math.exp(-((abs(z)-wb*.5)**2)/.167))
  const hood=z=>{
    const f=z/L
    const dive=clamp((A-f)/(1+A)),rise=clamp((f-D)/(1-D))
    const drop=race?.267:rough?.025:old?.054:shape==='muscle'?.081:key==='vortex'?.237:.158
    return H-drop*dive*dive-(race?.053:rough?.01:shape==='fast'?.119:.084)*rise*rise
  }
  const shoulder=z=>max(hood(z)-.062,arch(z)+.048)
  const at=(z,u)=>{
    const a=abs(u),top=hood(z)
    const f=clamp((a-.52)/.48)
    return [u*width(z)*.946,lerp(top,shoulder(z)+.021,f*f)-a*a*.011,z]
  }
  const lower=(z,bottom)=>{
    const h1=shoulder(z),s=width(z)
    return [[s*.91,bottom,z],[s*.972,bottom+(h1-bottom)*.16,z],
      [s*(rough?.987:.972),lerp(bottom,h1,.41),z],[s,lerp(bottom,h1,.866),z],
      [s*.995,h1-.018,z],at(z,1)]
  }
  // Body contour has exact stations at the edge of each wheel aperture.
  const stations=[[-L,sills]]
  for(let i=1;i<6;i++)stations.push([lerp(-L,front-archR,i/6),sills])
  for(const axle of [front,rear]){
    stations.push([axle-archR,sills])
    const n=low?8:28
    for(let j=0;j<=n;j++){
      const a=j*PI/n
      stations.push([axle-archR*cos(a),r+archR*sin(a)])
    }
    stations.push([axle+archR,sills])
  }
  for(let i=1;i<=6;i++)stations.push([lerp(rear+archR,L,i/6),sills])
  const contours=stations.map(([z,y])=>lower(z,y))
  for(const d of sides){
    const levels=low?[0,3,5]:[0,1,2,3,4,5]
    paint.patch(stations.length-1,levels.length-1,(u,v)=>{
      const i=Math.round(u*(stations.length-1)),j=levels[Math.round(v*(levels.length-1))]
      const [x,y,z]=contours[i][j]
      return [d*x,y,z]
    })
    for(const axle of [front,rear]){
      const n=low?8:28
      trim.patch(n,1,(u,v)=>{
        const z=axle-archR*cos(u*PI)
        return [d*width(z)*lerp(.57,.991,v),r+archR*sin(u*PI),z]
      },ink)
      if(!low)(rough||old?trim:paint).patch(n,2,(u,v)=>{
        const radius=archR+v*(rough?.044:.029),z=axle-radius*cos(u*PI)
        return [d*(width(z)*.992+.01*sin(v*PI)),r+radius*sin(u*PI),z]
      },rough?carbon:old?alloy:white)
    }
    trim.block(d*(W-.063),sills+.006,0,.151,.086,wb-2*archR-.018,old?alloy:carbon)
    if(!low){
      const gap=wb-2*archR-.025
      paint.patch(12,2,(u,v)=>[d*(W-.005-v*.034),sills+.049+.139*v*(.59+.4*cos(u*TAU)),gap*(u-.5)])
      if(rough)trim.block(d*(W-.012),sills-.026,0,.126,.069,gap,steel)
      if(rough||old)trim.block(d*(W-.023),sills+.19,0,.044,.042,gap,old?alloy:carbon)
      for(const axle of [front,rear]){
        trim.block(d*(W-.06),r*.748,axle+(axle===front?-1:1)*archR,.114,r*.5,.035,rough?rubber:carbon)
      }
    }
  }
  trim.block(0,sills+.03,0,w-depth*2.35,.079,l*.95,ink)
  const topSteps=low?22:64
  paint.patch(low?4:12,topSteps,(u,v)=>at((1-2*v)*L,u*2-1))
  const faceH=d=>hood(d*L)
  for(const d of sides){
    const z=d*L,edge=width(z),ends=lower(z,sills)
    const levels=low?[0,3,5]:[0,1,2,3,4,5]
    paint.patch(low?4:12,levels.length-1,(u,v)=>{
      const f=u*2-1,j=levels[Math.round(v*(levels.length-1))]
      const [x,y]=ends[j],extra=at(z,f)[1]-ends[5][1]
      return [f*x,y+v*v*extra,z]
    })
    trim.block(0,sills+.047,z,w*(rough?.95:.852),rough?.155:.108,.085,old?alloy:ink)
    if(!low){
      const raised=rough?.168:.119
      trim.block(0,sills+raised,z,edge*1.846,.037,.058,old?alloy:carbon)
      if(rough||old){
        trim.block(0,sills+.136,z,edge*1.836,.131,.146,old?alloy:carbon)
        trim.block(0,sills+.169,z,edge*1.871,.044,.157,old?carbon:steel)
      }
      if(d<0&&!rough&&!old){
        paint.block(0,sills+.021,z-.035,edge*1.907,.019,.106)
        for(const s of sides)trim.block(edge*.814*s,sills+.062,z-.024,.166,.11,.07,ink,0,-s*.291)
      }
      if(d>0){
        const diff=rough?.266:.194
        trim.block(0,sills+diff*.54,z+.014,edge*1.736,diff,.04,carbon)
        for(const s of sides){
          const x=s*edge*.668
          stop.block(x,sills+diff+.023,z+.026,.159,.024,.021)
          trim.block(x,sills+diff*.517,z+.037,.329,diff*.756,.017,ink)
        }
      }
    }
  }

  // Bent glass, painted lintels and pillars follow the same window rails.
  const cabinHeight=h-(has('rack')?.095:0)
  const crown=(u,v)=>cabinHeight-.042*u*u-(race||shape==='fast'?.062:.026)*(2*v-1)**2
  const pRoof=(u,v)=>[u*W*roof*(1-.043*(2*v-1)**2),crown(u,v),lerp(B,C,v)*L]
  paint.patch(low?4:10,low?3:12,(u,v)=>pRoof(u*2-1,1-v))
  const rim=old?alloy:ink
  const side=(d,u,v,extra=0)=>{
    const top=pRoof(d,u)
    const z0=lerp(A,D,u)*L
    return [d*(lerp(width(z0)*.909,abs(top[0]),v)+.017*sin(PI*v)+extra),lerp(H-.009,top[1],v),lerp(z0,top[2],v)]
  }
  for(const d of sides){
    const point=(u,v)=>side(d,u,v)
    glass.patch(low?4:12,low?1:4,point)
    trim.patch(10,1,(u,v)=>side(d,u,v*.075,.006),rim)
    paint.patch(10,1,(u,v)=>side(d,u,.935+.065*v,.005))
    for(const [a,b] of [[0,.042],[rough||has('four')?.923:.86,1]])
      paint.patch(2,4,(u,v)=>side(d,lerp(a,b,u),v,.005))
    if(!low){
      if(has('four')||key==='steppe'||shape==='estate'){
        trim.patch(1,4,(u,v)=>side(d,.458+u*.047,v,.008),rim)
        if(rough||shape==='estate')trim.patch(1,4,(u,v)=>side(d,.743+u*.032,v,.008),rim)
      }
      const z=lerp(A,B,.27)*L
      trim.block(d*W*.928,H+.067,z,.233,.042,.084,carbon)
      paint.block(d*W*1.019,H+.105,z,.168,.093,.162)
      trim.block(d*W*1.019,H+.102,z+.083,.152,.073,.011,steel)
      trim.block(d*W*1.019,H+.095,z-.083,.146,.015,.008,alloy)
      const doors=has('four')?2:1
      for(let j=0;j<doors;j++){
        const end=(doors===2?lerp(A,D,j?.719:.463):min(.316,D-.058))*L
        const safe=min(end,rear-archR-.04)
        trim.block(d*width(safe)*.995,baseHeight-.09,safe-.13,.043,.033,.179,old?alloy:steel)
        if(!truck)trim.patch(1,4,(u,v)=>[d*(width(safe)*(.978+.022*v)+.002),lerp(sills+.1,baseHeight-.056,v),safe+.007*u],ink)
      }
    }
    const rearFace=d===1,t=rearFace?1:0,foot=rearFace?D:A
    const wind=(u,v,offset=0)=>{
      const roofPt=pRoof(u,t)
      return [lerp(u*width(foot*L)*.909,roofPt[0],v),lerp(H-.009,roofPt[1],v)+offset,lerp(foot*L,roofPt[2],v)+d*(.023*(1-u*u)*sin(v*PI)+offset)]
    }
    glass.patch(low?4:12,low?2:6,(u,v)=>wind(2*u-1,v))
    for(const k of sides)paint.patch(1,6,(u,v)=>wind(k*(.939+.061*u),v,.004))
    trim.patch(8,1,(u,v)=>wind(u*2-1,.087*v,.004),rim)
    if(rearFace&&!low){
      stop.block(0,cabinHeight-.09,C*L+.085,.41,.019,.012)
      if(has('vents'))for(let i=1;i<6;i++)trim.patch(6,1,(u,v)=>wind(u*1.664-.832,.128*i+v*.035,.011),carbon)
    }
  }

  const ledHeight=faceH(-1)-.127,redHeight=faceH(1)-.138
  const spread=W*(rough?.703:.63),outlet=W*(race?.43:.615),portHeight=sills+(rough?.106:.091)
  const round=lights==='round'||lights==='twin'||lights==='oval'
  const double=lights==='twin'||lights==='pair'||lights==='oval'
  const lighting={front:[],rear:[spread,redHeight,L+.027],outlet,portHeight,badge:H*.658,plate:lerp(sills,redHeight,rough?.488:.553)}
  const trimW=width(-L)
  const grille=rough||old||shape==='muscle'
  const centerY=grille?ledHeight:(sills+ledHeight)*.5
  const grillH=grille?.229:min(.198,ledHeight-sills-.05)
  const grillW=trimW*(grille?.99:.936)
  trim.block(0,centerY,-L-.009,grillW,grillH,.025,ink)
  trim.block(0,redHeight,L+.007,width(L)*1.768,.19,.018,ink)
  if(rough){
    trim.block(0,ledHeight-.208,-L-.012,trimW*1.436,.136,.045,ink)
    if(!low)for(let j=-9;j<=9;j++)trim.block(trimW*j*.073,ledHeight-.208,-L-.038,.013,.124,.012,steel)
  }
  if(truck)for(let j=-3;j<=3;j++)trim.block(0,centerY-.393+j*.047,-L-.044,w*.514,.019,.015,steel)
  if(!low){
    trim.block(0,lighting.plate,L+.011,.56,.154,.038,carbon)
    trim.block(0,lighting.plate+.089,L+.016,.424,.016,.042,alloy)
    if(!old&&!rough)trim.block(0,redHeight+.129,L-.024,width(L)*1.757,.023,.105,carbon,-.208)
  }
  for(const d of sides){
    if(round){
      const size=rough?.112:double?.081:.091
      const x=spread+(lights==='twin'?.092:0)
      for(const mid of lights==='twin'?[x,x-.195]:[x]){
        trim.circle(d*mid,ledHeight,-L-.022,size+.018,0,ink)
        head.circle(d*mid,ledHeight,-L-.029,size,size*.697,white,lights==='oval'?.844:1)
        head.circle(d*mid,ledHeight,-L-.028,size*.44)
      }
      lighting.front=Array.from({length:17},(_,j)=>[x+size*.87*cos(j*PI/8),ledHeight+size*.79*sin(j*PI/8),-L-.035])
    }else{
      const k=lights==='stack',sideWidth=trimW*(k?.289:.365)
      trim.block(d*spread,ledHeight,-L-.014,sideWidth+.061,k?.217:.141,.042,carbon)
      if(k)for(const y of [-.068,.068])head.block(d*spread,ledHeight+y,-L-.037,sideWidth,.043,.012)
      const delta=lights==='square'||k?0:.062
      const angle=lights==='fork'?-.38:lights==='hook'?.31:0
      const x=spread-sideWidth*.49
      lighting.front=[[x,ledHeight+delta*.14,-L-.043],[spread-sideWidth*.192,ledHeight-delta*.447,-L-.043],[spread+.041,ledHeight-delta*.34,-L-.043],[x+sideWidth,ledHeight+delta*.588,-L-.043]]
      head.block(d*spread,ledHeight+.025,-L-.04,sideWidth*.72,lights==='square'?.074:.039,.012,white,0,d*angle)
    }
    if(double){
      for(const dx of [-.091,.091]){
        stop.circle(d*(spread+dx),redHeight,L+.02,.08,.037)
        stop.circle(d*(spread+dx),redHeight,L+.019,.026)
      }
    }else{
      const dz=lights==='square'||rough?0:.026
      const lampWidth=rough?.23:.325
      stop.block(d*spread,redHeight+dz,L+.021,lampWidth,.046,.017,white,0,d*dz*3)
      stop.block(d*spread,redHeight-.043,L+.022,lampWidth*.813,.023,.017)
      if(rough)stop.block(d*(spread+.104),redHeight+.038,L+.02,.036,.16,.018)
      if(!rough&&!old)stop.block(d*spread*.5,redHeight-.007,L+.022,spread,.016,.016)
    }
    if(!low){
      const ventY=sills+(grille?.21:.162)
      const ventH=grille?.097:race?.105:.171
      trim.block(d*trimW*.688,ventY,-L-.019,.263,ventH,.042,ink,0,d*.139)
      trim.block(d*trimW*.688,ventY,-L-.041,.224,.015,.008,steel)
      if(!rough&&!old)trim.block(d*trimW*.686,ventY+ventH*.22,-L-.042,.218,.019,.009,steel)
      trim.circle(d*outlet,portHeight,L+.087,rough?.068:.058,.041,alloy)
      trim.circle(d*outlet,portHeight,L+.086,.043,0,ink)
      if(!rough&&!old){
        for(let i=0;i<3;i++)trim.block(d*(.156+i*.069),sills+.032,L+.016,.019,.146,.114,carbon,.188)
      }
      if(has('intake')){
        trim.patch(2,2,(u,v)=>{
          const z=lerp(.02+.375*v,wb*.5-archR-.016,u)
          return [d*width(z)*(1.003-.023*v),lerp(H-.16,sills+.135,v),z]
        },ink)
        for(let j=0;j<3;j++)trim.block(d*W*.99,H-.219-j*.064,.63,.04,.018,.39,steel)
      }
      if(has('vents'))for(let j=0;j<4;j++){
        const z=lerp(-1,A,(j+2)*.123)*L
        trim.block(d*W*.389,hood(z)+.006,z,.234,.019,.03,ink)
      }
    }
  }
  if(!low){
    for(let j=-2;j<=2;j++)trim.block(0,centerY+grillH*j*.17,-L-.024,grillW*.983,.009,.012,old?alloy:steel)
    trim.block(0,centerY,-L-.033,.095,.075,.011,alloy)
    trim.block(0,centerY,-L-.041,.073,.04,.014,ink)
    if(has('four')||has('chrome'))trim.block(0,redHeight-.122,L+.009,w*.722,.022,.037,alloy)
  }
  if(has('wing')||has('arch')||has('whale')){
    const capY=has('arch')?h*.981:has('whale')?H+.136:H+.299
    const capZ=L-.174
    const depth=has('whale')?.303:.182
    const material=has('arch')||has('whale')?paint:trim
    const tint=material===paint?white:carbon
    material.block(0,capY,capZ,w*.886,.047,depth,tint,-.123)
    for(const d of sides){
      const x=has('arch')?W*.826:W*.474
      material.block(d*x,(capY+H)*.5-.044,capZ,.046,capY-H+.122,depth*.833,tint,.072)
      if(has('wing'))trim.block(d*W*.883,capY,capZ,.022,.135,.258,ink)
    }
  }
  if(has('scoop')){
    const proto=shape==='prototype'
    const z=proto?C*L*.746:-L*.618
    const y=proto?h-.061:hood(z)
    paint.block(0,y+.045,z,.524,.096,.421)
    trim.block(0,y+.054,z-.213,.428,.059,.009,ink)
  }
  if(has('rack')){
    for(const d of sides)trim.block(d*W*roof*.852,h-.084,L*(B+C)*.5,.063,.078,L*(C-B),steel)
    for(let j=1;j<=4;j++)trim.block(0,h-.049,lerp(B,C,j/5)*L,W*roof*1.752,.041,.067,carbon)
  }
  if(has('spare')){
    trim.circle(-.12,H,L+.056,.366,0,rubber)
    trim.circle(-.12,H,L+.059,.29,0,steel)
    paint.circle(-.12,H,L+.06,.254)
  }
  if(pickup){
    trim.block(0,H+.019,L*.563,w*.818,.051,L*.665,carbon)
    if(!low)for(let j=-6;j<=6;j++)trim.block(j*.103,H+.052,L*.56,.031,.021,L*.657,ink)
    for(const d of sides){
      paint.block(d*W*.839,H+.072,L*.576,.107,.166,L*.761)
      trim.block(d*W*.771,H+.31,L*.236,.075,.72,.084,steel)
      trim.block(d*W*.771,H+.341,L*.374,.075,.078,.933,steel,.749)
    }
    trim.block(0,H+.66,L*.235,w*.812,.077,.082,steel)
    paint.block(0,H+.047,L*.92,w*.816,.184,.119)
  }
  if(truck){
    const y=H+(h-H)*.409
    trim.block(0,y,L*.379,w*.904,h*.415,L*1.116,carbon)
    paint.block(0,y,L*.382,w*.913,h*.308,L*1.015)
    for(const d of sides)for(let j=0;j<9;j++)trim.block(d*W*.913,y+.047,L*(.198+j*.067),.034,.587,.037,ink,.207)
    for(const d of sides){
      trim.block(d*W*.609,y,L*.949,.056,1.022,.094,steel)
      stop.block(d*W*.69,y+.367,L*.951,.181,.074,.031)
    }
    if(!low)for(let j=0;j<5;j++)trim.block(0,H-.523+j*.073,-L-.031,w*.526,.05,.024,ink)
  }
  if(has('rally'))for(let j=-2;j<=2;j++){
    trim.circle(j*.176,sills+.231,-L-.046,.085,0,carbon)
    head.circle(j*.176,sills+.231,-L-.051,.066)
  }
  store(paint,'paint');store(glass,'glass');store(trim,'trim');store(head,'lamp');store(stop,'stop')
  return {dimensions:[w,h,l],sections,wheels,lighting}
}

