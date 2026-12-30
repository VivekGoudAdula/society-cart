import { useEffect, useState } from 'react'
import { createRoot } from 'react-dom/client'
import './base.css'
import './landing.css'
import './studio.css'
import Landing from './Landing'
import Studio from './Studio'
import PublicStore from './PublicStore'
import { PublicBill } from './Bills'
import { empty } from './round'
import { roles } from './Shared'

import { request, type Room, type RequestData } from './community'
import Join from './Join'
import { AccountGate, SignOut, secured, type Profile, type Account } from './Account'
import './community.css'
import './pilot.css'
const saved = () =>
  JSON.parse(localStorage.getItem('society:profiles') || '[]') as {
    code: string
    token: string
    label: string
  }[]
function App({ profiles, account }: { profiles?: Profile[]; account?: Account }) {
  const [memberships, update] = useState(profiles)
  const available = () => memberships ?? saved()
  const [hash, route] = useState(location.hash)
  const [auth, select] = useState(() =>
    profiles
      ? (profiles.find((p) => p.token === sessionStorage.getItem('society:current')) ?? profiles[0])
          ?.token || ''
      : sessionStorage.getItem('society:current') || localStorage.getItem('society:last') || '',
  )
  const [room, set] = useState<Room>()
  const [error, fail] = useState('')
  const [offline, disconnect] = useState(false)
  const role = roles.find((r) => hash === '#app/' + r.id)
  const invite = hash.startsWith('#join/')
  useEffect(()=>{
    if(account?.role!=='merchant')return
    let live=true
    async function refreshMemberships(){
      try{
        const res=await fetch('/api/auth/session',{method:'POST',headers:{'Content-Type':'application/json'},body:'{}'})
        if(res.ok){const result=await res.json();if(live && result?.profiles)update(result.profiles)}
      }catch{/* The current workspace remains available while reconnecting. */}
    }
    refreshMemberships()
    const timer=window.setInterval(refreshMemberships,5000)
    return ()=>{live=false;clearInterval(timer)}
  },[account])
  useEffect(()=>{
    if(account && (role || invite || hash==='#auth') && hash!== '#app/'+account.role)
      location.hash='app/'+account.role
  },[account,hash])
  function enter(data: Room) {
    window.scrollTo({ top: 0, behavior: 'instant' })
    const profile = { token: data.token, code: data.code, label: data.name + ' · ' + data.flat }
    if (memberships) update([profile, ...memberships.filter((p) => p.token !== data.token)])
    else
      localStorage.setItem(
        'society:profiles',
        JSON.stringify([profile, ...saved().filter((p) => p.token !== profile.token)]),
      )
    sessionStorage.setItem('society:current', profile.token)
    if (!secured) localStorage.setItem('society:last', profile.token)
    set(data)
    select(profile.token)
    fail('')
    disconnect(false)
    if (!role || data.rehearsal) location.hash = 'app/resident'
  }
  function receive(data: Room) {
    if (secured && data.token !== auth) {
      location.reload()
      return
    }
    set((prev) =>
      prev && (prev.token !== data.token || (prev.version >= data.version && (prev.sharedVersion ?? 0) >= (data.sharedVersion ?? 0))) ? prev : data,
    )
  }
  async function send(body: RequestData) {
    try {
      const data = await request({
        code: room?.code,
        token: auth,
        roundId: room?.round.id,
        ...body,
      })
      receive(data)
      fail('')
      disconnect(false)
      return true
    } catch (e) {
      fail((e as Error).message)
      return false
    }
  }
  useEffect(() => {
    const profile = available().find((p) => p.token === auth)
    if (!profile || !role) return
    let live = true,
      missed = 0,
      timer: number
    async function poll() {
      if (document.hidden) {
        timer = window.setTimeout(poll, 3000)
        return
      }
      try {
        const data = await request({ ...profile, action: 'read' })
        if (live) {
          missed = 0
          receive(data)
          disconnect(false)
        }
      } catch {
        if (live) {
          missed++
          // A single slow poll (or a tab waking from sleep) is normal. Only
          // surface the banner after four consecutive failures, and clear it
          // immediately on the next successful read.
          if (missed >= 4) disconnect(true)
        }
      }
      if (live) timer = window.setTimeout(poll, secured ? 3000 : 1600)
    }
    poll()
    return () => {
      live = false
      clearTimeout(timer)
    }
  }, [auth, role])
  useEffect(() => {
    const change = () => route(location.hash)
    window.addEventListener('hashchange', change)
    return () => window.removeEventListener('hashchange', change)
  }, [])
  useEffect(() => {
    fail('')
    if (role || invite || !hash || hash === '#top') window.scrollTo({ top: 0, behavior: 'instant' })
    else document.getElementById(hash.slice(1))?.scrollIntoView()
    document.title = role
      ? role.label + ' · Society Cart'
      : 'Society Cart — Good neighbours. Better prices.'
  }, [hash])
  if (invite || (role && !auth))
    return (
      <Join
        key={hash}
        profiles={available()}
        enter={enter}
        code={invite ? hash.slice(6) : secured ? '' : 'GREEN24'}
      />
    )
  if (role) {
    if (!room)
      return (
        <div className="waiting">
          {offline ? 'Unable to connect. Retrying…' : 'Opening your society…'}{' '}
          <a href="#join/">Switch society</a>
        </div>
      )
    const profile = room.members.find((member) => member.flat === room.flat)
    if (room.access && profile && profile.approved === false)
      return <div className="waiting"><h2>Waiting for approval</h2><p>Your coordinator will approve your flat before you can join this buying round.</p><SignOut /></div>
    const cart = room.members.find((m) => m.flat === room.flat)!.packs
    return (
      <>
        {(error || offline) && (
          <button className="problem" role="alert" onClick={() => { fail(''); disconnect(false) }}>
            {error || 'Connection lost. Reconnecting…'}
          </button>
        )}
        <Studio
          key={room.token + role.id + room.round.id + room.access?.join(',')}
          room={room}
          role={account?.role || role.id}
          accountName={account?.name}
          account={account}
          cart={cart}
          packed={room.packed}
          send={send}
          memberships={account?.role==='merchant'?available():undefined}
          switchMembership={(token)=>{if(token!==auth){set(undefined);fail('');disconnect(false);sessionStorage.setItem('society:current',token);select(token)}}}
        />
      </>
    )
  }
  return <Landing cart={empty()} />
}
function publicSlug(hashValue: string, pathname: string) {
  const fromHash = /^#?\/?s\/([a-z0-9-]+)$/i.exec(hashValue.trim())
  if (fromHash) return fromHash[1].toLowerCase()
  const fromPath = /^\/s\/([a-z0-9-]+)$/i.exec(pathname.trim())
  return fromPath ? fromPath[1].toLowerCase() : ''
}
function Root() {
  const [hash, set] = useState(location.hash)
  const storeSlug = publicSlug(hash, location.pathname)
  const billToken = /^\/b\/([^/]+)\/?$/.exec(location.pathname)?.[1]
  useEffect(() => {
    const sync = () => set(location.hash)
    window.addEventListener('hashchange', sync)
    return () => window.removeEventListener('hashchange', sync)
  }, [])
  useEffect(() => {
    if (!secured || storeSlug || billToken || /^#(app|join)\//.test(hash) || hash === '#auth') return
    let live = true
    fetch('/api/auth/session', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    })
      .then((res) => (res.ok ? res.json() : null))
      .then((account) => {
        if (live && account?.role) location.hash = 'app/' + account.role
      })
      .catch(() => {})
    return () => {
      live = false
    }
  }, [hash, storeSlug, billToken])
  if (billToken) return <PublicBill token={billToken} />
  if (storeSlug) return <PublicStore slug={storeSlug} />
  if (secured && (/^#(app|join)\//.test(hash) || hash==='#auth'))
    return <AccountGate>{(a) => <App key={a.email} account={a} profiles={a.profiles} />}</AccountGate>
  return <App />
}
createRoot(document.getElementById('root')!).render(<Root />)
