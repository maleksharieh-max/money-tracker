import { useMemo, useState, type CSSProperties } from 'react'
import { categoryName, type CategoryId } from '../lib/categories'
import { fromDay, plainDay, type Day } from '../lib/dates'
import { money } from '../lib/money'
import type { MonthView, Plan, Purchase } from '../lib/month'
import { spendingFor } from '../lib/spending'
import { CategoryIcon } from './icons'

type From = () => HTMLElement | null
type Props = {
  plan: Plan
  view: MonthView
  purchases: Purchase[]
  today: Day
  notYet: boolean
  shown: boolean
  waiting: number
  onEdit: (p: Purchase, from: From) => void
  onSort: (from: From) => void
}

const shortDay = (day: Day, today: Day) => (day === today ? 'Today' : fromDay(day).toLocaleDateString('en-CA', { month: 'short', day: 'numeric' }).replace('.', ''))
const exact = (cents: number) => money(cents, { alwaysCents: true })

/** The month so far, already sorted. Tap a kind to see what's in it, tap a purchase to move it somewhere else. */
export function Spending({ plan, view, purchases, today, notYet, shown, waiting, onEdit, onSort }: Props) {
  const [open, setOpen] = useState<CategoryId | null>(null)
  const groups = useMemo(() => spendingFor(plan, purchases, view.month, view.days), [plan, purchases, view.month, view.days])
  const before = view.spent - (groups.find((g) => g.kind === 'discretionary')?.total ?? 0)
  let row = 0

  return (
    <div className={`spend-list${shown ? ' is-shown' : ''}`} aria-hidden={!shown}>
      {waiting > 0 && (
        <button type="button" className="to-sort" onClick={(e) => { const el = e.currentTarget; onSort(() => el) }}>
          <b>{waiting === 1 ? '1 new place' : `${waiting} new places`}</b><span>Tell me where {waiting === 1 ? 'it goes' : 'they go'}, once</span>
        </button>
      )}
      {!groups.length && before <= 0 && <p className="blank">{notYet ? `Nothing counts until ${plainDay(today)}. After that, purchases sort themselves here.` : 'Nothing spent yet. Purchases sort themselves here as they come in.'}</p>}
      {(['discretionary', 'essential'] as const).map((kind) => {
        const g = groups.find((x) => x.kind === kind)
        const extra = kind === 'discretionary' && before > 0
        if (!g && !extra) return null
        return (
          <section key={kind} className={`is-${kind}`}>
            <h2>{kind === 'discretionary' ? 'From your limit' : 'Essentials, no limit'}<span>{exact(kind === 'discretionary' ? view.spent : g!.total)}</span></h2>
            <ul>
              {g?.lines.map((l) => {
                const isOpen = open === l.id
                return (
                  <li key={l.id} style={{ '--i': row++ } as CSSProperties}>
                    <button type="button" className="line" aria-expanded={isOpen} onClick={() => setOpen(isOpen ? null : l.id)}>
                      <CategoryIcon id={l.id} size={24} />
                      <span className="line-name">{l.name}<small>{l.items.length === 1 ? '1 purchase' : `${l.items.length} purchases`}{l.left !== null && (l.left > 0 ? `, ${money(Math.floor(l.left / 100) * 100)} left` : ', limit reached')}</small></span>
                      <b>{exact(l.used)}</b>
                      <i className="bar" style={{ '--share': l.share, '--sheets': l.sheets } as CSSProperties} aria-hidden="true" />
                    </button>
                    <div className={`inside${isOpen ? ' is-open' : ''}`} inert={!isOpen}>
                      <ul>
                        {l.items.map((p) => (
                          <li key={p.id}>
                            <button type="button" onClick={(e) => { const el = e.currentTarget; onEdit(p, () => el) }}>
                              <span>{p.place || p.note || categoryName(p.category)}</span><small>{shortDay(p.date, today)}</small><b>{exact(p.cents)}</b>
                            </button>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </li>
                )
              })}
              {extra && <li className="line is-before"><span className="line-name">Before the app<small>What you had already spent</small></span><b>{exact(before)}</b></li>}
            </ul>
          </section>
        )
      })}
    </div>
  )
}
