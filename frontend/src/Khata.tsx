import {useEffect,useRef,useState} from 'react'
import {VoiceButton} from './VoiceButton'
import {customerMatch,outstanding,reminder,type Customer} from './ledger'
import {khataLabels,type MerchantLanguage} from './merchantLanguage'
import {money} from './round'
import {SendBill,useBills} from './Bills'
import {words} from './billLanguage'

async function api(action:string,fields:Record<string,unknown>={}){
  const r=await fetch('/api/ledger',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action,...fields})})
  const data=await r.json()
  if(!r.ok)throw Error(data.error)
  return data
}
export type RoundBill={society?:string;round?:number;flat?:string;amount:number;publicOrderId?:string;customerName?:string;customerPhone?:string;customerEmail?:string}
export default function Khata({language,shop,bill}:{language:MerchantLanguage;shop:string;bill?:RoundBill}){
  const t=khataLabels[language]
  const {ready}=useBills()
  const [customers,list]=useState<Customer[]>([]),[selected,select]=useState(''),[search,filter]=useState(bill?.customerName||''),[sort,order]=useState<'balance'|'days'>('balance')
  const [text,typeText]=useState(''),[amount,setAmount]=useState(bill?String(bill.amount):''),[note,setNote]=useState(bill?.publicOrderId?`Store order · ${bill.customerName||''}`:bill?`Round ${bill.round} · Flat ${bill.flat}`:''),[kind,setKind]=useState('credit'),[source,setSource]=useState<'manual'|'voice'|'round'|'public'>(bill?.publicOrderId?'public':bill?'round':'manual')
  const [review,preview]=useState(''),[corrects,correct]=useState(''),[error,fail]=useState(''),[busy,lock]=useState(false)
  const [reviewError,setReviewError]=useState(''),[draftName,setDraftName]=useState(bill?.customerName||'')
  const addCustomer=useRef<HTMLDetailsElement>(null)
  const customer=customers.find(c=>c._id===selected)
  const [upi,setUpi]=useState(''),[upiDraft,editUpi]=useState(''),[copied,copyStatus]=useState('')
  useEffect(()=>{api('settings').then(d=>{setUpi(d.upi);editUpi(d.upi)}).catch(e=>fail(e.message))},[])
  const due=customers.filter(c=>outstanding(c.entries).balance>0).sort((a,b)=>outstanding(b.entries).days-outstanding(a.entries).days||outstanding(b.entries).balance-outstanding(a.entries).balance)
  async function load(){list(await api('list'))}
  useEffect(()=>{load().catch(e=>fail(e.message))},[])
  async function act(fn:()=>Promise<void>){if(busy)return;lock(true);fail('');try{await fn()}catch(e){fail((e as Error).message)}finally{lock(false)}}
  async function parse(message:string,inputSource:string){
    typeText(message);setSource(inputSource as typeof source);preview('');correct('');setReviewError('')
    await act(async()=>{
      const draft=await api('extract',{text:message})
      setAmount(draft.amount?String(draft.amount):'');setNote(draft.note);setKind(draft.type);select('')
      filter(draft.name);setDraftName(draft.name)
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
  const nameMatches=customers.filter(c=>c.name.trim().toLocaleLowerCase()===draftName.trim().toLocaleLowerCase())
  const ledgerRows=customers.flatMap(c=>c.entries.map(e=>({...e,customerName:c.name,flat:c.flat}))).sort((a,b)=>b.created_at-a.created_at)
  const selectedBalance=customer?outstanding(customer.entries).balance:0
  return <section className="panel simple-list"><small>{t.privateNote}</small><div className="section-head"><h2>{t.title}</h2><SendBill target={{kind:'entries'}}/></div>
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
    </fieldset>
    <form className="simple-form" onSubmit={e=>{e.preventDefault();if(!draftName.trim()){setReviewError('Enter a customer name.');return}if(nameMatches.length>1&&!selected){setReviewError('Choose which customer this entry belongs to.');return}if(nameMatches.length===1)select(nameMatches[0]._id);setReviewError('');preview(crypto.randomUUID())}}>
      <label>Name<input required maxLength={80} value={draftName} onChange={e=>{setDraftName(e.target.value);select('');setReviewError('');correct('')}} placeholder="Customer name"/></label>
      {nameMatches.length>1 && <label>Choose customer<select value={selected} onChange={e=>{select(e.target.value);setReviewError('')}}><option value="">Choose a match</option>{nameMatches.map(c=><option key={c._id} value={c._id}>{c.name} · {c.flat||c.phone||c._id.slice(-5)}</option>)}</select></label>}
      <label>Entry type<select required value={kind} onChange={e=>setKind(e.target.value)}><option value="credit">Udhaar · In</option><option value="payment">Paid · Out</option></select></label>
      <label>Amount in rupees<input type="number" min="1" max="1000000" required value={amount} onChange={e=>setAmount(e.target.value)}/></label>
      <label>Note<input maxLength={240} value={note} onChange={e=>setNote(e.target.value)}/></label><button>Review entry</button>{reviewError && <p role="alert">{reviewError}</p>}</form>
    {review && <div className="payment-choice"><strong>{kind==='credit'?'Add udhaar · In':'Record paid · Out'} of {money(Number(amount))} for {customer?.name||draftName.trim()}?</strong><small>{shop} · {customer?.flat||'New customer'} · {note}</small>
      {error && <p role="alert">{error}</p>}
      <div className="inline-actions"><button disabled={busy} onClick={()=>act(async()=>{
        let customerId=selected
        if(!customerId){const created=await api('customer',{name:draftName.trim(),...(bill?.customerName===draftName?{phone:bill.customerPhone,email:bill.customerEmail,flat:bill.flat}:{})});customerId=created.id;select(customerId)}
        const saved=await api('entry',{...bill,id:review,customer:customerId,type:kind,amount:Number(amount),source,note,corrects,confirmed:true})
        ready({kind:'entry',id:saved.id})
        preview('');setAmount('');setNote('');setDraftName('');select('');correct('');setSource('manual');await load();copyStatus('Entry saved.')
      })}>Confirm</button>
      <button disabled={busy} onClick={()=>preview('')}>Edit</button><button disabled={busy} onClick={()=>{preview('');setAmount('');setNote('');correct('')}}>Cancel</button></div></div>}
    {copied && <p role="status">{copied}</p>}
    <h3>Ledger</h3>
    {!ledgerRows.length ? <p>No ledger entries yet.</p> : <div style={{overflowX:'auto'}}><table style={{width:'100%',textAlign:'left'}}><thead><tr><th>Date</th><th>Name</th><th>Udhaar · In</th><th>Paid · Out</th><th>{words[language].bill}</th></tr></thead><tbody>{ledgerRows.map(e=><tr key={e.id}><td>{new Date(e.created_at).toLocaleDateString()}</td><td>{e.customerName}</td><td>{e.type==='credit'?money(e.amount):'—'}</td><td>{e.type==='payment'?money(e.amount):'—'}</td><td><SendBill target={{kind:'entry',id:e.id}}/></td></tr>)}</tbody></table></div>}
    <fieldset disabled={busy||!!review}>
    <div className="simple-form"><label>Search customers<input value={search} onChange={e=>filter(e.target.value)}/></label>
      <label>Sort by<select value={sort} onChange={e=>order(e.target.value as typeof sort)}><option value="balance">Amount owed</option><option value="days">Oldest unpaid credit</option></select></label></div>
    {rows.map(c=>{
      const info=outstanding(c.entries)
      return <div className="line customer-row" key={c._id}>
        <button type="button" className="role-row" aria-pressed={selected===c._id} onClick={()=>{select(c._id);correct('')}}>{c.name} · {c.flat||c.phone||c._id.slice(-5)} · {money(info.balance)} · {info.days} days</button>
        {c.isDemo && <span className="demo-tag">Demo</span>}
        {renderReminderActions(c,false)}
        {c.entries.length>0 && <SendBill target={{kind:'entry',id:[...c.entries].sort((a,b)=>b.created_at-a.created_at)[0].id}}/>}
      </div>
    })}
    <details ref={addCustomer} open={Boolean(bill?.customerName && !rows.length)||undefined}><summary>Add customer</summary><form className="simple-form" onSubmit={e=>{e.preventDefault();const form=e.currentTarget;const data=Object.fromEntries(new FormData(form));act(async()=>{const r=await api('customer',data);await load();select(r.id);filter('');setReviewError('');form.reset();if(addCustomer.current)addCustomer.current.open=false})}}>
      <label>Customer name<input key={draftName} required name="name" maxLength={80} defaultValue={draftName||bill?.customerName||''}/></label><label>Phone<input name="phone" type="tel" defaultValue={bill?.customerPhone||''}/></label><label>Flat<input name="flat" defaultValue={bill?.flat||''}/></label>
      <label>{words[language].contactEmail}<input name="email" type="email" maxLength={254} defaultValue={bill?.customerEmail||''}/></label>
      <label><input type="checkbox" name="whatsappConsent"/> Customer agreed to WhatsApp bills</label>
      <label>Preferred language<select name="language"><option value="en">English</option><option value="hi">हिन्दी</option><option value="te">తెలుగు</option></select></label><button>Add customer</button></form></details>
    {customer && <><h3>{customer.name} · {money(selectedBalance)}</h3>
      {renderReminderActions(customer,true)}
      <form key={customer._id} className="simple-form" onSubmit={e=>{
        e.preventDefault()
        const fields=Object.fromEntries(new FormData(e.currentTarget))
        act(async()=>{await api('updateCustomer',{customer:customer._id,...fields,whatsappConsent:fields.whatsappConsent==='on'});copyStatus(words[language].savedContact);await load()})
      }}>
        <label>{t.phoneLabel}<input type="tel" name="phone" defaultValue={customer.phone} placeholder="9876543210"/></label>
        <label>Flat number<input name="flat" defaultValue={customer.flat} maxLength={24} placeholder="101"/></label>
        <label>{words[language].contactEmail}<input type="email" name="email" defaultValue={customer.email} maxLength={254}/></label>
        <label><input type="checkbox" name="whatsappConsent" defaultChecked={customer.whatsappConsent}/> Customer agreed to WhatsApp bills</label>
        <button disabled={busy}>{words[language].saveContact}</button>
        {copied===words[language].savedContact&&<small role="status">{copied}</small>}
      </form>
      {customer.entries.map(e=><div className="line" key={e.id}><span>{new Date(e.created_at).toLocaleDateString()} · {e.type} {money(e.amount)} {e.note}{e.corrects_entry_id?' (correction)':''}</span>
      <SendBill target={{kind:'entry',id:e.id}}/>
      <button onClick={()=>{setDraftName(customer.name);correct(e.id);setAmount(String(e.amount));setKind(e.type==='credit'?'payment':'credit');setNote('Correction');setSource('manual')}}>Correct</button></div>)}
      <button onClick={()=>{if(window.confirm('Permanently erase '+customer.name+' and their statement?'))act(async()=>{await api('erase',{customer:selected,confirmed:true});select('');await load()})}}>Delete customer data</button>
    </>}
    </fieldset>
  </section>
}
