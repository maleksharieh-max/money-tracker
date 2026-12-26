import { CATEGORIES, type CategoryId } from './categories'
import type { MonthView, Plan, Status } from './month'
import { clamp, easeInOut, lerp } from './motion'

/*
 * The month's money is one solid block, cut into one slice per day.
 *   view 0  slices touch and share one height: the block
 *   view 1  slices gather into one column per kind of spending
 *   view 2  slices stand apart: what was left each day, then where the line goes
 * Moving between views only moves slices, so nothing ever cuts or fades to another screen.
 */

type RGB = number[]
export type Tone = [RGB, RGB]
export const TONES: Record<Status, Tone> = {
  calm: [[59, 220, 143], [18, 168, 104]],
  near: [[255, 206, 77], [245, 166, 14]],
  low: [[255, 130, 105], [239, 76, 51]],
}
const INK = '#08110c'

export type Column = { id: CategoryId; name: string; limit: number | undefined; used: number; rest: number; status: Status }

/** Where each kind of spending stands, compared with how much of the month is left. */
export function columnsFor(plan: Plan, view: MonthView): Column[] {
  const pace = (view.daysLeft - 1) / view.days
  return CATEGORIES.filter((c) => plan.kinds[c.id] === 'discretionary').map((c) => {
    const limit = plan.limits[c.id]
    const used = view.byCategory[c.id] ?? 0
    const rest = limit ? limit - used : 0
    const share = limit ? rest / limit : 1
    const status: Status = !limit || share >= pace ? 'calm' : share >= pace - 0.12 && rest > 0 ? 'near' : 'low'
    return { id: c.id, name: c.name, limit, used, rest, status }
  })
}

export type Scene = {
  level: number
  line: number
  tone: Tone
  /** How many days have happened, counting today. */
  past: number
  course: number[]
  lineByDay: number[]
  columns: { share: number; tone: Tone }[]
  pace: number
}

export function sceneFor(plan: Plan, view: MonthView, columns: Column[]): Scene {
  const spendable = plan.tank - plan.save
  return {
    level: clamp(view.left / plan.tank),
    line: clamp(view.line / plan.tank),
    tone: TONES[view.status],
    past: view.days - view.daysLeft + 1,
    course: view.course.map((c) => clamp(c / plan.tank)),
    lineByDay: view.course.map((_, i) => (plan.save + (spendable * (view.days - 1 - i)) / view.days) / plan.tank),
    columns: columns.map((c) => ({ share: c.limit ? clamp(c.rest / c.limit) : 0, tone: TONES[c.status] })),
    pace: (view.daysLeft - 1) / view.days,
  }
}

const mix = (a: RGB, b: RGB, t: number): RGB => a.map((v, i) => lerp(v, b[i], t))
const mixTone = (a: Tone, b: Tone, t: number): Tone => [mix(a[0], b[0], t), mix(a[1], b[1], t)]

/** Halfway between two moments, for when a purchase changes everything at once. */
export function blend(a: Scene, b: Scene, t: number): Scene {
  if (t >= 1 || a.course.length !== b.course.length || a.columns.length !== b.columns.length) return b
  return {
    ...b,
    level: lerp(a.level, b.level, t),
    line: lerp(a.line, b.line, t),
    tone: mixTone(a.tone, b.tone, t),
    course: a.course.map((v, i) => lerp(v, b.course[i], t)),
    columns: a.columns.map((c, i) => ({ share: lerp(c.share, b.columns[i].share, t), tone: mixTone(c.tone, b.columns[i].tone, t) })),
  }
}

export type Box = { x: number; y: number; w: number; h: number }
export type Frame = {
  w: number
  /** The part of the screen the block may fill. Grows from the tile to the whole screen. */
  box: Box
  /** Where a completely full block would reach. */
  top: number
  /** 0 month, 1 types, 2 days, and anything between. */
  v: number
  types: { base: number; tall: number }
  days: { base: number; tall: number }
  colors: { track: string; line: string; pill: string; pillInk: string }
  sheen: number
  /** Where today's line starts, so it doesn't run through the number in the tile. */
  lineFrom: number
}

export const PAD = 20
export const GAP = 9
export const columnWidth = (w: number, n: number) => (w - PAD * 2 - GAP * (n - 1)) / n

type Slice = { x: number; w: number; y: number; b: number; l: number; r1: number; r2: number; tone: Tone; a: number }

/** Shares out the slices as evenly as possible: 31 days over 4 columns is 8, 8, 8, 7. */
export function shareOut(slices: number, columns: number): number[] {
  return Array.from({ length: columns }, (_, i) => Math.floor(slices / columns) + (i < slices % columns ? 1 : 0))
}

function place(s: Scene, f: Frame, view: number, i: number): Slice {
  const n = s.course.length
  if (view === 0) {
    const { x, y, w, h } = f.box
    const b = y + h
    return { x: x + (i * w) / n, w: w / n + 0.6, y: lerp(b, f.top, s.level), b, l: lerp(b, f.top, s.line), r1: 0, r2: 0, tone: s.tone, a: 1 }
  }
  if (view === 1) {
    const counts = shareOut(n, Math.max(1, s.columns.length))
    let k = 0
    let j = i
    while (j >= counts[k]) j -= counts[k++]
    const cw = columnWidth(f.w, counts.length)
    const w = cw / counts[k]
    const { base, tall } = f.types
    const col = s.columns[k] ?? { share: 0, tone: s.tone }
    const last = j === counts[k] - 1
    return { x: PAD + k * (cw + GAP) + j * w, w: w + (last ? 0 : 0.6), y: base - Math.max(3, col.share * tall), b: base, l: base - s.pace * tall, r1: j ? 0 : 13, r2: last ? 13 : 0, tone: col.tone, a: 1 }
  }
  const step = (f.w - PAD * 2) / n
  const { base, tall } = f.days
  const past = i < s.past
  return { x: PAD + i * step + 1, w: step - 2.4, y: base - tall * s.course[i], b: base, l: base - tall * s.lineByDay[i], r1: 4, r2: 4, tone: s.tone, a: past ? lerp(0.4, 1, i / Math.max(1, s.past - 1)) : 0.15 }
}

const rgba = (c: RGB, a: number) => `rgba(${c.map(Math.round).join(',')},${a})`

export function drawBlocks(g: CanvasRenderingContext2D, s: Scene, f: Frame, h: number) {
  const n = s.course.length
  const from = Math.min(1, Math.floor(f.v))
  const t = f.v - from

  // Empty tracks behind the columns, so what's gone is as visible as what's left.
  const typesness = clamp(1 - Math.abs(f.v - 1))
  if (typesness > 0.02) {
    const cw = columnWidth(f.w, Math.max(1, s.columns.length))
    g.globalAlpha = typesness
    g.fillStyle = f.colors.track
    s.columns.forEach((_, i) => {
      g.beginPath()
      g.roundRect(PAD + i * (cw + GAP), f.types.base - f.types.tall, cw, f.types.tall, [13, 13, 0, 0])
      g.fill()
    })
    g.globalAlpha = 1
  }

  const slices: Slice[] = []
  for (let i = 0; i < n; i++) {
    const u = easeInOut(clamp(t * 1.4 - (0.4 * i) / (n - 1)))
    const p = place(s, f, from, i)
    if (!u) {
      slices.push(p)
      continue
    }
    const q = place(s, f, from + 1, i)
    slices.push({
      x: lerp(p.x, q.x, u), w: lerp(p.w, q.w, u), y: lerp(p.y, q.y, u), b: lerp(p.b, q.b, u), l: lerp(p.l, q.l, u),
      r1: lerp(p.r1, q.r1, u), r2: lerp(p.r2, q.r2, u), tone: mixTone(p.tone, q.tone, u), a: lerp(p.a, q.a, u),
    })
  }

  const solid = new Path2D()
  for (const c of slices) {
    const fill = g.createLinearGradient(0, c.y, 0, c.b)
    fill.addColorStop(0, rgba(c.tone[0], c.a))
    fill.addColorStop(1, rgba(c.tone[1], c.a))
    const shape = new Path2D()
    shape.roundRect(c.x, c.y, c.w, Math.max(0, c.b - c.y), [Math.min(c.r1, c.w / 1.2), Math.min(c.r2, c.w / 1.2), 0, 0])
    g.fillStyle = fill
    g.fill(shape)
    if (c.a > 0.3) solid.addPath(shape)
  }

  const touching = (i: number) => i > 0 && i < n && slices[i].x - (slices[i - 1].x + slices[i - 1].w) < 0.4

  // Light catching the top edge
  g.lineWidth = 1.6
  g.lineCap = 'butt'
  g.lineJoin = 'round'
  g.strokeStyle = 'rgba(255,255,255,.55)'
  g.beginPath()
  slices.forEach((c, i) => {
    if (c.a <= 0.3) return
    if (!touching(i)) g.moveTo(c.x + c.r1 * 0.6, c.y + 0.8)
    else g.lineTo(c.x + c.w / 2, c.y + 0.8)
    if (!touching(i + 1)) g.lineTo(c.x + c.w - c.r2 * 0.6, c.y + 0.8)
  })
  g.stroke()

  // A wide, soft reflection across the whole block
  if (f.sheen > 0) {
    g.save()
    g.clip(solid)
    const sheen = g.createLinearGradient(0, h * 0.1, f.w, h * 0.9)
    sheen.addColorStop(0.2, 'rgba(255,255,255,0)')
    sheen.addColorStop(0.42, `rgba(255,255,255,${0.15 * f.sheen})`)
    sheen.addColorStop(0.6, 'rgba(255,255,255,0)')
    g.fillStyle = sheen
    g.fillRect(0, 0, f.w, h)
    g.restore()
  }

  // Today's line, cut into the same slices. Dark where it crosses the block, light everywhere else.
  const line = new Path2D()
  let run: Slice[] = []
  const flush = () => {
    if (!run.length) return
    const a = run[0]
    const z = run[run.length - 1]
    const lead = run.length > 1 ? (run[1].l - a.l) / 2 : 0
    const tail = run.length > 1 ? (z.l - run[run.length - 2].l) / 2 : 0
    line.moveTo(a.x, a.l - lead)
    for (const c of run) line.lineTo(c.x + c.w / 2, c.l)
    line.lineTo(z.x + z.w, z.l + tail)
    run = []
  }
  slices.forEach((c, i) => {
    if (i && c.x - (slices[i - 1].x + slices[i - 1].w) > 5) flush()
    run.push(c)
  })
  flush()
  g.save()
  g.beginPath()
  g.rect(f.lineFrom, 0, f.w, h)
  g.clip()
  g.setLineDash([8, 6])
  g.lineCap = 'butt'
  g.lineWidth = 2.4
  g.strokeStyle = f.colors.line
  g.stroke(line)
  g.save()
  g.clip(solid)
  g.strokeStyle = INK
  g.stroke(line)
  g.restore()
  g.restore()

  const tag = clamp(1 - f.v * 3)
  if (tag > 0) {
    const y = slices[n - 1].l
    const right = f.box.x + f.box.w
    g.globalAlpha = tag
    g.fillStyle = f.colors.pill
    g.beginPath()
    g.roundRect(right - 68, y - 14, 54, 28, 8)
    g.fill()
    g.fillStyle = f.colors.pillInk
    g.font = "650 14px 'Archivo', sans-serif"
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText('Today', right - 41, y + 1)
    g.globalAlpha = 1
  }
}
