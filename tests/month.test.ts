import { describe as group, expect, it } from 'vitest'
import { defaultKinds, type CategoryId } from '../src/lib/categories'
import { daysBetween, daysInMonth, friendlyDay, fromDay, shiftMonth, toDay } from '../src/lib/dates'
import { money } from '../src/lib/money'
import { describe, planFor, quietStreak, viewMonth, type Plan, type Purchase } from '../src/lib/month'

// Every number here is made up.
const plan: Plan = { month: '2030-01', tank: 69000, save: 9000, limits: {}, kinds: defaultKinds() }

let n = 0
const buy = (cents: number, date: string, category: CategoryId = 'eating'): Purchase => ({
  id: String(n++), cents, date, category, source: 'quick', createdAt: n,
})

group('dates', () => {
  it('keeps the local day, even late at night', () => {
    expect(toDay(new Date(2030, 3, 9, 23, 59))).toBe('2030-04-09')
    expect(toDay(new Date(2030, 3, 9, 0, 1))).toBe('2030-04-09')
    expect(toDay(fromDay('2030-04-09'))).toBe('2030-04-09')
  })
  it('knows month lengths and leap years', () => {
    expect(daysInMonth('2030-04')).toBe(30)
    expect(daysInMonth('2030-02')).toBe(28)
    expect(daysInMonth('2032-02')).toBe(29)
  })
  it('counts days across a clock change', () => {
    expect(daysBetween('2030-03-09', '2030-03-11')).toBe(2)
    expect(daysBetween('2030-11-02', '2030-11-04')).toBe(2)
  })
  it('moves between months across a new year', () => {
    expect(shiftMonth('2030-12', 1)).toBe('2031-01')
    expect(shiftMonth('2030-01', -1)).toBe('2029-12')
  })
  it('names recent days', () => {
    expect(friendlyDay('2030-04-09', '2030-04-09')).toBe('Today')
    expect(friendlyDay('2030-04-08', '2030-04-09')).toBe('Yesterday')
  })
})

// April has 30 days and 60000 cents can be spent, so one day's share is 2000.
group('the tank', () => {
  it('starts full and calm', () => {
    const v = viewMonth(plan, [], '2030-04-01')
    expect(v).toMatchObject({ left: 69000, spent: 0, daysLeft: 30, status: 'calm', safeToday: 2000 })
  })
  it('drains by exactly what was spent', () => {
    const v = viewMonth(plan, [buy(735, '2030-04-01'), buy(1999, '2030-04-02', 'fun')], '2030-04-02')
    expect(v.spent).toBe(2734)
    expect(v.left).toBe(69000 - 2734)
    expect(v.spentToday).toBe(1999)
  })
  it('is never drained by essentials, subscriptions included', () => {
    const v = viewMonth(plan, [buy(5555, '2030-04-02', 'transit'), buy(3333, '2030-04-02', 'subs')], '2030-04-02')
    expect(v).toMatchObject({ left: 69000, essentials: 8888, spentToday: 0 })
  })
  it('follows along when a category is moved to the other side', () => {
    const moved = { ...plan, kinds: { ...plan.kinds, transit: 'discretionary' as const, eating: 'essential' as const } }
    const v = viewMonth(moved, [buy(700, '2030-04-02', 'transit'), buy(900, '2030-04-02')], '2030-04-02')
    expect(v).toMatchObject({ spent: 700, essentials: 900 })
  })
  it('ignores other months, so a new month is full again', () => {
    const spent = [buy(40000, '2030-04-30')]
    expect(viewMonth(plan, spent, '2030-04-30').left).toBe(29000)
    expect(viewMonth(plan, spent, '2030-05-01').left).toBe(69000)
  })
  it('counts money spent before the app was set up', () => {
    expect(viewMonth(plan, [], '2030-04-15', 31000).left).toBe(38000)
  })
})

group('today\u2019s line', () => {
  it('goes from nearly full to exactly the savings level', () => {
    expect(viewMonth(plan, [], '2030-04-01').line).toBe(67000)
    expect(viewMonth(plan, [], '2030-04-15').line).toBe(39000)
    expect(viewMonth(plan, [], '2030-04-30').line).toBe(9000)
  })
  it('turns from calm to close to below as spending goes up', () => {
    const at = (spent: number) => viewMonth(plan, [buy(spent, '2030-04-10')], '2030-04-15').status
    expect(at(20000)).toBe('calm')
    expect(at(29500)).toBe('near') // a little above
    expect(at(30000)).toBe('near') // exactly on it
    expect(at(32900)).toBe('near') // 2900 below, inside the 5% band
    expect(at(33100)).toBe('low')
  })
  it('stays calm every morning if you spend exactly your share each day', () => {
    const spent: Purchase[] = []
    for (let d = 1; d <= 30; d++) {
      const day = `2030-04-${String(d).padStart(2, '0')}`
      expect(viewMonth(plan, spent, day).status).toBe('calm')
      spent.push(buy(2000, day))
      expect(viewMonth(plan, spent, day).status).toBe('near')
    }
    expect(viewMonth(plan, spent, '2030-04-30').left).toBe(plan.save)
  })
  it('says how many quiet days get back to the line', () => {
    const v = viewMonth(plan, [buy(35000, '2030-04-10')], '2030-04-15') // 5000 below, 2000 a day
    expect(v.quietDays).toBe(3)
    const later = viewMonth(plan, [buy(35000, '2030-04-10')], '2030-04-18')
    expect(later.margin).toBeGreaterThanOrEqual(0)
    const before = viewMonth(plan, [buy(35000, '2030-04-10')], '2030-04-17')
    expect(before.margin).toBeLessThan(0)
  })
  it('does not promise that when the month is too short', () => {
    expect(viewMonth(plan, [buy(66000, '2030-04-10')], '2030-04-28').quietDays).toBeNull()
  })
})

group('safe to spend today', () => {
  it('is what is left above savings, split over the days left, counting today', () => {
    expect(viewMonth(plan, [buy(30000, '2030-04-02')], '2030-04-21').safeToday).toBe(3000) // 30000 over 10 days
    expect(viewMonth(plan, [buy(30000, '2030-04-02')], '2030-04-30').safeToday).toBe(30000)
  })
  it('rounds down so it never promises a cent too much', () => {
    expect(viewMonth(plan, [buy(50000, '2030-04-02')], '2030-04-28').safeToday).toBe(3333)
  })
  it('goes down as today is spent, and stays at zero once the share is used', () => {
    const at = (cents: number) => viewMonth(plan, [buy(30000, '2030-04-02'), ...(cents ? [buy(cents, '2030-04-21')] : [])], '2030-04-21')
    expect(at(0).safeToday).toBe(3000)
    expect(at(1000).safeToday).toBe(2000)
    expect(at(3000).safeToday).toBe(0)
    expect(at(4500).safeToday).toBe(0)
    expect(at(3000).safeTomorrow).toBe(3000) // sticking to the share keeps tomorrow the same
    expect(at(4500).safeTomorrow).toBe(2833)
  })
  it('has no tomorrow on the last day', () => {
    expect(viewMonth(plan, [], '2030-04-30').safeTomorrow).toBeNull()
  })
  it('stops at zero', () => {
    expect(viewMonth(plan, [buy(90000, '2030-04-02')], '2030-04-10').safeToday).toBe(0)
  })
})

group('the days view', () => {
  it('shows what was left each day, then where the line will go', () => {
    const v = viewMonth(plan, [buy(1000, '2030-04-02'), buy(500, '2030-04-02'), buy(700, '2030-04-04'), buy(9900, '2030-04-04', 'transit')], '2030-04-05', 2000)
    expect(v.byDay).toHaveLength(30)
    expect(v.byDay.slice(0, 5)).toEqual([0, 1500, 0, 700, 0])
    expect(v.course.slice(0, 5)).toEqual([67000, 65500, 65500, 64800, 64800])
    expect(v.course[4]).toBe(v.left)
    expect(v.course.at(-1)).toBe(plan.save)
  })
})

group('plans', () => {
  it('keeps the old plan for old months', () => {
    const later = { ...plan, month: '2030-06', tank: 88000 }
    expect(planFor([later, plan], '2030-05')?.tank).toBe(69000)
    expect(planFor([later, plan], '2030-06')?.tank).toBe(88000)
    expect(planFor([later, plan], '2031-02')?.tank).toBe(88000)
    expect(planFor([], '2030-05')).toBeUndefined()
  })
})

group('streaks and words', () => {
  it('counts full days without spending', () => {
    expect(quietStreak(plan, [buy(700, '2030-04-05')], '2030-04-09', '2030-04-01')).toBe(3)
    expect(quietStreak(plan, [buy(700, '2030-04-08')], '2030-04-09', '2030-04-01')).toBe(0)
    expect(quietStreak(plan, [buy(700, '2030-04-09')], '2030-04-09', '2030-04-01')).toBe(0)
  })
  it('is not broken by a bus ride', () => {
    expect(quietStreak(plan, [buy(700, '2030-04-05'), buy(335, '2030-04-08', 'transit')], '2030-04-09', '2030-04-01')).toBe(3)
  })
  it('does not count days before the app was set up', () => {
    expect(quietStreak(plan, [], '2030-04-09', '2030-04-09')).toBe(0)
    expect(quietStreak(plan, [], '2030-04-12', '2030-04-09')).toBe(2)
  })
  it('never tells you off', () => {
    const banned = /overspent|too much|bad|fail|warning|stop|blew/i
    for (const spent of [0, 20000, 30000, 32000, 45000, 65000, 90000]) {
      for (const day of ['2030-04-01', '2030-04-15', '2030-04-30']) {
        const m = describe(viewMonth(plan, spent ? [buy(spent, '2030-04-01')] : [], day), 0, money)
        expect(m.word + m.detail).not.toMatch(banned)
        expect(m.detail.length).toBeGreaterThan(0)
      }
    }
  })
  it('gives each state its own word, so color is never the only signal', () => {
    const word = (spent: number) => describe(viewMonth(plan, [buy(spent, '2030-04-01')], '2030-04-15'), 0, money).word
    expect(new Set([word(10000), word(30000), word(45000)]).size).toBe(3)
  })
})
