import { signedCents } from './money'
import { readPlace } from './places'

/*
 * Reads what the iPhone wrote down when the card was used. Two kinds:
 *   tap    from the Wallet automation:   Store | $12.50
 *   alert  the words of a notification:  "You spent $12.50 at Store with your card."
 * Every bank words its alerts differently, so this looks for an amount and a place
 * and is careful about alerts that are not purchases at all.
 */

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
  // Wallet style, one thing per line: the card, the store, then the amount. So the store is the line right before it.
  const lines = text.split('\n').map((l) => l.trim()).filter(Boolean)
  const row = lines.findIndex((l) => l.includes(amount))
  const other = lines[row === 0 ? 1 : row - 1]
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
