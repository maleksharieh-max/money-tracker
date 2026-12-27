import type { CategoryId, Kinds } from './categories'
import { dayNumber, daysBetween, daysInMonth, monthOf, type Day, type Month } from './dates'

export type Purchase = {
  id: string
  /** Below zero is a refund. */
  cents: number
  category: CategoryId
  date: Day
  place?: string
  note?: string
  source: 'quick' | 'tap' | 'bank'
  createdAt: number
  /** No rule knew this place. Counts as Other until it is sorted. */
  unsorted?: true
  /** The bank row or Apple Pay line this came from, so the same one is never added twice. */
  bank?: string
  tap?: string
  /** The bank or Wallet notification it was also heard from. */
  alert?: string
}

/** The budget as it stood from `month` onward. Old months keep the plan they had. */
export type Plan = {
  month: Month
  /** Discretionary money that goes in the tank at the start of the month. */
  tank: number
  /** The part at the bottom that is meant to be left over. */
  save: number
  limits: Partial<Record<CategoryId, number>>
  kinds: Kinds
}

export type Status = 'calm' | 'near' | 'low'

export type MonthView = {
  month: Month
  days: number
  /** Counts today. */
  daysLeft: number
  /** Discretionary spending, which is what drains the tank. */
  spent: number
  left: number
  /** Where the level should be at the end of today. */
  line: number
  /** How far above (+) or below (−) the line we are. */
  margin: number
  status: Status
  /** Today's share, minus what today has already used. Drops to 0 once it is spent. */
  safeToday: number
  /** What tomorrow's share would be if nothing else is spent today, or null on the last day. */
  safeTomorrow: number | null
  /** No spending days needed to get back to the line, or null if this month is too short for that. */
  quietDays: number | null
  spentToday: number
  /** Essential spending. No limit, and it never touches the tank. */
  essentials: number
  byCategory: Partial<Record<CategoryId, number>>
  /** Discretionary spending on each day of the month. */
  byDay: number[]
  /** What was left at the end of each day so far. For days still to come, where the line will be. */
  course: number[]
}

export function planFor(plans: Plan[], month: Month): Plan | undefined {
  const sorted = [...plans].sort((a, b) => a.month.localeCompare(b.month))
  return sorted.filter((p) => p.month <= month).at(-1) ?? sorted[0]
}

export function viewMonth(plan: Plan, purchases: Purchase[], today: Day, alreadySpent = 0): MonthView {
  const month = monthOf(today)
  const days = daysInMonth(month)
  const day = dayNumber(today)
  const daysLeft = days - day + 1

  const byCategory: MonthView['byCategory'] = {}
  let spent = alreadySpent
  let essentials = 0
  let spentToday = 0
  const byDay: number[] = Array(days).fill(0)
  for (const p of purchases) {
    if (monthOf(p.date) !== month) continue
    byCategory[p.category] = (byCategory[p.category] ?? 0) + p.cents
    if (plan.kinds[p.category] === 'discretionary') {
      spent += p.cents
      byDay[dayNumber(p.date) - 1] += p.cents
      if (p.date === today) spentToday += p.cents
    } else essentials += p.cents
  }

  const spendable = plan.tank - plan.save
  const share = spendable / days // one day's worth
  const left = plan.tank - spent
  const line = plan.save + Math.round((spendable * (days - day)) / days)
  const margin = left - line

  // "Close" means within 5% of the line. A full, untouched tank is always calm.
  const band = spendable * 0.05
  const status: Status = margin >= Math.floor(Math.min(band, share)) ? 'calm' : margin >= -band ? 'near' : 'low'

  let quietDays: number | null = 0
  if (margin < 0) {
    quietDays = Math.ceil(-margin / share)
    if (quietDays > days - day) quietDays = null
  }

  let running = plan.tank - alreadySpent
  const course = byDay.map((cents, i) => {
    running -= cents
    return i < day ? running : plan.save + Math.round((spendable * (days - 1 - i)) / days)
  })

  // Split what was left this morning, not what is left now. Otherwise spending today's share
  // would leave the app saying nearly the same amount is still safe today.
  const share0 = Math.floor((left + spentToday - plan.save) / daysLeft)

  return {
    month, days, daysLeft, spent, left, line, margin, status,
    safeToday: Math.max(0, Math.min(share0 - spentToday, left - plan.save)),
    safeTomorrow: daysLeft > 1 ? Math.max(0, Math.floor((left - plan.save) / (daysLeft - 1))) : null,
    quietDays, spentToday, essentials, byCategory, byDay, course,
  }
}

/** Full days in a row, ending yesterday, with no discretionary spending. Essentials don't break it. */
export function quietStreak(plan: Plan, purchases: Purchase[], today: Day, startedOn: Day): number {
  let last: Day | null = null
  for (const p of purchases) {
    if (plan.kinds[p.category] !== 'discretionary') continue
    if (p.date >= today) return 0
    if (!last || p.date > last) last = p.date
  }
  // The day the app was set up is a part day, so it counts the same as a spending day.
  const from = last && last > startedOn ? last : startedOn
  return Math.max(0, daysBetween(from, today) - 1)
}

export type Message = { word: string; detail: string }

const plural = (n: number, one: string, many = one + 's') => `${n} ${n === 1 ? one : many}`

/** The words under the picture. Always says what helps next, never tells you off. */
export function describe(view: MonthView, streak: number, format: (cents: number) => string): Message {
  const fresh = `Starts fresh in ${plural(view.daysLeft, 'day')}`
  if (view.status === 'calm') {
    if (streak >= 2) return { word: 'On track', detail: `${plural(streak, 'day')} of no spending` }
    if (view.spent === 0) return { word: 'On track', detail: 'Nothing spent yet' }
    return { word: 'On track', detail: `${format(Math.floor(view.margin / 100) * 100)} ahead of today` }
  }
  if (view.status === 'near') {
    return { word: 'Even with today', detail: view.margin >= 0 ? 'Right on pace' : 'Take it light today' }
  }
  if (view.left <= 0) {
    const past = view.left < 0 ? `${format(-view.left)} past, fresh start in ${plural(view.daysLeft, 'day')}` : fresh
    return { word: 'All spent', detail: past }
  }
  if (view.quietDays === null) return { word: 'Behind today', detail: fresh }
  return { word: 'Behind today', detail: `${plural(view.quietDays, 'quiet day gets', 'quiet days get')} you back` }
}
