import { useState } from 'react'
import { ArrowRight, Building2 } from 'lucide-react'
import { Logo } from './Shared'
import { secured, SignOut } from './Account'
import { request, type Room, type RequestData } from './community'

export default function Join({
  profiles,
  enter,
  code,
}: {
  profiles: { label: string; code: string; token: string }[]
  enter: (data: Room) => void
  code: string
}) {
  const [create, mode] = useState(false),
    [error, fail] = useState(''),
    [busy, pending] = useState(false)
  async function submit(body: RequestData) {
    pending(true)
    fail('')
    try {
      enter(await request(body))
    } catch (e) {
      fail((e as Error).message)
    } finally {
      pending(false)
    }
  }
  return (
    <main className="join">
      <div className="garden">
        <Logo />
        <div>
          <small className="kicker">Society Cart · Resident access</small>
          <h2>
            One building.
            <br />
            <em>One grocery run.</em>
          </h2>
        </div>
        <img src="/neighbourhood.webp" alt="Neighbourhood kirana" />
      </div>
      <div className="welcome">
        {secured && (
          <div style={{ textAlign: 'right', marginBottom: 18 }}>
            <SignOut />
          </div>
        )}
        <div className="switch">
          {['Join society', 'Create society'].map((s, i) => (
            <button
              key={s}
              aria-label={i ? 'Create a new group' : 'Use an invite code'}
              aria-pressed={create === !!i}
              onClick={() => {
                mode(!!i)
                fail('')
              }}
            >
              {s}
            </button>
          ))}
        </div>
        <h2>{create ? 'Start your society' : 'Meet your neighbours'}</h2>
        <p>
          {create
            ? 'Set up a group and invite your neighbours.'
            : 'Enter your details and your society’s invite code.'}
        </p>
        {secured && !create && !code && (
          <button
            type="button"
            className="practice-entry"
            disabled={busy}
            onClick={() => submit({ action: 'rehearse' })}
          >
            <Building2 size={24} />
            <span>
              Start a private demo<small>9 sample orders · Explore all three roles</small>
            </span>
            <ArrowRight size={20} />
          </button>
        )}
        {!create &&
          profiles.map((p) => (
            <button
              className="role-row"
              key={p.token}
              disabled={busy}
              onClick={() => submit({ ...p, action: 'read' })}
            >
              <Building2 />
              <div>
                {p.label}
                <small>Continue with saved profile</small>
              </div>
              <ArrowRight />
            </button>
          ))}
        <form
          onSubmit={(e) => {
            e.preventDefault()
            submit({
              ...Object.fromEntries(new FormData(e.currentTarget)),
              action: create ? 'create' : 'join',
            })
          }}
        >
          <label>
            Your name
            <input required name="name" placeholder="Ananya Rao" maxLength={32} />
          </label>
          <label>
            Flat number
            <input required name="flat" placeholder="D-301" maxLength={14} />
          </label>
          {create ? (
            <>
              <label>
                Society name
                <input required name="society" placeholder="Palm Grove" maxLength={48} />
              </label>
              <label>
                Local kirana
                <input required name="store" placeholder="Gupta Stores" maxLength={48} />
              </label>
            </>
          ) : (
            <label>
              Invite code
              <input
                name="code"
                required
                defaultValue={code}
                maxLength={12}
                placeholder="Enter code"
              />
              {!secured && <small>Try GREEN24 for Greenview Heights.</small>}
            </label>
          )}
          {secured ? (
            <small>
              {create
                ? 'You’ll coordinate this society and choose its merchant.'
                : 'Your coordinator and merchant can see flat-wise orders.'}
            </small>
          ) : (
            <small>
              Shared prototype · Use sample details. Members can preview all roles and see flat-wise
              orders. Profiles are remembered on this device.
            </small>
          )}
          {error && <p role="alert">{error}</p>}
          <button disabled={busy} className="btn">
            {busy ? 'Connecting…' : create ? 'Create society' : 'Join society'} <ArrowRight />
          </button>
        </form>
      </div>
    </main>
  )
}
