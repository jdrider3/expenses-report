import type { FundLevel } from '../util'

// Literal class names so Tailwind can see them.
export const LEVEL_TEXT: Record<FundLevel, string> = {
  none: '',
  ok: 'text-ok',
  warn: 'text-warn',
  neg: 'text-neg',
  // Exceeded is told by the minus sign of the amount (util formatSigned), not by a colour.
  over: 'font-semibold',
}

export const LEVEL_BAR: Record<FundLevel, string> = {
  none: 'bg-muted',
  ok: 'bg-ok',
  warn: 'bg-warn',
  neg: 'bg-neg',
  over: 'bg-neg',
}

export const LEVEL_LABEL: Record<FundLevel, string> = {
  none: '',
  ok: '',
  warn: 'Queda menos de la mitad',
  neg: 'Queda menos del 10%',
  over: 'Excedido',
}
