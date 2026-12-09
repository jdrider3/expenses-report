// How far along the savings goal is, as a colour that changes smoothly instead of in steps: dark green at the goal
// and above, yellow around 75%, red at 30% and below, and every shade in between.
const STOPS = [
  { percent: 30, h: 0, s: 72, l: 42 },
  { percent: 75, h: 45, s: 92, l: 40 },
  { percent: 100, h: 135, s: 62, l: 26 },
] as const

export function goalColor(percent: number): string {
  const p = Math.min(100, Math.max(30, percent))
  const upper = STOPS.findIndex((stop) => p <= stop.percent)
  const to = STOPS[upper]
  const from = STOPS[Math.max(0, upper - 1)]
  const t = to.percent === from.percent ? 0 : (p - from.percent) / (to.percent - from.percent)
  const mix = (a: number, b: number) => Math.round(a + (b - a) * t)
  return `hsl(${mix(from.h, to.h)} ${mix(from.s, to.s)}% ${mix(from.l, to.l)}%)`
}
