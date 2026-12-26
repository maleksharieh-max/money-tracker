import { useState } from 'react'
import type { Plan } from '../lib/month'
import { getLook, setLook, type Look } from '../lib/theme'
import { BudgetForm, draftFrom, readDraft } from './BudgetForm'
import { Morph, NOT_SAVED } from './Morph'

type Props = { plan: Plan; from: () => HTMLElement | null; onSave: (p: Omit<Plan, 'month'>) => Promise<boolean>; onClose: () => void; onLeave: () => void }

const LOOKS: [Look, string][] = [['dark', 'Dark'], ['light', 'Light'], ['auto', 'Match phone']]

export function Budgets({ plan, from, onSave, onClose, onLeave }: Props) {
  const [draft, setDraft] = useState(() => draftFrom(plan))
  const [problem, setProblem] = useState('')
  const [look, choose] = useState(getLook)
  return (
    <Morph title="Budgets" from={from} onClose={onClose} onLeave={onLeave}>
      {(close) => (
        <>
          <div className="scroll" tabIndex={0}>
            <BudgetForm draft={draft} onChange={(d) => { setDraft(d); setProblem('') }} />
            <h3 className="look-title">Look</h3>
            <div className="tabs is-inline" style={{ gridTemplateColumns: 'repeat(3, 1fr)' }}>
              <i style={{ transform: `translateX(${LOOKS.findIndex(([l]) => l === look) * 100}%)` }} />
              {LOOKS.map(([id, name]) => (
                <button key={id} type="button" aria-pressed={look === id} onClick={() => { setLook(id); choose(id) }}>{name}</button>
              ))}
            </div>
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
      )}
    </Morph>
  )
}
