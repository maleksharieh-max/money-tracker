import { useState } from 'react'
import { CATEGORIES, type CategoryId } from '../lib/categories'
import { money } from '../lib/money'
import { monthName } from '../lib/dates'
import type { MonthView, Plan, Status } from '../lib/month'
import { BudgetForm, draftFrom, readDraft } from './BudgetForm'
import { CategoryIcon } from './icons'
import { NOT_SAVED, Sheet } from './Sheet'

type Props = { plan: Plan; view: MonthView; onSave: (p: Omit<Plan, 'month'>) => Promise<boolean>; onClose: () => void }

export function Budgets({ plan, view, onSave, onClose }: Props) {
  const [draft, setDraft] = useState<ReturnType<typeof draftFrom> | null>(null)
  const [problem, setProblem] = useState('')
  const discretionary = CATEGORIES.filter((c) => plan.kinds[c.id] === 'discretionary')
  const essentials = CATEGORIES.filter((c) => plan.kinds[c.id] === 'essential')
    .map((c) => ({ ...c, cents: view.byCategory[c.id] ?? 0 }))
    .sort((a, b) => b.cents - a.cents)
  const most = Math.max(1, ...essentials.map((c) => c.cents))

  return (
    <Sheet title={draft ? 'Change budgets' : `${monthName(view.month)} budgets`} onClose={onClose} tall>
      {(close) =>
        draft ? (
          <>
            <div className="scroll" tabIndex={0}>
              <BudgetForm draft={draft} onChange={(d) => { setDraft(d); setProblem('') }} />
            </div>
            <div className="foot">
              {problem && <p className="problem" role="alert">{problem}</p>}
              <button type="button" className="primary" onClick={async () => {
                const next = readDraft(draft)
                if ('problem' in next) return setProblem(next.problem)
                if (await onSave(next)) close()
                else setProblem(NOT_SAVED)
              }}>Save budgets</button>
            </div>
          </>
        ) : (
          <>
            <div className="scroll" tabIndex={0}>
              <div className="rack-title"><h3>Discretionary</h3><span>{money(view.spent)} used</span></div>
              <div className="rack">
                {discretionary.map((c) => (
                  <Tube key={c.id} id={c.id} name={c.name} limit={plan.limits[c.id]} spent={view.byCategory[c.id] ?? 0} view={view} />
                ))}
                <div className="rack-bar" aria-hidden="true" />
              </div>
              <div className="rack-title"><h3>Essential</h3><span>{money(view.essentials)}, no limit</span></div>
              <ul className="bars">
                {essentials.map((c) => (
                  <li key={c.id}>
                    <CategoryIcon id={c.id} size={20} />
                    <span className="bar-name">{c.name}</span>
                    <span className="bar" aria-hidden="true"><i style={{ transform: `scaleX(${c.cents / most})` }} /></span>
                    <span className="bar-sum">{money(c.cents)}</span>
                  </li>
                ))}
              </ul>
            </div>
            <div className="foot">
              <button type="button" className="secondary" onClick={() => setDraft(draftFrom(plan))}>Change budgets</button>
            </div>
          </>
        )
      }
    </Sheet>
  )
}

/** One test tube per category, draining the same way the big tank does. */
function Tube({ id, name, limit, spent, view }: { id: CategoryId; name: string; limit?: number; spent: number; view: MonthView }) {
  const left = limit ? limit - spent : 0
  const share = limit ? Math.max(0, Math.min(1, left / limit)) : 0
  const pace = (view.daysLeft - 1) / view.days
  const status: Status = !limit || share >= pace ? 'calm' : share >= pace - 0.12 && left > 0 ? 'near' : 'low'
  const top = 18
  const floor = 150
  const y = floor - (floor - top - 8) * share
  const lineY = floor - (floor - top - 8) * pace
  return (
    <div className={`tube is-${status}${limit ? '' : ' no-limit'}`}>
      <svg viewBox="0 0 64 160" aria-hidden="true">
        <defs>
          <linearGradient id={`tw-${id}`} x1="0" x2="0" y1="0" y2="1">
            <stop offset="0" className="w-top" /><stop offset=".5" className="w-mid" /><stop offset="1" className="w-deep" />
          </linearGradient>
          <linearGradient id={`tr-${id}`}>
            <stop offset="0" stopColor="#03181f" stopOpacity=".34" /><stop offset=".25" stopColor="#fff" stopOpacity=".22" />
            <stop offset=".6" stopColor="#fff" stopOpacity="0" /><stop offset="1" stopColor="#03181f" stopOpacity=".38" />
          </linearGradient>
          <clipPath id={`tc-${id}`}><path d="M15 8V133a17 17 0 0 0 34 0V8z" /></clipPath>
        </defs>
        <path d="M12 8V133a20 20 0 0 0 40 0V8z" className="tube-glass" />
        <g clipPath={`url(#tc-${id})`}>
          {share > 0 && (
            <>
              <rect x="15" y={y} width="34" height={160 - y} fill={`url(#tw-${id})`} />
              <ellipse cx="32" cy={y} rx="17" ry="3.6" className="tube-top" />
            </>
          )}
        </g>
        <path d="M12 8V133a20 20 0 0 0 40 0V8z" fill={`url(#tr-${id})`} />
        {limit && <path d={`M11 ${lineY}a21 4.2 0 0 0 42 0`} className="tube-band-under" />}
        {limit && <path d={`M11 ${lineY}a21 4.2 0 0 0 42 0`} className="tube-band" />}
        <rect x="17" y="16" width="3" height="104" rx="1.5" fill="#fff" opacity=".5" />
        <ellipse cx="32" cy="8" rx="22" ry="4.4" className="tube-rim" />
      </svg>
      <strong>{name}</strong>
      <span>{!limit ? `${money(spent)} used` : left > 0 ? `${money(left)} left` : left === 0 ? 'All used' : `${money(-left)} past`}</span>
    </div>
  )
}
