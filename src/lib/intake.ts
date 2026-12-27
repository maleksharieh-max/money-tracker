import type { CategoryId } from './categories'
import { daysBetween, type Day, type Month, monthOf } from './dates'
import { maskDigits, readAlert } from './alerts'
import { signedCents } from './money'
import type { Purchase } from './month'
import { placeKey, readPlace } from './places'

/*
 * Brings purchases in from a file. Two kinds are understood:
 *   bank  the CSV a bank's website exports
 *   tap   a plain text list the iPhone keeps by itself. An Apple Pay tap looks like
 *         Store | $12.50 | date
 *         and a purchase alert from the bank's app is its own words, then the date:
 *         You spent $12.50 at Store | date
 * Everything here only works things out. Nothing is saved until the preview is accepted.
 */

export type Kind = 'bank' | 'tap'
export type Row = {
  date: Day
  /** Above zero is spending, below zero is money back. */
  cents: number
  place: string
  category: CategoryId | null
  /** Tells two rows apart. Two identical rows share a key, which is fine: copies are counted. */
  key: string
}
export type Parsed = {
  kind: Kind
  rows: Row[]
  /** Paying off the card. Not spending and not income, so it is only reported. */
  payments: { count: number; cents: number }
  /** Lines that couldn't be used, such as another currency or a missing amount. */
  skipped: number
  /** Real purchases the phone wrote down without enough to go on, with the reason. */
  unclear: { key: string; why: string; date: Day }[]
  /** Empty entries, from pressing play in Shortcuts. They prove the shortcut works. */
  blank: number
}

/** Splits CSV text, including quoted values with commas or line breaks inside. */
export function splitCsv(text: string): string[][] {
  const rows: string[][] = []
  let row: string[] = []
  let cell = ''
  let quoted = false
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { cell += '"'; i++ }
      else if (c === '"') quoted = false
      else cell += c
    } else if (c === '"') quoted = true
    else if (c === ',') { row.push(cell); cell = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++
      row.push(cell); rows.push(row); row = []; cell = ''
    } else cell += c
  }
  if (cell || row.length) { row.push(cell); rows.push(row) }
  return rows.filter((r) => r.some((x) => x.trim()))
}

const pad = (n: string | number) => String(n).padStart(2, '0')
const real = (y: number, m: number, d: number) => m >= 1 && m <= 12 && d >= 1 && d <= new Date(y, m, 0).getDate()

/** "4/9/2030" is April 9. Built from the digits, never through a time zone, so it can't slip a day. */
export function bankDay(text: string): Day | null {
  const slashed = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(text.trim())
  const dashed = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text.trim())
  const [y, m, d] = slashed ? [+slashed[3], +slashed[1], +slashed[2]] : dashed ? [+dashed[1], +dashed[2], +dashed[3]] : [0, 0, 0]
  return real(y, m, d) ? `${y}-${pad(m)}-${pad(d)}` : null
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec']
/** Reads the ways an iPhone writes a date, depending on its region: "Apr 9, 2030 at 7:05 PM", "9 Apr 2030", "2030-04-09, 7:05 p.m." */
export function phoneDay(text: string): Day | null {
  const iso = /(\d{4})-(\d{2})-(\d{2})/.exec(text)
  if (iso) return bankDay(iso[0])
  const year = /\b(\d{4})\b/.exec(text)?.[1]
  const word = /([a-z]{3})[a-z]*\.?/i.exec(text.replace(/\b(mon|tues?|wed(nes)?|thur?s?|fri|sat(ur)?|sun)(day)?\b\.?,?/gi, ''))?.[1].toLowerCase()
  const month = MONTHS.indexOf(word ?? '') + 1
  if (year && month) {
    const day = /\b(\d{1,2})\b(?!:)/.exec(text)?.[1]
    return day && real(+year, month, +day) ? `${year}-${pad(month)}-${pad(day)}` : null
  }
  const slashed = /(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(text)
  if (!slashed) return null
  return +slashed[1] > 12 ? bankDay(`${slashed[2]}/${slashed[1]}/${slashed[3]}`) : bankDay(slashed[0])
}

const CARD_PAYMENT = /^(AUTOMATIC\s+)?PAYMENT\s*-\s*THANK\s*YOU/

function readBank(table: string[][]): Parsed | null {
  const head = table[0].map((h) => h.replace(/^\ufeff/, '').trim().toLowerCase())
  const col = (name: string) => head.indexOf(name)
  const [date, d1, d2, cad] = [col('transaction date'), col('description 1'), col('description 2'), col('cad$')]
  if (date < 0 || d1 < 0 || cad < 0) return null
  // The account number and cheque number columns are never looked at, so they can't be kept by accident.
  const out: Parsed = { kind: 'bank', rows: [], payments: { count: 0, cents: 0 }, skipped: 0, unclear: [], blank: 0 }
  for (const line of table.slice(1)) {
    const day = bankDay(line[date] ?? '')
    const amount = signedCents(line[cad] ?? '')
    const text = [line[d1], d2 >= 0 ? line[d2] : ''].map((s) => (s ?? '').trim()).filter(Boolean).join(' ').replace(/\s+/g, ' ')
    if (!day || !amount) { out.skipped++; continue }
    if (amount > 0 && CARD_PAYMENT.test(text.toUpperCase())) {
      out.payments.count++
      out.payments.cents += amount
      continue
    }
    const place = readPlace(text)
    out.rows.push({ date: day, cents: -amount, place: place.name, category: place.category, key: `${day}|${-amount}|${text.toUpperCase()}` })
  }
  return out
}

type Entry = { words: string; stamp: string; day: Day }

/** Alerts can run over several lines, so an entry ends at the first line that finishes with a date. */
function entries(text: string): { found: Entry[]; lost: number } {
  const found: Entry[] = []
  let lost = 0
  let open: string[] = []
  for (const line of text.replace(/^\ufeff/, '').split(/\r?\n/).map((l) => l.trim()).filter(Boolean)) {
    const cut = line.lastIndexOf('|')
    const stamp = cut < 0 ? '' : line.slice(cut + 1).trim()
    const day = phoneDay(stamp)
    if (day) {
      found.push({ words: [...open, line.slice(0, cut).trim()].filter(Boolean).join('\n'), stamp, day })
      open = []
    } else if (cut >= 0) lost++ // a tap with no date
    else open.push(line)
  }
  return { found, lost: lost + open.length }
}

function readTaps(text: string): Parsed | null {
  const { found, lost } = entries(text)
  if (!found.length) return null
  const out: Parsed = { kind: 'tap', rows: [], payments: { count: 0, cents: 0 }, skipped: lost, unclear: [], blank: 0 }
  const heard: { row: Row; channel: 'tap' | 'alert'; store: string | null; paired?: boolean }[] = []
  for (const { words, stamp, day } of found) {
    const read = readAlert(words)
    const key = `${words.includes('|') ? words : maskDigits(words)} | ${stamp}`
    if (read.kind === 'test') { out.blank++; continue }
    if (read.kind === 'skipped') {
      if (words.includes('|')) out.unclear.push({ key, why: read.why, date: day })
      continue
    }
    // The time is part of the key, so two coffees on one day stay two.
    // The same purchase heard both ways is one. Whichever was written first keeps its place in the list.
    const twin = heard.find((h) => !h.paired && h.channel !== read.channel && h.row.cents === read.cents && h.row.date === day)
    if (twin) {
      twin.paired = true
      if (read.store && (!twin.store || read.channel === 'tap')) Object.assign(twin.row, named(read.store))
      continue
    }
    heard.push({ row: { date: day, cents: read.cents, ...named(read.store), key }, channel: read.channel, store: read.store })
  }
  out.rows = heard.map((h) => h.row)
  return out
}

const named = (store: string | null) => {
  if (!store) return { place: 'Unknown', category: null }
  const { name, category } = readPlace(store)
  return { place: name, category }
}

/** Works out what kind of file it is and reads it. Null means neither kind. */
export function readFile(text: string): Parsed | null {
  const table = splitCsv(text)
  return (table.length ? readBank(table) : null) ?? readTaps(text)
}

export type Match = { row: Row; with: Purchase }
export type Preview = {
  parsed: Parsed
  fresh: Row[]
  /** The same purchase, already typed in or already tapped. They become one. */
  same: Match[]
  /** Close but not equal, like a tip added later. Only a person can say. */
  maybe: Match[]
  already: number
  /** From before the day tracking starts, so left out. */
  early: Row[]
  unclear: Parsed['unclear']
  /** How many copies of each row have now been brought in, ever. */
  seen: Record<string, number>
}

const near = (a: Day, b: Day) => Math.abs(daysBetween(a, b)) <= 4
const firstWord = (s: string) => placeKey(s).split(' ')[0]
const alike = (row: Row, p: Purchase) => Boolean(p.place) && firstWord(p.place!) === firstWord(row.place)

/** Compares a file with what the app already has. */
export function compare(parsed: Parsed, purchases: Purchase[], seen: Record<string, number>, learned: Record<string, CategoryId> = {}, startsOn: Day | null = null): Preview {
  // Identical rows can both be real, so count copies instead of throwing out every match.
  const inFile = new Map<string, number>()
  const isNew: Row[] = []
  const counts = parsed.rows.filter((r) => !startsOn || r.date >= startsOn)
  for (const r of counts) {
    const row = { ...r, category: learned[placeKey(r.place)] ?? r.category }
    const n = (inFile.get(row.key) ?? 0) + 1
    inFile.set(row.key, n)
    if (n > (seen[row.key] ?? 0)) isNew.push(row)
  }
  const unclear = parsed.unclear.filter((u) => (!startsOn || u.date >= startsOn) && !seen[u.key])
  for (const u of unclear) inFile.set(u.key, 1)
  const nextSeen = Object.fromEntries([...inFile].map(([key, n]) => [key, Math.max(n, seen[key] ?? 0)]))

  const open = new Set(purchases.filter((p) => !p[parsed.kind]))
  const best = (row: Row, test: (p: Purchase) => boolean) => {
    const found = [...open].filter((p) => near(p.date, row.date) && test(p))
    found.sort((a, b) => Number(alike(row, b)) - Number(alike(row, a)) || Math.abs(daysBetween(a.date, row.date)) - Math.abs(daysBetween(b.date, row.date)))
    return found[0]
  }
  const out: Preview = { parsed, fresh: [], same: [], maybe: [], already: counts.length - isNew.length, early: parsed.rows.filter((r) => !counts.includes(r)), unclear, seen: nextSeen }
  const left: Row[] = []
  for (const row of isNew) {
    const p = best(row, (x) => x.cents === row.cents)
    if (p) { open.delete(p); out.same.push({ row, with: p }) } else left.push(row)
  }
  for (const row of left) {
    // Only when the bank's amount is a bit higher, and the place or the kind of spending agrees.
    const p = best(row, (x) => x.cents > 0 && row.cents > x.cents && row.cents <= x.cents * 1.35 && (x.place ? alike(row, x) : x.category === row.category))
    if (p) { open.delete(p); out.maybe.push({ row, with: p }) } else out.fresh.push(row)
  }
  return out
}

export type Batch = {
  id: string
  at: number
  kind: Kind
  added: string[]
  /** What merged purchases looked like before, for undo. */
  before: Purchase[]
  seenBefore: Record<string, number>
  openingBefore: Record<Month, number>
}
export type Changes = { put: Purchase[]; seen: Record<string, number>; opening: Record<Month, number>; batch: Batch }

/** Turns an accepted preview into the exact changes to save. `joined` holds the keys answered "same purchase". */
export function settle(plan: Preview, joined: Set<Match>, seen: Record<string, number>, opening: Record<Month, number>, now: number, newId: () => string): Changes {
  const { kind } = plan.parsed
  const tag = (key: string) => (kind === 'bank' ? { bank: key } : { tap: key })
  const create = (row: Row, i: number): Purchase => ({
    id: newId(), cents: row.cents, category: row.category ?? 'other', ...(row.category ? {} : { unsorted: true as const }),
    date: row.date, place: row.place, source: kind, createdAt: now + i, ...tag(row.key),
  })
  const merge = ({ row, with: p }: Match): Purchase => {
    const place = p.place ?? row.place
    const sorted = p.unsorted && row.category ? { category: row.category, unsorted: undefined } : {}
    return clean({ ...p, ...sorted, place, cents: row.cents, ...tag(row.key) })
  }
  const answered = plan.maybe.filter((m) => joined.has(m))
  const added = [...plan.fresh, ...plan.maybe.filter((m) => !joined.has(m)).map((m) => m.row)].map(create)
  const merged = [...plan.same, ...answered]

  // The bank file has the real purchases, so the rough "already spent" number for those months isn't needed.
  const months = kind === 'bank' ? new Set(plan.parsed.rows.filter((r) => !plan.early.includes(r)).map((r) => monthOf(r.date))) : new Set<Month>()
  const cleared = Object.entries(opening).filter(([m, cents]) => cents > 0 && months.has(m))
  return {
    put: [...added, ...merged.map(merge)],
    seen: plan.seen,
    opening: Object.fromEntries(cleared.map(([m]) => [m, 0])),
    batch: {
      id: newId(), at: now, kind, added: added.map((p) => p.id), before: merged.map((m) => m.with),
      seenBefore: Object.fromEntries(Object.keys(plan.seen).map((k) => [k, seen[k] ?? 0])),
      openingBefore: Object.fromEntries(cleared),
    },
  }
}

const clean = (p: Purchase): Purchase => {
  if (p.unsorted === undefined) delete p.unsorted
  return p
}

/** Totals to hold up against a bank statement. */
export function monthTotals(rows: Row[]): [Month, number][] {
  const sums = new Map<Month, number>()
  for (const r of rows) sums.set(monthOf(r.date), (sums.get(monthOf(r.date)) ?? 0) + r.cents)
  return [...sums].sort(([a], [b]) => a.localeCompare(b))
}

export type Pile = { place: string; cents: number; items: Purchase[] }
/** Purchases no rule knew, grouped by place so each place is sorted once. */
export function toSort(purchases: Purchase[]): Pile[] {
  const piles = new Map<string, Pile>()
  for (const p of purchases) {
    if (!p.unsorted) continue
    const key = placeKey(p.place ?? '')
    const pile = piles.get(key) ?? { place: p.place ?? 'Unknown', cents: 0, items: [] }
    pile.cents += p.cents
    pile.items.push(p)
    piles.set(key, pile)
  }
  return [...piles.values()].sort((a, b) => b.items.length - a.items.length || b.cents - a.cents)
}

/** What the bank knows about that the phone never wrote down, since the phone started keeping its list. */
export function missedByTaps(preview: Preview, purchases: Purchase[]): Row[] {
  if (preview.parsed.kind !== 'bank') return []
  const first = purchases.filter((p) => p.tap).map((p) => p.date).sort()[0]
  return first ? preview.fresh.filter((r) => r.cents > 0 && r.date >= first).sort((a, b) => b.date.localeCompare(a.date)) : []
}

/** The last day the bank file has vouched for. Goes by the bank's own date, which starts each row's key. */
export const checkedUpTo = (purchases: Purchase[]): Day | null => purchases.flatMap((p) => (p.bank ? [p.bank.slice(0, 10)] : [])).sort().at(-1) ?? null
