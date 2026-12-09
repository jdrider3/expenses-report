import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import type { Board } from '../api'
import { ACCESS_LABEL } from '../ui/access'
import { BoardGlyph } from '../ui/boardIcons'
import { Icon, PATHS } from '../ui/icons'

interface Props {
  boards: Board[]
  current: Board
  /** Where choosing a board leads. */
  hrefOf: (id: number) => string
  onManage: () => void
}

const row = 'flex w-full items-center gap-3 rounded-xl px-2 py-1.5 text-left hover:bg-primary-container/60'

// A compact dropdown naming the open board. It is a plain disclosure of links, so it needs no menu keyboard handling.
export function BoardSelector({ boards, current, hrefOf, onManage }: Props) {
  const [open, setOpen] = useState(false)
  const root = useRef<HTMLDivElement>(null)
  const button = useRef<HTMLButtonElement>(null)
  const groups = [
    { title: 'Tableros', items: boards.filter((b) => b.access === 'owner') },
    { title: 'Compartidos conmigo', items: boards.filter((b) => b.access !== 'owner') },
  ].filter((g) => g.items.length > 0)

  // While open, a click elsewhere or Esc closes it.
  useEffect(() => {
    if (!open) return
    const outside = (e: PointerEvent) => { if (!root.current?.contains(e.target as Node)) setOpen(false) }
    const onEscape = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      setOpen(false)
      button.current?.focus()
    }
    document.addEventListener('pointerdown', outside)
    document.addEventListener('keydown', onEscape)
    return () => {
      document.removeEventListener('pointerdown', outside)
      document.removeEventListener('keydown', onEscape)
    }
  }, [open])

  return (
    <div ref={root} className="relative">
      <button
        ref={button}
        type="button"
        aria-expanded={open}
        aria-label={`Tablero: ${current.name}`}
        onClick={() => setOpen(!open)}
        className={`flex h-9 items-center gap-2 rounded-xl border pr-2 pl-1.5 font-medium transition-colors ${
          open ? 'border-primary bg-primary-container/60' : 'border-zinc-200 hover:border-primary/40 hover:bg-primary-container/40'
        }`}
      >
        <BoardGlyph icon={current.icon} className="size-6" />
        <span className="max-w-36 truncate sm:max-w-56">{current.name}</span>
        <Icon d={PATHS.chevronRight} className={`size-4 text-zinc-500 transition-transform ${open ? '-rotate-90' : 'rotate-90'}`} />
      </button>
      {open && (
        <div className="absolute left-0 z-20 mt-2 w-64 rounded-2xl border border-zinc-200 bg-white p-1.5 shadow-lg">
          <nav aria-label="Tableros" className="max-h-72 overflow-y-auto">
            {groups.map(({ title, items }) => (
              <div key={title}>
                <p className="px-2 pt-1 pb-1.5 text-xs font-medium text-zinc-500">{title}</p>
                <ul aria-label={title} className="space-y-0.5">
                  {items.map((b) => {
                    const isCurrent = b.id === current.id
                    return (
                      <li key={b.id}>
                        <Link to={hrefOf(b.id)} aria-current={isCurrent ? 'true' : undefined} onClick={() => setOpen(false)}
                          className={`${row} ${isCurrent ? 'bg-primary-container font-medium' : ''}`}>
                          <BoardGlyph icon={b.icon} className="size-7" />
                          <span className="min-w-0 flex-1">
                            <span className="block truncate">{b.name}</span>
                            {b.access !== 'owner' && (
                              <span className="block truncate text-xs font-normal text-zinc-500">{b.owner} · {ACCESS_LABEL[b.access]}</span>
                            )}
                          </span>
                          {isCurrent && <Icon d={PATHS.check} className="size-4 text-primary" />}
                        </Link>
                      </li>
                    )
                  })}
                </ul>
              </div>
            ))}
          </nav>
          <div className="mt-1.5 border-t border-zinc-200 pt-1.5">
            <button type="button" className={`${row} font-medium text-primary`} onClick={() => { setOpen(false); onManage() }}>
              <span aria-hidden className="grid size-7 place-items-center text-lg">+</span>
              Administrar tableros
            </button>
          </div>
        </div>
      )}
    </div>
  )
}
