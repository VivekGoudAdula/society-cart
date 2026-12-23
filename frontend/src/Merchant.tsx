import { useState } from 'react'
import {
  ArrowUpRight,
  Boxes,
  ChartColumn,
  Check,
  Clock,
  Download,
  PackageCheck,
  Pencil,
  Plus,
  Store,
  Trash2,
} from 'lucide-react'
import { Art, Dialog } from './Shared'
import { compile, when } from './buying'
import { catalogue, type Product } from './catalog'
import { money, sum } from './round'
import type { Room, RequestData } from './community'
import './merchant.css'

type Props = { room: Room; send: (data: RequestData) => Promise<boolean> }
type Editor = {
  kind: 'profile' | 'product' | 'stock' | 'pack' | 'closeRound'
  index: number
  revision: number
}
const blank: Product = {
  name: '',
  unit: 'kg',
  pack: 1,
  category: '',
  stock: 0,
  threshold: 5,
  retail: 0,
  steps: [],
  active: true,
  words: '',
}
export function Shopfront({
  room,
  filter,
  find,
}: {
  room: Room
  filter: string
  find: (v: string) => void
}) {
  const { shop } = room
  return (
    <section className="panel storefront">
      <span className="icon-box">
        <Store />
      </span>
      <div>
        <h3>{room.store}</h3>
        <p>{shop.description}</p>
        <small>{shop.open ? 'Store hours · ' + shop.hours : 'Orders paused by the store'}</small>
      </div>
      <input
        type="search"
        aria-label="Search groceries"
        placeholder="Search groceries"
        value={filter}
        onChange={(e) => find(e.target.value)}
      />
      {!shop.products.some(
        (g) =>
          g.active &&
          (g.name + ' ' + g.category).toLowerCase().includes(filter.trim().toLowerCase()),
      ) && <small>No matching products.</small>}
    </section>
  )
}
function Edit({
  room,
  send,
  editor,
  close,
  available,
}: { editor: Editor; close: () => void; available: number } & Props) {
  const { kind, index, revision } = editor
  const item = room.shop.products[index]
  const [p, set] = useState<Product>(item || blank)
  const [busy, wait] = useState(false)
  const [error, fail] = useState('')
  const patch = (v: Partial<Product>) => set({ ...p, ...v })
  const title = {
    profile: 'Edit storefront',
    product: item ? 'Edit product' : 'Add product',
    stock: 'Adjust stock',
    pack: room.packed ? 'Undo packing' : 'Pack the order',
    closeRound: 'Close ordering',
  }[kind]
  const reserved = item ? item.stock - available : 0
  const fixed =
    !!reserved ||
    (room.round.status === 'Packed' && !!room.round.orders?.some((o) => o.packs[index]))
  return (
    <Dialog title={title} close={close}>
      <form
        className="shop-form"
        onSubmit={async (e) => {
          e.preventDefault()
          const fields = Object.fromEntries(new FormData(e.currentTarget))
          if (
            kind === 'product' &&
            p.steps.some(
              (t, i) =>
                t.min <= (p.steps[i - 1]?.min ?? 1) || t.rate >= (p.steps[i - 1]?.rate ?? p.retail),
            )
          ) {
            fail('Each tier needs more packs and a lower price than the previous one.')
            return
          }
          wait(true)
          const ok = await send({
            action: kind,
            index,
            revision,
            product: p,
            ...fields,
            open: !!fields.open,
            change: Number(fields.change),
            packed: !room.packed,
          })
          if (ok) close()
          else
            fail(
              'Could not save. Check the fields, reserved quantities and current prices, or reopen to refresh.',
            )
          wait(false)
        }}
      >
        {kind === 'profile' ? (
          <>
            <label>
              Store name
              <input required name="name" maxLength={48} defaultValue={room.store} />
            </label>
            <label>
              Store introduction
              <input
                required
                name="description"
                maxLength={120}
                defaultValue={room.shop.description}
              />
            </label>
            <label>
              Business hours
              <input required name="hours" maxLength={50} defaultValue={room.shop.hours} />
            </label>
            <label className="check">
              <input type="checkbox" name="open" defaultChecked={room.shop.open} /> Accept orders
              during open rounds
            </label>
          </>
        ) : kind === 'product' ? (
          <>
            <div className="fields">
              <label>
                Product name
                <input
                  required
                  maxLength={50}
                  disabled={fixed}
                  placeholder="e.g. Brown Sugar"
                  value={p.name}
                  onChange={(e) => patch({ name: e.target.value })}
                />
              </label>
              <label>
                Category
                <input
                  required
                  list="categories"
                  maxLength={32}
                  placeholder="Staples"
                  value={p.category}
                  onChange={(e) => patch({ category: e.target.value })}
                />
              </label>
              <datalist id="categories">
                {[...new Set(room.shop.products.map((g) => g.category))].map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </datalist>
              <label>
                Pack size
                <input
                  type="number"
                  step=".001"
                  min=".001"
                  max="10000"
                  required
                  disabled={fixed}
                  value={p.pack || ''}
                  onChange={(e) => patch({ pack: +e.target.value })}
                />
              </label>
              <label>
                Unit
                <select
                  disabled={fixed}
                  value={p.unit}
                  onChange={(e) => patch({ unit: e.target.value })}
                >
                  {['kg', 'g', 'L', 'ml', 'pc'].map((u) => (
                    <option key={u}>{u}</option>
                  ))}
                </select>
              </label>
              <label>
                Retail price (₹)
                <input
                  type="number"
                  required
                  min="1"
                  value={p.retail || ''}
                  onChange={(e) => patch({ retail: +e.target.value })}
                />
              </label>
              <label>
                Low stock alert
                <input
                  type="number"
                  required
                  min="0"
                  value={p.threshold}
                  onChange={(e) => patch({ threshold: +e.target.value })}
                />
              </label>
              {!item && (
                <label>
                  Opening stock
                  <input
                    type="number"
                    required
                    min="0"
                    value={p.stock}
                    onChange={(e) => patch({ stock: +e.target.value })}
                  />
                </label>
              )}
            </div>
            <label className="check">
              <input
                type="checkbox"
                disabled={fixed}
                checked={p.active}
                onChange={(e) => patch({ active: e.target.checked })}
              />{' '}
              Listed in storefront
            </label>
            {fixed && (
              <small>
                {reserved} packs reserved. Name, size and listing stay fixed. The current group rate
                cannot increase.
              </small>
            )}
            <div className="tier-head">
              <b>Bulk discounts</b>
              <button
                type="button"
                disabled={p.steps.length >= 6}
                onClick={() =>
                  patch({
                    steps: [
                      ...p.steps,
                      {
                        min: (p.steps.at(-1)?.min || 0) + 10,
                        rate: Math.max(1, (p.steps.at(-1)?.rate ?? p.retail) - 1),
                      },
                    ],
                  })
                }
              >
                <Plus size={16} /> Add tier
              </button>
            </div>
            {p.steps.map((t, i) => (
              <div className="tier-edit" key={i}>
                {(['min', 'rate'] as const).map((k) => (
                  <label key={k}>
                    {k === 'min' ? 'Minimum packs' : 'Price per pack (₹)'}
                    <input
                      type="number"
                      required
                      min={k === 'min' ? 2 : 1}
                      value={t[k] || ''}
                      onChange={(e) =>
                        patch({
                          steps: p.steps.map((a, j) =>
                            i === j ? { ...a, [k]: +e.target.value } : a,
                          ),
                        })
                      }
                    />
                  </label>
                ))}
                <button
                  type="button"
                  aria-label={'Delete tier ' + (i + 1)}
                  onClick={() => patch({ steps: p.steps.filter((_, j) => i !== j) })}
                >
                  <Trash2 size={18} />
                </button>
              </div>
            ))}
            <small>
              Prices apply to every pack once combined demand reaches a tier. Closed rounds keep
              their original rates.
            </small>
          </>
        ) : kind === 'stock' ? (
          <>
            <h3>{item.name}</h3>
            <small>
              {item.stock} on hand · {reserved} reserved · {available} available
            </small>
            <label>
              Change in packs
              <input
                type="number"
                name="change"
                min={-available}
                required
                placeholder="+10 or −2"
              />
            </label>
            <label>
              Reason
              <input
                name="reason"
                maxLength={50}
                required
                placeholder="Delivery, damage or count correction"
              />
            </label>
          </>
        ) : (
          <p>
            {kind === 'closeRound'
              ? 'Lock confirmed quantities and prices before preparing individual bags.'
              : room.packed
                ? 'Return all packed units to stock. The round remains closed.'
                : 'Confirm all bags are packed and ready for collection. This deducts reserved packs from stock.'}
          </p>
        )}
        {error && <p role="alert">{error}</p>}
        <button className="btn" disabled={busy}>
          {['profile', 'stock', 'product'].includes(kind) ? 'Save changes' : title}
        </button>
      </form>
    </Dialog>
  )
}
function Analytics({ room }: { room: Room }) {
  const [id, pick] = useState(0)
  const rounds = [room.round, ...room.history]
  const totals = new Map<string, number>()
  const results = rounds
    .filter((r) => !id || r.id === id)
    .map((r) => {
      const products = r.catalog ?? room.shop.products
      const { bill, flats, rates, counts } = compile(r.orders ?? room.members, r.rates, products)
      const collected = flats.filter((f) => r.collected.includes(f.flat))
      for (const f of collected)
        f.packs.forEach((n, i) => {
          if (n) totals.set(products[i].name, (totals.get(products[i].name) || 0) + n * rates[i])
        })
      return {
        r,
        value: bill(counts),
        sales: sum(collected.map((f) => bill(f.packs))),
        bags: collected.length,
      }
    })
  const sales = sum(results.map((r) => r.sales)),
    bags = sum(results.map((r) => r.bags))
  return (
    <div className="analysis">
      <div className="round-tools">
        <h3>Revenue by round</h3>
        <select aria-label="Analytics period" value={id} onChange={(e) => pick(+e.target.value)}>
          <option value={0}>All rounds</option>
          {rounds.map((r) => (
            <option key={r.id} value={r.id}>
              #{r.id} · {r.title}
            </option>
          ))}
        </select>
      </div>
      <p>Sales count bags marked collected. Sandbox payments are tracked separately.</p>
      <div className="sandbox">
        <b>
          Verified test payments ·{' '}
          {money(
            sum(
              results.map(({ r }) => {
                const c = compile(r.orders ?? [], r.rates, r.catalog)
                return sum(
                  c.flats
                    .filter((f) => r.payments?.[f.flat] === 'Paid')
                    .map((f) => c.bill(f.packs)),
                )
              }),
            ),
          )}
        </b>
        <p>Cashfree sandbox · No real settlements</p>
      </div>
      <div className="metrics">
        {[
          ['Collected sales', money(sales)],
          ['Bags collected', bags],
          ['Average bill', money(bags ? Math.round(sales / bags) : 0)],
          ['Awaiting collection', money(sum(results.map((r) => r.value)) - sales)],
        ].map(([k, v]) => (
          <div className="panel" key={k}>
            <small>{k}</small>
            <h2>{v}</h2>
          </div>
        ))}
      </div>
      {results.map(({ r, value, sales }) => (
        <div className="revenue" key={r.id}>
          <b>
            #{r.id} · {r.title}
          </b>
          <div className="meter">
            <span style={{ width: (value ? (sales / value) * 100 : 0) + '%' }} />
          </div>
          <span>
            {money(sales)} of {money(value)}
          </span>
        </div>
      ))}
      <h3>Product sales</h3>
      {!sales && <p>Product totals appear after the first collection.</p>}
      {[...totals]
        .sort((a, b) => b[1] - a[1])
        .map(([name, value]) => (
          <div className="revenue" key={name}>
            <b>{name}</b>
            <div className="meter">
              <span style={{ width: (value / sales) * 100 + '%' }} />
            </div>
            {money(value)}
          </div>
        ))}
    </div>
  )
}
export default function Merchant({ room, send }: Props) {
  const { shop, round } = room
  const [page, tab] = useState(0),
    [filter, find] = useState(''),
    [status, select] = useState('all')
  const [editor, show] = useState<Editor>()
  const edit = (kind: Editor['kind'], index = -1) => show({ kind, index, revision: shop.revision })
  const { goods, size } = catalogue(shop.products)
  const items = round.catalog ?? goods
  const { counts, rates, flats, products, bill } = compile(
    round.orders ?? room.members,
    round.rates,
    items,
  )
  const reserved = (i: number) => (room.packed ? 0 : counts[i] || 0)
  const available = (i: number) => goods[i].stock - reserved(i)
  const low = (i: number) => available(i) <= goods[i].threshold
  const visible = goods
    .map((_, i) => i)
    .filter(
      (i) =>
        (goods[i].name + ' ' + goods[i].category)
          .toLowerCase()
          .includes(filter.trim().toLowerCase()) &&
        (status === 'all' || (status === 'low' ? low(i) : !goods[i].active)),
    )
  const prepared = round.prepared || []
  const open = round.status === 'Open'
  const csv = [
    [
      'Flat',
      ...items.map((g) => g.name + ' (' + g.pack + ' ' + g.unit + ')'),
      'Bill INR',
      'Status',
    ],
    ...flats.map((f) => [
      f.flat,
      ...f.packs,
      bill(f.packs),
      round.collected.includes(f.flat)
        ? 'Collected'
        : room.packed
          ? 'Packed'
          : prepared.includes(f.flat)
            ? 'Prepared'
            : 'Pending',
    ]),
  ]
  return (
    <div className="merchant">
      <section className="boutique">
        <div>
          <span className="store-status">{shop.open ? 'Accepting orders' : 'Orders paused'}</span>
          <h2>{room.store}</h2>
          <p>{shop.description}</p>
          <small>
            <Clock size={15} />
            {shop.hours}
          </small>
          <div className="shop-actions">
            <button onClick={() => edit('profile')}>
              <Pencil size={16} />
              Edit storefront
            </button>
            <a href="#app/resident">
              View shop <ArrowUpRight size={17} />
            </a>
          </div>
        </div>
        <div className="display-products">
          <Art i={1} />
          <Art i={2} />
          <Art i={0} />
          <Art i={4} />
        </div>
      </section>
      <div className="shop-nav">
        {[Store, Boxes, PackageCheck, ChartColumn].map((Icon, i) => (
          <button key={i} aria-pressed={page === i} onClick={() => tab(i)}>
            <Icon size={18} />
            {['Catalogue', 'Inventory', 'Fulfilment', 'Revenue'][i]}
          </button>
        ))}
      </div>
      {page < 2 && (
        <div className="metrics">
          {[
            ['Listed items', goods.filter((g) => g.active).length],
            ['Reserved packs', room.packed ? 0 : sum(counts)],
            ['Low or out of stock', goods.filter((_, i) => low(i)).length],
            ['Round value', money(bill(counts))],
          ].map(([label, value]) => (
            <div key={label} className="panel">
              <small>{label}</small>
              <h2>{value}</h2>
            </div>
          ))}
        </div>
      )}
      <section className="panel merchant-body">
        {page < 2 ? (
          <>
            <div className="round-tools">
              <input
                type="search"
                aria-label="Find products"
                value={filter}
                onChange={(e) => find(e.target.value)}
                placeholder="Search by name or category"
              />
              <select
                aria-label="Product status"
                value={status}
                onChange={(e) => select(e.target.value)}
              >
                <option value="all">All products</option>
                <option value="low">Low stock</option>
                <option value="hidden">Hidden</option>
              </select>
              <button className="btn" onClick={() => edit('product', goods.length)}>
                <Plus />
                Add product
              </button>
            </div>
            {!visible.length && <p>No products match this filter.</p>}
            {visible.map((i) => {
              const g = goods[i]
              return (
                <div className="stock-row" key={i}>
                  <div className="food">
                    <Art i={i} product />
                    <div>
                      <b>{g.name}</b>
                      <small>
                        {g.category} · {size(i)}
                        {!g.active ? ' · Hidden' : ''}
                      </small>
                    </div>
                  </div>
                  {page === 0 ? (
                    <>
                      <div>
                        <b>{money(g.retail)}</b>
                        <small>Retail</small>
                      </div>
                      <div className="tags">
                        {g.steps.length ? (
                          g.steps.map((t) => (
                            <span key={t.min}>
                              {t.min}+ · {money(t.rate)}
                            </span>
                          ))
                        ) : (
                          <small>Retail only</small>
                        )}
                      </div>
                    </>
                  ) : (
                    <>
                      <div>
                        <b>{g.stock}</b>
                        <small>On hand</small>
                      </div>
                      <div>
                        <b>{reserved(i)}</b>
                        <small>Reserved</small>
                      </div>
                    </>
                  )}
                  <div className={low(i) ? 'warn' : ''}>
                    <b>{available(i)}</b>
                    <small>{!available(i) ? 'Sold out' : low(i) ? 'Low stock' : 'Available'}</small>
                  </div>
                  <button
                    className="line-btn"
                    aria-label={(page ? 'Adjust ' : 'Edit ') + g.name}
                    onClick={() => edit(page ? 'stock' : 'product', i)}
                  >
                    {page ? 'Adjust' : 'Edit'}
                  </button>
                </div>
              )
            })}
            {page === 1 && (
              <>
                <h3>Stock history</h3>
                {!shop.log.length && <p>No stock adjustments yet.</p>}
                {shop.log.map((m, i) => (
                  <div className="line" key={i}>
                    <div>
                      {goods[m.index].name} · {m.reason}
                      <small>{when(m.at)}</small>
                    </div>
                    <b>
                      {m.change > 0 ? '+' : ''}
                      {m.change}
                    </b>
                  </div>
                ))}
              </>
            )}
          </>
        ) : page === 2 ? (
          <>
            <div className="round-tools">
              <h3>
                {round.title} · {round.status}
              </h3>
              <a
                download={'packing-' + round.id + '.csv'}
                href={
                  'data:text/csv;charset=utf-8,' +
                  encodeURIComponent(
                    csv
                      .map((row) =>
                        row.map((v) => '"' + String(v).replaceAll('"', '""') + '"').join(','),
                      )
                      .join('\r\n'),
                  )
                }
              >
                <Download size={17} /> Packing CSV
              </a>
            </div>
            <p>
              {flats.length} bags · {sum(counts)} packs · {money(bill(counts))} · {round.pickup}
            </p>
            {products.map((i) => (
              <div className="manifest" key={i}>
                <div className="food">
                  <Art i={i} product />
                  {items[i].name}
                </div>
                <span>
                  {counts[i]} × {money(rates[i])}
                </span>
                <strong>{money(counts[i] * rates[i])}</strong>
              </div>
            ))}
            {flats.length > 0 && (
              <button
                className="btn"
                disabled={!!round.collected.length}
                onClick={() => edit(open ? 'closeRound' : 'pack')}
              >
                {open ? 'Close ordering' : room.packed ? 'Undo packing' : 'Mark all packed'}
              </button>
            )}
            <h3>Flat-wise bags</h3>
            <p>
              {room.packed
                ? round.collected.length + ' collected'
                : open
                  ? 'Close ordering to start packing.'
                  : prepared.length + ' of ' + flats.length + ' prepared'}
            </p>
            {flats.map((f) => (
              <div className="bag-row" key={f.flat}>
                <b>{f.flat}</b>
                <div>
                  {f.packs
                    .map((n, i) =>
                      n
                        ? n +
                          ' × ' +
                          items[i].name +
                          ' (' +
                          items[i].pack +
                          ' ' +
                          items[i].unit +
                          ')'
                        : '',
                    )
                    .filter(Boolean)
                    .join(', ')}
                </div>
                <b>
                  {money(bill(f.packs))}
                  <small>Test payment · {round.payments?.[f.flat] ?? 'Unpaid'}</small>
                </b>
                {room.packed ? (
                  <small>{round.collected.includes(f.flat) ? 'Collected' : 'Ready'}</small>
                ) : (
                  !open && (
                    <button
                      className="line-btn"
                      aria-pressed={prepared.includes(f.flat)}
                      onClick={() =>
                        send({
                          action: 'checkBag',
                          flat: f.flat,
                          ready: !prepared.includes(f.flat),
                        })
                      }
                    >
                      {prepared.includes(f.flat) ? (
                        <>
                          <Check size={15} />
                          Prepared
                        </>
                      ) : (
                        'Prepare'
                      )}
                    </button>
                  )
                )}
              </div>
            ))}
          </>
        ) : (
          <Analytics room={room} />
        )}
      </section>
      {editor && (
        <Edit
          editor={editor}
          room={room}
          send={send}
          close={() => show(undefined)}
          available={goods[editor.index] ? available(editor.index) : 0}
        />
      )}
    </div>
  )
}
