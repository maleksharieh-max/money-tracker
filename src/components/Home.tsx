import type { CSSProperties, RefObject } from 'react'
import { columnsFor, TONES } from '../lib/blocks'
import { monthName } from '../lib/dates'
import { money } from '../lib/money'
import { useRolling } from '../lib/motion'
import type { Message, MonthView, Plan, Status } from '../lib/month'
import { Block, wholeDollars } from './Block'
import { ListIcon, Plus, SlidersIcon } from './icons'

export type TileName = 'main' | 'safe' | 'days' | 'types' | 'essentials' | 'savings'
export type DockName = 'purchases' | 'add' | 'budgets'

type Props = {
  plan: Plan
  view: MonthView
  words: Message
  /** Pushes the tiles back while another screen is open. The one that was tapped stays put. */
  behind: boolean
  source: TileName | null
  main: RefObject<HTMLButtonElement | null>
  onTile: (name: TileName, el: HTMLElement) => void
  onDock: (name: DockName, el: HTMLElement) => void
}

export const toneVar = (status: Status) => ({ '--tone': `rgb(${TONES[status][1].join(',')})`, '--tone-hi': `rgb(${TONES[status][0].join(',')})` }) as CSSProperties

export function Cents({ cents }: { cents: number }) {
  const [a, b] = money(cents, { alwaysCents: true }).split('.')
  return <>{a}<sup>.{b}</sup></>
}

export function Home({ plan, view, words, behind, source, main, onTile, onDock }: Props) {
  const safe = useRolling(view.safeToday)
  const essentials = useRolling(view.essentials)
  const saving = Math.max(0, Math.min(plan.save, view.left))
  const columns = columnsFor(plan, view)
  const rows = columns.length <= 4 ? columns : [...columns].sort((a, b) => (a.limit ? a.rest / a.limit : 2) - (b.limit ? b.rest / b.limit : 2)).slice(0, 4)
  const pace = (view.daysLeft - 1) / view.days
  const today = view.days - view.daysLeft
  const most = Math.max(1500, ...view.byDay)
  const days = view.daysLeft === 1 ? 'Last day' : `${view.daysLeft} days left`

  const tile = (name: TileName, extra = '') => ({
    type: 'button' as const,
    className: `tile t-${name} ${extra}${source === name ? ' is-source' : ''}`,
    onClick: (e: { currentTarget: HTMLElement }) => onTile(name, e.currentTarget),
  })

  return (
    <main className={`home is-${view.status}${behind ? ' is-behind' : ''}`} style={toneVar(view.status)}>
      <h1 className="sr-only">Money Tracker</h1>
      <div className="grid">
        <button {...tile('main')} ref={main}>
          <span className="sr-only">{`${words.word}. ${money(Math.max(0, view.left))} left of ${money(plan.tank)}. Today\u2019s line is ${money(view.line)}. ${words.detail}.`}</span>
          <Block tank={plan.tank} left={view.left} line={view.line} status={view.status} words={words} when={[monthName(view.month), days]} />
        </button>

        <button {...tile('safe')} data-tile="safe">
          <span className="label">Safe to spend today</span>
          <span className="value" data-hero><Cents cents={safe} /></span>
        </button>

        <button {...tile('days')}>
          <span className="label">Days</span>
          <span className="dots" aria-hidden="true">
            {view.byDay.map((cents, i) => (
              <i key={i} className={i === today ? 'is-today' : i > today ? 'is-ahead' : undefined} style={cents ? { '--heat': `${Math.round(28 + 72 * Math.min(1, cents / most))}%` } as CSSProperties : undefined} data-spent={cents ? '' : undefined} />
            ))}
          </span>
        </button>

        <button {...tile('types')}>
          <span className="sr-only">{`Types. ${rows.map((c) => `${c.name} ${c.limit ? (c.rest > 0 ? `${wholeDollars(c.rest)} left` : 'used') : `${wholeDollars(c.used)} spent`}`).join(', ')}`}</span>
          {rows.length === 0 && <span className="label">Everything counts as essential right now</span>}
          {rows.map((c) => (
            <span className="bar-row" key={c.id} style={toneVar(c.status)} aria-hidden="true">
              <span>{c.name}</span>
              <span className="bar">
                {c.limit && <><b style={{ transform: `scaleX(${Math.max(0, Math.min(1, c.rest / c.limit))})` }} /><s style={{ left: `${pace * 100}%` }} /></>}
              </span>
              <em>{!c.limit ? wholeDollars(c.used) : c.rest > 0 ? wholeDollars(c.rest) : 'Used'}</em>
            </span>
          ))}
        </button>

        <button {...tile('essentials')}>
          <span className="label">Essentials</span>
          <span className="value" data-hero>{wholeDollars(essentials)}</span>
        </button>

        <button {...tile('savings')}>
          <span className="label">Heading to savings</span>
          <span className="value" data-hero>{wholeDollars(saving)}</span>
        </button>
      </div>

      <nav className="dock">
        <button type="button" className="dock-side" aria-label="Purchases" onClick={(e) => onDock('purchases', e.currentTarget)}><ListIcon /></button>
        <button type="button" className="dock-add" onClick={(e) => onDock('add', e.currentTarget)}><Plus size={26} />Add a purchase</button>
        <button type="button" className="dock-side" aria-label="Budgets" onClick={(e) => onDock('budgets', e.currentTarget)}><SlidersIcon /></button>
      </nav>
    </main>
  )
}
