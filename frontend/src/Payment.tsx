import { useEffect, useState } from 'react'
import { CheckCircle, CreditCard, RefreshCw } from 'lucide-react'
import { money } from './round'
import type { Room } from './community'

declare global {
  interface Window {
    Cashfree?: (options: { mode: 'sandbox' }) => {
      checkout: (options: {
        paymentSessionId: string
        redirectTarget: '_modal'
      }) => Promise<{ error?: unknown }>
    }
  }
}
async function sdk() {
  if (!window.Cashfree) {
    await new Promise<void>((resolve, reject) => {
      const script = document.createElement('script')
      script.src = 'https://sdk.cashfree.com/js/v3/cashfree.js'
      script.onload = () => resolve()
      script.onerror = () => reject(new Error('Could not load Cashfree. Check your connection.'))
      document.head.append(script)
    })
  }
  if (!window.Cashfree) throw Error('Could not load Cashfree checkout.')
  return window.Cashfree({ mode: 'sandbox' })
}
export default function Payment({ room, amount }: { room: Room; amount: number }) {
  const [busy, set] = useState(false),
    [note, notify] = useState('')
  const [status, update] = useState(room.round.payments?.[room.flat])
  const current = room.round.payments?.[room.flat]
  useEffect(() => {
    update(current)
  }, [current])
  async function api(action: string) {
    const res = await fetch('/api/room', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, roundId: room.round.id, code: room.code, token: room.token }),
      signal: AbortSignal.timeout(16000),
    })
    const data = await res.json()
    if (!res.ok) throw Error(data.error || 'Cashfree is unavailable.')
    update(data.status)
    return data
  }
  async function run(start: boolean) {
    set(true)
    notify('')
    try {
      if (start) {
        const cf = await sdk()
        const order = await api('checkout')
        if (order.status === 'Paid') return
        if (!order.session) {
          notify('Session expired. Start a new test payment.')
          return
        }
        await cf.checkout({ paymentSessionId: order.session, redirectTarget: '_modal' })
      }
      const result = await api('verifyPayment')
      if (result.status === 'Pending')
        notify('Payment not confirmed. Check again in a moment or resume checkout.')
      if (result.status === 'Expired') notify('Session expired. Start a new test payment.')
    } catch (e) {
      notify(
        e instanceof Error
          ? e.message
          : 'Checkout interrupted. Check payment status before retrying.',
      )
    } finally {
      set(false)
    }
  }
  return (
    <div className="sandbox">
      <b>
        <CreditCard size={20} /> Cashfree sandbox
      </b>
      {room.round.status === 'Open' ? (
        <p>Test checkout opens when ordering closes and your bill is final.</p>
      ) : status === 'Paid' ? (
        <p role="status">
          <CheckCircle size={18} /> {money(amount)} test payment verified
        </p>
      ) : (
        <>
          <p>
            Use sandbox details only. No real money moves. Starting checkout locks this round
            against reopening.
          </p>
          <button className="btn" disabled={busy} onClick={() => run(true)}>
            {busy
              ? 'Checking…'
              : status === 'Pending'
                ? 'Resume checkout'
                : 'Test pay ' + money(amount)}
          </button>
          {status === 'Pending' && (
            <button className="btn secondary" disabled={busy} onClick={() => run(false)}>
              <RefreshCw /> Check status
            </button>
          )}
          {note && <p role="status">{note}</p>}
        </>
      )}
    </div>
  )
}
