import {test} from 'node:test'
import assert from 'node:assert/strict'
import {createHmac} from 'node:crypto'
import {testMongo} from './test-mongo.mjs'
import {connect} from './database'
import {initialShop} from '../frontend/src/catalog'
import {first} from './rounds'
import {orderReceipt,processBillJobs,enqueue} from './bill-delivery'

test('order receipts queue once and respect WhatsApp consent',async t=>{
  const mongo=await testMongo()
  t.after(()=>mongo.stop())
  const uri=new URL(mongo.getUri());uri.searchParams.set('retryWrites','false')
  const connection=await connect(uri.href,'delivery_test')
  t.after(()=>connection.client.close())
  const db=connection.db,shop=initialShop()
  const packs=shop.products.map((_,i)=>i?0:2)
  const room={name:'Garden',store:'Shop',storeOwner:'owner',shop,round:first(),
    members:[{name:'Test Resident',flat:'101',account:'resident',packs}],history:[]}
  await db.collection('societies').insertOne({_id:'space',room})
  await db.collection('users').insertOne({_id:'resident',email:'test@example.test',phone:'919876543210',role:'resident',whatsappConsent:false})
  await orderReceipt(db,'space','resident')
  await orderReceipt(db,'space','resident')
  assert.equal(await db.collection('orderReceipts').countDocuments(),1)
  assert.equal(await db.collection('billDeliveryJobs').countDocuments(),2)
  const oldFetch=globalThis.fetch
  const env={...process.env}
  t.after(()=>{globalThis.fetch=oldFetch;process.env=env})
  process.env.BILL_DISPATCH_URL='https://example.test/api/dispatch'
  process.env.BILL_DISPATCH_SECRET='local-test-secret'
  let sent=0
  globalThis.fetch=async (_url,init)=>{
    sent++
    const headers=init!.headers as Record<string,string>,body=String(init!.body)
    assert.equal(headers['x-bill-signature'],createHmac('sha256','local-test-secret').update(headers['x-bill-time']+'.'+body).digest('hex'))
    assert.equal(JSON.parse(body).channel,'email')
    return new Response(null,{status:202})
  }
  await processBillJobs(db)
  assert.equal(sent,1)
  assert.equal(await db.collection('billDeliveryJobs').countDocuments({status:'accepted'}),1)
  assert.equal(await db.collection('billDeliveryJobs').countDocuments({status:'needs consent or number'}),1)
  await processBillJobs(db)
  assert.equal(sent,1)
})
