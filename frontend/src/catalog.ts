import { goods, tiers, price } from './round'
export type Product = {
  name: string
  category: string
  pack: number
  unit: string
  stock: number
  retail: number
  words: string
  active: boolean
  threshold: number
  steps: { min: number; rate: number }[]
}
export type Shop = {
  description: string
  hours: string
  open: boolean
  revision: number
  products: Product[]
  log: { at: number; index: number; change: number; reason: string }[]
}
export function initialShop(): Shop {
  return {
    description: 'Everyday groceries for your neighbourhood.',
    hours: '8 am – 9 pm',
    open: true,
    revision: 0,
    log: [],
    products: goods.map((g, i) => ({
      ...g,
      active: true,
      threshold: 5,
      category: ['Staples', 'Staples', 'Cooking oils', 'Dairy', 'Vegetables', 'Staples'][i],
      steps: tiers.slice(1).map((min) => ({ min, rate: price(i, min) })),
    })),
  }
}
export function catalogue(goods: Product[]) {
  return {
    goods,
    categories: goods.map((g) => g.category),
    size: (i: number, n = 1) => Number((goods[i].pack * n).toFixed(3)) + ' ' + goods[i].unit,
    price: (i: number, n: number) =>
      goods[i].steps.reduce((rate, t) => (n >= t.min ? t.rate : rate), goods[i].retail),
    levels: (i: number) => [1, ...goods[i].steps.map((t) => t.min)],
  }
}
