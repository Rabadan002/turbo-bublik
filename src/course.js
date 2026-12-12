// Distances are in metres along the centreline. The renderer, AI, timing,
// tyres and collision solver all use this same periodically sampled road.
const {floor,round,abs,min,max,sin,cos,hypot,atan2,PI}=Math, tau=2*PI
const clip=t=>min(1,max(0,t))
const smooth=t=>{t=clip(t);return t*t*(3-2*t)}
const mix=(a,b,t)=>a+(b-a)*t
const sites=[
 // Number of 144 metre sectors, colour of the verge & cut, racing accent,
 // profile amplitude, optional straight crest, tunnel limits and waypoints.
 ['Лазурный берег',18,0x927c3a,0x5a4b41,0xff882f,6,0,[[1496,1632]],
 [[0,0],[0,416],[158,604],[483,606],[675,397],[455,279],[455,60],[616,-116],[492,-306],[0,-306]]],
 ['Альпийский перевал',21,0x748334,0x55534c,0x449eff,20,0,[[128,288],[2320,2472]],
 [[0,0],[0,393],[257,485],[267,208],[499,40],[559,438],[707,554],[809,260],[717,52],[807,-203],[520,-331],[270,-206],[0,-261]]],
 ['Ночной проспект',17,0x26374d,0x242c38,0x0cfeff,4.2,0,[[912,1056]],
 [[0,0],[0,293],[268,293],[268,525],[666,525],[666,145],[433,145],[433,-279],[0,-279]]],
 ['Северные доки',16,0x806854,0x4c4946,0xff9836,4.8,124,[[1264,1368]],
 [[0,0],[0,389],[330,388],[393,225],[641,352],[739,27],[520,-76],[403,46],[250,-233],[0,-314]]],
 ['Большая магистраль',24,0x9ca74e,0x777b79,0x62e8fd,8,232,[[1872,2080]],
 [[0,0],[0,621],[217,898],[638,898],[804,641],[736,126],[843,-293],[539,-481],[80,-433]]],
 ['Хвойный бор',19,0x749647,0x726445,0xa4eb30,12,168,[],
 [[0,0],[0,341],[208,496],[481,326],[808,493],[856,244],[590,18],[764,-227],[407,-384],[180,-204],[0,-310]]],
 ['Красный каньон',20,0xe19a53,0xab5b32,0xffc72b,8.5,160,[[1504,1592]],
 [[0,0],[0,394],[193,645],[428,388],[683,523],[870,330],[725,-120],[417,-43],[365,-328],[0,-310]]],
 ['Ледяное озеро',18,0xdfedf4,0x8398ad,0x44caef,7,0,[[1712,1840]],
 [[0,0],[0,294],[289,542],[695,494],[762,190],[551,64],[806,-217],[524,-338],[234,-159],[0,-303]]],
 ['Неоновая бухта',20,0x35415a,0x234e71,0xff448e,5,0,[[1056,1200]],
 [[0,0],[0,365],[205,581],[436,581],[436,327],[691,327],[938,473],[1041,175],[698,-128],[698,-369],[410,-369],[223,-166],[0,-305]]],
 ['Два пролива',27,0x747c67,0x216588,0xfed25c,7,0,[[2100,2272]],
 [[0,0],[0,745],[245,964],[738,964],[951,717],[868,327],[920,-325],[622,-568],[372,-387],[267,-516],[0,-442]]],
 ['Часовая долина',19,0x84a45d,0x776b66,0xe93131,15,0,[[1504,1624]],
 [[0,0],[0,332],[187,455],[365,281],[610,550],[921,382],[776,172],[927,-150],[650,-184],[493,-366],[288,-151],[0,-316]]]
]
const defaults=[2,1,3,2,1,1,2,1,3,2,1]
const skies=['','alps_field','qwantani_sunset','shanghai_bund']
const times=['','День','Закат','Ночь']
const widths=[106,105,107,93,91,112,96,116,95,111,95]
// A bypass is extra drivable tarmac on the inside radius, with a low
// gravel splitter. The physical distance gain follows from 1 - u kappa.
const forks=[1136,-960,1816,-776,2352,1120,648,984,712,2900,1196]
const climate=id=>id===2||id===8?2:id===7?3:1
export const routes=sites.map(([title,sectors,ground,side,accent],id)=>{
  const length=sectors*144,day=defaults[id]
  return {title,length,sprintLength:[3720,4380,4090][id]??length,
    time:times[day]+(climate(id)===2?', дождь':id===7?', снег':''),
    sky:skies[day],ground,side,accent}
})
export const builtInCount=routes.length

// A closed polygon smoothed in arclength space with a Gaussian derivative.
// Integrating the heat kernel along its straight sections gives a fair,
// periodic curve; resampling removes any speed-up at the rounded corners.
function layout(id,len){
  const vertices=sites[id][8],points=[]
  for(let i=0;i<vertices.length;i++){
    const [x,y]=vertices[i],[X,Y]=vertices[(i+1)%vertices.length]
    const n=round(hypot(X-x,Y-y))
    for(let j=0;j<n;j++)points.push([mix(x,X,j/n),mix(y,Y,j/n)])
  }
  const n=points.length,sigma=widths[id]*n/len,radius=Math.ceil(sigma*4)
  const weights=Array.from({length:radius+1},(_,i)=>Math.exp(-.5*(i/sigma)**2))
  const poly=[],dist=[0]
  for(let i=0;i<=n;i++){
    let x=0,y=0,sum=0
    for(let j=-radius;j<=radius;j++){
      const pt=points[(i+j+n)%n],w=weights[abs(j)]
      x+=w*pt[0];y+=w*pt[1];sum+=w
    }
    const p=[x/sum,y/sum]
    poly.push(p)
    if(i>0)dist.push(dist[i-1]+hypot(p[0]-poly[i-1][0],p[1]-poly[i-1][1]))
  }
  const scale=len/dist[n],X=new Float64Array(len+1),Z=X.slice(),A=X.slice()
  for(let i=0,j=0;i<len;i++){
    const d=i/scale
    while(dist[j+1]<d)j++
    const f=(d-dist[j])/(dist[j+1]-dist[j])
    X[i]=(mix(poly[j][0],poly[j+1][0],f)-poly[0][0])*scale
    Z[i]=(poly[0][1]-mix(poly[j][1],poly[j+1][1],f))*scale
  }
  // Heading is deliberately unwrapped. Differencing it for steering and
  // tyre slip must work across both atan2 branch cuts and lap boundaries.
  for(let i=0;i<=len;i++){
    const a=(i+4)%len,b=(i+len-4)%len
    const raw=atan2(X[a]-X[b],Z[b]-Z[a])
    A[i]=raw+(i?round((A[i-1]-raw)/tau)*tau:0)
  }
  return {X,Z,A,turn:A[len]-A[0]}
}
function straight(id){
  const X=new Float64Array(11633),Z=X.slice(),A=X.slice()
  Z[0]=432
  for(let i=0;i<X.length;i++){
    const t=i-432-90
    A[i]=id===0?.48*sin(t/171)+.318*cos(t/85)+.18*cos(t/49):
      id===1?.53*sin(t/108)+.35*cos(t/61)+.14*sin(t/38):
      .394*sin(t/198)-.305*cos(t/84)+.133*sin(t/45)
    if(i){
      const a=(A[i-1]+A[i])*.5
      X[i]=X[i-1]+sin(a);Z[i]=Z[i-1]-cos(a)
    }
  }
  return {X,Z,A,turn:0}
}
const cache=new Map()
function read(table,x){
  const i=floor(x)
  return mix(table[i],table[i+1],x-i)
}
export class Course{
  constructor(id=0,opt={}){
    this.id=id
    Object.assign(this,routes[id])
    this.loop=!!opt.loop||id>=3
    if(!this.loop)this.length=this.sprintLength
    this.day=opt.day||defaults[id]||1;this.weather=opt.weather||climate(id)
    this.quality=opt.quality??1
    this.night=this.day===3;this.sunset=this.day===2
    this.rain=this.weather===2;this.snow=this.weather===3
    this.sky=skies[this.day];this.skyRotation=[0,.353,-.51,.27][this.day]
    this.time=times[this.day]+(this.rain?', дождь':this.snow?', снег':'')
    this.grip=([1.02,1.04,1.03,1.01,1.05,1.01,1,.995,1.033,1.044,1.009][id]??1.025)*(this.rain?.86:this.snow?.84:1)
    this.light=this.night?0xaac6ff:this.snow?0xe4f0ff:this.rain?0xd4e5ff:this.sunset?0xffd692:0xfff1dc
    this.fog=this.night?0x282748:this.snow?0xcaddef:this.rain?0x9fbbd6:this.sunset?(id===6?0xffc591:0xe9b999):0xb9cdeb
    // Imported paths belong to their route so replacing a file frees the
    // previous road. A sprint must never alias a new circuit's ID.
    if(!this.path){
      const key=this.loop?id:'s'+id
      if(!cache.has(key))cache.set(key,this.loop?layout(id,this.length):straight(id))
      this.path=cache.get(key)
    }
    this.tunnels=this.loop?(sites[id]?.[7]??[]):[[[1424,1544]],[[100,260],[2336,2544]],[[1400,1536]]][id]
    this.ramp=this.loop?(sites[id]?.[6]??0):0
    const bypass=forks[id]
    this.split=this.loop&&bypass?{center:abs(bypass),side:Math.sign(bypass),width:9,half:168}:null
    this.ice=id===7?[[376,468],[1472,1520]]:[]
    this.gates=[]
    for(let s=1000;s<this.length-150;s+=1000){
      if(!this.tunnel(s)&&(!this.split||abs(s-this.split.center)>200))this.gates.push(s)
    }
    if(!this.gates.length)this.gates.push(min(1160,round(this.length/8)*4))
  }
  local(s){return this.loop?s-this.length*floor(s/this.length):s}
  gap(a,b){const d=a-b;return this.loop?d-this.length*round(d/this.length):d}
  param(s){return this.loop?min(this.length-1e-10,this.local(s)):max(0,min(s+432,11631.999999))}
  heading(s){
    const t=this.param(s)
    return read(this.path.A,t)+(this.loop?floor(s/this.length)*this.path.turn:0)
  }
  curve(s){return (this.heading(s+2)-this.heading(s-2))*.25}
  y(s){
    if(this.path.Y)return read(this.path.Y,this.param(s))
    if(!this.loop){
      const t=s+this.id*81
      return (3.4*cos(t/89)+1.85*sin(t/49)+2.19*sin(t/215))*[.78,1.08,.42][this.id]
    }
    const q=s*tau/this.length,phase=this.id*.71
    const h=sites[this.id][5]*(.82*sin(q+phase)+.263*sin(3*q+phase*.6)+.141*cos(6*q+phase)+.061*sin(9*q-phase))
    if(!this.ramp)return h
    const d=abs(this.gap(s,this.ramp))
    return d<23?h+.89*cos(d*PI/46)**4:h
  }
  slope(s){return this.y(s+.5)-this.y(s-.5)}
  at(s,u=0,h=0){
    const t=this.param(s),a=read(this.path.A,t)
    return {x:read(this.path.X,t)+cos(a)*u,y:this.y(s)+h,z:read(this.path.Z,t)+sin(a)*u}
  }
  tunnel(s){
    const t=this.local(s)
    for(let i=0;i<this.tunnels.length;i++){
      const seg=this.tunnels[i]
      if(t>=seg[0]&&t<seg[1])return true
    }
    return false
  }
  branch(s){
    if(!this.split)return 0
    const d=abs(this.gap(s,this.split.center))
    return this.split.width*smooth((this.split.half-d)/90)
  }
  edge(s){
    if(this.path.W)return read(this.path.W,this.param(s))*.5
    if(!this.loop)return 11.97
    const t=s*tau/this.length
    return 11.97+.61*sin(3*t)+.34*sin(7*t)
  }
  rail(s,u=0){
    return this.edge(s)+(this.loop?2.45:1.39)+(this.split&&u*this.split.side>0?this.branch(s):0)
  }
  surface(s,u=0){
    const edge=this.edge(s),r=abs(u)-edge
    if(r>0){
      const extra=this.branch(s)
      if(extra>0&&u*this.split.side>0&&(r>2.45||extra<3.1))return 'asphalt'
      if(this.snow||this.id===7)return 'snow'
      if(this.id===6||this.id===0&&u<0)return 'sand'
      return this.id===1||this.id===3||this.id===2||this.id===8||this.id===9||extra>0?'gravel':'grass'
    }
    if(this.ice.length){
      const t=this.local(s)
      for(const [a,b] of this.ice)if(t>=a&&t<b)return 'ice'
    }
    return 'asphalt'
  }
}
