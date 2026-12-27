import { CATEGORIES, type CategoryId } from './categories'
import type { MonthView, Plan, Status } from './month'
import { clamp, easeInOut, lerp } from './motion'

/*
 * The month's money is a pile of sheets. One sheet is one day of spending money, so the height of
 * the pile and the date can be compared directly: if the pile reaches today's mark, you're on pace.
 * The top sheet gets narrower as it is used, so even a small purchase takes a visible bite.
 *
 *   view 0  one pile, with savings underneath
 *   view 1  the sheets are dealt into one pile per kind of spending
 *   view 2  the sheets stand up: what was left at the end of each day
 * The same sheets move between the views. Nothing fades to an unrelated chart.
 */

type RGBA = [number, number, number, number]
type Tone = [RGBA, RGBA]
export const TONES: Record<Status, Tone> = {
  calm: [[62, 217, 143, 1], [20, 158, 99, 1]],
  near: [[255, 204, 77, 1], [236, 158, 20, 1]],
  low: [[255, 128, 104, 1], [230, 72, 47, 1]],
}
/** Gray, for money that is already gone. Green, yellow and red always mean what's left. */
const SPENT: Tone = [[172, 182, 178, 1], [116, 127, 122, 1]]
export const css = (c: RGBA, alpha = 1) => `rgba(${Math.round(c[0])},${Math.round(c[1])},${Math.round(c[2])},${c[3] * alpha})`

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
  days: number
  /** Days that have happened, counting today. */
  past: number
  /** How many sheets are left, with a part sheet as a decimal. */
  sheets: number
  /** Savings as a share of the whole month, and how much of it is still there. */
  saveShare: number
  saved: number
  tone: Tone
  course: number[]
  lineByDay: number[]
  /** With a limit, the share still left. Without one there is no "left", so it shows what was spent. */
  columns: { share: number; tone: Tone; limited: boolean }[]
  pace: number
}

export function sceneFor(plan: Plan, view: MonthView, columns: Column[]): Scene {
  const spendable = plan.tank - plan.save
  // Half the month's money fills a column, unless one kind of spending has already passed that.
  const most = Math.max(spendable / 2, ...columns.map((c) => (c.limit ? 0 : c.used * 1.1)))
  return {
    days: view.days,
    past: view.days - view.daysLeft + 1,
    sheets: clamp(((view.left - plan.save) / spendable) * view.days, 0, view.days),
    saveShare: plan.save / plan.tank,
    saved: plan.save ? clamp(view.left / plan.save) : 0,
    tone: TONES[view.status],
    course: view.course.map((c) => clamp(c / plan.tank)),
    lineByDay: view.course.map((_, i) => (plan.save + (spendable * (view.days - 1 - i)) / view.days) / plan.tank),
    columns: columns.map((c) => (c.limit ? { share: clamp(c.rest / c.limit), tone: TONES[c.status], limited: true } : { share: clamp(c.used / most), tone: SPENT, limited: false })),
    pace: (view.daysLeft - 1) / view.days,
  }
}

const mix = (a: RGBA, b: RGBA, t: number) => a.map((v, i) => lerp(v, b[i], t)) as RGBA
const mixTone = (a: Tone, b: Tone, t: number): Tone => [mix(a[0], b[0], t), mix(a[1], b[1], t)]

/** Partway between two moments, for when a purchase changes everything at once. */
export function blend(a: Scene, b: Scene, t: number): Scene {
  if (t >= 1 || a.days !== b.days || a.columns.length !== b.columns.length) return b
  return {
    ...b,
    sheets: lerp(a.sheets, b.sheets, t),
    saved: lerp(a.saved, b.saved, t),
    saveShare: lerp(a.saveShare, b.saveShare, t),
    tone: mixTone(a.tone, b.tone, t),
    course: a.course.map((v, i) => lerp(v, b.course[i], t)),
    columns: a.columns.map((c, i) => ({ share: lerp(c.share, b.columns[i].share, t), tone: mixTone(c.tone, b.columns[i].tone, t), limited: b.columns[i].limited })),
  }
}

export type Frame = {
  w: number
  h: number
  /** Right edge of the pile. The date ruler sits past it. */
  right: number
  top: number
  base: number
  v: number
  types: { base: number; tall: number }
  days: { base: number; tall: number }
  colors: { ghost: string; ink: string; soft: string; tag: string; tagInk: string; save: string; saveInk: string }
  saveLabel: string
}

export const PAD = 20
export const GAP = 10
export const columnWidth = (w: number, n: number) => (w - PAD * 2 - GAP * (n - 1)) / n

/** Heights inside the pile. Shared with the words, which stand on top of it. */
export function pileShape(s: Scene, f: Pick<Frame, 'top' | 'base'>) {
  const saveH = s.saveShare > 0 ? Math.max(34, s.saveShare * (f.base - f.top)) : 0
  const floor = f.base - saveH - (saveH ? 5 : 0)
  const sheet = (floor - f.top) / s.days
  const whole = Math.floor(s.sheets)
  // A part sheet is as tall as a full one. Ease its first sliver in so the words don't jump.
  const surface = floor - (whole + Math.min(1, (s.sheets - whole) * 7)) * sheet
  return { saveH, floor, sheet, surface, solidTop: floor - whole * sheet }
}

type Slab = { x: number; y: number; w: number; h: number; c: RGBA; seam: number }

/** The same small differences every time, so the pile looks stacked by hand but never moves. */
const uneven = (i: number) => ((i * 7919) % 11) / 11

function place(s: Scene, f: Frame, view: number, i: number): Slab {
  const n = s.days
  if (view === 0) {
    const { floor, sheet } = pileShape(s, f)
    // Sheets above today's mark are the head start, so they are the brightest.
    const spare = i >= n - s.past
    const c = spare ? mix(s.tone[0], [255, 255, 255, 1], 0.16) : mix(s.tone[1], s.tone[0], (i / Math.max(1, n - s.past)) * 0.85)
    return { x: 0, y: floor - (i + 1) * sheet, w: (f.right - uneven(i) * 3.5) * clamp(s.sheets - i), h: sheet, c, seam: 1 }
  }
  if (view === 1) {
    const k = Math.max(1, s.columns.length)
    const cw = columnWidth(f.w, k)
    const col = i % k
    const row = Math.floor(i / k)
    const rows = Math.ceil((n - col) / k)
    const { share, tone } = s.columns[col] ?? { share: 0, tone: s.tone, limited: true }
    const each = f.types.tall / rows
    const h = each * clamp(share * rows - row)
    return { x: PAD + col * (cw + GAP), y: f.types.base - row * each - h, w: cw, h, c: mix(tone[1], tone[0], row / Math.max(1, rows - 1)), seam: 1 }
  }
  const step = (f.w - PAD * 2) / n
  const h = f.days.tall * s.course[i]
  const past = i < s.past
  const c = mix(s.tone[1], s.tone[0], past ? 0.15 + (0.85 * i) / Math.max(1, s.past - 1) : 0)
  return { x: PAD + i * step, y: f.days.base - h, w: step - 2, h, c: past ? c : [c[0], c[1], c[2], 0.2], seam: 0 }
}

export function drawPile(g: CanvasRenderingContext2D, s: Scene, f: Frame) {
  const n = s.days
  const from = Math.min(1, Math.floor(f.v))
  const t = f.v - from
  const month = clamp(1 - f.v * 1.6)
  const types = clamp(1 - Math.abs(f.v - 1) * 1.4)
  const days = clamp((f.v - 1.4) / 0.6)
  const { saveH, floor, sheet } = pileShape(s, f)

  // Where sheets used to be
  g.fillStyle = f.colors.ghost
  if (month > 0) {
    g.globalAlpha = month
    for (let i = Math.floor(s.sheets); i < n; i++) g.fillRect(0, floor - (i + 1) * sheet + 1.2, f.right - uneven(i) * 3.5, sheet - 1.2)
    if (saveH) g.fillRect(0, f.base - saveH, f.right, saveH)
  }
  if (types > 0) {
    g.globalAlpha = types
    const cw = columnWidth(f.w, Math.max(1, s.columns.length))
    s.columns.forEach((_, i) => g.fillRect(PAD + i * (cw + GAP), f.types.base - f.types.tall, cw, f.types.tall))
  }
  g.globalAlpha = 1

  // Savings slide out of the way when the pile is dealt out.
  if (saveH && f.v < 1) {
    const out = -f.right * easeInOut(clamp(f.v * 1.5))
    g.fillStyle = f.colors.save
    g.fillRect(out, f.base - saveH, f.right * s.saved, saveH)
    g.fillStyle = s.saved > 0.45 ? f.colors.saveInk : f.colors.ink
    g.font = "600 16px 'Archivo', sans-serif"
    g.textAlign = 'left'
    g.textBaseline = 'middle'
    g.fillText(f.saveLabel, out + PAD, f.base - saveH / 2 + 1)
  }

  for (let i = 0; i < n; i++) {
    const u = easeInOut(clamp(t * 1.45 - (0.45 * i) / (n - 1)))
    const a = place(s, f, from, i)
    const b = u ? place(s, f, from + 1, i) : a
    const x = lerp(a.x, b.x, u)
    const y = lerp(a.y, b.y, u)
    const w = lerp(a.w, b.w, u)
    const h = lerp(a.h, b.h, u)
    if (w < 0.3 || h < 0.3) continue
    g.fillStyle = css(mix(a.c, b.c, u))
    g.fillRect(x, y, w, h + 0.4)
    const seam = lerp(a.seam, b.seam, u)
    if (seam > 0.05) {
      // The gap between two sheets: a dark edge under one, a thin light edge on the next.
      g.fillStyle = `rgba(4,24,15,${0.3 * seam})`
      g.fillRect(x, y + h - 1.2, w, 1.2)
      g.fillStyle = `rgba(255,255,255,${0.2 * seam})`
      g.fillRect(x, y, w, 1)
    }
  }

  // Today's mark on the piles and across the days
  g.strokeStyle = f.colors.ink
  g.lineWidth = 2.4
  if (types > 0) {
    const cw = columnWidth(f.w, Math.max(1, s.columns.length))
    const y = f.types.base - s.pace * f.types.tall
    s.columns.forEach((c, i) => {
      if (!c.limited) return // no limit, so no pace to keep
      const x = PAD + i * (cw + GAP)
      g.globalAlpha = types
      g.strokeStyle = c.share > s.pace ? '#06140d' : f.colors.ink
      g.beginPath()
      g.moveTo(x, y)
      g.lineTo(x + cw, y)
      g.stroke()
    })
  }
  if (days > 0) {
    const step = (f.w - PAD * 2) / n
    g.globalAlpha = days
    g.fillStyle = f.colors.ink
    for (let i = 0; i < n; i++) g.fillRect(PAD + i * step, f.days.base - f.days.tall * s.lineByDay[i] - 1.2, step - 2, 2.4)
  }
  g.globalAlpha = 1

  if (month > 0) drawRuler(g, s, f, month, floor, sheet)
}

/** The dates down the side. Day 1 is the top sheet of a full pile, the last day is the bottom one. */
function drawRuler(g: CanvasRenderingContext2D, s: Scene, f: Frame, alpha: number, floor: number, sheet: number) {
  const x = f.right + 9
  const at = (day: number) => floor - (s.days - day) * sheet // bottom edge of that day's sheet
  const mark = at(s.past)
  g.globalAlpha = alpha
  g.textBaseline = 'middle'
  g.textAlign = 'left'
  g.font = "500 13px 'Archivo', sans-serif"
  for (let d = 1; d <= s.days; d++) {
    const y = at(d) - sheet / 2
    const named = d === 1 || d === s.days || (d % 5 === 0 && s.days - d > 2)
    if (Math.abs(y - mark) < 18) continue
    g.fillStyle = f.colors.soft
    g.globalAlpha = alpha * (named ? 0.9 : 0.4)
    g.fillRect(x, y - 0.6, named ? 9 : 5, 1.2)
    if (named) {
      g.globalAlpha = alpha
      g.fillText(String(d), x + 15, y + 0.5)
    }
  }
  g.globalAlpha = alpha
  g.fillStyle = f.colors.tag
  g.beginPath()
  g.moveTo(f.right - 5, mark)
  g.lineTo(f.right + 6, mark - 13)
  g.lineTo(f.w, mark - 13)
  g.lineTo(f.w, mark + 13)
  g.lineTo(f.right + 6, mark + 13)
  g.closePath()
  g.fill()
  g.fillStyle = f.colors.tagInk
  g.font = "700 14px 'Archivo', sans-serif"
  g.fillText('Today', f.right + 9, mark + 1)
  g.globalAlpha = 1
}
