import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

// All amounts are made up.

async function skipInstallNote(page: Page) {
  await page.getByRole('button', { name: 'Use it in Safari instead' }).click()
}

async function setUp(page: Page, { already = '' } = {}) {
  await page.goto('./')
  await skipInstallNote(page)
  await page.getByLabel('Discretionary money each month').fill('620')
  await page.getByLabel('Keep for savings each month').fill('80')
  if (already) await page.getByLabel(/^Already spent in/).fill(already)
  await page.getByLabel('Eating out limit').fill('230')
  await page.getByRole('button', { name: 'Start tracking' }).click()
  await expect(page.locator('.home')).toBeVisible()
}

async function add(page: Page, amount: string, category: string) {
  await page.getByRole('button', { name: 'Add a purchase' }).click()
  for (const c of amount) await page.getByRole('button', { name: c === '.' ? 'Decimal point' : c, exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: new RegExp(`^${category}`) }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
}

const tank = (page: Page) => page.locator('.home .tank')
/** Reads where the water surface is drawn, in pixels from the top. */
const waterTop = (page: Page) => page.locator('.w-edge').evaluate((e) => (e as SVGPathElement).getBBox().y)

test('an iPhone is told to install first, because Safari data does not carry over', async ({ page }) => {
  await page.goto('./')
  await expect(page.getByRole('heading', { name: 'Put it on your home screen' })).toBeVisible()
})

test('setup, then a purchase makes the water visibly drop', async ({ page }) => {
  await setUp(page)
  await expect(tank(page)).toHaveAttribute('aria-label', /\$620 left of \$620/)
  const before = await waterTop(page)
  await add(page, '43.25', 'Eating out')
  await expect(page.getByText('Saved $43.25, Eating out')).toBeVisible()
  await expect(tank(page)).toHaveAttribute('aria-label', /\$576\.75 left/)
  await page.waitForTimeout(2200)
  expect((await waterTop(page)) - before).toBeGreaterThan(15)
})

test('essentials are added up but never drain the tank', async ({ page }) => {
  await setUp(page)
  await add(page, '87.40', 'Subs and tech')
  await add(page, '12', 'Transit')
  await expect(tank(page)).toHaveAttribute('aria-label', /\$620 left of \$620/)
  await expect(page.locator('.ess')).toContainText('$99')
})

test('undo puts it back', async ({ page }) => {
  await setUp(page)
  await add(page, '19.99', 'Fun')
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(tank(page)).toHaveAttribute('aria-label', /\$620 left/)
  await page.reload()
  await expect(tank(page)).toHaveAttribute('aria-label', /\$620 left/)
})

test('a fast double tap saves once', async ({ page }) => {
  await setUp(page)
  await page.getByRole('button', { name: 'Add a purchase' }).click()
  await page.getByRole('button', { name: '7', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: /^Shopping/ }).dblclick()
  await expect(tank(page)).toHaveAttribute('aria-label', /\$613 left/)
  await page.reload()
  await expect(tank(page)).toHaveAttribute('aria-label', /\$613 left/)
})

test('a category with no amount saves nothing', async ({ page }) => {
  await setUp(page)
  await page.getByRole('button', { name: 'Add a purchase' }).click()
  await page.getByRole('dialog').getByRole('button', { name: /^Fun/ }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.getByRole('button', { name: 'Close' }).click()
  await expect(tank(page)).toHaveAttribute('aria-label', /\$620 left/)
})

test('if the phone refuses to save, it says so and keeps what was typed', async ({ page }) => {
  await setUp(page)
  await page.evaluate(() => {
    IDBObjectStore.prototype.put = () => { throw new DOMException('full', 'QuotaExceededError') }
  })
  await page.getByRole('button', { name: 'Add a purchase' }).click()
  await page.getByRole('button', { name: '8', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: /^Fun/ }).click()
  await expect(page.getByRole('dialog').getByRole('alert')).toContainText('didn\u2019t save')
  await expect(page.locator('.amount')).toContainText('8')
})

test('everything is still there after the app is closed and opened', async ({ page, context }) => {
  await setUp(page, { already: '85' })
  await add(page, '15.30', 'Eating out')
  await page.close()
  const again = await context.newPage()
  await again.goto('./')
  await expect(tank(again)).toHaveAttribute('aria-label', /\$519\.70 left of \$620/)
})

test('a purchase can be changed and deleted', async ({ page }) => {
  await setUp(page)
  await add(page, '30', 'Shopping')
  await page.getByRole('button', { name: 'Purchases' }).click()
  await page.getByRole('button', { name: /Shopping/ }).click()
  await page.getByRole('button', { name: 'Delete last digit' }).click()
  await page.getByLabel('Place').fill('Corner shop')
  await page.getByRole('button', { name: 'Save changes' }).click()
  await expect(tank(page)).toHaveAttribute('aria-label', /\$617 left/)
  await page.getByRole('button', { name: 'Purchases' }).click()
  await page.getByRole('button', { name: /Corner shop/ }).click()
  await page.getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(tank(page)).toHaveAttribute('aria-label', /\$620 left/)
})

test('budgets can be changed, and a category can move to essential', async ({ page }) => {
  await setUp(page)
  await add(page, '40', 'Fun')
  await page.getByRole('button', { name: 'Budgets' }).click()
  await page.getByRole('button', { name: 'Change budgets' }).click()
  await page.getByLabel('Discretionary money each month').fill('700')
  await page.getByRole('button', { name: 'Change what counts as essential' }).click()
  await page.getByRole('switch', { name: 'Fun is essential' }).click()
  await page.getByRole('button', { name: 'Save budgets' }).click()
  await expect(tank(page)).toHaveAttribute('aria-label', /\$700 left of \$700/)
  await expect(page.locator('.ess')).toContainText('$40')
})

test('setup explains a mistake instead of saving it', async ({ page }) => {
  await page.goto('./')
  await skipInstallNote(page)
  await page.getByLabel('Discretionary money each month').fill('60')
  await page.getByLabel('Keep for savings each month').fill('90')
  await page.getByRole('button', { name: 'Start tracking' }).click()
  await expect(page.getByRole('alert')).toContainText('Savings has to be smaller')
})

test('a new month starts full by itself, even if the app was left open', async ({ page }) => {
  await page.clock.install({ time: new Date('2030-04-30T23:58:00-04:00') })
  await setUp(page)
  await add(page, '55', 'Fun')
  await expect(tank(page)).toHaveAttribute('aria-label', /\$565 left/)
  await page.clock.runFor(4 * 60 * 1000)
  await expect(page.locator('.month')).toContainText('May')
  await expect(tank(page)).toHaveAttribute('aria-label', /\$620 left/)
})

test('nothing on any screen talks to another website', async ({ page }) => {
  const outside: string[] = []
  page.on('request', (r) => {
    const url = new URL(r.url())
    if (url.host !== 'localhost:4173' && !['data:', 'blob:'].includes(url.protocol)) outside.push(r.url())
  })
  await setUp(page)
  await add(page, '9', 'Fun')
  await page.getByRole('button', { name: 'Budgets' }).click()
  await page.getByRole('button', { name: 'Close' }).click()
  await page.getByRole('button', { name: 'Purchases' }).click()
  expect(outside).toEqual([])
  // Even if the code tried, the browser refuses.
  const blocked = await page.evaluate(() => fetch('https://example.com').then(() => 'sent', () => 'blocked'))
  expect(blocked).toBe('blocked')
})

test('opens and saves with no internet', async ({ page, context, browserName }) => {
  test.skip(browserName !== 'chromium', 'only Chromium can fake airplane mode for an installed page here')
  await setUp(page)
  await page.evaluate(() => navigator.serviceWorker.ready)
  await page.waitForFunction(() => navigator.serviceWorker.controller !== null)
  await context.setOffline(true)
  await page.reload()
  await add(page, '20', 'Eating out')
  await page.close()
  const again = await context.newPage()
  await again.goto('./')
  await expect(tank(again)).toHaveAttribute('aria-label', /\$600 left/)
  expect(await again.evaluate(() => document.fonts.check('600 20px "Barlow Condensed"'))).toBe(true)
})

test('reduced motion skips the splash', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await setUp(page)
  const before = await waterTop(page)
  await add(page, '62', 'Fun')
  await expect(tank(page)).toHaveAttribute('aria-label', /\$558 left/)
  const now = await waterTop(page)
  expect(now - before).toBeGreaterThan(20)
  await page.waitForTimeout(400)
  expect(await waterTop(page)).toBe(now)
})

for (const colorScheme of ['light', 'dark'] as const) {
  test(`text is readable and buttons are labeled in ${colorScheme} mode`, async ({ page }) => {
    await page.emulateMedia({ colorScheme, reducedMotion: 'reduce' })
    const check = async () => {
      const { violations } = await new AxeBuilder({ page }).analyze()
      expect(violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`)).toEqual([])
    }
    await setUp(page)
    await add(page, '9', 'Fun')
    await page.waitForTimeout(300)
    await check()
    for (const name of ['Add a purchase', 'Budgets', 'Purchases']) {
      await page.getByRole('button', { name, exact: true }).click()
      await check()
      await page.getByRole('button', { name: 'Close' }).click()
      await expect(page.getByRole('dialog')).toBeHidden()
    }
  })
}
