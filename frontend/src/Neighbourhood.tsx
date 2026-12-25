import Payment from './Payment'
import { compile } from './buying'
import { useEffect, useRef, useState } from 'react'
import { Check, Copy, Send, Printer, ShoppingBasket, UsersRound } from 'lucide-react'
import { Art, Dialog } from './Shared'
import type { Room, RequestData } from './community'
import { money, parseMessage, sum } from './round'
import Assistant from './Assistant'
import './assistant.css'

type Props = {
  room: Room
  send: (body: RequestData) => Promise<boolean>
  add: (text: string) => void
}
export function Chat({ room, send, add }: Props) {
  const [text, type] = useState(''),
    [busy, set] = useState(false),
    [reply, setReply] = useState(''),
    [prefill, setPrefill] = useState('')
  const log = useRef<HTMLDivElement>(null)
  const open = room.round.status === 'Open'
  useEffect(() => {
    const el = log.current!
    el.scrollTop = el.scrollHeight
    localStorage.setItem('read:' + room.token, String(room.messages.length))
  }, [room.messages.length])
  return (
    <div className={'chat-hub' + (open ? ' has-assistant' : '')}>
      <section className="conversation panel">
        <div className="line">
          <span className="icon-box">
            <UsersRound />
          </span>
          <div>
            <h3>Society chat</h3>
            <small>
              {room.memberCount} neighbours · {room.name}
            </small>
          </div>
        </div>
        <div className="log" ref={log} role="log" aria-label="Group messages" tabIndex={0}>
          {!room.messages.length && (
            <p>Start the conversation. Invite neighbours to share their grocery lists.</p>
          )}
          {room.messages.map((m, i) => (
            <div key={i} className={'post ' + (m.flat === room.flat ? 'mine' : '')}>
              <span className="initial">{m.name[0]}</span>
              <div>
                <b>
                  {m.flat === room.flat ? 'You' : m.name} · {m.flat}
                </b>{' '}
                <small>
                  {new Date(m.time).toLocaleString('en-IN', {
                    day: 'numeric',
                    month: 'short',
                    hour: 'numeric',
                    minute: '2-digit',
                  })}
                </small>
                <p>{m.text}</p>
                {open &&
                  (parseMessage(m.text) ||
                    /\d|[०-९౦-౯]|rice|milk|oil|atta|doodh|dal|चावल|दूध|పాలు|బియ్యం/i.test(m.text) ||
                    m.flat === room.flat) && (
                    <button onClick={() => { setPrefill(m.text); if (!open) add(m.text) }}>
                      <ShoppingBasket size={16} /> Match in assistant
                    </button>
                  )}
              </div>
            </div>
          ))}
        </div>
        {reply && <p className="ai-chat-reply" role="status"><b>Society Cart</b> · {reply}</p>}
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            if (!text.trim() || busy) return
            set(true)
            const grocery = parseMessage(text)
            if (await send({ action: 'chat', text })) {
              if (grocery) {
                const items = grocery
                  .map((count, index) => count ? count + ' × ' + room.shop.products[index]?.name : '')
                  .filter(Boolean)
                setReply('Society Cart understood: ' + items.join(', ') + '. Review it in Orders before the cut-off.')
              } else {
                setReply('Society Cart: I saved your message. Add a quantity and item name for an order summary.')
              }
              type('')
            }
            set(false)
          }}
        >
          <div className="composer">
            <input
              aria-label="Group message"
              placeholder="Message your neighbours…"
              maxLength={600}
              value={text}
              disabled={busy}
              onChange={(e) => type(e.target.value)}
            />
            <button disabled={!text.trim() || busy} aria-label="Send to group" className="circle">
              <Send />
            </button>
          </div>
          <small>Everyone in this society can read your messages. Use Grocery assistant for private lists.</small>
        </form>
      </section>
      {open && (
        <Assistant
          key={prefill}
          room={room}
          initial={prefill}
          limits={room.shop.products.map((p, i) =>
            Math.max(
              0,
              p.stock -
                (room.otherReserved?.[i] || 0) -
                room.members.reduce((n, m) => n + (m.packs[i] || 0), 0),
            ),
          )}
          apply={async (items) => {
            const mine = room.members.find((m) => m.flat === room.flat)
            if (
              mine &&
              (await send({
                action: 'order',
                packs: mine.packs.map((n, i) => n + items[i]),
                revision: room.shop.revision,
              }))
            )
              setReply('Your grocery list was added to your order.')
          }}
        />
      )}
    </div>
  )
}
export function Invite({ room, close }: { room: Room; close: () => void }) {
  const [copied, set] = useState('')
  const link = location.origin + location.pathname + '#join/' + room.code
  return (
    <Dialog title="Invite neighbours" close={close}>
      <p>Share this code only with residents of {room.name}.</p>
      <h3>{room.code}</h3>
      <input className="invite-url" value={link} readOnly onFocus={(e) => e.target.select()} />
      <button
        className="btn"
        onClick={async () => {
          try {
            await navigator.clipboard.writeText(link)
            set('Link copied')
          } catch {
            set('Select the link above to copy')
          }
        }}
      >
        <Copy />
        {copied || 'Copy invite link'}
      </button>
    </Dialog>
  )
}
export function Receipt({ room, shop }: { room: Room; shop: () => void }) {
  const cart = room.members.find((m) => m.flat === room.flat)!.packs
  const goods = room.round.catalog ?? room.shop.products
  const { bill, saved: savings, rates } = compile(room.members, room.round.rates, goods)
  return (
    <section className="receipt panel">
      <small className="kicker">
        {room.store} · Flat {room.flat}
      </small>
      {!sum(cart) ? (
        <>
          <h2>No order yet</h2>
          {room.round.status === 'Open' && (
            <button className="btn" onClick={shop}>
              Shop groceries
            </button>
          )}
        </>
      ) : (
        <>
          <h2>
            {room.round.collected.includes(room.flat)
              ? 'Collected'
              : room.packed
                ? 'Ready for collection'
                : 'Order confirmed'}
          </h2>
          <p>
            <Check size={18} />{' '}
            {room.packed
              ? room.round.collected.includes(room.flat)
                ? 'Collection confirmed.'
                : 'Collect your bag at ' + room.round.pickup + '.'
              : room.round.status === 'Closed'
                ? 'Prices are locked. Waiting for packing.'
                : 'Waiting for the kirana to pack your order. Prices update with group demand.'}
          </p>
          {cart.map(
            (n, i) =>
              n > 0 && (
                <div className="line" key={i}>
                  <Art product i={i} />
                  <div>
                    {goods[i].name}
                    <small>
                      {n} × {money(rates[i])}
                    </small>
                  </div>
                  <b>{money(n * rates[i])}</b>
                </div>
              ),
          )}
          <div className="line">
            Retail price<b>{money(bill(cart) + savings(cart))}</b>
          </div>
          <div className="line">
            Your savings<b>{money(savings(cart))}</b>
          </div>
          <div className="line">
            {room.access ? 'Order total' : 'Total · Demo bill'}
            <b>{money(bill(cart))}</b>
          </div>
          {room.rehearsal ? (
            <small>Practice bill · Payments disabled</small>
          ) : (
            <Payment room={room} amount={bill(cart)} />
          )}
          <button className="btn secondary" onClick={() => window.print()}>
            <Printer /> Print bill
          </button>{' '}
          {room.round.status === 'Open' && (
            <button className="btn" onClick={shop}>
              Edit order
            </button>
          )}
        </>
      )}
    </section>
  )
}
