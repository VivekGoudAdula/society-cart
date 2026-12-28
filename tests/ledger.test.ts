import {test} from 'node:test'
import assert from 'node:assert/strict'
import {outstanding,type Entry} from '../frontend/src/ledger'
test('partial payments retire the oldest credit first and reversals count once',()=>{
  const day=86400000
  const row=(type:Entry['type'],amount:number,date:number):Entry=>({id:String(date),type,amount,source:'manual',note:'',created_at:date*day})
  const entries=[row('credit',500,1),row('credit',400,10),row('payment',600,12)]
  assert.deepEqual(outstanding(entries,20*day),{balance:300,days:10})
  assert.deepEqual(outstanding([...entries,row('payment',300,18)],20*day),{balance:0,days:0})
})
