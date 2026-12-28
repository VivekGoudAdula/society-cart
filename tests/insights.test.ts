import {test} from 'node:test'
import assert from 'node:assert/strict'
import {insights} from '../backend/insights'
import {initialShop} from '../frontend/src/catalog'
import {compile} from '../frontend/src/buying'
import type {Room} from '../backend/room-api'
test('archived and current bills reconcile by flat across repeated rounds',()=>{
  const shop=initialShop(),now=Date.now(),orders=[{flat:'A1',packs:[2]},{flat:'B2',packs:[1]}]
  const round={id:2,status:'Packed',closedAt:now,orders,catalog:shop.products,rates:shop.products.map(p=>p.retail)}
  const room={shop,round,history:[{...round,id:1,status:'Completed',closedAt:now-9*86400000}]} as unknown as Room
  const report=insights([{_id:'garden',room}],now)
  const c=compile(orders,round.rates,shop.products)
  const sum=orders.reduce((n,f)=>n+c.bill(f.packs),0)
  assert.equal(report.revenue,2*sum);assert.equal(report.week,sum);assert.equal(report.flats,2);assert.equal(report.repeat,100)
  assert.equal(report.byRevenue[0].revenue,report.revenue)
})
