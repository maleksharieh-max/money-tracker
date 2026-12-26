import { useState } from 'react'
import { defaultKinds } from '../lib/categories'
import { monthName, monthOf, type Day } from '../lib/dates'
import { money, parseCents } from '../lib/money'
import { describe, viewMonth, type Plan } from '../lib/month'
import { BudgetForm, MoneyInput, readDraft, type Draft } from './BudgetForm'
import { Block } from './Block'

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
        <div className="tile t-main">
          <Block tank={tank || 1} left={tank ? Math.max(0, tank - spent) : 0} line={preview?.line} status={preview?.status ?? 'calm'} words={preview ? describe(preview, 0, money) : { word: 'Your month', detail: 'Type an amount to fill it' }} />
        </div>
      </div>
      <div className="setup-form">
        <h1>Set up your month</h1>
        <p className="lead">Your money is one solid block. It shrinks as you spend, and the dashed line is where it should be today.</p>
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

/** iPhones keep Safari and home screen apps apart, so numbers typed in Safari would not come along. */
export function InstallFirst({ onSkip }: { onSkip: () => void }) {
  return (
    <main className="setup">
      <div className="setup-scene">
        <div className="tile t-main"><Block tank={62000} left={41000} line={31000} status="calm" words={{ word: 'On track', detail: 'This is an example' }} /></div>
      </div>
      <div className="setup-form install">
        <h1>Put it on your home screen</h1>
        <p className="lead">Do this before typing anything in. Your iPhone keeps Safari and home screen apps separate, so numbers typed here won&rsquo;t follow you.</p>
        <ol>
          <li><ShareIcon /><span>Tap <b>Share</b> in Safari. It may be inside the <b>&hellip;</b> menu.</span></li>
          <li><PlusIcon /><span>Scroll down and tap <b>Add to Home Screen</b>, then <b>Add</b>.</span></li>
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
