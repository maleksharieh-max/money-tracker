import { describe as group, expect, test } from 'vitest'
import { maskDigits, readAlert } from '../src/lib/alerts'
import { checkedUpTo, compare, missedByTaps, readFile, settle } from '../src/lib/intake'
import type { Purchase } from '../src/lib/month'

// All stores, amounts and alert wordings are made up.

group('reading what the iPhone sends', () => {
  const bought = (text: string) => { const r = readAlert(text); return r.kind === 'purchase' ? [r.channel, r.cents, r.store] : r.kind }

  test('an Apple Pay tap', () => {
    expect(bought('Burger Place | $12.50')).toEqual(['tap', 1250, 'Burger Place'])
    expect(bought('Burger Place|CA$1,212.50')).toEqual(['tap', 121250, 'Burger Place'])
    expect(bought('March\u00e9 du Coin | 12,50 $')).toEqual(['tap', 1250, 'March\u00e9 du Coin'])
    expect(bought(' | $4.25')).toEqual(['tap', 425, null])
    expect(bought('Payment Coffee Bar | $4.25')).toEqual(['tap', 425, 'Payment Coffee Bar'])
  })
  test.each([
    ['You spent $12.50 at BURGER PLACE with your card ending in 1234.', 1250, 'BURGER PLACE'],
    ['Purchase alert\nA purchase of $1,012.50 was made at Blue Door Studio on Apr 9, 2030 at 7:05 PM.', 101250, 'Blue Door Studio'],
    ['Card purchase\nBLUE DOOR STUDIO $35.50', 3550, null],
    ['Approved: $8.40 at SQ *GREEN CUP TORONTO ON on card 1234. Available credit: $900.00', 840, 'SQ *GREEN CUP TORONTO'],
    ['Your available balance is $900.00 after a $22.10 purchase from TINYSHOP.COM', 2210, 'TINYSHOP.COM'],
    ['A purchase over $1.00 was made. $18.90 at Pizza Place, 7:05 PM', 1890, 'Pizza Place'],
    ['Achat de 12,50 $ chez Caf\u00e9 Rouge avec votre carte', 1250, 'Caf\u00e9 Rouge'],
    ['Burger Place\n$12.50', 1250, 'Burger Place'],
    ['Wallet\nBurger Place\n$12.50', 1250, 'Burger Place'],
    ['Infinite Points\nBurger Place\n$12.50', 1250, 'Burger Place'],
    ['Some Visa\nTINYSHOP.COM\nCA$1,022.10, Toronto, ON', 102210, 'TINYSHOP.COM'],
    ['Blue Card\n$12.50', 1250, null],
    ['Transaction at 7:05 PM: 12.50 CAD at Burger Place', 1250, 'Burger Place'],
  ])('a bank alert: %s', (text, cents, store) => {
    const r = readAlert(text)
    expect(r).toMatchObject({ kind: 'purchase', channel: 'alert', cents })
    if (store) expect(r).toMatchObject({ store })
  })
  test.each([
    'Your payment of $200.00 was received. Thank you.',
    'A $12.50 purchase at Burger Place was declined.',
    'You received a refund of $12.50 from Burger Place',
    'Your statement is ready. Minimum payment $10.00 is due May 3',
    'You sent an e-Transfer of $20.00',
    'Your balance is below $100.00',
    'You used your card at Burger Place',
    'A purchase over $50.00 was made on your card',
    'Your one-time passcode is 123456',
  ])('not a purchase: %s', (text) => expect(readAlert(text).kind).toBe('skipped'))
  test('running the shortcut with nothing in it is a test', () => {
    expect(readAlert('').kind).toBe('test')
    expect(readAlert(' | ').kind).toBe('test')
  })
  test('a tap without an amount says where it was', () => {
    expect(readAlert('Burger Place | ')).toMatchObject({ kind: 'skipped', why: expect.stringContaining('Burger Place') })
  })
  test('card digits are hidden before wording is kept', () => {
    expect(maskDigits('card ending in 1234, $1200.50 of 4400')).toBe('card ending in \u2022\u2022\u2022\u2022, $1200.50 of \u2022\u2022\u2022\u2022')
  })
})

group('the list the iPhone keeps', () => {
  const rows = (text: string) => readFile(text)!.rows.map((r) => [r.place, r.cents, r.category, r.date])

  test('taps and bank alerts can share one list', () => {
    expect(rows('Starbucks | $6.25 | Jan 3, 2030 at 9:05 AM\nCard purchase\nYou spent $41.00 at BLUE DOOR STUDIO with your card ending in 1234. | Jan 3, 2030 at 1:10 PM\nPRESTO | $3.30 | Jan 4, 2030 at 8:00 AM\n')).toEqual([
      ['Starbucks', 625, 'eating', '2030-01-03'], ['Blue Door Studio', 4100, null, '2030-01-03'], ['PRESTO', 330, 'transit', '2030-01-04'],
    ])
  })
  test('one purchase heard both ways is one, two for the same amount are two', () => {
    expect(rows('Pizza Place | $18.90 | Jan 3, 2030 at 6:00 PM\nYou spent $18.90 at PIZZA PLACE 22 | Jan 3, 2030 at 6:01 PM')).toHaveLength(1)
    expect(rows('Card used for $18.90 | Jan 3, 2030 at 6:00 PM\nPizza Place | $18.90 | Jan 3, 2030 at 6:01 PM')).toEqual([['Pizza Place', 1890, 'eating', '2030-01-03']])
    expect(rows('PRESTO | $3.30 | Jan 3, 2030 at 8:00 AM\nPRESTO | $3.30 | Jan 3, 2030 at 4:00 PM')).toHaveLength(2)
    expect(rows('Green Cup | $4 | Jan 3, 2030 at 8:00 AM\nYou spent $4.00 at Green Cup | Jan 3, 2030 at 8:00 AM\nGreen Cup | $4 | Jan 3, 2030 at 4:00 PM\nYou spent $4.00 at Green Cup | Jan 3, 2030 at 4:01 PM')).toHaveLength(2)
  })
  test('Wallet notifications, spread over lines, in the same list', () => {
    expect(rows('Some Visa\nStarbucks\n$6.25 | Jan 3, 2030 at 9:05 AM\nSome Visa\nTINYSHOP.COM\n$22.10 | Jan 3, 2030 at 1:10 PM\n | Jan 3, 2030 at 2:00 PM\n').map((r) => r.slice(0, 2))).toEqual([['Starbucks', 625], ['Tinyshop.com', 2210]])
    expect(rows('Starbucks | $6.25 | Jan 3, 2030 at 9:05 AM\nSome Visa\nStarbucks\n$6.25 | Jan 3, 2030 at 9:05 AM')).toHaveLength(1)
  })
  test('alerts that are not purchases are ignored, and a tap with no amount is pointed out once', () => {
    const text = 'Your payment of $200.00 was received | Jan 3, 2030 at 9:00 AM\nBurger Place |  | Jan 3, 2030 at 1:00 PM\n |  | Jan 3, 2030 at 1:05 PM'
    const p = compare(readFile(text)!, [], {})
    expect([p.fresh.length, p.parsed.skipped, p.unclear.map((u) => u.why)]).toEqual([0, 0, ['Your iPhone didn\u2019t say how much at Burger Place. Add it by hand']])
    expect(compare(readFile(text)!, [], p.seen).unclear).toEqual([])
  })
  test('the card number is not kept', () => {
    const p = compare(readFile('You spent $41.00 at Blue Door with card 9876 | Jan 3, 2030 at 1:10 PM')!, [], {})
    expect(JSON.stringify([p.seen, settle(p, new Set(), {}, {}, 0, () => 'x')])).not.toContain('9876')
  })
  test('loading the same list again adds only what is new', () => {
    const one = 'Starbucks | $6.25 | Jan 3, 2030 at 9:05 AM\n'
    const first = compare(readFile(one)!, [], {})
    const have = settle(first, new Set(), {}, {}, 0, () => 'a').put
    const second = compare(readFile(`${one}Pizza Place | $18.90 | Jan 4, 2030 at 6:00 PM\n`)!, have, first.seen)
    expect([second.already, second.fresh.map((r) => r.place)]).toEqual([1, ['Pizza Place']])
  })
  test('nothing from before the start date is counted, and it stays out', () => {
    const text = 'Starbucks | $6.25 | Dec 31, 2029 at 11:59 PM\nStarbucks | $7.25 | Jan 1, 2030 at 12:01 AM'
    const p = compare(readFile(text)!, [], {}, {}, '2030-01-01')
    expect([p.early.map((r) => r.cents), p.fresh.map((r) => r.cents), Object.keys(p.seen).length]).toEqual([[625], [725], 1])
  })
})

group('what Apple Pay missed', () => {
  const tap = (id: string, cents: number, date: string, place: string): Purchase => ({ id, cents, date, place, category: 'eating', source: 'tap', createdAt: 0, tap: `${place} | ${date}` })
  const csv = (...rows: [string, string, string][]) => readFile(['"Account Type","Account Number","Transaction Date","Cheque Number","Description 1","Description 2","CAD$","USD$"', ...rows.map(([d, t, a]) => `Visa,9999000011112222,${d},,"${t}",,${a},`)].join('\n'))!

  test('the bank file finds online orders, and never adds a tap twice', () => {
    const have = [tap('a', 625, '2030-01-03', 'Starbucks'), tap('b', 1890, '2030-01-05', 'Pizza Place')]
    const p = compare(csv(['1/2/2030', 'OLDER SHOP', '-9.00'], ['1/3/2030', 'STARBUCKS 4411', '-6.25'], ['1/4/2030', 'TINYSHOP.COM', '-22.10'], ['1/6/2030', 'PIZZA PLACE 22', '-18.90'], ['1/7/2030', 'NETFLIX.COM', '-9.99']), have, {})
    expect(missedByTaps(p, have).map((r) => r.cents)).toEqual([999, 2210])
    expect(p.same).toHaveLength(2)
    const after = [...have.filter((h) => !p.same.some((m) => m.with.id === h.id)), ...settle(p, new Set(), {}, {}, 0, () => crypto.randomUUID()).put]
    expect(after.reduce((n, x) => n + x.cents, 0)).toBe(900 + 625 + 2210 + 1890 + 999)
    expect(checkedUpTo(after)).toBe('2030-01-07')
  })
  test('with no taps yet there is nothing to compare', () => {
    const p = compare(csv(['1/4/2030', 'TINYSHOP.COM', '-22.10']), [], {})
    expect(missedByTaps(p, [])).toEqual([])
  })
})
