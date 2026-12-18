import { DOCKED } from './Modal'
import { useCallback, useEffect, useRef, useState } from 'react'
import { useHoldLayout } from './useIsPhone'

interface Wording { title?: string; confirmLabel?: string }
interface Pending extends Wording { message: string; resolve: (ok: boolean) => void }

// Material-style confirmation dialog (native <dialog>: focus trap and Esc come for free).
// Usage: const { ask, dialog } = useConfirm(); if (await ask('...')) {...}; render {dialog}.
// The wording is for deleting unless ask() is given another title and confirm label.
export function useConfirm() {
  const ref = useRef<HTMLDialogElement>(null)
  const [pending, setPending] = useState<Pending | null>(null)

  const ask = useCallback(
    (message: string, wording: Wording = {}) => new Promise<boolean>((resolve) => setPending({ message, resolve, ...wording })),
    [],
  )

  useHoldLayout(Boolean(pending))

  useEffect(() => {
    if (pending && !ref.current?.open) ref.current?.showModal()
  }, [pending])

  const close = (ok: boolean) => {
    ref.current?.close()
    pending?.resolve(ok)
    setPending(null)
  }

  const dialog = pending && (
    <dialog
      ref={ref}
      onCancel={(e) => { e.preventDefault(); close(false) }}
      aria-labelledby="confirm-title"
      className={`m-auto w-[min(92vw,26rem)] rounded-3xl bg-white p-6 text-zinc-900 shadow-xl backdrop:bg-black/40 ${DOCKED}`}
    >
      <h2 id="confirm-title" className="text-lg font-medium">{pending.title ?? 'Confirmar eliminación'}</h2>
      <p className="mt-3 text-zinc-600">{pending.message}</p>
      <div className="mt-6 flex justify-end gap-2">
        <button type="button" className="h-10 rounded-full px-5 font-medium text-primary hover:bg-primary-container" onClick={() => close(false)}>
          Cancelar
        </button>
        <button type="button" className="h-10 rounded-full bg-neg px-5 font-medium text-white hover:bg-neg/90" onClick={() => close(true)}>
          {pending.confirmLabel ?? 'Eliminar'}
        </button>
      </div>
    </dialog>
  )

  return { ask, dialog }
}
