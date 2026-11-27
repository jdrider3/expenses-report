const cop = new Intl.NumberFormat('es-CO', { style: 'currency', currency: 'COP', maximumFractionDigits: 0 })

export const formatCOP = (n: number) => cop.format(n)

export const MONTH_NAMES = [
  'Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio',
  'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre',
]

export const monthLabel = (year: number, month: number) => `${MONTH_NAMES[month - 1]} ${year}`

export const today = () => new Date().toISOString().slice(0, 10)

// Number input helper: empty string -> 0
export const toInt = (v: string) => {
  const n = parseInt(v, 10)
  return Number.isFinite(n) ? n : 0
}
