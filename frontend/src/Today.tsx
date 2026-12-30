import { useEffect, useState } from 'react'
import { SendBill } from './Bills'
import {
  AlertTriangle,
  ArrowRight,
  BellRing,
  Clock,
  Copy,
  Download,
  IndianRupee,
  PackageCheck,
  QrCode as QrIcon,
  Share2,
  ShoppingCart,
  TrendingUp,
} from 'lucide-react'
import { formatCountdown, type TodaySummary } from './todayModel'
import { compile } from './buying'
import { productBase } from './catalog'
import type { Room } from './community'
import {
  merchantLabels,
  publicStoreLabels,
  todayLabels,
  type MerchantLanguage,
  type MerchantPage,
} from './merchantLanguage'
import { QrCode } from './qr'
import { money } from './round'

type Props = {
  room: Room
  accountName?: string
  language: MerchantLanguage
  storeSlug: string
  slugDraft: string
  setSlugDraft: (slug: string) => void
  onSaveSlug: (e: React.FormEvent) => Promise<void>
  linkStatus: string
  setLinkStatus: (msg: string) => void
  onOpenPoster: () => void
  busy: boolean
  unlistedCount: number
  onNavigate: (page: MerchantPage, societyCode?: string) => void
  onDemoChange?: () => Promise<void> | void
}

/** Derive a safe local fallback when running outside authenticated Mongo mode. */
function fallbackSummary(room: Room, unlistedCount: number, now: number): TodaySummary {
  const { round, shop } = room
  const goods = round.catalog ?? shop.products
  const compiled = compile(round.orders ?? room.members, round.rates, goods)
  const lowStock = shop.products
    .map((p, index) => {
      const { baseUnit, packSize } = productBase(p)
      const neededPacks = Number((compiled.counts[index] || 0).toFixed(2))
      const remainingPacks = Number((p.stock - neededPacks).toFixed(2))
      const threshold = typeof p.threshold === 'number' && p.threshold >= 0 ? p.threshold : 5
      const belowDemand = neededPacks * packSize > p.stock * packSize
      const belowThreshold = threshold > 0 ? remainingPacks <= threshold : p.stock <= 0
      return {
        active: p.active,
        row: {
          name: p.name,
          unit: baseUnit,
          stockPacks: p.stock,
          neededPacks,
          remainingPacks,
          threshold,
          belowDemand,
        },
        keep: belowDemand || p.stock <= 0 || belowThreshold,
      }
    })
    .filter((entry) => entry.active && entry.keep)
    .map((entry) => entry.row)

  return {
    today: new Date(now + 19800000).toISOString().slice(0, 10),
    slug: '',
    collections: { daybookCash: 0, daybookUpi: 0, khataReceived: 0, total: 0 },
    rounds: {
      pendingDeliveries:
        round.status === 'Closed' && compiled.flats.length > 0
          ? [{ code: room.code, society: room.name, title: round.title, flatsPending: compiled.flats.length }]
          : [],
      pendingPublicDeliveries: 0,
      closingSoon:
        round.status === 'Open' && round.deadline > now
          ? [{ code: room.code, society: room.name, title: round.title, deadline: round.deadline, flatsCount: compiled.flats.length }]
          : [],
    },
    lowStock,
    udhaar: { outstanding: 0, remindersDueCount: 0, topOverdue: [], upi: '' },
    needsResponse: { unlistedCount, newPublicOrdersCount: 0, total: unlistedCount },
    reorder: { itemsToBuy: 0, estimatedCost: 0, hasCosts: false },
    insightsSummary: { weekRevenue: 0, allTimeRevenue: 0, margin: null, marginPercent: null, completedRounds: 0 },
  }
}

export default function Today({
  room,
  accountName,
  language,
  storeSlug,
  slugDraft,
  setSlugDraft,
  onSaveSlug,
  linkStatus,
  setLinkStatus,
  onOpenPoster,
  busy,
  unlistedCount,
  onNavigate,
  onDemoChange,
}: Props) {
  const labels = merchantLabels[language]
  const t = todayLabels[language]
  const tPub = publicStoreLabels[language]
  const [summary, setSummary] = useState<TodaySummary | null>(null)
  const [now, setNow] = useState(() => Date.now())
  const [copiedNotice, setCopiedNotice] = useState('')
  const [demoBusy, setDemoBusy] = useState(false)
  const [demoNotice, setDemoNotice] = useState('')

  const merchantName =
    (accountName || room.members.find((m) => m.merchant)?.name || room.store || 'Owner')
      .trim()
      .split(/\s+/)[0] || 'Owner'

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), 30000)
    return () => window.clearInterval(timer)
  }, [])

  async function refreshToday() {
    if (!room.access?.includes('merchant')) return
    try {
      const res = await fetch('/api/ledger', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'today' }),
      })
      if (!res.ok) return
      const data = (await res.json()) as TodaySummary
      setSummary(data)
    } catch {
      /* Fallback view still displays room-derived metrics while offline. */
    }
  }

  useEffect(() => {
    refreshToday()
  }, [room.token, room.version, room.sharedVersion])

  async function runDemoAction(action: 'loadDemo' | 'clearDemo') {
    if (demoBusy) return
    setDemoBusy(true)
    setDemoNotice('')
    try {
      const res = await fetch('/api/ledger', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action }),
      })
      const payload = await res.json()
      if (!res.ok) throw Error(payload.error || 'Request failed.')
      await Promise.all([refreshToday(), onDemoChange?.()])
      setDemoNotice(action === 'loadDemo' ? t.demoLoadedNotice : t.demoClearedNotice)
    } catch (err) {
      setDemoNotice((err as Error).message)
    } finally {
      setDemoBusy(false)
    }
  }

  const data = summary ?? fallbackSummary(room, unlistedCount, now)
  const effectiveSlug = summary?.slug || storeSlug
  const storeUrl = effectiveSlug ? publicStoreLink(effectiveSlug) : ''
  const deliveriesTargetCode = data.rounds.pendingDeliveries[0]?.code
  const deliveriesTargetPage: MerchantPage =
    data.rounds.pendingDeliveries.length === 0 &&
    (data.rounds.pendingPublicDeliveries > 0 || data.rounds.closingSoon.length > 0)
      ? 'rounds'
      : 'fulfilment'

  return (
    <section className="panel simple-list today-screen">
      <div className="today-header">
        <div>
          <small>{room.store} {room.isDemo && <span className="demo-tag">{t.demoTag}</span>}</small>
          <h2>{t.greeting(merchantName)}</h2>
        </div>
        <span className="today-store-pill">
          {t.storeCodeLabel} <strong>{room.storeCode || room.code}</strong>
        </span>
      </div>

      <div className="today-grid">
        {/* 1. Today's collections */}
        <article className="today-card">
          <button
            type="button"
            className="today-card-head"
            onClick={() => onNavigate('daybook')}
          >
            <span className="today-card-title">
              <IndianRupee size={17} /> {t.collectionsTitle}
            </span>
            <ArrowRight size={16} />
          </button>
          {data.collections.total > 0 || data.collections.khataReceived > 0 ? (
            <>
              <strong className="today-metric">{money(data.collections.total)}</strong>
              <small className="today-subline">
                {t.cashLabel} {money(data.collections.daybookCash)} · {t.upiLabel}{' '}
                {money(data.collections.daybookUpi)} · {t.khataReceivedLabel}{' '}
                {money(data.collections.khataReceived)}
              </small>
            </>
          ) : (
            <p className="today-empty">{t.noCollections}</p>
          )}
          <div className="collection-actions">
            <button type="button" className="today-link-btn" onClick={() => onNavigate('daybook')}>
              {labels.daybook} <ArrowRight size={14} />
            </button>
            <SendBill/>
          </div>
        </article>

        {/* 2. Pending deliveries and rounds closing soon */}
        <article className="today-card">
          <button
            type="button"
            className="today-card-head"
            onClick={() => onNavigate(deliveriesTargetPage, deliveriesTargetCode)}
          >
            <span className="today-card-title">
              <PackageCheck size={17} /> {t.deliveriesTitle}
            </span>
            <ArrowRight size={16} />
          </button>
          {!data.rounds.pendingDeliveries.length &&
          data.rounds.pendingPublicDeliveries === 0 &&
          !data.rounds.closingSoon.length ? (
            <p className="today-empty">{t.noDeliveries}</p>
          ) : (
            <div className="today-list">
              {data.rounds.pendingDeliveries.slice(0, 2).map((d) => (
                <div className="today-row" key={d.code}>
                  <span>
                    <strong>{d.society}</strong> {d.isDemo && <span className="demo-tag">{t.demoTag}</span>} · {t.flatsPending(d.flatsPending)}
                  </span>
                  <button
                    type="button"
                    className="today-chip-btn"
                    onClick={() => onNavigate('fulfilment', d.code)}
                  >
                    {labels.fulfilment}
                  </button>
                </div>
              ))}
              {data.rounds.pendingPublicDeliveries > 0 && (
                <div className="today-row">
                  <span>{t.publicOrdersPending(data.rounds.pendingPublicDeliveries)}</span>
                  <button
                    type="button"
                    className="today-chip-btn"
                    onClick={() => onNavigate('rounds')}
                  >
                    {labels.rounds}
                  </button>
                </div>
              )}
              {data.rounds.closingSoon.slice(0, 3).map((r) => {
                const soon = r.deadline - now <= 86400000
                const countdown = formatCountdown(r.deadline, now, t.closingNow)
                return (
                  <div className="today-row" key={r.code}>
                    <span>
                      <strong>{r.society}</strong> {r.isDemo && <span className="demo-tag">{t.demoTag}</span>} · {r.title}
                    </span>
                    <span className={soon ? 'today-countdown urgent' : 'today-countdown'}>
                      <Clock size={12} /> {t.closingIn(countdown)}
                    </span>
                  </div>
                )
              })}
            </div>
          )}
          <button
            type="button"
            className="today-link-btn"
            onClick={() => onNavigate(deliveriesTargetPage, deliveriesTargetCode)}
          >
            {deliveriesTargetPage === 'fulfilment' ? labels.fulfilment : labels.rounds}{' '}
            <ArrowRight size={14} />
          </button>
        </article>

        {/* 3. Low-stock items */}
        <article className="today-card">
          <button
            type="button"
            className="today-card-head"
            onClick={() => onNavigate('stock')}
          >
            <span className="today-card-title">
              <AlertTriangle size={17} /> {t.lowStockTitle}
            </span>
            <ArrowRight size={16} />
          </button>
          {!data.lowStock.length ? (
            <p className="today-empty">{t.allStockOk}</p>
          ) : (
            <>
              <strong className="today-metric warning">
                {t.lowStockCount(data.lowStock.length)}
              </strong>
              <div className="today-list">
                {data.lowStock.slice(0, 3).map((item) => (
                  <div className="today-row" key={item.name}>
                    <span>
                      <strong>{item.name}</strong>
                      <small>
                        {item.belowDemand
                          ? t.needDemandDetail(item.neededPacks, item.threshold)
                          : t.thresholdDetail(item.threshold)}
                      </small>
                    </span>
                    <span className="status-tag unlisted">{t.packsLeft(item.remainingPacks)}</span>
                  </div>
                ))}
              </div>
            </>
          )}
          <button type="button" className="today-link-btn" onClick={() => onNavigate('stock')}>
            {labels.stock} <ArrowRight size={14} />
          </button>
        </article>

        {/* 4. Udhaar outstanding total + top 3 overdue + Remind shortcut */}
        <article className="today-card">
          <button
            type="button"
            className="today-card-head"
            onClick={() => onNavigate('khata')}
          >
            <span className="today-card-title">
              <BellRing size={17} /> {t.udhaarTitle}
            </span>
            {data.udhaar.remindersDueCount > 0 ? (
              <span className="today-pill">{t.remindersDue(data.udhaar.remindersDueCount)}</span>
            ) : (
              <ArrowRight size={16} />
            )}
          </button>
          <strong className="today-metric">{money(data.udhaar.outstanding)}</strong>
          {!data.udhaar.topOverdue.length ? (
            <p className="today-empty">{t.noUdhaar}</p>
          ) : (
            <div className="today-list">
              {data.udhaar.topOverdue.map((cust) => (
                <div className="today-row" key={cust._id}>
                  <span>
                    <strong>{cust.name}</strong> {cust.isDemo && <span className="demo-tag">{t.demoTag}</span>} · {money(cust.balance)}{' '}
                    <small>{t.overdueFor(cust.days)}</small>
                  </span>
                  {cust.whatsappUrl ? (
                    <a
                      className="btn secondary reminder-btn"
                      href={cust.whatsappUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      {t.remind}
                    </a>
                  ) : (
                    <button
                      type="button"
                      className="today-chip-btn"
                      onClick={() =>
                        navigator.clipboard
                          .writeText(cust.reminderText)
                          .then(() => setCopiedNotice(t.copiedFor(cust.name)), () => {})
                      }
                    >
                      {t.copyMessage}
                    </button>
                  )}
                </div>
              ))}
              {copiedNotice && <small role="status">{copiedNotice}</small>}
            </div>
          )}
          <button type="button" className="today-link-btn" onClick={() => onNavigate('khata')}>
            {labels.khata} <ArrowRight size={14} />
          </button>
        </article>

        {/* 5. Needs your response */}
        <article className="today-card">
          <button
            type="button"
            className="today-card-head"
            onClick={() => onNavigate('rounds')}
          >
            <span className="today-card-title">
              <BellRing size={17} /> {t.needsResponseTitle}
            </span>
            {data.needsResponse.total > 0 ? (
              <span className="today-pill alert">{data.needsResponse.total}</span>
            ) : (
              <ArrowRight size={16} />
            )}
          </button>
          {data.needsResponse.total === 0 ? (
            <p className="today-empty">{t.allCaughtUp}</p>
          ) : (
            <div className="today-list">
              {data.needsResponse.unlistedCount > 0 && (
                <div className="today-row">
                  <span>{t.unlistedWaiting(data.needsResponse.unlistedCount)}</span>
                  <span className="status-tag unlisted">{data.needsResponse.unlistedCount}</span>
                </div>
              )}
              {data.needsResponse.newPublicOrdersCount > 0 && (
                <div className="today-row">
                  <span>{t.newPublicOrders(data.needsResponse.newPublicOrdersCount)}</span>
                  <span className="status-tag unlisted">
                    {data.needsResponse.newPublicOrdersCount}
                  </span>
                </div>
              )}
            </div>
          )}
          <button type="button" className="today-link-btn" onClick={() => onNavigate('rounds')}>
            {labels.rounds} <ArrowRight size={14} />
          </button>
        </article>

        {/* 6. Reorder summary */}
        <article className="today-card">
          <button
            type="button"
            className="today-card-head"
            onClick={() => onNavigate('reorder')}
          >
            <span className="today-card-title">
              <ShoppingCart size={17} /> {t.reorderTitle}
            </span>
            <ArrowRight size={16} />
          </button>
          {data.reorder.itemsToBuy === 0 ? (
            <p className="today-empty">{t.reorderEmpty}</p>
          ) : (
            <>
              <strong className="today-metric">{t.itemsToBuy(data.reorder.itemsToBuy)}</strong>
              <small className="today-subline">
                {data.reorder.hasCosts
                  ? `${t.estCostLabel}: ${money(data.reorder.estimatedCost)}`
                  : t.costNotSet}
              </small>
            </>
          )}
          <button type="button" className="today-link-btn" onClick={() => onNavigate('reorder')}>
            {labels.reorder} <ArrowRight size={14} />
          </button>
        </article>

        {/* 8. How is my shop doing (Insights one-line summary) */}
        <article className="today-card today-card-wide">
          <button
            type="button"
            className="today-card-head"
            onClick={() => onNavigate('insights')}
          >
            <span className="today-card-title">
              <TrendingUp size={17} /> {t.shopDoingTitle}
            </span>
            <ArrowRight size={16} />
          </button>
          {data.insightsSummary.weekRevenue > 0 ? (
            <p className="today-insights-line">
              {t.weekSummaryLine(
                money(data.insightsSummary.weekRevenue),
                data.insightsSummary.margin !== null
                  ? money(data.insightsSummary.margin)
                  : null,
                data.insightsSummary.marginPercent,
              )}
            </p>
          ) : (
            <p className="today-empty">
              {t.noWeekSales}
              {data.insightsSummary.allTimeRevenue > 0
                ? ` · ${t.allTimeLabel(money(data.insightsSummary.allTimeRevenue))}`
                : ''}
            </p>
          )}
          <button type="button" className="today-link-btn" onClick={() => onNavigate('insights')}>
            {labels.insights} <ArrowRight size={14} />
          </button>
        </article>
      </div>

      {/* 7. QR / store link card (Phase 6 public store card, gated on public store slug check) */}
      {Boolean(storeUrl) && (
        <div className="qr-card">
          <div className="qr-box">
            <QrCode value={storeUrl} size={172} label={`${room.store} QR`} />
          </div>
          <div className="qr-details">
            <h3>
              <QrIcon size={18} /> {tPub.storeLinkTitle}
            </h3>
            <small>{storeUrl}</small>
            <form className="simple-form" onSubmit={onSaveSlug}>
              <label>
                {tPub.storeSlugLabel}
                <input
                  required
                  minLength={2}
                  maxLength={48}
                  value={slugDraft}
                  onChange={(e) =>
                    setSlugDraft(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '-'))
                  }
                />
              </label>
              <button type="submit" disabled={busy}>
                {tPub.saveSlug}
              </button>
            </form>
            <div className="inline-actions" style={{ marginTop: 10 }}>
              <button
                type="button"
                onClick={() =>
                  navigator.clipboard
                    .writeText(storeUrl)
                    .then(() => setLinkStatus(tPub.linkCopied), () => {})
                }
              >
                <Copy size={15} /> {tPub.copyLink}
              </button>
              <a
                className="btn secondary"
                href={
                  'https://wa.me/?text=' +
                  encodeURIComponent(`${room.store}\n${tPub.posterLines[0]}\n${storeUrl}`)
                }
                target="_blank"
                rel="noopener noreferrer"
              >
                <Share2 size={15} /> {tPub.shareWhatsapp}
              </a>
              <button type="button" className="btn" onClick={onOpenPoster}>
                <Download size={15} /> {tPub.downloadPoster}
              </button>
            </div>
            {linkStatus && <small role="status">{linkStatus}</small>}
          </div>
        </div>
      )}

      {room.access?.includes('merchant') && (
        <details className="settings-card">
          <summary>
            {t.settingsTitle}
            {data.hasDemoData && <span className="demo-tag">{t.demoLoadedBadge}</span>}
          </summary>
          <p className="today-subline">{t.demoHint}</p>
          <div className="inline-actions" style={{ marginTop: 12 }}>
            <button type="button" className="btn" disabled={demoBusy} onClick={() => runDemoAction('loadDemo')}>
              {t.loadDemo}
            </button>
            <button type="button" className="btn secondary" disabled={demoBusy || !data.hasDemoData} onClick={() => runDemoAction('clearDemo')}>
              {t.clearDemo}
            </button>
          </div>
          {demoNotice && <small role="status">{demoNotice}</small>}
        </details>
      )}
    </section>
  )
}
import {publicStoreLink} from './storeLink'
