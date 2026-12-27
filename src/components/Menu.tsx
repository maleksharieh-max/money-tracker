import { money } from '../lib/money'
import type { MonthView } from '../lib/month'
import { Morph } from './Morph'

export type PageName = 'card' | 'sort' | 'purchases' | 'budgets'
type From = () => HTMLElement | null
type Props = { view: MonthView; waiting: number; live: boolean; from: From; onOpen: (name: PageName, row: HTMLElement) => void; onClose: () => void; onLeave: () => void }

export function Menu({ view, waiting, live, from, onOpen, onClose, onLeave }: Props) {
  const rows: [PageName, string, string][] = [
    ...(waiting ? [['sort', `Sort ${waiting} ${waiting === 1 ? 'place' : 'places'}`, 'New places from your card'] as [PageName, string, string]] : []),
    ['card', 'Card purchases', live ? 'Live from your iPhone' : 'Make it live, or bring in a file'],
    ['purchases', 'All purchases', `${money(view.spent)} discretionary, ${money(view.essentials)} essential`],
    ['budgets', 'Budgets', 'Your limit, savings and the look'],
  ]
  return (
    <Morph title="Menu" from={from} onClose={onClose} onLeave={onLeave}>
      {() => (
        <div className="scroll">
          <ul className="menu-rows">
            {rows.map(([name, title, detail], i) => (
              <li key={name} className="pop" style={{ '--i': i } as React.CSSProperties}>
                <button type="button" className={name === 'sort' ? 'is-hot' : undefined} onClick={(e) => onOpen(name, e.currentTarget)}><strong>{title}</strong><span>{detail}</span></button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Morph>
  )
}
