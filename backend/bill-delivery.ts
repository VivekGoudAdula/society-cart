import {createHash,createHmac} from 'node:crypto'
import type {Db} from 'mongodb'
import type {Bill,BillRef} from '../frontend/src/billModel'
import type {Room} from './room-api'
import type {Source} from './bills'
import {issueBill,deliveryContact} from './bills'
import {compile,extraBill} from '../frontend/src/buying'
import {delivery,printable,billDate} from '../frontend/src/billLanguage'

const hash=(v:unknown)=>createHash('sha256').update(JSON.stringify(v)).digest('hex')
const jobs=(db:Db)=>db.collection<{
  _id:string;store_id:string;key:string;ref:BillRef;channel:'email'|'whatsapp';
  status:string;attempts:number;next:number;lease?:number;error?:string
}>('billDeliveryJobs')

// Capture an order confirmation at the price visible when the order was saved.
// Final locked bills remain available separately after the round closes.
export async function orderReceipt(db:Db,code:string,account:string){
  const space=await db.collection<{_id:string;room:Room}>('societies').findOne({_id:code})
  if(!space?.room.storeOwner)return
  const owner=space.room.storeOwner
  const room=space.room, member=room.members.find(m=>m.account===account && !m.merchant && !m.coordinator)
  if(!member||!member.packs.some(Boolean))return
  const r=room.round, goods=room.shop.products
  const c=compile(room.members,r.rates,goods)
  const id=hash([code,r.id,member.flat,member.packs,(r.requests||[]).filter(q=>q.flat===member.flat)])
  const ref:BillRef={kind:'receipt',id}
  const date=Date.now(), lines=goods.flatMap((g,i)=>member.packs[i]>0?[{
    name:g.name+' ('+g.pack+' '+g.unit+')',qty:String(member.packs[i]),rate:c.rates[i],
    amount:Math.round(member.packs[i]*c.rates[i])
  }]:[])
  for(const q of r.requests||[])if(q.flat===member.flat&&q.status==='confirmed'&&q.productIndex===undefined)
    lines.push({name:q.itemName,qty:q.quantity+' '+q.unit,rate:q.unitPrice||0,amount:Math.round(q.quantity*(q.unitPrice||0))})
  const total=c.bill(member.packs)+extraBill(r.requests,member.flat)
  const settings=await db.collection<{_id:string;upi?:string}>('merchantSettings').findOne({_id:owner})
  const bill:Bill={number:'SC-'+id.slice(0,12).toUpperCase(),shop:room.store,date,name:member.name,flat:member.flat,
    lines,savings:c.saved(member.packs),total,paid:0,due:total,language:'en',upi:settings?.upi||''}
  const source:Source={ref,bill,label:[room.name,member.name,member.flat].join(' · '),contact:{account}}
  await db.collection<{_id:string;store_id:string;source:Source}>('orderReceipts')
    .updateOne({_id:id},{$setOnInsert:{store_id:owner,source}},{upsert:true})
  await enqueue(db,owner,ref)
}

export async function enqueue(db:Db,owner:string,ref:BillRef,retry=false){
  const issued=await issueBill(db,owner,ref)
  if(!issued)return false
  const key=hash([ref])
  for(const channel of ['email','whatsapp'] as const){
    const _id=hash([owner,key,channel])
    await jobs(db).updateOne({_id},{$setOnInsert:{
      store_id:owner,key,ref,channel,status:'queued',attempts:0,next:Date.now()
    }},{upsert:true})
    if(retry)await jobs(db).updateOne({_id,status:{$in:['failed','needs email','needs consent or number','not configured']}},
      {$set:{status:'queued',attempts:0,next:Date.now()}})
  }
  return true
}

export async function processBillJobs(db:Db){
  const url=process.env.BILL_DISPATCH_URL,secret=process.env.BILL_DISPATCH_SECRET
  if(!url||!secret||!/^https:\/\//.test(url)){
    await jobs(db).updateMany({status:'queued'},{$set:{status:'not configured',next:Date.now()+300000}})
    return
  }
  for(let i=0;i<10;i++){
    const now=Date.now()
    const job=await jobs(db).findOneAndUpdate({status:{$in:['queued','retry','sending','not configured']},next:{$lte:now}},
      {$set:{status:'sending',next:now+120000},$inc:{attempts:1}},{returnDocument:'after'})
    if(!job)break
    try{
      const issued=await issueBill(db,job.store_id,job.ref)
      if(!issued)throw Error('Bill unavailable')
      // Resolve explicit WhatsApp opt-in on the server.
      if(job.channel==='whatsapp'){
        const contact=await deliveryContact(db,job.store_id,job.ref)
        if(!issued.phone || !contact?.whatsappConsent){
          await jobs(db).updateOne({_id:job._id},{$set:{status:'needs consent or number'}});continue
        }
      }else if(!issued.email){
        await jobs(db).updateOne({_id:job._id},{$set:{status:'needs email'}});continue
      }
      const {subject,message}=delivery(issued,process.env.SC_ORIGIN||'https://societycart-bimtech.vercel.app')
      const payload=JSON.stringify({channel:job.channel,to:job.channel==='email'?issued.email:issued.phone,
        name:issued.bill.name||'Customer',amount:issued.bill.total,link:(process.env.SC_ORIGIN||'https://societycart-bimtech.vercel.app')+'/b/'+issued.token,
        subject,message,number:issued.bill.number,date:billDate(issued.bill.date),shop:issued.bill.shop,upi:issued.bill.upi,...printable(issued.bill)})
      const timestamp=String(Date.now())
      const signature=createHmac('sha256',secret).update(timestamp+'.'+payload).digest('hex')
      const response=await fetch(url,{method:'POST',headers:{'content-type':'application/json','x-bill-time':timestamp,'x-bill-signature':signature},body:payload,signal:AbortSignal.timeout(23000)})
      if(response.status===503){
        await jobs(db).updateOne({_id:job._id},{$set:{status:'not configured',next:now+300000}});continue
      }
      if(!response.ok)throw Error('Delivery failed')
      await jobs(db).updateOne({_id:job._id},{$set:{status:'accepted'}})
    }catch{
      await jobs(db).updateOne({_id:job._id},{$set:{status:job.attempts>=3?'failed':'retry',next:now+60000}})
    }
  }
}
