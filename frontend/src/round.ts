export const goods = [
  {
    name: 'Basmati Rice',
    pack: 5,
    unit: 'kg',
    retail: 500,
    bulk: 440,
    stock: 42,
    words: 'basmati rice|rice|chawal|चावल|బియ్యం',
  },
  {
    name: 'Whole Wheat Atta',
    pack: 1,
    unit: 'kg',
    retail: 60,
    bulk: 51,
    stock: 80,
    words: 'whole wheat atta|wheat flour|atta|aata|flour|आटा|పిండి',
  },
  {
    name: 'Sunflower Oil',
    pack: 1,
    unit: 'L',
    retail: 160,
    bulk: 140,
    stock: 30,
    words: 'sunflower oil|oil|tel|तेल|నూనె',
  },
  {
    name: 'Fresh Milk',
    pack: 1,
    unit: 'L',
    retail: 64,
    bulk: 56,
    stock: 55,
    words: 'fresh milk|milk|doodh|दूध|పాలు',
  },
  {
    name: 'Tomatoes',
    pack: 1,
    unit: 'kg',
    retail: 40,
    bulk: 32,
    stock: 30,
    words: 'tomatoes|tomato|tamatar|टमाटर|టమాటా',
  },
  {
    name: 'Toor Dal',
    pack: 1,
    unit: 'kg',
    retail: 150,
    bulk: 129,
    stock: 40,
    words: 'toor dal|dal|daal|दाल|కందిపప్పు',
  },
]
export const money = (v: number) => '₹' + v.toLocaleString('en-IN')
export const size = (i: number, n = 1) => goods[i].pack * n + ' ' + goods[i].unit
export const empty = () => goods.map(() => 0)
export const sum = (ns: number[]) => ns.reduce((a, b) => a + b, 0)
export const tiers = [1, 10, 20, 30]
export function price(i: number, packs: number) {
  const { retail, bulk } = goods[i]
  if (packs >= 30) return bulk - Math.round((retail - bulk) / 3)
  if (packs >= 20) return bulk
  if (packs >= 10) return Math.round((bulk + retail) / 2)
  return retail
}
export const sample = Array.from({ length: 24 }, (_, i) => ({
  flat: 'ABC'[Math.floor(i / 8)] + '-' + (1 + Math.floor((i % 8) / 2)) + '0' + (1 + (i % 2)),
  packs: [
    1,
    i % 3 === 0 ? 2 : 1,
    i === 3 ? 0 : 1,
    i % 3 === 1 ? 2 : 1,
    i % 7 === 2 ? 0 : 1,
    i % 8 === 1 ? 0 : 1,
  ],
}))
export const myFlat = 'D-301'
export function aggregate(cart: number[], others = sample, flat = myFlat) {
  const flats = sum(cart) ? [...others, { flat, packs: cart }] : others
  const counts = goods.map((_, i) => sum(flats.map((f) => f.packs[i])))
  const rates = counts.map((n, i) => price(i, n))
  const bill = (items: number[]) => sum(items.map((n, i) => n * rates[i]))
  const savings = (items: number[]) => sum(items.map((n, i) => n * (goods[i].retail - rates[i])))
  return { flats, counts, rates, bill, savings }
}

// Deliberately conservative. A partially understood message never changes a cart.
export function parseMessage(message: string) {
  const result = empty()
  const parts = message
    .trim()
    .toLowerCase()
    .split(/\s*(?:[,;+\n]|\band\b|\baur\b)\s*/)
    .filter(Boolean)
  if (!parts.length) return null
  for (const part of parts) {
    const i = goods.findIndex((g) => new RegExp('(?:^|\\s)(' + g.words + ')(?=$|\\s)').test(part))
    if (i < 0) return null
    const g = goods[i]
    const quantity = part
      .replace(new RegExp('(?:^|\\s)(' + g.words + ')(?=$|\\s)'), ' ')
      .trim()
      .match(/^(\d+)\s*(kg|kgs|kilo|किलो|కిలో|l|litres?|liter|लीटर|లీటర్)?$/)
    if (!quantity) return null
    const [, n, u] = quantity
    if (u && /^(kg|kgs|kilo|किलो|కిలో)$/.test(u) !== (g.unit === 'kg')) return null
    const packs = Number(n) / (u ? g.pack : 1)
    if (!Number.isInteger(packs) || packs < 1 || packs > 99) return null
    result[i] += packs
  }
  return result
}
