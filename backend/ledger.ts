import type { Db } from 'mongodb'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { randomUUID } from 'node:crypto'
import type { Customer, Entry } from '../frontend/src/ledger'
import type { Room } from './room-api'
import {compile,extraBill} from '../frontend/src/buying'
import {purchaseList} from './reorder'
import {insights} from './insights'
import {ensureStoreSlug,isValidSlug,type PublicOrder} from './public-store'
import {extractDaybookEntries,syncAutoDaybookEntries} from './daybook'
import {istDateKey,type DaybookEntry,type DaybookType} from '../frontend/src/daybookModel'
import {buildTodaySummary} from './today'
import {billingEmail,mobile} from '../frontend/src/contacts'
import {billChoices,issueBill,revokeBill,emailPayload,saveBillContact} from './bills'
import {enqueue} from './bill-delivery'
import {clearDemoDataForStore,loadDemoDataForStore} from './demo'

export async function ledger(req:IncomingMessage,res:ServerResponse,db:Db,store_id:string) {
  function reply(status:number,data:unknown){
    res.writeHead(status,{'Content-Type':'application/json'})
    res.end(JSON.stringify(data))
  }
  let raw=''
  for await(const chunk of req){raw+=chunk;if(raw.length>12000)return reply(413,{error:'Entry is too long.'})}
  let body
  try{body=JSON.parse(raw)}catch{return reply(400,{error:'Invalid entry.'})}
  const customers=db.collection<Customer & {store_id:string;created_at:number}>('khataCustomers')
  const clean=(v:unknown,max:number)=>typeof v==='string'?v.trim().slice(0,max):''
  if(body?.action==='billChoices')return reply(200,await billChoices(db,store_id))
  if(body?.action==='queueBills'){
    if(!Array.isArray(body.refs)||body.refs.length>100)return reply(400,{error:'Select up to 100 bills.'})
    let count=0
    for(const ref of body.refs){
      if(!ref||!['flat','order','entry','receipt'].includes(ref.kind))continue
      if(await enqueue(db,store_id,ref,true))count++
    }
    return reply(200,{count})
  }
  if(body?.action==='billContact'){
    const ok=await saveBillContact(db,store_id,body.token,body.phone,body.email)
    return ok?reply(200,{ok:true}):reply(400,{error:'Check the bill and Indian mobile number.'})
  }
  if(body?.action==='emailBill'){
    const payload=await emailPayload(db,store_id,body.token,body.expected)
    if(payload==='limited')return reply(429,{error:'Email limit reached.'})
    return payload?reply(200,payload):reply(409,{error:'Please reopen the bill to check the recipient.'})
  }
  if(body?.action==='issueBill'){
    const issued=await issueBill(db,store_id,body.ref)
    return issued?reply(200,issued):reply(404,{error:'Bill unavailable.'})
  }
  if(body?.action==='revokeBill'){
    const ok=await revokeBill(db,store_id,body.token)
    return ok?reply(200,{ok}):reply(404,{error:'Bill unavailable.'})
  }
  if(body?.action==='today'){
    return reply(200,await buildTodaySummary(db,store_id))
  }
  if(body?.action==='loadDemo'){
    return reply(200,await loadDemoDataForStore(db,store_id))
  }
  if(body?.action==='clearDemo'){
    return reply(200,await clearDemoDataForStore(db,store_id))
  }
  if(body?.action==='insights'){
    const allSpaces=await db.collection<{_id:string;room:Room}>('societies').find({'room.storeOwner':store_id}).toArray()
    const linked=allSpaces.filter(s=>s.room.storeCode)
    const spaces=linked.length?linked:allSpaces
    const khata=await customers.find({store_id},{projection:{entries:1}}).toArray()
    return reply(200,insights(spaces,Date.now(),khata))
  }
  if(body?.action==='reorder'||body?.action==='orderSupplies'){
    const spaces=await db.collection<{room:Room}>('societies').find({'room.storeOwner':store_id}).toArray()
    const master=spaces.find(s=>!s.room.storeCode)
    if(!master)return reply(404,{error:'Store unavailable.'})
    const linked=spaces.filter(s=>s.room.storeCode).map(s=>s.room)
    const rows=purchaseList(master.room.shop.products,linked.length?linked:[master.room])
    const orders=db.collection<{store_id:string;at:number;list:{name:string;unit:string;needed:number;stock:number;suggested:number;cost:number|null}[]}>('supplierOrders')
    if(body.action==='orderSupplies'){
      const list=rows.filter(r=>r.suggested>0)
      if(!list.length || JSON.stringify(list)!==body.snapshot)return reply(409,{error:'Demand changed. Refresh the purchase list.'})
      await orders.insertOne({store_id,at:Date.now(),list})
    }
    const history=await orders.find({store_id},{sort:{at:-1},limit:20,projection:{_id:0,at:1,list:1}}).toArray()
    return reply(200,{rows,last:history[0]?.at||null,history})
  }
  const settings=db.collection<{_id:string;upi?:string;slug?:string}>('merchantSettings')
  async function getStoreMaster(){
    const master=await db.collection<{room:Room}>('societies').findOne({'room.storeOwner':store_id,'room.storeCode':{$exists:false}})
      ?? await db.collection<{room:Room}>('societies').findOne({'room.storeOwner':store_id})
    return master?.room
  }
  if(body?.action==='settings'){
    const doc=await settings.findOne({_id:store_id})
    const room=await getStoreMaster()
    const slug=doc?.slug || (room?await ensureStoreSlug(db,store_id,room.store):'')
    const newPublicCount=await db.collection<PublicOrder>('publicOrders').countDocuments({store_id,status:'New'})
    return reply(200,{upi:doc?.upi||'',slug,newPublicCount})
  }
  if(body?.action==='setUpi'){
    const upi=clean(body.upi,100)
    if(upi&&!/^[\w.\-]+@[a-z\d.\-]{2,}$/i.test(upi))return reply(400,{error:'Enter a UPI ID such as shop@bank.'})
    await settings.updateOne({_id:store_id},{$set:{upi}},{upsert:true})
    return reply(200,{upi})
  }
  if(body?.action==='setSlug'){
    const slug=clean(body.slug,48).toLowerCase()
    if(!isValidSlug(slug))return reply(400,{error:'Use 2–48 lowercase letters, numbers, or hyphens for the store link.'})
    const conflict=await settings.findOne({slug,_id:{$ne:store_id}})
    if(conflict)return reply(409,{error:'That store link is already in use. Choose another.'})
    await settings.updateOne({_id:store_id},{$set:{slug}},{upsert:true})
    return reply(200,{slug})
  }
  if(body?.action==='publicOrders'){
    const doc=await settings.findOne({_id:store_id},{projection:{slug:1}})
    const room=await getStoreMaster()
    const slug=doc?.slug || (room?await ensureStoreSlug(db,store_id,room.store):'')
    const orders=await db.collection<PublicOrder>('publicOrders').find({store_id},{sort:{created_at:-1},limit:50,projection:{store_id:0}}).toArray()
    const newCount=orders.filter(o=>o.status==='New').length
    return reply(200,{slug,newCount,orders})
  }
  if(body?.action==='publicOrderStatus'){
    const orderId=clean(body.orderId,100)
    const status=clean(body.status,20) as PublicOrder['status']
    if(!orderId)return reply(400,{error:'Select an order.'})
    const patch:Partial<PublicOrder>={updated_at:Date.now()}
    if(status){
      if(!['New','Confirmed','Packed','Delivered','Declined'].includes(status))return reply(400,{error:'Invalid order status.'})
      patch.status=status
    }
    if(typeof body.paid==='boolean')patch.paid=body.paid
    const updated=await db.collection<PublicOrder>('publicOrders').updateOne({_id:orderId,store_id},{$set:patch})
    if(!updated.matchedCount)return reply(404,{error:'Order not found.'})
    return reply(200,{ok:true})
  }
  if(body?.action==='daybookList'){
    await syncAutoDaybookEntries(db,store_id)
    const entries=await db.collection<DaybookEntry & {store_id:string}>('daybookEntries')
      .find({store_id},{sort:{created_at:-1},limit:300,projection:{_id:0,store_id:0}})
      .toArray()
    return reply(200,{today:istDateKey(),entries})
  }
  if(body?.action==='daybookExtract'){
    const text=clean(body.text,500)
    if(!text)return reply(400,{error:'Type or dictate an entry first.'})
    const result=await extractDaybookEntries(text)
    if(!result.entries.length)return reply(422,{error:'Could not understand any entries. Use positive whole amounts below.'})
    return reply(200,result)
  }
  if(body?.action==='daybookSave'){
    if(body.confirmed!==true || !Array.isArray(body.entries) || !body.entries.length || body.entries.length>30){
      return reply(400,{error:'Confirm at least one valid daybook entry.'})
    }
    const daybook=db.collection<DaybookEntry & {store_id:string}>('daybookEntries')
    const toInsert:(DaybookEntry & {store_id:string})[]=[]
    for(const rawEntry of body.entries){
      const id=clean(rawEntry?.id,160)
      const type=clean(rawEntry?.type,20) as DaybookType
      const amount=Number(rawEntry?.amount)
      const date=clean(rawEntry?.date,10) || istDateKey()
      const note=clean(rawEntry?.note,160)
      const category=clean(rawEntry?.category,40)
      const source=rawEntry?.source==='voice'?'voice':'manual'
      const corrects=clean(rawEntry?.corrects_entry_id,160)
      if(!/^[-a-zA-Z0-9:]{8,160}$/.test(id) || !['sale_cash','sale_upi','expense','purchase'].includes(type) || !Number.isSafeInteger(amount) || amount<=0 || amount>10000000 || !/^\d{4}-\d{2}-\d{2}$/.test(date)){
        return reply(400,{error:'Enter positive whole-rupee amounts with a valid date and type.'})
      }
      if(corrects){
        const orig=await daybook.findOne({store_id,id:corrects},{projection:{id:1}})
        if(!orig)return reply(400,{error:'Original entry not found for correction.'})
      }
      toInsert.push({
        id,
        store_id,
        type,
        amount,
        ...(category?{category}:{}),
        ...(note?{note}:{}),
        source,
        date,
        created_at:Date.now(),
        ...(corrects?{corrects_entry_id:corrects}:{}),
      })
    }
    for(const doc of toInsert){
      await daybook.updateOne({store_id,id:doc.id},{$setOnInsert:doc},{upsert:true})
    }
    return reply(201,{ok:true,saved:toInsert.length})
  }
  if(body?.action==='list') return reply(200,await customers.find({store_id},{projection:{store_id:0}}).toArray())
  if(body?.action==='customer'){
    const name=clean(body.name,80),phone=mobile(body.phone),email=billingEmail(body.email)
    if(!name || (body.phone&&!phone))return reply(400,{error:'Enter a name and a valid Indian mobile number.'})
    if(body.email&&!email)return reply(400,{error:'Enter a valid email address.'})
    const customer={_id:randomUUID(),store_id,name,phone,email,whatsappConsent:body.whatsappConsent==='on'||body.whatsappConsent===true,flat:clean(body.flat,24),preferred_language:clean(body.language,2)||'en',created_at:Date.now(),entries:[]}
    await customers.insertOne(customer)
    return reply(201,{id:customer._id})
  }
  if(body?.action==='extract'){
    const text=clean(body.text,500)
    if(!text || !process.env.GROQ_API_KEY)return reply(422,{error:'Fill in the customer, amount and entry type below.'})
    try {
      const response=await fetch('https://api.groq.com/openai/v1/chat/completions',{method:'POST',headers:{Authorization:'Bearer '+process.env.GROQ_API_KEY,'Content-Type':'application/json'},signal:AbortSignal.timeout(15000),body:JSON.stringify({model:'openai/gpt-oss-20b',temperature:0,response_format:{type:'json_object'},messages:[{role:'system',content:'Extract a kirana ledger entry in English, Hindi, Telugu or mixed speech. Return JSON {action:credit|payment|null,customer_name:string,amount:number|null,note:string}. Credit is goods sold on udhaar, payment is money received. Translate number words. Leave unclear fields empty. Never invent an amount or customer.'},{role:'user',content:text}]})})
      if(!response.ok)throw Error()
      const draft=JSON.parse((await response.json()).choices[0].message.content)
      return reply(200,{type:['credit','payment'].includes(draft.action)?draft.action:'',amount:Number.isSafeInteger(draft.amount)&&draft.amount>0?draft.amount:null,name:clean(draft.customer_name,80),note:clean(draft.note,240)})
    }catch{return reply(422,{error:'Could not understand the entry. Fill in the fields below.'})}
  }
  const scope={store_id,_id:clean(body?.customer,100)}
  if(body?.action==='reminded'){
    const last_reminded_at=Date.now()
    const updated=await customers.updateOne(scope,{$set:{last_reminded_at}})
    if(!updated.matchedCount)return reply(404,{error:'Choose a customer from your store.'})
    return reply(200,{last_reminded_at})
  }
  if(body?.action==='updateCustomer'){
    const phone=mobile(body.phone),email=billingEmail(body.email)
    const preferred_language=clean(body.language,2)
    if(body.phone&&!phone)return reply(400,{error:'Enter a valid Indian mobile number.'})
    if(body.email&&!email)return reply(400,{error:'Enter a valid email address.'})
    const patch:Record<string,string|boolean>={}
    if(body.whatsappConsent!==undefined)patch.whatsappConsent=body.whatsappConsent==='on'||body.whatsappConsent===true
    if(body.email!==undefined)patch.email=email
    if(body.flat!==undefined)patch.flat=clean(body.flat,24)
    if(body.phone!==undefined)patch.phone=phone
    if(preferred_language==='en'||preferred_language==='hi'||preferred_language==='te')patch.preferred_language=preferred_language
    if(!Object.keys(patch).length)return reply(400,{error:'Provide a phone number or language to update.'})
    const updated=await customers.updateOne(scope,{$set:patch})
    if(!updated.matchedCount)return reply(404,{error:'Choose a customer from your store.'})
    return reply(200,patch)
  }
  if(body?.action==='erase' && body.confirmed===true){
    await customers.deleteOne(scope)
    return reply(200,{ok:true})
  }
  if(body?.action!=='entry'||body.confirmed!==true || !Number.isSafeInteger(body.amount)||body.amount<=0||body.amount>1000000||!['credit','payment'].includes(body.type)||!/^[-a-zA-Z0-9:]{8,160}$/.test(body.id))return reply(400,{error:'Confirm a whole-rupee entry between ₹1 and ₹10,00,000.'})
  const existing=await customers.findOne(scope)
  if(!existing)return reply(404,{error:'Choose a customer from your store.'})
  if(body.source==='round'){
    const society=await db.collection<{_id:string;room:Room}>('societies').findOne({_id:clean(body.society,20),'room.storeOwner':store_id})
    const room=society?.room
    const round=room?.round
    const flat=clean(body.flat,24)
    if(!room || !round || round.id!==body.round || round.status!=='Packed' || round.payments?.[flat]==='Paid')
      return reply(409,{error:'Only a delivered, unpaid bill can be added.'})
    const order=round.orders?.find(o=>o.flat===flat)
    const total=compile(round.orders||[],round.rates,round.catalog||room.shop.products).bill(order?.packs||[])+extraBill(round.requests,flat)
    if(body.amount!==total || body.type!=='credit')return reply(409,{error:'Reopen the bill to confirm its current amount.'})
    body.id='round:'+society._id+':'+round.id+':'+flat
  }
  if(body.source==='public'){
    const publicOrderId=clean(body.publicOrderId,100)
    const pubOrder=await db.collection<PublicOrder>('publicOrders').findOne({_id:publicOrderId,store_id})
    if(!pubOrder || pubOrder.status==='Declined' || pubOrder.paid || pubOrder.khataAdded)
      return reply(409,{error:'Only an unpaid store order can be added to Khata.'})
    if(body.amount!==pubOrder.estimatedTotal || body.type!=='credit')
      return reply(409,{error:'Confirm the exact order amount to add credit.'})
    body.id='public:'+publicOrderId
  }
  if(body.corrects && !existing.entries.some(e=>e.id===body.corrects)) return reply(400,{error:'Choose an original entry.'})
  const entry:Entry={id:body.id,amount:body.amount,type:body.type,note:clean(body.note,240),source:['voice','round','public'].includes(body.source)?body.source:'manual',created_at:Date.now(),...(body.corrects?{corrects_entry_id:body.corrects}:{})}
  const result=await customers.updateOne({...scope,'entries.id':{$ne:entry.id}},{$push:{entries:entry}})
  if(result.modifiedCount && body.source==='public'){
    await db.collection<PublicOrder>('publicOrders').updateOne({_id:clean(body.publicOrderId,100),store_id},{$set:{khataAdded:true,updated_at:Date.now()}})
  }
  if(result.modifiedCount && body.type==='payment'){
    await syncAutoDaybookEntries(db,store_id)
  }
  return reply(result.modifiedCount?201:409,result.modifiedCount?{ok:true,id:entry.id}:{error:'Entry already recorded. Refresh the statement.'})
}
