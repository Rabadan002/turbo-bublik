export const roadTypes={
  compact:[3.54,1.67,.57],coupe:[4.52,1.85,.64],hatch:[4.12,1.78,.65],minivan:[4.89,1.87,.76],
  offroad:[4.31,1.96,.79],pickup:[5.4,1.97,.83],sedan:[4.58,1.86,.68],sport:[4.41,1.91,.56],
  suv:[4.87,1.99,.88],wagon:[4.78,1.89,.71],
  ambulance:[6.8,2.38,.83],bus:[10.8,2.49,.62],fire:[8.35,2.43,.88],waste:[8.35,2.49,.87],
  road:[5.65,2.16,.83],school:[8.8,2.48,.93],taxi:[4.74,1.88,.65],tow:[7.36,2.39,.75],van:[5.3,1.99,.83],
  man:[5.55,2.5,.91],tanker:[15.88,2.5,.91],freight:[16.63,2.5,.91]
}
const carNames=Object.keys(roadTypes).slice(0,10)
const vans=['van','taxi','road','tow','ambulance','school','bus','waste','fire']
const heavy=['freight','tanker','man','freight','bus','tanker','tow']
export class Deck{
  constructor(rand){
    this.rand=rand
    this.bags=[[],[],[]]
    this.last=[]
  }
  draw(slot,initial){
    const type=initial??(slot===2&&this.rand()<.46?2:slot>0&&this.rand()<.3?1:0)
    const bag=this.bags[type]
    if(bag.length===0)bag.push(...[carNames,vans,heavy][type])
    let index=Math.floor(this.rand()*bag.length)
    for(let i=0;i<bag.length&&this.last.includes(bag[index]);i++)index=(index+1)%bag.length
    const name=bag.splice(index,1)[0]
    this.last.unshift(name);this.last.length=Math.min(5,this.last.length)
    return name
  }
}
