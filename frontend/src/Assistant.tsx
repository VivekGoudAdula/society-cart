import { catalogue, formatDualPrice, formatQty } from './catalog'
import { useState, useRef, useEffect } from 'react'
import { Check, Sparkles, Send, LoaderCircle, X, ArrowRight } from 'lucide-react'
import type { Room } from './community'
import { Art } from './Shared'
import { combine, type Extraction, type Match } from './grocery'
import { compile, tierProgress } from './buying'
import { money, sum } from './round'

const samples = [
  ['English', 'Please add 5 kg basmati rice, 2 kg atta and 1 L milk'],
  ['हिन्दी', 'मुझे दो किलो आटा और एक लीटर दूध चाहिए'],
  ['తెలుగు', 'నాకు రెండు లీటర్లు పాలు మరియు ఒక కిలో టమాటాలు కావాలి'],
  ['Hinglish', '2 packet atta aur 1 kg dal chahiye'],
]
const questions = {
  choose: [
    'Which product did you mean?',
    'कौन सा उत्पाद चाहिए?',
    'ఏ వస్తువు కావాలి?',
    'Kaunsa product chahiye?',
  ],
  missing: ['How many packs?', 'कितने पैकेट चाहिए?', 'ఎన్ని ప్యాకెట్లు కావాలి?', 'Kitne packet chahiye?'],
  size: [
    'That quantity is unavailable. Choose whole packs.',
    'पूरे पैकेट चुनें।',
    'పూర్తి ప్యాకెట్లు ఎంచుకోండి.',
    'Poore packet chunein.',
  ],
  unknown: [
    'Not in this catalogue. Replace or skip?',
    'दूसरा उत्पाद चुनें या छोड़ें।',
    'మరొకటి ఎంచుకోండి లేదా వదిలేయండి.',
    'Doosra item chunein ya skip karein.',
  ],
}
type Props = {
  room: Room
  initial: string
  initialResult?: Extraction
  limits: number[]
  apply: (counts: number[], unlisted?: Match[]) => void | Promise<void>
  onDismiss?: () => void
}
export default function Assistant({ room, initial, initialResult, limits, apply, onDismiss }: Props) {
  const { goods, size } = catalogue(room.shop.products)
  const [text, type] = useState(initial)
  const [loading, wait] = useState(false)
  const [result, set] = useState<Extraction | undefined>(initialResult)
  const [note, notify] = useState('')
  const form = useRef<HTMLFormElement>(null)
  useEffect(() => {
    if (initial) form.current?.scrollIntoView({ block: 'nearest' })
  }, [])
  const lang = /[\u0900-\u097f]/.test(text)
    ? 1
    : /[\u0c00-\u0c7f]/.test(text)
      ? 2
      : /aur|chahiye|doodh|mujhe|dena/i.test(text)
        ? 3
        : 0
  async function match() {
    if (!text.trim() || loading) return
    notify('')
    wait(true)
    try {
      const response = await fetch('/api/room', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'extract', code: room.code, token: room.token, text }),
        signal: AbortSignal.timeout(19000),
      })
      const data = await response.json()
      if (!response.ok) {
        notify(data.error)
        return
      }
      if (!data.items.length) {
        notify('No groceries found. Try a product and quantity.')
        return
      }
      set(data)
    } catch {
      notify('Could not reach the shop. Your bag is unchanged. Try again.')
    } finally {
      wait(false)
    }
  }
  const { baseCounts: roundBaseCounts } = compile(room.members, room.round.rates, goods)
  const rows = result?.items || []
  const catalogueRows = rows.filter((r) => !(r.issue === 'unknown' && r.product < 0))
  const unlistedRows = rows.filter((r) => r.issue === 'unknown' && r.product < 0)
  const counts = combine(catalogueRows, goods)
  const canSubmit = Boolean(counts && (sum(counts) > 0 || unlistedRows.length > 0))
  const over = counts?.findIndex((n, i) => n > limits[i]) ?? -1
  function change(i: number, m?: Match) {
    if (!result) return
    const items = rows.flatMap((row, j) => (j !== i ? [row] : m ? [m] : []))
    if (items.length) set({ ...result, items })
    else {
      set(undefined)
      onDismiss?.()
    }
  }
  return (
    <form
      ref={form}
      className="panel ai"
      onSubmit={(e) => {
        e.preventDefault()
        if (!result) match()
      }}
    >
      {!onDismiss && (
        <div className="ai-head">
          <span className="icon-box">
            <Sparkles />
          </span>
          <div>
            <h3>Grocery assistant</h3>
            <small>
              {room.rehearsal
                ? 'Practice list · Local catalogue matching'
                : 'Private list · Sent to Groq for matching'}
            </small>
          </div>
        </div>
      )}
      {!result ? (
        <>
          <div className="composer">
            <textarea
              aria-label="Grocery message"
              disabled={loading}
              value={text}
              maxLength={600}
              rows={2}
              onChange={(e) => {
                type(e.target.value)
                notify('')
              }}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault()
                  match()
                }
              }}
              placeholder="Tell me what you need, in any of four languages…"
            />
            <button
              className="circle"
              aria-label="Match grocery list"
              disabled={loading || !text.trim()}
            >
              {loading ? <LoaderCircle className="spin" /> : <Send />}
            </button>
          </div>
          <div className="suggestions">
            {samples.map(([label, s]) => (
              <button
                key={label}
                type="button"
                disabled={loading}
                onClick={() => {
                  type(s)
                  notify('')
                }}
              >
                {label}
              </button>
            ))}
          </div>
          <p role="status">{loading ? 'Checking ' + room.store + '’s catalogue…' : note}</p>
        </>
      ) : (
        <>
          {!onDismiss && <div className="quote">{text}</div>}
          <small>
            {result.mode === 'groq'
              ? 'Matched with Groq'
              : result.mode === 'local'
                ? room.rehearsal ? 'Private demo · Local matching' : 'Local matching · Groq not configured'
                : 'Groq unavailable · Local matching'}{' '}
            · Check every item before adding
          </small>
          {rows.map((row, i) => {
            const { product: id, issue, packs } = row
            const isUnlisted = issue === 'unknown' && id < 0
            const valid = id >= 0 && packs > 0 && packs <= limits[id]
            const sub = row.substitute !== undefined ? goods[row.substitute] : undefined
            return (
              <div key={i} className={'match ' + (issue || row.stockState === 'low_or_out_of_stock' ? 'clarify' : '')}>
                <div className="match-title">
                  {goods[id] && <Art product i={id} />}
                  <div>
                    <b>{row.source}</b>
                    <small>
                      {isUnlisted
                        ? `Not in catalogue · Will ask store (${row.requestedQuantity ?? 1} ${row.requestedUnit ?? 'pc'} ${row.itemName ?? ''})`
                        : row.stockState === 'low_or_out_of_stock'
                          ? limits[id] > 0
                            ? `Only ${limits[id]} left in stock`
                            : 'Out of stock'
                          : issue
                            ? questions[issue][lang]
                            : goods[id].name + ' · ' + size(id, packs)}
                    </small>
                  </div>
                  <button type="button" aria-label={'Skip ' + row.source} onClick={() => change(i)}>
                    <X size={17} /> Skip
                  </button>
                </div>
                {!!row.candidates?.length && (
                  <div className="candidate-chips">
                    <span>Did you mean:</span>
                    {row.candidates.map((cid) => {
                      const prog = tierProgress(goods[cid], roundBaseCounts[cid] || 0)
                      return (
                        <button
                          key={cid}
                          type="button"
                          onClick={() =>
                            change(i, {
                              ...row,
                              product: cid,
                              issue: row.packs > 0 ? '' : 'missing',
                              candidates: undefined,
                            })
                          }
                        >
                          {goods[cid].name} · {formatDualPrice(prog.currentRate, goods[cid], money)}
                          {prog.nextTier ? ` (${formatQty(prog.remaining, prog.baseUnit)} → ${money(prog.nextTier.rate)}/${prog.baseUnit})` : ''}
                        </button>
                      )
                    })}
                  </div>
                )}
                {row.stockState === 'low_or_out_of_stock' && sub && row.substitute !== undefined && (
                  <div className="candidate-chips">
                    <span>Substitute in {sub.category}:</span>
                    <button
                      type="button"
                      onClick={() =>
                        change(i, {
                          ...row,
                          product: row.substitute!,
                          packs: Math.min(row.packs || 1, limits[row.substitute!]),
                          issue: '',
                          stockState: 'matched',
                          substitute: undefined,
                        })
                      }
                    >
                      Switch to {sub.name} (₹{sub.retail})
                    </button>
                  </div>
                )}
                <div className="answers">
                  <select
                    aria-label={'Product for ' + row.source}
                    value={id}
                    onChange={(e) =>
                      change(i, {
                        ...row,
                        product: Number(e.target.value),
                        issue: 'missing',
                        packs: 0,
                        candidates: undefined,
                        stockState: 'matched',
                      })
                    }
                  >
                    <option value={-1}>
                      {isUnlisted ? 'Request from store (unlisted)' : 'Choose product'}
                    </option>
                    {goods.map(
                      (g, j) =>
                        g.active && (
                          <option key={j} value={j} disabled={limits[j] === 0}>
                            {g.name} · {size(j)}
                            {!limits[j] ? ' · Sold out' : ''}
                          </option>
                        ),
                    )}
                  </select>
                  <select
                    aria-label={'Packs for ' + row.source}
                    disabled={id < 0}
                    value={valid ? packs : 0}
                    onChange={(e) =>
                      change(i, {
                        ...row,
                        packs: Number(e.target.value),
                        issue: issue && issue !== 'choose' && issue !== 'missing' ? '' : '',
                        stockState: 'matched',
                      })
                    }
                  >
                    <option disabled value={0}>
                      Packs
                    </option>
                    {Array.from({ length: Math.min(999, limits[id] || 0) }, (_, n) => (
                      <option key={n} value={n + 1}>
                        {n + 1} {n ? 'packs' : 'pack'}
                      </option>
                    ))}
                  </select>
                </div>
                {id >= 0 && (!limits[id] || packs > limits[id]) && (
                  <small>
                    {limits[id]
                      ? 'Only ' + limits[id] + ' additional packs available.'
                      : 'No stock left. Choose a substitute or skip.'}
                  </small>
                )}
                {issue && !isUnlisted && valid && (
                  <button
                    className="resolve"
                    type="button"
                    onClick={() => change(i, { ...row, issue: '', stockState: 'matched' })}
                  >
                    <Check size={17} /> Use {packs} × {goods[id].name} ({size(id)})
                  </button>
                )}
              </div>
            )
          })}
          {over >= 0 && (
            <p role="alert">
              Only {limits[over]} more packs of {goods[over].name} available. Reduce the combined
              quantity.
            </p>
          )}
          <div className="review-actions">
            <button type="button" onClick={() => { set(undefined); onDismiss?.() }}>
              {onDismiss ? 'Cancel' : 'Edit message'}
            </button>
            <button
              type="button"
              className="btn"
              disabled={!canSubmit || over >= 0}
              onClick={async () => {
                if (counts && canSubmit && over < 0) {
                  await apply(counts, unlistedRows)
                  type('')
                  set(undefined)
                  onDismiss?.()
                  notify('Added ' + sum(counts) + ' packs. Review your bag to confirm the order.')
                }
              }}
            >
              {unlistedRows.length && !sum(counts || []) ? 'Send request to store' : 'Add to bag'} <ArrowRight />
            </button>
          </div>
        </>
      )}
    </form>
  )
}
