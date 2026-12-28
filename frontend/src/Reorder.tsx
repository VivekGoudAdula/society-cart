import {useEffect,useState} from 'react'
import {reorderLabels,type MerchantLanguage} from './merchantLanguage'
import {money} from './round'
type Row={name:string;unit:string;needed:number;stock:number;suggested:number;cost:number|null}
type OrderRecord={at:number;list:Row[]}
export default function Reorder({shop,language='en'}:{shop:string;language?:MerchantLanguage}){
  const t=reorderLabels[language]
  const [rows,setRows]=useState<Row[]>([]),[history,setHistory]=useState<OrderRecord[]>([]),[busy,lock]=useState(true),[status,notify]=useState('')
  const needed=rows.filter(r=>r.suggested>0)
  const stocked=rows.filter(r=>r.suggested===0)
  const hasDemand=rows.some(r=>r.needed>0)
  const hasCosts=needed.some(r=>r.cost!==null)
  const totalCost=needed.reduce((n,r)=>n+(r.cost||0),0)
  const today=new Date().toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'})
  const order=`Order for ${shop} (${today}):\n`+needed.map(r=>`- ${r.name} ${r.suggested} ${r.unit}`).join('\n')
  async function load(save=false){
    lock(true)
    try{
      const res=await fetch('/api/ledger',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:save?'orderSupplies':'reorder',snapshot:save?JSON.stringify(needed):undefined})})
      const data=await res.json()
      if(!res.ok)throw Error(data.error)
      setRows(data.rows);setHistory(data.history||[]);notify(save?t.markedOrdered:'')
    }catch(e){notify((e as Error).message)}finally{lock(false)}
  }
  useEffect(()=>{load()},[])
  return <section className="panel simple-list">
    <div className="section-head">
      <h2>{t.title}</h2>
      <button type="button" onClick={()=>load()} disabled={busy}>{t.refresh}</button>
    </div>
    {busy?<p>{t.checking}</p>:!hasDemand?<p>{t.noDemand}</p>:needed.length===0?<p>{t.covered}</p>:<>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>{t.colItem}</th>
              <th>{t.colNeeded}</th>
              <th>{t.colInStock}</th>
              <th>{t.colSuggested}</th>
              {hasCosts && <th>{t.colEstCost}</th>}
            </tr>
          </thead>
          <tbody>
            {needed.map(r=><tr key={r.name}>
              <td>{r.name}</td>
              <td>{r.needed} {r.unit}</td>
              <td>{r.stock} {r.unit}</td>
              <td><strong>{r.suggested} {r.unit}</strong></td>
              {hasCosts && <td>{r.cost!==null?money(r.cost):'—'}</td>}
            </tr>)}
          </tbody>
        </table>
      </div>
      {hasCosts && <div className="line"><strong>{t.totalEstCost}</strong><b>{money(totalCost)}</b></div>}
      <div className="inline-actions">
        <a className="btn secondary" href={'https://wa.me/?text='+encodeURIComponent(order)} target="_blank" rel="noopener noreferrer">{t.shareWhatsapp}</a>
        <button type="button" onClick={()=>navigator.clipboard.writeText(order).then(()=>notify(t.copied),()=>notify(t.copyFailed))}>{t.copyList}</button>
        <button type="button" className="btn" disabled={busy} onClick={()=>load(true)}>{t.markOrdered}</button>
      </div>
    </>}
    {!!stocked.length && <details><summary>{t.fullyStocked} ({stocked.length})</summary>{stocked.map(r=><div className="line" key={r.name}><span>{r.name}</span><span>{r.stock} {r.unit} in stock · {r.needed} {r.unit} needed</span></div>)}</details>}
    <h3>{t.orderHistory}</h3>
    {!history.length?<p>{t.noHistory}</p>:history.map(entry=>{
      const sumCost=entry.list.reduce((n,r)=>n+(r.cost||0),0)
      const entryHasCost=entry.list.some(r=>r.cost!==null)
      return <div className="history-card" key={entry.at}>
        <div className="section-head">
          <strong>{new Date(entry.at).toLocaleString('en-IN',{day:'numeric',month:'short',hour:'numeric',minute:'2-digit'})}</strong>
          {entryHasCost && <b>{money(sumCost)}</b>}
        </div>
        <small>{entry.list.map(r=>`${r.name} ${r.suggested} ${r.unit}`).join(' · ')}</small>
      </div>
    })}
    {status && <p role="status">{status}</p>}
  </section>
}
