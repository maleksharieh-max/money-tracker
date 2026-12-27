import { expect, test } from 'vitest'
import { defaultKinds } from '../src/lib/categories'
import { viewMonth, type Plan, type Purchase } from '../src/lib/month'
import { columnsFor, sceneFor } from '../src/lib/pile'

const buy = (id: string, category: Purchase['category'], cents: number): Purchase => ({ id, category, cents, date: '2030-04-10', source: 'quick', createdAt: 0 })
const plan: Plan = { month: '2030-04', tank: 62000, save: 8000, limits: { eating: 20000 }, kinds: defaultKinds() }
const scene = (p: Plan, ...bought: Purchase[]) => { const v = viewMonth(p, bought, '2030-04-18'); const c = columnsFor(p, v); return Object.fromEntries(sceneFor(p, v, c).columns.map((x, i) => [c[i].id, x])) }

test('with a limit a column shows what is left, without one it shows what was spent', () => {
  const s = scene(plan, buy('a', 'eating', 5000), buy('b', 'shopping', 13500))
  expect(s.eating).toMatchObject({ share: 0.75, limited: true })
  expect(s.shopping).toMatchObject({ share: 0.5, limited: false }) // 135 of 270, half the money there was to spend
  expect(s.fun).toMatchObject({ share: 0, limited: false })
})
test('a very big one still fits, and the others shrink to match', () => {
  const s = scene(plan, buy('a', 'shopping', 40000), buy('b', 'fun', 20000))
  expect(s.shopping.share).toBeCloseTo(1 / 1.1)
  expect(s.fun.share).toBeCloseTo(0.5 / 1.1)
})
