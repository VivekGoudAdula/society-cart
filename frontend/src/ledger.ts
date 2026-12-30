export type Entry = {id:string; type:'credit'|'payment'; amount:number; note:string; source:'manual'|'voice'|'round'|'public'; created_at:number; corrects_entry_id?:string; isDemo?:boolean}
export type Customer = {_id:string; name:string; phone:string; email?:string; whatsappConsent?:boolean; flat:string; preferred_language:string; last_reminded_at?:number; isDemo?:boolean; entries:Entry[]}
export function customerMatch(customer:Customer, query:string){
  const fold=(s:string)=>s.normalize('NFKC').toLocaleLowerCase().trim()
  const q=fold(query)
  if(fold(customer.name+' '+customer.flat+' '+customer.phone).includes(q)) return true
  if(q.length<3)return false
  return fold(customer.name).split(/\s+/).some(word=>{
    let distances=Array.from({length:q.length+1},(_,i)=>i)
    for(const char of word){
      const next=[distances[0]+1]
      for(let i=1;i<=q.length;i++)next.push(Math.min(next[i-1]+1,distances[i]+1,distances[i-1]+Number(char!==q[i-1])))
      distances=next
    }
    return distances[q.length]<=1
  })
}
export function outstanding(entries:Entry[], now=Date.now()) {
  const credits=entries.filter(e=>e.type==='credit').sort((a,b)=>a.created_at-b.created_at)
  let payments=entries.reduce((n,e)=>n+(e.type==='payment'?e.amount:0),0)
  const balance=credits.reduce((n,e)=>n+e.amount,0)-payments
  for(const e of credits){
    if(payments<e.amount) return {balance,days:Math.max(0,Math.floor((now-e.created_at)/86400000))}
    payments-=e.amount
  }
  return {balance,days:0}
}
import {reminders,type MerchantLanguage} from './merchantLanguage'
import {mobile} from './contacts'
export function reminder(c:Customer,shop:string,upi:string){
  const balance=outstanding(c.entries).balance
  const language:MerchantLanguage=c.preferred_language==='hi'||c.preferred_language==='te'?c.preferred_language:'en'
  const text=reminders[language](c.name,balance,shop)+(upi?'\nupi://pay?'+new URLSearchParams({pa:upi,pn:shop,am:String(balance),cu:'INR'}):'')
  const digits=mobile(c.phone)
  return {text,url:digits?'https://wa.me/'+digits+'?text='+encodeURIComponent(text):''}
}
