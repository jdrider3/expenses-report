import { formatCOP } from '../util'

// Intl output uses a non-breaking space; Testing Library normalizes DOM text to plain spaces.
export const money = (n: number) => formatCOP(n).replace(/\s/g, ' ')
