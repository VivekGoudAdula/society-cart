export type Member = { name: string; flat: string; packs: number[]; merchant?: boolean; approved?: boolean }
export type Room = {
  rehearsal?: boolean
  isDemo?: boolean
  storeOwner?:string
  storeCode?:string
  otherReserved?:number[]
  sharedVersion?:number
  linkedRequests?: { code: string; name: string; requests: import('./buying').UnlistedRequest[] }[]
  access?: string[]
  memberCount: number
  orderingCount: number
  shop: import('./catalog').Shop
  next?: { title: string; pickup: string; deadline: number }
  round: import('./buying').BuyingRound
  history: import('./buying').BuyingRound[]
  name: string
  store: string
  code: string
  flat: string
  token: string
  packed: boolean
  version: number
  members: Member[]
  messages: { flat: string; name: string; text: string; time: number }[]
}
export type RequestData = Record<string, unknown>
export async function request(body: RequestData): Promise<Room> {
  const res = await fetch('/api/room', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(15000),
  })
  const result = await res.json()
  if (res.status === 401 || (res.status === 403 && body.action === 'read')) location.reload()
  if (!res.ok) throw new Error(result.error)
  return result
}
