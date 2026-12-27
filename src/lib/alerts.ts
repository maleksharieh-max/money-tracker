import type { CategoryId } from './categories'
import { daysBetween, plainDay, toDay, type Day } from './dates'
import { signedCents } from './intake'
import { describe, type MonthView, type Purchase } from './month'
import { placeKey, readPlace } from './places'

/*
 * Reads what the iPhone passes along when the card is used. Two kinds:
 *   tap    from the Wallet automation:   Store | $12.50
 *   alert  the words of a notification:  "You spent $12.50 at Store with your card."
 * Every bank words its alerts differently, so this looks for an amount and a place
 * and is careful about alerts that are not purchases at all.
 */

/** One message from the relay. */
export type Arrival = { id: string; at: number; text: string }

export type Reading =
  | { kind: 'purchase'; channel: 'tap' | 'alert'; cents: number; store: string | null }
  | { kind: 'test' }
  | { kind: 'skipped'; why: string }

const AMOUNT = /(?:(?:CA|US|C)?\$\s?\d[\d,]*(?:\.\d{2})?|\b\d[\d,]*\.\d{2}(?=\s*(?:CAD|USD|\$))|\b\d[\d\s]*,\d{2}(?=\s*\$))/gi
/** Words right before an amount that mean it isn't what was spent. */
const OTHER_AMOUNT = /\b(balance|available|limit|over|above|below|under|exceed(s|ed|ing)?|than|remaining|threshold|solde)\b[\s:]*(is|of|now|est|de)?[\s:]*$/i

const NOT_SPENDING: [RegExp, string][] = [
  [/\b(declined|not approved|refus\w+)\b/i, 'It was declined'],
  [/\b(refund\w*|remboursement|credited)\b/i, 'It\u2019s money back. The bank file will bring it in'],
  [/\bpayment\b.{0,40}\b(received|due|posted|scheduled)\b|\bthank you for your payment\b/i, 'It\u2019s about paying off the card'],
  [/\b(e-?transfer|deposit(ed)?|paycheque|payroll)\b/i, 'It\u2019s money moving, not a purchase'],
  [/\b(statement|low balance|credit limit|cash ?back|new offer|passcode|one[- ]time|verification|security code)\b/i, 'It isn\u2019t a purchase'],
]

function storeIn(text: string, amount: string): string | null {
  // "at Burger Place on Apr 9", "chez Marché", but not "at 7:05 PM"
  for (const m of text.matchAll(/\b(?:at|from|chez|merchant:?)\s+(?!\d{1,2}(?::\d\d|\s?[ap]\.?m))/gi)) {
    const rest = text.slice(m.index + m[0].length)
    const store = /^(.+?)(?=\s+(?:on|with|using|was|has|is|ending|for|avec|le)\s|\s*[;!\n(|]|[.,:]\s|[.,:]?$|\s+(?:CA|US|C)?\$)/i.exec(rest)?.[1]
    if (store && !/^(your|the|a|this)\b/i.test(store)) return store
  }
  // Wallet style: the store on one line, the amount on another.
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean)
  const row = lines.findIndex((l) => l.includes(amount))
  const other = lines[row === 0 ? 1 : 0]
  return lines.length > 1 && row >= 0 && other && !/\b(alert|purchase|transaction|bank|card|visa|mastercard|wallet)\b/i.test(other) && /[a-z]/i.test(other) ? other : null
}

export function readAlert(text: string): Reading {
  if (!text.replace(/[|\s]/g, '')) return { kind: 'test' }
  if (text.includes('|')) {
    const [store, ...rest] = text.split('|').map((s) => s.trim())
    const cents = signedCents(rest.find((r) => /\d/.test(r)) ?? '')
    if (cents) return { kind: 'purchase', channel: 'tap', cents: Math.abs(cents), store: store || null }
    return { kind: 'skipped', why: `Your iPhone didn\u2019t say how much${store ? ` at ${readPlace(store).name}` : ''}. Add it by hand` }
  }
  for (const [words, why] of NOT_SPENDING) if (words.test(text)) return { kind: 'skipped', why }
  const amounts = [...text.matchAll(AMOUNT)].filter((m) => !OTHER_AMOUNT.test(text.slice(0, m.index)))
  const cents = amounts.length ? signedCents(amounts[0][0].replace(/\s/g, '')) : null
  if (!cents) return { kind: 'skipped', why: 'It doesn\u2019t say an amount' }
  return { kind: 'purchase', channel: 'alert', cents: Math.abs(cents), store: storeIn(text, amounts[0][0]) }
}

/** Hides card and account digits before any wording is kept. */
export const maskDigits = (text: string) => text.replace(/(?<![\d$.,])\d{4,}(?![\d.,]*\d)/g, '\u2022\u2022\u2022\u2022')

export type Outcome =
  | { id: string; at: number; kind: 'purchase'; purchase: Purchase; isNew: boolean }
  | { id: string; at: number; kind: 'test' }
  /** A real purchase from before the day tracking starts. Proof that everything works, but not counted or kept. */
  | { id: string; at: number; kind: 'early'; cents: number; place: string | null; startsOn: Day }
  | { id: string; at: number; kind: 'skipped'; why: string; text: string }

const MINUTES = 60_000

/** The same purchase, if it's already here: heard the other way, typed in by hand, or already in a bank file. */
function sameAs(cents: number, store: string | null, channel: 'tap' | 'alert', at: number, have: Purchase[]): Purchase | undefined {
  const day = toDay(new Date(at))
  const other = channel === 'tap' ? 'alert' : 'tap'
  const alike = (p: Purchase) => Boolean(store && p.place) && placeKey(p.place!).split(' ')[0] === placeKey(store!).split(' ')[0]
  const found = have.filter((p) => {
    if (p.cents !== cents || p[channel]) return false
    if (p[other]) return Math.abs(p.createdAt - at) <= 30 * MINUTES
    if (p.source === 'quick') return Math.abs(daysBetween(p.date, day)) <= 1 && (!p.place || !store || alike(p))
    return Boolean(p.bank) && alike(p) && Math.abs(daysBetween(p.date, day)) <= 4
  })
  return found.sort((a, b) => Number(alike(b)) - Number(alike(a)) || Math.abs(a.createdAt - at) - Math.abs(b.createdAt - at))[0]
}

/** Turns messages into purchases to save. Two real purchases for the same amount stay two. */
export function arrive(messages: Arrival[], purchases: Purchase[], learned: Record<string, CategoryId>, startsOn: Day | null = null): Outcome[] {
  const have = new Map(purchases.map((p) => [p.id, p]))
  return [...messages].sort((a, b) => a.at - b.at).map(({ id, at, text }): Outcome => {
    const read = readAlert(text)
    if (read.kind === 'test') return { id, at, kind: 'test' }
    if (read.kind === 'skipped') return { id, at, kind: 'skipped', why: read.why, text: maskDigits(text) }
    const place = read.store ? readPlace(read.store) : null
    if (startsOn && toDay(new Date(at)) < startsOn) return { id, at, kind: 'early', cents: read.cents, place: place?.name ?? null, startsOn }
    const category = place && (learned[placeKey(place.name)] ?? place.category)
    const twin = sameAs(read.cents, place?.name ?? null, read.channel, at, [...have.values()])
    let purchase: Purchase
    if (twin) {
      purchase = { ...twin, [read.channel]: id, ...(twin.place || !place ? {} : { place: place.name }) }
      if (twin.unsorted && category) { purchase.category = category; delete purchase.unsorted }
    } else {
      purchase = {
        id, cents: read.cents, category: category ?? 'other', ...(category ? {} : { unsorted: true as const }),
        date: toDay(new Date(at)), place: place?.name ?? 'Unknown', source: 'tap', createdAt: at, [read.channel]: id,
      }
    }
    have.set(purchase.id, purchase)
    return { id, at, kind: 'purchase', purchase, isNew: !twin }
  })
}

type Format = (cents: number, o?: { alwaysCents?: boolean }) => string
/** "$12.50 at Burger Place" */
export const amountAt = (p: { cents: number; place?: string | null }, format: Format) => `${format(p.cents, { alwaysCents: true })}${p.place && p.place !== 'Unknown' ? ` at ${p.place}` : ''}`

/** What the ping says. Always the amount first, then what's left. */
export function pingWords(o: Outcome, view: MonthView | null, isDiscretionary: (c: CategoryId) => boolean, format: Format): { title: string; body: string } {
  if (o.kind === 'test') return { title: 'It works', body: 'Your shortcut reached Money Tracker. The next purchase will show up by itself.' }
  if (o.kind === 'skipped') return { title: 'Not counted', body: `${o.why}.` }
  if (o.kind === 'early') return { title: amountAt(o, format), body: `It works. This one doesn\u2019t count, because you start ${plainDay(o.startsOn)}.` }
  const { category, unsorted } = o.purchase
  const title = amountAt(o.purchase, format)
  if (!view) return { title, body: 'Open Money Tracker to see what\u2019s left.' }
  const whole = (c: number) => format(Math.floor(c / 100) * 100)
  const left = view.left > 0 ? `${whole(view.left)} left` : 'This month\u2019s limit is used up'
  if (!isDiscretionary(category)) return { title, body: `Essential, so your limit didn\u2019t move. ${left}.` }
  const { word, detail } = describe(view, 0, format)
  const how = view.left > 0 ? `${left}. ${word}, ${detail.charAt(0).toLowerCase()}${detail.slice(1)}.` : `${left}. Fresh start in ${view.daysLeft} ${view.daysLeft === 1 ? 'day' : 'days'}.`
  return { title, body: unsorted ? `${how} New place, open to sort it.` : how }
}
