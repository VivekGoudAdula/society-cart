import { useState } from 'react'
import { BarChart3, Boxes, Check, PackagePlus, Store } from 'lucide-react'
import type { Room, RequestData } from './community'
import { compile } from './buying'
import { money, sum } from './round'
import type { Product } from './catalog'

type Props = { room: Room; send: (body: RequestData) => Promise<boolean>; memberships?:{token:string;code:string;label:string}[]; switchMembership?:(token:string)=>void }
export default function SimpleMerchant({ room, send, memberships, switchMembership }: Props) {
  const [page, setPage] = useState<'catalogue' | 'stock' | 'rounds' | 'fulfilment'>('catalogue')
  const [busy, setBusy] = useState(false)
  const [adding, setAdding] = useState(false)
  const { shop, round } = room
  const goods = round.catalog ?? shop.products
  const { counts, rates, products, flats, bill } = compile(round.orders ?? room.members, round.rates, goods)
  const run = async (body: RequestData) => { setBusy(true); await send(body); setBusy(false) }
  return <section className="simple-workspace merchant-workspace">
    <nav className="simple-nav" aria-label="Store owner pages">
      <button aria-pressed={page === 'catalogue'} onClick={() => setPage('catalogue')}><Store size={17} /> Catalogue</button>
      <button aria-pressed={page === 'stock'} onClick={() => setPage('stock')}><Boxes size={17} /> Stock</button>
      <button aria-pressed={page === 'rounds'} onClick={() => setPage('rounds')}><BarChart3 size={17} /> Incoming rounds</button>
      <button aria-pressed={page === 'fulfilment'} onClick={() => setPage('fulfilment')}><Check size={17} /> Fulfilment</button>
    </nav>
    {page === 'catalogue' && <section className="panel simple-list"><div className="section-head"><div><small>Catalogue</small><h2>Products and bulk prices</h2></div><button className="btn" onClick={() => setAdding(true)}><PackagePlus size={17} /> Add item</button></div>
      {adding && <form className="simple-form item-form" onSubmit={(event) => { event.preventDefault(); const data = Object.fromEntries(new FormData(event.currentTarget)); const product: Product = { name: String(data.name), category: String(data.category), pack: Number(data.pack), unit: String(data.unit), retail: Number(data.retail), stock: Number(data.stock), threshold: 5, active: true, words: String(data.name).toLowerCase(), steps: Number(data.bulkMin) && Number(data.bulkPrice) ? [{ min: Number(data.bulkMin), rate: Number(data.bulkPrice) }] : [] }; run({ action: 'product', index: shop.products.length, revision: shop.revision, product }).then(() => setAdding(false)) }}><label>Item<input required name="name" maxLength={50} /></label><label>Brand or category<input required name="category" defaultValue="Groceries" maxLength={32} /></label><label>Pack size<input required type="number" name="pack" min="0.001" step="0.001" defaultValue="1" /></label><label>Unit<select name="unit"><option>kg</option><option>L</option><option>pc</option><option>g</option><option>ml</option></select></label><label>Retail ₹<input required type="number" name="retail" min="1" /></label><label>Stock<input required type="number" name="stock" min="0" /></label><label>Bulk from packs<input type="number" name="bulkMin" min="2" /></label><label>Bulk price ₹<input type="number" name="bulkPrice" min="1" /></label><button className="btn" disabled={busy}>Save item</button><button type="button" onClick={() => setAdding(false)}>Cancel</button></form>}
      {shop.products.map((item, index) => <div className="line" key={item.name}><span>{item.name} · {item.pack} {item.unit}</span><span>{item.steps.map((step) => step.min + '+ ' + money(step.rate)).join(' · ') || money(item.retail)}</span></div>)}</section>}
    {page === 'stock' && <section className="panel simple-list"><small>Stock across all societies</small><h2>Available</h2>{shop.products.map((item, index) => { const remaining = item.stock - (room.otherReserved?.[index] || 0) - (room.packed ? 0 : counts[index] || 0); return <div className="stock-simple" key={item.name}><span>{item.name}</span><b>{remaining} packs</b><small className={remaining <= item.threshold ? 'warning' : ''}>{remaining <= 0 ? 'Out of stock' : remaining <= item.threshold ? 'Low stock' : 'Available'}</small></div> })}</section>}
    {page === 'rounds' && <section className="panel simple-list"><small>Incoming round</small>{!room.storeCode ? <><h2>Connected societies</h2>{memberships?.filter(p=>p.token!==room.token).map(p=><button className="role-row" key={p.token} onClick={()=>switchMembership?.(p.token)}>{p.label} · View round</button>)}<p>Share store code <strong>{room.code}</strong> with the society coordinator. Linked societies appear here.</p></> : <><h2>{room.name} · {round.title}</h2><p>{flats.length} flats · {sum(counts)} packs · {money(bill(counts))}</p>{products.map((index) => <div className="demand-row" key={goods[index].name}><span>{goods[index].name}</span><div><i style={{ width: Math.min(100, counts[index] / Math.max(1, shop.products[index].stock) * 100) + '%' }} /></div><b>{counts[index]} / {shop.products[index].stock}</b><small>{counts[index] > shop.products[index].stock ? 'Reorder now' : shop.products[index].stock - counts[index] <= shop.products[index].threshold ? 'Consider reorder' : 'Stock covered'}</small></div>)}</>}</section>}
    {page === 'fulfilment' && <section className="panel simple-list"><small>Fulfilment</small><h2>{round.status === 'Open' ? 'Waiting for coordinator to compile' : 'Confirm bags and delivery'}</h2>
      {flats.map((flat) => <div className="delivery-row" key={flat.flat}><strong>{flat.flat}</strong><span>{flat.packs.map((count,index) => count ? count + ' × ' + goods[index].name : '').filter(Boolean).join(', ')}</span><button disabled={busy || round.status === 'Open'} onClick={() => run({ action: 'checkBag', flat: flat.flat, ready: !round.prepared?.includes(flat.flat) })}>{round.prepared?.includes(flat.flat) ? 'Prepared' : 'Mark prepared'}</button></div>)}
      {round.status === 'Closed' && <button className="btn" disabled={busy} onClick={() => run({ action: 'pack', packed: true })}>Mark round delivered</button>}
      {round.status === 'Packed' && <p><Check size={17} /> Delivered to coordinator. Revenue {money(bill(counts))}</p>}
    </section>}
  </section>
}
