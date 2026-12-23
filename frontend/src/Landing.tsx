import { useEffect, useRef, useState } from 'react'
import {
  ArrowDownRight,
  ArrowRight,
  ArrowUpRight,
  CheckCheck,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  CirclePlay,
  House,
  Menu,
  MessageCircle,
  Minus,
  PackageCheck,
  Plus,
  TrendingDown,
  UsersRound,
  X,
} from 'lucide-react'
import { aggregate, empty, goods, money, price, size, tiers } from './round'
import { Amount, Art, Logo, Roles, roles } from './Shared'

function Header({ open }: { open: () => void }) {
  const [menu, setMenu] = useState(false)
  const [drop, setDrop] = useState(false)
  const nav = useRef<HTMLElement>(null)
  useEffect(() => {
    function outside(e: Event) {
      if (!nav.current?.contains(e.target as Node)) {
        setMenu(false)
        setDrop(false)
      }
    }
    function escape(e: KeyboardEvent) {
      if (e.key === 'Escape') {
        setMenu(false)
        setDrop(false)
      }
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', escape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', escape)
    }
  }, [])
  return (
    <header
      ref={nav}
      onClick={(e) => {
        if ((e.target as Element).closest('a')) {
          setMenu(false)
          setDrop(false)
        }
      }}
    >
      <div className="wrap head">
        <Logo />
        <nav className={menu ? 'expanded' : ''}>
          <a href="#how">How it works</a>
          <div className="drop">
            <button onClick={() => setDrop(!drop)} aria-expanded={drop}>
              Who it’s for <ChevronDown size={15} />
            </button>
            {drop && (
              <div className="dropdown">
                {roles.map(({ id, label, icon: Icon }) => (
                  <a key={id} href={'#app/' + id}>
                    <Icon size={18} />
                    {label}
                  </a>
                ))}
              </div>
            )}
          </div>
          <a href="#savings">Savings calculator</a>
          <a href="#faq">FAQs</a>
        </nav>
        <button
          className="btn nav-cta"
          onClick={() => {
            setMenu(false)
            setDrop(false)
            open()
          }}
        >
          Open app <ArrowUpRight size={19} />
        </button>
        <button
          className="mobile"
          onClick={() => setMenu(!menu)}
          aria-label="Toggle navigation"
          aria-expanded={menu}
        >
          {menu ? <X /> : <Menu />}
        </button>
      </div>
    </header>
  )
}
type Round = ReturnType<typeof aggregate>
function Neighbourhood({ round }: { round: Round }) {
  const holder = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const el = holder.current!
    const drift = () => {
      const p = Math.min(1, Math.max(0, window.scrollY / (el.offsetHeight || 1)))
      el.style.setProperty('--travel', p.toString())
    }
    drift()
    window.addEventListener('scroll', drift, { passive: true })
    return () => window.removeEventListener('scroll', drift)
  }, [])
  return (
    <div
      className="scene"
      ref={holder}
      onPointerMove={(e) => {
        if (e.pointerType !== 'mouse') return
        const r = e.currentTarget.getBoundingClientRect()
        e.currentTarget.style.setProperty('--x', ((e.clientX - r.left) / r.width - 0.5).toString())
        e.currentTarget.style.setProperty('--y', ((e.clientY - r.top) / r.height - 0.5).toString())
      }}
      onPointerLeave={(e) => {
        e.currentTarget.style.setProperty('--x', '0')
        e.currentTarget.style.setProperty('--y', '0')
      }}
    >
      <img
        className="village"
        fetchPriority="high"
        src="/neighbourhood.webp"
        alt="A flower-lined apartment courtyard with neighbours shopping at a local kirana and a yellow delivery scooter"
      />
      <div className="float chat">
        <Art i={6} />
        <div>
          <small>Priya · A-302</small>
          <strong>
            5 kg rice for me too! <CheckCheck size={15} />
          </strong>
        </div>
      </div>
      <div className="float joined">
        <div>
          {[7, 8, 6].map((i) => (
            <Art i={i} key={i} />
          ))}
        </div>
        {round.flats.length} flats joined
      </div>
      <a href="#savings" className="float saved">
        <span className="icon-box">
          <TrendingDown />
        </span>
        <div>
          <small>Society savings</small>
          <strong>
            <Amount value={round.savings(round.counts)} />
          </strong>
        </div>
        <svg viewBox="0 0 58 33" fill="none" aria-hidden>
          <path d="M1 31L15 20L25 24L39 11L46 15L56 3V33H1Z" fill="url(#fill)" />
          <defs>
            <linearGradient id="fill" x1="0" x2="0" y1="0" y2="1">
              <stop stopColor="#91df64" />
              <stop offset="1" stopColor="#effce4" />
            </linearGradient>
          </defs>
          <path
            d="M1 31L15 20L25 24L39 11L46 15L56 3"
            stroke="#3aa95a"
            strokeWidth="2.5"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </a>
    </div>
  )
}
function Deals({ round, pick }: { round: Round; pick: (i: number) => void }) {
  const [start, setStart] = useState(0)
  const move = (n: number) => setStart((s) => (s + n + goods.length) % goods.length)
  return (
    <section className="deals" aria-label="Example bulk deals">
      <div className="wrap deal-content">
        <h3>
          <i className="pulse" />
          <span>
            Live deals<small>Demo round</small>
          </span>
        </h3>
        <div className="items" aria-live="polite">
          {[0, 1, 2, 3].map((j) => {
            const i = (start + j) % goods.length
            const g = goods[i]
            return (
              <a key={start + '-' + i} href="#savings" onClick={() => pick(i)} className="deal">
                <Art i={i} />
                <div>
                  <strong>{g.name}</strong>
                  <div>
                    <b>{money(round.rates[i])}</b> <s>{money(g.retail)}</s>{' '}
                    <small>/{size(i)}</small>
                  </div>
                </div>
              </a>
            )
          })}
        </div>
        <div className="controls">
          <button className="circle" aria-label="Previous deal" onClick={() => move(-1)}>
            <ChevronLeft />
          </button>
          <button className="circle" aria-label="Next deal" onClick={() => move(1)}>
            <ChevronRight />
          </button>
        </div>
      </div>
    </section>
  )
}
const steps = [
  {
    title: 'Send your grocery list',
    body: 'Join your society’s buying round. Type your list in a message and review the matched items.',
    icon: MessageCircle,
  },
  {
    title: 'Unlock a lower price',
    body: 'The kirana sets quantity discounts. Each time the group reaches a threshold, everyone gets the better price.',
    icon: TrendingDown,
  },
  {
    title: 'Collect your order',
    body: 'The store packs a bag for each flat and delivers to your society. Pay the kirana directly for your share.',
    icon: PackageCheck,
  },
]
function How() {
  const [stage, set] = useState(0)
  const journey = useRef<HTMLElement>(null)
  useEffect(() => {
    const desktop = matchMedia(
      '(min-width: 980px) and (min-height: 740px) and (prefers-reduced-motion: no-preference)',
    )
    let previous = -1
    function advance() {
      if (!desktop.matches || !journey.current) return
      const { top, height } = journey.current.getBoundingClientRect()
      const progress = (80 - top) / (height - innerHeight + 80)
      const step = Math.max(0, Math.min(2, Math.floor(progress * 3)))
      if (step !== previous) {
        set(step)
        previous = step
      }
    }
    advance()
    window.addEventListener('scroll', advance, { passive: true })
    return () => window.removeEventListener('scroll', advance)
  }, [])
  const order = [1, 2, 0, 1, 0, 0]
  const { bill, savings } = aggregate(order)
  return (
    <section id="how" ref={journey}>
      <div className="wrap section split reveal">
        <div>
          <small className="kicker">How it works</small>
          <h2>
            One order for
            <br />
            the whole society.
          </h2>
          <div className="steps">
            {steps.map(({ title, body, icon: Icon }, i) => (
              <button key={title} onClick={() => set(i)} aria-expanded={stage === i}>
                <span className="icon-box">
                  <Icon />
                </span>
                <span>
                  <b>{title}</b>
                  {stage === i && <span>{body}</span>}
                </span>
                {stage === i ? <Minus /> : <Plus />}
              </button>
            ))}
          </div>
        </div>
        <div className="stage">
          <div className="example" key={stage}>
            {stage === 0 ? (
              <>
                <div className="message">
                  <Art i={6} />5 kg rice, 2 kg atta, 1 L milk
                </div>
                <b>Your cart</b>
                {[0, 1, 3].map((i) => (
                  <div key={i} className="line">
                    <Art i={i} />
                    {goods[i].name}
                    <b>{size(i, i === 1 ? 2 : 1)}</b>
                  </div>
                ))}
                <a className="btn" href="#app/resident">
                  Try a message <ArrowRight />
                </a>
              </>
            ) : stage === 1 ? (
              <>
                <Art i={0} />
                <h3>20 bags of basmati rice</h3>
                <h2>
                  <s>₹500</s> ₹440
                </h2>
                <p>Each flat saves ₹60 per bag.</p>
                <a href="#savings" className="btn">
                  See price tiers <ArrowRight />
                </a>
              </>
            ) : (
              <>
                <span className="icon-box">
                  <PackageCheck />
                </span>
                <h3>Flat D-301</h3>
                <p>Ready for collection at the main gate</p>
                <div className="line">
                  Retail price<b>{money(bill(order) + savings(order))}</b>
                </div>
                <div className="line">
                  Group price<b>{money(bill(order))}</b>
                </div>
                <div className="line">
                  You save<b>{money(savings(order))}</b>
                </div>
                <a className="btn" href="#app/coordinator">
                  View packing lists <ArrowRight />
                </a>
              </>
            )}
          </div>
          <div className="dots">
            {steps.map((s, i) => (
              <button
                key={i}
                aria-label={s.title}
                aria-pressed={stage === i}
                onClick={() => set(i)}
              />
            ))}
          </div>
        </div>
      </div>
    </section>
  )
}
function Calculator({ index, pick }: { index: number; pick: (i: number) => void }) {
  const [n, set] = useState(24)
  const g = goods[index],
    rate = price(index, n)
  return (
    <section id="savings" className="calc-section">
      <div className="wrap section split reveal">
        <div>
          <small className="kicker">Savings calculator</small>
          <h2>
            More neighbours.
            <br />
            <em>More savings.</em>
          </h2>
          <p>
            Choose a grocery item and move the slider to see what happens when each flat orders one
            pack.
          </p>
          <div className="choices">
            {goods.map((item, i) => (
              <button
                key={i}
                aria-label={item.name}
                aria-pressed={i === index}
                onClick={() => pick(i)}
              >
                <Art i={i} />
              </button>
            ))}
          </div>
          <small>Illustrative prices from a demo kirana.</small>
        </div>
        <div className="calculator">
          <div className="line">
            <Art i={index} />
            <div>
              <h3>{g.name}</h3>
              {size(index)} per flat
            </div>
            <div className="rate">
              <s>{money(g.retail)}</s>
              <b>
                <Amount value={rate} />
              </b>
            </div>
          </div>
          <div className="line">
            Flats buying together <b>{n}</b>
          </div>
          <input
            type="range"
            min="1"
            max="30"
            value={n}
            onChange={(e) => set(Number(e.target.value))}
            aria-label="Flats buying together"
            style={{
              background:
                'linear-gradient(to right,var(--green) ' + ((n - 1) / 29) * 100 + '%, #e5ede6 0)',
            }}
          />
          <div className="tiers">
            {tiers.map((t) => (
              <button key={t} onClick={() => set(t)}>
                {t} {t === 1 ? 'flat' : 'flats'}
              </button>
            ))}
          </div>
          <div className="total" aria-live="polite">
            <div>
              You save
              <b>
                <Amount value={g.retail - rate} />
              </b>
            </div>
            <div>
              Society saves
              <b>
                <Amount value={n * (g.retail - rate)} />
              </b>
            </div>
          </div>
        </div>
      </div>
    </section>
  )
}
const faq = [
  [
    'Who can start a buying round?',
    'A society coordinator opens a round with a local kirana and sets a cut-off time. Residents in the building join the same round and add their lists.',
  ],
  [
    'How are bulk prices decided?',
    'The kirana sets a price for each quantity tier. Once the combined order reaches that tier, the price applies to every pack of that product, including early orders.',
  ],
  [
    'What if the group misses a discount?',
    'You get the best tier reached when the round closes. Below the first discount, the regular retail price applies.',
  ],
  [
    'Who handles payment and delivery?',
    'The kirana receives one combined order and a packing list for each flat. The plan is for residents to pay the store directly by UPI or on delivery.',
  ],
  [
    'Can I place a real order today?',
    'This is a shared prototype. Try all three roles with sample details. Messages and confirmed orders are saved on the local server. No orders or payments are sent to a store.',
  ],
]
export default function Landing({ cart }: { cart: number[] }) {
  const [modal, show] = useState(false)
  const [index, pick] = useState(0)
  const round = aggregate(cart)
  useEffect(() => {
    const observer = new IntersectionObserver(
      (entries) =>
        entries.forEach((e) => {
          if (e.isIntersecting) {
            e.target.classList.add('visible')
            observer.unobserve(e.target)
          }
        }),
      { rootMargin: '0px 0px -5% 0px' },
    )
    document.querySelectorAll('.reveal').forEach((el) => observer.observe(el))
    return () => observer.disconnect()
  }, [])
  return (
    <>
      <Header open={() => show(true)} />
      <main>
        <div className="hero">
          <div className="wrap hero-layout">
            <div className="intro">
              <span className="tag">
                <UsersRound size={17} /> Community group buying
              </span>
              <h1>
                Good neighbours.
                <br />
                <em>
                  Better{' '}
                  <span>
                    prices
                    <svg aria-hidden viewBox="0 0 260 25" preserveAspectRatio="none">
                      <path
                        d="M4 19 Q90 -1 248 10 Q265 13 250 16 Q139 10 13 25 Q0 25 4 19"
                        fill="#a1df63"
                      />
                    </svg>
                  </span>
                  .
                </em>
              </h1>
              <p>
                The smarter way for an entire community to shop together and save on everyday
                groceries.
              </p>
              <div className="actions">
                <button className="btn" onClick={() => show(true)}>
                  Get started <ArrowRight />
                </button>
                <a href="#how" className="btn secondary">
                  <CirclePlay /> See how it works
                </a>
              </div>
            </div>
            <Neighbourhood round={round} />
          </div>
        </div>
        <Deals round={round} pick={pick} />
        <How />
        <Calculator index={index} pick={pick} />
        <section id="faq" className="wrap section split reveal">
          <div>
            <small className="kicker">FAQs</small>
            <h2>Good questions.</h2>
            <button className="btn" onClick={() => show(true)}>
              {document.querySelector('meta[name="society-accounts"]')
                ? 'Open Society Cart'
                : 'Explore the demo'}{' '}
              <ArrowDownRight />
            </button>
          </div>
          <div>
            {faq.map(([q, a]) => (
              <details key={q}>
                <summary>
                  {q}
                  <Plus />
                </summary>
                <p>{a}</p>
              </details>
            ))}
          </div>
        </section>
      </main>
      <footer>
        <div className="wrap">
          <Logo />
          <span>© 2026 Society Cart</span>
          <a href="#top">
            <House size={16} /> Back to top
          </a>
        </div>
      </footer>
      {modal && <Roles close={() => show(false)} />}
    </>
  )
}
