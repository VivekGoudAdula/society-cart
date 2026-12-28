export type DaybookType = 'sale_cash' | 'sale_upi' | 'expense' | 'purchase'
export type DaybookSource = 'voice' | 'manual' | 'round' | 'khata'

export type DaybookEntry = {
  id: string
  type: DaybookType
  amount: number
  category?: string
  note?: string
  source: DaybookSource
  date: string
  created_at: number
  corrects_entry_id?: string
  isDemo?: boolean
}

/** Return YYYY-MM-DD in India Standard Time (UTC+05:30). */
export function istDateKey(ms = Date.now()): string {
  return new Date(ms + 19800000).toISOString().slice(0, 10)
}

/** Add whole days to an IST YYYY-MM-DD key. */
export function shiftDateKey(dateKey: string, deltaDays: number): string {
  const base = Date.parse(dateKey + 'T00:00:00Z')
  return new Date(base + deltaDays * 86400000).toISOString().slice(0, 10)
}

/** Summarize cash in, UPI in, expenses, purchases, and net for a single day, excluding superseded originals. */
export function summarizeDaybook(entries: DaybookEntry[], dateKey: string) {
  const superseded = new Set(
    entries.map((e) => e.corrects_entry_id).filter((id): id is string => Boolean(id)),
  )
  const dayRows = entries.filter((e) => e.date === dateKey)
  let cashIn = 0
  let upiIn = 0
  let expenses = 0
  let purchases = 0
  for (const row of dayRows) {
    if (superseded.has(row.id)) continue
    if (row.type === 'sale_cash') cashIn += row.amount
    else if (row.type === 'sale_upi') upiIn += row.amount
    else if (row.type === 'expense') expenses += row.amount
    else if (row.type === 'purchase') purchases += row.amount
  }
  const totalOut = expenses + purchases
  return {
    superseded,
    rows: dayRows,
    cashIn,
    upiIn,
    expenses,
    purchases,
    totalOut,
    net: cashIn + upiIn - totalOut,
  }
}

/** Compute the 7-day net series ending on endDate using real entries only. */
export function last7DaysSeries(entries: DaybookEntry[], endDate: string) {
  return Array.from({ length: 7 }, (_, i) => {
    const date = shiftDateKey(endDate, i - 6)
    const { cashIn, upiIn, totalOut, net } = summarizeDaybook(entries, date)
    return {
      date,
      label: date.slice(5),
      inflow: cashIn + upiIn,
      outflow: totalOut,
      net,
    }
  })
}
