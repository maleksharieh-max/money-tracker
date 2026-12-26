import { useState, type ReactNode } from 'react'
import { CATEGORIES, type CategoryId } from '../lib/categories'
import { centsToInput, money, parseCents } from '../lib/money'
import type { Plan } from '../lib/month'
import { CategoryIcon } from './icons'

export type Draft = {
  tank: string
  save: string
  limits: Partial<Record<CategoryId, string>>
  kinds: Plan['kinds']
}

export const draftFrom = (plan: Plan): Draft => ({
  tank: plan.tank ? centsToInput(plan.tank) : '',
  save: plan.save ? centsToInput(plan.save) : '',
  limits: Object.fromEntries(Object.entries(plan.limits).map(([id, c]) => [id, centsToInput(c)])),
  kinds: plan.kinds,
})

/** Checks what was typed. Gives back either a usable plan or a plain sentence about what to fix. */
export function readDraft(d: Draft): { tank: number; save: number; limits: Plan['limits']; kinds: Plan['kinds'] } | { problem: string } {
  const tank = parseCents(d.tank)
  const save = d.save.trim() ? parseCents(d.save) : 0
  if (!tank) return { problem: 'Type how much discretionary money you get each month.' }
  if (save === null) return { problem: 'The savings amount needs to be a number.' }
  if (save >= tank) return { problem: 'Savings has to be smaller than your discretionary money, or there is nothing to spend.' }
  const limits: Plan['limits'] = {}
  for (const c of CATEGORIES) {
    if (d.kinds[c.id] !== 'discretionary') continue
    const text = d.limits[c.id]?.trim()
    if (!text) continue
    const cents = parseCents(text)
    if (cents === null) return { problem: `The ${c.name.toLowerCase()} limit needs to be a number.` }
    if (cents) limits[c.id] = cents
  }
  return { tank, save, limits, kinds: d.kinds }
}

export function MoneyInput({ value, onChange, label, big }: { value: string; onChange: (v: string) => void; label: string; big?: boolean }) {
  return (
    <span className={`money-input${big ? ' is-big' : ''}`}>
      <span aria-hidden="true">$</span>
      <input inputMode="decimal" autoComplete="off" value={value} placeholder="0" aria-label={label} enterKeyHint="done" onChange={(e) => onChange(e.target.value.replace(/[^\d.,]/g, ''))} onKeyDown={(e) => e.key === 'Enter' && e.currentTarget.blur()} />
    </span>
  )
}

export function BudgetForm({ draft, onChange, children }: { draft: Draft; onChange: (d: Draft) => void; children?: ReactNode }) {
  const [sorting, setSorting] = useState(false)
  const tank = parseCents(draft.tank) ?? 0
  const save = parseCents(draft.save) ?? 0
  const spend = tank - save
  const mine = CATEGORIES.filter((c) => draft.kinds[c.id] === 'discretionary')
  const total = mine.reduce((sum, c) => sum + (parseCents(draft.limits[c.id] ?? '') ?? 0), 0)

  return (
    <div className="form">
      <div className="field">
        <div>
          <strong>Discretionary money</strong>
          <p>A fresh block on the 1st of every month.</p>
        </div>
        <MoneyInput big label="Discretionary money each month" value={draft.tank} onChange={(v) => onChange({ ...draft, tank: v })} />
      </div>
      <div className="field">
        <div>
          <strong>Keep for savings</strong>
          <p>Part of that money. Try to have this much left at the end.</p>
        </div>
        <MoneyInput big label="Keep for savings each month" value={draft.save} onChange={(v) => onChange({ ...draft, save: v })} />
      </div>
      {spend > 0 && <p className="sum">That leaves <b>{money(spend)}</b> a month to spend.</p>}
      {children}

      <h3>Split it up</h3>
      <p className="hint">
        Optional. {spend > 0 && total > 0 ? <>Your limits add up to <b>{money(total)}</b> of <b>{money(spend)}</b>.</> : 'A limit for each kind of spending.'}
      </p>
      {mine.map((c) => (
        <div className="row" key={c.id}>
          <CategoryIcon id={c.id} />
          <span>{c.name}</span>
          <MoneyInput label={`${c.name} limit`} value={draft.limits[c.id] ?? ''} onChange={(v) => onChange({ ...draft, limits: { ...draft.limits, [c.id]: v } })} />
        </div>
      ))}

      {sorting ? (
        <>
          <h3>Discretionary or essential</h3>
          <p className="hint">Essentials have no limit and never come out of your block.</p>
          {CATEGORIES.map((c) => {
            const essential = draft.kinds[c.id] === 'essential'
            return (
              <div className="row" key={c.id}>
                <CategoryIcon id={c.id} />
                <span>{c.name}</span>
                <button type="button" role="switch" aria-checked={essential} aria-label={`${c.name} is essential`} className="side" onClick={() => onChange({ ...draft, kinds: { ...draft.kinds, [c.id]: essential ? 'discretionary' : 'essential' } })}>
                  <span className={essential ? undefined : 'is-on'}>Choice</span>
                  <span className={essential ? 'is-on' : undefined}>Essential</span>
                </button>
              </div>
            )
          })}
        </>
      ) : (
        <button type="button" className="text-button" onClick={() => setSorting(true)}>Change what counts as essential</button>
      )}
    </div>
  )
}
