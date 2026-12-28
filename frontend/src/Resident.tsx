import { useEffect, useRef, useState } from 'react'
import { Bell, CalendarClock, History, MessageCircle, Minus, Plus, ReceiptText, ShoppingBasket, Sparkles } from 'lucide-react'
import type { Room, RequestData } from './community'
import { compile, extraBill, tierProgress, when } from './buying'
import { formatDualPrice, formatQty, toBaseRate } from './catalog'
import { money, sum } from './round'
import { Art } from './Shared'
import { Chat, Receipt } from './Neighbourhood'

type Props = { room: Room; cart: number[]; send: (body: RequestData) => Promise<boolean> }
export default function Resident({ room, send }: Props) {
  const [page, setPage] = useRolePage('resident',['home','chat','orders','bills','history'] as const,'home')
  const openPage = (next: 'home' | 'chat' | 'orders' | 'bills' | 'history') => {
    setPage(next)
    window.scrollTo({ top: 0, behavior: 'instant' })
  }
  const [busy, setBusy] = useState(false)
  const [unlockedMsg, setUnlockedMsg] = useState('')
  const goods = room.round.catalog ?? room.shop.products
  const mine = room.members.find((member) => member.flat === room.flat)!
  const { bill, saved, rates, baseRates, counts, baseCounts } = compile(room.members, room.round.rates, goods)
  const prevBaseRates = useRef<number[] | null>(null)
  const prevRound = useRef(room.round.id)
  const current = room.round
  const past = room.history
  const editing = current.status === 'Open'
  const requests = (current.requests ?? []).filter((r) => r.flat === room.flat)
  const waiting = requests.filter((r) => r.status === 'unlisted')
  const confirmedOneTime = requests.filter((r) => r.status === 'confirmed' && r.productIndex === undefined)
  const confirmedCatalogue = new Set(
    requests.filter((r) => r.status === 'confirmed' && r.productIndex !== undefined).map((r) => r.productIndex!),
  )
  const declined = requests.filter((r) => r.status === 'declined')
  const unreadUpdates = requests.filter((r) => r.status !== 'unlisted' && !r.seen)
  const mySavings = saved(mine.packs)
  const societySavings = saved(counts)
  useEffect(() => {
    if (prevRound.current !== room.round.id) {
      prevRound.current = room.round.id
      prevBaseRates.current = null
      setUnlockedMsg('')
    }
    if (prevBaseRates.current && editing) {
      const drops = goods
        .map((g, i) =>
          baseRates[i] < (prevBaseRates.current?.[i] ?? toBaseRate(g.retail, g))
            ? `Society unlocked ${formatDualPrice(baseRates[i], g, money)} on ${g.name}`
            : '',
        )
        .filter(Boolean)
      if (drops.length) setUnlockedMsg(drops.join(' · '))
    }
    prevBaseRates.current = baseRates
  }, [room.round.id, baseRates.join(','), editing])
  return (
    <section className="simple-workspace resident-workspace">
      <nav className="simple-nav" aria-label="Resident pages">
        <button aria-pressed={page === 'home'} onClick={() => openPage('home')}><CalendarClock size={17} /> Dashboard</button>
        <button aria-pressed={page === 'chat'} onClick={() => openPage('chat')}><MessageCircle size={17} /> Chat</button>
        <button aria-pressed={page === 'orders'} onClick={() => openPage('orders')}>
          <ShoppingBasket size={17} /> Orders
          {!!unreadUpdates.length && <span className="nav-badge">{unreadUpdates.length}</span>}
        </button>
        <button aria-pressed={page === 'bills'} onClick={() => openPage('bills')}>
          <ReceiptText size={17} /> Bills
          {!!waiting.length && <span className="nav-badge subtle">{waiting.length}</span>}
        </button>
        <button aria-pressed={page === 'history'} onClick={() => openPage('history')}>
          <History size={17} /> History
          {!!past.length && <span className="nav-badge subtle">{past.length}</span>}
        </button>
      </nav>
      <div>
        {!!unreadUpdates.length && (
          <div className="store-notice" role="status">
            <div>
              <Bell size={17} />
              <span>
                <strong>Store update:</strong>{' '}
                {unreadUpdates.map((u) => `${u.itemName} (${u.decisionNote || u.status})`).join(' · ')}
              </span>
            </div>
            <button type="button" onClick={() => send({ action: 'acknowledgeRequests' })}>
              Dismiss
            </button>
          </div>
        )}
        {!!unlockedMsg && (
          <div className="store-notice tier-celebration" role="status">
            <div>
              <Sparkles size={17} />
              <span><strong>Group tier unlocked!</strong> {unlockedMsg}</span>
            </div>
            <button type="button" onClick={() => setUnlockedMsg('')}>Dismiss</button>
          </div>
        )}
        {page === 'home' && (
          <div className="simple-grid">
            <section className="panel simple-hero">
              <small>Current round</small>
              <h2>{current.status === 'Open' ? 'Ordering is open' : 'Ordering is ' + current.status.toLowerCase()}</h2>
              <p><CalendarClock size={17} /> {current.status === 'Open' ? 'Cut-off ' + when(current.deadline) : 'Prices are locked'}</p>
              <p className="hero-savings">You saved {money(mySavings)} this round · Society saved {money(societySavings)}</p>
              <button className="btn" onClick={() => openPage('orders')}>View my order</button>
            </section>
            <section className="panel simple-stat">
              <small>My last order</small>
              <h3>{sum(mine.packs) + confirmedOneTime.length ? `${sum(mine.packs) + confirmedOneTime.length} items` : waiting.length ? `${waiting.length} waiting` : 'No order yet'}</h3>
              <button onClick={() => openPage('orders')}>See items</button>
            </section>
            <section className="panel simple-stat"><small>You saved / Society saved</small><h3>{money(mySavings)} / {money(societySavings)}</h3><button onClick={() => openPage('bills')}>See bill</button></section>
          </div>
        )}
        {page === 'chat' && <Chat room={room} send={send} add={() => openPage('orders')} />}
        {page === 'orders' && (
          <section className="panel simple-list">
            <div><small>Orders</small><h2>This round</h2></div>
            {!sum(mine.packs) && !confirmedOneTime.length && !waiting.length && !declined.length && (
              <p>No items in this round yet.{editing ? ' Type a grocery list in Chat to add items.' : ''}</p>
            )}
            {goods.map((item, index) => {
              const quantity = mine.packs[index] || 0
              if (!quantity) return null
              const max = item.stock - (room.otherReserved?.[index] || 0) - room.members.filter((m) => m.flat !== room.flat).reduce((n, m) => n + (m.packs[index] || 0), 0)
              const isConfirmedNew = confirmedCatalogue.has(index)
              const progress = tierProgress(item, baseCounts[index] || 0)
              const lineBaseQty = Number((quantity * progress.packSize).toFixed(3))
              const lineTotal = Math.round(quantity * rates[index])
              const lineSaved = Math.round(quantity * (item.retail - rates[index]))
              const stepDelta = Number.isInteger(quantity) ? 1 : 0.5
              const adjust = async (delta: number) => {
                const next = mine.packs.map((n, i) => (i === index ? Math.max(0, Number((n + delta).toFixed(3))) : n))
                setBusy(true)
                await send({ action: 'order', packs: next, revision: room.shop.revision })
                setBusy(false)
              }
              return (
                <div className="order-editor line" key={item.name}>
                  <span>
                    <Art i={index} product /> {item.name}
                    <span className={'status-tag ' + (isConfirmedNew || rates[index] < item.retail ? 'confirmed' : 'matched')}>
                      {rates[index] < item.retail ? `Tier ${money(progress.currentRate)}/${progress.baseUnit}` : isConfirmedNew ? 'Confirmed' : 'Matched'}
                    </span>
                    <small>
                      {formatDualPrice(progress.currentRate, item, money)} · Your bag: {quantity} {quantity === 1 ? 'pack' : 'packs'} ({formatQty(lineBaseQty, progress.baseUnit)})
                      {lineSaved > 0 && <span className="line-saved"> · Saved {money(lineSaved)} (Retail {formatDualPrice(progress.retailBase, item, money)})</span>}
                      {editing && progress.nextTier ? ` · Society has ${formatQty(progress.totalBaseQty, progress.baseUnit)}. ${formatQty(progress.remaining, progress.baseUnit)} more unlocks ${money(progress.nextTier.rate)}/${progress.baseUnit}.` : ''}
                    </small>
                  </span>
                  {editing ? (
                    <span className="stepper">
                      <button type="button" aria-label={'Decrease ' + item.name} disabled={busy} onClick={() => adjust(-stepDelta)}><Minus size={14} /></button>
                      <b>{quantity}</b>
                      <button type="button" aria-label={'Increase ' + item.name} disabled={busy || quantity + stepDelta > max} onClick={() => adjust(stepDelta)}><Plus size={14} /></button>
                      <span>× {money(rates[index])}/pack = <b>{money(lineTotal)}</b></span>
                    </span>
                  ) : (
                    <b>{quantity} {quantity === 1 ? 'pack' : 'packs'} × {money(rates[index])} = {money(lineTotal)}</b>
                  )}
                </div>
              )
            })}
            {confirmedOneTime.map((r) => (
              <div className="order-editor line" key={r.id}>
                <span>
                  {r.itemName} <span className="status-tag confirmed">Confirmed</span>
                  <small>{r.quantity} {r.unit} · {r.decisionNote || `Available at ${money(r.unitPrice || 0)} per ${r.unit}`}</small>
                </span>
                <b>{money(Math.round(r.quantity * (r.unitPrice || 0)))}</b>
              </div>
            ))}
            {!!waiting.length && (
              <div className="waiting-group">
                <h3>Waiting for store</h3>
                {waiting.map((r) => (
                  <div className="line" key={r.id}>
                    <span>
                      {r.itemName} <span className="status-tag unlisted">Unlisted</span>
                      <small>{r.requestedQuantity} {r.requestedUnit} · Waiting for store to confirm (excluded from total)</small>
                    </span>
                    <small>Pending</small>
                  </div>
                ))}
              </div>
            )}
            {!!declined.length && (
              <div className="waiting-group">
                <h3>Not available</h3>
                {declined.map((r) => (
                  <div className="line" key={r.id}>
                    <span>
                      {r.itemName} <span className="status-tag declined">Declined</span>
                      <small>{r.requestedQuantity} {r.requestedUnit} · {r.decisionNote || 'Not available'}</small>
                    </span>
                    <small>Removed</small>
                  </div>
                ))}
              </div>
            )}
            {editing && <button className="btn" onClick={() => setPage('chat')}>Add groceries in chat</button>}
          </section>
        )}
        {page === 'bills' && <Receipt room={room} shop={() => setPage('orders')} />}
        {page === 'history' && (
          <section className="panel simple-list">
            <div><small>Past rounds</small><h2>Order &amp; chat history</h2></div>
            {!past.length && <p>No past rounds yet. Completed rounds appear here once a new round starts.</p>}
            {past.map((round) => {
              const rGoods = round.catalog ?? goods
              const order = round.orders?.find((o) => o.flat === room.flat)
              const rReqs = (round.requests ?? []).filter((r) => r.flat === room.flat)
              const { bill: rBill, saved: rSaved, rates: rRates } = compile(order ? [order] : [], round.rates, rGoods)
              const rTotal = (order ? rBill(order.packs) : 0) + extraBill(rReqs, room.flat)
              const rPaid = round.payments?.[room.flat] === 'Paid'
              return (
                <div className="history-card" key={round.id}>
                  <div className="section-head">
                    <div>
                      <strong>Round #{round.id} · {round.title}</strong>
                      <small>{round.store ?? room.store} · {round.pickup} · {round.closedAt ? when(round.closedAt) : round.status}</small>
                    </div>
                    <span className={'status-tag ' + (rPaid ? 'confirmed' : 'unlisted')}>{rPaid ? 'Paid' : round.status}</span>
                  </div>
                  {order ? (
                    <div className="history-lines">
                      {order.packs.map((qty, idx) => qty > 0 && (
                        <div className="line" key={idx}>
                          <span>{rGoods[idx]?.name} ({qty} × {money(rRates[idx])}/pack)</span>
                          <b>{money(Math.round(qty * rRates[idx]))}</b>
                        </div>
                      ))}
                    </div>
                  ) : !rReqs.length && (
                    <small>No items ordered in this round.</small>
                  )}
                  {rReqs.filter((r) => r.status === 'confirmed' && r.productIndex === undefined).map((r) => (
                    <div className="line" key={r.id}>
                      <span>{r.itemName} ({r.quantity} {r.unit})</span>
                      <b>{money(Math.round(r.quantity * (r.unitPrice || 0)))}</b>
                    </div>
                  ))}
                  {rReqs.filter((r) => r.status === 'declined').map((r) => (
                    <div className="line" key={r.id}>
                      <span>{r.itemName} <span className="status-tag declined">Declined</span></span>
                      <small>{r.decisionNote || 'Not available'}</small>
                    </div>
                  ))}
                  {rTotal > 0 && (
                    <div className="line">
                      <strong>Total{order && rSaved(order.packs) > 0 ? ` (saved ${money(rSaved(order.packs))})` : ''}</strong>
                      <b>{money(rTotal)}</b>
                    </div>
                  )}
                  {!!round.messages?.length && (
                    <details className="history-chat">
                      <summary>Past round chat ({round.messages.length})</summary>
                      <div className="history-messages">
                        {round.messages.map((m, mi) => (
                          <p key={mi}><b>{m.flat === room.flat ? 'You' : m.name} · {m.flat}:</b> {m.text}</p>
                        ))}
                      </div>
                    </details>
                  )}
                </div>
              )
            })}
          </section>
        )}
      </div>
    </section>
  )
}
import {useRolePage} from './useRolePage'
