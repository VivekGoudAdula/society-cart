import Payment from './Payment'
import { compile, extraBill, tierProgress } from './buying'
import { formatDualPrice, formatQty } from './catalog'
import { useEffect, useRef, useState } from 'react'
import { Check, Copy, Send, Printer, ShoppingBasket, UsersRound } from 'lucide-react'
import { Art, Dialog } from './Shared'
import type { Room, RequestData } from './community'
import { money, parseMessage, sum } from './round'
import { type Extraction, type Match } from './grocery'
import Assistant from './Assistant'
import './assistant.css'

type Props = {
  room: Room
  send: (body: RequestData) => Promise<boolean>
  add: (text: string) => void
}
const groceryHint = /\d|[०-९౦-౯]|rice|milk|oil|atta|doodh|dal|tomato|sugar|cheeni|chini|salt|namak|butter|makkhan|paneer|ghee|tea|chai|coffee|poha|sooji|suji|besan|haldi|jeera|onion|potato|egg|bread|wheat|basmati|chawal|pappu|paalu|biyyam|चावल|दूध|आटा|दाल|चीनी|नमक|టమాటాలు|పాలు|బియ్యం|పిండి/i
export function Chat({ room, send, add }: Props) {
  const storageKey = 'handled:' + room.token + ':' + room.round.id
  const [text, type] = useState(''),
    [busy, set] = useState(false),
    [reply, setReply] = useState(''),
    [lastAdded, setLastAdded] = useState<number[] | null>(null),
    [pending, setPending] = useState<{ text: string; result: Extraction } | null>(null),
    [handled, setHandled] = useState<string[]>(() =>
      JSON.parse(localStorage.getItem(storageKey) || '[]'),
    )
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
  function markHandled(msgKey: string) {
    setHandled((prev) => {
      if (prev.includes(msgKey)) return prev
      const next = [...prev, msgKey]
      localStorage.setItem(storageKey, JSON.stringify(next))
      return next
    })
  }
  async function applyBoth(counts: number[], unlisted: Match[] = []) {
    const parts: string[] = []
    const mine = room.members.find((m) => m.flat === room.flat)
    if (mine && sum(counts) > 0) {
      const prevCompiled = compile(room.members, room.round.rates, room.shop.products)
      const nextPacks = mine.packs.map((n, i) => Number((n + (counts[i] || 0)).toFixed(3)))
      const nextMembers = room.members.map((m) => (m === mine ? { ...m, packs: nextPacks } : m))
      const nextCompiled = compile(nextMembers, undefined, room.shop.products)
      const ok = await send({
        action: 'order',
        packs: nextPacks,
        revision: room.shop.revision,
      })
      if (ok) {
        const unlocked = counts
          .map((count, i) =>
            count > 0 && nextCompiled.baseRates[i] < prevCompiled.baseRates[i]
              ? `Society unlocked ${formatDualPrice(nextCompiled.baseRates[i], room.shop.products[i], money)} on ${room.shop.products[i].name}!`
              : '',
          )
          .filter(Boolean)
        const summary = counts
          .map((count, index) => {
            if (!count) return ''
            const g = room.shop.products[index]
            const prog = tierProgress(g, nextCompiled.baseCounts[index] || 0)
            const hint = prog.nextTier
              ? ` (${formatDualPrice(prog.currentRate, g, money)} · Society has ${formatQty(prog.totalBaseQty, prog.baseUnit)}. ${formatQty(prog.remaining, prog.baseUnit)} more unlocks ${money(prog.nextTier.rate)}/${prog.baseUnit})`
              : ` (${formatDualPrice(prog.currentRate, g, money)})`
            return count + ' × ' + g.name + hint
          })
          .filter(Boolean)
          .join(', ')
        setLastAdded(counts)
        parts.push((unlocked.length ? unlocked.join(' ') + ' · ' : '') + 'Added to your order: ' + summary)
      }
    }
    if (unlisted.length > 0) {
      const items = unlisted.map((u) => ({
        originalText: u.source,
        itemName: u.itemName || u.source,
        normalizedName: u.normalizedName || u.source.toLowerCase(),
        quantity: u.quantity || 1,
        unit: u.unit || 'pc',
        requestedQuantity: u.requestedQuantity || 1,
        requestedUnit: u.requestedUnit || 'pc',
      }))
      const ok = await send({ action: 'addUnlisted', items })
      if (ok) {
        parts.push(
          'Waiting for store: ' +
            items.map((it) => `${it.requestedQuantity} ${it.requestedUnit} ${it.itemName}`).join(', '),
        )
      }
    }
    if (parts.length) setReply(parts.join(' · '))
  }
  async function processGroceries(message: string, msgKey?: string) {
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
      const matchedItems = data.items.filter(
        (m) =>
          m.product >= 0 &&
          (!m.issue || (m.issue === 'size' && Boolean(m.quantity && m.quantity > 0 && room.shop.products[m.product]?.pack === 1))) &&
          m.stockState !== 'low_or_out_of_stock',
      )
      const unlistedItems = data.items.filter(
        (m) => m.product < 0 && m.issue === 'unknown' && Boolean(m.itemName && m.itemName.trim().length >= 2),
      )
      const needsAttention = data.items.filter(
        (m) =>
          ((m.issue && !(m.product < 0 && m.issue === 'unknown')) &&
            !(m.issue === 'size' && m.product >= 0 && Boolean(m.quantity && m.quantity > 0 && room.shop.products[m.product]?.pack === 1))) ||
          m.stockState === 'low_or_out_of_stock',
      )
      const counts = room.shop.products.map(() => 0)
      for (const m of matchedItems) {
        const qty = m.packs > 0 ? m.packs : (m.quantity || 0)
        if (qty > 0) counts[m.product] = Number((counts[m.product] + qty).toFixed(3))
      }
      const withinStock = counts.every((n, i) => Math.round(n * 1000) <= Math.round(limits[i] * 1000))
      if (!needsAttention.length && withinStock && (sum(counts) > 0 || unlistedItems.length > 0)) {
        setPending(null)
        await applyBoth(counts, unlistedItems)
        if (msgKey) markHandled(msgKey)
        return
      }
      if (needsAttention.length > 0 || unlistedItems.length > 0) {
        setReply('Confirm or choose options below to add to your order.')
        setPending({ text: message, result: data })
        if (msgKey) markHandled(msgKey)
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
          <p>Start the conversation, or type groceries like “2 kg atta, 3 kg sugar” to add directly to your order.</p>
        )}
        {room.messages.map((m, i) => {
          const msgKey = m.flat + ':' + m.text
          const isHandled = handled.includes(msgKey) || (m.flat === room.flat && (room.round.requests ?? []).some((r) => r.originalText === m.text))
          const isGrocery = open && (parseMessage(m.text) || groceryHint.test(m.text))
          return (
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
                {isGrocery &&
                  (isHandled ? (
                    <span className="added-pill"><Check size={14} /> Added</span>
                  ) : (
                    <button onClick={() => processGroceries(m.text, msgKey)}>
                      <ShoppingBasket size={16} /> Add to my order
                    </button>
                  ))}
              </div>
            </div>
          )
        })}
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
            apply={async (counts, unlisted = []) => {
              await applyBoth(counts, unlisted)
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
          const msgKey = room.flat + ':' + message
          if (await send({ action: 'chat', text: message })) {
            type('')
            markHandled(msgKey)
            await processGroceries(message, msgKey)
          }
          set(false)
        }}
      >
        <div className="composer">
          <input
            aria-label="Group message"
            placeholder="Message neighbours or order groceries (e.g. 2 kg atta, 3 kg sugar)…"
            maxLength={600}
            value={text}
            disabled={busy}
            onChange={(e) => type(e.target.value)}
          />
          <button disabled={!text.trim() || busy} aria-label="Send to group" className="circle">
            <Send />
          </button>
        </div>
        <small>Everyone in this society can read messages. Catalogue items and store requests are added automatically.</small>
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
  const me = room.members.find((m) => m.flat === room.flat)!
  const cart = me.packs
  const goods = room.round.catalog ?? room.shop.products
  const { bill, saved: savings, rates, baseRates } = compile(room.members, room.round.rates, goods)
  const mySavings = savings(cart)
  const requests = (room.round.requests ?? []).filter((r) => r.flat === room.flat)
  const confirmedOneTime = requests.filter((r) => r.status === 'confirmed' && r.productIndex === undefined)
  const waiting = requests.filter((r) => r.status === 'unlisted')
  const declined = requests.filter((r) => r.status === 'declined')
  const extra = extraBill(requests, room.flat)
  const total = bill(cart) + extra
  const paid = room.round.payments?.[room.flat] === 'Paid'
  const dateLabel = new Date(room.round.closedAt ?? Date.now()).toLocaleDateString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  })
  return (
    <section className="receipt panel">
      <div className="receipt-head">
        <div>
          <small className="kicker">
            {room.store} · {room.name}
          </small>
          <h2>
            {room.round.collected.includes(room.flat)
              ? 'Collected'
              : room.packed
                ? 'Ready for collection'
                : total > 0
                  ? 'Order bill'
                  : 'Waiting for store'}
          </h2>
          <p className="receipt-meta">
            {me.name} · Flat {room.flat} · Round #{room.round.id} ({room.round.title}) · {dateLabel}
          </p>
        </div>
        {total > 0 && (
          <span className={'status-tag ' + (paid ? 'confirmed' : 'unlisted')}>
            {paid ? 'Paid' : 'Pay on delivery'}
          </span>
        )}
      </div>
      {!sum(cart) && !confirmedOneTime.length && !waiting.length && !declined.length ? (
        <>
          <p>No items in this round yet.</p>
          {room.round.status === 'Open' && (
            <button className="btn no-print" onClick={shop}>
              Shop groceries
            </button>
          )}
        </>
      ) : (
        <>
          <p className="receipt-status">
            <Check size={17} />{' '}
            {room.packed
              ? room.round.collected.includes(room.flat)
                ? 'Collection confirmed.'
                : 'Collect your bag at ' + room.round.pickup + '.'
              : room.round.status === 'Closed'
                ? 'Prices are locked. Waiting for packing.'
                : 'Prices update automatically as neighbours join.'}
          </p>
          <div className="receipt-table">
            <div className="receipt-row receipt-cols">
              <span>Item</span>
              <span>Qty</span>
              <span>Rate</span>
              <span>Amount</span>
            </div>
            {cart.map(
              (n, i) =>
                n > 0 && (() => {
                  const lineSaved = Math.round(n * (goods[i].retail - rates[i]))
                  return (
                    <div className="receipt-row" key={i}>
                      <span className="receipt-item">
                        <Art product i={i} />
                        <span>
                          {goods[i].name}
                          <small>
                            {formatDualPrice(baseRates[i], goods[i], money)}
                            {lineSaved > 0 && <span className="line-saved"> · Saved {money(lineSaved)}</span>}
                          </small>
                        </span>
                      </span>
                      <span>{n} × {goods[i].pack} {goods[i].unit}</span>
                      <span>{money(rates[i])}/pack</span>
                      <b>{money(Math.round(n * rates[i]))}</b>
                    </div>
                  )
                })(),
            )}
            {confirmedOneTime.map((r) => (
              <div className="receipt-row" key={r.id}>
                <span className="receipt-item">
                  <span>
                    {r.itemName} <span className="status-tag confirmed">Confirmed</span>
                    <small>{r.quantity} {r.unit} (one-time)</small>
                  </span>
                </span>
                <span>{r.quantity} {r.unit}</span>
                <span>{money(r.unitPrice || 0)}</span>
                <b>{money(Math.round(r.quantity * (r.unitPrice || 0)))}</b>
              </div>
            ))}
          </div>
          {!!waiting.length && (
            <div className="waiting-group">
              <h4>Waiting for store (excluded from total)</h4>
              {waiting.map((r) => (
                <div className="line" key={r.id}>
                  <div>
                    {r.itemName} <span className="status-tag unlisted">Unlisted</span>
                    <small>
                      {r.requestedQuantity} {r.requestedUnit} · Waiting for store to confirm
                    </small>
                  </div>
                  <small>Pending</small>
                </div>
              ))}
            </div>
          )}
          {!!declined.length && (
            <div className="waiting-group">
              <h4>Declined / Not available</h4>
              {declined.map((r) => (
                <div className="line" key={r.id}>
                  <div>
                    {r.itemName} <span className="status-tag declined">Declined</span>
                    <small>
                      {r.requestedQuantity} {r.requestedUnit} · {r.decisionNote || 'Not available'}
                    </small>
                  </div>
                  <small>₹0</small>
                </div>
              ))}
            </div>
          )}
          <div className="receipt-totals">
            <div className="line">
              <span>Retail price</span>
              <span>{money(total + mySavings)}</span>
            </div>
            {mySavings > 0 ? (
              <div className="line savings-line">
                <span>Society savings</span>
                <b>−{money(mySavings)}</b>
              </div>
            ) : (
              <div className="line">
                <span>Society savings</span>
                <b>{money(0)}</b>
              </div>
            )}
            <div className="line grand-total">
              <span>{room.access ? 'Order total' : 'Total · Demo bill'}</span>
              <b>{money(total)}</b>
            </div>
          </div>
          <div className="no-print">
            {room.rehearsal ? (
              <small>Practice bill · Payments disabled</small>
            ) : total > 0 ? (
              <Payment room={room} amount={total} />
            ) : null}
            <div className="inline-actions">
              <button className="btn secondary" onClick={() => window.print()}>
                <Printer size={18} /> Print bill
              </button>
              {room.round.status === 'Open' && (
                <button className="btn" onClick={shop}>
                  Edit order
                </button>
              )}
            </div>
          </div>
        </>
      )}
    </section>
  )
}
