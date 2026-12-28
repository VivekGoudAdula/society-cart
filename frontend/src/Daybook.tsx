import { useEffect, useState } from 'react'
import { Check, Pencil, Trash2 } from 'lucide-react'
import { VoiceButton } from './VoiceButton'
import {
  istDateKey,
  last7DaysSeries,
  summarizeDaybook,
  type DaybookEntry,
  type DaybookType,
} from './daybookModel'
import { daybookLabels, type MerchantLanguage } from './merchantLanguage'
import { money } from './round'

type DraftItem = {
  key: string
  type: DaybookType
  amount: string
  category: string
  note: string
  source: 'voice' | 'manual'
  editing: boolean
  corrects_entry_id?: string
}

async function api(body: Record<string, unknown>) {
  const r = await fetch('/api/ledger', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const data = await r.json()
  if (!r.ok) throw Error(data.error || 'Request failed.')
  return data
}

const ENTRY_TYPES: DaybookType[] = ['sale_cash', 'sale_upi', 'expense', 'purchase']

/** Merchant-only daily cashbook with voice/Groq multi-entry capture, confirmation card, immutable corrections, and 7-day net chart. */
export default function Daybook({ language, shop }: { language: MerchantLanguage; shop: string }) {
  const t = daybookLabels[language]
  const [date, setDate] = useState(() => istDateKey())
  const [entries, setEntries] = useState<DaybookEntry[]>([])
  const [text, setText] = useState('')
  const [drafts, setDrafts] = useState<DraftItem[]>([])
  const [manualType, setManualType] = useState<DaybookType>('sale_cash')
  const [manualAmount, setManualAmount] = useState('')
  const [manualCategory, setManualCategory] = useState('')
  const [manualNote, setManualNote] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')

  async function load() {
    const data = await api({ action: 'daybookList' })
    setEntries(data.entries || [])
  }

  useEffect(() => {
    load().catch((e) => setError((e as Error).message))
  }, [])

  async function parseText(input: string, source: 'voice' | 'manual') {
    const clean = input.trim()
    if (!clean || busy) return
    setText(clean)
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const res = await api({ action: 'daybookExtract', text: clean })
      setDrafts(
        (res.entries || []).map((row: { type: DaybookType; amount: number; category?: string; note?: string }) => ({
          key: crypto.randomUUID(),
          type: row.type,
          amount: String(row.amount),
          category: row.category || '',
          note: row.note || '',
          source,
          editing: false,
        })),
      )
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  async function confirmAll() {
    if (!drafts.length || busy) return
    setError('')
    setNotice('')
    const prepared = []
    for (const d of drafts) {
      const amount = Number(d.amount)
      if (!Number.isSafeInteger(amount) || amount <= 0 || amount > 10000000) {
        setError(t.positiveAmountError)
        return
      }
      prepared.push({
        id: d.key,
        type: d.type,
        amount,
        category: d.category.trim(),
        note: d.note.trim(),
        source: d.source,
        date,
        ...(d.corrects_entry_id ? { corrects_entry_id: d.corrects_entry_id } : {}),
      })
    }
    setBusy(true)
    try {
      await api({ action: 'daybookSave', confirmed: true, entries: prepared })
      setDrafts([])
      setText('')
      setManualAmount('')
      setManualCategory('')
      setManualNote('')
      setNotice(t.savedNotice)
      await load()
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setBusy(false)
    }
  }

  const summary = summarizeDaybook(entries, date)
  const series = last7DaysSeries(entries, date)
  const maxAbs = Math.max(1, ...series.map((d) => Math.abs(d.net)))

  return (
    <section className="panel simple-list">
      <div className="section-head">
        <div>
          <small>{shop} · {t.privateNote}</small>
          <h2>{t.title}</h2>
        </div>
        <label style={{ display: 'grid', gap: 4, fontSize: 13, fontWeight: 700, color: 'var(--muted)' }}>
          {t.dateLabel}
          <input type="date" value={date} onChange={(e) => setDate(e.target.value)} />
        </label>
      </div>

      {error && <p className="tier-warn" role="alert">{error}</p>}
      {notice && <p role="status">{notice}</p>}

      <div className="merchant-metrics">
        <div><small>{t.cashIn}</small><b>{money(summary.cashIn)}</b></div>
        <div><small>{t.upiIn}</small><b>{money(summary.upiIn)}</b></div>
        <div>
          <small>{t.expenses}</small>
          <b>{money(summary.expenses)}</b>
          {summary.purchases > 0 && <small>{t.purchases}: {money(summary.purchases)}</small>}
        </div>
        <div>
          <small>{t.net}</small>
          <b className={summary.net < 0 ? 'daybook-neg' : 'line-saved'}>
            {summary.net < 0 ? '−' + money(Math.abs(summary.net)) : money(summary.net)}
          </b>
        </div>
      </div>

      <fieldset disabled={busy || drafts.length > 0}>
        <div className="simple-form">
          <label style={{ flex: '1 1 260px' }}>
            {t.describeLabel}
            <input
              value={text}
              maxLength={500}
              placeholder={t.describePlaceholder}
              onChange={(e) => setText(e.target.value)}
            />
          </label>
          <VoiceButton language={language} onTranscript={(v) => parseText(v, 'voice')} />
          <button type="button" onClick={() => parseText(text, 'manual')}>{t.understand}</button>
        </div>

        <details>
          <summary>{t.manualTitle}</summary>
          <form
            className="simple-form"
            onSubmit={(e) => {
              e.preventDefault()
              const n = Number(manualAmount)
              if (!Number.isSafeInteger(n) || n <= 0) {
                setError(t.positiveAmountError)
                return
              }
              setError('')
              setDrafts([
                {
                  key: crypto.randomUUID(),
                  type: manualType,
                  amount: String(n),
                  category: manualCategory.trim(),
                  note: manualNote.trim(),
                  source: 'manual',
                  editing: false,
                },
              ])
            }}
          >
            <label>
              {t.typeLabel}
              <select value={manualType} onChange={(e) => setManualType(e.target.value as DaybookType)}>
                {ENTRY_TYPES.map((et) => <option key={et} value={et}>{t.types[et]}</option>)}
              </select>
            </label>
            <label>
              {t.amountLabel}
              <input type="number" min="1" max="10000000" required value={manualAmount} onChange={(e) => setManualAmount(e.target.value)} />
            </label>
            <label>
              {t.categoryLabel}
              <input maxLength={40} value={manualCategory} onChange={(e) => setManualCategory(e.target.value)} />
            </label>
            <label>
              {t.noteLabel}
              <input maxLength={160} value={manualNote} onChange={(e) => setManualNote(e.target.value)} />
            </label>
            <button className="btn">{t.reviewEntry}</button>
          </form>
        </details>
      </fieldset>

      {!!drafts.length && (
        <div className="payment-choice">
          <strong>{t.confirmTitle}</strong>
          <small>{t.confirmSub}</small>
          {drafts.map((row, idx) => (
            <div className="daybook-draft-row" key={row.key}>
              {row.editing ? (
                <div className="simple-form" style={{ margin: '6px 0', width: '100%' }}>
                  <label>
                    {t.typeLabel}
                    <select value={row.type} onChange={(e) => setDrafts((prev) => prev.map((d, j) => (j === idx ? { ...d, type: e.target.value as DaybookType } : d)))}>
                      {ENTRY_TYPES.map((et) => <option key={et} value={et}>{t.types[et]}</option>)}
                    </select>
                  </label>
                  <label>
                    {t.amountLabel}
                    <input type="number" min="1" max="10000000" value={row.amount} onChange={(e) => setDrafts((prev) => prev.map((d, j) => (j === idx ? { ...d, amount: e.target.value } : d)))} />
                  </label>
                  <label>
                    {t.noteLabel}
                    <input maxLength={160} value={row.note} onChange={(e) => setDrafts((prev) => prev.map((d, j) => (j === idx ? { ...d, note: e.target.value } : d)))} />
                  </label>
                  <button type="button" onClick={() => setDrafts((prev) => prev.map((d, j) => (j === idx ? { ...d, editing: false } : d)))}>{t.doneRow}</button>
                </div>
              ) : (
                <div className="line" style={{ width: '100%' }}>
                  <span>
                    <span className={'status-tag ' + (row.type.startsWith('sale_') ? 'confirmed' : 'unlisted')}>
                      {t.types[row.type]}
                    </span>
                    <strong>{money(Math.max(0, Number(row.amount) || 0))}</strong>
                    <small>{row.note || row.category}{row.corrects_entry_id ? ` · ${t.correctionTag}` : ''}</small>
                  </span>
                  <span className="inline-actions" style={{ marginTop: 0 }}>
                    <button type="button" onClick={() => setDrafts((prev) => prev.map((d, j) => (j === idx ? { ...d, editing: true } : d)))}><Pencil size={14} /> {t.editRow}</button>
                    <button type="button" className="danger-link" onClick={() => setDrafts((prev) => prev.filter((_, j) => j !== idx))}><Trash2 size={14} /> {t.removeRow}</button>
                  </span>
                </div>
              )}
            </div>
          ))}
          <div className="inline-actions">
            <button type="button" className="btn" disabled={busy} onClick={confirmAll}><Check size={16} /> {t.confirmAll}</button>
            <button type="button" disabled={busy} onClick={() => { setDrafts([]); setError('') }}>{t.cancel}</button>
          </div>
        </div>
      )}

      <h3>{t.entriesTitle} {date}</h3>
      {!summary.rows.length ? (
        <p>{t.noEntries}</p>
      ) : (
        summary.rows.map((entry) => {
          const isSuperseded = summary.superseded.has(entry.id)
          return (
            <div className={'line' + (isSuperseded ? ' superseded-row' : '')} key={entry.id}>
              <span>
                <span className={'status-tag ' + (entry.type.startsWith('sale_') ? 'confirmed' : 'unlisted')}>
                  {t.types[entry.type]}
                </span>
                <strong>{money(entry.amount)}</strong>
                {entry.isDemo && <span className="demo-tag">Demo</span>}
                {entry.note && <span>{entry.note}</span>}
                <small>
                  {t.sources[entry.source]}
                  {entry.category ? ` · ${entry.category}` : ''}
                  {entry.corrects_entry_id ? ` · ${t.correctionTag}` : ''}
                  {isSuperseded ? ` · ${t.correctedTag}` : ''}
                </small>
              </span>
              {!isSuperseded && !['round', 'khata'].includes(entry.source) && (
                <button
                  type="button"
                  onClick={() => {
                    setError('')
                    setDrafts([
                      {
                        key: crypto.randomUUID(),
                        type: entry.type,
                        amount: String(entry.amount),
                        category: entry.category || '',
                        note: entry.note ? `${entry.note} (correction)` : 'Correction',
                        source: 'manual',
                        editing: true,
                        corrects_entry_id: entry.id,
                      },
                    ])
                  }}
                >
                  {t.correct}
                </button>
              )}
            </div>
          )
        })
      )}

      <h3>{t.chartTitle}</h3>
      <div className="insights-bars" role="img" aria-label={t.chartTitle}>
        {series.map((day) => (
          <div className="insights-bar-col" key={day.date}>
            <small className={day.net < 0 ? 'daybook-neg' : ''}>
              {day.net < 0 ? '−' + money(Math.abs(day.net)) : money(day.net)}
            </small>
            <div className="insights-bar-track">
              <span
                className={day.net < 0 ? 'daybook-neg-bar' : ''}
                style={{ height: (day.net === 0 ? 4 : Math.max(8, Math.round((Math.abs(day.net) / maxAbs) * 100))) + '%' }}
              />
            </div>
            <small>{day.label}</small>
          </div>
        ))}
      </div>
    </section>
  )
}
