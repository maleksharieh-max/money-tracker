import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import { amountAt, arrive, type Arrival, type Outcome } from './alerts'
import type { CategoryId } from './categories'
import type { Day, Month } from './dates'
import type { Lock } from './envelope'
import type { Batch, Changes } from './intake'
import { money } from './money'
import type { Plan, Purchase } from './month'

// Everything lives in IndexedDB, a small database inside the browser on this phone.
// Nothing in this app sends it anywhere.

/** The connection to this phone's own relay, if one was set up. */
export type Link = {
  relay: string
  box: string
  /** Lets this app, and only this app, empty the box. */
  secret: string
  lock: Lock
  /** Opens what the relay locked. The browser won't let anything copy it out. */
  key: CryptoKey
  /** The relay's public signature, which the phone asks for before allowing pings. */
  signer: string
  pings: boolean
  endpoint?: string
}
/** The last thing heard from the shortcut, for the card page. */
export type Heard = { at: number; what: Outcome['kind']; words?: string }
export type Skipped = { id: string; at: number; why: string; text: string }
type Live = { link: Link; heard: Heard; taken: string[]; skipped: Skipped[] }

interface Schema extends DBSchema {
  purchases: { key: string; value: Purchase; indexes: { date: string } }
  plans: { key: Month; value: Plan }
  /** Money already spent in a month before the app was set up. */
  opening: { key: Month; value: { month: Month; cents: number } }
  meta: { key: string; value: { key: string; value: string } }
  /** How many copies of each imported row have been brought in. */
  seen: { key: string; value: { key: string; count: number } }
  /** Places sorted by hand. Never leaves the phone. */
  learned: { key: string; value: { place: string; category: CategoryId } }
  /** The last import, kept so it can be undone. */
  batches: { key: string; value: Batch }
  /** Live purchases: the link, what was last heard, and which messages were already taken in. */
  live: { key: keyof Live; value: Live[keyof Live] }
}

let handle: Promise<IDBPDatabase<Schema>> | null = null

function db() {
  handle ??= openDB<Schema>('money-tracker', 3, {
    upgrade(d, from) {
      if (from < 1) {
        d.createObjectStore('purchases', { keyPath: 'id' }).createIndex('date', 'date')
        d.createObjectStore('plans', { keyPath: 'month' })
        d.createObjectStore('opening', { keyPath: 'month' })
        d.createObjectStore('meta', { keyPath: 'key' })
      }
      if (from < 2) {
        d.createObjectStore('seen', { keyPath: 'key' })
        d.createObjectStore('learned', { keyPath: 'place' })
        d.createObjectStore('batches', { keyPath: 'id' })
      }
      if (from < 3) d.createObjectStore('live')
    },
    // Another copy of the app is updating. Step aside so it can.
    blocking() {
      void handle?.then((d) => d.close())
      handle = null
    },
    // iPhones sometimes close the database while the app is in the background. Reopen next time.
    terminated() {
      handle = null
    },
  }).catch((e) => {
    handle = null
    throw e
  })
  return handle
}

/** Runs the work, and if the phone closed the database in the background, reopens it and tries once more. */
async function withDb<T>(work: (d: IDBPDatabase<Schema>) => Promise<T>): Promise<T> {
  try {
    return await work(await db())
  } catch (e) {
    if (!(e instanceof DOMException) || e.name !== 'InvalidStateError') throw e
    handle = null
    return work(await db())
  }
}

export type Everything = {
  purchases: Purchase[]
  plans: Plan[]
  opening: Record<Month, number>
  startedOn: Day | null
  /** Nothing counts before this day. */
  startsOn: Day | null
  seen: Record<string, number>
  learned: Record<string, CategoryId>
  lastImport: Batch | null
  link: Link | null
  heard: Heard | null
  skipped: Skipped[]
}

export const loadAll = (): Promise<Everything> =>
  withDb(async (d) => {
    const tx = d.transaction(['purchases', 'plans', 'opening', 'meta', 'seen', 'learned', 'batches', 'live'])
    const live = tx.objectStore('live')
    const [purchases, plans, opening, started, starts, seen, learned, batches, link, heard, skipped] = await Promise.all([
      tx.objectStore('purchases').getAll(),
      tx.objectStore('plans').getAll(),
      tx.objectStore('opening').getAll(),
      tx.objectStore('meta').get('startedOn'),
      tx.objectStore('meta').get('startsOn'),
      tx.objectStore('seen').getAll(),
      tx.objectStore('learned').getAll(),
      tx.objectStore('batches').getAll(),
      live.get('link') as Promise<Link | undefined>,
      live.get('heard') as Promise<Heard | undefined>,
      live.get('skipped') as Promise<Skipped[] | undefined>,
    ])
    return {
      purchases,
      plans,
      opening: Object.fromEntries(opening.map((o) => [o.month, o.cents])),
      startedOn: started?.value ?? null,
      startsOn: starts?.value ?? null,
      seen: Object.fromEntries(seen.map((s) => [s.key, s.count])),
      learned: Object.fromEntries(learned.map((l) => [l.place, l.category])),
      lastImport: batches[0] ?? null,
      link: link ?? null,
      heard: heard ?? null,
      skipped: skipped ?? [],
    }
  })

// Each save waits for the database to say it is finished, so "Saved" on screen is true.

export const savePurchase = (p: Purchase) => withDb(async (d) => void (await d.put('purchases', p)))
export const deletePurchase = (id: string) => withDb((d) => d.delete('purchases', id))
export const savePlan = (p: Plan) => withDb(async (d) => void (await d.put('plans', p)))

export const saveSetup = (plan: Plan, alreadySpent: number, today: Day, startsOn: Day | null = null) =>
  withDb(async (d) => {
    const tx = d.transaction(['plans', 'opening', 'meta'], 'readwrite')
    void tx.objectStore('plans').put(plan)
    void tx.objectStore('opening').put({ month: plan.month, cents: alreadySpent })
    void tx.objectStore('meta').put({ key: 'startedOn', value: startsOn ?? today })
    if (startsOn) void tx.objectStore('meta').put({ key: 'startsOn', value: startsOn })
    await tx.done
  })

/** Waits until a day before counting anything, or starts right now when there is none. */
export const saveStart = (startsOn: Day | null, today: Day) =>
  withDb(async (d) => {
    const tx = d.transaction('meta', 'readwrite')
    void tx.store.put({ key: 'startedOn', value: startsOn ?? today })
    if (startsOn) void tx.store.put({ key: 'startsOn', value: startsOn })
    else void tx.store.delete('startsOn')
    await tx.done
  })

/** Saves a whole import at once. If any part fails, none of it is kept. */
export const saveImport = (c: Changes) =>
  withDb(async (d) => {
    const tx = d.transaction(['purchases', 'seen', 'opening', 'batches'], 'readwrite')
    for (const p of c.put) void tx.objectStore('purchases').put(p)
    for (const [key, count] of Object.entries(c.seen)) void tx.objectStore('seen').put({ key, count })
    for (const [month, cents] of Object.entries(c.opening)) void tx.objectStore('opening').put({ month, cents })
    void tx.objectStore('batches').clear()
    void tx.objectStore('batches').put(c.batch)
    await tx.done
  })

export const undoImport = (b: Batch) =>
  withDb(async (d) => {
    const tx = d.transaction(['purchases', 'seen', 'opening', 'batches'], 'readwrite')
    for (const id of b.added) void tx.objectStore('purchases').delete(id)
    for (const p of b.before) void tx.objectStore('purchases').put(p)
    for (const [key, count] of Object.entries(b.seenBefore)) {
      if (count) void tx.objectStore('seen').put({ key, count })
      else void tx.objectStore('seen').delete(key)
    }
    for (const [month, cents] of Object.entries(b.openingBefore)) void tx.objectStore('opening').put({ month, cents })
    void tx.objectStore('batches').delete(b.id)
    await tx.done
  })

/** Sorts every purchase from one place and remembers the choice for next time. */
export const saveSorted = (place: string, category: CategoryId, purchases: Purchase[]) =>
  withDb(async (d) => {
    const tx = d.transaction(['purchases', 'learned'], 'readwrite')
    for (const p of purchases) void tx.objectStore('purchases').put(p)
    void tx.objectStore('learned').put({ place, category })
    await tx.done
  })

export const getLink = () => withDb(async (d) => ((await d.get('live', 'link')) as Link | undefined) ?? null)
export const saveLink = (link: Link) => withDb(async (d) => void (await d.put('live', link, 'link')))
/** Forgets the relay. Purchases that already came in stay. */
export const forgetLink = () =>
  withDb(async (d) => {
    const tx = d.transaction('live', 'readwrite')
    for (const k of ['link', 'heard', 'skipped'] as const) void tx.store.delete(k)
    await tx.done
  })
export const clearSkipped = () => withDb(async (d) => void (await d.delete('live', 'skipped')))

/**
 * Saves what came from the relay. The app and its background helper can both be handed the same
 * message, so what was already taken in is checked inside the same save.
 */
export const takeIn = (messages: Arrival[]): Promise<Outcome[]> =>
  withDb(async (d) => {
    const tx = d.transaction(['purchases', 'learned', 'live', 'meta'], 'readwrite')
    const live = tx.objectStore('live')
    const [purchases, learned, taken = [], skipped = [], starts] = await Promise.all([
      tx.objectStore('purchases').getAll(),
      tx.objectStore('learned').getAll(),
      live.get('taken') as Promise<string[] | undefined>,
      live.get('skipped') as Promise<Skipped[] | undefined>,
      tx.objectStore('meta').get('startsOn'),
    ])
    const known = new Set(taken)
    const out = arrive(messages.filter((m) => !known.has(m.id)), purchases, Object.fromEntries(learned.map((l) => [l.place, l.category])), starts?.value ?? null)
    if (out.length) {
      for (const o of out) if (o.kind === 'purchase') void tx.objectStore('purchases').put(o.purchase)
      void live.put([...taken, ...out.map((o) => o.id)].slice(-1000), 'taken')
      const missed = out.filter((o) => o.kind === 'skipped').map(({ id, at, why, text }) => ({ id, at, why, text }))
      if (missed.length) void live.put([...skipped, ...missed].slice(-5), 'skipped')
      const last = out.at(-1)!
      const words = last.kind === 'purchase' ? amountAt(last.purchase, money) : last.kind === 'early' ? amountAt(last, money) : undefined
      void live.put({ at: last.at, what: last.kind, ...(words && { words }) }, 'heard')
    }
    await tx.done
    return out
  })

/** Asks the phone not to clear our data when it runs low on space. It may say no. */
export async function askToKeepData(): Promise<boolean> {
  try {
    return (await (navigator.storage as { persist?: () => Promise<boolean> } | undefined)?.persist?.()) ?? false
  } catch {
    return false
  }
}
