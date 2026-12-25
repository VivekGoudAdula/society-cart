import { goods } from './round'
export type BaseUnit = 'kg' | 'L' | 'pc'
export type Product = {
  name: string
  category: string
  pack: number
  unit: string
  baseUnit?: BaseUnit
  packSize?: number
  stock: number
  retail: number
  costPrice?: number
  words: string
  active: boolean
  threshold: number
  steps: { min: number; rate: number }[]
}
/** Derive canonical base unit ('kg' | 'L' | 'pc') and pack size in that base unit. */
export function productBase(product: Pick<Product, 'pack' | 'unit' | 'baseUnit' | 'packSize'>): {
  baseUnit: BaseUnit
  packSize: number
} {
  if (product.baseUnit && product.packSize && product.packSize > 0) {
    return { baseUnit: product.baseUnit, packSize: product.packSize }
  }
  const pack = product.pack > 0 ? product.pack : 1
  if (product.unit === 'g') return { baseUnit: 'kg', packSize: Number((pack / 1000).toFixed(4)) }
  if (product.unit === 'ml') return { baseUnit: 'L', packSize: Number((pack / 1000).toFixed(4)) }
  if (product.unit === 'L') return { baseUnit: 'L', packSize: pack }
  if (product.unit === 'pc') return { baseUnit: 'pc', packSize: pack }
  return { baseUnit: 'kg', packSize: pack }
}
/** Convert a per-pack price into a per-base-unit rate. */
export function toBaseRate(
  packRate: number,
  product: Pick<Product, 'pack' | 'unit' | 'baseUnit' | 'packSize'>,
): number {
  const { packSize } = productBase(product)
  return Number((packRate / packSize).toFixed(2))
}
/** Convert a per-base-unit rate into the equivalent pack price. */
export function toPackRate(
  baseRate: number,
  product: Pick<Product, 'pack' | 'unit' | 'baseUnit' | 'packSize'>,
): number {
  const { packSize } = productBase(product)
  return Math.round(baseRate * packSize)
}
/** Format a price showing per-base-unit rate and, when pack != 1 base unit, pack price. */
export function formatDualPrice(
  baseRate: number,
  product: Pick<Product, 'pack' | 'unit' | 'baseUnit' | 'packSize'>,
  formatMoney: (v: number) => string,
): string {
  const { baseUnit, packSize } = productBase(product)
  const packPrice = toPackRate(baseRate, product)
  if (packSize === 1 && product.unit === baseUnit) return `${formatMoney(baseRate)}/${baseUnit}`
  return `${formatMoney(baseRate)}/${baseUnit} (${formatMoney(packPrice)} per ${product.pack} ${product.unit} pack)`
}
/** Format a base quantity concisely with its unit. */
export function formatQty(qty: number, unit: string): string {
  return `${Number(qty.toFixed(3))} ${unit}`
}
/** Suggest default base-unit bulk tiers (~6% and ~10% off) based on base unit and pack size. */
export function suggestTiers(retail: number, pack = 1, unit = 'kg') {
  if (!Number.isFinite(retail) || retail < 2) return []
  const { baseUnit, packSize } = productBase({ pack: pack > 0 ? pack : 1, unit })
  const baseRetail = retail / packSize
  let min1: number
  let min2: number
  if (baseUnit === 'pc' && packSize >= 6) {
    min1 = packSize * 5
    min2 = packSize * 10
  } else if (packSize < 1) {
    const t1 = packSize <= 0.25 ? 5 : 10
    const t2 = t1 * 2
    min1 = Number(Math.max(packSize * 2, Math.round(t1 / packSize) * packSize).toFixed(3))
    min2 = Number(Math.max(min1 + packSize, Math.round(t2 / packSize) * packSize).toFixed(3))
  } else {
    min1 = Number(Math.max(packSize * 2, Math.round(25 / packSize) * packSize).toFixed(3))
    min2 = Number(Math.max(min1 + packSize, Math.round(50 / packSize) * packSize).toFixed(3))
  }
  const roundRate = (v: number) =>
    baseRetail >= 20 ? Math.max(1, Math.round(v)) : Math.max(0.5, Number(v.toFixed(2)))
  const r1 = Math.min(baseRetail, roundRate(baseRetail * 0.94))
  const r2 = Math.min(r1, roundRate(baseRetail * 0.9))
  return [
    { min: min1, rate: r1 },
    { min: min2, rate: r2 },
  ]
}
export type Shop = {
  description: string
  hours: string
  open: boolean
  revision: number
  products: Product[]
  log: { at: number; index: number; change: number; reason: string }[]
}
function baseSteps(retail: number, pack: number, unit: string, min1: number, min2: number) {
  const { packSize } = productBase({ pack, unit })
  const baseRetail = retail / packSize
  const roundRate = (v: number) =>
    baseRetail >= 20 ? Math.max(1, Math.round(v)) : Math.max(0.5, Number(v.toFixed(2)))
  const r1 = Math.min(baseRetail, roundRate(baseRetail * 0.94))
  const r2 = Math.min(r1, roundRate(baseRetail * 0.9))
  return [
    { min: min1, rate: r1 },
    { min: min2, rate: r2 },
  ]
}
function item(
  spec: Omit<Product, 'baseUnit' | 'packSize' | 'steps' | 'active' | 'threshold'>,
  min1: number,
  min2: number,
  threshold = 5,
): Product {
  const { baseUnit, packSize } = productBase(spec)
  return {
    ...spec,
    baseUnit,
    packSize,
    active: true,
    threshold,
    steps: baseSteps(spec.retail, spec.pack, spec.unit, min1, min2),
  }
}

export const EXTRA_KIRANA_ITEMS: Product[] = [
  item({ name: 'Sona Masoori Rice', category: 'Staples', pack: 5, unit: 'kg', retail: 360, stock: 35, words: 'sona masoori rice|sona masoori|masoori rice|sona rice|सोना मसूरी|సోనా మసూరి' }, 25, 50),
  item({ name: 'Moong Dal', category: 'Pulses', pack: 1, unit: 'kg', retail: 145, stock: 35, words: 'moong dal|yellow moong|mung dal|मूंग दाल|పెసరపప్పు' }, 15, 30),
  item({ name: 'Chana Dal', category: 'Pulses', pack: 1, unit: 'kg', retail: 110, stock: 40, words: 'chana dal|bengal gram|चना दाल|శనగపప్పు' }, 15, 30),
  item({ name: 'Masoor Dal', category: 'Pulses', pack: 1, unit: 'kg', retail: 120, stock: 35, words: 'masoor dal|red lentil|मसूर दाल|ఎర్ర కందిపప్పు' }, 15, 30),
  item({ name: 'Urad Dal', category: 'Pulses', pack: 1, unit: 'kg', retail: 155, stock: 30, words: 'urad dal|black gram|उड़द दाल|మినపప్పు' }, 15, 30),
  item({ name: 'Kabuli Chana', category: 'Pulses', pack: 1, unit: 'kg', retail: 150, stock: 25, words: 'kabuli chana|chickpeas|chole|काबुली चना|छोले|శనగలు' }, 15, 30),
  item({ name: 'Rajma', category: 'Pulses', pack: 1, unit: 'kg', retail: 165, stock: 25, words: 'rajma|kidney beans|राजमा|రాజ్మా' }, 15, 30),
  item({ name: 'Sugar', category: 'Staples', pack: 1, unit: 'kg', retail: 48, stock: 60, words: 'sugar|cheeni|chini|shakar|shakkar|चीनी|शक्कर|చక్కెర' }, 25, 50, 8),
  item({ name: 'Jaggery', category: 'Staples', pack: 1, unit: 'kg', retail: 70, stock: 30, words: 'jaggery|gud|gur|गुड़|బెల్లం' }, 25, 50),
  item({ name: 'Besan', category: 'Staples', pack: 1, unit: 'kg', retail: 98, stock: 40, words: 'besan|gram flour|बेसन|శనగపిండి' }, 25, 50),
  item({ name: 'Sooji Rava', category: 'Staples', pack: 1, unit: 'kg', retail: 56, stock: 45, words: 'sooji|suji|rava|semolina|सूजी|రవ్వ' }, 25, 50),
  item({ name: 'Poha', category: 'Staples', pack: 1, unit: 'kg', retail: 62, stock: 40, words: 'poha|flattened rice|पोहा|అటుకులు' }, 25, 50),
  item({ name: 'Maida', category: 'Staples', pack: 1, unit: 'kg', retail: 48, stock: 35, words: 'maida|refined flour|मैदा|మైదా' }, 25, 50),
  item({ name: 'Mustard Oil', category: 'Cooking oils', pack: 1, unit: 'L', retail: 175, stock: 30, words: 'mustard oil|sarson tel|sarson ka tel|सरसों का तेल|ఆవ నూనె' }, 15, 30),
  item({ name: 'Groundnut Oil', category: 'Cooking oils', pack: 1, unit: 'L', retail: 195, stock: 25, words: 'groundnut oil|peanut oil|moongfali tel|मूंगफली तेल|వేరుశనగ నూనె' }, 15, 30),
  item({ name: 'Pure Cow Ghee', category: 'Dairy', pack: 500, unit: 'ml', retail: 340, stock: 25, words: 'pure cow ghee|cow ghee|ghee|desi ghee|घी|నెయ్యి' }, 5, 10, 4),
  item({ name: 'Fresh Curd', category: 'Dairy', pack: 500, unit: 'g', retail: 38, stock: 45, words: 'fresh curd|curd|dahi|yogurt|दही|పెరుగు' }, 10, 20, 6),
  item({ name: 'Paneer', category: 'Dairy', pack: 200, unit: 'g', retail: 95, stock: 30, words: 'paneer|cottage cheese|पनीर|పనీర్' }, 5, 10),
  item({ name: 'Butter', category: 'Dairy', pack: 500, unit: 'g', retail: 275, stock: 25, words: 'butter|salted butter|makkhan|मक्खन|వెన్న' }, 5, 10, 4),
  item({ name: 'Brown Bread', category: 'Dairy', pack: 1, unit: 'pc', retail: 50, stock: 40, words: 'brown bread|bread|pav|ब्रेड|బ్రెడ్' }, 15, 30, 6),
  item({ name: 'Farm Eggs', category: 'Dairy', pack: 12, unit: 'pc', retail: 96, stock: 35, words: 'farm eggs|eggs|egg|anda|ande|अंडे|గుడ్లు' }, 60, 120),
  item({ name: 'Onions', category: 'Vegetables', pack: 1, unit: 'kg', retail: 42, stock: 60, words: 'onions|onion|pyaaz|pyaz|प्याज|ఉల్లిపాయ' }, 25, 50, 8),
  item({ name: 'Potatoes', category: 'Vegetables', pack: 1, unit: 'kg', retail: 34, stock: 70, words: 'potatoes|potato|aloo|alu|आलू|బంగాళాదుంప' }, 25, 50, 8),
  item({ name: 'Ginger Garlic', category: 'Vegetables', pack: 250, unit: 'g', retail: 45, stock: 35, words: 'ginger garlic|adrak lahsun|ginger|garlic|अदरक|लहसुन|అల్లం వెల్లుల్లి' }, 5, 10),
  item({ name: 'Iodised Salt', category: 'Spices', pack: 1, unit: 'kg', retail: 28, stock: 80, words: 'iodised salt|salt|namak|नमक|ఉప్పు' }, 20, 40, 10),
  item({ name: 'Turmeric Powder', category: 'Spices', pack: 200, unit: 'g', retail: 62, stock: 40, words: 'turmeric powder|turmeric|haldi|हल्दी|పసుపు' }, 5, 10),
  item({ name: 'Red Chilli Powder', category: 'Spices', pack: 200, unit: 'g', retail: 85, stock: 35, words: 'red chilli powder|chilli powder|lal mirch|mirch|मिर्च|కారం' }, 5, 10),
  item({ name: 'Cumin Seeds', category: 'Spices', pack: 200, unit: 'g', retail: 115, stock: 30, words: 'cumin seeds|cumin|jeera|जीरा|జీలకర్ర' }, 5, 10),
  item({ name: 'Coriander Powder', category: 'Spices', pack: 200, unit: 'g', retail: 68, stock: 35, words: 'coriander powder|dhaniya powder|dhaniya|धनिया|ధనియాల పొడి' }, 5, 10),
  item({ name: 'Masala Chai Tea', category: 'Beverages', pack: 500, unit: 'g', retail: 240, stock: 30, words: 'masala chai tea|tea powder|tea|chai|chai patti|चाय|టీ' }, 8, 16),
  item({ name: 'Filter Coffee', category: 'Beverages', pack: 200, unit: 'g', retail: 185, stock: 25, words: 'filter coffee|coffee|कॉफी|కాఫీ' }, 4, 8, 4),
  item({ name: 'Marie Biscuits', category: 'Snacks', pack: 250, unit: 'g', retail: 40, stock: 50, words: 'marie biscuits|biscuits|biscuit|बिस्कुट|బిస్కెట్లు' }, 10, 20, 6),
]

const STARTER_TIERS: [number, number][] = [
  [25, 50], // Basmati Rice (5 kg)
  [25, 50], // Whole Wheat Atta (1 kg)
  [15, 30], // Sunflower Oil (1 L)
  [25, 50], // Fresh Milk (1 L)
  [20, 40], // Tomatoes (1 kg)
  [25, 50], // Toor Dal (1 kg)
]

export function initialShop(): Shop {
  return {
    description: 'Everyday groceries for your neighbourhood.',
    hours: '8 am – 9 pm',
    open: true,
    revision: 0,
    log: [],
    products: goods.map((g, i) => {
      const { baseUnit, packSize } = productBase(g)
      const [m1, m2] = STARTER_TIERS[i] || [25, 50]
      return {
        ...g,
        baseUnit,
        packSize,
        active: true,
        threshold: 5,
        category: ['Staples', 'Staples', 'Cooking oils', 'Dairy', 'Vegetables', 'Staples'][i],
        steps: baseSteps(g.retail, g.pack, g.unit, m1, m2),
      }
    }),
  }
}

/** Return a full 38-item Indian kirana catalogue for newly registered stores. */
export function fullKiranaShop(): Shop {
  const base = initialShop()
  return {
    ...base,
    products: [...base.products, ...EXTRA_KIRANA_ITEMS.map((p) => ({ ...p, steps: [...p.steps] }))],
  }
}
export function catalogue(goods: Product[]) {
  return {
    goods,
    categories: goods.map((g) => g.category),
    size: (i: number, n = 1) => Number((goods[i].pack * n).toFixed(3)) + ' ' + goods[i].unit,
    price: (i: number, packs: number) => {
      const g = goods[i]
      const { packSize } = productBase(g)
      const baseQty = packs * packSize
      const retailBase = toBaseRate(g.retail, g)
      const baseRate = g.steps.reduce((rate, t) => (baseQty >= t.min ? t.rate : rate), retailBase)
      return toPackRate(baseRate, g)
    },
    levels: (i: number) => [1, ...goods[i].steps.map((t) => t.min)],
  }
}
