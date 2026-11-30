import { describe, expect, it } from 'vitest'
import { CATEGORIES } from './categories'
import { categoryStyle } from './category'

describe('CATEGORIES', () => {
  it('includes the categories used by the seed data', () => {
    expect(CATEGORIES).toEqual(expect.arrayContaining(['Vivienda', 'Servicios Públicos', 'Telecomunicaciones']))
  })

  it('has no duplicates', () => {
    expect(new Set(CATEGORIES).size).toBe(CATEGORIES.length)
  })

  it('gives every category its own icon instead of the generic tag', () => {
    const generic = categoryStyle('zzz-unknown').icon
    for (const c of CATEGORIES) expect(categoryStyle(c).icon, c).not.toBe(generic)
  })
})
