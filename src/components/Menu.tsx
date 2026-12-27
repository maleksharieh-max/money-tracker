import { money } from '../lib/money'
import type { MonthView } from '../lib/month'
import { monthName, plainDay, type Day } from '../lib/dates'
import { isIPhone, onHomeScreen } from './Install'
import { Morph } from './Morph'

export type PageName = 'card' | 'sort' | 'purchases' | 'budgets' | 'install' | 'start'
type From = () => HTMLElement | null
type Props = { view: MonthView; waiting: number; live: boolean; start: { on: Day; set: boolean } | null; from: From; onOpen: (name: PageName, row: HTMLElement) => void; onClose: () => void; onLeave: () => void }

export function Menu({ view, waiting, live, start, from, onOpen, onClose, onLeave }: Props) {
  const rows: [PageName, string, string][] = [
    ...(isIPhone() && !onHomeScreen() ? [['install', 'Turn this into an app', 'Put it on your home screen'] as [PageName, string, string]] : []),
    ...(waiting ? [['sort', `Sort ${waiting} ${waiting === 1 ? 'place' : 'places'}`, 'New places from your card'] as [PageName, string, string]] : []),
    ...(start && !start.set ? [['start', `Start on ${plainDay(start.on)}`, 'Set it up now, count nothing until then'] as [PageName, string, string]] : []),
    ['card', 'Card purchases', live ? 'Live from your iPhone' : 'Connect your card'],
    ['purchases', 'All purchases', start?.set ? `${monthName(view.month)} hasn\u2019t started yet` : `${money(view.spent)} discretionary, ${money(view.essentials)} essential`],
    ['budgets', 'Budgets', 'Your limit, savings and the look'],
    ...(start?.set ? [['start', 'Start now instead', `You\u2019re set to start ${plainDay(start.on)}`] as [PageName, string, string]] : []),
  ]
  return (
    <Morph title="More" from={from} onClose={onClose} onLeave={onLeave}>
      {() => (
        <div className="scroll">
          <ul className="menu-rows">
            {rows.map(([name, title, detail], i) => (
              <li key={name} className="pop" style={{ '--i': i } as React.CSSProperties}>
                <button type="button" className={name === 'sort' || name === 'install' || (name === 'start' && !start?.set) ? 'is-hot' : undefined} onClick={(e) => onOpen(name, e.currentTarget)}><strong>{title}</strong><span>{detail}</span></button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Morph>
  )
}
