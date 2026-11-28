// Minimal inline Material icon set (24px, filled). No icon library: each glyph is one SVG path.

export const PATHS = {
  trash: 'M6 19c0 1.1.9 2 2 2h8c1.1 0 2-.9 2-2V7H6v12zM19 4h-3.5l-1-1h-5l-1 1H5v2h14V4z',
  check: 'M9 16.17L4.83 12l-1.42 1.41L9 19 21 7l-1.41-1.41z',
} as const

export function Icon({ d, className = 'size-5' }: { d: string; className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="currentColor" className={className}>
      <path d={d} />
    </svg>
  )
}

const TONES = {
  primary: 'text-primary hover:bg-white',
  danger: 'text-neg hover:bg-neg/10',
} as const

// Round icon-only button; `label` is both the accessible name and the tooltip.
export function IconButton({ label, d, tone, onClick }:
  { label: string; d: string; tone: keyof typeof TONES; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      onClick={onClick}
      className={`inline-grid size-8 place-items-center rounded-full ${TONES[tone]}`}
    >
      <Icon d={d} className="size-[18px]" />
    </button>
  )
}
