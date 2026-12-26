import { useState, type ReactNode } from 'react'
import { categoryName } from '../lib/categories'
import { friendlyDay, monthName, monthOf, shiftMonth, type Day } from '../lib/dates'
import { money } from '../lib/money'
import type { Plan, Purchase } from '../lib/month'
import { CategoryIcon } from './icons'
import { Morph } from './Morph'

type Props = { purchases: Purchase[]; planFor: (month: string) => Plan; today: Day; opening: Record<string, number>; from: () => HTMLElement | null; message: ReactNode; onEdit: (p: Purchase, from: () => HTMLElement | null) => void; onClose: () => void; onLeave: () => void }

export function Purchases({ purchases, planFor, today, opening, from, message, onEdit, onClose, onLeave }: Props) {
  const thisMonth = monthOf(today)
  const [month, setMonth] = useState(thisMonth)
  const plan = planFor(month)
  const list = purchases
    .filter((p) => monthOf(p.date) === month)
    .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt)
  const first = [...purchases.map((p) => monthOf(p.date)), ...Object.keys(opening)].sort()[0] ?? thisMonth
  const before = opening[month] ?? 0
  const sum = (kind: string) => list.reduce((n, p) => (plan.kinds[p.category] === kind ? n + p.cents : n), 0)
  const days = [...new Set(list.map((p) => p.date))]

  return (
    <Morph title="Purchases" from={from} onClose={onClose} onLeave={onLeave}>
      {() => (<>
        <div className="scroll" tabIndex={0}>
          <div className="month-nav">
            <button type="button" disabled={month <= first} onClick={() => setMonth(shiftMonth(month, -1))} aria-label="Earlier month"><Chevron /></button>
            <strong aria-live="polite">{monthName(month, month.slice(0, 4) !== thisMonth.slice(0, 4))}</strong>
            <button type="button" disabled={month >= thisMonth} onClick={() => setMonth(shiftMonth(month, 1))} aria-label="Later month"><Chevron flip /></button>
          </div>
          <dl className="split">
            <div><dt>Discretionary</dt><dd>{money(sum('discretionary') + before)}</dd></div>
            <div><dt>Essential</dt><dd>{money(sum('essential'))}</dd></div>
          </dl>
          {days.length === 0 && (
            <p className="blank">{month === thisMonth ? 'Nothing here yet. Close this and tap Add a purchase after your next purchase.' : 'No purchases saved for this month.'}</p>
          )}
          {days.map((day) => (
            <section key={day} className="day">
              <h3>{friendlyDay(day, today)}</h3>
              <ul>
                {list.filter((p) => p.date === day).map((p) => (
                  <li key={p.id}>
                    <button type="button" onClick={(e) => { const el = e.currentTarget; onEdit(p, () => el) }}>
                      <CategoryIcon id={p.category} size={22} />
                      <span className="what">
                        {p.place || categoryName(p.category)}
                        {(p.note || p.place) && <small>{p.note || categoryName(p.category)}</small>}
                      </span>
                      <span className="sum-cell">{money(p.cents, { alwaysCents: true })}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          ))}
          {before > 0 && <p className="blank">Plus {money(before)} you had already spent before setting up the app.</p>}
          {days.length > 0 && <p className="blank">Tap a purchase to change or delete it.</p>}
        </div>
        {message}
      </>)}
    </Morph>
  )
}

const Chevron = ({ flip }: { flip?: boolean }) => (
  <svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true" style={flip ? { transform: 'scaleX(-1)' } : undefined}>
    <path d="M15 4.5L7.5 12l7.5 7.5" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" />
  </svg>
)
