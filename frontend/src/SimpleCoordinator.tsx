import { useState } from 'react'
import { Check, ClipboardList, Clock3, Download, Link, Users } from 'lucide-react'
import type { Room, RequestData } from './community'
import { compile, when } from './buying'
import { money, sum } from './round'

type Props = { room: Room; send: (body: RequestData) => Promise<boolean> }
export default function SimpleCoordinator({ room, send }: Props) {
  const [page, setPage] = useState<'home' | 'round' | 'members' | 'delivery'>('home')
  const [busy, setBusy] = useState(false)
  const round = room.round
  const goods = round.catalog ?? room.shop.products
  const { counts, flats, bill, products, rates } = compile(round.orders ?? room.members, round.rates, goods)
  const run = async (body: RequestData) => { setBusy(true); await send(body); setBusy(false) }
  const link = location.origin + location.pathname + '#join/' + room.code
  const csv = 'data:text/csv;charset=utf-8,' + encodeURIComponent([
    ['Category', 'Item', 'Packs', 'Rate INR'],
    ...products.map((i) => [goods[i].category, goods[i].name, counts[i], rates[i]]),
  ].map((row) => row.join(',')).join('\n'))
  return <section className="simple-workspace coordinator-workspace">
    <nav className="simple-nav" aria-label="Coordinator pages">
      <button aria-pressed={page === 'home'} onClick={() => setPage('home')}><Clock3 size={17} /> Dashboard</button>
      <button aria-pressed={page === 'round'} onClick={() => setPage('round')}><ClipboardList size={17} /> Round view</button>
      <button aria-pressed={page === 'members'} onClick={() => setPage('members')}><Users size={17} /> Members</button>
      <button aria-pressed={page === 'delivery'} onClick={() => setPage('delivery')}><Check size={17} /> Delivery</button>
    </nav>
    {page === 'home' && <div className="simple-grid">
      <section className="panel simple-hero"><small>Current round</small><h2>{round.status === 'Open' ? 'Open until ' + when(round.deadline) : round.status}</h2><p>{room.orderingCount} flats have ordered</p><div className="inline-actions">
        {round.status === 'Open' ? <button className="btn" disabled={!flats.length || busy} onClick={() => run({ action: 'closeRound' })}>Compile round</button> : <button className="btn" disabled={busy} onClick={() => run({ action: 'reopen', title: round.title, pickup: round.pickup, deadline: round.deadline })}>Reopen round</button>}
        <button className="btn secondary" onClick={() => setPage('round')}>Set cut-off</button>
      </div></section>
      <section className="panel simple-stat"><small>Flats ordered</small><h3>{flats.length}</h3></section>
      <section className="panel simple-stat"><small>Items requested</small><h3>{sum(counts)} packs</h3></section>
    </div>}
    {page === 'round' && <section className="panel simple-list">
      <div className="section-head"><div><small>Round view</small><h2>{round.title}</h2></div><a href={csv} download={'round-' + round.id + '.csv'}><Download size={16} /> Export</a></div>
      {round.status === 'Open' && <form className="simple-form" onSubmit={(event) => { event.preventDefault(); const data = Object.fromEntries(new FormData(event.currentTarget)); run({ action: 'editRound', ...data, deadline: new Date(String(data.deadline)).getTime() }) }}><label>Cut-off<input name="deadline" type="datetime-local" defaultValue={new Date(round.deadline - new Date().getTimezoneOffset() * 60000).toISOString().slice(0, 16)} /></label><button className="btn" disabled={busy}>Save cut-off</button></form>}
      <h3>Master list by category</h3>
      {products.map((index) => <div className="line" key={goods[index].name}><span>{goods[index].category} · {goods[index].name}</span><b>{counts[index]} packs</b></div>)}
      <h3>Flat-wise delivery list</h3>
      {flats.map((flat) => <div className="line" key={flat.flat}><span>{flat.flat}</span><span>{flat.packs.map((count, index) => count ? count + ' × ' + goods[index].name : '').filter(Boolean).join(', ')}</span></div>)}
      {round.status === 'Open' && <button className="btn" disabled={!flats.length || busy} onClick={() => run({ action: 'closeRound' })}>Compile</button>}
    </section>}
    {page === 'members' && <section className="panel simple-list">
      <div className="section-head"><div><small>Members</small><h2>{room.memberCount} residents</h2></div><button onClick={() => navigator.clipboard.writeText(link)}><Link size={16} /> Copy invite</button></div>
      <p>Invite code <strong>{room.code}</strong></p>
      {!room.storeOwner && <form className="simple-form" onSubmit={(event)=>{event.preventDefault();const data=new FormData(event.currentTarget);run({action:'linkStore',storeCode:data.get('storeCode')})}}><label>Store code<input name="storeCode" required maxLength={12} placeholder="Code from store owner"/></label><button className="btn" disabled={busy}>Link store</button></form>}
      {room.storeOwner && <p>Linked store · <strong>{room.store}</strong></p>}
      {room.members.filter((member) => member.flat !== '*').map((member) => <div className="member-row" key={member.flat}><span>{member.name} · {member.flat}</span><small>{member.merchant ? 'Store owner' : member.approved === false ? 'Awaiting approval' : 'Approved'}</small>{member.approved === false && <button disabled={busy} onClick={() => run({ action: 'approveMember', flat: member.flat })}>Approve</button>}{member.flat !== room.flat && <button disabled={busy} className="danger-link" onClick={() => run({ action: 'removeMember', flat: member.flat })}>Remove</button>}</div>)}
    </section>}
    {page === 'delivery' && <section className="panel simple-list"><small>Delivery and payments</small><h2>Flat status</h2>
      {flats.map((flat) => { const paid = round.payments?.[flat.flat] === 'Paid'; const delivered = round.collected.includes(flat.flat); return <div className="delivery-row" key={flat.flat}><strong>{flat.flat}</strong><span>{money(bill(flat.packs))}</span><button disabled={busy} onClick={() => run({ action: 'markPaid', flat: flat.flat, paid: !paid })}>{paid ? 'Paid' : 'Mark paid'}</button><button disabled={busy} onClick={() => run({ action: 'collect', flat: flat.flat, done: !delivered })}>{delivered ? 'Delivered' : 'Mark delivered'}</button></div> })}
      {!flats.length && <p>No confirmed orders yet.</p>}
    </section>}
  </section>
}
