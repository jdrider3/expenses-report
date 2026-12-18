import { afterEach, describe, expect, it, vi } from 'vitest'
import { MONTH_NAMES, daysUntil, debtEntryName, dueText, errorMessage, shortDay, formatCOP, formatGrouped, formatSigned, formatDateTime, formatMonthYear, formatShortDate, fundLevel, localDate, monthElapsed, monthLabel, spendPace, today, toInt, withRunningBalance } from './util'

const plain = (s: string) => s.replace(/\s/g, ' ')

describe('formatSigned', () => {
  it.each([
    [0, '$ 0'],
    [1_000, '$ 1.000'],
    [-300_000, '− $ 300.000'],
  ])('formats %i as %s', (n, want) => {
    expect(plain(formatSigned(n))).toBe(want)
  })
})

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

describe('fundLevel', () => {
  it.each([
    [3_300_000, 3_300_000, 'ok'],
    [1_651, 3_300, 'ok'],
    [1_650, 3_300, 'warn'],
    [330, 3_300, 'warn'],
    [329, 3_300, 'neg'],
    [1, 3_300, 'neg'],
    [0, 3_300, 'over'],
    [-50, 3_300, 'over'],
    [0, 0, 'none'],
    [-50, 0, 'over'],
  ])('available %i of %i is %s', (available, budget, want) => {
    expect(fundLevel(available, budget)).toBe(want)
  })
})

describe('withRunningBalance', () => {
  it('subtracts each expense in date order, breaking ties by id', () => {
    const rows = [
      { id: 3, date: '2026-12-10', amount: 100 },
      { id: 2, date: '2026-12-02', amount: 300 },
      { id: 1, date: '2026-12-02', amount: 50 },
    ]
    const got = withRunningBalance(rows, 1000)
    expect(got.map((g) => [g.row.id, g.available])).toEqual([[1, 950], [2, 650], [3, 550]])
  })

  it('does not mutate its input and goes negative when overspent', () => {
    const rows = [{ id: 1, date: '2026-12-01', amount: 500 }]
    expect(withRunningBalance(rows, 200)[0].available).toBe(-300)
    expect(rows).toEqual([{ id: 1, date: '2026-12-01', amount: 500 }])
  })
})

describe('monthElapsed', () => {
  const now = new Date(2026, 11, 15) // 15 December 2026
  it('is 0 for a future month and 1 for a past one', () => {
    expect(monthElapsed(2027, 1, now)).toBe(0)
    expect(monthElapsed(2026, 11, now)).toBe(1)
    expect(monthElapsed(2025, 12, now)).toBe(1)
  })
  it('is the share of days elapsed for the current month', () => {
    expect(monthElapsed(2026, 12, now)).toBeCloseTo(15 / 31)
  })
  it('defaults to the real clock', () => {
    expect(monthElapsed(1999, 1)).toBe(1)
  })
})

describe('spendPace', () => {
  it('has no pace without a budget', () => {
    expect(spendPace(100, 0, 0.5)).toBeNull()
  })
  it('is ahead only when spending exceeds the elapsed share by more than 10 points', () => {
    expect(spendPace(600, 1000, 0.4)?.ahead).toBe(true)
    expect(spendPace(500, 1000, 0.4)?.ahead).toBe(false)
    expect(spendPace(100, 1000, 0.4)).toMatchObject({ spentShare: 0.1, elapsed: 0.4, ahead: false })
  })
})

describe('localDate', () => {
  it('converts the UTC timestamp from the backend to the local calendar date', () => {
    const local = new Date(2026, 11, 31, 22, 30)
    const stamp = local.toISOString().slice(0, 19).replace('T', ' ')
    expect(localDate(stamp)).toBe('2026-12-31')
  })

  it('falls back to the date part when the value is not a timestamp', () => {
    expect(localDate('2026-12-31 nonsense')).toBe('2026-12-31')
  })
})

describe('errorMessage', () => {
  it('reads the message of an Error and prints anything else', () => {
    expect(errorMessage(new Error('boom'))).toBe('boom')
    expect(errorMessage('plain text')).toBe('plain text')
    expect(errorMessage(404)).toBe('404')
  })
})

describe('formatDateTime', () => {
  it('shows an ISO timestamp as a local date and time', () => {
    const shown = formatDateTime('2026-03-01T14:05:00Z')
    expect(shown).toMatch(/2026/)
    expect(shown).toMatch(/\d{1,2}:\d{2}/)
  })

  it('returns what it cannot read unchanged', () => {
    expect(formatDateTime('not a date')).toBe('not a date')
    expect(formatDateTime('')).toBe('')
  })
})

describe('formatShortDate and formatMonthYear', () => {
  it('show an ISO date with a short Spanish month', () => {
    expect(formatShortDate('2027-01-05')).toBe('5 ene 2027')
    expect(formatShortDate('2026-12-31')).toBe('31 dic 2026')
    expect(formatMonthYear('2027-09-05')).toBe('sep 2027')
  })

  it('return what they cannot read unchanged', () => {
    expect(formatShortDate('')).toBe('')
    expect(formatMonthYear('mañana')).toBe('mañana')
  })
})

describe('daysUntil', () => {
  const now = new Date(2026, 11, 30, 23, 59)
  it('counts calendar days, negative for past dates', () => {
    expect(daysUntil('2026-12-30', now)).toBe(0)
    expect(daysUntil('2027-01-02', now)).toBe(3)
    expect(daysUntil('2026-12-25', now)).toBe(-5)
  })

  it('is null for an unreadable date', () => {
    expect(daysUntil('', now)).toBeNull()
  })
})

describe('formatGrouped', () => {
  it('groups thousands with dots and no currency symbol', () => {
    expect([0, 999, 1000, 12345, 1250000, 1234567890].map(formatGrouped)).toEqual(['0', '999', '1.000', '12.345', '1.250.000', '1.234.567.890'])
  })
})

describe('today', () => {
  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllEnvs()
  })

  it('is the local date in the evening, when UTC is already on the next one', () => {
    vi.stubEnv('TZ', 'America/Bogota')
    vi.useFakeTimers()
    vi.setSystemTime(new Date('2027-01-01T01:30:00Z'))
    expect(today()).toBe('2026-12-31')
  })
})

describe('dueText', () => {
  const now = new Date(2026, 11, 10, 12)

  it.each([
    ['2026-12-08', 'venció hace 2 días', 'text-neg'],
    ['2026-12-09', 'venció hace 1 día', 'text-neg'],
    ['2026-12-10', 'vence hoy', 'text-neg'],
    ['2026-12-11', 'vence mañana', 'text-amber-800'],
    ['2026-12-13', 'vence en 3 días', 'text-amber-800'],
    ['2026-12-14', '14 dic', 'text-zinc-500'],
  ])('counts down to %s', (iso, text, tone) => {
    expect(dueText(iso, now)).toEqual({ text, tone })
  })

  it('leaves out the year of a short day', () => {
    expect(shortDay('2027-01-05')).toBe('5 ene')
  })
})

describe('debtEntryName', () => {
  const entry = { id: 1, date: '2027-01-05', number: 4, amount: 1, interest: 0, strategy: '' as const }

  it('names a cuota by its number and an abono by what it lowered', () => {
    expect(debtEntryName({ ...entry, kind: 'cuota' })).toBe('Cuota 4')
    expect(debtEntryName({ ...entry, kind: 'abono', strategy: 'plazo' })).toContain('Abono extraordinario')
  })
})
