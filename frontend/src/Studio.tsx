import { useState } from 'react'
import { ArrowLeft, MapPin, UserPlus } from 'lucide-react'
import { SignOut } from './Account'
import Resident from './Resident'
import SimpleCoordinator from './SimpleCoordinator'
import SimpleMerchant from './SimpleMerchant'
import { Invite } from './Neighbourhood'
import { Logo, roles } from './Shared'
import type { Room, RequestData } from './community'

type Props = {
  cart: number[]
  packed: boolean
  role: string
  accountName?:string
  memberships?:{token:string;code:string;label:string}[]
  switchMembership?:(token:string)=>void
  room: Room
  send: (body: RequestData) => Promise<boolean>
}
export default function Studio({ cart, role, room, send, accountName, memberships, switchMembership }: Props) {
  const [invite, setInvite] = useState(false)
  const me = room.members.find((member) => member.flat === room.flat)!
  const title =
    role === 'coordinator'
      ? 'Society coordinator'
      : role === 'merchant'
        ? 'Store owner'
        : 'Hi, ' + me.name.split(' ')[0]
  const resident = role === 'resident'
  return (
    <div className="studio">
      <header>
        <div className="wrap head">
          <Logo href={room.access ? '#app/' + role : '#top'} />
          {accountName && <span>{accountName} · {role === 'merchant'?'Kirana Merchant':role === 'coordinator'?'Society Coordinator':'Resident'}</span>}
          {room.access ? (
            <SignOut />
          ) : (
            <a href="#top">
              <ArrowLeft size={17} /> Home
            </a>
          )}
        </div>
      </header>
      <main className="wrap">
        <div className="studio-title">
          <div>
            <small className="kicker">
              {room.rehearsal ? 'Private demo' : 'Buying round'} · {room.round.status}
              {room.isDemo && ' · Demo'}
            </small>
            <h2>{title}</h2>
            <p>
              <MapPin size={16} /> {room.name} · {room.store}
              {resident ? ' · ' + room.flat : ''}
            </p>
          </div>
          <div className="identity">
            {!room.rehearsal && role === 'coordinator' && (
              <button className="btn secondary" onClick={() => setInvite(true)}>
                <UserPlus /> Invite residents
              </button>
            )}
            {role==='merchant' && memberships ? <label>Workspace <select aria-label="Store workspace" value={room.token} onChange={e=>switchMembership?.(e.target.value)}>{memberships.map(p=><option key={p.token} value={p.token}>{p.label}</option>)}</select></label> : !room.access && <a href="#join/">Switch society</a>}
          </div>
        </div>
        <div className="tabs">
          {roles
            .filter((item) => !room.access || room.access.includes(item.id))
            .map(({ id, label, icon: Icon }) => (
              <a key={id} href={'#app/' + id} aria-current={id === role ? 'page' : undefined}>
                <Icon size={18} /> {label}
              </a>
            ))}
        </div>
        {invite && <Invite room={room} close={() => setInvite(false)} />}
        {role === 'coordinator' ? (
          <SimpleCoordinator room={room} send={send} />
        ) : role === 'merchant' ? (
          <SimpleMerchant room={room} send={send} accountName={accountName} memberships={memberships} switchMembership={switchMembership} />
        ) : (
          <Resident room={room} cart={cart} send={send} />
        )}
      </main>
    </div>
  )
}
