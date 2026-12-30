import type { MerchantLanguage } from './merchantLanguage'

export type BillRef =
  | { kind: 'flat'; id: string; round: number; flat: string }
  | { kind: 'order' | 'entry' | 'receipt'; id: string }

export type BillLine = { name: string; qty: string; rate: number | null; amount: number | null }
export type Bill = {
  number: string
  shop: string
  date: number
  name: string
  flat: string
  lines: BillLine[]
  savings: number
  total: number
  paid: number
  due: number
  language: MerchantLanguage
  upi: string
  entry?: 'credit' | 'payment'
  declined?: boolean
}
export type BillChoice = {
  ref: BillRef
  label: string
  date: number
  total: number
  entry?: Bill['entry']
  apartment?:string
  phone?:string
  email?:string
  delivery?:{email?:string;whatsapp?:string}
}
export type IssuedBill = {
  bill: Bill
  token: string
  phone: string
  email: string
  emailReady?: boolean
}
