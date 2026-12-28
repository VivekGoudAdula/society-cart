import {test} from 'node:test'
import assert from 'node:assert/strict'
import {outstanding,reminder,type Entry} from '../frontend/src/ledger'
test('reminders preserve Unicode names, recipient, language and payment details',()=>{
  for(const [lang,word] of [['en','Hello'],['hi','नमस्ते'],['te','నమస్కారం']]){
    const customer={_id:'a',flat:'101',name:'Rani 🌻',phone:'9000000001',preferred_language:lang,entries:[{id:'test',source:'manual',type:'credit',amount:500,created_at:1,note:''} as Entry]}
    const result=reminder(customer,'A & B','market@bank')
    assert.ok(result.text.startsWith(word))
    const url=new URL(result.url)
    assert.equal(url.pathname,'/919000000001')
    assert.equal(url.searchParams.get('text'),result.text)
    assert.equal(new URL(result.text.split('\n')[1]).searchParams.get('pn'),'A & B')
    assert.equal(new URL(reminder({...customer,phone:'09000000001'},'A & B','').url).pathname,'/919000000001')
    assert.equal(reminder({...customer,phone:''},'Shop','').url,'')
    assert.ok(!reminder(customer,'Shop','').text.includes('upi://pay'))
  }
})
test('partial payments retire the oldest credit first and reversals count once',()=>{
  const day=86400000
  const row=(type:Entry['type'],amount:number,date:number):Entry=>({id:String(date),type,amount,source:'manual',note:'',created_at:date*day})
  const entries=[row('credit',500,1),row('credit',400,10),row('payment',600,12)]
  assert.deepEqual(outstanding(entries,20*day),{balance:300,days:10})
  assert.deepEqual(outstanding([...entries,row('payment',300,18)],20*day),{balance:0,days:0})
})
