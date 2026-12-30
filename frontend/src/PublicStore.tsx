import { useEffect, useState } from 'react'
import { Check, Minus, Plus, Send, Store, Trash2 } from 'lucide-react'
import { Logo } from './Shared'
import { VoiceButton } from './VoiceButton'
import { money } from './round'
import type { MerchantLanguage } from './merchantLanguage'

type PublicItem = {
  index: number
  name: string
  category: string
  pack: number
  unit: string
  retail: number
}

type PublicStoreData = {
  slug: string
  store: string
  description: string
  hours: string
  open: boolean
  items: PublicItem[]
}

type DraftMatched = {
  kind: 'matched'
  product: number
  name: string
  pack: number
  unit: string
  quantity: number
  unitPrice: number
  lineTotal: number
  issue?: string
  candidates?: PublicItem[]
}

type DraftRequested = {
  kind: 'requested'
  itemName: string
  normalizedName: string
  quantity: number
  unit: 'kg' | 'L' | 'pc'
  requestedQuantity: number
  requestedUnit: string
}

type DraftItem = DraftMatched | DraftRequested

const copy = {
  en: {
    loading: 'Opening store…',
    paused: 'Store orders are currently paused.',
    hours: 'Hours',
    hint: 'Type or speak your grocery list in Hindi, Telugu or English',
    placeholder: 'e.g. 2 kg atta, 5 kg basmati rice, 1 L doodh, 2 kg sugar…',
    checkItems: 'Check items',
    checking: 'Checking…',
    reviewTitle: 'Review your items',
    requestedTag: 'Requested (price on store confirmation)',
    yourDetails: 'Your details',
    name: 'Name',
    phone: 'Phone number',
    email: 'Email for PDF receipts (optional)',
    flat: 'Flat or address (optional)',
    placeOrder: 'Place order',
    submitting: 'Submitting…',
    estTotal: 'Estimated total',
    browseCatalogue: 'View store catalogue',
    addOne: 'Add',
    confirmedTitle: 'Order sent to store',
    confirmedSub: 'The store owner will confirm availability and final amount.',
    orderAnother: 'Place another order',
    chooseItem: 'Did you mean?',
  },
  hi: {
    loading: 'दुकान खुल रही है…',
    paused: 'दुकान पर अभी ऑर्डर बंद हैं।',
    hours: 'समय',
    hint: 'हिंदी, तेलुगु या अंग्रेज़ी में अपना राशन बोलें या लिखें',
    placeholder: 'जैसे 2 किलो आटा, 5 किलो चावल, 1 लीटर दूध, 2 किलो चीनी…',
    checkItems: 'सामान जांचें',
    checking: 'जांच हो रही है…',
    reviewTitle: 'अपना ऑर्डर जांचें',
    requestedTag: 'मांग (दुकान दर की पुष्टि करेगी)',
    yourDetails: 'आपका विवरण',
    name: 'नाम',
    phone: 'फ़ोन नंबर',
    email: 'PDF रसीद के लिए ईमेल (वैकल्पिक)',
    flat: 'फ्लैट या पता (वैकल्पिक)',
    placeOrder: 'ऑर्डर भेजें',
    submitting: 'भेजा जा रहा है…',
    estTotal: 'अनुमानित राशि',
    browseCatalogue: 'दुकान की सूची देखें',
    addOne: 'जोड़ें',
    confirmedTitle: 'ऑर्डर दुकान को भेज दिया गया',
    confirmedSub: 'दुकानदार उपलब्धता और अंतिम राशि की पुष्टि करेगा।',
    orderAnother: 'नया ऑर्डर करें',
    chooseItem: 'आपका क्या आशय है?',
  },
  te: {
    loading: 'దుకాణం తెరుస్తున్నాం…',
    paused: 'ప్రస్తుతం దుకాణంలో ఆర్డర్లు ఆపివేయబడ్డాయి.',
    hours: 'సమయం',
    hint: 'హిందీ, తెలుగు లేదా ఇంగ్లీష్‌లో మీ సరుకుల జాబితా చెప్పండి లేదా టైప్ చేయండి',
    placeholder: 'ఉదా. 2 కిలో ఆటా, 5 కిలో బాస్మతి బియ్యం, 1 లీటర్ పాలు…',
    checkItems: 'సరుకులు సరిచూడండి',
    checking: 'సరిచూస్తున్నాం…',
    reviewTitle: 'మీ సరుకులు సరిచూడండి',
    requestedTag: 'అభ్యర్థించినది (దుకాణం ధర నిర్ధారిస్తుంది)',
    yourDetails: 'మీ వివరాలు',
    name: 'పేరు',
    phone: 'ఫోన్ నంబర్',
    email: 'PDF రసీదుల కోసం ఈమెయిల్ (ఐచ్ఛికం)',
    flat: 'ఫ్లాట్ లేదా చిరునామా (ఐచ్ఛికం)',
    placeOrder: 'ఆర్డర్ పంపండి',
    submitting: 'పంపుతున్నాం…',
    estTotal: 'అంచనా మొత్తం',
    browseCatalogue: 'దుకాణం జాబితా చూడండి',
    addOne: 'జోడించు',
    confirmedTitle: 'ఆర్డర్ దుకాణానికి పంపబడింది',
    confirmedSub: 'దుకాణం యజమాని లభ్యత మరియు తుది మొత్తాన్ని నిర్ధారిస్తారు.',
    orderAnother: 'మరో ఆర్డర్ చేయండి',
    chooseItem: 'మీరు ఇది కోరుతున్నారా?',
  },
}

async function publicApi(body: Record<string, unknown>) {
  const res = await fetch('/api/public', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  const data = await res.json().catch(()=>({error:'The store service is unavailable. Please try again shortly.'}))
  if (!res.ok) throw Error(data.error || 'Could not reach store.')
  return data
}

/** Public loginless storefront where anyone can type or dictate an order via shareable link/QR. */
export default function PublicStore({ slug }: { slug: string }) {
  const [lang, setLang] = useState<MerchantLanguage>('en')
  const t = copy[lang]
  const [store, setStore] = useState<PublicStoreData>()
  const [loadError, setLoadError] = useState('')
  const [text, setText] = useState('')
  const [draft, setDraft] = useState<DraftItem[]>([])
  const [parsing, setParsing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [name, setName] = useState('')
  const [phone, setPhone] = useState('')
  const [email,setEmail]=useState('')
  const [whatsappConsent,setWhatsappConsent]=useState(false)
  const [flat, setFlat] = useState('')
  const [receipt, setReceipt] = useState<{
    id: string
    store: string
    estimatedTotal: number
    items: DraftItem[]
  }>()

  useEffect(() => {
    setLoadError('')
    setStore(undefined)
    publicApi({ action: 'store', slug })
      .then(setStore)
      .catch((e) => setLoadError((e as Error).message))
  }, [slug])

  async function parseText(input: string) {
    const clean = input.trim()
    if (!clean || parsing) return
    setText(clean)
    setParsing(true)
    setError('')
    try {
      const res = await publicApi({ action: 'extract', slug, text: clean })
      if (!res.items?.length) {
        setError('Could not find grocery items in that message. Try adding item names and quantities.')
      } else {
        setDraft(res.items)
      }
    } catch (e) {
      setError((e as Error).message)
    } finally {
      setParsing(false)
    }
  }

  function addCatalogItem(item: PublicItem) {
    setDraft((prev) => {
      const existing = prev.findIndex((row) => row.kind === 'matched' && row.product === item.index)
      if (existing >= 0) {
        return prev.map((row, idx) => {
          if (idx !== existing || row.kind !== 'matched') return row
          const nextQty = Number((row.quantity + 1).toFixed(3))
          return { ...row, quantity: nextQty, lineTotal: Math.round(nextQty * row.unitPrice) }
        })
      }
      return [
        ...prev,
        {
          kind: 'matched',
          product: item.index,
          name: item.name,
          pack: item.pack,
          unit: item.unit,
          quantity: 1,
          unitPrice: item.retail,
          lineTotal: item.retail,
        },
      ]
    })
  }

  const estimatedTotal = draft.reduce(
    (sum, item) => sum + (item.kind === 'matched' ? item.lineTotal : 0),
    0,
  )

  return (
    <div className="studio">
      <header>
        <div className="wrap head">
          <Logo href="#top" />
          <select
            aria-label="Language"
            value={lang}
            onChange={(e) => setLang(e.target.value as MerchantLanguage)}
            className="public-lang-select"
          >
            <option value="en">English</option>
            <option value="hi">हिन्दी</option>
            <option value="te">తెలుగు</option>
          </select>
        </div>
      </header>
      <main className="wrap public-store">
        {loadError ? (
          <section className="panel simple-list">
            <h2>Store unavailable</h2>
            <p>{loadError}</p>
          </section>
        ) : !store ? (
          <section className="panel simple-list">
            <p>{t.loading}</p>
          </section>
        ) : receipt ? (
          <section className="panel simple-list receipt">
            <small className="kicker">{receipt.store}</small>
            <h2>{t.confirmedTitle}</h2>
            <p>{t.confirmedSub}</p>
            <div className="receipt-totals">
              {receipt.items.map((item, idx) => (
                <div className="line" key={idx}>
                  {item.kind === 'matched' ? (
                    <>
                      <span>{item.name} ({item.quantity} × {item.pack} {item.unit})</span>
                      <b>{money(item.lineTotal)}</b>
                    </>
                  ) : (
                    <>
                      <span>{item.itemName} ({item.requestedQuantity} {item.requestedUnit}) <span className="status-tag unlisted">{t.requestedTag}</span></span>
                      <small>Pending</small>
                    </>
                  )}
                </div>
              ))}
              <div className="line grand-total">
                <strong>{t.estTotal}</strong>
                <b>{money(receipt.estimatedTotal)}</b>
              </div>
            </div>
            <button
              type="button"
              className="btn"
              onClick={() => {
                setReceipt(undefined)
                setDraft([])
                setText('')
              }}
            >
              {t.orderAnother}
            </button>
          </section>
        ) : (
          <>
            <div className="studio-title">
              <div>
                <small className="kicker"><Store size={14} /> Society Cart · Public store</small>
                <h2>{store.store}</h2>
                <p>{store.description} · {t.hours}: {store.hours}</p>
              </div>
            </div>

            {!store.open ? (
              <section className="panel simple-list">
                <p>{t.paused}</p>
              </section>
            ) : (
              <section className="panel simple-list">
                <h3>{t.hint}</h3>
                <form
                  className="simple-form"
                  onSubmit={(e) => {
                    e.preventDefault()
                    parseText(text)
                  }}
                >
                  <label style={{ flex: '1 1 260px' }}>
                    Grocery list
                    <input
                      value={text}
                      maxLength={500}
                      placeholder={t.placeholder}
                      onChange={(e) => setText(e.target.value)}
                    />
                  </label>
                  <VoiceButton language={lang} storeSlug={store.slug} onTranscript={parseText} />
                  <button className="btn" disabled={parsing || !text.trim()}>
                    <Send size={16} /> {parsing ? t.checking : t.checkItems}
                  </button>
                </form>

                {error && <p className="tier-warn" role="alert">{error}</p>}

                {!!draft.length && (
                  <div className="public-review">
                    <h3>{t.reviewTitle}</h3>
                    {draft.map((item, idx) =>
                      item.kind === 'matched' ? (
                        <div className="line" key={`m-${idx}-${item.product}`}>
                          <span>
                            <strong>{item.name}</strong> · {item.pack} {item.unit} ({money(item.unitPrice)})
                            {!!item.candidates?.length && (
                              <div className="candidate-chips">
                                <span>{t.chooseItem}</span>
                                {item.candidates.map((cand) => (
                                  <button
                                    key={cand.index}
                                    type="button"
                                    onClick={() =>
                                      setDraft((prev) =>
                                        prev.map((row, j) =>
                                          j === idx && row.kind === 'matched'
                                            ? {
                                                ...row,
                                                product: cand.index,
                                                name: cand.name,
                                                pack: cand.pack,
                                                unit: cand.unit,
                                                unitPrice: cand.retail,
                                                lineTotal: Math.round(row.quantity * cand.retail),
                                                candidates: undefined,
                                              }
                                            : row,
                                        ),
                                      )
                                    }
                                  >
                                    {cand.name} ({cand.pack} {cand.unit} · {money(cand.retail)})
                                  </button>
                                ))}
                              </div>
                            )}
                          </span>
                          <span className="stepper">
                            <button
                              type="button"
                              aria-label={'Decrease ' + item.name}
                              onClick={() =>
                                setDraft((prev) =>
                                  prev.flatMap((row, j) => {
                                    if (j !== idx || row.kind !== 'matched') return [row]
                                    const q = Number((row.quantity - 1).toFixed(3))
                                    return q > 0
                                      ? [{ ...row, quantity: q, lineTotal: Math.round(q * row.unitPrice) }]
                                      : []
                                  }),
                                )
                              }
                            >
                              <Minus size={14} />
                            </button>
                            <b>{item.quantity}</b>
                            <button
                              type="button"
                              aria-label={'Increase ' + item.name}
                              onClick={() =>
                                setDraft((prev) =>
                                  prev.map((row, j) => {
                                    if (j !== idx || row.kind !== 'matched') return row
                                    const q = Number((row.quantity + 1).toFixed(3))
                                    return { ...row, quantity: q, lineTotal: Math.round(q * row.unitPrice) }
                                  }),
                                )
                              }
                            >
                              <Plus size={14} />
                            </button>
                            <b>{money(item.lineTotal)}</b>
                            <button
                              type="button"
                              aria-label={'Remove ' + item.name}
                              onClick={() => setDraft((prev) => prev.filter((_, j) => j !== idx))}
                            >
                              <Trash2 size={14} />
                            </button>
                          </span>
                        </div>
                      ) : (
                        <div className="line" key={`r-${idx}`}>
                          <span>
                            <strong>{item.itemName}</strong> ({item.requestedQuantity} {item.requestedUnit}){' '}
                            <span className="status-tag unlisted">{t.requestedTag}</span>
                          </span>
                          <button
                            type="button"
                            className="danger-link"
                            aria-label={'Remove ' + item.itemName}
                            onClick={() => setDraft((prev) => prev.filter((_, j) => j !== idx))}
                          >
                            <Trash2 size={15} />
                          </button>
                        </div>
                      ),
                    )}

                    <div className="line grand-total">
                      <strong>{t.estTotal}</strong>
                      <b>{money(estimatedTotal)}</b>
                    </div>

                    <form
                      className="simple-form"
                      onSubmit={async (e) => {
                        e.preventDefault()
                        setBusy(true)
                        setError('')
                        try {
                          const res = await publicApi({
                            action: 'submit',
                            language: lang,
                            slug: store.slug,
                            name,
                            phone,
                            email,
                            whatsappConsent,
                            flat,
                            text,
                            items: draft,
                          })
                          setReceipt(res)
                        } catch (err) {
                          setError((err as Error).message)
                        } finally {
                          setBusy(false)
                        }
                      }}
                    >
                      <label>{t.name}<input required maxLength={80} value={name} onChange={(e) => setName(e.target.value)} /></label>
                      <label>{t.phone}<input required type="tel" maxLength={20} placeholder="9876543210" value={phone} onChange={(e) => setPhone(e.target.value)} /></label>
                      <label>{t.email}<input type="email" autoComplete="email" maxLength={254} value={email} onChange={e=>setEmail(e.target.value)}/></label>
                      <label><input type="checkbox" checked={whatsappConsent} onChange={e=>setWhatsappConsent(e.target.checked)}/> Receive order bills on WhatsApp</label>
                      <label>{t.flat}<input maxLength={80} value={flat} onChange={(e) => setFlat(e.target.value)} /></label>
                      <button className="btn" disabled={busy}>
                        <Check size={17} /> {busy ? t.submitting : t.placeOrder}
                      </button>
                    </form>
                  </div>
                )}

                <details className="waiting-group">
                  <summary>{t.browseCatalogue} ({store.items.length})</summary>
                  {store.items.map((item) => (
                    <div className="line" key={item.index}>
                      <span>
                        {item.name} · {item.pack} {item.unit}
                        <small>{item.category}</small>
                      </span>
                      <span className="inline-actions" style={{ marginTop: 0 }}>
                        <b>{money(item.retail)}</b>
                        <button type="button" onClick={() => addCatalogItem(item)}>
                          <Plus size={14} /> {t.addOne}
                        </button>
                      </span>
                    </div>
                  ))}
                </details>
              </section>
            )}
          </>
        )}
      </main>
    </div>
  )
}
