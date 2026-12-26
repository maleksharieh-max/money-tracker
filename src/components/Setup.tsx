import { useState } from 'react'
import { defaultKinds } from '../lib/categories'
import { monthName, monthOf, type Day } from '../lib/dates'
import { money, parseCents } from '../lib/money'
import { viewMonth, type Plan } from '../lib/month'
import { BudgetForm, MoneyInput, readDraft, type Draft } from './BudgetForm'
import { Tank } from './Tank'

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
        <Tank quiet tank={tank} left={Math.max(0, tank - spent)} save={save} line={preview?.line} status={preview?.status ?? 'calm'}
          label={preview ? `Preview of your tank with ${money(preview.left)} in it` : 'Preview of your tank, empty for now'} />
      </div>
      <div className="setup-form">
        <h1>Fill your tank</h1>
        <p className="lead">It starts full every month and drains as you spend. Stay above the line and you&rsquo;re good.</p>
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
        <Tank tank={7} left={5} save={1} status="calm" label="A glass tank most of the way full" bare />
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
  <svg viewBox="0 0 28 28" width="34" height="34" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round">
    <path d="M9.5 11H7a2 2 0 0 0-2 2v9.5a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2V13a2 2 0 0 0-2-2h-2.5M14 17.5V3.5M9.8 7.5L14 3.3l4.2 4.2" />
  </svg>
)
const PlusIcon = () => (
  <svg viewBox="0 0 28 28" width="34" height="34" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round">
    <rect x="4" y="4" width="20" height="20" rx="5" /><path d="M14 9.5v9M9.5 14h9" />
  </svg>
)
const AppIcon = () => <img src={`${import.meta.env.BASE_URL}favicon.svg`} width="34" height="34" alt="" />
