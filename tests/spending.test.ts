import { expect, test } from 'vitest'
import { defaultKinds } from '../src/lib/categories'
import { viewMonth, type Plan, type Purchase } from '../src/lib/month'
import { sceneFor } from '../src/lib/pile'
import { readPlace } from '../src/lib/places'
import { sortable, spendingFor } from '../src/lib/spending'

const buy = (id: string, category: Purchase['category'], cents: number, more: Partial<Purchase> = {}): Purchase => ({ id, category, cents, date: '2030-04-10', source: 'quick', createdAt: 0, ...more })
const plan: Plan = { month: '2030-04', tank: 62000, save: 8000, limits: { eating: 20000 }, kinds: defaultKinds() }

test('the month is grouped by kind, biggest first, and adds up', () => {
  const list = [buy('a', 'eating', 5000), buy('b', 'shopping', 13500), buy('c', 'eating', 1000, { date: '2030-04-12' }), buy('d', 'transit', 3300), buy('old', 'fun', 999, { date: '2030-03-30' })]
  const [own, essential] = spendingFor(plan, list, '2030-04', 30)
  expect(own.lines.map((l) => [l.id, l.used, l.left, l.share])).toEqual([['shopping', 13500, null, 1], ['eating', 6000, 14000, 6000 / 13500]])
  expect(own.lines[1].items.map((p) => p.id)).toEqual(['c', 'a']) // newest first
  expect(own.total).toBe(viewMonth(plan, list, '2030-04-18').spent)
  expect(essential).toMatchObject({ kind: 'essential', total: 3300 })
  expect(own.lines[0].sheets).toBe(7.5) // 540 over 30 days is 18 a day
})
test('a refund bigger than what was bought never draws a backwards bar', () => {
  const [own] = spendingFor(plan, [buy('a', 'eating', -500), buy('b', 'fun', 100)], '2030-04', 30)
  expect(own.lines.map((l) => l.share)).toEqual([1, 0])
})
test('the gray part of the strip is exactly what was spent', () => {
  const list = [buy('a', 'fun', 18000)]
  const s = sceneFor(plan, viewMonth(plan, list, '2030-04-18'))
  expect(s.days - s.sheets).toBeCloseTo(10) // 180 at 18 a day
})

test.each([
  ['SQ *MAPLE GRILL 0012', 'eating'], ['LUCKY DRAGON NOODLES', 'eating'], ['ESPRESSO LAB', 'eating'], ['WENDY\u2019S #22', 'eating'], ['CORNER BOOKS', 'shopping'], ['AMZN MKTP CA*AB12', 'shopping'],
  ['RIVER PHARMACY', 'health'], ['CITY PARKING 12', 'transit'], ['CANADIAN TIRE GAS BAR 12', 'transit'], ['CANADIAN TIRE #89', 'shopping'], ['ST LAWRENCE MARKET', 'groceries'], ['METRO 211', 'groceries'], ['METROLINX', 'transit'],
  ['UPTOWN ARCADE', 'fun'], ['BOULDERING GYM', 'fitness'], ['OPENAI *CHATGPT', 'subs'], ['LOBLAWS 1029', 'groceries'], ['LONGO\u2019S', 'groceries'], ['KING BARBER', 'other'],
])('sorts %s by itself', (raw, category) => expect(readPlace(raw).category).toBe(category))
test.each(['SHELLYS PLACE', 'CRAVEN HOUSE', 'AWSOME', 'STEAMY WINDOWS'])('does not guess from part of a word: %s', (raw) => expect(readPlace(raw).category).toBeNull())

test('a place that could not be sorted before is sorted once the app knows it', () => {
  const list = [buy('a', 'other', 100, { place: 'Maple Grill', unsorted: true }), buy('b', 'other', 100, { place: 'Blue Door', unsorted: true }), buy('c', 'other', 100, { place: 'Red Window', unsorted: true }), buy('d', 'other', 100, { place: 'Maple Grill' })]
  expect(sortable(list, { 'BLUE DOOR': 'fun' }).map((p) => [p.id, p.category, p.unsorted])).toEqual([['a', 'eating', undefined], ['b', 'fun', undefined]])
})
