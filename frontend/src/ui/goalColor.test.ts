import { describe, expect, it } from 'vitest'
import { goalColor } from './goalColor'

const hue = (c: string) => Number(/hsl\((\d+)/.exec(c)?.[1])
const lightness = (c: string) => Number(/(\d+)%\)$/.exec(c)?.[1])

describe('goalColor', () => {
  it('is dark green at the goal and the same above it', () => {
    expect(goalColor(100)).toBe(goalColor(100))
    expect(goalColor(250)).toBe(goalColor(100))
    expect(hue(goalColor(100))).toBeGreaterThan(110)
    expect(lightness(goalColor(100))).toBeLessThan(30)
  })

  it('is yellow around 75% and red at 30% and below', () => {
    expect(hue(goalColor(75))).toBe(45)
    expect(goalColor(30)).toBe('hsl(0 72% 42%)')
    expect(goalColor(0)).toBe(goalColor(30))
    expect(goalColor(-20)).toBe(goalColor(30))
  })

  it('changes gradually: the hue never goes up as the percent goes down', () => {
    let last = Infinity
    const seen = new Set<string>()
    for (let p = 110; p >= 20; p--) {
      const c = goalColor(p)
      expect(hue(c)).toBeLessThanOrEqual(last)
      last = hue(c)
      seen.add(c)
    }
    expect(seen.size).toBeGreaterThan(40)
  })
})
