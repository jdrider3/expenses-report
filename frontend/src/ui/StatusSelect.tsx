import { useReadOnly } from './readOnly'

const COLOR: Record<string, string> = {
  Pagado: 'bg-ok-container text-ok',
  Recibido: 'bg-ok-container text-ok',
  Pendiente: 'bg-warn-container text-warn',
  'N/A': 'bg-muted-container text-muted',
}

// A <select> styled as a Material status chip.
export function StatusSelect<T extends string>({ value, options, onChange }:
  { value: T; options: readonly T[]; onChange: (v: T) => void }) {
  if (useReadOnly()) return <span className={`rounded-full px-3 py-0.5 text-xs font-medium ${COLOR[value]}`}>{value}</span>
  return (
    <select
      aria-label="Estado"
      value={value}
      onChange={(e) => onChange(e.target.value as T)}
      className={`cursor-pointer appearance-none rounded-full px-3 py-0.5 text-xs font-medium focus:outline-2 focus:outline-primary ${COLOR[value]}`}
    >
      {options.map((o) => <option key={o}>{o}</option>)}
    </select>
  )
}
