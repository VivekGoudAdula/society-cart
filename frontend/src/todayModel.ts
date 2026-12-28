export type TodayLowStockItem = {
  name: string
  unit: string
  stockPacks: number
  neededPacks: number
  remainingPacks: number
  threshold: number
  belowDemand: boolean
}

export type TodayOverdueCustomer = {
  _id: string
  name: string
  phone: string
  flat: string
  preferred_language: string
  balance: number
  days: number
  last_reminded_at?: number
  isDemo?: boolean
  whatsappUrl: string
  reminderText: string
}

export type TodayPendingDelivery = {
  code: string
  society: string
  title: string
  flatsPending: number
  isDemo?: boolean
}

export type TodayClosingRound = {
  code: string
  society: string
  title: string
  deadline: number
  flatsCount: number
  isDemo?: boolean
}

export type TodaySummary = {
  today: string
  slug: string
  hasDemoData?: boolean
  isDemoStore?: boolean
  collections: {
    daybookCash: number
    daybookUpi: number
    khataReceived: number
    total: number
  }
  rounds: {
    pendingDeliveries: TodayPendingDelivery[]
    pendingPublicDeliveries: number
    closingSoon: TodayClosingRound[]
  }
  lowStock: TodayLowStockItem[]
  udhaar: {
    outstanding: number
    remindersDueCount: number
    topOverdue: TodayOverdueCustomer[]
    upi: string
  }
  needsResponse: {
    unlistedCount: number
    newPublicOrdersCount: number
    total: number
  }
  reorder: {
    itemsToBuy: number
    estimatedCost: number
    hasCosts: boolean
  }
  insightsSummary: {
    weekRevenue: number
    allTimeRevenue: number
    margin: number | null
    marginPercent: number | null
    completedRounds: number
  }
}

/** Format a compact countdown until deadline for open rounds on the Today screen. */
export function formatCountdown(deadline: number, now: number, closingNowLabel: string): string {
  const diff = deadline - now
  if (diff <= 0) return closingNowLabel
  const totalMinutes = Math.ceil(diff / 60000)
  const days = Math.floor(totalMinutes / 1440)
  const hours = Math.floor((totalMinutes % 1440) / 60)
  const mins = totalMinutes % 60
  if (days > 0) return `${days}d ${hours}h`
  if (hours > 0) return `${hours}h ${mins}m`
  return `${totalMinutes}m`
}
