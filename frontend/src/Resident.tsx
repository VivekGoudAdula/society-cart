import { useEffect, useState } from 'react'
import { Bell, CalendarClock, MessageCircle, Minus, Plus, ReceiptText, ShoppingBasket } from 'lucide-react'
import type { Room, RequestData } from './community'
import { compile, extraBill, when } from './buying'
import { money, sum } from './round'
import { Art } from './Shared'
import { Chat, Receipt } from './Neighbourhood'

type Props = { room: Room; cart: number[]; send: (body: RequestData) => Promise<boolean> }
export default function Resident({ room, send }: Props) {
  const [page, setPage] = useState<'home' | 'chat' | 'orders' | 'bills'>('home')
  const [busy, setBusy] = useState(false)
  const goods = room.round.catalog ?? room.shop.products
  const mine = room.members.find((member) => member.flat === room.flat)!
  const { bill, saved, rates } = compile(room.members, room.round.rates, goods)
  const current = room.round
  const past = room.history.filter((round) => round.orders?.some((order) => order.flat === room.flat))
  const paid = current.payments?.[room.flat] === 'Paid'
  const editing = current.status === 'Open'
  const requests = (current.requests ?? []).filter((r) => r.flat === room.flat)
  const waiting = requests.filter((r) => r.status === 'unlisted')
  const confirmedOneTime = requests.filter((r) => r.status === 'confirmed' && r.productIndex === undefined)
  const confirmedCatalogue = new Set(
    requests.filter((r) => r.status === 'confirmed' && r.productIndex !== undefined).map((r) => r.productIndex!),
  )
  const declined = requests.filter((r) => r.status === 'declined')
  const unreadUpdates = requests.filter((r) => r.status !== 'unlisted' && !r.seen)
  const totalBill = bill(mine.packs) + extraBill(requests, room.flat)
  useEffect(() => {
    if (page === 'chat') document.querySelector('.resident-workspace .simple-nav')?.scrollIntoView({ block: 'start' })
  }, [page])
  return (
    <section className="simple-workspace resident-workspace">
      <nav className="simple-nav" aria-label="Resident pages">
        <button aria-pressed={page === 'home'} onClick={() => setPage('home')}><CalendarClock size={17} /> Dashboard</button>
        <button aria-pressed={page === 'chat'} onClick={() => setPage('chat')}><MessageCircle size={17} /> Chat</button>
        <button aria-pressed={page === 'orders'} onClick={() => setPage('orders')}>
          <ShoppingBasket size={17} /> Orders
          {!!unreadUpdates.length && <span className="nav-badge">{unreadUpdates.length}</span>}
        </button>
        <button aria-pressed={page === 'bills'} onClick={() => setPage('bills')}>
          <ReceiptText size={17} /> Bills
          {!!waiting.length && <span className="nav-badge subtle">{waiting.length}</span>}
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
        {page === 'home' && (
          <div className="simple-grid">
            <section className="panel simple-hero">
              <small>Current round</small>
              <h2>{current.status === 'Open' ? 'Ordering is open' : 'Ordering is ' + current.status.toLowerCase()}</h2>
              <p><CalendarClock size={17} /> {current.status === 'Open' ? 'Cut-off ' + when(current.deadline) : 'Prices are locked'}</p>
              <button className="btn" onClick={() => setPage('orders')}>View my order</button>
            </section>
            <section className="panel simple-stat">
              <small>My last order</small>
              <h3>{sum(mine.packs) + confirmedOneTime.length ? `${sum(mine.packs) + confirmedOneTime.length} items` : waiting.length ? `${waiting.length} waiting` : 'No order yet'}</h3>
              <button onClick={() => setPage('orders')}>See items</button>
            </section>
            <section className="panel simple-stat"><small>My savings so far</small><h3>{money(saved(mine.packs))}</h3><button onClick={() => setPage('bills')}>See bill</button></section>
          </div>
        )}
        {page === 'chat' && <Chat room={room} send={send} add={() => setPage('orders')} />}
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
              const adjust = async (delta: number) => {
                const next = mine.packs.map((n, i) => (i === index ? Math.max(0, n + delta) : n))
                setBusy(true)
                await send({ action: 'order', packs: next, revision: room.shop.revision })
                setBusy(false)
              }
              return (
                <div className="order-editor line" key={item.name}>
                  <span>
                    <Art i={index} product /> {item.name}
                    <span className={'status-tag ' + (isConfirmedNew ? 'confirmed' : 'matched')}>
                      {isConfirmedNew ? 'Confirmed' : 'Matched'}
                    </span>
                    <small>
                      {isConfirmedNew ? `Available at ${money(rates[index])} per ${item.pack} ${item.unit}` : `${money(rates[index])} · ${item.pack} ${item.unit}`}
                    </small>
                  </span>
                  {editing ? (
                    <span className="stepper">
                      <button type="button" aria-label={'Decrease ' + item.name} disabled={busy} onClick={() => adjust(-1)}><Minus size={14} /></button>
                      <b>{quantity}</b>
                      <button type="button" aria-label={'Increase ' + item.name} disabled={busy || quantity >= max} onClick={() => adjust(1)}><Plus size={14} /></button>
                      <span>× {money(rates[index])} = <b>{money(quantity * rates[index])}</b></span>
                    </span>
                  ) : (
                    <b>{quantity} × {money(quantity * rates[index])}</b>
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
            {!!past.length && <><h3>Past rounds</h3>{past.map((round) => <div className="line" key={round.id}><span>{round.title}</span><span>{round.status}</span></div>)}</>}
          </section>
        )}
        {page === 'bills' && (
          <section className="panel simple-list">
            <small>Flat {room.flat} · {room.store}</small><h2>This round bill</h2>
            <div className="line"><span>Items total</span><b>{money(totalBill)}</b></div>
            <div className="line"><span>Your savings</span><b>{money(saved(mine.packs))}</b></div>
            <div className="payment-choice"><strong>{paid ? 'Paid' : 'Cash on delivery'}</strong><span>{paid ? 'Payment recorded by the coordinator.' : 'Pay by UPI at delivery or choose cash on delivery.'}</span></div>
            <Receipt room={room} shop={() => setPage('orders')} />
          </section>
        )}
      </div>
    </section>
  )
}
