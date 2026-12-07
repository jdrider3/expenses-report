import { describe, expect, it } from 'vitest'
import { ENTITIES, findEntity, groupByEntity, initialsOf, normalizeName } from './entities'

describe('ENTITIES', () => {
  it('has no repeated names or aliases', () => {
    const names = ENTITIES.flatMap((e) => [e.name, ...(e.aliases ?? [])].map(normalizeName))
    expect(new Set(names).size).toBe(names.length)
  })

  it('gives every entity short initials and hex colors', () => {
    for (const e of ENTITIES) {
      expect(e.initials.length, e.name).toBeGreaterThan(0)
      expect(e.initials.length, e.name).toBeLessThanOrEqual(4)
      expect(e.bg, e.name).toMatch(/^#[0-9a-f]{6}$/)
      expect(e.fg, e.name).toMatch(/^#[0-9a-f]{6}$/)
    }
  })
})

describe('findEntity', () => {
  it.each([
    ['Bancolombia', 'Bancolombia'],
    ['  BANCO DE BOGOTA ', 'Banco de Bogotá'],
    ['colpatria', 'Scotiabank Colpatria'],
    ['Nubank', 'Nu'],
    ['itau', 'Itaú'],
  ])('finds %j as %s', (input, name) => {
    expect(findEntity(input)?.name).toBe(name)
  })

  it('finds nothing for an unlisted or empty name', () => {
    expect(findEntity('Cooperativa La Esperanza')).toBeUndefined()
    expect(findEntity('')).toBeUndefined()
  })
})

describe('initialsOf', () => {
  it.each([
    ['Cooperativa La Esperanza', 'CE'],
    ['Banco de la Gente', 'G'],
    ['tío pedro', 'TP'],
    ['Banco', 'B'],
    ['', ''],
  ])('%j -> %j', (name, initials) => {
    expect(initialsOf(name)).toBe(initials)
  })
})

describe('groupByEntity', () => {
  const d = (id: number, entity: string) => ({ id, entity })

  it('joins the ways of writing one entity and keeps the order inside each group', () => {
    const groups = groupByEntity([
      d(1, 'Colpatria'), d(2, ''), d(3, 'Nu'), d(4, 'Scotiabank Colpatria'), d(5, '  '), d(6, 'nubank'),
    ])
    expect(groups.map((g) => [g.name, g.items.map((i) => i.id)])).toEqual([
      ['Nu', [3, 6]],
      ['Scotiabank Colpatria', [1, 4]],
      ['', [2, 5]],
    ])
  })

  it('groups unlisted entities by their text, shown as first written, sorted without regard to accents', () => {
    const groups = groupByEntity([d(1, 'Tío Pedro'), d(2, 'Álvaro'), d(3, 'tio  pedro'), d(4, 'Bancolombia')])
    expect(groups.map((g) => [g.name, g.items.map((i) => i.id)])).toEqual([
      ['Álvaro', [2]],
      ['Bancolombia', [4]],
      ['Tío Pedro', [1, 3]],
    ])
  })

  it('returns nothing for no items', () => {
    expect(groupByEntity([])).toEqual([])
  })
})
