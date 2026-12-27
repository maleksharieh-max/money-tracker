// Days are stored as plain text like "2030-04-09" in the phone's own time zone.
// Going through UTC can shift a late night purchase to the next day, so we never do.

export type Day = string // "YYYY-MM-DD"
export type Month = string // "YYYY-MM"

const pad = (n: number) => String(n).padStart(2, '0')

export function toDay(date: Date): Day {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`
}

/** Noon keeps the date safe on the days the clocks change. */
export function fromDay(day: Day): Date {
  const [y, m, d] = day.split('-').map(Number)
  return new Date(y, m - 1, d, 12)
}

export const monthOf = (day: Day): Month => day.slice(0, 7)
export const dayNumber = (day: Day): number => Number(day.slice(8, 10))

export function daysInMonth(month: Month): number {
  const [y, m] = month.split('-').map(Number)
  return new Date(y, m, 0, 12).getDate()
}

export function shiftMonth(month: Month, by: number): Month {
  const [y, m] = month.split('-').map(Number)
  const date = new Date(y, m - 1 + by, 1, 12)
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}`
}

/** Whole days from a to b. */
export function daysBetween(a: Day, b: Day): number {
  return Math.round((fromDay(b).getTime() - fromDay(a).getTime()) / 86_400_000)
}

/** The 1st of the month after this day. */
export const nextFirst = (day: Day): Day => `${shiftMonth(monthOf(day), 1)}-01`
/** "January 1" */
export const plainDay = (day: Day): string => `${monthName(monthOf(day))} ${dayNumber(day)}`

export function monthName(month: Month, withYear = false): string {
  return fromDay(`${month}-01`).toLocaleDateString('en-CA', { month: 'long', ...(withYear ? { year: 'numeric' } : {}) })
}

export function friendlyDay(day: Day, today: Day): string {
  const ago = daysBetween(day, today)
  if (ago === 0) return 'Today'
  if (ago === 1) return 'Yesterday'
  return fromDay(day).toLocaleDateString('en-CA', { weekday: 'long', month: 'long', day: 'numeric' })
}
