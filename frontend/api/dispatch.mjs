import {createHmac,timingSafeEqual} from 'node:crypto'
import {configured,sendBill} from '../server/bill-mail.mjs'

export default async function dispatch(req,res){
  res.setHeader('Cache-Control','no-store')
  const reply=(status)=>{res.status(status).end()}
  const secret=process.env.BILL_DISPATCH_SECRET
  if(req.method!=='POST'||!secret||!req.body||typeof req.body!=='object')return reply(403)
  const body=JSON.stringify(req.body),time=req.headers['x-bill-time'],signature=req.headers['x-bill-signature']
  if(body.length>100000 || typeof time!=='string'||!/^\d{13}$/.test(time)||Math.abs(Date.now()-Number(time))>60000||
    typeof signature!=='string'||!(/^[a-f0-9]{64}$/.test(signature)))return reply(403)
  const expected=createHmac('sha256',secret).update(time+'.'+body).digest()
  if(!timingSafeEqual(expected,Buffer.from(signature,'hex')))return reply(403)
  const d=req.body
  try{
    if(d.channel==='email'){
      if(!configured())return reply(503)
      await sendBill(d)
    }else if(d.channel==='whatsapp'){
      const {WHATSAPP_TOKEN:token,WHATSAPP_PHONE_ID:phone,WHATSAPP_TEMPLATE:template,WHATSAPP_LANGUAGE:language='en'}=process.env
      if(!token||!/^\d+$/.test(phone||'')||!template)return reply(503)
      if(!/^91[6-9]\d{9}$/.test(d.to)||typeof d.link!=='string'||!d.link.startsWith((process.env.SC_PUBLIC_ORIGIN||'https://societycart-bimtech.vercel.app')+'/b/'))return reply(400)
      const response=await fetch('https://graph.facebook.com/v22.0/'+phone+'/messages',{
        method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
        body:JSON.stringify({messaging_product:'whatsapp',to:d.to,type:'template',template:{
          name:template,language:{code:language},components:[{type:'body',parameters:[
            {type:'text',text:String(d.name).slice(0,80)},{type:'text',text:String(d.amount)},
            {type:'text',text:d.link}
          ]}]
        }}),signal:AbortSignal.timeout(15000)
      })
      if(!response.ok)return reply(502)
    }else return reply(400)
    return reply(202)
  }catch{return reply(502)}
}
