import {useEffect,useState} from 'react'
import type {insights} from '../../backend/insights'
import {money} from './round'
export default function Insights({add}:{add:(name:string)=>void}){
  const [report,setReport]=useState<ReturnType<typeof insights>>(),[error,fail]=useState('')
  useEffect(()=>{fetch('/api/ledger',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'insights'})})
    .then(async r=>{if(!r.ok)throw Error();setReport(await r.json())}).catch(()=>fail('Could not load insights. Reopen this tab to retry.'))},[])
  return <section className="panel simple-list"><h2>Shop insights</h2>{!report?<p>{error||'Loading shop figures…'}</p>:<>
    {Object.entries({'Revenue this week':money(report.week),'All-time revenue':money(report.revenue),'Margin on costed items':report.margin===null?'No costed sales':money(report.margin)+' · '+report.marginPercent?.toFixed(1)+'%','Societies served':report.societies,'Flats served':report.flats,'Completed rounds':report.completed,'Resident savings':money(report.savings),'Repeat flats':report.repeat.toFixed(1)+'%'}).map(([key,value])=><div className="line" key={key}><span>{key}</span><b>{value}</b></div>)}
    {(['byRevenue','byQuantity'] as const).map(key=><div key={key}><h3>{key==='byRevenue'?'Top items by revenue':'Top items by quantity'}</h3>{!report[key].length&&<p>No confirmed item sales yet.</p>}{report[key].map(r=><div className="line" key={r.name+r.unit}>{r.name}<b>{key==='byRevenue'?money(r.revenue):r.quantity+' '+r.unit}</b></div>)}</div>)}
    <h3>Unmet demand</h3>{!report.unmet.length&&<p>No outstanding or declined item requests.</p>}{report.unmet.map(r=><div className="line" key={r.name+r.unit}>{r.name} · {r.flats} flats · {r.quantity} {r.unit}<button onClick={()=>add(r.name)}>Add to catalogue</button></div>)}
  </>}</section>
}
