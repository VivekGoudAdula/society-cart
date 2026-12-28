import { useEffect, useState, type ReactNode } from 'react'
import { ArrowRight, LogOut } from 'lucide-react'
import { Logo } from './Shared'
export type Profile = { code: string; label: string; token: string }
export type Account = { email: string; name:string; role:'resident'|'coordinator'|'merchant'; profiles: Profile[] }
export const secured = !!document.querySelector('meta[name="society-accounts"]')
async function auth(action: string, body = {}, signal?: AbortSignal) {
  const res = await fetch('/api/auth/' + action, {
    signal,
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const data = await res.json()
  if (!res.ok) throw Error(data.error)
  return data
}
export function SignOut() {
  const [failed, set] = useState(false)
  return (
    <button
      className="signout-btn"
      onClick={async () => {
        try {
          await auth('logout')
          sessionStorage.clear()
          localStorage.removeItem('society:last')
          localStorage.removeItem('society:profiles')
          location.hash = 'auth'
          location.reload()
        } catch {
          set(true)
        }
      }}
    >
      <LogOut size={16} />
      {failed ? 'Retry sign out' : 'Sign out'}
    </button>
  )
}
export function AccountGate({ children }: { children: (a: Account) => ReactNode }) {
  const [account, set] = useState<Account | null>()
  const [register, choose] = useState(()=>/^#join\/.+/.test(location.hash))
  const [role,selectRole]=useState<'resident'|'coordinator'|'merchant'>('resident')
  const [busy, pending] = useState(false)
  const [error, fail] = useState('')
  const [warming, wake] = useState(false)
  useEffect(() => {
    const controller = new AbortController()
    const started = Date.now()
    let retry: number
    const notice = window.setTimeout(() => wake(true), 3500)
    async function restore() {
      try {
        const value = await auth('session', {}, controller.signal)
        if (!controller.signal.aborted) set(value)
        clearTimeout(notice)
      } catch {
        if (controller.signal.aborted) return
        if (Date.now() - started < 85000) retry = window.setTimeout(restore, 4000)
        else {
          set(null)
          fail('Could not reach the account server. Please try again.')
        }
      }
    }
    restore()
    return () => {
      controller.abort()
      clearTimeout(retry)
      clearTimeout(notice)
    }
  }, [])
  if (account === undefined)
    return (
      <div className="waiting" role="status">
        {warming
          ? 'Waking up Society Cart. This can take about a minute…'
          : 'Opening Society Cart…'}
      </div>
    )
  if (account) return children(account)
  return (
    <main className="join">
      <div className="garden">
        <Logo />
        <div>
          <small className="kicker">Society Cart · Member access</small>
          <h2>
            Good neighbours.
            <br />
            <em>Better prices.</em>
          </h2>
        </div>
        <img src="/neighbourhood.webp" alt="Neighbourhood kirana" />
      </div>
      <div className="welcome">
        <div className="switch">
          {['Sign in', 'Sign up'].map((label, i) => (
            <button
              key={label}
              aria-pressed={register === !!i}
              onClick={() => {
                choose(!!i)
                fail('')
              }}
            >
              {label}
            </button>
          ))}
        </div>
        <h2>{register ? 'Join your community' : 'Welcome back'}</h2>
        <p>
          {register
            ? 'Create one account for all your societies.'
            : 'Sign in to see your societies and orders.'}
        </p>
        <form
          onSubmit={async (e) => {
            e.preventDefault()
            const data = Object.fromEntries(new FormData(e.currentTarget))
            pending(true)
            try {
              await auth(register ? 'register' : 'login', register?{...data,role}:data)
              set(await auth('session'))
            } catch (err) {
              fail((err as Error).message)
            } finally {
              pending(false)
            }
          }}
        >
          {register && <label>Your name<input required name="name" maxLength={32}/></label>}
          <label>
            Email or phone
            <input required type="text" autoComplete="username" name="email" maxLength={254} />
          </label>
          {register && <fieldset className="role-choice"><legend>Choose your role</legend>
            {([['resident','Resident'],['coordinator','Society Coordinator'],['merchant','Kirana Merchant']] as const).map(([id,label])=><label key={id}><input type="radio" name="selectedRole" checked={role===id} onChange={()=>selectRole(id)}/>{label}</label>)}
          </fieldset>}
          {register && role==='resident' && <><label>Society invite code<input required name="code" maxLength={12} defaultValue={location.hash.startsWith('#join/')?location.hash.slice(6):''}/></label><label>Flat number<input required name="flat" maxLength={14}/></label></>}
          {register && role==='coordinator' && <><label>Society name<input required name="society" maxLength={48}/></label><label>Society address<input required name="address" maxLength={120}/></label><label>Kirana store name<input required name="store" maxLength={48}/></label></>}
          {register && role==='merchant' && <><label>Store name<input required name="store" maxLength={48}/></label><label>Store address<input required name="address" maxLength={120}/></label></>}
          <label>
            Password
            <input
              required
              type="password"
              autoComplete={register ? 'new-password' : 'current-password'}
              name="password"
              minLength={15}
              maxLength={128}
            />
            <small>Use 15–128 characters.</small>
          </label>
          {error && <p role="alert">{error}</p>}
          <button className="btn" disabled={busy}>
            {busy ? 'Connecting…' : register ? 'Create my account' : 'Sign in'} <ArrowRight />
          </button>
        </form>
      </div>
    </main>
  )
}
