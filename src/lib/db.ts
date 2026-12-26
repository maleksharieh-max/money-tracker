import { openDB, type DBSchema, type IDBPDatabase } from 'idb'
import type { Day, Month } from './dates'
import type { Plan, Purchase } from './month'

// Everything lives in IndexedDB, a small database inside the browser on this phone.
// Nothing in this app sends it anywhere.

interface Schema extends DBSchema {
  purchases: { key: string; value: Purchase; indexes: { date: string } }
  plans: { key: Month; value: Plan }
  /** Money already spent in a month before the app was set up. */
  opening: { key: Month; value: { month: Month; cents: number } }
  meta: { key: string; value: { key: string; value: string } }
}

let handle: Promise<IDBPDatabase<Schema>> | null = null

function db() {
  handle ??= openDB<Schema>('money-tracker', 1, {
    upgrade(d) {
      d.createObjectStore('purchases', { keyPath: 'id' }).createIndex('date', 'date')
      d.createObjectStore('plans', { keyPath: 'month' })
      d.createObjectStore('opening', { keyPath: 'month' })
      d.createObjectStore('meta', { keyPath: 'key' })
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
}

export const loadAll = (): Promise<Everything> =>
  withDb(async (d) => {
    const tx = d.transaction(['purchases', 'plans', 'opening', 'meta'])
    const [purchases, plans, opening, started] = await Promise.all([
      tx.objectStore('purchases').getAll(),
      tx.objectStore('plans').getAll(),
      tx.objectStore('opening').getAll(),
      tx.objectStore('meta').get('startedOn'),
    ])
    return {
      purchases,
      plans,
      opening: Object.fromEntries(opening.map((o) => [o.month, o.cents])),
      startedOn: started?.value ?? null,
    }
  })

// Each save waits for the database to say it is finished, so "Saved" on screen is true.

export const savePurchase = (p: Purchase) => withDb(async (d) => void (await d.put('purchases', p)))
export const deletePurchase = (id: string) => withDb((d) => d.delete('purchases', id))
export const savePlan = (p: Plan) => withDb(async (d) => void (await d.put('plans', p)))

export const saveSetup = (plan: Plan, alreadySpent: number, today: Day) =>
  withDb(async (d) => {
    const tx = d.transaction(['plans', 'opening', 'meta'], 'readwrite')
    void tx.objectStore('plans').put(plan)
    void tx.objectStore('opening').put({ month: plan.month, cents: alreadySpent })
    void tx.objectStore('meta').put({ key: 'startedOn', value: today })
    await tx.done
  })

/** Asks the phone not to clear our data when it runs low on space. It may say no. */
export async function askToKeepData(): Promise<boolean> {
  try {
    return (await navigator.storage?.persist?.()) ?? false
  } catch {
    return false
  }
}
