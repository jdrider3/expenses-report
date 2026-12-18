import { type ReactNode, useEffect, useId, useRef } from 'react'
import { Icon, PATHS } from './icons'
import { useHoldLayout } from './useIsPhone'

// A modal docked to the bottom of a phone. Only the close button and Esc close it, so a stray tap loses nothing.
// Mount it when it is needed and unmount it from onClose.
export function Sheet({ title, onClose, children }: { title: string; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  useHoldLayout()

  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal()
  }, [])

  return (
    <dialog
      ref={ref}
      aria-labelledby={titleId}
      onCancel={(e) => { e.preventDefault(); onClose() }}
      className="mx-0 mt-auto mb-0 max-h-[90dvh] w-full max-w-full overflow-y-auto rounded-t-3xl bg-white p-5 text-zinc-900 shadow-xl backdrop:bg-black/40"
    >
      <div className="flex items-center justify-between gap-3">
        <h2 id={titleId} className="min-w-0 text-lg font-medium text-primary">{title}</h2>
        <button type="button" aria-label="Cerrar" onClick={onClose} className="grid size-11 shrink-0 place-items-center rounded-full hover:bg-zinc-100">
          <Icon d={PATHS.close} />
        </button>
      </div>
      {children}
    </dialog>
  )
}
