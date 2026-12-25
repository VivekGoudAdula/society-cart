import { goods, tiers, price } from './round'
export type Product = {
  name: string
  category: string
  pack: number
  unit: string
  stock: number
  retail: number
  costPrice?: number
  words: string
  active: boolean
  threshold: number
  steps: { min: number; rate: number }[]
}
/** Suggest default bulk tiers (-7% at 10, -12% at 25) from a retail price. */
export function suggestTiers(retail: number) {
  if (!Number.isFinite(retail) || retail < 2) return []
  const t10 = Math.max(1, Math.round(retail * 0.93))
  const t25 = Math.max(1, Math.min(t10, Math.round(retail * 0.88)))
  return [
    { min: 10, rate: t10 },
    { min: 25, rate: t25 },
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
function buildSteps(retail: number, bulk: number) {
  const step10 = Math.round((bulk + retail) / 2)
  const step30 = Math.max(1, bulk - Math.round((retail - bulk) / 3))
  return [
    { min: 10, rate: step10 },
    { min: 20, rate: bulk },
    { min: 30, rate: step30 },
  ]
}

export const EXTRA_KIRANA_ITEMS: Product[] = [
  { name: 'Sona Masoori Rice', category: 'Staples', pack: 5, unit: 'kg', retail: 360, stock: 35, threshold: 5, active: true, words: 'sona masoori rice|sona masoori|masoori rice|sona rice|सोना मसूरी|సోనా మసూరి', steps: buildSteps(360, 315) },
  { name: 'Moong Dal', category: 'Pulses', pack: 1, unit: 'kg', retail: 145, stock: 35, threshold: 5, active: true, words: 'moong dal|yellow moong|mung dal|मूंग दाल|పెసరపప్పు', steps: buildSteps(145, 126) },
  { name: 'Chana Dal', category: 'Pulses', pack: 1, unit: 'kg', retail: 110, stock: 40, threshold: 5, active: true, words: 'chana dal|bengal gram|चना दाल|శనగపప్పు', steps: buildSteps(110, 95) },
  { name: 'Masoor Dal', category: 'Pulses', pack: 1, unit: 'kg', retail: 120, stock: 35, threshold: 5, active: true, words: 'masoor dal|red lentil|मसूर दाल|ఎర్ర కందిపప్పు', steps: buildSteps(120, 104) },
  { name: 'Urad Dal', category: 'Pulses', pack: 1, unit: 'kg', retail: 155, stock: 30, threshold: 5, active: true, words: 'urad dal|black gram|उड़द दाल|మినపప్పు', steps: buildSteps(155, 136) },
  { name: 'Kabuli Chana', category: 'Pulses', pack: 1, unit: 'kg', retail: 150, stock: 25, threshold: 5, active: true, words: 'kabuli chana|chickpeas|chole|काबुली चना|छोले|శనగలు', steps: buildSteps(150, 132) },
  { name: 'Rajma', category: 'Pulses', pack: 1, unit: 'kg', retail: 165, stock: 25, threshold: 5, active: true, words: 'rajma|kidney beans|राजमा|రాజ్మా', steps: buildSteps(165, 144) },
  { name: 'Sugar', category: 'Staples', pack: 1, unit: 'kg', retail: 48, stock: 60, threshold: 8, active: true, words: 'sugar|cheeni|chini|shakar|shakkar|चीनी|शक्कर|చక్కెర', steps: buildSteps(48, 42) },
  { name: 'Jaggery', category: 'Staples', pack: 1, unit: 'kg', retail: 70, stock: 30, threshold: 5, active: true, words: 'jaggery|gud|gur|गुड़|బెల్లం', steps: buildSteps(70, 60) },
  { name: 'Besan', category: 'Staples', pack: 1, unit: 'kg', retail: 98, stock: 40, threshold: 5, active: true, words: 'besan|gram flour|बेसन|శనగపిండి', steps: buildSteps(98, 84) },
  { name: 'Sooji Rava', category: 'Staples', pack: 1, unit: 'kg', retail: 56, stock: 45, threshold: 5, active: true, words: 'sooji|suji|rava|semolina|सूजी|రవ్వ', steps: buildSteps(56, 48) },
  { name: 'Poha', category: 'Staples', pack: 1, unit: 'kg', retail: 62, stock: 40, threshold: 5, active: true, words: 'poha|flattened rice|पोहा|అటుకులు', steps: buildSteps(62, 54) },
  { name: 'Maida', category: 'Staples', pack: 1, unit: 'kg', retail: 48, stock: 35, threshold: 5, active: true, words: 'maida|refined flour|मैदा|మైదా', steps: buildSteps(48, 41) },
  { name: 'Mustard Oil', category: 'Cooking oils', pack: 1, unit: 'L', retail: 175, stock: 30, threshold: 5, active: true, words: 'mustard oil|sarson tel|sarson ka tel|सरसों का तेल|ఆవ నూనె', steps: buildSteps(175, 155) },
  { name: 'Groundnut Oil', category: 'Cooking oils', pack: 1, unit: 'L', retail: 195, stock: 25, threshold: 5, active: true, words: 'groundnut oil|peanut oil|moongfali tel|मूंगफली तेल|వేరుశనగ నూనె', steps: buildSteps(195, 174) },
  { name: 'Pure Cow Ghee', category: 'Dairy', pack: 500, unit: 'ml', retail: 340, stock: 25, threshold: 4, active: true, words: 'pure cow ghee|cow ghee|ghee|desi ghee|घी|నెయ్యి', steps: buildSteps(340, 305) },
  { name: 'Fresh Curd', category: 'Dairy', pack: 500, unit: 'g', retail: 38, stock: 45, threshold: 6, active: true, words: 'fresh curd|curd|dahi|yogurt|दही|పెరుగు', steps: buildSteps(38, 33) },
  { name: 'Paneer', category: 'Dairy', pack: 200, unit: 'g', retail: 95, stock: 30, threshold: 5, active: true, words: 'paneer|cottage cheese|पनीर|పనీర్', steps: buildSteps(95, 84) },
  { name: 'Butter', category: 'Dairy', pack: 500, unit: 'g', retail: 275, stock: 25, threshold: 4, active: true, words: 'butter|salted butter|makkhan|मक्खन|వెన్న', steps: buildSteps(275, 248) },
  { name: 'Brown Bread', category: 'Dairy', pack: 1, unit: 'pc', retail: 50, stock: 40, threshold: 6, active: true, words: 'brown bread|bread|pav|ब्रेड|బ్రెడ్', steps: buildSteps(50, 44) },
  { name: 'Farm Eggs', category: 'Dairy', pack: 12, unit: 'pc', retail: 96, stock: 35, threshold: 5, active: true, words: 'farm eggs|eggs|egg|anda|ande|अंडे|గుడ్లు', steps: buildSteps(96, 84) },
  { name: 'Onions', category: 'Vegetables', pack: 1, unit: 'kg', retail: 42, stock: 60, threshold: 8, active: true, words: 'onions|onion|pyaaz|pyaz|प्याज|ఉల్లిపాయ', steps: buildSteps(42, 35) },
  { name: 'Potatoes', category: 'Vegetables', pack: 1, unit: 'kg', retail: 34, stock: 70, threshold: 8, active: true, words: 'potatoes|potato|aloo|alu|आलू|బంగాళాదుంప', steps: buildSteps(34, 28) },
  { name: 'Ginger Garlic', category: 'Vegetables', pack: 250, unit: 'g', retail: 45, stock: 35, threshold: 5, active: true, words: 'ginger garlic|adrak lahsun|ginger|garlic|अदरक|लहसुन|అల్లం వెల్లుల్లి', steps: buildSteps(45, 39) },
  { name: 'Iodised Salt', category: 'Spices', pack: 1, unit: 'kg', retail: 28, stock: 80, threshold: 10, active: true, words: 'iodised salt|salt|namak|नमक|ఉప్పు', steps: buildSteps(28, 24) },
  { name: 'Turmeric Powder', category: 'Spices', pack: 200, unit: 'g', retail: 62, stock: 40, threshold: 5, active: true, words: 'turmeric powder|turmeric|haldi|हल्दी|పసుపు', steps: buildSteps(62, 54) },
  { name: 'Red Chilli Powder', category: 'Spices', pack: 200, unit: 'g', retail: 85, stock: 35, threshold: 5, active: true, words: 'red chilli powder|chilli powder|lal mirch|mirch|मिर्च|కారం', steps: buildSteps(85, 74) },
  { name: 'Cumin Seeds', category: 'Spices', pack: 200, unit: 'g', retail: 115, stock: 30, threshold: 5, active: true, words: 'cumin seeds|cumin|jeera|जीरा|జీలకర్ర', steps: buildSteps(115, 100) },
  { name: 'Coriander Powder', category: 'Spices', pack: 200, unit: 'g', retail: 68, stock: 35, threshold: 5, active: true, words: 'coriander powder|dhaniya powder|dhaniya|धनिया|ధనియాల పొడి', steps: buildSteps(68, 59) },
  { name: 'Masala Chai Tea', category: 'Beverages', pack: 500, unit: 'g', retail: 240, stock: 30, threshold: 5, active: true, words: 'masala chai tea|tea powder|tea|chai|chai patti|चाय|టీ', steps: buildSteps(240, 212) },
  { name: 'Filter Coffee', category: 'Beverages', pack: 200, unit: 'g', retail: 185, stock: 25, threshold: 4, active: true, words: 'filter coffee|coffee|कॉफी|కాఫీ', steps: buildSteps(185, 162) },
  { name: 'Marie Biscuits', category: 'Snacks', pack: 250, unit: 'g', retail: 40, stock: 50, threshold: 6, active: true, words: 'marie biscuits|biscuits|biscuit|बिस्कुट|బిస్కెట్లు', steps: buildSteps(40, 35) },
]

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

/** Return a full 38-item Indian kirana catalogue for newly registered stores. */
export function fullKiranaShop(): Shop {
  const base = initialShop()
  return {
    ...base,
    products: [...base.products, ...EXTRA_KIRANA_ITEMS.map((item) => ({ ...item, steps: [...item.steps] }))],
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
