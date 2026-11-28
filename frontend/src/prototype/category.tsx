// PROTOTYPE: throwaway. Category icon/color treatments, switched by ?variant=A|B|C.
import { Icon } from '../ui/icons'
import { t } from '../ui/styles'
import { type VariantKey, useVariant } from './variant'

// Material icon paths (24px).
const ICON = {
  trendingUp: 'M16 6l2.29 2.29-4.88 4.88-4-4L2 16.59 3.41 18l6-6 4 4 6.3-6.29L22 12V6z',
  group: 'M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5c-1.66 0-3 1.34-3 3s1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5C6.34 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z',
  home: 'M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z',
  wifi: 'M1 9l2 2c4.97-4.97 13.03-4.97 18 0l2-2C16.93 2.93 7.08 2.93 1 9zm8 8l3 3 3-3c-1.65-1.66-4.34-1.66-6 0zm-4-4l2 2c2.76-2.76 7.24-2.76 10 0l2-2C15.14 9.14 8.87 9.14 5 13z',
  creditCard: 'M20 4H4c-1.11 0-1.99.89-1.99 2L2 18c0 1.11.89 2 2 2h16c1.11 0 2-.89 2-2V6c0-1.11-.89-2-2-2zm0 14H4v-6h16v6zm0-10H4V6h16v2z',
  bolt: 'M11 21h-1l1-7H7.5c-.58 0-.57-.32-.38-.66.19-.34.05-.08.07-.12C8.48 10.94 10.42 7.54 13 3h1l-1 7h3.5c.49 0 .56.33.47.51l-.07.15C12.96 17.55 11 21 11 21z',
  heart: 'M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z',
  restaurant: 'M11 9H9V2H7v7H5V2H3v7c0 2.12 1.66 3.84 3.75 3.97V22h2.5v-9.03C11.34 12.84 13 11.12 13 9V2h-2v7zm5-3v8h2.5v8H21V2c-2.76 0-5 2.24-5 4z',
  car: 'M18.92 6.01C18.72 5.42 18.16 5 17.5 5h-11c-.66 0-1.21.42-1.42 1.01L3 12v8c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-1h12v1c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-8l-2.08-5.99zM6.5 16c-.83 0-1.5-.67-1.5-1.5S5.67 13 6.5 13s1.5.67 1.5 1.5S7.33 16 6.5 16zm11 0c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zM5 11l1.5-4.5h11L19 11H5z',
  cart: 'M7 18c-1.1 0-1.99.9-1.99 2S5.9 22 7 22s2-.9 2-2-.9-2-2-2zM1 2v2h2l3.6 7.59-1.35 2.45c-.16.28-.25.61-.25.96 0 1.1.9 2 2 2h12v-2H7.42c-.14 0-.25-.11-.25-.25l.03-.12.9-1.63h7.45c.75 0 1.41-.41 1.75-1.03l3.58-6.49c.08-.14.12-.31.12-.48 0-.55-.45-1-1-1H5.21l-.94-2H1zm16 16c-1.1 0-1.99.9-1.99 2s.89 2 1.99 2 2-.9 2-2-.9-2-2-2z',
  tag: 'M21.41 11.58l-9-9C12.05 2.22 11.55 2 11 2H4c-1.1 0-2 .9-2 2v7c0 .55.22 1.05.59 1.42l9 9c.36.36.86.58 1.41.58.55 0 1.05-.22 1.41-.59l7-7c.37-.36.59-.86.59-1.41 0-.55-.23-1.06-.59-1.42zM5.5 7C4.67 7 4 6.33 4 5.5S4.67 4 5.5 4 7 4.67 7 5.5 6.33 7 5.5 7z',
} as const

interface Tone { badge: string; chip: string; text: string; row: string; bar: string }

// Full class names must appear literally so Tailwind can generate them.
const TONES = {
  emerald: { badge: 'bg-emerald-100 text-emerald-700', chip: 'bg-emerald-50 text-emerald-800 ring-1 ring-emerald-200', text: 'text-emerald-700', row: '[&>td]:bg-emerald-50 hover:[&>td]:bg-emerald-100', bar: '[&>td:first-child]:border-l-4 [&>td:first-child]:border-emerald-400' },
  violet: { badge: 'bg-violet-100 text-violet-700', chip: 'bg-violet-50 text-violet-800 ring-1 ring-violet-200', text: 'text-violet-700', row: '[&>td]:bg-violet-50 hover:[&>td]:bg-violet-100', bar: '[&>td:first-child]:border-l-4 [&>td:first-child]:border-violet-400' },
  amber: { badge: 'bg-amber-100 text-amber-700', chip: 'bg-amber-50 text-amber-800 ring-1 ring-amber-200', text: 'text-amber-700', row: '[&>td]:bg-amber-50 hover:[&>td]:bg-amber-100', bar: '[&>td:first-child]:border-l-4 [&>td:first-child]:border-amber-400' },
  sky: { badge: 'bg-sky-100 text-sky-700', chip: 'bg-sky-50 text-sky-800 ring-1 ring-sky-200', text: 'text-sky-700', row: '[&>td]:bg-sky-50 hover:[&>td]:bg-sky-100', bar: '[&>td:first-child]:border-l-4 [&>td:first-child]:border-sky-400' },
  rose: { badge: 'bg-rose-100 text-rose-700', chip: 'bg-rose-50 text-rose-800 ring-1 ring-rose-200', text: 'text-rose-700', row: '[&>td]:bg-rose-50 hover:[&>td]:bg-rose-100', bar: '[&>td:first-child]:border-l-4 [&>td:first-child]:border-rose-400' },
  yellow: { badge: 'bg-yellow-100 text-yellow-700', chip: 'bg-yellow-50 text-yellow-800 ring-1 ring-yellow-200', text: 'text-yellow-700', row: '[&>td]:bg-yellow-50 hover:[&>td]:bg-yellow-100', bar: '[&>td:first-child]:border-l-4 [&>td:first-child]:border-yellow-400' },
  red: { badge: 'bg-red-100 text-red-700', chip: 'bg-red-50 text-red-800 ring-1 ring-red-200', text: 'text-red-700', row: '[&>td]:bg-red-50 hover:[&>td]:bg-red-100', bar: '[&>td:first-child]:border-l-4 [&>td:first-child]:border-red-400' },
  orange: { badge: 'bg-orange-100 text-orange-700', chip: 'bg-orange-50 text-orange-800 ring-1 ring-orange-200', text: 'text-orange-700', row: '[&>td]:bg-orange-50 hover:[&>td]:bg-orange-100', bar: '[&>td:first-child]:border-l-4 [&>td:first-child]:border-orange-400' },
  blue: { badge: 'bg-blue-100 text-blue-700', chip: 'bg-blue-50 text-blue-800 ring-1 ring-blue-200', text: 'text-blue-700', row: '[&>td]:bg-blue-50 hover:[&>td]:bg-blue-100', bar: '[&>td:first-child]:border-l-4 [&>td:first-child]:border-blue-400' },
  fuchsia: { badge: 'bg-fuchsia-100 text-fuchsia-700', chip: 'bg-fuchsia-50 text-fuchsia-800 ring-1 ring-fuchsia-200', text: 'text-fuchsia-700', row: '[&>td]:bg-fuchsia-50 hover:[&>td]:bg-fuchsia-100', bar: '[&>td:first-child]:border-l-4 [&>td:first-child]:border-fuchsia-400' },
  teal: { badge: 'bg-teal-100 text-teal-700', chip: 'bg-teal-50 text-teal-800 ring-1 ring-teal-200', text: 'text-teal-700', row: '[&>td]:bg-teal-50 hover:[&>td]:bg-teal-100', bar: '[&>td:first-child]:border-l-4 [&>td:first-child]:border-teal-400' },
  slate: { badge: 'bg-slate-100 text-slate-600', chip: 'bg-slate-50 text-slate-700 ring-1 ring-slate-200', text: 'text-slate-600', row: '[&>td]:bg-slate-50 hover:[&>td]:bg-slate-100', bar: '[&>td:first-child]:border-l-4 [&>td:first-child]:border-slate-300' },
} satisfies Record<string, Tone>
type ToneKey = keyof typeof TONES

const RULES: { match: RegExp; icon: keyof typeof ICON; tone: ToneKey }[] = [
  { match: /ahorro|inversion/, icon: 'trendingUp', tone: 'emerald' },
  { match: /aporte/, icon: 'group', tone: 'violet' },
  { match: /vivienda|arriendo|administracion|hogar/, icon: 'home', tone: 'amber' },
  { match: /telecom|celular|internet|claro/, icon: 'wifi', tone: 'sky' },
  { match: /deuda|financiacion|credito|tarjeta|prestamo/, icon: 'creditCard', tone: 'rose' },
  { match: /servicio|luz|agua|gas|energia/, icon: 'bolt', tone: 'yellow' },
  { match: /salud|medic|eps|farmacia/, icon: 'heart', tone: 'red' },
  { match: /comida|mercado|restaurante|alimento/, icon: 'restaurant', tone: 'orange' },
  { match: /transporte|gasolina|carro|taxi|peaje/, icon: 'car', tone: 'blue' },
  { match: /compra|ropa|tienda/, icon: 'cart', tone: 'fuchsia' },
]

const normalize = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

// Unknown categories get a stable color derived from the name so the same label always looks the same.
const FALLBACK_TONES: ToneKey[] = ['teal', 'slate', 'blue', 'fuchsia']
const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7)

export function categoryStyle(category: string): { icon: string; tone: Tone } {
  const name = normalize(category)
  const rule = RULES.find((r) => r.match.test(name))
  if (rule) return { icon: ICON[rule.icon], tone: TONES[rule.tone] }
  if (!name.trim()) return { icon: ICON.tag, tone: TONES.slate }
  return { icon: ICON.tag, tone: TONES[FALLBACK_TONES[hash(name) % FALLBACK_TONES.length]] }
}

function treatment(v: VariantKey, category: string) {
  const { icon, tone } = categoryStyle(category)
  return { icon, tone, v }
}

// Row classes: A and B keep the neutral tonal row; C tints the whole row with the category color.
export function useRowClass(category: string) {
  const v = useVariant()
  if (v !== 'C') return t.tr
  const { tone } = categoryStyle(category)
  return `${tone.row} ${tone.bar} [&>td:first-child]:rounded-l-full [&>td:last-child]:rounded-r-full`
}

// "Concepto" cell: the category lives inside it, which removes one table column.
export function ConceptCell({ concept, category }: { concept: string; category: string }) {
  const v = useVariant()
  const { icon, tone } = treatment(v, category)
  const label = category || 'Sin categoría'

  if (v === 'B') {
    return (
      <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
        <span className="font-medium">{concept}</span>
        <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium ${tone.chip}`}>
          <Icon d={icon} className="size-3.5" />
          {label}
        </span>
      </div>
    )
  }
  return (
    <div className="flex items-center gap-3">
      {v === 'A' ? (
        <span className={`grid size-8 shrink-0 place-items-center rounded-full ${tone.badge}`}>
          <Icon d={icon} className="size-5" />
        </span>
      ) : (
        <span className={`shrink-0 ${tone.text}`}><Icon d={icon} className="size-6" /></span>
      )}
      <div className="min-w-0">
        <div className="truncate font-medium">{concept}</div>
        <div className={`truncate text-xs ${v === 'C' ? `${tone.text} font-medium` : 'text-zinc-500'}`}>{label}</div>
      </div>
    </div>
  )
}

// Standalone tag for tables that keep a Categoría column (Otros gastos).
export function CategoryTag({ category }: { category: string }) {
  const v = useVariant()
  const { icon, tone } = treatment(v, category)
  const label = category || 'Sin categoría'
  if (v === 'B') {
    return (
      <span className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-medium ${tone.chip}`}>
        <Icon d={icon} className="size-3.5" />
        {label}
      </span>
    )
  }
  if (v === 'A') {
    return (
      <span className="inline-flex items-center gap-2">
        <span className={`grid size-7 place-items-center rounded-full ${tone.badge}`}><Icon d={icon} className="size-4" /></span>
        {label}
      </span>
    )
  }
  return (
    <span className={`inline-flex items-center gap-2 font-medium ${tone.text}`}>
      <Icon d={icon} className="size-5" />
      {label}
    </span>
  )
}
