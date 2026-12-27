import AxeBuilder from '@axe-core/playwright'
import { expect, test, type Page } from '@playwright/test'
import { add, bank, list, open, pick, says, setUp, shut, skipInstallNote } from './helpers'

// All amounts, stores and account numbers are made up.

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

test('an iPhone is told to install first, because Safari data does not carry over', async ({ page }) => {
  await page.goto('./')
  await expect(page.getByRole('heading', { name: 'Turn this into an app' })).toBeVisible()
  await skipInstallNote(page)
  await expect(page.getByRole('heading', { name: 'Set up your month' })).toBeVisible()
})

test('setup, then even a small purchase takes a visible bite', async ({ page }) => {
  await setUp(page)
  await expect(says(page)).toContainText(/\$620 left of \$620/)
  const before = await solid(page)
  await add(page, '6.25', 'Eating out')
  await expect(page.locator('.toast')).toHaveText('$6.25Eating out')
  await expect(page.getByText('Undo')).toHaveCount(0)
  await expect(says(page)).toContainText(/\$613\.75 left/)
  await page.waitForTimeout(1500)
  expect(before - (await solid(page))).toBeGreaterThan(0.002)
})

test('essentials are added up but never touch the pile', async ({ page }) => {
  await setUp(page)
  await add(page, '87.40', 'Subs and tech')
  await add(page, '12', 'Transit')
  await expect(says(page)).toContainText(/\$620 left of \$620/)
  await page.getByRole('button', { name: 'More' }).click()
  await expect(page.getByRole('dialog')).toContainText('$99.40 essential')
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

for (const version of [1, 3]) test(`an update from version ${version} keeps what was saved`, async ({ page }) => {
  await page.goto('./manifest.webmanifest')
  await page.evaluate(async (version) => {
    const month = new Date().toLocaleDateString('en-CA').slice(0, 7)
    const d = 'discretionary', e = 'essential'
    const kinds = { eating: d, shopping: d, fun: d, other: d, subs: e, transit: e, groceries: e, health: e, fitness: e, fees: e }
    await new Promise<void>((done, fail) => {
      const q = indexedDB.open('money-tracker', version)
      q.onerror = () => fail(q.error)
      q.onupgradeneeded = () => {
        q.result.createObjectStore('purchases', { keyPath: 'id' }).createIndex('date', 'date')
        q.result.createObjectStore('plans', { keyPath: 'month' })
        q.result.createObjectStore('opening', { keyPath: 'month' })
        q.result.createObjectStore('meta', { keyPath: 'key' })
        if (version < 3) return
        q.result.createObjectStore('seen', { keyPath: 'key' })
        q.result.createObjectStore('learned', { keyPath: 'place' })
        q.result.createObjectStore('batches', { keyPath: 'id' })
        q.result.createObjectStore('live')
      }
      q.onsuccess = () => {
        const tx = q.result.transaction(['purchases', 'plans', 'meta'], 'readwrite')
        tx.objectStore('plans').put({ month, tank: 62000, save: 8000, limits: {}, kinds })
        tx.objectStore('purchases').put({ id: 'old', cents: 1200, category: 'fun', date: `${month}-01`, source: 'quick', createdAt: 1 })
        tx.objectStore('meta').put({ key: 'startedOn', value: `${month}-01` })
        tx.oncomplete = () => { q.result.close(); done() }
      }
    })
  }, version)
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
  await edit.getByRole('button', { name: 'Tap again to delete' }).click()
  await expect(edit).toBeHidden()
  await expect(list.getByText('Nothing here yet')).toBeVisible()
  await shut(page)
  await expect(says(page)).toContainText(/\$620 left/)
})

test('the pile tips over into spending, then stands up as days', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2030-04-18T14:00:00-04:00'))
  await setUp(page)
  await add(page, '16.40', 'Eating out')
  await add(page, '30', 'Shopping')
  await add(page, '12', 'Transit')
  await page.waitForTimeout(1200)
  await expect(page.locator('.words:not(.on-pile) .amount-block')).toContainText('$47 spent')
  expect(await shapesAcross(page, 0.6)).toBe(1) // one pile
  await page.getByRole('button', { name: 'Spending' }).click()
  await page.waitForTimeout(1400)
  const list = page.locator('.spend-list')
  await expect(page.locator('.spend-words')).toContainText('$47spent in April')
  await expect(list).toContainText('From your limit$46.40')
  await expect(list).toContainText('Essentials, no limit$12.00')
  await expect(list.locator('.line-name')).toHaveText(['Shopping1 purchase', 'Eating out1 purchase, $213 left', 'Transit1 purchase'])
  await page.getByRole('button', { name: 'Days' }).click()
  await page.waitForTimeout(1400)
  expect(await shapesAcross(page, 0.55, 1)).toBe(18) // one per day so far
  await expect(page.locator('.day-words')).toContainText('left today, $46.40 spent')
  await expect(page.locator('.day-list')).toContainText('Eating out')
  await add(page, '3.60', 'Eating out')
  await expect(page.locator('.day-words')).toContainText('$50 spent')
})

test('moving a purchase teaches the app where that place goes', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2030-04-18T14:00:00-04:00'))
  await setUp(page)
  const bring = async (...rows: [string, string, string][]) => {
    const card = await open(page, /Card purchases/, 'Card purchases')
    await pick(card).setInputFiles(bank(...rows))
    await card.getByRole('button', { name: /^Add \d/ }).click()
    await expect(page.getByRole('dialog')).toBeHidden()
  }
  await bring(['4/9/2030', 'MAPLE GRILL', '-20.00'], ['4/10/2030', 'BLUE DOOR STUDIO', '-10.00'], ['4/11/2030', 'BLUE DOOR STUDIO', '-15.00'])
  await page.getByRole('button', { name: 'Spending' }).click()
  const list = page.locator('.spend-list')
  await expect(list.locator('.line-name')).toHaveText(['Other2 purchases', 'Eating out1 purchase, $210 left']) // the grill sorted itself
  await expect(list.getByRole('button', { name: /1 new place/ })).toBeVisible()
  await list.getByRole('button', { name: /^Other/ }).click()
  await list.getByRole('button', { name: /Blue Door Studio.*10\.00/ }).click()
  const edit = page.getByRole('dialog', { name: 'Edit purchase' })
  await edit.getByRole('button', { name: /^Fun/ }).click()
  await edit.getByRole('button', { name: 'Save changes' }).click()
  await expect(page.locator('.toast')).toHaveText('Blue Door Studio goes to Fun from now on')
  await expect(list.locator('.line-name')).toHaveText(['Fun2 purchases', 'Eating out1 purchase, $210 left'])
  await expect(list.getByRole('button', { name: /new place/ })).toHaveCount(0)
  await bring(['4/12/2030', 'BLUE DOOR STUDIO', '-5.00'])
  await expect(list.locator('.line-name').first()).toHaveText('Fun3 purchases')
})

test('it can be set up early and wait for the 1st', async ({ page }) => {
  await page.clock.install({ time: new Date('2030-04-27T14:00:00-04:00') })
  await setUp(page)
  await add(page, '55', 'Fun')
  await page.getByRole('button', { name: 'More' }).click()
  await page.getByRole('button', { name: /Start on May 1/ }).click()
  await expect(page.locator('.top')).toContainText('Starts May 1')
  await expect(page.locator('.top')).toContainText('4 days to go')
  await expect(says(page)).toContainText('$620 left of $620')
  // Nothing to type in yet, so + goes to the list, where a purchase proves it works without counting.
  await page.getByRole('button', { name: 'Add a purchase' }).click()
  const card = page.getByRole('dialog', { name: 'Card purchases' })
  await pick(card).setInputFiles(list('Starbucks | $6.25 | Apr 27, 2030 at 1:05 PM'))
  await expect(page.locator('.toast')).toHaveText('$6.25 at StarbucksIt works. Counting starts May 1')
  await expect(page.getByRole('dialog')).toHaveCount(0)
  await expect(says(page)).toContainText('$620 left of $620')
  await page.reload()
  await expect(page.locator('.top')).toContainText('Starts May 1')
  // The day comes, with the app left open.
  await page.clock.setSystemTime(new Date('2030-05-01T00:00:30-04:00'))
  await page.clock.runFor(31_000)
  await expect(page.locator('.top')).toContainText('On track')
  await add(page, '6.25', 'Fun')
  await expect(says(page)).toContainText('$613.75 left of $620')
})

test('the start can be picked while setting up, and undone', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2030-04-27T14:00:00-04:00'))
  await page.goto('./')
  await skipInstallNote(page)
  await page.getByLabel('Your monthly limit').fill('620')
  await page.getByRole('button', { name: 'May 1', exact: true }).click()
  await expect(page.getByLabel(/^Already spent/)).toHaveCount(0)
  await page.getByRole('button', { name: 'Start on May 1' }).click()
  await expect(page.locator('.top')).toContainText('Starts May 1')
  await page.getByRole('button', { name: 'More' }).click()
  await page.getByRole('button', { name: /Start now instead/ }).click()
  await expect(page.locator('.top')).toContainText('On track')
  await add(page, '20', 'Fun')
  await expect(says(page)).toContainText('$600 left of $620')
})

test('dragging sideways turns the page', async ({ page }) => {
  await setUp(page)
  await page.mouse.move(330, 300)
  await page.mouse.down()
  await page.mouse.move(200, 300, { steps: 6 })
  await page.mouse.move(90, 300, { steps: 6 })
  await page.mouse.up()
  await expect(page.getByRole('button', { name: 'Spending' })).toHaveAttribute('aria-pressed', 'true')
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
    ['4/15/2030', 'BLUE DOOR STUDIO', '-35.50'],
    ['4/12/2030', 'PAYMENT - THANK YOU', '410.00'],
    ['4/10/2030', 'UNIQLO CANADA', '-60.00'], ['4/11/2030', 'UNIQLO CANADA', '15.00'],
  )
  const card = await open(page, /Card purchases/, 'Card purchases')
  await pick(card).setInputFiles(file)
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
  await pick(again).setInputFiles(file)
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
    await pick(card).setInputFiles(bank(...rows))
    await card.getByRole('button', { name: /^Add \d/ }).click()
    await expect(page.getByRole('dialog')).toBeHidden()
  }
  await bring(['4/9/2030', 'BLUE DOOR STUDIO', '-10.00'], ['4/10/2030', 'BLUE DOOR STUDIO', '-12.00'], ['4/11/2030', 'RIVER HOUSE', '-30.00'])
  await expect(says(page)).toContainText(/\$568 left/)
  await page.getByRole('button', { name: 'Spending' }).click()
  await page.getByRole('button', { name: /2 new places/ }).click()
  const sort = page.getByRole('dialog', { name: 'Where does this go?' })
  await expect(sort).toContainText('Blue Door Studio')
  await page.waitForTimeout(500)

  // Drag the first card onto Fun
  const from = (await sort.locator('.sort-card:not(.is-under)').boundingBox())!
  const to = (await sort.locator('[data-bin=fun]').boundingBox())!
  await page.mouse.move(from.x + 60, from.y + 40)
  await page.mouse.down()
  await page.mouse.move(to.x + 40, to.y + 25, { steps: 8 })
  await expect(sort.locator('[data-bin=fun]')).toHaveClass('is-over')
  await page.mouse.up()
  await expect(sort).toContainText('River House')
  // Tap for the second one
  await sort.getByRole('button', { name: 'Fitness' }).click()
  await page.getByRole('button', { name: 'Back to my month' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
  await expect(says(page)).toContainText(/\$598 left/) // the gym is essential
  await bring(['4/16/2030', 'RIVER HOUSE', '-30.00'])
  await expect(page.getByRole('button', { name: /new place/ })).toHaveCount(0)
  await expect(says(page)).toContainText(/\$598 left/)
})

test('a wrong file is explained, and a simple list is saved right away', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2030-04-18T14:00:00-04:00'))
  await setUp(page)
  const card = await open(page, /Card purchases/, 'Card purchases')
  await pick(card).setInputFiles({ name: 'cat.txt', mimeType: 'text/plain', buffer: Buffer.from('hello there') })
  await expect(card.getByRole('alert')).toContainText('isn\u2019t one I can read')
  await pick(card).setInputFiles(list(' |  | Apr 18, 2030 at 9:00 AM'))
  await expect(page.locator('.toast')).toHaveText('Your shortcut worksNow pay for something with a tap')
  await expect(page.getByRole('dialog')).toBeHidden()
  await open(page, /Card purchases/, 'Card purchases')
  await pick(card).setInputFiles(list('Starbucks | $6.40 | Apr 18, 2030 at 9:05 AM', 'Shake Shack | $17.10 | Apr 17, 2030 at 7:40 PM'))
  await expect(page.locator('.toast')).toHaveText('Added 2 purchases')
  await expect(says(page)).toContainText(/\$596\.50 left/)
})

test('the list loads from the + button, and only what is new is added', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2030-04-18T14:00:00-04:00'))
  await setUp(page)
  const load = async (...lines: string[]) => {
    await page.getByRole('button', { name: 'Add a purchase' }).click()
    await page.getByRole('dialog', { name: 'Add a purchase' }).locator('input[type=file]').setInputFiles(list(...lines))
  }
  const one = 'Starbucks | $6.25 | Apr 18, 2030 at 9:05 AM'
  await load(one)
  await expect(page.locator('.toast')).toHaveText('$6.25 at StarbucksEating out')
  await expect(says(page)).toContainText('$613.75 left')
  await load(one)
  await expect(page.locator('.toast')).toHaveText('Nothing new on the list')
  // A bank alert over two lines, for a purchase that was also tapped, and a tap with no amount.
  await load(one, 'Pizza Place | $18.90 | Apr 18, 2030 at 1:00 PM', 'Card purchase', 'You spent $18.90 at PIZZA PLACE 22 with card 9876 | Apr 18, 2030 at 1:01 PM', 'Burger Place |  | Apr 18, 2030 at 1:30 PM')
  const card = page.getByRole('dialog', { name: 'Card purchases' })
  await expect(card.getByText('didn\u2019t say how much at Burger Place')).toBeVisible()
  await expect(page.getByRole('dialog', { name: 'Add a purchase' })).toHaveCount(0)
  await card.getByRole('button', { name: 'Add 1 purchase' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
  await expect(says(page)).toContainText('$594.85 left')
})

test('the bank file shows what Apple Pay missed, and counts nothing twice', async ({ page }) => {
  await page.clock.setFixedTime(new Date('2030-04-18T14:00:00-04:00'))
  await setUp(page)
  const card = await open(page, /Load what your iPhone wrote down/, 'Card purchases')
  await pick(card).setInputFiles(list('Starbucks | $6.25 | Apr 15, 2030 at 9:05 AM', 'Pizza Place | $18.90 | Apr 16, 2030 at 7:40 PM'))
  await expect(page.getByRole('dialog')).toBeHidden()
  await open(page, /Not checked against your bank yet/, 'Card purchases')
  await pick(card).setInputFiles(bank(['4/15/2030', 'STARBUCKS 4411', '-6.25'], ['4/16/2030', 'TINYSHOP.COM', '-22.10'], ['4/17/2030', 'PIZZA PLACE 22', '-18.90']))
  await expect(card.locator('.lines').first()).toContainText('Missed by Apple Pay1')
  await expect(card.locator('.lines').first()).toContainText('Joined with ones you already added2')
  await expect(card.getByRole('heading', { name: 'What Apple Pay missed' })).toBeVisible()
  await expect(card.locator('.lines').nth(1)).toContainText('Tinyshop')
  await card.getByRole('button', { name: 'Add 1 purchase' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
  await expect(says(page)).toContainText('$572.75 left') // 6.25 + 18.90 + 22.10
  await open(page, /Checked against your bank/, 'Card purchases')
  await expect(card.getByText('Checked up to April 17.')).toBeVisible()
})

test('older months stay out unless they are asked for', async ({ page }) => {
  await page.clock.install({ time: new Date('2030-04-27T14:00:00-04:00') })
  await page.goto('./')
  await skipInstallNote(page)
  await page.getByLabel('Your monthly limit').fill('620')
  await page.getByRole('button', { name: 'May 1', exact: true }).click()
  await page.getByRole('button', { name: 'Start on May 1' }).click()
  await expect(page.locator('.top')).toContainText('Starts May 1') // saved
  await page.clock.setSystemTime(new Date('2030-05-03T12:00:00-04:00'))
  await page.reload()
  const card = await open(page, /Card purchases/, 'Card purchases')
  await pick(card).setInputFiles(bank(['4/29/2030', 'STARBUCKS 4411', '-6.25'], ['5/2/2030', 'TINYSHOP.COM', '-22.10']))
  await expect(card.locator('.lines').first()).toContainText('From before May 1, left out1')
  await card.getByRole('button', { name: /older ones too/ }).click()
  await expect(card.getByRole('button', { name: 'Add 2 purchases' })).toBeVisible()
  await card.getByRole('button', { name: /Leave out everything before May 1/ }).click()
  await card.getByRole('button', { name: 'Add 1 purchase' }).click()
  await expect(says(page)).toContainText('$597.90 left')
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

const PAGES: [RegExp, string][] = [[/Card purchases/, 'Card purchases'], [/All purchases/, 'All purchases'], [/Budgets/, 'Budgets'], [/Turn this into an app/, 'Turn this into an app']]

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
    for (const view of ['Spending', 'Days']) {
      await page.getByRole('button', { name: view, exact: true }).click()
      await check(view)
    }
    await page.getByRole('button', { name: 'Add a purchase' }).click()
    await check('add')
    await shut(page)
    await page.getByRole('button', { name: 'More' }).click()
    await check('menu')
    await shut(page)
    for (const [row, title] of PAGES) {
      await open(page, row, title)
      await check(title)
      if (title === 'Card purchases') {
        await pick(page).setInputFiles(bank([new Date().toLocaleDateString('en-US'), 'BLUE DOOR STUDIO', '-5.00']))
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
