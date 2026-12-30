import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import { Check, Copy, Download, Link2Off, Mail, MessageCircle, Send, Share2, X } from 'lucide-react'
import { Dialog } from './Shared'
import { money } from './round'
import type { MerchantLanguage } from './merchantLanguage'
import type { Bill, BillRef, BillChoice, IssuedBill } from './billModel'
import { billDate, delivery, printable, words } from './billLanguage'
import { billFile } from './billPdf'
import './bills.css'

async function request<T>(action: string, params: object = {}): Promise<T> {
  const publicRead = action === 'bill'
  const response = await fetch(publicRead ? '/api/public' : '/api/ledger', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, ...params }),
    credentials: publicRead ? 'omit' : 'same-origin',
    referrerPolicy: 'no-referrer',
    cache: 'no-store',
  })
  if (!response.ok) throw Error(String(response.status))
  return response.json()
}

function Receipt({ bill: b, language }: { bill: Bill; language: MerchantLanguage }) {
  const [error, setError] = useState(false)
  const t = words[b.language]
  const { customer, headers, lines, totals, pay } = printable(b)
  function download() {
    try {
      const pdf = billFile(b)
      const a = document.createElement('a')
      a.href = URL.createObjectURL(pdf)
      a.download = pdf.name
      a.click()
      setTimeout(() => URL.revokeObjectURL(a.href), 60000)
    } catch {
      setError(true)
    }
  }
  return (
    <>
      <article className="sc-receipt" lang={b.language}>
        <h3>{b.shop}</h3>
        <div className="sc-bill-meta">
          <span>
            {t.bill} {b.number}
          </span>
          <span>{billDate(b.date)}</span>
        </div>
        <strong>{customer}</strong>
        <table>
          <thead>
            <tr>
              {headers.map((v, i) => (
                <th key={i}>{v}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {lines.map((line, i) => (
              <tr key={i}>
                {line.map((v, j) => (
                  <td key={j}>{v}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        {totals.map(([label, value]) => (
          <div className="sc-total" key={label}>
            <span>{label}</span>
            <strong>{value}</strong>
          </div>
        ))}
        {b.upi && (
          <div className="sc-bill-meta">
            <span>UPI · {b.upi}</span>
            {pay && <a href={pay}>{t.upi}</a>}
          </div>
        )}
      </article>
      <button className="sc-send" onClick={download}>
        <Download size={17} />
        {words[language].download}
      </button>
      {error && <p role="alert">{words[language].error}</p>}
    </>
  )
}

export function PublicBill({ token }: { token: string }) {
  const [bill, setBill] = useState<Bill>()
  const [error, setError] = useState('')
  const lang = navigator.language.split('-')[0]
  const t = words[lang === 'hi' || lang === 'te' ? lang : 'en']
  useEffect(() => {
    let live = true
    request<Bill>('bill', { token })
      .then((b) => {
        if (live) setBill(b)
      })
      .catch((e) => {
        if (live)
          setError(e.message === '429' ? t.limit : e.message === '404' ? t.missing : t.error)
      })
    return () => {
      live = false
    }
  }, [token, t])
  return (
    <main className="sc-public">
      <a href="/" className="sc-brand" referrerPolicy="no-referrer">
        societycart<span>.</span>
      </a>
      {bill ? (
        <Receipt bill={bill} language={bill.language} />
      ) : (
        <p role="status">{error || t.loading}</p>
      )}
    </main>
  )
}

type Target =
  BillRef | { kind: 'all' | 'entries' | 'incoming' } | { kind: 'round'; id: string; round: number }
type Controls = {
  language: MerchantLanguage
  open: (target: Target) => void
  ready: (target: Target) => void
}
const BillContext = createContext<Controls | null>(null)
export const useBills = () => useContext(BillContext)!

export function SendBill({ target = { kind: 'all' } }: { target?: Target }) {
  const { language, open } = useBills()
  return (
    <button type="button" className="sc-send" onClick={() => open(target)}>
      <Send size={16} />
      {words[language].send}
    </button>
  )
}

export function BillProvider({
  language,
  children,
}: {
  language: MerchantLanguage
  children: ReactNode
}) {
  const [target, open] = useState<Target>()
  const [toast, ready] = useState<Target>()
  useEffect(() => {
    if (!toast) return
    const id = setTimeout(() => ready(undefined), 12000)
    return () => clearTimeout(id)
  }, [toast])
  return (
    <BillContext.Provider value={{ language, open, ready }}>
      {children}
      {toast && (
        <div className="sc-bill-toast" role="status">
          <Check size={18} />
          {words[language].ready}
          <button
            onClick={() => {
              open(toast)
              ready(undefined)
            }}
          >
            {words[language].send}
          </button>
          <button aria-label={words[language].back} onClick={() => ready(undefined)}>
            <X size={18} />
          </button>
        </div>
      )}
      {target && <BillDialog target={target} close={() => open(undefined)} />}
    </BillContext.Provider>
  )
}

function BillDialog({ target, close }: { target: Target; close: () => void }) {
  const { language } = useBills()
  const t = words[language]
  const [choices, setChoices] = useState<BillChoice[]>()
  const [selection, select] = useState<BillRef | undefined>(
    target.kind === 'entry' || target.kind === 'flat' || target.kind === 'order' || target.kind==='receipt'
      ? target
      : undefined,
  )
  const [issued, setIssued] = useState<IssuedBill>()
  const [notice, setNotice] = useState('')
  const [revoked, revoke] = useState(false)
  useEffect(() => {
    let live = true
    setNotice('')
    revoke(false)
    setIssued(undefined)
    if (selection) {
      request<IssuedBill>('issueBill', { ref: selection })
        .then((data) => {
          if (live) setIssued(data)
        })
        .catch(() => {
          if (live) setNotice(t.error)
        })
    } else {
      request<BillChoice[]>('billChoices')
        .then((all) => {
          if (!live) return
          const filtered = all.filter(({ ref }) => {
            if (target.kind === 'entries') return ref.kind === 'entry'
            if (target.kind === 'incoming') return ref.kind !== 'entry'
            if (target.kind === 'round')
              return ref.kind === 'flat' && ref.id === target.id && ref.round === target.round
            return true
          })
          setChoices(filtered)
        })
        .catch(() => {
          if (live) setNotice(t.error)
        })
    }
    return () => {
      live = false
    }
  }, [selection, target, t])
  return (
    <Dialog title={selection ? t.send : language==='hi'?'बिल और डिलीवरी':language==='te'?'బిల్లులు, డెలివరీ':'Bills & delivery'} close={close}>
      <div className="sc-bill-dialog">
        {selection && choices && (
          <button className="sc-send" onClick={() => select(undefined)}>
            ← {t.back}
          </button>
        )}
        {!selection && choices && choices.length>0 && <BillTable choices={choices}
          preview={select} update={()=>request<BillChoice[]>('billChoices').then(all=>setChoices(all.filter(row=>target.kind==='entries'?row.ref.kind==='entry':target.kind==='incoming'?row.ref.kind!=='entry':target.kind==='round'?row.ref.kind==='flat'&&row.ref.id===target.id&&row.ref.round===target.round:true)))} />}
        {!selection && choices?.length === 0 && <p>{t.empty}</p>}
        {!notice && !issued && (selection || !choices) && <p role="status">{t.loading}</p>}
        {issued && (
          <>
            <Receipt bill={issued.bill} language={language} />
            {!revoked && (
              <Share
                issued={issued}
                refresh={async()=>{
                  try{setIssued(await request<IssuedBill>('issueBill',{ref:selection}))}
                  catch{setNotice(t.error)}
                }}
                notify={setNotice}
                revoked={() => {
                  revoke(true)
                  setNotice(t.revoked)
                }}
              />
            )}
          </>
        )}
        {notice && <div role="status">{notice}</div>}
      </div>
    </Dialog>
  )
}

function BillTable({choices,preview,update}:{choices:BillChoice[];preview:(ref:BillRef)=>void;update:()=>Promise<void>}){
  const {language}=useBills()
  const t=words[language]
  const [busy,setBusy]=useState(false)
  const [notice,setNotice]=useState('')
  async function queue(refs:BillRef[]){
    if(!window.confirm(language==='hi'?'बिल भेजने की कतार में जोड़ें?':language==='te'?'బిల్లులను పంపడానికి జోడించాలా?':'Queue these bills for email and WhatsApp delivery?'))return
    setBusy(true)
    try{
      for(let i=0;i<refs.length;i+=100)await request('queueBills',{refs:refs.slice(i,i+100)})
      await update()
      setNotice(language==='hi'?'डिलीवरी कतार अपडेट हुई।':language==='te'?'డెలివరీ క్యూ అప్‌డేట్ అయింది.':'Delivery queue updated. Check channel status below.')
    }catch{setNotice(t.error)}finally{setBusy(false)}
  }
  useEffect(()=>{
    const timer=setInterval(()=>{update().catch(()=>{})},15000)
    return ()=>clearInterval(timer)
  },[update])
  return <div className="sc-bill-table-wrap">
    <div className="sc-table-head">
      <strong>{choices.length} {language==='hi'?'बिल':language==='te'?'బిల్లులు':'bills'}</strong>
      <button className="sc-send primary" disabled={busy} onClick={()=>queue(choices.map(c=>c.ref))}>
        <Send size={16}/>{language==='hi'?'सभी बिल भेजें':language==='te'?'అన్ని బిల్లులు పంపండి':'Send all bills'}
      </button>
    </div>
    {notice&&<p role="status">{notice}</p>}
    <table className="sc-bill-table">
      <thead><tr>{(language==='hi'?['ग्राहक / फ्लैट','सोसायटी','तारीख','राशि','मोबाइल','ईमेल','डिलीवरी','कार्रवाई']:
        language==='te'?['కస్టమర్ / ఫ్లాట్','సొసైటీ','తేదీ','మొత్తం','మొబైల్','ఈమెయిల్','స్థితి','చర్య']:
        ['Customer / flat','Apartment','Date','Amount','Mobile','Email','Delivery','Action']).map(h=><th key={h}>{h}</th>)}</tr></thead>
      <tbody>{choices.map(c=><tr key={JSON.stringify(c.ref)}>
        <td><strong>{c.label}</strong><small>{c.entry?t[c.entry]:c.ref.kind==='receipt'?'Order confirmation':c.ref.kind==='flat'?t.flat:t.order}</small></td>
        <td>{c.apartment||'—'}</td><td>{billDate(c.date)}</td><td>{money(c.total)}</td>
        <td>{c.phone||'—'}</td><td>{c.email||'—'}</td>
        <td><small>Email · {c.delivery?.email||'—'}</small><small>WhatsApp · {c.delivery?.whatsapp||'—'}</small></td>
        <td><button className="sc-send" disabled={busy} onClick={()=>queue([c.ref])}>{t.send}</button>
          <button className="sc-send" onClick={()=>preview(c.ref)}>{t.bill}</button></td>
      </tr>)}</tbody>
    </table>
    <p className="sc-table-note">{language==='hi'?'WhatsApp के लिए ग्राहक की सहमति और Business सेटिंग चाहिए।':
      language==='te'?'WhatsApp కోసం కస్టమర్ అనుమతి, Business సెట్టింగ్‌లు అవసరం.':
      'New orders are queued automatically. WhatsApp requires customer consent and Business Cloud configuration. Accepted means the provider accepted the message.'}</p>
  </div>
}

function Share({
  issued,
  refresh,
  notify,
  revoked,
}: {
  issued: IssuedBill
  refresh:()=>Promise<void>
  notify: (s: string) => void
  revoked: () => void
}) {
  const { language } = useBills()
  const t = words[language]
  const { url, subject, message, whatsapp, mail } = delivery(issued, location.origin)
  const [emailState, setEmailState] = useState<'idle' | 'confirm' | 'sending' | 'sent'>('idle')
  const [editing,setEditing]=useState(false)
  const [contact,setContact]=useState({phone:issued.phone,email:issued.email})
  const [saving,setSaving]=useState(false)
  async function saveContact(e:React.FormEvent){
    e.preventDefault()
    setSaving(true)
    try{
      await request('billContact',{token:issued.token,...contact})
      await refresh()
      setEditing(false)
      notify(t.savedContact)
    }catch{notify(t.error)}finally{setSaving(false)}
  }
  const canShareFile =
    typeof navigator.canShare === 'function' &&
    navigator.canShare({ files: [new File(['PDF'], 'bill.pdf', { type: 'application/pdf' })] })
  async function emailPdf() {
    if (emailState === 'idle') {
      setEmailState('confirm')
      notify('')
      return
    }
    if (emailState !== 'confirm') return
    setEmailState('sending')
    try {
      const result = await request<{ sent?: boolean }>('emailBill', {
        token: issued.token,
        expected: issued.email,
      })
      if (!result.sent) throw Error('Unconfirmed')
      setEmailState('sent')
      notify(t.sent)
    } catch (e) {
      setEmailState('idle')
      notify((e as Error).message === '429' ? t.limit : t.failed)
    }
  }
  async function copy(value: string) {
    try {
      await navigator.clipboard.writeText(value)
      notify(t.copied)
    } catch {
      notify(value)
    }
  }
  async function shareFile() {
    try {
      const files = [billFile(issued.bill)]
      if (!navigator.canShare({ files })) return notify(t.error)
      await navigator.share({ files, title: subject, text: message })
    } catch (err) {
      if ((err as Error).name !== 'AbortError') notify(t.error)
    }
  }
  async function revoke() {
    try {
      await request('revokeBill', { token: issued.token })
      revoked()
    } catch {
      notify(t.error)
    }
  }
  return (
    <>
      <small>
        {whatsapp ? 'WhatsApp · +91 ' + issued.phone.slice(-10) : t.noPhone}
        {mail ? ' · ' + issued.email : ''}
      </small>
      {editing?<form className="billing-contact" onSubmit={saveContact}>
        <label>{language==='hi'?'मोबाइल नंबर':language==='te'?'మొబైల్ నంబర్':'Customer mobile number'}
          <input type="tel" required value={contact.phone} onChange={e=>setContact({...contact,phone:e.target.value})} placeholder="9876543210"/>
        </label>
        <label>{t.contactEmail}<input type="email" value={contact.email} onChange={e=>setContact({...contact,email:e.target.value})}/></label>
        <div className="sc-bill-actions">
          <button className="sc-send" disabled={saving}>{saving?t.loading:t.saveContact}</button>
          <button type="button" className="sc-send" onClick={()=>setEditing(false)}>{t.back}</button>
        </div>
      </form>:<button className="sc-send" onClick={()=>setEditing(true)}>
        {whatsapp?t.saveContact:language==='hi'?'WhatsApp नंबर जोड़ें':language==='te'?'WhatsApp నంబర్ జోడించండి':'Add WhatsApp number'}
      </button>}
      <div className="sc-bill-actions">
        {whatsapp ? (
          <a className="sc-send primary" href={whatsapp} target="_blank" rel="noopener noreferrer">
            <MessageCircle size={17} />
            {t.whatsapp}
          </a>
        ) : (
          <button className="sc-send primary" onClick={() => copy(message)}>
            <Copy size={17} />
            {t.copyMessage}
          </button>
        )}
        {mail && issued.emailReady && (
          <button
            className="sc-send"
            disabled={emailState === 'sending' || emailState === 'sent'}
            onClick={emailPdf}
          >
            <Mail size={17} />
            {emailState === 'confirm'
              ? t.confirmEmail
              : emailState === 'sending'
                ? t.sending
                : t.email}
          </button>
        )}
        {mail && !issued.emailReady && (
          <a className="sc-send" href={mail}>
            <Mail size={17} />
            {t.emailLink}
          </a>
        )}
        <button className="sc-send" onClick={() => copy(url)}>
          <Copy size={17} />
          {t.copy}
        </button>
        {canShareFile && (
          <button className="sc-send" onClick={shareFile}>
            <Share2 size={17} />
            {t.sharePdf}
          </button>
        )}
        <button className="sc-send revoke" disabled={emailState === 'sending'} onClick={revoke}>
          <Link2Off size={17} />
          {t.revoke}
        </button>
      </div>
      {mail && !issued.emailReady && <small>{t.noSmtp}</small>}
      <small>{t.private}</small>
    </>
  )
}
