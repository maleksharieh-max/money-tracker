import { afterEach, expect, test, vi } from 'vitest'
import { newLock, open, toText, type Lock } from '../src/lib/envelope'

// Runs the relay's mailbox with a stand-in for Cloudflare's storage and for Apple's push service.
// e2e/live.spec.ts runs the same code in Cloudflare's real engine.

const file = '../relay/src/index'
const { Box } = (await import(/* @vite-ignore */ file)) as { Box: new (s: unknown) => { fetch(r: Request): Promise<Response>; alarm(): Promise<void> } }

function storage() {
  const m = new Map<string, unknown>()
  let alarm: number | null = null
  return {
    m,
    get: async (k: string) => m.get(k),
    put: async (k: string | object, v?: unknown) => { if (typeof k === 'string') m.set(k, v); else for (const [a, b] of Object.entries(k)) m.set(a, b) },
    delete: async (k: string | string[]) => { for (const x of [k].flat()) m.delete(x) },
    list: async ({ prefix }: { prefix: string }) => new Map([...m].filter(([k]) => k.startsWith(prefix)).sort(([a], [b]) => (a < b ? -1 : 1))),
    getAlarm: async () => alarm, setAlarm: async (t: number) => { alarm = t }, deleteAlarm: async () => { alarm = null }, deleteAll: async () => m.clear(),
  }
}
const secret = 's'.repeat(43)
const call = (path: string, method: string, body?: unknown, key: string | null = secret) =>
  new Request(`https://box${path}`, { method, headers: { 'x-origin': 'https://money-relay.example.workers.dev', ...(key ? { authorization: `Bearer ${key}` } : {}) }, ...(body === undefined ? {} : { body: typeof body === 'string' ? body : JSON.stringify(body) }) })

async function ready(withPush = true) {
  const store = storage()
  const box = new Box({ storage: store })
  const mine = await newLock()
  const phone = await newLock()
  const push = { endpoint: 'https://web.push.apple.com/QMadeUp', keys: phone.lock }
  const made = await box.fetch(call('/', 'PUT', { lock: mine.lock, ...(withPush ? { push } : {}) }))
  return { store, box, mine, phone, signer: ((await made.json()) as { signer: string }).signer }
}
const apple = (status = 201) => {
  const calls: { url: string; headers: Headers; body: Uint8Array<ArrayBuffer> }[] = []
  vi.stubGlobal('fetch', async (url: string, init: RequestInit) => { calls.push({ url, headers: new Headers(init.headers), body: init.body as Uint8Array<ArrayBuffer> }); return new Response(null, { status }) })
  return calls
}
const read = async (body: Uint8Array<ArrayBuffer>, l: { lock: Lock; key: CryptoKey }) => JSON.parse(await open(toText(body), l.lock, l.key))
afterEach(() => vi.unstubAllGlobals())

test('a purchase is locked, pinged through Apple, picked up and deleted', async () => {
  const { store, box, mine, phone, signer } = await ready()
  const sent = apple()
  expect((await box.fetch(call('/', 'POST', { text: 'Burger Place | $12.50' }, null))).status).toBe(200)

  expect(sent).toHaveLength(1)
  expect(sent[0].url).toBe('https://web.push.apple.com/QMadeUp')
  expect(sent[0].headers.get('content-encoding')).toBe('aes128gcm')
  expect(sent[0].headers.get('authorization')).toContain(`k=${signer}`)
  expect(await read(sent[0].body, phone)).toMatchObject({ text: 'Burger Place | $12.50', id: expect.stringMatching(/^item:/) })

  // Nothing readable is written down.
  expect(JSON.stringify([...store.m])).not.toMatch(/Burger|12\.50/)
  const { items } = (await (await box.fetch(call('/', 'GET'))).json()) as { items: { id: string; sealed: string }[] }
  expect(JSON.parse(await open(items[0].sealed, mine.lock, mine.key))).toMatchObject({ text: 'Burger Place | $12.50' })
  await box.fetch(call('/done', 'POST', { ids: [items[0].id] }))
  expect(await (await box.fetch(call('/', 'GET'))).json()).toMatchObject({ items: [], ping: { status: 201 } })
})

test('any shape the shortcut sends is understood', async () => {
  const { box, phone } = await ready()
  const sent = apple()
  for (const body of ['Burger Place | $12.50', { Text: 'Burger Place | $12.50' }, { store: 'Burger Place', amount: '$12.50' }]) await box.fetch(call('/', 'POST', body, null))
  expect(await Promise.all(sent.map(async (s) => (await read(s.body, phone)).text))).toEqual(Array(3).fill('Burger Place | $12.50'))
})

test('card digits are dropped before anything is stored or sent', async () => {
  const { box, phone } = await ready()
  const sent = apple()
  await box.fetch(call('/', 'POST', { text: 'You spent $1200.50 at Burger Place with card 1234' }, null))
  expect((await read(sent[0].body, phone)).text).toBe('You spent $1200.50 at Burger Place with card \u2022\u2022\u2022\u2022')
})

test('a test pings, but an alert with no numbers does not', async () => {
  const { box } = await ready()
  const sent = apple()
  await box.fetch(call('/', 'POST', { text: ' | ' }, null))
  await box.fetch(call('/', 'POST', { text: '' }, null))
  await box.fetch(call('/', 'POST', { text: 'Your statement is ready' }, null))
  expect(sent).toHaveLength(2)
})

test('strangers can\u2019t read, delete, or point it somewhere else', async () => {
  const { box, mine } = await ready()
  apple()
  for (const [path, method] of [['/', 'GET'], ['/', 'DELETE'], ['/done', 'POST'], ['/', 'PUT']]) {
    expect((await box.fetch(call(path, method, method === 'GET' ? undefined : {}, 'x'.repeat(43)))).status).toBe(401)
    expect((await box.fetch(call(path, method, method === 'GET' ? undefined : {}, null))).status).toBe(path === '/' && method === 'POST' ? 200 : 401)
  }
  for (const endpoint of ['https://evil.example/x', 'http://web.push.apple.com/x', 'https://push.apple.com.evil.example/x']) {
    expect((await box.fetch(call('/', 'PUT', { lock: mine.lock, push: { endpoint, keys: mine.lock } }))).status).toBe(400)
  }
})

test('if Apple is unreachable the purchase still waits, and a dead address is dropped', async () => {
  const { store, box } = await ready()
  vi.stubGlobal('fetch', async () => { throw new Error('offline') })
  await box.fetch(call('/', 'POST', { text: 'Burger Place | $12.50' }, null))
  expect(((await (await box.fetch(call('/', 'GET'))).json()) as { items: unknown[] }).items).toHaveLength(1)
  expect(store.m.has('push')).toBe(true)
  apple(410)
  await box.fetch(call('/', 'POST', { text: 'Burger Place | $12.50' }, null))
  expect(store.m.has('push')).toBe(false)
})

test('forgotten purchases are deleted after 45 days, and disconnecting erases everything', async () => {
  const { store, box } = await ready(false)
  const day = 24 * 3600 * 1000
  vi.useFakeTimers({ now: Date.UTC(2030, 3, 1), toFake: ['Date'] })
  await box.fetch(call('/', 'POST', { text: 'Old | $1' }, null))
  vi.setSystemTime(Date.UTC(2030, 3, 1) + 20 * day)
  await box.fetch(call('/', 'POST', { text: 'New | $2' }, null))
  vi.setSystemTime(Date.UTC(2030, 3, 1) + 45 * day)
  await box.alarm()
  expect([...store.m.keys()].filter((k) => k.startsWith('item:'))).toHaveLength(1)
  await box.fetch(call('/', 'DELETE'))
  expect(store.m.size).toBe(0)
  vi.useRealTimers()
})
