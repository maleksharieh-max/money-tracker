import { arrive, pingWords, type Arrival, type Outcome } from './alerts'
import type { CategoryId } from './categories'
import { toDay, type Day } from './dates'
import { forgetLink, getLink, loadAll, saveLink, takeIn, type Link } from './db'
import { newLock, open, randomText, toBytes } from './envelope'
import { money } from './money'
import { planFor, viewMonth, type Plan, type Purchase } from './month'

// Talks to the relay, a tiny program on the user's own Cloudflare account.
// It is the only place this app ever connects to, and only after it has been set up.
// The app never sends a purchase anywhere. It only picks up and asks for the copy to be deleted.

const at = (link: Pick<Link, 'relay' | 'box'>, path = '') => `${link.relay}/b/${link.box}${path}`

async function ask(url: string, secret?: string, method = 'GET', body?: unknown): Promise<Response> {
  return fetch(url, {
    method,
    headers: { ...(secret ? { authorization: `Bearer ${secret}` } : {}), ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    cache: 'no-store', credentials: 'omit', referrerPolicy: 'no-referrer', signal: AbortSignal.timeout(10_000),
  })
}

/** What gets pasted into the shortcut. */
export const dropLink = (link: Link) => at(link)

/** "money-relay.name.workers.dev/" becomes a full address. Null if it isn't one the app is allowed to reach. */
export function readAddress(text: string): string | null {
  const host = /^(?:https:\/\/)?((?:[a-z0-9-]+\.)+workers\.dev)(?:\/.*)?$/i.exec(text.trim())?.[1]
  return host ? `https://${host.toLowerCase()}` : null
}

export type Connected = 'ok' | 'address' | 'reach' | 'other' | 'save'

export async function connect(address: string): Promise<Connected> {
  const relay = readAddress(address)
  if (!relay) return 'address'
  let signer: string
  const { lock, key } = await newLock()
  const link = { relay, box: randomText(24), secret: randomText(32), lock, key }
  try {
    const hello = await ask(`${relay}/`)
    const who = (await hello.json().catch(() => null)) as { relay?: string } | null
    if (who?.relay !== 'money-tracker') return 'other'
    const made = await ask(at(link), link.secret, 'PUT', { lock })
    if (!made.ok) return 'other'
    signer = ((await made.json()) as { signer: string }).signer
  } catch {
    return 'reach'
  }
  try {
    await saveLink({ ...link, signer, pings: false })
    return 'ok'
  } catch {
    return 'save'
  }
}

export type Pings = 'on' | 'blocked' | 'unsupported' | 'failed'

export const canPing = () => 'Notification' in globalThis && 'PushManager' in globalThis && 'serviceWorker' in navigator

async function subscribe(link: Link): Promise<Pings> {
  if (!(await navigator.serviceWorker.getRegistration())) return 'failed' // or the next line would wait forever
  const worker = await navigator.serviceWorker.ready
  const key = toBytes(link.signer)
  let sub = await worker.pushManager.getSubscription()
  const theirs = sub?.options.applicationServerKey
  // Left over from an older relay, so this one couldn't use it.
  if (sub && theirs && new Uint8Array(theirs).some((b, i) => b !== key[i])) { await sub.unsubscribe(); sub = null }
  sub ??= await worker.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key })
  const { endpoint, keys } = sub.toJSON()
  if (link.pings && link.endpoint === endpoint) return 'on'
  const told = await ask(at(link), link.secret, 'PUT', { lock: link.lock, push: { endpoint, keys } })
  if (!told.ok) return 'failed'
  await saveLink({ ...link, pings: true, endpoint })
  return 'on'
}

/** Has to be called straight from a tap, or iPhones refuse to ask. */
export async function turnOnPings(link: Link): Promise<Pings> {
  if (!canPing()) return 'unsupported'
  try {
    if ((await (Notification as unknown as { requestPermission: () => Promise<NotificationPermission> }).requestPermission()) !== 'granted') return 'blocked'
    return await subscribe(link)
  } catch {
    return 'failed'
  }
}

/** iPhones sometimes hand out a new push address. Checks each time the app opens, and tells the relay. */
export async function keepPings(link: Link): Promise<void> {
  if (!link.pings || !canPing() || Notification.permission !== 'granted') return
  await subscribe(link).catch(() => 'failed')
}

export async function disconnect(link: Link): Promise<void> {
  // Forget it here first. The relay deletes its side too, but that part can fail when offline.
  await forgetLink()
  await ask(at(link), link.secret, 'DELETE').catch(() => null)
  await navigator.serviceWorker?.getRegistration().then((w) => w?.pushManager?.getSubscription()).then((s) => s?.unsubscribe()).catch(() => null)
}

const taken = (link: Link, ids: string[]) => ask(at(link, '/done'), link.secret, 'POST', { ids }).catch(() => null)

/** Picks up whatever is waiting. Saves first and only then lets the relay delete its copy. */
export async function collect(): Promise<Outcome[]> {
  const link = await getLink()
  if (!link) return []
  const reply = await ask(at(link), link.secret)
  if (!reply.ok) throw new Error(`relay ${reply.status}`)
  const { items } = (await reply.json()) as { items: { id: string; sealed: string }[] }
  if (!items.length) return []
  const messages: Arrival[] = []
  for (const i of items) {
    // One that can't be opened never will be, so let it be deleted instead of blocking the rest.
    try { messages.push(JSON.parse(await open(i.sealed, link.lock, link.key)) as Arrival) } catch { /* skip it */ }
  }
  const out = await takeIn(messages)
  await taken(link, items.map((i) => i.id))
  return out
}

/*
 * The ping. When a purchase arrives while the app is closed, a small helper wakes up, saves it and
 * writes the notification. On some iPhones the database can't be reached at that moment (WebKit bug
 * 283793), so the app also leaves a note of the month where the helper can find it. The purchase then
 * waits at the relay until the app is opened.
 */

type Note = { plans: Plan[]; purchases: Purchase[]; learned: Record<string, CategoryId>; opening: Record<string, number>; startsOn: Day | null }
const NOTE = '/money-tracker/month-note'

export async function leaveNote(n: Note): Promise<void> {
  if (!('caches' in globalThis)) return
  const month = toDay(new Date()).slice(0, 7)
  const { plans, learned, opening, startsOn } = n
  const note: Note = { plans, learned, opening, startsOn, purchases: n.purchases.filter((p) => p.date.startsWith(month)) }
  await (await caches.open('month-note')).put(NOTE, new Response(JSON.stringify(note))).catch(() => null)
}
export const dropNote = () => ('caches' in globalThis ? caches.delete('month-note') : Promise.resolve(false))

/** `saved` is false when only the note could be used, so the relay has to keep its copy for the app. */
export type PingNote = { title: string; body: string; tag: string; outcome: Outcome | null; saved: boolean }

/** Lets the relay delete its copy, once the purchase is saved and the ping is on screen. */
export async function tidy(message: Arrival): Promise<void> {
  const link = await getLink()
  if (link) await taken(link, [message.id])
}

function words(o: Outcome, plans: Plan[], purchases: Purchase[], opening: Record<string, number>, saved: boolean): PingNote {
  const today = toDay(new Date())
  const plan = planFor(plans, today.slice(0, 7))
  const view = plan ? viewMonth(plan, purchases, today, opening[today.slice(0, 7)]) : null
  // The same purchase heard twice replaces its first ping instead of adding another.
  return { ...pingWords(o, view, (c) => plan?.kinds[c] !== 'essential', money), tag: o.kind === 'purchase' ? o.purchase.id : o.kind, outcome: saved ? o : null, saved }
}

export async function onPing(message: Arrival): Promise<PingNote> {
  try {
    const [o] = await takeIn([message])
    const all = await loadAll()
    await leaveNote(all)
    if (o) return words(o, all.plans, all.purchases, all.opening, true)
    // The app was open and got there first. Say the same thing it would have said.
    const mine = all.purchases.find((p) => p.tap === message.id || p.alert === message.id)
    if (mine) return { ...words({ id: message.id, at: message.at, kind: 'purchase', purchase: mine, isNew: true }, all.plans, all.purchases, all.opening, true), outcome: null }
  } catch { /* the database isn't available right now */ }
  try {
    const note = (await (await (await caches.open('month-note')).match(NOTE))!.json()) as Note
    const [o] = arrive([message], note.purchases, note.learned, note.startsOn)
    const purchases = o.kind === 'purchase' ? [...note.purchases.filter((p) => p.id !== o.purchase.id), o.purchase] : note.purchases
    await leaveNote({ ...note, purchases })
    return words(o, note.plans, purchases, note.opening, false)
  } catch {
    const [o] = arrive([message], [], {})
    return { ...pingWords(o, null, () => true, money), tag: message.id, outcome: null, saved: false }
  }
}
