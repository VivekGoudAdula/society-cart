import { useState } from 'react'
import { Check, ClipboardList, Clock3, Download, History, Link, Users } from 'lucide-react'
import type { Room, RequestData } from './community'
import { compile, extraBill, when } from './buying'
import { formatDualPrice, formatQty, productBase } from './catalog'
import { money, sum } from './round'

type Props = { room: Room; send: (body: RequestData) => Promise<boolean> }
export default function SimpleCoordinator({ room, send }: Props) {
  const [page, setPage] = useRolePage('coordinator',['home','round','members','delivery','history'] as const,'home')
  const [busy, setBusy] = useState(false)
  const [savedNotice, setSavedNotice] = useState('')
  const round = room.round
  const goods = round.catalog ?? room.shop.products
  const { counts, baseCounts, flats, bill, saved, products, rates, baseRates } = compile(round.orders ?? room.members, round.rates, goods)
  const requests = round.requests ?? []
  const roundValue = bill(counts) + extraBill(requests)
  const roundSavings = saved(counts)
  const pendingRequests = requests.filter((r) => r.status === 'unlisted')
  const pendingApprovals = room.members.filter((m) => m.flat !== '*' && m.approved === false).length
  const hasActivePayment = Object.values(round.payments ?? {}).some((s) => s !== 'Expired')
  const allDelivered = flats.length > 0 && flats.every((f) => round.collected.includes(f.flat))
  const allDeliveryFlats = [...new Set([...flats.map((f) => f.flat), ...requests.filter((r) => r.status === 'confirmed' || r.status === 'unlisted').map((r) => r.flat)])].sort((a, b) => a.localeCompare(b, 'en', { numeric: true }))
  const run = async (body: RequestData) => { setBusy(true); await send(body); setBusy(false) }
  const link = location.origin + location.pathname + '#join/' + room.code
  const csv = 'data:text/csv;charset=utf-8,' + encodeURIComponent([
    ['Category', 'Item', 'Base Qty', 'Base Unit', 'Packs', 'Rate per Base INR', 'Rate per Pack INR', 'Savings INR'],
    ...products.map((i) => {
      const { baseUnit } = productBase(goods[i])
      return [goods[i].category, goods[i].name, baseCounts[i], baseUnit, counts[i], baseRates[i], rates[i], Math.round(counts[i] * (goods[i].retail - rates[i]))]
    }),
  ].map((row) => row.join(',')).join('\n'))
  return <section className="simple-workspace coordinator-workspace">
    <nav className="simple-nav" aria-label="Coordinator pages">
      <button aria-pressed={page === 'home'} onClick={() => setPage('home')}><Clock3 size={17} /> Dashboard</button>
      <button aria-pressed={page === 'round'} onClick={() => setPage('round')}><ClipboardList size={17} /> Round view</button>
      <button aria-pressed={page === 'members'} aria-label="Members" onClick={() => setPage('members')}>
        <Users size={17} /> Members
        {!!pendingApprovals && <span className="nav-badge" aria-hidden="true">{pendingApprovals}</span>}
      </button>
      <button aria-pressed={page === 'delivery'} onClick={() => setPage('delivery')}><Check size={17} /> Delivery</button>
      <button aria-pressed={page === 'history'} onClick={() => setPage('history')}>
        <History size={17} /> History
        {!!room.history.length && <span className="nav-badge subtle">{room.history.length}</span>}
      </button>
    </nav>
    {page === 'home' && <div className="simple-grid">
      <section className="panel simple-hero"><small>Current round</small><h2>{round.status === 'Open' ? 'Open until ' + when(round.deadline) : round.status}</h2><p>{room.orderingCount} flats have ordered{round.status === 'Closed' && hasActivePayment ? ' · Payment started (prices locked)' : round.status === 'Packed' && !allDelivered ? ' · Mark deliveries to finish and start a new round' : ''}</p><div className="inline-actions">
        {round.status === 'Open' && (
          <>
            <button className="btn" disabled={!flats.length || busy} onClick={() => run({ action: 'closeRound' })}>Compile round</button>
            <button className="btn secondary" onClick={() => setPage('round')}>Set cut-off</button>
          </>
        )}
        {round.status === 'Closed' && !round.collected.length && !hasActivePayment && (
          <button className="btn" disabled={busy} onClick={() => run({ action: 'reopen', title: round.title, pickup: round.pickup, deadline: Math.max(round.deadline, Date.now() + 86400000) })}>Reopen round</button>
        )}
        {round.status === 'Closed' && hasActivePayment && (
          <button className="btn" onClick={() => setPage('delivery')}>Track delivery</button>
        )}
        {round.status === 'Packed' && (
          <>
            <button className={allDelivered ? 'btn secondary' : 'btn'} onClick={() => setPage('delivery')}>
              {allDelivered ? 'View delivery' : 'Mark deliveries'}
            </button>
            {allDelivered && (
              <button className="btn" disabled={busy} onClick={() => run({ action: 'finish' })}>Complete round</button>
            )}
          </>
        )}
        {round.status === 'Completed' && (
          <button className="btn" disabled={busy} onClick={() => run({ action: 'newRound', title: 'Weekly essentials', pickup: round.pickup, deadline: Date.now() + 86400000 })}>Start new round</button>
        )}
      </div></section>
      <section className="panel simple-stat"><small>Flats ordered</small><h3>{flats.length}</h3></section>
      <section className="panel simple-stat"><small>Items requested</small><h3>{sum(counts)} packs</h3></section>
      <section className="panel simple-stat"><small>Round value</small><h3>{money(roundValue)}</h3></section>
      <section className="panel simple-stat"><small>Round savings</small><h3 className={roundSavings > 0 ? 'line-saved' : ''}>{money(roundSavings)}</h3></section>
    </div>}
    {page === 'round' && <section className="panel simple-list">
      <div className="section-head"><div><small>Round view</small><h2>{round.title}</h2></div><a href={csv} download={'round-' + round.id + '.csv'}><Download size={16} /> Export</a></div>
      {round.status === 'Open' && <form className="simple-form" onSubmit={async (event) => { event.preventDefault(); setSavedNotice(''); const data = Object.fromEntries(new FormData(event.currentTarget)); const deadline = new Date(String(data.deadline)).getTime(); if (await send({ action: 'editRound', title: round.title, pickup: round.pickup, ...data, deadline })) setSavedNotice('Saved · ' + when(deadline)) }}><label>Round name<input required name="title" maxLength={64} defaultValue={round.title} /></label><label>Collection point<input required name="pickup" maxLength={80} defaultValue={round.pickup} /></label><label>Cut-off<input name="deadline" type="datetime-local" defaultValue={new Date(round.deadline - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16)} /></label><button className="btn" disabled={busy}>Save cut-off</button>{savedNotice && <span className="added-pill" role="status"><Check size={15} /> {savedNotice}</span>}</form>}
      <h3>Master list by category</h3>
      {products.map((index) => {
        const g = goods[index]
        const { baseUnit, packSize } = productBase(g)
        const itemSavings = Math.round(counts[index] * (g.retail - rates[index]))
        return (
          <div className="line" key={g.name}>
            <span>
              {g.category} · {g.name}
              <small>
                {formatDualPrice(baseRates[index], g, money)}
                {itemSavings > 0 && <span className="line-saved"> · Saved {money(itemSavings)}</span>}
              </small>
            </span>
            <b>
              {formatQty(baseCounts[index], baseUnit)}
              {packSize !== 1 ? ` (${counts[index]} packs)` : ''}
            </b>
          </div>
        )
      })}
      {!!pendingRequests.length && (
        <div className="waiting-group">
          <h3>Pending store confirmation</h3>
          {pendingRequests.map((r) => (
            <div className="line" key={r.id}>
              <span>{r.itemName} <span className="status-tag unlisted">Pending store</span><small>Flat {r.flat} · {r.requestedQuantity} {r.requestedUnit}</small></span>
              <small>{r.quantity} {r.unit}</small>
            </div>
          ))}
        </div>
      )}
      <h3>Flat-wise delivery list</h3>
      {allDeliveryFlats.map((flatName) => {
        const flatOrder = flats.find((f) => f.flat === flatName)
        const catLines = flatOrder ? flatOrder.packs.map((count, index) => count ? count + ' × ' + goods[index].name : '').filter(Boolean) : []
        const oneTimeLines = requests.filter((r) => r.flat === flatName && r.status === 'confirmed' && r.productIndex === undefined).map((r) => `${r.quantity} ${r.unit} ${r.itemName} (${money(r.unitPrice || 0)}/${r.unit})`)
        const pendingLines = requests.filter((r) => r.flat === flatName && r.status === 'unlisted').map((r) => `Pending store: ${r.requestedQuantity} ${r.requestedUnit} ${r.itemName}`)
        const declinedLines = requests.filter((r) => r.flat === flatName && r.status === 'declined').map((r) => `Not available: ${r.itemName}`)
        return <div className="line" key={flatName}><span><strong>{flatName}</strong></span><span>{[...catLines, ...oneTimeLines, ...pendingLines, ...declinedLines].join(', ')}</span></div>
      })}
      {round.status === 'Open' && <button className="btn" disabled={(!flats.length && !pendingRequests.length) || busy} onClick={() => run({ action: 'closeRound' })}>Compile</button>}
    </section>}
    {page === 'members' && <section className="panel simple-list">
      <div className="section-head"><div><small>Members</small><h2>{room.memberCount} residents</h2></div><button onClick={() => navigator.clipboard.writeText(link)}><Link size={16} /> Copy invite</button></div>
      <p>Invite code <strong>{room.code}</strong></p>
      {!room.storeOwner && <form className="simple-form" onSubmit={(event)=>{event.preventDefault();const data=new FormData(event.currentTarget);run({action:'linkStore',storeCode:data.get('storeCode')})}}><label>Store code<input name="storeCode" required maxLength={12} placeholder="Code from store owner"/></label><button className="btn" disabled={busy}>Link store</button></form>}
      {room.storeOwner && <p>Linked store · <strong>{room.store}</strong></p>}
      {room.members.filter((member) => member.flat !== '*').map((member) => <div className="member-row" key={member.flat}><span>{member.name} · {member.flat}</span><small>{member.merchant ? 'Store owner' : member.approved === false ? 'Awaiting approval' : 'Approved'}</small>{member.approved === false && <button disabled={busy} onClick={() => run({ action: 'approveMember', flat: member.flat })}>Approve</button>}{member.flat !== room.flat && <button disabled={busy} className="danger-link" onClick={() => run({ action: 'removeMember', flat: member.flat })}>Remove</button>}</div>)}
    </section>}
    {page === 'delivery' && <section className="panel simple-list"><small>Delivery and payments</small><h2>Flat status</h2>
      {flats.map((flat) => { const paid = round.payments?.[flat.flat] === 'Paid'; const delivered = round.collected.includes(flat.flat); const total = bill(flat.packs) + extraBill(requests, flat.flat); return <div className="delivery-row" key={flat.flat}><strong>{flat.flat}</strong><span>{money(total)}</span><button disabled={busy} onClick={() => run({ action: 'markPaid', flat: flat.flat, paid: !paid })}>{paid ? 'Paid' : 'Mark paid'}</button><button disabled={busy} onClick={() => run({ action: 'collect', flat: flat.flat, done: !delivered })}>{delivered ? 'Delivered' : 'Mark delivered'}</button></div> })}
      {!flats.length && <p>No confirmed orders yet.</p>}
      {round.status === 'Packed' && allDelivered && (
        <div className="inline-actions">
          <button className="btn" disabled={busy} onClick={() => run({ action: 'finish' })}>Complete round</button>
        </div>
      )}
      {round.status === 'Completed' && (
        <div className="inline-actions">
          <button className="btn" disabled={busy} onClick={() => run({ action: 'newRound', title: 'Weekly essentials', pickup: round.pickup, deadline: Date.now() + 86400000 })}>Start new round</button>
        </div>
      )}
    </section>}
    {page === 'history' && <section className="panel simple-list">
      <div><small>Past rounds</small><h2>Archived rounds</h2></div>
      {!room.history.length && <p>No past rounds yet. Completed rounds appear here when a new round starts.</p>}
      {room.history.map((past) => {
        const pGoods = past.catalog ?? goods
        const pCompiled = compile(past.orders ?? [], past.rates, pGoods)
        const pTotal = pCompiled.bill(pCompiled.counts) + extraBill(past.requests)
        return (
          <div className="history-card" key={past.id}>
            <div className="section-head">
              <div>
                <strong>Round #{past.id} · {past.title}</strong>
                <small>{pCompiled.flats.length} flats · {sum(pCompiled.counts)} packs · {past.closedAt ? when(past.closedAt) : past.status}</small>
              </div>
              <b>{money(pTotal)}</b>
            </div>
            {pCompiled.products.map((idx) => (
              <div className="line" key={idx}>
                <span>{pGoods[idx]?.name}</span>
                <span>{pCompiled.counts[idx]} packs · {money(pCompiled.counts[idx] * pCompiled.rates[idx])}</span>
              </div>
            ))}
            {!!past.messages?.length && (
              <details className="history-chat">
                <summary>Past round chat ({past.messages.length})</summary>
                <div className="history-messages">
                  {past.messages.map((m, mi) => (
                    <p key={mi}><b>{m.name} · {m.flat}:</b> {m.text}</p>
                  ))}
                </div>
              </details>
            )}
          </div>
        )
      })}
    </section>}
  </section>
}
import {useRolePage} from './useRolePage'
