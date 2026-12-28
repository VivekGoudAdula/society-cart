import type {Room} from './room-api'
import {productBase,type Product} from '../frontend/src/catalog'
export function purchaseList(products:Product[],rooms:Room[]){
  const demand=products.map(()=>0)
  for(const {round,members} of rooms){
    if(!['Open','Packed','Closed'].includes(round.status))continue
    for(const order of round.orders||members){
      if(round.status==='Packed' && round.collected?.includes(order.flat))continue
      order.packs.forEach((packs,i)=>{
        const item=round.catalog?.[i]||products[i]
        if(item && i<demand.length)demand[i]+=packs*productBase(item).packSize
      })
    }
  }
  return products.map((p,i)=>{
    const {packSize,baseUnit}=productBase(p)
    const stock=p.stock*packSize,needed=Number(demand[i].toFixed(3))
    const shortfall=Math.max(0,needed-stock)
    const suggested=Number((Math.ceil(Number((shortfall*1.1/packSize).toFixed(8)))*packSize).toFixed(3))
    return {name:p.name,unit:baseUnit,needed,stock,suggested,cost:p.costPrice===undefined?null:Math.round(suggested*p.costPrice)}
  })
}
