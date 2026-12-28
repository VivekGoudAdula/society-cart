import {useEffect,useState} from 'react'
import type {insights} from '../../backend/insights'
import {insightsLabels,type MerchantLanguage} from './merchantLanguage'
import {money} from './round'
export default function Insights({add,language='en'}:{add:(name:string,unit:string)=>void;language?:MerchantLanguage}){
  const t=insightsLabels[language]
  const [report,setReport]=useState<ReturnType<typeof insights>>(),[error,fail]=useState('')
  useEffect(()=>{fetch('/api/ledger',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({action:'insights'})})
    .then(async r=>{if(!r.ok)throw Error();setReport(await r.json())}).catch(()=>fail(t.loadError))},[])
  const maxBar=report?.rounds.length?Math.max(1,...report.rounds.map(r=>r.revenue)):1
  return <section className="panel simple-list"><h2>{t.title}</h2>{!report?<p>{error||t.loading}</p>:<>
    <div className="merchant-metrics">
      <div><small>{t.revenueWeek}</small><b>{money(report.week)}</b></div>
      <div><small>{t.revenueAll}</small><b>{money(report.revenue)}</b></div>
      <div><small>{t.savings}</small><b>{money(report.savings)}</b></div>
      <div><small>{t.margin}</small><b>{report.margin===null?<small>{t.setCostPrompt}</small>:`${money(report.margin)} (${report.marginPercent?.toFixed(1)}%)`}</b></div>
      <div><small>{t.khataOutstanding}</small><b>{money(report.khata.outstanding)}</b><small>{t.khataDueCount(report.khata.dueCustomers)}</small></div>
      <div><small>{t.societies} · {t.flats} · {t.completed}</small><b>{report.societies} · {report.flats} · {report.completed}</b><small>{t.repeatRate}: {report.repeat.toFixed(1)}%</small></div>
    </div>
    <h3>{t.chartTitle}</h3>
    {!report.rounds.length?<p>{t.noRoundsChart}</p>:
      <div className="insights-bars" role="img" aria-label={t.chartTitle}>
        {report.rounds.map((r,idx)=><div className="insights-bar-col" key={r.label+idx}>
          <small>{money(r.revenue)}</small>
          <div className="insights-bar-track"><span style={{height:Math.max(6,Math.round((r.revenue/maxBar)*100))+'%'}}/></div>
          <small title={r.label}>{r.label}</small>
        </div>)}
      </div>
    }
    {(['byRevenue','byQuantity'] as const).map(key=><div key={key}>
      <h3>{key==='byRevenue'?t.topRevenue:t.topQuantity}</h3>
      {!report[key].length && <p>{t.noSales}</p>}
      {report[key].map(r=><div className="line" key={r.name+r.unit}><span>{r.name}</span><b>{key==='byRevenue'?money(r.revenue):`${r.quantity} ${r.unit}`}</b></div>)}
    </div>)}
    <h3>{t.unmetDemand}</h3>
    {!report.unmet.length && <p>{t.noUnmet}</p>}
    {report.unmet.map(r=><div className="line" key={r.name+r.unit}>
      <span>{r.name} · {t.flatsUnit(r.flats)} · {r.quantity} {r.unit}</span>
      <button type="button" onClick={()=>add(r.name,r.unit)}>{t.addToCatalogue}</button>
    </div>)}
  </>}</section>
}
