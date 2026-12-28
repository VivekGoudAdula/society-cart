import type {Room} from '../frontend/src/community'
import {compile,extraBill} from '../frontend/src/buying'
import {productBase} from '../frontend/src/catalog'
import {outstanding,type Customer} from '../frontend/src/ledger'

export function insights(
  spaces:{_id:string;room:Pick<Room,'round'|'history'|'shop'>}[],
  now=Date.now(),
  khataCustomers:Pick<Customer,'entries'>[]=[],
){
  // Monday midnight in the shop's India time zone.
  const local=new Date(now+19800000)
  local.setUTCHours(0,0,0,0)
  const start=local.getTime()-19800000-((local.getUTCDay()+6)%7)*86400000
  const flats=new Map<string,number>(),societies=new Set<string>()
  const items=new Map<string,{name:string;unit:string;quantity:number;revenue:number}>()
  const unmet=new Map<string,{name:string;unit:string;quantity:number;flats:Set<string>}>()
  const roundBars:{id:number;at:number;label:string;revenue:number}[]=[]
  let revenue=0,week=0,savings=0,costedSales=0,margin=0,completed=0
  for(const {_id,room} of spaces){
    for(const round of [...room.history,room.round]){
      for(const r of round.requests||[]){
        if(r.status==='confirmed')continue
        const key=r.normalizedName+'|'+r.unit
        const row=unmet.get(key)||{name:r.itemName,unit:r.unit,quantity:0,flats:new Set<string>()}
        row.quantity+=r.quantity;row.flats.add(_id+':'+r.flat);unmet.set(key,row)
      }
      if(round.status==='Open'||!round.orders)continue
      if(round.status==='Completed')completed++
      const goods=round.catalog||room.shop.products
      const c=compile(round.orders,round.rates,goods)
      const served=new Set(c.flats.map(f=>f.flat))
      for(const r of round.requests||[])if(r.status==='confirmed')served.add(r.flat)
      if(served.size)societies.add(_id)
      for(const flat of served){const id=_id+':'+flat;flats.set(id,(flats.get(id)||0)+1)}
      let roundRevenue=extraBill(round.requests)
      for(const flat of c.flats){roundRevenue+=c.bill(flat.packs);savings+=c.saved(flat.packs)}
      revenue+=roundRevenue
      if(round.closedAt && round.closedAt>=start && round.closedAt<=now)week+=roundRevenue
      roundBars.push({id:round.id,at:round.closedAt||0,label:round.title?`#${round.id} · ${round.title}`:`#${round.id}`,revenue:roundRevenue})
      for(const i of c.products){
        const g=goods[i],unit=productBase(g).baseUnit,key=g.name+'|'+unit
        const row=items.get(key)||{name:g.name,unit,quantity:0,revenue:0}
        const sales=c.flats.reduce((n,f)=>n+Math.round((f.packs[i]||0)*c.rates[i]),0)
        row.quantity=Number((row.quantity+c.baseCounts[i]).toFixed(3));row.revenue+=sales;items.set(key,row)
        if(g.costPrice!==undefined){costedSales+=sales;margin+=sales-c.baseCounts[i]*g.costPrice}
        const liveItem=room.shop.products[i]
        if(liveItem && liveItem.active && liveItem.stock<=0){
          const uRow=unmet.get(key)||{name:g.name,unit,quantity:0,flats:new Set<string>()}
          uRow.quantity=Number((uRow.quantity+c.baseCounts[i]).toFixed(3))
          for(const f of c.flats)if(f.packs[i])uRow.flats.add(_id+':'+f.flat)
          unmet.set(key,uRow)
        }
      }
    }
  }
  const khata=khataCustomers.reduce(
    (acc,cust)=>{
      const bal=outstanding(cust.entries,now).balance
      if(bal>0){acc.outstanding+=bal;acc.dueCustomers++}
      return acc
    },
    {outstanding:0,dueCustomers:0},
  )
  const rounds=roundBars
    .sort((a,b)=>(a.at-b.at)||(a.id-b.id))
    .slice(-6)
    .map(({label,revenue:rev})=>({label,revenue:rev}))
  return {
    revenue,
    week,
    savings,
    margin:costedSales?Math.round(margin):null,
    marginPercent:costedSales?100*margin/costedSales:null,
    completed,
    societies:societies.size,
    flats:flats.size,
    repeat:flats.size?100*[...flats.values()].filter(v=>v>=2).length/flats.size:0,
    khata,
    rounds,
    byRevenue:[...items.values()].sort((a,b)=>b.revenue-a.revenue).slice(0,5),
    byQuantity:[...items.values()].sort((a,b)=>b.quantity-a.quantity).slice(0,5),
    unmet:[...unmet.values()].map(r=>({...r,flats:r.flats.size})).sort((a,b)=>b.flats-a.flats||b.quantity-a.quantity),
  }
}
