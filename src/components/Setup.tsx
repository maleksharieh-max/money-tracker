import { useState } from 'react'
import { defaultKinds } from '../lib/categories'
import { dayNumber, monthName, monthOf, nextFirst, plainDay, type Day } from '../lib/dates'
import { parseCents } from '../lib/money'
import { viewMonth, type Plan } from '../lib/month'
import { BudgetForm, MoneyInput, readDraft, type Draft } from './BudgetForm'
import { PilePicture } from './PilePicture'

type Props = { today: Day; onDone: (plan: Plan, alreadySpent: number, startsOn: Day | null) => Promise<boolean> }

export function Setup({ today, onDone }: Props) {
  const [draft, setDraft] = useState<Draft>({ tank: '', save: '', limits: {}, kinds: defaultKinds() })
  const [already, setAlready] = useState('')
  const [problem, setProblem] = useState('')
  const [later, setLater] = useState(false)
  const first = nextFirst(today)
  const month = monthOf(today)
  const tank = parseCents(draft.tank) ?? 0
  const save = Math.min(parseCents(draft.save) ?? 0, tank)
  const spent = parseCents(already) ?? 0
  const preview = tank > save ? viewMonth({ month, tank, save, limits: {}, kinds: draft.kinds }, [], later ? first : today, later ? 0 : spent) : null

  return (
    <main className="setup">
      <div className="setup-scene">
        <PilePicture plan={tank > save ? { month, tank, save, limits: {}, kinds: draft.kinds } : null} view={preview} />
      </div>
      <div className="setup-form">
        <h1>Set up your month</h1>
        <p className="lead">Your money is a pile with one sheet for each day. Spending takes sheets off the top. If the pile still reaches Today, you&rsquo;re good.</p>
        <BudgetForm draft={draft} onChange={(d) => { setDraft(d); setProblem('') }}>
          {dayNumber(today) > 1 && (
            <fieldset className="when-start">
              <legend>When should it start counting?</legend>
              <div className="tabs">
                <button type="button" aria-pressed={!later} onClick={() => setLater(false)}>Today</button>
                <button type="button" aria-pressed={later} onClick={() => setLater(true)}>{plainDay(first)}</button>
              </div>
            </fieldset>
          )}
          {!later && <div className="field">
            <div>
              <strong>Already spent in {monthName(month)}</strong>
              <p>Optional. Discretionary only, a rough number is fine.</p>
            </div>
            <MoneyInput big label={`Already spent in ${monthName(month)}`} value={already} onChange={setAlready} />
          </div>}
        </BudgetForm>
        {problem && <p className="problem" role="alert">{problem}</p>}
        <button type="button" className="primary" onClick={() => {
          const next = readDraft(draft)
          if ('problem' in next) return setProblem(next.problem)
          if (later) return void onDone({ month, ...next }, 0, first)
          if (already.trim() && parseCents(already) === null) return setProblem('The amount already spent needs to be a number.')
          void onDone({ month, ...next }, spent, null)
        }}>{later ? `Start on ${plainDay(first)}` : 'Start tracking'}</button>
        <p className="hint">These numbers stay on this phone. You can change them any time.</p>
      </div>
    </main>
  )
}
