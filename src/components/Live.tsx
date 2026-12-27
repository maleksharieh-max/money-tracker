import { useEffect, useState } from 'react'
import { friendlyDay, plainDay, toDay, type Day } from '../lib/dates'
import type { Heard, Link, Skipped } from '../lib/db'
import { canPing, connect, dropLink, turnOnPings, type Connected, type Pings } from '../lib/live'
import { money } from '../lib/money'
import type { Purchase } from '../lib/month'

type Props = {
  link: Link | null
  heard: Heard | null
  skipped: Skipped[]
  purchases: Purchase[]
  today: Day
  startsOn: Day | null
  /** Reloads after the connection changes. */
  onChange: () => void
  onDisconnect: (link: Link) => Promise<void>
}

const MAKE = 'https://deploy.workers.cloudflare.com/?url=https://github.com/maleksharieh-max/money-tracker/tree/main/relay'

const WRONG: Record<Exclude<Connected, 'ok'>, string> = {
  address: 'That doesn\u2019t look right. It ends in workers.dev.',
  reach: 'Couldn\u2019t reach it. Check the address and your internet. A new relay can take a minute to wake up.',
  other: 'Something answered, but it isn\u2019t your Money Tracker relay.',
  save: 'It connected, but the phone couldn\u2019t save that. Try again.',
}
const NO_PING: Record<Exclude<Pings, 'on'>, string> = {
  blocked: 'Your iPhone said no. Turn it on in Settings, Notifications, Money Tracker, then try again.',
  unsupported: 'Pings only work when the app is opened from your home screen.',
  failed: 'That didn\u2019t go through. Check your internet and try again.',
}

const clock = (at: number, today: Day) => `${friendlyDay(toDay(new Date(at)), today)}, ${new Date(at).toLocaleTimeString('en-CA', { hour: 'numeric', minute: '2-digit' })}`

export function Live(props: Props) {
  return props.link ? <On {...props} link={props.link} /> : <Off onChange={props.onChange} />
}

function Off({ onChange }: { onChange: () => void }) {
  const [going, setGoing] = useState(false)
  const [address, setAddress] = useState('')
  const [problem, setProblem] = useState('')
  const [busy, setBusy] = useState(false)

  if (!going) {
    return (
      <>
        <p className="lead">Pay, and the app takes it off your limit by itself, then tells you what&rsquo;s left.</p>
        <button type="button" className="primary gap" onClick={() => setGoing(true)}>Make it live</button>
      </>
    )
  }
  return (
    <form onSubmit={async (e) => {
      e.preventDefault()
      setBusy(true)
      setProblem('')
      const how = await connect(address)
      setBusy(false)
      if (how === 'ok') onChange()
      else setProblem(WRONG[how])
    }}>
      <p className="lead">An iPhone won&rsquo;t hand purchases straight to a web app, so they need a relay: a tiny program that&rsquo;s yours, on a free Cloudflare account.</p>
      <p className="hint gap">The store and amount pass through it. It locks them so only this phone can open them, and deletes them once they&rsquo;re here. It never gets your bank login.</p>
      <ol className="steps">
        <li><a href={MAKE} target="_blank" rel="noreferrer">Make your relay</a>. Sign in, keep what it suggests, and wait for it to finish. A computer is easier for this one.</li>
        <li>
          <label htmlFor="relay">Type the address it gives you</label>
          <input id="relay" className="line-input" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="money-relay.name.workers.dev" inputMode="url" autoCapitalize="none" autoCorrect="off" autoComplete="off" spellCheck={false} />
        </li>
      </ol>
      {problem && <p className="problem" role="alert">{problem}</p>}
      <button type="submit" className="primary" disabled={busy || !address.trim()}>{busy ? 'Connecting' : 'Connect'}</button>
    </form>
  )
}

function On({ link, heard, skipped, purchases, today, startsOn, onChange, onDisconnect }: Props & { link: Link }) {
  const [problem, setProblem] = useState('')
  const [copied, setCopied] = useState(false)
  const [busy, setBusy] = useState(false)
  const last = purchases.filter((p) => p.tap?.startsWith('item:') || p.alert).sort((a, b) => b.createdAt - a.createdAt)[0]

  useEffect(() => {
    if (!copied) return
    const timer = setTimeout(() => setCopied(false), 2500)
    return () => clearTimeout(timer)
  }, [copied])

  const steps = (
    <>
      <button type="button" className="primary gap" onClick={async () => {
        try { await navigator.clipboard.writeText(dropLink(link)); setCopied(true) } catch { setProblem('Couldn\u2019t copy it. Hold your finger on the link below instead.') }
      }}>{copied ? 'Copied' : 'Copy my link'}</button>
      <p className="hint gap">Keep it private. Anyone with it could add purchases, but not see yours. <span className="the-link">{dropLink(link)}</span></p>
      <h3>Make the shortcut</h3>
      <p className="hint">You do this once, in the Shortcuts app. When it&rsquo;s done it should match this:</p>
      <div className="shot recipe" role="img" aria-label="The finished shortcut. When: Wallet, your card. Get Contents of: your link. Method: POST. Request Body: JSON. A field named text, with Merchant, a straight line, then Amount.">
        <p><span>When</span><b>Wallet, my card</b></p>
        <p><span>Get Contents of</span><b className="is-it">my link</b></p>
        <p><span>Method</span><b>POST</b></p>
        <p><span>Request Body</span><b>JSON</b></p>
        <p><span>text</span><b><u>Merchant</u> | <u>Amount</u></b></p>
      </div>
      <ol className="steps">
        <li>Start a new automation and pick <b>Wallet</b>. Older iPhones call it <b>Transaction</b>. Choose your card and <b>Run Immediately</b>.</li>
        <li>Add the action <b>Get Contents of URL</b> and paste your link into it.</li>
        <li>Tap its arrow. Change Method to <b>POST</b>. Under Request Body, add a <b>Text</b> field and name it <b>text</b>.</li>
        <li>Fill it with <b>Shortcut Input</b> and tap that to pick <b>Merchant</b>. Type <b>|</b> after it, then add it again and pick <b>Amount</b>.</li>
        <li>On iOS 27, tap the info button, then <b>Privacy</b>, and turn on <b>Allow Running When Locked</b>.</li>
        <li>Press play. This page should say your shortcut got through.</li>
      </ol>
      <h3>Online orders and the plastic card</h3>
      <p className="hint">Needs iOS 27, and purchase alerts turned on in your bank&rsquo;s app. Make a second automation the same way, but pick <b>Notification</b> and your bank&rsquo;s app, and use the whole <b>Notification</b> as the value. If both hear the same purchase, it&rsquo;s counted once.</p>
    </>
  )

  return (
    <>
      <p className="live-word"><i className={heard ? 'is-on' : ''} aria-hidden="true" />{heard ? 'Live' : 'Connected'}</p>
      <p className="lead" role="status">
        {last ? <><b>{money(last.cents, { alwaysCents: true })}{last.place && last.place !== 'Unknown' ? ` at ${last.place}` : ''}</b><br />{clock(last.createdAt, today)}</>
          : heard?.words ? <><b>{heard.words}</b><br />{clock(heard.at, today)}</>
          : heard ? 'Your shortcut got through. Now pay for something and watch.'
          : 'Now tell your iPhone where to send purchases. This page changes when the first one gets through.'}
      </p>
      {startsOn && today < startsOn && <p className="hint gap">Nothing counts until {plainDay(startsOn)}. Until then, anything you pay for is just a test.</p>}

      {!link.pings && (
        <button type="button" className={`${heard ? 'primary' : 'second'} gap`} disabled={busy} onClick={async () => {
          setProblem('')
          const asked = turnOnPings(link) // straight from the tap, or the iPhone won't ask
          setBusy(true)
          const how = await asked
          setBusy(false)
          if (how === 'on') onChange()
          else setProblem(NO_PING[how])
        }}>Tell me what&rsquo;s left when I pay</button>
      )}
      {!link.pings && !canPing() && <p className="hint gap">{NO_PING.unsupported}</p>}
      {problem && <p className="problem" role="alert">{problem}</p>}

      {skipped.length > 0 && (
        <>
          <h3>Not counted</h3>
          <ul className="skipped">
            {[...skipped].reverse().map((s) => <li key={s.id}><p>{s.why}.</p><p className="hint">&ldquo;{s.text.replace(/\s*\n\s*/g, ' ')}&rdquo; {clock(s.at, today)}</p></li>)}
          </ul>
        </>
      )}

      {heard ? <details className="more"><summary>Set up the shortcut</summary>{steps}</details> : steps}
      <button type="button" className="text-button" disabled={busy} onClick={async () => { setBusy(true); await onDisconnect(link) }}>Disconnect and erase the relay&rsquo;s copy</button>
    </>
  )
}
