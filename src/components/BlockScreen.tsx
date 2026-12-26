import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type PointerEvent as PE, type ReactNode } from 'react'
import { blend, columnsFor, columnWidth, drawBlocks, GAP, PAD, sceneFor, type Box, type Scene } from '../lib/blocks'
import { categoryName } from '../lib/categories'
import { friendlyDay, type Day } from '../lib/dates'
import { money } from '../lib/money'
import { animate, clamp, easeInOut, easeOut, lerp } from '../lib/motion'
import type { Message, MonthView, Plan, Purchase } from '../lib/month'
import { HEAD, wholeDollars } from './Block'
import { CategoryIcon, Cross, Plus, StatusIcon } from './icons'

export type BlockView = 0 | 1 | 2
const TABS = ['Month', 'Types', 'Days'] as const

type Props = {
  start: BlockView
  plan: Plan
  view: MonthView
  words: Message
  purchases: Purchase[]
  today: Day
  /** The block's tile on the home screen. The block leaves from there and goes back to it. */
  tile: () => HTMLElement | null
  message: ReactNode
  onAdd: (from: () => HTMLElement | null) => void
  onEdit: (p: Purchase, from: () => HTMLElement | null) => void
  onLeave: () => void
  onClose: () => void
}

type Spot = { x: number; y: number; scale: number }
type Origin = { box: Box; radius: number; lineFrom: number; words: Spot; number: Spot }

export function BlockScreen({ start, plan, view, words, purchases, today, tile, message, onAdd, onEdit, onLeave, onClose }: Props) {
  const [tab, setTab] = useState<BlockView>(start)
  const month = today.slice(0, 7)
  const [picked, setPicked] = useState(view.days - view.daysLeft)
  const columns = useMemo(() => columnsFor(plan, view), [plan, view])
  const scene = useMemo(() => sceneFor(plan, view, columns), [plan, view, columns])

  const dialog = useRef<HTMLDialogElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const nav = useRef<HTMLElement>(null)
  const plus = useRef<HTMLButtonElement>(null)
  // The moving parts live outside React so each frame only touches the canvas and a few transforms.
  const now = useRef({ open: 0, v: 0, scene, origin: null as Origin | null })
  const stopOpen = useRef(() => {})
  const stopTurn = useRef(() => {})
  const closing = useRef(false)

  const paint = useCallback(() => {
    const el = dialog.current
    const cv = canvas.current
    if (!el || !cv || !nav.current) return
    const { open, v, scene: s, origin } = now.current
    const w = el.clientWidth
    const h = el.clientHeight
    const find = <T extends HTMLElement>(q: string) => el.querySelector<T>(q)!
    const all = (q: string) => el.querySelectorAll<HTMLElement>(q)

    const small = origin?.box ?? { x: 0, y: 0, w, h }
    const box = { x: lerp(small.x, 0, open), y: lerp(small.y, 0, open), w: lerp(small.w, w, open), h: lerp(small.h, h, open) }
    const inner = find('.bs-in')
    inner.style.clipPath = `inset(${box.y}px ${w - box.x - box.w}px ${h - box.y - box.h}px ${box.x}px round ${lerp(origin?.radius ?? 0, 0, open)}px)`

    const headBottom = find('.bs-head').offsetTop + 62
    const navTop = nav.current.offsetTop
    const listTall = clamp(h * 0.22, 104, 200)
    const typesBase = navTop - 74
    const daysBase = navTop - listTall - 38
    const css = getComputedStyle(el)
    const color = (name: string) => css.getPropertyValue(name).trim()

    const dpr = Math.min(3, devicePixelRatio || 1)
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
      cv.width = Math.round(w * dpr)
      cv.height = Math.round(h * dpr)
    }
    const g = cv.getContext('2d')
    if (!g) return
    g.setTransform(dpr, 0, 0, dpr, 0, 0)
    g.clearRect(0, 0, w, h)
    const top = lerp(small.y + (origin ? HEAD : 0), headBottom + 16, open)
    drawBlocks(g, s, {
      w, box, top, v,
      types: { base: typesBase, tall: Math.max(60, typesBase - headBottom - 26) },
      days: { base: daysBase, tall: Math.max(50, daysBase - headBottom - 92) },
      colors: { track: color('--track'), line: color('--ink'), pill: color('--pill'), pillInk: color('--pill-ink') },
      sheen: open,
      lineFrom: open < 1 && origin?.lineFrom ? lerp(small.x + origin.lineFrom, 0, open) : 0,
    }, h)

    const surface = lerp(box.y + box.h, top, s.level)
    const monthly = clamp(1 - v * 3.2)
    find('.bs-face.on-fill').style.clipPath = `inset(${Math.max(0, surface)}px 0 0 0)`
    find('.bs-face.on-fill').style.opacity = String(monthly)
    // The headline sits at one height, unless today's line runs through it. Then it moves just above or just below.
    const lineY = lerp(h, headBottom + 16, s.line)
    const headline = find('.bs-number')
    const rest = h * 0.38
    const tall = headline.offsetHeight
    const crossed = lineY > rest - 14 && lineY < rest + tall + 14
    const above = lineY - tall - 18
    const lift = crossed ? rest - (above >= headBottom + 8 ? above : lineY + 26) : 0
    const spot = (at: Spot | undefined, t: number) => (at ? `translate(${lerp(at.x, 0, t)}px, ${lerp(at.y, 0, t)}px) scale(${lerp(at.scale, 1, t)})` : 'none')
    all('.bs-head').forEach((e) => (e.style.transform = spot(origin?.words, open)))
    all('.bs-number').forEach((e) => {
      e.style.transform = `translateY(${-v * 40 - lift * open}px) ${spot(origin?.number, open)}`
      e.style.opacity = String(monthly)
    })
    // Same for the two amounts at the bottom: if the block ends right behind them, they sit on top of it.
    const more = find('.bs-more')
    const cut = lerp(h, headBottom + 16, s.level)
    const hop = cut > more.offsetTop - 6 && cut < more.offsetTop + more.offsetHeight ? more.offsetTop + more.offsetHeight - cut + 12 : 0
    all('.bs-more').forEach((e) => {
      e.style.opacity = String(monthly * clamp(open * 2 - 1))
      e.style.transform = `translateY(${-hop}px)`
    })

    const typesIn = clamp(1 - Math.abs(v - 1) * 2.6) * clamp(open * 2.4 - 1.4)
    const cw = columnWidth(w, Math.max(1, s.columns.length))
    all('.bs-cap').forEach((e, i) => {
      e.style.opacity = String(typesIn)
      e.style.width = `${cw}px`
      e.style.transform = `translate(${PAD + i * (cw + GAP)}px, ${typesBase + 9 + (1 - typesIn) * 16}px)`
    })
    const daysIn = clamp((v - 1.55) * 2.6) * clamp(open * 2.4 - 1.4)
    const slide = `translateY(${(1 - daysIn) * 18}px)`
    const day = find('.bs-day')
    day.style.cssText = `top:${headBottom + 14}px;opacity:${daysIn};transform:${slide}`
    const axis = find('.bs-axis')
    axis.style.cssText = `top:${daysBase + 7}px;opacity:${daysIn}`
    const list = find('.bs-list')
    list.style.cssText = `top:${daysBase + 34}px;height:${navTop - daysBase - 44}px;opacity:${daysIn};transform:${slide};visibility:${daysIn > 0.5 ? 'visible' : 'hidden'}`
    nav.current.style.transform = `translateY(${(1 - clamp(open * 1.6 - 0.6)) * 120}px)`
    find('.bs-close').style.opacity = String(clamp(open * 2 - 1))
    find('.bs-thumb').style.transform = `translateX(${v * 100}%)`
  }, [])

  /** Finds the tile, its words and its number, so everything starts exactly where it already was. */
  const measure = useCallback((): Origin | null => {
    const el = dialog.current!
    const t = tile()
    const tw = t?.querySelector('[data-words]')
    const tn = t?.querySelector('[data-number]')
    if (!t || !tw || !tn) return null
    const me = el.getBoundingClientRect()
    const r = t.getBoundingClientRect()
    const font = (e: Element) => parseFloat(getComputedStyle(e).fontSize)
    const at = (a: Element, q: string): Spot => {
      const b = el.querySelector<HTMLElement>(q)!
      const ar = a.getBoundingClientRect()
      return { x: ar.left - me.left - b.offsetLeft, y: ar.top - me.top - b.offsetTop, scale: font(a.querySelector('strong') ?? a) / font(b.querySelector('h1') ?? b) }
    }
    const lineFrom = parseFloat(getComputedStyle(t.querySelector('.block')!).getPropertyValue('--line-from')) || 0
    return { lineFrom, box: { x: r.left - me.left, y: r.top - me.top, w: r.width, h: r.height }, radius: parseFloat(getComputedStyle(t).borderTopLeftRadius), words: at(tw, '.bs-head'), number: at(tn, '.bs-number') }
  }, [tile])

  /** Sizes the headline number to fill the width, whatever the amount is. */
  const fitNumber = useCallback(() => {
    const el = dialog.current!
    const probe = el.querySelector<HTMLElement>('.bs-probe')!
    const size = clamp(((el.clientWidth - 40) / (probe.getBoundingClientRect().width || 240)) * 100, 48, 172)
    el.querySelectorAll<HTMLElement>('.bs-number').forEach((e) => (e.style.fontSize = `${size}px`))
  }, [])

  const turnTo = useCallback(
    (to: BlockView, ms = 760) => {
      stopTurn.current()
      const from = now.current.v
      setTab(to)
      stopTurn.current = animate(ms * clamp(Math.abs(to - from), 0.55, 1.4), (t) => {
        now.current.v = lerp(from, to, t < 1 ? easeInOut(t) * 0.35 + easeOut(t) * 0.65 : 1)
        paint()
      })
    },
    [paint],
  )

  useLayoutEffect(() => {
    const el = dialog.current!
    if (!el.open) el.showModal()
    closing.current = false
    fitNumber()
    now.current.origin = measure()
    const t = tile()
    if (t) t.style.visibility = 'hidden'
    paint()
    stopOpen.current = animate(620, (p) => {
      now.current.open = easeOut(p) * 0.6 + easeInOut(p) * 0.4
      paint()
    })
    if (start) turnTo(start, 900)
    const size = new ResizeObserver(() => {
      fitNumber()
      paint()
    })
    size.observe(el)
    void document.fonts.ready.then(() => {
      if (el.isConnected) fitNumber()
      paint()
    })
    addEventListener('lookchange', paint)
    return () => {
      stopOpen.current()
      stopTurn.current()
      size.disconnect()
      removeEventListener('lookchange', paint)
      if (t) t.style.visibility = ''
      el.close()
    }
    // Only on the way in. Later changes are handled below.
  }, [])

  // Adding a purchase while this is open moves the blocks from the old amounts to the new ones.
  useEffect(() => {
    const from: Scene = now.current.scene
    if (from === scene) return
    fitNumber()
    return animate(850, (t) => {
      now.current.scene = blend(from, scene, easeOut(t))
      paint()
    })
  }, [scene, paint, fitNumber])
  useEffect(paint, [paint, picked, columns])

  const close = useCallback(() => {
    if (closing.current) return
    closing.current = true
    stopOpen.current()
    stopTurn.current()
    onLeave()
    const from = { ...now.current }
    now.current.origin = measure() ?? from.origin
    animate(from.v > 0.02 ? 580 : 440, (t) => {
      now.current.v = lerp(from.v, 0, easeInOut(clamp(t * 1.25)))
      now.current.open = lerp(from.open, 0, easeInOut(t))
      paint()
    }, onClose)
  }, [measure, onClose, onLeave, paint])

  // Drag sideways and the blocks follow the finger. On Days, dragging across the bars picks a day instead.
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
    turnTo(clamp(to, 0, 2) as BlockView, 480)
  }

  const date = `${month}-${String(picked + 1).padStart(2, '0')}`
  const future = date > today
  const dayName = date === today ? 'today' : (friendlyDay(date, today) === 'Yesterday' ? 'yesterday' : friendlyDay(date, today).split(', ').at(-1))
  const that = purchases.filter((p) => p.date === date).sort((a, b) => b.createdAt - a.createdAt)
  const limited = columns.some((c) => c.limit)

  const number = <>{wholeDollars(Math.max(0, view.left))}<small>left this month</small></>
  const more = (
    <>
      <span><b>{money(view.safeToday, { alwaysCents: true })}</b>safe to spend today</span>
      <span><b>{wholeDollars(view.essentials)}</b>on essentials</span>
    </>
  )

  return (
    <dialog ref={dialog} className={`bs is-${view.status}`} aria-label="Your money this month" onCancel={(e) => { e.preventDefault(); close() }}>
      <div className="bs-in">
        <canvas ref={canvas} onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} aria-hidden="true" />
        <div className="bs-face">
          <div className="bs-head"><h1><StatusIcon status={view.status} />{words.word}</h1><p>{words.detail}</p></div>
          <div className="bs-number">{number}</div>
          <div className="bs-more">{more}</div>
        </div>
        <div className="bs-face on-fill" aria-hidden="true">
          <div className="bs-number">{number}</div>
          <div className="bs-more">{more}</div>
        </div>
        <span className="bs-probe" aria-hidden="true">{wholeDollars(Math.max(0, view.left))}</span>

        <div aria-hidden={tab !== 1}>
          {columns.map((c) => (
            <div key={c.id} className={`bs-cap${columns.length > 5 ? ' is-tight' : ''}`}>
              <b>{!c.limit ? wholeDollars(c.used) : c.rest > 0 ? wholeDollars(c.rest) : 'Used'}</b>
              {columns.length > 5 ? <CategoryIcon id={c.id} size={18} /> : c.name}
              {!c.limit && <i>no limit</i>}
            </div>
          ))}
        </div>
        <p className="sr-only">{tab === 1 && !limited ? 'Set limits in Budgets to see a column for each type.' : ''}</p>

        <div className="bs-day" aria-live="polite" aria-hidden={tab !== 2}>
          <b>{wholeDollars(Math.max(0, view.course[picked]))}</b>
          <span>{future ? `is the pace for ${dayName}` : `left ${date === today ? 'today' : `after ${dayName}`}, ${view.byDay[picked] ? `${money(view.byDay[picked])} spent` : 'nothing spent'}`}</span>
        </div>
        <div className="bs-axis" aria-hidden="true"><span>1</span><i style={{ left: `calc(${PAD}px + (100% - ${PAD * 2}px) * ${(picked + 0.5) / view.days})` }} /><span>{view.days}</span></div>
        <div className="bs-list" aria-hidden={tab !== 2}>
          {that.map((p) => (
            <button type="button" key={p.id} onClick={(e) => { const el = e.currentTarget; onEdit(p, () => el) }}>
              <CategoryIcon id={p.category} size={20} />
              <span>{p.place || categoryName(p.category)}</span>
              <b>{money(p.cents, { alwaysCents: true })}</b>
            </button>
          ))}
          {!that.length && !future && <p>{date === today ? 'Nothing bought today.' : 'A quiet day.'}</p>}
        </div>

        {message}
        <button type="button" className="round-button bs-close" onClick={close} aria-label="Close"><Cross /></button>
        <nav ref={nav} className="bs-nav">
          <div className="tabs">
            <i className="bs-thumb" />
            {TABS.map((name, i) => (
              <button key={name} type="button" aria-pressed={tab === i} onClick={() => turnTo(i as BlockView)}>{name}</button>
            ))}
          </div>
          <button ref={plus} type="button" className="plus" aria-label="Add a purchase" onClick={() => onAdd(() => plus.current)}><Plus /></button>
        </nav>
      </div>
    </dialog>
  )
}
