import {test} from 'node:test'
import assert from 'node:assert/strict'
import {purchaseList} from '../backend/reorder'
import {initialShop} from '../frontend/src/catalog'
import type {Room} from '../backend/room-api'
test('two societies need 35 kg, stock 10 kg, buffered 27.5 kg rounds up to 30 kg',()=>{
  const rice={...initialShop().products[0],stock:2,costPrice:60}
  const rooms=['Open','Packed'].map((status,i)=>({round:{status},members:[{flat:'A'+i,packs:[i+3]}]} as Room))
  assert.deepEqual(purchaseList([rice],rooms)[0],{name:rice.name,unit:'kg',needed:35,stock:10,suggested:30,cost:1800})
})
test('delivered flats in packed rounds are excluded and zero-shortfall costs omit buffer',()=>{
  const sugar={...initialShop().products[1],stock:20}
  const rooms=[
    {round:{status:'Packed',collected:['101']},members:[{flat:'101',packs:[5]},{flat:'102',packs:[10]}]} as Room,
  ]
  assert.deepEqual(purchaseList([sugar],rooms)[0],{name:sugar.name,unit:'kg',needed:10,stock:20,suggested:0,cost:null})
})
