import { catalogue, initialShop, type Product } from './catalog'
import { sum } from './round'
export type Order = { flat: string; packs: number[] }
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
}
export function compile(orders: Order[], locked?: number[], items = initialShop().products) {
  const { goods, price, categories } = catalogue(items)
  const flats = orders
    .filter((o) => sum(o.packs) > 0)
    .sort((a, b) => a.flat.localeCompare(b.flat, 'en', { numeric: true }))
  const counts = goods.map((_, i) => sum(flats.map((f) => f.packs[i] || 0)))
  const rates = locked ?? counts.map((q, i) => price(i, q))
  const bill = (packs: number[]) => sum(goods.map((_, i) => (packs[i] || 0) * rates[i]))
  const saved = (packs: number[]) =>
    sum(goods.map((g, i) => (packs[i] || 0) * (g.retail - rates[i])))
  const products = goods
    .map((_, i) => i)
    .filter((i) => counts[i])
    .sort((a, b) => categories[a].localeCompare(categories[b]))
  return { flats, counts, rates, bill, saved, products }
}
export const when = (ms: number) =>
  new Date(ms).toLocaleString('en-IN', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  })
