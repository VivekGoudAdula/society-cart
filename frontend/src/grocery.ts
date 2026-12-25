import { goods as defaults } from './round'
export type Match = {
  source: string
  product: number
  packs: number
  issue: 'choose' | 'missing' | 'size' | 'unknown' | ''
  itemName?: string
  normalizedName?: string
  quantity?: number
  unit?: 'kg' | 'L' | 'pc'
  requestedQuantity?: number
  requestedUnit?: string
  candidates?: number[]
  substitute?: number
  stockState?: 'matched' | 'low_or_out_of_stock' | 'unlisted'
}
export type Extraction = { mode: 'groq' | 'local' | 'unavailable'; items: Match[] }
export function combine(items: Match[], goods: unknown[] = defaults) {
  const counts = goods.map(() => 0)
  for (const m of items) {
    if (m.issue || !goods[m.product] || !Number.isInteger(m.packs) || m.packs < 1) return null
    counts[m.product] += m.packs
  }
  return counts
}
