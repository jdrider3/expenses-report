import type { DebtEntry, Debt } from './api'
const cop = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 })

export const formatCOP = (n: number) => cop.format(n)

// Digits grouped with dots ("1.250.000") and no currency symbol: what a money field shows while it is being typed in.
export const formatGrouped = (n: number) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, '.')

// Money that may be missing: a shortfall reads "− $ 300.000", a minus that stands out, because it is money that is not there.
export const formatSigned = (n: number) => (n < 0 ? `− ${formatCOP(-n)}` : formatCOP(n))

export const MONTH_NAMES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
]

export const monthLabel = (year: number, month: number) => `${MONTH_NAMES[month - 1]} ${year}`

const isoDate = (d: Date) => {
  const p = (n: number) => String(n).padStart(2, '0')
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`
}

export const today = () => isoDate(new Date())

// SQLite stores closed_at as UTC "YYYY-MM-DD HH:MM:SS"; show it as a local calendar date (YYYY-MM-DD).
export function localDate(utc: string): string {
  const d = new Date(`${utc.replace(' ', 'T')}Z`)
  if (Number.isNaN(d.getTime())) return utc.slice(0, 10)
  return isoDate(d)
}

// An ISO timestamp (such as the activity log's) as a local date and time; anything unreadable is returned as it came.
export function formatDateTime(iso: string): string {
  const d = new Date(iso)
  if (!iso || Number.isNaN(d.getTime())) return iso
  return d.toLocaleString('es-CO', { dateStyle: 'medium', timeStyle: 'short' })
}

// Number input helper: empty string -> 0
export const toInt = (v: string) => {
  const n = parseInt(v, 10)
  return Number.isFinite(n) ? n : 0
}

// Gastos del día a día budget level, by the share of the budget still available.
export type FundLevel = 'none' | 'ok' | 'warn' | 'neg' | 'over'

export function fundLevel(available: number, budget: number): FundLevel {
  if (budget <= 0) return available < 0 ? 'over' : 'none'
  if (available <= 0) return 'over'
  const share = available / budget
  if (share > 0.5) return 'ok'
  if (share >= 0.1) return 'warn'
  return 'neg'
}

// Running available balance after each expense, in date order (ties by id).
export function withRunningBalance<T extends { id: number; date: string; amount: number }>(rows: T[], budget: number) {
  let left = budget
  return [...rows]
    .sort((a, b) => a.date.localeCompare(b.date) || a.id - b.id)
    .map((row) => {
      left -= row.amount
      return { row, available: left }
    })
}

// Fraction of the month already elapsed at `now`: 0 for future months, 1 for past ones.
export function monthElapsed(year: number, month: number, now: Date = new Date()): number {
  const start = year * 12 + (month - 1)
  const current = now.getFullYear() * 12 + now.getMonth()
  if (current < start) return 0
  if (current > start) return 1
  return now.getDate() / new Date(year, month, 0).getDate()
}

// "ahead" when more than 10 points of the budget are spent beyond the share of the month elapsed.
export function spendPace(spent: number, budget: number, elapsed: number) {
  if (budget <= 0) return null
  const spentShare = spent / budget
  return { spentShare, elapsed, ahead: spentShare > elapsed + 0.1 }
}

// A readable message for whatever was thrown (an Error, or something that is not one).
export function errorMessage(e: unknown): string {
  return e instanceof Error ? e.message : String(e)
}

const isoParts = (iso: string) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(iso)
  return m ? { year: Number(m[1]), month: Number(m[2]), day: Number(m[3]) } : null
}
const shortMonth = (month: number) => MONTH_NAMES[month - 1].slice(0, 3).toLowerCase()

// "2027-01-05" -> "5 ene 2027"; anything unreadable is returned as it came.
export function formatShortDate(iso: string): string {
  const p = isoParts(iso)
  return p ? `${p.day} ${shortMonth(p.month)} ${p.year}` : iso
}

// "2027-09-05" -> "sep 2027"; anything unreadable is returned as it came.
export function formatMonthYear(iso: string): string {
  const p = isoParts(iso)
  return p ? `${shortMonth(p.month)} ${p.year}` : iso
}

// Calendar days from `now` to a "YYYY-MM-DD" date (negative when it has passed), or null when unreadable.
export function daysUntil(iso: string, now: Date = new Date()): number | null {
  const p = isoParts(iso)
  if (!p) return null
  const target = Date.UTC(p.year, p.month - 1, p.day)
  const start = Date.UTC(now.getFullYear(), now.getMonth(), now.getDate())
  return Math.round((target - start) / 86_400_000)
}

export const shortDay = (iso: string) => formatShortDate(iso).replace(/ \d{4}$/, '')

export function dueText(iso: string, now: Date = new Date()): { text: string; tone: string } {
  const days = daysUntil(iso, now)
  if (days !== null && days < 0) return { text: `venció hace ${-days} ${days === -1 ? 'día' : 'días'}`, tone: 'text-neg' }
  if (days === 0) return { text: 'vence hoy', tone: 'text-neg' }
  if (days === 1) return { text: 'vence mañana', tone: 'text-amber-800' }
  if (days !== null && days <= 3) return { text: `vence en ${days} días`, tone: 'text-amber-800' }
  return { text: shortDay(iso), tone: 'text-zinc-500' }
}

export const debtEntryName = (e: DebtEntry) =>
  e.kind === 'cuota' ? `Cuota ${e.number}` : `Abono extraordinario (reduce ${e.strategy})`

export const debtFacts = (debt: Debt, formatDate: (date: string) => string = (d) => d): [string, string][] => [
  ['Monto original', formatCOP(debt.originalAmount)],
  ['Tasa', `${String(debt.rate).replace('.', ',')} % ${debt.rateType === 'EA' ? 'E.A.' : 'M.V.'}`],
  ['Cuota', formatCOP(debt.payment)],
  ...(debt.paid ? [] : [['Cuota actual', `${debt.nextNumber} de ${debt.totalCuotas}`], ['Termina', formatDate(debt.endDate)]] as [string, string][]),
]
