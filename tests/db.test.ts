import 'fake-indexeddb/auto'
import { expect, it } from 'vitest'
import { defaultKinds } from '../src/lib/categories'
import { deletePurchase, loadAll, savePlan, savePurchase, saveSetup } from '../src/lib/db'
import type { Plan, Purchase } from '../src/lib/month'

const plan: Plan = { month: '2030-04', tank: 69000, save: 9000, limits: { eating: 23000 }, kinds: defaultKinds() }
const coffee: Purchase = { id: 'a', cents: 435, category: 'eating', date: '2030-04-09', source: 'quick', createdAt: 1 }

it('starts empty, saves everything, and gives it back', async () => {
  expect(await loadAll()).toEqual({ purchases: [], plans: [], opening: {}, startedOn: null, startsOn: null, seen: {}, learned: {}, lastImport: null, link: null, heard: null, skipped: [] })
  await saveSetup(plan, 1234, '2030-04-09')
  await savePurchase(coffee)
  expect(await loadAll()).toMatchObject({ purchases: [coffee], plans: [plan], opening: { '2030-04': 1234 }, startedOn: '2030-04-09' })
})
it('edits in place, deletes, and keeps old plans', async () => {
  await savePurchase({ ...coffee, cents: 535 })
  await savePlan({ ...plan, month: '2030-05', tank: 77000 })
  let all = await loadAll()
  expect(all.purchases).toHaveLength(1)
  expect(all.purchases[0].cents).toBe(535)
  expect(all.plans.map((p) => p.tank)).toEqual([69000, 77000])
  await deletePurchase('a')
  all = await loadAll()
  expect(all.purchases).toEqual([])
})
