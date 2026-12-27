import AxeBuilder from '@axe-core/playwright'
import { expect, request, test, type Page } from '@playwright/test'
import { add, bank, open, says, setUp, shut } from './helpers'

// The whole path, with the relay running for real in Cloudflare's engine:
// shortcut -> relay -> this app. All stores and amounts are made up.

const RELAY = 'money-relay.example.workers.dev'

// In Safari's engine the background helper's requests can't be sent to the local relay, so it stays off there.
// LOCAL_ROUTE does the same for Chromium, on computers where a proxy gets in the way.
const routed = (browser: string) => browser === 'webkit' || Boolean(process.env.LOCAL_ROUTE)
test.use({ serviceWorkers: async ({ browserName }, use) => use(routed(browserName) ? 'block' : 'allow') })

test.beforeEach(async ({ context, browserName }) => {
  if (!routed(browserName)) return // sent to the local relay by the browser's own settings
  const api = await request.newContext({ ignoreHTTPSErrors: true })
  await context.route(`https://${RELAY}/**`, async (route) => {
    const r = route.request()
    const reply = await api.fetch(r.url().replace(`https://${RELAY}`, 'https://localhost:8787'), { method: r.method(), headers: await r.allHeaders(), data: r.postDataBuffer() ?? undefined })
    await route.fulfill({ response: reply })
  })
})

async function connect(page: Page) {
  const card = await open(page, /Card purchases/, 'Card purchases')
  await card.getByRole('button', { name: 'Make it live' }).click()
  await card.getByLabel('Type the address it gives you').fill(`${RELAY}/`)
  await card.getByRole('button', { name: 'Connect', exact: true }).click()
  await expect(card.getByText('Connected', { exact: true })).toBeVisible()
  const link = (await card.locator('.the-link').first().textContent())!
  expect(link).toMatch(/^https:\/\/money-relay\.example\.workers\.dev\/b\/[\w-]{32}$/)
  return link
}

/** Does what the iPhone's shortcut does. */
async function pay(link: string, text: string) {
  const api = await request.newContext({ ignoreHTTPSErrors: true })
  const reply = await api.post(link.replace(`https://${RELAY}`, 'https://localhost:8787'), { data: { text } })
  expect(reply.ok()).toBe(true)
}
/** Checks right away instead of waiting for the next look. */
const look = (page: Page) => page.evaluate(() => document.dispatchEvent(new Event('visibilitychange')))

test('pay, and the limit goes down by itself', async ({ page }) => {
  await setUp(page)
  const link = await connect(page)
  await pay(link, ' | ')
  await expect(page.getByText('Your shortcut got through. Now pay')).toBeVisible({ timeout: 12_000 })
  await shut(page)
  await pay(link, 'STARBUCKS #4411 | $6.25')
  await look(page)
  await expect(page.getByText('$6.25 at Starbucks')).toBeVisible()
  await expect(says(page)).toContainText('$613.75 left')
  await pay(link, 'PRESTO | $3.30')
  await look(page)
  await expect(page.getByText('$3.30 at PRESTO')).toBeVisible()
  await expect(says(page)).toContainText('$613.75 left') // essential
  // It is still there after a restart, and nothing is counted twice.
  await page.reload()
  await expect(says(page)).toContainText('$613.75 left')
  await look(page)
  const card = await open(page, /Live from your iPhone/, 'Card purchases')
  await expect(card.getByText('Live', { exact: true })).toBeVisible()
  await expect(card.getByText('$3.30 at PRESTO')).toBeVisible()
})

test('before the start date a purchase proves it works without counting', async ({ page }) => {
  await setUp(page)
  const link = await connect(page)
  await shut(page)
  const start = await page.evaluate(async () => {
    const now = new Date()
    const first = new Date(now.getFullYear(), now.getMonth() + 1, 1)
    const d = await new Promise<IDBDatabase>((ok) => { const q = indexedDB.open('money-tracker'); q.onsuccess = () => ok(q.result) })
    const tx = d.transaction('meta', 'readwrite')
    tx.objectStore('meta').put({ key: 'startsOn', value: first.toLocaleDateString('en-CA') })
    await new Promise((ok) => { tx.oncomplete = ok })
    d.close()
    return first.toLocaleDateString('en-US', { month: 'long', day: 'numeric' })
  })
  await page.reload()
  await expect(page.locator('.top')).toContainText(`Starts ${start}`)
  await pay(link, 'Starbucks | $6.25')
  await look(page)
  await expect(page.locator('.toast')).toHaveText(`$6.25 at StarbucksIt works. Counting starts ${start}`)
  await expect(says(page)).toContainText('$620 left of $620')
  const card = await open(page, /Live from your iPhone/, 'Card purchases')
  await expect(card.getByText('$6.25 at Starbucks')).toBeVisible()
  await expect(card.getByText(`Nothing counts until ${start}`)).toBeVisible()
  await shut(page)
  await expect(page.getByRole('button', { name: 'Spending' })).toBeVisible()
  await page.getByRole('button', { name: 'Spending' }).click()
  await expect(page.locator('.spend-list')).toContainText(`Nothing counts until ${start}`)
})

test('purchases made while the app is closed are there when it opens', async ({ page, context }) => {
  await setUp(page)
  const link = await connect(page)
  await page.close()
  await pay(link, 'Starbucks | $6.25')
  await pay(link, 'You spent $18.90 at PIZZA PLACE with your card ending in 1234')
  await pay(link, 'Pizza Place | $18.90')
  const again = await context.newPage()
  await again.goto('./')
  await expect(says(again)).toContainText('$594.85 left') // 6.25 and one 18.90
  await expect(again.getByText('2 purchases came in')).toBeVisible()
})

test('a deleted one stays gone, skipped alerts are explained, and the card number is not kept', async ({ page }) => {
  await setUp(page)
  const link = await connect(page)
  await shut(page)
  await pay(link, 'Starbucks | $6.25')
  await look(page)
  await expect(page.locator('.toast')).toHaveText('$6.25 at StarbucksEating out')
  await page.getByRole('button', { name: 'Days' }).click()
  await page.locator('.day-list').getByRole('button', { name: /Starbucks/ }).click()
  await page.getByRole('button', { name: 'Delete', exact: true }).click()
  await page.getByRole('button', { name: 'Tap again to delete' }).click()
  await expect(says(page)).toContainText('$620 left')
  await look(page)
  await page.waitForTimeout(500)
  await expect(says(page)).toContainText('$620 left') // doesn't come back
  await pay(link, 'Your payment of $200.00 on card 9876 was received')
  await look(page)
  const card = await open(page, /Live from your iPhone/, 'Card purchases')
  await expect(card.getByRole('heading', { name: 'Not counted' })).toBeVisible()
  await expect(card.getByText('paying off the card')).toBeVisible()
  await expect(card.getByText('9876')).toHaveCount(0)
  await expect(says(page)).toContainText('$620 left')
})

test('typed in first, then heard from the card, then in the bank file: still one purchase', async ({ page }) => {
  await setUp(page)
  const link = await connect(page)
  await shut(page)
  await add(page, '18.90', 'Eating out')
  await pay(link, 'Pizza Place | $18.90')
  await look(page)
  await page.waitForTimeout(600)
  await expect(says(page)).toContainText('$601.10 left')
  const card = await open(page, /Live from your iPhone/, 'Card purchases')
  await card.locator('input[type=file]').setInputFiles(bank([new Date().toLocaleDateString('en-US', { timeZone: 'America/Toronto' }), 'PIZZA PLACE 22', '-18.90']))
  await card.getByRole('button', { name: 'Join 1 purchase' }).click()
  await expect(says(page)).toContainText('$601.10 left')
})

test('a wrong address is explained, and nothing is contacted before that', async ({ page }) => {
  const outside: string[] = []
  page.on('request', (r) => { if (r.url().includes('workers.dev')) outside.push(r.url()) })
  await setUp(page)
  const card = await open(page, /Card purchases/, 'Card purchases')
  await card.getByRole('button', { name: 'Make it live' }).click()
  await card.getByLabel('Type the address it gives you').fill('example.com')
  await card.getByRole('button', { name: 'Connect', exact: true }).click()
  await expect(card.getByRole('alert')).toContainText('ends in workers.dev')
  expect(outside).toEqual([])
})

test('disconnecting erases the relay and stops listening', async ({ page }) => {
  await setUp(page)
  const link = await connect(page)
  await page.getByRole('button', { name: /^Disconnect/ }).click()
  await expect(page.getByRole('button', { name: 'Make it live' })).toBeVisible()
  const api = await request.newContext({ ignoreHTTPSErrors: true })
  expect((await api.post(link.replace(`https://${RELAY}`, 'https://localhost:8787'), { data: { text: 'x | $1' } })).status()).toBe(404)
})

test('a ping arrives with the app closed: it is saved and says what is left', async ({ page, context, browserName }) => {
  test.skip(routed(browserName), 'only Chromium lets a test hand a ping to the helper')
  await context.grantPermissions(['notifications'], { origin: 'http://localhost:4173' })
  await setUp(page)
  await connect(page)
  await page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated')
  const own = await context.newCDPSession(page)
  const found = new Promise<string>((done) => own.on('ServiceWorker.workerRegistrationUpdated', ({ registrations }) => { const r = registrations.find((x) => x.scopeURL.includes('money-tracker')); if (r) done(r.registrationId) }))
  await own.send('ServiceWorker.enable')
  const registrationId = await found
  const ping = (id: string, text: string) => own.send('ServiceWorker.deliverPushMessage', { origin: 'http://localhost:4173', registrationId, data: JSON.stringify({ id, at: Date.now(), text }) })
  // Listens in on the helper. By tag, because a second ping with the same tag replaces the first.
  const [worker] = context.serviceWorkers()
  await worker.evaluate(() => {
    const me = self as unknown as { registration: ServiceWorkerRegistration; pings: Record<string, string[]> }
    me.pings = {}
    const real = me.registration.showNotification.bind(me.registration)
    me.registration.showNotification = (title, o) => { me.pings[o!.tag!] = [title, o!.body!]; return real(title, o) }
  })
  const shown = () => worker.evaluate(() => Object.values((self as unknown as { pings: Record<string, string[]> }).pings))

  await ping('item:one', 'Starbucks | $6.25')
  await expect(says(page), 'the purchase was saved and the open app heard about it').toContainText('$613.75 left')
  await expect.poll(shown).toHaveLength(1)
  const [[title, body]] = await shown()
  expect(title).toBe('$6.25 at Starbucks')
  expect(body).toMatch(/^\$613 left\. /)

  // Heard again from the bank's alert: same purchase, same ping, still counted once.
  await ping('item:two', 'You spent $6.25 at STARBUCKS')
  await page.waitForTimeout(800)
  expect(await shown()).toHaveLength(1)
  await expect(says(page)).toContainText('$613.75 left')
})

test('the live pages are readable and labeled', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  const check = async (where: string) => {
    const { violations } = await new AxeBuilder({ page }).exclude('.on-pile').analyze()
    expect(violations.map((v) => `${where} ${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`)).toEqual([])
  }
  for (const look of ['dark', 'light']) {
    await page.goto('./')
    await page.evaluate((l) => localStorage.setItem('look', l), look)
    if (look === 'dark') await setUp(page); else await page.reload()
    const card = await open(page, /Card purchases/, 'Card purchases')
    if (look === 'dark') {
      await card.getByRole('button', { name: 'Make it live' }).click()
      await check('address')
      await card.getByRole('button', { name: 'Close' }).click()
      await pay(await connect(page), 'Your payment of $200.00 was received')
      await expect(page.getByRole('heading', { name: 'Not counted' })).toBeVisible({ timeout: 12_000 })
    }
    await check(`live ${look}`)
  }
})
