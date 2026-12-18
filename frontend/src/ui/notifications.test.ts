import { describe, expect, it } from 'vitest'
import { notice } from '../test/fixtures'
import { groupOf, inTab, kindIcon, notificationPath, notificationState, timeAgo } from './notifications'

// Noon in Bogotá (UTC-5), whatever zone the tests run in.
const now = Date.UTC(2026, 2, 11, 17, 0, 0)
const secs = (ms: number) => Math.floor(ms / 1000)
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
    expect(notice({ kind: 'overdue' })).toSatisfy((n) => inTab(n, 'Pagos'))
  })
})

describe('kindIcon', () => {
  it('draws payments, months and shares differently', () => {
    expect(new Set([kindIcon('due_today'), kindIcon('month_closed'), kindIcon('shared')]).size).toBe(3)
    expect(kindIcon('due_soon')).toBe(kindIcon('due_today'))
    expect(kindIcon('overdue')).toBe(kindIcon('due_today'))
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

  it('goes by the calendar day in Bogotá, not by 24 hours or the browser zone', () => {
    expect(groupOf(secs(Date.UTC(2026, 2, 11, 4, 30)), now)).toBe('Esta semana') // 23:30 on the 10th in Bogotá
    expect(groupOf(secs(Date.UTC(2026, 2, 11, 5, 30)), now)).toBe('Hoy') // 00:30 on the 11th in Bogotá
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

describe('notificationState', () => {
  it.each([
    [{ kind: 'due_today', monthId: 3 }, { tab: 'fijos' }],
    [{ kind: 'ready_to_close', monthId: 3 }, { tab: 'fijos' }],
    [{ kind: 'month_closed', monthId: 3 }, undefined],
    [{ kind: 'shared', monthId: undefined }, undefined],
  ] as const)('asks for the tab of %o', (over, state) => {
    expect(notificationState(notice(over))).toEqual(state)
  })
})
