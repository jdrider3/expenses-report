import { findEntity, initialsOf } from './entities'

// Unknown entities get a neutral tone derived from the name, so a badge always looks the same.
// Full class names must appear literally so Tailwind can generate them.
const FALLBACK = ['bg-slate-200 text-slate-700', 'bg-stone-200 text-stone-700', 'bg-zinc-200 text-zinc-700', 'bg-sky-100 text-sky-800']
const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7)

const SIZE = { sm: 'size-6', md: 'size-9' } as const
const TEXT: Record<keyof typeof SIZE, string[]> = {
  // Indexed by the number of characters, so "BBVA" still fits.
  sm: ['', 'text-[11px]', 'text-[10px]', 'text-[8px]', 'text-[7px]'],
  md: ['', 'text-sm', 'text-sm', 'text-xs', 'text-[10px]'],
}

// Round badge with the entity's initials in its brand colors; nothing for an empty name.
export function EntityBadge({ name, size = 'sm' }: { name: string; size?: keyof typeof SIZE }) {
  if (!name.trim()) return null
  const entity = findEntity(name)
  const initials = entity?.initials ?? initialsOf(name)
  const tone = entity ? '' : FALLBACK[hash(name.trim().toLowerCase()) % FALLBACK.length]
  return (
    <span
      aria-hidden="true"
      data-testid="entity-badge"
      className={`inline-grid shrink-0 place-items-center rounded-full font-bold leading-none ${SIZE[size]} ${TEXT[size][initials.length] ?? TEXT[size][4]} ${tone}`}
      style={entity && { backgroundColor: entity.bg, color: entity.fg }}
    >
      {initials}
    </span>
  )
}
