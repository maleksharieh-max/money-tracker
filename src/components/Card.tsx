import { useMemo, useState } from 'react'
import { categoryName, type CategoryId } from '../lib/categories'
import { friendlyDay, monthName, plainDay, toDay, type Day } from '../lib/dates'
import { checkedUpTo, compare, missedByTaps, monthTotals, settle, type Batch, type Changes, type Match, type Parsed } from '../lib/intake'
import { amountAt, money } from '../lib/money'
import type { Purchase } from '../lib/month'
import { Morph, NOT_SAVED } from './Morph'

type Props = {
  purchases: Purchase[]
  seen: Record<string, number>
  learned: Record<string, CategoryId>
  opening: Record<string, number>
  last: Batch | null
  today: Day
  startsOn: Day | null
  /** A file that was already picked somewhere else and needs a look before it's saved. */
  file: Parsed | null
  from: () => HTMLElement | null
  /** Reads a file. Gives back what needs a look, or a problem, or nothing when it was simple and is already saved. */
  onFile: (f: File, done: () => void) => Promise<{ review?: Parsed; problem?: string }>
  onImport: (c: Changes) => Promise<boolean>
  onUndo: (b: Batch) => Promise<boolean>
  onClose: () => void
  onLeave: () => void
}

/** "today", "yesterday" or "on Monday, April 15", to sit inside a sentence. */
const when = (day: Day, today: Day) => { const d = friendlyDay(day, today); return d === 'Today' || d === 'Yesterday' ? d.toLowerCase() : `on ${d}` }
const many = (n: number, one: string, more = one + 's') => `${n.toLocaleString('en-CA')} ${n === 1 ? one : more}`

export function Card({ purchases, seen, learned, opening, last, today, startsOn, file, from, onFile, onImport, onUndo, onClose, onLeave }: Props) {
  const [parsed, setParsed] = useState<Parsed | null>(file)
  const [older, setOlder] = useState(false)
  const preview = useMemo(() => parsed && compare(parsed, purchases, seen, learned, older ? null : startsOn), [parsed, purchases, seen, learned, older, startsOn])
  const missed = useMemo(() => (preview ? missedByTaps(preview, purchases) : []), [preview, purchases])
  const [answers, setAnswers] = useState<Map<Match, boolean>>(new Map())
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)

  async function choose(f: File | undefined, close: () => void) {
    setProblem('')
    if (!f) return
    const got = await onFile(f, close)
    if (got.problem) return setProblem(got.problem)
    if (!got.review) return
    setAnswers(new Map())
    setOlder(false)
    setParsed(got.review)
  }

  const open = preview ? preview.maybe.filter((m) => !answers.has(m)).length : 0
  const joined = preview ? preview.same.length + [...answers.values()].filter(Boolean).length : 0
  const added = preview ? preview.fresh.length + [...answers.values()].filter((yes) => !yes).length : 0

  const lastTap = purchases.filter((p) => p.tap).sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt)[0]
  const checked = checkedUpTo(purchases)

  return (
    <Morph title="Card purchases" from={from} onClose={onClose} onLeave={onLeave}>
      {(close) => preview ? (
        <>
          <div className="scroll" tabIndex={0}>
            <p className="hero">{added}</p>
            <p className="lead">{added === 1 ? 'new purchase' : 'new purchases'}</p>
            <ul className="lines">
              {missed.length > 0 && <li><span>Missed by Apple Pay</span><b>{missed.length}</b></li>}
              {joined > 0 && <li><span>Joined with ones you already added</span><b>{joined}</b></li>}
              {preview.already > 0 && <li><span>Already here</span><b>{preview.already}</b></li>}
              {preview.early.length > 0 && <li><span>From before {plainDay(startsOn!)}, left out</span><b>{preview.early.length}</b></li>}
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

            {preview.unclear.map((u) => <p key={u.key} className="note">{u.why}. It was {when(u.date, today)}.</p>)}

            {missed.length > 0 && (
              <>
                <h3>What Apple Pay missed</h3>
                <ul className="lines">
                  {missed.map((r, i) => <li key={i}><span>{r.place}<small>{friendlyDay(r.date, today)}</small></span><b>{money(r.cents, { alwaysCents: true })}</b></li>)}
                </ul>
              </>
            )}

            <h3>What the file says</h3>
            <p className="hint">Hold these up against your statement.</p>
            <ul className="lines">
              <li><span>{many(preview.parsed.rows.filter((r) => r.cents > 0).length, 'purchase')}</span><b>{money(preview.parsed.rows.reduce((n, r) => n + Math.max(0, r.cents), 0), { alwaysCents: true })}</b></li>
              {preview.parsed.rows.some((r) => r.cents < 0) && <li><span>{many(preview.parsed.rows.filter((r) => r.cents < 0).length, 'refund')}</span><b>{money(preview.parsed.rows.reduce((n, r) => n + Math.min(0, r.cents), 0), { alwaysCents: true })}</b></li>}
              {preview.parsed.payments.count > 0 && <li><span>{many(preview.parsed.payments.count, 'card payment')}, not counted</span><b>{money(preview.parsed.payments.cents, { alwaysCents: true })}</b></li>}
              {monthTotals(preview.parsed.rows).map(([m, cents]) => <li key={m} className="is-month"><span>{monthName(m, m.slice(0, 4) !== today.slice(0, 4))}</span><b>{money(cents, { alwaysCents: true })}</b></li>)}
            </ul>
            {startsOn && (older || preview.early.length > 0) && (
              <button type="button" className="text-button" onClick={() => { setAnswers(new Map()); setOlder(!older) }}>{older ? `Leave out everything before ${plainDay(startsOn)}` : 'Bring in the older ones too, as history'}</button>
            )}
          </div>
          <div className="foot">
            {problem && <p className="problem" role="alert">{problem}</p>}
            {added + joined + open + preview.unclear.length === 0 ? (
              <button type="button" className="primary" onClick={() => close()}>Nothing new, go back</button>
            ) : (
              <button type="button" className="primary" disabled={open > 0 || busy} onClick={async () => {
                setBusy(true)
                const yes = new Set([...answers].filter(([, a]) => a).map(([m]) => m))
                if (await onImport(settle(preview, yes, seen, opening, Date.now(), () => crypto.randomUUID()))) return close()
                setBusy(false)
                setProblem(NOT_SAVED)
              }}>{open ? `Answer ${many(open, 'question')} above first` : added ? `Add ${many(added, 'purchase')}` : joined ? `Join ${many(joined, 'purchase')}` : 'Got it'}</button>
            )}
          </div>
        </>
      ) : (
        <div className="scroll" tabIndex={0}>
          <p className="lead">{lastTap ? <>Last one from your phone: <b>{amountAt(lastTap)}</b>, {when(lastTap.date, today)}.</> : 'Your iPhone can write down your Apple Pay purchases in a list only you have. Load the list here and the app adds what\u2019s new.'}</p>
          <label className="primary file gap">
            Load my Apple Pay list
            <input type="file" accept={FILES} onChange={(e) => { void choose(e.target.files?.[0], close); e.target.value = '' }} />
          </label>
          <p className="hint gap">Pick <b>money.txt</b>, in the Shortcuts folder of your iCloud Drive. The + button on the home page can load it too.</p>

          <h3 className="apart">Catch what Apple Pay misses</h3>
          <p className="hint">It can&rsquo;t hear the plastic card or a site where you typed the card in, and now and then it misses one. Add those with the + button. If you can get the bank&rsquo;s file, load it here: I&rsquo;ll show you what was missed and add it. Nothing gets counted twice.</p>
          <label className="second file gap">
            Check it against my bank
            <input type="file" accept={FILES} onChange={(e) => { void choose(e.target.files?.[0], close); e.target.value = '' }} />
          </label>
          <p className="hint gap">{checked ? `Checked up to ${plainDay(checked)}.` : 'It\u2019s the CSV download on the bank\u2019s website. You never give this app a login.'}</p>
          {problem && <p className="problem" role="alert">{problem}</p>}
          {last && (
            <div className="last">
              <p>Last time, {when(toDay(new Date(last.at)), today)}: {many(last.added.length, 'purchase')} added{last.before.length > 0 && `, ${last.before.length} joined`}.</p>
              <button type="button" className="text-button" disabled={busy} onClick={async () => { setBusy(true); if (!(await onUndo(last))) setProblem(NOT_SAVED); setBusy(false) }}>Undo that</button>
            </div>
          )}
          {lastTap ? <details className="more"><summary>Set up the shortcut</summary><ShortcutSteps /></details> : <><h3 className="apart">Set up the list</h3><ShortcutSteps /></>}
        </div>
      )}
    </Morph>
  )
}

export const FILES = '.csv,.txt,text/csv,text/plain,text/comma-separated-values'

function ShortcutSteps() {
  return (
    <>
      <p className="hint">You do this once, in the Shortcuts app. It needs iOS 27. When it&rsquo;s done it should match this:</p>
      <div className="shot recipe" role="img" aria-label="The finished shortcut. When: I get a notification from Wallet. Text: Notification, a straight line, Current Date. Append to: money.txt.">
        <p><span>When</span><b>Notification from Wallet</b></p>
        <p className="is-tall"><span>Text</span><b><u>Notification</u> | <u>Current Date</u></b></p>
        <p><span>Append to</span><b className="is-it">money.txt</b></p>
      </div>
      <ol className="steps">
        <li>In <b>Shortcuts</b>, tap <b>+</b>, then <b>Edit</b>, then <b>Automation</b>. Pick <b>Notification</b> and choose the <b>Wallet</b> app.</li>
        <li>Add the action <b>Text</b>. Insert <b>Notification</b>, type <b>|</b>, then insert <b>Current Date</b>.</li>
        <li>Add the action <b>Append to Text File</b>. Name the file <b>money.txt</b> and leave <b>Make New Line</b> on.</li>
        <li>Check that <b>Automation</b> is on. Then tap the info button, <b>Privacy</b>, and turn on <b>Allow Running When Locked</b>.</li>
        <li>In iPhone Settings, open <b>Notifications</b>, then <b>Wallet</b>, and turn on <b>Allow Notifications</b>.</li>
        <li>Press play once, then load the list above. I&rsquo;ll tell you if it works.</li>
      </ol>
      <details className="more">
        <summary>On iOS 26 or older</summary>
        <p className="hint">Start a new automation and pick <b>Wallet</b> or <b>Transaction</b>, your card, and <b>Run Immediately</b>. In the Text, insert <b>Shortcut Input</b> and tap it to pick <b>Merchant</b>, type <b>|</b>, insert it again for <b>Amount</b>, type <b>|</b>, then <b>Current Date</b>. The rest is the same. This one hears taps in a shop, not Apple Pay online.</p>
      </details>
    </>
  )
}
