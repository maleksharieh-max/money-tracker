import 'fake-indexeddb/auto'
import { describe as group, expect, test } from 'vitest'
import { newSigner, seal, signFor, toBytes, toText } from '../relay/src/seal'
import { arrive, maskDigits, pingWords, readAlert, type Arrival } from '../src/lib/alerts'
import { defaultKinds } from '../src/lib/categories'
import { newLock, open } from '../src/lib/envelope'
import { compare, readFile, settle } from '../src/lib/intake'
import { readAddress } from '../src/lib/live'
import { money } from '../src/lib/money'
import { viewMonth, type Plan, type Purchase } from '../src/lib/month'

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
    ['Wallet\nBurger Place\n$12.50', 1250, null],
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

group('turning it into purchases', () => {
  const noon = new Date(2030, 3, 18, 12).getTime()
  const min = 60_000
  const msg = (id: string, text: string, at = noon): Arrival => ({ id: `item:${id}`, at, text })

  test('known places are sorted, new ones wait to be sorted, learned ones are remembered', () => {
    const out = arrive([msg('1', 'STARBUCKS #4411 | $6.25'), msg('2', 'Blue Door Studio | $20'), msg('3', 'Red Window | $5')], [], { 'RED WINDOW': 'fun' })
    expect(out.map((o) => o.kind === 'purchase' && [o.purchase.place, o.purchase.category, o.purchase.unsorted, o.purchase.date])).toEqual([
      ['Starbucks', 'eating', undefined, '2030-04-18'], ['Blue Door Studio', 'other', true, '2030-04-18'], ['Red Window', 'fun', undefined, '2030-04-18'],
    ])
  })
  test('a tap and the bank alert for it are one purchase', () => {
    const out = arrive([msg('1', 'Pizza Place | $18.90'), msg('2', 'You spent $18.90 at PIZZA PLACE 22', noon + 2 * min)], [], {})
    expect(out.map((o) => o.kind === 'purchase' && [o.purchase.id, o.isNew])).toEqual([['item:1', true], ['item:1', false]])
    expect(out[1]).toMatchObject({ purchase: { tap: 'item:1', alert: 'item:2', cents: 1890 } })
  })
  test('the alert can come first, and can name the place', () => {
    const out = arrive([msg('1', 'Alert\nCard used for $18.90'), msg('2', 'Pizza Place | $18.90', noon + min)], [], {})
    expect(out[1]).toMatchObject({ isNew: false, purchase: { id: 'item:1', category: 'eating' } })
  })
  test('two taps for the same amount are two purchases', () => {
    const out = arrive([msg('1', 'PRESTO | $3.30'), msg('2', 'PRESTO | $3.30', noon + min)], [], {})
    expect(out.every((o) => o.kind === 'purchase' && o.isNew)).toBe(true)
  })
  test('two coffees, each heard both ways, are still two', () => {
    const out = arrive([msg('1', 'Green Cup | $4'), msg('2', 'You spent $4.00 at Green Cup', noon + min), msg('3', 'Green Cup | $4', noon + 5 * min), msg('4', 'You spent $4.00 at Green Cup', noon + 6 * min)], [], {})
    expect(new Set(out.map((o) => o.kind === 'purchase' && o.purchase.id)).size).toBe(2)
  })
  test('one typed in by hand is joined, and keeps the category that was picked', () => {
    const typed: Purchase = { id: 'q', cents: 1250, category: 'fun', date: '2030-04-18', source: 'quick', createdAt: noon - 5 * min }
    expect(arrive([msg('1', 'Burger Place | $12.50')], [typed], {})[0]).toMatchObject({ isNew: false, purchase: { id: 'q', category: 'fun', place: 'Burger Place', tap: 'item:1' } })
    expect(arrive([msg('1', 'Burger Place | $12.50')], [{ ...typed, date: '2030-04-15' }], {})[0]).toMatchObject({ isNew: true })
  })
  test('the bank file later joins a live purchase instead of adding it again', () => {
    const [o] = arrive([msg('1', 'Pizza Place | $18.90')], [], {})
    const live = o.kind === 'purchase' ? o.purchase : null!
    const file = readFile('"Account Type","Account Number","Transaction Date","Cheque Number","Description 1","Description 2","CAD$","USD$"\nVisa,9999000011112222,4/19/2030,,"PIZZA PLACE 22 TORONTO ON",,-18.90,')!
    const p = compare(file, [live], {})
    expect([p.fresh.length, p.same.length]).toEqual([0, 1])
    const saved = settle(p, new Set(), {}, {}, noon, () => 'n').put
    expect(saved).toHaveLength(1)
    expect(saved[0]).toMatchObject({ id: 'item:1', tap: 'item:1', bank: expect.any(String) })
    const list = compare(readFile('Pizza Place | $18.90 | Apr 18, 2030 at 12:00 PM')!, [live], {})
    expect([list.fresh.length, list.same.length]).toEqual([0, 1])
  })
})

group('before the day tracking starts', () => {
  const at = new Date(2030, 3, 30, 23, 59).getTime()
  test('a purchase is heard but not counted, right up to midnight', () => {
    const [before, after] = arrive([{ id: 'item:1', at, text: 'Burger Place | $12.50' }, { id: 'item:2', at: at + 60_000, text: 'Burger Place | $12.50' }], [], {}, '2030-05-01')
    expect(before).toEqual({ id: 'item:1', at, kind: 'early', cents: 1250, place: 'Burger Place', startsOn: '2030-05-01' })
    expect(after).toMatchObject({ kind: 'purchase', purchase: { date: '2030-05-01' } })
    expect(pingWords(before, null, () => true, money)).toEqual({ title: '$12.50 at Burger Place', body: 'It works. This one doesn\u2019t count, because you start May 1.' })
  })
})

group('the words in the ping', () => {
  const plan: Plan = { month: '2030-04', tank: 62000, save: 8000, limits: {}, kinds: defaultKinds() }
  const at = new Date(2030, 3, 18, 12).getTime()
  const words = (text: string, before: Purchase[] = []) => {
    const [o] = arrive([{ id: 'item:1', at, text }], before, {})
    const all = o.kind === 'purchase' ? [...before, o.purchase] : before
    return pingWords(o, viewMonth(plan, all, '2030-04-18'), (c) => plan.kinds[c] !== 'essential', money)
  }
  const spent = (cents: number): Purchase => ({ id: 'x', cents, category: 'fun', date: '2030-04-02', source: 'quick', createdAt: 0 })

  test('says what was paid and what is left', () => {
    expect(words('Starbucks | $6.25', [spent(20000)])).toEqual({ title: '$6.25 at Starbucks', body: '$413 left. On track, $117 ahead of today.' })
  })
  test('essentials say the limit did not move', () => {
    expect(words('PRESTO | $3.30')).toEqual({ title: '$3.30 at PRESTO', body: 'Essential, so your limit didn\u2019t move. $620 left.' })
  })
  test('a new place, a used up month, a test and a skipped alert', () => {
    expect(words('Blue Door Studio | $20').body).toMatch(/New place, open to sort it\.$/)
    expect(words('Starbucks | $6.25', [spent(61900)]).body).toBe('This month\u2019s limit is used up. Fresh start in 13 days.')
    expect(words('').title).toBe('It works')
    expect(words('Your payment of $200.00 was received')).toEqual({ title: 'Not counted', body: 'It\u2019s about paying off the card.' })
  })
})

group('the lock', () => {
  // The worked example from RFC 8291, Appendix A, with its published keys.
  const jwk = (pub: string, d: string): JsonWebKey => { const b = toBytes(pub); return { kty: 'EC', crv: 'P-256', x: toText(b.slice(1, 33)), y: toText(b.slice(33)), d } }
  const load = async (pub: string, d: string) => ({
    privateKey: await crypto.subtle.importKey('jwk', jwk(pub, d), { name: 'ECDH', namedCurve: 'P-256' }, false, ['deriveBits']),
    publicKey: await crypto.subtle.importKey('raw', toBytes(pub), { name: 'ECDH', namedCurve: 'P-256' }, true, []),
  })
  const phone = { p256dh: 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4', auth: 'BTBZMqHH6r4Tts7J_aSIgg' }
  const sealed = 'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN'

  test('matches the published web push example, both ways', async () => {
    const keys = await load('BP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A8', 'yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw')
    const out = await seal('When I grow up, I want to be a watermelon', phone, { keys, salt: toBytes('DGv6ra1nlYgDCS1FRnbzlw') })
    expect(toText(out)).toBe(sealed)
    const mine = await load(phone.p256dh, 'q1dXpw3UpT5VOmu_cf_v6ih07Aems3njxI-JWgLcM94')
    expect(await open(sealed, phone, mine.privateKey)).toBe('When I grow up, I want to be a watermelon')
  })
  test('only the right phone can open it', async () => {
    const [a, b] = [await newLock(), await newLock()]
    const s = toText(await seal('Caf\u00e9 | $4', a.lock))
    expect(await open(s, a.lock, a.key)).toBe('Caf\u00e9 | $4')
    await expect(open(s, b.lock, b.key)).rejects.toThrow()
    await expect(crypto.subtle.exportKey('jwk', a.key)).rejects.toThrow()
  })
  test('the relay signs for Apple, and the signature checks out', async () => {
    const signer = await newSigner()
    const head = await signFor('https://web.push.apple.com/QExample', signer, 'https://money-relay.example.workers.dev', 1_900_000_000_000)
    const [, jwt, k] = /^vapid t=(.+), k=(.+)$/.exec(head)!
    const [h, c, s] = jwt.split('.')
    const claims = JSON.parse(new TextDecoder().decode(toBytes(c)))
    expect(claims).toEqual({ aud: 'https://web.push.apple.com', exp: 1_900_000_000 + 43200, sub: 'https://money-relay.example.workers.dev' })
    const key = await crypto.subtle.importKey('raw', toBytes(k), { name: 'ECDSA', namedCurve: 'P-256' }, false, ['verify'])
    expect(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, key, toBytes(s), new TextEncoder().encode(`${h}.${c}`))).toBe(true)
  })
})

test('only a workers.dev address is accepted', () => {
  expect(readAddress(' money-relay.sam.workers.dev/ ')).toBe('https://money-relay.sam.workers.dev')
  expect(readAddress('https://Money-Relay.sam.workers.dev/b/x')).toBe('https://money-relay.sam.workers.dev')
  for (const bad of ['', 'http://money-relay.sam.workers.dev', 'https://workers.dev.evil.example', 'https://evil.example/x.workers.dev']) expect(readAddress(bad)).toBeNull()
})
