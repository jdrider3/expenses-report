// Financial entities offered when adding a debt (the usual lenders in Colombia). The entity is still free
// text: these only feed the suggestions and the badge, so a name outside the list keeps working.
// bg/fg are each brand's own colors (approximate), so they are data rather than theme tokens.
export interface Entity {
  name: string
  /** Badge text, 1 to 4 characters. */
  initials: string
  bg: string
  fg: string
  /** Other ways people write it ("Colpatria", "Nubank"); matched accent and case insensitive. */
  aliases?: string[]
}

const WHITE = '#ffffff'

export const ENTITIES: readonly Entity[] = [
  { name: 'Bancolombia', initials: 'BC', bg: '#fdda24', fg: '#2c2a29' },
  { name: 'Davivienda', initials: 'DV', bg: '#ed1c27', fg: WHITE, aliases: ['Banco Davivienda', 'Daviplata'] },
  { name: 'Banco de Bogotá', initials: 'BB', bg: '#003a70', fg: WHITE, aliases: ['Bogotá'] },
  { name: 'BBVA', initials: 'BBVA', bg: '#004481', fg: WHITE, aliases: ['BBVA Colombia'] },
  { name: 'Banco de Occidente', initials: 'BO', bg: '#0055a5', fg: WHITE, aliases: ['Occidente'] },
  { name: 'Banco Popular', initials: 'BP', bg: '#00843d', fg: WHITE, aliases: ['Popular'] },
  { name: 'Banco AV Villas', initials: 'AV', bg: '#e30613', fg: WHITE, aliases: ['AV Villas'] },
  { name: 'Banco Caja Social', initials: 'BCS', bg: '#003da5', fg: WHITE, aliases: ['Caja Social'] },
  { name: 'Itaú', initials: 'IT', bg: '#ec7000', fg: WHITE, aliases: ['Banco Itaú'] },
  { name: 'Scotiabank Colpatria', initials: 'SC', bg: '#ec111a', fg: WHITE, aliases: ['Colpatria', 'Scotiabank'] },
  { name: 'Banco GNB Sudameris', initials: 'GNB', bg: '#00205b', fg: WHITE, aliases: ['GNB Sudameris', 'Sudameris'] },
  { name: 'Banco Agrario', initials: 'BA', bg: '#007a33', fg: WHITE, aliases: ['Agrario'] },
  { name: 'Banco Falabella', initials: 'BF', bg: '#00a651', fg: WHITE, aliases: ['Falabella', 'CMR'] },
  { name: 'Banco Pichincha', initials: 'PI', bg: '#ffdd00', fg: '#1e1e1e', aliases: ['Pichincha'] },
  { name: 'Bancoomeva', initials: 'BCO', bg: '#00a19a', fg: WHITE, aliases: ['Coomeva'] },
  { name: 'Banco Santander', initials: 'SA', bg: '#ec0000', fg: WHITE, aliases: ['Santander'] },
  { name: 'Banco W', initials: 'W', bg: '#f37021', fg: WHITE },
  { name: 'Banco Finandina', initials: 'FI', bg: '#00a0df', fg: WHITE, aliases: ['Finandina'] },
  { name: 'Banco Serfinanza', initials: 'SF', bg: '#0072ce', fg: WHITE, aliases: ['Serfinanza'] },
  { name: 'Banco Mundo Mujer', initials: 'MM', bg: '#e6007e', fg: WHITE, aliases: ['Mundo Mujer'] },
  { name: 'Nu', initials: 'Nu', bg: '#820ad1', fg: WHITE, aliases: ['Nubank', 'Nu Colombia'] },
  { name: 'Lulo Bank', initials: 'LB', bg: '#c6ff00', fg: '#111111', aliases: ['Lulo'] },
  { name: 'RappiPay', initials: 'RP', bg: '#ff441f', fg: WHITE, aliases: ['Rappi'] },
  { name: 'Fondo Nacional del Ahorro', initials: 'FNA', bg: '#009640', fg: WHITE, aliases: ['FNA'] },
  { name: 'ICETEX', initials: 'IC', bg: '#003e7e', fg: WHITE },
  { name: 'Credifamilia', initials: 'CF', bg: '#00529b', fg: WHITE },
]

export const normalizeName = (s: string) =>
  s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()

const BY_NAME = new Map(
  ENTITIES.flatMap((e) => [e.name, ...(e.aliases ?? [])].map((n) => [normalizeName(n), e] as const)),
)

/** The listed entity a name refers to, by its name or an alias. */
export const findEntity = (name: string): Entity | undefined => BY_NAME.get(normalizeName(name))

const FILLER = new Set(['banco', 'de', 'del', 'la', 'el', 'los', 'las', 'y', 'sa', 's.a.'])

/** Initials for a name outside the list: the first letters of its first two meaningful words. */
export function initialsOf(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean)
  const meaningful = words.filter((w) => !FILLER.has(normalizeName(w)))
  const picked = (meaningful.length ? meaningful : words).slice(0, 2)
  return picked.map((w) => [...w][0].toUpperCase()).join('')
}

export interface EntityGroup<T> {
  /** Stable key: the listed entity's name, the normalized text, or '' for no entity. */
  key: string
  /** Name to show: the listed entity's name, or the text as first written; '' for no entity. */
  name: string
  items: T[]
}

/**
 * Groups items by entity, so "Colpatria" and "Scotiabank Colpatria" (or "nu" and "Nu") land together.
 * Groups are sorted by name with the items without entity last; items keep their order.
 */
export function groupByEntity<T extends { entity: string }>(items: readonly T[]): EntityGroup<T>[] {
  const groups = new Map<string, EntityGroup<T>>()
  for (const item of items) {
    const listed = findEntity(item.entity)
    const key = listed?.name ?? normalizeName(item.entity)
    let group = groups.get(key)
    if (!group) {
      group = { key, name: listed?.name ?? item.entity.trim(), items: [] }
      groups.set(key, group)
    }
    group.items.push(item)
  }
  return [...groups.values()].sort((a, b) =>
    a.key === '' ? 1 : b.key === '' ? -1 : a.name.localeCompare(b.name, 'es', { sensitivity: 'base' }))
}
