import type { BoardIcon } from '../api'
import { Icon } from './icons'

// The pictures a board can have: Material glyphs and a color each. The keys match the server's store.BoardIcons.
export const BOARD_ICONS: Record<BoardIcon, { label: string; color: string; d: string }> = {
  personal: { label: 'Personal', color: 'bg-indigo-600', d: 'M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z' },
  home: { label: 'Casa', color: 'bg-emerald-600', d: 'M10 20v-6h4v6h5v-8h3L12 3 2 12h3v8z' },
  savings: { label: 'Ahorro', color: 'bg-pink-600', d: 'M19.83 7.5l-2.27-2.27c.07-.42.18-.81.32-1.15.08-.18.12-.37.12-.58 0-.83-.67-1.5-1.5-1.5-1.64 0-3.09.79-4 2h-5C4.46 4 2 6.46 2 9.5S4.5 21 4.5 21H10v-2h2v2h5.5l1.68-5.59 2.82-.94V7.5h-2.17zM13 9H8V7h5v2zm3 2c-.55 0-1-.45-1-1s.45-1 1-1 1 .45 1 1-.45 1-1 1z' },
  family: { label: 'Familia', color: 'bg-violet-600', d: 'M16 11c1.66 0 2.99-1.34 2.99-3S17.66 5 16 5c-1.66 0-3 1.34-3 3s1.34 3 3 3zm-8 0c1.66 0 2.99-1.34 2.99-3S9.66 5 8 5C6.34 5 5 6.34 5 8s1.34 3 3 3zm0 2c-2.33 0-7 1.17-7 3.5V19h14v-2.5c0-2.33-4.67-3.5-7-3.5zm8 0c-.29 0-.62.02-.97.05 1.16.84 1.97 1.97 1.97 3.45V19h6v-2.5c0-2.33-4.67-3.5-7-3.5z' },
  car: { label: 'Carro', color: 'bg-sky-600', d: 'M18.92 6.01C18.72 5.42 18.16 5 17.5 5h-11c-.66 0-1.21.42-1.42 1.01L3 12v8c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-1h12v1c0 .55.45 1 1 1h1c.55 0 1-.45 1-1v-8l-2.08-5.99zM6.5 16c-.83 0-1.5-.67-1.5-1.5S5.67 13 6.5 13s1.5.67 1.5 1.5S7.33 16 6.5 16zm11 0c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zM5 11l1.5-4.5h11L19 11H5z' },
  travel: { label: 'Viajes', color: 'bg-amber-600', d: 'M21 16v-2l-8-5V3.5c0-.83-.67-1.5-1.5-1.5S10 2.67 10 3.5V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z' },
  business: { label: 'Negocio', color: 'bg-slate-600', d: 'M20 6h-4V4c0-1.11-.89-2-2-2h-4c-1.11 0-2 .89-2 2v2H4c-1.11 0-1.99.89-1.99 2L2 19c0 1.11.89 2 2 2h16c1.11 0 2-.89 2-2V8c0-1.11-.89-2-2-2zm-6 0h-4V4h4v2z' },
  education: { label: 'Estudio', color: 'bg-rose-600', d: 'M5 13.18v4L12 21l7-3.82v-4L12 17l-7-3.82zM12 3L1 9l11 6 9-4.91V17h2V9L12 3z' },
}

const KEYS = Object.keys(BOARD_ICONS) as BoardIcon[]

// The picture of a board in a colored square. Decorative: the board's name is always next to it.
export function BoardGlyph({ icon, className = 'size-8' }: { icon: BoardIcon; className?: string }) {
  // An icon this version does not know (a newer server) shows the default one.
  const { color, d } = BOARD_ICONS[icon] ?? BOARD_ICONS.personal
  return (
    <span className={`grid shrink-0 place-items-center rounded-lg text-white ${color} ${className}`}>
      <Icon d={d} className="size-[65%]" />
    </span>
  )
}

export function IconPicker({ value, onChange }: { value: BoardIcon; onChange: (icon: BoardIcon) => void }) {
  return (
    <fieldset className="m-0 border-0 p-0">
      <legend className="mb-1 text-sm font-medium text-zinc-600">Icono</legend>
      <div className="grid grid-cols-4 gap-2">
        {KEYS.map((key) => (
          <label key={key} title={BOARD_ICONS[key].label} className="flex cursor-pointer justify-center rounded-2xl p-2 hover:bg-primary-container/60 has-checked:bg-primary-container has-checked:ring-2 has-checked:ring-primary has-focus-visible:outline-2 has-focus-visible:outline-primary">
            <input type="radio" name="board-icon" className="sr-only" checked={value === key} onChange={() => onChange(key)} />
            <BoardGlyph icon={key} />
            {/* Read by screen readers only; the picture says it for everyone else. */}
            <span className="sr-only">{BOARD_ICONS[key].label}</span>
          </label>
        ))}
      </div>
    </fieldset>
  )
}
