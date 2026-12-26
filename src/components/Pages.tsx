import type { CSSProperties } from 'react'
import { CATEGORIES } from '../lib/categories'
import { money } from '../lib/money'
import type { MonthView, Plan } from '../lib/month'
import { wholeDollars } from './Block'
import { Cents, toneVar } from './Home'
import { CategoryIcon } from './icons'
import { Morph } from './Morph'

type Props = { plan: Plan; view: MonthView; from: () => HTMLElement | null; onClose: () => void; onLeave: () => void }

const step = (i: number) => ({ '--i': i }) as CSSProperties

export function SafePage({ plan, view, ...morph }: Props) {
  const free = Math.max(0, view.left - plan.save)
  const after = view.daysLeft - 1
  const tomorrow = (spend: number) => money(Math.max(0, Math.floor((free - spend) / after)), { alwaysCents: true })
  const used = view.safeToday === 0 && view.spentToday > 0
  return (
    <Morph title="Safe to spend today" className="is-safe" {...morph}>
      {() => (
        <div className="scroll fill">
          <p className="hero" data-hero><Cents cents={view.safeToday} /></p>
          <p className="lead pop" style={step(0)}>
            {used
              ? `Today\u2019s share is used up${view.safeTomorrow === null ? '.' : `. Tomorrow you get ${money(view.safeTomorrow, { alwaysCents: true })}.`}`
              : `${wholeDollars(free)} to spend, shared over ${view.daysLeft === 1 ? 'the last day' : `${view.daysLeft} days`}${view.spentToday ? `, minus the ${money(view.spentToday)} from today` : ', counting today'}.`}
          </p>
          {after > 0 && free > 0 && (
            <ul className="lines at-end">
              {[0, 1000, 3000].filter((s) => s <= free).map((s, i) => (
                <li className="pop" style={step(i + 2)} key={s}><span>{s ? `Spend ${money(s)} more` : 'Stop here today'}</span><b>{tomorrow(s)} tomorrow</b></li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Morph>
  )
}

export function EssentialsPage({ plan, view, ...morph }: Props) {
  const list = CATEGORIES.filter((c) => plan.kinds[c.id] === 'essential').map((c) => ({ ...c, cents: view.byCategory[c.id] ?? 0 })).sort((a, b) => b.cents - a.cents)
  const most = Math.max(1, ...list.map((c) => c.cents))
  return (
    <Morph title="Essentials" {...morph}>
      {() => (
        <div className="scroll">
          <p className="hero" data-hero>{wholeDollars(view.essentials)}</p>
          <p className="lead pop" style={step(0)}>No limit, and none of it touches your discretionary money.</p>
          <ul className="big-bars">
            {list.map((c, i) => (
              <li className="pop" style={step(i + 1)} key={c.id}>
                <p><CategoryIcon id={c.id} size={20} /><span>{c.name}</span><b>{money(c.cents)}</b></p>
                <span className="big-bar"><i style={{ '--s': c.cents / most, '--i': i } as CSSProperties} /></span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Morph>
  )
}

export function SavingsPage({ plan, view, ...morph }: Props) {
  const saving = Math.max(0, Math.min(plan.save, view.left))
  const extra = Math.max(0, view.left - plan.save)
  const full = plan.save > 0 ? saving / plan.save : 0
  return (
    <Morph title="Heading to savings" {...morph}>
      {() => (
        <div className="scroll fill" style={toneVar(full >= 1 ? 'calm' : 'near')}>
          <p className="hero" data-hero>{wholeDollars(saving)}</p>
          <p className="lead pop" style={step(0)}>
            {!plan.save
              ? 'You haven\u2019t set an amount to save. You can add one in Budgets.'
              : full >= 1
                ? `Your ${money(plan.save)} for this month is safe. Whatever else is left on the last day goes with it.`
                : saving > 0
                  ? `Part of this month\u2019s ${money(plan.save)} has been used. A few quiet days will protect the rest.`
                  : `This month\u2019s ${money(plan.save)} went to other things. Next month is a fresh start.`}
          </p>
          <div className="save-stack at-end pop" style={step(2)} aria-hidden="true">
            <span className="save-extra" style={{ flexGrow: Math.max(0.0001, extra) }}><b>{wholeDollars(extra)}</b> still to spend</span>
            <span className="save-core" style={{ flexGrow: Math.max(plan.save, 1), '--full': full } as CSSProperties} data-low={full < 0.3 ? '' : undefined}><b>{wholeDollars(saving)}</b> to save</span>
          </div>
        </div>
      )}
    </Morph>
  )
}
