import {useEffect,useState} from 'react'
type Row={name:string;unit:string;needed:number;stock:number;suggested:number;cost:number|null}
export default function Reorder(){
  const [rows,setRows]=useState<Row[]>([]),[last,setLast]=useState(0),[busy,lock]=useState(true),[status,notify]=useState('')
  const needed=rows.filter(r=>r.suggested>0)
  const order='Purchase order\n'+needed.map(r=>r.name+' — '+r.suggested+' '+r.unit).join('\n')
  async function load(save=false){
    lock(true)
    try{
      const res=await fetch('/api/ledger',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:save?'orderSupplies':'reorder',snapshot:save?JSON.stringify(needed):undefined})})
      const data=await res.json()
      if(!res.ok)throw Error(data.error)
      setRows(data.rows);setLast(data.last);notify(save?'Marked as ordered.':'')
    }catch(e){notify((e as Error).message)}finally{lock(false)}
  }
  useEffect(()=>{load()},[])
  return <section className="panel simple-list"><h2>Reorder list</h2><button onClick={()=>load()} disabled={busy}>Refresh demand</button>
    {busy?<p>Checking stock…</p>:needed.length===0?<p>Current stock covers demand.</p>:<>{needed.map(r=><div className="line" key={r.name}><span>{r.name}<small>Needed {r.needed} · In stock {r.stock} {r.unit}</small></span><b>Buy {r.suggested} {r.unit}{r.cost!==null?' · ₹'+r.cost:''}</b></div>)}
      <div className="inline-actions"><a href={'https://wa.me/?text='+encodeURIComponent(order)} target="_blank" rel="noreferrer">Share on WhatsApp</a>
      <button onClick={()=>navigator.clipboard.writeText(order).then(()=>notify('Copied purchase order.'),()=>notify('Copy unavailable.'))}>Copy list</button>
      <button onClick={()=>load(true)}>Mark as ordered</button></div></>}
    <details><summary>Fully stocked ({rows.length-needed.length})</summary>{rows.filter(r=>!r.suggested).map(r=><p key={r.name}>{r.name} · {r.stock} {r.unit} in stock · {r.needed} needed</p>)}</details>
    {!!last && <small>Last ordered {new Date(last).toLocaleString()}</small>}<p role="status">{status}</p></section>
}
