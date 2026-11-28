import { describe, expect, it } from 'vitest'
import { MONTH_NAMES, formatCOP, monthLabel, today, toInt } from './util'

const plain = (s: string) => s.replace(/\s/g, ' ')

describe('formatCOP', () => {
  it.each([
    [0, '$ 0'],
    [999, '$ 999'],
    [1000, '$ 1.000'],
    [3_573_400, '$ 3.573.400'],
    [-500_000, '-$ 500.000'],
  ])('formats %i as %s (peso sign, dot thousands, no decimals)', (n, want) => {
    expect(plain(formatCOP(n))).toBe(want)
  })

  it('never shows decimals', () => {
    expect(formatCOP(10.6)).not.toContain(',')
  })
})

describe('monthLabel', () => {
  it('uses Spanish month names', () => {
    expect(monthLabel(2026, 1)).toBe('Enero 2026')
    expect(monthLabel(2026, 12)).toBe('Diciembre 2026')
    expect(MONTH_NAMES).toHaveLength(12)
  })
})

describe('toInt', () => {
  it.each([
    ['42', 42],
    ['007', 7],
    ['', 0],
    ['abc', 0],
    ['12abc', 12],
  ])('parses %j as %i', (input, want) => {
    expect(toInt(input)).toBe(want)
  })
})

describe('today', () => {
  it('is an ISO date', () => {
    expect(today()).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })
})
