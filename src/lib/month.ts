import type { CategoryId, Kinds } from './categories'
import { dayNumber, daysBetween, daysInMonth, monthOf, type Day, type Month } from './dates'

export type Purchase = {
  id: string
  cents: number
  category: CategoryId
  date: Day
  place?: string
  note?: string
  source: 'quick'
  createdAt: number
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
  safeToday: number
  /** No spending days needed to get back to the line, or null if this month is too short for that. */
  quietDays: number | null
  spentToday: number
  /** Essential spending. No limit, and it never touches the tank. */
  essentials: number
  byCategory: Partial<Record<CategoryId, number>>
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
  for (const p of purchases) {
    if (monthOf(p.date) !== month) continue
    byCategory[p.category] = (byCategory[p.category] ?? 0) + p.cents
    if (plan.kinds[p.category] === 'discretionary') {
      spent += p.cents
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

  return {
    month, days, daysLeft, spent, left, line, margin, status,
    safeToday: Math.max(0, Math.floor((left - plan.save) / daysLeft)),
    quietDays, spentToday, essentials, byCategory,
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
  const fresh = `Fresh tank in ${plural(view.daysLeft, 'day')}`
  if (view.status === 'calm') {
    if (streak >= 2) return { word: 'On track', detail: `${plural(streak, 'day')} of no spending` }
    if (view.spent === 0) return { word: 'On track', detail: 'The tank is full' }
    return { word: 'On track', detail: `${format(Math.floor(view.margin / 100) * 100)} above today\u2019s line` }
  }
  if (view.status === 'near') {
    return { word: 'Close to the line', detail: view.margin >= 0 ? 'Right on pace' : 'Take it light today' }
  }
  if (view.left <= 0) return { word: 'Tank is empty', detail: fresh }
  if (view.quietDays === null) return { word: 'Below the line', detail: fresh }
  return { word: 'Below the line', detail: `${plural(view.quietDays, 'quiet day gets', 'quiet days get')} you back` }
}
