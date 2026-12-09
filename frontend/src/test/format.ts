import { formatCOP, formatSigned } from '../util'

// Intl output uses a non-breaking space; Testing Library normalizes DOM text to plain spaces.
export const money = (n: number) => formatCOP(n).replace(/\s/g, ' ')

// Exact string an input shows (keeps the non-breaking space, unlike `money`).
export const moneyValue = formatCOP

// A shortfall as shown on screen: "− $ 300.000".
export const signed = (n: number) => formatSigned(n).replace(/\s/g, ' ')
