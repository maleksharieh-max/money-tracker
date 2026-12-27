import { CATEGORIES, type CategoryId, type Kind } from './categories'
import { monthOf, type Month } from './dates'
import type { Plan, Purchase } from './month'
import { placeKey, readPlace } from './places'

/** One kind of spending this month, with everything bought in it. */
export type Line = { id: CategoryId; name: string; used: number; left: number | null; items: Purchase[]; share: number; sheets: number }
export type Group = { kind: Kind; total: number; lines: Line[] }

/** The month so far, biggest first. Bars are compared with the biggest one, and one sheet is one day of spending money. */
export function spendingFor(plan: Plan, purchases: Purchase[], month: Month, days: number): Group[] {
  const mine = purchases.filter((p) => monthOf(p.date) === month)
  const day = (plan.tank - plan.save) / days
  const lines = CATEGORIES.map((c) => {
    const items = mine.filter((p) => p.category === c.id).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt)
    const used = items.reduce((n, p) => n + p.cents, 0)
    const limit = plan.kinds[c.id] === 'discretionary' ? plan.limits[c.id] : undefined
    return { id: c.id, name: c.name, used, left: limit ? limit - used : null, items, share: 0, sheets: Math.max(1, used / day) }
  }).filter((l) => l.items.length)
  const most = Math.max(1, ...lines.map((l) => l.used))
  return (['discretionary', 'essential'] as const).map((kind) => {
    const own = lines.filter((l) => plan.kinds[l.id] === kind).map((l) => ({ ...l, share: Math.max(0, l.used / most) })).sort((a, b) => b.used - a.used)
    return { kind, total: own.reduce((n, l) => n + l.used, 0), lines: own }
  }).filter((g) => g.lines.length)
}

/** Places that couldn't be sorted when they came in, but can be now. */
export function sortable(purchases: Purchase[], learned: Record<string, CategoryId>): Purchase[] {
  return purchases.flatMap((p) => {
    if (!p.unsorted || !p.place) return []
    const category = learned[placeKey(p.place)] ?? readPlace(p.place).category
    if (!category) return []
    const { unsorted: _, ...rest } = p
    return [{ ...rest, category }]
  })
}
