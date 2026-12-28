import { catalogue, initialShop, productBase, toBaseRate, toPackRate, type Product } from './catalog'
import { sum } from './round'
export type Order = { flat: string; packs: number[] }
export type ItemStatus = 'matched' | 'low_or_out_of_stock' | 'unlisted' | 'confirmed' | 'declined'
export type UnlistedRequest = {
  id: string
  flat: string
  originalText: string
  itemName: string
  normalizedName: string
  quantity: number
  unit: 'kg' | 'L' | 'pc'
  requestedQuantity: number
  requestedUnit: string
  status: 'unlisted' | 'confirmed' | 'declined'
  unitPrice?: number
  productIndex?: number
  decisionNote?: string
  decidedAt?: number
  seen?: boolean
  isDemo?: boolean
}
export type BuyingRound = {
  payments?: Record<string, 'Paid' | 'Pending' | 'Expired'>
  catalog?: Product[]
  prepared?: string[]
  store?: string
  id: number
  title: string
  deadline: number
  pickup: string
  status: 'Open' | 'Closed' | 'Packed' | 'Completed'
  collected: string[]
  closedAt?: number
  rates?: number[]
  orders?: Order[]
  requests?: UnlistedRequest[]
  messages?: { flat: string; name: string; text: string; time: number }[]
  isDemo?: boolean
}
export function extraBill(requests: UnlistedRequest[] = [], flat?: string) {
  return sum(
    requests
      .filter(
        (r) =>
          r.status === 'confirmed' &&
          r.productIndex === undefined &&
          (!flat || r.flat === flat),
      )
      .map((r) => Math.round(r.quantity * (r.unitPrice || 0))),
  )
}
export function bagLineStatus(
  product: Product | undefined,
  packs: number,
  available: number,
): ItemStatus {
  if (!product || !product.active) return 'unlisted'
  if (available <= 0 || packs > available) return 'low_or_out_of_stock'
  return 'matched'
}
/** Evaluate active base-unit tier and progress toward the next base-unit tier. */
export function tierProgress(product: Product, totalBaseQty: number) {
  const { baseUnit, packSize } = productBase(product)
  const retailBase = toBaseRate(product.retail, product)
  const currentRate = product.steps.reduce(
    (rate, t) => (totalBaseQty >= t.min ? t.rate : rate),
    retailBase,
  )
  const currentPackRate = toPackRate(currentRate, product)
  const currentTierMin = product.steps.reduce(
    (min, t) => (totalBaseQty >= t.min ? t.min : min),
    0,
  )
  const nextTier = product.steps.find((t) => t.min > totalBaseQty)
  const remaining = nextTier ? Number((nextTier.min - totalBaseQty).toFixed(3)) : 0
  return {
    baseUnit,
    packSize,
    retailBase,
    currentRate,
    currentPackRate,
    currentTierMin,
    nextTier,
    remaining,
    totalBaseQty: Number(totalBaseQty.toFixed(3)),
  }
}
export function compile(orders: Order[], locked?: number[], items = initialShop().products) {
  const { goods, categories } = catalogue(items)
  const flats = orders
    .filter((o) => sum(o.packs) > 0)
    .sort((a, b) => a.flat.localeCompare(b.flat, 'en', { numeric: true }))
  const counts = goods.map((_, i) => Number(sum(flats.map((f) => f.packs[i] || 0)).toFixed(3)))
  const baseCounts = goods.map((g, i) => Number(((counts[i] || 0) * productBase(g).packSize).toFixed(3)))
  const baseRates = locked
    ? locked.map((r, i) => toBaseRate(r, goods[i]))
    : baseCounts.map((bq, i) => tierProgress(goods[i], bq).currentRate)
  const rates = locked ?? baseRates.map((br, i) => toPackRate(br, goods[i]))
  const bill = (packs: number[]) =>
    sum(goods.map((_, i) => Math.round((packs[i] || 0) * rates[i])))
  const saved = (packs: number[]) =>
    sum(goods.map((g, i) => Math.round((packs[i] || 0) * (g.retail - rates[i]))))
  const products = goods
    .map((_, i) => i)
    .filter((i) => counts[i] > 0)
    .sort((a, b) => categories[a].localeCompare(categories[b]))
  return { flats, counts, baseCounts, rates, baseRates, bill, saved, products }
}
export const when = (ms: number) =>
  new Date(ms).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
