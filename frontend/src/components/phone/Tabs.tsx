import type { KeyboardEvent } from 'react'

interface Props<T extends string> {
  label: string
  tabs: readonly { id: T; label: string }[]
  selected: T
  panelId: string
  onSelect: (id: T) => void
  /** Only the selected tab can be used. */
  locked?: boolean
}

export function Tabs<T extends string>({ label, tabs, selected, panelId, onSelect, locked = false }: Props<T>) {
  const arrows = (e: KeyboardEvent<HTMLDivElement>) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
    if (!step || locked) return
    const next = tabs[(tabs.findIndex((x) => x.id === selected) + step + tabs.length) % tabs.length].id
    onSelect(next)
    e.currentTarget.querySelector<HTMLElement>(`#tab-${next}`)?.focus()
  }
  return (
    <div role="tablist" aria-label={label} onKeyDown={arrows} className="sticky top-14 z-[5] flex gap-1 bg-page py-1">
      {tabs.map((x) => (
        <button key={x.id} id={`tab-${x.id}`} type="button" role="tab" aria-selected={selected === x.id} aria-controls={panelId}
          tabIndex={selected === x.id ? 0 : -1} disabled={locked && selected !== x.id} onClick={() => onSelect(x.id)}
          className={`min-h-11 flex-auto disabled:opacity-50 rounded-full px-2 text-sm font-medium ${selected === x.id ? 'bg-primary text-white' : 'bg-white text-primary'}`}>
          {x.label}
        </button>
      ))}
    </div>
  )
}
