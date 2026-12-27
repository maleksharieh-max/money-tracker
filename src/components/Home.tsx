import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as PE, type ReactNode } from 'react'
import { categoryName } from '../lib/categories'
import { friendlyDay, monthName, plainDay, type Day } from '../lib/dates'
import { money } from '../lib/money'
import type { Message, MonthView, Plan, Purchase, Status } from '../lib/month'
import { animate, clamp, easeInOut, easeOut, lerp, useRolling } from '../lib/motion'
import { blend, css, drawPile, PAD, pileShape, sceneFor, TONES, type Frame } from '../lib/pile'
import { CategoryIcon, DaysIcon, HomeIcon, MenuIcon, Plus, TagIcon } from './icons'
import { Spending } from './Spending'

export const wholeDollars = (cents: number) => money((cents < 0 ? -1 : 1) * Math.floor(Math.abs(cents) / 100) * 100)
export const toneVar = (status: Status) => ({ '--tone': css(TONES[status][1]), '--tone-hi': css(TONES[status][0]) }) as CSSProperties

type From = () => HTMLElement | null
type Props = {
  plan: Plan
  view: MonthView
  words: Message
  purchases: Purchase[]
  /** The day the pile is showing. While waiting to start, that's the first day. */
  today: Day
  notYet: boolean
  behind: boolean
  /** Places waiting to be sorted. */
  waiting: number
  message: ReactNode
  onAdd: (from: From) => void
  onEdit: (p: Purchase, from: From) => void
  onMenu: (from: From) => void
  onSort: (from: From) => void
}

const VIEWS = [['Home', HomeIcon], ['Spending', TagIcon], ['Days', DaysIcon]] as const
type View = 0 | 1 | 2
const RULER = 62

export function Home({ plan, view, words, purchases, today, notYet, behind, waiting, message, onAdd, onEdit, onMenu, onSort }: Props) {
  const [tab, setTab] = useState<View>(0)
  const [picked, setPicked] = useState(view.days - view.daysLeft)
  useEffect(() => setPicked(view.days - view.daysLeft), [view.month, view.days, view.daysLeft])
  const scene = useMemo(() => sceneFor(plan, view), [plan, view])
  const left = useRolling(Math.max(0, view.left))
  const safe = useRolling(view.safeToday)

  const root = useRef<HTMLElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const now = useRef({ v: 0, scene, direct: false })
  const stopTurn = useRef(() => {})
  const saveLabel = plan.save ? `${wholeDollars(Math.max(0, Math.min(plan.save, view.left)))} for savings` : ''

  const paint = useCallback(() => {
    const el = root.current
    const cv = canvas.current
    const g = cv?.getContext('2d')
    if (!el || !cv || !g) return
    const { v, scene: s, direct } = now.current
    const w = el.clientWidth
    const h = el.clientHeight
    const dpr = Math.min(3, devicePixelRatio || 1)
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
      cv.width = Math.round(w * dpr)
      cv.height = Math.round(h * dpr)
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    g.clearRect(0, 0, w, h)
    const find = (q: string) => el.querySelector<HTMLElement>(q)!
    const all = (q: string) => el.querySelectorAll<HTMLElement>(q)
    const style = getComputedStyle(el)
    const color = (name: string) => style.getPropertyValue(name).trim()

    const header = find('.top')
    const head = header.offsetTop + header.offsetHeight
    const nav = find('.bottom').offsetTop
    const list = clamp(h * 0.23, 104, 210)
    const f: Frame = {
      w, h, v, direct, right: w - RULER, top: head + 18, base: nav - 14,
      strip: { top: head + 108, tall: 40 },
      days: { base: nav - list - 36, tall: Math.max(50, nav - list - 36 - head - 96) },
      colors: { ghost: color('--ghost'), ink: color('--ink'), soft: color('--ink-2'), spent: color('--spent'), tag: color('--ink'), tagInk: color('--ground'), save: color('--save'), saveInk: color('--save-ink') },
      saveLabel: cv.dataset.save ?? '', tag: cv.dataset.tag,
    }
    drawPile(g, s, f)

    // The amount stands on top of the pile. When the pile is too tall for that, it moves inside.
    const { surface, solidTop } = pileShape(s, f)
    const words = find('.amount-block')
    const room = head + 8
    const above = surface - words.offsetHeight - 9
    const inside = clamp((room - above) / 26)
    const y = lerp(Math.max(above, room), surface + 20, easeInOut(inside))
    const monthly = clamp(1 - v * 3)
    all('.amount-block').forEach((e) => {
      e.style.transform = `translate(${-v * 60}px, ${y}px)`
      e.style.opacity = String(monthly)
      e.style.width = `${w - RULER - PAD - 14}px`
    })
    find('.on-pile').style.clipPath = `inset(${Math.max(0, solidTop)}px ${RULER}px 0 0)`

    const lyingIn = direct ? 0 : clamp(1 - Math.abs(v - 1) * 2.6)
    const rise = `translateY(${(1 - lyingIn) * 16}px)`
    find('.spend-words').style.cssText = `top:${head + 18}px;opacity:${lyingIn};transform:${rise}`
    find('.spend-list').style.cssText = `top:${f.strip.top + f.strip.tall + 8}px;height:${nav - f.strip.top - f.strip.tall - 8}px;opacity:${lyingIn};transform:${rise};visibility:${lyingIn > 0.3 ? 'visible' : 'hidden'}`
    const daysIn = clamp((v - 1.55) * 2.6)
    const slide = `translateY(${(1 - daysIn) * 16}px)`
    find('.day-words').style.cssText = `top:${head + 18}px;opacity:${daysIn};transform:${slide}`
    find('.axis').style.cssText = `top:${f.days.base + 7}px;opacity:${daysIn}`
    find('.day-list').style.cssText = `top:${f.days.base + 34}px;height:${nav - f.days.base - 44}px;opacity:${daysIn};transform:${slide};visibility:${daysIn > 0.5 ? 'visible' : 'hidden'}`
    find('.views i').style.transform = `translateX(${v * 100}%)`
  }, [])

  /** Sizes the amount for the widest it can be this month, so it doesn't change size as it goes down. */
  const fit = useCallback(() => {
    const el = root.current!
    const probe = el.querySelector<HTMLElement>('.probe')!.getBoundingClientRect().width || 200
    const size = Math.min(((el.clientWidth - RULER - PAD - 14) / probe) * 100, el.clientHeight * 0.25, 190)
    el.style.setProperty('--amount', `${size}px`)
  }, [])

  const turnTo = useCallback((to: View, ms = 820) => {
    stopTurn.current()
    const from = now.current.v
    now.current.direct = Math.abs(to - from) > 1.2
    setTab(to)
    stopTurn.current = animate(ms * clamp(Math.abs(to - from), 0.5, 1.4), (t) => {
      now.current.v = lerp(from, to, t < 1 ? easeInOut(t) * 0.4 + easeOut(t) * 0.6 : 1)
      paint()
    })
  }, [paint])

  useLayoutEffect(() => {
    fit()
    paint()
    const size = new ResizeObserver(() => { fit(); paint() })
    size.observe(root.current!)
    void document.fonts.ready.then(() => { if (root.current) { fit(); paint() } })
    addEventListener('lookchange', paint)
    return () => {
      size.disconnect()
      stopTurn.current()
      removeEventListener('lookchange', paint)
    }
  }, [fit, paint])

  // A purchase takes sheets off the pile one after another, from the old amount to the new one.
  useEffect(() => {
    const from = now.current.scene
    fit()
    if (from === scene) return paint()
    const taken = Math.abs(from.sheets - scene.sheets)
    return animate(clamp(700 + taken * 60, 700, 1500), (t) => {
      now.current.scene = blend(from, scene, easeInOut(t) * 0.5 + easeOut(t) * 0.5)
      paint()
    })
  }, [scene, fit, paint])
  useEffect(paint, [paint, saveLabel, picked, waiting, words, notYet])

  // Drag sideways and the sheets follow the finger. On Days, dragging across the bars picks a day.
  const drag = useRef<{ x: number; v: number; moved: boolean; picking: boolean } | null>(null)
  const pick = (e: PE) => {
    const r = canvas.current!.getBoundingClientRect()
    setPicked(clamp(Math.floor((e.clientX - r.left - PAD) / ((r.width - PAD * 2) / view.days)), 0, view.days - 1))
  }
  const down = (e: PE) => {
    stopTurn.current()
    const r = canvas.current!.getBoundingClientRect()
    const picking = now.current.v > 1.98 && e.clientY - r.top > r.height * 0.26
    drag.current = { x: e.clientX, v: now.current.v, moved: false, picking }
    canvas.current!.setPointerCapture(e.pointerId)
    if (picking) pick(e)
  }
  const move = (e: PE) => {
    const d = drag.current
    if (!d) return
    if (d.picking) return pick(e)
    const dx = e.clientX - d.x
    if (Math.abs(dx) > 6) d.moved = true
    now.current.direct = false
    now.current.v = clamp(d.v - (dx / canvas.current!.clientWidth) * 1.1, 0, 2)
    paint()
  }
  const up = (e: PE) => {
    const d = drag.current
    drag.current = null
    if (!d || d.picking) return
    const dx = e.clientX - d.x
    let to = Math.round(now.current.v)
    if (d.moved && Math.abs(dx) > 40 && to === Math.round(d.v)) to -= Math.sign(dx)
    turnTo(clamp(to, 0, 2) as View, 480)
  }

  const date = `${view.month}-${String(picked + 1).padStart(2, '0')}`
  const future = date > today
  const that = purchases.filter((p) => p.date === date).sort((a, b) => b.createdAt - a.createdAt)
  const friendly = friendlyDay(date, today)
  const dayName = date === today ? 'today' : friendly === 'Yesterday' ? 'yesterday' : friendly.split(', ').at(-1)
  // Rounded the other way from what's left, so the two always add up to the limit.
  const spentWords = view.left < 0 ? wholeDollars(view.spent) : wholeDollars(plan.tank - Math.floor(left / 100) * 100)
  const amount = <><span>left of {wholeDollars(plan.tank)}<em>{spentWords} spent</em></span><strong>{wholeDollars(left)}</strong></>

  return (
    <main ref={root} className={`home${behind ? ' is-behind' : ''}`} style={toneVar(view.status)}>
      <p className="sr-only state">{`${words.word}. ${money(Math.max(0, view.left))} left of ${money(plan.tank)}. Today\u2019s mark is ${money(view.line)}. ${words.detail}.`}</p>
      <canvas ref={canvas} data-save={saveLabel} data-tag={notYet ? 'Start' : undefined} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} aria-hidden="true" />
      <div className="words" aria-hidden="true"><div className="amount-block">{amount}</div></div>
      <div className="words on-pile" aria-hidden="true"><div className="amount-block">{amount}</div></div>
      <span className="probe" aria-hidden="true">{wholeDollars(plan.tank).replace(/\d/g, '8')}</span>

      <header className="top">
        <div><h1>{words.word}</h1><p>{words.detail}</p></div>
        <div className="safe"><p>{notYet ? 'to spend a day' : 'Safe today'}</p><strong>{money(safe, { alwaysCents: true })}</strong></div>
      </header>

      <div className="spend-words" aria-hidden={tab !== 1}>
        <div><b>{spentWords}</b><span>spent in {monthName(view.month)}</span></div>
        <span>{wholeDollars(left)} left</span>
      </div>
      <Spending plan={plan} view={view} purchases={purchases} today={today} notYet={notYet} shown={tab === 1} waiting={waiting} onEdit={onEdit} onSort={onSort} />
      <div className="day-words" aria-live="polite" aria-hidden={tab !== 2}>
        <b>{wholeDollars(Math.max(0, view.course[picked]))}</b>
        <span>{notYet && date === today ? `to start with on ${plainDay(today)}` : future ? `is the pace for ${dayName}` : `left ${date === today ? 'today' : `after ${dayName}`}, ${view.byDay[picked] > 0 ? `${money(view.byDay[picked])} spent` : view.byDay[picked] < 0 ? `${money(-view.byDay[picked])} back` : 'nothing spent'}`}</span>
      </div>
      <div className="axis" aria-hidden="true"><span>{picked > 1 ? 1 : ''}</span><i style={{ left: `calc(${PAD}px + (100% - ${PAD * 2}px) * ${(picked + 0.45) / view.days})` }} /><span>{picked < view.days - 2 ? view.days : ''}</span></div>
      <div className="day-list" aria-hidden={tab !== 2}>
        {that.map((p) => (
          <button type="button" key={p.id} onClick={(e) => { const el = e.currentTarget; onEdit(p, () => el) }}>
            <CategoryIcon id={p.category} size={20} /><span>{p.place || categoryName(p.category)}</span><b>{money(p.cents, { alwaysCents: true })}</b>
          </button>
        ))}
        {!that.length && !future && !notYet && <p>{date === today ? 'Nothing bought today.' : 'A quiet day.'}</p>}
      </div>

      {message}
      <nav className="bottom">
        <div className="views">
          {VIEWS.map(([name, Icon], i) => (
            <button key={name} type="button" aria-label={name} aria-pressed={tab === i} onClick={() => turnTo(i as View)}>
              <Icon /><span>{name}</span>{i === 1 && waiting > 0 && <em aria-hidden="true" />}
            </button>
          ))}
          <i />
        </div>
        <button type="button" className="menu" onClick={(e) => { const el = e.currentTarget; onMenu(() => el) }}><MenuIcon /><span>More</span></button>
        <button type="button" className="add-button" aria-label="Add a purchase" onClick={(e) => { const el = e.currentTarget; onAdd(() => el) }}><Plus size={28} /></button>
      </nav>
    </main>
  )
}
