import {useEffect,useState} from 'react'
import {VoiceButton} from './VoiceButton'
import {customerMatch,outstanding,reminder,type Customer} from './ledger'
import {khataLabels,type MerchantLanguage} from './merchantLanguage'
import {money} from './round'

async function api(action:string,fields:Record<string,unknown>={}){
  const r=await fetch('/api/ledger',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...fields})})
  const data=await r.json()
  if(!r.ok)throw Error(data.error)
  return data
}
export type RoundBill={society?:string;round?:number;flat?:string;amount:number;publicOrderId?:string;customerName?:string;customerPhone?:string}
export default function Khata({language,shop,bill}:{language:MerchantLanguage;shop:string;bill?:RoundBill}){
  const t=khataLabels[language]
  const [customers,list]=useState<Customer[]>([]),[selected,select]=useState(''),[search,filter]=useState(bill?.customerName||''),[sort,order]=useState<'balance'|'days'>('balance')
  const [text,typeText]=useState(''),[amount,setAmount]=useState(bill?String(bill.amount):''),[note,setNote]=useState(bill?.publicOrderId?`Store order · ${bill.customerName||''}`:bill?`Round ${bill.round} · Flat ${bill.flat}`:''),[kind,setKind]=useState('credit'),[source,setSource]=useState<'manual'|'voice'|'round'|'public'>(bill?.publicOrderId?'public':bill?'round':'manual')
  const [review,preview]=useState(''),[corrects,correct]=useState(''),[error,fail]=useState(''),[busy,lock]=useState(false)
  const customer=customers.find(c=>c._id===selected)
  const [upi,setUpi]=useState(''),[upiDraft,editUpi]=useState(''),[copied,copyStatus]=useState(''),[phoneDraft,setPhoneDraft]=useState('')
  useEffect(()=>{api('settings').then(d=>{setUpi(d.upi);editUpi(d.upi)}).catch(e=>fail(e.message))},[])
  useEffect(()=>{setPhoneDraft(customer?.phone||'')},[selected])
  const due=customers.filter(c=>outstanding(c.entries).balance>0).sort((a,b)=>outstanding(b.entries).days-outstanding(a.entries).days||outstanding(b.entries).balance-outstanding(a.entries).balance)
  async function load(){list(await api('list'))}
  useEffect(()=>{load().catch(e=>fail(e.message))},[])
  async function act(fn:()=>Promise<void>){if(busy)return;lock(true);fail('');try{await fn()}catch(e){fail((e as Error).message)}finally{lock(false)}}
  async function parse(message:string,inputSource:string){
    typeText(message);setSource(inputSource as typeof source);preview('');correct('')
    await act(async()=>{
      const draft=await api('extract',{text:message})
      setAmount(draft.amount?String(draft.amount):'');setNote(draft.note);setKind(draft.type);select('')
      filter(draft.name)
      const exact=customers.filter(c=>c.name.toLowerCase()===draft.name.toLowerCase())
      if(exact.length===1)select(exact[0]._id)
    })
  }
  /** Render WhatsApp/Copy reminder action, Mark reminded trigger, and last-reminded age for a customer with balance > 0. */
  function renderReminderActions(c:Customer,showPhonePrompt:boolean){
    const {balance}=outstanding(c.entries)
    if(balance<=0)return null
    const message=reminder(c,shop,upi)
    const remindedDays=c.last_reminded_at?Math.max(0,Math.floor((Date.now()-c.last_reminded_at)/86400000)):null
    return <span className="khata-actions">
      {message.url ? (
        <a className="btn secondary reminder-btn" target="_blank" rel="noopener noreferrer" href={message.url}>{t.remind}</a>
      ) : (
        <button type="button" onClick={()=>act(async()=>{await navigator.clipboard.writeText(message.text);copyStatus(t.copiedFor(c.name))})}>{t.copyMessage}</button>
      )}
      <button type="button" disabled={busy} onClick={()=>act(async()=>{await api('reminded',{customer:c._id});await load()})}>{t.markReminded}</button>
      {remindedDays!==null && <small className="reminded-tag">{t.remindedAgo(remindedDays)}</small>}
      {!c.phone && showPhonePrompt && <small className="warning">{t.addPhonePrompt}</small>}
    </span>
  }
  const rows=customers.filter(c=>customerMatch(c,search)).sort((a,b)=>outstanding(b.entries)[sort]-outstanding(a.entries)[sort])
  const selectedBalance=customer?outstanding(customer.entries).balance:0
  return <section className="panel simple-list"><small>{t.privateNote}</small><h2>{t.title}</h2>
    <strong>{t.totalOutstanding} {money(customers.reduce((n,c)=>n+Math.max(0,outstanding(c.entries).balance),0))}</strong>
    {error && <p role="alert">{error}</p>}
    <details><summary>{t.storeSettings}</summary><div className="simple-form"><label>{t.upiLabel}<input placeholder="shop@bank" value={upiDraft} onChange={e=>editUpi(e.target.value)}/></label><button type="button" disabled={busy} onClick={()=>act(async()=>{const res=await api('setUpi',{upi:upiDraft});setUpi(res.upi);copyStatus(t.upiSaved)})}>{t.saveUpi}</button></div></details>
    <details open={due.length>0}><summary>{t.remindersDue} ({due.length})</summary>
      {!due.length && <p>{t.noReminders}</p>}
      {due.map(c=>{
        const {balance,days}=outstanding(c.entries)
        return <div className="line khata-due-row" key={c._id}><span>{t.owesFor(c.name,money(balance),days)}{c.isDemo && <span className="demo-tag">Demo</span>}</span>{renderReminderActions(c,true)}</div>
      })}
      <small role="status">{copied}</small>
    </details>
    <fieldset disabled={busy||!!review}><div className="simple-form">
      <label>Describe entry<input value={text} onChange={e=>typeText(e.target.value)} placeholder="Ramesh ne 300 diye"/></label>
      <VoiceButton language={language} onTranscript={v=>parse(v,'voice')}/><button onClick={()=>parse(text,'manual')}>Understand entry</button>
    </div>
    <div className="simple-form"><label>Search customers<input value={search} onChange={e=>filter(e.target.value)}/></label>
      <label>Sort by<select value={sort} onChange={e=>order(e.target.value as typeof sort)}><option value="balance">Amount owed</option><option value="days">Oldest unpaid credit</option></select></label></div>
    {rows.map(c=>{
      const info=outstanding(c.entries)
      return <div className="line customer-row" key={c._id}>
        <button type="button" className="role-row" aria-pressed={selected===c._id} onClick={()=>{select(c._id);correct('')}}>{c.name} · {c.flat||c.phone||c._id.slice(-5)} · {money(info.balance)} · {info.days} days</button>
        {c.isDemo && <span className="demo-tag">Demo</span>}
        {renderReminderActions(c,false)}
      </div>
    })}
    <details open={Boolean(bill?.customerName && !rows.length)}><summary>Add customer</summary><form className="simple-form" onSubmit={e=>{e.preventDefault();const form=e.currentTarget;const data=Object.fromEntries(new FormData(form));act(async()=>{const r=await api('customer',data);await load();select(r.id);filter('');form.reset()})}}>
      <label>Customer name<input required name="name" maxLength={80} defaultValue={bill?.customerName||''}/></label><label>Phone<input name="phone" type="tel" defaultValue={bill?.customerPhone||''}/></label><label>Flat<input name="flat" defaultValue={bill?.flat||''}/></label>
      <label>Preferred language<select name="language"><option value="en">English</option><option value="hi">हिन्दी</option><option value="te">తెలుగు</option></select></label><button>Add customer</button></form></details>
    {customer && <><h3>{customer.name} · {money(selectedBalance)}</h3>
      {renderReminderActions(customer,true)}
      {!customer.phone && (
        <div className="simple-form">
          <label>{t.phoneLabel}<input type="tel" value={phoneDraft} placeholder="9876543210" onChange={e=>setPhoneDraft(e.target.value)}/></label>
          <button type="button" disabled={busy||!phoneDraft.trim()} onClick={()=>act(async()=>{await api('updateCustomer',{customer:customer._id,phone:phoneDraft});copyStatus(t.phoneSaved);await load()})}>{t.savePhone}</button>
        </div>
      )}
      {customer.entries.map(e=><div className="line" key={e.id}><span>{new Date(e.created_at).toLocaleDateString()} · {e.type} {money(e.amount)} {e.note}{e.corrects_entry_id?' (correction)':''}</span>
      <button onClick={()=>{correct(e.id);setAmount(String(e.amount));setKind(e.type==='credit'?'payment':'credit');setNote('Correction');setSource('manual')}}>Correct</button></div>)}
      <button onClick={()=>{if(window.confirm('Permanently erase '+customer.name+' and their statement?'))act(async()=>{await api('erase',{customer:selected,confirmed:true});select('');await load()})}}>Delete customer data</button>
    </>}
    <form className="simple-form" onSubmit={e=>{e.preventDefault();if(customer)preview(crypto.randomUUID());else fail('Choose or add the customer first.')}}>
      <label>Entry type<select required value={kind} onChange={e=>setKind(e.target.value)}><option value="">Choose action</option><option value="credit">Add udhaar</option><option value="payment">Record payment</option></select></label>
      <label>Amount in rupees<input type="number" min="1" max="1000000" required value={amount} onChange={e=>setAmount(e.target.value)}/></label>
      <label>Note<input maxLength={240} value={note} onChange={e=>setNote(e.target.value)}/></label><button>Review entry</button></form></fieldset>
    {review && customer && <div className="payment-choice"><strong>{kind==='credit'?'Add udhaar':'Record payment'} of {money(Number(amount))} for {customer.name}?</strong><small>{shop} · {customer.flat} · {note}</small>
      <div className="inline-actions"><button disabled={busy} onClick={()=>act(async()=>{await api('entry',{...bill,id:review,customer:selected,type:kind,amount:Number(amount),source,note,corrects,confirmed:true});preview('');setAmount('');setNote('');correct('');setSource('manual');await load()})}>Confirm</button>
      <button disabled={busy} onClick={()=>preview('')}>Edit</button><button disabled={busy} onClick={()=>{preview('');setAmount('');setNote('');correct('')}}>Cancel</button></div></div>}
  </section>
}
