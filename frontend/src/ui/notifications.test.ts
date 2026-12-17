import { describe, expect, it } from 'vitest'
import { notice } from '../test/fixtures'
import { groupOf, inTab, kindIcon, notificationPath, timeAgo } from './notifications'

// Noon on a Wednesday, local time.
const now = new Date(2026, 2, 11, 12, 0, 0).getTime()
const secs = (d: Date) => Math.floor(d.getTime() / 1000)
const ago = (ms: number) => Math.floor((now - ms) / 1000)
const HOUR = 3_600_000
const DAY = 24 * HOUR

describe('notificationPath', () => {
  it.each([
    ['a cuota leads to its debt', { debtId: 3, monthId: undefined }, '/tableros/1/deudas/3'],
    ['a payment leads to its month', { monthId: 7 }, '/tableros/1/meses/7'],
    ['a share leads to the board', { monthId: undefined }, '/tableros/1'],
  ])('%s', (_, over, want) => {
    expect(notificationPath(notice(over))).toBe(want)
  })
})

describe('inTab', () => {
  it('Todos has everything and each tab its kinds', () => {
    const due = notice({ kind: 'due_soon' })
    const closed = notice({ kind: 'month_closed' })
    const shared = notice({ kind: 'shared' })
    expect([due, closed, shared].map((n) => inTab(n, 'Todos'))).toEqual([true, true, true])
    expect([due, closed, shared].map((n) => inTab(n, 'Pagos'))).toEqual([true, false, false])
    expect([due, closed, shared].map((n) => inTab(n, 'Meses'))).toEqual([false, true, false])
    expect([due, closed, shared].map((n) => inTab(n, 'Tableros'))).toEqual([false, false, true])
    expect(notice({ kind: 'ready_to_close' })).toSatisfy((n) => inTab(n, 'Meses'))
  })
})

describe('kindIcon', () => {
  it('draws payments, months and shares differently', () => {
    expect(new Set([kindIcon('due_today'), kindIcon('month_closed'), kindIcon('shared')]).size).toBe(3)
    expect(kindIcon('due_soon')).toBe(kindIcon('due_today'))
  })
})

describe('groupOf', () => {
  it.each([
    ['earlier today', ago(3 * HOUR), 'Hoy'],
    ['yesterday', ago(DAY), 'Esta semana'],
    ['five days ago', ago(5 * DAY), 'Esta semana'],
    ['two weeks ago', ago(14 * DAY), 'Antes'],
    ['a clock a bit ahead of the server', ago(-HOUR), 'Hoy'],
  ])('puts %s under %s', (_, createdAt, group) => {
    expect(groupOf(createdAt, now)).toBe(group)
  })

  it('goes by the calendar day, not by 24 hours', () => {
    expect(groupOf(secs(new Date(2026, 2, 10, 23, 59)), now)).toBe('Esta semana')
  })
})

describe('timeAgo', () => {
  it.each([
    [ago(20_000), 'ahora'],
    [ago(5 * 60_000), 'hace 5 min'],
    [ago(3 * HOUR), 'hace 3 h'],
    [ago(30 * HOUR), 'ayer'],
    [ago(4 * DAY), 'hace 4 días'],
  ])('says %s', (createdAt, text) => {
    expect(timeAgo(createdAt, now)).toBe(text)
  })
})
