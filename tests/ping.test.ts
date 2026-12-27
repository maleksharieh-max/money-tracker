import { beforeEach, expect, test, vi } from 'vitest'
import { defaultKinds } from '../src/lib/categories'
import { toDay } from '../src/lib/dates'
import type { Plan, Purchase } from '../src/lib/month'

// On some iPhones the database can't be opened while the app is closed (WebKit bug 283793).
// The ping then has to work from the note the app left behind.

const gone = () => { throw new ReferenceError('indexedDB is not defined') }
vi.mock('../src/lib/db', () => ({ getLink: gone, takeIn: gone, loadAll: gone, saveLink: gone, forgetLink: gone }))
const { leaveNote, onPing } = await import('../src/lib/live')

const kept = new Map<string, string>()
beforeEach(() => {
  kept.clear()
  vi.stubGlobal('caches', { open: async () => ({
    put: async (k: string, r: Response) => void kept.set(k, await r.text()),
    match: async (k: string) => (kept.has(k) ? new Response(kept.get(k)) : undefined),
  }) })
})
const today = toDay(new Date())
const plan: Plan = { month: today.slice(0, 7), tank: 62000, save: 8000, limits: {}, kinds: defaultKinds() }
const now = Date.now()
const before: Purchase = { id: 'a', cents: 10000, category: 'fun', date: today, source: 'quick', createdAt: now - 9e6 }

test('says what is left from the note, and keeps count until the app opens', async () => {
  await leaveNote({ plans: [plan], purchases: [before], learned: {}, opening: {}, startsOn: null })
  const one = await onPing({ id: 'item:1', at: now, text: 'Starbucks | $6.25' })
  expect(one).toMatchObject({ title: '$6.25 at Starbucks', body: expect.stringMatching(/^\$513 left/) })
  // Heard twice: same tag, so it replaces the first ping, and the amount isn't taken off again.
  const twice = await onPing({ id: 'item:2', at: now + 1000, text: 'You spent $6.25 at STARBUCKS' })
  expect(twice).toMatchObject({ tag: one.tag, body: one.body })
  expect((await onPing({ id: 'item:3', at: now + 2000, text: 'Pizza Place | $18.75' })).body).toMatch(/^\$495 left/)
})
test('with no note either, it still says what was paid', async () => {
  expect(await onPing({ id: 'item:1', at: now, text: 'Starbucks | $6.25' })).toMatchObject({ title: '$6.25 at Starbucks', body: 'Open Money Tracker to see what\u2019s left.' })
})
