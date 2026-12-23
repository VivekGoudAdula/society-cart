import { useEffect, useState, type ReactNode } from 'react'
import { ArrowRight } from 'lucide-react'
import { Logo } from './Shared'
export type Profile = { code: string; label: string; token: string }
type Account = { email: string; profiles: Profile[] }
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
      onClick={async () => {
        try {
          await auth('logout')
          for (const key of Object.keys(sessionStorage))
            if (key.startsWith('bag:') || key === 'society:current') sessionStorage.removeItem(key)
          location.hash = 'app/resident'
          location.reload()
        } catch {
          set(true)
        }
      }}
    >
      {failed ? 'Retry sign out' : 'Sign out'}
    </button>
  )
}
export function AccountGate({ children }: { children: (a: Account) => ReactNode }) {
  const [account, set] = useState<Account | null>()
  const [register, choose] = useState(false)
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
          {['Sign in', 'Create account'].map((label, i) => (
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
              await auth(register ? 'register' : 'login', data)
              set(await auth('session'))
            } catch (err) {
              fail((err as Error).message)
            } finally {
              pending(false)
            }
          }}
        >
          <label>
            Email address
            <input required type="email" autoComplete="username" name="email" maxLength={254} />
          </label>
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
