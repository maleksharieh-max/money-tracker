import { useEffect, useRef, useState, type CSSProperties } from 'react'
import { CATEGORIES, type CategoryId } from '../lib/categories'
import { friendlyDay, type Day } from '../lib/dates'
import { centsToInput, money, parseCents, pressKey } from '../lib/money'
import type { MonthView, Plan, Purchase } from '../lib/month'
import { CategoryIcon } from './icons'
import { toneVar, wholeDollars } from './Home'
import { columnsFor } from '../lib/pile'
import { FILES } from './Card'
import { Morph, NOT_SAVED } from './Morph'

type Props = {
  plan: Plan
  view: MonthView
  today: Day
  editing?: Purchase
  from: () => HTMLElement | null
  /** Loads the Apple Pay list instead of typing. Gives back a problem to show, if there is one. */
  onFile: (f: File, done: () => void) => Promise<string | undefined>
  onSave: (p: Purchase) => Promise<boolean>
  onSaved: (p: Purchase, isNew: boolean) => void
  onDelete: (p: Purchase) => Promise<boolean>
  onClose: () => void
  onLeave: () => void
}

const step = (i: number) => ({ '--i': i }) as CSSProperties
const KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '.', '0', 'back']

export function QuickAdd({ plan, view, today, editing, from, onFile, onSave, onSaved, onDelete, onClose, onLeave }: Props) {
  const columns = columnsFor(plan, view)
  const [amount, setAmount] = useState(editing ? centsToInput(Math.abs(editing.cents)) : '')
  const [category, setCategory] = useState<CategoryId | null>(editing?.category ?? null)
  const [date, setDate] = useState<Day>(editing?.date ?? today)
  const [place, setPlace] = useState(editing?.place ?? '')
  const [note, setNote] = useState(editing?.note ?? '')
  const [more, setMore] = useState(Boolean(editing))
  const [nudge, setNudge] = useState(false)
  const [failed, setFailed] = useState(false)
  const [problem, setProblem] = useState('')
  const busy = useRef(false)
  const [sure, setSure] = useState(false)

  const cents = parseCents(amount) ?? 0
  const refund = (editing?.cents ?? 0) < 0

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
    const { unsorted: _, place: _p, note: _n, ...kept } = editing ?? { unsorted: undefined, place: '', note: '' }
    const p: Purchase = {
      source: 'quick',
      createdAt: Date.now(),
      ...kept, // where an imported one came from, so it isn't added again
      id: editing?.id ?? crypto.randomUUID(),
      cents: refund ? -cents : cents,
      category: id,
      date,
      ...(place.trim() && { place: place.trim() }),
      ...(note.trim() && { note: note.trim() }),
    }
    if (await onSave(p)) close(() => onSaved(p, !editing))
    else {
      busy.current = false
      setFailed(true)
    }
  }

  const groups = [
    { kind: 'discretionary', title: 'Discretionary', hint: 'Comes off your pile' },
    { kind: 'essential', title: 'Essential', hint: 'No limit' },
  ] as const

  return (
    <Morph title={editing ? (refund ? 'Edit refund' : 'Edit purchase') : 'Add a purchase'} from={from} hideTitle={!editing} className={editing ? '' : 'is-add'} onClose={onClose} onLeave={onLeave}>
      {(close) => (
        <div className="scroll add">
          <div className="add-top pop" style={step(0)}>
            <output className={`amount${amount ? '' : ' is-blank'}${nudge && !cents ? ' is-nudged' : ''}`} aria-label={`Amount ${money(cents)}`} aria-live="polite">
              <span className="dollar">$</span>
              {amount || '0'}
            </output>
            <label className="when">
              <span>{friendlyDay(date, today).split(',').at(-1)!.trim()}</span>
              <input type="date" value={date} max={today} onChange={(e) => e.target.value && e.target.value <= today && setDate(e.target.value)} aria-label="Date" />
            </label>
          </div>

          {!editing && (
            <label className="load-list pop" style={step(1)}>
              Load my Apple Pay list
              <input type="file" accept={FILES} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ''; if (f) void onFile(f, close).then((p) => setProblem(p ?? '')) }} />
            </label>
          )}
          {problem && <p className="problem" role="alert">{problem}</p>}
          {failed && <p className="problem" role="alert">{NOT_SAVED}</p>}

          <div className="keys pop" style={step(1)}>
            {KEYS.map((k) => (
              <button key={k} type="button" onClick={() => { setNudge(false); setAmount((a) => pressKey(a, k)) }} aria-label={k === 'back' ? 'Delete last digit' : k === '.' ? 'Decimal point' : k}>
                {k === 'back' ? (
                  <svg viewBox="0 0 28 20" width="28" height="20" aria-hidden="true">
                    <path d="M9.5 1L1 10l8.5 9H27V1z" fill="currentColor" opacity=".9" />
                    <path d="M13.5 6.5l7 7m0-7l-7 7" stroke="var(--ground)" strokeWidth="2.2" />
                  </svg>
                ) : k}
              </button>
            ))}
          </div>

          {groups.map((g, gi) => (
            <fieldset key={g.kind} className={`pick is-${g.kind} pop`} style={step(2 + gi)}>
              <legend>
                {g.title} <span>{g.hint}</span>
              </legend>
              <div className="pick-grid">
                {CATEGORIES.filter((c) => plan.kinds[c.id] === g.kind).map((c) => {
                  const col = columns.find((x) => x.id === c.id)
                  const share = col?.limit ? Math.max(0, Math.min(1, col.rest / col.limit)) : 0
                  return (
                    <button
                      key={c.id}
                      type="button"
                      className={category === c.id ? 'is-on' : undefined}
                      style={col && ({ ...toneVar(col.status), '--share': share } as CSSProperties)}
                      aria-pressed={editing ? category === c.id : undefined}
                      onClick={() => (editing ? setCategory(c.id) : void save(c.id, close))}
                    >
                      <CategoryIcon id={c.id} size={g.kind === 'essential' ? 19 : 24} />
                      <span>
                        {c.name}
                        {col?.limit && <small>{col.rest > 0 ? `${wholeDollars(col.rest)} left` : 'Limit reached'}</small>}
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
            <button type="button" className="text-button pop" style={step(4)} onClick={() => setMore(true)}>Add a place or note first</button>
          )}

          {editing && (
            <div className="edit-actions">
              <button type="button" className="danger" onClick={() => (sure ? void onDelete(editing).then((ok) => (ok ? close() : setFailed(true))) : setSure(true))}>{sure ? 'Tap again to delete' : 'Delete'}</button>
              <button type="button" className="primary" disabled={!cents || !category} onClick={() => category && void save(category, close)}>Save changes</button>
            </div>
          )}
          <p className="sr-only" role="status">{nudge && !cents ? 'Type an amount first, then tap a category.' : ''}</p>
        </div>
      )}
    </Morph>
  )
}
