import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'

// All amounts, stores and account numbers are made up.

async function skipInstallNote(page: Page) {
  await page.getByRole('button', { name: 'Use it in Safari instead' }).click()
}

async function setUp(page: Page, { already = '' } = {}) {
  await page.goto('./')
  await skipInstallNote(page)
  await page.getByLabel('Your monthly limit').fill('620')
  await page.getByLabel('Keep for savings each month').fill('80')
  if (already) await page.getByLabel(/^Already spent in/).fill(already)
  await page.getByLabel('Eating out limit').fill('230')
  await page.getByRole('button', { name: 'Start tracking' }).click()
  await expect(page.locator('.home')).toBeVisible()
}

async function add(page: Page, amount: string, category: string) {
  await page.getByRole('button', { name: 'Add a purchase' }).click()
  for (const c of amount) await page.getByRole('button', { name: c === '.' ? 'Decimal point' : c, exact: true }).click()
  await page.getByRole('dialog', { name: 'Add a purchase' }).getByRole('button', { name: new RegExp(`^${category}`) }).click()
  await expect(page.getByRole('dialog', { name: 'Add a purchase' })).toBeHidden()
}

/** Opens a page from the menu and waits for the menu to be put away behind it. */
async function open(page: Page, row: RegExp, title: string) {
  await page.getByRole('button', { name: /^Menu/ }).click()
  await page.getByRole('dialog', { name: 'Menu' }).getByRole('button', { name: row }).click()
  const dialog = page.getByRole('dialog', { name: title })
  await expect(dialog).toBeVisible()
  await expect(page.getByRole('dialog', { name: 'Menu' })).toBeHidden()
  return dialog
}
async function shut(page: Page) {
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
}

/** What the home page tells a screen reader, which has the exact amounts. */
const says = (page: Page) => page.locator('.home .state')

/** Counts separate solid shapes along one row of the drawing, to check what is really on screen. */
const shapesAcross = (page: Page, at: number, until = 0.82) =>
  page.locator('.home canvas').evaluate((cv: HTMLCanvasElement, { at, until }) => {
    const row = cv.getContext('2d')!.getImageData(0, Math.round(cv.height * at), Math.round(cv.width * until), 1).data
    let runs = row[3] > 90 ? 1 : 0
    for (let x = 4; x < row.length; x += 4) if (row[x + 3] > 90 && row[x - 1] <= 90) runs++
    return runs
  }, { at, until })
/** How much of the drawing is solid color. Goes down as money is spent. */
const solid = (page: Page) =>
  page.locator('.home canvas').evaluate((cv: HTMLCanvasElement) => {
    const { data } = cv.getContext('2d')!.getImageData(0, 0, Math.round(cv.width * 0.82), cv.height)
    let n = 0
    for (let i = 3; i < data.length; i += 4) if (data[i] > 90) n++
    return n / (cv.width * cv.height)
  })

const bank = (...rows: [string, string, string][]) => ({
  name: 'export.csv',
  mimeType: 'text/csv',
  buffer: Buffer.from(['"Account Type","Account Number","Transaction Date","Cheque Number","Description 1","Description 2","CAD$","USD$"', ...rows.map(([d, t, a]) => `Visa,9999000011112222,${d},,"${t}",,"${a}",`)].join('\r\n')),
})

test('an iPhone is told to install first, because Safari data does not carry over', async ({ page }) => {
  await page.goto('./')
  await expect(page.getByRole('heading', { name: 'Put it on your home screen' })).toBeVisible()
})

test('setup, then even a small purchase takes a visible bite', async ({ page }) => {
  await setUp(page)
  await expect(says(page)).toContainText(/\$620 left of \$620/)
  const before = await solid(page)
  await add(page, '6.25', 'Eating out')
  await expect(page.getByText('Saved $6.25, Eating out')).toBeVisible()
  await expect(says(page)).toContainText(/\$613\.75 left/)
  await page.waitForTimeout(1500)
  expect(before - (await solid(page))).toBeGreaterThan(0.002)
})

test('essentials are added up but never touch the pile', async ({ page }) => {
  await setUp(page)
  await add(page, '87.40', 'Subs and tech')
  await add(page, '12', 'Transit')
  await expect(says(page)).toContainText(/\$620 left of \$620/)
  await page.getByRole('button', { name: 'Menu' }).click()
  await expect(page.getByRole('dialog')).toContainText('$99.40 essential')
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
  await shut(page)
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

test('an update from the first version keeps what was saved', async ({ page }) => {
  await page.goto('./manifest.webmanifest')
  await page.evaluate(async () => {
    const month = new Date().toLocaleDateString('en-CA').slice(0, 7)
    const d = 'discretionary', e = 'essential'
    const kinds = { eating: d, shopping: d, fun: d, other: d, subs: e, transit: e, groceries: e, health: e, fitness: e, fees: e }
    await new Promise<void>((done, fail) => {
      const q = indexedDB.open('money-tracker', 1)
      q.onerror = () => fail(q.error)
      q.onupgradeneeded = () => {
        q.result.createObjectStore('purchases', { keyPath: 'id' }).createIndex('date', 'date')
        q.result.createObjectStore('plans', { keyPath: 'month' })
        q.result.createObjectStore('opening', { keyPath: 'month' })
        q.result.createObjectStore('meta', { keyPath: 'key' })
      }
      q.onsuccess = () => {
        const tx = q.result.transaction(['purchases', 'plans', 'meta'], 'readwrite')
        tx.objectStore('plans').put({ month, tank: 62000, save: 8000, limits: {}, kinds })
        tx.objectStore('purchases').put({ id: 'old', cents: 1200, category: 'fun', date: `${month}-01`, source: 'quick', createdAt: 1 })
        tx.objectStore('meta').put({ key: 'startedOn', value: `${month}-01` })
        tx.oncomplete = () => { q.result.close(); done() }
      }
    })
  })
  await page.goto('./')
  await expect(says(page)).toContainText(/\$608 left of \$620/)
})

test('a purchase can be changed and deleted', async ({ page }) => {
  await setUp(page)
  await add(page, '30', 'Shopping')
  const list = await open(page, /All purchases/, 'All purchases')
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
  await shut(page)
  await expect(says(page)).toContainText(/\$617 left/)
})

test('the pile is dealt into types, then stands up as days', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2030-04-18T14:00:00-04:00'))
  await setUp(page)
  const budgets = await open(page, /Budgets/, 'Budgets')
  for (const [name, amount] of [['Shopping', '130'], ['Fun', '90'], ['Other', '90']]) await budgets.getByLabel(`${name} limit`).fill(amount)
  await budgets.getByRole('button', { name: 'Save budgets' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
  await add(page, '16.40', 'Eating out')
  await page.waitForTimeout(1200)
  expect(await shapesAcross(page, 0.6)).toBe(1) // one pile
  await page.getByRole('button', { name: 'Types', exact: true }).click()
  await page.waitForTimeout(1400)
  expect(await shapesAcross(page, 0.6, 1)).toBe(4) // one per kind of spending
  await page.getByRole('button', { name: 'Days', exact: true }).click()
  await page.waitForTimeout(1400)
  expect(await shapesAcross(page, 0.55, 1)).toBe(18) // one per day so far
  await expect(page.locator('.day-words')).toContainText('left today, $16.40 spent')
  await expect(page.locator('.day-list')).toContainText('Eating out')
  await add(page, '3.60', 'Eating out')
  await expect(page.locator('.day-words')).toContainText('$20 spent')
})

test('dragging sideways turns the pile into types', async ({ page }) => {
  await setUp(page)
  await page.mouse.move(330, 300)
  await page.mouse.down()
  await page.mouse.move(200, 300, { steps: 6 })
  await page.mouse.move(90, 300, { steps: 6 })
  await page.mouse.up()
  await expect(page.getByRole('button', { name: 'Types', exact: true })).toHaveAttribute('aria-pressed', 'true')
})

test('safe to spend goes down by what was spent today', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2030-04-21T14:00:00-04:00'))
  await setUp(page, { already: '240' }) // 300 to spend over 10 days
  const safe = page.locator('.safe strong')
  await expect(safe).toHaveText('$30.00')
  await add(page, '12.50', 'Fun')
  await expect(safe).toHaveText('$17.50')
  await add(page, '40', 'Fun')
  await expect(safe).toHaveText('$0.00')
})

test('a bank file is previewed, joined, saved once, and can be undone', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2030-04-18T14:00:00-04:00'))
  await setUp(page, { already: '300' })
  await add(page, '6.40', 'Eating out')
  await add(page, '20', 'Eating out')
  const file = bank(
    ['4/18/2030', 'STARBUCKS 0412', '-6.40'], // typed in already
    ['4/18/2030', 'PIZZA PLACE', '-23.00'], // typed in without the tip
    ['4/16/2030', 'PRESTO APPL/QW12ER', '-3.30'], ['4/16/2030', 'PRESTO APPL/QW12ER', '-3.30'], // two real trips
    ['4/15/2030', 'BLUE DOOR BOOKS', '-35.50'],
    ['4/12/2030', 'PAYMENT - THANK YOU', '410.00'],
    ['4/10/2030', 'UNIQLO CANADA', '-60.00'], ['4/11/2030', 'UNIQLO CANADA', '15.00'],
  )
  const card = await open(page, /Card purchases/, 'Card purchases')
  await card.locator('input[type=file]').setInputFiles(file)
  await expect(card.getByText('Joined with ones you already added')).toBeVisible()
  await expect(card).toContainText('1 card payment, not counted')
  await expect(card).toContainText('6 purchases$131.50') // everything the file spent, before joining
  await expect(card.getByRole('button', { name: 'Answer 1 question above first' })).toBeDisabled()
  await card.getByRole('button', { name: /Yes, use the bank/ }).click()
  await card.getByRole('button', { name: 'Add 5 purchases' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
  // 620 - 6.40 - 23 - 35.50 - 60 + 15. The rough 300 is replaced by the real purchases.
  await expect(says(page)).toContainText(/\$510\.10 left/)

  const again = await open(page, /Card purchases/, 'Card purchases')
  await again.locator('input[type=file]').setInputFiles(file)
  await expect(again.getByRole('button', { name: 'Nothing new, go back' })).toBeVisible()
  await again.getByRole('button', { name: 'Nothing new, go back' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()

  // Nothing the phone keeps may contain the account number.
  const everything = await page.evaluate(async () => {
    const d = await new Promise<IDBDatabase>((ok) => { const q = indexedDB.open('money-tracker'); q.onsuccess = () => ok(q.result) })
    const all = await Promise.all([...d.objectStoreNames].map((n) => new Promise((ok) => { const q = d.transaction(n).objectStore(n).getAll(); q.onsuccess = () => ok(q.result) })))
    d.close()
    return JSON.stringify(all) + JSON.stringify({ ...localStorage })
  })
  expect(everything).toContain('BLUE DOOR')
  expect(everything).not.toContain('9999000011112222')

  const last = await open(page, /Card purchases/, 'Card purchases')
  await last.getByRole('button', { name: 'Undo that' }).click()
  await expect(last.getByRole('button', { name: 'Undo that' })).toBeHidden()
  await shut(page)
  await expect(says(page)).toContainText(/\$293\.60 left/) // 620 - 300 - 6.40 - 20
})

test('new places are sorted once and remembered', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2030-04-18T14:00:00-04:00'))
  await setUp(page)
  const bring = async (...rows: [string, string, string][]) => {
    const card = await open(page, /Card purchases/, 'Card purchases')
    await card.locator('input[type=file]').setInputFiles(bank(...rows))
    await card.getByRole('button', { name: /^Add \d/ }).click()
    await expect(page.getByRole('dialog')).toBeHidden()
  }
  await bring(['4/9/2030', 'BLUE DOOR BOOKS', '-10.00'], ['4/10/2030', 'BLUE DOOR BOOKS', '-12.00'], ['4/11/2030', 'RIVER GYM', '-30.00'])
  await expect(page.getByRole('button', { name: 'Menu, 2 to sort' })).toBeVisible()
  await expect(says(page)).toContainText(/\$568 left/)
  const sort = await open(page, /Sort 2 places/, 'Where does this go?')
  await expect(sort).toContainText('Blue Door Books')
  await page.waitForTimeout(500)

  // Drag the first card onto Fun
  const from = (await sort.locator('.sort-card:not(.is-under)').boundingBox())!
  const to = (await sort.locator('[data-bin=fun]').boundingBox())!
  await page.mouse.move(from.x + 60, from.y + 40)
  await page.mouse.down()
  await page.mouse.move(to.x + 40, to.y + 25, { steps: 8 })
  await expect(sort.locator('[data-bin=fun]')).toHaveClass('is-over')
  await page.mouse.up()
  await expect(sort).toContainText('River Gym')
  // Tap for the second one
  await sort.getByRole('button', { name: 'Fitness' }).click()
  await page.getByRole('button', { name: 'Back to my month' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
  await expect(says(page)).toContainText(/\$598 left/) // the gym is essential
  await bring(['4/16/2030', 'RIVER GYM', '-30.00'])
  await expect(page.getByRole('button', { name: 'Menu', exact: true })).toBeVisible()
  await expect(says(page)).toContainText(/\$598 left/)
})

test('the Apple Pay list works too, and a wrong file is explained', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2030-04-18T14:00:00-04:00'))
  await setUp(page)
  const card = await open(page, /Card purchases/, 'Card purchases')
  await card.locator('input[type=file]').setInputFiles({ name: 'cat.txt', mimeType: 'text/plain', buffer: Buffer.from('hello there') })
  await expect(card.getByRole('alert')).toContainText('isn\u2019t one I can read')
  await card.locator('input[type=file]').setInputFiles({ name: 'money.txt', mimeType: 'text/plain', buffer: Buffer.from('Starbucks | $6.40 | Apr 18, 2030 at 9:05 AM\nShake Shack | $17.10 | Apr 17, 2030 at 7:40 PM\n') })
  await card.getByRole('button', { name: 'Add 2 purchases' }).click()
  await expect(says(page)).toContainText(/\$596\.50 left/)
})

test('it is dark whatever the phone is set to, and remembers a different choice', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await setUp(page)
  const ground = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor)
  expect(await ground()).toBe('rgb(15, 17, 20)')
  const budgets = await open(page, /Budgets/, 'Budgets')
  await budgets.getByRole('button', { name: 'Light', exact: true }).click()
  await page.reload()
  await expect(says(page)).toBeAttached()
  expect(await ground()).toBe('rgb(233, 235, 236)')
})

test('budgets can be changed, and a category can move to essential', async ({ page }) => {
  await setUp(page)
  await add(page, '40', 'Fun')
  const budgets = await open(page, /Budgets/, 'Budgets')
  await budgets.getByLabel('Your monthly limit').fill('700')
  await budgets.getByRole('button', { name: 'Change what counts as essential' }).click()
  await budgets.getByRole('switch', { name: 'Fun is essential' }).click()
  await budgets.getByRole('button', { name: 'Save budgets' }).click()
  await expect(says(page)).toContainText(/\$700 left of \$700/)
})

test('setup explains a mistake instead of saving it', async ({ page }) => {
  await page.goto('./')
  await skipInstallNote(page)
  await page.getByLabel('Your monthly limit').fill('60')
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
  await expect(says(page)).toContainText(/\$620 left/)
})

const PAGES: [RegExp, string][] = [[/Card purchases/, 'Card purchases'], [/All purchases/, 'All purchases'], [/Budgets/, 'Budgets']]

test('nothing on any screen talks to another website', async ({ page }) => {
  const outside: string[] = []
  page.on('request', (r) => {
    const url = new URL(r.url())
    if (url.host !== 'localhost:4173' && !['data:', 'blob:'].includes(url.protocol)) outside.push(r.url())
  })
  await setUp(page)
  await add(page, '9', 'Fun')
  for (const [row, title] of PAGES) {
    await open(page, row, title)
    await shut(page)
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

test('reduced motion skips the animation', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await setUp(page)
  const before = await solid(page)
  await add(page, '62', 'Fun')
  await expect(says(page)).toContainText(/\$558 left/)
  const now = await solid(page)
  expect(before - now).toBeGreaterThan(0.03)
  await page.waitForTimeout(400)
  expect(await solid(page)).toBe(now)
})

for (const look of ['dark', 'light'] as const) {
  test(`text is readable and buttons are labeled in ${look} mode`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: 'reduce' })
    await page.addInitScript((l) => localStorage.setItem('look', l), look)
    const check = async (where: string) => {
      const { violations } = await new AxeBuilder({ page }).exclude('.on-pile').analyze()
      expect(violations.map((v) => `${where} ${v.id}: ${v.nodes.map((n) => n.target).join(', ')}`)).toEqual([])
    }
    await setUp(page)
    await add(page, '9', 'Fun')
    await page.waitForTimeout(300)
    await check('home')
    for (const view of ['Types', 'Days']) {
      await page.getByRole('button', { name: view, exact: true }).click()
      await check(view)
    }
    await page.getByRole('button', { name: 'Add a purchase' }).click()
    await check('add')
    await shut(page)
    await page.getByRole('button', { name: 'Menu' }).click()
    await check('menu')
    await shut(page)
    for (const [row, title] of PAGES) {
      await open(page, row, title)
      await check(title)
      if (title === 'Card purchases') {
        await page.locator('input[type=file]').setInputFiles(bank([new Date().toLocaleDateString('en-US'), 'BLUE DOOR BOOKS', '-5.00']))
        await check('preview')
        await page.getByRole('button', { name: 'Add 1 purchase' }).click()
        await expect(page.getByRole('dialog')).toBeHidden()
        await open(page, /Sort 1 place/, 'Where does this go?')
        await check('sort')
      }
      await shut(page)
    }
  })
}
