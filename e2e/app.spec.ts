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
  await page.getByRole('button', { name: 'Add a purchase' }).last().click() // the one on whichever screen is on top
  for (const c of amount) await page.getByRole('button', { name: c === '.' ? 'Decimal point' : c, exact: true }).click()
  await page.getByRole('dialog', { name: 'Add a purchase' }).getByRole('button', { name: new RegExp(`^${category}`) }).click()
  await expect(page.getByRole('dialog', { name: 'Add a purchase' })).toBeHidden()
}

const block = (page: Page) => page.locator('.home .t-main')
/** What the block tells a screen reader, which has the exact amounts. */
const says = (page: Page) => page.locator('.home .t-main .sr-only')
/** Where the top of the block is drawn, in pixels from the top of the screen. */
const blockTop = (page: Page) => page.locator('.home .block-fill').evaluate((e) => e.getBoundingClientRect().top)
/** Adds up how much of one color a strip of the big canvas holds, to check what is really drawn. */
const filledColumns = (page: Page, at: number, solid = 200) =>
  page.locator('.bs canvas').evaluate((cv: HTMLCanvasElement, { at, solid }) => {
    const row = cv.getContext('2d')!.getImageData(0, Math.round(cv.height * at), cv.width, 1).data
    let runs = 0
    for (let x = 4; x < row.length; x += 4) if (row[x + 3] > solid && row[x - 1] <= solid) runs++
    return runs + (row[3] > solid ? 1 : 0)
  }, { at, solid })

test('an iPhone is told to install first, because Safari data does not carry over', async ({ page }) => {
  await page.goto('./')
  await expect(page.getByRole('heading', { name: 'Put it on your home screen' })).toBeVisible()
})

test('setup, then a purchase makes the block visibly shrink', async ({ page }) => {
  await setUp(page)
  await expect(says(page)).toContainText(/\$620 left of \$620/)
  const before = await blockTop(page)
  await add(page, '43.25', 'Eating out')
  await expect(page.getByText('Saved $43.25, Eating out')).toBeVisible()
  await expect(says(page)).toContainText(/\$576\.75 left/)
  await page.waitForTimeout(1200)
  expect((await blockTop(page)) - before).toBeGreaterThan(8)
})

test('essentials are added up but never touch the block', async ({ page }) => {
  await setUp(page)
  await add(page, '87.40', 'Subs and tech')
  await add(page, '12', 'Transit')
  await expect(says(page)).toContainText(/\$620 left of \$620/)
  await expect(page.locator('.t-essentials .value')).toHaveText('$99')
})

test('undo puts it back', async ({ page }) => {
  await setUp(page)
  await add(page, '19.99', 'Fun')
  await page.getByRole('button', { name: 'Undo' }).click()
  await expect(says(page)).toContainText(/\$620 left/)
  await page.reload()
  await expect(says(page)).toContainText(/\$620 left/)
})

test('a fast double tap saves once', async ({ page }) => {
  await setUp(page)
  await page.getByRole('button', { name: 'Add a purchase' }).click()
  await page.getByRole('button', { name: '7', exact: true }).click()
  await page.getByRole('dialog').getByRole('button', { name: /^Shopping/ }).dblclick()
  await expect(says(page)).toContainText(/\$613 left/)
  await page.reload()
  await expect(says(page)).toContainText(/\$613 left/)
})

test('a category with no amount saves nothing', async ({ page }) => {
  await setUp(page)
  await page.getByRole('button', { name: 'Add a purchase' }).click()
  await page.getByRole('dialog').getByRole('button', { name: /^Fun/ }).click()
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.getByRole('button', { name: 'Close' }).click()
  await expect(says(page)).toContainText(/\$620 left/)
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
  await expect(says(again)).toContainText(/\$519\.70 left of \$620/)
})

test('a purchase can be changed and deleted', async ({ page }) => {
  await setUp(page)
  await add(page, '30', 'Shopping')
  await page.getByRole('button', { name: 'Purchases' }).click()
  const list = page.getByRole('dialog', { name: 'Purchases' })
  const edit = page.getByRole('dialog', { name: 'Edit purchase' })
  await list.getByRole('button', { name: /Shopping/ }).click()
  await edit.getByRole('button', { name: 'Delete last digit' }).click()
  await edit.getByLabel('Place').fill('Corner shop')
  await edit.getByRole('button', { name: 'Save changes' }).click()
  await expect(edit).toBeHidden()
  await list.getByRole('button', { name: /Corner shop/ }).click()
  await edit.getByRole('button', { name: 'Delete', exact: true }).click()
  await expect(edit).toBeHidden()
  await expect(list.getByText('Nothing here yet')).toBeVisible()
  await list.getByRole('button', { name: 'Undo' }).click()
  await expect(list.getByRole('button', { name: /Corner shop/ })).toBeVisible()
  await list.getByRole('button', { name: 'Close' }).click()
  await expect(list).toBeHidden()
  await expect(says(page)).toContainText(/\$617 left/)
})

test('the block opens, splits into types, then into days, and goes back', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2030-04-18T14:00:00-04:00'))
  await setUp(page)
  await page.getByRole('button', { name: 'Budgets' }).click()
  for (const [name, amount] of [['Shopping', '130'], ['Fun', '90'], ['Other', '90']]) await page.getByLabel(`${name} limit`).fill(amount)
  await page.getByRole('button', { name: 'Save budgets' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
  await add(page, '16.40', 'Eating out')

  await block(page).click()
  const screen = page.getByRole('dialog', { name: 'Your money this month' })
  await page.waitForTimeout(900)
  expect(await filledColumns(page, 0.7)).toBe(1) // one solid block
  await screen.getByRole('button', { name: 'Types', exact: true }).click()
  await page.waitForTimeout(1300)
  expect(await filledColumns(page, 0.7)).toBe(4) // one per kind of spending
  await screen.getByRole('button', { name: 'Days', exact: true }).click()
  await page.waitForTimeout(1300)
  expect(await filledColumns(page, 0.58, 90)).toBe(18) // one per day so far
  await expect(screen.locator('.bs-day')).toContainText('left today, $16.40 spent')
  await expect(screen.locator('.bs-list')).toContainText('Eating out')

  // Adding from here moves the blocks and keeps this screen open.
  await add(page, '3.60', 'Eating out')
  await expect(screen.locator('.bs-day')).toContainText('$20 spent')
  await screen.getByRole('button', { name: 'Undo' }).click()
  await expect(screen.locator('.bs-day')).toContainText('$16.40 spent')

  await screen.getByRole('button', { name: 'Close' }).click()
  await expect(screen).toBeHidden()
  await expect(block(page)).toBeVisible()
})

test('dragging sideways turns the block into types', async ({ page }) => {
  await setUp(page)
  await block(page).click()
  await page.waitForTimeout(900)
  const y = 300
  await page.mouse.move(330, y)
  await page.mouse.down()
  await page.mouse.move(200, y, { steps: 6 })
  await page.mouse.move(90, y, { steps: 6 })
  await page.mouse.up()
  await expect(page.getByRole('button', { name: 'Types', exact: true })).toHaveAttribute('aria-pressed', 'true')
})

test('safe to spend goes down by what was spent today', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2030-04-21T14:00:00-04:00'))
  await setUp(page, { already: '240' }) // 300 to spend over 10 days
  const safe = page.locator('.t-safe .value')
  await expect(safe).toHaveText('$30.00')
  await add(page, '12.50', 'Fun')
  await expect(safe).toHaveText('$17.50')
  await add(page, '40', 'Fun')
  await expect(safe).toHaveText('$0.00')
})

test('it is dark whatever the phone is set to, and remembers a different choice', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await setUp(page)
  const ground = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor)
  expect(await ground()).toBe('rgb(15, 17, 20)')
  await page.getByRole('button', { name: 'Budgets' }).click()
  await page.getByRole('button', { name: 'Light', exact: true }).click()
  await page.reload()
  await expect(block(page)).toBeVisible()
  expect(await ground()).toBe('rgb(223, 226, 229)')
})

test('budgets can be changed, and a category can move to essential', async ({ page }) => {
  await setUp(page)
  await add(page, '40', 'Fun')
  await page.getByRole('button', { name: 'Budgets' }).click()
  await page.getByLabel('Discretionary money each month').fill('700')
  await page.getByRole('button', { name: 'Change what counts as essential' }).click()
  await page.getByRole('switch', { name: 'Fun is essential' }).click()
  await page.getByRole('button', { name: 'Save budgets' }).click()
  await expect(says(page)).toContainText(/\$700 left of \$700/)
  await expect(page.locator('.t-essentials .value')).toHaveText('$40')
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
  await expect(says(page)).toContainText(/\$565 left/)
  await page.clock.runFor(4 * 60 * 1000)
  await expect(page.locator('.home .block-when')).toContainText('May')
  await expect(says(page)).toContainText(/\$620 left/)
})

test('nothing on any screen talks to another website', async ({ page }) => {
  const outside: string[] = []
  page.on('request', (r) => {
    const url = new URL(r.url())
    if (url.host !== 'localhost:4173' && !['data:', 'blob:'].includes(url.protocol)) outside.push(r.url())
  })
  await setUp(page)
  await add(page, '9', 'Fun')
  for (const tile of ['.t-main', '.t-safe', '.t-days', '.t-types', '.t-essentials', '.t-savings', '[aria-label=Purchases]', '[aria-label=Budgets]']) {
    await page.locator(`.home ${tile}`).click()
    await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
    await expect(page.getByRole('dialog')).toBeHidden()
  }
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
  await expect(says(again)).toContainText(/\$600 left/)
  expect(await again.evaluate(() => [...document.fonts].some((f) => f.family.includes('Archivo') && f.status === 'loaded'))).toBe(true)
})

test('reduced motion skips the splash', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await setUp(page)
  const before = await blockTop(page)
  await add(page, '62', 'Fun')
  await expect(says(page)).toContainText(/\$558 left/)
  const now = await blockTop(page)
  expect(now - before).toBeGreaterThan(8)
  await page.waitForTimeout(400)
  expect(await blockTop(page)).toBe(now)
})

for (const look of ['dark', 'light'] as const) {
  test(`text is readable and buttons are labeled in ${look} mode`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.addInitScript((l) => localStorage.setItem('look', l), look)
    const check = async (where: string) => {
      // The big number is drawn twice, light and dark, and only one of the two shows. Checkers can't see that.
      const { violations } = await new AxeBuilder({ page }).exclude('.on-fill').analyze()
      expect(violations.map((v) => `${where} ${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`)).toEqual([])
    }
    await setUp(page)
    await add(page, '9', 'Fun')
    await page.waitForTimeout(300)
    await check('home')
    for (const tile of ['.t-main', '.t-safe', '.t-days', '.t-types', '.t-essentials', '.t-savings', '[aria-label=Purchases]', '[aria-label=Budgets]', '.dock-add']) {
      await page.locator(`.home ${tile}`).click()
      await check(tile)
      await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
      await expect(page.getByRole('dialog')).toBeHidden()
    }
  })
}
