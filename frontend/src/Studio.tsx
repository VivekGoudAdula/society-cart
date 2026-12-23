import Merchant, { Shopfront } from './Merchant'
import { SignOut } from './Account'
import { catalogue } from './catalog'
import { compile } from './buying'
import Coordinator from './Coordinator'
import { when } from './buying'
import Assistant from './Assistant'
import './assistant.css'
import { Chat, Invite, Receipt } from './Neighbourhood'
import type { Room, RequestData } from './community'
import { MessageCircle, ReceiptText, UserPlus, Store } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { ArrowLeft, ArrowRight, Check, MapPin, Minus, Plus, ShoppingBasket } from 'lucide-react'
import { Art, Amount, Logo, roles } from './Shared'
import { money, sum } from './round'

type Props = {
  cart: number[]
  packed: boolean
  role: string
  room: Room
  send: (body: RequestData) => Promise<boolean>
}
export default function Studio({ cart, packed, role, room, send }: Props) {
  const { goods, size, price, levels } = catalogue(room.round.catalog ?? room.shop.products)
  const [filter, find] = useState('')
  const locked = room.round.status !== 'Open'
  const myFlat = room.flat
  const me = room.members.find((m) => m.flat === myFlat)!
  const [view, choose] = useState(0)
  const [invite, show] = useState(false)
  const [busy, pending] = useState(false)
  const unread =
    view === 1 ? 0 : room.messages.length - Number(localStorage.getItem('read:' + room.token) || 0)
  const change = (i: number) => {
    choose(i)
    if (i !== 1) window.scrollTo({ top: 0, behavior: 'instant' })
  }
  useEffect(() => {
    if (view === 1) document.querySelector('.resident-nav')?.scrollIntoView({ behavior: 'instant' })
  }, [view])

  const [raw, edit] = useState<number[]>(
    () =>
      JSON.parse(sessionStorage.getItem('bag:' + room.token + ':' + room.round.id) || 'null') ||
      cart,
  )
  const draft = goods.map((g, i) => (g.active ? (raw[i] ?? 0) : 0))
  useEffect(() => {
    if (!resident) return
    if (locked || draft.every((n, i) => n === cart[i]))
      sessionStorage.removeItem('bag:' + room.token + ':' + room.round.id)
    else sessionStorage.setItem('bag:' + room.token + ':' + room.round.id, JSON.stringify(draft))
    if (locked) edit(cart)
  }, [raw, locked, cart, goods])

  const [message, type] = useState('')

  const bag = useRef<HTMLElement>(null)
  const [bagVisible, setBagVisible] = useState(false)
  useEffect(() => {
    if (!bag.current) return
    const observer = new IntersectionObserver(([entry]) => setBagVisible(entry.isIntersecting))
    observer.observe(bag.current)
    return () => observer.disconnect()
  }, [view])
  const resident = role === 'resident',
    merchant = role === 'merchant'
  const {
    counts,
    rates,
    bill,
    saved: savings,
  } = compile(
    room.members.map((m) => (m.flat === myFlat && !locked ? { ...m, packs: draft } : m)),
    room.round.rates,
    goods,
  )
  const confirmed = compile(room.members, room.round.rates, goods)
  const unlock = goods.findIndex(
    (g, i) => g.active && g.steps.some((t) => t.min > confirmed.counts[i] && t.min <= counts[i]),
  )
  const near = goods
    .flatMap((g, i) => {
      const tier = g.steps.find((t) => t.min > counts[i])
      return g.active && tier && tier.min <= g.stock && counts[i] > 0
        ? [{ i, tier, left: tier.min - counts[i] }]
        : []
    })
    .sort((a, b) => a.left - b.left)[0]
  const max = goods.map((g, i) =>
    g.active
      ? room.packed
        ? room.shop.products[i].stock + draft[i]
        : g.stock - counts[i] + draft[i]
      : 0,
  )
  const dirty = draft.some((n, i) => n !== cart[i])
  const quantity = sum(draft)
  return (
    <div className="studio">
      <header>
        <div className="wrap head">
          <Logo />
          <a href="#top">
            <ArrowLeft size={17} /> Home
          </a>
        </div>
      </header>
      <main className="wrap">
        <div className="studio-title">
          <div>
            <small className="kicker">
              {room.rehearsal ? 'Private demo' : room.access ? 'Buying round' : 'Shared demo'} ·{' '}
              {room.round.status}
            </small>
            <h2>
              {merchant
                ? 'Merchant studio'
                : resident
                  ? 'Hi, ' + me.name.split(' ')[0] + '!'
                  : 'Coordinator dashboard'}
            </h2>
            <p>
              <MapPin size={16} /> {room.name} · {room.store}
              {resident ? ' · ' + myFlat : ''}
            </p>
          </div>
          <div className="identity">
            {!room.rehearsal && (
              <button className="btn secondary" onClick={() => show(true)}>
                <UserPlus /> Invite
              </button>
            )}
            <a href="#join/">Switch society</a>
            {room.access && <SignOut />}
          </div>
        </div>
        <div className="tabs">
          {roles
            .filter((r) => !room.access || room.access.includes(r.id))
            .map(({ id, label, icon: Icon }) => (
              <a key={id} href={'#app/' + id} aria-current={id === role ? 'page' : undefined}>
                <Icon size={18} />
                {label}
              </a>
            ))}
        </div>
        {invite && <Invite room={room} close={() => show(false)} />}
        {room.access && !room.rehearsal && role === 'coordinator' && (
          <label className="merchant-access">
            Merchant access
            <select
              value={room.members.find((m) => m.merchant)?.flat || ''}
              onChange={(e) => send({ action: 'assignMerchant', flat: e.target.value })}
            >
              <option value="">No merchant assigned</option>
              {room.members.map((m) => (
                <option key={m.flat} value={m.flat}>
                  {m.name} · {m.flat}
                </option>
              ))}
            </select>
            <small>Can manage stock, see flat-wise orders and pack bags.</small>
          </label>
        )}
        {resident && (
          <p className="round-label">
            {room.round.title} ·{' '}
            {locked ? room.round.status : 'Closes ' + when(room.round.deadline)} ·{' '}
            {room.round.pickup}
          </p>
        )}
        {role === 'coordinator' ? (
          <Coordinator room={room} send={send} />
        ) : resident ? (
          <>
            <div className="resident-nav">
              {[Store, MessageCircle, ReceiptText].map((Icon, i) => (
                <button key={i} aria-pressed={view === i} onClick={() => change(i)}>
                  <Icon size={18} />
                  {['Shop', 'Group chat', 'My order'][i]}
                  {i === 1 && unread > 0 ? ' · ' + unread : ''}
                </button>
              ))}
            </div>
            {view === 1 ? (
              <Chat
                room={room}
                send={send}
                add={(text) => {
                  type(text)
                  change(0)
                }}
              />
            ) : view === 2 ? (
              <Receipt room={room} shop={() => change(0)} />
            ) : (
              <>
                <section className="power">
                  <div>
                    <small>Community order</small>
                    <h3>{room.orderingCount} flats</h3>
                  </div>
                  <div>
                    <small>Society savings</small>
                    <h3>
                      <Amount value={confirmed.saved(confirmed.counts)} />
                    </h3>
                  </div>
                  <div>
                    <small>My savings</small>
                    <h3>
                      <Amount value={confirmed.saved(cart)} />
                    </h3>
                  </div>
                  <img src="/neighbourhood.webp" alt="" />
                </section>
                {!locked &&
                  room.shop.open &&
                  (unlock >= 0 ? (
                    <section role="status" className="tier-strip unlocked">
                      <Art i={unlock} product />
                      <div>
                        <small>Price preview · {goods[unlock].name}</small>
                        <strong>
                          Confirm your bag to unlock {money(rates[unlock])} for everyone
                        </strong>
                      </div>
                      <b>
                        <s>{money(confirmed.rates[unlock])}</s> <ArrowRight size={16} />{' '}
                        {money(rates[unlock])}
                      </b>
                    </section>
                  ) : (
                    near && (
                      <section className="tier-strip">
                        <Art i={near.i} product />
                        <div>
                          <small>
                            {goods[near.i].name} · {counts[near.i]} of {near.tier.min} packs
                            {dirty ? ' including draft' : ''}
                          </small>
                          <strong>
                            {near.left} more {near.left === 1 ? 'pack' : 'packs'} to reach{' '}
                            {money(near.tier.rate)} each
                          </strong>
                        </div>
                        <span className="tier-track">
                          <span style={{ width: (counts[near.i] / near.tier.min) * 100 + '%' }} />
                        </span>
                      </section>
                    )
                  ))}
                <Shopfront room={room} filter={filter} find={find} />
                <div className="shopping">
                  <div>
                    {!locked && room.shop.open && (
                      <Assistant
                        room={room}
                        initial={message}
                        limits={max.map((n, i) => Math.max(0, n - draft[i]))}
                        apply={(items) => {
                          edit(draft.map((n, i) => n + items[i]))
                          type('')
                        }}
                      />
                    )}
                    <div className="catalogue">
                      {goods.map((g, i) =>
                        !g.active ||
                        !(g.name + ' ' + g.category)
                          .toLowerCase()
                          .includes(filter.toLowerCase().trim()) ? null : (
                          <article className="panel" key={i}>
                            <Art product i={i} />
                            <b>{g.name}</b>
                            <small>{size(i)}</small>
                            <div>
                              <b>
                                <Amount value={rates[i]} />
                              </b>{' '}
                              {rates[i] < g.retail && <s>{money(g.retail)}</s>}
                            </div>
                            <small>
                              {counts[i]} packs · {max[i]} available to you
                            </small>
                            <small>
                              {(() => {
                                const t = levels(i)
                                  .slice(1)
                                  .find((t) => t > counts[i])
                                if (!g.steps.length) return 'Standard price'
                                return t
                                  ? money(price(i, t)) + ' at ' + t + ' packs'
                                  : 'Best price unlocked'
                              })()}
                            </small>
                            <div className="quantity">
                              {[-1, 1].map((n) => (
                                <button
                                  key={n}
                                  disabled={
                                    locked ||
                                    !room.shop.open ||
                                    (n === -1 ? !draft[i] : draft[i] >= max[i])
                                  }
                                  aria-label={(n === -1 ? 'Remove ' : 'Add ') + g.name}
                                  onClick={() => {
                                    edit(draft.map((v, j) => (i === j ? v + n : v)))
                                  }}
                                >
                                  {n === -1 ? <Minus /> : <Plus />}
                                </button>
                              ))}
                              <b>{draft[i]}</b>
                            </div>
                          </article>
                        ),
                      )}
                    </div>
                  </div>
                  {dirty && !bagVisible && (
                    <button
                      className="btn jump-bag"
                      onClick={() => bag.current?.scrollIntoView({ block: 'center' })}
                    >
                      Review bag · {money(bill(draft))} <ShoppingBasket />
                    </button>
                  )}
                  <aside ref={bag} className="panel">
                    <h3>
                      <ShoppingBasket /> Your bag
                    </h3>
                    {!quantity && (
                      <p>
                        {locked
                          ? 'Ordering has closed.'
                          : 'Add a message or choose a product to see your bill.'}
                      </p>
                    )}
                    {draft.some((n, i) => n > max[i]) && (
                      <p role="alert">
                        Stock changed. Reduce the quantities above the available limit.
                      </p>
                    )}
                    {draft.map(
                      (n, i) =>
                        n > 0 && (
                          <div className="line" key={i}>
                            {n} × {goods[i].name}
                            <b>{money(rates[i] * n)}</b>
                          </div>
                        ),
                    )}
                    <div className="line">
                      You save
                      <b>
                        <Amount value={savings(draft)} />
                      </b>
                    </div>
                    <div className="line">
                      Your total
                      <b>
                        <Amount value={bill(draft)} />
                      </b>
                    </div>
                    <button
                      className="btn"
                      disabled={
                        !dirty ||
                        locked ||
                        busy ||
                        !room.shop.open ||
                        draft.some((n, i) => n > max[i])
                      }
                      onClick={async () => {
                        pending(true)
                        if (
                          await send({
                            action: 'order',
                            packs: draft,
                            revision: room.shop.revision,
                          })
                        ) {
                          change(2)
                        }
                        pending(false)
                      }}
                    >
                      {locked
                        ? 'Round closed'
                        : dirty
                          ? quantity
                            ? 'Confirm order'
                            : 'Remove order'
                          : quantity
                            ? 'Order confirmed'
                            : 'Add groceries'}
                      {dirty ? <ArrowRight /> : quantity ? <Check /> : null}
                    </button>
                    <small>
                      {dirty
                        ? 'Draft changes stay here until confirmed.'
                        : packed
                          ? 'Collection point · ' + room.round.pickup
                          : 'Sample prices only. No payment is taken.'}
                    </small>
                  </aside>
                </div>
              </>
            )}
          </>
        ) : (
          <Merchant room={room} send={send} />
        )}
        <p className="local-note">
          {room.access
            ? 'Payments use Cashfree sandbox. No real money is taken.'
            : 'Shared demo · Switch roles to explore confirmed orders. No payment is taken.'}
        </p>
      </main>
    </div>
  )
}
