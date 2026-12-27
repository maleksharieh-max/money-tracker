import type { CategoryId } from './categories'

// Turns bank text like "PRESTO APPL/QSWB12 TORONTO ON" into a name and a category.
// When several keywords match, the longest one wins, because it is the more specific one.

type Rule = [keyword: string, category: CategoryId, name: string]

const RULES: Rule[] = [
  ['UBEREATS', 'eating', 'Uber Eats'], ['UBER EATS', 'eating', 'Uber Eats'], ['UBER *EATS', 'eating', 'Uber Eats'], ['UBER* EATS', 'eating', 'Uber Eats'],
  ['SKIPTHEDISHES', 'eating', 'SkipTheDishes'], ['SKIP THE DISHES', 'eating', 'SkipTheDishes'], ['MCDONALD', 'eating', 'McDonald\u2019s'],
  ['TIM HORTONS', 'eating', 'Tim Hortons'], ['STARBUCKS', 'eating', 'Starbucks'], ['SHAKE SHACK', 'eating', 'Shake Shack'],
  ['RAISING CANES', 'eating', 'Raising Cane\u2019s'], ['CHIPOTLE', 'eating', 'Chipotle'], ['KFC', 'eating', 'KFC'], ['TACO BELL', 'eating', 'Taco Bell'],
  ['POPEYES', 'eating', 'Popeyes'], ['PIZZA', 'eating', ''], ['SUSHI', 'eating', ''], ['RAMEN', 'eating', ''], ['CAFE', 'eating', ''], ['BAKERY', 'eating', ''],
  ['CASINO DINING', 'eating', ''],
  ['T&T', 'groceries', 'T&T'], ['HMART', 'groceries', 'H Mart'], ['H MART', 'groceries', 'H Mart'], ['SOBEYS', 'groceries', 'Sobeys'], ['LOBLAW', 'groceries', 'Loblaws'],
  ['LONGO', 'groceries', 'Longo\u2019s'], ['COSTCO', 'groceries', 'Costco'], ['NO FRILLS', 'groceries', 'No Frills'],
  ['PRESTO', 'transit', 'PRESTO'], ['UBERTRIP', 'transit', 'Uber'], ['UBER *TRIP', 'transit', 'Uber'], ['UBER* TRIP', 'transit', 'Uber'], ['UBER TRIP', 'transit', 'Uber'],
  ['UBERBUSINE', 'transit', 'Uber'], ['ESSO', 'transit', 'Esso'], ['PETRO-CANADA', 'transit', 'Petro-Canada'],
  ['ANTHROPIC', 'subs', 'Claude'], ['CLAUDE', 'subs', 'Claude'], ['APPLE.COM/BILL', 'subs', 'Apple'], ['BELL MEDIA', 'subs', 'Bell Media'],
  ['CHESS.COM', 'subs', 'Chess.com'], ['FISH.AUDIO', 'subs', 'Fish Audio'],
  ['BAMBULAB', 'shopping', 'Bambu Lab'], ['UNIQLO', 'shopping', 'Uniqlo'], ['JD SPORTS', 'shopping', 'JD Sports'], ['HM CA', 'shopping', 'H&M'],
  ['DOLLARAMA', 'shopping', 'Dollarama'], ['STAPLES', 'shopping', 'Staples'], ['CANADIAN TIRE', 'shopping', 'Canadian Tire'],
  ['CINEPLEX', 'fun', 'Cineplex'], ['FAMOUS PLAYER', 'fun', 'Famous Players'], ['TOPGOLF', 'fun', 'Topgolf'], ['BILLIARD', 'fun', ''],
  ['SHOPPERS', 'health', 'Shoppers'], ['SDM', 'health', 'Shoppers'], ['CVS', 'health', 'CVS'],
  ['GOODLIFE', 'fitness', 'GoodLife'],
]

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
/** Short words like KFC have to stand alone, so ESSO is never found inside ESPRESSO. */
const matchers = RULES.map(([keyword, category, name]) => ({
  keyword, category, name,
  test: new RegExp(`(^|[^A-Z0-9])${escape(keyword)}${keyword.length <= 4 ? '($|[^A-Z0-9])' : ''}`),
})).sort((a, b) => b.keyword.length - a.keyword.length)

const PREFIXES = /^(SQ|TST|SP|PAYPAL|PP|IC|LS|CKO|ZTL)\s*\*+\s*/
const PROVINCES = /\s+(ON|QC|BC|AB|MB|SK|NS|NB|NL|PE|YT|NT|NU)(\s+CA(N(ADA)?)?)?$/

/** Tidies a name no rule knows: drops payment prefixes, store numbers and one off codes. */
function tidy(raw: string): string {
  let s = raw.toUpperCase().replace(/\s+/g, ' ').trim().replace(PREFIXES, '').replace(PROVINCES, '')
  s = s.replace(/[/*#].*$/, (tail) => (/\d/.test(tail) ? '' : tail)) // "/QSW12", "#4411", "*A1B2"
  s = s.split(' ').filter((w, i) => i === 0 || !/\d{3,}/.test(w)).join(' ').replace(/[\s\-.,*#/]+$/, '').trim()
  const words = (s || raw.trim()).split(' ')
  return words.map((w) => (/^[A-Z]{1,2}$|&/.test(w) ? w : w.charAt(0) + w.slice(1).toLowerCase())).join(' ')
}

export type Place = { name: string; category: CategoryId | null }

export function readPlace(raw: string): Place {
  const text = raw.toUpperCase().replace(/\s+/g, ' ').trim()
  const hit = matchers.find((m) => m.test.test(text))
  return { name: hit?.name || tidy(raw) || 'Unknown', category: hit?.category ?? null }
}

/** One spelling per place, used to remember how it was sorted. */
export const placeKey = (name: string) => name.toUpperCase().replace(/[^A-Z0-9&]+/g, ' ').trim()
