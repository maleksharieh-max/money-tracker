import { describe, expect, it } from 'vitest'
import { centsToInput, money, parseCents, pressKey } from '../src/lib/money'

const type = (keys: string) => [...keys].reduce((s, k) => pressKey(s, k === '<' ? 'back' : k), '')

describe('money', () => {
  it('reads typed amounts as whole cents', () => {
    expect(parseCents('7')).toBe(700)
    expect(parseCents('7.3')).toBe(730)
    expect(parseCents('7.35')).toBe(735)
    expect(parseCents('.75')).toBe(75)
    expect(parseCents('$1,234.56')).toBe(123456)
  })
  it('gets the amounts right that decimals get wrong', () => {
    expect(parseCents('1.15')).toBe(115)
    expect(parseCents('19.99')).toBe(1999)
    expect(parseCents('8.29')).toBe(829)
  })
  it('rejects things that are not amounts', () => {
    for (const bad of ['', '.', 'abc', '1.234', '1.2.3', '-7']) expect(parseCents(bad)).toBeNull()
  })
  it('shows cents only when there are some', () => {
    expect(money(700)).toBe('$7')
    expect(money(705)).toBe('$7.05')
    expect(money(123456)).toBe('$1,234.56')
    expect(money(-730)).toBe('\u2212$7.30')
    expect(money(700, { alwaysCents: true })).toBe('$7.00')
  })
  it('goes to a text box and back without changing', () => {
    for (const c of [0, 5, 70, 705, 730, 1999, 123456]) expect(parseCents(centsToInput(c))).toBe(c)
  })
})

describe('keypad', () => {
  it('builds an amount key by key', () => {
    expect(type('7.35')).toBe('7.35')
    expect(type('.5')).toBe('0.5')
    expect(type('07')).toBe('7')
  })
  it('stops at two decimals and one point', () => {
    expect(type('7.359')).toBe('7.35')
    expect(type('7..3')).toBe('7.3')
  })
  it('deletes', () => {
    expect(type('7.3<<')).toBe('7')
    expect(type('<')).toBe('')
  })
})
