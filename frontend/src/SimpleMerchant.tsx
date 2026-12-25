import { useState } from 'react'
import { BarChart3, Boxes, Check, History, PackagePlus, Store } from 'lucide-react'
import type { Room, RequestData } from './community'
import { compile, extraBill, when, type UnlistedRequest } from './buying'
import { money, sum } from './round'
import { EXTRA_KIRANA_ITEMS, type Product } from './catalog'

type Props = { room: Room; send: (body: RequestData) => Promise<boolean>; memberships?:{token:string;code:string;label:string}[]; switchMembership?:(token:string)=>void }
type GroupedUnlisted = {
  key: string
  normalizedName: string
  itemName: string
  unit: 'kg' | 'L' | 'pc'
  totalQuantity: number
  flatsCount: number
  societies: string[]
}
function groupUnlisted(room: Room): GroupedUnlisted[] {
  const sources = room.linkedRequests?.length
    ? room.linkedRequests.map((s) => ({ society: s.name, requests: s.requests }))
    : [{ society: room.name, requests: room.round.requests ?? [] }]
  const map = new Map<string, { itemName: string; normalizedName: string; unit: 'kg' | 'L' | 'pc'; totalQuantity: number; flats: Set<string>; societies: Set<string> }>()
  for (const src of sources) {
    for (const r of src.requests.filter((item: UnlistedRequest) => item.status === 'unlisted')) {
      const key = r.normalizedName + '::' + r.unit
      let g = map.get(key)
      if (!g) {
        g = { itemName: r.itemName, normalizedName: r.normalizedName, unit: r.unit, totalQuantity: 0, flats: new Set(), societies: new Set() }
        map.set(key, g)
      }
      g.totalQuantity = Number((g.totalQuantity + r.quantity).toFixed(3))
      g.flats.add(src.society + '::' + r.flat)
      g.societies.add(src.society)
    }
  }
  return [...map.entries()]
    .map(([key, g]) => ({
      key,
      normalizedName: g.normalizedName,
      itemName: g.itemName,
      unit: g.unit,
      totalQuantity: g.totalQuantity,
      flatsCount: g.flats.size,
      societies: [...g.societies],
    }))
    .sort((a, b) => b.flatsCount - a.flatsCount || b.totalQuantity - a.totalQuantity)
}
export default function SimpleMerchant({ room, send, memberships, switchMembership }: Props) {
  const [page, setPage] = useState<'catalogue' | 'stock' | 'rounds' | 'fulfilment' | 'history'>('catalogue')
  const [busy, setBusy] = useState(false)
  const [adding, setAdding] = useState(false)
  const [query, setQuery] = useState('')
  const [activeGroup, setActiveGroup] = useState<{ key: string; mode: 'catalogue' | 'source' } | null>(null)
  const { shop, round } = room
  const goods = round.catalog ?? shop.products
  const { counts, products, flats, bill } = compile(round.orders ?? room.members, round.rates, goods)
  const unlistedGroups = round.status === 'Open' ? groupUnlisted(room) : []
  const missingStarterCount = EXTRA_KIRANA_ITEMS.filter((item) => !shop.products.some((p) => p.name.toLowerCase() === item.name.toLowerCase())).length
  const visibleCatalogue = shop.products.filter((p) => !query.trim() || (p.name + ' ' + p.category).toLowerCase().includes(query.trim().toLowerCase()))
  const run = async (body: RequestData) => { setBusy(true); const ok = await send(body); setBusy(false); return ok }
  return <section className="simple-workspace merchant-workspace">
    <nav className="simple-nav" aria-label="Store owner pages">
      <button aria-pressed={page === 'catalogue'} onClick={() => setPage('catalogue')}><Store size={17} /> Catalogue</button>
      <button aria-pressed={page === 'stock'} onClick={() => setPage('stock')}><Boxes size={17} /> Stock</button>
      <button aria-pressed={page === 'rounds'} onClick={() => setPage('rounds')}>
        <BarChart3 size={17} /> Incoming rounds
        {!!unlistedGroups.length && <span className="nav-badge">{unlistedGroups.length}</span>}
      </button>
      <button aria-pressed={page === 'fulfilment'} onClick={() => setPage('fulfilment')}><Check size={17} /> Fulfilment</button>
      <button aria-pressed={page === 'history'} onClick={() => setPage('history')}>
        <History size={17} /> History
        {!!room.history.length && <span className="nav-badge subtle">{room.history.length}</span>}
      </button>
    </nav>
    {page === 'catalogue' && <section className="panel simple-list"><div className="section-head"><div><small>Catalogue ({shop.products.length} items)</small><h2>Products and bulk prices</h2></div><div className="inline-actions">{missingStarterCount > 0 && <button className="btn secondary" disabled={busy} onClick={() => run({ action: 'seedCatalogue', revision: shop.revision })}>Load {missingStarterCount} kirana groceries</button>}<button className="btn" onClick={() => setAdding(true)}><PackagePlus size={17} /> Add item</button></div></div>
      <div className="simple-form"><label style={{ flex: 1 }}>Search inventory<input placeholder="Search by item or category (e.g. dal, oil, spices)…" value={query} onChange={(e) => setQuery(e.target.value)} /></label></div>
      {adding && <form className="simple-form item-form" onSubmit={(event) => { event.preventDefault(); const data = Object.fromEntries(new FormData(event.currentTarget)); const product: Product = { name: String(data.name), category: String(data.category), pack: Number(data.pack), unit: String(data.unit), retail: Number(data.retail), stock: Number(data.stock), threshold: 5, active: true, words: String(data.name).toLowerCase(), steps: Number(data.bulkMin) && Number(data.bulkPrice) ? [{ min: Number(data.bulkMin), rate: Number(data.bulkPrice) }] : [] }; run({ action: 'product', index: shop.products.length, revision: shop.revision, product }).then(() => setAdding(false)) }}><label>Item<input required name="name" maxLength={50} /></label><label>Brand or category<input required name="category" defaultValue="Groceries" maxLength={32} /></label><label>Pack size<input required type="number" name="pack" min="0.001" step="0.001" defaultValue="1" /></label><label>Unit<select name="unit"><option>kg</option><option>L</option><option>pc</option><option>g</option><option>ml</option></select></label><label>Retail ₹<input required type="number" name="retail" min="1" /></label><label>Stock<input required type="number" name="stock" min="0" /></label><label>Bulk from packs<input type="number" name="bulkMin" min="2" /></label><label>Bulk price ₹<input type="number" name="bulkPrice" min="1" /></label><button className="btn" disabled={busy}>Save item</button><button type="button" onClick={() => setAdding(false)}>Cancel</button></form>}
      {visibleCatalogue.map((item) => <div className="line" key={item.name}><span>{item.name} · {item.pack} {item.unit}<small>{item.category} · {item.stock} in stock</small></span><span>{item.steps.map((step) => step.min + '+ ' + money(step.rate)).join(' · ') || money(item.retail)}</span></div>)}</section>}
    {page === 'stock' && <section className="panel simple-list"><small>Stock across all societies</small><h2>Available</h2>{shop.products.map((item, index) => { const remaining = item.stock - (room.otherReserved?.[index] || 0) - (room.packed ? 0 : counts[index] || 0); return <div className="stock-simple" key={item.name}><span>{item.name}</span><b>{remaining} packs</b><small className={remaining <= item.threshold ? 'warning' : ''}>{remaining <= 0 ? 'Out of stock' : remaining <= item.threshold ? 'Low stock' : 'Available'}</small></div> })}</section>}
    {page === 'rounds' && <section className="panel simple-list"><small>Incoming round</small>
      {!room.storeCode && !room.round.requests?.length ? <><h2>Connected societies</h2>{memberships?.filter(p=>p.token!==room.token).map(p=><button className="role-row" key={p.token} onClick={()=>switchMembership?.(p.token)}>{p.label} · View round</button>)}<p>Share store code <strong>{room.code}</strong> with the society coordinator. Linked societies appear here.</p></> : <><h2>{room.name} · {round.title}</h2><p>{flats.length} flats · {sum(counts)} packs · {money(bill(counts) + extraBill(round.requests))}</p>{products.map((index) => <div className="demand-row" key={goods[index].name}><span>{goods[index].name}</span><div><i style={{ width: Math.min(100, counts[index] / Math.max(1, shop.products[index].stock) * 100) + '%' }} /></div><b>{counts[index]} / {shop.products[index].stock}</b><small>{counts[index] > shop.products[index].stock ? 'Reorder now' : shop.products[index].stock - counts[index] <= shop.products[index].threshold ? 'Consider reorder' : 'Stock covered'}</small></div>)}</>}
      {!!unlistedGroups.length && (
        <div className="unlisted-section">
          <div className="section-head">
            <div>
              <h3>Requested, not in catalogue</h3>
              <small>{unlistedGroups.length} {unlistedGroups.length === 1 ? 'item needs' : 'items need'} your response before cut-off</small>
            </div>
            <span className="demand-insight">Demand insight · Top: {unlistedGroups[0].itemName} ({unlistedGroups[0].flatsCount} {unlistedGroups[0].flatsCount === 1 ? 'flat' : 'flats'})</span>
          </div>
          {unlistedGroups.map((g, idx) => (
            <div className="unlisted-card" key={g.key}>
              <div className="unlisted-row">
                <div>
                  <strong>{g.itemName}</strong>{' '}
                  {idx === 0 && <span className="status-tag confirmed">Most requested</span>}
                  <small>
                    {g.totalQuantity} {g.unit} · {g.flatsCount} {g.flatsCount === 1 ? 'flat' : 'flats'} · {g.societies.join(', ')}
                  </small>
                </div>
                <div className="inline-actions">
                  <button type="button" disabled={busy} onClick={() => setActiveGroup({ key: g.key, mode: 'catalogue' })}>Add to catalogue</button>
                  <button type="button" disabled={busy} onClick={() => setActiveGroup({ key: g.key, mode: 'source' })}>Can source for this round</button>
                  <button type="button" className="danger-link" disabled={busy} onClick={() => run({ action: 'resolveUnlisted', decision: 'decline', normalizedName: g.normalizedName, unit: g.unit })}>Can't supply</button>
                </div>
              </div>
              {activeGroup?.key === g.key && activeGroup.mode === 'catalogue' && (
                <form className="simple-form item-form" onSubmit={async (e) => {
                  e.preventDefault()
                  const data = Object.fromEntries(new FormData(e.currentTarget))
                  const pack = Number(data.pack || 1)
                  const retail = Number(data.retail)
                  const bulkPrice = Number(data.bulkPrice)
                  const stock = Number(data.stock)
                  const product: Product = {
                    name: String(data.name),
                    category: 'Groceries',
                    pack,
                    unit: String(data.unit),
                    retail,
                    stock,
                    threshold: 5,
                    active: true,
                    words: String(data.name).toLowerCase() + '|' + g.normalizedName,
                    steps: bulkPrice > 0 && bulkPrice < retail ? [{ min: 10, rate: bulkPrice }] : [],
                  }
                  if (await run({ action: 'resolveUnlisted', decision: 'catalogue', normalizedName: g.normalizedName, unit: g.unit, revision: shop.revision, product })) setActiveGroup(null)
                }}>
                  <label>Name<input required name="name" defaultValue={g.itemName} maxLength={50} /></label>
                  <label>Unit<select name="unit" defaultValue={g.unit}><option>kg</option><option>L</option><option>pc</option></select></label>
                  <label>Pack size<input required type="number" name="pack" min="0.1" step="0.1" defaultValue="1" /></label>
                  <label>Price ₹<input required type="number" name="retail" min="1" /></label>
                  <label>Bulk price ₹ (10+)<input type="number" name="bulkPrice" min="1" /></label>
                  <label>Stock<input required type="number" name="stock" min={Math.ceil(g.totalQuantity)} defaultValue={Math.max(20, Math.ceil(g.totalQuantity) * 2)} /></label>
                  <button className="btn" disabled={busy}>Confirm &amp; add</button>
                  <button type="button" onClick={() => setActiveGroup(null)}>Cancel</button>
                </form>
              )}
              {activeGroup?.key === g.key && activeGroup.mode === 'source' && (
                <form className="simple-form" onSubmit={async (e) => {
                  e.preventDefault()
                  const data = Object.fromEntries(new FormData(e.currentTarget))
                  if (await run({ action: 'resolveUnlisted', decision: 'source', normalizedName: g.normalizedName, unit: g.unit, unitPrice: Number(data.unitPrice) })) setActiveGroup(null)
                }}>
                  <label>One-time price per {g.unit} (₹)<input required type="number" name="unitPrice" min="1" /></label>
                  <button className="btn" disabled={busy}>Confirm price</button>
                  <button type="button" onClick={() => setActiveGroup(null)}>Cancel</button>
                </form>
              )}
            </div>
          ))}
        </div>
      )}
    </section>}
    {page === 'fulfilment' && <section className="panel simple-list"><small>Fulfilment</small><h2>{round.status === 'Open' ? 'Waiting for coordinator to compile' : 'Confirm bags and delivery'}</h2>
      {flats.map((flat) => <div className="delivery-row" key={flat.flat}><strong>{flat.flat}</strong><span>{flat.packs.map((count,index) => count ? count + ' × ' + goods[index].name : '').filter(Boolean).join(', ')}</span><button disabled={busy || round.status === 'Open'} onClick={() => run({ action: 'checkBag', flat: flat.flat, ready: !round.prepared?.includes(flat.flat) })}>{round.prepared?.includes(flat.flat) ? 'Prepared' : 'Mark prepared'}</button></div>)}
      {round.status === 'Closed' && <button className="btn" disabled={busy} onClick={() => run({ action: 'pack', packed: true })}>Mark round delivered</button>}
      {round.status === 'Packed' && <p><Check size={17} /> Delivered to coordinator. Revenue {money(bill(counts) + extraBill(round.requests))}</p>}
    </section>}
    {page === 'history' && <section className="panel simple-list">
      <div><small>Past rounds</small><h2>Archived orders &amp; revenue</h2></div>
      {!room.history.length && <p>No past rounds yet. Completed rounds appear here once a coordinator starts a new round.</p>}
      {room.history.map((past) => {
        const pGoods = past.catalog ?? goods
        const pCompiled = compile(past.orders ?? [], past.rates, pGoods)
        const pRevenue = pCompiled.bill(pCompiled.counts) + extraBill(past.requests)
        return (
          <div className="history-card" key={past.id}>
            <div className="section-head">
              <div>
                <strong>Round #{past.id} · {past.title}</strong>
                <small>{pCompiled.flats.length} flats · {sum(pCompiled.counts)} packs · {past.closedAt ? when(past.closedAt) : past.status}</small>
              </div>
              <b>{money(pRevenue)}</b>
            </div>
            {pCompiled.products.map((idx) => (
              <div className="line" key={idx}>
                <span>{pGoods[idx]?.name}</span>
                <span>{pCompiled.counts[idx]} packs · {money(pCompiled.counts[idx] * pCompiled.rates[idx])}</span>
              </div>
            ))}
            {(past.requests ?? []).filter((r) => r.status === 'confirmed' && r.productIndex === undefined).map((r) => (
              <div className="line" key={r.id}>
                <span>{r.itemName} (Flat {r.flat}, one-time)</span>
                <span>{r.quantity} {r.unit} · {money(Math.round(r.quantity * (r.unitPrice || 0)))}</span>
              </div>
            ))}
          </div>
        )
      })}
    </section>}
  </section>
}
