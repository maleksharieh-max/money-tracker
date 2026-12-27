import { useState } from 'react'
import { categoryName, type CategoryId } from '../lib/categories'
import { friendlyDay, monthName, toDay, type Day } from '../lib/dates'
import { compare, monthTotals, readFile, settle, type Batch, type Changes, type Match, type Preview } from '../lib/intake'
import { money } from '../lib/money'
import type { Purchase } from '../lib/month'
import { Morph, NOT_SAVED } from './Morph'

type Props = {
  purchases: Purchase[]
  seen: Record<string, number>
  learned: Record<string, CategoryId>
  opening: Record<string, number>
  last: Batch | null
  today: Day
  from: () => HTMLElement | null
  onImport: (c: Changes) => Promise<boolean>
  onUndo: (b: Batch) => Promise<boolean>
  onClose: () => void
  onLeave: () => void
}

/** "today", "yesterday" or "on Monday, April 15", to sit inside a sentence. */
const when = (day: Day, today: Day) => { const d = friendlyDay(day, today); return d === 'Today' || d === 'Yesterday' ? d.toLowerCase() : `on ${d}` }
const many = (n: number, one: string, more = one + 's') => `${n.toLocaleString('en-CA')} ${n === 1 ? one : more}`

export function Card({ purchases, seen, learned, opening, last, today, from, onImport, onUndo, onClose, onLeave }: Props) {
  const [preview, setPreview] = useState<Preview | null>(null)
  const [answers, setAnswers] = useState<Map<Match, boolean>>(new Map())
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)

  async function choose(file: File | undefined) {
    setProblem('')
    if (!file) return
    const text = await file.text().catch(() => null)
    const parsed = text === null ? null : readFile(text)
    if (!parsed) return setProblem('That file isn\u2019t one I can read. It needs to be the CSV from your bank, or the Apple Pay list from Shortcuts.')
    setAnswers(new Map())
    setPreview(compare(parsed, purchases, seen, learned))
  }

  const open = preview ? preview.maybe.filter((m) => !answers.has(m)).length : 0
  const joined = preview ? preview.same.length + [...answers.values()].filter(Boolean).length : 0
  const added = preview ? preview.fresh.length + [...answers.values()].filter((yes) => !yes).length : 0

  return (
    <Morph title="Card purchases" from={from} onClose={onClose} onLeave={onLeave}>
      {(close) => preview ? (
        <>
          <div className="scroll" tabIndex={0}>
            <p className="hero">{added}</p>
            <p className="lead">{added === 1 ? 'new purchase' : 'new purchases'}</p>
            <ul className="lines">
              {joined > 0 && <li><span>Joined with ones you already added</span><b>{joined}</b></li>}
              {preview.already > 0 && <li><span>Already here</span><b>{preview.already}</b></li>}
              {preview.parsed.skipped > 0 && <li><span>Lines I couldn&rsquo;t use</span><b>{preview.parsed.skipped}</b></li>}
            </ul>

            {preview.maybe.map((m, i) => (
              <fieldset className="question" key={i}>
                <legend>Is this the same purchase?</legend>
                <p><b>{m.row.place}, {money(m.row.cents, { alwaysCents: true })}</b> {when(m.row.date, today)}, from your bank</p>
                <p><b>{m.with.place || categoryName(m.with.category)}, {money(m.with.cents, { alwaysCents: true })}</b> {when(m.with.date, today)}, added by you</p>
                <div className="pair">
                  {([[true, 'Yes, use the bank\u2019s amount'], [false, 'No, keep both']] as const).map(([yes, label]) => (
                    <button type="button" key={label} aria-pressed={answers.get(m) === yes} onClick={() => setAnswers(new Map(answers).set(m, yes))}>{label}</button>
                  ))}
                </div>
              </fieldset>
            ))}

            <h3>What the file says</h3>
            <p className="hint">Hold these up against your statement.</p>
            <ul className="lines">
              <li><span>{many(preview.parsed.rows.filter((r) => r.cents > 0).length, 'purchase')}</span><b>{money(preview.parsed.rows.reduce((n, r) => n + Math.max(0, r.cents), 0), { alwaysCents: true })}</b></li>
              {preview.parsed.rows.some((r) => r.cents < 0) && <li><span>{many(preview.parsed.rows.filter((r) => r.cents < 0).length, 'refund')}</span><b>{money(preview.parsed.rows.reduce((n, r) => n + Math.min(0, r.cents), 0), { alwaysCents: true })}</b></li>}
              {preview.parsed.payments.count > 0 && <li><span>{many(preview.parsed.payments.count, 'card payment')}, not counted</span><b>{money(preview.parsed.payments.cents, { alwaysCents: true })}</b></li>}
              {monthTotals(preview.parsed.rows).map(([m, cents]) => <li key={m} className="is-month"><span>{monthName(m, m.slice(0, 4) !== today.slice(0, 4))}</span><b>{money(cents, { alwaysCents: true })}</b></li>)}
            </ul>
          </div>
          <div className="foot">
            {problem && <p className="problem" role="alert">{problem}</p>}
            {added + joined + open === 0 ? (
              <button type="button" className="primary" onClick={() => close()}>Nothing new, go back</button>
            ) : (
              <button type="button" className="primary" disabled={open > 0 || busy} onClick={async () => {
                setBusy(true)
                const yes = new Set([...answers].filter(([, a]) => a).map(([m]) => m))
                if (await onImport(settle(preview, yes, seen, opening, Date.now(), () => crypto.randomUUID()))) return close()
                setBusy(false)
                setProblem(NOT_SAVED)
              }}>{open ? `Answer ${many(open, 'question')} above first` : added ? `Add ${many(added, 'purchase')}` : `Join ${many(joined, 'purchase')}`}</button>
            )}
          </div>
        </>
      ) : (
        <div className="scroll" tabIndex={0}>
          <p className="lead">Pick the CSV from your bank&rsquo;s website, or the list your iPhone keeps from Apple Pay. Nothing is saved until you&rsquo;ve seen it.</p>
          <label className="primary file">
            Choose a file
            <input type="file" accept=".csv,.txt,text/csv,text/plain,text/comma-separated-values" onChange={(e) => { void choose(e.target.files?.[0]); e.target.value = '' }} />
          </label>
          {problem && <p className="problem" role="alert">{problem}</p>}
          {last && (
            <div className="last">
              <p>Last time, {when(toDay(new Date(last.at)), today)}: {many(last.added.length, 'purchase')} added{last.before.length > 0 && `, ${last.before.length} joined`}.</p>
              <button type="button" className="text-button" disabled={busy} onClick={async () => { setBusy(true); if (!(await onUndo(last))) setProblem(NOT_SAVED); setBusy(false) }}>Undo that</button>
            </div>
          )}

          <h3>Have your iPhone keep a list</h3>
          <p className="hint">It writes down every Apple Pay tap by itself. Set it up once, in the Shortcuts app.</p>
          <ol className="steps">
            <li>Tap <b>Automation</b>, then <b>+</b>, then <b>Wallet</b>. Older iPhones call it <b>Transaction</b>.</li>
            <li>Pick your card and <b>Run Immediately</b>.</li>
            <li>Add the action <b>Text</b>. Insert <b>Shortcut Input</b> and tap it to pick <b>Merchant</b>, type a <b>|</b>, insert it again for <b>Amount</b>, type another <b>|</b>, then insert <b>Current Date</b>.</li>
            <li>Add the action <b>Append to Text File</b> and name the file <b>money.txt</b>.</li>
            <li>Pay for something with a tap, then come back here and choose <b>money.txt</b>.</li>
          </ol>
          <p className="hint">On iOS 27, also tap the info button in the shortcut, then Privacy, and turn on Allow Running When Locked.</p>
          <p className="hint">This only hears taps with this iPhone. Online orders, subscriptions and the plastic card come from the bank file, and anything in both is joined into one.</p>
        </div>
      )}
    </Morph>
  )
}
