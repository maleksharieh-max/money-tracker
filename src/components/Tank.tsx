import { memo, useId, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { money } from '../lib/money'
import type { Status } from '../lib/month'

/*
 * The tank is a glass measuring cylinder on a windowsill.
 *   water        money left for the month
 *   rubber band  where the level should be at the end of today
 *   coins        the savings at the bottom, not meant to be touched
 *
 * It is drawn in real pixels for the space it gets, so it stays sharp on every phone.
 */

type Props = {
  tank: number
  left: number
  save: number
  line?: number
  status: Status
  /** Short text for screen readers. */
  label: string
  /** Set while editing, so the level follows typing without splashing. */
  quiet?: boolean
  /** Just the glass and water, with no numbers or labels. */
  bare?: boolean
}

const SIDE = 86 // room on the right for the labels

type Shape = ReturnType<typeof shapeFor>
function shapeFor(w: number, h: number) {
  const x0 = 10
  const x1 = w - SIDE
  const rx = (x1 - x0) / 2
  const cx = x0 + rx
  const ry = Math.min(17, rx * 0.13)
  const wall = 7
  const top = ry + 5
  const bottom = h - ry - 9
  const floor = bottom - 13
  const full = top + Math.max(18, h * 0.06)
  const irx = rx - wall
  const iry = ry * (irx / rx)
  return { w, h, x0, x1, rx, cx, ry, wall, top, bottom, floor, full, irx, iry }
}

const f = (n: number) => n.toFixed(2)
const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n))

/** Front half of an ellipse, left to right through the bottom. */
const front = (cx: number, y: number, rx: number, ry: number) => `M${f(cx - rx)} ${f(y)}A${f(rx)} ${f(ry)} 0 0 0 ${f(cx + rx)} ${f(y)}`
/** Back half, left to right over the top. */
const back = (cx: number, y: number, rx: number, ry: number) => `M${f(cx - rx)} ${f(y)}A${f(rx)} ${f(ry)} 0 0 1 ${f(cx + rx)} ${f(y)}`
/** A solid cylinder between two heights. */
const drum = (s: Shape, yTop: number, yBottom: number, rx = s.irx, ry = s.iry) =>
  `M${f(s.cx - rx)} ${f(yTop)}A${f(rx)} ${f(ry)} 0 0 0 ${f(s.cx + rx)} ${f(yTop)}V${f(yBottom)}A${f(rx)} ${f(ry)} 0 0 1 ${f(s.cx - rx)} ${f(yBottom)}Z`

const STEPS = 28
/** The water, with a sloshing top edge. `amp` is how high the slosh is right now. */
function waterPaths(s: Shape, level: number, amp: number, t: number) {
  const wave = (x: number) => {
    if (!amp) return 0
    const u = (x - (s.cx - s.irx)) / (2 * s.irx)
    return amp * (0.72 * Math.cos(Math.PI * u) * Math.cos(9.5 * t) + 0.28 * Math.cos(2 * Math.PI * u) * Math.cos(16 * t))
  }
  const point = (a: number) => {
    const x = s.cx + s.irx * Math.cos(a)
    return `${f(x)} ${f(Math.min(level + s.iry * Math.sin(a) + wave(x), s.floor + s.iry))}`
  }
  const lower: string[] = []
  const upper: string[] = []
  for (let i = 0; i <= STEPS; i++) {
    lower.push(point(Math.PI - (Math.PI * i) / STEPS))
    upper.push(point(-(Math.PI * i) / STEPS))
  }
  const edge = 'M' + lower.join('L')
  return {
    body: `${edge}V${f(s.floor)}A${f(s.irx)} ${f(s.iry)} 0 0 1 ${f(s.cx - s.irx)} ${f(s.floor)}Z`,
    surface: `${edge}L${upper.join('L')}Z`,
    edge,
  }
}

/** The same "random" numbers every time, so the coins never jump around. */
function* steady(seed: number) {
  let x = seed
  while (true) {
    x = (x * 16807) % 2147483647
    yield x / 2147483647
  }
}

/** A heap of two color coins, back rows first so the front ones overlap them. */
const Coins = memo(function Coins({ s, height, id }: { s: Shape; height: number; id: string }) {
  const coins = useMemo(() => {
    const rnd = steady(77)
    const next = () => rnd.next().value as number
    const r = clamp(s.irx * 0.17, 12, 21)
    const lift = r * 0.44
    const out: { x: number; y: number; r: number; tilt: number }[] = []
    const layers = Math.ceil(height / lift)
    for (let layer = 0; layer < layers; layer++) {
      for (let row = 0; row < 3; row++) {
        const depth = [-0.55, 0.05, 0.6][row]
        const half = s.irx * Math.sqrt(1 - depth * depth * 0.8) - r * 1.02
        const count = Math.max(2, Math.floor((half * 2) / (r * 1.72)) + 1)
        for (let i = 0; i < count; i++) {
          const x = s.cx - half + (2 * half * i) / (count - 1) + (next() - 0.5) * r * 0.7
          const y = s.floor - layer * lift + depth * s.iry * 0.75 - r * 0.2 + (next() - 0.5) * 3
          const tilt = (next() - 0.5) * 26
          if (layer === layers - 1 && next() < 0.34) continue
          out.push({ x: clamp(x, s.cx - s.irx + r, s.cx + s.irx - r), y, r, tilt })
        }
      }
    }
    return out
  }, [s, height])
  if (height < 4) return null
  return (
    <g>
      {coins.map((c, i) => (
        <use key={i} href={`#${id}-coin`} transform={`translate(${f(c.x)} ${f(c.y)}) rotate(${f(c.tilt)}) scale(${f(c.r / 20)})`} />
      ))}
    </g>
  )
})

/** Printed marks on the glass, like a measuring cup. */
function marks(s: Shape, tank: number) {
  const dollars = tank / 100
  if (dollars < 1) return []
  const rough = dollars / 5
  const power = 10 ** Math.floor(Math.log10(rough))
  const step = [1, 2, 2.5, 5, 10].map((m) => m * power).find((m) => dollars / m <= 6) ?? rough
  const out: { y: number; big: boolean; text: string }[] = []
  for (let v = step / 2, n = 1; v < dollars * 0.995; v += step / 2, n++) {
    out.push({ y: s.floor - ((s.floor - s.full) * v) / dollars, big: n % 2 === 0, text: money(Math.round(v * 100)) })
  }
  return out
}

/** Pushes labels apart so they never sit on top of each other. */
function spread(items: { key: string; y: number }[], gap: number, max: number) {
  const sorted = [...items].sort((a, b) => a.y - b.y)
  for (let i = 1; i < sorted.length; i++) sorted[i].y = Math.max(sorted[i].y, sorted[i - 1].y + gap)
  let limit = max
  for (let i = sorted.length - 1; i >= 0; i--) {
    sorted[i].y = Math.min(sorted[i].y, limit)
    limit = sorted[i].y - gap
  }
  return Object.fromEntries(sorted.map((i) => [i.key, i.y]))
}

const reducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches

export function Tank(props: Props) {
  const box = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState<[number, number] | null>(null)
  useLayoutEffect(() => {
    const el = box.current!
    const measure = () => {
      const w = Math.round(el.clientWidth)
      const h = Math.round(el.clientHeight)
      if (w > 120 && h > 90) setSize((old) => (old && old[0] === w && old[1] === h ? old : [w, h]))
    }
    measure()
    const ro = new ResizeObserver(measure)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return (
    <div ref={box} className={`tank is-${props.status}`} role="img" aria-label={props.label}>
      {size && <Drawing {...props} w={size[0]} h={size[1]} />}
    </div>
  )
}

function Drawing({ tank, left, save, line, w, h, quiet, bare }: Props & { w: number; h: number }) {
  const id = useId().replace(/[^a-zA-Z0-9]/g, '')
  const s = useMemo(() => shapeFor(w, h), [w, h])
  const yFor = (cents: number) => s.floor - (s.floor - s.full) * clamp(tank ? cents / tank : 0, 0, 1)
  const level = yFor(left)
  const coinHeight = s.floor - yFor(Math.min(save, Math.max(0, left)))
  const empty = left <= 0

  // Water moves by editing the drawing directly, which is much smoother than redrawing the whole screen.
  const body = useRef<SVGPathElement>(null)
  const surface = useRef<SVGPathElement>(null)
  const edge = useRef<SVGPathElement>(null)
  const inWater = useRef<SVGPathElement>(null)
  const film = useRef<SVGPathElement>(null)
  const shown = useRef<number | null>(null)

  useLayoutEffect(() => {
    const paint = (y: number, amp = 0, t = 0) => {
      const p = waterPaths(s, y, amp, t)
      body.current?.setAttribute('d', p.body)
      inWater.current?.setAttribute('d', p.body)
      surface.current?.setAttribute('d', p.surface)
      edge.current?.setAttribute('d', p.edge)
      shown.current = y
    }
    const from = shown.current
    const wet = film.current
    if (from === null || from === level || quiet || reducedMotion()) {
      paint(level)
      wet?.setAttribute('opacity', '0')
      return
    }
    const drop = level - from
    const amp = clamp(4 + Math.abs(drop) * 0.12, 5, 11)
    if (drop > 0) wet?.setAttribute('d', drum(s, from, level))
    let frame = 0
    let start = 0
    const tick = (now: number) => {
      start ||= now
      const t = (now - start) / 1000
      const move = 1 - (1 - Math.min(1, t / 0.75)) ** 3
      const fade = Math.exp(-2.9 * t)
      if (t > 1.9) {
        paint(level)
        wet?.setAttribute('opacity', '0')
        return
      }
      paint(from + drop * move, amp * fade * Math.min(1, t * 8), t)
      if (drop > 0) wet?.setAttribute('opacity', f(0.5 * clamp(1.9 - t, 0, 1)))
      frame = requestAnimationFrame(tick)
    }
    paint(from)
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [level, s, quiet])

  const scale = useMemo(() => (bare ? [] : marks(s, tank)), [s, tank, bare])
  const bandY = line === undefined ? null : yFor(line)
  const arcY = (x: number, y: number) => y + s.ry * Math.sqrt(Math.max(0, 1 - ((x - s.cx) / s.rx) ** 2))

  const labels = [{ key: 'level', y: level + 5 }]
  if (bandY !== null) labels.push({ key: 'band', y: bandY + 5 })
  if (save > 0 && coinHeight > 6) labels.push({ key: 'coins', y: s.floor - coinHeight / 2 + 8 })
  const at = spread(labels, 40, s.floor + 6)
  const lx = s.x1 + 12

  const scaleMarks = (
    <>
      {scale.map((m) => {
        if (bandY !== null && Math.abs(m.y - bandY) < 15) return null // the band would cut through it
        const x = s.x0 + s.rx * 0.2
        const x2 = x + (m.big ? s.rx * 0.23 : s.rx * 0.12)
        return (
          <g key={m.y}>
            <path d={`M${f(x)} ${f(arcY(x, m.y))}Q${f((x + x2) / 2)} ${f(arcY((x + x2) / 2, m.y) + 0.8)} ${f(x2)} ${f(arcY(x2, m.y))}`} />
            {m.big && <text x={f(x2 + 6)} y={f(arcY(x2 + 14, m.y) + 5)}>{m.text}</text>}
          </g>
        )
      })}
    </>
  )


  return (
    <svg aria-hidden="true" width={w} height={h} viewBox={`0 0 ${w} ${h}`} className={empty ? 'is-empty' : undefined}>
      <defs>
        <linearGradient id={`${id}-water`} x1="0" y1={s.full} x2="0" y2={s.floor} gradientUnits="userSpaceOnUse">
          <stop offset="0" className="w-top" />
          <stop offset=".45" className="w-mid" />
          <stop offset="1" className="w-deep" />
        </linearGradient>
        <linearGradient id={`${id}-round`} x1={s.x0} x2={s.x1} gradientUnits="userSpaceOnUse">
          <stop offset="0" stopColor="#03181f" stopOpacity=".42" />
          <stop offset=".1" stopColor="#03181f" stopOpacity=".12" />
          <stop offset=".27" stopColor="#fff" stopOpacity=".16" />
          <stop offset=".5" stopColor="#fff" stopOpacity="0" />
          <stop offset=".86" stopColor="#03181f" stopOpacity=".16" />
          <stop offset="1" stopColor="#03181f" stopOpacity=".46" />
        </linearGradient>
        <linearGradient id={`${id}-glass`} x1={s.x0} x2={s.x1} gradientUnits="userSpaceOnUse">
          <stop offset="0" className="g-edge" />
          <stop offset=".07" className="g-thin" />
          <stop offset=".5" className="g-clear" />
          <stop offset=".92" className="g-thin" />
          <stop offset="1" className="g-edge" />
        </linearGradient>
        <linearGradient id={`${id}-surface`} x1={s.x0} x2={s.x1} gradientUnits="userSpaceOnUse">
          <stop offset="0" className="s-dark" />
          <stop offset=".35" className="s-light" />
          <stop offset="1" className="s-mid" />
        </linearGradient>
        <linearGradient id={`${id}-shine`} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="#fff" stopOpacity=".85" />
          <stop offset=".55" stopColor="#fff" stopOpacity=".34" />
          <stop offset="1" stopColor="#fff" stopOpacity=".05" />
        </linearGradient>
        <linearGradient id={`${id}-band`} x1={s.x0} x2={s.x1} gradientUnits="userSpaceOnUse">
          <stop offset="0" className="b-dark" />
          <stop offset=".28" className="b-light" />
          <stop offset=".75" className="b-mid" />
          <stop offset="1" className="b-dark" />
        </linearGradient>
        <linearGradient id={`${id}-ring`} x1="0" x2="1" y1="0" y2="1">
          <stop offset="0" stopColor="#fbfdfd" />
          <stop offset=".5" stopColor="#b6c2c6" />
          <stop offset="1" stopColor="#7e8d93" />
        </linearGradient>
        <linearGradient id={`${id}-heart`} x1="0" x2="1" y1="0" y2="1">
          <stop offset="0" stopColor="#ffe9a6" />
          <stop offset=".5" stopColor="#e3b041" />
          <stop offset="1" stopColor="#a97514" />
        </linearGradient>
        <g id={`${id}-coin`}>
          <path d="M-20 0V5A20 8.5 0 0 0 20 5V0Z" fill="#6d7a80" />
          <path d="M-20 0V5A20 8.5 0 0 0 20 5V0" fill="none" stroke="#37454b" strokeWidth=".8" strokeOpacity=".7" />
          <ellipse rx="20" ry="8.5" fill={`url(#${id}-ring)`} />
          <ellipse rx="17.8" ry="7.3" fill="none" stroke="#6d7a80" strokeOpacity=".55" strokeWidth=".7" />
          <ellipse rx="12.5" ry="5.2" fill={`url(#${id}-heart)`} stroke="#8a6110" strokeWidth=".6" />
          <path d="M-15 -4.5A20 8.5 0 0 1 4 -8.1" fill="none" stroke="#fff" strokeWidth="1.3" strokeLinecap="round" strokeOpacity=".9" />
        </g>
        <radialGradient id={`${id}-cast`}>
          <stop offset="0" className="c-in" />
          <stop offset="1" className="c-out" />
        </radialGradient>
        <clipPath id={`${id}-in`}><path d={`${drum(s, 0, s.floor)}`} /></clipPath>
        <clipPath id={`${id}-wet`}><path ref={inWater} /></clipPath>
        <filter id={`${id}-soft`} x="-40%" y="-80%" width="180%" height="260%"><feGaussianBlur stdDeviation="7" /></filter>
        <filter id={`${id}-blur`} x="-200%" width="500%" y="-5%" height="110%"><feGaussianBlur stdDeviation="1.6" /></filter>
      </defs>

      {/* Where it stands: colored light through the water, then a shadow under the base. */}
      <ellipse className="cast" cx={s.cx + s.rx * 0.42} cy={s.bottom + s.ry * 0.7} rx={s.rx * 1.25} ry={s.ry * 1.7} fill={`url(#${id}-cast)`} />
      <ellipse cx={s.cx + 7} cy={s.bottom + s.ry * 0.55} rx={s.rx * 0.99} ry={s.ry * 0.95} className="shade" filter={`url(#${id}-soft)`} />

      {/* Back of the glass */}
      <path d={drum(s, s.top, s.bottom, s.rx, s.ry)} fill={`url(#${id}-glass)`} />
      <ellipse cx={s.cx} cy={s.top} rx={s.rx} ry={s.ry} className="mouth" />
      <path d={back(s.cx, s.floor, s.irx, s.iry)} className="line-soft" />
      {bandY !== null && <path d={back(s.cx, bandY, s.rx, s.ry)} className="band-back" />}

      {/* Coins, then water in front of them */}
      <g clipPath={`url(#${id}-in)`}>
        <Coins s={s} height={coinHeight} id={id} />
      </g>
      {/* A wet mark on the glass for a moment, showing how much just left. */}
      <path ref={film} className="film" opacity="0" />
      <g className="water">
        <path ref={body} fill={`url(#${id}-water)`} className="w-body" />
        <path ref={surface} fill={`url(#${id}-surface)`} />
        <g clipPath={`url(#${id}-wet)`}>
          <path d={`M${f(s.cx - s.irx * 0.1)} 0L${f(s.cx + s.irx * 0.32)} 0L${f(s.cx + s.irx * 0.02)} ${h}L${f(s.cx - s.irx * 0.62)} ${h}Z`} className="ray" />
          <path d={`M${f(s.cx + s.irx * 0.48)} 0L${f(s.cx + s.irx * 0.62)} 0L${f(s.cx + s.irx * 0.42)} ${h}L${f(s.cx + s.irx * 0.2)} ${h}Z`} className="ray" />
        </g>
        <path ref={edge} className="w-edge" />
      </g>
      {/* The coins again, faintly, over the water. This is what makes them glint through it. */}
      <g clipPath={`url(#${id}-in)`} className="glint">
        <Coins s={s} height={coinHeight} id={id} />
      </g>

      {/* Scale: dark on empty glass, white where the water is behind it */}
      <g className="scale">{scaleMarks}</g>
      <g className="scale in-water" clipPath={`url(#${id}-wet)`}>{scaleMarks}</g>

      {/* Front of the glass */}
      <path d={drum(s, s.top, s.bottom, s.rx, s.ry)} fill={`url(#${id}-round)`} />
      <path d={drum(s, s.floor, s.bottom, s.rx, s.ry)} className="base" />
      <path d={front(s.cx, s.floor, s.irx, s.iry)} className="line-soft" />
      <path d={front(s.cx, s.bottom - 3, s.rx - 5, s.ry - 1)} className="base-light" />

      {bandY !== null && (
        <g>
          <path d={front(s.cx, bandY + 3.5, s.rx + 1, s.ry)} className="band-shadow" />
          <path d={front(s.cx, bandY, s.rx + 1.5, s.ry)} className="band-under" />
          <path d={front(s.cx, bandY, s.rx + 1.5, s.ry)} stroke={`url(#${id}-band)`} className="band" />
        </g>
      )}

      <rect x={s.x0 + s.rx * 0.13} y={s.top + s.ry * 1.15} width={s.rx * 0.075} height={(s.bottom - s.top) * 0.88} rx={s.rx * 0.037} fill={`url(#${id}-shine)`} filter={`url(#${id}-blur)`} />
      <rect x={s.x1 - s.rx * 0.15} y={s.top + s.ry * 1.6} width={s.rx * 0.035} height={(s.bottom - s.top) * 0.62} rx={2} fill={`url(#${id}-shine)`} opacity=".7" filter={`url(#${id}-blur)`} />
      <ellipse cx={s.cx} cy={s.top} rx={s.rx} ry={s.ry} className="rim" />
      <ellipse cx={s.cx} cy={s.top} rx={s.rx - 4.5} ry={s.ry - 2.2} className="rim-in" />
      <path d={`M${f(s.cx - s.rx * 0.86)} ${f(s.top + s.ry * 0.51)}A${f(s.rx)} ${f(s.ry)} 0 0 0 ${f(s.cx - s.rx * 0.2)} ${f(s.top + s.ry * 0.98)}`} className="rim-shine" />

      {/* Labels, each on a thin line to the thing it names */}
      {!bare && tank > 0 && <g className="labels">
        <path d={`M${f(s.x1 - 2)} ${f(level)}H${f(lx - 6)}L${f(lx - 1)} ${f(at.level - 5)}`} />
        <text x={lx + 3} y={f(at.level)} className="big">{money(Math.max(0, Math.floor(left / 100) * 100))}</text>
        <text x={lx + 3} y={f(at.level + 15)}>left</text>
        {bandY !== null && (
          <>
            <path d={`M${f(s.x1 + 2)} ${f(bandY)}H${f(lx - 6)}L${f(lx - 1)} ${f(at.band - 5)}`} />
            <text x={lx + 3} y={f(at.band)} className="strong">Today&rsquo;s</text>
            <text x={lx + 3} y={f(at.band + 15)} className="strong">line</text>
          </>
        )}
        {at.coins !== undefined && (
          <>
            <path d={`M${f(s.x1 - 2)} ${f(s.floor - coinHeight / 2)}H${f(lx - 6)}L${f(lx - 1)} ${f(at.coins - 5)}`} />
            <text x={lx + 3} y={f(at.coins)} className="strong">{money(Math.floor(Math.min(save, left) / 100) * 100)}</text>
            <text x={lx + 3} y={f(at.coins + 15)}>to save</text>
          </>
        )}
      </g>}
    </svg>
  )

}
