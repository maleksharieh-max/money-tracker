import { expect, type Locator, type Page } from '@playwright/test'

export async function skipInstallNote(page: Page) {
  await page.getByRole('button', { name: 'Use it in Safari instead' }).click()
}

export async function setUp(page: Page, { already = '' } = {}) {
  await page.goto('./')
  await skipInstallNote(page)
  await page.getByLabel('Your monthly limit').fill('620')
  await page.getByLabel('Keep for savings each month').fill('80')
  if (already) await page.getByLabel(/^Already spent in/).fill(already)
  await page.getByLabel('Eating out limit').fill('230')
  await page.getByRole('button', { name: 'Start tracking' }).click()
  await expect(page.locator('.home')).toBeVisible()
}

export async function add(page: Page, amount: string, category: string) {
  await page.getByRole('button', { name: 'Add a purchase' }).click()
  for (const c of amount) await page.getByRole('button', { name: c === '.' ? 'Decimal point' : c, exact: true }).click()
  await page.getByRole('dialog', { name: 'Add a purchase' }).getByRole('button', { name: new RegExp(`^${category}`) }).click()
  await expect(page.getByRole('dialog', { name: 'Add a purchase' })).toBeHidden()
}

/** Opens a page from the menu and waits for the menu to be put away behind it. */
export async function open(page: Page, row: RegExp, title: string) {
  await page.getByRole('button', { name: 'More' }).click()
  await page.getByRole('dialog', { name: 'More' }).getByRole('button', { name: row }).click()
  const dialog = page.getByRole('dialog', { name: title })
  await expect(dialog).toBeVisible()
  await expect(page.getByRole('dialog', { name: 'More' })).toBeHidden()
  return dialog
}
export async function shut(page: Page) {
  await page.getByRole('dialog').getByRole('button', { name: 'Close' }).click()
  await expect(page.getByRole('dialog')).toBeHidden()
}

/** What the home page tells a screen reader, which has the exact amounts. */
export const says = (page: Page) => page.locator('.home .state')

export const bank = (...rows: [string, string, string][]) => ({
  name: 'export.csv',
  mimeType: 'text/csv',
  buffer: Buffer.from(['"Account Type","Account Number","Transaction Date","Cheque Number","Description 1","Description 2","CAD$","USD$"', ...rows.map(([d, t, a]) => `Visa,9999000011112222,${d},,"${t}",,"${a}",`)].join('\r\n')),
})

/** The first file button on the page. All of them take either kind of file. */
export const pick = (on: Page | Locator) => on.locator('input[type=file]').first()
/** What the iPhone's shortcut writes. */
export const list = (...lines: string[]) => ({ name: 'money.txt', mimeType: 'text/plain', buffer: Buffer.from(lines.join('\n') + '\n') })
