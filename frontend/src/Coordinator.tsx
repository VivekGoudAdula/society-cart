import { catalogue, type Product } from './catalog'
import { useState, useEffect, useRef } from 'react'
import {
  CalendarClock,
  MapPin,
  Pencil,
  Plus,
  Download,
  Printer,
  Check,
  Lock,
  ArrowRight,
  PackageCheck,
  TrendingDown,
} from 'lucide-react'
import { Art, Amount, Dialog } from './Shared'
import { compile, when } from './buying'
import { money, sum } from './round'
import type { Room, RequestData } from './community'
import './coordinator.css'

const localDate = (ms: number) =>
  new Date(ms - new Date(ms).getTimezoneOffset() * 60000).toISOString().slice(0, 16)
type Props = { room: Room; send: (body: RequestData) => Promise<boolean> }
const actions = {
  newRound: 'Start a new round',
  editRound: 'Edit round',
  closeRound: 'Close & compile',
  reopen: 'Reopen round',
  finish: 'Complete round',
}
type Action = keyof typeof actions
function Countdown({ until }: { until: number }) {
  const [now, set] = useState(Date.now)
  useEffect(() => {
    const timer = setInterval(() => set(Date.now()), 1000)
    return () => clearInterval(timer)
  }, [])
  const diff = Math.max(0, Math.ceil((until - now) / 1000))
  return (
    <>
      {Math.floor(diff / 3600)}h {Math.floor(diff / 60) % 60}m {diff % 60}s left
    </>
  )
}
function Demand({
  goods,
  i,
  n,
  rate,
  open,
}: {
  goods: Product[]
  i: number
  n: number
  rate: number
  open: boolean
}) {
  const { size, price, levels } = catalogue(goods)
  const tiers = levels(i)
  const g = goods[i],
    next = tiers.slice(1).find((t) => t > n)
  return (
    <details className="tier">
      <summary>
        <div className="food">
          <Art product i={i} />
          <div>
            {g.name}
            <small>{size(i)} per pack</small>
          </div>
        </div>
        <div className="gauge">
          <div>
            <b>{n} packs</b>
            <small>{size(i, n)} total</small>
          </div>
          <div className="meter">
            <span style={{ width: Math.min((n / tiers[tiers.length - 1]) * 100, 100) + '%' }} />
          </div>
          <small>
            {!open
              ? 'Final price'
              : next
                ? next - n + ' more for ' + money(price(i, next))
                : 'Best price unlocked'}
          </small>
        </div>
        <div className="unlock">
          <b>
            <Amount value={rate} />
          </b>{' '}
          {rate < g.retail && <s>{money(g.retail)}</s>}
          <small>
            {rate < g.retail ? (
              <>
                <TrendingDown size={15} />
                {money((g.retail - rate) * n)} saved
              </>
            ) : (
              'Retail rate'
            )}
          </small>
        </div>
        <Plus size={18} />
      </summary>
      <div className="breaks">
        {tiers.map((t) => (
          <div key={t} className={n >= t ? 'reached' : ''}>
            {n >= t ? <Check size={15} /> : <Lock size={14} />}
            {t}+ packs<b>{money(price(i, t))}</b>
          </div>
        ))}
      </div>
    </details>
  )
}
export default function Coordinator({ room, send }: Props) {
  const [archive, pick] = useState(0)
  const [page, tab] = useState(0)
  const [query, search] = useState('')
  const [action, ask] = useState<Action>()
  const [busy, wait] = useState(false)
  const [error, fail] = useState(false)
  const round = room.history.find((r) => r.id === archive) ?? room.round
  const { goods, categories, size } = catalogue(round.catalog ?? room.shop.products)
  const { status, title, pickup, id, deadline, collected } = round
  const open = status === 'Open',
    done = status === 'Completed'
  const { counts, flats, bill, saved, rates, products } = compile(
    round.orders ?? room.members,
    round.rates,
    goods,
  )
  const last = useRef({ id, rates })
  const [unlock, setUnlock] = useState('')
  useEffect(() => {
    const previous = last.current
    last.current = { id, rates }
    if (!open || id !== previous.id) {
      setUnlock('')
      return
    }
    const dropped = rates.flatMap((rate, i) =>
      rate < previous.rates[i]
        ? [goods[i].name + ' ' + money(previous.rates[i]) + ' → ' + money(rate)]
        : [],
    )
    if (dropped.length) setUnlock('New bulk price · ' + dropped.join(' · '))
    else if (rates.some((rate, i) => rate !== previous.rates[i])) setUnlock('')
  }, [id, open, room.version])
  useEffect(() => {
    if (!unlock) return
    const timer = setTimeout(() => setUnlock(''), 7000)
    return () => clearTimeout(timer)
  }, [unlock])
  const filter = flats.filter((f) => f.flat.toLowerCase().includes(query.trim().toLowerCase()))
  const rows =
    page === 2
      ? [
          [
            'Flat',
            ...goods.map((g, i) => g.name + ' (' + size(i) + ' packs)'),
            'Bill INR',
            'Savings INR',
            'Collected',
          ],
          ...filter.map((f) => [
            f.flat,
            ...f.packs,
            bill(f.packs),
            saved(f.packs),
            collected.includes(f.flat) ? 'Yes' : 'No',
          ]),
        ]
      : [
          [
            'Category',
            'Item',
            'Pack size',
            'Packs',
            'Quantity',
            'Rate INR',
            'Total INR',
            'Savings INR',
          ],
          ...products.map((i) => [
            categories[i],
            goods[i].name,
            size(i),
            counts[i],
            size(i, counts[i]),
            rates[i],
            rates[i] * counts[i],
            (goods[i].retail - rates[i]) * counts[i],
          ]),
        ]
  const csv =
    'data:text/csv;charset=utf-8,' +
    encodeURIComponent(
      rows
        .map((row) => row.map((c) => '"' + String(c).replaceAll('"', '""') + '"').join(','))
        .join('\r\n'),
    )
  const fields = action === 'newRound' || action === 'editRound' || action === 'reopen'
  function dialog(a: Action) {
    fail(false)
    ask(a)
  }
  async function update(body: RequestData) {
    wait(true)
    const success = await send(body)
    wait(false)
    fail(!success)
    if (success && body.action !== 'collect') {
      ask(undefined)
      search('')
      tab(body.action === 'closeRound' ? 1 : 0)
    }
  }
  const canStart = done || !flats.length
  return (
    <div className="coord">
      {unlock && (
        <div className="price-alert" role="status">
          <TrendingDown size={19} />
          {unlock}
        </div>
      )}
      <section className="round-banner">
        <div>
          <span className="round-state">{status}</span>{' '}
          <span>Round {String(id).padStart(2, '0')}</span>
          <h2>{title}</h2>
          <div className="round-info">
            <span>
              <CalendarClock size={17} />
              {open ? 'Closes ' : 'Closed '}
              {when(open ? deadline : (round.closedAt ?? deadline))}
            </span>
            <span>
              <MapPin size={17} />
              {pickup}
            </span>
          </div>
        </div>
        <div className="round-actions">
          {open && (
            <strong>
              <Countdown until={deadline} />
            </strong>
          )}
          {!archive && (
            <div>
              {open && (
                <button className="outline-btn" onClick={() => dialog('editRound')}>
                  <Pencil size={15} />
                  Edit
                </button>
              )}
              {status === 'Closed' &&
                (Object.values(round.payments ?? {}).some((s) => s !== 'Expired') ? (
                  <span>Prices locked by checkout</span>
                ) : (
                  <button className="outline-btn" onClick={() => dialog('reopen')}>
                    Reopen
                  </button>
                ))}
              {open && flats.length > 0 && (
                <button className="btn" onClick={() => dialog('closeRound')}>
                  Close & compile <ArrowRight />
                </button>
              )}
              {status === 'Packed' && (
                <button
                  className="btn"
                  disabled={collected.length !== flats.length}
                  onClick={() => dialog('finish')}
                >
                  Complete round
                </button>
              )}
              {!room.next && (
                <button className="btn" onClick={() => dialog('newRound')}>
                  <Plus /> New round
                </button>
              )}
            </div>
          )}
        </div>
      </section>
      <div className="round-tools">
        <select
          aria-label="Round history"
          value={archive}
          onChange={(e) => {
            pick(+e.target.value)
            tab(0)
            search('')
          }}
        >
          <option value={0}>Current round · #{room.round.id}</option>
          {room.history.map((r) => (
            <option key={r.id} value={r.id}>
              #{r.id} · {r.title}
            </option>
          ))}
        </select>
        <small>
          {archive
            ? 'Archived round'
            : open
              ? 'Only confirmed orders count. Select a product to see its price tiers.'
              : status === 'Closed'
                ? 'Prices locked. The kirana can mark the order packed in Merchant Studio.'
                : done
                  ? 'All orders collected. Start your next round anytime.'
                  : collected.length +
                    ' of ' +
                    flats.length +
                    ' collected · Update pickups under By flat.'}
        </small>
      </div>
      {!archive && room.next && (
        <div className="plan">
          <span>
            Next · {room.next.title} · {when(room.next.deadline)}
          </span>
          <button onClick={() => dialog('newRound')}>
            {canStart ? 'Start round' : 'Edit draft'}
          </button>
          <button onClick={() => update({ action: 'discardPlan' })}>Discard draft</button>
        </div>
      )}
      <div className="metrics">
        {[
          ['Participating flats', flats.length],
          ['Packs ordered', sum(counts)],
          ['Group bill', <Amount value={bill(counts)} />],
          ['Society savings', <Amount value={saved(counts)} />],
        ].map(([label, value], i) => (
          <div key={i} className="panel">
            <small>{label}</small>
            <h2>{value}</h2>
          </div>
        ))}
      </div>
      <section className="panel compiled">
        <div className="round-tools">
          <div className="views">
            {[open ? 'Live demand' : 'Demand', 'By category', 'By flat'].map((label, i) => (
              <button key={i} aria-pressed={page === i} onClick={() => tab(i)}>
                {label}
              </button>
            ))}
          </div>
          <div className="downloads">
            {page === 2 && (
              <input
                type="search"
                value={query}
                onChange={(e) => search(e.target.value)}
                placeholder="Find flat"
                aria-label="Find flat"
              />
            )}
            <a download={'round-' + id + (page === 2 ? '-flats' : '-products') + '.csv'} href={csv}>
              <Download size={16} />
              Export CSV
            </a>
            {page !== 0 && (
              <button onClick={() => window.print()}>
                <Printer size={17} />
                Print
              </button>
            )}
          </div>
        </div>
        {page === 0 ? (
          goods.map(
            (g, i) =>
              g.active && (
                <Demand goods={goods} key={i} i={i} n={counts[i]} rate={rates[i]} open={open} />
              ),
          )
        ) : page === 1 ? (
          <>
            {products.length === 0 && <p>Waiting for the first confirmed order.</p>}
            {[...new Set(products.map((i) => categories[i]))].map((c) => (
              <div className="category" key={c}>
                <h3>{c}</h3>
                {products
                  .filter((i) => categories[i] === c)
                  .map((i) => (
                    <div className="manifest" key={i}>
                      <div className="food">
                        <Art product i={i} />
                        {goods[i].name}
                      </div>
                      <span>
                        {counts[i]} × {size(i)}
                        <small>{size(i, counts[i])} total</small>
                      </span>
                      <strong>
                        {money(counts[i] * rates[i])}
                        <small>{money(rates[i])} each</small>
                      </strong>
                    </div>
                  ))}
              </div>
            ))}
          </>
        ) : (
          <>
            {!filter.length && <p>No matching orders.</p>}
            {filter.map((f) => (
              <div className="packing-row" key={f.flat}>
                <b>{f.flat}</b>
                <div>
                  {f.packs.map((n, i) =>
                    n ? (
                      <span key={i}>
                        {n} × {goods[i].name} ({size(i)})
                      </span>
                    ) : null,
                  )}
                </div>
                <strong>
                  {money(bill(f.packs))}
                  <small>{money(saved(f.packs))} saved</small>
                </strong>
                {(status === 'Packed' || done) && (
                  <button
                    disabled={busy || done || !!archive}
                    aria-label={'Collected ' + f.flat}
                    aria-pressed={collected.includes(f.flat)}
                    onClick={() =>
                      update({ action: 'collect', flat: f.flat, done: !collected.includes(f.flat) })
                    }
                  >
                    <PackageCheck size={16} />
                    {collected.includes(f.flat) ? 'Collected' : 'Mark collected'}
                  </button>
                )}
              </div>
            ))}
          </>
        )}
      </section>
      {action && (
        <Dialog
          title={action === 'newRound' && !canStart ? 'Plan next round' : actions[action]}
          close={() => {
            if (!busy) ask(undefined)
          }}
        >
          <form
            className="round-form"
            onSubmit={(e) => {
              e.preventDefault()
              const data = Object.fromEntries(new FormData(e.currentTarget))
              update({
                action: action === 'newRound' && !canStart ? 'plan' : action,
                ...data,
                deadline: new Date(String(data.deadline)).getTime(),
              })
            }}
          >
            {fields ? (
              <>
                <p>
                  {action === 'newRound'
                    ? !canStart
                      ? 'Save a draft now and start it once all current orders are collected.'
                      : 'Archive this round and start with empty bags. Members and chat stay in this society.'
                    : action === 'reopen'
                      ? 'Unlock prices and let residents change their orders again.'
                      : 'Orders close automatically at the cutoff.'}
                </p>
                <label>
                  Round name
                  <input
                    name="title"
                    required
                    maxLength={64}
                    defaultValue={action === 'newRound' ? (room.next?.title ?? '') : title}
                    placeholder="Weekend groceries"
                  />
                </label>
                <label>
                  Order cutoff · local time
                  <input
                    name="deadline"
                    type="datetime-local"
                    required
                    defaultValue={localDate(
                      action === 'editRound'
                        ? deadline
                        : action === 'newRound' && room.next
                          ? room.next.deadline
                          : Date.now() + 86400000,
                    )}
                  />
                </label>
                <label>
                  Collection point
                  <input
                    name="pickup"
                    required
                    maxLength={80}
                    defaultValue={action === 'newRound' && room.next ? room.next.pickup : pickup}
                  />
                </label>
              </>
            ) : (
              <p>
                {action === 'finish'
                  ? 'All bags have been collected. Completing the round locks the collection record.'
                  : 'Lock ' +
                    flats.length +
                    ' orders at ' +
                    money(bill(counts)) +
                    ' and generate category and flat-wise lists. Residents cannot edit until you reopen.'}
              </p>
            )}
            {error && <p role="alert">Check the cutoff and current round status, then retry.</p>}
            <button disabled={busy} className="btn">
              {action === 'editRound'
                ? 'Save changes'
                : action === 'newRound' && !canStart
                  ? 'Save draft'
                  : actions[action]}
            </button>
          </form>
        </Dialog>
      )}
    </div>
  )
}
