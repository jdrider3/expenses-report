// Shared Tailwind class sets for the Material "tonal rows" design.

const CHIP = 'rounded-full px-3 py-1 text-xs font-medium text-white'

export const t = {
  card: 'rounded-3xl bg-white/80 p-2',
  head: 'flex items-center justify-between px-4 pt-3 pb-2',
  title: 'text-base font-medium text-primary',
  chip: `${CHIP} bg-primary`,
  // The same chip in another fill (a literal class, e.g. FLOW's).
  chipOf: (fill: string) => `${CHIP} ${fill}`,
  table: 'w-full border-separate border-spacing-y-1',
  th: 'px-3 h-8 text-xs font-medium text-zinc-500',
  tr: '[&>td]:bg-primary-container/40 hover:[&>td]:bg-primary-container [&>td:first-child]:rounded-l-full [&>td:last-child]:rounded-r-full',
  td: 'px-3 h-10',
  foot: 'font-medium [&>td]:border-t [&>td]:border-primary/30',
}

// Borderless inline cell input: looks like text until hovered or focused.
export const cell =
  'w-full rounded bg-transparent px-2 py-1.5 hover:bg-black/5 focus:bg-white focus:outline-2 focus:outline-primary'

// Outlined input used in add-forms and the create-month form.
export const field =
  'h-10 rounded-full border border-zinc-300 bg-white px-4 focus:border-primary focus:outline-2 focus:outline-primary'

export const btn = {
  filled: 'h-10 rounded-full bg-primary px-6 font-medium text-white shadow-sm hover:bg-primary/90 disabled:opacity-50',
  tonal: 'rounded-full bg-white px-3 py-1 text-xs font-medium text-primary shadow-sm hover:bg-primary-container',
  danger: 'rounded-full px-3 py-1 text-xs font-medium text-neg hover:bg-neg/10',
}

// An item of the bottom bar on a phone: an icon in a pill over its label.
export const barItem = {
  base: 'flex min-w-0 flex-col items-center justify-center gap-1 text-xs text-muted aria-[current=page]:font-bold aria-[current=page]:text-primary-dark',
  pill: 'grid h-8 w-14 place-items-center rounded-full',
}

const PILL = 'min-h-12 w-full rounded-full px-5 font-medium disabled:opacity-50'

export const phoneBtn = {
  pill: PILL,
  filled: `${PILL} bg-primary text-white`,
  outline: `${PILL} border border-primary text-primary`,
}
