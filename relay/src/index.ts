import { newSigner, seal, signFor, toBytes, toText, type Lock, type Signer } from './seal'

/*
 * Passes card purchases from an iPhone shortcut to the Money Tracker app on the same phone.
 *
 *   shortcut  -> POST /b/<box>        "Store | $12.50", or the words of a bank alert
 *   this      -> locks it with a key only the phone can open, and pings the phone
 *   the app   -> GET /b/<box>         picks it up, then tells this to delete it
 *
 * What is stored is locked before it is written, so nobody can read it here, not even the
 * owner of this account. It is deleted the moment the app has it, or after 45 days.
 */

type Env = { BOX: DurableObjectNamespace }
type Push = { endpoint: string; keys: Lock }
type Item = { id: string; at: number; sealed: string }

const KEEP = 45 * 24 * 3600 * 1000
const MOST = 300
const LONGEST = 1200
const HEADERS = { 'access-control-allow-origin': '*', 'access-control-allow-methods': 'GET, PUT, POST, DELETE', 'access-control-allow-headers': 'authorization, content-type', 'access-control-max-age': '86400', 'cache-control': 'no-store' }

const say = (body: unknown, status = 200) => Response.json(body, { status, headers: HEADERS })
const no = (status: number, message: string) => say({ error: message }, status)

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (request.method === 'OPTIONS') return new Response(null, { status: 204, headers: HEADERS })
    const { pathname, origin } = new URL(request.url)
    if (pathname === '/') return say({ relay: 'money-tracker', version: 1 })
    const [, box, action] = /^\/b\/([\w-]{32,64})(\/done)?$/.exec(pathname) ?? []
    if (!box) return no(404, 'Nothing here')
    if (Number(request.headers.get('content-length') ?? 0) > 16_000) return no(413, 'Too long')
    const headers = new Headers(request.headers)
    headers.set('x-origin', origin)
    return env.BOX.get(env.BOX.idFromName(box)).fetch(new Request(`https://box${action ?? '/'}`, { method: request.method, headers, body: request.body }))
  },
}

const hash = async (s: string) => toText(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))

/** Whatever shape the shortcut sent, one line of plain text. */
function wording(raw: string): string {
  let text = raw
  try {
    const body: unknown = JSON.parse(raw)
    if (body && typeof body === 'object') {
      const named = Object.entries(body).find(([k]) => k.trim().toLowerCase() === 'text')?.[1]
      text = typeof named === 'string' ? named : Object.values(body).filter((v) => typeof v === 'string' || typeof v === 'number').join(' | ')
    }
  } catch { /* plain text is fine too */ }
  // Bank alerts often end with card digits. Drop them here, before anything is locked away.
  return text.trim().slice(0, LONGEST).replace(/(?<![\d$.,])\d{4,}(?![\d.,]*\d)/g, '\u2022\u2022\u2022\u2022')
}

/** Only Apple's push service. This keeps the relay from being used to call anything else. */
const isApple = (endpoint: unknown): endpoint is string => {
  try { const u = new URL(String(endpoint)); return u.protocol === 'https:' && u.hostname.endsWith('.push.apple.com') } catch { return false }
}
const isLock = (l: Partial<Lock> | undefined): l is Lock => {
  try { return toBytes(l!.p256dh!).length === 65 && toBytes(l!.auth!).length === 16 } catch { return false }
}

/** One phone's mailbox. */
export class Box {
  constructor(private state: DurableObjectState) {}

  async fetch(request: Request): Promise<Response> {
    const store = this.state.storage
    const { pathname } = new URL(request.url)
    const owner = await store.get<string>('owner')

    // The shortcut can only drop things in. It can't look inside.
    if (request.method === 'POST' && pathname === '/') return owner ? this.drop(request) : no(404, 'Open Money Tracker and connect it first')

    const key = /^Bearer ([\w-]{32,})$/.exec(request.headers.get('authorization') ?? '')?.[1]
    if (!key || (owner && owner !== (await hash(key)))) return no(401, 'Wrong key')

    if (request.method === 'PUT') {
      const body = (await request.json().catch(() => null)) as { lock?: Lock; push?: Push | null } | null
      if (!isLock(body?.lock)) return no(400, 'Missing the phone\u2019s key')
      if (body.push && !(isApple(body.push.endpoint) && isLock(body.push.keys))) return no(400, 'That isn\u2019t an iPhone')
      const signer = (await store.get<Signer>('signer')) ?? (await newSigner())
      await store.put({ owner: await hash(key), lock: body.lock, signer })
      if (body.push) await store.put('push', { endpoint: body.push.endpoint, keys: { p256dh: body.push.keys.p256dh, auth: body.push.keys.auth } })
      else if (body.push === null) await store.delete('push')
      return say({ signer: signer.publicKey })
    }
    if (!owner) return no(404, 'Not connected')
    if (request.method === 'GET') {
      const items = [...(await store.list<Item>({ prefix: 'item:' })).values()]
      return say({ items, ping: (await store.get('ping')) ?? null })
    }
    if (request.method === 'POST' && pathname === '/done') {
      const { ids } = (await request.json().catch(() => ({}))) as { ids?: unknown }
      const list = Array.isArray(ids) ? ids.filter((i): i is string => typeof i === 'string').slice(0, 128) : []
      if (list.length) await store.delete(list)
      return say({ deleted: list.length })
    }
    if (request.method === 'DELETE') {
      await store.deleteAlarm()
      await store.deleteAll()
      return say({ deleted: 'everything' })
    }
    return no(405, 'Not that')
  }

  private async drop(request: Request): Promise<Response> {
    const store = this.state.storage
    const text = wording(await request.text())
    const at = Date.now()
    // Sorts by time, so the oldest is always first.
    const id = `item:${at.toString(36).padStart(9, '0')}-${toText(crypto.getRandomValues(new Uint8Array(6)))}`
    const message = JSON.stringify({ id, at, text })
    const lock = (await store.get<Lock>('lock'))!
    await store.put(id, { id, at, sealed: toText(await seal(message, lock)) } satisfies Item)
    const all = [...(await store.list({ prefix: 'item:' })).keys()]
    if (all.length > MOST) await store.delete(all.slice(0, all.length - MOST).slice(0, 128))
    if ((await store.getAlarm()) === null) await store.setAlarm(at + KEEP)

    // An empty message is someone testing the shortcut. An alert without a number can't be a purchase.
    if (!text || /[\d|]/.test(text)) await this.ping(message, request.headers.get('x-origin') ?? '')
    return say({ ok: 'Sent to Money Tracker' })
  }

  /** Wakes the phone. If this fails the purchase is still waiting for the next time the app opens. */
  private async ping(message: string, contact: string) {
    const store = this.state.storage
    const push = await store.get<Push>('push')
    if (!push) return
    let status = 0
    try {
      const reply = await fetch(push.endpoint, {
        method: 'POST',
        headers: { 'content-encoding': 'aes128gcm', 'content-type': 'application/octet-stream', ttl: '86400', urgency: 'high', authorization: await signFor(push.endpoint, (await store.get<Signer>('signer'))!, contact) },
        body: await seal(message, push.keys),
        signal: AbortSignal.timeout(6000),
      })
      status = reply.status
      await reply.body?.cancel()
    } catch { /* offline, or too slow */ }
    await store.put('ping', { status, at: Date.now() })
    if (status === 404 || status === 410) await store.delete('push')
  }

  async alarm() {
    const store = this.state.storage
    const items = await store.list<Item>({ prefix: 'item:' })
    const old = [...items.values()].filter((i) => i.at <= Date.now() - KEEP).map((i) => i.id)
    for (let i = 0; i < old.length; i += 128) await store.delete(old.slice(i, i + 128))
    const next = [...items.values()].find((i) => !old.includes(i.id))
    if (next) await store.setAlarm(next.at + KEEP)
  }
}
