import { Icon } from './icons'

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

// Full class names must appear literally so Tailwind can generate them.
const BADGE = {
  emerald: 'bg-emerald-100 text-emerald-700',
  violet: 'bg-violet-100 text-violet-700',
  amber: 'bg-amber-100 text-amber-700',
  sky: 'bg-sky-100 text-sky-700',
  rose: 'bg-rose-100 text-rose-700',
  yellow: 'bg-yellow-100 text-yellow-700',
  red: 'bg-red-100 text-red-700',
  orange: 'bg-orange-100 text-orange-700',
  blue: 'bg-blue-100 text-blue-700',
  fuchsia: 'bg-fuchsia-100 text-fuchsia-700',
  teal: 'bg-teal-100 text-teal-700',
  slate: 'bg-slate-100 text-slate-600',
} as const
type Tone = keyof typeof BADGE

const RULES: { match: RegExp; icon: keyof typeof ICON; tone: Tone }[] = [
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

// Unknown categories get a color derived from the name, so a label always looks the same.
const FALLBACK_TONES: Tone[] = ['teal', 'slate', 'blue', 'fuchsia']
const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7)
const normalize = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()

export function categoryStyle(category: string): { icon: string; badge: string } {
  const name = normalize(category).trim()
  const rule = RULES.find((r) => r.match.test(name))
  if (rule) return { icon: ICON[rule.icon], badge: BADGE[rule.tone] }
  if (!name) return { icon: ICON.tag, badge: BADGE.slate }
  return { icon: ICON.tag, badge: BADGE[FALLBACK_TONES[hash(name) % FALLBACK_TONES.length]] }
}

const NO_CATEGORY = 'Sin categoría'

// Badge for a debt: the icon its name suggests ("Carro", "Arriendo"), otherwise the generic debt card.
export function DebtBadge({ name }: { name: string }) {
  const style = categoryStyle(name)
  const { icon, badge } = style.icon === ICON.tag ? categoryStyle('deuda') : style
  return (
    <span className={`grid size-10 shrink-0 place-items-center rounded-full ${badge}`}>
      <Icon d={icon} className="size-6" />
    </span>
  )
}

function Badge({ category, size }: { category: string; size: 'md' | 'sm' }) {
  const { icon, badge } = categoryStyle(category)
  const box = size === 'md' ? 'size-8' : 'size-7'
  return (
    <span className={`grid ${box} shrink-0 place-items-center rounded-full ${badge}`}>
      <Icon d={icon} className={size === 'md' ? 'size-5' : 'size-4'} />
    </span>
  )
}

// "Concepto" cell with the category folded in (saves a table column): badge, concept and category label.
export function ConceptCell({ concept, category }: { concept: string; category: string }) {
  return (
    <div className="flex items-center gap-3">
      <Badge category={category} size="md" />
      <div className="min-w-0">
        <div className="truncate font-medium">{concept}</div>
        <div className="truncate text-xs text-zinc-500">{category || NO_CATEGORY}</div>
      </div>
    </div>
  )
}

// Standalone tag for tables that keep a Categoría column.
export function CategoryTag({ category }: { category: string }) {
  return (
    <span className="inline-flex items-center gap-2">
      <Badge category={category} size="sm" />
      {category || NO_CATEGORY}
    </span>
  )
}
