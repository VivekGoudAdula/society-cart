import { useEffect, useState, type ReactNode, useRef } from 'react'
import { Package, ArrowRight, Building2, ShoppingBasket, Store, X } from 'lucide-react'
import { money } from './round'

export const roles = [
  {
    id: 'resident',
    label: 'Resident',
    icon: ShoppingBasket,
    description: 'Add groceries and see your savings.',
  },
  {
    id: 'coordinator',
    label: 'Society coordinator',
    icon: Building2,
    description: 'Compile orders and organise deliveries.',
  },
  {
    id: 'merchant',
    label: 'Kirana merchant',
    icon: Store,
    description: 'Check stock and pack a bulk order.',
  },
]
export function Logo({ href = '#top' }: { href?: string }) {
  return (
    <a href={href} className="logo" aria-label="Society Cart home">
      <img src="/cart.svg" alt="" />
      societycart<span>.</span>
    </a>
  )
}
export function Art({ i, product }: { i: number; product?: boolean }) {
  if (product && i >= 6)
    return (
      <span className="art custom-product" aria-hidden>
        <Package />
      </span>
    )
  return (
    <span
      aria-hidden
      className={'art ' + (i >= 6 ? 'avatar' : '')}
      style={{ backgroundPosition: (i % 3) * 50 + '% ' + Math.floor(i / 3) * 50 + '%' }}
    />
  )
}
export function Amount({ value }: { value: number }) {
  const [shown, set] = useState(value)
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) {
      set(value)
      return
    }
    let frame = 0
    const from = shown,
      start = performance.now()
    function tick(now: number) {
      const t = Math.min(1, (now - start) / 450)
      set(Math.round(value + (from - value) * (1 - t) ** 3))
      if (t < 1) frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [value])
  return <>{money(shown)}</>
}
export function Dialog({
  title,
  close,
  children,
}: {
  title: string
  close: () => void
  children: ReactNode
}) {
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(() => {
    const el = ref.current!
    el.showModal()
    return () => el.close()
  }, [])
  return (
    <dialog
      ref={ref}
      aria-label={title}
      onCancel={close}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="dialog-body">
        <button className="circle close" onClick={close} aria-label="Close">
          <X />
        </button>
        <small className="kicker">
          {document.querySelector('meta[name="society-accounts"]')
            ? 'Society Cart'
            : 'Interactive demo'}
        </small>
        <h2>{title}</h2>
        {children}
      </div>
    </dialog>
  )
}
export function Roles({ close }: { close: () => void }) {
  return (
    <Dialog title="Choose your role" close={close}>
      <p>
        {document.querySelector('meta[name="society-accounts"]')
          ? 'Join as a resident or create a society to coordinate it. Your coordinator assigns merchant access.'
          : 'Join a society and switch roles to explore a shared grocery round.'}
      </p>
      {roles.map(({ id, label, description, icon: Icon }) => (
        <a className="role-row" key={id} href={'#app/' + id} onClick={close}>
          <span className="icon-box">
            <Icon />
          </span>
          <div>
            <b>{label}</b>
            <small>{description}</small>
          </div>
          <ArrowRight />
        </a>
      ))}
    </Dialog>
  )
}
