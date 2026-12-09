import { useState } from 'react'
import { MoneyInput } from './MoneyInput'
import { btn, field } from './styles'
import { useBusy } from './useBusy'

// A peso amount that is changed in place: "Guardar" appears once it differs from the saved one. Give it a key that
// changes with the saved value so the draft starts over after saving. The caller shows what went wrong.
export function AmountEditor({ label, value, onSave }: { label: string; value: number; onSave: (amount: number) => Promise<void> }) {
  const [draft, setDraft] = useState(value)
  const [busy, run] = useBusy()
  return (
    <span className="flex items-center gap-2">
      <MoneyInput aria-label={label} className={`${field} w-36 text-right text-sm text-zinc-900`} value={draft} onChange={setDraft} />
      {draft !== value && <button type="button" disabled={busy} className={btn.tonal} onClick={() => run(() => onSave(draft))}>Guardar</button>}
    </span>
  )
}
