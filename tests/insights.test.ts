import {test} from 'node:test'
import assert from 'node:assert/strict'
import {insights} from '../backend/insights'
import {initialShop} from '../frontend/src/catalog'
import {compile} from '../frontend/src/buying'
import type {Room} from '../backend/room-api'
test('archived and current bills reconcile by flat across repeated rounds',()=>{
  const shop=initialShop(),now=Date.now(),orders=[{flat:'A1',packs:[2]},{flat:'B2',packs:[1]}]
  const round={id:2,title:'Round Two',status:'Packed',closedAt:now,orders,catalog:shop.products,rates:shop.products.map(p=>p.retail)}
  const khata=[{entries:[{id:'c1',type:'credit' as const,amount:750,note:'',source:'manual' as const,created_at:now-86400000}]}]
  const room={shop,round:{...round,requests:[{id:'u1',flat:'A1',originalText:'2 kg quinoa',itemName:'Quinoa',normalizedName:'quinoa',quantity:2,unit:'kg' as const,requestedQuantity:2,requestedUnit:'kg',status:'unlisted' as const}]},history:[{...round,id:1,title:'Round One',status:'Completed',closedAt:now-9*86400000}]} as unknown as Room
  const report=insights([{_id:'garden',room}],now,khata)
  const c=compile(orders,round.rates,shop.products)
  const sum=orders.reduce((n,f)=>n+c.bill(f.packs),0)
  assert.equal(report.revenue,2*sum);assert.equal(report.week,sum);assert.equal(report.flats,2);assert.equal(report.repeat,100)
  assert.equal(report.byRevenue[0].revenue,report.revenue)
  assert.deepEqual(report.khata,{outstanding:750,dueCustomers:1})
  assert.equal(report.rounds.length,2)
  assert.equal(report.rounds[1].revenue,sum)
  assert.equal(report.unmet[0].name,'Quinoa')
})
