// Money is always a whole number of cents. No decimals are ever added up,
// because computers get decimals slightly wrong (0.1 + 0.2 is not exactly 0.3).

/** Turns typed text like "12.5" or "$1,204.99" into cents. Returns null if it isn't an amount. */
export function parseCents(text: string): number | null {
  const clean = text.replace(/[$,\s]/g, '')
  const match = /^(\d*)(?:\.(\d{0,2}))?$/.exec(clean)
  if (!match || (!match[1] && !match[2])) return null
  const dollars = match[1] ? parseInt(match[1], 10) : 0
  const cents = parseInt((match[2] ?? '').padEnd(2, '0') || '0', 10)
  const total = dollars * 100 + cents
  return Number.isSafeInteger(total) ? total : null
}

/** 1250 becomes "$12.50" and 1200 becomes "$12". */
export function money(cents: number, opts: { alwaysCents?: boolean } = {}): string {
  const sign = cents < 0 ? '\u2212' : ''
  const abs = Math.abs(Math.round(cents))
  const dollars = Math.floor(abs / 100).toString().replace(/\B(?=(\d{3})+(?!\d))/g, ',')
  const rest = abs % 100
  const tail = rest || opts.alwaysCents ? '.' + String(rest).padStart(2, '0') : ''
  return `${sign}$${dollars}${tail}`
}

/** 1250 becomes "12.50", for filling in a text box. */
export function centsToInput(cents: number): string {
  const rest = cents % 100
  return rest ? `${Math.floor(cents / 100)}.${String(rest).padStart(2, '0')}` : String(cents / 100)
}

/** What the amount looks like after pressing one key on the Quick Add keypad. */
export function pressKey(current: string, key: string): string {
  if (key === 'back') return current.slice(0, -1)
  if (key === '.') return current.includes('.') ? current : (current || '0') + '.'
  if (!/^\d$/.test(key)) return current
  const [whole, part] = current.split('.')
  if (part !== undefined) return part.length >= 2 ? current : current + key
  if (whole === '0') return key
  return whole.length >= 6 ? current : current + key
}
