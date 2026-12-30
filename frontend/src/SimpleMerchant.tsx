import { useEffect, useState } from 'react'
import { Check, Download, PackagePlus, Pencil, Plus, Printer, Trash2 } from 'lucide-react'
import {
  merchantLabels,
  publicOrderStatuses,
  publicStoreLabels,
  todayLabels,
  type MerchantPage,
  type MerchantLanguage,
  type PublicOrderStatus,
} from './merchantLanguage'
import { VoiceButton } from './VoiceButton'
import Khata, {type RoundBill} from './Khata'
import Reorder from './Reorder'
import Insights from './Insights'
import Daybook from './Daybook'
import Today from './Today'
import { BillProvider, SendBill, useBills } from './Bills'
import { Dialog } from './Shared'
import { buildPosterPng, QrCode } from './qr'
import type { Room, RequestData } from './community'
import { compile, extraBill, tierProgress, when, type UnlistedRequest } from './buying'
import { money, sum } from './round'
import {
  EXTRA_KIRANA_ITEMS,
  formatDualPrice,
  formatQty,
  productBase,
  suggestTiers,
  toBaseRate,
  toPackRate,
  type Product,
} from './catalog'

type Props = { room: Room; accountName?: string; send: (body: RequestData) => Promise<boolean>; memberships?:{token:string;code:string;label:string}[]; switchMembership?:(token:string)=>void }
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
type PublicOrderRow = {
  email?: string
  _id: string
  name: string
  phone: string
  flat: string
  estimatedTotal: number
  status: PublicOrderStatus
  paid?: boolean
  khataAdded?: boolean
  isDemo?: boolean
  created_at: number
  items: (
    | { kind: 'matched'; name: string; quantity: number; lineTotal: number }
    | { kind: 'requested'; itemName: string; requestedQuantity: number; requestedUnit: string }
  )[]
}
async function ledgerCall(body: Record<string, unknown>) {
  const res = await fetch('/api/ledger', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const data = await res.json()
  if (!res.ok) throw Error(data.error || 'Request failed.')
  return data
}
export default function SimpleMerchant(props: Props) {
  const [language,setLanguage] = useState<MerchantLanguage>(() => {
    const saved = localStorage.getItem('sc-merchant-language')
    return saved === 'hi' || saved === 'te' ? saved : 'en'
  })
  return <BillProvider language={language}><MerchantTabs {...props} setLanguage={setLanguage}/></BillProvider>
}
function MerchantTabs({ room, accountName, send, memberships, switchMembership, setLanguage }: Props & {setLanguage:(lang:MerchantLanguage)=>void}) {
  const {language,ready}=useBills()
  const [page, setPage] = useRolePage<MerchantPage>('merchant',Object.keys(merchantLabels.en) as MerchantPage[],() => {
    const next = sessionStorage.getItem('sc-merchant-next-page')
    if (next && next in merchantLabels.en) {
      sessionStorage.removeItem('sc-merchant-next-page')
      return next as MerchantPage
    }
    return 'today'
  })
  const labels = merchantLabels[language]
  const tPub = publicStoreLabels[language]
  const [roundBill,setRoundBill]=useState<RoundBill>()
  const [storeSlug, setStoreSlug] = useState(() =>
    room.store.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'store',
  )
  const [slugDraft, setSlugDraft] = useState(storeSlug)
  const [linkStatus, setLinkStatus] = useState('')
  const [publicOrders, setPublicOrders] = useState<PublicOrderRow[]>([])
  const [posterOpen, setPosterOpen] = useState(false)
  const newPublicCount = publicOrders.filter((o) => o.status === 'New').length
  async function loadPublicOrders() {
    if (!room.access?.includes('merchant')) return
    try {
      const data = await ledgerCall({ action: 'publicOrders' })
      if (data.slug) {
        setStoreSlug(data.slug)
        setSlugDraft((prev) => (prev ? data.slug : prev))
      }
      if (Array.isArray(data.orders)) setPublicOrders(data.orders)
    } catch {
      // Public orders require authenticated merchant backend; local Vite demo leaves empty.
    }
  }
  useEffect(() => {
    loadPublicOrders()
  }, [room.token, page])
  const [delivery,setDelivery] = useState('')
  const stockLine = /^(.+?)\s+(\d+(?:\.\d+)?)\s*(kg|kilograms?|l|litres?|pc|packs?)(?:\s+(?:aaya|received))?[.!]?$/i.exec(delivery.trim())
  const stockIndex = stockLine ? room.shop.products.findIndex(p=>[p.name,...p.words.split('|')].some(word=>word.toLowerCase()===stockLine[1].toLowerCase())) : -1
  const stockProduct = room.shop.products[stockIndex]
  const base = stockProduct && productBase(stockProduct)
  const unit = stockLine?.[3].toLowerCase()
  const packs = stockLine && base ? (unit?.startsWith('pack') ? Number(stockLine[2]) :
    (unit?.startsWith('k')?'kg':unit?.startsWith('l')?'L':'pc')===base.baseUnit ? Number(stockLine[2])/base.packSize : 0) : 0
  const [busy, setBusy] = useState(false)
  const [editingIndex, setEditingIndex] = useState<number | null>(null)
  const [formError, setFormError] = useState('')
  const [draftName, setDraftName] = useState('')
  const [description, setDescription] = useState('')
  function fillProduct(text: string) {
    setDescription(text)
    const normalized = text.trim()
      .replace(/₹\s*(\d+)/g, '$1 rupees')
      .replace(/\bkilograms?\b/gi, 'kg')
      .replace(/\b(?:litres?|liters?)\b/gi, 'L')
      .replace(/\bpieces?\b/gi, 'pc')
    const parsed = /^(.+?)\s+(\d+)\s*(?:rupees?|rs|₹)\s*(?:per|\/)\s*(kg|l|pc)(?:[,\s]+stock\s+(\d+)\s*\3)?[.!]?$/i.exec(normalized)
    if (!parsed) { setFormError('Enter the item details below or use “sugar 40 rupees per kg, stock 25 kg”.'); return }
    setFormError('')
    setDraftName(parsed[1])
    setDraftPack('1')
    setDraftUnit(parsed[3].toLowerCase()==='l'?'L':parsed[3].toLowerCase())
    setDraftRetail(parsed[2])
    if (parsed[4]) setDraftStock(parsed[4])
  }
  const [draftCategory, setDraftCategory] = useState('Groceries')
  const [draftPack, setDraftPack] = useState('1')
  const [draftUnit, setDraftUnit] = useState('kg')
  const [draftRetail, setDraftRetail] = useState('')
  const [draftCost, setDraftCost] = useState('')
  const [draftStock, setDraftStock] = useState('20')
  const [draftThreshold, setDraftThreshold] = useState('')
  const [draftSteps, setDraftSteps] = useState<{ min: string; rate: string }[]>([])
  const [query, setQuery] = useState('')
  const [activeGroup, setActiveGroup] = useState<{ key: string; mode: 'catalogue' | 'source' } | null>(null)
  const { shop, round } = room
  const goods = round.catalog ?? shop.products
  const { counts, baseCounts, rates, baseRates, products, flats, bill, saved } = compile(round.orders ?? room.members, round.rates, goods)
  const unlistedGroups = round.status === 'Open' ? groupUnlisted(room) : []
  const missingStarterCount = EXTRA_KIRANA_ITEMS.filter((item) => !shop.products.some((p) => p.name.toLowerCase() === item.name.toLowerCase())).length
  const visibleCatalogue = shop.products
    .map((p, index) => ({ p, index }))
    .filter(({ p }) => !query.trim() || (p.name + ' ' + p.category).toLowerCase().includes(query.trim().toLowerCase()))
  const roundRevenue = bill(counts) + extraBill(round.requests)
  const roundSavings = saved(counts)
  const hasAnyCost = products.some((i) => goods[i].costPrice !== undefined)
  const roundMargin = sum(
    products.map((i) =>
      goods[i].costPrice !== undefined ? Math.round(baseCounts[i] * (baseRates[i] - (goods[i].costPrice || 0))) : 0,
    ),
  )
  const draftPackNum = Number(draftPack) > 0 ? Number(draftPack) : 1
  const draftSpec = { pack: draftPackNum, unit: draftUnit }
  const { baseUnit: draftBaseUnit, packSize: draftPackSize } = productBase(draftSpec)
  const draftRetailNum = Number(draftRetail)
  const draftRetailBase = Number.isFinite(draftRetailNum) && draftRetailNum > 0 ? toBaseRate(draftRetailNum, draftSpec) : 0
  const run = async (body: RequestData) => { setBusy(true); const ok = await send(body); setBusy(false); return ok }
  function openProductForm(index: number) {
    setFormError('')
    setEditingIndex(index)
    const existing = shop.products[index]
    if (existing) {
      setDraftName(existing.name)
      setDraftCategory(existing.category)
      setDraftPack(String(existing.pack))
      setDraftUnit(existing.unit)
      setDraftRetail(String(existing.retail))
      setDraftCost(existing.costPrice !== undefined ? String(existing.costPrice) : '')
      setDraftStock(String(existing.stock))
      setDraftThreshold(existing.threshold !== undefined ? String(existing.threshold) : '')
      setDraftSteps(existing.steps.map((s) => ({ min: String(s.min), rate: String(s.rate) })))
    } else {
      setDraftName('')
      setDraftCategory('Groceries')
      setDraftPack('1')
      setDraftUnit('kg')
      setDraftRetail('100')
      setDraftCost('')
      setDraftStock('25')
      setDraftThreshold('')
      setDraftSteps(suggestTiers(100, 1, 'kg').map((s) => ({ min: String(s.min), rate: String(s.rate) })))
    }
  }
  async function saveProductForm(event: React.FormEvent) {
    event.preventDefault()
    if (editingIndex === null) return
    setFormError('')
    const retail = Number(draftRetail)
    const pack = Number(draftPack)
    const stock = Number(draftStock)
    const threshold = draftThreshold.trim() === '' ? (shop.products[editingIndex]?.threshold ?? 5) : Number(draftThreshold)
    const cost = draftCost.trim() === '' ? undefined : Number(draftCost)
    if (!Number.isSafeInteger(retail) || retail < 1) return setFormError('Enter a valid whole-rupee retail pack price.')
    if (!Number.isFinite(pack) || pack <= 0) return setFormError('Enter a valid pack size.')
    if (!Number.isSafeInteger(threshold) || threshold < 0) return setFormError('Enter a valid non-negative low-stock threshold.')
    if (cost !== undefined && (!Number.isFinite(cost) || cost < 0)) return setFormError('Enter a valid cost price.')
    const retailBase = toBaseRate(retail, { pack, unit: draftUnit })
    const parsedSteps: { min: number; rate: number }[] = []
    let prevMin = 0
    let prevRate = retailBase
    for (const row of draftSteps) {
      const min = Number(row.min)
      const rate = Number(row.rate)
      if (!Number.isFinite(min) || min <= prevMin) return setFormError(`Tier thresholds must be in ascending order (${draftBaseUnit}).`)
      if (!Number.isFinite(rate) || rate <= 0 || rate > prevRate + 1e-6) return setFormError('Tier prices per ' + draftBaseUnit + ' must not increase as quantity increases.')
      parsedSteps.push({ min: Number(min.toFixed(3)), rate: Number(rate.toFixed(2)) })
      prevMin = min
      prevRate = rate
    }
    const existing = shop.products[editingIndex]
    const product: Product = {
      name: draftName.trim(),
      category: draftCategory.trim() || 'Groceries',
      pack,
      unit: draftUnit,
      baseUnit: draftBaseUnit,
      packSize: draftPackSize,
      retail,
      ...(cost !== undefined ? { costPrice: Number(cost.toFixed(2)) } : {}),
      stock,
      threshold,
      active: existing ? existing.active : true,
      words: existing?.words ?? draftName.trim().toLowerCase(),
      steps: parsedSteps,
    }
    if (await run({ action: 'product', index: editingIndex, revision: shop.revision, product })) {
      setEditingIndex(null)
    }
  }
  const storeUrl = publicStoreLink(storeSlug)
  const totalRoundBadges = unlistedGroups.length + newPublicCount
  return <section className="simple-workspace merchant-workspace">
    <nav className="simple-nav" aria-label="Store owner pages">
      <select className="language-switcher" aria-label="Shop language" value={language} onChange={e=>{ const value=e.target.value as MerchantLanguage; setLanguage(value); localStorage.setItem('sc-merchant-language',value) }}>
        <option value="en">English</option><option value="hi">हिन्दी</option><option value="te">తెలుగు</option>
      </select>
      {(Object.keys(labels) as MerchantPage[]).map(key=><button key={key} aria-pressed={page===key} onClick={()=>{setRoundBill(undefined);setPage(key)}}>
        {labels[key]}
        {key==='rounds' && totalRoundBadges>0 && <span className="nav-badge">{totalRoundBadges}</span>}
      </button>)}
    </nav>
    {page==='today' && <>
      <Today
        room={room}
        accountName={accountName}
        language={language}
        storeSlug={storeSlug}
        slugDraft={slugDraft}
        setSlugDraft={setSlugDraft}
        linkStatus={linkStatus}
        setLinkStatus={setLinkStatus}
        onSaveSlug={async (e) => {
          e.preventDefault()
          setLinkStatus('')
          try {
            const res = await ledgerCall({ action: 'setSlug', slug: slugDraft })
            setStoreSlug(res.slug)
            setSlugDraft(res.slug)
            setLinkStatus(tPub.slugSaved)
          } catch (err) {
            setLinkStatus((err as Error).message)
          }
        }}
        onOpenPoster={() => setPosterOpen(true)}
        busy={busy}
        unlistedCount={unlistedGroups.length}
        onDemoChange={async () => {
          await loadPublicOrders()
          await send({ action: 'read' })
        }}
        onNavigate={(targetPage, societyCode) => {
          setRoundBill(undefined)
          if (societyCode && societyCode !== room.code && memberships && switchMembership) {
            const match = memberships.find((m) => m.code === societyCode)
            if (match) {
              sessionStorage.setItem('sc-merchant-next-page', targetPage)
              switchMembership(match.token)
              return
            }
          }
          setPage(targetPage)
        }}
      />
      {posterOpen && (
        <Dialog title={room.store} close={() => setPosterOpen(false)}>
          <div className="poster-preview">
            <small className="kicker">Society Cart</small>
            <h2>{room.store}</h2>
            <QrCode value={storeUrl} size={260} label={`${room.store} A4 poster QR`} />
            {tPub.posterLines.map((line) => <p key={line}>{line}</p>)}
            <small>{storeUrl}</small>
            <div className="inline-actions no-print">
              <button type="button" className="btn" onClick={() => window.print()}><Printer size={16} /> {tPub.printPoster}</button>
              <button type="button" className="btn secondary" onClick={() => {
                const href = buildPosterPng({ store: room.store, url: storeUrl })
                if (!href) return
                const a = document.createElement('a')
                a.href = href
                a.download = `poster-${storeSlug}.png`
                a.click()
              }}><Download size={16} /> {tPub.downloadPng}</button>
              <button type="button" onClick={() => setPosterOpen(false)}>{tPub.closePoster}</button>
            </div>
          </div>
        </Dialog>
      )}
    </>}
    {page==='khata' && <Khata language={language} shop={room.store} bill={roundBill}/>}
    {page==='reorder' && <Reorder shop={room.store} language={language}/>}
    {page==='insights' && <Insights language={language} add={(name,unit)=>{setPage('catalogue');openProductForm(shop.products.length);setDraftName(name);if(unit)setDraftUnit(unit)}}/>}
    {page==='daybook' && <Daybook language={language} shop={room.store}/>}
    {page === 'catalogue' && <section className="panel simple-list"><div className="section-head"><div><small>Catalogue ({shop.products.length} items)</small><h2>Products and bulk prices</h2></div><div className="inline-actions">{missingStarterCount > 0 && <button className="btn secondary" disabled={busy} onClick={() => run({ action: 'seedCatalogue', revision: shop.revision })}>Load {missingStarterCount} kirana groceries</button>}<button className="btn" onClick={() => openProductForm(shop.products.length)}><PackagePlus size={17} /> Add item</button></div></div>
      <div className="simple-form"><label style={{ flex: 1 }}>Search inventory<input placeholder="Search by item or category (e.g. dal, oil, spices)…" value={query} onChange={(e) => setQuery(e.target.value)} /></label></div>
      {editingIndex !== null && (
        <form className="simple-form tier-editor-form" onSubmit={saveProductForm}>
          <label>Describe item<input value={description} onChange={event=>setDescription(event.target.value)} placeholder="Sugar 40 rupees per kg, stock 25 kg"/></label>
          <button type="button" onClick={()=>fillProduct(description)}>Fill item details</button>
          <VoiceButton language={language} onTranscript={fillProduct}/>
          <div className="item-form" style={{ width: '100%' }}>
            <label>Item<input required maxLength={50} value={draftName} onChange={(e) => setDraftName(e.target.value)} /></label>
            <label>Category<input required maxLength={32} value={draftCategory} onChange={(e) => setDraftCategory(e.target.value)} /></label>
            <label>Pack size<input required type="number" min="0.001" step="0.001" value={draftPack} onChange={(e) => setDraftPack(e.target.value)} /></label>
            <label>Unit<select value={draftUnit} onChange={(e) => setDraftUnit(e.target.value)}><option>kg</option><option>L</option><option>pc</option><option>g</option><option>ml</option></select></label>
            <label>Retail ₹ (per pack)<input required type="number" min="1" value={draftRetail} onChange={(e) => setDraftRetail(e.target.value)} />{draftRetailBase > 0 && <small>= {money(draftRetailBase)}/{draftBaseUnit}</small>}</label>
            <label>Cost price ₹/{draftBaseUnit} (private)<input type="number" min="0" step="0.01" placeholder="Optional" value={draftCost} onChange={(e) => setDraftCost(e.target.value)} />{draftCost.trim() !== '' && Number.isFinite(Number(draftCost)) && <small>= {money(toPackRate(Number(draftCost), draftSpec))} per {draftPackNum} {draftUnit} pack</small>}</label>
            {editingIndex === shop.products.length && <label>Stock (packs)<input required type="number" min="0" value={draftStock} onChange={(e) => setDraftStock(e.target.value)} /></label>}
            <label>{todayLabels[language].lowStockThresholdLabel}<input type="number" min="0" placeholder="5" value={draftThreshold} onChange={(e) => setDraftThreshold(e.target.value)} /></label>
          </div>
          <div className="tier-table">
            <div className="section-head" style={{ width: '100%' }}>
              <strong>Group price tiers (in {draftBaseUnit})</strong>
              <div className="inline-actions">
                <button type="button" onClick={() => setDraftSteps(suggestTiers(Number(draftRetail), draftPackNum, draftUnit).map((s) => ({ min: String(s.min), rate: String(s.rate) })))}>Suggest defaults (−6% / −10%)</button>
                <button type="button" onClick={() => setDraftSteps((prev) => [...prev, { min: String(Number((Number(prev.at(-1)?.min || 0) + draftPackSize * 5).toFixed(3))), rate: String(Math.max(1, Number(((Number(prev.at(-1)?.rate || draftRetailBase)) * 0.94).toFixed(2)))) }])}><Plus size={14} /> Add tier</button>
              </div>
            </div>
            {draftCost.trim() !== '' && draftRetailBase > 0 && draftRetailBase < Number(draftCost) && (
              <p className="tier-warn">Retail price ({money(draftRetailBase)}/{draftBaseUnit}) is below cost price ({money(Number(draftCost))}/{draftBaseUnit}).</p>
            )}
            {draftSteps.map((row, idx) => {
              const minBase = Number(row.min)
              const rate = Number(row.rate)
              const packsCount = Number.isFinite(minBase) && minBase > 0 ? Number((minBase / draftPackSize).toFixed(2)) : 0
              const packPrice = Number.isFinite(rate) && rate > 0 ? toPackRate(rate, draftSpec) : 0
              const cost = draftCost.trim() === '' ? undefined : Number(draftCost)
              const margin = cost !== undefined && Number.isFinite(rate) ? Number((rate - cost).toFixed(2)) : undefined
              const packMargin = margin !== undefined ? Math.round(margin * draftPackSize) : undefined
              const pct = margin !== undefined && rate > 0 ? Math.round((margin / rate) * 100) : undefined
              return (
                <div className="tier-edit-row" key={idx}>
                  <label>Min qty ({draftBaseUnit})<input type="number" min="0.001" step="any" required value={row.min} onChange={(e) => setDraftSteps((prev) => prev.map((r, j) => (j === idx ? { ...r, min: e.target.value } : r)))} /></label>
                  <span className="tier-preview">= {packsCount} {packsCount === 1 ? 'pack' : 'packs'}</span>
                  <label>Price ₹/{draftBaseUnit}<input type="number" min="0.01" step="any" required value={row.rate} onChange={(e) => setDraftSteps((prev) => prev.map((r, j) => (j === idx ? { ...r, rate: e.target.value } : r)))} /></label>
                  {rate > 0 && <span className="tier-preview">{formatDualPrice(rate, draftSpec, money)}</span>}
                  {margin !== undefined && (
                    <span className={margin < 0 ? 'tier-warn' : 'tier-margin'}>
                      {margin < 0 ? `Below cost (${money(margin)}/${draftBaseUnit})` : `Margin ${money(margin)}/${draftBaseUnit} (${money(packMargin || 0)}/pack, ${pct}%)`}
                    </span>
                  )}
                  <button type="button" aria-label="Remove tier" className="danger-link" onClick={() => setDraftSteps((prev) => prev.filter((_, j) => j !== idx))}><Trash2 size={15} /></button>
                </div>
              )
            })}
          </div>
          {formError && <p className="tier-warn" role="alert">{formError}</p>}
          <div className="inline-actions">
            <button className="btn" disabled={busy}>Save item</button>
            <button type="button" onClick={() => setEditingIndex(null)}>Cancel</button>
          </div>
        </form>
      )}
      {visibleCatalogue.map(({ p: item, index }) => {
        const { baseUnit } = productBase(item)
        const baseRetail = toBaseRate(item.retail, item)
        return (
          <div className="line" key={item.name}>
            <span>
              {item.name} · {item.pack} {item.unit} pack
              <small>
                {item.category} · {item.stock} packs in stock
                {item.costPrice !== undefined ? ` · Cost ${formatDualPrice(item.costPrice, item, money)}` : ''}
              </small>
            </span>
            <span className="inline-actions" style={{ marginTop: 0 }}>
              <span>
                {formatDualPrice(baseRetail, item, money)}
                {item.steps.length ? ' · ' + item.steps.map((step) => `${step.min}+ ${baseUnit} ${money(step.rate)}/${baseUnit}`).join(' · ') : ''}
              </span>
              <button type="button" onClick={() => openProductForm(index)}><Pencil size={14} /> Edit</button>
            </span>
          </div>
        )
      })}</section>}
    {page === 'stock' && <section className="panel simple-list"><small>Stock across all societies</small><h2>{labels.stock}</h2>
      <div className="simple-form"><label>Stock received<input value={delivery} placeholder="sugar 25 kg aaya" onChange={e=>setDelivery(e.target.value)}/></label><VoiceButton language={language} onTranscript={setDelivery}/>
      {Number.isSafeInteger(packs) && packs>0 ? <button className="btn" disabled={busy} onClick={async()=>{if(await run({action:'stock',index:stockIndex,change:packs,revision:shop.revision,reason:'Delivery'}))setDelivery('')}}>Confirm {packs} packs of {stockProduct.name}</button> : delivery && <small>Enter a catalogue name and a whole-pack quantity.</small>}</div>
      {shop.products.map((item, index) => { const remaining = item.stock - (room.otherReserved?.[index] || 0) - (room.packed ? 0 : counts[index] || 0); return <div className="stock-simple" key={item.name}><span>{item.name}</span><b>{remaining} packs</b><small className={remaining <= item.threshold ? 'warning' : ''}>{remaining <= 0 ? 'Out of stock' : remaining <= item.threshold ? 'Low stock' : 'Available'}</small></div> })}</section>}
    {page === 'rounds' && <section className="panel simple-list"><div className="section-head"><small>Incoming round</small><SendBill target={{kind:'incoming'}}/></div>
      {!room.storeCode && !products.length && !room.round.requests?.length ? <><h2>Connected societies</h2>{memberships?.filter(p=>p.token!==room.token).map(p=><button className="role-row" key={p.token} onClick={()=>switchMembership?.(p.token)}>{p.label} · View round</button>)}<p>Share store code <strong>{room.code}</strong> with the society coordinator. Linked societies appear here.</p></> : <><h2>{room.name} {room.isDemo && <span className="demo-tag">Demo</span>} · {round.title}</h2>
      <div className="merchant-metrics">
        <div><small>Round revenue</small><b>{money(roundRevenue)}</b></div>
        <div><small>Savings given to residents</small><b>{money(roundSavings)}</b></div>
        {hasAnyCost && <div><small>Margin</small><b className={roundMargin < 0 ? 'tier-warn' : ''}>{money(roundMargin)}</b></div>}
      </div>
      <p>{flats.length} flats · {sum(counts)} packs</p>
      {products.map((index) => {
        const g = goods[index]
        const prog = tierProgress(g, baseCounts[index])
        const itemRev = Math.round(counts[index] * rates[index])
        const itemMargin = g.costPrice !== undefined ? Math.round(baseCounts[index] * (baseRates[index] - g.costPrice)) : undefined
        return (
          <div className="demand-row merchant-demand-row" key={g.name}>
            <span>
              <strong>{g.name}</strong>
              <small>
                Tier {prog.currentTierMin ? `${formatQty(prog.currentTierMin, prog.baseUnit)}+` : 'Retail'} ({formatDualPrice(prog.currentRate, g, money)}) · Rev {money(itemRev)}
                {itemMargin !== undefined ? ` · Margin ${money(itemMargin)}` : ''}
                {prog.nextTier ? ` · ${formatQty(prog.remaining, prog.baseUnit)} to next tier (${money(prog.nextTier.rate)}/${prog.baseUnit})` : ' · Top tier'}
              </small>
            </span>
            <div><i style={{ width: Math.min(100, counts[index] / Math.max(1, shop.products[index].stock) * 100) + '%' }} /></div>
            <b>{formatQty(baseCounts[index], prog.baseUnit)} ({counts[index]}/{shop.products[index].stock} packs)</b>
            <small>{counts[index] > shop.products[index].stock ? 'Reorder now' : shop.products[index].stock - counts[index] <= shop.products[index].threshold ? 'Consider reorder' : 'Stock covered'}</small>
          </div>
        )
      })}</>}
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
                  const unit = String(data.unit)
                  const retail = Number(data.retail)
                  const bulkPrice = Number(data.bulkPrice)
                  const stock = Number(data.stock)
                  const { baseUnit, packSize } = productBase({ pack, unit })
                  const retailBase = toBaseRate(retail, { pack, unit, baseUnit, packSize })
                  const product: Product = {
                    name: String(data.name),
                    category: 'Groceries',
                    pack,
                    unit,
                    baseUnit,
                    packSize,
                    retail,
                    stock,
                    threshold: 5,
                    active: true,
                    words: String(data.name).toLowerCase() + '|' + g.normalizedName,
                    steps: bulkPrice > 0 && bulkPrice < retailBase ? [{ min: Math.max(packSize * 2, 25), rate: bulkPrice }] : [],
                  }
                  if (await run({ action: 'resolveUnlisted', decision: 'catalogue', normalizedName: g.normalizedName, unit: g.unit, revision: shop.revision, product })) setActiveGroup(null)
                }}>
                  <label>Name<input required name="name" defaultValue={g.itemName} maxLength={50} /></label>
                  <label>Unit<select name="unit" defaultValue={g.unit}><option>kg</option><option>L</option><option>pc</option></select></label>
                  <label>Pack size<input required type="number" name="pack" min="0.1" step="0.1" defaultValue="1" /></label>
                  <label>Pack price ₹<input required type="number" name="retail" min="1" /></label>
                  <label>Bulk price ₹/{g.unit} (25+)<input type="number" name="bulkPrice" min="1" /></label>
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
      <div className="unlisted-section store-orders-section">
        <div className="section-head">
          <div>
            <h3>{tPub.storeOrdersTitle} {newPublicCount > 0 && <span className="status-tag unlisted">{newPublicCount} New</span>}</h3>
          </div>
        </div>
        {!publicOrders.length ? <p>{tPub.noStoreOrders}</p> : publicOrders.map((ord) => (
          <div className="unlisted-card" key={ord._id}>
            <div className="unlisted-row">
              <div>
                <strong>{ord.name}</strong> {ord.isDemo && <span className="demo-tag">Demo</span>} · {ord.phone}{ord.flat ? ` · ${ord.flat}` : ''}{' '}
                <span className={'status-tag ' + (ord.status === 'Delivered' || ord.status === 'Confirmed' || ord.status === 'Packed' ? 'confirmed' : ord.status === 'Declined' ? 'declined' : 'unlisted')}>
                  {ord.status}
                </span>
                {ord.paid && <span className="status-tag matched" style={{ marginLeft: 6 }}>{tPub.paidLabel}</span>}
                <small>
                  {when(ord.created_at)} · <strong>{money(ord.estimatedTotal)}</strong> ·{' '}
                  {ord.items.map((it) => it.kind === 'matched' ? `${it.name} × ${it.quantity}` : `${it.itemName} (${it.requestedQuantity} ${it.requestedUnit} ${tPub.requestedTag})`).join(', ')}
                </small>
              </div>
              <div className="inline-actions" style={{ marginTop: 0 }}>
                <SendBill target={{kind:'order',id:ord._id}}/>
                <select
                  aria-label={'Order status for ' + ord.name}
                  value={ord.status}
                  onChange={async (e) => {
                    const status = e.target.value as PublicOrderStatus
                    try {
                      await ledgerCall({ action: 'publicOrderStatus', orderId: ord._id, status })
                      if(status==='Delivered')ready({kind:'order',id:ord._id})
                      await loadPublicOrders()
                    } catch {}
                  }}
                >
                  {publicOrderStatuses.map((s) => <option key={s} value={s}>{s}</option>)}
                </select>
                {!ord.paid && ord.status !== 'Declined' && (
                  <>
                    <button type="button" onClick={async () => {
                      await ledgerCall({ action: 'publicOrderStatus', orderId: ord._id, paid: true })
                      ready({kind:'order',id:ord._id})
                      await loadPublicOrders()
                    }}>{tPub.markPaid}</button>
                    {!ord.khataAdded && ord.estimatedTotal>0 ? (
                      <button type="button" onClick={() => {
                        setRoundBill({
                          amount: ord.estimatedTotal,
                          publicOrderId: ord._id,
                          customerName: ord.name,
                          customerPhone: ord.phone,
                          customerEmail: ord.email,
                          flat: ord.flat,
                        })
                        setPage('khata')
                      }}>{tPub.addToKhata}</button>
                    ) : (
                      <small className="reminded-tag">{tPub.addedToKhata}</small>
                    )}
                  </>
                )}
              </div>
            </div>
          </div>
        ))}
      </div>
    </section>}
    {page === 'fulfilment' && <section className="panel simple-list"><small>Fulfilment</small><h2>{round.status === 'Open' ? 'Waiting for coordinator to compile' : 'Confirm bags and delivery'}</h2>
      {flats.map((flat) => <div className="delivery-row" key={flat.flat}><strong>{flat.flat}</strong><span>{flat.packs.map((count,index) => count ? count + ' × ' + goods[index].name : '').filter(Boolean).join(', ')}</span><button disabled={busy || round.status === 'Open'} onClick={() => run({ action: 'checkBag', flat: flat.flat, ready: !round.prepared?.includes(flat.flat) })}>{round.prepared?.includes(flat.flat) ? 'Prepared' : 'Mark prepared'}</button></div>)}
      {round.status === 'Closed' && <button className="btn" disabled={busy} onClick={async () => {
        if(await run({action:'pack',packed:true}))ready({kind:'round',id:room.code,round:round.id})
      }}>Mark round delivered</button>}
      {(round.status==='Packed'||round.status==='Completed'||Object.values(round.payments||{}).includes('Paid'))&&
        <SendBill target={{kind:'round',id:room.code,round:round.id}}/>}
      {round.status === 'Packed' && <p><Check size={17} /> Delivered to coordinator. Revenue {money(bill(counts) + extraBill(round.requests))}</p>}
      {round.status==='Packed' && flats.filter(f=>round.payments?.[f.flat]!=='Paid').map(f=><button className="role-row" key={f.flat} onClick={()=>{setRoundBill({society:room.code,round:round.id,flat:f.flat,amount:bill(f.packs)+extraBill(round.requests,f.flat)});setPage('khata')}}>Add flat {f.flat} to Khata</button>)}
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
                <strong>Round #{past.id} · {past.title}</strong> {past.isDemo && <span className="demo-tag">Demo</span>}
                <small>{pCompiled.flats.length} flats · {sum(pCompiled.counts)} packs · {past.closedAt ? when(past.closedAt) : past.status}</small>
              </div>
              <b>{money(pRevenue)}</b>
              <SendBill target={{kind:'round',id:room.code,round:past.id}}/>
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
import {useRolePage} from './useRolePage'
import {publicStoreLink} from './storeLink'
