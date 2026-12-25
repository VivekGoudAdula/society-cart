import { useEffect, useState } from 'react'
import { CalendarClock, MessageCircle, Minus, Plus, ReceiptText, ShoppingBasket } from 'lucide-react'
import type { Room, RequestData } from './community'
import { compile, when } from './buying'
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
  useEffect(() => {
    if (page === 'chat') document.querySelector('.resident-workspace .simple-nav')?.scrollIntoView({ block: 'start' })
  }, [page])
  return (
    <section className="simple-workspace resident-workspace">
      <nav className="simple-nav" aria-label="Resident pages">
        <button aria-pressed={page === 'home'} onClick={() => setPage('home')}><CalendarClock size={17} /> Dashboard</button>
        <button aria-pressed={page === 'chat'} onClick={() => setPage('chat')}><MessageCircle size={17} /> Chat</button>
        <button aria-pressed={page === 'orders'} onClick={() => setPage('orders')}><ShoppingBasket size={17} /> Orders</button>
        <button aria-pressed={page === 'bills'} onClick={() => setPage('bills')}><ReceiptText size={17} /> Bills</button>
      </nav>
      {page === 'home' && (
        <div className="simple-grid">
          <section className="panel simple-hero">
            <small>Current round</small>
            <h2>{current.status === 'Open' ? 'Ordering is open' : 'Ordering is ' + current.status.toLowerCase()}</h2>
            <p><CalendarClock size={17} /> {current.status === 'Open' ? 'Cut-off ' + when(current.deadline) : 'Prices are locked'}</p>
            <button className="btn" onClick={() => setPage('orders')}>View my order</button>
          </section>
          <section className="panel simple-stat"><small>My last order</small><h3>{sum(mine.packs) ? sum(mine.packs) + ' items' : 'No order yet'}</h3><button onClick={() => setPage('orders')}>See items</button></section>
          <section className="panel simple-stat"><small>My savings so far</small><h3>{money(saved(mine.packs))}</h3><button onClick={() => setPage('bills')}>See bill</button></section>
        </div>
      )}
      {page === 'chat' && <Chat room={room} send={send} add={() => setPage('orders')} />}
      {page === 'orders' && (
        <section className="panel simple-list">
          <div><small>Orders</small><h2>This round</h2></div>
          {!sum(mine.packs) && <p>No items in this round yet.{editing ? ' Type a grocery list in Chat to add items.' : ''}</p>}
          {goods.map((item, index) => {
            const quantity = mine.packs[index] || 0
            if (!quantity) return null
            const max = item.stock - (room.otherReserved?.[index] || 0) - room.members.filter((m) => m.flat !== room.flat).reduce((n, m) => n + (m.packs[index] || 0), 0)
            const adjust = async (delta: number) => {
              const next = mine.packs.map((n, i) => (i === index ? Math.max(0, n + delta) : n))
              setBusy(true)
              await send({ action: 'order', packs: next, revision: room.shop.revision })
              setBusy(false)
            }
            return (
              <div className="order-editor line" key={item.name}>
                <span><Art i={index} product /> {item.name}<small>{money(rates[index])} · {item.pack} {item.unit}</small></span>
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
          {editing && <button className="btn" onClick={() => setPage('chat')}>Add groceries in chat</button>}
          {!!past.length && <><h3>Past rounds</h3>{past.map((round) => <div className="line" key={round.id}><span>{round.title}</span><span>{round.status}</span></div>)}</>}
        </section>
      )}
      {page === 'bills' && (
        <section className="panel simple-list">
          <small>Flat {room.flat} · {room.store}</small><h2>This round bill</h2>
          <div className="line"><span>Items total</span><b>{money(bill(mine.packs))}</b></div>
          <div className="line"><span>Your savings</span><b>{money(saved(mine.packs))}</b></div>
          <div className="payment-choice"><strong>{paid ? 'Paid' : 'Cash on delivery'}</strong><span>{paid ? 'Payment recorded by the coordinator.' : 'Pay by UPI at delivery or choose cash on delivery.'}</span></div>
          <Receipt room={room} shop={() => setPage('orders')} />
        </section>
      )}
    </section>
  )
}
