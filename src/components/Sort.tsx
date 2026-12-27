import { useRef, useState, type CSSProperties, type PointerEvent as PE } from 'react'
import { CATEGORIES, categoryName, type CategoryId } from '../lib/categories'
import { friendlyDay, type Day } from '../lib/dates'
import { toSort, type Pile } from '../lib/intake'
import { money } from '../lib/money'
import { isStill } from '../lib/motion'
import type { Plan, Purchase } from '../lib/month'
import { CategoryIcon } from './icons'
import { Morph, NOT_SAVED } from './Morph'

type Props = { plan: Plan; purchases: Purchase[]; today: Day; from: () => HTMLElement | null; onSort: (pile: Pile, to: CategoryId) => Promise<boolean>; onClose: () => void; onLeave: () => void }

/** New places, one at a time. Drag the card onto where it belongs, or tap it. Each place is only asked once. */
export function Sort({ plan, purchases, today, from, onSort, onClose, onLeave }: Props) {
  const [later, setLater] = useState<string[]>([])
  const [over, setOver] = useState<string | null>(null)
  const [problem, setProblem] = useState('')
  const card = useRef<HTMLDivElement>(null)
  const drag = useRef<{ x: number; y: number } | null>(null)
  const busy = useRef(false)

  const all = toSort(purchases)
  const piles = [...all.filter((p) => !later.includes(p.place)), ...all.filter((p) => later.includes(p.place))]
  const pile = piles[0]

  const move = (x: number, y: number, extra = '') => { if (card.current) card.current.style.transform = `translate(${x}px, ${y}px) rotate(${x / 28}deg) ${extra}` }
  const settle = (transition: string) => { if (card.current) card.current.style.transition = isStill() ? 'none' : transition }

  async function choose(to: CategoryId) {
    if (busy.current || !pile) return
    busy.current = true
    setProblem('')
    const bin = document.querySelector(`[data-bin="${to}"]`)?.getBoundingClientRect()
    const me = card.current?.getBoundingClientRect()
    if (bin && me && !isStill()) {
      settle('transform .24s cubic-bezier(.4,0,.8,.6), opacity .24s')
      const [, dx = '0', dy = '0'] = /translate\((-?[\d.]+)px, (-?[\d.]+)px\)/.exec(card.current!.style.transform) ?? []
      move(+dx + bin.left + bin.width / 2 - me.left - me.width / 2, +dy + bin.top + bin.height / 2 - me.top - me.height / 2, 'scale(.16)')
      card.current!.style.opacity = '0'
      await new Promise((r) => setTimeout(r, 230))
    }
    if (!(await onSort(pile, to))) setProblem(NOT_SAVED)
    settle('none')
    if (card.current) card.current.style.opacity = ''
    move(0, 0)
    setOver(null)
    busy.current = false
  }

  const binAt = (e: PE) => {
    card.current!.style.pointerEvents = 'none'
    const hit = document.elementFromPoint(e.clientX, e.clientY)?.closest<HTMLElement>('[data-bin]')
    card.current!.style.pointerEvents = ''
    return hit?.dataset.bin ?? null
  }
  const down = (e: PE) => {
    if (busy.current) return
    drag.current = { x: e.clientX, y: e.clientY }
    card.current!.setPointerCapture(e.pointerId)
    settle('none')
  }
  const slide = (e: PE) => {
    if (!drag.current) return
    move(e.clientX - drag.current.x, e.clientY - drag.current.y)
    setOver(binAt(e))
  }
  const up = (e: PE) => {
    if (!drag.current) return
    drag.current = null
    const bin = binAt(e)
    if (bin) return void choose(bin as CategoryId)
    settle('transform .35s cubic-bezier(.22,.9,.24,1)')
    move(0, 0)
    setOver(null)
  }

  return (
    <Morph title={pile ? 'Where does this go?' : 'All sorted'} from={from} onClose={onClose} onLeave={onLeave}>
      {(close) => pile ? (
        <div className="scroll sort">
          <div className="deck">
            {piles.slice(1, 3).map((p, i) => <div key={p.place} className="sort-card is-under" style={{ '--n': i + 1 } as CSSProperties} aria-hidden="true" />).reverse()}
            <div ref={card} className="sort-card" key={pile.place} onPointerDown={down} onPointerMove={slide} onPointerUp={up} onPointerCancel={up}>
              <strong>{pile.place}</strong>
              <p>{pile.items.length === 1 ? friendlyDay(pile.items[0].date, today) : `${pile.items.length} purchases`}</p>
              <b>{money(pile.cents, { alwaysCents: true })}</b>
            </div>
          </div>
          {problem && <p className="problem" role="alert">{problem}</p>}
          {(['discretionary', 'essential'] as const).map((kind) => (
            <fieldset key={kind} className={`pick is-${kind}`}>
              <legend>{kind === 'discretionary' ? 'Discretionary' : 'Essential'}</legend>
              <div className="pick-grid">
                {CATEGORIES.filter((c) => plan.kinds[c.id] === kind).map((c) => (
                  <button type="button" key={c.id} data-bin={c.id} className={over === c.id ? 'is-over' : undefined} onClick={() => void choose(c.id)}><CategoryIcon id={c.id} size={22} /><span>{categoryName(c.id)}</span></button>
                ))}
              </div>
            </fieldset>
          ))}
          <div className="sort-foot">
            <span>{piles.length === 1 ? 'Last one' : `${piles.length} left`}</span>
            {piles.length > 1 && <button type="button" className="text-button" onClick={() => setLater([...later.filter((p) => p !== pile.place), pile.place])}>Skip for now</button>}
          </div>
        </div>
      ) : (
        <div className="scroll">
          <p className="lead">Next time these places show up, they&rsquo;ll go to the right spot by themselves.</p>
          <button type="button" className="primary" onClick={() => close()}>Back to my month</button>
        </div>
      )}
    </Morph>
  )
}
