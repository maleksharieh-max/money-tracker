import { useState } from 'react'
import { defaultKinds } from '../lib/categories'
import { monthName, monthOf, type Day } from '../lib/dates'
import { parseCents } from '../lib/money'
import { viewMonth, type Plan } from '../lib/month'
import { BudgetForm, MoneyInput, readDraft, type Draft } from './BudgetForm'
import { PilePicture } from './PilePicture'

type Props = { today: Day; onDone: (plan: Plan, alreadySpent: number) => Promise<boolean> }

export function Setup({ today, onDone }: Props) {
  const [draft, setDraft] = useState<Draft>({ tank: '', save: '', limits: {}, kinds: defaultKinds() })
  const [already, setAlready] = useState('')
  const [problem, setProblem] = useState('')
  const month = monthOf(today)
  const tank = parseCents(draft.tank) ?? 0
  const save = Math.min(parseCents(draft.save) ?? 0, tank)
  const spent = parseCents(already) ?? 0
  const preview = tank > save ? viewMonth({ month, tank, save, limits: {}, kinds: draft.kinds }, [], today, spent) : null

  return (
    <main className="setup">
      <div className="setup-scene">
        <PilePicture plan={tank > save ? { month, tank, save, limits: {}, kinds: draft.kinds } : null} view={preview} />
      </div>
      <div className="setup-form">
        <h1>Set up your month</h1>
        <p className="lead">Your money is a pile with one sheet for each day. Spending takes sheets off the top. If the pile still reaches Today, you&rsquo;re good.</p>
        <BudgetForm draft={draft} onChange={(d) => { setDraft(d); setProblem('') }}>
          <div className="field">
            <div>
              <strong>Already spent in {monthName(month)}</strong>
              <p>Optional. Discretionary only, a rough number is fine.</p>
            </div>
            <MoneyInput big label={`Already spent in ${monthName(month)}`} value={already} onChange={setAlready} />
          </div>
        </BudgetForm>
        {problem && <p className="problem" role="alert">{problem}</p>}
        <button type="button" className="primary" onClick={() => {
          const next = readDraft(draft)
          if ('problem' in next) return setProblem(next.problem)
          if (already.trim() && parseCents(already) === null) return setProblem('The amount already spent needs to be a number.')
          void onDone({ month, ...next }, spent)
        }}>Start tracking</button>
        <p className="hint">These numbers stay on this phone. You can change them any time.</p>
      </div>
    </main>
  )
}

const EXAMPLE: Plan = { month: '2030-04', tank: 62000, save: 8000, limits: {}, kinds: defaultKinds() }

/** iPhones keep Safari and home screen apps apart, so numbers typed in Safari would not come along. */
export function InstallFirst({ onSkip }: { onSkip: () => void }) {
  return (
    <main className="setup">
      <div className="setup-scene">
        <PilePicture plan={EXAMPLE} view={viewMonth(EXAMPLE, [], '2030-04-12', 15000)} />
      </div>
      <div className="setup-form install">
        <h1>Put it on your home screen</h1>
        <p className="lead">Do this before typing anything in. Your iPhone keeps Safari and home screen apps separate, so numbers typed here won&rsquo;t follow you.</p>
        <ol>
          <li><ShareIcon /><span>Tap <b>Share</b> in Safari. On newer iPhones it&rsquo;s inside the menu button beside the address.</span></li>
          <li><PlusIcon /><span>Tap <b>Add to Home Screen</b>. Leave <b>Open as Web App</b> on, then tap <b>Add</b>.</span></li>
          <li><AppIcon /><span>Close Safari and open <b>Money Tracker</b> from your home screen.</span></li>
        </ol>
        <button type="button" className="text-button" onClick={onSkip}>Use it in Safari instead</button>
      </div>
    </main>
  )
}

const ShareIcon = () => (
  <svg viewBox="0 0 28 28" width="34" height="34" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
    <path d="M9.5 11H7a2 2 0 0 0-2 2v9.5a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V13a2 2 0 0 0-2-2h-2.5M14 17.5V3.5M9.8 7.5L14 3.3l4.2 4.2" />
  </svg>
)
const PlusIcon = () => (
  <svg viewBox="0 0 28 28" width="34" height="34" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
    <rect x="4" y="4" width="20" height="20" rx="5" /><path d="M14 9.5v9M9.5 14h9" />
  </svg>
)
const AppIcon = () => <img src={`${import.meta.env.BASE_URL}icon-192.png`} width="34" height="34" alt="" />
