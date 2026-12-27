import { CATEGORIES, type CategoryId } from './categories'
import type { MonthView, Plan, Status } from './month'
import { clamp, easeInOut, lerp } from './motion'

/*
 * The month's money is a pile of sheets. One sheet is one day of spending money, so the height of
 * the pile and the date can be compared directly: if the pile reaches today's mark, you're on pace.
 * The top sheet gets narrower as it is used, so even a small purchase takes a visible bite.
 *
 *   view 0  one pile, with savings underneath
 *   view 1  the pile tips over into a strip: gray for what's spent, green for what's left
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
}

export function sceneFor(plan: Plan, view: MonthView): Scene {
  const spendable = plan.tank - plan.save
  return {
    days: view.days,
    past: view.days - view.daysLeft + 1,
    sheets: clamp(((view.left - plan.save) / spendable) * view.days, 0, view.days),
    saveShare: plan.save / plan.tank,
    saved: plan.save ? clamp(view.left / plan.save) : 0,
    tone: TONES[view.status],
    course: view.course.map((c) => clamp(c / plan.tank)),
    lineByDay: view.course.map((_, i) => (plan.save + (spendable * (view.days - 1 - i)) / view.days) / plan.tank),
  }
}

const mix = (a: RGBA, b: RGBA, t: number) => a.map((v, i) => lerp(v, b[i], t)) as RGBA
const mixTone = (a: Tone, b: Tone, t: number): Tone => [mix(a[0], b[0], t), mix(a[1], b[1], t)]

/** Partway between two moments, for when a purchase changes everything at once. */
export function blend(a: Scene, b: Scene, t: number): Scene {
  if (t >= 1 || a.days !== b.days) return b
  return {
    ...b,
    sheets: lerp(a.sheets, b.sheets, t),
    saved: lerp(a.saved, b.saved, t),
    saveShare: lerp(a.saveShare, b.saveShare, t),
    tone: mixTone(a.tone, b.tone, t),
    course: a.course.map((v, i) => lerp(v, b.course[i], t)),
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
  /** Going straight between the month and the days, without stopping at the strip in between. */
  direct?: boolean
  strip: { top: number; tall: number }
  days: { base: number; tall: number }
  colors: { ghost: string; ink: string; soft: string; spent: string; tag: string; tagInk: string; save: string; saveInk: string }
  saveLabel: string
  /** What the marker on the ruler says. "Today" unless tracking hasn't started. */
  tag?: string
}

export const PAD = 20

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

/** The strip is the whole month's money lying down, with savings at the far end. */
function strip(s: Scene, f: Frame) {
  const all = f.w - PAD * 2
  const save = s.saveShare * all
  const spend = all - save - (save ? 2 : 0)
  return { save, spend, step: spend / s.days }
}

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
    const { step, spend } = strip(s, f)
    const w = (step - 1.6) * clamp(s.sheets - i)
    const c = mix(s.tone[1], s.tone[0], 0.25 + (0.75 * i) / n)
    return { x: PAD + spend - i * step - 1.6 - w, y: f.strip.top, w, h: f.strip.tall, c, seam: 0 }
  }
  const step = (f.w - PAD * 2) / n
  const h = f.days.tall * s.course[i]
  const past = i < s.past
  const c = mix(s.tone[1], s.tone[0], past ? 0.15 + (0.85 * i) / Math.max(1, s.past - 1) : 0)
  return { x: PAD + i * step, y: f.days.base - h, w: step - 2, h, c: past ? c : [c[0], c[1], c[2], 0.2], seam: 0 }
}

export function drawPile(g: CanvasRenderingContext2D, s: Scene, f: Frame) {
  const n = s.days
  const from = f.direct ? 0 : Math.min(1, Math.floor(f.v))
  const to = f.direct ? 2 : from + 1
  const t = f.direct ? f.v / 2 : f.v - from
  const month = clamp(1 - f.v * 1.6)
  const days = clamp((f.v - 1.4) / 0.6)
  const { saveH, floor, sheet } = pileShape(s, f)
  const lying = strip(s, f)

  // Sheets already used. In the pile they are the dark space above it. Lying down they turn gray and count as spent.
  if (f.v < 2) {
    for (let i = Math.floor(s.sheets); i < n; i++) {
      const tip = f.direct ? 0 : clamp(f.v)
      const u = easeInOut(clamp(tip * 1.45 - (0.45 * (n - 1 - i)) / (n - 1)))
      const gone = 1 - clamp(s.sheets - i)
      const y = lerp(floor - (i + 1) * sheet + 1.2, f.strip.top, u)
      const w = lerp(f.right - uneven(i) * 3.5, (lying.step - 1.6) * gone, u)
      const h = lerp(sheet - 1.2, f.strip.tall, u)
      const x = lerp(0, PAD + lying.spend - (i + 1) * lying.step, u)
      const fade = f.direct ? month : f.v > 1 ? clamp((1.5 - f.v) * 2) : 1
      g.globalAlpha = fade * (1 - u)
      g.fillStyle = f.colors.ghost
      if (g.globalAlpha > 0.01) g.fillRect(x, y, w, h)
      g.globalAlpha = fade * u
      g.fillStyle = f.colors.spent
      if (g.globalAlpha > 0.01) g.fillRect(x, y, w, h)
    }
  }
  g.globalAlpha = 1

  // Savings sit under the pile, and at the far end of the strip.
  if (saveH && f.v < 2) {
    const u = easeInOut(clamp(f.direct ? 0 : f.v * 1.25))
    const away = f.direct ? easeInOut(clamp(f.v * 0.9)) : easeInOut(clamp(f.v - 1))
    const x = lerp(0, f.w - PAD - lying.save, u) - (f.direct ? f.right * away : 0)
    const y = lerp(f.base - saveH, f.strip.top, u)
    const w = lerp(f.right, lying.save, u)
    const h = lerp(saveH, f.strip.tall, u)
    g.globalAlpha = f.direct ? 1 : 1 - away
    g.fillStyle = s.saved < 1 ? (u > 0.5 ? f.colors.spent : f.colors.ghost) : 'transparent'
    g.fillRect(x, y, w, h)
    g.fillStyle = f.colors.save
    const kept = w * s.saved
    g.fillRect(u > 0.5 ? x + w - kept : x, y, kept, h)
    const label = clamp(1 - f.v * 3.5)
    if (label > 0) {
      g.globalAlpha = label
      g.fillStyle = s.saved > 0.45 ? f.colors.saveInk : f.colors.ink
      g.font = "600 16px 'Archivo', sans-serif"
      g.textAlign = 'left'
      g.textBaseline = 'middle'
      g.fillText(f.saveLabel, x + PAD, y + h / 2 + 1)
    }
    g.globalAlpha = 1
  }

  for (let i = 0; i < n; i++) {
    const u = easeInOut(clamp(t * 1.45 - (0.45 * i) / (n - 1)))
    const a = place(s, f, from, i)
    const b = u ? place(s, f, to, i) : a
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

  // Today's pace across the days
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
  g.fillText(f.tag ?? 'Today', f.right + 9, mark + 1)
  g.globalAlpha = 1
}
