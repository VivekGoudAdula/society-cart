import Payment from './Payment'
import { compile } from './buying'
import { useEffect, useRef, useState } from 'react'
import { Check, Copy, Send, Printer, ShoppingBasket, UsersRound } from 'lucide-react'
import { Art, Dialog } from './Shared'
import type { Room, RequestData } from './community'
import { money, parseMessage, sum } from './round'
import { combine, type Extraction } from './grocery'
import Assistant from './Assistant'
import './assistant.css'

type Props = {
  room: Room
  send: (body: RequestData) => Promise<boolean>
  add: (text: string) => void
}
const groceryHint = /\d|[०-९౦-౯]|rice|milk|oil|atta|doodh|dal|tomato|sugar|wheat|basmati|chawal|pappu|paalu|biyyam|चावल|दूध|आटा|दाल|టమాటాలు|పాలు|బియ్యం|పిండి/i
export function Chat({ room, send, add }: Props) {
  const [text, type] = useState(''),
    [busy, set] = useState(false),
    [reply, setReply] = useState(''),
    [lastAdded, setLastAdded] = useState<number[] | null>(null),
    [pending, setPending] = useState<{ text: string; result: Extraction } | null>(null)
  const log = useRef<HTMLDivElement>(null)
  const open = room.round.status === 'Open'
  const limits = room.shop.products.map((p, i) =>
    Math.max(
      0,
      p.stock -
        (room.otherReserved?.[i] || 0) -
        room.members.reduce((n, m) => n + (m.packs[i] || 0), 0),
    ),
  )
  useEffect(() => {
    const el = log.current!
    el.scrollTop = el.scrollHeight
    localStorage.setItem('read:' + room.token, String(room.messages.length))
  }, [room.messages.length])
  async function addCounts(counts: number[]) {
    const mine = room.members.find((m) => m.flat === room.flat)
    if (!mine) return false
    const ok = await send({
      action: 'order',
      packs: mine.packs.map((n, i) => n + (counts[i] || 0)),
      revision: room.shop.revision,
    })
    if (ok) {
      const summary = counts
        .map((count, index) => (count ? count + ' × ' + room.shop.products[index]?.name : ''))
        .filter(Boolean)
        .join(', ')
      setLastAdded(counts)
      setReply('Added to your order: ' + summary)
    }
    return ok
  }
  async function processGroceries(message: string) {
    if (!open || (!parseMessage(message) && !groceryHint.test(message))) return
    setReply('Matching "' + message + '" with ' + room.store + '…')
    setLastAdded(null)
    try {
      const response = await fetch('/api/room', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'extract', code: room.code, token: room.token, text: message }),
        signal: AbortSignal.timeout(19000),
      })
      const data: Extraction & { error?: string } = await response.json()
      if (!response.ok) {
        setReply(data.error || 'Could not match items automatically.')
        return
      }
      if (!data.items?.length) {
        setReply('')
        return
      }
      const counts = combine(data.items, room.shop.products)
      if (counts && counts.some((n) => n > 0) && counts.every((n, i) => n <= limits[i])) {
        setPending(null)
        await addCounts(counts)
        return
      }
      if (data.items.some((item) => item.product >= 0)) {
        setReply('Choose the exact item or pack count below to add it to your order.')
        setPending({ text: message, result: data })
        return
      }
      setReply('')
    } catch {
      setReply('')
    }
  }
  return (
    <section className="conversation panel">
      <div className="line">
        <span className="icon-box">
          <UsersRound />
        </span>
        <div>
          <h3>Society chat</h3>
          <small>
            {room.memberCount} neighbours · {room.name} · Type a grocery list to add automatically
          </small>
        </div>
      </div>
      <div className="log" ref={log} role="log" aria-label="Group messages" tabIndex={0}>
        {!room.messages.length && (
          <p>Start the conversation, or type groceries like “2 kg atta, 1 L milk” to add directly to your order.</p>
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
                (parseMessage(m.text) || groceryHint.test(m.text)) && (
                  <button onClick={() => processGroceries(m.text)}>
                    <ShoppingBasket size={16} /> Add to my order
                  </button>
                )}
            </div>
          </div>
        ))}
      </div>
      {reply && (
        <div className="ai-chat-reply" role="status">
          <span><b>Society Cart</b> · {reply}</span>
          {lastAdded && (
            <div className="reply-actions">
              <button type="button" onClick={() => add('')}>View orders</button>
              <button
                type="button"
                onClick={async () => {
                  const mine = room.members.find((m) => m.flat === room.flat)
                  if (!mine) return
                  const ok = await send({
                    action: 'order',
                    packs: mine.packs.map((n, i) => Math.max(0, n - (lastAdded[i] || 0))),
                    revision: room.shop.revision,
                  })
                  if (ok) {
                    setLastAdded(null)
                    setReply('Removed those items from your order.')
                  }
                }}
              >
                Undo
              </button>
            </div>
          )}
        </div>
      )}
      {pending && open && (
        <div className="inline-assistant">
          <Assistant
            key={pending.text + pending.result.items.length}
            room={room}
            initial={pending.text}
            initialResult={pending.result}
            limits={limits}
            onDismiss={() => setPending(null)}
            apply={async (counts) => {
              await addCounts(counts)
            }}
          />
        </div>
      )}
      <form
        onSubmit={async (e) => {
          e.preventDefault()
          const message = text.trim()
          if (!message || busy) return
          set(true)
          if (await send({ action: 'chat', text: message })) {
            type('')
            await processGroceries(message)
          }
          set(false)
        }}
      >
        <div className="composer">
          <input
            aria-label="Group message"
            placeholder="Message neighbours or order groceries (e.g. 2 kg atta, 1 L milk)…"
            maxLength={600}
            value={text}
            disabled={busy}
            onChange={(e) => type(e.target.value)}
          />
          <button disabled={!text.trim() || busy} aria-label="Send to group" className="circle">
            <Send />
          </button>
        </div>
        <small>Everyone in this society can read messages. Matched grocery items are added to your order automatically.</small>
      </form>
    </section>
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
