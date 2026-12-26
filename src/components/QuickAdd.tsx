import { useEffect, useRef, useState } from 'react'
import { CATEGORIES, type CategoryId } from '../lib/categories'
import { friendlyDay, type Day } from '../lib/dates'
import { centsToInput, money, parseCents, pressKey } from '../lib/money'
import type { MonthView, Plan, Purchase } from '../lib/month'
import { CategoryIcon } from './icons'
import { NOT_SAVED, Sheet } from './Sheet'

type Props = {
  plan: Plan
  view: MonthView
  today: Day
  editing?: Purchase
  onSave: (p: Purchase) => Promise<boolean>
  onSaved: (p: Purchase, isNew: boolean) => void
  onDelete: (p: Purchase) => Promise<boolean>
  onClose: () => void
}

const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'back']

export function QuickAdd({ plan, view, today, editing, onSave, onSaved, onDelete, onClose }: Props) {
  const [amount, setAmount] = useState(editing ? centsToInput(editing.cents) : '')
  const [category, setCategory] = useState<CategoryId | null>(editing?.category ?? null)
  const [date, setDate] = useState<Day>(editing?.date ?? today)
  const [place, setPlace] = useState(editing?.place ?? '')
  const [note, setNote] = useState(editing?.note ?? '')
  const [more, setMore] = useState(Boolean(editing))
  const [nudge, setNudge] = useState(false)
  const [failed, setFailed] = useState(false)
  const busy = useRef(false)

  const cents = parseCents(amount) ?? 0

  // Real keyboards work too.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.metaKey || e.ctrlKey || e.altKey) return
      const key = e.key === 'Backspace' ? 'back' : e.key === ',' ? '.' : e.key
      if (KEYS.includes(key)) setAmount((a) => pressKey(a, key))
    }
    addEventListener('keydown', onKey)
    return () => removeEventListener('keydown', onKey)
  }, [])

  async function save(id: CategoryId, close: (then?: () => void) => void) {
    if (!cents) return setNudge(true)
    if (busy.current) return // a double tap must not save twice
    busy.current = true
    setFailed(false)
    const p: Purchase = {
      id: editing?.id ?? crypto.randomUUID(),
      cents,
      category: id,
      date,
      ...(place.trim() && { place: place.trim() }),
      ...(note.trim() && { note: note.trim() }),
      source: 'quick',
      createdAt: editing?.createdAt ?? Date.now(),
    }
    if (await onSave(p)) close(() => onSaved(p, !editing))
    else {
      busy.current = false
      setFailed(true)
    }
  }

  const groups = [
    { kind: 'discretionary', title: 'Discretionary', hint: 'Comes out of the tank' },
    { kind: 'essential', title: 'Essential', hint: 'No limit' },
  ] as const

  return (
    <Sheet title={editing ? 'Edit purchase' : 'Add a purchase'} onClose={onClose} hideTitle={!editing}>
      {(close) => (
        <div className="add">
          <div className="add-top">
            <output className={`amount${amount ? '' : ' is-blank'}${nudge && !cents ? ' is-nudged' : ''}`} aria-label={`Amount ${money(cents)}`} aria-live="polite">
              <span className="dollar">$</span>
              {amount || '0'}
            </output>
            <label className="when">
              <span>{friendlyDay(date, today).split(',').at(-1)!.trim()}</span>
              <input type="date" value={date} max={today} onChange={(e) => e.target.value && e.target.value <= today && setDate(e.target.value)} aria-label="Date" />
            </label>
          </div>

          {failed && <p className="problem" role="alert">{NOT_SAVED}</p>}

          <div className="keys">
            {KEYS.map((k) => (
              <button key={k} type="button" onClick={() => { setNudge(false); setAmount((a) => pressKey(a, k)) }} aria-label={k === 'back' ? 'Delete last digit' : k === '.' ? 'Decimal point' : k}>
                {k === 'back' ? (
                  <svg viewBox="0 0 28 20" width="28" height="20" aria-hidden="true">
                    <path d="M9.5 1H25a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H9.5a2 2 0 0 1-1.5-.7L1 10l7-8.3A2 2 0 0 1 9.5 1z" fill="currentColor" opacity=".9" />
                    <path d="M13.5 6.5l7 7m0-7l-7 7" stroke="var(--key)" strokeWidth="2.2" strokeLinecap="round" />
                  </svg>
                ) : k}
              </button>
            ))}
          </div>

          {groups.map((g) => (
            <fieldset key={g.kind} className={`pick is-${g.kind}`}>
              <legend>
                {g.title} <span>{g.hint}</span>
              </legend>
              <div className="pick-grid">
                {CATEGORIES.filter((c) => plan.kinds[c.id] === g.kind).map((c) => {
                  const limit = plan.limits[c.id]
                  const room = limit ? limit - (view.byCategory[c.id] ?? 0) : null
                  return (
                    <button
                      key={c.id}
                      type="button"
                      className={category === c.id ? 'is-on' : undefined}
                      aria-pressed={editing ? category === c.id : undefined}
                      onClick={() => (editing ? setCategory(c.id) : void save(c.id, close))}
                    >
                      <CategoryIcon id={c.id} size={g.kind === 'essential' ? 20 : 26} />
                      <span>
                        {c.name}
                        {g.kind === 'discretionary' && room !== null && (
                          <small>{room > 0 ? `${money(Math.floor(room / 100) * 100)} left` : 'Limit reached'}</small>
                        )}
                      </span>
                    </button>
                  )
                })}
              </div>
            </fieldset>
          ))}

          {more ? (
            <div className="extras">
              <label>Place<input value={place} onChange={(e) => setPlace(e.target.value)} maxLength={60} autoComplete="off" enterKeyHint="done" /></label>
              <label>Note<input value={note} onChange={(e) => setNote(e.target.value)} maxLength={120} autoComplete="off" enterKeyHint="done" /></label>
            </div>
          ) : (
            <button type="button" className="text-button" onClick={() => setMore(true)}>Add a place or note first</button>
          )}

          {editing && (
            <div className="edit-actions">
              <button type="button" className="danger" onClick={() => void onDelete(editing).then((ok) => (ok ? close() : setFailed(true)))}>Delete</button>
              <button type="button" className="primary" disabled={!cents || !category} onClick={() => category && void save(category, close)}>Save changes</button>
            </div>
          )}
          <p className="sr-only" role="status">{nudge && !cents ? 'Type an amount first, then tap a category.' : ''}</p>
        </div>
      )}
    </Sheet>
  )
}
