import { describe, expect, it } from 'vitest'
import type { FundLevel } from '../util'
import { LEVEL_BAR, LEVEL_LABEL, LEVEL_TEXT } from './fundLevel'

const levels: FundLevel[] = ['none', 'ok', 'warn', 'neg', 'over']

describe('fund level styles', () => {
  it('covers every level with a bar color', () => {
    for (const l of levels) expect(LEVEL_BAR[l]).toMatch(/^bg-/)
  })

  // Exceeded is told by the minus sign of the amount, so it has no colour of its own.
  it('uses green, amber and red tokens for the text, and none when exceeded', () => {
    expect(LEVEL_TEXT.ok).toBe('text-ok')
    expect(LEVEL_TEXT.warn).toBe('text-warn')
    expect(LEVEL_TEXT.neg).toBe('text-neg')
    expect(LEVEL_TEXT.over).toBe('font-semibold')
    expect(LEVEL_TEXT.none).toBe('')
  })

  it('only labels the levels that need a warning', () => {
    expect(LEVEL_LABEL.over).toBe('Excedido')
    expect(LEVEL_LABEL.ok).toBe('')
    expect(LEVEL_LABEL.warn).not.toBe('')
    expect(LEVEL_LABEL.neg).not.toBe('')
  })
})
