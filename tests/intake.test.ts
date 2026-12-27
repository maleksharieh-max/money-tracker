import 'fake-indexeddb/auto'
import { describe, expect, it } from 'vitest'
import { loadAll, saveImport, savePurchase, saveSorted, undoImport } from '../src/lib/db'
import { bankDay, compare, monthTotals, phoneDay, readFile, settle, splitCsv, toSort, type Match } from '../src/lib/intake'
import { signedCents } from '../src/lib/money'
import type { Purchase } from '../src/lib/month'
import { readPlace } from '../src/lib/places'

// Every store, amount and account number here is made up.
const HEAD = '"Account Type","Account Number","Transaction Date","Cheque Number","Description 1","Description 2","CAD$","USD$"'
const SECRET = '9999000011112222'
const csv = (...rows: [string, string, string][]) => [HEAD, ...rows.map(([d, t, a]) => `Visa,${SECRET},${d},,"${t}",,"${a}",`)].join('\r\n') + '\r\n'
let n = 0
const id = () => `id${n++}`
const typed = (over: Partial<Purchase>): Purchase => ({ id: id(), cents: 640, category: 'eating', date: '2030-04-09', source: 'quick', createdAt: 1, ...over })

describe('reading the bank file', () => {
  const file = readFile(csv(
    ['4/9/2030', 'STARBUCKS 0412 TORONTO ON', '-6.40'],
    ['4/11/2030', 'BLUE DOOR STUDIO', '-1,204.99'],
    ['4/12/2030', 'PAYMENT - THANK YOU / PAIEMENT - MERCI', '300.10'],
    ['4/13/2030', 'AUTOMATIC PAYMENT -THANK YOU', '55.05'],
    ['4/14/2030', 'UNIQLO CANADA', '29.90'],
    ['4/15/2030', 'SOME US SHOP', ''],
  ))!
  it('turns negative amounts into spending, in whole cents', () => {
    expect(file.kind).toBe('bank')
    expect(file.rows[0]).toMatchObject({ date: '2030-04-09', cents: 640, place: 'Starbucks', category: 'eating' })
    expect(file.rows[1]).toMatchObject({ cents: 120499, place: 'Blue Door Studio', category: null })
  })
  it('never counts card payments as spending or income', () => {
    expect(file.payments).toEqual({ count: 2, cents: 35515 })
    expect(file.rows).toHaveLength(3)
  })
  it('treats other positive amounts as refunds', () => {
    expect(file.rows[2]).toMatchObject({ cents: -2990, category: 'shopping' })
    expect(monthTotals(file.rows)).toEqual([['2030-04', 640 + 120499 - 2990]])
  })
  it('reports rows it could not use instead of hiding them', () => expect(file.skipped).toBe(1))
  it('never keeps the account number anywhere', () => {
    expect(JSON.stringify(file)).not.toContain(SECRET)
    const plan = compare(file, [], {})
    expect(JSON.stringify(settle(plan, new Set(), {}, {}, 1, id))).not.toContain(SECRET)
  })
  it('says no to files it does not know', () => {
    expect(readFile('name,age\nSam,4')).toBeNull()
    expect(readFile('')).toBeNull()
  })
  it('handles quotes, commas and line breaks inside values', () => {
    expect(splitCsv('a,"b, ""c""\nd",e\n\n')).toEqual([['a', 'b, "c"\nd', 'e']])
  })
})

describe('dates and amounts', () => {
  it('reads M/D/YYYY as that exact day', () => {
    expect(bankDay('4/9/2030')).toBe('2030-04-09')
    expect(bankDay('12/31/2030')).toBe('2030-12-31')
    expect(bankDay('2/30/2030')).toBeNull()
    expect(bankDay('13/1/2030')).toBeNull()
  })
  it('reads the ways an iPhone writes dates', () => {
    for (const text of ['Apr 9, 2030 at 7:05 PM', 'April 9, 2030 at 11:59 PM', '9 Apr 2030 at 19:05', '2030-04-09, 7:05 p.m.', '2030-04-09T23:59:00-04:00', '4/9/2030, 7:05 PM', 'Tuesday, April 9, 2030 at 7:05 PM', 'Apr. 9, 2030 at 7:05 p.m.']) expect(phoneDay(text), text).toBe('2030-04-09')
    expect(phoneDay('25/04/2030, 19:05')).toBe('2030-04-25')
    expect(phoneDay('soon')).toBeNull()
  })
  it('reads amounts without decimals drifting', () => {
    expect(signedCents('-1.15')).toBe(-115)
    expect(signedCents('CA$1,019.99')).toBe(101999)
    expect(signedCents('$8.29')).toBe(829)
    expect(signedCents('12,50 $')).toBe(1250)
    expect(signedCents('')).toBeNull()
  })
})

describe('names and rules', () => {
  const as = (raw: string) => { const p = readPlace(raw); return [p.name, p.category] }
  it('gives every PRESTO code the same name', () => {
    expect(as('PRESTO APPL/QWER12TY34')).toEqual(['PRESTO', 'transit'])
    expect(as('PRESTO FARE/ZXCV98BN76 TORONTO')).toEqual(['PRESTO', 'transit'])
  })
  it('lets the more specific rule win', () => {
    expect(as('UBER *EATS PENDING')[1]).toBe('eating')
    expect(as('UBER* EATS')[1]).toBe('eating')
    expect(as('UBEREATS HELP.UBER.COM')[1]).toBe('eating')
    expect(as('UBER *TRIP HELP.UBER.COM')[1]).toBe('transit')
    expect(as('UBERTRIP 88')[1]).toBe('transit')
    expect(as('COSTCO PIZZA BAR')[1]).toBe('groceries')
  })
  it('ignores case and does not match short words inside longer ones', () => {
    expect(as('tim hortons #8812')).toEqual(['Tim Hortons', 'eating'])
    expect(as('ESPRESSO LAB')).toEqual(['Espresso Lab', 'eating'])
    expect(as('ESSO CIRCLE K')[1]).toBe('transit')
    expect(as('APPLE.COM/BILL 866-712-7753')).toEqual(['Apple', 'subs'])
    expect(as('T&T SUPERMARKET #021')).toEqual(['T&T', 'groceries'])
  })
  it('tidies names it does not know', () => {
    expect(as('SQ *BLUE DOOR 44120 TORONTO ON')).toEqual(['Blue Door Toronto', null])
    expect(as('CORNER SHOP #8812')).toEqual(['Corner Shop', null])
  })
})

describe('Apple Pay list', () => {
  it('reads one purchase per line and skips broken ones', () => {
    const f = readFile('Starbucks | $6.40 | Apr 9, 2030 at 7:05 PM\nBlue Door | CA$12.00 | Apr 10, 2030 at 9:00 AM\n | | Apr 10, 2030\n')!
    expect(f.kind).toBe('tap')
    expect(f.rows.map((r) => [r.place, r.cents, r.date, r.category])).toEqual([['Starbucks', 640, '2030-04-09', 'eating'], ['Blue Door', 1200, '2030-04-10', null]])
    expect([f.skipped, f.blank]).toEqual([0, 1])
  })
})

describe('comparing with what is already there', () => {
  const twice = csv(['4/9/2030', 'PRESTO APPL/AA11', '-3.30'], ['4/9/2030', 'PRESTO APPL/AA11', '-3.30'])
  it('keeps two identical rows, and adds only the missing copies next time', () => {
    const first = compare(readFile(twice)!, [], {})
    expect(first.fresh).toHaveLength(2)
    const again = compare(readFile(twice)!, [], first.seen)
    expect([again.fresh.length, again.already]).toEqual([0, 2])
    const third = csv(['4/9/2030', 'PRESTO APPL/AA11', '-3.30'], ['4/9/2030', 'PRESTO APPL/AA11', '-3.30'], ['4/9/2030', 'PRESTO APPL/AA11', '-3.30'])
    expect(compare(readFile(third)!, [], first.seen).fresh).toHaveLength(1)
  })
  it('joins a typed purchase with the bank row up to 4 days away', () => {
    const p = typed({ date: '2030-04-07' })
    expect(compare(readFile(csv(['4/11/2030', 'STARBUCKS', '-6.40']))!, [p], {}).same[0].with).toBe(p)
    expect(compare(readFile(csv(['4/12/2030', 'STARBUCKS', '-6.40']))!, [p], {}).same).toHaveLength(0)
  })
  it('uses each typed purchase once', () => {
    const plan = compare(readFile(csv(['4/9/2030', 'STARBUCKS', '-6.40'], ['4/10/2030', 'STARBUCKS', '-6.40']))!, [typed({})], {})
    expect([plan.same.length, plan.fresh.length]).toEqual([1, 1])
  })
  it('asks when the bank amount is a little higher, like a tip', () => {
    const plan = compare(readFile(csv(['4/10/2030', 'PIZZA NOVA', '-23.00']))!, [typed({ cents: 2000 })], {})
    expect(plan.maybe).toHaveLength(1)
    expect(compare(readFile(csv(['4/10/2030', 'PIZZA NOVA', '-40.00']))!, [typed({ cents: 2000 })], {}).maybe).toHaveLength(0)
    expect(compare(readFile(csv(['4/10/2030', 'UNIQLO', '-23.00']))!, [typed({ cents: 2000 })], {}).maybe).toHaveLength(0)
  })
  it('joins an Apple Pay tap with the bank row that arrives later', () => {
    const tap = settle(compare(readFile('Starbucks | $6.40 | Apr 9, 2030')!, [], {}), new Set(), {}, {}, 1, id).put[0]
    const bank = settle(compare(readFile(csv(['4/11/2030', 'STARBUCKS 0412', '-6.40']))!, [tap], {}), new Set(), {}, {}, 2, id)
    expect(bank.put).toHaveLength(1)
    expect(bank.put[0]).toMatchObject({ id: tap.id, date: '2030-04-09', source: 'tap', tap: expect.any(String), bank: expect.any(String) })
  })
  it('uses what was learned before the built in rules', () => {
    expect(compare(readFile(csv(['4/9/2030', 'BLUE DOOR', '-5.00']))!, [], {}, { 'BLUE DOOR': 'fun' }).fresh[0].category).toBe('fun')
  })
})

describe('saving and undoing', () => {
  it('saves an import, then undo puts everything back exactly', async () => {
    const mine = typed({ id: 'mine', note: 'with Sam', cents: 2000 })
    await savePurchase(mine)
    const before = await loadAll()
    const file = readFile(csv(['4/10/2030', 'PIZZA NOVA', '-23.00'], ['4/9/2030', 'BLUE DOOR', '-5.00'], ['4/8/2030', 'BLUE DOOR', '-7.00']))!
    const plan = compare(file, before.purchases, before.seen)
    const joined = new Set<Match>(plan.maybe)
    const change = settle(plan, joined, before.seen, { '2030-04': 5000, '2030-05': 100 }, 1, id)
    expect(change.opening).toEqual({ '2030-04': 0 })
    await saveImport(change)
    const after = await loadAll()
    expect(after.purchases).toHaveLength(3)
    expect(after.purchases.find((p) => p.id === 'mine')).toMatchObject({ cents: 2300, note: 'with Sam', category: 'eating' })
    expect(compare(file, after.purchases, after.seen).already).toBe(3)

    const pile = toSort(after.purchases)
    expect(pile).toMatchObject([{ place: 'Blue Door', cents: 1200 }])
    await saveSorted('BLUE DOOR', 'fun', pile[0].items.map(({ unsorted: _, ...p }) => ({ ...p, category: 'fun' })))
    const sorted = await loadAll()
    expect(toSort(sorted.purchases)).toEqual([])
    expect(sorted.learned).toEqual({ 'BLUE DOOR': 'fun' })

    await undoImport(sorted.lastImport!)
    const undone = await loadAll()
    expect(undone.purchases).toEqual(before.purchases)
    expect(undone.seen).toEqual({})
    expect(undone.opening).toEqual({ '2030-04': 5000 })
    expect(undone.lastImport).toBeNull()
  })
})
