import { useState } from 'react'
import { ArrowLeft, ChevronDown, UserPlus } from 'lucide-react'
import { ContactSettings, SignOut, type Account } from './Account'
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
  account?:Account
  memberships?:{token:string;code:string;label:string}[]
  switchMembership?:(token:string)=>void
  room: Room
  send: (body: RequestData) => Promise<boolean>
}
export default function Studio({ cart, role, room, send, account, accountName, memberships, switchMembership }: Props) {
  const [invite, setInvite] = useState(false)
  const [contact,setContact]=useState(false)
  const resident = role === 'resident'
  return (
    <div className="studio">
      <header>
        <div className="wrap head">
          <Logo href={room.access ? '#app/' + role : '#top'} />
          <details className="workspace-menu">
            <summary>Workspace{room.isDemo || room.rehearsal ? ' · Demo' : ''} <ChevronDown size={14}/></summary>
            <div className="workspace-popover">
              <strong>{accountName} · {role === 'merchant'?'Store owner':role === 'coordinator'?'Coordinator':'Resident'}</strong>
              <small>{room.name} · {room.store}{resident ? ' · '+room.flat : ''}</small>
              <small>Buying round · {room.round.status}</small>
              {account&&<button onClick={e=>{e.currentTarget.closest('details')?.removeAttribute('open');setContact(true)}}>{account.phone?'Billing contact':'Add mobile number'}</button>}
              {role==='merchant' && memberships && <label>Switch workspace<select aria-label="Store workspace" value={room.token} onChange={e=>switchMembership?.(e.target.value)}>{memberships.map(p=><option key={p.token} value={p.token}>{p.label}</option>)}</select></label>}
              {!room.rehearsal && role==='coordinator' && <button onClick={e=>{e.currentTarget.closest('details')?.removeAttribute('open');setInvite(true)}}><UserPlus size={16}/> Invite residents</button>}
              {!room.access && <a href="#join/">Switch society</a>}
            </div>
          </details>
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
        {contact&&account&&<ContactSettings account={account} close={()=>setContact(false)}/>}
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
