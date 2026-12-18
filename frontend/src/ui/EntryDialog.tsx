import { useEffect, useRef } from 'react'
import { EntryForm, type EntryValues } from './EntryForm'
import { Sheet } from './Sheet'
import { useHoldLayout, useLayoutIsPhone } from './useIsPhone'

export type { EntryValues }

interface Props {
  /** Header that says what kind of entry this is, e.g. "Nuevo gasto fijo". */
  title: string
  /** Label of the main text field: "Concepto" or "Fuente". */
  nameLabel: string
  /** Shows the category list (with an "Otra…" free-text escape). */
  withCategory?: boolean
  /** Asks for the day of the month it is due (1-31), for recurring plantillas. */
  withDueDay?: boolean
  /** Initial date; omit for entries without a date. */
  date?: string
  onSubmit: (values: EntryValues) => Promise<void>
  onClose: () => void
}

// Modal form for adding an expense or income. Mount it when needed and unmount it from onClose.
export function EntryDialog({ title, nameLabel, withCategory = false, withDueDay = false, date, onSubmit, onClose }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const phone = useLayoutIsPhone()
  useHoldLayout()

  useEffect(() => {
    if (!ref.current?.open) ref.current?.showModal()
  }, [])

  const form = <EntryForm nameLabel={nameLabel} withCategory={withCategory} withDueDay={withDueDay} date={date} onSubmit={onSubmit} onSaved={onClose} onCancel={onClose} />
  if (phone) return <Sheet title={title} onClose={onClose}>{form}</Sheet>

  return (
    <dialog
      ref={ref}
      aria-labelledby="entry-title"
      onCancel={(e) => { e.preventDefault(); onClose() }}
      className="m-auto w-[min(92vw,28rem)] rounded-3xl bg-white p-6 text-zinc-900 shadow-xl backdrop:bg-black/40"
    >
      <h2 id="entry-title" className="text-lg font-medium text-primary">{title}</h2>
      {form}
    </dialog>
  )
}
